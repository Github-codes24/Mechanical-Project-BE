const { describe, it } = require("node:test");
const assert = require("node:assert");
const salesOrderController = require("../../controllers/sales/salesOrder.controller");

describe("SalesOrder Controller - Unit Tests", () => {
  it("should export all expected controller functions", () => {
    assert.strictEqual(typeof salesOrderController.getFormCustomers, "function");
    assert.strictEqual(typeof salesOrderController.getFormCategories, "function");
    assert.strictEqual(typeof salesOrderController.getFormProducts, "function");
    assert.strictEqual(typeof salesOrderController.createSalesOrder, "function");
    assert.strictEqual(typeof salesOrderController.getSalesOrderDetails, "function");
    assert.strictEqual(typeof salesOrderController.getSalesExecutiveOrders, "function");
    assert.strictEqual(typeof salesOrderController.generateSalesOrderId, "function");
  });

  describe("createSalesOrder validation", () => {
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

    it("should return 400 when userId is missing", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: { products: [{ productId: "692069dd3f241331a17bee4c", quantity: 2 }] },
      };
      const res = mockRes();
      await salesOrderController.createSalesOrder(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("userId"));
    });

    it("should return 400 when userId is invalid ObjectId", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: { userId: "invalid_id", products: [{ productId: "692069dd3f241331a17bee4c", quantity: 2 }] },
      };
      const res = mockRes();
      await salesOrderController.createSalesOrder(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid Customer ID"));
    });

    it("should return 400 when products is missing or empty array", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: { userId: "686b471919676c70d8a8909e", products: [] },
      };
      const res = mockRes();
      await salesOrderController.createSalesOrder(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("product is required"));
    });

    it("should return 400 when product item has invalid productId", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: { userId: "686b471919676c70d8a8909e", products: [{ productId: "invalid", quantity: 2 }] },
      };
      const res = mockRes();
      await salesOrderController.createSalesOrder(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid productId"));
    });

    it("should return 400 when product quantity is 0 or negative", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: { userId: "686b471919676c70d8a8909e", products: [{ productId: "692069dd3f241331a17bee4c", quantity: 0 }] },
      };
      const res = mockRes();
      await salesOrderController.createSalesOrder(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Quantity must be 1 or more"));
    });
  });

  describe("getSalesOrderDetails validation", () => {
    it("should return 400 when orderId param is missing", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        params: {},
      };
      let statusCode = 200;
      let jsonResponse = null;
      const res = {
        status: (code) => {
          statusCode = code;
          return {
            json: (data) => {
              jsonResponse = data;
              return data;
            },
          };
        },
      };

      await salesOrderController.getSalesOrderDetails(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
    });
  });

  describe("getFormCustomers functionality", () => {
    it("should export getFormCustomers as a function", () => {
      assert.strictEqual(typeof salesOrderController.getFormCustomers, "function");
    });

    it("should return formatted customers and outstanding amount when database queries resolve", async () => {
      const KYC = require("../../models/kycModel");
      const User = require("../../models/userModel");

      const origDistinct = KYC.distinct;
      const origFind = User.find;

      try {
        KYC.distinct = async () => ["507f1f77bcf86cd799439011"];
        User.find = () => ({
          select: () => ({
            sort: () => ({
              limit: () => ({
                lean: async () => [
                  {
                    _id: "507f1f77bcf86cd799439011",
                    userId: "cust01",
                    fullName: "Approved Customer",
                    phone: "9876543210",
                    isBlock: false,
                    totalWithTaxOrdersPendingAmount: 100,
                    totalWithoutTaxOrdersPendingAmount: 50,
                  },
                ],
              }),
            }),
          }),
        });

        const req = { query: { search: "", limit: "50" } };
        let statusCode = 0;
        let jsonResponse = null;
        const res = {
          status: (code) => {
            statusCode = code;
            return {
              json: (data) => {
                jsonResponse = data;
                return data;
              },
            };
          },
        };

        await salesOrderController.getFormCustomers(req, res);
        assert.strictEqual(statusCode, 200);
        assert.strictEqual(jsonResponse.success, true);
        assert.strictEqual(jsonResponse.data.length, 1);
        assert.strictEqual(jsonResponse.data[0].fullName, "Approved Customer");
        assert.strictEqual(jsonResponse.data[0].outstandingAmount, 150);
      } finally {
        KYC.distinct = origDistinct;
        User.find = origFind;
      }
    });
  });
});
