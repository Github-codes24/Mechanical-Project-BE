const mongoose = require("mongoose");

const financialYearSchema = new mongoose.Schema(
  {
    yearCode: {
      type: String,
      required: true,
      unique: true, // e.g. "2026-2027"
      trim: true,
    },
    displayName: {
      type: String,
      required: true, // e.g. "FY 2026-2027"
      trim: true,
    },
    shortCode: {
      type: String,
      required: true, // e.g. "26-27"
      trim: true,
    },
    startDate: {
      type: Date,
      required: true, // 01-Apr-YYYY
    },
    endDate: {
      type: Date,
      required: true, // 31-Mar-(YYYY+1)
    },
    isCurrent: {
      type: Boolean,
      default: false,
      index: true,
    },
    isLocked: {
      type: Boolean,
      default: false,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

const FinancialYear = mongoose.model("FinancialYear", financialYearSchema);
module.exports = FinancialYear;
