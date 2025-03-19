const express = require("express");
const { registerUser, loginUser, updateUser, getUserById } = require("../controllers/userController");
 const multer = require("multer");
 const { storage } = require("../utils/cloudinary");
 const upload = multer({ storage });

const userRouter = express.Router();

userRouter.post("/register", registerUser);
userRouter.post("/login", loginUser);
userRouter.put("/update/:userId",upload.fields([{ name: 'image' }]), updateUser);
userRouter.get("/getUserById/:userId",getUserById);

module.exports = userRouter;
