const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Admin = require("../../models/adminModel");
const BackupConfig = require("../../models/backupConfigModel");
const BackupLog = require("../../models/backupLogModel");
const {
  generateDatabaseBackupJson,
  generateDatabaseBackupGzip,
  generateDatabaseBackupZip,
} = require("../../utils/databaseBackupEngine");
const {
  sendBackupEmail,
  sendSecurityEmailAlert,
} = require("../../utils/backupNotificationService");

/**
 * Helper to resolve the authenticated Admin from token or database
 */
const resolveAdmin = async (req) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.split(" ")[1];
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded?.id) {
        const admin = await Admin.findById(decoded.id);
        if (admin) return admin;
      }
    } catch (e) {
      // Token expired or invalid, fallback below
    }
  }

  // Fallback: If no token or single admin system, retrieve primary admin
  const fallbackAdmin = await Admin.findOne().sort({ createdAt: 1 });
  return fallbackAdmin;
};

/**
 * 1. Get Current Backup Configuration Status
 * GET /api/admin/backup/config
 */
const getBackupConfig = async (req, res) => {
  try {
    let config = await BackupConfig.findOne();
    if (!config) {
      config = new BackupConfig({
        backupEmail: "",
        isConfigured: false,
      });
      await config.save();
    }

    return res.status(200).json({
      success: true,
      message: "Backup configuration retrieved successfully.",
      data: config,
    });
  } catch (error) {
    console.error("Error in getBackupConfig:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve backup configuration.",
      error: error.message,
    });
  }
};

/**
 * 2. Configure / Update Backup Email (Requires Admin Password)
 * POST /api/admin/backup/configure
 */
const configureBackupEmail = async (req, res) => {
  try {
    const { backupEmail, adminPassword } = req.body;

    // Validate inputs
    if (!backupEmail || !backupEmail.trim()) {
      return res.status(400).json({
        success: false,
        message: "Backup email address is required.",
      });
    }

    const trimmedEmail = backupEmail.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Invalid email format. Please provide a valid email address.",
      });
    }

    if (!adminPassword) {
      return res.status(400).json({
        success: false,
        message: "Admin password confirmation is required.",
      });
    }

    // Resolve Admin
    const admin = await resolveAdmin(req);
    if (!admin) {
      return res.status(404).json({
        success: false,
        message: "Administrator account not found in system.",
      });
    }

    // Verify Admin Password
    const isPasswordValid = await bcrypt.compare(adminPassword, admin.password);
    if (!isPasswordValid) {
      return res.status(400).json({
        success: false,
        message: "Invalid admin password. Verification failed.",
      });
    }

    // Fetch or create config
    let config = await BackupConfig.findOne();
    if (!config) {
      config = new BackupConfig();
    }

    const wasConfigured = config.isConfigured;
    const oldEmail = (config.backupEmail || "").trim().toLowerCase();

    // Validation: Reject if new email is identical to current backup email
    if (wasConfigured && oldEmail && oldEmail === trimmedEmail) {
      return res.status(400).json({
        success: false,
        message: "New email cannot be the same as current backup email. Please enter a different email address.",
      });
    }

    const isEmailChanged = wasConfigured && oldEmail !== trimmedEmail;

    // If changing already configured email, trigger security mail alerts
    if (isEmailChanged) {
      const clientIp =
        req.headers["x-forwarded-for"] || req.connection.remoteAddress || "127.0.0.1";

      config.auditHistory.push({
        oldEmail,
        newEmail: trimmedEmail,
        changedAt: new Date(),
        changedByAdminId: admin._id,
        changedByAdminEmail: admin.email,
        ipAddress: String(clientIp),
      });

      // Send security alert to Admin Master Email + Old Backup Email
      sendSecurityEmailAlert({
        adminEmail: admin.email,
        oldEmail,
        newEmail: trimmedEmail,
        changedByAdminName: admin.userName || "Admin",
        ipAddress: String(clientIp),
      }).catch((err) => {
        console.error("Failed to send security alert:", err);
      });
    }

    // Update configuration
    config.backupEmail = trimmedEmail;
    config.isConfigured = true;
    config.configuredAt = new Date();
    config.configuredByAdminId = admin._id;
    config.configuredByAdminEmail = admin.email;

    await config.save();

    return res.status(200).json({
      success: true,
      message: isEmailChanged
        ? "Backup email updated successfully. Security notifications dispatched."
        : "Backup email configured successfully.",
      data: config,
    });
  } catch (error) {
    console.error("Error in configureBackupEmail:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to configure backup email.",
      error: error.message,
    });
  }
};

/**
 * 3. Download Full Database Backup (with Recommended Formats)
 * GET /api/admin/backup/download?format=json.gz | zip | json
 * Default: json.gz (Compressed Canonical JSON - Best for Full Restore)
 * (No password required once logged in)
 */
