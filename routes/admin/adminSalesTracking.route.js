const express = require("express");
const {
  getLiveActiveFleet,
} = require("../../controllers/admin/adminSalesTracking.controller");

const adminSalesTrackingRouter = express.Router();

// 1. Fetch Live Fleet Overview
adminSalesTrackingRouter.get("/live", getLiveActiveFleet);
adminSalesTrackingRouter.get("/fleet", getLiveActiveFleet);
adminSalesTrackingRouter.get("/", getLiveActiveFleet);

module.exports = adminSalesTrackingRouter;
