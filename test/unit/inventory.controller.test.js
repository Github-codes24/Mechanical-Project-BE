const { describe, it } = require("node:test");
const assert = require("node:assert");
const inventoryController = require("../../controllers/admin/inventory.controller");

describe("Admin Inventory Controller - Unit Tests", () => {
  it("should export all expected controller functions and helpers", () => {
    assert.strictEqual(typeof inventoryController.getInventoryList, "function");
    assert.strictEqual(typeof inventoryController.adjustStock, "function");
    assert.strictEqual(typeof inventoryController.getConfigurations, "function");
    assert.strictEqual(typeof inventoryController.configureProduct, "function");
    assert.strictEqual(typeof inventoryController.updateConfiguration, "function");
    assert.strictEqual(typeof inventoryController.deleteConfiguration, "function");
    assert.strictEqual(typeof inventoryController.getInventoryCategories, "function");
    assert.strictEqual(typeof inventoryController.getInventoryProductsDropdown, "function");
    assert.strictEqual(typeof inventoryController.getAdjustmentLogs, "function");
    assert.strictEqual(typeof inventoryController.triggerLowStockCheck, "function");
    assert.strictEqual(typeof inventoryController.calculateStockStatus, "function");
    assert.strictEqual(typeof inventoryController.formatCurrency, "function");
    assert.strictEqual(typeof inventoryController.getStatusBadge, "function");
    assert.strictEqual(typeof inventoryController.getStockStatement, "function");
    assert.strictEqual(typeof inventoryController.getMovementHistory, "function");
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
    describe("calculateStockStatus", () => {
      it("should return 'Out of Stock' when stock is 0 or negative", () => {
        assert.strictEqual(inventoryController.calculateStockStatus(0, 10), "Out of Stock");
        assert.strictEqual(inventoryController.calculateStockStatus(-5, 10), "Out of Stock");
        assert.strictEqual(inventoryController.calculateStockStatus(null, 10), "Out of Stock");
        assert.strictEqual(inventoryController.calculateStockStatus(undefined, 10), "Out of Stock");
      });

      it("should return 'Low Stock' when stock is positive but <= minSafetyStock", () => {
        assert.strictEqual(inventoryController.calculateStockStatus(10, 10), "Low Stock");
        assert.strictEqual(inventoryController.calculateStockStatus(5, 10), "Low Stock");
        assert.strictEqual(inventoryController.calculateStockStatus(1, 20), "Low Stock");
      });

      it("should return 'Available' when stock is greater than minSafetyStock", () => {
        assert.strictEqual(inventoryController.calculateStockStatus(15, 10), "Available");
        assert.strictEqual(inventoryController.calculateStockStatus(100, 20), "Available");
      });

      it("should return 'Available' when stock > 0 and minSafetyStock is null or unconfigured", () => {
        assert.strictEqual(inventoryController.calculateStockStatus(5, null), "Available");
        assert.strictEqual(inventoryController.calculateStockStatus(5, undefined), "Available");
        assert.strictEqual(inventoryController.calculateStockStatus(5, ""), "Available");
      });
    });

    describe("formatCurrency", () => {
      it("should format numbers with Rupee symbol and commas", () => {
        assert.strictEqual(inventoryController.formatCurrency(499), "₹ 499");
        assert.strictEqual(inventoryController.formatCurrency(12500), "₹ 12,500");
        assert.strictEqual(inventoryController.formatCurrency(0), "₹ 0");
      });
    });

    describe("getStatusBadge", () => {
      it("should return appropriate badge styling for each status", () => {
        const availBadge = inventoryController.getStatusBadge("Available");
        assert.strictEqual(availBadge.color, "green");
        assert.strictEqual(availBadge.text, "Available");

        const lowBadge = inventoryController.getStatusBadge("Low Stock");
        assert.strictEqual(lowBadge.color, "orange");
        assert.strictEqual(lowBadge.text, "Low Stock");

        const oosBadge = inventoryController.getStatusBadge("Out of Stock");
        assert.strictEqual(oosBadge.color, "red");
        assert.strictEqual(oosBadge.text, "Out of Stock");
      });
    });
  });

  describe("adjustStock Validation", () => {
    it("should return 400 when productId is missing", async () => {
      const req = { body: { correction: "Stock In", quantity: 5 } };
      const res = mockRes();
      await inventoryController.adjustStock(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("productId is required"));
    });

    it("should return 400 when productId format is invalid", async () => {
      const req = { body: { productId: "invalid-id", correction: "Stock In", quantity: 5 } };
      const res = mockRes();
      await inventoryController.adjustStock(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid productId format"));
    });

    it("should return 400 when correction type is missing or invalid", async () => {
      const validId = "60c72b2f9b1d8b0015b6d9a1";
      const req = { body: { productId: validId, correction: "InvalidType", quantity: 5 } };
      const res = mockRes();
      await inventoryController.adjustStock(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid correction type"));
    });

    it("should return 400 when quantity is missing or <= 0", async () => {
      const validId = "60c72b2f9b1d8b0015b6d9a1";
      const req = { body: { productId: validId, correction: "Stock In", quantity: 0 } };
      const res = mockRes();
      await inventoryController.adjustStock(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("positive integer greater than 0"));
    });

    it("should return 400 when quantity is negative", async () => {
      const validId = "60c72b2f9b1d8b0015b6d9a1";
      const req = { body: { productId: validId, correction: "Stock In", quantity: -10 } };
      const res = mockRes();
      await inventoryController.adjustStock(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("positive integer greater than 0"));
    });
  });

  describe("configureProduct Validation", () => {
    it("should return 400 when productId is missing", async () => {
      const req = { body: { minSafetyStock: 10 } };
      const res = mockRes();
      await inventoryController.configureProduct(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("productId is required"));
    });

    it("should return 400 when productId format is invalid", async () => {
      const req = { body: { productId: "bad-id", minSafetyStock: 10 } };
      const res = mockRes();
      await inventoryController.configureProduct(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid productId format"));
    });

    it("should return 400 when minSafetyStock is missing", async () => {
      const validId = "60c72b2f9b1d8b0015b6d9a1";
      const req = { body: { productId: validId } };
      const res = mockRes();
      await inventoryController.configureProduct(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("minSafetyStock is required"));
    });

    it("should return 400 when minSafetyStock is negative", async () => {
      const validId = "60c72b2f9b1d8b0015b6d9a1";
      const req = { body: { productId: validId, minSafetyStock: -5 } };
      const res = mockRes();
      await inventoryController.configureProduct(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("non-negative number"));
    });
  });

  describe("updateConfiguration Validation", () => {
    it("should return 400 when productId param is invalid", async () => {
      const req = { params: { productId: "bad-id" }, body: { minSafetyStock: 15 } };
      const res = mockRes();
      await inventoryController.updateConfiguration(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid productId parameter"));
    });

    it("should return 400 when minSafetyStock is missing", async () => {
      const validId = "60c72b2f9b1d8b0015b6d9a1";
      const req = { params: { productId: validId }, body: {} };
      const res = mockRes();
      await inventoryController.updateConfiguration(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("minSafetyStock is required"));
    });

    it("should return 400 when minSafetyStock is negative", async () => {
      const validId = "60c72b2f9b1d8b0015b6d9a1";
      const req = { params: { productId: validId }, body: { minSafetyStock: -8 } };
      const res = mockRes();
      await inventoryController.updateConfiguration(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("non-negative number"));
    });
  });

  describe("deleteConfiguration Validation", () => {
    it("should return 400 when productId param is invalid", async () => {
      const req = { params: { productId: "bad-id" } };
      const res = mockRes();
      await inventoryController.deleteConfiguration(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid productId parameter"));
    });
  });
});
