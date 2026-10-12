const Notification = require("../../models/notificationModel");
const User = require("../../models/userModel");
const { emitNotification } = require("../../utils/socketHandler");
const mongoose = require("mongoose");
 
// Send Notification 
const sendNotification = async (req, res) => {
  try {
    const { title, message, customerTypes } = req.body;
 
    if (!title || !message || !customerTypes) {
      return res.status(400).json({ 
        success: false, 
        message: "Title, message and customerTypes are required" 
      });
    }

    // Validate customerTypes array
    if (!Array.isArray(customerTypes) || customerTypes.length === 0) {
      return res.status(400).json({
        success: false,
        message: "customerTypes must be a non-empty array"
      });
    }

    // Validate each customerType
    const validTypes = ["Wholesaler", "Retailer"];
    const invalidTypes = customerTypes.filter(type => !validTypes.includes(type));
    if (invalidTypes.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid customerTypes: ${invalidTypes.join(", ")}. Must be 'Wholesaler' or 'Retailer'`
      });
    }

    // Fetch all users of the specified types
    const usersByType = await User.find({ customerType: { $in: customerTypes } }).select('_id');
    if (!usersByType || usersByType.length === 0) {
      return res.status(404).json({ 
        success: false, 
        message: `No users found with customerTypes: ${customerTypes.join(", ")}` 
      });
    }

    const users = usersByType.map(user => user._id);
 
    const notification = new Notification({ title, message, customerTypes });
    await notification.save();
 
    // Emit notification
    emitNotification(users, notification);
 
    res.status(201).json({
      message: 'Notification sent successfully', 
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
    const { userId } = req.params;

    if(!userId) {
      return res.status(400).json({ success: false, message: "userId is required" });
    }
    
    if(!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ success: false, message: "Invalid userId" });
    }

    const notifications = await Notification.find({ users: userId })
      .sort({ createdAt: -1 })
      .lean();

    const unreadCount = await Notification.countDocuments({ 
      users: userId, 
      readBy: { $ne: userId } 
    });

    console.log("notifications", notifications);

    notifications.forEach(notification => {
      const readByArray = (notification.readBy || []).map(id => id.toString());
      notification.isRead = readByArray.includes(userId.toString());
      console.log("isRead", notification.isRead);
    });


    res.status(200).json({ 
      success: true, 
      data: notifications, 
      unreadCount, 
      message: 'Notifications fetched successfully' 
    });
 
    
  } catch (error) {
    console.error("Error fetching all notifications:", error);
    res.status(500).json({ success: false, message: "Internal Server Error",error:error.message });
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
 
    res.status(200).json({ success: true, data: notification,message:'Notifications fetch successfully' });
  } catch (error) {
    console.error("Error fetching notification by ID:", error);
    res.status(500).json({ success: false, message: "Internal Server Error",error:error.message });
  }
};
 
// Mark Notification as Read
const markAsReadNotification = async (req, res) => {
  try {
    const { userId} = req.params
 
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ success: false, message: "Invalid userId " });
    }
 
    const notifications = await Notification.updateMany(
      { users: userId, redby: { $ne: userId }  },
      { $addToSet: { readBy: userId } }
    );
 
    if (!notifications) {
      return res.status(404).json({ success: false, message: "Notification not found for this user" });
    }
 
    res.status(200).json({ success: true, message: "Notifications marked as read", data: notifications });
  } catch (error) {
    console.error("Error marking notification as read:", error);
    res.status(500).json({ success: false, message: "Internal Server Error",error:error.message });
  }
};

// mark notification by id as read
const markNotificationByIdAsRead = async (req, res) => {
  try {
    const { notificationId ,userId} = req.params;
    
   if (!userId) {
      return res.status(400).json({ success: false, message: "userId is required" });
    }

    if (!notificationId) {
      return res.status(400).json({ success: false, message: "notificationId is required" });
    }

    if (!mongoose.Types.ObjectId.isValid(notificationId)) {
      return res.status(400).json({ success: false, message: "Invalid notification ID" });
    }

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ success: false, message: "Invalid userId" });
    }

     
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
 
    const notification = await Notification.findByIdAndUpdate(
      notificationId,
      { $addToSet: { readBy: user._id } },
      { new: true }
    );
 
    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }
 
    res.status(200).json({ success: true, message: "Notification marked as read", data: notification });
  } catch (error) {
    console.error("Error marking notification by ID as read:", error);
    res.status(500).json({ success: false, message: "Internal Server Error",error:error.message });
  }
};
 
 
module.exports = {
  markNotificationByIdAsRead,
  sendNotification,
  getAllNotifications,
  getNotificationById,
  markAsReadNotification
};