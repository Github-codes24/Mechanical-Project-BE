const mongoose = require("mongoose");

const salesAttendanceSchema = new mongoose.Schema(
  {
    executiveId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SalesExecutive",
      required: true,
      index: true,
    },
    date: {
      type: String, // "YYYY-MM-DD" in Asia/Kolkata
      required: true,
      index: true,
    },
    sessionNumber: {
      type: Number,
      default: 1,
    },
    checkInTime: {
      type: Date,
      required: true,
    },
    checkInLocation: {
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
      address: { type: String, default: "" },
    },
    checkInBattery: {
      type: Number,
      default: 100,
    },
    checkInSelfie: {
      type: String,
      default: null,
    },
    checkOutTime: {
      type: Date,
      default: null,
    },
    checkOutLocation: {
      lat: { type: Number },
      lng: { type: Number },
      address: { type: String, default: "" },
    },
    checkOutBattery: {
      type: Number,
    },
    status: {
      type: String,
      enum: ["active", "completed", "auto_checkout"],
      default: "active",
      index: true,
    },
    totalDistanceKm: {
      type: Number,
      default: 0,
    },
    totalTravelMinutes: {
      type: Number,
      default: 0,
    },
    lastPingTime: {
      type: Date,
      default: Date.now,
    },
    lastLocation: {
      lat: { type: Number },
      lng: { type: Number },
      speed: { type: Number, default: 0 },
      battery: { type: Number, default: 100 },
      address: { type: String, default: "" },
      isMoving: { type: Boolean, default: false },
    },
  },
  {
    timestamps: true,
  }
);

// Compound unique index per executive, date, and session number
salesAttendanceSchema.index(
  { executiveId: 1, date: 1, sessionNumber: 1 },
  { unique: true }
);

module.exports = mongoose.model("SalesAttendance", salesAttendanceSchema);
