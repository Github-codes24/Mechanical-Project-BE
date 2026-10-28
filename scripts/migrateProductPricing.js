require("dotenv").config();
const mongoose = require("mongoose");
const Product = require("../models/productModel");

async function migrate() {
  const mongoUri = process.env.MONODB_URL || process.env.MONGODB_URL;
  if (!mongoUri) {
    console.error("MongoDB URI not found in environment variables!");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  console.log("Connected to MongoDB successfully.");

  const products = await Product.find({});
  console.log(`Found ${products.length} products to check for multi-tier pricing.`);

  let updatedCount = 0;

  for (const p of products) {
    let needsUpdate = false;

    const basePrice = Number(p.price) || 0;
    const baseDiscount = Number(p.discount) || 0;
    const tax = Number(p.tax) || 0;
    const delivery = Number(p.deliveryCharge) || 0;

    const defaultWithTax = p.totalAmountWithTax !== undefined && p.totalAmountWithTax !== null && p.totalAmountWithTax > 0
      ? Number(p.totalAmountWithTax)
      : Math.round(basePrice + (basePrice * tax / 100) - (basePrice * baseDiscount / 100) + delivery);

    const defaultWithoutTax = p.totalAmountWithOutTax !== undefined && p.totalAmountWithOutTax !== null && p.totalAmountWithOutTax > 0
      ? Number(p.totalAmountWithOutTax)
      : Math.round(basePrice - (basePrice * baseDiscount / 100) + delivery);

    const updates = {};

    if (!p.wholesalerTaxInvoicePrice || p.wholesalerTaxInvoicePrice === 0) {
      updates.wholesalerTaxInvoicePrice = basePrice;
      updates.wholesalerTaxInvoiceDiscount = baseDiscount;
      updates.wholesalerTaxInvoiceAmount = defaultWithTax;
      needsUpdate = true;
    }

    if (!p.wholesalerDeliveryNotePrice || p.wholesalerDeliveryNotePrice === 0) {
      updates.wholesalerDeliveryNotePrice = basePrice;
      updates.wholesalerDeliveryNoteDiscount = baseDiscount;
      updates.wholesalerDeliveryNoteAmount = defaultWithoutTax;
      needsUpdate = true;
    }

    if (!p.retailerTaxInvoicePrice || p.retailerTaxInvoicePrice === 0) {
      updates.retailerTaxInvoicePrice = basePrice;
      updates.retailerTaxInvoiceDiscount = baseDiscount;
      updates.retailerTaxInvoiceAmount = defaultWithTax;
      needsUpdate = true;
    }

    if (!p.retailerDeliveryNotePrice || p.retailerDeliveryNotePrice === 0) {
      updates.retailerDeliveryNotePrice = basePrice;
      updates.retailerDeliveryNoteDiscount = baseDiscount;
      updates.retailerDeliveryNoteAmount = defaultWithoutTax;
      needsUpdate = true;
    }

    if (needsUpdate) {
      await Product.findByIdAndUpdate(p._id, { $set: updates });
      updatedCount++;
    }
  }

  console.log(`Migration completed: ${updatedCount} products updated with multi-tier pricing.`);
  await mongoose.disconnect();
}

migrate().catch((err) => {
  console.error("Migration error:", err);
  process.exit(1);
});
