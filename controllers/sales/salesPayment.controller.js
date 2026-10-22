const mongoose = require("mongoose");
const moment = require("moment");
const User = require("../../models/userModel");
const Payment = require("../../models/paymentModel");
const adminNotification = require("../../models/adminNotificationModel");
const generateTransactionId = require("../../utils/generateTransactionId");
const { createNotificationForAdmin } = require("../../utils/socketHandler");
const { formatCurrency, formatOrderId, formatDateTime, getDateRange } = require("./salesDashboard.controller");
const { resolveExecutiveLocation } = require("../../utils/trackingHelper");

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

    const withTax = Number(customer.totalWithTaxOrdersPendingAmount || 0);
    const withoutTax = Number(customer.totalWithoutTaxOrdersPendingAmount || 0);
    const grossOutstanding = Number((withTax + withoutTax).toFixed(2));

    // Calculate all payments currently under review for this customer
    const pendingPayments = await Payment.find({
      phoneNumber: customer.phone,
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
      paymentMode,
      date,
      taxType,
      deliveryMemo,
      chequeReferenceNumber,
      chequeDate,
      transactionReferenceNumber,
      remark,
      remarks,
    } = req.body;

    const targetCustomerId = customerId || userId;
    if (!targetCustomerId) {
      return res.status(400).json({
        success: false,
        message: "Customer ID (customerId or userId) is required",
      });
    }

    const cleanCustId = targetCustomerId.toString().trim();
    if (!mongoose.Types.ObjectId.isValid(cleanCustId) && !/^CUST-\d+$/i.test(cleanCustId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Customer ID format",
      });
    }

    // Amount validation
    const numAmount = Number(paymentAmount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Payment amount must be a valid number greater than 0",
      });
    }

    // Payment Mode validation
    const cleanMode = (paymentMode || "").toString().trim();
    let normalizedMode = "Cash";
    if (/^cheque$/i.test(cleanMode)) {
      normalizedMode = "Cheque";
    } else if (/^upi|neft|upi\/neft$/i.test(cleanMode)) {
      normalizedMode = "UPI/NEFT";
    } else if (/^cash$/i.test(cleanMode)) {
      normalizedMode = "Cash";
    } else {
      return res.status(400).json({
        success: false,
        message: "Invalid paymentMode. Must be Cash, Cheque, or UPI/NEFT",
      });
    }

    // Mode-specific validation
    if (normalizedMode === "Cheque") {
      if (!chequeReferenceNumber || !chequeReferenceNumber.toString().trim()) {
        return res.status(400).json({
          success: false,
          message: "Cheque Reference Number is required for Cheque payment mode",
        });
      }
      if (!chequeDate) {
        return res.status(400).json({
          success: false,
          message: "Cheque Date is required for Cheque payment mode",
        });
      }
    }

    if (normalizedMode === "UPI/NEFT") {
      if (!transactionReferenceNumber || !transactionReferenceNumber.toString().trim()) {
        return res.status(400).json({
          success: false,
          message: "Transaction Reference Number is required for UPI/NEFT payment mode",
        });
      }
    }

    let customer = null;
    if (mongoose.Types.ObjectId.isValid(cleanCustId)) {
      customer = await User.findById(cleanCustId);
    }
    if (!customer) {
      customer = await User.findOne({ userId: cleanCustId });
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
        message: "This customer account is blocked and cannot make payments",
      });
    }

    const withTax = Number(customer.totalWithTaxOrdersPendingAmount || 0);
    const withoutTax = Number(customer.totalWithoutTaxOrdersPendingAmount || 0);
    const grossOutstanding = Number((withTax + withoutTax).toFixed(2));

    if (grossOutstanding <= 0) {
      return res.status(400).json({
        success: false,
        message: "Customer currently has zero outstanding balance",
      });
    }

    if (numAmount > grossOutstanding) {
      return res.status(400).json({
        success: false,
        message: `Payment amount (${formatCurrency(numAmount)}) exceeds customer's total outstanding balance of ${formatCurrency(grossOutstanding)}`,
      });
    }

    // File attachments handling
    let cashVoucherImage = null;
    let chequeImage = null;
    let upiScreenImage = null;

    if (req.files) {
      if (req.files.cashVoucherImage?.[0]?.path) cashVoucherImage = req.files.cashVoucherImage[0].path;
      else if (req.files.voucherImage?.[0]?.path) cashVoucherImage = req.files.voucherImage[0].path;

      if (req.files.chequeImage?.[0]?.path) chequeImage = req.files.chequeImage[0].path;
      else if (req.files.chequeLeaf?.[0]?.path) chequeImage = req.files.chequeLeaf[0].path;

      if (req.files.upiScreenImage?.[0]?.path) upiScreenImage = req.files.upiScreenImage[0].path;
      else if (req.files.upiScreen?.[0]?.path) upiScreenImage = req.files.upiScreen[0].path;
      else if (req.files.transactionImage?.[0]?.path) upiScreenImage = req.files.transactionImage[0].path;
      else if (req.files.image?.[0]?.path) {
        if (normalizedMode === "Cash") cashVoucherImage = req.files.image[0].path;
        else if (normalizedMode === "Cheque") chequeImage = req.files.image[0].path;
        else upiScreenImage = req.files.image[0].path;
      }
    }

    // Determine taxType
    let targetTaxType = "withTax";
    if (taxType === "withoutTax" || req.body.withoutTax === "true" || req.body.withoutTax === true) {
      targetTaxType = "withoutTax";
    } else if (withTax <= 0 && withoutTax > 0) {
      targetTaxType = "withoutTax";
    }

    // Generate unique transaction ID
    const transactionId = await generateTransactionId();

    // Resolve Executive GPS Location & Full Address
    const executiveLocation = await resolveExecutiveLocation(executive?._id, req.body, req.headers);

    const newPayment = new Payment({
      transactionId,
      customerName: customer.fullName || customer.userId || "Customer",
      phoneNumber: customer.phone,
      address: customer.address || "",
      paymentAmount: numAmount,
      taxType: targetTaxType,
      paymentMode: normalizedMode,
      deliveryMemo: deliveryMemo === true || deliveryMemo === "true",
      cashVoucherImage,
      chequeReferenceNumber: chequeReferenceNumber ? chequeReferenceNumber.toString().trim() : "",
      chequeDate: chequeDate ? new Date(chequeDate) : null,
      chequeImage,
      transactionReferenceNumber: transactionReferenceNumber ? transactionReferenceNumber.toString().trim() : "",
      upiScreenImage,
      status: "Pending", // Under Review by Admin
      createdBy: "salesExecutive",
      salesExecutiveId: executive ? executive._id : null,
      salesExecutiveName: executive ? executive.executiveName : "Sales Executive",
      executiveLocation: executiveLocation || null,
      remark: remark || remarks ? (remark || remarks).toString().trim() : "",
      date: date ? new Date(date) : new Date(),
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
        salesExecutiveName: executive ? executive.executiveName : "Sales Executive",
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

    return res.status(201).json({
      success: true,
      message: "Payment successfully submitted! It is now under review by admin.",
      data: {
        _id: savedPayment._id,
        transactionId: savedPayment.transactionId,
        formattedTransactionId: formatOrderId(savedPayment.transactionId),
        status: savedPayment.status,
        customerName: savedPayment.customerName,
        phoneNumber: savedPayment.phoneNumber,
        address: savedPayment.address,
        paymentAmount: savedPayment.paymentAmount,
        formattedPaymentAmount: formatCurrency(savedPayment.paymentAmount),
        paymentMode: savedPayment.paymentMode,
        deliveryMemo: savedPayment.deliveryMemo,
        date: savedPayment.date,
        formattedDate: moment(savedPayment.date).format("DD/MM/YYYY"),
        chequeReferenceNumber: savedPayment.chequeReferenceNumber,
        chequeDate: savedPayment.chequeDate,
        transactionReferenceNumber: savedPayment.transactionReferenceNumber,
        proofImage:
          savedPayment.cashVoucherImage ||
          savedPayment.chequeImage ||
          savedPayment.upiScreenImage ||
          null,
        remarks: savedPayment.remark,
        createdBy: savedPayment.createdBy,
        salesExecutiveName: savedPayment.salesExecutiveName,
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
 * 3. GET SALES EXECUTIVE PAYMENTS (Payment List Screen with Tabs & Search)
 * Route: GET /api/sales/payments
 * User Rule: "payment added by him hi dikhege all nhi"
 */
const getSalesExecutivePayments = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 10));
    const skip = (page - 1) * limit;

    const statusQuery = (req.query.status || "all").toString().toLowerCase().trim();
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

    // Strictly filter payments created by this logged-in executive
    const query = {
      salesExecutiveId: executive._id,
    };

    if (statusQuery === "pending") {
      query.status = "Pending";
    } else if (statusQuery === "approved") {
      query.status = "Approved";
    } else if (statusQuery === "rejected") {
      query.status = "Rejected";
    }

    if (search) {
      query.$or = [
        { transactionId: { $regex: search, $options: "i" } },
        { customerName: { $regex: search, $options: "i" } },
        { phoneNumber: { $regex: search, $options: "i" } },
        { chequeReferenceNumber: { $regex: search, $options: "i" } },
        { transactionReferenceNumber: { $regex: search, $options: "i" } },
      ];
    }

    // Filter by Date Range: timeframe ('today', 'this_week', 'this_month', 'this_year', 'all') or custom startDate & endDate
    const timeframe = req.query.timeframe;
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;

    if (timeframe || (startDate && endDate)) {
      const dateRange = getDateRange(timeframe, startDate, endDate);
      if (dateRange) {
        query.createdAt = {
          $gte: dateRange.startDate,
          $lte: dateRange.endDate,
        };
      }
    }

    // Counts for tabs summary
    const [allCount, pendingCount, approvedCount, rejectedCount] = await Promise.all([
      Payment.countDocuments({ salesExecutiveId: executive._id }),
      Payment.countDocuments({ salesExecutiveId: executive._id, status: "Pending" }),
      Payment.countDocuments({ salesExecutiveId: executive._id, status: "Approved" }),
      Payment.countDocuments({ salesExecutiveId: executive._id, status: "Rejected" }),
    ]);

    const [totalRecords, payments] = await Promise.all([
      Payment.countDocuments(query),
      Payment.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ]);

    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

    const formattedList = payments.map((p) => ({
      _id: p._id,
      transactionId: p.transactionId || `#TRN${p._id.toString().slice(-7).toUpperCase()}`,
      formattedTransactionId: formatOrderId(p.transactionId || p._id.toString().slice(-7).toUpperCase()),
      status: p.status || "Approved",
      customerName: p.customerName || "Customer",
      phoneNumber: p.phoneNumber || "",
      address: p.address || "",
      paymentAmount: p.paymentAmount || 0,
      formattedPaymentAmount: formatCurrency(p.paymentAmount || 0),
      paymentMode: p.paymentMode || "Cash",
      deliveryMemo: Boolean(p.deliveryMemo),
      date: p.date || p.createdAt,
      formattedDate: moment(p.date || p.createdAt).format("DD/MM/YYYY"),
      dateTimeFormatted: formatDateTime(p.date || p.createdAt),
      chequeReferenceNumber: p.chequeReferenceNumber || "",
      transactionReferenceNumber: p.transactionReferenceNumber || "",
      proofImage: p.cashVoucherImage || p.chequeImage || p.upiScreenImage || null,
      remark: p.remark || "",
      approvedDate: p.approvedDate || null,
      rejectedDate: p.rejectedDate || null,
    }));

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
      payment = await Payment.findOne({ transactionId: cleanId }).lean();
    }

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: "Payment record not found",
      });
    }

    // Security check: ensure payment was created by this logged-in sales executive
    if (
      payment.salesExecutiveId &&
      payment.salesExecutiveId.toString() !== executive._id.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You can only view payments created by you.",
      });
    }

    // Find customer for avatar / details
    const customer = await User.findOne({ phone: payment.phoneNumber })
      .select("fullName phone address image customerType")
      .lean();

    return res.status(200).json({
      success: true,
      message: "Payment details retrieved successfully",
      data: {
        _id: payment._id,
        transactionId: payment.transactionId || `#TRN${payment._id.toString().slice(-7).toUpperCase()}`,
        formattedTransactionId: formatOrderId(payment.transactionId || payment._id.toString().slice(-7).toUpperCase()),
        status: payment.status || "Approved",
        date: payment.date || payment.createdAt,
        formattedDate: moment(payment.date || payment.createdAt).format("DD/MM/YYYY"),
        dateTimeFormatted: formatDateTime(payment.date || payment.createdAt),
        customer: {
          customerName: customer?.fullName || payment.customerName || "Customer",
          phoneNumber: customer?.phone || payment.phoneNumber || "",
          address: customer?.address || payment.address || "",
          image: customer?.image || null,
          customerType: customer?.customerType || "",
        },
        transactionDetails: {
          paymentAmount: payment.paymentAmount || 0,
          formattedPaymentAmount: formatCurrency(payment.paymentAmount || 0),
          paymentMode: payment.paymentMode || "Cash",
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
          createdBy: payment.createdBy,
          salesExecutiveId: payment.salesExecutiveId,
          salesExecutiveName: payment.salesExecutiveName,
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
