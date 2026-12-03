const express = require("express");
const { storage } = require("../../utils/cloudinary");
const multer = require("multer");
const upload = multer({ storage });
const {
  sendNotification,
  getAllNotifications,
  getNotificationById,
  markAsReadNotification,
  markNotificationByIdAsRead
} = require("../../controllers/common/notification.controller");
 
const userNotificationRouter = express.Router();
const adminNotificationRouter = express.Router();
const { applyCustomerIdentityLock } = require("../../middleware/customerAuth.middleware");
applyCustomerIdentityLock(userNotificationRouter);
 
adminNotificationRouter.post("/send", upload.fields([{ name: 'image' }]), sendNotification);
userNotificationRouter.get("/getAllNotifications/:userId", getAllNotifications);
userNotificationRouter.get("/getAllNotifications", getAllNotifications);
userNotificationRouter.get("/getNotificationById/:id", getNotificationById);
userNotificationRouter.put("/mark-as-read/:userId", markAsReadNotification);
userNotificationRouter.put("/mark-as-read", markAsReadNotification);
userNotificationRouter.put("/markNotificationByIdAsRead/:userId/:notificationId", markNotificationByIdAsRead);
userNotificationRouter.put("/markNotificationByIdAsRead/:notificationId", markNotificationByIdAsRead);
 
module.exports = { adminNotificationRouter, userNotificationRouter };
