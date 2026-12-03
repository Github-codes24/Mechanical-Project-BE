const axios = require("axios");
const mongoose = require("mongoose");
const Order = require("../models/orderModel");
const DummyOrder = require("../models/dummyOrder");
const Payment = require("../models/paymentModel");
const User = require("../models/userModel");
const CompanyInvoiceConfig = require("../models/companyInvoiceConfigModel");
const { DEFAULT_CONFIG } = require("../controllers/admin/companyInvoiceConfig.controller");
const { cloudinary } = require("../utils/cloudinary");
const { buildInvoicePdf } = require("./invoicePdfService");
const { buildPaymentSlipPdf } = require("./paymentSlipPdfService");

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/**
 * Ensures CompanyInvoiceConfig exists in DB (seeding defaults if missing)
 */
const getOrSeedCompanyConfig = async () => {
  let config = await CompanyInvoiceConfig.findOne();
  if (!config) {
    config = await CompanyInvoiceConfig.create(DEFAULT_CONFIG);
  }
  return config.toObject ? config.toObject() : config;
};

/**
 * Uploads a PDF Buffer to Cloudinary (resource_type: "raw", format: "pdf")
 * Returns { url, publicId } or null when Cloudinary is not configured/offline.
 */
const uploadPdfBufferToCloudinary = async (pdfBuffer, { folder, publicId }) => {
  if (
    !process.env.CLOUD_NAME ||
    !process.env.CLOUD_API_KEY ||
    !process.env.CLOUD_API_SECRET ||
    !cloudinary?.uploader?.upload_stream
  ) {
    return null;
  }

  return new Promise((resolve) => {
    try {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder,
          public_id: publicId,
          resource_type: "raw",
          format: "pdf",
          overwrite: true,
        },
        (error, result) => {
          if (error || !result) {
            console.warn("Cloudinary PDF upload warning:", error?.message || "No result");
            return resolve(null);
          }
          resolve({
            url: result.secure_url || result.url,
            publicId: result.public_id,
          });
        }
      );
      uploadStream.end(pdfBuffer);
    } catch (err) {
      console.warn("Cloudinary PDF upload exception:", err.message);
      resolve(null);
    }
  });
};

/**
 * Fetch cached PDF bytes from stored URL
 */
const fetchPdfBufferFromUrl = async (url) => {
  if (!url || typeof url !== "string") return null;
  try {
    const res = await axios.get(url, {
      responseType: "arraybuffer",
      timeout: 12000,
    });
    if (res && res.data && res.data.byteLength > 100) {
      return Buffer.from(res.data);
    }
  } catch (err) {
    console.warn("Cached PDF fetch fallback to regeneration:", err.message);
  }
  return null;
};

/**
 * Eligibility Rule for Order Invoice:
 * - Must exist in confirmed Order collection (NOT pending DummyOrder)
 * - Must not be Rejected / Cancelled / Canceled
 * (Note: confirmed Orders created via admin/confirmOrder may store status "Pending" for payment settlement;
 * unapproved app orders reside in DummyOrder.)
 */
const isOrderEligibleForInvoice = (orderDoc, isDummyOrder = false) => {
  if (isDummyOrder || !orderDoc) {
    return {
      ok: false,
      reason: "Invoice can only be generated for accepted/confirmed orders, not pending orders.",
    };
  }
  const st = (orderDoc.status || "").toString().trim().toLowerCase();
  if (["rejected", "canceled", "cancelled"].includes(st)) {
    return {
      ok: false,
      reason: `Invoice cannot be generated for ${orderDoc.status} orders.`,
    };
  }
  return { ok: true };
};

/**
 * Eligibility Rule for Payment Slip:
 * - Must be a genuine payment receipt (paymentAmount > 0), NOT a Rs.0 order debit entry
 * - Must be Approved / Accepted (not Pending, not Rejected; legacy missing status defaults to Approved)
 */
