const moment = require("moment");
const mongoose = require("mongoose");
const SalesExecutive = require("../../models/salesExecutiveModel");
const SalesAttendance = require("../../models/salesAttendanceModel");
const SalesLocationPing = require("../../models/salesLocationPingModel");
const { SalesVisit, getCustomerInitials } = require("../../models/salesVisitModel");
const { getTodayISTDateString } = require("../../utils/trackingHelper");

/**
 * Helper to calculate duration in minutes between fromTime and toTime strings
 * Supports 12-hour (hh:mm A) and 24-hour formats
 * Examples:
 * - "11:09 AM" to "11:59 AM" => 50
 * - "10:00 AM" to "07:00 PM" => 540
 */
const calculateDurationMinutes = (fromTime, toTime) => {
  if (!fromTime || !toTime) return 0;
  const mFrom = moment(fromTime.toString().trim(), ["hh:mm A", "h:mm A", "HH:mm", "h:mm a", "hh:mm a"], true);
  const mTo = moment(toTime.toString().trim(), ["hh:mm A", "h:mm A", "HH:mm", "h:mm a", "hh:mm a"], true);
  if (!mFrom.isValid() || !mTo.isValid()) return 0;
  let diff = mTo.diff(mFrom, "minutes");
  if (diff < 0) {
    diff += 24 * 60; // Handle cross-midnight shifts
  }
  return Math.max(0, diff);
};

/**
 * Format total minutes into clean human-readable duration
 * Examples:
 * - 50 => "50 min" (Matching Figma Customer Visit item duration)
 * - 290 => "4h 50m" (Matching Figma At Customer stat)
 * - 190 => "3h 10m" (Matching Figma Travel Time stat)
 * - 60 => "1h"
 */
const formatDurationText = (totalMinutes) => {
  if (totalMinutes === undefined || totalMinutes === null || isNaN(totalMinutes) || totalMinutes <= 0) {
    return "0 min";
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours > 0 && mins > 0) {
    return `${hours}h ${mins}m`;
  }
  if (hours > 0) {
    return `${hours}h`;
  }
  return `${mins} min`;
};

/**
 * Helper to parse input date string into standard 'YYYY-MM-DD' and human-readable format
 * Supports "10 Oct 2026", "2026-10-10", "10/10/2026", "10-10-2026"
 */
const parseRouteDate = (dateStr) => {
  const todayIST = getTodayISTDateString();
  if (!dateStr || !dateStr.toString().trim()) {
    return {
      isoDate: todayIST,
      formattedDate: moment().utcOffset("+05:30").format("DD MMM YYYY"),
    };
  }
  const clean = dateStr.toString().trim();
  const formats = [
    "YYYY-MM-DD",
    "DD/MM/YYYY",
    "DD-MM-YYYY",
    "DD MMM YYYY",
    "D MMM YYYY",
    "YYYY/MM/DD",
    "MM/DD/YYYY",
  ];
  for (const fmt of formats) {
    const m = moment(clean, fmt, true);
    if (m.isValid()) {
      return {
        isoDate: m.format("YYYY-MM-DD"),
        formattedDate: m.format("DD MMM YYYY"),
      };
    }
  }
  const loose = moment(clean);
  if (loose.isValid()) {
    return {
      isoDate: loose.format("YYYY-MM-DD"),
      formattedDate: loose.format("DD MMM YYYY"),
    };
  }
  return {
    isoDate: todayIST,
    formattedDate: moment().utcOffset("+05:30").format("DD MMM YYYY"),
  };
};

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

/**
 * 2. Fetch Sales Executives list for Route History Dropdown
 * GET /api/admin/salesExecutive/tracking/route-history/executives
 */
const getRouteHistoryExecutives = async (req, res) => {
  try {
    const executives = await SalesExecutive.find({
      status: { $ne: "inactive" },
    })
      .select("_id executiveName mobileNumber email image address status")
      .sort({ executiveName: 1 })
      .lean();

    const formattedList = executives.map((exec) => ({
      _id: exec._id,
      name: exec.executiveName || "Sales Executive",
      phone: exec.mobileNumber || "",
      email: exec.email || "",
      image: exec.image || null,
      address: exec.address || "",
      status: exec.status || "active",
    }));

    return res.status(200).json({
      success: true,
      message: "Sales executives for route history dropdown fetched successfully",
      data: formattedList,
    });
  } catch (error) {
    console.error("Error in getRouteHistoryExecutives:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch sales executives for route history.",
      error: error.message,
    });
  }
};

