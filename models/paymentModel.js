const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const paymentSchema = new mongoose.Schema(
  {
    customerName: {
      type: String,
      required: true,
    },
    phoneNumber: {
      type: String,
      required: true,
      validate: {
        validator: function(v) {
          return /^\d{10}$/.test(v);
        },
        message: props => `${props.value} is not a valid phone number!`
      }
    },
    address: {
      type: String,
      default: "",
    },
    paymentAmount: {
      type: Number,
      min: [0, "Payment amount cannot be negative"]
    },
    orderId: {
      type: Schema.Types.ObjectId,
      ref: "Order",
    },
    ordersPendingAmount: {
      type: Number,
      min: [0, "Orders pending amount cannot be negative"]
    },
    taxType: {
      type: String,
      enum: ["withTax", "withoutTax"],
      default: "withTax",
    },
    paymentMode: {
      type: String,
      enum: ["Cash", "Online"],
    },
    remark: {
      type: String,
      default: "",
    },
    date: {
      type: Date,
      default: Date.now,
    }
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Payment", paymentSchema);