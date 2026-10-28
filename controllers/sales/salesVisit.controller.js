const mongoose = require("mongoose");
const moment = require("moment");
const { SalesVisit, getCustomerInitials } = require("../../models/salesVisitModel");
const User = require("../../models/userModel");
const KYC = require("../../models/kycModel");
const SalesAttendance = require("../../models/salesAttendanceModel");
const { resolveExecutiveLocation } = require("../../utils/trackingHelper");
const {
  getExecutiveCustomerFilter,
  isCustomerVisibleToExecutive,
} = require("../../utils/customerAccessHelper");

/**
 * Helper to parse date strings in either 'DD/MM/YYYY' or 'YYYY-MM-DD' formats
 */
const parseDateInput = (dateStr, isEndOfDay = false) => {
  if (!dateStr || typeof dateStr !== "string") return null;
  const clean = dateStr.trim();
  let m;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) {
    m = moment(clean, "DD/MM/YYYY", true);
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    m = moment(clean, "YYYY-MM-DD", true);
  } else {
    m = moment(clean, moment.ISO_8601, true);
  }

  if (!m.isValid()) return null;
  return isEndOfDay ? m.endOf("day").toDate() : m.startOf("day").toDate();
};

/**
 * Helper to compute date range based on filter pills (Today, This Week, This Month, This Year, Custom Date)
 */
const resolveVisitDateRange = (timeframe, customStart, customEnd) => {
  if (customStart && customEnd) {
    const start = parseDateInput(customStart, false);
    const end = parseDateInput(customEnd, true);
    if (start && end) {
      return {
        startDate: start,
        endDate: end,
        label: `${moment(start).format("DD/MM/YYYY")} - ${moment(end).format("DD/MM/YYYY")}`,
      };
    }
  }

  const now = moment();
  switch ((timeframe || "this_month").toLowerCase().trim()) {
    case "today":
      return {
        startDate: now.clone().startOf("day").toDate(),
        endDate: now.clone().endOf("day").toDate(),
        label: now.format("DD/MM/YYYY"),
      };
    case "this_week":
    case "week":
      return {
        startDate: now.clone().startOf("isoWeek").toDate(),
        endDate: now.clone().endOf("isoWeek").toDate(),
        label: `${now.clone().startOf("isoWeek").format("DD/MM/YYYY")} - ${now.clone().endOf("isoWeek").format("DD/MM/YYYY")}`,
      };
    case "this_month":
    case "month":
      return {
        startDate: now.clone().startOf("month").toDate(),
        endDate: now.clone().endOf("month").toDate(),
        label: `${now.clone().startOf("month").format("DD/MM/YYYY")} - ${now.clone().endOf("month").format("DD/MM/YYYY")}`,
      };
    case "this_year":
    case "year":
      return {
        startDate: now.clone().startOf("year").toDate(),
        endDate: now.clone().endOf("year").toDate(),
        label: `${now.clone().startOf("year").format("DD/MM/YYYY")} - ${now.clone().endOf("year").format("DD/MM/YYYY")}`,
      };
    case "all":
    case "all_time":
      return null;
    default:
      return {
        startDate: now.clone().startOf("month").toDate(),
        endDate: now.clone().endOf("month").toDate(),
        label: `${now.clone().startOf("month").format("DD/MM/YYYY")} - ${now.clone().endOf("month").format("DD/MM/YYYY")}`,
      };
  }
};

/**
 * Format date and time for Screen 4 card display
 * e.g. "03/03/2026 11:09 AM - 11:59 AM" or "03/03/2026 11:09 AM"
 */
const formatCardDateTime = (visitDate, fromTime, toTime) => {
  const dateStr = moment(visitDate).format("DD/MM/YYYY");
  const cleanFrom = fromTime && typeof fromTime === "string" ? fromTime.trim() : "";
  const cleanTo = toTime && typeof toTime === "string" ? toTime.trim() : "";

  if (cleanFrom && cleanTo) {
    return `${dateStr} ${cleanFrom} - ${cleanTo}`;
  }
  if (cleanFrom) {
    return `${dateStr} ${cleanFrom}`;
  }
  return moment(visitDate).format("DD/MM/YYYY hh:mm A");
};

/**
 * 1. FORM HELPER: CUSTOMERS DROPDOWN (Screen 2)
 * Route: GET /api/sales/visits/form/customers
 */
