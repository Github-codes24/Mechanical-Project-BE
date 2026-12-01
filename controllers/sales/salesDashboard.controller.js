const moment = require("moment");
const mongoose = require("mongoose");
const User = require("../../models/userModel");
const SalesOrder = require("../../models/salesOrderModel");
const KYC = require("../../models/kycModel");
const Payment = require("../../models/paymentModel");
const {
  getExecutiveCustomerFilter,
  getAccessibleCustomersForExecutive,
  buildExecutiveOrderScopeQuery,
  fetchMergedOrdersForScope,
} = require("../../utils/customerAccessHelper");

/**
 * Format currency in Indian Rupees format (₹ X,XX,XXX)
 */
const formatCurrency = (amount) => {
  const num = Number(amount || 0);
  return `₹ ${num.toLocaleString("en-IN")}`;
};

/**
 * Format orderId with '#' prefix
 */
const formatOrderId = (id) => {
  if (!id) return "";
  const clean = id.toString().trim();
  return clean.startsWith("#") ? clean : `#${clean}`;
};

/**
 * Format Date & Time as 'DD/MM/YYYY - hh:mm A'
 */
const formatDateTime = (date) => {
  if (!date) return "";
  return moment(date).format("DD/MM/YYYY - hh:mm A");
};

/**
 * Helper to compute date range for dashboard snapshot filters
 */
const getDateRange = (timeframe, customStart, customEnd) => {
  if (customStart && customEnd) {
    return {
      startDate: moment(customStart).startOf("day").toDate(),
      endDate: moment(customEnd).endOf("day").toDate(),
    };
  }

  const now = moment();
  switch ((timeframe || "this_month").toLowerCase().trim()) {
    case "today":
      return {
        startDate: now.clone().startOf("day").toDate(),
        endDate: now.clone().endOf("day").toDate(),
      };
    case "this_week":
    case "week":
      return {
        startDate: now.clone().startOf("isoWeek").toDate(),
        endDate: now.clone().endOf("isoWeek").toDate(),
      };
    case "this_month":
    case "month":
      return {
        startDate: now.clone().startOf("month").toDate(),
        endDate: now.clone().endOf("month").toDate(),
      };
    case "this_year":
    case "year":
      return {
        startDate: now.clone().startOf("year").toDate(),
        endDate: now.clone().endOf("year").toDate(),
      };
    case "all":
    case "all_time":
      return null;
    default:
      return {
        startDate: now.clone().startOf("month").toDate(),
        endDate: now.clone().endOf("month").toDate(),
      };
  }
};

/**
 * Dynamic Greeting Generator based on current local hour
 */
const getGreetingText = (name) => {
  const hour = new Date().getHours();
  let timeOfDay = "Good Morning";
  if (hour >= 12 && hour < 17) {
    timeOfDay = "Good Afternoon";
  } else if (hour >= 17) {
    timeOfDay = "Good Evening";
  }
  return {
    timeGreeting: timeOfDay,
    fullGreeting: `${timeOfDay},\n${name || "Sales Executive"}!`,
  };
};

/**
 * 1. GET SALES DASHBOARD
 * Consolidated dashboard endpoint returning greeting, snapshot metrics,
 * customer outstanding preview, recent customers preview, and recent orders preview.
 * Route: GET /api/sales/dashboard
 */
