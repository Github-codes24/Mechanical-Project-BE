const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const axios = require("axios");

const Order = require("../../models/orderModel");
const DummyOrder = require("../../models/dummyOrder");
const Payment = require("../../models/paymentModel");
const User = require("../../models/userModel");
const CompanyInvoiceConfig = require("../../models/companyInvoiceConfigModel");
const { cloudinary } = require("../../utils/cloudinary");
const { buildPaymentSlipPdf, formatReceiptDate } = require("../../services/paymentSlipPdfService");
const {
  isOrderEligibleForInvoice,
  isPaymentEligibleForSlip,
  ensurePaymentSlipPdf,
  ensureOrderInvoicePdf,
} = require("../../services/documentPdfStorageService");
const {
  DEFAULT_CONFIG,
  getCompanyInvoiceConfig,
  updateCompanyInvoiceConfig,
} = require("../../controllers/admin/companyInvoiceConfig.controller");
const {
  paymentHistory,
  orderHistory,
  getAllPaymentSlips,
  downloadInvoicePdf,
  downloadOrViewPaymentSlipPdf,
  getPaymentSlipDetails,
  updateAndGeneratePaymentSlip,
  updateInvoiceDetails,
} = require("../../controllers/common/order.controller");

const mockRes = () => {
  const headers = {};
  const res = {
    statusCode: 200,
    headersSent: false,
    body: null,
    headers,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.headersSent = true;
      this.body = payload;
      return this;
    },
    send(payload) {
      this.headersSent = true;
      this.body = payload;
      return this;
    },
  };
  return res;
};

const makeChain = (val) => ({
  populate() {
    return this;
  },
  select() {
    return this;
  },
  sort() {
    return this;
  },
  skip() {
    return this;
  },
  limit() {
    return this;
  },
  lean() {
    return Promise.resolve(val);
  },
  then(resolve, reject) {
    return Promise.resolve(val).then(resolve, reject);
  },
});

