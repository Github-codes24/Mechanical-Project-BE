const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const paymentSchema = new mongoose.Schema(
  {
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    userId: {
      type: String,
      default: "",
      index: true,
    },
    customerName: {
      type: String,
      required: true,
    },
    phoneNumber: {
      type: String,
      required: true,
      set: (v) => {
        if (!v) return v;
        const clean = v.toString().replace(/^\+91/, "").replace(/\D/g, "");
        return clean.length >= 10 ? clean.slice(-10) : clean;
      },
      validate: {
        validator: function(v) {
          if (!v) return false;
          const clean = v.toString().replace(/^\+91/, "").replace(/\D/g, "");
          return clean.length >= 10;
        },
        message: props => `${props.value} is not a valid phone number!`
      }
    },
    address: {
      type: String,
      default: "",
    },
    transactionId: {
      type: String,
      sparse: true,
      index: true,
    },
    paymentAmount: {
      type: Number,
      min: [0, "Payment amount cannot be negative"]
    },
    orderId: {
      type: String,
    },
    ordersPendingAmount: {
      type: Number,
      min: [0, "Orders pending amount cannot be negative"]
    },
    taxType: {
      type: String,
      enum: ["withTax", "withoutTax"],
      default: "withTax",
    },
    paymentMode: {
      type: String,
      enum: ["Cash", "Online", "Cheque", "UPI/NEFT", "UPI", "NEFT"],
      default: "Cash",
    },
    deliveryMemo: {
      type: Boolean,
      default: false,
    },
    // Mode-specific proof & reference fields
    cashVoucherImage: {
      type: String,
      default: null,
    },
    chequeReferenceNumber: {
      type: String,
      default: "",
    },
    chequeDate: {
      type: Date,
      default: null,
    },
    chequeImage: {
      type: String,
      default: null,
    },
    transactionReferenceNumber: {
      type: String,
      default: "",
    },
    upiScreenImage: {
      type: String,
      default: null,
    },
    // Workflow tracking: Admin entries default to "Approved", Sales entries to "Pending"
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Approved",
      index: true,
    },
    createdBy: {
      type: String,
      enum: ["admin", "salesExecutive"],
      default: "admin",
    },
    salesExecutiveId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SalesExecutive",
      default: null,
      index: true,
    },
    salesExecutiveName: {
      type: String,
      default: "",
    },
    executiveLocation: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      address: { type: String, default: "" },
      capturedAt: { type: Date, default: null },
    },
    approvedDate: {
      type: Date,
      default: null,
    },
    rejectedDate: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      default: "",
    },
    statusActionBy: {
      adminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
      adminName: { type: String, default: "" },
    },
    remark: {
      type: String,
      default: "",
    },
    date: {
      type: Date,
      default: Date.now,
    },
    receiptNo: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    paymentSlipUrl: {
      type: String,
      default: null,
    },
    paymentSlipPublicId: {
      type: String,
      default: null,
    },
    paymentSlipGeneratedAt: {
      type: Date,
      default: null,
    },
    paymentSlipConfigSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    paymentSlipOverrides: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Payment", paymentSchema);