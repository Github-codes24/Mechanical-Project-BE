const express = require("express");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");
const salesAccountController = require("../../controllers/sales/salesAccount.controller");

const salesAccountRouter = express.Router();

// Apply auth middleware to all sales account routes (Token is required)
salesAccountRouter.use(verifySalesExecutiveToken);

// 1. Get My Profile / Account Details
salesAccountRouter.get("/profile", salesAccountController.getProfile);
salesAccountRouter.get("/my-profile", salesAccountController.getProfile);
salesAccountRouter.get("/", salesAccountController.getProfile);

// 2. Change Password (Token required via verifySalesExecutiveToken)
salesAccountRouter.put("/change-password", salesAccountController.changePassword);
salesAccountRouter.post("/change-password", salesAccountController.changePassword);
salesAccountRouter.put("/changePassword", salesAccountController.changePassword);
salesAccountRouter.post("/changePassword", salesAccountController.changePassword);

// 3. Logout
salesAccountRouter.post("/logout", salesAccountController.logout);

module.exports = salesAccountRouter;
