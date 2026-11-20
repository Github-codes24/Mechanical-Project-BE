const mongoose = require("mongoose");

// Product model schema for supplier
const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    tax: {
      type: Number,
      min: 0,
      default: 0,
    
    },
    model: {
      type: String,
      default:null
    },
    category: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      trim: true,
      default: "",
    },
    image: {
      type: [
        {
          type: String,
        },
      ],
      default: [],
    },
    discount: {
      type: Number,
      default: 0,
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
    deliveryCharge: {
      type: Number,
      min: 0,
      default: 0,
    },
 
    quantity: {
      type: Number,
      min: 0,
      default: 0,
    },
 
    points: {
      type: Number,
      min: 0,
      default: 0,
    },
  },
  { timestamps: true }
);
 
const SupplierProduct = mongoose.model("supplierProduct", productSchema);
 
module.exports = SupplierProduct;