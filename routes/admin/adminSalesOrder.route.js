const express = require("express");
const {
  getAllSalesOrdersAdmin,
  getSalesOrderByIdAdmin,
  confirmSalesOrderAdmin,
  deleteSalesOrderAdmin,
} = require("../../controllers/admin/adminSalesOrder.controller");

const adminSalesOrderRouter = express.Router();

// 1. Fetch All Sales Orders (with pagination, search, date range, status, salesExecutiveId)
adminSalesOrderRouter.get("/", getAllSalesOrdersAdmin);
adminSalesOrderRouter.get("/getAll", getAllSalesOrdersAdmin);
adminSalesOrderRouter.get("/getAllSalesOrders", getAllSalesOrdersAdmin);

// 2. Fetch Single Sales Order Details
adminSalesOrderRouter.get("/getSalesOrderById/:orderId", getSalesOrderByIdAdmin);
adminSalesOrderRouter.get("/:orderId", getSalesOrderByIdAdmin);

// 3. Confirm (Approve / Reject) Sales Order
adminSalesOrderRouter.put("/confirmOrder/:salesOrderId", confirmSalesOrderAdmin);
adminSalesOrderRouter.put("/approve/:salesOrderId", (req, res, next) => {
  req.body.status = "approved";
  confirmSalesOrderAdmin(req, res, next);
});
adminSalesOrderRouter.put("/reject/:salesOrderId", (req, res, next) => {
  req.body.status = "rejected";
  confirmSalesOrderAdmin(req, res, next);
});

// 4. Delete Sales Order
adminSalesOrderRouter.delete("/deleteOrder/:salesOrderId", deleteSalesOrderAdmin);
adminSalesOrderRouter.delete("/:salesOrderId", deleteSalesOrderAdmin);

module.exports = adminSalesOrderRouter;
