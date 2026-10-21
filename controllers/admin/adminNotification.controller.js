const mongoose = require("mongoose");
const AdminNotification = require("../../models/adminNotificationModel");
const getDateByName = require("../../utils/getDateByName");



 
// Get All Notifications
const getAllNotifications = async (req, res) => {
  try {
    const { isRead } = req.query; // Get the isRead status from query parameters
    if (!isRead) {
      res.status(500).json({ success: false, message: "Query required!" });
      return;
    }

    const query = isRead === "all" ? {} : { isRead: isRead === "true" };
    const notifications = await AdminNotification.find(query)
      .sort({ createdAt: -1 });

    const data = notifications.map((notification) => {
      const notificationData = {
        productNames: (notification.products || []).map((product) => product.name),
        totalQuantity: notification.totalQuantity,
        totalPrice: notification.totalPrice,
        // date in format Today 09:00 AM, Yesterday 09:00 AM, 2 days ago 09:00 AM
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
        isRead: notification.isRead,
        productId: notification.productId || null,
        productName: notification.productName || "",
        category: notification.category || "",
        currentStock: notification.currentStock ?? 0,
        minSafetyStock: notification.minSafetyStock ?? null,
        stockStatus: notification.stockStatus || "Low Stock",
        title: notification.title || "",
        message: notification.message || "",
      };
      return notificationData;
    });

    const totalunReadCount = await AdminNotification.countDocuments({ isRead: false });
    res.status(200).json({ success: true, data, totalunReadCount, message: "Notifications fetch successfully" });
  } catch (error) {
    console.error("Error fetching all notifications:", error);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

// Mark Notification as Read
const markAsReadNotification = async (req, res) => {
  try {
    const { notificationId } = req.params; // Get notification ID from request parameters

    // Update the notification's isRead status to true
    const updatedNotification = await AdminNotification.findByIdAndUpdate(
      notificationId,
      { isRead: true },
      { new: true } // Return the updated document
    );

    if (!updatedNotification) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    const totalunReadCount = await AdminNotification.countDocuments({ isRead: false });
    res.status(200).json({ success: true, data: updatedNotification, totalunReadCount, message: "Notification marked as read" });
  } catch (error) {
    console.error("Error marking notification as read:", error);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

// Mark All Notifications as Read
const markAllAsRead = async (req, res) => {
  try {
    await AdminNotification.updateMany({ isRead: false }, { isRead: true });
    res.status(200).json({ success: true, totalunReadCount: 0, message: "All notifications marked as read" });
  } catch (error) {
    console.error("Error marking all notifications as read:", error);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

// Delete Notification
const deleteNotification = async (req, res) => {
  try {
    const { notificationId } = req.params;
    const deleted = await AdminNotification.findByIdAndDelete(notificationId);
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }
    const totalunReadCount = await AdminNotification.countDocuments({ isRead: false });
    res.status(200).json({ success: true, totalunReadCount, message: "Notification deleted successfully" });
  } catch (error) {
    console.error("Error deleting notification:", error);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

module.exports = {
  getAllNotifications,
  markAsReadNotification,
  markAllAsRead,
  deleteNotification,
};