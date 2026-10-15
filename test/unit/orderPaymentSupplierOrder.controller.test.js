const { describe, it } = require('node:test');
const assert = require('node:assert');

const orderController = require('../../controllers/common/order.controller');
const paymentController = require('../../controllers/customer/payment.controller');
const supplierOrderController = require('../../controllers/admin/supplierOrder.controller');

describe('Order, Payment & SupplierOrder Controllers - Unit Tests', () => {
  describe('order.controller exports and validation', () => {
    it('should export order and payment functions', () => {
      assert.strictEqual(typeof orderController.createOrder, 'function');
      assert.strictEqual(typeof orderController.orderHistory, 'function');
      assert.strictEqual(typeof orderController.confirmOrder, 'function');
      assert.strictEqual(typeof orderController.addOrder, 'function');
      assert.strictEqual(typeof orderController.editOrder, 'function');
      assert.strictEqual(typeof orderController.getAllOrders, 'function');
      assert.strictEqual(typeof orderController.orderSummary, 'function');
      assert.strictEqual(typeof orderController.invoice, 'function');
      assert.strictEqual(typeof orderController.paymentSlip, 'function');
      assert.strictEqual(typeof orderController.paymentHistory, 'function');
      assert.strictEqual(typeof orderController.paymentSummary, 'function');
    });

    it('should return 400 when paymentHistory is called with invalid userId', async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = { params: { userId: 'invalid-id' }, query: {} };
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

      await orderController.paymentHistory(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'Invalid userId');
    });

    it('should return 400 when paymentSummary is called with invalid userId', async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = { params: { userId: 'invalid-id' }, query: {} };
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

      await orderController.paymentSummary(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'Valid userId is required');
    });

    it('should return 400 when createOrder is missing userId', async () => {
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

      await orderController.createOrder(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'userId is required');
    });

    it('should return 400 when createOrder has empty products array', async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = { body: { userId: '507f1f77bcf86cd799439011', products: [] } };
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

      await orderController.createOrder(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'products is required and should be a non-empty array');
    });
  });

  describe('payment.controller exports and validation', () => {
    it('should export payment functions', () => {
      assert.strictEqual(typeof paymentController.getAllPendingPayments, 'function');
    });
  });

  describe('supplierOrder.controller exports and validation', () => {
    it('should export supplier order functions', () => {
      assert.strictEqual(typeof supplierOrderController.createOrder, 'function');
      assert.strictEqual(typeof supplierOrderController.getAllOrders, 'function');
      assert.strictEqual(typeof supplierOrderController.getOrderById, 'function');
      assert.strictEqual(typeof supplierOrderController.updateOrderById, 'function');
      assert.strictEqual(typeof supplierOrderController.deleteOrderById, 'function');
      assert.strictEqual(typeof supplierOrderController.supplierOrderSummary, 'function');
    });

    it('should return 400 when creating supplier order without supplierId or supplierName', async () => {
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

      await supplierOrderController.createOrder(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'Supplier ID and Name are required');
    });
  });
});
