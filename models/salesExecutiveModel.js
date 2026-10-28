const mongoose = require("mongoose");

const salesExecutiveSchema = new mongoose.Schema(
  {
    executiveName: {
      type: String,
      required: true,
      trim: true,
    },
    dob: {
      type: Date,
      required: true,
    },
    gender: {
      type: String,
      enum: ["male", "female", "other"],
      default: "male",
      lowercase: true,
      trim: true,
    },
    mobileNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    password: {
      type: String,
      required: true,
      trim: true,
    },
    address: {
      type: String,
      required: true,
      trim: true,
    },
    cities: [{
      type: String,
      trim: true,
    }],
    city: {
      type: String,
      trim: true,
      default: "",
      index: true,
    },
    assignedWholesalers: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    }],
    joiningDate: {
      type: Date,
      default: Date.now,
    },
    image: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },
    resetOtp: {
      type: String,
      default: null,
    },
    resetOtpExpires: {
      type: Date,
      default: null,
    },
    isOtpVerified: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

// Text index for fast multi-field searching
salesExecutiveSchema.index({
  executiveName: "text",
  mobileNumber: "text",
  email: "text",
  address: "text",
});

const SalesExecutive = mongoose.model("SalesExecutive", salesExecutiveSchema);
module.exports = SalesExecutive;
