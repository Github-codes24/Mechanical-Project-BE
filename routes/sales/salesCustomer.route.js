const express = require("express");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");
const {
  getAllCustomers,
  getCustomersOutstanding,
} = require("../../controllers/sales/salesDashboard.controller");

const salesCustomerRouter = express.Router();

salesCustomerRouter.use(verifySalesExecutiveToken);

// All Customers directory
salesCustomerRouter.get("/", getAllCustomers);

// Outstanding customers
salesCustomerRouter.get("/outstanding", getCustomersOutstanding);

module.exports = salesCustomerRouter;
