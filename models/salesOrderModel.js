const mongoose = require("mongoose");

const salesOrderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    salesExecutiveId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SalesExecutive",
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    products: [
      {
        productId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Product",
          required: true,
        },
        name: {
          type: String,
          required: true,
          trim: true,
        },
        quantity: {
          type: Number,
          required: true,
          min: 1,
        },
        amount: {
          type: Number,
          required: true,
          min: 0,
        },
        productsTotalAmount: {
          type: Number,
          required: true,
          min: 0,
        },
        image: {
          type: [String],
          default: [],
        },
        category: {
          type: String,
          default: null,
        },
        tax: {
          type: Number,
          default: 0,
        },
        hsnCode: {
          type: String,
          default: "8708",
        },
        box: {
          type: Number,
          default: 1,
          min: 1,
        },
        discount: {
          type: Number,
          default: 0,
        },
        description: {
          type: String,
          default: "",
        },
        totalAmountWithTax: {
          type: Number,
          default: 0,
        },
        totalAmountWithOutTax: {
          type: Number,
          default: 0,
        },
        withoutTax: {
          type: Boolean,
          default: false,
        },
        remark: {
          type: String,
          default: "",
        },
      },
    ],
    deliveryDetails: {
      name: {
        type: String,
        trim: true,
      },
      phone: {
        type: String,
        trim: true,
      },
      address: {
        type: String,
        trim: true,
      },
      email: {
        type: String,
        trim: true,
      },
      city: {
        type: String,
        default: "",
      },
      pincode: {
        type: String,
        default: "",
      },
      state: {
        type: String,
        default: "Maharashtra",
      },
      gstin: {
        type: String,
        default: "URP",
      },
    },
    transportDetails: {
      transportName: {
        type: String,
        default: "",
      },
      transportMode: {
        type: String,
        default: "Road",
      },
      vehicleNo: {
        type: String,
        default: "",
      },
      reverseCharge: {
        type: String,
        default: "No",
      },
    },
    subTotal: {
      type: Number,
      required: true,
      min: 0,
    },
    discountPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    paidAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    pendingAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    deliveryCharge: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
      index: true,
    },
    taxType: {
      type: String,
      enum: ["withTax", "withoutTax"],
      default: "withTax",
    },
    paymentMode: {
      type: String,
      default: "Cash",
    },
    rejectionReason: {
      type: String,
      default: "",
      trim: true,
    },
    confirmedOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
    },
    orderRemark: {
      type: String,
      default: "",
      trim: true,
    },
    executiveLocation: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      address: { type: String, default: "" },
      capturedAt: { type: Date, default: null },
    },
    date: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

salesOrderSchema.index({
  orderId: "text",
  "deliveryDetails.name": "text",
  "deliveryDetails.phone": "text",
  "deliveryDetails.address": "text",
});

const SalesOrder = mongoose.model("SalesOrder", salesOrderSchema);
module.exports = SalesOrder;