const isPaymentEligibleForSlip = (paymentDoc) => {
  if (!paymentDoc) {
    return { ok: false, reason: "Payment record not found." };
  }
  const amount = Number(paymentDoc.paymentAmount || 0);
  if (isNaN(amount) || amount <= 0) {
    return {
      ok: false,
      reason: "Payment slip can only be generated for actual payment receipts (amount > 0).",
    };
  }
  const st = (paymentDoc.status || "Approved").toString().trim().toLowerCase();
  if (st === "pending") {
    return {
      ok: false,
      reason: "Payment slip cannot be generated while payment is Pending approval.",
    };
  }
  if (st === "rejected") {
    return {
      ok: false,
      reason: "Payment slip cannot be generated for Rejected payments.",
    };
  }
  return { ok: true };
};

const buildNormalizedPhoneCandidates = (phone) => {
  if (!phone) return [];
  const raw = String(phone).trim();
  const digits = raw.replace(/^\+91/, "").replace(/\D/g, "");
  const last10 = digits.length >= 10 ? digits.slice(-10) : digits;
  return Array.from(new Set([raw, last10, ...(last10 ? [`+91${last10}`] : [])].filter(Boolean)));
};

const getEffectivePaymentTime = (p) => {
  const d = new Date(p.date || p.createdAt || Date.now());
  const c = new Date(p.createdAt || p.date || Date.now());
  const hasExplicitTime =
    d.getUTCHours() !== 0 ||
    d.getUTCMinutes() !== 0 ||
    d.getUTCSeconds() !== 0 ||
    d.getUTCMilliseconds() !== 0;
  if (hasExplicitTime) return d.getTime();
  return new Date(
    Date.UTC(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate(),
      c.getUTCHours(),
      c.getUTCMinutes(),
      c.getUTCSeconds(),
      c.getUTCMilliseconds()
    )
  ).getTime();
};

/**
 * Resolves customer & historical balance snapshot (Total Amount Due before payment, Balance Due after payment)
 */
const resolvePaymentLedgerContext = async (paymentDoc) => {
  let customer = null;
  if (paymentDoc.customerId && mongoose.Types.ObjectId.isValid(paymentDoc.customerId)) {
    customer = await User.findById(paymentDoc.customerId).lean();
  }
  if (!customer && paymentDoc.userId) {
    if (mongoose.Types.ObjectId.isValid(paymentDoc.userId)) {
      customer = await User.findById(paymentDoc.userId).lean();
    }
    if (!customer) {
      customer = await User.findOne({ userId: paymentDoc.userId }).lean();
    }
  }
  if (!customer && paymentDoc.phoneNumber) {
    customer = await User.findOne({
      phone: { $in: buildNormalizedPhoneCandidates(paymentDoc.phoneNumber) },
    }).lean();
  }

  const paidAmt = Number(paymentDoc.paymentAmount || 0);
  let totalAmountDue = paidAmt;
  let balanceDue = 0;

  if (customer) {
    const phoneFilter = customer.phone ? [{ phoneNumber: customer.phone }] : [];
    const nameFilter = customer.fullName ? [{ customerName: customer.fullName }] : [];
    const idFilter = [{ customerId: customer._id }, { userId: customer._id }];
    const ledgerDocs = await Payment.find({
      $or: [...phoneFilter, ...nameFilter, ...idFilter],
    }).lean();

    ledgerDocs.sort((a, b) => {
      const diff = getEffectivePaymentTime(a) - getEffectivePaymentTime(b);
      if (diff !== 0) return diff;
      return a._id.toString().localeCompare(b._id.toString());
    });

    let running = 0;
    let found = false;
    for (const row of ledgerDocs) {
      const st = (row.status || "Approved").toLowerCase();
      if (st === "rejected" || (st === "pending" && Number(row.paymentAmount || 0) > 0 && row._id.toString() !== paymentDoc._id.toString())) {
        continue;
      }
      const prevBal = Math.max(0, Number(running.toFixed(2)));
      const ordAmt = Number(row.ordersPendingAmount || 0);
      const pAmt = Number(row.paymentAmount || 0);
      running += ordAmt - pAmt;
      const nextBal = Math.max(0, Number(running.toFixed(2)));

      if (row._id.toString() === paymentDoc._id.toString()) {
        totalAmountDue = prevBal > 0 ? prevBal : Math.max(paidAmt, Number((nextBal + paidAmt).toFixed(2)));
        balanceDue = nextBal;
        found = true;
        break;
      }
    }

    if (!found) {
      const currPending =
        Number(customer.totalWithTaxOrdersPendingAmount || 0) +
        Number(customer.totalWithoutTaxOrdersPendingAmount || 0);
      balanceDue = Math.max(0, Number(currPending.toFixed(2)));
      totalAmountDue = Number((balanceDue + paidAmt).toFixed(2));
    }
  } else if (Number(paymentDoc.ordersPendingAmount || 0) > 0) {
    totalAmountDue = Number(paymentDoc.ordersPendingAmount);
    balanceDue = Math.max(0, Number((totalAmountDue - paidAmt).toFixed(2)));
  }

  return { customer, totalAmountDue, balanceDue };
};

