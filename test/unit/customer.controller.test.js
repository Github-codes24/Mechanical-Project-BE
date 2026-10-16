const { describe, it } = require('node:test');
const assert = require('node:assert');

const customerController = require('../../controllers/customer/customer.controller');
const cartController = require('../../controllers/customer/cart.controller');
const productReviewController = require('../../controllers/customer/productReview.controller');
const referralController = require('../../controllers/customer/referral.controller');

describe('Customer Controllers - Unit Tests', () => {
  describe('customer.controller exports and validation', () => {
    it('should export all user/customer functions', () => {
      assert.strictEqual(typeof customerController.registerUser, 'function');
      assert.strictEqual(typeof customerController.loginUser, 'function');
      assert.strictEqual(typeof customerController.updateUser, 'function');
      assert.strictEqual(typeof customerController.getUserById, 'function');
      assert.strictEqual(typeof customerController.submitKYC, 'function');
      assert.strictEqual(typeof customerController.getAllUsers, 'function');
      assert.strictEqual(typeof customerController.adminAddUser, 'function');
      assert.strictEqual(typeof customerController.adminUpdateUser, 'function');
      assert.strictEqual(typeof customerController.deleteUser, 'function');
    });

    it('should return 400 when registerUser is missing userId or mpin', async () => {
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
            }
          };
        }
      };

      await customerController.registerUser(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'userId and mpin are required');
    });

    it('should return 400 when registerUser has spaces in userId', async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = { body: { userId: 'user name', mpin: '1234' } };
      const res = {
        status: (code) => {
          statusCode = code;
          return {
            json: (data) => {
              jsonResponse = data;
              return data;
            }
          };
        }
      };

      await customerController.registerUser(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'userId cannot contain spaces');
    });

    it('should return 400 when adminAddUser has missing required fields', async () => {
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
            }
          };
        }
      };

      await customerController.adminAddUser(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes('required'));
    });

    it('should return 400 when adminAddUser has spaces in userId', async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = { body: { userId: 'admin user', mpin: '1234' } };
      const res = {
        status: (code) => {
          statusCode = code;
          return {
            json: (data) => {
              jsonResponse = data;
              return data;
            }
          };
        }
      };

      await customerController.adminAddUser(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'userId cannot contain spaces');
    });

    it('should return 400 when adminAddUser has invalid customerType', async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = {
        body: {
          userId: 'testuser',
          mpin: '1234',
          fullName: 'Test User',
          phone: '9876543210',
          address: 'Test Address',
          customerType: 'Individual',
        }
      };
      const res = {
        status: (code) => {
          statusCode = code;
          return {
            json: (data) => {
              jsonResponse = data;
              return data;
            }
          };
        }
      };

      await customerController.adminAddUser(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.ok(jsonResponse.message.includes('customerType'));
    });

    it('should return 400 when getAdminUserById is called with invalid ObjectId', async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = { params: { userId: 'invalid-id' } };
      const res = {
        status: (code) => {
          statusCode = code;
          return {
            json: (data) => {
              jsonResponse = data;
              return data;
            }
          };
        }
      };

      await customerController.getAdminUserById(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'Invalid userId');
    });
  });

  describe('cart.controller exports and validation', () => {
    it('should export cart functions', () => {
      assert.strictEqual(typeof cartController.getCart, 'function');
      assert.strictEqual(typeof cartController.addProduct, 'function');
      assert.strictEqual(typeof cartController.deleteProduct, 'function');
      assert.strictEqual(typeof cartController.updateProductQuantity, 'function');
    });

    it('should return 400 when adding product to cart with missing params', async () => {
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
            }
          };
        }
      };

      await cartController.addProduct(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'Invalid input');
    });
  });

  describe('productReview.controller exports and validation', () => {
    it('should export review functions', () => {
      assert.strictEqual(typeof productReviewController.createReview, 'function');
      assert.strictEqual(typeof productReviewController.updateReview, 'function');
      assert.strictEqual(typeof productReviewController.getAllReviewsByProductId, 'function');
      assert.strictEqual(typeof productReviewController.deleteReviewByUserId, 'function');
    });

    it('should return 400 when creating review without required fields', async () => {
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
            }
          };
        }
      };

      await productReviewController.createReview(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'All fields are required');
    });
  });

  describe('referral.controller exports and validation', () => {
    it('should export referral functions', () => {
      assert.strictEqual(typeof referralController.getRedeemStatus, 'function');
      assert.strictEqual(typeof referralController.redeemReferralReward, 'function');
      assert.strictEqual(typeof referralController.calculateRedeemedPoints, 'function');
      assert.strictEqual(typeof referralController.trackReferral, 'function');
      assert.strictEqual(typeof referralController.adminGetRedeemRecords, 'function');
    });

    it('should return 400 when getRedeemStatus is given invalid user id format', async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = { params: { userId: 'invalid-id' } };
      const res = {
        status: (code) => {
          statusCode = code;
          return {
            json: (data) => {
              jsonResponse = data;
              return data;
            }
          };
        }
      };

      await referralController.getRedeemStatus(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'Invalid User ID');
    });
  });
});
