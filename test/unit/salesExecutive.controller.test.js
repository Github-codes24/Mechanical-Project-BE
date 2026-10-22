const { describe, it } = require("node:test");
const assert = require("node:assert");
const salesExecutiveController = require("../../controllers/admin/salesExecutive.controller");

describe("SalesExecutive.controller exports and validation", () => {
  it("should export all expected CRUD functions", () => {
    assert.strictEqual(typeof salesExecutiveController.createSalesExecutive, "function");
    assert.strictEqual(typeof salesExecutiveController.updateSalesExecutive, "function");
    assert.strictEqual(typeof salesExecutiveController.deleteSalesExecutive, "function");
    assert.strictEqual(typeof salesExecutiveController.getAllSalesExecutives, "function");
    assert.strictEqual(typeof salesExecutiveController.getSalesExecutiveById, "function");
    assert.strictEqual(typeof salesExecutiveController.toggleSalesExecutiveStatus, "function");
  });

  it("should return 400 when createSalesExecutive is called with missing fields", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const req = { body: {} };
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

    await salesExecutiveController.createSalesExecutive(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("Executive Name is required"));
  });

  it("should return 400 when mobile number format is invalid", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const req = {
      body: {
        executiveName: "John Doe",
        dob: "01/01/1995",
        mobileNumber: "12345", // Invalid length
        email: "john@example.com",
        password: "Password@123",
        address: "123 Street",
      },
    };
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

    await salesExecutiveController.createSalesExecutive(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("Mobile Number must be exactly 10 digits"));
  });

  it("should return 400 when email format is invalid", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const req = {
      body: {
        executiveName: "John Doe",
        dob: "01/01/1995",
        mobileNumber: "9876543210",
        email: "invalid-email",
        password: "Password@123",
        address: "123 Street",
      },
    };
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

    await salesExecutiveController.createSalesExecutive(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("Invalid email format"));
  });

  it("should return 400 when password contains spaces", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const req = {
      body: {
        executiveName: "John Doe",
        dob: "01/01/1995",
        mobileNumber: "9876543210",
        email: "john@example.com",
        password: "Pass word@123", // Has space
        address: "123 Street",
      },
    };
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

    await salesExecutiveController.createSalesExecutive(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("spaces"));
  });

  it("should return 400 when password lacks uppercase or special char", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const req = {
      body: {
        executiveName: "John Doe",
        dob: "01/01/1995",
        mobileNumber: "9876543210",
        email: "john@example.com",
        password: "simplepassword123", // No uppercase, no special char
        address: "123 Street",
      },
    };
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

    await salesExecutiveController.createSalesExecutive(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(
      jsonResponse.message.includes("uppercase") || jsonResponse.message.includes("special")
    );
  });

  it("should return 400 when age is under 18 years old", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    // A person born in 2015 is ~11 years old
    const req = {
      body: {
        executiveName: "Minor Executive",
        dob: "01/01/2015",
        mobileNumber: "9876543210",
        email: "minor@example.com",
        password: "Password@123",
        address: "123 Street",
      },
    };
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

    await salesExecutiveController.createSalesExecutive(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("at least 18 years old"));
  });

  it("should return 400 when age is over 99 years old", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    // A person born in 1910 is ~116 years old
    const req = {
      body: {
        executiveName: "Elderly Executive",
        dob: "01/01/1910",
        mobileNumber: "9876543210",
        email: "elder@example.com",
        password: "Password@123",
        address: "123 Street",
      },
    };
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

    await salesExecutiveController.createSalesExecutive(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("cannot exceed 99 years"));
  });

  it("should return 400 when DOB format is invalid", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const req = {
      body: {
        executiveName: "John Doe",
        dob: "not-a-valid-date",
        mobileNumber: "9876543210",
        email: "john@example.com",
        password: "Password@123",
        address: "123 Street",
      },
    };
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

    await salesExecutiveController.createSalesExecutive(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("Invalid Date of Birth format"));
  });

  it("should return 400 when getSalesExecutiveById is called with invalid ObjectId", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const req = { params: { id: "invalid-id" } };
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

    await salesExecutiveController.getSalesExecutiveById(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("Invalid Sales Executive ID format"));
  });

  it("should return 400 when updateSalesExecutive is called with invalid ObjectId", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const req = { params: { id: "invalid-id" }, body: {} };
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

    await salesExecutiveController.updateSalesExecutive(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("Invalid Sales Executive ID format"));
  });

  it("should return 400 when deleteSalesExecutive is called with invalid ObjectId", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const req = { params: { id: "invalid-id" } };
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

    await salesExecutiveController.deleteSalesExecutive(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("Invalid Sales Executive ID format"));
  });

  it("should return 400 when createSalesExecutive is called with invalid gender", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const req = {
      body: {
        executiveName: "John Doe",
        dob: "01/01/1995",
        gender: "invalid_gender",
        mobileNumber: "9876543210",
        email: "john@example.com",
        password: "Password@123",
        address: "123 Street",
      },
    };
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

    await salesExecutiveController.createSalesExecutive(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("Invalid gender"));
  });

  it("should return 400 when toggleSalesExecutiveStatus is called with invalid ObjectId", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const req = { params: { id: "invalid-id" }, body: { status: "inactive" } };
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

    await salesExecutiveController.toggleSalesExecutiveStatus(req, res);
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResponse.success, false);
    assert.ok(jsonResponse.message.includes("Invalid Sales Executive ID format"));
  });

  it("should return 400 when toggleSalesExecutiveStatus is called with invalid status value", async () => {
    let statusCode = 0;
    let jsonResponse = null;

    const mongoose = require("mongoose");
    const validFakeId = new mongoose.Types.ObjectId().toString();

    // Mock findById to simulate executive found
    const originalFindById = mongoose.models?.SalesExecutive?.findById;
    const SalesExecutive = require("../../models/salesExecutiveModel");
    const mockFindById = SalesExecutive.findById;
    SalesExecutive.findById = async () => ({ _id: validFakeId, status: "active", save: async () => {} });

    const req = { params: { id: validFakeId }, body: { status: "suspended" } };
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

    try {
      await salesExecutiveController.toggleSalesExecutiveStatus(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid status value"));
    } finally {
      SalesExecutive.findById = mockFindById;
    }
  });
});