/**
 * Allocates the next unique receipt number atomically (e.g., "26-27 / 001")
 */
const allocateNextReceiptNo = async () => {
  await getOrSeedCompanyConfig();
  const updated = await CompanyInvoiceConfig.findOneAndUpdate(
    {},
    { $inc: { "paymentSlipConfig.nextReceiptNumber": 1 } },
    { new: false }
  ).lean();

  const prefix = (updated?.paymentSlipConfig?.receiptPrefix || "26-27 /").trim();
  const seqNum = Math.max(1, Number(updated?.paymentSlipConfig?.nextReceiptNumber || 1));
  const padded = String(seqNum).padStart(3, "0");
  return `${prefix} ${padded}`.trim();
};

/**
 * Merges saved Payment fields, ledger balance context, Company config, and Admin overrides
 * into { effectiveCompanyConfig, slipData, resolvedReceiptNo }.
 */
const buildResolvedSlipPayload = (payment, companyConfig, ledgerCtx, overrides = null) => {
  const merged = {
    ...(payment.paymentSlipOverrides && typeof payment.paymentSlipOverrides === "object"
      ? payment.paymentSlipOverrides
      : {}),
    ...(overrides && typeof overrides === "object" ? overrides : {}),
  };

  const basePsc = companyConfig?.paymentSlipConfig || {};
  const effectiveCompanyConfig = {
    ...(companyConfig || {}),
    paymentSlipConfig: {
      ...basePsc,
      ...(merged.companyName ? { companyName: String(merged.companyName).trim() } : {}),
      ...(merged.address ? { address: String(merged.address).trim() } : {}),
      ...(merged.phone ? { phone: String(merged.phone).trim() } : {}),
      ...(merged.customerSignatureLabel
        ? { customerSignatureLabel: String(merged.customerSignatureLabel).trim() }
        : {}),
      ...(merged.authorizedSignatureLabel
        ? { authorizedSignatureLabel: String(merged.authorizedSignatureLabel).trim() }
        : {}),
      ...(merged.defaultOnlineName
        ? { defaultOnlineName: String(merged.defaultOnlineName).trim() }
        : {}),
    },
  };

  const toFiniteNum = (val, fallback) => {
    if (val === undefined || val === null || val === "") return fallback;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };

  const { customer, totalAmountDue, balanceDue } = ledgerCtx;
  const resolvedAmountReceived = toFiniteNum(
    merged.amountReceived,
    Number(payment.paymentAmount || 0)
  );
  const resolvedTotalAmountDue = toFiniteNum(merged.totalAmountDue, totalAmountDue);
  const resolvedBalanceDue = toFiniteNum(merged.balanceDue, balanceDue);

  const slipData = {
    receiptNo:
      (merged.receiptNo && String(merged.receiptNo).trim()) ||
      payment.receiptNo ||
      null,
    date: merged.date || payment.date || payment.createdAt || new Date(),
    customerName:
      (merged.customerName && String(merged.customerName).trim()) ||
      customer?.fullName ||
      payment.customerName ||
      "Customer",
    amountReceived: resolvedAmountReceived,
    totalAmountDue: resolvedTotalAmountDue,
    balanceDue: resolvedBalanceDue,
    paymentMode:
      (merged.paymentMode && String(merged.paymentMode).trim()) ||
      payment.paymentMode ||
      "Cash",
    taxType: payment.taxType || (payment.deliveryMemo ? "withoutTax" : "withTax"),
    deliveryMemo: Boolean(payment.deliveryMemo),
    transactionId:
      payment.transactionId || `TRN${payment._id.toString().slice(-7).toUpperCase()}`,
    referenceNumber:
      merged.referenceNumber !== undefined && merged.referenceNumber !== null
        ? String(merged.referenceNumber).trim()
        : payment.transactionReferenceNumber ||
          payment.chequeReferenceNumber ||
          payment.transactionId ||
          payment.orderId ||
          "-",
    channelName:
      merged.channelName !== undefined && merged.channelName !== null
        ? String(merged.channelName).trim()
        : payment.salesExecutiveName ||
          effectiveCompanyConfig.paymentSlipConfig.defaultOnlineName ||
          customer?.fullName ||
          payment.customerName ||
          "",
  };

  return { effectiveCompanyConfig, slipData, mergedOverrides: merged };
};

