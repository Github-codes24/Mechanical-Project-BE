const SalesExecutive = require("../../models/salesExecutiveModel");
const SalesAttendance = require("../../models/salesAttendanceModel");
const { getTodayISTDateString } = require("../../utils/trackingHelper");

/**
 * 1. Fetch Live Active Fleet Tracking Overview
 * GET /api/admin/salesExecutive/tracking/live
 */
const getLiveActiveFleet = async (req, res) => {
  try {
    const todayIST = getTodayISTDateString();

    // 1. Fetch all active sales executives
    const executives = await SalesExecutive.find({
      status: { $ne: "inactive" },
    }).select("_id executiveName mobileNumber email image address status");

    // 2. Fetch all attendance sessions for today
    const attendances = await SalesAttendance.find({
      date: todayIST,
    }).sort({ createdAt: -1 });

    // Group attendances by executiveId (taking the latest session for each)
    const attendanceMap = new Map();
    for (const att of attendances) {
      const execKey = att.executiveId.toString();
      if (!attendanceMap.has(execKey)) {
        attendanceMap.set(execKey, att);
      }
    }

    const now = Date.now();
    const ONLINE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

    let onlineCount = 0;
    let onShiftCount = 0;
    let completedCount = 0;
    let notStartedCount = 0;

    const fleetList = executives.map((exec) => {
      const att = attendanceMap.get(exec._id.toString());
      const hasShiftToday = Boolean(att);
      const shiftStatus = att ? att.status : "not_started";

      let isOnline = false;
      if (att && att.status === "active" && att.lastPingTime) {
        const diffMs = now - new Date(att.lastPingTime).getTime();
        if (diffMs <= ONLINE_THRESHOLD_MS) {
          isOnline = true;
        }
      }

      if (isOnline) onlineCount++;
      if (att?.status === "active") onShiftCount++;
      if (att?.status === "completed" || att?.status === "auto_checkout") completedCount++;
      if (!att) notStartedCount++;

      return {
        executiveId: exec._id,
        name: exec.executiveName || exec.name || "Sales Executive",
        phone: exec.mobileNumber || exec.mobile || "",
        email: exec.email || "",
        avatar: exec.image || null,
        address: exec.address || "",
        hasShiftToday,
        shiftStatus,
        isOnline,
        isMoving: att?.lastLocation?.isMoving || false,
        speed: att?.lastLocation?.speed || 0,
        battery: typeof att?.lastLocation?.battery === "number" ? att.lastLocation.battery : null,
        lastPingTime: att?.lastPingTime || null,
        checkInTime: att?.checkInTime || null,
        checkOutTime: att?.checkOutTime || null,
        location: {
          lat: att?.lastLocation?.lat || att?.checkInLocation?.lat || null,
          lng: att?.lastLocation?.lng || att?.checkInLocation?.lng || null,
          address: att?.lastLocation?.address || att?.checkInLocation?.address || "",
        },
      };
    });

    // Filter: Only include executives who have punched in today and are actively on shift
    // Executives who haven't punched in today (not_started) are excluded
    const activePunchedInFleet = fleetList.filter(
      (exec) => exec.hasShiftToday && exec.shiftStatus === "active"
    );

    // Sort: Online moving first, then online stationary, then offline
    activePunchedInFleet.sort((a, b) => {
      if (a.isOnline && !b.isOnline) return -1;
      if (!a.isOnline && b.isOnline) return 1;
      if (a.isMoving && !b.isMoving) return -1;
      if (!a.isMoving && b.isMoving) return 1;
      return a.name.localeCompare(b.name);
    });

    return res.status(200).json({
      success: true,
      message: "Live sales fleet tracking fetched successfully.",
      data: {
        date: todayIST,
        summary: {
          totalExecutives: executives.length,
          activeOnShiftCount: activePunchedInFleet.length,
          onlineCount,
          offlineCount: Math.max(0, activePunchedInFleet.length - onlineCount),
          completedCount,
          notStartedCount,
        },
        executives: activePunchedInFleet,
      },
    });
  } catch (error) {
    console.error("Error in getLiveActiveFleet:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch live fleet tracking data.",
      error: error.message,
    });
  }
};

module.exports = {
  getLiveActiveFleet,
};
