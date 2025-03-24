
 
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
  },
  mobile: {
    type: String,
    trim: true,
  },
  products: [
    {
      product: {
        type: String,
        required: true,
      },
      quantity: {
        type: Number,
        required: true,
        min: 1,
      },
      tax: {
        type: Number,
        required: true,
        min: 0,
      },
      amount: {
        type: Number,
        required: true,
        min: 0,
      },
    },
  ],
  orders: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
    },
  ],
  totalAmount: {
    type: Number,
    required: true,
    default: 0,
  },
  amountPaid: {
    type: Number,
    required: true,
    default: 0,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});
 
// Calculate total amount before saving
SupplierSchema.pre("save", function (next) {
  let total = 0;
  if (this.products && this.products.length > 0) {
    this.products.forEach((product) => {
      const subtotal = product.amount;
      const taxAmount = subtotal * (product.tax / 100);
      total += subtotal + taxAmount;
    });
  }
  this.totalAmount = total;
  next();
});
 
const Supplier = mongoose.model("Supplier", SupplierSchema);
 
module.exports=  Supplier;