const getVisitFormCustomers = async (req, res) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const parsedLimit = parseInt(req.query.limit, 10);
    const limit = !isNaN(parsedLimit) && parsedLimit > 0 ? parsedLimit : 500;

    // Fetch approved customer IDs
    const approvedUserIds = await KYC.distinct("userId", {
      status: { $regex: /^approved$/i },
    });

    const executiveFilter = getExecutiveCustomerFilter(req.salesExecutive);
    const andConditions = [
      { _id: { $in: approvedUserIds } },
      { isBlock: false },
      executiveFilter,
    ];

    if (search) {
      andConditions.push({
        $or: [
          { fullName: { $regex: search, $options: "i" } },
          { phone: { $regex: search, $options: "i" } },
          { address: { $regex: search, $options: "i" } },
          { userId: { $regex: search, $options: "i" } },
        ],
      });
    }

    const query = { $and: andConditions };

    const customers = await User.find(query)
      .select("_id userId fullName phone address image customerType totalWithTaxOrdersPendingAmount totalWithoutTaxOrdersPendingAmount")
      .sort({ fullName: 1 })
      .limit(limit)
      .lean();

    const formatted = customers.map((c) => ({
      _id: c._id,
      userId: c.userId,
      fullName: c.fullName || "Customer",
      initials: getCustomerInitials(c.fullName || "Customer"),
      phone: c.phone || "",
      address: c.address || "",
      image: c.image || null,
      customerType: c.customerType || "",
      outstandingAmount:
        (c.totalWithTaxOrdersPendingAmount || 0) +
        (c.totalWithoutTaxOrdersPendingAmount || 0),
    }));

    return res.status(200).json({
      success: true,
      message: "Customers for visit dropdown fetched successfully",
      data: formatted,
    });
  } catch (error) {
    console.error("getVisitFormCustomers Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching customers dropdown",
      error: error.message,
    });
  }
};

/**
 * 2. ADD VISIT DATA (Screen 2 Submit)
 * Route: POST /api/sales/visits/add
 * Body: { customerId, reasons, otherReason, location, fromTime, toTime, visitTime, visitTimeRange }
 */
