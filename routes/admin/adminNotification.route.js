const express = require("express");
const {
  getAllNotifications,
  markAsReadNotification,
  markAllAsRead,
  deleteNotification,
} = require("../../controllers/admin/adminNotification.controller");

const adminNotificationsRouter = express.Router();

adminNotificationsRouter.get("/getAllNotifications", getAllNotifications);
adminNotificationsRouter.get("/", getAllNotifications);
adminNotificationsRouter.put("/mark-all-as-read", markAllAsRead);
adminNotificationsRouter.put("/mark-as-read/:notificationId", markAsReadNotification);
adminNotificationsRouter.delete("/delete/:notificationId", deleteNotification);

module.exports = { adminNotificationsRouter };