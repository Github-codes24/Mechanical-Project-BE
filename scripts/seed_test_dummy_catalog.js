const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const Category = require("../models/customerCategoryModel");
const SubCategory = require("../models/customerSubCategoryModel");
const Brand = require("../models/customerBrandModel");
const Product = require("../models/productModel");

const DUMMY_IMG_BRAND = "https://images.unsplash.com/photo-1617814076367-b759c7d7e738?auto=format&fit=crop&w=400&q=80";
const DUMMY_IMG_CAT1 = "https://images.unsplash.com/photo-1600705723140-571216d860e6?auto=format&fit=crop&w=400&q=80";
const DUMMY_IMG_CAT2 = "https://images.unsplash.com/photo-1588702547923-7093a6c3ba33?auto=format&fit=crop&w=400&q=80";
const DUMMY_IMG_PROD = "https://images.unsplash.com/photo-1486006920555-c77dce18193b?auto=format&fit=crop&w=600&q=80";

async function run() {
  const uri = process.env.MONODB_URL || process.env.MONGO_URI;
  if (!uri) {
    console.error("MongoDB URI not found in .env");
    process.exit(1);
  }

  console.log("Connecting to MongoDB Atlas...");
  await mongoose.connect(uri);
  console.log("Connected successfully!");

  // 1. Create Categories
  console.log("Creating 2 Test Categories...");
  const cat1 = await Category.create({
    name: "TEST-Category Braking Systems",
    image: DUMMY_IMG_CAT1,
  });

  const cat2 = await Category.create({
    name: "TEST-Category Lubricants and Oils",
    image: DUMMY_IMG_CAT2,
  });

  console.log(`Cat 1 created: ${cat1.name} (${cat1._id})`);
  console.log(`Cat 2 created: ${cat2.name} (${cat2._id})`);

  // 2. Create Brand linked to both categories
  console.log("Creating Test Brand linked to both categories...");
  const brand = await Brand.create({
    name: "TEST-Brand Apex Auto",
    image: DUMMY_IMG_BRAND,
    categoryId: cat1._id,
    categoryName: `${cat1.name}, ${cat2.name}`,
    categoryIds: [cat1._id, cat2._id],
    categories: [
      { categoryId: cat1._id, categoryName: cat1.name },
      { categoryId: cat2._id, categoryName: cat2.name },
    ],
  });
  console.log(`Brand created: ${brand.name} (${brand._id})`);

  // 3. Create Subcategories for Cat 1 (3 Subcategories)
  console.log("Creating 3 Subcategories for Cat 1...");
  const cat1Sub1 = await SubCategory.create({
    name: "TEST-SubCat Ceramic Brake Pads",
    categoryId: cat1._id,
    categoryName: cat1.name,
    image: DUMMY_IMG_CAT1,
  });
  const cat1Sub2 = await SubCategory.create({
    name: "TEST-SubCat Heavy Duty Brake Shoes",
    categoryId: cat1._id,
    categoryName: cat1.name,
    image: DUMMY_IMG_CAT1,
  });
  const cat1Sub3 = await SubCategory.create({
    name: "TEST-SubCat Ventilated Brake Rotors",
    categoryId: cat1._id,
    categoryName: cat1.name,
    image: DUMMY_IMG_CAT1,
  });

  // 4. Create Subcategories for Cat 2 (4 Subcategories)
  console.log("Creating 4 Subcategories for Cat 2...");
  const cat2Sub1 = await SubCategory.create({
    name: "TEST-SubCat 4T Synthetic Engine Oil",
    categoryId: cat2._id,
    categoryName: cat2.name,
    image: DUMMY_IMG_CAT2,
  });
  const cat2Sub2 = await SubCategory.create({
    name: "TEST-SubCat EP90 Heavy Gear Oil",
    categoryId: cat2._id,
    categoryName: cat2.name,
    image: DUMMY_IMG_CAT2,
  });
  const cat2Sub3 = await SubCategory.create({
    name: "TEST-SubCat AP3 High Temp Chassis Grease",
    categoryId: cat2._id,
    categoryName: cat2.name,
    image: DUMMY_IMG_CAT2,
  });
  const cat2Sub4 = await SubCategory.create({
    name: "TEST-SubCat Long Life Radiator Coolant",
    categoryId: cat2._id,
    categoryName: cat2.name,
    image: DUMMY_IMG_CAT2,
  });

  // 5. Create 2 Products for Cat 1
  console.log("Creating 2 Products in Cat 1...");
  const prod1 = await Product.create({
    name: "TEST-Product Apex Ceramic Brake Pad Splendor",
    brand: brand.name,
    brandId: brand._id,
    category: cat1.name,
    categoryId: cat1._id,
    subCategory: cat1Sub1.name,
    subCategoryId: cat1Sub1._id,
    model: "Hero Splendor / Passion Pro",
    hsnCode: "8708",
    unitPerBox: 2,
    tax: 18,
    discount: 10,
    price: 550,
    totalAmountWithTax: 495,
    totalAmountWithOutTax: 450,
    retailerTaxInvoicePrice: 550,
    retailerTaxInvoiceDiscount: 10,
    retailerDeliveryNotePrice: 500,
    wholesalerTaxInvoicePrice: 420,
    wholesalerTaxInvoiceDiscount: 10,
    wholesalerDeliveryNotePrice: 380,
    description: "High performance ceramic brake pads with low dust and superior heat dissipation.",
    image: [DUMMY_IMG_PROD],
    isVisible: true,
  });

  const prod2 = await Product.create({
    name: "TEST-Product Apex Rear Drum Brake Shoe Pulsar",
    brand: brand.name,
    brandId: brand._id,
    category: cat1.name,
    categoryId: cat1._id,
    subCategory: cat1Sub2.name,
    subCategoryId: cat1Sub2._id,
    model: "Bajaj Pulsar 150 / 180",
    hsnCode: "8708",
    unitPerBox: 1,
    tax: 18,
    discount: 5,
    price: 480,
    totalAmountWithTax: 456,
    totalAmountWithOutTax: 420,
    retailerTaxInvoicePrice: 480,
    retailerTaxInvoiceDiscount: 5,
    retailerDeliveryNotePrice: 440,
    wholesalerTaxInvoicePrice: 370,
    wholesalerTaxInvoiceDiscount: 5,
    wholesalerDeliveryNotePrice: 340,
    description: "OEM grade brake shoes designed for long wear resistance and maximum stopping force.",
    image: [DUMMY_IMG_PROD],
    isVisible: true,
  });

  // 6. Create 5 Products for Cat 2
  console.log("Creating 5 Products in Cat 2...");
  const prod3 = await Product.create({
    name: "TEST-Product Apex 15W40 Synthetic Engine Oil 1L",
    brand: brand.name,
    brandId: brand._id,
    category: cat2.name,
    categoryId: cat2._id,
    subCategory: cat2Sub1.name,
    subCategoryId: cat2Sub1._id,
    model: "Universal 4-Stroke Bikes",
    hsnCode: "2710",
    unitPerBox: 1,
    tax: 18,
    discount: 8,
    price: 390,
    totalAmountWithTax: 358.8,
    totalAmountWithOutTax: 330,
    retailerTaxInvoicePrice: 390,
    retailerTaxInvoiceDiscount: 8,
    retailerDeliveryNotePrice: 360,
    wholesalerTaxInvoicePrice: 310,
    wholesalerTaxInvoiceDiscount: 8,
    wholesalerDeliveryNotePrice: 285,
    description: "Full synthetic high shear stability 4T engine lubricant for enhanced clutch response.",
    image: [DUMMY_IMG_PROD],
    isVisible: true,
  });

  const prod4 = await Product.create({
    name: "TEST-Product Apex 20W50 High Mileage Engine Oil 1.2L",
    brand: brand.name,
    brandId: brand._id,
    category: cat2.name,
    categoryId: cat2._id,
    subCategory: cat2Sub1.name,
    subCategoryId: cat2Sub1._id,
    model: "Royal Enfield Bullet / Classic",
    hsnCode: "2710",
    unitPerBox: 1,
    tax: 18,
    discount: 10,
    price: 470,
    totalAmountWithTax: 423,
    totalAmountWithOutTax: 390,
    retailerTaxInvoicePrice: 470,
    retailerTaxInvoiceDiscount: 10,
    retailerDeliveryNotePrice: 430,
    wholesalerTaxInvoicePrice: 380,
    wholesalerTaxInvoiceDiscount: 10,
    wholesalerDeliveryNotePrice: 350,
    description: "Premium viscosity heavy duty 4-stroke oil engineered for thermal protection under extreme temperatures.",
    image: [DUMMY_IMG_PROD],
    isVisible: true,
  });

  const prod5 = await Product.create({
    name: "TEST-Product Apex 85W90 Gear & Transmission Oil 1L",
    brand: brand.name,
    brandId: brand._id,
    category: cat2.name,
    categoryId: cat2._id,
    subCategory: cat2Sub2.name,
    subCategoryId: cat2Sub2._id,
    model: "Scooters & Auto Gearbox",
    hsnCode: "2710",
    unitPerBox: 1,
    tax: 18,
    discount: 5,
    price: 320,
    totalAmountWithTax: 304,
    totalAmountWithOutTax: 280,
    retailerTaxInvoicePrice: 320,
    retailerTaxInvoiceDiscount: 5,
    retailerDeliveryNotePrice: 300,
    wholesalerTaxInvoicePrice: 250,
    wholesalerTaxInvoiceDiscount: 5,
    wholesalerDeliveryNotePrice: 230,
    description: "Extreme pressure EP gear oil protecting synchromesh and differential gears.",
    image: [DUMMY_IMG_PROD],
    isVisible: true,
  });

  const prod6 = await Product.create({
    name: "TEST-Product Apex AP3 Premium Chassis Grease 500g",
    brand: brand.name,
    brandId: brand._id,
    category: cat2.name,
    categoryId: cat2._id,
    subCategory: cat2Sub3.name,
    subCategoryId: cat2Sub3._id,
    model: "Heavy Vehicle & Steering Bearings",
    hsnCode: "2710",
    unitPerBox: 1,
    tax: 18,
    discount: 5,
    price: 210,
    totalAmountWithTax: 199.5,
    totalAmountWithOutTax: 180,
    retailerTaxInvoicePrice: 210,
    retailerTaxInvoiceDiscount: 5,
    retailerDeliveryNotePrice: 195,
    wholesalerTaxInvoicePrice: 160,
    wholesalerTaxInvoiceDiscount: 5,
    wholesalerDeliveryNotePrice: 145,
    description: "Lithium complex AP3 multipurpose waterproof grease with corrosion inhibitors.",
    image: [DUMMY_IMG_PROD],
    isVisible: true,
  });

  const prod7 = await Product.create({
    name: "TEST-Product Apex Ready-to-Use Coolant Green 1L",
    brand: brand.name,
    brandId: brand._id,
    category: cat2.name,
    categoryId: cat2._id,
    subCategory: cat2Sub4.name,
    subCategoryId: cat2Sub4._id,
    model: "Liquid Cooled Bikes & Cars",
    hsnCode: "3820",
    unitPerBox: 1,
    tax: 18,
    discount: 8,
    price: 260,
    totalAmountWithTax: 239.2,
    totalAmountWithOutTax: 220,
    retailerTaxInvoicePrice: 260,
    retailerTaxInvoiceDiscount: 8,
    retailerDeliveryNotePrice: 240,
    wholesalerTaxInvoicePrice: 195,
    wholesalerTaxInvoiceDiscount: 8,
    wholesalerDeliveryNotePrice: 180,
    description: "Ethylene glycol based anti-freeze anti-boil premixed coolant with rust inhibitors.",
    image: [DUMMY_IMG_PROD],
    isVisible: true,
  });

  // 7. Write Manifest for Easy Future Deletion
  const manifest = {
    createdAt: new Date().toISOString(),
    description: "Catalog 4-Screen Flow Test Dummy Data (PREFIX: TEST-)",
    brand: {
      id: brand._id.toString(),
      name: brand.name,
    },
    categories: [
      { id: cat1._id.toString(), name: cat1.name },
      { id: cat2._id.toString(), name: cat2.name },
    ],
    subcategories: [
      { id: cat1Sub1._id.toString(), name: cat1Sub1.name, categoryId: cat1._id.toString() },
      { id: cat1Sub2._id.toString(), name: cat1Sub2.name, categoryId: cat1._id.toString() },
      { id: cat1Sub3._id.toString(), name: cat1Sub3.name, categoryId: cat1._id.toString() },
      { id: cat2Sub1._id.toString(), name: cat2Sub1.name, categoryId: cat2._id.toString() },
      { id: cat2Sub2._id.toString(), name: cat2Sub2.name, categoryId: cat2._id.toString() },
      { id: cat2Sub3._id.toString(), name: cat2Sub3.name, categoryId: cat2._id.toString() },
      { id: cat2Sub4._id.toString(), name: cat2Sub4.name, categoryId: cat2._id.toString() },
    ],
    products: [
      { id: prod1._id.toString(), name: prod1.name, categoryId: cat1._id.toString(), subCategoryId: cat1Sub1._id.toString() },
      { id: prod2._id.toString(), name: prod2.name, categoryId: cat1._id.toString(), subCategoryId: cat1Sub2._id.toString() },
      { id: prod3._id.toString(), name: prod3.name, categoryId: cat2._id.toString(), subCategoryId: cat2Sub1._id.toString() },
      { id: prod4._id.toString(), name: prod4.name, categoryId: cat2._id.toString(), subCategoryId: cat2Sub1._id.toString() },
      { id: prod5._id.toString(), name: prod5.name, categoryId: cat2._id.toString(), subCategoryId: cat2Sub2._id.toString() },
      { id: prod6._id.toString(), name: prod6.name, categoryId: cat2._id.toString(), subCategoryId: cat2Sub3._id.toString() },
      { id: prod7._id.toString(), name: prod7.name, categoryId: cat2._id.toString(), subCategoryId: cat2Sub4._id.toString() },
    ],
  };

  const manifestPath = path.join(__dirname, "../TEST_DUMMY_DATA_MANIFEST.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
  console.log(`Manifest saved to ${manifestPath}`);

  console.log("\n=================== DUMMY DATA CREATION SUCCESSFUL ===================");
  console.log(`Brand: 1 (ID: ${brand._id})`);
  console.log(`Categories: 2 (Cat 1: ${cat1._id}, Cat 2: ${cat2._id})`);
  console.log(`Subcategories: 7 (Cat 1: 3, Cat 2: 4)`);
  console.log(`Products: 7 (Cat 1: 2, Cat 2: 5)`);
  console.log("======================================================================\n");

  await mongoose.disconnect();
  process.exit(0);
}

run().catch((err) => {
  console.error("Error creating dummy catalog data:", err);
  process.exit(1);
});
