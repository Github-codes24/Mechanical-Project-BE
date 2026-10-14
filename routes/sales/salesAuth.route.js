const express = require("express");
const salesAuthRouter = express.Router();
const salesAuthController = require("../../controllers/sales/salesAuth.controller");
const salesAccountController = require("../../controllers/sales/salesAccount.controller");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");

// 1. Sign In (Login with Email/Mobile + Plain Text Password)
salesAuthRouter.post("/login", salesAuthController.login);

// 2. Forgot Password (Request 4-digit OTP)
salesAuthRouter.post("/forgot-password", salesAuthController.forgotPassword);
salesAuthRouter.post("/forgotPassword", salesAuthController.forgotPassword);

// 3. Verify OTP
salesAuthRouter.post("/verify-otp", salesAuthController.verifyOtp);
salesAuthRouter.post("/verifyOtp", salesAuthController.verifyOtp);

// 4. Reset Password (Unauthenticated, requires verified OTP)
salesAuthRouter.post("/reset-password", salesAuthController.resetPassword);
salesAuthRouter.post("/resetPassword", salesAuthController.resetPassword);
salesAuthRouter.put("/reset-password", salesAuthController.resetPassword);
salesAuthRouter.put("/resetPassword", salesAuthController.resetPassword);

// 5. Change Password (Authenticated, requires JWT Token)
salesAuthRouter.put("/change-password", verifySalesExecutiveToken, salesAccountController.changePassword);
salesAuthRouter.post("/change-password", verifySalesExecutiveToken, salesAccountController.changePassword);
salesAuthRouter.put("/changePassword", verifySalesExecutiveToken, salesAccountController.changePassword);
salesAuthRouter.post("/changePassword", verifySalesExecutiveToken, salesAccountController.changePassword);

module.exports = salesAuthRouter;
