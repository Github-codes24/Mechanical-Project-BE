const express = require("express"); 
const {  getAllPendingPayments } = require("../../controllers/sales/payment.controller");
const paymentRouter = express.Router();
 
paymentRouter.get("/getAllPendingPayments", getAllPendingPayments);
 
module.exports = paymentRouter;