const cron = require("node-cron");
const SalesAttendance = require("../models/salesAttendanceModel");
const { getTodayISTDateString } = require("../utils/trackingHelper");
const { emitAttendanceUpdate } = require("../utils/socketHandler");

/**
 * Auto-checkout all open shifts for a given date (defaults to today in IST)
 */
const autoCheckoutActiveSessions = async (targetDate) => {
  const dateStr = targetDate || getTodayISTDateString();
  console.log(`[CRON] Executing midnight auto-checkout for date: ${dateStr}`);

  try {
    const openShifts = await SalesAttendance.find({
      date: dateStr,
      status: "active",
    });

    if (openShifts.length === 0) {
      console.log(`[CRON] No open shifts found to auto-checkout for date: ${dateStr}`);
      return { success: true, count: 0 };
    }

    let count = 0;
    for (const shift of openShifts) {
      const checkOutTime = shift.lastPingTime || new Date();
      const totalMinutes = Math.max(
        0,
        Math.round((new Date(checkOutTime).getTime() - new Date(shift.checkInTime).getTime()) / 60000)
      );

      shift.status = "auto_checkout";
      shift.checkOutTime = checkOutTime;
      shift.totalTravelMinutes = totalMinutes;
      if (shift.lastLocation) {
        shift.checkOutLocation = {
          lat: shift.lastLocation.lat,
          lng: shift.lastLocation.lng,
          address: shift.lastLocation.address || "",
        };
        shift.checkOutBattery = shift.lastLocation.battery;
      }

      await shift.save();
      count++;

      // Emit real-time notification to admins
      try {
        emitAttendanceUpdate({
          executiveId: shift.executiveId,
          attendanceId: shift._id,
          status: "auto_checkout",
          checkOutTime,
          totalTravelMinutes: totalMinutes,
          date: dateStr,
        });
      } catch (wsErr) {
        console.error("[CRON] Socket emit error on auto-checkout:", wsErr);
      }
    }

    console.log(`[CRON] Successfully auto-checked out ${count} active shifts for date: ${dateStr}`);
    return { success: true, count };
  } catch (error) {
    console.error("[CRON ERROR] Midnight auto-checkout failed:", error);
    return { success: false, error: error.message };
  }
};

/**
 * Initialize midnight auto-checkout cron job scheduled at 11:59 PM in Asia/Kolkata timezone
 */
const initAutoCheckoutCron = () => {
  // Schedule at 23:59 (11:59 PM) every day
  const task = cron.schedule(
    "59 23 * * *",
    async () => {
      await autoCheckoutActiveSessions();
    },
    {
      scheduled: true,
      timezone: "Asia/Kolkata", // 🔒 CRITICAL FOR INDIAN OPERATIONS
    }
  );

  console.log("[CRON] Midnight Auto-Checkout task initialized (runs at 11:59 PM IST daily).");
  return task;
};

module.exports = {
  autoCheckoutActiveSessions,
  initAutoCheckoutCron,
};
