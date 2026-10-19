const mongoose = require("mongoose");

const inventoryAdjustmentLogSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
      index: true,
    },
    productName: {
      type: String,
      required: true,
      trim: true,
    },
    correctionType: {
      type: String,
      enum: ["Return", "Broken", "Damaged", "Stock In", "Stock Out"],
      required: true,
      index: true,
    },
    actionType: {
      type: String,
      enum: ["addition", "reduction"],
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    previousStock: {
      type: Number,
      required: true,
      min: 0,
    },
    newStock: {
      type: Number,
      required: true,
      min: 0,
    },
    previousDamagedStock: {
      type: Number,
      default: 0,
      min: 0,
    },
    newDamagedStock: {
      type: Number,
      default: 0,
      min: 0,
    },
    remarks: {
      type: String,
      trim: true,
      default: null,
    },
    adjustedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
    adjustedByName: {
      type: String,
      default: "Admin",
      trim: true,
    },
  },
  { timestamps: true }
);

const InventoryAdjustmentLog = mongoose.model(
  "InventoryAdjustmentLog",
  inventoryAdjustmentLogSchema
);

module.exports = InventoryAdjustmentLog;
