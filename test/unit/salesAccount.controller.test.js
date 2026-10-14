const { describe, it } = require("node:test");
const assert = require("node:assert");
const salesAccountController = require("../../controllers/sales/salesAccount.controller");
const { verifySalesExecutiveToken } = require("../../middleware/salesAuth.middleware");

describe("SalesAccount.controller and Middleware tests", () => {
  it("should export getProfile, changePassword, logout and NOT export updateProfile", () => {
    assert.strictEqual(typeof salesAccountController.getProfile, "function");
    assert.strictEqual(typeof salesAccountController.changePassword, "function");
    assert.strictEqual(typeof salesAccountController.logout, "function");
    assert.strictEqual(salesAccountController.updateProfile, undefined);
  });

  describe("verifySalesExecutiveToken middleware", () => {
    it("should return 401 when no token is provided", async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = { headers: {} };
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
      let nextCalled = false;
      const next = () => {
        nextCalled = true;
      };

      await verifySalesExecutiveToken(req, res, next);
      assert.strictEqual(statusCode, 401);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("No authentication token provided"));
      assert.strictEqual(nextCalled, false);
    });

    it("should return 401 when invalid token is provided", async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = {
        headers: {
          authorization: "Bearer invalid.fake.token",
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
      let nextCalled = false;
      const next = () => {
        nextCalled = true;
      };

      await verifySalesExecutiveToken(req, res, next);
      assert.strictEqual(statusCode, 401);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Invalid authentication token"));
      assert.strictEqual(nextCalled, false);
    });
  });

  describe("changePassword validation", () => {
    it("should return 400 when old password is missing", async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = {
        body: {
          newPassword: "Password@123",
          confirmPassword: "Password@123",
        },
        salesExecutive: { password: "OldPassword@123" },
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

      await salesAccountController.changePassword(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Old password is required"));
    });

    it("should return 400 when new password is missing", async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = {
        body: {
          oldPassword: "OldPassword@123",
          confirmPassword: "Password@123",
        },
        salesExecutive: { password: "OldPassword@123" },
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

      await salesAccountController.changePassword(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("New password is required"));
    });

    it("should return 400 when confirm password is missing", async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = {
        body: {
          oldPassword: "OldPassword@123",
          newPassword: "Password@123",
        },
        salesExecutive: { password: "OldPassword@123" },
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

      await salesAccountController.changePassword(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Confirm password is required"));
    });

    it("should return 400 when old password is incorrect", async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = {
        body: {
          oldPassword: "WrongOldPassword",
          newPassword: "NewPassword@123",
          confirmPassword: "NewPassword@123",
        },
        salesExecutive: { password: "CorrectOldPassword@123" },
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

      await salesAccountController.changePassword(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("Old password is incorrect"));
    });

    it("should return 400 when new password and confirm password do not match", async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = {
        body: {
          oldPassword: "CorrectOldPassword@123",
          newPassword: "NewPassword@123",
          confirmPassword: "DifferentPassword@123",
        },
        salesExecutive: { password: "CorrectOldPassword@123" },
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

      await salesAccountController.changePassword(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("do not match"));
    });

    it("should return 400 when new password is same as old password", async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = {
        body: {
          oldPassword: "Password@123",
          newPassword: "Password@123",
          confirmPassword: "Password@123",
        },
        salesExecutive: { password: "Password@123" },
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

      await salesAccountController.changePassword(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("cannot be the same"));
    });

    it("should return 400 when new password contains spaces", async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = {
        body: {
          oldPassword: "OldPassword@123",
          newPassword: "New Password@123",
          confirmPassword: "New Password@123",
        },
        salesExecutive: { password: "OldPassword@123" },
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

      await salesAccountController.changePassword(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("cannot contain spaces"));
    });

    it("should return 400 when new password is under 8 characters", async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = {
        body: {
          oldPassword: "OldPassword@123",
          newPassword: "Pass@1",
          confirmPassword: "Pass@1",
        },
        salesExecutive: { password: "OldPassword@123" },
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

      await salesAccountController.changePassword(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("at least 8 characters long"));
    });

    it("should return 400 when new password lacks uppercase or special char", async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = {
        body: {
          oldPassword: "OldPassword@123",
          newPassword: "password12345", // No uppercase, no special char
          confirmPassword: "password12345",
        },
        salesExecutive: { password: "OldPassword@123" },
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

      await salesAccountController.changePassword(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes("must contain at least 1 uppercase letter"));
    });
  });
});
