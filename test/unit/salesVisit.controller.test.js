const { describe, it } = require("node:test");
const assert = require("node:assert");
const salesVisitController = require("../../controllers/sales/salesVisit.controller");

describe("Sales Visit Controller - Unit Tests", () => {
  it("should export all expected controller functions and helpers", () => {
    assert.strictEqual(typeof salesVisitController.getVisitFormCustomers, "function");
    assert.strictEqual(typeof salesVisitController.addVisit, "function");
    assert.strictEqual(typeof salesVisitController.getMyVisits, "function");
    assert.strictEqual(typeof salesVisitController.getVisitDetails, "function");
    assert.strictEqual(typeof salesVisitController.getCustomerInitials, "function");
    assert.strictEqual(typeof salesVisitController.resolveVisitDateRange, "function");
    assert.strictEqual(typeof salesVisitController.formatCardDateTime, "function");
    assert.strictEqual(typeof salesVisitController.parseDateInput, "function");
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
    describe("getCustomerInitials", () => {
      it("should return first letters of first two words in uppercase", () => {
        assert.strictEqual(salesVisitController.getCustomerInitials("ProCare Automotive"), "PA");
        assert.strictEqual(salesVisitController.getCustomerInitials("Raju Motors"), "RM");
        assert.strictEqual(salesVisitController.getCustomerInitials("Kisan Auto Center"), "KA");
        assert.strictEqual(salesVisitController.getCustomerInitials("Shree Ram Auto Garage"), "SR");
      });

      it("should handle single word customer names by taking first two characters", () => {
        assert.strictEqual(salesVisitController.getCustomerInitials("AutoCorp"), "AU");
        assert.strictEqual(salesVisitController.getCustomerInitials("Honda"), "HO");
      });

      it("should fallback to 'CU' for empty or non-string inputs", () => {
        assert.strictEqual(salesVisitController.getCustomerInitials(""), "CU");
        assert.strictEqual(salesVisitController.getCustomerInitials(null), "CU");
        assert.strictEqual(salesVisitController.getCustomerInitials(undefined), "CU");
      });
    });

    describe("parseDateInput", () => {
      it("should parse 'DD/MM/YYYY' format correctly", () => {
        const d = salesVisitController.parseDateInput("15/10/2026", false);
        assert.ok(d instanceof Date);
        assert.strictEqual(d.getDate(), 15);
        assert.strictEqual(d.getMonth(), 9); // October is 9
        assert.strictEqual(d.getFullYear(), 2026);
      });

      it("should parse 'YYYY-MM-DD' format correctly", () => {
        const d = salesVisitController.parseDateInput("2026-10-15", false);
        assert.ok(d instanceof Date);
        assert.strictEqual(d.getDate(), 15);
        assert.strictEqual(d.getFullYear(), 2026);
      });

      it("should return null for invalid date strings", () => {
        assert.strictEqual(salesVisitController.parseDateInput("not-a-date"), null);
        assert.strictEqual(salesVisitController.parseDateInput(""), null);
        assert.strictEqual(salesVisitController.parseDateInput(null), null);
      });
    });

    describe("resolveVisitDateRange", () => {
      it("should return start and end for 'today'", () => {
        const range = salesVisitController.resolveVisitDateRange("today");
        assert.ok(range.startDate);
        assert.ok(range.endDate);
        assert.ok(range.label);
      });

      it("should return start and end for 'this_week'", () => {
        const range = salesVisitController.resolveVisitDateRange("this_week");
        assert.ok(range.startDate);
        assert.ok(range.endDate);
      });

      it("should return start and end for 'this_month'", () => {
        const range = salesVisitController.resolveVisitDateRange("this_month");
        assert.ok(range.startDate);
        assert.ok(range.endDate);
      });

      it("should return start and end for 'this_year'", () => {
        const range = salesVisitController.resolveVisitDateRange("this_year");
        assert.ok(range.startDate);
        assert.ok(range.endDate);
      });

      it("should handle custom start and end dates in 'DD/MM/YYYY'", () => {
        const range = salesVisitController.resolveVisitDateRange(
          "custom",
          "01/03/2026",
          "31/03/2026"
        );
        assert.ok(range.startDate);
        assert.ok(range.endDate);
        assert.strictEqual(range.label, "01/03/2026 - 31/03/2026");
      });
    });

    describe("formatCardDateTime", () => {
      it("should combine date, fromTime, and toTime when both provided", () => {
        const d = new Date(2026, 2, 3, 11, 9);
        const result = salesVisitController.formatCardDateTime(d, "11:09 AM", "11:59 AM");
        assert.strictEqual(result, "03/03/2026 11:09 AM - 11:59 AM");
      });

      it("should combine date and fromTime when toTime is not provided", () => {
        const d = new Date(2026, 2, 3, 11, 9);
        const result = salesVisitController.formatCardDateTime(d, "11:09 AM", null);
        assert.strictEqual(result, "03/03/2026 11:09 AM");
      });
    });
  });

  describe("addVisit Validations", () => {
    it("should return 401 when salesExecutive is not attached to req", async () => {
      const req = { body: {} };
      const res = mockRes();
      await salesVisitController.addVisit(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 401);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Unauthorized"));
    });

    it("should return 400 when customerId is missing", async () => {
      const req = {
        salesExecutive: { _id: "60c72b2f9b1d8b0015b6d9a1", executiveName: "Eleanor Pena" },
        body: { reasons: ["Customer Onboarding"] },
      };
      const res = mockRes();
      await salesVisitController.addVisit(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("customerId is required"));
    });

    it("should return 400 when customerId is invalid ObjectId", async () => {
      const req = {
        salesExecutive: { _id: "60c72b2f9b1d8b0015b6d9a1", executiveName: "Eleanor Pena" },
        body: { customerId: "bad-id", reasons: ["Customer Onboarding"] },
      };
      const res = mockRes();
      await salesVisitController.addVisit(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid customerId format"));
    });

    it("should return 400 when reasons is missing or empty array", async () => {
      const validId = "60c72b2f9b1d8b0015b6d9a1";
      const req = {
        salesExecutive: { _id: "60c72b2f9b1d8b0015b6d9a1", executiveName: "Eleanor Pena" },
        body: { customerId: validId, reasons: [] },
      };
      const res = mockRes();
      await salesVisitController.addVisit(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("At least one visit reason must be selected"));
    });

    it("should return 400 when reasons contains an unsupported reason", async () => {
      const validId = "60c72b2f9b1d8b0015b6d9a1";
      const req = {
        salesExecutive: { _id: "60c72b2f9b1d8b0015b6d9a1", executiveName: "Eleanor Pena" },
        body: { customerId: validId, reasons: ["Invalid Reason Type"] },
      };
      const res = mockRes();
      await salesVisitController.addVisit(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid visit reason"));
    });

    it("should return 400 when 'Others' is selected without otherReason", async () => {
      const validId = "60c72b2f9b1d8b0015b6d9a1";
      const req = {
        salesExecutive: { _id: "60c72b2f9b1d8b0015b6d9a1", executiveName: "Eleanor Pena" },
        body: { customerId: validId, reasons: ["Others"], otherReason: "" },
      };
      const res = mockRes();
      await salesVisitController.addVisit(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Please enter the reason"));
    });
  });

  describe("getVisitDetails Validations", () => {
    it("should return 401 when salesExecutive is not attached", async () => {
      const req = { params: { visitId: "60c72b2f9b1d8b0015b6d9a1" } };
      const res = mockRes();
      await salesVisitController.getVisitDetails(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 401);
      assert.strictEqual(jsonResponse.success, false);
    });

    it("should return 400 when visitId is invalid ObjectId", async () => {
      const req = {
        salesExecutive: { _id: "60c72b2f9b1d8b0015b6d9a1", executiveName: "Eleanor Pena" },
        params: { visitId: "bad-visit-id" },
      };
      const res = mockRes();
      await salesVisitController.getVisitDetails(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid visitId parameter"));
    });
  });
});