/**
 * Returns pre-filled editable Payment Slip details for Admin Edit & Generate UI.
 */
const getPaymentSlipEditableDetails = async (paymentId) => {
  if (!paymentId || !mongoose.Types.ObjectId.isValid(paymentId)) {
    throw createHttpError(400, "Invalid paymentId");
  }

  const payment = await Payment.findById(paymentId).lean();
  if (!payment) {
    throw createHttpError(404, "Payment record not found");
  }

  const eligibility = isPaymentEligibleForSlip(payment);
  if (!eligibility.ok) {
    throw createHttpError(400, eligibility.reason);
  }

  const companyConfig =
    payment.paymentSlipConfigSnapshot && payment.paymentSlipConfigSnapshot.paymentSlipConfig
      ? payment.paymentSlipConfigSnapshot
      : await getOrSeedCompanyConfig();

  const ledgerCtx = await resolvePaymentLedgerContext(payment);
  const { effectiveCompanyConfig, slipData } = buildResolvedSlipPayload(
    payment,
    companyConfig,
    ledgerCtx
  );

  if (!slipData.receiptNo) {
    const psc = effectiveCompanyConfig.paymentSlipConfig || {};
    const prefix = (psc.receiptPrefix || "26-27 /").trim();
    const seq = String(Math.max(1, Number(psc.nextReceiptNumber || 1))).padStart(3, "0");
    slipData.receiptNo = `${prefix} ${seq}`.trim();
  }

  return {
    payment,
    companyConfig: effectiveCompanyConfig,
    slipData,
  };
};

/**
 * Generates (or returns cached) Payment Slip PDF and persists URL/receiptNo on Payment.
 */
const ensurePaymentSlipPdf = async (
  paymentId,
  { forceRegenerate = false, overrides = null } = {}
) => {
  if (!paymentId || !mongoose.Types.ObjectId.isValid(paymentId)) {
    throw createHttpError(400, "Invalid paymentId");
  }

  const payment = await Payment.findById(paymentId);
  if (!payment) {
    throw createHttpError(404, "Payment record not found");
  }

  const eligibility = isPaymentEligibleForSlip(payment);
  if (!eligibility.ok) {
    throw createHttpError(400, eligibility.reason);
  }

  const hasOverrides =
    overrides && typeof overrides === "object" && Object.keys(overrides).length > 0;
  const shouldForce = Boolean(forceRegenerate || hasOverrides);

  if (payment.paymentSlipUrl && !shouldForce) {
    const cachedBuffer = await fetchPdfBufferFromUrl(payment.paymentSlipUrl);
    if (cachedBuffer) {
      return {
        payment: payment.toObject(),
        buffer: cachedBuffer,
        url: payment.paymentSlipUrl,
        receiptNo: payment.receiptNo,
        cached: true,
      };
    }
  }

  const companyConfig =
    payment.paymentSlipConfigSnapshot && !shouldForce
      ? payment.paymentSlipConfigSnapshot
      : await getOrSeedCompanyConfig();

  const ledgerCtx = await resolvePaymentLedgerContext(payment);
  const { effectiveCompanyConfig, slipData, mergedOverrides } = buildResolvedSlipPayload(
    payment,
    companyConfig,
    ledgerCtx,
    hasOverrides ? overrides : null
  );

  const receiptNo = slipData.receiptNo || (await allocateNextReceiptNo());
  slipData.receiptNo = receiptNo;

  const buffer = await buildPaymentSlipPdf({
    companyConfig: effectiveCompanyConfig,
    slipData,
  });
  const uploadResult = await uploadPdfBufferToCloudinary(buffer, {
    folder: "Mechanical-App-Project/payment-slips",
    publicId: `payment_slip_${payment._id.toString()}`,
  });

  payment.receiptNo = receiptNo;
  payment.paymentSlipConfigSnapshot = effectiveCompanyConfig;
  if (Object.keys(mergedOverrides).length > 0) {
    payment.paymentSlipOverrides = mergedOverrides;
  }
  payment.paymentSlipGeneratedAt = new Date();
  if (uploadResult?.url) {
    payment.paymentSlipUrl = uploadResult.url;
    payment.paymentSlipPublicId = uploadResult.publicId;
  }
  await payment.save();

  return {
    payment: payment.toObject(),
    slipData,
    buffer,
    url: payment.paymentSlipUrl || null,
    receiptNo,
    cached: false,
  };
};

