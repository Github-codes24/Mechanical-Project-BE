const { describe, it } = require("node:test");
const assert = require("node:assert");
const adminSalesTrackingController = require("../../controllers/admin/adminSalesTracking.controller");

describe("Admin Sales Tracking Controller - Unit Tests", () => {
  it("should export all expected controller functions and helpers", () => {
    assert.strictEqual(typeof adminSalesTrackingController.getLiveActiveFleet, "function");
    assert.strictEqual(typeof adminSalesTrackingController.getRouteHistoryExecutives, "function");
    assert.strictEqual(typeof adminSalesTrackingController.getRouteHistory, "function");
    assert.strictEqual(typeof adminSalesTrackingController.calculateDurationMinutes, "function");
    assert.strictEqual(typeof adminSalesTrackingController.formatDurationText, "function");
    assert.strictEqual(typeof adminSalesTrackingController.parseRouteDate, "function");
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
    describe("calculateDurationMinutes", () => {
      it("should accurately calculate duration between 11:09 AM and 11:59 AM (50 mins)", () => {
        const diff = adminSalesTrackingController.calculateDurationMinutes("11:09 AM", "11:59 AM");
        assert.strictEqual(diff, 50);
      });

      it("should accurately calculate duration across hours (10:00 AM to 07:00 PM => 540 mins)", () => {
        const diff = adminSalesTrackingController.calculateDurationMinutes("10:00 AM", "07:00 PM");
        assert.strictEqual(diff, 540);
      });

      it("should accurately calculate duration for afternoon hours (01:15 PM to 02:00 PM => 45 mins)", () => {
        const diff = adminSalesTrackingController.calculateDurationMinutes("01:15 PM", "02:00 PM");
        assert.strictEqual(diff, 45);
      });

      it("should handle overnight / cross-midnight times gracefully (11:30 PM to 01:00 AM => 90 mins)", () => {
        const diff = adminSalesTrackingController.calculateDurationMinutes("11:30 PM", "01:00 AM");
        assert.strictEqual(diff, 90);
      });

      it("should return 0 when either time is missing or invalid", () => {
        assert.strictEqual(adminSalesTrackingController.calculateDurationMinutes(null, "11:59 AM"), 0);
        assert.strictEqual(adminSalesTrackingController.calculateDurationMinutes("11:09 AM", null), 0);
        assert.strictEqual(adminSalesTrackingController.calculateDurationMinutes("", ""), 0);
        assert.strictEqual(adminSalesTrackingController.calculateDurationMinutes("invalid-time", "11:59 AM"), 0);
      });
    });

    describe("formatDurationText", () => {
      it("should format under 60 minutes with 'min' suffix (e.g. 50 => '50 min')", () => {
        assert.strictEqual(adminSalesTrackingController.formatDurationText(50), "50 min");
        assert.strictEqual(adminSalesTrackingController.formatDurationText(15), "15 min");
      });

      it("should format exact hours (e.g. 60 => '1h', 120 => '2h')", () => {
        assert.strictEqual(adminSalesTrackingController.formatDurationText(60), "1h");
        assert.strictEqual(adminSalesTrackingController.formatDurationText(120), "2h");
      });

      it("should format hours and minutes (e.g. 290 => '4h 50m', 190 => '3h 10m')", () => {
        assert.strictEqual(adminSalesTrackingController.formatDurationText(290), "4h 50m");
        assert.strictEqual(adminSalesTrackingController.formatDurationText(190), "3h 10m");
        assert.strictEqual(adminSalesTrackingController.formatDurationText(65), "1h 5m");
      });

      it("should return '0 min' for 0, negative, or invalid minutes", () => {
        assert.strictEqual(adminSalesTrackingController.formatDurationText(0), "0 min");
        assert.strictEqual(adminSalesTrackingController.formatDurationText(-10), "0 min");
        assert.strictEqual(adminSalesTrackingController.formatDurationText(null), "0 min");
        assert.strictEqual(adminSalesTrackingController.formatDurationText(undefined), "0 min");
      });
    });

    describe("parseRouteDate", () => {
      it("should parse '10 Oct 2026' into '2026-10-10' and '10 Oct 2026'", () => {
        const parsed = adminSalesTrackingController.parseRouteDate("10 Oct 2026");
        assert.strictEqual(parsed.isoDate, "2026-10-10");
        assert.strictEqual(parsed.formattedDate, "10 Oct 2026");
      });

      it("should parse '2026-10-10' into '2026-10-10' and '10 Oct 2026'", () => {
        const parsed = adminSalesTrackingController.parseRouteDate("2026-10-10");
        assert.strictEqual(parsed.isoDate, "2026-10-10");
        assert.strictEqual(parsed.formattedDate, "10 Oct 2026");
      });

      it("should parse '10/10/2026' into '2026-10-10' and '10 Oct 2026'", () => {
        const parsed = adminSalesTrackingController.parseRouteDate("10/10/2026");
        assert.strictEqual(parsed.isoDate, "2026-10-10");
        assert.strictEqual(parsed.formattedDate, "10 Oct 2026");
      });

      it("should default to today in IST when input is empty or null", () => {
        const parsedNull = adminSalesTrackingController.parseRouteDate(null);
        assert.ok(parsedNull.isoDate && /^\d{4}-\d{2}-\d{2}$/.test(parsedNull.isoDate));
        assert.ok(parsedNull.formattedDate);

        const parsedEmpty = adminSalesTrackingController.parseRouteDate("");
        assert.ok(parsedEmpty.isoDate && /^\d{4}-\d{2}-\d{2}$/.test(parsedEmpty.isoDate));
      });
    });
  });

  describe("getRouteHistory Validations", () => {
    it("should return 400 when invalid salesExecutiveId is provided", async () => {
      const req = {
        query: { salesExecutiveId: "bad-id-123", date: "10 Oct 2026" },
      };
      const res = mockRes();
      await adminSalesTrackingController.getRouteHistory(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid salesExecutiveId format"));
    });

    it("should return 400 when executiveId alias is invalid ObjectId", async () => {
      const req = {
        query: { executiveId: "not-an-objectid", date: "2026-10-10" },
      };
      const res = mockRes();
      await adminSalesTrackingController.getRouteHistory(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid salesExecutiveId format"));
    });
  });
});
