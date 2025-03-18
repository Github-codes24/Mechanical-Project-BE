const express = require("express");
const adminRouter = express.Router();
const adminController = require("../controllers/adminController");

// Admin Routes
adminRouter.post("/register", adminController.register);
adminRouter.post("/login", adminController.login);
adminRouter.post("/verify-otp", adminController.verifyOtp);
adminRouter.put("/update", adminController.updateAdmin);
adminRouter.post("/send-otp", adminController.sendOtp);
adminRouter.post("/verify-reset-otp", adminController.verifyResetOtp);
adminRouter.post("/reset-password", adminController.resetPassword);

module.exports = adminRouter;