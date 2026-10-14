const express = require("express");
const multer = require("multer");
const { storage } = require("../../utils/cloudinary");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");
const salesAccountController = require("../../controllers/sales/salesAccount.controller");

const upload = multer({ storage });
const salesAccountRouter = express.Router();

// Apply auth middleware to all account routes
salesAccountRouter.use(verifySalesExecutiveToken);

// 1. Get My Profile / Account Details
salesAccountRouter.get("/profile", salesAccountController.getProfile);
salesAccountRouter.get("/my-profile", salesAccountController.getProfile);
salesAccountRouter.get("/", salesAccountController.getProfile);

// 2. Update Profile & Avatar Image
salesAccountRouter.put(
  "/update-profile",
  upload.fields([{ name: "image", maxCount: 1 }]),
  salesAccountController.updateProfile
);
salesAccountRouter.put(
  "/profile",
  upload.fields([{ name: "image", maxCount: 1 }]),
  salesAccountController.updateProfile
);

// 3. Change Password
salesAccountRouter.put("/change-password", salesAccountController.changePassword);
salesAccountRouter.put("/changePassword", salesAccountController.changePassword);

// 4. Logout
salesAccountRouter.post("/logout", salesAccountController.logout);

module.exports = salesAccountRouter;
