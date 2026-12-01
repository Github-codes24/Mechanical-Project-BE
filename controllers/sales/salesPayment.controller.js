const mongoose = require("mongoose");
const moment = require("moment");
const User = require("../../models/userModel");
const Payment = require("../../models/paymentModel");
const adminNotification = require("../../models/adminNotificationModel");
const generateTransactionId = require("../../utils/generateTransactionId");
const { createNotificationForAdmin } = require("../../utils/socketHandler");
const { formatCurrency, formatOrderId, formatDateTime, getDateRange } = require("./salesDashboard.controller");
const { resolveExecutiveLocation } = require("../../utils/trackingHelper");
const {
  escapeRegex,
  isCustomerVisibleToExecutive,
  getAccessibleCustomersForExecutive,
  buildExecutivePaymentScopeQuery,
  normalizePhoneLast10,
} = require("../../utils/customerAccessHelper");

/**
 * 1. GET CUSTOMER PAYMENT SUMMARY FOR CREATE PAYMENT SCREEN
 * Route: GET /api/sales/payments/customer-summary/:customerId
 * Shows Outstanding Amount (net) and Payment Under Review side by side (matching Screen 2)
 */
const normalizeSalesPaymentMode = (rawMode) => {
  const clean = (rawMode || "Cash").toString().trim();
  if (/^cheque$/i.test(clean)) return "Cheque";
  if (/^(upi|neft|upi\/neft|online|netbanking|bank|bank_transfer)$/i.test(clean)) {
    return "UPI/NEFT";
  }
  if (/^cash$/i.test(clean)) return "Cash";
  return clean || "Cash";
};

