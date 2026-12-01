const express = require("express");
const multer = require("multer");
const { storage } = require("../../utils/cloudinary");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");
const {
  getCustomerPaymentSummary,
  createSalesPayment,
  getSalesExecutivePayments,
  getSalesPaymentDetails,
} = require("../../controllers/sales/salesPayment.controller");
const { getFormCustomers } = require("../../controllers/sales/salesOrder.controller");

const salesPaymentRouter = express.Router();
const upload = multer({ storage });

const paymentUpload = (req, res, next) => {
  upload.any()(req, res, (err) => {
    if (err) {
      console.error("Payment file upload warning:", err.message);
      // Even if upload has an error, don't crash with 500, return a clean 400
      return res.status(400).json({
        success: false,
        message: err.message || "File upload failed",
      });
    }
    next();
  });
};

// All payment endpoints require Sales Executive JWT token
salesPaymentRouter.use(verifySalesExecutiveToken);

// 1. Customer Payment Summary (Shows Gross, Under Review & Net Outstanding for Create Screen)
salesPaymentRouter.get("/customer-summary/:customerId", getCustomerPaymentSummary);
salesPaymentRouter.get("/form/customer-outstanding/:customerId", getCustomerPaymentSummary);

// 1.1 Form Helper: Select Approved & Non-blocked Customer Dropdown for Payments
salesPaymentRouter.get("/form/customers", getFormCustomers);
salesPaymentRouter.get("/customers", getFormCustomers);

// 2. Submit Payment (Multipart upload support)
salesPaymentRouter.post("/create", paymentUpload, createSalesPayment);
salesPaymentRouter.post("/add", paymentUpload, createSalesPayment);
salesPaymentRouter.post("/", paymentUpload, createSalesPayment);

// 3. Payment List Screen (Tabs: All, Pending, Approved, Rejected - assigned customers + created by executive)
salesPaymentRouter.get("/", getSalesExecutivePayments);

// 4. Payment Details Screen
salesPaymentRouter.get("/details/:paymentId", getSalesPaymentDetails);
salesPaymentRouter.get("/:paymentId", getSalesPaymentDetails);

module.exports = salesPaymentRouter;
