const express = require("express");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");
const {
  punchIn,
  punchOut,
  getTodayStatus,
} = require("../../controllers/sales/salesAttendance.controller");

const salesAttendanceRouter = express.Router();

// Apply sales executive authentication to all attendance routes
salesAttendanceRouter.use(verifySalesExecutiveToken);

// 1. Punch In (Start Shift)
salesAttendanceRouter.post("/punch-in", punchIn);
salesAttendanceRouter.post("/punchIn", punchIn);

// 2. Punch Out (End Shift)
salesAttendanceRouter.post("/punch-out", punchOut);
salesAttendanceRouter.post("/punchOut", punchOut);

// 3. Shift Status Today
salesAttendanceRouter.get("/today-status", getTodayStatus);
salesAttendanceRouter.get("/status", getTodayStatus);

module.exports = salesAttendanceRouter;