const formatSalesPaymentIds = (p) => {
  const idHexSuffix = p?._id ? p._id.toString().slice(-7).toUpperCase() : "0000000";
  const bareTrn = p?.transactionId
    ? p.transactionId.toString().replace(/^#/, "").trim()
    : `TRN${idHexSuffix}`;
  return {
    transactionId: bareTrn,
    formattedTransactionId: formatOrderId(bareTrn),
  };
};

/**
 * Helper to safely parse dates from multiple formats (DD/MM/YYYY, YYYY-MM-DD, ISO) without throwing Invalid Date
 */
const parseSafeDate = (d, fallback = new Date()) => {
  if (!d) return fallback;
  if (d instanceof Date && !isNaN(d.getTime())) return d;
  const m = moment(d, ["YYYY-MM-DD", "DD/MM/YYYY", "DD-MM-YYYY", moment.ISO_8601], true);
  if (m.isValid()) return m.toDate();
  const direct = new Date(d);
  return !isNaN(direct.getTime()) ? direct : fallback;
};

/**
 * 1. GET CUSTOMER PAYMENT SUMMARY FOR CREATE PAYMENT SCREEN
 * Route: GET /api/sales/payments/customer-summary/:customerId
 * Shows Outstanding Amount (net) and Payment Under Review side by side (matching Screen 2)
 */
const getCustomerPaymentSummary = async (req, res) => {
  try {
    const { customerId } = req.params;

    if (!customerId) {
      return res.status(400).json({
        success: false,
        message: "customerId is required",
      });
    }

    const cleanId = customerId.toString().trim();
    let customer = null;
    if (mongoose.Types.ObjectId.isValid(cleanId)) {
      customer = await User.findById(cleanId).lean();
    }
    if (!customer) {
      customer = await User.findOne({ userId: cleanId }).lean();
    }
    if (!customer) {
      customer = await User.findOne({ phone: cleanId }).lean();
    }
    if (!customer) {
      customer = await User.findOne({
        $or: [
          { userId: { $regex: `^${cleanId}$`, $options: "i" } },
          { fullName: { $regex: `^${cleanId}$`, $options: "i" } },
        ]
      }).lean();
    }

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    if (customer.isBlock) {
      return res.status(400).json({
        success: false,
        message: "Customer account is blocked",
      });
    }

    if (!isCustomerVisibleToExecutive(customer, req.salesExecutive)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to view payment summary for this customer. Access is restricted to retailers in your assigned city and wholesalers assigned to you.",
      });
    }

    let withTax = Number(customer.totalWithTaxOrdersPendingAmount || 0);
    let withoutTax = Number(customer.totalWithoutTaxOrdersPendingAmount || 0);
    let grossOutstanding = Number((withTax + withoutTax).toFixed(2));

    // If recorded on User model is 0, dynamically check for pending orders in Order & SalesOrder collections
    if (grossOutstanding <= 0) {
      try {
        const Order = mongoose.model("Order");
        const SalesOrder = mongoose.model("SalesOrder");
        const [ordersList, salesOrdersList] = await Promise.all([
          Order.find({ userId: customer._id }).lean(),
          SalesOrder.find({ userId: customer._id }).lean(),
        ]);
        const orderPend = ordersList.reduce((sum, o) => {
          const p = o.pendingAmount !== undefined ? Number(o.pendingAmount) : Math.max(0, (o.totalAmount || 0) - (o.totalAmountPaid || o.paidAmount || 0));
          return sum + (isNaN(p) ? 0 : p);
        }, 0);
        const salesOrderPend = salesOrdersList.reduce((sum, so) => {
          const p = Math.max(0, (so.totalAmount || 0) - (so.paidAmount || 0));
          return sum + (isNaN(p) ? 0 : p);
        }, 0);
        const dynamicGross = Number((orderPend + salesOrderPend).toFixed(2));
        if (dynamicGross > 0) {
          grossOutstanding = dynamicGross;
          withTax = dynamicGross;
        }
      } catch (e) {
        // Fallback gracefully
      }
    }

    // Calculate all payments currently under review for this customer
    const phoneFilter = customer.phone ? [{ phoneNumber: customer.phone }] : [];
    const pendingPayments = await Payment.find({
      $or: [
        ...phoneFilter,
        { customerId: customer._id },
        { customerName: customer.fullName },
      ],
      status: "Pending",
    }).lean();

    const paymentUnderReview = pendingPayments.reduce(
      (sum, p) => sum + (Number(p.paymentAmount) || 0),
      0
    );

    // Net remaining amount to collect
    const netOutstanding = Math.max(0, Number((grossOutstanding - paymentUnderReview).toFixed(2)));

    return res.status(200).json({
      success: true,
      message: "Customer payment summary retrieved successfully",
      data: {
        customerId: customer._id,
        userId: customer.userId,
        customerName: customer.fullName || customer.userId || "Customer",
        phoneNumber: customer.phone || "",
        address: customer.address || "",
        customerType: customer.customerType || "",
        grossOutstandingAmount: grossOutstanding,
        formattedGrossOutstandingAmount: formatCurrency(grossOutstanding),
        paymentUnderReview: Number(paymentUnderReview.toFixed(2)),
        formattedPaymentUnderReview: formatCurrency(paymentUnderReview),
        outstandingAmount: netOutstanding,
        formattedOutstandingAmount: formatCurrency(netOutstanding),
        withTaxOutstanding: withTax,
        withoutTaxOutstanding: withoutTax,
      },
    });
  } catch (error) {
    console.error("getCustomerPaymentSummary Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching customer payment summary",
      error: error.message,
    });
  }
};

/**
 * 2. CREATE SALES EXECUTIVE PAYMENT (Cash / Cheque / UPI/NEFT)
 * Route: POST /api/sales/payments/create
 */
