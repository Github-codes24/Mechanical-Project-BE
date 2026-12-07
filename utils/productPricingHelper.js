/**
 * Formats a number as an exact 2-decimal fixed string without locale commas.
 * Example: 56.8 -> "56.80", 1298 -> "1298.00"
 * @param {number|string} amount
 * @returns {string}
 */
function formatTwoDecimalString(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return "0.00";
  return num.toFixed(2);
}

/**
 * Formats a number to Indian currency format with exact 2 decimal places.
 * Example: 1298 -> "1,298.00", 34650 -> "34,650.00"
 * @param {number|string} amount
 * @returns {string}
 */
function formatIndianCurrency(amount) {
  const num = Number(amount) || 0;
  return num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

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

  const discountAmount = (base * discPct) / 100;
  const taxAmount = isWithoutTax ? 0 : (base * taxPct) / 100;

  if (isWithoutTax) {
    return parseFloat((base - discountAmount + delivery).toFixed(2));
  }
  return parseFloat((base + taxAmount - discountAmount + delivery).toFixed(2));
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

  const hasTierPricing =
    product.wholesalerTaxInvoicePrice !== undefined ||
    product.retailerTaxInvoicePrice !== undefined ||
    product.wholesalerTaxInvoiceDiscount !== undefined ||
    product.retailerTaxInvoiceDiscount !== undefined;

  const getTierDiscount = (val) => {
    if (val !== undefined && val !== null && val !== "") {
      return Number(val) || 0;
    }
    return !hasTierPricing ? legacyDiscount : 0;
  };

  // 1. Wholesaler Tax Invoice
  const wTaxPrice = product.wholesalerTaxInvoicePrice !== undefined && product.wholesalerTaxInvoicePrice > 0
    ? Number(product.wholesalerTaxInvoicePrice)
    : legacyPrice;
  const wTaxDisc = getTierDiscount(product.wholesalerTaxInvoiceDiscount);
  const wTaxAmt = product.wholesalerTaxInvoiceAmount !== undefined && product.wholesalerTaxInvoiceAmount > 0
    ? Number(product.wholesalerTaxInvoiceAmount)
    : calculateFinalAmount(wTaxPrice, wTaxDisc, tax, delivery, false);

  // 2. Wholesaler Delivery Note
  const wDelivPrice = product.wholesalerDeliveryNotePrice !== undefined && product.wholesalerDeliveryNotePrice > 0
    ? Number(product.wholesalerDeliveryNotePrice)
    : legacyPrice;
  const wDelivDisc = getTierDiscount(product.wholesalerDeliveryNoteDiscount);
  const wDelivAmt = product.wholesalerDeliveryNoteAmount !== undefined && product.wholesalerDeliveryNoteAmount > 0
    ? Number(product.wholesalerDeliveryNoteAmount)
    : calculateFinalAmount(wDelivPrice, wDelivDisc, 0, delivery, true);

  // 3. Retailer Tax Invoice
  const rTaxPrice = product.retailerTaxInvoicePrice !== undefined && product.retailerTaxInvoicePrice > 0
    ? Number(product.retailerTaxInvoicePrice)
    : legacyPrice;
  const rTaxDisc = getTierDiscount(product.retailerTaxInvoiceDiscount);
  const rTaxAmt = product.retailerTaxInvoiceAmount !== undefined && product.retailerTaxInvoiceAmount > 0
    ? Number(product.retailerTaxInvoiceAmount)
    : calculateFinalAmount(rTaxPrice, rTaxDisc, tax, delivery, false);

  // 4. Retailer Delivery Note
  const rDelivPrice = product.retailerDeliveryNotePrice !== undefined && product.retailerDeliveryNotePrice > 0
    ? Number(product.retailerDeliveryNotePrice)
    : legacyPrice;
  const rDelivDisc = getTierDiscount(product.retailerDeliveryNoteDiscount);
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

  const formattedPrice = formatIndianCurrency(selected.price);
  const formattedAmount = formatIndianCurrency(selected.amount);
  const formattedTotalAmountWithTax = formatIndianCurrency(tier.taxInvoice.amount);
  const formattedTotalAmountWithOutTax = formatIndianCurrency(tier.deliveryNote.amount);

  return {
    price: selected.price,
    discount: selected.discount,
    tax: isWithoutTax ? 0 : (Number(product.tax) || 0),
    amount: selected.amount,
    totalAmountWithTax: tier.taxInvoice.amount,
    totalAmountWithOutTax: tier.deliveryNote.amount,
    withoutTax: isWithoutTax,
    formattedPrice,
    formattedDiscountedPrice: formattedTotalAmountWithTax,
    formattedAmount,
    formattedTotalAmountWithTax,
    formattedTotalAmountWithOutTax,
    displayPrice: formattedPrice,
    priceString: formattedPrice,
    pricing: matrix,
  };
}

/**
 * Builds standardized user-facing product pricing fields:
 * - Parse-safe 2-decimal strings (no commas) in price/amount/totalAmountWithTax ("5000.00", "56.80")
 * - Comma-separated 2-decimal display strings in formatted* / display* / priceString ("5,000.00", "56.80")
 * - Numeric backup fields in numeric* (5000, 56.8)
 *
 * @param {Object} product
 * @param {string} customerType
 * @returns {Object}
 */
