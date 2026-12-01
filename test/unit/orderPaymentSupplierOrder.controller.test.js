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
      assert.strictEqual(typeof orderController.downloadCustomerStatementPdf, 'function');
      assert.strictEqual(typeof orderController.getAllPaymentSlips, 'function');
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

  describe('Customer Statement PDF Service', () => {
    it('should generate a valid PDF buffer for statement data', async () => {
      const { buildCustomerStatementPdf } = require('../../services/customerStatementPdfService');
      const mockStatementData = {
        companyConfig: { companyName: 'MAHARASHTRA AUTO SALES CORPORATION' },
        customer: { fullName: 'Test Customer', phone: '9876543210' },
        summary: { totalOrderAmount: 41770, totalPaidAmount: 5000, totalOutstandingBalance: 36770 },
        ledger: [
          {
            srNo: 1,
            date: '24 Jul 2025',
            productName: 'Hardware Order',
            orderId: 'ORD-101',
            invoiceNo: 'INV-101',
            entryType: 'DEBIT',
            orderTotalAmount: 34650,
            paymentAmount: 0,
            balanceRemaining: 34650,
            paymentMode: 'Cash',
          },
          {
            srNo: 2,
            date: '07 Aug 2025',
            productName: 'Payment (Online)',
            orderId: '-',
            invoiceNo: '-',
            entryType: 'CREDIT',
            orderTotalAmount: 0,
            paymentAmount: 5000,
            balanceRemaining: 29650,
            paymentMode: 'Online',
          },
        ],
        filters: { taxType: 'all' },
      };

      const pdfBuffer = await buildCustomerStatementPdf(mockStatementData);
      assert.ok(Buffer.isBuffer(pdfBuffer));
      assert.ok(pdfBuffer.length > 500);
      assert.strictEqual(pdfBuffer.slice(0, 4).toString(), '%PDF');
    });

    it('should return 400 when downloadCustomerStatementPdf is called without userId', async () => {
      let statusCode = 0;
      let jsonResponse = null;

      const req = { params: {}, query: {} };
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

      await orderController.downloadCustomerStatementPdf(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'Valid userId is required');
    });
  });

  describe('Payment Summary & History newest-first sorting + Order stock guards', () => {
    it('paymentSummary should return newest entries first by default and with sort=newest, and oldest first with sort=asc/oldest', async () => {
      const User = require('../../models/userModel');
      const Payment = require('../../models/paymentModel');
      const Order = require('../../models/orderModel');

      const origUserFindById = User.findById;
      const origPaymentFind = Payment.find;
      const origOrderFind = Order.find;

      const userId = '507f1f77bcf86cd799439011';
      User.findById = async () => ({
        _id: userId,
        fullName: 'Sort Test User',
        phone: '9876543210',
        totalWithTaxOrdersPendingAmount: 0,
        totalWithoutTaxOrdersPendingAmount: 700,
      });

      const mockPayments = [
        {
          _id: '68adb29ac5418b2ab1e37501',
          ordersPendingAmount: 1000,
          paymentAmount: 0,
          taxType: 'withoutTax',
          date: new Date('2026-10-01T00:00:00.000Z'),
          createdAt: new Date('2026-10-01T10:00:00.000Z'),
        },
        {
          _id: '68adb29ac5418b2ab1e37502',
          ordersPendingAmount: 0,
          paymentAmount: 300,
          taxType: 'withoutTax',
          paymentMode: 'Online',
          date: new Date('2026-11-15T00:00:00.000Z'),
          createdAt: new Date('2026-11-15T12:00:00.000Z'),
        },
      ];

      Payment.find = () => ({ lean: async () => mockPayments.map((p) => ({ ...p })) });
      Order.find = () => ({ select: () => ({ lean: async () => [] }) });

      const makeRes = () => {
        const out = { status: 0, body: null };
        return {
          out,
          res: {
            status: (code) => {
              out.status = code;
              return {
                json: (data) => {
                  out.body = data;
                  return data;
                },
              };
            },
          },
        };
      };

      try {
        // Default (no sort query param) -> newest first
        const def = makeRes();
        await orderController.paymentSummary({ params: { userId }, query: {} }, def.res);
        assert.strictEqual(def.out.status, 200);
        assert.strictEqual(def.out.body.ledger.length, 2);
        assert.strictEqual(String(def.out.body.ledger[0]._id), '68adb29ac5418b2ab1e37502');
        assert.strictEqual(def.out.body.ledger[0].balanceRemaining, 700);
        assert.strictEqual(def.out.body.ledger[1].balanceRemaining, 1000);

        // Explicit sort=newest -> newest first
        const newest = makeRes();
        await orderController.paymentSummary({ params: { userId }, query: { sort: 'newest' } }, newest.res);
        assert.strictEqual(String(newest.out.body.ledger[0]._id), '68adb29ac5418b2ab1e37502');

        // Explicit sort=oldest -> oldest first
        const oldest = makeRes();
        await orderController.paymentSummary({ params: { userId }, query: { sort: 'oldest' } }, oldest.res);
        assert.strictEqual(String(oldest.out.body.ledger[0]._id), '68adb29ac5418b2ab1e37501');

        // paymentHistory with sort=newest -> newest first
        const hist = makeRes();
        await orderController.paymentHistory({ params: { userId }, query: { sort: 'newest', type: 'all' } }, hist.res);
        assert.strictEqual(hist.out.status, 200);
        assert.strictEqual(String(hist.out.body.payments[0]._id), '68adb29ac5418b2ab1e37502');
      } finally {
        User.findById = origUserFindById;
        Payment.find = origPaymentFind;
        Order.find = origOrderFind;
      }
    });

    it('addOrder should block out-of-stock (0 stock) and cumulative excess quantity orders', async () => {
      const User = require('../../models/userModel');
      const Product = require('../../models/productModel');

      const origUserFindById = User.findById;
      const origProductFindById = Product.findById;

      const userId = '507f1f77bcf86cd799439011';
      const zeroStockProdId = '507f1f77bcf86cd799439021';
      const limitedStockProdId = '507f1f77bcf86cd799439022';

      User.findById = async () => ({
        _id: userId,
        fullName: 'Order User',
        phone: '9876543210',
        address: 'Nagpur',
      });

      Product.findById = async (id) => {
        if (String(id) === zeroStockProdId) {
          return { _id: zeroStockProdId, name: 'Zero Stock Plug', stock: 0, isVisible: true };
        }
        if (String(id) === limitedStockProdId) {
          return { _id: limitedStockProdId, name: 'Limited Filter', stock: 5, isVisible: true };
        }
        return null;
      };

      const callAddOrder = async (products) => {
        let statusCode = 0;
        let jsonResponse = null;
        const req = {
          body: {
            userId,
            totalAmount: 100,
            paidAmount: 0,
            products,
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
        await orderController.addOrder(req, res);
        return { statusCode, jsonResponse };
      };

      try {
        const resZero = await callAddOrder([
          { productId: zeroStockProdId, quantity: 1, withoutTax: false, amount: 100, productsTotalAmount: 100 },
        ]);
        assert.strictEqual(resZero.statusCode, 400);
        assert.strictEqual(resZero.jsonResponse.success, false);
        assert.match(resZero.jsonResponse.message, /out of stock/i);

        const resCumulative = await callAddOrder([
          { productId: limitedStockProdId, quantity: 3, withoutTax: false, amount: 50, productsTotalAmount: 150 },
          { productId: limitedStockProdId, quantity: 3, withoutTax: false, amount: 50, productsTotalAmount: 150 },
        ]);
        assert.strictEqual(resCumulative.statusCode, 400);
        assert.strictEqual(resCumulative.jsonResponse.success, false);
        assert.match(resCumulative.jsonResponse.message, /Insufficient stock/i);
      } finally {
        User.findById = origUserFindById;
        Product.findById = origProductFindById;
      }
    });

    it('orderHistory should format amounts with 2 decimals and commas (e.g. 5,000.00) with numeric* backups', async () => {
      const User = require('../../models/userModel');
      const Order = require('../../models/orderModel');
      const DummyOrder = require('../../models/dummyOrder');

      const origUserFindById = User.findById;
      const origOrderFind = Order.find;
      const origDummyFind = DummyOrder.find;

      const userId = '507f1f77bcf86cd799439011';
      User.findById = async () => ({ _id: userId, fullName: 'Order History User' });
      DummyOrder.find = () => ({ sort: async () => [] });
      Order.find = () => ({
        sort: async () => [
          {
            _id: '507f1f77bcf86cd799439099',
            orderId: 'ORD-5000',
            totalAmount: 5000,
            paidAmount: 1500.5,
            pendingAmount: 3499.5,
            status: 'Pending',
            taxType: 'withTax',
            paymentMode: 'Online',
            createdAt: new Date('2026-11-30T10:00:00.000Z'),
            products: [{ productId: '507f1f77bcf86cd799439088', name: 'Spark Plug', amount: 56.8 }],
          },
        ],
      });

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

      try {
        await orderController.orderHistory({ params: { userId }, query: {} }, res);
        assert.strictEqual(statusCode, 200);
        assert.strictEqual(jsonResponse.success, true);
        const ord = jsonResponse.orders[0];
        assert.strictEqual(ord.totalAmount, '5000.00');
        assert.strictEqual(ord.formattedTotalAmount, '5,000.00');
        assert.strictEqual(ord.displayTotalAmount, '5,000.00');
        assert.strictEqual(ord.numericTotalAmount, 5000);
        assert.strictEqual(ord.paidAmount, '1500.50');
        assert.strictEqual(ord.formattedPaidAmount, '1,500.50');
        assert.strictEqual(ord.pendingAmount, '3499.50');
        assert.strictEqual(ord.formattedPendingAmount, '3,499.50');
        assert.strictEqual(ord.productsName[0].amount, '56.80');
        assert.strictEqual(ord.productsName[0].formattedAmount, '56.80');
        assert.strictEqual(ord.productsName[0].price, '56.80');
        assert.strictEqual(ord.productsName[0].numericAmount, 56.8);
      } finally {
        User.findById = origUserFindById;
        Order.find = origOrderFind;
        DummyOrder.find = origDummyFind;
      }
    });
  });
});
