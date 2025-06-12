const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const supplierPaymentSchema = new mongoose.Schema({
  supplierName: {
    type: String,
    required: true
  },
  phoneNumber: {
    type: String,
    required: true
  },
  address: {
    type: String,
    default: ""
  },
  paymentAmount: {
    type: Number,
    min: 0
  },
  orderId: {
    type: Schema.Types.ObjectId,
    ref: "SupplierOrder",
  },
  ordersPendingAmount: {
    type: Number,
    min: 0,
    default: 0
  },
  taxType: {
    type: String,
    enum: ["withTax", "withoutTax"],
    default: "withTax",
  },
  paymentMode: {
    type: String,
    enum: ['Cash', 'Online']
  },
  remark: {
    type: String,
    default: ""
  },
  invoiceNumber: {
    type: String,
  },
  date: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

const SupplierPayment = mongoose.model('SupplierPayment', supplierPaymentSchema);

module.exports = SupplierPayment; 