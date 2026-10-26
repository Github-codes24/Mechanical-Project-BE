const { describe, it } = require("node:test");
const assert = require("node:assert");
const adminBackupController = require("../../controllers/admin/adminBackup.controller");
const {
  formatBytes,
  getBackupTimestamp,
  generateDatabaseBackupJson,
  generateDatabaseBackupGzip,
  generateDatabaseBackupZip,
} = require("../../utils/databaseBackupEngine");
const { isLastDayOfMonth } = require("../../cron/monthlyBackup.cron");

describe("Admin Backup System - Unit Tests", () => {
  it("should export all expected backup controller functions", () => {
    assert.strictEqual(typeof adminBackupController.getBackupConfig, "function");
    assert.strictEqual(typeof adminBackupController.configureBackupEmail, "function");
    assert.strictEqual(typeof adminBackupController.downloadBackup, "function");
    assert.strictEqual(typeof adminBackupController.sendBackupToConfiguredEmail, "function");
    assert.strictEqual(typeof adminBackupController.getBackupLogs, "function");
  });

  it("should export all 3 recommended database backup generator engines", () => {
    assert.strictEqual(typeof generateDatabaseBackupJson, "function");
    assert.strictEqual(typeof generateDatabaseBackupGzip, "function");
    assert.strictEqual(typeof generateDatabaseBackupZip, "function");
  });

  const mockRes = () => {
    let statusCode = 200;
    let jsonResponse = null;
    return {
      status: (code) => {
        statusCode = code;
        return {
          json: (data) => {
            jsonResponse = data;
            return data;
          },
        };
      },
      getData: () => ({ statusCode, jsonResponse }),
    };
  };

  describe("Helper Functions", () => {
    describe("formatBytes", () => {
      it("should format 0 bytes as '0 KB'", () => {
        assert.strictEqual(formatBytes(0), "0 KB");
        assert.strictEqual(formatBytes(null), "0 KB");
      });

      it("should format kilobytes correctly", () => {
        assert.strictEqual(formatBytes(1024), "1.00 KB");
        assert.strictEqual(formatBytes(51200), "50.00 KB");
      });

      it("should format megabytes correctly", () => {
        assert.strictEqual(formatBytes(1048576 * 4.5), "4.50 MB");
        assert.strictEqual(formatBytes(1048576 * 10), "10.00 MB");
      });
    });

    describe("getBackupTimestamp", () => {
      it("should return formatted timestamp string matching YYYY-MM-DD_HHmmss pattern", () => {
        const ts = getBackupTimestamp();
        assert.match(ts, /^\d{4}-\d{2}-\d{2}_\d{6}$/);
      });
    });

    describe("isLastDayOfMonth", () => {
      it("should return true for January 31st", () => {
        const jan31 = new Date(2026, 0, 31);
        assert.strictEqual(isLastDayOfMonth(jan31), true);
      });

      it("should return false for January 30th", () => {
        const jan30 = new Date(2026, 0, 30);
        assert.strictEqual(isLastDayOfMonth(jan30), false);
      });

      it("should return true for February 28th on a non-leap year", () => {
        const feb28 = new Date(2026, 1, 28);
        assert.strictEqual(isLastDayOfMonth(feb28), true);
      });

      it("should return true for April 30th", () => {
        const apr30 = new Date(2026, 3, 30);
        assert.strictEqual(isLastDayOfMonth(apr30), true);
      });

      it("should return false for April 29th", () => {
        const apr29 = new Date(2026, 3, 29);
        assert.strictEqual(isLastDayOfMonth(apr29), false);
      });
    });
  });

  describe("configureBackupEmail validation", () => {
    it("should return 400 when backupEmail is missing", async () => {
      const req = { body: { adminPassword: "password123" } };
      const res = mockRes();
      await adminBackupController.configureBackupEmail(req, res);
      const { statusCode, jsonResponse } = res.getData();
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, "Backup email address is required.");
    });

    it("should return 400 when backupEmail format is invalid", async () => {
      const req = { body: { backupEmail: "invalid-email-address", adminPassword: "password123" } };
      const res = mockRes();
      await adminBackupController.configureBackupEmail(req, res);
      const { statusCode, jsonResponse } = res.getData();
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, "Invalid email format. Please provide a valid email address.");
    });

    it("should return 400 when adminPassword is missing", async () => {
      const req = { body: { backupEmail: "backup@example.com" } };
      const res = mockRes();
      await adminBackupController.configureBackupEmail(req, res);
      const { statusCode, jsonResponse } = res.getData();
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, "Admin password confirmation is required.");
    });
  });
});
