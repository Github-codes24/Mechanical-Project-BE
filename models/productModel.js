const mongoose = require("mongoose");

// Product model schema for customer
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
    hsnCode: {
      type: String,
      default: "8708",
      trim: true,
    },
    unitPerBox: {
      type: Number,
      default: 1,
      min: 1,
    },
    model: {
      type: String,
      default: null,
    },
    category: {
      type: String,
      default: null,
      trim: true,
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      default: null,
    },
    brand: {
      type: String,
      default: null,
      trim: true,
    },
    brandId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Brand",
      default: null,
    },
    subCategory: {
      type: String,
      default: null,
      trim: true,
    },
    subCategoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SubCategory",
      default: null,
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

    // Wholesaler Pricing (थोक विक्रेता दरें)
    wholesalerTaxInvoicePrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    wholesalerTaxInvoiceDiscount: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    wholesalerTaxInvoiceAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    wholesalerDeliveryNotePrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    wholesalerDeliveryNoteDiscount: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    wholesalerDeliveryNoteAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Retailer Pricing (खुदरा विक्रेता दरें)
    retailerTaxInvoicePrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    retailerTaxInvoiceDiscount: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    retailerTaxInvoiceAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    retailerDeliveryNotePrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    retailerDeliveryNoteDiscount: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    retailerDeliveryNoteAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    deliveryCharge: {
      type: Number,
      min: 0,
      default: 0,
    },
    supplierProductId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SupplierProduct",
      default: null,
    },
    isVisible: {
      type: Boolean,
      default: true,
    },
    isTopSelling: {
      type: Boolean,
      default: false,
      index: true,
    },
    points: {
      type: Number,
      min: 0,
      default: 0,
    },
    stock: {
      type: Number,
      min: 0,
      default: 0,
    },
    damagedStock: {
      type: Number,
      min: 0,
      default: 0,
    },
    minSafetyStock: {
      type: Number,
      min: 0,
      default: null,
    },
    isConfigured: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

const Product = mongoose.model("Product", productSchema);

module.exports = Product;
