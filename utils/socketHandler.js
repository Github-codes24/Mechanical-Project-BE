const Admin = require("../models/adminModel");
const adminNotification = require("../models/adminNotificationModel");
const getDateByName = require("./getDateByName");
 
const activeUsers = new Map();
const admins = new Map();
 
let ioInstance;
 
const socketHandler = (io) => {
  ioInstance = io;
  io.on("connection", (socket) => {
    console.log(`User connected: ${socket.id}`);
 
    // user / customer socket ID & room
    const registerCustomerRoom = (userId) => {
      if (userId) {
        const idStr = String(userId);
        activeUsers.set(idStr, socket.id);
        activeUsers.set(userId, socket.id);
        socket.join(`customer_${idStr}`);
        console.log(`User ${idStr} registered with socket ID ${socket.id} (joined room 'customer_${idStr}')`);
      }
    };
    socket.on("registerUser", registerCustomerRoom);
    socket.on("registerCustomer", registerCustomerRoom);

    // sales executive socket ID
    socket.on("registerExecutive", (executiveId) => {
      if (executiveId) {
        socket.join(`executive_${executiveId}`);
        console.log(`Sales Executive ${executiveId} registered with socket ID ${socket.id} (joined room 'executive_${executiveId}')`);
      }
    });
 
    //admin socket Id
    socket.on("registerAdmin", (adminId) => {
      if (adminId) {
        admins.set(String(adminId), socket.id);
      }
      socket.join("admins");
      console.log(`Admin ${adminId || "anonymous"} registered with socket ID ${socket.id} (joined room 'admins')`);
    });

    //user disconnect
    socket.on("disconnect", () => {
      const userId = [...activeUsers.entries()].find(
        ([_, id]) => id === socket.id
      )?.[0];
      if (userId) {
        activeUsers.delete(userId);
        console.log(`User ${userId} disconnected`);
        return;
      }
      const adminId = [...admins.entries()].find(
        ([_, id]) => id === socket.id
      )?.[0];
      if (adminId) {
        admins.delete(adminId);
        console.log(`Admin ${adminId} disconnected`);
      }
    });
  });
};

//emitNotification
const emitNotification = (userIds, notificationData) => {
  if (!ioInstance || !Array.isArray(userIds)) return;
  userIds.forEach((userId) => {
    const stringId = userId?.toString ? userId.toString() : String(userId);
    const socketId = activeUsers.get(stringId) || activeUsers.get(userId);
    if (socketId) {
      ioInstance.to(socketId).emit("newNotification", notificationData);
    }
  });
};

const createNotificationForAdmin = async (notification) => {
  try {
    const totalUnread = await adminNotification.countDocuments({ isRead: false });

    const notificationData = {
      productNames: (notification.products || []).map((product) => product.name),
      totalQuantity: notification.totalQuantity,
      totalPrice: notification.totalPrice,
      date: getDateByName(notification.createdAt),
      createdAt: notification.createdAt,
      id: notification._id,
      orderId: notification.dummyOrderId || notification.orderId,
      mongoOrderId: notification.orderId,
      dummyOrderId: notification.dummyOrderId,
      customerName: notification.customerName || "Customer",
      customerPhone: notification.customerPhone || "",
      orderType: notification.orderType || "appOrder",
      salesExecutiveId: notification.salesExecutiveId || null,
      salesExecutiveName: notification.salesExecutiveName || "",
      isRead: false,
      totalunReadCount: totalUnread,
      productId: notification.productId || null,
      productName: notification.productName || "",
      category: notification.category || "",
      currentStock: notification.currentStock ?? 0,
      minSafetyStock: notification.minSafetyStock ?? null,
      stockStatus: notification.stockStatus || "Low Stock",
      title: notification.title || "",
      message: notification.message || "",
    };

    if (ioInstance) {
      // 1. Broadcast to all connected admins in 'admins' room
      ioInstance.to("admins").emit("adminNotification", notificationData);

      if (notification.orderType === "lowStock") {
        ioInstance.to("admins").emit("lowStockAlert", {
          id: notification._id,
          productId: notification.productId,
          productName: notification.productName,
          category: notification.category,
          currentStock: notification.currentStock,
          minSafetyStock: notification.minSafetyStock,
          stockStatus: notification.stockStatus,
          title: notification.title,
          message: notification.message,
          totalunReadCount: totalUnread,
        });
      }

      if (notification.orderType === "appOrder" || !notification.orderType) {
        ioInstance.to("admins").emit("newAppOrderReceived", {
          orderId: notification.dummyOrderId || notification.orderId,
          mongoOrderId: notification.orderId,
          totalunReadCount: totalUnread,
          orderType: notification.orderType || "appOrder",
          salesExecutiveName: notification.salesExecutiveName || "",
        });
      }

      if (notification.orderType === "salesOrder") {
        ioInstance.to("admins").emit("newSalesOrderReceived", {
          orderId: notification.dummyOrderId || notification.orderId,
          mongoOrderId: notification.orderId,
          totalunReadCount: totalUnread,
          salesExecutiveName: notification.salesExecutiveName || "",
        });
      }

      if (notification.orderType === "salesPayment") {
        ioInstance.to("admins").emit("newPaymentReceived", {
          transactionId: notification.dummyOrderId || notification.orderId,
          customerName: notification.customerName,
          paymentAmount: notification.totalPrice,
          salesExecutiveName: notification.salesExecutiveName || "",
          totalunReadCount: totalUnread,
        });
      }

      if (notification.orderType === "customerRegistration" || notification.orderType === "customerCreate") {
        ioInstance.to("admins").emit("newCustomerRegistered", {
          customerId: notification.dummyOrderId || notification.orderId,
          mongoUserId: notification.orderId,
          customerName: notification.customerName,
          salesExecutiveName: notification.salesExecutiveName || "",
          totalunReadCount: totalUnread,
        });
      }

      if (notification.orderType === "customerKycUpdated" || notification.orderType === "customerEdit") {
        ioInstance.to("admins").emit("customerKycUpdated", {
          customerId: notification.dummyOrderId || notification.orderId,
          mongoUserId: notification.orderId,
          customerName: notification.customerName,
          salesExecutiveName: notification.salesExecutiveName || "",
          totalunReadCount: totalUnread,
        });
      }

      // 2. Direct fallback for any socket in admins map that hasn't joined room 'admins'
      for (const [adminId, socketId] of admins.entries()) {
        const targetSocket = ioInstance.sockets?.sockets?.get?.(socketId);
        if (targetSocket && !targetSocket.rooms?.has?.("admins")) {
          ioInstance.to(socketId).emit("adminNotification", notificationData);
        }
      }
    }
  } catch (err) {
    console.error("Error in createNotificationForAdmin:", err);
  }
};

