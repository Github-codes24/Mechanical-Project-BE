const mongoose = require("mongoose");

const auditHistorySchema = new mongoose.Schema(
  {
    oldEmail: { type: String, trim: true },
    newEmail: { type: String, trim: true, required: true },
    changedAt: { type: Date, default: Date.now },
    changedByAdminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    changedByAdminEmail: { type: String, trim: true },
    ipAddress: { type: String, trim: true },
  },
  { _id: false }
);

const backupConfigSchema = new mongoose.Schema(
  {
    backupEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    isConfigured: {
      type: Boolean,
      default: false,
    },
    configuredAt: {
      type: Date,
      default: null,
    },
    configuredByAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
    configuredByAdminEmail: {
      type: String,
      trim: true,
      default: "",
    },
    lastBackupAt: {
      type: Date,
      default: null,
    },
    lastBackupStatus: {
      type: String,
      enum: ["success", "failed", null],
      default: null,
    },
    lastBackupType: {
      type: String,
      enum: ["manual_download", "manual_email", "monthly_cron", null],
      default: null,
    },
    lastBackupFileSizeFormatted: {
      type: String,
      default: "",
    },
    cronSchedule: {
      type: String,
      default: "59 23 28-31 * *", // Last day of month at 11:59 PM IST
    },
    auditHistory: [auditHistorySchema],
  },
  { timestamps: true }
);

const BackupConfig = mongoose.model("BackupConfig", backupConfigSchema);

module.exports = BackupConfig;
