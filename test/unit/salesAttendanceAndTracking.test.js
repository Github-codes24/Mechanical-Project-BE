const { describe, it } = require("node:test");
const assert = require("node:assert");
const trackingHelper = require("../../utils/trackingHelper");
const salesAttendanceController = require("../../controllers/sales/salesAttendance.controller");
const salesTrackingController = require("../../controllers/sales/salesTracking.controller");
const adminSalesTrackingController = require("../../controllers/admin/adminSalesTracking.controller");
const autoCheckoutCron = require("../../cron/autoCheckout.cron");

describe("Sales Attendance, Live Tracking & Admin Fleet Controller - Unit Tests", () => {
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

  describe("Tracking Helper Utilities", () => {
    it("should format today's IST date string in YYYY-MM-DD format", () => {
      const today = trackingHelper.getTodayISTDateString();
      assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
    });

    it("should validate GPS coordinates correctly", () => {
      assert.strictEqual(trackingHelper.isValidCoordinate(21.1458, 79.0882), true);
      assert.strictEqual(trackingHelper.isValidCoordinate(0, 0), true);
      assert.strictEqual(trackingHelper.isValidCoordinate(-90, 180), true);
      assert.strictEqual(trackingHelper.isValidCoordinate(90.1, 79), false);
      assert.strictEqual(trackingHelper.isValidCoordinate(21, 180.5), false);
      assert.strictEqual(trackingHelper.isValidCoordinate("invalid", 79), false);
      assert.strictEqual(trackingHelper.isValidCoordinate(null, undefined), false);
    });

    it("should calculate Haversine distance between coordinates", () => {
      // Nagpur Sitabuldi to Gandhibagh (~2.5 km)
      const dist = trackingHelper.haversineDistanceMeters(21.1458, 79.0882, 21.155, 79.105);
      assert.ok(dist > 1500 && dist < 3500, `Expected ~2.5km distance, got ${dist}`);
    });

    it("should format GeoJSON Point with longitude first and latitude second", () => {
      const point = trackingHelper.toGeoJSONPoint(21.1458, 79.0882);
      assert.strictEqual(point.type, "Point");
      assert.strictEqual(point.coordinates[0], 79.0882); // Longitude first
      assert.strictEqual(point.coordinates[1], 21.1458); // Latitude second
    });

    it("should throw error when converting invalid coordinates to GeoJSON", () => {
      assert.throws(() => {
        trackingHelper.toGeoJSONPoint(100, 200);
      }, /Invalid coordinate pair/);
    });

    it("should resolve direct coordinates from reqBody in resolveExecutiveLocation", async () => {
      const loc = await trackingHelper.resolveExecutiveLocation(null, {
        lat: 26.8467,
        lng: 80.9462,
        address: "Hazratganj, Lucknow",
      });
      assert.ok(loc !== null);
      assert.strictEqual(loc.lat, 26.8467);
      assert.strictEqual(loc.lng, 80.9462);
      assert.strictEqual(loc.address, "Hazratganj, Lucknow");
      assert.ok(loc.capturedAt instanceof Date);
    });

    it("should resolve direct coordinates from headers in resolveExecutiveLocation", async () => {
      const loc = await trackingHelper.resolveExecutiveLocation(null, {}, {
        "x-latitude": "28.6139",
        "x-longitude": "77.2090",
        "x-address": "Connaught Place, New Delhi",
      });
      assert.ok(loc !== null);
      assert.strictEqual(loc.lat, 28.6139);
      assert.strictEqual(loc.lng, 77.209);
      assert.strictEqual(loc.address, "Connaught Place, New Delhi");
    });

    it("should return null when no coordinates and no executiveId provided", async () => {
      const loc = await trackingHelper.resolveExecutiveLocation(null, {}, {});
      assert.strictEqual(loc, null);
    });
  });

  describe("Sales Attendance Controller Exports and Validation", () => {
    it("should export punchIn, punchOut, and getTodayStatus functions", () => {
      assert.strictEqual(typeof salesAttendanceController.punchIn, "function");
      assert.strictEqual(typeof salesAttendanceController.punchOut, "function");
      assert.strictEqual(typeof salesAttendanceController.getTodayStatus, "function");
    });

    it("should return 401 when executive is missing in punchIn", async () => {
      const req = { salesExecutive: null, user: null, body: { lat: 21.1458, lng: 79.0882 } };
      const res = mockRes();
      await salesAttendanceController.punchIn(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 401);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("authentication required"));
    });

    it("should return 400 when GPS coordinates are missing or invalid in punchIn", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add", name: "Rahul Sharma" },
        body: { lat: "invalid", lng: null },
      };
      const res = mockRes();
      await salesAttendanceController.punchIn(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Valid GPS coordinates"));
    });

    it("should return 401 when executive is missing in punchOut", async () => {
      const req = { salesExecutive: null, user: null, body: {} };
      const res = mockRes();
      await salesAttendanceController.punchOut(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 401);
      assert.strictEqual(jsonResponse.success, false);
    });

    it("should return 401 when executive is missing in getTodayStatus", async () => {
      const req = { salesExecutive: null, user: null };
      const res = mockRes();
      await salesAttendanceController.getTodayStatus(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 401);
      assert.strictEqual(jsonResponse.success, false);
    });
  });

  describe("Sales Tracking Controller Exports and Validation", () => {
    it("should export pingLocation and batchSyncPings functions", () => {
      assert.strictEqual(typeof salesTrackingController.pingLocation, "function");
      assert.strictEqual(typeof salesTrackingController.batchSyncPings, "function");
    });

    it("should return 401 when executive is missing in pingLocation", async () => {
      const req = { salesExecutive: null, user: null, body: { lat: 21.1458, lng: 79.0882 } };
      const res = mockRes();
      await salesTrackingController.pingLocation(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 401);
      assert.strictEqual(jsonResponse.success, false);
    });

    it("should return 400 when GPS coordinates are invalid in pingLocation", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add", name: "Rahul Sharma" },
        body: { lat: 150, lng: 79.0882 }, // lat > 90
      };
      const res = mockRes();
      await salesTrackingController.pingLocation(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Valid GPS coordinates"));
    });

    it("should return 400 when pings array is missing or empty in batchSyncPings", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add", name: "Rahul Sharma" },
        body: { pings: [] },
      };
      const res = mockRes();
      await salesTrackingController.batchSyncPings(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("non-empty 'pings' array"));
    });
  });

  describe("Admin Sales Tracking & Cron Exports", () => {
    it("should export getLiveActiveFleet in adminSalesTracking.controller", () => {
      assert.strictEqual(typeof adminSalesTrackingController.getLiveActiveFleet, "function");
    });

    it("should export autoCheckoutActiveSessions and initAutoCheckoutCron in autoCheckout.cron", () => {
      assert.strictEqual(typeof autoCheckoutCron.autoCheckoutActiveSessions, "function");
      assert.strictEqual(typeof autoCheckoutCron.initAutoCheckoutCron, "function");
    });
  });
});
