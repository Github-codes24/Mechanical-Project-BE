const express = require("express");
const salesAuthRouter = express.Router();
const salesAuthController = require("../../controllers/sales/salesAuth.controller");

// 1. Sign In (Login with Email/Mobile + Plain Text Password)
salesAuthRouter.post("/login", salesAuthController.login);

// 2. Forgot Password (Request 4-digit OTP)
salesAuthRouter.post("/forgot-password", salesAuthController.forgotPassword);
salesAuthRouter.post("/forgotPassword", salesAuthController.forgotPassword);

// 3. Verify OTP
salesAuthRouter.post("/verify-otp", salesAuthController.verifyOtp);
salesAuthRouter.post("/verifyOtp", salesAuthController.verifyOtp);

// 4. Reset Password
salesAuthRouter.post("/reset-password", salesAuthController.resetPassword);
salesAuthRouter.post("/resetPassword", salesAuthController.resetPassword);
salesAuthRouter.put("/reset-password", salesAuthController.resetPassword);
salesAuthRouter.put("/resetPassword", salesAuthController.resetPassword);

module.exports = salesAuthRouter;
