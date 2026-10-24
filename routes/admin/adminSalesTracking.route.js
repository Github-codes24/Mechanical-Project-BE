const express = require("express");
const {
  getLiveActiveFleet,
  getRouteHistoryExecutives,
  getRouteHistory,
} = require("../../controllers/admin/adminSalesTracking.controller");

const adminSalesTrackingRouter = express.Router();

// 1. Fetch Live Fleet Overview (Screen 1 Live Tracking)
adminSalesTrackingRouter.get("/live", getLiveActiveFleet);
adminSalesTrackingRouter.get("/fleet", getLiveActiveFleet);
adminSalesTrackingRouter.get("/", getLiveActiveFleet);

// 2. Fetch Sales Executives list for Route History Dropdown (Screen 2 Dropdown)
adminSalesTrackingRouter.get("/route-history/executives", getRouteHistoryExecutives);
adminSalesTrackingRouter.get("/route-history/dropdown", getRouteHistoryExecutives);

// 3. Fetch Route History (Daily Activity & Customer Visits matching Screen 2)
adminSalesTrackingRouter.get("/route-history", getRouteHistory);
adminSalesTrackingRouter.get("/route-history/details", getRouteHistory);

module.exports = adminSalesTrackingRouter;
