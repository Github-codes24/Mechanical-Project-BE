const SalesAttendance = require("../../models/salesAttendanceModel");
const SalesLocationPing = require("../../models/salesLocationPingModel");
const {
  getTodayISTDateString,
  isValidCoordinate,
  toGeoJSONPoint,
} = require("../../utils/trackingHelper");
const { emitAttendanceUpdate } = require("../../utils/socketHandler");

/**
 * 1. Punch In - Start Shift
 * POST /api/sales/attendance/punch-in
 */
const punchIn = async (req, res) => {
  try {
    const executive = req.salesExecutive || req.user;
    if (!executive || !executive._id) {
      return res.status(401).json({
        success: false,
        message: "Sales executive authentication required.",
      });
    }

    const { lat, lng, address, battery, selfieUrl, accuracy } = req.body;

    // Validate GPS coordinates
    if (!isValidCoordinate(lat, lng)) {
      return res.status(400).json({
        success: false,
        message: "Valid GPS coordinates (lat between -90 and 90, lng between -180 and 180) are required to punch in.",
      });
    }

    const todayIST = getTodayISTDateString();
    const batteryLevel =
      typeof battery === "number" && !isNaN(battery)
        ? Math.max(0, Math.min(100, Math.round(battery)))
        : 100;

    // Check if an active shift is already running
    const existingActiveShift = await SalesAttendance.findOne({
      executiveId: executive._id,
      date: todayIST,
      status: "active",
    });

    if (existingActiveShift) {
      return res.status(400).json({
        success: false,
        message: "You already have an active shift today.",
        data: {
          attendanceId: existingActiveShift._id,
          checkInTime: existingActiveShift.checkInTime,
          date: existingActiveShift.date,
          status: existingActiveShift.status,
          sessionNumber: existingActiveShift.sessionNumber,
        },
      });
    }

    // Determine session number if executive previously punched out today
    const lastSessionToday = await SalesAttendance.findOne({
      executiveId: executive._id,
      date: todayIST,
    }).sort({ sessionNumber: -1 });

    const sessionNumber = lastSessionToday ? (lastSessionToday.sessionNumber || 1) + 1 : 1;

    // Create new attendance session
    const attendance = await SalesAttendance.create({
      executiveId: executive._id,
      date: todayIST,
      sessionNumber,
      checkInTime: new Date(),
      checkInLocation: {
        lat: Number(lat),
        lng: Number(lng),
        address: address ? address.trim() : "",
      },
      checkInBattery: batteryLevel,
      checkInSelfie: selfieUrl || null,
      status: "active",
      lastPingTime: new Date(),
      lastLocation: {
        lat: Number(lat),
        lng: Number(lng),
        speed: 0,
        battery: batteryLevel,
        address: address ? address.trim() : "",
        isMoving: false,
      },
    });

    // Record initial location ping
    try {
      await SalesLocationPing.create({
        attendanceId: attendance._id,
        executiveId: executive._id,
        date: todayIST,
        location: toGeoJSONPoint(lat, lng),
        speed: 0,
        batteryLevel,
        accuracy: typeof accuracy === "number" ? accuracy : 0,
        address: address ? address.trim() : "",
        timestamp: attendance.checkInTime,
      });
    } catch (pingErr) {
      console.error("Initial location ping insert error on punch-in:", pingErr);
    }

    // Emit real-time attendance update to admins
    try {
      emitAttendanceUpdate({
        executiveId: executive._id,
        executiveName: executive.executiveName || executive.name,
        attendanceId: attendance._id,
        status: "active",
        checkInTime: attendance.checkInTime,
        battery: batteryLevel,
        location: {
          lat: Number(lat),
          lng: Number(lng),
          address: address ? address.trim() : "",
        },
        date: todayIST,
      });
    } catch (wsErr) {
      console.error("Socket emit error on punch-in:", wsErr);
    }

    return res.status(200).json({
      success: true,
      message: "Punched in successfully. Have a safe and productive shift!",
      data: {
        attendanceId: attendance._id,
        status: attendance.status,
        checkInTime: attendance.checkInTime,
        sessionNumber: attendance.sessionNumber,
        date: attendance.date,
        checkInLocation: attendance.checkInLocation,
      },
    });
  } catch (error) {
    console.error("Error in punchIn:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to punch in. Please try again.",
      error: error.message,
    });
  }
};

/**
 * 2. Punch Out - End Shift
 * POST /api/sales/attendance/punch-out
 */
