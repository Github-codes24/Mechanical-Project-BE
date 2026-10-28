const express = require("express");
const {
  registerUser,
  getCustomerTypes,
  loginUser,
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
const multer = require("multer");
const { storage } = require("../../utils/cloudinary");
const upload = multer({ storage });

const userRouter = express.Router();
const adminUserRouter = express.Router();   

userRouter.post("/register", registerUser);
userRouter.post("/login", loginUser);
userRouter.put("/update/:userId",upload.fields([{ name: 'image' }]), updateUser);
userRouter.get("/getUserById/:userId",getUserById);
userRouter.post("/createKYC", upload.fields([
    { name: 'aadhaarFront', maxCount: 1 },
    { name: 'aadhaarBack', maxCount: 1 },
    { name: 'shopPhoto', maxCount: 1 }
]),submitKYC);
adminUserRouter.get("/getAllUsersWithSpecificFields",getAllUsersWithSpecificFields);

adminUserRouter.get("/getAllUsers",getAllUsers);
adminUserRouter.get("/getUserById/:userId",getAdminUserById);

adminUserRouter.post("/addUser",upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'aadhaarFront', maxCount: 1 },
    { name: 'aadhaarBack', maxCount: 1 },
    { name: 'shopPhoto', maxCount: 1 }]), adminAddUser);


// getCustomerTypes is used to fetch the customer types for the user registration form
adminUserRouter.get("/getCustomerTypes", getCustomerTypes);

adminUserRouter.put("/update/:userDocId",upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'aadhaarFront', maxCount: 1 },
    { name: 'aadhaarBack', maxCount: 1 },
    { name: 'shopPhoto', maxCount: 1 }]),adminUpdateUser);
adminUserRouter.delete("/delete/:userId",deleteUser);    
adminUserRouter.put("/blockUnblock/:userId",adminUserBlockUnblock);  
adminUserRouter.get("/getAllUsersList",getAllUsersList);

// Executive Assignment Routes for Wholesalers
adminUserRouter.get("/:userId/available-executives", getAvailableExecutivesForWholesaler);
adminUserRouter.post("/:userId/executives", assignExecutivesToWholesaler);
adminUserRouter.delete("/:userId/executives/:executiveId", unassignExecutiveFromWholesaler);

module.exports = {userRouter,adminUserRouter};
