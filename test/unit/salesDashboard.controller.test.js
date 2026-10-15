const { describe, it } = require("node:test");
const assert = require("node:assert");
const moment = require("moment");
const salesDashboardController = require("../../controllers/sales/salesDashboard.controller");

describe("SalesDashboard Controller - Unit Tests", () => {
  it("should export all expected controller functions and helpers", () => {
    assert.strictEqual(typeof salesDashboardController.getDashboardData, "function");
    assert.strictEqual(typeof salesDashboardController.getCustomersOutstanding, "function");
    assert.strictEqual(typeof salesDashboardController.getAllCustomers, "function");
    assert.strictEqual(typeof salesDashboardController.formatCurrency, "function");
    assert.strictEqual(typeof salesDashboardController.formatOrderId, "function");
    assert.strictEqual(typeof salesDashboardController.formatDateTime, "function");
    assert.strictEqual(typeof salesDashboardController.getDateRange, "function");
    assert.strictEqual(typeof salesDashboardController.getGreetingText, "function");
  });

  describe("formatCurrency helper", () => {
    it("should format number with Indian Rupee symbol and commas", () => {
      assert.strictEqual(salesDashboardController.formatCurrency(12900), "₹ 12,900");
      assert.strictEqual(salesDashboardController.formatCurrency(0), "₹ 0");
      assert.strictEqual(salesDashboardController.formatCurrency(null), "₹ 0");
      assert.strictEqual(salesDashboardController.formatCurrency(100000), "₹ 1,00,000");
    });
  });

  describe("formatOrderId helper", () => {
    it("should prepend '#' to orderId if not already present", () => {
      assert.strictEqual(salesDashboardController.formatOrderId("ODN000000123"), "#ODN000000123");
      assert.strictEqual(salesDashboardController.formatOrderId("#ODN000000123"), "#ODN000000123");
      assert.strictEqual(salesDashboardController.formatOrderId("ORD-MH00009"), "#ORD-MH00009");
      assert.strictEqual(salesDashboardController.formatOrderId(""), "");
      assert.strictEqual(salesDashboardController.formatOrderId(null), "");
    });
  });

  describe("formatDateTime helper", () => {
    it("should format date string into 'DD/MM/YYYY - hh:mm A'", () => {
      const formatted = salesDashboardController.formatDateTime("2026-10-05T09:30:00.000Z");
      assert.ok(typeof formatted === "string");
      assert.ok(formatted.includes("-"));
      assert.ok(formatted.includes("/"));
    });

    it("should return empty string for null date", () => {
      assert.strictEqual(salesDashboardController.formatDateTime(null), "");
    });
  });

  describe("getDateRange helper", () => {
    it("should return start and end for 'today'", () => {
      const range = salesDashboardController.getDateRange("today");
      assert.ok(range.startDate);
      assert.ok(range.endDate);
      assert.ok(range.startDate <= range.endDate);
    });

    it("should return start and end for 'this_week'", () => {
      const range = salesDashboardController.getDateRange("this_week");
      assert.ok(range.startDate);
      assert.ok(range.endDate);
      assert.ok(range.startDate <= range.endDate);
    });

    it("should return start and end for 'this_month'", () => {
      const range = salesDashboardController.getDateRange("this_month");
      assert.ok(range.startDate);
      assert.ok(range.endDate);
      assert.ok(range.startDate <= range.endDate);
    });

    it("should return null for 'all' or 'all_time'", () => {
      assert.strictEqual(salesDashboardController.getDateRange("all"), null);
      assert.strictEqual(salesDashboardController.getDateRange("all_time"), null);
    });

    it("should return custom date range when custom start and end are provided", () => {
      const range = salesDashboardController.getDateRange(null, "2026-01-01", "2026-01-31");
      assert.ok(range.startDate);
      assert.ok(range.endDate);
      assert.strictEqual(moment(range.startDate).format("YYYY-MM-DD"), "2026-01-01");
      assert.strictEqual(moment(range.endDate).format("YYYY-MM-DD"), "2026-01-31");
    });
  });

  describe("getGreetingText helper", () => {
    it("should generate greeting containing the executive's name", () => {
      const res = salesDashboardController.getGreetingText("Eleanor Pena");
      assert.ok(res.timeGreeting);
      assert.ok(res.fullGreeting.includes("Eleanor Pena"));
    });

    it("should fallback to 'Sales Executive' if name is missing", () => {
      const res = salesDashboardController.getGreetingText("");
      assert.ok(res.fullGreeting.includes("Sales Executive"));
    });
  });
});
