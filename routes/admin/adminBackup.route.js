const express = require("express");
const {
  getBackupConfig,
  configureBackupEmail,
  downloadBackup,
  sendBackupToConfiguredEmail,
  getBackupLogs,
} = require("../../controllers/admin/adminBackup.controller");

const adminBackupRouter = express.Router();

// 1. Fetch current backup configuration
adminBackupRouter.get("/config", getBackupConfig);

// 2. Configure or change backup email (Requires admin password confirmation)
adminBackupRouter.post("/configure", configureBackupEmail);

// 3. Download database backup JSON directly (No password required)
adminBackupRouter.get("/download", downloadBackup);

// 4. Send database backup to configured email (No password required)
adminBackupRouter.post("/send-email", sendBackupToConfiguredEmail);

// 5. Fetch backup activity history logs
adminBackupRouter.get("/logs", getBackupLogs);

module.exports = adminBackupRouter;
