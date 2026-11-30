const express = require("express"); 
const { getAllPendingPayments } = require("../../controllers/customer/payment.controller");
const { paymentHistory, paymentSummary, downloadCustomerStatementPdf, getUserPayments } = require("../../controllers/common/order.controller");
const paymentRouter = express.Router();
 
paymentRouter.get("/getAllPendingPayments", getAllPendingPayments);
paymentRouter.get("/paymentHistory/:userId", paymentHistory);
paymentRouter.get("/paymentSummary/:userId", paymentSummary);
paymentRouter.get("/paymentLedger/:userId", paymentSummary);
paymentRouter.get("/statement/pdf/:userId", downloadCustomerStatementPdf);
paymentRouter.get("/downloadStatementPdf/:userId", downloadCustomerStatementPdf);
paymentRouter.get("/payments/user/:userId", getUserPayments);
 
module.exports = paymentRouter;