/**
 * Maps Order document into invoicePdfService orderData payload
 */
const buildOrderInvoiceDataPayload = (orderDoc, isNoTax) => {
  const userObj = orderDoc.userId && typeof orderDoc.userId === "object" ? orderDoc.userId : {};
  const userDetails = {
    name: userObj.fullName || orderDoc.deliveryDetails?.name || "Customer",
    phone: userObj.phone || orderDoc.deliveryDetails?.phone || "N/A",
    address: userObj.address || orderDoc.deliveryDetails?.address || "N/A",
    city: userObj.city || orderDoc.deliveryDetails?.city || "Nagpur",
    pincode: userObj.pincode || orderDoc.deliveryDetails?.pincode || "440001",
    state: userObj.state || orderDoc.deliveryDetails?.state || "Maharashtra",
    stateCode: userObj.stateCode || "27",
    gstin: userObj.gstin || orderDoc.deliveryDetails?.gstin || "URP",
  };

  const orderIsNoTax =
    orderDoc.withoutTax === true ||
    orderDoc.taxType === "withoutTax" ||
    (Array.isArray(orderDoc.products) &&
      orderDoc.products.length > 0 &&
      orderDoc.products.every((p) => p?.withoutTax === true));
  const isSameTaxMode = Boolean(orderIsNoTax) === Boolean(isNoTax);

  const products = (orderDoc.products || []).map((product) => {
    const qty = Number(product.quantity) || 1;
    const explicitAmount = Number(product.amount) || 0;
    const catalogRate = Number(
      isNoTax ? product.totalAmountWithOutTax : product.totalAmountWithTax
    ) || 0;
    const rawLineTotal = Number(product.productsTotalAmount) || 0;

    let unitRate;
    if (isSameTaxMode) {
      if (rawLineTotal > 0 && qty > 0) {
        unitRate =
          explicitAmount > 0 && Math.abs(explicitAmount * qty - rawLineTotal) < 0.5
            ? explicitAmount
            : Number((rawLineTotal / qty).toFixed(2));
      } else if (explicitAmount > 0) {
        unitRate = explicitAmount;
      } else {
        unitRate = catalogRate;
      }
    } else {
      unitRate = catalogRate || explicitAmount;
    }

    const productFinalPrice =
      isSameTaxMode && rawLineTotal > 0
        ? rawLineTotal
        : Number((unitRate * qty).toFixed(2));

    return {
      name: product.name || "Product Item",
      hsnCode: product.hsnCode || "8708",
      box: product.box || 1,
      quantity: qty,
      rate: unitRate,
      value: productFinalPrice,
    };
  });

  return {
    orderId: orderDoc.orderId || orderDoc._id.toString(),
    invoiceNo: orderDoc.invoiceNo || orderDoc.orderId || "INV/2026/001",
    date: orderDoc.date || orderDoc.createdAt,
    invoiceDate: orderDoc.date || orderDoc.createdAt,
    withoutTax: isNoTax,
    deliveryCharge: orderDoc.deliveryCharge || 0,
    transportDetails: orderDoc.transportDetails || {
      transportName: "",
      transportMode: "Road",
      vehicleNo: "",
      reverseCharge: "No",
    },
    userDetails,
    deliveryDetails: userDetails,
    products,
  };
};

