const express = require("express"); 
const { createOrder, orderHistory, confirmOrder, editOrder, addOrder, getAllOrders, orderSummary, invoice,viewOrderSummary } = require("../controllers/orderController");
const userOrderRouter = express.Router();
const adminOrderRouter = express.Router();
 
userOrderRouter.post("/createOrder", createOrder);
userOrderRouter.get("/orderHistory/:userId", orderHistory);
userOrderRouter.post('/confirmOrder',confirmOrder)
adminOrderRouter.post("/addOrder", addOrder);
adminOrderRouter.put("/editOrder/:orderId", editOrder);
adminOrderRouter.get("/getAllOrders",getAllOrders);
adminOrderRouter.get("/getOrderSummary",orderSummary);
adminOrderRouter.get("/invoice/:orderId",invoice);
adminOrderRouter.get("/getOrderSummuryById/:orderId",viewOrderSummary);
 
module.exports = {userOrderRouter,adminOrderRouter};