const mongoose = require("mongoose");

const SupplierSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "Supplier name is required"],
    trim: true,
  },
  email: {
    type: String,
    trim: true,
    match: [
      /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
      "Please enter a valid email address",
    ],
    default: null,
  },
  mobile: {
    type: String,
    trim: true,
    default: null,
  },
  products: [
    {
      product: {
        type: String,
        
      },
      quantity: {
        type: Number,
        default: 1,
        min: 1,
      },
      tax: {
        type: Number,
        default: 0,
        min: 0,
      },
      amount: {
        type: Number,
       default: 0,
        min: 0,
      },
      date: {
        type: Date,
        default: Date.now, // Corrected
      },
    },
  ],

  totalAmount: {
    type: Number,
    required: true,
    default: 0,
  },
  amountPaid: {
    type: [
      {
        amount: {
          type: Number,
          required: true,
        },
        date: {
          type: Date,
          default: Date.now,  
        },
      },
    ],
    default: [], // Corrected placement
  },
  pendingAmount: {
    type: Number,
    required: true,
    default: 0,
  },
  createdAt: {
    type: Date,
    default: Date.now, // Corrected
  },
});

const Supplier = mongoose.model("Supplier", SupplierSchema);

module.exports = Supplier;
