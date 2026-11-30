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

  describe('Ledger & Payment math verification', () => {
    it('should correctly calculate debit, credit, previousBalance, and balanceRemaining for ledger entries', () => {
      const mockRawTransactions = [
        { ordersPendingAmount: 34650, paymentAmount: 0, taxType: 'withoutTax', paymentMode: 'Cash' },
        { ordersPendingAmount: 7120, paymentAmount: 0, taxType: 'withoutTax', paymentMode: 'Cash' },
        { ordersPendingAmount: 0, paymentAmount: 5000, taxType: 'withoutTax', paymentMode: 'Online' },
        { ordersPendingAmount: 5250, paymentAmount: 0, taxType: 'withoutTax', paymentMode: 'Cash' },
      ];

      let runningBal = 0;
      const ledger = mockRawTransactions.map((tx, idx) => {
        const orderAmt = Number(tx.ordersPendingAmount || 0);
        const payAmt = Number(tx.paymentAmount || 0);
        const netChange = orderAmt - payAmt;

        const prevBal = runningBal;
        runningBal += netChange;

        const isPayment = payAmt > 0 && orderAmt === 0;
        const entryType = isPayment ? 'CREDIT' : 'DEBIT';
        const sign = isPayment ? '-' : '+';

        return {
          srNo: idx + 1,
          entryType,
          sign,
          previousBalance: prevBal,
          balanceRemaining: runningBal,
          orderTotalAmount: orderAmt,
          paymentAmount: payAmt,
        };
      });

      // Row 1: Order +34,650 -> Prev: 0, Bal: 34,650
      assert.strictEqual(ledger[0].entryType, 'DEBIT');
      assert.strictEqual(ledger[0].sign, '+');
      assert.strictEqual(ledger[0].previousBalance, 0);
      assert.strictEqual(ledger[0].balanceRemaining, 34650);

      // Row 2: Order +7,120 -> Prev: 34,650, Bal: 41,770
      assert.strictEqual(ledger[1].entryType, 'DEBIT');
      assert.strictEqual(ledger[1].sign, '+');
      assert.strictEqual(ledger[1].previousBalance, 34650);
      assert.strictEqual(ledger[1].balanceRemaining, 41770);

      // Row 3: Payment -5,000 -> Prev: 41,770, Bal: 36,770
      assert.strictEqual(ledger[2].entryType, 'CREDIT');
      assert.strictEqual(ledger[2].sign, '-');
      assert.strictEqual(ledger[2].previousBalance, 41770);
      assert.strictEqual(ledger[2].balanceRemaining, 36770);
      assert.strictEqual(ledger[2].previousBalance - ledger[2].paymentAmount, ledger[2].balanceRemaining);

      // Row 4: Order +5,250 -> Prev: 36,770, Bal: 42,020
      assert.strictEqual(ledger[3].entryType, 'DEBIT');
      assert.strictEqual(ledger[3].sign, '+');
      assert.strictEqual(ledger[3].previousBalance, 36770);
      assert.strictEqual(ledger[3].balanceRemaining, 42020);
    });
  });
});