function buildUserProductPriceFields(product = {}, customerType = "retailer") {
  const resolved = resolveProductPrice(product, customerType, "withTax");
  const numericPrice = Number((Number(resolved.price) || 0).toFixed(2));
  const numericTaxAmount = Number((Number(resolved.totalAmountWithTax) || 0).toFixed(2));
  const rawOldPrice = product.oldPrice != null ? product.oldPrice : numericPrice;
  const numericOldPrice = Number((Number(rawOldPrice) || 0).toFixed(2));

  const formattedPrice = formatIndianCurrency(numericPrice);
  const formattedTotalAmountWithTax = formatIndianCurrency(numericTaxAmount);
  const formattedOldPrice = formatIndianCurrency(numericOldPrice);

  return {
    price: formatTwoDecimalString(numericPrice),
    discount: resolved.discount,
    amount: formatTwoDecimalString(numericTaxAmount),
    totalAmountWithTax: formatTwoDecimalString(numericTaxAmount),
    totalAmountWithOutTax: formatTwoDecimalString(numericTaxAmount),
    discountedPrice: formatTwoDecimalString(numericTaxAmount),
    oldPrice: formatTwoDecimalString(numericOldPrice),
    retailerTaxInvoicePrice: formatTwoDecimalString(
      product.retailerTaxInvoicePrice ?? resolved.pricing.retailer.taxInvoice.price
    ),
    retailerTaxInvoiceAmount: formatTwoDecimalString(
      product.retailerTaxInvoiceAmount ?? resolved.pricing.retailer.taxInvoice.amount
    ),
    wholesalerTaxInvoicePrice: formatTwoDecimalString(
      product.wholesalerTaxInvoicePrice ?? resolved.pricing.wholesaler.taxInvoice.price
    ),
    wholesalerTaxInvoiceAmount: formatTwoDecimalString(
      product.wholesalerTaxInvoiceAmount ?? resolved.pricing.wholesaler.taxInvoice.amount
    ),
    numericPrice,
    numericAmount: numericTaxAmount,
    numericTotalAmountWithTax: numericTaxAmount,
    numericTotalAmountWithOutTax: numericTaxAmount,
    numericDiscountedPrice: numericTaxAmount,
    numericOldPrice,
    formattedPrice,
    formattedDiscountedPrice: formattedTotalAmountWithTax,
    formattedAmount: formattedTotalAmountWithTax,
    formattedTotalAmountWithTax,
    formattedTotalAmountWithOutTax: formattedTotalAmountWithTax,
    formattedOldPrice,
    displayPrice: formattedPrice,
    displayDiscountedPrice: formattedTotalAmountWithTax,
    displayAmount: formattedTotalAmountWithTax,
    priceString: formattedPrice,
    priceFormatted: formattedPrice,
  };
}

/**
 * Computes the pre-discount tax-inclusive oldPrice from final amount and discount %.
 * Returns null when discount is 0 or invalid so UI never renders a misleading strikethrough.
 * Example: amount = 63, discount = 10 -> 70 (since 70 - 10% = 63).
 *
 * @param {number} numericAmount
 * @param {number} discount
 * @returns {number|null}
 */
function computeCustomerOldPrice(numericAmount = 0, discount = 0) {
  const amt = Number(numericAmount) || 0;
  const disc = Number(discount) || 0;
  if (amt <= 0 || disc <= 0 || disc >= 100) return null;
  return Number((amt / (1 - disc / 100)).toFixed(2));
}

/**
 * Clean, minimal product payload for Customer App list & detail endpoints.
 * Strips internal backoffice, tier-matrix, pre-tax base price, and tax breakdown keys.
 *
 * @param {Object} product
 * @param {string} customerType
 * @param {Object} extra
 * @returns {Object}
 */
function formatCustomerProductResponse(product = {}, customerType = "retailer", extra = {}) {
  const resolved = resolveProductPrice(product, customerType, "withTax");
  const numericAmount = Number((Number(resolved.totalAmountWithTax) || 0).toFixed(2));
  const discount = Math.max(0, Number(resolved.discount) || 0);
  const numericOldPrice = computeCustomerOldPrice(numericAmount, discount);
  const hasDiscount = numericOldPrice !== null && numericOldPrice > numericAmount;
  const stock = Number(product.stock ?? 0);

  return {
    _id: product._id,
    name: product.name || "",
    description: product.description || "",
    model: product.model ?? null,
    category: product.category ?? null,
    categoryId: product.categoryId ?? null,
    subCategory: product.subCategory ?? null,
    subCategoryId: product.subCategoryId ?? null,
    brand: product.brand ?? null,
    brandId: product.brandId ?? null,
    image: Array.isArray(product.image)
      ? product.image
      : product.image
        ? [product.image]
        : [],
    unitPerBox: Number(product.unitPerBox || 1),
    stock,
    inStock: stock > 0,
    isVisible: product.isVisible !== false,
    isTopSelling: Boolean(product.isTopSelling),
    points: Number(product.points || 0),
    averageRating: Number(product.averageRating || 0),
    reviewCount: Number(product.reviewCount || 0),
    amount: formatTwoDecimalString(numericAmount),
    numericAmount,
    formattedAmount: formatIndianCurrency(numericAmount),
    discount,
    hasDiscount,
    oldPrice: hasDiscount ? formatTwoDecimalString(numericOldPrice) : null,
    numericOldPrice: hasDiscount ? numericOldPrice : null,
    formattedOldPrice: hasDiscount ? formatIndianCurrency(numericOldPrice) : null,
    ...(product.createdAt !== undefined ? { createdAt: product.createdAt } : {}),
    ...(product.updatedAt !== undefined ? { updatedAt: product.updatedAt } : {}),
    ...(extra.shareableLink ? { shareableLink: extra.shareableLink } : {}),
  };
}

module.exports = {
  calculateFinalAmount,
  formatIndianCurrency,
  formatTwoDecimalString,
  getPricingMatrix,
  resolveProductPrice,
  buildUserProductPriceFields,
  computeCustomerOldPrice,
  formatCustomerProductResponse,
};
