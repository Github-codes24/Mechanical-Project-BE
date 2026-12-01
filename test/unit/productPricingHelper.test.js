const { describe, it } = require("node:test");
const assert = require("node:assert");
const {
  calculateFinalAmount,
  getPricingMatrix,
  resolveProductPrice,
  formatIndianCurrency,
  formatTwoDecimalString,
  buildUserProductPriceFields,
} = require("../../utils/productPricingHelper");

describe("Product Pricing Helper Unit Tests", () => {
  describe("calculateFinalAmount", () => {
    it("should calculate correct Tax Invoice amount with tax and discount", () => {
      // price 1000, 10% discount -> 100, 18% tax -> 180, delivery 50 -> 1000 + 180 - 100 + 50 = 1130
      const total = calculateFinalAmount(1000, 10, 18, 50, false);
      assert.strictEqual(total, 1130);
    });

    it("should calculate correct Delivery Note amount (tax ignored)", () => {
      // price 1000, 10% discount -> 100, tax 18 (ignored), delivery 50 -> 1000 - 100 + 50 = 950
      const total = calculateFinalAmount(1000, 10, 18, 50, true);
      assert.strictEqual(total, 950);
    });

    it("should handle 0 discount and 0 tax gracefully", () => {
      const total = calculateFinalAmount(500, 0, 0, 0, false);
      assert.strictEqual(total, 500);
    });
  });

  describe("getPricingMatrix", () => {
    it("should fallback to legacy price and discount when tier fields are missing", () => {
      const product = {
        price: 500,
        discount: 5,
        tax: 18,
        deliveryCharge: 0,
      };
      const matrix = getPricingMatrix(product);

      assert.strictEqual(matrix.wholesaler.taxInvoice.price, 500);
      assert.strictEqual(matrix.wholesaler.taxInvoice.discount, 5);
      assert.strictEqual(matrix.wholesaler.deliveryNote.price, 500);
      assert.strictEqual(matrix.retailer.taxInvoice.price, 500);
      assert.strictEqual(matrix.retailer.deliveryNote.price, 500);
    });

    it("should return distinct prices when 4 tiers are provided", () => {
      const product = {
        price: 500,
        tax: 18,
        deliveryCharge: 0,
        wholesalerTaxInvoicePrice: 400,
        wholesalerTaxInvoiceDiscount: 10,
        wholesalerTaxInvoiceAmount: 424, // 400 + 72 - 40 = 432, custom 424
        wholesalerDeliveryNotePrice: 380,
        wholesalerDeliveryNoteDiscount: 5,
        wholesalerDeliveryNoteAmount: 361,
        retailerTaxInvoicePrice: 480,
        retailerTaxInvoiceDiscount: 2,
        retailerTaxInvoiceAmount: 556,
        retailerDeliveryNotePrice: 450,
        retailerDeliveryNoteDiscount: 0,
        retailerDeliveryNoteAmount: 450,
      };
      const matrix = getPricingMatrix(product);

      assert.strictEqual(matrix.wholesaler.taxInvoice.price, 400);
      assert.strictEqual(matrix.wholesaler.deliveryNote.price, 380);
      assert.strictEqual(matrix.retailer.taxInvoice.price, 480);
      assert.strictEqual(matrix.retailer.deliveryNote.price, 450);
    });
  });

  describe("resolveProductPrice", () => {
    const product = {
      price: 500,
      tax: 18,
      deliveryCharge: 0,
      wholesalerTaxInvoicePrice: 400,
      wholesalerTaxInvoiceDiscount: 10,
      wholesalerTaxInvoiceAmount: 432,
      wholesalerDeliveryNotePrice: 380,
      wholesalerDeliveryNoteDiscount: 5,
      wholesalerDeliveryNoteAmount: 361,
      retailerTaxInvoicePrice: 480,
      retailerTaxInvoiceDiscount: 2,
      retailerTaxInvoiceAmount: 557,
      retailerDeliveryNotePrice: 450,
      retailerDeliveryNoteDiscount: 0,
      retailerDeliveryNoteAmount: 450,
    };

    it("should resolve Wholesaler Tax Invoice correctly", () => {
      const resolved = resolveProductPrice(product, "wholesaler", "withTax");
      assert.strictEqual(resolved.price, 400);
      assert.strictEqual(resolved.discount, 10);
      assert.strictEqual(resolved.amount, 432);
      assert.strictEqual(resolved.tax, 18);
      assert.strictEqual(resolved.withoutTax, false);
    });

    it("should resolve Wholesaler Delivery Note correctly", () => {
      const resolved = resolveProductPrice(product, "wholesaler", "withoutTax");
      assert.strictEqual(resolved.price, 380);
      assert.strictEqual(resolved.discount, 5);
      assert.strictEqual(resolved.amount, 361);
      assert.strictEqual(resolved.tax, 0);
      assert.strictEqual(resolved.withoutTax, true);
    });

    it("should resolve Retailer Tax Invoice correctly", () => {
      const resolved = resolveProductPrice(product, "retailer", "withTax");
      assert.strictEqual(resolved.price, 480);
      assert.strictEqual(resolved.discount, 2);
      assert.strictEqual(resolved.amount, 557);
      assert.strictEqual(resolved.tax, 18);
      assert.strictEqual(resolved.withoutTax, false);
    });

    it("should resolve Retailer Delivery Note correctly", () => {
      const resolved = resolveProductPrice(product, "retailer", "withoutTax");
      assert.strictEqual(resolved.price, 450);
      assert.strictEqual(resolved.discount, 0);
      assert.strictEqual(resolved.amount, 450);
      assert.strictEqual(resolved.tax, 0);
      assert.strictEqual(resolved.withoutTax, true);
    });

    it("should default to Retailer Tax Invoice if customerType is undefined", () => {
      const resolved = resolveProductPrice(product);
      assert.strictEqual(resolved.price, 480);
      assert.strictEqual(resolved.withoutTax, false);
      assert.strictEqual(resolved.formattedPrice, "480.00");
      assert.strictEqual(resolved.displayPrice, "480.00");
    });
  });

  describe("formatIndianCurrency", () => {
    it("should format integers into 2-decimal comma strings like 1298 -> '1,298.00'", () => {
      assert.strictEqual(formatIndianCurrency(1298), "1,298.00");
      assert.strictEqual(formatIndianCurrency(0), "0.00");
      assert.strictEqual(formatIndianCurrency(34650), "34,650.00");
    });

    it("should format float numbers into exact 2-decimal strings like 1298.5 -> '1,298.50'", () => {
      assert.strictEqual(formatIndianCurrency(1298.5), "1,298.50");
      assert.strictEqual(formatIndianCurrency(1298.75), "1,298.75");
    });

    it("should handle null or invalid values gracefully as '0.00'", () => {
      assert.strictEqual(formatIndianCurrency(null), "0.00");
      assert.strictEqual(formatIndianCurrency(undefined), "0.00");
      assert.strictEqual(formatIndianCurrency(""), "0.00");
    });
  });

  describe("formatTwoDecimalString & buildUserProductPriceFields", () => {
    it("should format 1-decimal numbers like 56.8 into exact 2-decimal strings '56.80'", () => {
      assert.strictEqual(formatTwoDecimalString(56.8), "56.80");
      assert.strictEqual(formatTwoDecimalString(1880), "1880.00");
      assert.strictEqual(formatTwoDecimalString(null), "0.00");
    });

    it("should return string 2-decimal comma-separated price fields AND numeric* backup fields for user APIs", () => {
      const fields = buildUserProductPriceFields(
        {
          price: 56.8,
          tax: 0,
          discount: 0,
          deliveryCharge: 0,
          retailerTaxInvoicePrice: 56.8,
          retailerTaxInvoiceDiscount: 0,
          retailerTaxInvoiceAmount: 56.8,
        },
        "retailer"
      );

      assert.strictEqual(fields.price, "56.80");
      assert.strictEqual(fields.amount, "56.80");
      assert.strictEqual(fields.totalAmountWithTax, "56.80");
      assert.strictEqual(fields.totalAmountWithOutTax, "56.80");
      assert.strictEqual(fields.discountedPrice, "56.80");
      assert.strictEqual(fields.oldPrice, "56.80");
      assert.strictEqual(fields.numericPrice, 56.8);
      assert.strictEqual(fields.numericAmount, 56.8);
      assert.strictEqual(fields.numericTotalAmountWithTax, 56.8);
      assert.strictEqual(fields.formattedPrice, "56.80");

      const largeFields = buildUserProductPriceFields(
        {
          price: 5000,
          tax: 0,
          discount: 0,
          deliveryCharge: 0,
          retailerTaxInvoicePrice: 5000,
          retailerTaxInvoiceDiscount: 0,
          retailerTaxInvoiceAmount: 5000,
        },
        "retailer"
      );
      assert.strictEqual(largeFields.price, "5000.00");
      assert.strictEqual(largeFields.totalAmountWithTax, "5000.00");
      assert.strictEqual(largeFields.formattedPrice, "5,000.00");
      assert.strictEqual(largeFields.displayPrice, "5,000.00");
      assert.strictEqual(largeFields.formattedTotalAmountWithTax, "5,000.00");
      assert.strictEqual(largeFields.numericPrice, 5000);
      assert.strictEqual(Number(largeFields.price), 5000);
    });
  });
});
