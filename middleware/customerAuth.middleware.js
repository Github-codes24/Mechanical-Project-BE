const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/userModel");

const getCustomerAccessSecret = () =>
  process.env.CUSTOMER_JWT_SECRET || process.env.JWT_SECRET || "MORE_APP_CUSTOMER_@987";

const getCustomerRefreshSecret = () =>
  process.env.CUSTOMER_JWT_REFRESH_SECRET ||
  process.env.JWT_REFRESH_SECRET ||
  process.env.CUSTOMER_JWT_SECRET ||
  process.env.JWT_SECRET ||
  "MORE_APP_CUSTOMER_REFRESH_@987";

const getCustomerAccessExpiry = () =>
  process.env.CUSTOMER_ACCESS_TOKEN_EXPIRY || "365d";

const getCustomerRefreshExpiry = () =>
  process.env.CUSTOMER_REFRESH_TOKEN_EXPIRY || "365d";

/**
 * Extracts bearer/x-access-token/query token cleanly from request.
 */
const extractTokenFromRequest = (req) => {
  let token = null;

  if (req?.headers?.authorization) {
    let authHeader = req.headers.authorization.toString().trim();
    while (/^Bearer\s+/i.test(authHeader)) {
      authHeader = authHeader.replace(/^Bearer\s+/i, "").trim();
    }
    token = authHeader.replace(/^["']|["']$/g, "").trim();
  } else if (req?.headers?.["x-access-token"]) {
    let xHeader = req.headers["x-access-token"].toString().trim();
    while (/^Bearer\s+/i.test(xHeader)) {
      xHeader = xHeader.replace(/^Bearer\s+/i, "").trim();
    }
    token = xHeader.replace(/^["']|["']$/g, "").trim();
  } else if (req?.query?.token) {
    // Allows authenticated PDF view/download links in WebView / external browser tabs
    const rawQueryTok = Array.isArray(req.query.token)
      ? req.query.token[0]
      : req.query.token;
    token = String(rawQueryTok || "")
      .trim()
      .replace(/^["']|["']$/g, "")
      .trim();
  }

  if (!token || token === "undefined" || token === "null") {
    return null;
  }
  return token;
};

/**
 * Middleware to authenticate Customer App requests via JWT Access Token.
 * - Enforces valid non-expired access token
 * - Rejects revoked / logged-out tokens (tokenVersion mismatch)
 * - Rejects blocked customers (isBlock: true -> 403 ACCOUNT_BLOCKED)
 */
const verifyCustomerToken = async (req, res, next) => {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        code: "TOKEN_MISSING",
        message: "Access denied. No authentication token provided.",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, getCustomerAccessSecret());
    } catch (err) {
      if (err.name === "TokenExpiredError") {
        return res.status(401).json({
          success: false,
          code: "TOKEN_EXPIRED",
          expired: true,
          message: "Authentication token has expired. Please log in again.",
        });
      }
      return res.status(401).json({
        success: false,
        code: "TOKEN_INVALID",
        message: "Invalid authentication token.",
      });
    }

    if (
      !decoded?.id ||
      !mongoose.Types.ObjectId.isValid(decoded.id) ||
      (decoded.tokenType && decoded.tokenType !== "access")
    ) {
      return res.status(401).json({
        success: false,
        code: "TOKEN_INVALID",
        message: "Invalid access token.",
      });
    }

    if (decoded.role && decoded.role !== "customer") {
      return res.status(403).json({
        success: false,
        code: "FORBIDDEN_ROLE",
        message: "Access denied for this token role.",
      });
    }

    const customer = await User.findById(decoded.id);
    if (!customer) {
      return res.status(401).json({
        success: false,
        code: "USER_NOT_FOUND",
        message: "Customer account not found.",
      });
    }

    if (
      customer.tokenVersion !== undefined &&
      decoded.tokenVersion !== undefined &&
      Number(decoded.tokenVersion) !== Number(customer.tokenVersion)
    ) {
      return res.status(401).json({
        success: false,
        code: "SESSION_REVOKED",
        message: "Session has been logged out or revoked. Please log in again.",
      });
    }

    if (customer.isBlock) {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_BLOCKED",
        isBlocked: true,
        isBlock: true,
        accountStatus: "blocked",
        message:
          "Your account has been blocked by administrator. Please contact customer support.",
      });
    }

    req.customer = customer;
    req.user = customer;
    next();
  } catch (error) {
    console.error("Customer Auth Middleware Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error during authentication.",
      error: error.message,
    });
  }
};

/**
 * Enforces authenticated customer's Mongo _id across params.userId, query.userId/customerId,
 * and body.userId (Option 2: backward-compatible :userId URLs + strict token identity lock).
 */
const injectCustomerUserId = (req, _res, next) => {
  const authId = req.customer?._id || req.user?._id;
  if (authId) {
    const idStr = authId.toString();
    req.params.userId = idStr;
    if (req.query && typeof req.query === "object") {
      if ("userId" in req.query) req.query.userId = idStr;
      if ("customerId" in req.query) req.query.customerId = idStr;
    }
    if (req.body && typeof req.body === "object") {
      req.body.userId = idStr;
    }
  }
  next();
};

/**
 * Registers both router.use and router.param("userId") so Express 4 route param matching
 * can never overwrite req.params.userId with a spoofed URL :userId.
 */
const applyCustomerIdentityLock = (router) => {
  router.use(injectCustomerUserId);
  router.param("userId", (req, _res, next) => {
    const authId = req.customer?._id || req.user?._id;
    if (authId) {
      req.params.userId = authId.toString();
    }
    next();
  });
};

module.exports = {
  verifyCustomerToken,
  injectCustomerUserId,
  applyCustomerIdentityLock,
  extractTokenFromRequest,
  getCustomerAccessSecret,
  getCustomerRefreshSecret,
  getCustomerAccessExpiry,
  getCustomerRefreshExpiry,
};
