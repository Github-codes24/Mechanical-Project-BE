const mongoose = require("mongoose");
 
const adminNotificationSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: "orderModel",
    },
    orderModel: {
      type: String,
      default: "Order",
      enum: ["Order", "SalesOrder", "Payment", "User"],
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
      required:true
    },
    totalQuantity:{
      type:Number,
      required:true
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