const punchOut = async (req, res) => {
  try {
    const executive = req.salesExecutive || req.user;
    if (!executive || !executive._id) {
      return res.status(401).json({
        success: false,
        message: "Sales executive authentication required.",
      });
    }

    const { lat, lng, address, battery, accuracy } = req.body;

    // Find current active shift
    const activeShift = await SalesAttendance.findOne({
      executiveId: executive._id,
      status: "active",
    }).sort({ createdAt: -1 });

    if (!activeShift) {
      return res.status(400).json({
        success: false,
        message: "No active shift found to punch out.",
      });
    }

    const checkOutTime = new Date();
    const batteryLevel =
      typeof battery === "number" && !isNaN(battery)
        ? Math.max(0, Math.min(100, Math.round(battery)))
        : activeShift.lastLocation?.battery || 100;

    let checkOutLat = activeShift.lastLocation?.lat || activeShift.checkInLocation.lat;
    let checkOutLng = activeShift.lastLocation?.lng || activeShift.checkInLocation.lng;
    let checkOutAddress = address ? address.trim() : activeShift.lastLocation?.address || "";

    if (isValidCoordinate(lat, lng)) {
      checkOutLat = Number(lat);
      checkOutLng = Number(lng);
    }

    const totalMinutes = Math.max(
      0,
      Math.round((checkOutTime.getTime() - new Date(activeShift.checkInTime).getTime()) / 60000)
    );

    activeShift.checkOutTime = checkOutTime;
    activeShift.checkOutBattery = batteryLevel;
    activeShift.checkOutLocation = {
      lat: checkOutLat,
      lng: checkOutLng,
      address: checkOutAddress,
    };
    activeShift.status = "completed";
    activeShift.totalTravelMinutes = totalMinutes;
    activeShift.lastPingTime = checkOutTime;
    activeShift.lastLocation = {
      lat: checkOutLat,
      lng: checkOutLng,
      speed: 0,
      battery: batteryLevel,
      address: checkOutAddress,
      isMoving: false,
    };

    await activeShift.save();

    // Record final location ping
    try {
      if (isValidCoordinate(checkOutLat, checkOutLng)) {
        await SalesLocationPing.create({
          attendanceId: activeShift._id,
          executiveId: executive._id,
          date: activeShift.date,
          location: toGeoJSONPoint(checkOutLat, checkOutLng),
          speed: 0,
          batteryLevel,
          accuracy: typeof accuracy === "number" ? accuracy : 0,
          address: checkOutAddress,
          timestamp: checkOutTime,
        });
      }
    } catch (pingErr) {
      console.error("Final location ping error on punch-out:", pingErr);
    }

    // Emit real-time attendance update to admins
    try {
      emitAttendanceUpdate({
        executiveId: executive._id,
        executiveName: executive.executiveName || executive.name,
        attendanceId: activeShift._id,
        status: "completed",
        checkOutTime,
        totalTravelMinutes: totalMinutes,
        battery: batteryLevel,
        date: activeShift.date,
      });
    } catch (wsErr) {
      console.error("Socket emit error on punch-out:", wsErr);
    }

    return res.status(200).json({
      success: true,
      message: "Punched out successfully. Great job today!",
      data: {
        attendanceId: activeShift._id,
        status: activeShift.status,
        checkInTime: activeShift.checkInTime,
        checkOutTime: activeShift.checkOutTime,
        totalTravelMinutes: totalMinutes,
        date: activeShift.date,
      },
    });
  } catch (error) {
    console.error("Error in punchOut:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to punch out. Please try again.",
      error: error.message,
    });
  }
};

/**
 * 3. Get Today's Shift Status
 * GET /api/sales/attendance/today-status
 */
const getTodayStatus = async (req, res) => {
  try {
    const executive = req.salesExecutive || req.user;
    if (!executive || !executive._id) {
      return res.status(401).json({
        success: false,
        message: "Sales executive authentication required.",
      });
    }

    const todayIST = getTodayISTDateString();

    // Check for an active shift first
    const activeShift = await SalesAttendance.findOne({
      executiveId: executive._id,
      date: todayIST,
      status: "active",
    });

    if (activeShift) {
      const now = new Date();
      const elapsedMinutes = Math.max(
        0,
        Math.round((now.getTime() - new Date(activeShift.checkInTime).getTime()) / 60000)
      );

      return res.status(200).json({
        success: true,
        data: {
          hasShiftToday: true,
          status: "active",
          attendanceId: activeShift._id,
          checkInTime: activeShift.checkInTime,
          checkOutTime: null,
          elapsedMinutes,
          sessionNumber: activeShift.sessionNumber,
          date: activeShift.date,
          checkInLocation: activeShift.checkInLocation,
          lastLocation: activeShift.lastLocation,
          lastPingTime: activeShift.lastPingTime,
        },
      });
    }

    // Check if there is a completed shift today
    const completedShift = await SalesAttendance.findOne({
      executiveId: executive._id,
      date: todayIST,
    }).sort({ sessionNumber: -1 });

    if (completedShift) {
      return res.status(200).json({
        success: true,
        data: {
          hasShiftToday: true,
          status: completedShift.status, // "completed" or "auto_checkout"
          attendanceId: completedShift._id,
          checkInTime: completedShift.checkInTime,
          checkOutTime: completedShift.checkOutTime,
          elapsedMinutes: completedShift.totalTravelMinutes || 0,
          sessionNumber: completedShift.sessionNumber,
          date: completedShift.date,
          checkInLocation: completedShift.checkInLocation,
          checkOutLocation: completedShift.checkOutLocation,
          lastLocation: completedShift.lastLocation,
          lastPingTime: completedShift.lastPingTime,
        },
      });
    }

    // No shift today yet
    return res.status(200).json({
      success: true,
      data: {
        hasShiftToday: false,
        status: "none",
        attendanceId: null,
        checkInTime: null,
        checkOutTime: null,
        elapsedMinutes: 0,
        sessionNumber: 0,
        date: todayIST,
      },
    });
  } catch (error) {
    console.error("Error in getTodayStatus:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch shift status.",
      error: error.message,
    });
  }
};

module.exports = {
  punchIn,
  punchOut,
  getTodayStatus,
};