const addVisit = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    if (!executive) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Sales executive authentication required",
      });
    }

    const {
      customerId,
      reasons,
      otherReason,
      fromTime,
      toTime,
      visitTime,
      visitTimeRange,
    } = req.body;

    // 1. Validate customerId
    if (!customerId || !customerId.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "customerId is required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid customerId format",
      });
    }

    // 2. Validate reasons
    const validReasons = [
      "Customer Onboarding",
      "Order Creation",
      "Payment Collection",
      "Others",
    ];

    if (!reasons || !Array.isArray(reasons) || reasons.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one visit reason must be selected",
      });
    }

    const invalidReason = reasons.find((r) => !validReasons.includes(r));
    if (invalidReason) {
      return res.status(400).json({
        success: false,
        message: `Invalid visit reason: '${invalidReason}'. Allowed reasons: ${validReasons.join(", ")}`,
      });
    }

    // 3. Validate 'Others' reason
    let cleanOtherReason = null;
    if (reasons.includes("Others")) {
      if (!otherReason || !otherReason.toString().trim()) {
        return res.status(400).json({
          success: false,
          message: "Please enter the reason when 'Others' is selected",
        });
      }
      cleanOtherReason = otherReason.toString().trim();
    }

    // 4. Fetch customer (validates existence and gets fresh details)
    const customer = await User.findById(customerId);
    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    // 4.1 Verify customer is accessible to this executive
    if (!isCustomerVisibleToExecutive(customer, executive)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to record visits for this customer. Access is restricted to retailers in your assigned city and wholesalers assigned to you.",
      });
    }

    // 5. Resolve Executive GPS Location & Full Address (exact reference to createCustomer & createSalesPayment)
    // Frontend does NOT send location in payload. Executive's real-time location is captured automatically.
    const executiveLocation = await resolveExecutiveLocation(executive?._id, req.body, req.headers);

    const execLat = executiveLocation?.lat ?? null;
    const execLng = executiveLocation?.lng ?? null;
    const execAddress = executiveLocation?.address || "";

    // 6. Resolve fromTime and toTime (from new Figma screen fields with fallback support)
    const now = moment();
    let cleanFromTime = fromTime && typeof fromTime === "string" && fromTime.trim() ? fromTime.trim() : null;
    let cleanToTime = toTime && typeof toTime === "string" && toTime.trim() ? toTime.trim() : null;

    // Backward compatibility: if visitTimeRange is passed as "11:09 AM - 11:59 AM"
    if (!cleanFromTime && !cleanToTime && visitTimeRange && typeof visitTimeRange === "string" && visitTimeRange.includes("-")) {
      const parts = visitTimeRange.split("-").map((p) => p.trim());
      cleanFromTime = parts[0] || null;
      cleanToTime = parts[1] || null;
    } else if (!cleanFromTime && visitTime && typeof visitTime === "string" && visitTime.trim()) {
      cleanFromTime = visitTime.trim();
    }

    // Default fromTime to current time if neither was provided
    if (!cleanFromTime) {
      cleanFromTime = now.format("hh:mm A");
    }

    // 7. Check active attendance session for today to link visit
    const todayDate = now.format("YYYY-MM-DD");
    const activeAttendance = await SalesAttendance.findOne({
      executiveId: executive._id,
      date: todayDate,
      status: "active",
    });

    const formattedReason = cleanOtherReason
      ? reasons.map((r) => (r === "Others" ? `Others (${cleanOtherReason})` : r)).join(", ")
      : reasons.join(", ");

    // 8. Save SalesVisit record with executiveLocation (identical schema & tracking pattern as User & Payment)
    const visit = new SalesVisit({
      salesExecutiveId: executive._id,
      customerId: customer._id,
      reasons,
      otherReason: cleanOtherReason,
      formattedReason,
      visitDate: now.toDate(),
      fromTime: cleanFromTime,
      toTime: cleanToTime,
      executiveLocation: executiveLocation || null,
      location: {
        address: execAddress,
        latitude: execLat,
        longitude: execLng,
      },
      attendanceId: activeAttendance ? activeAttendance._id : null,
      status: "completed",
    });

    await visit.save();

    const formattedDateTime = formatCardDateTime(
      visit.visitDate,
      visit.fromTime,
      visit.toTime
    );

    const customerInitials = getCustomerInitials(customer.fullName || "Customer");

    return res.status(201).json({
      success: true,
      message: "Visit data added successfully",
      data: {
        _id: visit._id,
        customerId: customer._id,
        customerName: customer.fullName || "Customer",
        customerInitials,
        customerImage: customer.image || null,
        reasons: visit.reasons,
        otherReason: visit.otherReason,
        formattedReason: visit.formattedReason,
        fromTime: visit.fromTime,
        toTime: visit.toTime,
        formattedDateTime,
        location: execAddress,
        coordinates: {
          latitude: execLat,
          longitude: execLng,
        },
        executiveLocation: visit.executiveLocation || null,
        attendanceLinked: !!visit.attendanceId,
        createdAt: visit.createdAt,
      },
    });
  } catch (error) {
    console.error("addVisit Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while adding visit data",
      error: error.message,
    });
  }
};

/**
 * 3. GET MY VISITS LIST (Screen 4)
 * Route: GET /api/sales/visits/my-visits
 * Query params: timeframe, startDate, endDate, search, page, limit
 */
