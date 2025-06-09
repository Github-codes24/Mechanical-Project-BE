const mongoose = require('mongoose');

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
    required: true,
    min: 0
  },
  ordersPendingAmount: {
    type: Number,
    min: 0,
    default: 0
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