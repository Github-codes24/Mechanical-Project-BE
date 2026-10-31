const { describe, it } = require('node:test');
const assert = require('node:assert');

const aboutUsController = require('../../controllers/common/aboutUs.controller');
const bannerController = require('../../controllers/common/banner.controller');
const notificationController = require('../../controllers/common/notification.controller');
const privacyPolicyController = require('../../controllers/common/privacyAndPolicy.controller');
const termsAndConditionsController = require('../../controllers/common/termsAndConditions.controller');
const referAndEarnPolicyController = require('../../controllers/common/referAndEarnPolicy.controller');
const productController = require('../../controllers/common/product.controller');

describe('Common Controllers - Unit Tests', () => {
  describe('aboutUs.controller exports', () => {
    it('should export getAboutUs and editAboutUs', () => {
      assert.strictEqual(typeof aboutUsController.getAboutUs, 'function');
      assert.strictEqual(typeof aboutUsController.editAboutUs, 'function');
    });
  });

  describe('banner.controller exports and validation', () => {
    it('should export banner functions', () => {
      assert.strictEqual(typeof bannerController.createBanner, 'function');
      assert.strictEqual(typeof bannerController.updateBanner, 'function');
      assert.strictEqual(typeof bannerController.getAllBanners, 'function');
      assert.strictEqual(typeof bannerController.getBannerById, 'function');
      assert.strictEqual(typeof bannerController.deleteBannerById, 'function');
    });

    it('should return 400 when creating banner without title/image', async () => {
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

      await bannerController.createBanner(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
      assert.strictEqual(jsonResponse.message, 'Title and image are required');
    });
  });

  describe('notification.controller exports and validation', () => {
    it('should export notification functions', () => {
      assert.strictEqual(typeof notificationController.sendNotification, 'function');
      assert.strictEqual(typeof notificationController.getAllNotifications, 'function');
      assert.strictEqual(typeof notificationController.getNotificationById, 'function');
      assert.strictEqual(typeof notificationController.markAsReadNotification, 'function');
    });

    it('should return 400 when sending notification without required fields', async () => {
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

      await notificationController.sendNotification(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
    });
  });

  describe('policy and terms controllers exports', () => {
    it('should export privacy policy functions', () => {
      assert.strictEqual(typeof privacyPolicyController.getPrivacyPolicy, 'function');
      assert.strictEqual(typeof privacyPolicyController.editPrivacyPolicy, 'function');
    });

    it('should export terms and conditions functions', () => {
      assert.strictEqual(typeof termsAndConditionsController.getTermsAndConditions, 'function');
      assert.strictEqual(typeof termsAndConditionsController.editTermsAndConditions, 'function');
    });

    it('should export refer and earn policy functions', () => {
      assert.strictEqual(typeof referAndEarnPolicyController.getReferAndEarnPolicy, 'function');
      assert.strictEqual(typeof referAndEarnPolicyController.editReferAndEarnPolicy, 'function');
    });
  });

  describe('product.controller exports and validation', () => {
    it('should export product functions for admin and users', () => {
      assert.strictEqual(typeof productController.addProduct, 'function');
      assert.strictEqual(typeof productController.getAdminProducts, 'function');
      assert.strictEqual(typeof productController.getAdminProductById, 'function');
      assert.strictEqual(typeof productController.updateProduct, 'function');
      assert.strictEqual(typeof productController.deleteProduct, 'function');
      assert.strictEqual(typeof productController.getProducts, 'function');
      assert.strictEqual(typeof productController.getProductById, 'function');
      assert.strictEqual(typeof productController.transferSupplierProductToCustomer, 'function');
    });

    it('should return 400 when adding product without required fields', async () => {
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

      await productController.addProduct(req, res);
      assert.strictEqual(statusCode, 400);
      assert.strictEqual(jsonResponse.success, false);
    });
  });
});
