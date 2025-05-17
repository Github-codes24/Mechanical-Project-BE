const Notification = require("../models/notificationModel");
const User = require("../models/userModel");
const { emitNotification } = require("../utils/socketHandler");
const mongoose = require("mongoose");
 
// Send Notification 
const sendNotification = async (req, res) => {
  try {
    let { title, message, users, } = req.body;
 
    if (!title || !message || !users) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }
 
    // Parse `users` (Ensure it's an array)
    if (typeof users === "string") {
      users = JSON.parse(users);
    }
 
    if (!Array.isArray(users) || users.length === 0) {
      return res.status(400).json({ success: false, message: "Users must be an array of user IDs" });
    }
 
       // Check if all participant IDs are valid
       const isInvalidId = users.some((id) => !mongoose.Types.ObjectId.isValid(id));
       if (isInvalidId) {
         return res.status(400).json({
           message: "Some IDs in participants are invalid",
           success: false,
         });
       }
    
       // Validate if all participant IDs exist in the User collection
       const existingUsers = await User.find({ _id: { $in: users } });
       if (existingUsers.length !== users.length) {
         return res.status(400).json({
           message: "One or more participant IDs are invalid.",
           status: false,
         });
       }
    users = users.map(user => new mongoose.Types.ObjectId(user));
 
    const notification = new Notification({ title, message, users });
    await notification.save();
 
    // Emit notification
    emitNotification(users, notification);
 
    res.status(201).json({message:'notification send successfully', success: true, data: notification });
  } catch (error) {
    console.error("Error in sending notification:", error);
    res.status(500).json({ success: false, message: "Internal Server Error",error:error.message });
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