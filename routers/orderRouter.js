const express = require("express"); 
const { createOrder, orderHistory } = require("../controllers/orderController");
const userOrderRouter = express.Router();
 
userOrderRouter.post("/createOrder", createOrder);
userOrderRouter.get("/orderHistory/:userId", orderHistory);
 
module.exports = userOrderRouter;