const Notification = require("../../models/notificationModel");
const User = require("../../models/userModel");
const { emitNotification } = require("../../utils/socketHandler");
const mongoose = require("mongoose");

// Helper to resolve user from string or ObjectId
const findUserByIdentifier = async (identifier) => {
  if (!identifier) return null;
  let user = null;
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    user = await User.findById(identifier);
  }
  if (!user) {
    user = await User.findOne({ userId: identifier });
  }
  return user;
};

// Send Notification 
const sendNotification = async (req, res) => {
  try {
    const { title, message } = req.body;
    let { customerTypes } = req.body;

    if (!title || !message || !customerTypes) {
      return res.status(400).json({ 
        success: false, 
        message: "Title, message and customerTypes are required" 
      });
    }

    // Safely parse customerTypes if sent as string (e.g. from FormData or query)
    if (typeof customerTypes === "string") {
      try {
        customerTypes = JSON.parse(customerTypes);
      } catch (e) {
        customerTypes = customerTypes.split(",").map((s) => s.trim());
      }
    }

    // Validate customerTypes array
    if (!Array.isArray(customerTypes) || customerTypes.length === 0) {
      return res.status(400).json({
        success: false,
        message: "customerTypes must be a non-empty array"
      });
    }

    // Normalize customer types (capitalized first letter)
    const normalizedTypes = customerTypes.map((type) => {
      const trimmed = String(type).trim();
      return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
    });

    // Validate each customerType
    const validTypes = ["Wholesaler", "Retailer"];
    const invalidTypes = normalizedTypes.filter((type) => !validTypes.includes(type));
    if (invalidTypes.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid customerTypes: ${invalidTypes.join(", ")}. Must be 'Wholesaler' or 'Retailer'`
      });
    }

    // Fetch all users of the specified types
    const typeRegexes = normalizedTypes.map((t) => new RegExp(`^${t}$`, "i"));
    const usersByType = await User.find({ customerType: { $in: typeRegexes } }).select("_id");
    const users = (usersByType || []).map((user) => user._id);

    // Optional image support (uploaded via multer or raw URL)
    let imageUrl = null;
    if (req.files?.image && req.files.image.length > 0) {
      imageUrl = req.files.image[0].path;
    } else if (req.file?.path) {
      imageUrl = req.file.path;
    } else if (req.body?.image) {
      imageUrl = req.body.image;
    }

    const notification = new Notification({
      title: title.trim(),
      message: message.trim(),
      customerTypes: normalizedTypes,
      users,
      image: imageUrl,
    });
    await notification.save();

    // Emit real-time notification to online users via Socket.io
    emitNotification(users, notification);

    res.status(201).json({
      message: "Notification sent successfully", 
      success: true, 
      data: notification,
      totalRecipients: users.length
    });
  } catch (error) {
    console.error("Error in sending notification:", error);
    res.status(500).json({ 
      success: false, 
      message: "Internal Server Error",
      error: error.message 
    });
  }
};

// Get All Notifications
const getAllNotifications = async (req, res) => {
  try {
    const rawUserId = req.params.userId || req.query.userId || req.query.id || req.user?.id;

    if (!rawUserId) {
      return res.status(400).json({ success: false, message: "userId is required" });
    }

    const user = await findUserByIdentifier(rawUserId);
    const userObjectId = user ? user._id : (mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : null);
    const customerType = user?.customerType;

    const queryConditions = [];
    if (userObjectId) {
      queryConditions.push({ users: userObjectId });
    }
    if (customerType) {
      queryConditions.push({ customerTypes: new RegExp(`^${customerType}$`, "i") });
    }

    // If neither user nor valid ObjectId found, return empty data
    if (queryConditions.length === 0) {
      return res.status(200).json({ 
        success: true, 
        data: [], 
        unreadCount: 0, 
        message: "No notifications found for this user" 
      });
    }

    const matchQuery = { $or: queryConditions };

    const notifications = await Notification.find(matchQuery)
      .sort({ createdAt: -1 })
      .lean();

    const unreadCount = await Notification.countDocuments({ 
      ...matchQuery, 
      readBy: { $ne: userObjectId } 
    });

    const userObjStr = userObjectId ? userObjectId.toString() : "";
    const rawUserIdStr = String(rawUserId);

    notifications.forEach((notification) => {
      const readByArray = (notification.readBy || []).map((id) => id.toString());
      notification.isRead = (userObjStr && readByArray.includes(userObjStr)) || readByArray.includes(rawUserIdStr);
    });

    res.status(200).json({ 
      success: true, 
      data: notifications, 
      unreadCount, 
      message: "Notifications fetched successfully" 
    });
  } catch (error) {
    console.error("Error fetching all notifications:", error);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

// Get Notification by ID
const getNotificationById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid notification ID" });
    }

    const notification = await Notification.findById(id);

    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    res.status(200).json({ success: true, data: notification, message: "Notifications fetch successfully" });
  } catch (error) {
    console.error("Error fetching notification by ID:", error);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

// Mark All Notifications as Read for User
const markAsReadNotification = async (req, res) => {
  try {
    const rawUserId = req.params.userId || req.query.userId || req.body?.userId || req.user?.id;

    if (!rawUserId) {
      return res.status(400).json({ success: false, message: "userId is required" });
    }

    const user = await findUserByIdentifier(rawUserId);
    const userObjectId = user ? user._id : (mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : null);

    if (!userObjectId) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const customerType = user?.customerType;
    const queryConditions = [{ users: userObjectId }];
    if (customerType) {
      queryConditions.push({ customerTypes: new RegExp(`^${customerType}$`, "i") });
    }

    const matchQuery = {
      $or: queryConditions,
      readBy: { $ne: userObjectId },
    };

    const result = await Notification.updateMany(
      matchQuery,
      { $addToSet: { readBy: userObjectId } }
    );

    res.status(200).json({
      success: true,
      message: "Notifications marked as read",
      data: result,
    });
  } catch (error) {
    console.error("Error marking notification as read:", error);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

// Mark specific notification by ID as read
const markNotificationByIdAsRead = async (req, res) => {
  try {
    const { notificationId } = req.params;
    const rawUserId = req.params.userId || req.query.userId || req.body?.userId || req.user?.id;
    
    if (!rawUserId) {
      return res.status(400).json({ success: false, message: "userId is required" });
    }

    if (!notificationId) {
      return res.status(400).json({ success: false, message: "notificationId is required" });
    }

    if (!mongoose.Types.ObjectId.isValid(notificationId)) {
      return res.status(400).json({ success: false, message: "Invalid notification ID" });
    }

    const user = await findUserByIdentifier(rawUserId);
    const userObjectId = user ? user._id : (mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : null);

    if (!userObjectId) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const notification = await Notification.findByIdAndUpdate(
      notificationId,
      { $addToSet: { readBy: userObjectId } },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    res.status(200).json({ success: true, message: "Notification marked as read", data: notification });
  } catch (error) {
    console.error("Error marking notification by ID as read:", error);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

module.exports = {
  markNotificationByIdAsRead,
  sendNotification,
  getAllNotifications,
  getNotificationById,
  markAsReadNotification,
};
