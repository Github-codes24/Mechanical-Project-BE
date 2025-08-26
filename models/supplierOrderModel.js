const mongoose = require("mongoose");
const Schema = mongoose.Schema;

// Order Schema - now with supplier as a reference
const OrderSchema = new Schema(
  {
    // Single supplier reference field
    orderId: {
      type: String,
      required: true,
      unique: true,
    },
    invoiceNumber: {
      type: String,
    },
    date: {
      type: Date,
      default: Date.now,
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: "Supplier",
      required: true,
    },
    supplierName: {
      type: String,
      default: null,
    },
    supplierMobile: {
      type: String,
      default: null,
    },
    supplierEmail: {
      type: String,
      default: null,
    },
    supplierAddress: {
      type: String,
      default: null,
    },
    products: [
      {
        productId: {
          type: Schema.Types.ObjectId,
          ref: "supplierProduct",
        },
        productName: {
          type: String,
          required: true,
          trim: true,
        },
        quantity: {
          type: Number,
          required: true,
          min: 1,
        },
        amount: {
          type: Number,
          required: true,
          min: 0,
        },
        remark: {
          type: String,
          // default: null,
        },
        productsTotalAmount: {
          type: Number,
          required: true,
          min: 0,
          default: 0,
        },
        withoutTax: {
          type: Boolean,
          default: false,
        },
        totalAmountWithTax: {
          type: Number,
          required: true,
          min: 0,
        },
        totalAmountWithOutTax: {
          type: Number,
          required: true,
          min: 0,
        },
        taxPercentage: {
          type: Number,
          default: 0,
          min: 0,
        },
      },
    ],

    // Payment Information (Image 3)
    totalAmount: {
      type: Number,
      required: true,
      default: 0,
    },
    paymentInstallments: [
      {
        amount: {
          type: Number,
          required: true,
          min: 0,
        },
        date: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    amountPaid: {
      type: Number,
      default: 0,
    },
    outstandingAmount: {
      type: Number,
      default: 0,
    },
    orderRemark: {
      type: String,
    },
  },
  { timestamps: true }
);

const SupplierOrder = mongoose.model("SupplierOrder", OrderSchema);

module.exports = SupplierOrder;
