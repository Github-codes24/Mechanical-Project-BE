const express = require("express");
const { registerUser, loginUser, updateUser } = require("../controllers/userController");
 

const userRouter = express.Router();

userRouter.post("/register", registerUser);
userRouter.post("/login", loginUser);
userRouter.put("/update/:userId", updateUser);

module.exports = userRouter;