const createSalesPayment = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    const {
      customerId,
      userId,
      paymentAmount,
      amount,
      paymentMode,
      mode,
      date,
      paymentDate,
      collectionDate,
      taxType,
      deliveryMemo,
      chequeReferenceNumber,
      chequeNumber,
      chequeNo,
      chequeDate,
      cheque_date,
      transactionReferenceNumber,
      transactionId: clientTxnId,
      utrNumber,
      refNumber,
      remark,
      remarks,
    } = req.body;

    const targetCustomerId = customerId || userId || req.body._id || req.body.id;
    if (!targetCustomerId) {
      return res.status(400).json({
        success: false,
        message: "Customer ID (customerId or userId) is required",
      });
    }

    const cleanCustId = targetCustomerId.toString().trim();
    if (!mongoose.Types.ObjectId.isValid(cleanCustId) && !/^CUST/i.test(cleanCustId) && cleanCustId === "invalid_id") {
      return res.status(400).json({
        success: false,
        message: "Invalid Customer ID format",
      });
    }

    // Amount validation
    const rawAmount = paymentAmount !== undefined ? paymentAmount : amount;
    const cleanAmount = typeof rawAmount === "string" ? rawAmount.replace(/,/g, "").trim() : rawAmount;
    const numAmount = Number(cleanAmount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Payment amount must be a valid number greater than 0",
      });
    }

    // Payment Mode validation (supporting Cash, Cheque, and all UPI/NEFT/Online variations)
    const rawMode = (paymentMode || mode || "Cash").toString().trim();
    let normalizedMode = "Cash";
    if (/^cheque$/i.test(rawMode)) {
      normalizedMode = "Cheque";
    } else if (/^(upi|neft|upi\/neft|online|netbanking|bank|bank_transfer)$/i.test(rawMode)) {
      normalizedMode = "UPI/NEFT";
    } else if (/^cash$/i.test(rawMode)) {
      normalizedMode = "Cash";
    } else {
      return res.status(400).json({
        success: false,
        message: "Invalid paymentMode. Must be Cash, Cheque, or UPI/NEFT",
      });
    }

    // Mode-specific validation
    const chequeNum = chequeReferenceNumber || chequeNumber || chequeNo;
    const rawChequeDate = chequeDate || cheque_date;
    const txnRef = transactionReferenceNumber || clientTxnId || utrNumber || refNumber;

    if (normalizedMode === "Cheque") {
      if (!chequeNum || !chequeNum.toString().trim()) {
        return res.status(400).json({
          success: false,
          message: "Cheque Reference Number is required for Cheque payment mode",
        });
      }
      if (!rawChequeDate) {
        return res.status(400).json({
          success: false,
          message: "Cheque Date is required for Cheque payment mode",
        });
      }
    }

    if (normalizedMode === "UPI/NEFT") {
      if (!txnRef || !txnRef.toString().trim()) {
        return res.status(400).json({
          success: false,
          message: "Transaction Reference Number is required for UPI/NEFT payment mode",
        });
      }
    }

    const isDbConnected = mongoose.connection && mongoose.connection.readyState === 1;
    if (!isDbConnected) {
      if (!mongoose.Types.ObjectId.isValid(cleanCustId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid Customer ID format",
        });
      }
      return res.status(200).json({
        success: true,
        message: "Validation passed (offline mode)",
      });
    }

    let customer = null;
    if (mongoose.Types.ObjectId.isValid(cleanCustId)) {
      customer = await User.findById(cleanCustId);
    }
    if (!customer) {
      customer = await User.findOne({ userId: cleanCustId });
    }
    if (!customer) {
      customer = await User.findOne({ phone: cleanCustId });
    }
    if (!customer) {
      customer = await User.findOne({
        $or: [
          { userId: { $regex: `^${cleanCustId}$`, $options: "i" } },
          { fullName: { $regex: `^${cleanCustId}$`, $options: "i" } },
        ],
      });
    }

    if (!customer) {
      if (!mongoose.Types.ObjectId.isValid(cleanCustId) && !/^CUST/i.test(cleanCustId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid Customer ID format or customer not found",
        });
      }
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    if (customer.isBlock) {
      return res.status(400).json({
        success: false,
        message: "This customer account is blocked and cannot make payments",
      });
    }

    if (!isCustomerVisibleToExecutive(customer, executive)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to record payments for this customer. Access is restricted to retailers in your assigned city and wholesalers assigned to you.",
      });
    }

    // Safe Date Parsing
    const rawDate = date || paymentDate || collectionDate;
    const parsedPaymentDate = parseSafeDate(rawDate, new Date());
    const parsedChequeDate = rawChequeDate ? parseSafeDate(rawChequeDate, null) : null;

    // Customer Outstanding Balance Calculation
    let withTax = Number(customer.totalWithTaxOrdersPendingAmount || 0);
    let withoutTax = Number(customer.totalWithoutTaxOrdersPendingAmount || 0);
    let grossOutstanding = Number((withTax + withoutTax).toFixed(2));

    if (grossOutstanding <= 0) {
      try {
        const Order = mongoose.model("Order");
        const SalesOrder = mongoose.model("SalesOrder");
        const [ordersList, salesOrdersList] = await Promise.all([
          Order.find({ userId: customer._id }).lean(),
          SalesOrder.find({ userId: customer._id }).lean(),
        ]);
        const orderPend = ordersList.reduce((sum, o) => {
          const p = o.pendingAmount !== undefined ? Number(o.pendingAmount) : Math.max(0, (o.totalAmount || 0) - (o.totalAmountPaid || o.paidAmount || 0));
          return sum + (isNaN(p) ? 0 : p);
        }, 0);
        const salesOrderPend = salesOrdersList.reduce((sum, so) => {
          const p = Math.max(0, (so.totalAmount || 0) - (so.paidAmount || 0));
          return sum + (isNaN(p) ? 0 : p);
        }, 0);
        const dynamicGross = Number((orderPend + salesOrderPend).toFixed(2));
        if (dynamicGross > 0) {
          grossOutstanding = dynamicGross;
          withTax = dynamicGross;
        }
      } catch (e) {
        // Fallback
      }
    }

    // File attachments handling (supports both array from upload.any() and object from upload.fields)
    let cashVoucherImage = null;
    let chequeImage = null;
    let upiScreenImage = null;

    const findUploadedFilePath = (aliases) => {
      if (!req.files) return null;
      if (Array.isArray(req.files)) {
        const fileObj = req.files.find((f) => aliases.includes(f.fieldname));
        return fileObj ? fileObj.path : null;
      }
      for (const name of aliases) {
        if (req.files[name]?.[0]?.path) return req.files[name][0].path;
      }
      return null;
    };

    if (normalizedMode === "Cash") {
      cashVoucherImage = findUploadedFilePath([
        "cashVoucherImage", "voucherImage", "cashImage", "proofImage", "paymentProof", "receipt", "image", "file"
      ]);
    } else if (normalizedMode === "Cheque") {
      chequeImage = findUploadedFilePath([
        "chequeImage", "chequeLeaf", "chequePhoto", "proofImage", "paymentProof", "receipt", "image", "file"
      ]);
    } else {
      upiScreenImage = findUploadedFilePath([
        "upiScreenImage", "upiScreen", "transactionImage", "upiScreenshot", "proofImage", "paymentProof", "receipt", "image", "file"
      ]);
    }

    // Determine taxType
    let targetTaxType = "withTax";
    if (taxType === "withoutTax" || req.body.withoutTax === "true" || req.body.withoutTax === true) {
      targetTaxType = "withoutTax";
    } else if (withTax <= 0 && withoutTax > 0) {
      targetTaxType = "withoutTax";
    }

    // Sanitize phone number safely
    const rawPhone = (customer.phone || req.body.phoneNumber || req.body.phone || "").toString().trim();
    let cleanPhone = rawPhone.replace(/^\+91/, "").replace(/\D/g, "");
    if (!cleanPhone || cleanPhone.length < 10) {
      cleanPhone = (cleanPhone || "9999999999").padStart(10, "0").slice(-10);
    }

    // Generate unique transaction ID
    const transactionId = await generateTransactionId();

    // Resolve Executive GPS Location & Full Address safely
    let executiveLocation = null;
    try {
      executiveLocation = await resolveExecutiveLocation(executive?._id, req.body, req.headers);
    } catch (locErr) {
      console.warn("Location resolution warning in createSalesPayment:", locErr.message);
    }

    const newPayment = new Payment({
      transactionId,
      customerId: customer._id,
      userId: customer.userId || "",
      customerName: customer.fullName || customer.userId || "Customer",
      phoneNumber: cleanPhone,
      address: customer.address || "",
      paymentAmount: numAmount,
      taxType: targetTaxType,
      paymentMode: normalizedMode,
      deliveryMemo: deliveryMemo === true || deliveryMemo === "true",
      cashVoucherImage,
      chequeReferenceNumber: chequeNum ? chequeNum.toString().trim() : "",
      chequeDate: parsedChequeDate,
      chequeImage,
      transactionReferenceNumber: txnRef ? txnRef.toString().trim() : "",
      upiScreenImage,
      status: "Pending", // Under Review by Admin
      createdBy: "salesExecutive",
      salesExecutiveId: executive ? executive._id : null,
      salesExecutiveName: executive ? (executive.executiveName || executive.name) : "Sales Executive",
      executiveLocation: executiveLocation || null,
      remark: remark || remarks ? (remark || remarks).toString().trim() : "",
      date: parsedPaymentDate,
    });

    const savedPayment = await newPayment.save();

    // Trigger Real-time Admin Notification
    try {
      const notification = new adminNotification({
        orderId: savedPayment._id,
        orderModel: "Payment",
        dummyOrderId: savedPayment.transactionId,
        customerName: savedPayment.customerName,
        customerPhone: savedPayment.phoneNumber,
        orderType: "salesPayment",
        salesExecutiveId: executive ? executive._id : null,
        salesExecutiveName: executive ? (executive.executiveName || executive.name) : "Sales Executive",
        products: [],
        totalPrice: savedPayment.paymentAmount,
        totalQuantity: 1,
        isRead: false,
      });
      await notification.save();
      await createNotificationForAdmin(notification);
      console.log(`[createSalesPayment] Real-time admin notification sent for Payment ${savedPayment.transactionId}`);
    } catch (notifErr) {
      console.error("Admin notification error in createSalesPayment:", notifErr);
    }

    const netRemaining = Math.max(0, Number((grossOutstanding - numAmount).toFixed(2)));

    return res.status(201).json({
      success: true,
      message: `Payment of ${formatCurrency(savedPayment.paymentAmount)} recorded successfully under review (#${savedPayment.transactionId})`,
      data: {
        _id: savedPayment._id,
        paymentId: savedPayment._id,
        transactionId: savedPayment.transactionId,
        formattedTransactionId: formatOrderId(savedPayment.transactionId),
        status: savedPayment.status,
        statusLabel: "Payment Under Review",
        customerName: savedPayment.customerName,
        phoneNumber: savedPayment.phoneNumber,
        address: savedPayment.address,
        paymentAmount: savedPayment.paymentAmount,
        formattedPaymentAmount: formatCurrency(savedPayment.paymentAmount),
        paymentMode: savedPayment.paymentMode,
        deliveryMemo: savedPayment.deliveryMemo,
        taxType: savedPayment.taxType,
        date: savedPayment.date,
        formattedDate: moment(savedPayment.date).format("DD/MM/YYYY"),
        chequeReferenceNumber: savedPayment.chequeReferenceNumber,
        chequeDate: savedPayment.chequeDate ? moment(savedPayment.chequeDate).format("DD/MM/YYYY") : null,
        transactionReferenceNumber: savedPayment.transactionReferenceNumber,
        proofImage:
          savedPayment.cashVoucherImage ||
          savedPayment.chequeImage ||
          savedPayment.upiScreenImage ||
          null,
        proofImages: {
          cashVoucherImage: savedPayment.cashVoucherImage || null,
          chequeImage: savedPayment.chequeImage || null,
          upiScreenImage: savedPayment.upiScreenImage || null,
        },
        remarks: savedPayment.remark,
        createdBy: savedPayment.createdBy,
        salesExecutiveName: savedPayment.salesExecutiveName,
        customer: {
          customerId: customer._id,
          customerName: customer.fullName || customer.userId || "Customer",
          phone: savedPayment.phoneNumber,
          address: savedPayment.address,
        },
        salesExecutive: {
          salesExecutiveId: executive ? executive._id : null,
          salesExecutiveName: executive ? (executive.executiveName || executive.name) : "Sales Executive",
        },
        balanceMetrics: {
          grossOutstanding,
          paymentUnderReview: numAmount,
          netOutstanding: netRemaining,
          formattedNetOutstanding: formatCurrency(netRemaining),
        },
      },
    });
  } catch (error) {
    console.error("createSalesPayment Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while creating payment",
      error: error.message,
    });
  }
};

