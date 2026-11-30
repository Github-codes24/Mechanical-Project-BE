const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const Category = require("../models/customerCategoryModel");
const SubCategory = require("../models/customerSubCategoryModel");
const Brand = require("../models/customerBrandModel");
const Product = require("../models/productModel");

async function run() {
  const uri = process.env.MONODB_URL || process.env.MONGO_URI;
  if (!uri) {
    console.error("MongoDB URI not found in .env");
    process.exit(1);
  }

  console.log("Connecting to MongoDB Atlas...");
  await mongoose.connect(uri);
  console.log("Connected successfully!");

  const manifestPath = path.join(__dirname, "../TEST_DUMMY_DATA_MANIFEST.json");
  let manifest = null;
  if (fs.existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
      console.log("Loaded manifest file.");
    } catch (e) {
      console.warn("Could not parse manifest, falling back to regex cleanup.");
    }
  }

  // 1. Delete Products
  let prodRes;
  if (manifest && Array.isArray(manifest.products) && manifest.products.length > 0) {
    const prodIds = manifest.products.map((p) => p.id);
    prodRes = await Product.deleteMany({
      $or: [{ _id: { $in: prodIds } }, { name: { $regex: /^TEST-/i } }],
    });
  } else {
    prodRes = await Product.deleteMany({ name: { $regex: /^TEST-/i } });
  }
  console.log(`Deleted Products: ${prodRes.deletedCount}`);

  // 2. Delete Subcategories
  let subRes;
  if (manifest && Array.isArray(manifest.subcategories) && manifest.subcategories.length > 0) {
    const subIds = manifest.subcategories.map((s) => s.id);
    subRes = await SubCategory.deleteMany({
      $or: [{ _id: { $in: subIds } }, { name: { $regex: /^TEST-/i } }],
    });
  } else {
    subRes = await SubCategory.deleteMany({ name: { $regex: /^TEST-/i } });
  }
  console.log(`Deleted Subcategories: ${subRes.deletedCount}`);

  // 3. Delete Categories
  let catRes;
  if (manifest && Array.isArray(manifest.categories) && manifest.categories.length > 0) {
    const catIds = manifest.categories.map((c) => c.id);
    catRes = await Category.deleteMany({
      $or: [{ _id: { $in: catIds } }, { name: { $regex: /^TEST-/i } }],
    });
  } else {
    catRes = await Category.deleteMany({ name: { $regex: /^TEST-/i } });
  }
  console.log(`Deleted Categories: ${catRes.deletedCount}`);

  // 4. Delete Brands
  let brandRes;
  if (manifest && manifest.brand && manifest.brand.id) {
    brandRes = await Brand.deleteMany({
      $or: [{ _id: manifest.brand.id }, { name: { $regex: /^TEST-/i } }],
    });
  } else {
    brandRes = await Brand.deleteMany({ name: { $regex: /^TEST-/i } });
  }
  console.log(`Deleted Brands: ${brandRes.deletedCount}`);

  // Remove manifest
  if (fs.existsSync(manifestPath)) {
    fs.unlinkSync(manifestPath);
    console.log("Deleted manifest file.");
  }

  console.log("\n=================== DUMMY DATA CLEANUP COMPLETE ===================");
  console.log(`All TEST- prefixed records have been permanently removed.`);
  console.log("===================================================================\n");

  await mongoose.disconnect();
  process.exit(0);
}

run().catch((err) => {
  console.error("Error cleaning up dummy catalog data:", err);
  process.exit(1);
});
