const express = require("express"); 
const { createOrder, orderHistory, confirmOrder, editOrder, addOrder, getAllOrders,
   addOrderPayment, addOrderWithTaxPayment, addOrderWithoutTaxPayment, getAllPayments, getParticularPayment, 
   approveCustomerPayment, rejectCustomerPayment,
   deleteOrderPayment, getUserOrderIds, orderSummary, invoice,
  checkInvoiceNumber,
  updateInvoiceDetails,
  downloadInvoicePdf,
  generateOrderInvoiceManual,
  downloadSampleInvoicePdf,
  generateCustomInvoicePdf,
  downloadOrViewPaymentSlipPdf,
  getPaymentSlipDetails,
  updateAndGeneratePaymentSlip,
  generatePaymentSlipManual,
  downloadSamplePaymentSlipPdf,
  generateCustomPaymentSlipPdf,
  createCustomInvoice, viewOrderSummaryDetails, paymentSlip, paymentHistory,
   paymentSummary, downloadCustomerStatementPdf,
   getProductFromOrderHistory, userOrderSummary, getOrderById, getAllPendingPayments, deleteOrder, getAllPaymentSlips,
   getAllOrdersOverview, getAllUsersFromPayments, getUserPayments, getAllUsersPayments, 
   getAllDummyOrders,
   deleteDummyOrder,
   getDummyOrderById} = require("../../controllers/common/order.controller");
const userOrderRouter = express.Router();
const adminOrderRouter = express.Router();
const { applyCustomerIdentityLock } = require("../../middleware/customerAuth.middleware");

// Enforce authenticated customer's token ID on all Customer App order & ledger routes
applyCustomerIdentityLock(userOrderRouter);
 
userOrderRouter.post("/createOrder", createOrder);
userOrderRouter.get("/orderHistory", orderHistory);
userOrderRouter.get("/orderHistory/:userId", orderHistory);
adminOrderRouter.put('/confirmOrder/:dummyOrderId',confirmOrder)
adminOrderRouter.post("/addOrder", addOrder);
adminOrderRouter.put("/editOrder/:orderId", editOrder);
adminOrderRouter.get("/getAllOrders",getAllOrders);
adminOrderRouter.get("/getAllDummyOrders",getAllDummyOrders);
adminOrderRouter.delete("/deleteDummyOrder/:dummyOrderId",deleteDummyOrder);
adminOrderRouter.get("/getOrderSummary",orderSummary);
adminOrderRouter.get("/invoice/:orderId",invoice);
adminOrderRouter.get("/invoice-pdf/:orderId", downloadInvoicePdf);
adminOrderRouter.post("/invoice/generate/:orderId", generateOrderInvoiceManual);
adminOrderRouter.get("/sample-invoice-pdf", downloadSampleInvoicePdf);
adminOrderRouter.post("/generate-custom-invoice-pdf", generateCustomInvoicePdf);
adminOrderRouter.get("/payment-slip/:paymentId", downloadOrViewPaymentSlipPdf);
adminOrderRouter.get("/payment-slip-details/:paymentId", getPaymentSlipDetails);
adminOrderRouter.put("/payment-slip/:paymentId", updateAndGeneratePaymentSlip);
adminOrderRouter.post("/payment-slip/generate/:paymentId", generatePaymentSlipManual);
adminOrderRouter.get("/sample-payment-slip-pdf", downloadSamplePaymentSlipPdf);
adminOrderRouter.post("/generate-custom-payment-slip-pdf", generateCustomPaymentSlipPdf);
userOrderRouter.get("/invoice-pdf/:orderId", downloadInvoicePdf);
userOrderRouter.get("/payment-slip/:paymentId", downloadOrViewPaymentSlipPdf);
adminOrderRouter.get("/checkInvoiceNumber", checkInvoiceNumber);
adminOrderRouter.put("/updateInvoiceDetails/:orderId", updateInvoiceDetails);
adminOrderRouter.post("/createCustomInvoice", createCustomInvoice);
adminOrderRouter.get("/getOrderSummuryById/:orderId",viewOrderSummaryDetails);
userOrderRouter.get('/paymentSlip/:orderId',paymentSlip)
userOrderRouter.get('/paymentHistory',paymentHistory)
userOrderRouter.get('/paymentHistory/:userId',paymentHistory)
userOrderRouter.get('/paymentSummary',paymentSummary)
userOrderRouter.get('/paymentSummary/:userId',paymentSummary)
userOrderRouter.get('/paymentLedger',paymentSummary)
userOrderRouter.get('/paymentLedger/:userId',paymentSummary)
userOrderRouter.get('/statement/pdf', downloadCustomerStatementPdf)
userOrderRouter.get('/statement/pdf/:userId', downloadCustomerStatementPdf)
userOrderRouter.get('/downloadStatementPdf', downloadCustomerStatementPdf)
userOrderRouter.get('/downloadStatementPdf/:userId', downloadCustomerStatementPdf)
userOrderRouter.get('/payments/user',getUserPayments)
userOrderRouter.get('/payments/user/:userId',getUserPayments)
userOrderRouter.get("/getOrderProductDetails/:orderId/:productId", getProductFromOrderHistory);
userOrderRouter.get('/order-summary/:orderId',userOrderSummary)
adminOrderRouter.get('/getOrderById/:orderId',getOrderById)
adminOrderRouter.get('/getDummyOrderById/:dummyOrderId',getDummyOrderById)
userOrderRouter.get('/getAllPendingAmount',getAllPendingPayments)
userOrderRouter.get('/getAllPendingAmount/:userId',getAllPendingPayments)
adminOrderRouter.delete('/deleteOrder/:orderId', deleteOrder)
userOrderRouter.get('/getAllPaymentSlips',getAllPaymentSlips)
userOrderRouter.get('/getAllPaymentSlips/:userId',getAllPaymentSlips)
userOrderRouter.get("/getAllOrdersOverview",getAllOrdersOverview);
userOrderRouter.get("/getAllOrdersOverview/:userId",getAllOrdersOverview);

adminOrderRouter.get("/getUserOrderIds/:userId", getUserOrderIds);

// Payment routes
adminOrderRouter.post("/addOrderPayment", addOrderPayment);
adminOrderRouter.post("/addOrderWithTaxPayment", addOrderWithTaxPayment);
adminOrderRouter.post("/addOrderWithoutTaxPayment", addOrderWithoutTaxPayment);
adminOrderRouter.get("/getAllPayments", getAllPayments);
adminOrderRouter.get("/getParticularPayment/:paymentId", getParticularPayment);
// adminOrderRouter.put("/updateOrderPayment/:paymentId", updateOrderPayment);
adminOrderRouter.put("/payments/approve/:paymentId", approveCustomerPayment);
adminOrderRouter.put("/payments/reject/:paymentId", rejectCustomerPayment);
adminOrderRouter.delete("/deleteOrderPayment/:paymentId", deleteOrderPayment);

// Payment routes
adminOrderRouter.get('/payments/users', getAllUsersFromPayments);
adminOrderRouter.get('/payments/user/:userId', getUserPayments);
// Admin route to get all users' payments
adminOrderRouter.get('/payments/all', getAllUsersPayments);

module.exports = {userOrderRouter,adminOrderRouter};