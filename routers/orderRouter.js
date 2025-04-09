const express = require("express"); 
const { createOrder, orderHistory, confirmOrder, editOrder, addOrder, getAllOrders, orderSummary, invoice, viewOrderSummaryDetails } = require("../controllers/orderController");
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
adminOrderRouter.get("/getOrderSummuryById/:orderId",viewOrderSummaryDetails);
 
module.exports = {userOrderRouter,adminOrderRouter};