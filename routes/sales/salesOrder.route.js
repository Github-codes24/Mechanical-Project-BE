const express = require("express");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");
const {
  getFormCustomers,
  getFormCategories,
  getFormProducts,
  createSalesOrder,
  getSalesOrderDetails,
  getSalesExecutiveOrders,
} = require("../../controllers/sales/salesOrder.controller");

const salesOrderRouter = express.Router();

// Require Sales Executive JWT token for all order actions
salesOrderRouter.use(verifySalesExecutiveToken);

// 1. Form Helper: Customer Selector Dropdown (Searchable)
salesOrderRouter.get("/form/customers", getFormCustomers);

// 2. Form Helper: Product Categories Dropdown (Searchable)
salesOrderRouter.get("/form/categories", getFormCategories);

// 3. Form Helper: Products Selector Dropdown (Searchable with Stock Status)
salesOrderRouter.get("/form/products", getFormProducts);

// 4. Create Order Endpoint
salesOrderRouter.post("/create", createSalesOrder);
salesOrderRouter.post("/createOrder", createSalesOrder);
salesOrderRouter.post("/", createSalesOrder);

// 5. Order Details Screen View
salesOrderRouter.get("/details/:orderId", getSalesOrderDetails);

// 6. Orders List (All / Pending / Approved / Rejected)
salesOrderRouter.get("/", getSalesExecutiveOrders);

// 7. Fallback to order details for /:orderId
salesOrderRouter.get("/:orderId", getSalesOrderDetails);

module.exports = salesOrderRouter;
