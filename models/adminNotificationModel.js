const mongoose = require("mongoose");
 
const adminNotificationSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      required: false,
      refPath: "orderModel",
    },
    orderModel: {
      type: String,
      default: "Order",
      enum: ["Order", "SalesOrder", "Payment", "User", "Product"],
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      default: null,
    },
    productName: {
      type: String,
      default: "",
    },
    category: {
      type: String,
      default: "",
    },
    currentStock: {
      type: Number,
      default: 0,
    },
    minSafetyStock: {
      type: Number,
      default: null,
    },
    stockStatus: {
      type: String,
      default: "Low Stock",
    },
    title: {
      type: String,
      default: "",
    },
    message: {
      type: String,
      default: "",
    },
    salesExecutiveId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SalesExecutive",
      default: null,
    },
    salesExecutiveName: {
      type: String,
      default: "",
    },
    products: {
      type: [
        {
          productId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Product", // Reference to the Product model
            required: true,
          },
          name: {
            type: String,
            required: true,
          },
          quantity: {
            type: Number,
            required: true,
            min: 1,
          },
          price:{
            type: Number,
            required: true,
          }
        },
      ],
      default: [],
    },
    totalPrice:{
      type:Number,
      default: 0,
    },
    totalQuantity:{
      type:Number,
      default: 0,
    },
    dummyOrderId: {
      type: String,
      default: "",
    },
    customerName: {
      type: String,
      default: "",
    },
    customerPhone: {
      type: String,
      default: "",
    },
    orderType: {
      type: String,
      default: "appOrder",
    },
    isRead: {
      type: Boolean,
      required: true,
      default: false,
    },
  },
  { timestamps: true }
);
 
const AdminNotification = mongoose.model(
  "adminNotification",
  adminNotificationSchema
);
module.exports = AdminNotification;