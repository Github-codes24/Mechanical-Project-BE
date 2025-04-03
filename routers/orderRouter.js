const express = require("express"); 
const { createOrder, orderHistory, confirmOrder, editOrder, addOrder, getAllOrders } = require("../controllers/orderController");
const userOrderRouter = express.Router();
const adminOrderRouter = express.Router();
 
userOrderRouter.post("/createOrder", createOrder);
userOrderRouter.get("/orderHistory/:userId", orderHistory);
userOrderRouter.post('/confirmOrder',confirmOrder)
adminOrderRouter.post("/addOrder", addOrder);
adminOrderRouter.put("/editOrder", editOrder);
adminOrderRouter.get("/getAllOrders",getAllOrders);

 
module.exports = {userOrderRouter,adminOrderRouter};