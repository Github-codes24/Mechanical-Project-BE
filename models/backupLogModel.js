const mongoose = require("mongoose");

const backupLogSchema = new mongoose.Schema(
  {
    backupType: {
      type: String,
      enum: ["manual_download", "manual_email", "monthly_cron"],
      required: true,
    },
    status: {
      type: String,
      enum: ["success", "failed"],
      required: true,
      default: "success",
    },
    recipientEmail: {
      type: String,
      trim: true,
      default: "",
    },
    fileName: {
      type: String,
      trim: true,
      default: "",
    },
    fileSize: {
      type: Number,
      default: 0,
    },
    fileSizeFormatted: {
      type: String,
      default: "0 KB",
    },
    collectionsCount: {
      type: Number,
      default: 0,
    },
    documentsCount: {
      type: Number,
      default: 0,
    },
    durationSeconds: {
      type: String,
      default: "0.00",
    },
    errorMessage: {
      type: String,
      default: "",
    },
    triggeredBy: {
      type: String,
      default: "Admin",
    },
  },
  { timestamps: true }
);

const BackupLog = mongoose.model("BackupLog", backupLogSchema);

module.exports = BackupLog;
