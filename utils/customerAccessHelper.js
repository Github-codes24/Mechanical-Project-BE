const mongoose = require("mongoose");
const User = require("../models/userModel");
const SalesOrder = require("../models/salesOrderModel");
const Order = require("../models/orderModel");

/**
 * Safely escape characters for RegExp
 */
const escapeRegex = (str) => {
  if (typeof str !== "string") return "";
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

/**
 * Extract and normalize assigned cities for an executive
 * @param {Object} executive
 * @returns {string[]}
 */
const getExecutiveCities = (executive) => {
  if (!executive) return [];
  const rawList = [];

  if (Array.isArray(executive.cities)) {
    rawList.push(...executive.cities);
  }
  if (executive.city && typeof executive.city === "string") {
    rawList.push(executive.city);
  }

  const seen = new Set();
  const normalized = [];

  for (const item of rawList) {
    if (typeof item === "string") {
      const trimmed = item.trim();
      const lower = trimmed.toLowerCase();
      if (trimmed.length > 0 && !seen.has(lower)) {
        seen.add(lower);
        normalized.push(trimmed);
      }
    }
  }

  return normalized;
};

/**
 * Builds the MongoDB query condition for customers accessible by a specific sales executive:
 * 1. Retailers located in any of the executive's assigned cities (by city field or address text)
 * 2. Wholesalers explicitly assigned to this executive (salesExecutiveIds or salesExecutiveId)
 *
 * @param {Object} executive - The sales executive document or req.salesExecutive
 * @returns {Object} MongoDB query filter object
 */
const getExecutiveCustomerFilter = (executive) => {
  if (!executive || !executive._id) {
    return { _id: null }; // Deny all if no executive attached
  }

  const executiveId = mongoose.Types.ObjectId.isValid(executive._id)
    ? new mongoose.Types.ObjectId(executive._id)
    : executive._id;

  const cleanCities = getExecutiveCities(executive);

  // Condition 1: Direct assignment / Added by executive (covers any customerType: retailer, wholesaler, etc.)
  const assignedCondition = {
    $or: [
      { salesExecutiveIds: executiveId },
      { salesExecutiveId: executiveId },
    ],
  };

  // Condition 2: Retailers in any of the executive's assigned cities
  let retailerCondition = null;
  if (cleanCities.length > 0) {
    const cityExactRegexes = cleanCities.map(
      (c) => new RegExp(`^${escapeRegex(c)}$`, "i")
    );
    const addressWordRegexes = cleanCities.map((c) => ({
      address: {
        $regex: new RegExp(
          `(^|[^a-zA-Z0-9])${escapeRegex(c)}([^a-zA-Z0-9]|$)`,
          "i"
        ),
      },
    }));

    retailerCondition = {
      customerType: { $regex: /^retailer$/i },
      $or: [
        { city: { $in: cityExactRegexes } },
        ...addressWordRegexes,
      ],
    };
  }

  if (retailerCondition) {
    return {
      isBlock: false,
      $or: [retailerCondition, assignedCondition],
    };
  }

  // If executive has no cities assigned: show customers directly created by or assigned to them (retailer or wholesaler)
  return {
    isBlock: false,
    ...assignedCondition,
  };
};

/**
 * In-memory check to verify if a single customer is accessible to an executive
 * @param {Object} customer - Customer/User object
 * @param {Object} executive - SalesExecutive object
 * @returns {boolean}
 */
const isCustomerVisibleToExecutive = (customer, executive) => {
  if (!customer || !executive || !executive._id) return false;
  if (customer.isBlock === true) return false;

  const executiveIdStr = executive._id.toString();

  // 1. Direct assignment / Created by executive:
  // If customer was added by or is directly assigned to this executive,
  // they are always visible (retailer, wholesaler, or any customerType)
  if (customer.salesExecutiveId && customer.salesExecutiveId.toString() === executiveIdStr) {
    return true;
  }
  if (Array.isArray(customer.salesExecutiveIds)) {
    const isAssigned = customer.salesExecutiveIds.some(
      (id) => id && (id._id ? id._id.toString() : id.toString()) === executiveIdStr
    );
    if (isAssigned) return true;
  }

  // 2. Retailers in assigned cities (by city field or address text)
  const customerType = (customer.customerType || "").toString().trim().toLowerCase();
  if (customerType === "retailer") {
    const cities = getExecutiveCities(executive);
    if (cities.length === 0) return false;

    const customerCity = (customer.city || "").toString().trim().toLowerCase();
    const customerAddress = (customer.address || "").toString();

    for (const city of cities) {
      const cityLower = city.toLowerCase();
      // Match dedicated city
      if (customerCity && customerCity === cityLower) {
        return true;
      }
      // Match within address text
      const wordRegex = new RegExp(`(^|[^a-zA-Z0-9])${escapeRegex(city)}([^a-zA-Z0-9]|$)`, "i");
      if (customerAddress && wordRegex.test(customerAddress)) {
        return true;
      }
    }
    return false;
  }

  return false;
};

const normalizePhoneLast10 = (phone) => {
  if (!phone) return "";
  const clean = phone.toString().replace(/^\+91/, "").replace(/\D/g, "");
  return clean.length >= 10 ? clean.slice(-10) : clean;
};

/**
 * Fetch all customers visible/assigned to a sales executive (unblocked assigned wholesalers/customers + city retailers).
 */
const getAccessibleCustomersForExecutive = async (executive) => {
  const executiveFilter = getExecutiveCustomerFilter(executive);
  const customers = await User.find(executiveFilter)
    .select("_id userId fullName phone address")
    .lean();

  const customerObjectIds = [];
  const customerUserIds = [];
  const customerPhones = [];

  for (const c of customers || []) {
    if (c._id) customerObjectIds.push(c._id);
    if (c.userId && typeof c.userId === "string" && c.userId.trim()) {
      customerUserIds.push(c.userId.trim());
    }
    const cleanPhone = normalizePhoneLast10(c.phone);
    if (cleanPhone && cleanPhone.length >= 10) {
      customerPhones.push(cleanPhone);
    }
    if (c.phone && typeof c.phone === "string" && c.phone.trim()) {
      customerPhones.push(c.phone.trim());
    }
  }

  return {
    customers: customers || [],
    customerObjectIds,
    customerUserIds: Array.from(new Set(customerUserIds)),
    customerPhones: Array.from(new Set(customerPhones)),
  };
};

/**
 * Build MongoDB scope query matching orders created by the executive OR placed by/for any assigned customer.
 */
const buildExecutiveOrderScopeQuery = (executive, customerObjectIds = []) => {
  const orClauses = [];
  if (executive && executive._id) {
    orClauses.push({ salesExecutiveId: executive._id });
  }
  if (Array.isArray(customerObjectIds) && customerObjectIds.length > 0) {
    orClauses.push({ userId: { $in: customerObjectIds } });
  }
  if (orClauses.length === 0) return { _id: null };
  return orClauses.length === 1 ? orClauses[0] : { $or: orClauses };
};

/**
 * Build MongoDB scope query matching payments created by the executive OR belonging to any assigned customer.
 */
const buildExecutivePaymentScopeQuery = (
  executive,
  { customerObjectIds = [], customerUserIds = [], customerPhones = [] } = {}
) => {
  const orClauses = [];
  if (executive && executive._id) {
    orClauses.push({ salesExecutiveId: executive._id });
  }
  if (Array.isArray(customerObjectIds) && customerObjectIds.length > 0) {
    orClauses.push({ customerId: { $in: customerObjectIds } });
  }
  if (Array.isArray(customerUserIds) && customerUserIds.length > 0) {
    orClauses.push({ userId: { $in: customerUserIds } });
  }
  if (Array.isArray(customerPhones) && customerPhones.length > 0) {
    orClauses.push({ phoneNumber: { $in: customerPhones } });
  }
  if (orClauses.length === 0) return { _id: null };
  return orClauses.length === 1 ? orClauses[0] : { $or: orClauses };
};

/**
 * Fetch merged, deduplicated orders from both SalesOrder and main Order collections
 * matching a given scope query (e.g. executive + assigned customers, or a single customer).
 * Deduplicates approved SalesOrders that already point to Order._id via confirmedOrderId.
 */
const fetchMergedOrdersForScope = async (
  scopeQuery,
  { status = "", orderId = "", search = "", dateRange = null, populateUser = true } = {}
) => {
  const confirmedRefs = await SalesOrder.find({
    ...scopeQuery,
    confirmedOrderId: { $ne: null },
  })
    .select("confirmedOrderId")
    .lean();

  const confirmedOrderIds = (confirmedRefs || [])
    .map((r) => r.confirmedOrderId)
    .filter(Boolean);

  const buildCollectionQuery = (excludeConfirmed = false) => {
    const andClauses = [scopeQuery];

    if (excludeConfirmed && confirmedOrderIds.length > 0) {
      andClauses.push({ _id: { $nin: confirmedOrderIds } });
    }

    if (orderId) {
      const cleanOrderId = orderId.toString().replace(/^#/, "").trim();
      andClauses.push({ orderId: { $regex: new RegExp(`^#?${escapeRegex(cleanOrderId)}$`, "i") } });
    }

    if (status && status.toLowerCase() !== "all") {
      andClauses.push({ status: { $regex: new RegExp(`^${escapeRegex(status)}$`, "i") } });
    }

    if (dateRange && dateRange.startDate && dateRange.endDate) {
      andClauses.push({
        createdAt: {
          $gte: dateRange.startDate,
          $lte: dateRange.endDate,
        },
      });
    }

    return andClauses.length === 1 ? andClauses[0] : { $and: andClauses };
  };

  let soQuery = SalesOrder.find(buildCollectionQuery(false)).sort({ createdAt: -1 });
  let ordQuery = Order.find(buildCollectionQuery(true)).sort({ createdAt: -1 });

  if (populateUser) {
    soQuery = soQuery.populate("userId", "fullName phone address image");
    ordQuery = ordQuery.populate("userId", "fullName phone address image");
  }

  const [salesOrders, mainOrders] = await Promise.all([soQuery.lean(), ordQuery.lean()]);

  const tagged = [
    ...(salesOrders || []).map((o) => ({ ...o, _sourceCollection: "salesOrder" })),
    ...(mainOrders || []).map((o) => ({ ...o, _sourceCollection: "order" })),
  ];

  // Apply search filter after populate so both deliveryDetails and User fields are matched reliably
  const cleanSearch = (search || "").toString().trim().toLowerCase();
  const cleanSearchBare = cleanSearch.replace(/^#/, "");

  const filtered = cleanSearch
    ? tagged.filter((o) => {
        const oid = (o.orderId || "").toString().toLowerCase();
        const name = (o.deliveryDetails?.name || o.userId?.fullName || "").toString().toLowerCase();
        const phone = (o.deliveryDetails?.phone || o.userId?.phone || "").toString().toLowerCase();
        const address = (o.deliveryDetails?.address || o.userId?.address || "").toString().toLowerCase();
        return (
          oid.includes(cleanSearchBare) ||
          name.includes(cleanSearch) ||
          phone.includes(cleanSearch) ||
          address.includes(cleanSearch)
        );
      })
    : tagged;

  filtered.sort((a, b) => new Date(b.createdAt || b.date || 0) - new Date(a.createdAt || a.date || 0));
  return filtered;
};

module.exports = {
  escapeRegex,
  normalizePhoneLast10,
  getExecutiveCities,
  getExecutiveCustomerFilter,
  isCustomerVisibleToExecutive,
  getAccessibleCustomersForExecutive,
  buildExecutiveOrderScopeQuery,
  buildExecutivePaymentScopeQuery,
  fetchMergedOrdersForScope,
};
