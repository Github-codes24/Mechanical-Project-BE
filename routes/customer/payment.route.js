const express = require("express"); 
const { getAllPendingPayments } = require("../../controllers/customer/payment.controller");
const { paymentHistory, paymentSummary, getUserPayments } = require("../../controllers/common/order.controller");
const paymentRouter = express.Router();
 
paymentRouter.get("/getAllPendingPayments", getAllPendingPayments);
paymentRouter.get("/paymentHistory/:userId", paymentHistory);
paymentRouter.get("/paymentSummary/:userId", paymentSummary);
paymentRouter.get("/paymentLedger/:userId", paymentSummary);
paymentRouter.get("/payments/user/:userId", getUserPayments);
 
module.exports = paymentRouter;