const mongoose = require("mongoose");

const salesLocationPingSchema = new mongoose.Schema(
  {
    attendanceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SalesAttendance",
      required: true,
      index: true,
    },
    executiveId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SalesExecutive",
      required: true,
      index: true,
    },
    date: {
      type: String, // "YYYY-MM-DD"
      required: true,
      index: true,
    },
    location: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        required: true,
      },
    },
    speed: {
      type: Number,
      default: 0,
    },
    batteryLevel: {
      type: Number,
      default: 100,
    },
    accuracy: {
      type: Number,
      default: 0,
    },
    address: {
      type: String,
      default: "",
    },
    timestamp: {
      type: Date,
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// 2dsphere index for geospatial queries
salesLocationPingSchema.index({ location: "2dsphere" });

// Query index for executive date timeline
salesLocationPingSchema.index({ executiveId: 1, date: 1, timestamp: 1 });

// TTL index to automatically archive/remove historical raw pings after 90 days
salesLocationPingSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 90 * 24 * 60 * 60 }
);

module.exports = mongoose.model("SalesLocationPing", salesLocationPingSchema);
