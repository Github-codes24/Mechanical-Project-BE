const express = require("express");
const multer = require("multer");
const { storage } = require("../../utils/cloudinary");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");
const {
  getAllCustomers,
  getCustomersOutstanding,
} = require("../../controllers/sales/salesDashboard.controller");
const {
  getCustomerTypes,
  sendCustomerOtp,
  verifyCustomerOtp,
  createCustomer,
  getCustomerDetails,
  updateCustomer,
} = require("../../controllers/sales/salesCustomer.controller");

const salesCustomerRouter = express.Router();
const upload = multer({ storage });

const customerUpload = upload.fields([
  { name: "image", maxCount: 1 },
  { name: "aadhaarFront", maxCount: 1 },
  { name: "aadhaarBack", maxCount: 1 },
  { name: "shopImage", maxCount: 1 },
  { name: "shopPhoto", maxCount: 1 },
]);

// All customer endpoints require sales executive authentication
salesCustomerRouter.use(verifySalesExecutiveToken);

// 1. Customer Directory (Customers Tab / View All)
salesCustomerRouter.get("/", getAllCustomers);

// 2. Customer Outstanding View All
salesCustomerRouter.get("/outstanding", getCustomersOutstanding);

// 3. Dropdown Helper: Customer Types
salesCustomerRouter.get("/customer-types", getCustomerTypes);

// 4. Contact Number OTP Verification Flow
salesCustomerRouter.post("/send-otp", sendCustomerOtp);
salesCustomerRouter.post("/sendOtp", sendCustomerOtp);
salesCustomerRouter.post("/verify-otp", verifyCustomerOtp);
salesCustomerRouter.post("/verifyOtp", verifyCustomerOtp);

// 5. Add / Create Customer (Multipart with Cloudinary)
salesCustomerRouter.post("/create", customerUpload, createCustomer);
salesCustomerRouter.post("/add", customerUpload, createCustomer);

// 6. Customer Details View (with outstanding balance and past orders)
salesCustomerRouter.get("/details/:customerId", getCustomerDetails);
salesCustomerRouter.get("/:customerId", getCustomerDetails);

// 7. Edit / Update Customer
salesCustomerRouter.put("/update/:customerId", customerUpload, updateCustomer);
salesCustomerRouter.put("/:customerId", customerUpload, updateCustomer);

module.exports = salesCustomerRouter;