const getDashboardData = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    const timeframe = req.query.timeframe || "this_month";
    const dateRange = getDateRange(timeframe, req.query.startDate, req.query.endDate);

    const greetingInfo = getGreetingText(executive ? executive.executiveName : "Sales Executive");

    // Base query conditions for Snapshot by timeframe
    const userDateQuery = {
      isBlock: false,
      salesExecutiveId: executive._id,
    };
    if (dateRange) {
      userDateQuery.createdAt = { $gte: dateRange.startDate, $lte: dateRange.endDate };
    }

    const { customerObjectIds } = await getAccessibleCustomersForExecutive(executive);
    const orderScopeQuery = buildExecutiveOrderScopeQuery(executive, customerObjectIds);

    // 1. Parallel Snapshot Queries (Onboarded customers + merged orders of assigned customers & executive)
    const [
      customerOnboardedCount,
      snapshotMergedOrders,
      allMergedOrders,
    ] = await Promise.all([
      User.countDocuments(userDateQuery),
      fetchMergedOrdersForScope(orderScopeQuery, {
        dateRange,
        populateUser: false,
      }),
      fetchMergedOrdersForScope(orderScopeQuery, {
        populateUser: true,
      }),
    ]);

    const totalOrderCount = snapshotMergedOrders.length;
    const approvedOrderCount = snapshotMergedOrders.filter(
      (o) => (o.status || "").toLowerCase() === "approved"
    ).length;
    const rejectedOrderCount = snapshotMergedOrders.filter(
      (o) => (o.status || "").toLowerCase() === "rejected"
    ).length;
    const pendingOrderCount = snapshotMergedOrders.filter(
      (o) => (o.status || "").toLowerCase() === "pending"
    ).length;

    // 2. Customer's Outstanding Preview (Top 5 unblocked customers with pending balances visible to this executive)
    const executiveCustomerFilter = getExecutiveCustomerFilter(executive);
    const outstandingAggregation = await User.aggregate([
      {
        $match: {
          $and: [
            { isBlock: false },
            executiveCustomerFilter,
          ],
        },
      },
      {
        $addFields: {
          outstandingAmount: {
            $add: [
              { $ifNull: ["$totalWithTaxOrdersPendingAmount", 0] },
              { $ifNull: ["$totalWithoutTaxOrdersPendingAmount", 0] },
            ],
          },
        },
      },
      {
        $match: {
          outstandingAmount: { $gt: 0 },
        },
      },
      {
        $facet: {
          totalCount: [{ $count: "count" }],
          totalOutstandingSum: [
            {
              $group: {
                _id: null,
                total: { $sum: "$outstandingAmount" },
              },
            },
          ],
          preview: [
            { $sort: { outstandingAmount: -1, createdAt: -1 } },
            { $limit: 5 },
            {
              $project: {
                _id: 1,
                userId: 1,
                fullName: 1,
                phone: 1,
                address: 1,
                image: 1,
                salesExecutiveId: 1,
                outstandingAmount: 1,
              },
            },
          ],
        },
      },
    ]);

    const outstandingFacet = outstandingAggregation[0] || {};
    const totalOutstandingCustomers = outstandingFacet.totalCount?.[0]?.count || 0;
    const totalOutstandingAmount = outstandingFacet.totalOutstandingSum?.[0]?.total || 0;
    const rawOutstandingPreview = outstandingFacet.preview || [];

    // Fetch KYC status for outstanding preview customers to determine canEdit permission
    const outstandingPreviewUserIds = rawOutstandingPreview.map((u) => u._id);
    const outstandingKycs = await KYC.find({ userId: { $in: outstandingPreviewUserIds } }).select("userId status").lean();
    const outstandingKycMap = new Map();
    outstandingKycs.forEach((k) => {
      outstandingKycMap.set(k.userId.toString(), (k.status || "pending").toLowerCase());
    });

    const outstandingPreview = rawOutstandingPreview.map((u) => {
      const rawKycStatus = outstandingKycMap.get(u._id.toString()) || "pending";
      const isAddedByExecutive = Boolean(
        u.salesExecutiveId &&
        executive &&
        u.salesExecutiveId.toString() === executive._id.toString()
      );
      const canEdit = Boolean(isAddedByExecutive && rawKycStatus === "rejected");

      return {
        _id: u._id,
        userId: u.userId,
        fullName: u.fullName || "Customer",
        phone: u.phone || "",
        address: u.address || "",
        image: u.image || null,
        outstandingAmount: u.outstandingAmount,
        formattedAmount: formatCurrency(u.outstandingAmount),
        kycStatus: rawKycStatus,
        isVerified: rawKycStatus === "approved",
        isAddedByYou: isAddedByExecutive,
        canEdit: canEdit,
      };
    });

    // 3. Customers Preview (5 most recent unblocked customers visible to this executive)
    const [totalCustomersCount, recentUsers] = await Promise.all([
      User.countDocuments(executiveCustomerFilter),
      User.find(executiveCustomerFilter)
        .sort({ createdAt: -1 })
        .limit(5)
        .select("_id userId fullName phone address image customerType salesExecutiveId totalWithTaxOrdersPendingAmount totalWithoutTaxOrdersPendingAmount createdAt")
        .lean(),
    ]);

    const recentUserIds = recentUsers.map((u) => u._id);
    const recentKycs = await KYC.find({ userId: { $in: recentUserIds } }).select("userId status").lean();
    const recentKycMap = new Map();
    recentKycs.forEach((k) => {
      recentKycMap.set(k.userId.toString(), (k.status || "pending").toLowerCase());
    });

    const customersPreview = recentUsers.map((u) => {
      const pending = (u.totalWithTaxOrdersPendingAmount || 0) + (u.totalWithoutTaxOrdersPendingAmount || 0);
      const rawKycStatus = recentKycMap.get(u._id.toString()) || "pending";
      const isAddedByExecutive = Boolean(
        u.salesExecutiveId &&
        executive &&
        u.salesExecutiveId.toString() === executive._id.toString()
      );
      const canEdit = Boolean(isAddedByExecutive && rawKycStatus === "rejected");

      return {
        _id: u._id,
        userId: u.userId,
        fullName: u.fullName || "Customer",
        phone: u.phone || "",
        address: u.address || "",
        image: u.image || null,
        customerType: u.customerType || "",
        kycStatus: rawKycStatus,
        isVerified: rawKycStatus === "approved",
        isAddedByYou: isAddedByExecutive,
        canEdit: canEdit,
        outstandingAmount: pending,
        formattedAmount: formatCurrency(pending),
        createdAt: u.createdAt,
      };
    });

    // 4. Orders Preview (5 most recent orders across assigned customers + created by this sales executive)
    const totalOrdersCount = allMergedOrders.length;
    const recentOrders = allMergedOrders.slice(0, 5);

    const ordersPreview = recentOrders.map((o) => {
      const customerName =
        o.deliveryDetails?.name ||
        o.userId?.fullName ||
        "Customer";
      const address =
        o.deliveryDetails?.address ||
        o.userId?.address ||
        "";
      const phone =
        o.deliveryDetails?.phone ||
        o.userId?.phone ||
        "";

      return {
        _id: o._id,
        orderId: o.orderId || "",
        formattedOrderId: formatOrderId(o.orderId),
        status: o.status || "Pending",
        source: o._sourceCollection || "salesOrder",
        orderCreatedBy: o.orderCreatedBy || "salesExecutive",
        customerName: customerName.trim(),
        address: address.trim(),
        phone: phone.trim(),
        date: o.date || o.createdAt,
        dateTimeFormatted: formatDateTime(o.date || o.createdAt),
        totalAmount: o.totalAmount || 0,
        formattedTotalAmount: formatCurrency(o.totalAmount || 0),
        pendingAmount: o.pendingAmount || 0,
        itemCount: Array.isArray(o.products) ? o.products.length : 0,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Dashboard data retrieved successfully",
      data: {
        executive: {
          _id: executive?._id,
          executiveName: executive?.executiveName || "",
          mobileNumber: executive?.mobileNumber || "",
          email: executive?.email || "",
          greeting: greetingInfo.fullGreeting,
          timeGreeting: greetingInfo.timeGreeting,
        },
        snapshot: {
          timeframe,
          customerOnboarded: customerOnboardedCount,
          totalOrder: totalOrderCount,
          approvedOrder: approvedOrderCount,
          rejectedOrder: rejectedOrderCount,
          pendingOrder: pendingOrderCount,
        },
        customersOutstanding: {
          totalCount: totalOutstandingCustomers,
          totalOutstandingAmount,
          formattedTotalOutstandingAmount: formatCurrency(totalOutstandingAmount),
          preview: outstandingPreview,
        },
        customers: {
          totalCount: totalCustomersCount,
          preview: customersPreview,
        },
        orders: {
          totalCount: totalOrdersCount,
          preview: ordersPreview,
        },
      },
    });
  } catch (error) {
    console.error("Sales Dashboard Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching dashboard data",
      error: error.message,
    });
  }
};

