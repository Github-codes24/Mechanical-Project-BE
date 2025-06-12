const mongoose = require("mongoose");

const supplierSchema = new mongoose.Schema(
  {
    supplier_name: {
      type: String,
      trim: true,
      required: true,
    },
    supplier_Mobile: {
      type: String,
      trim: true,
      unique: true,
      required: true,
    },
    supplier_email: {
      type: String,
    //   unique: true,
      trim: true,
    },
    supplier_address: {
      type: String,
      trim: true,
      required: true,
    },
    gstNumber: {
      type: String,
      trim: true,
      default: null,
    },
    totalWithTaxOrdersPendingAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    totalWithoutTaxOrdersPendingAmount: {
      type: Number,
      default: 0,
      min: 0
    },
  },
  { timestamps: true }
);

const Supplier = mongoose.model("Supplier", supplierSchema);
module.exports = Supplier;
