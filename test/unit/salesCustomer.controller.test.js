const { describe, it } = require("node:test");
const assert = require("node:assert");
const salesCustomerController = require("../../controllers/sales/salesCustomer.controller");

describe("SalesCustomer Controller - Unit Tests", () => {
  it("should export all expected controller functions", () => {
    assert.strictEqual(typeof salesCustomerController.getCustomerTypes, "function");
    assert.strictEqual(typeof salesCustomerController.sendCustomerOtp, "function");
    assert.strictEqual(typeof salesCustomerController.verifyCustomerOtp, "function");
    assert.strictEqual(typeof salesCustomerController.createCustomer, "function");
    assert.strictEqual(typeof salesCustomerController.getCustomerDetails, "function");
    assert.strictEqual(typeof salesCustomerController.updateCustomer, "function");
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

  describe("getCustomerTypes", () => {
    it("should return customer types list with Retailer and Wholesaler", async () => {
      const req = {};
      const res = mockRes();
      await salesCustomerController.getCustomerTypes(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 200);
      assert.strictEqual(jsonResponse.success, true);
      assert.ok(Array.isArray(jsonResponse.data));
      assert.ok(jsonResponse.customerTypes.includes("Retailer"));
      assert.ok(jsonResponse.customerTypes.includes("Wholesaler"));
    });
  });

  describe("sendCustomerOtp validation", () => {
    it("should return 400 when contact number is missing", async () => {
      const req = { body: {} };
      const res = mockRes();
      await salesCustomerController.sendCustomerOtp(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Contact number is required"));
    });

    it("should return 400 when contact number format is invalid", async () => {
      const req = { body: { phone: "12345" } };
      const res = mockRes();
      await salesCustomerController.sendCustomerOtp(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("10 digits"));
    });
  });

  describe("verifyCustomerOtp validation", () => {
    it("should return 400 when phone or OTP is missing", async () => {
      const req = { body: { phone: "9876543210" } };
      const res = mockRes();
      await salesCustomerController.verifyCustomerOtp(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("OTP are required"));
    });

    it("should return 400 when OTP is not 4 digits", async () => {
      const req = { body: { phone: "9876543210", otp: "12" } };
      const res = mockRes();
      await salesCustomerController.verifyCustomerOtp(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("4 digits"));
    });
  });

  describe("createCustomer validation", () => {
    it("should return 400 when required fields are missing", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: { fullName: "Test Customer" },
      };
      const res = mockRes();
      await salesCustomerController.createCustomer(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("required"));
    });

    it("should return 400 when userId contains spaces", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: {
          userId: "user name with spaces",
          mpin: "1234",
          fullName: "Test Customer",
          phone: "9876543210",
          customerType: "Retailer",
          address: "Shop 101, Test Market",
        },
      };
      const res = mockRes();
      await salesCustomerController.createCustomer(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("spaces"));
    });

    it("should return 400 when mpin is not 4 digits", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: {
          userId: "procare",
          mpin: "123",
          fullName: "Test Customer",
          phone: "9876543210",
          customerType: "Retailer",
          address: "Shop 101, Test Market",
        },
      };
      const res = mockRes();
      await salesCustomerController.createCustomer(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("mpin must be exactly 4 digits"));
    });

    it("should return 400 when contact number is not 10 digits", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: {
          userId: "procare",
          mpin: "1234",
          fullName: "Test Customer",
          phone: "98765",
          customerType: "Retailer",
          address: "Shop 101, Test Market",
        },
      };
      const res = mockRes();
      await salesCustomerController.createCustomer(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("10 digits"));
    });

    it("should return 400 when customerType is invalid", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: {
          userId: "procare",
          mpin: "1234",
          fullName: "Test Customer",
          phone: "9876543210",
          customerType: "SuperDistributor",
          address: "Shop 101, Test Market",
        },
      };
      const res = mockRes();
      await salesCustomerController.createCustomer(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("customerType must be 'Retailer' or 'Wholesaler'"));
    });

    it("should return 400 when aadhaarNumber is not 12 digits", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: {
          userId: "procare",
          mpin: "1234",
          fullName: "Test Customer",
          phone: "9876543210",
          customerType: "Retailer",
          address: "Shop 101, Test Market",
          aadhaarNumber: "1234",
        },
      };
      const res = mockRes();
      await salesCustomerController.createCustomer(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Aadhaar number must be exactly 12 digits"));
    });

    it("should return 400 when gender is invalid in createCustomer", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: {
          userId: "procare",
          mpin: "1234",
          fullName: "Test Customer",
          phone: "9876543210",
          customerType: "Retailer",
          address: "Shop 101, Test Market",
          gender: "unknown",
        },
      };
      const res = mockRes();
      await salesCustomerController.createCustomer(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("gender must be 'male', 'female', or 'other'"));
    });

    it("should return 400 when contact number is missing in createCustomer", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: {
          userId: "procare",
          mpin: "1234",
          fullName: "Test Customer",
          customerType: "Retailer",
          address: "Shop 101, Test Market",
        },
      };
      const res = mockRes();
      await salesCustomerController.createCustomer(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Contact Person Number (Mobile Number) is required"));
    });

    it("should return 400 when email format is invalid in createCustomer", async () => {
      const req = {
        salesExecutive: { _id: "6ace0f24f5eb1f0888cf1add" },
        body: {
          userId: "procare",
          mpin: "1234",
          fullName: "Test Customer",
          phone: "9876543210",
          customerType: "Retailer",
          address: "Shop 101, Test Market",
          email: "invalid-email-format",
        },
      };
      const res = mockRes();
      await salesCustomerController.createCustomer(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid email format"));
    });
  });

  describe("getCustomerDetails & updateCustomer validation", () => {
    it("should return 400 when customerId param is missing in getCustomerDetails", async () => {
      const req = { params: {} };
      const res = mockRes();
      await salesCustomerController.getCustomerDetails(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("customerId is required"));
    });

    it("should return 400 when customerId param is missing in updateCustomer", async () => {
      const req = { params: {}, body: {} };
      const res = mockRes();
      await salesCustomerController.updateCustomer(req, res);
      const { statusCode, jsonResponse } = res.getData();

      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("customerId is required"));
    });
  });
});
