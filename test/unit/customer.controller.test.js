const { describe, it } = require('node:test');
const assert = require('node:assert');

const customerController = require('../../controllers/customer/customer.controller');
const cartController = require('../../controllers/customer/cart.controller');
const productReviewController = require('../../controllers/customer/productReview.controller');
const referralController = require('../../controllers/customer/referral.controller');

const User = require('../../models/userModel');
const Order = require('../../models/orderModel');
const SalesOrder = require('../../models/salesOrderModel');
const dummyOrder = require('../../models/dummyOrder');
const Payment = require('../../models/paymentModel');
const productReviewModel = require('../../models/productReviewModel');
const Cart = require('../../models/cartModel');
const KYC = require('../../models/kycModel');
const Referral = require('../../models/referralModel');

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

    describe('deleteUser validation and fresh customer check', () => {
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
              }
            };
          },
          getData: () => ({ statusCode, jsonResponse })
        };
      };

      it('should return 400 when deleteUser is called with invalid ObjectId', async () => {
        const req = { params: { userId: 'invalid-id-123' } };
        const res = mockRes();
        await customerController.deleteUser(req, res);
        const { statusCode, jsonResponse } = res.getData();

        assert.strictEqual(statusCode, 400);
        assert.strictEqual(jsonResponse.success, false);
        assert.strictEqual(jsonResponse.message, 'Invalid customer ID format');
      });

      it('should return 404 when user does not exist', async () => {
        const origFindById = User.findById;
        try {
          User.findById = async () => null;

          const req = { params: { userId: '507f1f77bcf86cd799439011' } };
          const res = mockRes();
          await customerController.deleteUser(req, res);
          const { statusCode, jsonResponse } = res.getData();

          assert.strictEqual(statusCode, 404);
          assert.strictEqual(jsonResponse.success, false);
          assert.strictEqual(jsonResponse.message, 'Customer not found');
        } finally {
          User.findById = origFindById;
        }
      });

      it('should return 400 when user has pending outstanding balance', async () => {
        const origFindById = User.findById;
        try {
          User.findById = async () => ({
            _id: '507f1f77bcf86cd799439011',
            totalWithTaxOrdersPendingAmount: 250,
            totalWithoutTaxOrdersPendingAmount: 0,
            phone: '9876543210'
          });

          const req = { params: { userId: '507f1f77bcf86cd799439011' } };
          const res = mockRes();
          await customerController.deleteUser(req, res);
          const { statusCode, jsonResponse } = res.getData();

          assert.strictEqual(statusCode, 400);
          assert.strictEqual(jsonResponse.success, false);
          assert.ok(jsonResponse.message.includes('outstanding balance'));
        } finally {
          User.findById = origFindById;
        }
      });

      it('should return 400 when user has customer app orders', async () => {
        const origFindById = User.findById;
        const origOrderCount = Order.countDocuments;
        try {
          User.findById = async () => ({
            _id: '507f1f77bcf86cd799439011',
            totalWithTaxOrdersPendingAmount: 0,
            totalWithoutTaxOrdersPendingAmount: 0,
            phone: '9876543210'
          });
          Order.countDocuments = async () => 2;

          const req = { params: { userId: '507f1f77bcf86cd799439011' } };
          const res = mockRes();
          await customerController.deleteUser(req, res);
          const { statusCode, jsonResponse } = res.getData();

          assert.strictEqual(statusCode, 400);
          assert.strictEqual(jsonResponse.success, false);
          assert.ok(jsonResponse.message.includes('existing order(s)'));
        } finally {
          User.findById = origFindById;
          Order.countDocuments = origOrderCount;
        }
      });

      it('should return 400 when user has sales orders', async () => {
        const origFindById = User.findById;
        const origOrderCount = Order.countDocuments;
        const origSalesOrderCount = SalesOrder.countDocuments;
        try {
          User.findById = async () => ({
            _id: '507f1f77bcf86cd799439011',
            totalWithTaxOrdersPendingAmount: 0,
            totalWithoutTaxOrdersPendingAmount: 0,
            phone: '9876543210'
          });
          Order.countDocuments = async () => 0;
          SalesOrder.countDocuments = async () => 1;

          const req = { params: { userId: '507f1f77bcf86cd799439011' } };
          const res = mockRes();
          await customerController.deleteUser(req, res);
          const { statusCode, jsonResponse } = res.getData();

          assert.strictEqual(statusCode, 400);
          assert.strictEqual(jsonResponse.success, false);
          assert.ok(jsonResponse.message.includes('sales order(s)'));
        } finally {
          User.findById = origFindById;
          Order.countDocuments = origOrderCount;
          SalesOrder.countDocuments = origSalesOrderCount;
        }
      });

      it('should return 400 when user has dummy/pending orders', async () => {
        const origFindById = User.findById;
        const origOrderCount = Order.countDocuments;
        const origSalesOrderCount = SalesOrder.countDocuments;
        const origDummyOrderCount = dummyOrder.countDocuments;
        try {
          User.findById = async () => ({
            _id: '507f1f77bcf86cd799439011',
            totalWithTaxOrdersPendingAmount: 0,
            totalWithoutTaxOrdersPendingAmount: 0,
            phone: '9876543210'
          });
          Order.countDocuments = async () => 0;
          SalesOrder.countDocuments = async () => 0;
          dummyOrder.countDocuments = async () => 1;

          const req = { params: { userId: '507f1f77bcf86cd799439011' } };
          const res = mockRes();
          await customerController.deleteUser(req, res);
          const { statusCode, jsonResponse } = res.getData();

          assert.strictEqual(statusCode, 400);
          assert.strictEqual(jsonResponse.success, false);
          assert.ok(jsonResponse.message.includes('pending/unconfirmed order(s)'));
        } finally {
          User.findById = origFindById;
          Order.countDocuments = origOrderCount;
          SalesOrder.countDocuments = origSalesOrderCount;
          dummyOrder.countDocuments = origDummyOrderCount;
        }
      });

      it('should return 400 when user has payment records', async () => {
        const origFindById = User.findById;
        const origOrderCount = Order.countDocuments;
        const origSalesOrderCount = SalesOrder.countDocuments;
        const origDummyOrderCount = dummyOrder.countDocuments;
        const origPaymentCount = Payment.countDocuments;
        try {
          User.findById = async () => ({
            _id: '507f1f77bcf86cd799439011',
            totalWithTaxOrdersPendingAmount: 0,
            totalWithoutTaxOrdersPendingAmount: 0,
            phone: '9876543210'
          });
          Order.countDocuments = async () => 0;
          SalesOrder.countDocuments = async () => 0;
          dummyOrder.countDocuments = async () => 0;
          Payment.countDocuments = async () => 3;

          const req = { params: { userId: '507f1f77bcf86cd799439011' } };
          const res = mockRes();
          await customerController.deleteUser(req, res);
          const { statusCode, jsonResponse } = res.getData();

          assert.strictEqual(statusCode, 400);
          assert.strictEqual(jsonResponse.success, false);
          assert.ok(jsonResponse.message.includes('payment transaction(s)'));
        } finally {
          User.findById = origFindById;
          Order.countDocuments = origOrderCount;
          SalesOrder.countDocuments = origSalesOrderCount;
          dummyOrder.countDocuments = origDummyOrderCount;
          Payment.countDocuments = origPaymentCount;
        }
      });

      it('should return 400 when user has product reviews', async () => {
        const origFindById = User.findById;
        const origOrderCount = Order.countDocuments;
        const origSalesOrderCount = SalesOrder.countDocuments;
        const origDummyOrderCount = dummyOrder.countDocuments;
        const origPaymentCount = Payment.countDocuments;
        const origReviewCount = productReviewModel.countDocuments;
        try {
          User.findById = async () => ({
            _id: '507f1f77bcf86cd799439011',
            totalWithTaxOrdersPendingAmount: 0,
            totalWithoutTaxOrdersPendingAmount: 0,
            phone: '9876543210'
          });
          Order.countDocuments = async () => 0;
          SalesOrder.countDocuments = async () => 0;
          dummyOrder.countDocuments = async () => 0;
          Payment.countDocuments = async () => 0;
          productReviewModel.countDocuments = async () => 1;

          const req = { params: { userId: '507f1f77bcf86cd799439011' } };
          const res = mockRes();
          await customerController.deleteUser(req, res);
          const { statusCode, jsonResponse } = res.getData();

          assert.strictEqual(statusCode, 400);
          assert.strictEqual(jsonResponse.success, false);
          assert.ok(jsonResponse.message.includes('product review(s)'));
        } finally {
          User.findById = origFindById;
          Order.countDocuments = origOrderCount;
          SalesOrder.countDocuments = origSalesOrderCount;
          dummyOrder.countDocuments = origDummyOrderCount;
          Payment.countDocuments = origPaymentCount;
          productReviewModel.countDocuments = origReviewCount;
        }
      });

      it('should successfully delete fresh customer when all checks pass', async () => {
        const origFindById = User.findById;
        const origFindByIdAndDelete = User.findByIdAndDelete;
        const origOrderCount = Order.countDocuments;
        const origSalesOrderCount = SalesOrder.countDocuments;
        const origDummyOrderCount = dummyOrder.countDocuments;
        const origPaymentCount = Payment.countDocuments;
        const origReviewCount = productReviewModel.countDocuments;
        const origCartDelete = Cart.deleteOne;
        const origKycDelete = KYC.findOneAndDelete;
        const origReferralDelete = Referral.findOneAndDelete;

        let userDeleted = false;

        try {
          User.findById = async () => ({
            _id: '507f1f77bcf86cd799439011',
            totalWithTaxOrdersPendingAmount: 0,
            totalWithoutTaxOrdersPendingAmount: 0,
            phone: '9876543210'
          });
          User.findByIdAndDelete = async () => {
            userDeleted = true;
            return { _id: '507f1f77bcf86cd799439011' };
          };
          Order.countDocuments = async () => 0;
          SalesOrder.countDocuments = async () => 0;
          dummyOrder.countDocuments = async () => 0;
          Payment.countDocuments = async () => 0;
          productReviewModel.countDocuments = async () => 0;
          Cart.deleteOne = async () => ({ deletedCount: 1 });
          KYC.findOneAndDelete = async () => ({ _id: 'kyc-id' });
          Referral.findOneAndDelete = async () => null;

          const req = { params: { userId: '507f1f77bcf86cd799439011' } };
          const res = mockRes();
          await customerController.deleteUser(req, res);
          const { statusCode, jsonResponse } = res.getData();

          assert.strictEqual(statusCode, 200);
          assert.strictEqual(jsonResponse.success, true);
          assert.strictEqual(jsonResponse.message, 'Customer deleted successfully');
          assert.strictEqual(userDeleted, true);
          assert.strictEqual(jsonResponse.data.deletedCartCount, 1);
          assert.strictEqual(jsonResponse.data.deletedKYCCount, 1);
          assert.strictEqual(jsonResponse.data.deletedReferralCount, 0);
        } finally {
          User.findById = origFindById;
          User.findByIdAndDelete = origFindByIdAndDelete;
          Order.countDocuments = origOrderCount;
          SalesOrder.countDocuments = origSalesOrderCount;
          dummyOrder.countDocuments = origDummyOrderCount;
          Payment.countDocuments = origPaymentCount;
          productReviewModel.countDocuments = origReviewCount;
          Cart.deleteOne = origCartDelete;
          KYC.findOneAndDelete = origKycDelete;
          Referral.findOneAndDelete = origReferralDelete;
        }
      });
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

    it('should return 400 when addProduct is called for an out-of-stock product', async () => {
      const Product = require('../../models/productModel');
      const origUserFindById = User.findById;
      const origProductFindById = Product.findById;
      try {
        User.findById = async () => ({ _id: '507f1f77bcf86cd799439011', customerType: 'Retailer' });
        Product.findById = async () => ({ _id: '507f1f77bcf86cd799439022', name: 'Spark Plug', isVisible: true, stock: 0 });

        let statusCode = 0;
        let jsonResponse = null;
        const req = {
          body: {
            userId: '507f1f77bcf86cd799439011',
            productId: '507f1f77bcf86cd799439022',
            quantity: 2,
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

        await cartController.addProduct(req, res);
        assert.strictEqual(statusCode, 400);
        assert.strictEqual(jsonResponse.success, false);
        assert.ok(jsonResponse.message.includes('out of stock'));
      } finally {
        User.findById = origUserFindById;
        Product.findById = origProductFindById;
      }
    });

    it('getCart should flag out-of-stock, insufficient-stock, and unlisted items and exclude them from totalPrice', async () => {
      const origUserFindById = User.findById;
      const origCartAggregate = Cart.aggregate;
      try {
        User.findById = async () => ({ _id: '507f1f77bcf86cd799439011', customerType: 'Retailer' });
        Cart.aggregate = async () => [
          {
            _id: '507f1f77bcf86cd799439099',
            userId: '507f1f77bcf86cd799439011',
            totalItems: 3,
            productDetails: [
              {
                _id: '507f1f77bcf86cd799439031',
                name: 'Available Plug',
                price: 100,
                tax: 0,
                discount: 0,
                retailerTaxInvoiceAmount: 100,
                stock: 10,
                isVisible: true,
                quantity: 2,
              },
              {
                _id: '507f1f77bcf86cd799439032',
                name: 'OutOfStock Oil',
                price: 200,
                tax: 0,
                discount: 0,
                retailerTaxInvoiceAmount: 200,
                stock: 0,
                isVisible: true,
                quantity: 1,
              },
              {
                _id: '507f1f77bcf86cd799439033',
                name: 'Unlisted Filter',
                price: 300,
                tax: 0,
                discount: 0,
                retailerTaxInvoiceAmount: 300,
                stock: 5,
                isVisible: false,
                quantity: 1,
              },
            ],
          },
        ];

        let statusCode = 0;
        let jsonResponse = null;
        const req = { params: { userId: '507f1f77bcf86cd799439011' }, query: {} };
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

        await cartController.getCart(req, res);
        assert.strictEqual(statusCode, 200);
        assert.strictEqual(jsonResponse.success, true);
        const cartObj = jsonResponse.cart[0];
        assert.strictEqual(cartObj.numericTotalPrice, 200);
        assert.strictEqual(cartObj.hasUnavailableItems, true);
        assert.strictEqual(cartObj.unavailableCount, 2);
        assert.strictEqual(cartObj.availableCount, 1);
        assert.strictEqual(cartObj.canCheckout, false);

        assert.strictEqual(cartObj.productDetails[0].isAvailable, true);
        assert.strictEqual(cartObj.productDetails[0].unavailableReason, null);
        assert.strictEqual(cartObj.productDetails[1].isOutOfStock, true);
        assert.strictEqual(cartObj.productDetails[1].unavailableReason, 'OUT_OF_STOCK');
        assert.strictEqual(cartObj.productDetails[2].isVisible, false);
        assert.strictEqual(cartObj.productDetails[2].unavailableReason, 'UNLISTED');
      } finally {
        User.findById = origUserFindById;
        Cart.aggregate = origCartAggregate;
      }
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

  describe('submitKYC optional fields matching adminAddUser', () => {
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

    it('should return 400 when shopPhoto is missing on first KYC submission', async () => {
      const origFindById = User.findById;
      const origKycFindOne = KYC.findOne;
      try {
        User.findById = async () => ({ _id: '507f1f77bcf86cd799439011' });
        KYC.findOne = async () => null;

        const req = {
          body: { userId: '507f1f77bcf86cd799439011' },
          files: {},
        };
        const res = mockRes();
        await customerController.submitKYC(req, res);
        const { statusCode, jsonResponse } = res.getData();

        assert.strictEqual(statusCode, 400);
        assert.strictEqual(jsonResponse.success, false);
        assert.strictEqual(jsonResponse.message, 'Shop Photo is mandatory for KYC');
      } finally {
        User.findById = origFindById;
        KYC.findOne = origKycFindOne;
      }
    });

    it('should return 400 when optional aadhaarNumber is provided with invalid format', async () => {
      const origFindById = User.findById;
      try {
        User.findById = async () => ({ _id: '507f1f77bcf86cd799439011' });

        const req = {
          body: { userId: '507f1f77bcf86cd799439011', aadhaarNumber: '12345' },
          files: { shopPhoto: [{ path: 'https://cdn.example.com/shop.jpg' }] },
        };
        const res = mockRes();
        await customerController.submitKYC(req, res);
        const { statusCode, jsonResponse } = res.getData();

        assert.strictEqual(statusCode, 400);
        assert.strictEqual(jsonResponse.success, false);
        assert.strictEqual(jsonResponse.message, 'Aadhaar number must be exactly 12 digits');
      } finally {
        User.findById = origFindById;
      }
    });

    it('should succeed (201) with only shopPhoto when aadhaarNumber, aadhaarFront, aadhaarBack, and location are omitted', async () => {
      const origFindById = User.findById;
      const origFindByIdAndUpdate = User.findByIdAndUpdate;
      const origKycFindOne = KYC.findOne;
      const origKycSave = KYC.prototype.save;
      try {
        User.findById = async () => ({ _id: '507f1f77bcf86cd799439011' });
        User.findByIdAndUpdate = async () => ({ _id: '507f1f77bcf86cd799439011', isKycSubmitted: true });
        KYC.findOne = async () => null;
        KYC.prototype.save = async function () {
          return this;
        };

        const req = {
          body: {},
          customer: { _id: '507f1f77bcf86cd799439011' },
          files: { shopPhoto: [{ path: 'https://cdn.example.com/shop.jpg' }] },
        };
        const res = mockRes();
        await customerController.submitKYC(req, res);
        const { statusCode, jsonResponse } = res.getData();

        assert.strictEqual(statusCode, 201);
        assert.strictEqual(jsonResponse.success, true);
        assert.strictEqual(jsonResponse.status, 'pending');
        assert.strictEqual(jsonResponse.kyc.shopPhoto, 'https://cdn.example.com/shop.jpg');
        assert.strictEqual(jsonResponse.kyc.aadhaarNumber, null);
        assert.strictEqual(jsonResponse.kyc.aadhaarFront, null);
        assert.strictEqual(jsonResponse.kyc.aadhaarBack, null);
        assert.strictEqual(jsonResponse.kyc.location, null);
      } finally {
        User.findById = origFindById;
        User.findByIdAndUpdate = origFindByIdAndUpdate;
        KYC.findOne = origKycFindOne;
        KYC.prototype.save = origKycSave;
      }
    });

    it('should return 400 when KYC is already approved', async () => {
      const origFindById = User.findById;
      const origKycFindOne = KYC.findOne;
      try {
        User.findById = async () => ({ _id: '507f1f77bcf86cd799439011' });
        KYC.findOne = async () => ({ status: 'approved' });

        const req = {
          body: { userId: '507f1f77bcf86cd799439011' },
          files: { shopPhoto: [{ path: 'https://cdn.example.com/shop.jpg' }] },
        };
        const res = mockRes();
        await customerController.submitKYC(req, res);
        const { statusCode, jsonResponse } = res.getData();

        assert.strictEqual(statusCode, 400);
        assert.strictEqual(jsonResponse.success, false);
        assert.strictEqual(jsonResponse.message, 'KYC already approved for this user');
      } finally {
        User.findById = origFindById;
        KYC.findOne = origKycFindOne;
      }
    });
  });

  describe('Duplicate customer prevention (case-insensitive userId & E11000)', () => {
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

    it('registerUser should reject case-variant duplicate userId (e.g. "Swayam" when "swayam" exists)', async () => {
      const origFindOne = User.findOne;
      let capturedQuery = null;
      try {
        User.findOne = async (query) => {
          capturedQuery = query;
          if (query?.userId?.$regex && query.userId.$regex.test('swayam')) {
            return { _id: '507f1f77bcf86cd799439011', userId: 'swayam' };
          }
          return null;
        };

        const req = { body: { userId: 'Swayam', mpin: '1234' } };
        const res = mockRes();
        await customerController.registerUser(req, res);
        const { statusCode, jsonResponse } = res.getData();

        assert.ok(capturedQuery?.userId?.$regex instanceof RegExp, 'Expected case-insensitive regex query');
        assert.strictEqual(statusCode, 400);
        assert.strictEqual(jsonResponse.success, false);
        assert.strictEqual(jsonResponse.message, 'UserId already exists');
      } finally {
        User.findOne = origFindOne;
      }
    });

    it('registerUser should return 400 instead of 500 on concurrent E11000 duplicate key error', async () => {
      const origFindOne = User.findOne;
      const origSave = User.prototype.save;
      try {
        User.findOne = async () => null;
        User.prototype.save = async function () {
          const err = new Error('E11000 duplicate key error');
          err.code = 11000;
          throw err;
        };

        const req = { body: { userId: 'swayam1234', mpin: '1234' } };
        const res = mockRes();
        await customerController.registerUser(req, res);
        const { statusCode, jsonResponse } = res.getData();

        assert.strictEqual(statusCode, 400);
        assert.strictEqual(jsonResponse.success, false);
        assert.strictEqual(jsonResponse.message, 'UserId already exists');
      } finally {
        User.findOne = origFindOne;
        User.prototype.save = origSave;
      }
    });

    it('adminAddUser should reject case-variant duplicate userId (e.g. "SWAYAM")', async () => {
      const origFindOne = User.findOne;
      let capturedQuery = null;
      try {
        User.findOne = async (query) => {
          capturedQuery = query;
          if (query?.userId?.$regex && query.userId.$regex.test('swayam')) {
            return { _id: '507f1f77bcf86cd799439011', userId: 'swayam' };
          }
          return null;
        };

        const req = {
          body: {
            fullName: 'Swayam Traders',
            userId: 'SWAYAM',
            mpin: '1234',
            customerType: 'Retailer',
            address: 'Main Road',
            city: 'Nagpur',
          },
          files: {
            shopPhoto: [{ path: 'https://cdn.example.com/shop.jpg' }],
          },
        };
        const res = mockRes();
        await customerController.adminAddUser(req, res);
        const { statusCode, jsonResponse } = res.getData();

        assert.ok(capturedQuery?.userId?.$regex instanceof RegExp, 'Expected case-insensitive regex query');
        assert.strictEqual(statusCode, 400);
        assert.strictEqual(jsonResponse.success, false);
        assert.strictEqual(jsonResponse.message, 'UserId already exists');
      } finally {
        User.findOne = origFindOne;
      }
    });
  });
});