/**
 * 2. GET CUSTOMERS OUTSTANDING (Full List with Search & Pagination)
 * For the "Customer's Outstanding -> View All" Screen
 * Route: GET /api/sales/dashboard/customers-outstanding
 */
const getCustomersOutstanding = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit) || 10));
    const skip = (page - 1) * limit;
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

    const executiveFilter = getExecutiveCustomerFilter(req.salesExecutive);
    const matchConditions = [
      { isBlock: false },
      executiveFilter,
    ];
    if (search) {
      matchConditions.push({
        $or: [
          { fullName: { $regex: search, $options: "i" } },
          { contactPersonName: { $regex: search, $options: "i" } },
          { phone: { $regex: search, $options: "i" } },
          { alternateNumber: { $regex: search, $options: "i" } },
          { address: { $regex: search, $options: "i" } },
          { city: { $regex: search, $options: "i" } },
          { userId: { $regex: search, $options: "i" } },
        ],
      });
    }

    const pipeline = [
      {
        $match: {
          $and: matchConditions,
        },
      },
      {
        $addFields: {
          outstandingAmount: {
            $add: [
              { $ifNull: ["$totalWithTaxOrdersPendingAmount", 0] },
              { $ifNull: ["$totalWithoutTaxOrdersPendingAmount", 0] },
            ],
          },
        },
      },
      {
        $match: {
          outstandingAmount: { $gt: 0 },
        },
      },
      {
        $facet: {
          totalCount: [{ $count: "count" }],
          totalOutstandingSum: [
            {
              $group: {
                _id: null,
                total: { $sum: "$outstandingAmount" },
              },
            },
          ],
          records: [
            { $sort: { outstandingAmount: -1, createdAt: -1 } },
            { $skip: skip },
            { $limit: limit },
            {
              $project: {
                _id: 1,
                userId: 1,
                fullName: 1,
                phone: 1,
                address: 1,
                image: 1,
                customerType: 1,
                salesExecutiveId: 1,
                totalWithTaxOrdersPendingAmount: 1,
                totalWithoutTaxOrdersPendingAmount: 1,
                outstandingAmount: 1,
                createdAt: 1,
              },
            },
          ],
        },
      },
    ];

    const result = await User.aggregate(pipeline);
    const facetData = result[0] || {};
    const totalRecords = facetData.totalCount?.[0]?.count || 0;
    const totalOutstandingAmount = facetData.totalOutstandingSum?.[0]?.total || 0;
    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

    const records = facetData.records || [];
    const userIds = records.map((u) => u._id);
    const phones = records.map((u) => u.phone).filter(Boolean);

    const [kycs, pendingPayments] = await Promise.all([
      KYC.find({ userId: { $in: userIds } }).select("userId status").lean(),
      Payment.find({ phoneNumber: { $in: phones }, status: "Pending" }).select("phoneNumber paymentAmount").lean(),
    ]);

    const kycMap = new Map();
    kycs.forEach((k) => {
      kycMap.set(k.userId.toString(), (k.status || "pending").toLowerCase());
    });

    const pendingMap = new Map();
    pendingPayments.forEach((p) => {
      const current = pendingMap.get(p.phoneNumber) || 0;
      pendingMap.set(p.phoneNumber, current + (Number(p.paymentAmount) || 0));
    });

    let totalUnderReviewAmount = 0;

    const customers = records.map((u) => {
      const rawStatus = kycMap.get(u._id.toString()) || "pending";
      const underReview = Number((pendingMap.get(u.phone) || 0).toFixed(2));
      totalUnderReviewAmount += underReview;

      const grossOutstanding = Number(u.outstandingAmount || 0);
      const netToCollect = Math.max(0, Number((grossOutstanding - underReview).toFixed(2)));

      const isAddedByExecutive = Boolean(
        u.salesExecutiveId &&
        req.salesExecutive &&
        u.salesExecutiveId.toString() === req.salesExecutive._id.toString()
      );
      const canEdit = Boolean(isAddedByExecutive && rawStatus === "rejected");

      return {
        _id: u._id,
        userId: u.userId,
        fullName: u.fullName || "Customer",
        contactPersonName: u.contactPersonName || null,
        phone: u.phone || "",
        alternateNumber: u.alternateNumber || null,
        city: u.city || "",
        address: u.address || "",
        image: u.image || null,
        customerType: u.customerType || "",
        kycStatus: rawStatus,
        isVerified: rawStatus === "approved",
        isAddedByYou: isAddedByExecutive,
        canEdit: canEdit,
        grossOutstandingAmount: grossOutstanding,
        formattedGrossOutstandingAmount: formatCurrency(grossOutstanding),
        paymentUnderReview: underReview,
        formattedPaymentUnderReview: formatCurrency(underReview),
        outstandingAmount: netToCollect,
        formattedAmount: formatCurrency(netToCollect),
        createdAt: u.createdAt,
      };
    });

    const netTotalOutstanding = Math.max(0, Number((totalOutstandingAmount - totalUnderReviewAmount).toFixed(2)));

    return res.status(200).json({
      success: true,
      message: "Customer's outstanding list retrieved successfully",
      pagination: {
        totalRecords,
        currentPage: page,
        totalPages,
        limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      summary: {
        grossTotalOutstandingAmount: totalOutstandingAmount,
        formattedGrossTotalOutstandingAmount: formatCurrency(totalOutstandingAmount),
        totalPaymentUnderReview: Number(totalUnderReviewAmount.toFixed(2)),
        formattedTotalPaymentUnderReview: formatCurrency(totalUnderReviewAmount),
        totalOutstandingAmount: netTotalOutstanding,
        formattedTotalOutstandingAmount: formatCurrency(netTotalOutstanding),
        totalCustomersWithOutstanding: totalRecords,
      },
      data: customers,
    });
  } catch (error) {
    console.error("Customers Outstanding Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching customers outstanding",
      error: error.message,
    });
  }
};

