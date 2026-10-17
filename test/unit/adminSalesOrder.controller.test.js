const { describe, it } = require("node:test");
const assert = require("node:assert");
const adminSalesOrderController = require("../../controllers/admin/adminSalesOrder.controller");

describe("Admin SalesOrder Controller - Unit Tests", () => {
  it("should export all expected controller functions", () => {
    assert.strictEqual(typeof adminSalesOrderController.getAllSalesOrdersAdmin, "function");
    assert.strictEqual(typeof adminSalesOrderController.getSalesOrderByIdAdmin, "function");
    assert.strictEqual(typeof adminSalesOrderController.confirmSalesOrderAdmin, "function");
    assert.strictEqual(typeof adminSalesOrderController.deleteSalesOrderAdmin, "function");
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

  describe("getSalesOrderByIdAdmin validation", () => {
    it("should return 400 when orderId is empty", async () => {
      const req = { params: { orderId: "" } };
      const res = mockRes();
      await adminSalesOrderController.getSalesOrderByIdAdmin(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Order ID is required"));
    });
  });

  describe("confirmSalesOrderAdmin validation", () => {
    it("should return 400 when salesOrderId is empty", async () => {
      const req = { params: { salesOrderId: "" }, body: { status: "approved" } };
      const res = mockRes();
      await adminSalesOrderController.confirmSalesOrderAdmin(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("salesOrderId is required"));
    });
  });

  describe("deleteSalesOrderAdmin validation", () => {
    it("should return 400 when salesOrderId is empty", async () => {
      const req = { params: { salesOrderId: "" } };
      const res = mockRes();
      await adminSalesOrderController.deleteSalesOrderAdmin(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("salesOrderId is required"));
    });
  });
});
