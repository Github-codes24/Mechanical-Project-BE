const mongoose = require("mongoose");

/**
 * Helper to compute 2-letter uppercase initials from customer name
 * Examples:
 * - "ProCare Automotive" => "PA"
 * - "Raju Motors" => "RM"
 * - "AutoCorp" => "AU"
 */
const getCustomerInitials = (name) => {
  if (!name || typeof name !== "string") return "CU";
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "CU";
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return (words[0][0] + words[1][0]).toUpperCase();
};

const salesVisitSchema = new mongoose.Schema(
  {
    salesExecutiveId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SalesExecutive",
      required: true,
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    reasons: {
      type: [String],
      enum: ["Customer Onboarding", "Order Creation", "Payment Collection", "Others"],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: "At least one visit reason must be selected",
      },
    },
    otherReason: {
      type: String,
      trim: true,
      default: null,
    },
    formattedReason: {
      type: String,
      trim: true,
      default: "",
    },
    visitDate: {
      type: Date,
      default: Date.now,
      index: true,
    },
    fromTime: {
      type: String,
      trim: true,
      default: null, // e.g. "11:09 AM"
    },
    toTime: {
      type: String,
      trim: true,
      default: null, // e.g. "11:59 AM"
    },
    executiveLocation: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      address: { type: String, default: "" },
      capturedAt: { type: Date, default: null },
    },
    location: {
      address: {
        type: String,
        default: "",
        trim: true,
      },
      latitude: {
        type: Number,
        default: null,
      },
      longitude: {
        type: Number,
        default: null,
      },
    },
    attendanceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SalesAttendance",
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: ["completed", "cancelled"],
      default: "completed",
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for efficient date-range queries per sales executive
salesVisitSchema.index({ salesExecutiveId: 1, visitDate: -1 });

const SalesVisit = mongoose.model("SalesVisit", salesVisitSchema);

module.exports = {
  SalesVisit,
  getCustomerInitials,
};
