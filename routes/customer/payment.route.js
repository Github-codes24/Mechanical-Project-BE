const express = require("express"); 
const { getAllPendingPayments } = require("../../controllers/customer/payment.controller");
const {
  paymentHistory,
  paymentSummary,
  downloadCustomerStatementPdf,
  getUserPayments,
  downloadOrViewPaymentSlipPdf,
  downloadInvoicePdf,
} = require("../../controllers/common/order.controller");
const paymentRouter = express.Router();
const { applyCustomerIdentityLock } = require("../../middleware/customerAuth.middleware");

applyCustomerIdentityLock(paymentRouter);
 
paymentRouter.get("/getAllPendingPayments", getAllPendingPayments);
paymentRouter.get("/paymentHistory", paymentHistory);
paymentRouter.get("/paymentHistory/:userId", paymentHistory);
paymentRouter.get("/paymentSummary", paymentSummary);
paymentRouter.get("/paymentSummary/:userId", paymentSummary);
paymentRouter.get("/paymentLedger", paymentSummary);
paymentRouter.get("/paymentLedger/:userId", paymentSummary);
paymentRouter.get("/statement/pdf", downloadCustomerStatementPdf);
paymentRouter.get("/statement/pdf/:userId", downloadCustomerStatementPdf);
paymentRouter.get("/downloadStatementPdf", downloadCustomerStatementPdf);
paymentRouter.get("/downloadStatementPdf/:userId", downloadCustomerStatementPdf);
paymentRouter.get("/payments/user", getUserPayments);
paymentRouter.get("/payments/user/:userId", getUserPayments);
paymentRouter.get("/payment-slip/:paymentId", downloadOrViewPaymentSlipPdf);
paymentRouter.get("/invoice-pdf/:orderId", downloadInvoicePdf);
 
module.exports = paymentRouter;