/**
 * Broadcasts real-time live location ping of a sales executive to admins room
 */
const emitLiveLocationUpdate = (data) => {
  if (ioInstance) {
    ioInstance.to("admins").emit("admin:live_tracking_update", data);
  }
};

/**
 * Broadcasts punch-in / punch-out attendance change to admins room
 */
const emitAttendanceUpdate = (data) => {
  if (ioInstance) {
    ioInstance.to("admins").emit("admin:attendance_update", data);
  }
};

/**
 * Emits real-time account status update (e.g. deactivation / inactive) to a specific sales executive
 */
const emitExecutiveAccountStatus = (executiveId, data = {}) => {
  if (!ioInstance || !executiveId) return;
  const payload = {
    success: false,
    code: data.code || "ACCOUNT_INACTIVE",
    accountStatus: data.status || "inactive",
    message: data.message || "Your account is deactivated. Please contact administrator.",
    timestamp: new Date(),
  };

  ioInstance.to(`executive_${executiveId}`).emit("account:deactivated", payload);
  ioInstance.to(`executive_${executiveId}`).emit("account:status_changed", payload);
  console.log(`Emitted account:deactivated to room executive_${executiveId}`);
};

/**
 * Emits real-time account status update (e.g. block / unblock) to a specific customer app socket
 */
const emitCustomerAccountStatus = (customerId, data = {}) => {
  if (!ioInstance || typeof ioInstance.to !== "function" || !customerId) return;
  const idStr = customerId?.toString ? customerId.toString() : String(customerId);
  const isBlocked = Boolean(data.isBlock ?? data.isBlocked ?? true);
  const payload = {
    success: !isBlocked,
    userId: idStr,
    code: data.code || (isBlocked ? "ACCOUNT_BLOCKED" : "ACCOUNT_ACTIVE"),
    isBlock: isBlocked,
    isBlocked,
    accountStatus: isBlocked ? "blocked" : "active",
    message:
      data.message ||
      (isBlocked
        ? "Your account has been blocked by administrator. Please contact customer support."
        : "Your account has been unblocked."),
    timestamp: new Date(),
  };

  const room = `customer_${idStr}`;
  if (isBlocked) {
    ioInstance.to(room).emit("account:blocked", payload);
    ioInstance.to(room).emit("account:deactivated", payload);
    ioInstance.to(room).emit("forceLogout", payload);
  } else {
    ioInstance.to(room).emit("account:unblocked", payload);
  }
  ioInstance.to(room).emit("account:status_changed", payload);

  // Fallback direct socket emit if user registered only in activeUsers map
  const socketId = activeUsers.get(idStr);
  if (socketId) {
    if (isBlocked) {
      ioInstance.to(socketId).emit("account:blocked", payload);
      ioInstance.to(socketId).emit("forceLogout", payload);
    }
    ioInstance.to(socketId).emit("account:status_changed", payload);
  }
  console.log(`Emitted customer account status (${payload.code}) to room ${room}`);
};

module.exports = {
  socketHandler,
  emitNotification,
  createNotificationForAdmin,
  emitLiveLocationUpdate,
  emitAttendanceUpdate,
  emitExecutiveAccountStatus,
  emitCustomerAccountStatus,
  getIo: () => ioInstance,
};