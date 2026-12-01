const express = require("express");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");
const {
  getDashboardData,
  getCustomersOutstanding,
  getAllCustomers,
} = require("../../controllers/sales/salesDashboard.controller");
const {
  getSalesExecutiveOrders,
} = require("../../controllers/sales/salesOrder.controller");

const salesDashboardRouter = express.Router();

// All dashboard endpoints require a valid Sales Executive JWT token
salesDashboardRouter.use(verifySalesExecutiveToken);

// 1. Consolidated Dashboard Endpoint (Orders & customers scoped to assigned customers + executive)
salesDashboardRouter.get("/", getDashboardData);

// 2. Customer's Outstanding View All Screen (with search & pagination)
salesDashboardRouter.get("/customers-outstanding", getCustomersOutstanding);
salesDashboardRouter.get("/outstanding", getCustomersOutstanding);

// 3. Customers View All Screen (with search & pagination)
salesDashboardRouter.get("/customers", getAllCustomers);

// 4. Orders View All Screen (orders of assigned customers + created by this Sales Executive)
salesDashboardRouter.get("/orders", getSalesExecutiveOrders);

module.exports = salesDashboardRouter;