/**
 * 3. GET ALL CUSTOMERS (Full Directory for Customers Tab / View All)
 * Route: GET /api/sales/dashboard/customers
 */
const getAllCustomers = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit) || 10));
    const skip = (page - 1) * limit;
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const customerType = typeof req.query.customerType === "string" ? req.query.customerType.trim() : "";
    const rawFilter = (req.query.filter || req.query.tab || req.query.status || "all").toString().trim().toLowerCase();

    const executiveFilter = getExecutiveCustomerFilter(req.salesExecutive);
    const andConditions = [
      { isBlock: false },
      executiveFilter,
    ];

    // 1. Filter by "added_by_you" / "my_customers"
    if (
      rawFilter === "added_by_you" ||
      rawFilter === "addedbyyou" ||
      rawFilter === "my_customers" ||
      req.query.addedByYou === "true"
    ) {
      andConditions.push({
        $or: [
          { salesExecutiveId: req.salesExecutive._id },
          { salesExecutiveIds: req.salesExecutive._id },
        ],
      });
    }

    // 2. Filter by KYC Status: pending / approved / rejected
    let kycStatusFilter = null;
    if (["pending", "approved", "rejected"].includes(rawFilter)) {
      kycStatusFilter = rawFilter;
    } else if (
      req.query.kycStatus &&
      ["pending", "approved", "rejected"].includes(req.query.kycStatus.trim().toLowerCase())
    ) {
      kycStatusFilter = req.query.kycStatus.trim().toLowerCase();
    }

    if (kycStatusFilter) {
      const matchingKycUserIds = await KYC.distinct("userId", {
        status: { $regex: new RegExp(`^${kycStatusFilter}$`, "i") },
      });
      andConditions.push({ _id: { $in: matchingKycUserIds } });
    }

    if (customerType && customerType.toLowerCase() !== "all") {
      andConditions.push({ customerType: { $regex: new RegExp(`^${customerType}$`, "i") } });
    }

    if (search) {
      andConditions.push({
        $or: [
          { fullName: { $regex: search, $options: "i" } },
          { contactPersonName: { $regex: search, $options: "i" } },
          { phone: { $regex: search, $options: "i" } },
          { alternateNumber: { $regex: search, $options: "i" } },
          { address: { $regex: search, $options: "i" } },
          { city: { $regex: search, $options: "i" } },
          { userId: { $regex: search, $options: "i" } },
          { email: { $regex: search, $options: "i" } },
        ],
      });
    }

    // 3. Date Range Filter: timeframe ('today', 'this_week', 'this_month', 'this_year', 'all') or custom startDate & endDate
    const timeframe = req.query.timeframe;
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;

    if (timeframe || (startDate && endDate)) {
      const dateRange = getDateRange(timeframe, startDate, endDate);
      if (dateRange) {
        andConditions.push({
          createdAt: {
            $gte: dateRange.startDate,
            $lte: dateRange.endDate,
          },
        });
      }
    }

    const query = { $and: andConditions };

    // Fetch tab status user IDs scoped to executive's visible customers
    const [pendingKycIds, approvedKycIds, rejectedKycIds] = await Promise.all([
      KYC.distinct("userId", { status: { $regex: /^pending$/i } }),
      KYC.distinct("userId", { status: { $regex: /^approved$/i } }),
      KYC.distinct("userId", { status: { $regex: /^rejected$/i } }),
    ]);

    // Parallel queries: paginated records + category counts for UI tabs
    const [
      totalRecords,
      users,
      allCount,
      pendingCount,
      approvedCount,
      rejectedCount,
      addedByYouCount,
    ] = await Promise.all([
      User.countDocuments(query),
      User.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments({ $and: [{ isBlock: false }, executiveFilter] }),
      User.countDocuments({ $and: [{ _id: { $in: pendingKycIds } }, { isBlock: false }, executiveFilter] }),
      User.countDocuments({ $and: [{ _id: { $in: approvedKycIds } }, { isBlock: false }, executiveFilter] }),
      User.countDocuments({ $and: [{ _id: { $in: rejectedKycIds } }, { isBlock: false }, executiveFilter] }),
      User.countDocuments({
        $and: [
          { isBlock: false },
          executiveFilter,
          {
            $or: [
              { salesExecutiveId: req.salesExecutive._id },
              { salesExecutiveIds: req.salesExecutive._id },
            ],
          },
        ],
      }),
    ]);

    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

    const userIds = users.map((u) => u._id);
    const kycs = await KYC.find({ userId: { $in: userIds } }).select("userId status").lean();
    const kycMap = new Map();
    kycs.forEach((k) => {
      kycMap.set(k.userId.toString(), (k.status || "pending").toLowerCase());
    });

    const customers = users.map((u) => {
      const outstandingAmount =
        (u.totalWithTaxOrdersPendingAmount || 0) +
        (u.totalWithoutTaxOrdersPendingAmount || 0);

      const rawStatus = kycMap.get(u._id.toString()) || "pending";
      const isAddedByExecutive = Boolean(
        u.salesExecutiveId &&
        req.salesExecutive &&
        u.salesExecutiveId.toString() === req.salesExecutive._id.toString()
      );
      const canEdit = Boolean(isAddedByExecutive && rawStatus === "rejected");

      return {
        _id: u._id,
        userId: u.userId,
        fullName: u.fullName || "Customer",
        contactPersonName: u.contactPersonName || null,
        phone: u.phone || "",
        alternateNumber: u.alternateNumber || null,
        city: u.city || "",
        email: u.email || "",
        address: u.address || "",
        image: u.image || null,
        customerType: u.customerType || "",
        kycStatus: rawStatus,
        isVerified: rawStatus === "approved",
        isAddedByYou: isAddedByExecutive,
        canEdit: canEdit,
        outstandingAmount,
        formattedAmount: formatCurrency(outstandingAmount),
        createdAt: u.createdAt,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Customers list retrieved successfully",
      filter: rawFilter,
      counts: {
        all: allCount,
        pending: pendingCount,
        approved: approvedCount,
        rejected: rejectedCount,
        addedByYou: addedByYouCount,
      },
      pagination: {
        totalRecords,
        currentPage: page,
        totalPages,
        limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: customers,
    });
  } catch (error) {
    console.error("Get All Customers Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching customers",
      error: error.message,
    });
  }
};

module.exports = {
  getDashboardData,
  getCustomersOutstanding,
  getAllCustomers,
  formatCurrency,
  formatOrderId,
  formatDateTime,
  getDateRange,
  getGreetingText,
};