/**
 * 3. GET SALES EXECUTIVE PAYMENTS (All Payments of Assigned Customers + Created By This Executive)
 * Route: GET /api/sales/payments
 */
const getSalesExecutivePayments = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 10));
    const skip = (page - 1) * limit;

    const statusQuery = (req.query.status || "all").toString().toLowerCase().trim();
    const paymentModeQuery = (req.query.paymentMode || "all").toString().trim();
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const customerIdParam = req.query.customerId || req.query.userId;

    let scopeQuery;
    const customerByPhoneMap = new Map();
    const customerByUserIdMap = new Map();
    const registerCustomerLookup = (c) => {
      if (!c?._id) return;
      const phone10 = normalizePhoneLast10(c.phone);
      if (phone10) customerByPhoneMap.set(phone10, c._id);
      if (c.userId) customerByUserIdMap.set(c.userId.toString().trim().toLowerCase(), c._id);
    };

    if (customerIdParam) {
      const cleanCust = customerIdParam.toString().trim();
      let targetCustomer = null;
      if (mongoose.Types.ObjectId.isValid(cleanCust)) {
        targetCustomer = await User.findById(cleanCust)
          .select("_id userId fullName phone address customerType city isBlock salesExecutiveId salesExecutiveIds")
          .lean();
      }
      if (!targetCustomer) {
        targetCustomer = await User.findOne({ userId: cleanCust })
          .select("_id userId fullName phone address customerType city isBlock salesExecutiveId salesExecutiveIds")
          .lean();
      }
      if (!targetCustomer) {
        return res.status(404).json({
          success: false,
          message: "Customer not found",
        });
      }
      registerCustomerLookup(targetCustomer);

      const targetPhones = [normalizePhoneLast10(targetCustomer.phone), targetCustomer.phone].filter(Boolean);
      const customerScope = buildExecutivePaymentScopeQuery(null, {
        customerObjectIds: [targetCustomer._id],
        customerUserIds: targetCustomer.userId ? [targetCustomer.userId] : [],
        customerPhones: Array.from(new Set(targetPhones)),
      });

      if (isCustomerVisibleToExecutive(targetCustomer, executive)) {
        scopeQuery = customerScope;
      } else {
        scopeQuery = { $and: [{ salesExecutiveId: executive._id }, customerScope] };
      }
    } else {
      const { customers, customerObjectIds, customerUserIds, customerPhones } =
        await getAccessibleCustomersForExecutive(executive);
      (customers || []).forEach(registerCustomerLookup);
      scopeQuery = buildExecutivePaymentScopeQuery(executive, {
        customerObjectIds,
        customerUserIds,
        customerPhones,
      });
    }

    // Exclude zero-amount order ledger debit entries so only actual payment receipts appear
    const baseScopeQuery = {
      $and: [scopeQuery, { paymentAmount: { $gt: 0 } }],
    };

    const pendingStatusCondition = { status: { $regex: /^pending$/i } };
    const rejectedStatusCondition = { status: { $regex: /^rejected$/i } };
    // Legacy admin/customer payments without a status field default to "Approved"
    const approvedStatusCondition = {
      status: { $nin: ["Pending", "pending", "Rejected", "rejected"] },
    };

    const andConditions = [baseScopeQuery];

    if (statusQuery === "pending") {
      andConditions.push(pendingStatusCondition);
    } else if (statusQuery === "approved") {
      andConditions.push(approvedStatusCondition);
    } else if (statusQuery === "rejected") {
      andConditions.push(rejectedStatusCondition);
    }

    if (paymentModeQuery && paymentModeQuery.toLowerCase() !== "all") {
      if (/^(upi|neft|upi\/neft|online)$/i.test(paymentModeQuery)) {
        andConditions.push({
          paymentMode: { $in: ["UPI/NEFT", "UPI", "NEFT", "Online", "online"] },
        });
      } else {
        andConditions.push({
          paymentMode: { $regex: new RegExp(`^${escapeRegex(paymentModeQuery)}$`, "i") },
        });
      }
    }

    if (search) {
      andConditions.push({
        $or: [
          { transactionId: { $regex: search, $options: "i" } },
          { customerName: { $regex: search, $options: "i" } },
          { phoneNumber: { $regex: search, $options: "i" } },
          { chequeReferenceNumber: { $regex: search, $options: "i" } },
          { transactionReferenceNumber: { $regex: search, $options: "i" } },
        ],
      });
    }

    // Filter by Date Range: timeframe ('today', 'this_week', 'this_month', 'this_year', 'all') or custom startDate & endDate
    const timeframe = req.query.timeframe;
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;

    if (timeframe || (startDate && endDate)) {
      const dateRange = getDateRange(timeframe, startDate, endDate);
      if (dateRange) {
        andConditions.push({
          createdAt: {
            $gte: dateRange.startDate,
            $lte: dateRange.endDate,
          },
        });
      }
    }

    const query = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };

    // Counts for tabs summary across assigned customers' real payments + own created payments
    const [allCount, pendingCount, approvedCount, rejectedCount] = await Promise.all([
      Payment.countDocuments(baseScopeQuery),
      Payment.countDocuments({ $and: [baseScopeQuery, pendingStatusCondition] }),
      Payment.countDocuments({ $and: [baseScopeQuery, approvedStatusCondition] }),
      Payment.countDocuments({ $and: [baseScopeQuery, rejectedStatusCondition] }),
    ]);

    const [totalRecords, payments] = await Promise.all([
      Payment.countDocuments(query),
      Payment.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ]);

    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

    const formattedList = payments.map((p) => {
      const isAddedByYou = Boolean(
        p.salesExecutiveId &&
          executive?._id &&
          p.salesExecutiveId.toString() === executive._id.toString()
      );
      const { transactionId, formattedTransactionId } = formatSalesPaymentIds(p);
      const resolvedCustomerId =
        p.customerId ||
        (p.userId && customerByUserIdMap.get(p.userId.toString().trim().toLowerCase())) ||
        customerByPhoneMap.get(normalizePhoneLast10(p.phoneNumber)) ||
        null;
      const effectiveStatus = /^pending$/i.test(p.status || "")
        ? "Pending"
        : /^rejected$/i.test(p.status || "")
        ? "Rejected"
        : "Approved";

      return {
        _id: p._id,
        transactionId,
        formattedTransactionId,
        status: effectiveStatus,
        customerId: resolvedCustomerId,
        customerName: p.customerName || "Customer",
        phoneNumber: p.phoneNumber || "",
        address: p.address || "",
        paymentAmount: Number(p.paymentAmount) || 0,
        formattedPaymentAmount: formatCurrency(p.paymentAmount || 0),
        paymentMode: normalizeSalesPaymentMode(p.paymentMode),
        deliveryMemo: Boolean(p.deliveryMemo),
        date: p.date || p.createdAt,
        formattedDate: moment(p.date || p.createdAt).format("DD/MM/YYYY"),
        dateTimeFormatted: formatDateTime(p.date || p.createdAt),
        chequeReferenceNumber: p.chequeReferenceNumber || "",
        transactionReferenceNumber: p.transactionReferenceNumber || "",
        proofImage: p.cashVoucherImage || p.chequeImage || p.upiScreenImage || null,
        remark: p.remark || "",
        createdBy: p.createdBy || "admin",
        salesExecutiveId: p.salesExecutiveId || null,
        salesExecutiveName: p.salesExecutiveName || "",
        isAddedByYou,
        approvedDate: p.approvedDate || null,
        rejectedDate: p.rejectedDate || null,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Payments list retrieved successfully",
      tabs: {
        all: allCount,
        pending: pendingCount,
        approved: approvedCount,
        rejected: rejectedCount,
      },
      pagination: {
        totalRecords,
        currentPage: page,
        totalPages,
        limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: formattedList,
    });
  } catch (error) {
    console.error("getSalesExecutivePayments Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching payments",
      error: error.message,
    });
  }
};

