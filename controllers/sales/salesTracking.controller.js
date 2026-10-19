const SalesAttendance = require("../../models/salesAttendanceModel");
const SalesLocationPing = require("../../models/salesLocationPingModel");
const {
  isValidCoordinate,
  toGeoJSONPoint,
  haversineDistanceMeters,
} = require("../../utils/trackingHelper");
const { emitLiveLocationUpdate } = require("../../utils/socketHandler");

/**
 * 1. Live Real-Time Location Ping
 * POST /api/sales/tracking/ping
 */
const pingLocation = async (req, res) => {
  try {
    const executive = req.salesExecutive || req.user;
    if (!executive || !executive._id) {
      return res.status(401).json({
        success: false,
        message: "Sales executive authentication required.",
      });
    }

    const { lat, lng, speed, battery, accuracy, address, timestamp } = req.body;

    if (!isValidCoordinate(lat, lng)) {
      return res.status(400).json({
        success: false,
        message: "Valid GPS coordinates (lat, lng) are required.",
      });
    }

    // Find active shift
    const activeShift = await SalesAttendance.findOne({
      executiveId: executive._id,
      status: "active",
    }).sort({ createdAt: -1 });

    if (!activeShift) {
      return res.status(400).json({
        success: false,
        message: "No active shift found. Please punch in before sending location updates.",
      });
    }

    const currentLat = Number(lat);
    const currentLng = Number(lng);
    const currentSpeed =
      typeof speed === "number" && !isNaN(speed) ? Math.max(0, speed) : 0;
    const currentBattery =
      typeof battery === "number" && !isNaN(battery)
        ? Math.max(0, Math.min(100, Math.round(battery)))
        : activeShift.lastLocation?.battery || 100;
    const pingTime = timestamp ? new Date(timestamp) : new Date();

    // Deadband and stationary jitter suppression check
    let shouldUpdateSnapshot = true;
    if (activeShift.lastLocation?.lat && activeShift.lastLocation?.lng) {
      const distanceDelta = haversineDistanceMeters(
        activeShift.lastLocation.lat,
        activeShift.lastLocation.lng,
        currentLat,
        currentLng
      );
      const timeDiffMinutes =
        (pingTime.getTime() -
          new Date(activeShift.lastPingTime || activeShift.checkInTime).getTime()) /
        60000;

      // Discard small drift (< 20m) if executive is still stationary and under 3 mins
      if (distanceDelta < 20 && currentSpeed < 2.5 && timeDiffMinutes < 3) {
        shouldUpdateSnapshot = false;
      }
    }

    // Save location ping to historical logs
    await SalesLocationPing.create({
      attendanceId: activeShift._id,
      executiveId: executive._id,
      date: activeShift.date,
      location: toGeoJSONPoint(currentLat, currentLng),
      speed: currentSpeed,
      batteryLevel: currentBattery,
      accuracy: typeof accuracy === "number" ? accuracy : 0,
      address: address ? address.trim() : "",
      timestamp: pingTime,
    });

    // Update active attendance snapshot
    activeShift.lastPingTime = pingTime;
    if (shouldUpdateSnapshot) {
      activeShift.lastLocation = {
        lat: currentLat,
        lng: currentLng,
        speed: currentSpeed,
        battery: currentBattery,
        address: address ? address.trim() : activeShift.lastLocation?.address || "",
        isMoving: currentSpeed > 3,
      };
    } else if (activeShift.lastLocation) {
      activeShift.lastLocation.battery = currentBattery;
      activeShift.lastLocation.isMoving = false;
    }

    await activeShift.save();

    // Broadcast live tracking update to admin WebSockets
    try {
      emitLiveLocationUpdate({
        executiveId: executive._id,
        executiveName: executive.executiveName || executive.name,
        attendanceId: activeShift._id,
        location: {
          lat: currentLat,
          lng: currentLng,
          address: address ? address.trim() : activeShift.lastLocation?.address || "",
        },
        speed: currentSpeed,
        battery: currentBattery,
        isMoving: currentSpeed > 3,
        timestamp: pingTime,
      });
    } catch (wsErr) {
      console.error("Socket emit error on location ping:", wsErr);
    }

    return res.status(200).json({
      success: true,
      message: "Location ping recorded successfully.",
      data: {
        timestamp: pingTime,
        isMoving: currentSpeed > 3,
        battery: currentBattery,
      },
    });
  } catch (error) {
    console.error("Error in pingLocation:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to record location ping.",
      error: error.message,
    });
  }
};

