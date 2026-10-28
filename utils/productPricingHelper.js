/**
 * Shared Dynamic Pricing Engine for Customer Products
 * Calculates and resolves prices across Wholesaler & Retailer x Tax Invoice & Delivery Note
 */

/**
 * Calculates net final amount given base price, discount %, tax %, and delivery charge
 * @param {number} price
 * @param {number} discount - Percentage (0-100)
 * @param {number} tax - Percentage (0-100)
 * @param {number} deliveryCharge - Fixed amount
 * @param {boolean} isWithoutTax - true for Delivery Note (0% tax), false for Tax Invoice
 * @returns {number} Rounded final amount
 */
function calculateFinalAmount(price = 0, discount = 0, tax = 0, deliveryCharge = 0, isWithoutTax = false) {
  const base = Math.max(0, Number(price) || 0);
  const discPct = Math.max(0, Math.min(100, Number(discount) || 0));
  const taxPct = isWithoutTax ? 0 : Math.max(0, Number(tax) || 0);
  const delivery = Math.max(0, Number(deliveryCharge) || 0);

  const roundedBase = Math.round(base);
  const discountAmount = (roundedBase * discPct) / 100;
  const taxAmount = (roundedBase * taxPct) / 100;

  if (isWithoutTax) {
    return Math.round(roundedBase - discountAmount + delivery);
  }
  return Math.round(roundedBase + taxAmount - discountAmount + delivery);
}

/**
 * Returns the complete 4-tier pricing matrix for a product, falling back to legacy fields if necessary.
 * @param {Object} product
 * @returns {Object}
 */
function getPricingMatrix(product = {}) {
  const legacyPrice = Number(product.price) || 0;
  const legacyDiscount = Number(product.discount) || 0;
  const tax = Number(product.tax) || 0;
  const delivery = Number(product.deliveryCharge) || 0;

  // 1. Wholesaler Tax Invoice
  const wTaxPrice = product.wholesalerTaxInvoicePrice !== undefined && product.wholesalerTaxInvoicePrice > 0
    ? Number(product.wholesalerTaxInvoicePrice)
    : legacyPrice;
  const wTaxDisc = product.wholesalerTaxInvoiceDiscount !== undefined && product.wholesalerTaxInvoiceDiscount !== null
    ? Number(product.wholesalerTaxInvoiceDiscount)
    : legacyDiscount;
  const wTaxAmt = product.wholesalerTaxInvoiceAmount !== undefined && product.wholesalerTaxInvoiceAmount > 0
    ? Number(product.wholesalerTaxInvoiceAmount)
    : calculateFinalAmount(wTaxPrice, wTaxDisc, tax, delivery, false);

  // 2. Wholesaler Delivery Note
  const wDelivPrice = product.wholesalerDeliveryNotePrice !== undefined && product.wholesalerDeliveryNotePrice > 0
    ? Number(product.wholesalerDeliveryNotePrice)
    : legacyPrice;
  const wDelivDisc = product.wholesalerDeliveryNoteDiscount !== undefined && product.wholesalerDeliveryNoteDiscount !== null
    ? Number(product.wholesalerDeliveryNoteDiscount)
    : legacyDiscount;
  const wDelivAmt = product.wholesalerDeliveryNoteAmount !== undefined && product.wholesalerDeliveryNoteAmount > 0
    ? Number(product.wholesalerDeliveryNoteAmount)
    : calculateFinalAmount(wDelivPrice, wDelivDisc, 0, delivery, true);

  // 3. Retailer Tax Invoice
  const rTaxPrice = product.retailerTaxInvoicePrice !== undefined && product.retailerTaxInvoicePrice > 0
    ? Number(product.retailerTaxInvoicePrice)
    : legacyPrice;
  const rTaxDisc = product.retailerTaxInvoiceDiscount !== undefined && product.retailerTaxInvoiceDiscount !== null
    ? Number(product.retailerTaxInvoiceDiscount)
    : legacyDiscount;
  const rTaxAmt = product.retailerTaxInvoiceAmount !== undefined && product.retailerTaxInvoiceAmount > 0
    ? Number(product.retailerTaxInvoiceAmount)
    : calculateFinalAmount(rTaxPrice, rTaxDisc, tax, delivery, false);

  // 4. Retailer Delivery Note
  const rDelivPrice = product.retailerDeliveryNotePrice !== undefined && product.retailerDeliveryNotePrice > 0
    ? Number(product.retailerDeliveryNotePrice)
    : legacyPrice;
  const rDelivDisc = product.retailerDeliveryNoteDiscount !== undefined && product.retailerDeliveryNoteDiscount !== null
    ? Number(product.retailerDeliveryNoteDiscount)
    : legacyDiscount;
  const rDelivAmt = product.retailerDeliveryNoteAmount !== undefined && product.retailerDeliveryNoteAmount > 0
    ? Number(product.retailerDeliveryNoteAmount)
    : calculateFinalAmount(rDelivPrice, rDelivDisc, 0, delivery, true);

  return {
    wholesaler: {
      taxInvoice: { price: wTaxPrice, discount: wTaxDisc, amount: wTaxAmt },
      deliveryNote: { price: wDelivPrice, discount: wDelivDisc, amount: wDelivAmt },
    },
    retailer: {
      taxInvoice: { price: rTaxPrice, discount: rTaxDisc, amount: rTaxAmt },
      deliveryNote: { price: rDelivPrice, discount: rDelivDisc, amount: rDelivAmt },
    },
  };
}

/**
 * Resolves price, discount, tax, and amounts dynamically based on customerType and taxType.
 * Preserves standard response contracts.
 * 
 * @param {Object} product - Product document or object
 * @param {string} customerType - 'wholesaler' | 'retailer' (case-insensitive)
 * @param {string|boolean} taxType - 'withTax' | 'withoutTax' or boolean withoutTax
 * @returns {Object}
 */
function resolveProductPrice(product = {}, customerType = "retailer", taxType = "withTax") {
  const normType = (customerType || "retailer").toString().trim().toLowerCase();
  const isWholesaler = normType === "wholesaler";
  const isWithoutTax = taxType === "withoutTax" || taxType === true;

  const matrix = getPricingMatrix(product);
  const tier = isWholesaler ? matrix.wholesaler : matrix.retailer;
  const selected = isWithoutTax ? tier.deliveryNote : tier.taxInvoice;

  return {
    price: selected.price,
    discount: selected.discount,
    tax: isWithoutTax ? 0 : (Number(product.tax) || 0),
    amount: selected.amount,
    totalAmountWithTax: tier.taxInvoice.amount,
    totalAmountWithOutTax: tier.deliveryNote.amount,
    withoutTax: isWithoutTax,
    pricing: matrix,
  };
}

module.exports = {
  calculateFinalAmount,
  getPricingMatrix,
  resolveProductPrice,
};
