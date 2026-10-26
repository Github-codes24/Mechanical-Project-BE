const cron = require("node-cron");
const BackupConfig = require("../models/backupConfigModel");
const BackupLog = require("../models/backupLogModel");
const { generateDatabaseBackupGzip } = require("../utils/databaseBackupEngine");
const { sendBackupEmail } = require("../utils/backupNotificationService");

/**
 * Checks if a given date is the last day of its month
 */
const isLastDayOfMonth = (dateObj) => {
  const d = dateObj || new Date();
  const tomorrow = new Date(d);
  tomorrow.setDate(d.getDate() + 1);
  return tomorrow.getDate() === 1;
};

/**
 * Executes the automated end-of-month database backup
 */
const executeMonthlyBackup = async () => {
  console.log("[CRON] Checking end-of-month scheduled database backup...");

  try {
    const now = new Date();
    // Verify it is actually the last day of the current month
    if (!isLastDayOfMonth(now)) {
      console.log(`[CRON] Today (${now.toDateString()}) is not the last day of the month. Skipping backup.`);
      return { skipped: true, reason: "not_last_day" };
    }

    const config = await BackupConfig.findOne();
    if (!config || !config.isConfigured || !config.backupEmail) {
      console.log("[CRON] Database backup email is not configured. Skipping automated monthly backup.");
      return { skipped: true, reason: "not_configured" };
    }

    console.log(`[CRON] Last day of month detected! Initiating automated backup for: ${config.backupEmail}`);

    const backup = await generateDatabaseBackupGzip();

    // Dispatch email
    const emailRes = await sendBackupEmail({
      recipientEmail: config.backupEmail,
      backupBuffer: backup.buffer,
      fileName: backup.fileName,
      fileSizeFormatted: backup.fileSizeFormatted,
      collectionsCount: backup.metadata.totalCollections,
      documentsCount: backup.metadata.totalDocuments,
      backupType: "monthly_cron",
    });

    // Record in BackupLog
    const log = new BackupLog({
      backupType: "monthly_cron",
      status: "success",
      recipientEmail: config.backupEmail,
      fileName: backup.fileName,
      fileSize: backup.fileSizeBytes,
      fileSizeFormatted: backup.fileSizeFormatted,
      collectionsCount: backup.metadata.totalCollections,
      documentsCount: backup.metadata.totalDocuments,
      durationSeconds: backup.metadata.durationSeconds,
      triggeredBy: "Monthly Automated Cron",
    });
    await log.save();

    // Update BackupConfig
    config.lastBackupAt = new Date();
    config.lastBackupStatus = "success";
    config.lastBackupType = "monthly_cron";
    config.lastBackupFileSizeFormatted = backup.fileSizeFormatted;
    await config.save();

    console.log(`[CRON] Monthly backup completed and sent to ${config.backupEmail} (${backup.fileSizeFormatted})`);
    return { success: true, fileName: backup.fileName, recipient: config.backupEmail };
  } catch (err) {
    console.error("[CRON ERROR] Monthly automated backup failed:", err);

    try {
      const config = await BackupConfig.findOne();
      const log = new BackupLog({
        backupType: "monthly_cron",
        status: "failed",
        recipientEmail: config?.backupEmail || "unconfigured",
        errorMessage: err.message,
        triggeredBy: "Monthly Automated Cron",
      });
      await log.save();

      if (config) {
        config.lastBackupStatus = "failed";
        await config.save();
      }
    } catch (logErr) {
      console.error("[CRON ERROR] Failed to record error log:", logErr);
    }

    return { success: false, error: err.message };
  }
};

/**
 * Initialize monthly end-of-month backup cron job
 * Scheduled at 11:59 PM IST on days 28-31 of every month (checking isLastDayOfMonth)
 */
const initMonthlyBackupCron = () => {
  const task = cron.schedule(
    "59 23 28-31 * *",
    async () => {
      await executeMonthlyBackup();
    },
    {
      scheduled: true,
      timezone: "Asia/Kolkata",
    }
  );

  console.log("[CRON] Monthly Database Backup task initialized (runs at 11:59 PM IST on last day of month).");
  return task;
};

module.exports = {
  executeMonthlyBackup,
  initMonthlyBackupCron,
  isLastDayOfMonth,
};