/**
 * Generates (or returns cached) Invoice PDF for an accepted Order and persists URL on Order.
 */
const ensureOrderInvoicePdf = async (
  orderId,
  { copyType = "Original", withoutTax, forceRegenerate = false, customerCopy = false } = {}
) => {
  if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
    throw createHttpError(400, "Invalid orderId");
  }

  const order = await Order.findById(orderId).populate("userId");
  if (!order) {
    const dummy = await DummyOrder.findById(orderId).lean();
    if (dummy) {
      throw createHttpError(
        400,
        "Invoice can only be generated after the order is approved by Admin."
      );
    }
    throw createHttpError(404, "Order not found");
  }

  const eligibility = isOrderEligibleForInvoice(order, false);
  if (!eligibility.ok) {
    throw createHttpError(400, eligibility.reason);
  }

  const orderIsNoTax =
    order.withoutTax === true ||
    order.taxType === "withoutTax" ||
    (Array.isArray(order.products) &&
      order.products.length > 0 &&
      order.products.every((p) => p?.withoutTax === true));

  const isNoTax =
    withoutTax === "true" ||
    withoutTax === true ||
    (withoutTax !== "false" && withoutTax !== false && orderIsNoTax);

  const isDefaultTaxMatch = Boolean(orderIsNoTax) === Boolean(isNoTax);

  const DELIVERY_MEMO_V2_EPOCH = new Date("2026-12-03T12:15:00Z");
  const isStaleDeliveryMemoCache =
    Boolean(isNoTax) &&
    (!order.invoicePdfGeneratedAt ||
      new Date(order.invoicePdfGeneratedAt) < DELIVERY_MEMO_V2_EPOCH);

  // Serve cached PDF if present and standard CopyType & Tax match (skip 2-up admin cache when customer requests single Customer Copy of Delivery Memo)
  if (
    order.invoicePdfUrl &&
    !forceRegenerate &&
    !isStaleDeliveryMemoCache &&
    !(customerCopy && isNoTax) &&
    copyType === "Original" &&
    isDefaultTaxMatch
  ) {
    const cachedBuffer = await fetchPdfBufferFromUrl(order.invoicePdfUrl);
    if (cachedBuffer) {
      return {
        order: order.toObject(),
        buffer: cachedBuffer,
        url: order.invoicePdfUrl,
        cached: true,
      };
    }
  }

  let companyConfig;
  if (order.invoiceConfigSnapshot && order.invoiceConfigSnapshot.companyName && !forceRegenerate) {
    companyConfig = order.invoiceConfigSnapshot;
  } else {
    companyConfig = await getOrSeedCompanyConfig();
  }

  const orderData = buildOrderInvoiceDataPayload(order, isNoTax);
  const buffer = await buildInvoicePdf({
    companyConfig,
    orderData,
    copyType,
    customerCopy: Boolean(customerCopy),
  });

  let savedUrl = order.invoicePdfUrl || null;
  if (copyType === "Original" && isDefaultTaxMatch && !(customerCopy && isNoTax)) {
    const uploadResult = await uploadPdfBufferToCloudinary(buffer, {
      folder: "Mechanical-App-Project/invoices",
      publicId: `invoice_${order._id.toString()}`,
    });

    const updateSet = {
      invoiceConfigSnapshot: companyConfig,
      invoicePdfGeneratedAt: new Date(),
    };
    if (uploadResult?.url) {
      updateSet.invoicePdfUrl = uploadResult.url;
      updateSet.invoicePdfPublicId = uploadResult.publicId;
      savedUrl = uploadResult.url;
    }
    await Order.updateOne({ _id: order._id }, { $set: updateSet });
  }

  return {
    order: { ...order.toObject(), invoicePdfUrl: savedUrl },
    buffer,
    url: savedUrl,
    cached: false,
  };
};

module.exports = {
  getOrSeedCompanyConfig,
  uploadPdfBufferToCloudinary,
  fetchPdfBufferFromUrl,
  isOrderEligibleForInvoice,
  isPaymentEligibleForSlip,
  allocateNextReceiptNo,
  getPaymentSlipEditableDetails,
  ensurePaymentSlipPdf,
  ensureOrderInvoicePdf,
};
