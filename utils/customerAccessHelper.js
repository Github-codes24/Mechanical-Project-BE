const mongoose = require("mongoose");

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

module.exports = {
  escapeRegex,
  getExecutiveCities,
  getExecutiveCustomerFilter,
  isCustomerVisibleToExecutive,
};
