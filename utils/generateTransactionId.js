const crypto = require("crypto");
const mongoose = require("mongoose");
const Payment = require("../models/paymentModel");

/**
 * Generate a unique Transaction ID (e.g. TRN522SHNK) matching the mobile app mockups
 */
const generateTransactionId = async () => {
  try {
    for (let attempts = 0; attempts < 10; attempts++) {
      const randomSuffix = crypto.randomBytes(4).toString("hex").slice(0, 7).toUpperCase();
      const transactionId = `TRN${randomSuffix}`;
      if (mongoose.connection && mongoose.connection.readyState === 1) {
        const existing = await Payment.findOne({ transactionId });
        if (!existing) {
          return transactionId;
        }
      } else {
        return transactionId;
      }
    }
    return `TRN${Date.now().toString().slice(-7)}`;
  } catch (error) {
    console.error("Error generating transaction ID:", error);
    return `TRN${Date.now().toString().slice(-7)}`;
  }
};

module.exports = generateTransactionId;
