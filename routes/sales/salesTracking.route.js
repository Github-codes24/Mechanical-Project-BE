const express = require("express");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");
const {
  pingLocation,
  batchSyncPings,
} = require("../../controllers/sales/salesTracking.controller");

const salesTrackingRouter = express.Router();

// Apply sales executive authentication to all tracking routes
salesTrackingRouter.use(verifySalesExecutiveToken);

// 1. Live Real-time Location Ping
salesTrackingRouter.post("/ping", pingLocation);
salesTrackingRouter.post("/location-ping", pingLocation);

// 2. Batch Sync Offline Buffer Pings
salesTrackingRouter.post("/batch-sync", batchSyncPings);
salesTrackingRouter.post("/batchSync", batchSyncPings);

module.exports = salesTrackingRouter;
