const mongoose = require("mongoose");
 
const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User", // Reference to the User model
      required: true,
    },
    products: {
      type: [
        {
          productId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Product", // Reference to the Product model
            required: true,
          },
          quantity: {
            type: Number,
            required: true,
            min: 1,
          },
        },
      ],
      required: true,
      validate: {
        validator: function (value) {
          return Array.isArray(value) && value.length > 0; // Ensure array length is at least 1
        },
        message: "Products array must contain at least one product.",
      },
    },
    status: {
      type: String,
      enum: ["Pending", "Completed", "Canceled"],
      required: true,
    },
    totalAmount: {
      type: Number,
      required: true,
      default: 0, // Default value for total price
    },
    paidAmount: {
      type: Number,
      required: true,
      default: 0, // Default value for total items
    },
    pendingAmount: {
      type: Number,
      required: true,
      default: 0, // Default value for total items
    },
  },
  { timestamps: true }
);
 
const Order = mongoose.model("Order", orderSchema);
module.exports = Order;