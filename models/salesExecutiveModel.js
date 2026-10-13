const mongoose = require("mongoose");

const salesExecutiveSchema = new mongoose.Schema(
  {
    executiveId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    executiveName: {
      type: String,
      required: true,
      trim: true,
    },
    dob: {
      type: Date,
      required: true,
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
      unique: true,
    },
    address: {
      type: String,
      required: true,
      trim: true,
    },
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
  },
  { timestamps: true }
);

// Text index for fast multi-field searching
salesExecutiveSchema.index({
  executiveId: "text",
  executiveName: "text",
  mobileNumber: "text",
  email: "text",
  address: "text",
});

const SalesExecutive = mongoose.model("SalesExecutive", salesExecutiveSchema);
module.exports = SalesExecutive;