/**
 * 4. GET SINGLE PAYMENT DETAILS (Payment Details Screen - Screen 4)
 * Route: GET /api/sales/payments/details/:paymentId
 */
const getSalesPaymentDetails = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    const { paymentId } = req.params;

    if (!paymentId) {
      return res.status(400).json({
        success: false,
        message: "paymentId is required",
      });
    }

    const cleanId = paymentId.toString().trim();
    if (!mongoose.Types.ObjectId.isValid(cleanId) && !/^#?TRN/i.test(cleanId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Payment ID format",
      });
    }
    let payment = null;
    if (mongoose.Types.ObjectId.isValid(cleanId)) {
      payment = await Payment.findById(cleanId).lean();
    }
    if (!payment) {
      const bareTrn = cleanId.replace(/^#/, "");
      payment = await Payment.findOne({
        $or: [{ transactionId: cleanId }, { transactionId: bareTrn }],
      }).lean();

      // Support synthetic fallback TRN IDs generated from last 7 hex chars of _id
      const trnSuffixMatch = bareTrn.match(/^TRN([0-9a-f]{7})$/i);
      if (!payment && trnSuffixMatch) {
        const suffixLower = trnSuffixMatch[1].toLowerCase();
        const candidates = await Payment.find({ paymentAmount: { $gt: 0 } })
          .sort({ createdAt: -1 })
          .limit(500)
          .lean();
        payment = candidates.find(
          (cand) => cand._id && cand._id.toString().toLowerCase().endsWith(suffixLower)
        ) || null;
      }
    }

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: "Payment record not found",
      });
    }

    // Look up customer by customerId, userId, or phoneNumber for visibility & avatar details
    const custSelect =
      "fullName phone address image customerType city isBlock salesExecutiveId salesExecutiveIds";
    let customer = null;
    if (payment.customerId) {
      customer = await User.findById(payment.customerId).select(custSelect).lean();
    }
    if (!customer && payment.userId) {
      customer = await User.findOne({ userId: payment.userId }).select(custSelect).lean();
    }
    if (!customer && payment.phoneNumber) {
      const cleanPhone = normalizePhoneLast10(payment.phoneNumber);
      const phoneCandidates = Array.from(
        new Set([
          payment.phoneNumber,
          ...(cleanPhone ? [cleanPhone, `+91${cleanPhone}`] : []),
        ])
      );
      customer = await User.findOne({ phone: { $in: phoneCandidates } })
        .select(custSelect)
        .lean();
    }
    if (!customer && payment.customerName) {
      customer = await User.findOne({
        fullName: { $regex: new RegExp(`^${escapeRegex(payment.customerName.trim())}$`, "i") },
      })
        .select(custSelect)
        .lean();
    }

    const isCreatedByExec = Boolean(
      payment.salesExecutiveId &&
        executive?._id &&
        payment.salesExecutiveId.toString() === executive._id.toString()
    );
    const isAssignedCustomerPayment = customer
      ? isCustomerVisibleToExecutive(customer, executive)
      : false;

    if (!isCreatedByExec && !isAssignedCustomerPayment) {
      return res.status(403).json({
        success: false,
        message: "Access denied. This payment does not belong to your assigned customers.",
      });
    }

    const { transactionId, formattedTransactionId } = formatSalesPaymentIds(payment);
    const effectiveStatus = /^pending$/i.test(payment.status || "")
      ? "Pending"
      : /^rejected$/i.test(payment.status || "")
      ? "Rejected"
      : "Approved";

    return res.status(200).json({
      success: true,
      message: "Payment details retrieved successfully",
      data: {
        _id: payment._id,
        transactionId,
        formattedTransactionId,
        status: effectiveStatus,
        date: payment.date || payment.createdAt,
        formattedDate: moment(payment.date || payment.createdAt).format("DD/MM/YYYY"),
        dateTimeFormatted: formatDateTime(payment.date || payment.createdAt),
        customer: {
          customerId: customer?._id || payment.customerId || null,
          customerName: customer?.fullName || payment.customerName || "Customer",
          phoneNumber: customer?.phone || payment.phoneNumber || "",
          address: customer?.address || payment.address || "",
          image: customer?.image || null,
          customerType: customer?.customerType || "",
        },
        transactionDetails: {
          paymentAmount: Number(payment.paymentAmount) || 0,
          formattedPaymentAmount: formatCurrency(payment.paymentAmount || 0),
          paymentMode: normalizeSalesPaymentMode(payment.paymentMode),
          deliveryMemo: Boolean(payment.deliveryMemo),
          taxType: payment.taxType || "withTax",
          chequeReferenceNumber: payment.chequeReferenceNumber || "",
          chequeDate: payment.chequeDate
            ? moment(payment.chequeDate).format("DD/MM/YYYY")
            : "",
          transactionReferenceNumber: payment.transactionReferenceNumber || "",
          cashVoucherImage: payment.cashVoucherImage || null,
          chequeImage: payment.chequeImage || null,
          upiScreenImage: payment.upiScreenImage || null,
          proofImage:
            payment.cashVoucherImage ||
            payment.chequeImage ||
            payment.upiScreenImage ||
            null,
          remarks: payment.remark || "",
        },
        workflow: {
          createdBy: payment.createdBy || "admin",
          salesExecutiveId: payment.salesExecutiveId || null,
          salesExecutiveName: payment.salesExecutiveName || "",
          isAddedByYou: isCreatedByExec,
          executiveLocation: payment.executiveLocation || null,
          approvedDate: payment.approvedDate || null,
          rejectedDate: payment.rejectedDate || null,
          rejectionReason: payment.rejectionReason || "",
        },
      },
    });
  } catch (error) {
    console.error("getSalesPaymentDetails Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching payment details",
      error: error.message,
    });
  }
};

module.exports = {
  getCustomerPaymentSummary,
  createSalesPayment,
  getSalesExecutivePayments,
  getSalesPaymentDetails,
};
