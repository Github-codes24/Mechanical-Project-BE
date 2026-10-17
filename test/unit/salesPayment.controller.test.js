const { describe, it } = require("node:test");
const assert = require("node:assert");
const salesPaymentController = require("../../controllers/sales/salesPayment.controller");
const orderController = require("../../controllers/common/order.controller");

describe("SalesPayment & Admin Approval Controller - Unit Tests", () => {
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

  it("should export all expected sales payment controller functions", () => {
    assert.strictEqual(typeof salesPaymentController.getCustomerPaymentSummary, "function");
    assert.strictEqual(typeof salesPaymentController.createSalesPayment, "function");
    assert.strictEqual(typeof salesPaymentController.getSalesExecutivePayments, "function");
    assert.strictEqual(typeof salesPaymentController.getSalesPaymentDetails, "function");
  });

  it("should export approveCustomerPayment and rejectCustomerPayment in orderController", () => {
    assert.strictEqual(typeof orderController.approveCustomerPayment, "function");
    assert.strictEqual(typeof orderController.rejectCustomerPayment, "function");
  });

  describe("getCustomerPaymentSummary validation", () => {
    it("should return 400 when customerId is missing", async () => {
      const req = { params: {} };
      const res = mockRes();
      await salesPaymentController.getCustomerPaymentSummary(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("customerId is required"));
    });
  });

  describe("createSalesPayment validation", () => {
    it("should return 400 when userId is missing", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add", name: "Ravi Kumar" },
        body: { paymentAmount: 500, paymentDate: "2026-10-17", paymentMode: "Cash" },
        files: {},
      };
      const res = mockRes();
      await salesPaymentController.createSalesPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("userId"));
    });

    it("should return 400 when userId is invalid ObjectId", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add", name: "Ravi Kumar" },
        body: { userId: "invalid_id", paymentAmount: 500, paymentDate: "2026-10-17", paymentMode: "Cash" },
        files: {},
      };
      const res = mockRes();
      await salesPaymentController.createSalesPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid Customer ID"));
    });

    it("should return 400 when paymentAmount is missing or <= 0", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add", name: "Ravi Kumar" },
        body: { userId: "68486ce20cfe118e178186c1", paymentAmount: 0, paymentDate: "2026-10-17", paymentMode: "Cash" },
        files: {},
      };
      const res = mockRes();
      await salesPaymentController.createSalesPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("greater than 0"));
    });

    it("should return 400 when paymentMode is invalid", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add", name: "Ravi Kumar" },
        body: { userId: "68486ce20cfe118e178186c1", paymentAmount: 500, paymentDate: "2026-10-17", paymentMode: "Bitcoin" },
        files: {},
      };
      const res = mockRes();
      await salesPaymentController.createSalesPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.toLowerCase().includes("invalid paymentmode"));
    });

    it("should return 400 when mode is Cheque and chequeReferenceNumber is missing", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add", name: "Ravi Kumar" },
        body: { userId: "68486ce20cfe118e178186c1", paymentAmount: 500, paymentDate: "2026-10-17", paymentMode: "Cheque" },
        files: {},
      };
      const res = mockRes();
      await salesPaymentController.createSalesPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Cheque Reference Number"));
    });

    it("should return 400 when mode is Cheque and chequeDate is missing", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add", name: "Ravi Kumar" },
        body: {
          userId: "68486ce20cfe118e178186c1",
          paymentAmount: 500,
          paymentDate: "2026-10-17",
          paymentMode: "Cheque",
          chequeReferenceNumber: "CHQ-123456",
        },
        files: {},
      };
      const res = mockRes();
      await salesPaymentController.createSalesPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Cheque Date is required"));
    });

    it("should return 400 when paymentAmount is non-numeric", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add", name: "Ravi Kumar" },
        body: {
          userId: "68486ce20cfe118e178186c1",
          paymentAmount: "not_a_number",
          paymentDate: "2026-10-17",
          paymentMode: "Cash",
        },
        files: {},
      };
      const res = mockRes();
      await salesPaymentController.createSalesPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("greater than 0"));
    });

    it("should return 400 when mode is UPI/NEFT and transactionReferenceNumber is missing", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add", name: "Ravi Kumar" },
        body: { userId: "68486ce20cfe118e178186c1", paymentAmount: 500, paymentDate: "2026-10-17", paymentMode: "UPI/NEFT" },
        files: {},
      };
      const res = mockRes();
      await salesPaymentController.createSalesPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Transaction Reference Number"));
    });
  });

  describe("generateTransactionId helper", () => {
    const generateTransactionId = require("../../utils/generateTransactionId");

    it("should generate a transaction id starting with TRN", async () => {
      const id = await generateTransactionId();
      assert.ok(id.startsWith("TRN"));
      assert.strictEqual(id.length, 10);
    });

    it("should generate unique transaction IDs on multiple calls", async () => {
      const id1 = await generateTransactionId();
      const id2 = await generateTransactionId();
      assert.notStrictEqual(id1, id2);
    });
  });

  describe("getSalesPaymentDetails validation", () => {
    it("should return 400 when paymentId is missing", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        params: {},
      };
      const res = mockRes();
      await salesPaymentController.getSalesPaymentDetails(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.toLowerCase().includes("paymentid"));
    });

    it("should return 400 when paymentId is invalid ObjectId", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        params: { paymentId: "invalid_id" },
      };
      const res = mockRes();
      await salesPaymentController.getSalesPaymentDetails(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.toLowerCase().includes("invalid"));
    });
  });

  describe("approveCustomerPayment and rejectCustomerPayment validation", () => {
    it("should return 400 when paymentId is missing in approveCustomerPayment", async () => {
      const req = { params: {} };
      const res = mockRes();
      await orderController.approveCustomerPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.toLowerCase().includes("paymentid"));
    });

    it("should return 400 when paymentId is invalid ObjectId in approveCustomerPayment", async () => {
      const req = { params: { paymentId: "invalid_id" } };
      const res = mockRes();
      await orderController.approveCustomerPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.toLowerCase().includes("invalid"));
    });

    it("should return 400 when paymentId is missing in rejectCustomerPayment", async () => {
      const req = { params: {} };
      const res = mockRes();
      await orderController.rejectCustomerPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.toLowerCase().includes("paymentid"));
    });

    it("should return 400 when paymentId is invalid ObjectId in rejectCustomerPayment", async () => {
      const req = { params: { paymentId: "invalid_id" } };
      const res = mockRes();
      await orderController.rejectCustomerPayment(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.toLowerCase().includes("invalid"));
    });
  });
});
