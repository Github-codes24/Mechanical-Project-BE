const jwt = require("jsonwebtoken");
const SalesExecutive = require("../models/salesExecutiveModel");

/**
 * Middleware to authenticate Sales Executive requests via JWT
 */
const verifySalesExecutiveToken = async (req, res, next) => {
  try {
    let token = null;

    // Check Authorization header (Bearer <token>)
    if (req.headers.authorization) {
      let authHeader = req.headers.authorization.toString().trim();
      while (/^Bearer\s+/i.test(authHeader)) {
        authHeader = authHeader.replace(/^Bearer\s+/i, "").trim();
      }
      authHeader = authHeader.replace(/^["']|["']$/g, "").trim();
      token = authHeader;
    } else if (req.headers["x-access-token"]) {
      let xToken = req.headers["x-access-token"].toString().trim();
      xToken = xToken.replace(/^["']|["']$/g, "").trim();
      token = xToken;
    }

    if (!token || token === "undefined" || token === "null") {
      return res.status(401).json({
        success: false,
        message: "Access denied. No authentication token provided.",
      });
    }

    // Verify token
    const secret = process.env.JWT_SECRET || "MORE_APP_@987";
    let decoded;
    try {
      decoded = jwt.verify(token, secret);
    } catch (err) {
      if (err.name === "TokenExpiredError") {
        return res.status(401).json({
          success: false,
          message: "Authentication token has expired. Please log in again.",
        });
      }
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token.",
      });
    }

    // Fetch executive from DB
    const executive = await SalesExecutive.findById(decoded.id);
    if (!executive) {
      return res.status(401).json({
        success: false,
        message: "Sales executive account not found.",
      });
    }

    // Check account status
    if (executive.status === "inactive") {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_INACTIVE",
        accountStatus: "inactive",
        message: "Your account is deactivated. Please contact administrator.",
      });
    }

    // Attach to request
    req.salesExecutive = executive;
    next();
  } catch (error) {
    console.error("Sales Executive Auth Middleware Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error during authentication.",
      error: error.message,
    });
  }
};

module.exports = {
  verifySalesExecutiveToken,
};