/**
 * 3. Fetch Route History details for selected executive and date
 * GET /api/admin/salesExecutive/tracking/route-history
 * Query parameters:
 *  - salesExecutiveId / executiveId: MongoDB ObjectId (optional; defaults to first active sales executive)
 *  - date: e.g. "10 Oct 2026" or "2026-10-10" or "10/10/2026" (optional; defaults to today in IST)
 */
const getRouteHistory = async (req, res) => {
  try {
    const executiveIdParam = req.query.salesExecutiveId || req.query.executiveId;
    const dateParam = req.query.date;

    // 1. Format validation first (fail-fast without DB lookup)
    if (executiveIdParam && !mongoose.Types.ObjectId.isValid(executiveIdParam)) {
      return res.status(400).json({
        success: false,
        message: "Invalid salesExecutiveId format. Must be a valid 24-character ObjectId.",
      });
    }

    // 2. Fetch all active executives to populate the dropdown in the same response
    const allExecutives = await SalesExecutive.find({
      status: { $ne: "inactive" },
    })
      .select("_id executiveName mobileNumber email image address status")
      .sort({ executiveName: 1 })
      .lean();

    const executivesDropdown = allExecutives.map((exec) => ({
      _id: exec._id,
      name: exec.executiveName || "Sales Executive",
      phone: exec.mobileNumber || "",
      email: exec.email || "",
      image: exec.image || null,
      address: exec.address || "",
      status: exec.status || "active",
    }));

    // 3. Resolve Selected Executive: either by ID or default to first active executive
    let executive = null;
    if (executiveIdParam) {
      executive = allExecutives.find((e) => e._id.toString() === executiveIdParam.toString());
      if (!executive) {
        executive = await SalesExecutive.findById(executiveIdParam).lean();
      }
      if (!executive) {
        return res.status(404).json({
          success: false,
          message: "Sales executive not found.",
        });
      }
    } else {
      // Default to first active executive if no ID provided (loads screen immediately)
      executive = allExecutives.length > 0 ? allExecutives[0] : null;
      if (!executive) {
        executive = await SalesExecutive.findOne().sort({ createdAt: -1 }).lean();
      }
      if (!executive) {
        return res.status(404).json({
          success: false,
          message: "No sales executives found in the system.",
        });
      }
    }

    // 2. Parse target date
    const { isoDate, formattedDate } = parseRouteDate(dateParam);
    const startOfDay = moment(isoDate).startOf("day").toDate();
    const endOfDay = moment(isoDate).endOf("day").toDate();

    // 3. Query Attendance for the day (all sessions in order)
    const attendances = await SalesAttendance.find({
      executiveId: executive._id,
      date: isoDate,
    })
      .sort({ sessionNumber: 1 })
      .lean();

    const firstAttendance = attendances.length > 0 ? attendances[0] : null;
    const latestAttendance = attendances.length > 0 ? attendances[attendances.length - 1] : null;
    const attendanceIds = attendances.map((a) => a._id);

    // 4. Query Customer Visits for the day
    const visits = await SalesVisit.find({
      salesExecutiveId: executive._id,
      $or: [
        { visitDate: { $gte: startOfDay, $lte: endOfDay } },
        { attendanceId: { $in: attendanceIds } },
      ],
    })
      .populate("customerId", "fullName image phone address customerType")
      .lean();

    // Sort visits chronologically (by fromTime or createdAt)
    visits.sort((a, b) => {
      if (a.fromTime && b.fromTime) {
        const ma = moment(a.fromTime, ["hh:mm A", "h:mm A", "HH:mm"], true);
        const mb = moment(b.fromTime, ["hh:mm A", "h:mm A", "HH:mm"], true);
        if (ma.isValid() && mb.isValid()) {
          return ma.diff(mb);
        }
      }
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

    // 5. Query GPS Pings for the day (for map waypoints & playback track)
    const pings = await SalesLocationPing.find({
      executiveId: executive._id,
      date: isoDate,
    })
      .select("location speed batteryLevel address timestamp")
      .sort({ timestamp: 1 })
      .lean();

    // 6. Calculate Shift Hours, Check-In, Check-Out
    let checkInFormatted = "--";
    let checkOutFormatted = "--";
    let shiftHoursText = "--";

    if (firstAttendance?.checkInTime) {
      checkInFormatted = moment(firstAttendance.checkInTime).utcOffset("+05:30").format("hh:mm A");
      if (latestAttendance?.checkOutTime) {
        checkOutFormatted = moment(latestAttendance.checkOutTime).utcOffset("+05:30").format("hh:mm A");
        shiftHoursText = `${checkInFormatted} - ${checkOutFormatted}`;
      } else if (latestAttendance?.status === "active") {
        checkOutFormatted = "Active Now";
        shiftHoursText = `${checkInFormatted} - Active Now`;
      } else {
        checkOutFormatted = "--";
        shiftHoursText = `${checkInFormatted} - In Progress`;
      }
    }

    // 7. Process Customer Visits list and calculate total "At Customer" time
    let totalAtCustomerMinutes = 0;
    const formattedVisitList = visits.map((v, index) => {
      const cust = v.customerId && typeof v.customerId === "object" ? v.customerId : {};
      const customerName = cust.fullName || "Customer";
      const customerInitials = getCustomerInitials(customerName);
      const customerImage = cust.image || null;
      const customerAddress = cust.address || "";

      // Duration for this visit
      const durationMins = calculateDurationMinutes(v.fromTime, v.toTime);
      totalAtCustomerMinutes += durationMins;

      const durationText = formatDurationText(durationMins);
      const timeRange =
        v.fromTime && v.toTime
          ? `${v.fromTime} - ${v.toTime}`
          : v.fromTime || "--";

      const locAddress =
        v.executiveLocation?.address ||
        v.location?.address ||
        customerAddress ||
        "";
      const locLat =
        v.executiveLocation?.lat ??
        v.location?.latitude ??
        null;
      const locLng =
        v.executiveLocation?.lng ??
        v.location?.longitude ??
        null;

      const sequence = String(index + 1).padStart(2, "0");

      return {
        sequence,
        _id: v._id,
        customerId: cust._id || v.customerId,
        customerName,
        customerInitials,
        customerImage,
        customerAddress,
        fromTime: v.fromTime || null,
        toTime: v.toTime || null,
        timeRange,
        duration: durationText, // e.g. "50 min"
        durationMinutes: durationMins,
        reasons: v.reasons || [],
        formattedReason: v.formattedReason || (Array.isArray(v.reasons) ? v.reasons.join(", ") : ""),
        otherReason: v.otherReason || null,
        location: locAddress,
        coordinates: {
          latitude: locLat,
          longitude: locLng,
        },
        status: v.status || "completed",
        createdAt: v.createdAt,
      };
    });

    // 8. Distance and Travel Time stats (from attendance or calculated)
    const totalDistanceKm = attendances.reduce((sum, a) => sum + (a.totalDistanceKm || 0), 0);
    const distanceText = totalDistanceKm > 0 ? `${totalDistanceKm} km` : "--";

    let totalTravelMinutes = attendances.reduce((sum, a) => sum + (a.totalTravelMinutes || 0), 0);
    if (!totalTravelMinutes && firstAttendance?.checkInTime && latestAttendance?.checkOutTime) {
      const totalShiftMinutes = moment(latestAttendance.checkOutTime).diff(
        moment(firstAttendance.checkInTime),
        "minutes"
      );
      if (totalShiftMinutes > totalAtCustomerMinutes) {
        totalTravelMinutes = totalShiftMinutes - totalAtCustomerMinutes;
      }
    }
    const travelTimeText = totalTravelMinutes > 0 ? formatDurationText(totalTravelMinutes) : "--";

    // 9. Map Overview: Start point, Last Stop (End Point), Visit Stops & Playback Waypoints
    const startPoint = firstAttendance?.checkInLocation
      ? {
          label: "Start",
          time: checkInFormatted,
          lat: firstAttendance.checkInLocation.lat,
          lng: firstAttendance.checkInLocation.lng,
          address: firstAttendance.checkInLocation.address || "",
        }
      : null;

    const endPoint = latestAttendance?.checkOutLocation
      ? {
          label: "Last stop",
          time: checkOutFormatted,
          lat: latestAttendance.checkOutLocation.lat,
          lng: latestAttendance.checkOutLocation.lng,
          address: latestAttendance.checkOutLocation.address || "",
        }
      : latestAttendance?.lastLocation
      ? {
          label: latestAttendance.status === "active" ? "Current Location" : "Last stop",
          time: latestAttendance.lastPingTime
            ? moment(latestAttendance.lastPingTime).utcOffset("+05:30").format("hh:mm A")
            : "--",
          lat: latestAttendance.lastLocation.lat,
          lng: latestAttendance.lastLocation.lng,
          address: latestAttendance.lastLocation.address || "",
        }
      : null;

    const visitStops = formattedVisitList
      .filter((v) => v.coordinates.latitude && v.coordinates.longitude)
      .map((v, idx) => ({
        stopNumber: idx + 1,
        sequence: v.sequence,
        customerId: v.customerId,
        customerName: v.customerName,
        timeRange: v.timeRange,
        duration: v.duration,
        lat: v.coordinates.latitude,
        lng: v.coordinates.longitude,
        address: v.location,
      }));

    // Waypoints for playback path (pings in chronological order)
    const waypoints = pings.map((p) => ({
      lat: p.location.coordinates[1],
      lng: p.location.coordinates[0],
      speed: p.speed || 0,
      battery: p.batteryLevel || null,
      address: p.address || "",
      timestamp: p.timestamp,
      time: moment(p.timestamp).utcOffset("+05:30").format("hh:mm A"),
    }));

    return res.status(200).json({
      success: true,
      message: "Route history retrieved successfully.",
      data: {
        executivesDropdown, // Full list of executives for dropdown picker (1 single API for everything)
        salesExecutive: {
          _id: executive._id,
          name: executive.executiveName || "Sales Executive",
          phone: executive.mobileNumber || "",
          email: executive.email || "",
          image: executive.image || null,
          status: executive.status || "active",
        },
        date: {
          formatted: formattedDate, // e.g. "10 Oct 2026"
          isoDate, // e.g. "2026-10-10"
        },
        dailyActivity: {
          shiftStatus: latestAttendance ? latestAttendance.status : "not_started",
          shiftHours: shiftHoursText, // e.g. "10:00 AM - 07:00 PM"
          checkIn: {
            time: checkInFormatted, // e.g. "10:00 AM"
            rawTime: firstAttendance?.checkInTime || null,
            address: firstAttendance?.checkInLocation?.address || "",
            battery: firstAttendance?.checkInBattery || null,
          },
          visitsCount: formattedVisitList.length, // e.g. 10
          distance: {
            formatted: distanceText, // e.g. "56 km"
            km: totalDistanceKm,
          },
          atCustomer: {
            formatted: formatDurationText(totalAtCustomerMinutes), // e.g. "4h 50m"
            totalMinutes: totalAtCustomerMinutes,
          },
          travelTime: {
            formatted: travelTimeText, // e.g. "3h 10m"
            totalMinutes: totalTravelMinutes,
          },
          checkOut: {
            time: checkOutFormatted, // e.g. "07:00 PM"
            rawTime: latestAttendance?.checkOutTime || null,
            address: latestAttendance?.checkOutLocation?.address || latestAttendance?.lastLocation?.address || "",
            battery: latestAttendance?.checkOutBattery || latestAttendance?.lastLocation?.battery || null,
          },
        },
        customerVisits: {
          totalVisits: formattedVisitList.length,
          list: formattedVisitList,
        },
        mapOverview: {
          hasRouteData: waypoints.length > 0 || Boolean(startPoint),
          pingsCount: waypoints.length,
          startPoint,
          endPoint,
          visitStops,
          waypoints, // GPS track coordinates for journey map polyline & playback controls
        },
      },
    });
  } catch (error) {
    console.error("Error in getRouteHistory:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch route history data.",
      error: error.message,
    });
  }
};

module.exports = {
  getLiveActiveFleet,
  getRouteHistoryExecutives,
  getRouteHistory,
  calculateDurationMinutes,
  formatDurationText,
  parseRouteDate,
};