/**
 * 2. Batch Sync Location Pings (Offline Buffer Recovery)
 * POST /api/sales/tracking/batch-sync
 */
const batchSyncPings = async (req, res) => {
  try {
    const executive = req.salesExecutive || req.user;
    if (!executive || !executive._id) {
      return res.status(401).json({
        success: false,
        message: "Sales executive authentication required.",
      });
    }

    const { pings } = req.body;
    if (!Array.isArray(pings) || pings.length === 0) {
      return res.status(400).json({
        success: false,
        message: "A non-empty 'pings' array is required for batch sync.",
      });
    }

    // Find active shift
    const activeShift = await SalesAttendance.findOne({
      executiveId: executive._id,
      status: "active",
    }).sort({ createdAt: -1 });

    if (!activeShift) {
      return res.status(400).json({
        success: false,
        message: "No active shift found for batch sync.",
      });
    }

    const validPingsToInsert = [];
    let latestValidPing = null;

    for (const p of pings) {
      if (isValidCoordinate(p.lat, p.lng)) {
        const pingTime = p.timestamp ? new Date(p.timestamp) : new Date();
        const doc = {
          attendanceId: activeShift._id,
          executiveId: executive._id,
          date: activeShift.date,
          location: toGeoJSONPoint(p.lat, p.lng),
          speed: typeof p.speed === "number" ? Math.max(0, p.speed) : 0,
          batteryLevel: typeof p.battery === "number" ? Math.max(0, Math.min(100, Math.round(p.battery))) : 100,
          accuracy: typeof p.accuracy === "number" ? p.accuracy : 0,
          address: p.address ? p.address.trim() : "",
          timestamp: pingTime,
        };
        validPingsToInsert.push(doc);

        if (!latestValidPing || pingTime > new Date(latestValidPing.timestamp)) {
          latestValidPing = {
            ...doc,
            lat: Number(p.lat),
            lng: Number(p.lng),
          };
        }
      }
    }

    if (validPingsToInsert.length > 0) {
      await SalesLocationPing.insertMany(validPingsToInsert, { ordered: false });

      if (latestValidPing) {
        activeShift.lastPingTime = latestValidPing.timestamp;
        activeShift.lastLocation = {
          lat: latestValidPing.lat,
          lng: latestValidPing.lng,
          speed: latestValidPing.speed,
          battery: latestValidPing.batteryLevel,
          address: latestValidPing.address || activeShift.lastLocation?.address || "",
          isMoving: latestValidPing.speed > 3,
        };
        await activeShift.save();

        // Broadcast latest location to admins
        try {
          emitLiveLocationUpdate({
            executiveId: executive._id,
            executiveName: executive.executiveName || executive.name,
            attendanceId: activeShift._id,
            location: {
              lat: latestValidPing.lat,
              lng: latestValidPing.lng,
              address: latestValidPing.address,
            },
            speed: latestValidPing.speed,
            battery: latestValidPing.batteryLevel,
            isMoving: latestValidPing.speed > 3,
            timestamp: latestValidPing.timestamp,
          });
        } catch (wsErr) {}
      }
    }

    return res.status(200).json({
      success: true,
      message: `Batch sync complete. ${validPingsToInsert.length} location pings inserted.`,
      data: {
        syncedCount: validPingsToInsert.length,
        totalSubmitted: pings.length,
      },
    });
  } catch (error) {
    console.error("Error in batchSyncPings:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to batch sync location pings.",
      error: error.message,
    });
  }
};

module.exports = {
  pingLocation,
  batchSyncPings,
};