describe("Payment Slip & Invoice PDF Persistence Rules", () => {
  const restores = [];
  const stub = (obj, prop, impl) => {
    const orig = obj[prop];
    obj[prop] = impl;
    restores.push(() => {
      obj[prop] = orig;
    });
  };

  afterEach(() => {
    while (restores.length > 0) {
      restores.pop()();
    }
  });

  it("blocks Pending, Rejected, and zero-amount order rows from Payment Slip generation", () => {
    assert.equal(isPaymentEligibleForSlip(null).ok, false);
    assert.equal(
      isPaymentEligibleForSlip({ _id: "1", status: "Pending", paymentAmount: 5000 }).ok,
      false
    );
    assert.equal(
      isPaymentEligibleForSlip({ _id: "2", status: "Rejected", paymentAmount: 5000 }).ok,
      false
    );
    assert.equal(
      isPaymentEligibleForSlip({ _id: "3", status: "Approved", paymentAmount: 0 }).ok,
      false
    );
    assert.equal(
      isPaymentEligibleForSlip({ _id: "4", status: "Approved", paymentAmount: 5000 }).ok,
      true
    );
    // Legacy Payment records without explicit status remain eligible if paymentAmount > 0
    assert.equal(isPaymentEligibleForSlip({ _id: "5", paymentAmount: 2500 }).ok, true);
  });

  it("blocks DummyOrder and Rejected/Cancelled orders from Invoice PDF generation, allows confirmed Orders", () => {
    assert.equal(isOrderEligibleForInvoice({ _id: "1", status: "pending" }, true).ok, false);
    assert.equal(isOrderEligibleForInvoice({ _id: "2", status: "Rejected" }, false).ok, false);
    assert.equal(isOrderEligibleForInvoice({ _id: "3", status: "Cancelled" }, false).ok, false);
    assert.equal(isOrderEligibleForInvoice({ _id: "4", status: "Approved" }, false).ok, true);
    // Confirmed Order records storing payment status 'Pending' (e.g., ORD-MH00824) are still accepted orders
    assert.equal(isOrderEligibleForInvoice({ _id: "5", status: "Pending" }, false).ok, true);
  });

  it("generates a compact single-page Payment Slip PDF matching client receipt template", async () => {
    const buffer = await buildPaymentSlipPdf({
      companyConfig: DEFAULT_CONFIG,
      slipData: {
        receiptNo: "26-27 / 009",
        date: "2026-11-29T10:00:00.000Z",
        customerName: "Shri Balaji Automobiles",
        amountReceived: 5000,
        totalAmountDue: 15000,
        balanceDue: 10000,
        paymentMode: "Online",
        transactionId: "TRN1234567",
        referenceNumber: "UTR99887766",
        channelName: "HDFC Bank UPI",
      },
    });

    assert.ok(Buffer.isBuffer(buffer));
    assert.ok(buffer.length > 1000);
    assert.equal(buffer.subarray(0, 5).toString(), "%PDF-");
    // Ensure single compact landscape receipt (never overflows into a second blank page)
    assert.ok(buffer.toString("latin1").includes("/Count 1"));
  });

  it("reuses cached Payment Slip PDF URL when already generated without regenerating", async () => {
    const paymentId = new mongoose.Types.ObjectId();
    const fakePdf = Buffer.from("%PDF-1.4\n%cached-slip\n" + "0".repeat(120));

    stub(Payment, "findById", async () => ({
      _id: paymentId,
      status: "Approved",
      paymentAmount: 5000,
      receiptNo: "26-27 / 012",
      paymentSlipUrl: "https://res.cloudinary.com/demo/raw/upload/slip_12.pdf",
      toObject() {
        return { ...this };
      },
    }));
    stub(axios, "get", async () => ({ data: fakePdf }));

    let allocated = false;
    stub(CompanyInvoiceConfig, "findOneAndUpdate", () => {
      allocated = true;
      return makeChain(DEFAULT_CONFIG);
    });

    const result = await ensurePaymentSlipPdf(paymentId.toString());
    assert.equal(result.cached, true);
    assert.equal(result.receiptNo, "26-27 / 012");
    assert.equal(result.url, "https://res.cloudinary.com/demo/raw/upload/slip_12.pdf");
    assert.equal(allocated, false);
  });

  it("lazy-generates, allocates receiptNo, uploads and persists Payment Slip when missing", async () => {
    const paymentId = new mongoose.Types.ObjectId();
    const origCloudEnv = {
      CLOUD_NAME: process.env.CLOUD_NAME,
      CLOUD_API_KEY: process.env.CLOUD_API_KEY,
      CLOUD_API_SECRET: process.env.CLOUD_API_SECRET,
    };
    process.env.CLOUD_NAME = "demo";
    process.env.CLOUD_API_KEY = "key";
    process.env.CLOUD_API_SECRET = "sec";
    restores.push(() => {
      process.env.CLOUD_NAME = origCloudEnv.CLOUD_NAME;
      process.env.CLOUD_API_KEY = origCloudEnv.CLOUD_API_KEY;
      process.env.CLOUD_API_SECRET = origCloudEnv.CLOUD_API_SECRET;
    });

    let savedCalled = false;
    const paymentDoc = {
      _id: paymentId,
      status: "Approved",
      paymentAmount: 7000,
      paymentMode: "Cash",
      customerName: "Test Motors",
      phoneNumber: "9876543210",
      date: new Date("2026-11-29"),
      toObject() {
        return { ...this };
      },
      async save() {
        savedCalled = true;
        return this;
      },
    };

    stub(Payment, "findById", async () => paymentDoc);
    stub(Payment, "find", () => makeChain([paymentDoc]));
    stub(User, "findOne", () => makeChain(null));
    stub(CompanyInvoiceConfig, "findOne", async () => ({
      ...DEFAULT_CONFIG,
      toObject: () => DEFAULT_CONFIG,
    }));
    stub(CompanyInvoiceConfig, "findOneAndUpdate", () =>
      makeChain({
        ...DEFAULT_CONFIG,
        paymentSlipConfig: { ...DEFAULT_CONFIG.paymentSlipConfig, nextReceiptNumber: 7 },
      })
    );
    stub(cloudinary.uploader, "upload_stream", (_opts, cb) => ({
      end: () =>
        cb(null, {
          secure_url: "https://res.cloudinary.com/demo/raw/upload/payment_slip_new.pdf",
          public_id: "Mechanical-App-Project/payment-slips/payment_slip_new",
        }),
    }));

    const result = await ensurePaymentSlipPdf(paymentId.toString());
    assert.equal(result.cached, false);
    assert.equal(savedCalled, true);
    assert.equal(result.receiptNo, "26-27 / 007");
    assert.equal(
      result.url,
      "https://res.cloudinary.com/demo/raw/upload/payment_slip_new.pdf"
    );
    assert.ok(result.buffer.subarray(0, 5).toString() === "%PDF-");
  });

  it("rejects Pending payment in downloadOrViewPaymentSlipPdf & DummyOrder in downloadInvoicePdf", async () => {
    const paymentId = new mongoose.Types.ObjectId();
    stub(Payment, "findById", async () => ({
      _id: paymentId,
      status: "Pending",
      paymentAmount: 2500,
    }));

    const resSlip = mockRes();
    await downloadOrViewPaymentSlipPdf(
      { params: { paymentId: paymentId.toString() }, query: {} },
      resSlip
    );
    assert.equal(resSlip.statusCode, 400);
    assert.equal(resSlip.body.success, false);

    const dummyOrderId = new mongoose.Types.ObjectId();
    stub(Order, "findById", () => makeChain(null));
    stub(DummyOrder, "findById", () => makeChain({ _id: dummyOrderId, status: "pending" }));

    const resInv = mockRes();
    await downloadInvoicePdf(
      { params: { orderId: dummyOrderId.toString() }, query: {} },
      resInv
    );
    assert.equal(resInv.statusCode, 400);
    assert.equal(resInv.body.success, false);
  });

  it("serves cached Invoice PDF URL directly when Order already has invoicePdfUrl", async () => {
    const orderId = new mongoose.Types.ObjectId();
    const fakePdf = Buffer.from("%PDF-1.4\n%cached-invoice\n" + "0".repeat(120));

    stub(Order, "findById", () =>
      makeChain({
        _id: orderId,
        orderId: "ORD-MH00824",
        invoiceNo: "INV-00824",
        status: "Approved",
        withoutTax: false,
        taxType: "withTax",
        invoicePdfUrl: "https://res.cloudinary.com/demo/raw/upload/inv_824.pdf",
        toObject() {
          return { ...this };
        },
      })
    );
    stub(axios, "get", async () => ({ data: fakePdf }));

    const result = await ensureOrderInvoicePdf(orderId.toString());
    assert.equal(result.cached, true);
    assert.equal(result.url, "https://res.cloudinary.com/demo/raw/upload/inv_824.pdf");
  });

  it("returns accurate slip & invoice flags in paymentHistory, orderHistory, and fixes Order Pending in getAllPaymentSlips", async () => {
    const userId = new mongoose.Types.ObjectId();
    const approvedPayId = new mongoose.Types.ObjectId();
    const pendingPayId = new mongoose.Types.ObjectId();
    const confirmedOrderId = new mongoose.Types.ObjectId();
    const dummyOrderId = new mongoose.Types.ObjectId();

    const fakeUser = {
      _id: userId,
      fullName: "Sai Auto Parts",
      phone: "9999988888",
      totalWithTaxOrdersPendingAmount: 6200,
      totalWithoutTaxOrdersPendingAmount: 0,
    };

    stub(User, "findById", async () => fakeUser);
    stub(User, "findOne", async () => fakeUser);

    const samplePayments = [
      {
        _id: approvedPayId,
        customerName: "Sai Auto Parts",
        phoneNumber: "9999988888",
        paymentAmount: 5000,
        ordersPendingAmount: 0,
        paymentMode: "Online",
        taxType: "withTax",
        status: "Approved",
        receiptNo: "26-27 / 001",
        paymentSlipUrl: "https://cdn.example.com/slip1.pdf",
        date: new Date("2026-11-29"),
        createdAt: new Date("2026-11-29"),
      },
      {
        _id: pendingPayId,
        customerName: "Sai Auto Parts",
        phoneNumber: "9999988888",
        paymentAmount: 1500,
        ordersPendingAmount: 0,
        paymentMode: "Cash",
        taxType: "withTax",
        status: "Pending",
        date: new Date("2026-12-01"),
        createdAt: new Date("2026-12-01"),
      },
    ];
    stub(Payment, "find", () => makeChain(samplePayments));

    const confirmedOrderDoc = {
      _id: confirmedOrderId,
      orderId: "ORD-MH00824",
      invoiceNo: "00824",
      totalAmount: 6200,
      paidAmount: 0,
      pendingAmount: 6200,
      taxType: "withoutTax",
      paymentMode: "Cash",
      status: "Pending", // Historical confirmed order payment status
      invoicePdfUrl: "https://cdn.example.com/inv824.pdf",
      products: [{ name: "Fortune Hydraulic 68 - 5 litr", quantity: 1 }],
      createdAt: new Date("2026-11-29"),
      date: new Date("2026-11-29"),
    };

    const dummyOrderDoc = {
      _id: dummyOrderId,
      totalAmount: 291.46,
      taxType: "withTax",
      paymentMode: "Cash",
      status: "pending",
      products: [{ name: "TEST-Prod", quantity: 1 }],
      createdAt: new Date("2026-12-02"),
      date: new Date("2026-12-02"),
    };

    stub(Order, "find", () => makeChain([confirmedOrderDoc]));
    stub(DummyOrder, "find", () => makeChain([dummyOrderDoc]));

    // 1. paymentHistory
    const payHistRes = mockRes();
    await paymentHistory(
      { params: { userId: userId.toString() }, query: { type: "payment", taxType: "all" } },
      payHistRes
    );
    assert.equal(payHistRes.statusCode, 200);
    const approvedRow = payHistRes.body.payments.find(
      (r) => r._id.toString() === approvedPayId.toString()
    );
    const pendingRow = payHistRes.body.payments.find(
      (r) => r._id.toString() === pendingPayId.toString()
    );
    assert.equal(approvedRow.hasPaymentSlip, true);
    assert.equal(approvedRow.paymentSlipGenerated, true);
    assert.equal(approvedRow.receiptNo, "26-27 / 001");
    assert.equal(pendingRow.status, "Pending");
    assert.equal(pendingRow.hasPaymentSlip, false);
    assert.equal(pendingRow.paymentSlipViewUrl, null);

    // 2. orderHistory
    const ordHistRes = mockRes();
    await orderHistory(
      { params: { userId: userId.toString() }, query: {} },
      ordHistRes
    );
    assert.equal(ordHistRes.statusCode, 200);
    const approvedOrderItem = ordHistRes.body.orders.find(
      (o) => o._id.toString() === confirmedOrderId.toString()
    );
    const pendingOrderItem = ordHistRes.body.orders.find(
      (o) => o._id.toString() === dummyOrderId.toString()
    );
    assert.equal(approvedOrderItem.hasInvoice, true);
    assert.equal(approvedOrderItem.invoicePdfGenerated, true);
    assert.equal(approvedOrderItem.invoicePdfUrl, "https://cdn.example.com/inv824.pdf");
    assert.equal(pendingOrderItem.hasInvoice, false);
    assert.equal(pendingOrderItem.invoicePdfUrl, null);

    // 3. getAllPaymentSlips fixes confirmed Order status from "Pending" -> "Approved"
    const slipsRes = mockRes();
    await getAllPaymentSlips(
      { params: { userId: userId.toString() }, query: {} },
      slipsRes
    );
    assert.equal(slipsRes.statusCode, 200);
    const confirmedSlip = slipsRes.body.paymentSlips.find(
      (s) => s._id.toString() === confirmedOrderId.toString()
    );
    assert.equal(confirmedSlip.status, "Approved");
    assert.equal(confirmedSlip.hasInvoice, true);
  });

  it("saves and returns paymentSlipConfig settings including auto-generate toggles & receipt prefix", async () => {
    let savedConfigDoc = {
      ...DEFAULT_CONFIG,
      paymentSlipConfig: { ...DEFAULT_CONFIG.paymentSlipConfig },
      toObject() {
        return { ...this };
      },
      async save() {
        return this;
      },
    };
    stub(CompanyInvoiceConfig, "findOne", async () => savedConfigDoc);

    const updateReq = {
      body: {
        paymentSlipConfig: JSON.stringify({
          companyName: "MAHARASHTRA AUTO SALE CORPORATION",
          receiptPrefix: "27-28 /",
          nextReceiptNumber: 15,
          autoGenerateOnApproval: false,
          autoGenerateInvoiceOnOrderApproval: true,
        }),
      },
      files: {
        paymentSlipSignatureImage: [{ path: "https://cdn.example.com/slip-sig.png" }],
      },
    };
    const updateRes = mockRes();
    await updateCompanyInvoiceConfig(updateReq, updateRes);
    assert.equal(updateRes.statusCode, 200);
    assert.equal(updateRes.body.success, true);
    assert.equal(savedConfigDoc.paymentSlipConfig.receiptPrefix, "27-28 /");
    assert.equal(savedConfigDoc.paymentSlipConfig.nextReceiptNumber, 15);
    assert.equal(savedConfigDoc.paymentSlipConfig.autoGenerateOnApproval, false);
    assert.equal(
      savedConfigDoc.paymentSlipConfig.signatureImage,
      "https://cdn.example.com/slip-sig.png"
    );

    const getRes = mockRes();
    await getCompanyInvoiceConfig({}, getRes);
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.body.data.paymentSlipConfig.receiptPrefix, "27-28 /");
  });

  it("loads editable payment slip details and saves edited overrides to generate a new persisted PDF", async () => {
    const paymentId = new mongoose.Types.ObjectId();
    const origCloudEnv = {
      CLOUD_NAME: process.env.CLOUD_NAME,
      CLOUD_API_KEY: process.env.CLOUD_API_KEY,
      CLOUD_API_SECRET: process.env.CLOUD_API_SECRET,
    };
    process.env.CLOUD_NAME = "demo";
    process.env.CLOUD_API_KEY = "key";
    process.env.CLOUD_API_SECRET = "sec";
    restores.push(() => {
      process.env.CLOUD_NAME = origCloudEnv.CLOUD_NAME;
      process.env.CLOUD_API_KEY = origCloudEnv.CLOUD_API_KEY;
      process.env.CLOUD_API_SECRET = origCloudEnv.CLOUD_API_SECRET;
    });

    const paymentDoc = {
      _id: paymentId,
      status: "Approved",
      paymentAmount: 5000,
      paymentMode: "Online",
      customerName: "Old Auto Traders",
      phoneNumber: "9876500001",
      receiptNo: "26-27 / 010",
      paymentSlipUrl: "https://cdn.example.com/old_slip.pdf",
      date: new Date("2026-11-20"),
      toObject() {
        return { ...this };
      },
      async save() {
        return this;
      },
    };

    stub(Payment, "findById", () => makeChain(paymentDoc));
    stub(Payment, "find", () => makeChain([paymentDoc]));
    stub(User, "findOne", () => makeChain(null));
    stub(CompanyInvoiceConfig, "findOne", async () => ({
      ...DEFAULT_CONFIG,
      toObject: () => DEFAULT_CONFIG,
    }));
    stub(cloudinary.uploader, "upload_stream", (_opts, cb) => ({
      end: () =>
        cb(null, {
          secure_url: "https://res.cloudinary.com/demo/raw/upload/edited_slip_010.pdf",
          public_id: "Mechanical-App-Project/payment-slips/payment_slip_edited",
        }),
    }));

    const detailsRes = mockRes();
    await getPaymentSlipDetails({ params: { paymentId: paymentId.toString() } }, detailsRes);
    assert.equal(detailsRes.statusCode, 200);
    assert.equal(detailsRes.body.data.slipData.customerName, "Old Auto Traders");
    assert.equal(detailsRes.body.data.slipData.receiptNo, "26-27 / 010");

    const updateRes = mockRes();
    await updateAndGeneratePaymentSlip(
      {
        params: { paymentId: paymentId.toString() },
        body: {
          receiptNo: "26-27 / 099",
          customerName: "Edited Auto Traders",
          amountReceived: 6500,
          totalAmountDue: 12000,
          balanceDue: 5500,
          paymentMode: "UPI",
          channelName: "SBI Business UPI",
          referenceNumber: "UTR88776655",
        },
      },
      updateRes
    );

    assert.equal(updateRes.statusCode, 200);
    assert.equal(updateRes.body.success, true);
    assert.equal(updateRes.body.data.receiptNo, "26-27 / 099");
    assert.equal(
      updateRes.body.data.paymentSlipUrl,
      "https://res.cloudinary.com/demo/raw/upload/edited_slip_010.pdf"
    );
    assert.equal(paymentDoc.paymentSlipOverrides.customerName, "Edited Auto Traders");
    assert.equal(paymentDoc.paymentSlipOverrides.amountReceived, 6500);
    assert.equal(updateRes.body.data.slipData.channelName, "SBI Business UPI");
  });

  it("regenerates and persists updated Order Invoice PDF when Admin saves invoice edits via updateInvoiceDetails", async () => {
    const orderId = new mongoose.Types.ObjectId();
    const origCloudEnv = {
      CLOUD_NAME: process.env.CLOUD_NAME,
      CLOUD_API_KEY: process.env.CLOUD_API_KEY,
      CLOUD_API_SECRET: process.env.CLOUD_API_SECRET,
    };
    process.env.CLOUD_NAME = "demo";
    process.env.CLOUD_API_KEY = "key";
    process.env.CLOUD_API_SECRET = "sec";
    restores.push(() => {
      process.env.CLOUD_NAME = origCloudEnv.CLOUD_NAME;
      process.env.CLOUD_API_KEY = origCloudEnv.CLOUD_API_KEY;
      process.env.CLOUD_API_SECRET = origCloudEnv.CLOUD_API_SECRET;
    });

    const orderDoc = {
      _id: orderId,
      orderId: "ORD-EDIT-1",
      invoiceNo: "INV-OLD-1",
      status: "Approved",
      withoutTax: false,
      taxType: "withTax",
      paidAmount: 0,
      deliveryCharge: 0,
      invoicePdfUrl: "https://cdn.example.com/old_invoice.pdf",
      products: [{ name: "Piston Kit", quantity: 2, amount: 500, productsTotalAmount: 1000 }],
      toObject() {
        return { ...this };
      },
      async save() {
        return this;
      },
    };

    stub(Order, "findById", () => makeChain(orderDoc));
    stub(Order, "findOne", () => makeChain(null));
    let updatedUrlSet = null;
    stub(Order, "updateOne", async (_q, u) => {
      updatedUrlSet = u.$set;
      if (u.$set?.invoicePdfUrl) orderDoc.invoicePdfUrl = u.$set.invoicePdfUrl;
      return { acknowledged: true };
    });
    stub(CompanyInvoiceConfig, "findOne", () => makeChain(DEFAULT_CONFIG));
    stub(cloudinary.uploader, "upload_stream", (_opts, cb) => ({
      end: () =>
        cb(null, {
          secure_url: "https://res.cloudinary.com/demo/raw/upload/invoice_edited.pdf",
          public_id: "Mechanical-App-Project/invoices/invoice_edited",
        }),
    }));

    const res = mockRes();
    await updateInvoiceDetails(
      {
        params: { orderId: orderId.toString() },
        body: {
          invoiceNo: "INV-NEW-99",
          deliveryDetails: { name: "Updated Buyer", city: "Nagpur" },
          products: [{ name: "Piston Kit", quantity: 3, rate: 500, value: 1500 }],
        },
      },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(orderDoc.invoiceNo, "INV-NEW-99");
    assert.equal(
      res.body.invoicePdfUrl,
      "https://res.cloudinary.com/demo/raw/upload/invoice_edited.pdf"
    );
    assert.equal(
      updatedUrlSet.invoicePdfUrl,
      "https://res.cloudinary.com/demo/raw/upload/invoice_edited.pdf"
    );
  });

  it("formats receipt dates without UTC off-by-one shift for YYYY-MM-DD and IST timestamps", () => {
    // Explicit YYYY-MM-DD from Admin Receipt Date input
    assert.equal(formatReceiptDate("2026-12-07"), "07/12/2026");
    // 07 Dec 2026 01:30 AM IST stored in UTC as 06 Dec 2026 20:00:00.000Z
    assert.equal(formatReceiptDate("2026-12-06T20:00:00.000Z"), "07/12/2026");
  });
});
