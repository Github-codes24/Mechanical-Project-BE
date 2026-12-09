const express = require("express");
const {
  registerUser,
  getCustomerTypes,
  loginUser,
  refreshCustomerToken,
  checkCustomerStatus,
  logoutCustomer,
  updateUser,
  getUserById,
  submitKYC,
  getAllUsers,
  getAllUsersWithSpecificFields,
  getAdminUserById,
  adminUpdateUser,
  deleteUser,
  adminAddUser,
  adminUserBlockUnblock,
  getAllUsersList,
  assignExecutivesToWholesaler,
  unassignExecutiveFromWholesaler,
  getAvailableExecutivesForWholesaler,
} = require("../../controllers/customer/customer.controller");
const { verifyCustomerToken, injectCustomerUserId, applyCustomerIdentityLock } = require("../../middleware/customerAuth.middleware");
const multer = require("multer");
const { storage } = require("../../utils/cloudinary");
const upload = multer({ storage });

const userRouter = express.Router();
const adminUserRouter = express.Router();
applyCustomerIdentityLock(userRouter);

// Public Customer App Auth Endpoints
userRouter.post("/register", registerUser);
userRouter.post("/login", loginUser);
userRouter.post("/refresh-token", refreshCustomerToken);

// Protected Customer App Endpoints (Access Token Required; :userId in URL is optional)
userRouter.get("/check-status", verifyCustomerToken, checkCustomerStatus);
userRouter.get("/kyc-status", verifyCustomerToken, checkCustomerStatus);
userRouter.post("/logout", verifyCustomerToken, logoutCustomer);
userRouter.put("/update", verifyCustomerToken, injectCustomerUserId, upload.fields([{ name: "image" }]), updateUser);
userRouter.put("/update/:userId", verifyCustomerToken, injectCustomerUserId, upload.fields([{ name: "image" }]), updateUser);
userRouter.put("/profile", verifyCustomerToken, injectCustomerUserId, upload.fields([{ name: "image" }]), updateUser);
userRouter.get("/getUserById", verifyCustomerToken, injectCustomerUserId, getUserById);
userRouter.get("/getUserById/:userId", verifyCustomerToken, injectCustomerUserId, getUserById);
userRouter.get("/profile", verifyCustomerToken, injectCustomerUserId, getUserById);
userRouter.post(
  "/createKYC",
  verifyCustomerToken,
  injectCustomerUserId,
  upload.fields([
    { name: "aadhaarFront", maxCount: 1 },
    { name: "aadhaarBack", maxCount: 1 },
    { name: "shopPhoto", maxCount: 1 },
  ]),
  submitKYC,
);
adminUserRouter.get("/getAllUsersWithSpecificFields", getAllUsersWithSpecificFields);

adminUserRouter.get("/getAllUsers", getAllUsers);
adminUserRouter.get("/getUserById/:userId", getAdminUserById);

adminUserRouter.post(
  "/addUser",
  upload.fields([
    { name: "image", maxCount: 1 },
    { name: "aadhaarFront", maxCount: 1 },
    { name: "aadhaarBack", maxCount: 1 },
    { name: "shopPhoto", maxCount: 1 },
  ]),
  adminAddUser,
);

// getCustomerTypes is used to fetch the customer types for the user registration form
adminUserRouter.get("/getCustomerTypes", getCustomerTypes);

adminUserRouter.put(
  "/update/:userDocId",
  upload.fields([
    { name: "image", maxCount: 1 },
    { name: "aadhaarFront", maxCount: 1 },
    { name: "aadhaarBack", maxCount: 1 },
    { name: "shopPhoto", maxCount: 1 },
  ]),
  adminUpdateUser,
);
adminUserRouter.delete("/delete/:userId", deleteUser);
adminUserRouter.put("/blockUnblock/:userId", adminUserBlockUnblock);
adminUserRouter.get("/getAllUsersList", getAllUsersList);

// Executive Assignment Routes for Wholesalers
adminUserRouter.get("/:userId/available-executives", getAvailableExecutivesForWholesaler);
adminUserRouter.post("/:userId/executives", assignExecutivesToWholesaler);
adminUserRouter.delete("/:userId/executives/:executiveId", unassignExecutiveFromWholesaler);

module.exports = { userRouter, adminUserRouter };
