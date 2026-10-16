const { describe, it } = require('node:test');
const assert = require('node:assert');

const adminController = require('../../controllers/admin/admin.controller');
const adminNotfnController = require('../../controllers/admin/adminNotification.controller');
const customerCategoryController = require('../../controllers/admin/customerCategory.controller');
const supplierCategoryController = require('../../controllers/admin/supplierCategory.controller');
const supplierController = require('../../controllers/admin/supplier.controller');
const referralPointsController = require('../../controllers/admin/referralPoints.controller');

describe('Admin Controllers - Unit Tests', () => {
  describe('admin.controller exports and validation', () => {
    it('should export all expected admin functions', () => {
      assert.strictEqual(typeof adminController.register, 'function');
      assert.strictEqual(typeof adminController.login, 'function');
      assert.strictEqual(typeof adminController.getAdminById, 'function');
      assert.strictEqual(typeof adminController.updateAdmin, 'function');
      assert.strictEqual(typeof adminController.sendOtp, 'function');
      assert.strictEqual(typeof adminController.verifyResetOtp, 'function');
      assert.strictEqual(typeof adminController.resetPassword, 'function');
    });

    it('should return 400 when register is called with missing fields', async () => {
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

      await adminController.register(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'All fields are required');
    });

    it('should return 400 when login fails due to invalid credentials', async () => {
      const Admin = require('../../models/adminModel');
      const origFindOne = Admin.findOne;
      Admin.findOne = async () => null;

      try {
        let statusCode = 0;
        let jsonResponse = null;

        const req = { body: { email: 'invalid@example.com', password: 'wrong' } };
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

        await adminController.login(req, res);
        assert.strictEqual(statusCode, 400);
        assert.strictEqual(jsonResponse.success, false);
        assert.strictEqual(jsonResponse.message, 'Invalid email or password');
      } finally {
        Admin.findOne = origFindOne;
      }
    });
  });

  describe('adminNotification.controller exports and validation', () => {
    it('should export notification functions', () => {
      assert.strictEqual(typeof adminNotfnController.getAllNotifications, 'function');
      assert.strictEqual(typeof adminNotfnController.markAsReadNotification, 'function');
      assert.strictEqual(typeof adminNotfnController.markAllAsRead, 'function');
      assert.strictEqual(typeof adminNotfnController.deleteNotification, 'function');
    });

    it('should return 500/error when isRead query parameter is missing', async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = { query: {} };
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

      await adminNotfnController.getAllNotifications(req, res);
      assert.strictEqual(statusCode, 500);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'Query required!');
    });

    it('should validate AdminNotification schema with sales order fields', () => {
      const mongoose = require('mongoose');
      const AdminNotification = require('../../models/adminNotificationModel');
      const testNotif = new AdminNotification({
        orderId: new mongoose.Types.ObjectId(),
        orderModel: 'SalesOrder',
        salesExecutiveId: new mongoose.Types.ObjectId(),
        salesExecutiveName: 'Rahul Sharma',
        products: [
          {
            productId: new mongoose.Types.ObjectId(),
            name: 'Brake Pad',
            quantity: 2,
            price: 1500,
          },
        ],
        totalPrice: 3000,
        totalQuantity: 2,
        dummyOrderId: 'SO-1001',
        customerName: 'Aman Verma',
        customerPhone: '9876543210',
        orderType: 'salesOrder',
      });

      assert.strictEqual(testNotif.orderModel, 'SalesOrder');
      assert.strictEqual(testNotif.orderType, 'salesOrder');
      assert.strictEqual(testNotif.salesExecutiveName, 'Rahul Sharma');
      assert.strictEqual(testNotif.dummyOrderId, 'SO-1001');
    });
  });

  describe('customerCategory.controller exports and validation', () => {
    it('should export category functions', () => {
      assert.strictEqual(typeof customerCategoryController.createCustomerCategory, 'function');
      assert.strictEqual(typeof customerCategoryController.getCustomerCategories, 'function');
      assert.strictEqual(typeof customerCategoryController.getCustomerCategoryById, 'function');
      assert.strictEqual(typeof customerCategoryController.updateCustomerCategory, 'function');
      assert.strictEqual(typeof customerCategoryController.deleteCustomerCategory, 'function');
    });

    it('should return 400 when creating category without name', async () => {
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

      await customerCategoryController.createCustomerCategory(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'Category name is required');
    });
  });

  describe('supplier.controller exports and validation', () => {
    it('should export supplier functions', () => {
      assert.strictEqual(typeof supplierController.createSupplier, 'function');
      assert.strictEqual(typeof supplierController.getAllSuppliers, 'function');
      assert.strictEqual(typeof supplierController.getSupplierById, 'function');
      assert.strictEqual(typeof supplierController.updateSupplier, 'function');
      assert.strictEqual(typeof supplierController.deleteSupplier, 'function');
    });

    it('should return 400 when creating supplier without required fields', async () => {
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

      await supplierController.createSupplier(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'All fields are required');
    });
  });

  describe('referralPoints.controller exports', () => {
    it('should export referral points functions', () => {
      assert.strictEqual(typeof referralPointsController.getReferralPoints, 'function');
      assert.strictEqual(typeof referralPointsController.updateReferralPoints, 'function');
    });
  });
});
