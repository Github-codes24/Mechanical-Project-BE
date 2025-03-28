const mongoose = require("mongoose");
 
const dummyOrderSchema = new mongoose.Schema(
  {
    dummyOrderId: {
      type: String,
      required: true,
    },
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
    deliveryDetails: {
      type: {
        name: {
          type: String,
        },
        address: {
          type: String,
        },
        phone: {
          type: String,
        },
        email: {
          type: String,
        },
      },
      required: true,
    },
    totalProductsAmount: {
      type: Number,
      required: true,
      default: 0, // Default value for total price
    },
    deliveryCharge: {
      type: Number,
      required: true,
      default: 0, // Default value for total items
    },
    totalPayableAmout: {
      type: Number,
      required: true,
      default: 0,
    },
  },
  { timestamps: true }
);
 
const dummyOrder = mongoose.model("dummyOrder", dummyOrderSchema);
module.exports = dummyOrder;