const downloadBackup = async (req, res) => {
  try {
    const format = (req.query.format || "json.gz").toLowerCase();
    console.log(`[BACKUP] Generating on-demand database backup for download (format: ${format})...`);

    let backup;
    let contentType;

    if (format === "zip") {
      backup = await generateDatabaseBackupZip();
      contentType = "application/zip";
    } else if (format === "json") {
      backup = await generateDatabaseBackupJson();
      contentType = "application/json";
    } else {
      // Default: json.gz (Canonical EJSON Gzip compressed - 100% restorable)
      backup = await generateDatabaseBackupGzip();
      contentType = "application/gzip";
    }

    // Log the download event
    const admin = await resolveAdmin(req);
    const log = new BackupLog({
      backupType: "manual_download",
      status: "success",
      recipientEmail: `Local Browser Download (${format})`,
      fileName: backup.fileName,
      fileSize: backup.fileSizeBytes,
      fileSizeFormatted: backup.fileSizeFormatted,
      collectionsCount: backup.metadata.totalCollections,
      documentsCount: backup.metadata.totalDocuments,
      durationSeconds: backup.metadata.durationSeconds,
      triggeredBy: admin ? admin.userName || admin.email : "Admin",
    });
    await log.save();

    // Update BackupConfig last backup info
    await BackupConfig.findOneAndUpdate(
      {},
      {
        $set: {
          lastBackupAt: new Date(),
          lastBackupStatus: "success",
          lastBackupType: "manual_download",
          lastBackupFileSizeFormatted: backup.fileSizeFormatted,
        },
      },
      { upsert: true }
    );

    // Send file download
    res.setHeader("Content-Type", contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${backup.fileName}"`
    );
    res.setHeader("Content-Length", backup.fileSizeBytes);

    return res.send(backup.buffer);
  } catch (error) {
    console.error("Error in downloadBackup:", error);

    try {
      const errorLog = new BackupLog({
        backupType: "manual_download",
        status: "failed",
        errorMessage: error.message,
        triggeredBy: "Admin",
      });
      await errorLog.save();
    } catch (e) {
      // Ignore secondary error
    }

    return res.status(500).json({
      success: false,
      message: "Failed to generate database backup download.",
      error: error.message,
    });
  }
};

/**
 * 4. Generate & Send Database Backup to Configured Email (with Recommended Formats)
 * POST /api/admin/backup/send-email
 * Body: { format?: "json.gz" | "zip" }
 * Default: json.gz (Compressed Canonical JSON)
 * (No password required once configured)
 */
const sendBackupToConfiguredEmail = async (req, res) => {
  try {
    const config = await BackupConfig.findOne();
    if (!config || !config.isConfigured || !config.backupEmail) {
      return res.status(400).json({
        success: false,
        message: "Backup email is not configured. Please configure it first.",
      });
    }

    const format = (req.body?.format || "json.gz").toLowerCase();
    console.log(`[BACKUP] Generating database backup (${format}) to send to: ${config.backupEmail}...`);

    let backup;
    if (format === "zip") {
      backup = await generateDatabaseBackupZip();
    } else {
      // Default: json.gz
      backup = await generateDatabaseBackupGzip();
    }

    // Send email with attachment
    const emailRes = await sendBackupEmail({
      recipientEmail: config.backupEmail,
      backupBuffer: backup.buffer,
      fileName: backup.fileName,
      fileSizeFormatted: backup.fileSizeFormatted,
      collectionsCount: backup.metadata.totalCollections,
      documentsCount: backup.metadata.totalDocuments,
      backupType: "manual_email",
    });

    const admin = await resolveAdmin(req);
    const log = new BackupLog({
      backupType: "manual_email",
      status: "success",
      recipientEmail: config.backupEmail,
      fileName: backup.fileName,
      fileSize: backup.fileSizeBytes,
      fileSizeFormatted: backup.fileSizeFormatted,
      collectionsCount: backup.metadata.totalCollections,
      documentsCount: backup.metadata.totalDocuments,
      durationSeconds: backup.metadata.durationSeconds,
      triggeredBy: admin ? admin.userName || admin.email : "Admin",
    });
    await log.save();

    // Update Config
    config.lastBackupAt = new Date();
    config.lastBackupStatus = "success";
    config.lastBackupType = "manual_email";
    config.lastBackupFileSizeFormatted = backup.fileSizeFormatted;
    await config.save();

    return res.status(200).json({
      success: true,
      message: `Database backup (${backup.fileSizeFormatted}, ${format}) dispatched to ${config.backupEmail} successfully.`,
      data: {
        fileName: backup.fileName,
        fileSizeFormatted: backup.fileSizeFormatted,
        recipientEmail: config.backupEmail,
        collectionsCount: backup.metadata.totalCollections,
        documentsCount: backup.metadata.totalDocuments,
        format,
        logId: log._id,
      },
    });
  } catch (error) {
    console.error("Error in sendBackupToConfiguredEmail:", error);


    try {
      const config = await BackupConfig.findOne();
      const errorLog = new BackupLog({
        backupType: "manual_email",
        status: "failed",
        recipientEmail: config?.backupEmail || "unconfigured",
        errorMessage: error.message,
        triggeredBy: "Admin",
      });
      await errorLog.save();

      if (config) {
        config.lastBackupStatus = "failed";
        await config.save();
      }
    } catch (e) {
      // Ignore secondary error
    }

    return res.status(500).json({
      success: false,
      message: "Failed to dispatch database backup to email.",
      error: error.message,
    });
  }
};

/**
 * 5. Get Backup History Activity Logs
 * GET /api/admin/backup/logs
 */
const getBackupLogs = async (req, res) => {
  try {
    const isExport = req.query.exportAll === "true" || req.query.isExport === "true";
    const requestedLimit = parseInt(req.query.limit || "20", 10);
    const limit = isExport ? 10000 : Math.min(requestedLimit, 100);
    const logs = await BackupLog.find().sort({ createdAt: -1 }).limit(limit);

    return res.status(200).json({
      success: true,
      message: "Backup logs retrieved successfully.",
      data: logs,
    });
  } catch (error) {
    console.error("Error in getBackupLogs:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve backup logs.",
      error: error.message,
    });
  }
};

module.exports = {
  getBackupConfig,
  configureBackupEmail,
  downloadBackup,
  sendBackupToConfiguredEmail,
  getBackupLogs,
};