const getMyVisits = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    if (!executive) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Sales executive authentication required",
      });
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const timeframe = req.query.timeframe || req.query.filter || "this_month";
    const customStart = req.query.startDate || req.query.fromDate;
    const customEnd = req.query.endDate || req.query.toDate;
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

    const query = {
      salesExecutiveId: executive._id,
    };

    // Date range filter
    const dateRange = resolveVisitDateRange(timeframe, customStart, customEnd);
    if (dateRange) {
      query.visitDate = {
        $gte: dateRange.startDate,
        $lte: dateRange.endDate,
      };
    }

    // Search filter across customer fullName (via User lookup) and visit fields
    if (search) {
      const matchingCustomerIds = await User.find({
        fullName: { $regex: search, $options: "i" },
      }).distinct("_id");

      query.$or = [
        { customerId: { $in: matchingCustomerIds } },
        { "executiveLocation.address": { $regex: search, $options: "i" } },
        { "location.address": { $regex: search, $options: "i" } },
        { formattedReason: { $regex: search, $options: "i" } },
        { reasons: { $regex: search, $options: "i" } },
      ];
    }

    const [totalRecords, visits] = await Promise.all([
      SalesVisit.countDocuments(query),
      SalesVisit.find(query)
        .populate("customerId", "fullName image phone address customerType")
        .sort({ visitDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

    // Dynamic extraction of customerName, initials, and image from populated customer
    const formattedCards = visits.map((v) => {
      const cust = v.customerId && typeof v.customerId === "object" ? v.customerId : {};
      const customerId = cust._id || v.customerId;
      const customerName = cust.fullName || "Customer";
      const customerInitials = getCustomerInitials(customerName);
      const customerImage = cust.image || null;

      const formattedDateTime = formatCardDateTime(v.visitDate, v.fromTime, v.toTime);

      const locAddress =
        v.executiveLocation?.address ||
        v.location?.address ||
        "";
      const locLat =
        v.executiveLocation?.lat ??
        v.location?.latitude ??
        null;
      const locLng =
        v.executiveLocation?.lng ??
        v.location?.longitude ??
        null;

      return {
        _id: v._id,
        customerId,
        customerName,
        customerInitials,
        customerImage,
        fromTime: v.fromTime,
        toTime: v.toTime,
        formattedDateTime,
        reason: v.formattedReason || (Array.isArray(v.reasons) ? v.reasons.join(", ") : ""),
        reasons: v.reasons || [],
        otherReason: v.otherReason || null,
        location: locAddress,
        coordinates: {
          latitude: locLat,
          longitude: locLng,
        },
        executiveLocation: v.executiveLocation || null,
        createdAt: v.createdAt,
      };
    });

    return res.status(200).json({
      success: true,
      message: "My visits retrieved successfully",
      pagination: {
        totalRecords,
        currentPage: page,
        totalPages,
        limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      summary: {
        totalVisits: totalRecords,
        activeFilter: timeframe,
        dateRangeLabel: dateRange ? dateRange.label : "All Time",
      },
      data: formattedCards,
    });
  } catch (error) {
    console.error("getMyVisits Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching my visits",
      error: error.message,
    });
  }
};

/**
 * 4. GET VISIT DETAILS
 * Route: GET /api/sales/visits/details/:visitId
 */
const getVisitDetails = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    if (!executive) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Sales executive authentication required",
      });
    }

    const { visitId } = req.params;
    if (!visitId || !mongoose.Types.ObjectId.isValid(visitId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid visitId parameter",
      });
    }

    const visit = await SalesVisit.findOne({
      _id: visitId,
      salesExecutiveId: executive._id,
    })
      .populate("customerId", "fullName image phone address customerType")
      .lean();

    if (!visit) {
      return res.status(404).json({
        success: false,
        message: "Visit record not found",
      });
    }

    const cust = visit.customerId && typeof visit.customerId === "object" ? visit.customerId : {};
    const customerId = cust._id || visit.customerId;
    const customerName = cust.fullName || "Customer";
    const customerInitials = getCustomerInitials(customerName);
    const customerImage = cust.image || null;

    const formattedDateTime = formatCardDateTime(
      visit.visitDate,
      visit.fromTime,
      visit.toTime
    );

    const locAddress =
      visit.executiveLocation?.address ||
      visit.location?.address ||
      "";
    const locLat =
      visit.executiveLocation?.lat ??
      visit.location?.latitude ??
      null;
    const locLng =
      visit.executiveLocation?.lng ??
      visit.location?.longitude ??
      null;

    return res.status(200).json({
      success: true,
      message: "Visit details retrieved successfully",
      data: {
        _id: visit._id,
        customerId,
        customerName,
        customerInitials,
        customerImage,
        reasons: visit.reasons,
        otherReason: visit.otherReason,
        formattedReason: visit.formattedReason,
        fromTime: visit.fromTime,
        toTime: visit.toTime,
        formattedDateTime,
        location: locAddress,
        coordinates: {
          latitude: locLat,
          longitude: locLng,
        },
        executiveLocation: visit.executiveLocation || null,
        attendanceLinked: !!visit.attendanceId,
        createdAt: visit.createdAt,
      },
    });
  } catch (error) {
    console.error("getVisitDetails Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching visit details",
      error: error.message,
    });
  }
};

module.exports = {
  getVisitFormCustomers,
  addVisit,
  getMyVisits,
  getVisitDetails,
  getCustomerInitials,
  resolveVisitDateRange,
  formatCardDateTime,
  parseDateInput,
};
