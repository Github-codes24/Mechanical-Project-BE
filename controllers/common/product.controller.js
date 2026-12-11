const Product = require("../../models/productModel");
const SupplierProduct = require("../../models/supplierProductsModel");
const SupplierOrder = require("../../models/supplierOrderModel");
const InventoryAdjustmentLog = require("../../models/inventoryAdjustmentLogModel");
const mongoose = require("mongoose");
const User = require("../../models/userModel");
const ProductReview = require("../../models/productReviewModel");

// customer category model
const Category = require("../../models/customerCategoryModel");
// supplier category model
const SupplierCategory = require("../../models/supplierCategoryModel");

const { categories } = require("../../constants/categories");
const Order = require("../../models/orderModel");
const cloudinary = require("cloudinary").v2;
const { calculateFinalAmount, getPricingMatrix, resolveProductPrice, formatIndianCurrency, buildUserProductPriceFields, formatCustomerProductResponse } = require("../../utils/productPricingHelper");

// Helper to resolve user from string, phone, or ObjectId
const findUserByIdentifier = async (identifier) => {
  if (!identifier) return null;
  const cleanId = String(identifier).trim();
  let user = null;
  if (mongoose.Types.ObjectId.isValid(cleanId)) {
    user = await User.findById(cleanId);
  }
  if (!user) {
    user = await User.findOne({ userId: cleanId });
  }
  if (!user) {
    user = await User.findOne({ phone: cleanId });
  }
  return user;
};
 
//Add product
const addProduct = async (req, res) => {
  try {
    const {
      name,
      price,
      tax,
      category,
      brand,
      brandId,
      subCategory,
      subCategoryId,
      description,
      discount,
      points,
      model,
      deliveryCharge,
      hsnCode,
      unitPerBox,
      totalAmountWithTax,
      totalAmountWithOutTax,
      wholesalerTaxInvoicePrice,
      wholesalerTaxInvoiceDiscount,
      wholesalerTaxInvoiceAmount,
      wholesalerDeliveryNotePrice,
      wholesalerDeliveryNoteDiscount,
      wholesalerDeliveryNoteAmount,
      retailerTaxInvoicePrice,
      retailerTaxInvoiceDiscount,
      retailerTaxInvoiceAmount,
      retailerDeliveryNotePrice,
      retailerDeliveryNoteDiscount,
      retailerDeliveryNoteAmount,
    } = req.body;

    const resolvedBasePrice = price !== undefined && price !== "" && !isNaN(parseFloat(price))
      ? parseFloat(price)
      : (parseFloat(retailerTaxInvoicePrice) || parseFloat(wholesalerTaxInvoicePrice) || 0);

    // Validate required fields (category & subCategory are optional)
    if (!name || resolvedBasePrice <= 0) {
      return res
        .status(400)
        .json({ success: false, message: "Missing required fields: name and price are required" });
    }

    // Handle image upload
    let imageUrl = [];
    if (req.files && req.files.image) {
      imageUrl = req.files.image.map((file) => file.path);
    } else if (req.body.existingImages) {
      try {
        const parsed = typeof req.body.existingImages === "string" ? JSON.parse(req.body.existingImages) : req.body.existingImages;
        imageUrl = Array.isArray(parsed) ? parsed : [parsed];
      } catch (e) {
        imageUrl = [req.body.existingImages];
      }
    }

    // Convert values to numbers safely
    const priceNumber = resolvedBasePrice;
    const taxNumber = parseFloat(tax) || 0;
    const discountNumber = parseFloat(discount) || 0;
    const pointsNumber = parseFloat(points) || 0;
    const deliveryChargeNumber = parseFloat(deliveryCharge) || 0;

    // Multi-tier price resolution
    const wTaxPrice = wholesalerTaxInvoicePrice !== undefined && wholesalerTaxInvoicePrice !== ""
      ? (parseFloat(wholesalerTaxInvoicePrice) || 0)
      : priceNumber;
    const wTaxDisc = wholesalerTaxInvoiceDiscount !== undefined && wholesalerTaxInvoiceDiscount !== ""
      ? (parseFloat(wholesalerTaxInvoiceDiscount) || 0)
      : discountNumber;
    const wTaxAmt = wholesalerTaxInvoiceAmount !== undefined && wholesalerTaxInvoiceAmount !== ""
      ? (parseFloat(wholesalerTaxInvoiceAmount) || 0)
      : calculateFinalAmount(wTaxPrice, wTaxDisc, taxNumber, deliveryChargeNumber, false);

    const wDelivPrice = wholesalerDeliveryNotePrice !== undefined && wholesalerDeliveryNotePrice !== ""
      ? (parseFloat(wholesalerDeliveryNotePrice) || 0)
      : (wTaxPrice || priceNumber);
    const wDelivDisc = wholesalerDeliveryNoteDiscount !== undefined && wholesalerDeliveryNoteDiscount !== ""
      ? (parseFloat(wholesalerDeliveryNoteDiscount) || 0)
      : 0;
    const wDelivAmt = wholesalerDeliveryNoteAmount !== undefined && wholesalerDeliveryNoteAmount !== ""
      ? (parseFloat(wholesalerDeliveryNoteAmount) || 0)
      : calculateFinalAmount(wDelivPrice, wDelivDisc, 0, deliveryChargeNumber, true);

    const rTaxPrice = retailerTaxInvoicePrice !== undefined && retailerTaxInvoicePrice !== ""
      ? (parseFloat(retailerTaxInvoicePrice) || 0)
      : priceNumber;
    const rTaxDisc = retailerTaxInvoiceDiscount !== undefined && retailerTaxInvoiceDiscount !== ""
      ? (parseFloat(retailerTaxInvoiceDiscount) || 0)
      : discountNumber;
    const rTaxAmt = retailerTaxInvoiceAmount !== undefined && retailerTaxInvoiceAmount !== ""
      ? (parseFloat(retailerTaxInvoiceAmount) || 0)
      : calculateFinalAmount(rTaxPrice, rTaxDisc, taxNumber, deliveryChargeNumber, false);

    const rDelivPrice = retailerDeliveryNotePrice !== undefined && retailerDeliveryNotePrice !== ""
      ? (parseFloat(retailerDeliveryNotePrice) || 0)
      : (rTaxPrice || priceNumber);
    const rDelivDisc = retailerDeliveryNoteDiscount !== undefined && retailerDeliveryNoteDiscount !== ""
      ? (parseFloat(retailerDeliveryNoteDiscount) || 0)
      : 0;
    const rDelivAmt = retailerDeliveryNoteAmount !== undefined && retailerDeliveryNoteAmount !== ""
      ? (parseFloat(retailerDeliveryNoteAmount) || 0)
      : calculateFinalAmount(rDelivPrice, rDelivDisc, 0, deliveryChargeNumber, true);

    let totalAmountWithTaxNumber = totalAmountWithTax ? (parseFloat(totalAmountWithTax) || 0) : rTaxAmt;
    let totalAmountWithOutTaxNumber = totalAmountWithOutTax ? (parseFloat(totalAmountWithOutTax) || 0) : rDelivAmt;

    const product = new Product({
      name,
      price: priceNumber,
      tax: taxNumber,
      category: category ? category.toLowerCase() : null,
      categoryId: req.body.categoryId && mongoose.Types.ObjectId.isValid(req.body.categoryId) ? req.body.categoryId : null,
      brand: brand ? brand.trim() : null,
      brandId: brandId && mongoose.Types.ObjectId.isValid(brandId) ? brandId : null,
      subCategory: subCategory ? subCategory.trim() : null,
      subCategoryId: subCategoryId && mongoose.Types.ObjectId.isValid(subCategoryId) ? subCategoryId : null,
      model: model,
      totalAmountWithOutTax: totalAmountWithOutTaxNumber,
      totalAmountWithTax: totalAmountWithTaxNumber,
      wholesalerTaxInvoicePrice: wTaxPrice,
      wholesalerTaxInvoiceDiscount: wTaxDisc,
      wholesalerTaxInvoiceAmount: wTaxAmt,
      wholesalerDeliveryNotePrice: wDelivPrice,
      wholesalerDeliveryNoteDiscount: wDelivDisc,
      wholesalerDeliveryNoteAmount: wDelivAmt,
      retailerTaxInvoicePrice: rTaxPrice,
      retailerTaxInvoiceDiscount: rTaxDisc,
      retailerTaxInvoiceAmount: rTaxAmt,
      retailerDeliveryNotePrice: rDelivPrice,
      retailerDeliveryNoteDiscount: rDelivDisc,
      retailerDeliveryNoteAmount: rDelivAmt,
      deliveryCharge: deliveryChargeNumber,
      description,
      image: imageUrl,
      discount: discountNumber,
      points: pointsNumber,
      supplierProductId: req.body.supplierProductId && mongoose.Types.ObjectId.isValid(req.body.supplierProductId)
        ? req.body.supplierProductId
        : null,
      hsnCode: hsnCode ? String(hsnCode).trim() : "8708",
      unitPerBox: unitPerBox !== undefined && unitPerBox !== "" ? Math.max(1, parseInt(unitPerBox, 10) || 1) : 1,
      isTopSelling: req.body.isTopSelling === true || req.body.isTopSelling === "true",
    });

    // Check and compute initial stock from linked supplier product and supplier orders
    let initialSupplierStock = 0;
    const supId = product.supplierProductId;
    const cleanProdName = (name || "").trim();
    const escProdName = cleanProdName.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");

    try {
      if (supId) {
        const spDoc = await SupplierProduct.findById(supId).lean();
        if (spDoc && Number(spDoc.quantity || 0) > 0) {
          initialSupplierStock += Number(spDoc.quantity);
        }
      }
      const orderQuery = [];
      if (supId) orderQuery.push({ "products.productId": supId });
      if (cleanProdName) orderQuery.push({ "products.productName": { $regex: new RegExp(`^${escProdName}$`, "i") } });

      if (orderQuery.length > 0) {
        const orders = await SupplierOrder.find({ $or: orderQuery }).lean();
        for (const order of orders) {
          if (Array.isArray(order.products)) {
            for (const item of order.products) {
              const matchesId = supId && item.productId && item.productId.toString() === supId.toString();
              const matchesName = cleanProdName && item.productName && item.productName.trim().toLowerCase() === cleanProdName.toLowerCase();
              if (matchesId || matchesName) {
                initialSupplierStock += Number(item.quantity || 0);
              }
            }
          }
        }
      }
    } catch (stockErr) {
      console.error("Error calculating supplier stock in addProduct:", stockErr);
    }

    if (initialSupplierStock > 0) {
      product.stock = initialSupplierStock;
      if (product.totalQuantity !== undefined) {
        product.totalQuantity = initialSupplierStock;
      }
    }

    await product.save();

    if (initialSupplierStock > 0) {
      try {
        await InventoryAdjustmentLog.create({
          productId: product._id,
          productName: product.name,
          correctionType: "Stock In",
          actionType: "addition",
          quantity: initialSupplierStock,
          previousStock: 0,
          newStock: initialSupplierStock,
          previousDamagedStock: 0,
          newDamagedStock: 0,
          remarks: `Initial stock initialized from supplier orders/product (${initialSupplierStock} units)`,
          adjustedByName: req.admin?.userName || req.user?.name || "Admin (Product Add)",
        });
      } catch (logErr) {
        console.error("Error creating adjustment log in addProduct:", logErr);
      }
    }
 
    res.status(201).json({
      success: true,
      message: "Product added successfully",
      data: product,
    });
  } catch (error) {
    console.error("Error adding product:", error);
    res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

const makeProductVisibleOrHiddenForApp = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({
        message: "id is required",
        success: false,
      });
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID" });
    }

    const product = await Product.findById(id);

    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }

    product.isVisible = !product.isVisible; // Toggle visibility

    const updatedProduct = await product.save();

    return res.status(200).json({
      success: true,
      message: `Product visibility updated to ${product.isVisible ? "visible" : "hidden"}`,
      data: updatedProduct,
    });
  } catch (error) {
    console.error("Error updating product visibility:", error);
    return res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

// Admin toggle or set Top Selling flag on a product
const toggleTopSellingProduct = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Valid Product ID is required" });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }

    if (req.body && req.body.isTopSelling !== undefined) {
      product.isTopSelling =
        req.body.isTopSelling === true || req.body.isTopSelling === "true";
    } else {
      product.isTopSelling = !Boolean(product.isTopSelling);
    }

    await product.save();

    return res.status(200).json({
      success: true,
      message: product.isTopSelling
        ? "Product marked as Top Selling"
        : "Product removed from Top Selling",
      isTopSelling: product.isTopSelling,
      data: product,
    });
  } catch (error) {
    console.error("Error toggling top selling product:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error", error: error.message });
  }
};
 
// Update product
const updateProduct = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({
        message: "id is required",
        success: false,
      });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID" });
    }

    const {
      name,
      price,
      tax,
      category,
      categoryId,
      brand,
      brandId,
      subCategory,
      subCategoryId,
      model,
      description,
      discount,
      points,
      deliveryCharge,
      hsnCode,
      unitPerBox,
      supplierProductId,
      wholesalerTaxInvoicePrice,
      wholesalerTaxInvoiceDiscount,
      wholesalerTaxInvoiceAmount,
      wholesalerDeliveryNotePrice,
      wholesalerDeliveryNoteDiscount,
      wholesalerDeliveryNoteAmount,
      retailerTaxInvoicePrice,
      retailerTaxInvoiceDiscount,
      retailerTaxInvoiceAmount,
      retailerDeliveryNotePrice,
      retailerDeliveryNoteDiscount,
      retailerDeliveryNoteAmount,
    } = req.body;

    let existingImages = req.body.existingImages;
    let imageUrl = req.body.image || [];

    if (req.files?.image) {
      const uploadedImages = req.files.image.map((file) => file.path);
      imageUrl = [...imageUrl, ...uploadedImages];
    }

    if (imageUrl.length > 0) {
      if (!existingImages) {
        return res.status(400).json({
          message: "existingImages is required",
          success: false,
        });
      }
      try {
        existingImages = typeof existingImages === "string" ? JSON.parse(existingImages) : existingImages;
      } catch (e) {
        existingImages = [existingImages];
      }

      if (!Array.isArray(existingImages)) {
        return res
          .status(400)
          .json({ success: false, message: "Existing images must be an array" });
      }
    }

    if (existingImages && imageUrl.length <= 0) {
      try {
        existingImages = typeof existingImages === "string" ? JSON.parse(existingImages) : existingImages;
      } catch (e) {
        existingImages = [existingImages];
      }
      if (!Array.isArray(existingImages)) {
        return res
          .status(400)
          .json({ success: false, message: "Existing images must be an array" });
      }
    }

    const product = await Product.findById(id);

    if (!product) {
      return res.status(400).json({
        message: "product not found",
        success: false,
      });
    }

    if (name !== undefined) product.name = name;
    if (category !== undefined) product.category = category ? category.toLowerCase() : null;
    if (req.body.categoryId !== undefined) {
      product.categoryId = req.body.categoryId && mongoose.Types.ObjectId.isValid(req.body.categoryId)
        ? req.body.categoryId
        : null;
    }
    if (brand !== undefined) product.brand = brand ? brand.trim() : null;
    if (brandId !== undefined) {
      product.brandId = (brandId && mongoose.Types.ObjectId.isValid(brandId))
        ? brandId
        : null;
    }
    if (subCategory !== undefined) product.subCategory = subCategory ? subCategory.trim() : null;
    if (subCategoryId !== undefined) {
      product.subCategoryId = (subCategoryId && mongoose.Types.ObjectId.isValid(subCategoryId))
        ? subCategoryId
        : null;
    }
    if (model !== undefined) product.model = model;
    if (description !== undefined) product.description = description;
    if (points !== undefined) product.points = parseFloat(points) || 0;
    if (hsnCode !== undefined) product.hsnCode = String(hsnCode).trim();
    if (unitPerBox !== undefined && unitPerBox !== "") {
      product.unitPerBox = Math.max(1, parseInt(unitPerBox, 10) || 1);
    }
    if (req.body.isTopSelling !== undefined) {
      product.isTopSelling =
        req.body.isTopSelling === true || req.body.isTopSelling === "true";
    }
    if (supplierProductId !== undefined) {
      product.supplierProductId = (supplierProductId && mongoose.Types.ObjectId.isValid(supplierProductId))
        ? supplierProductId
        : null;
    }

    const currentTax = tax !== undefined ? (parseFloat(tax) || 0) : (product.tax || 0);
    const currentDelivery = deliveryCharge !== undefined ? (parseFloat(deliveryCharge) || 0) : (product.deliveryCharge || 0);
    product.tax = currentTax;
    product.deliveryCharge = currentDelivery;

    // 1. Wholesaler Tax Invoice
    if (wholesalerTaxInvoicePrice !== undefined && wholesalerTaxInvoicePrice !== "") {
      product.wholesalerTaxInvoicePrice = parseFloat(wholesalerTaxInvoicePrice) || 0;
    }
    if (wholesalerTaxInvoiceDiscount !== undefined && wholesalerTaxInvoiceDiscount !== "") {
      product.wholesalerTaxInvoiceDiscount = parseFloat(wholesalerTaxInvoiceDiscount) || 0;
    }
    if (wholesalerTaxInvoiceAmount !== undefined && wholesalerTaxInvoiceAmount !== "") {
      product.wholesalerTaxInvoiceAmount = parseFloat(wholesalerTaxInvoiceAmount) || 0;
    } else if (wholesalerTaxInvoicePrice !== undefined || wholesalerTaxInvoiceDiscount !== undefined || tax !== undefined || deliveryCharge !== undefined) {
      product.wholesalerTaxInvoiceAmount = calculateFinalAmount(
        product.wholesalerTaxInvoicePrice,
        product.wholesalerTaxInvoiceDiscount,
        currentTax,
        currentDelivery,
        false
      );
    }

    // 2. Wholesaler Delivery Note
    if (wholesalerDeliveryNotePrice !== undefined && wholesalerDeliveryNotePrice !== "") {
      product.wholesalerDeliveryNotePrice = parseFloat(wholesalerDeliveryNotePrice) || 0;
    } else if (wholesalerTaxInvoicePrice !== undefined) {
      product.wholesalerDeliveryNotePrice = product.wholesalerTaxInvoicePrice;
    }
    if (wholesalerDeliveryNoteDiscount !== undefined && wholesalerDeliveryNoteDiscount !== "") {
      product.wholesalerDeliveryNoteDiscount = parseFloat(wholesalerDeliveryNoteDiscount) || 0;
    }
    if (wholesalerDeliveryNoteAmount !== undefined && wholesalerDeliveryNoteAmount !== "") {
      product.wholesalerDeliveryNoteAmount = parseFloat(wholesalerDeliveryNoteAmount) || 0;
    } else if (wholesalerDeliveryNotePrice !== undefined || wholesalerDeliveryNoteDiscount !== undefined || deliveryCharge !== undefined) {
      product.wholesalerDeliveryNoteAmount = calculateFinalAmount(
        product.wholesalerDeliveryNotePrice,
        product.wholesalerDeliveryNoteDiscount,
        0,
        currentDelivery,
        true
      );
    }

    // 3. Retailer Tax Invoice
    if (retailerTaxInvoicePrice !== undefined && retailerTaxInvoicePrice !== "") {
      product.retailerTaxInvoicePrice = parseFloat(retailerTaxInvoicePrice) || 0;
    }
    if (retailerTaxInvoiceDiscount !== undefined && retailerTaxInvoiceDiscount !== "") {
      product.retailerTaxInvoiceDiscount = parseFloat(retailerTaxInvoiceDiscount) || 0;
    }
    if (retailerTaxInvoiceAmount !== undefined && retailerTaxInvoiceAmount !== "") {
      product.retailerTaxInvoiceAmount = parseFloat(retailerTaxInvoiceAmount) || 0;
    } else if (retailerTaxInvoicePrice !== undefined || retailerTaxInvoiceDiscount !== undefined || tax !== undefined || deliveryCharge !== undefined) {
      product.retailerTaxInvoiceAmount = calculateFinalAmount(
        product.retailerTaxInvoicePrice,
        product.retailerTaxInvoiceDiscount,
        currentTax,
        currentDelivery,
        false
      );
    }

    // 4. Retailer Delivery Note
    if (retailerDeliveryNotePrice !== undefined && retailerDeliveryNotePrice !== "") {
      product.retailerDeliveryNotePrice = parseFloat(retailerDeliveryNotePrice) || 0;
    } else if (retailerTaxInvoicePrice !== undefined) {
      product.retailerDeliveryNotePrice = product.retailerTaxInvoicePrice;
    }
    if (retailerDeliveryNoteDiscount !== undefined && retailerDeliveryNoteDiscount !== "") {
      product.retailerDeliveryNoteDiscount = parseFloat(retailerDeliveryNoteDiscount) || 0;
    }
    if (retailerDeliveryNoteAmount !== undefined && retailerDeliveryNoteAmount !== "") {
      product.retailerDeliveryNoteAmount = parseFloat(retailerDeliveryNoteAmount) || 0;
    } else if (retailerDeliveryNotePrice !== undefined || retailerDeliveryNoteDiscount !== undefined || deliveryCharge !== undefined) {
      product.retailerDeliveryNoteAmount = calculateFinalAmount(
        product.retailerDeliveryNotePrice,
        product.retailerDeliveryNoteDiscount,
        0,
        currentDelivery,
        true
      );
    }

    // Sync legacy fallback fields
    if (price !== undefined && price !== "") {
      product.price = parseFloat(price) || 0;
    } else if (product.retailerTaxInvoicePrice > 0) {
      product.price = product.retailerTaxInvoicePrice;
    } else if (product.wholesalerTaxInvoicePrice > 0) {
      product.price = product.wholesalerTaxInvoicePrice;
    }

    if (discount !== undefined && discount !== "") {
      product.discount = parseFloat(discount) || 0;
    } else if (product.retailerTaxInvoiceDiscount !== undefined) {
      product.discount = product.retailerTaxInvoiceDiscount;
    }

    product.totalAmountWithTax = product.retailerTaxInvoiceAmount || calculateFinalAmount(product.price, product.discount, currentTax, currentDelivery, false);
    product.totalAmountWithOutTax = product.retailerDeliveryNoteAmount || calculateFinalAmount(product.price, product.discount, 0, currentDelivery, true);

    if (imageUrl.length > 0 && Array.isArray(existingImages)) {
      const filteredImages = (product.image || []).filter(
        (img) => !existingImages.includes(img)
      );
      for (const image of filteredImages) {
        try {
          const publicId = image.split("/upload/")[1]?.split(".")[0]?.split("/").slice(1).join("/");
          if (publicId) {
            await cloudinary.uploader.destroy(publicId);
          }
        } catch (delErr) {
          console.error("Cloudinary delete error:", delErr);
        }
      }
      product.image = [...existingImages, ...imageUrl];
    } else if (existingImages && imageUrl.length <= 0) {
      const filteredImages = (product.image || []).filter(
        (img) => !existingImages.includes(img)
      );
      for (const image of filteredImages) {
        try {
          const publicId = image.split("/upload/")[1]?.split(".")[0]?.split("/").slice(1).join("/");
          if (publicId) {
            await cloudinary.uploader.destroy(publicId);
          }
        } catch (delErr) {
          console.error("Cloudinary delete error:", delErr);
        }
      }
      product.image = existingImages;
    }

    const updatedProduct = await product.save();
    if (!updatedProduct) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }

    res.status(200).json({
      success: true,
      message: "Product updated successfully",
      data: updatedProduct,
    });
  } catch (error) {
    console.error("Error updating product:", error);
    res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

// User get all products
const getProducts = async (req, res) => {
  try {
    const { userId } = req.params;
    const {
      category,
      categoryId,
      brand,
      brandId,
      subCategory,
      subCategoryId,
      type,
      sort,
      searchTitle,
      search,
      q,
      id,
      productId,
      name,
      model,
      minPrice,
      maxPrice,
      startDate,
      endDate,
      directOnly,
      uncategorizedOnly,
      withoutSubCategory,
      isTopSelling,
      topSellingOnly,
      includeAll,
      limit = 10,
      page = 1,
    } = req.query;

    const currentPage = parseInt(page) || 1;
    const pageSize = parseInt(limit) || 10;

    let user = null;
    const targetUserId = userId || req.query?.userId || req.query?.customerId || req.user?.id;
    if (targetUserId) {
      user = await findUserByIdentifier(targetUserId);
    }

    const matchConditions = [
      { isVisible: { $ne: false } },
    ];

    // Filter by Brand / BrandId
    const targetBrand = brandId || brand;
    const hasBrandFilter =
      targetBrand !== undefined && targetBrand !== "" && targetBrand !== "null" && targetBrand !== null;
    if (hasBrandFilter) {
      if (mongoose.Types.ObjectId.isValid(targetBrand)) {
        matchConditions.push({
          $or: [
            { brandId: new mongoose.Types.ObjectId(targetBrand) },
            { brand: targetBrand },
          ],
        });
      } else {
        matchConditions.push({ brand: { $regex: new RegExp(`^${targetBrand}$`, "i") } });
      }
    }

    // Filter by Category / CategoryId / Type
    const targetCategory = categoryId || (category !== undefined ? category : type);
    const hasCategoryFilter =
      targetCategory !== undefined && targetCategory !== "" && targetCategory !== "null" && targetCategory !== null;
    if (targetCategory !== undefined && targetCategory !== "") {
      if (targetCategory === "null" || targetCategory === null) {
        matchConditions.push({ categoryId: null, $or: [{ category: null }, { category: "" }] });
      } else if (mongoose.Types.ObjectId.isValid(targetCategory)) {
        matchConditions.push({
          $or: [
            { categoryId: new mongoose.Types.ObjectId(targetCategory) },
            { category: targetCategory },
          ],
        });
      } else {
        matchConditions.push({ category: { $regex: new RegExp(`^${targetCategory}$`, "i") } });
      }
    }

    // Filter by SubCategory / SubCategoryId
    const targetSubCategory = subCategoryId || subCategory;
    const hasSubCategoryFilter =
      targetSubCategory !== undefined && targetSubCategory !== "" && targetSubCategory !== "null" && targetSubCategory !== null;
    if (hasSubCategoryFilter) {
      if (mongoose.Types.ObjectId.isValid(targetSubCategory)) {
        matchConditions.push({
          $or: [
            { subCategoryId: new mongoose.Types.ObjectId(targetSubCategory) },
            { subCategory: targetSubCategory },
          ],
        });
      } else {
        matchConditions.push({ subCategory: { $regex: new RegExp(`^${targetSubCategory}$`, "i") } });
      }
    }

    // Support direct-level product filtering (brand-only or category-only products)
    const isDirectOnly = directOnly === "true" || uncategorizedOnly === "true";
    if (isDirectOnly && !hasSubCategoryFilter) {
      if (hasCategoryFilter) {
        matchConditions.push({
          subCategoryId: null,
          $or: [{ subCategory: null }, { subCategory: "" }],
        });
      } else if (hasBrandFilter) {
        matchConditions.push({
          categoryId: null,
          $or: [{ category: null }, { category: "" }],
        });
      }
    }
    if (withoutSubCategory === "true" && !hasSubCategoryFilter) {
      matchConditions.push({
        subCategoryId: null,
        $or: [{ subCategory: null }, { subCategory: "" }],
      });
    }

    const searchTermCheck = (searchTitle || search || q || name || model || "").toString().trim();
    const targetIdCheck = id || productId;
    const hasAnyCatalogOrSearchFilter = Boolean(
      hasBrandFilter ||
        hasCategoryFilter ||
        hasSubCategoryFilter ||
        searchTermCheck ||
        targetIdCheck ||
        isDirectOnly ||
        withoutSubCategory === "true"
    );

    const explicitTopTrue = isTopSelling === "true" || topSellingOnly === "true";
    if (explicitTopTrue) {
      matchConditions.push({ isTopSelling: true });
    }

    // Filter by Date Range (startDate, endDate)
    if (startDate || endDate) {
      const dateFilter = {};
      if (startDate) {
        const start = new Date(startDate);
        if (!isNaN(start.getTime())) {
          start.setHours(0, 0, 0, 0);
          dateFilter.$gte = start;
        }
      }
      if (endDate) {
        const end = new Date(endDate);
        if (!isNaN(end.getTime())) {
          end.setHours(23, 59, 59, 999);
          dateFilter.$lte = end;
        }
      }
      if (Object.keys(dateFilter).length > 0) {
        matchConditions.push({ createdAt: dateFilter });
      }
    }

    // Filter by specific product ID (id or productId)
    const targetId = id || productId;
    if (targetId) {
      if (mongoose.Types.ObjectId.isValid(targetId)) {
        matchConditions.push({ _id: new mongoose.Types.ObjectId(targetId) });
      } else {
        matchConditions.push({ _id: null });
      }
    }

    // Direct filter by name
    if (name && typeof name === "string" && name.trim()) {
      matchConditions.push({ name: { $regex: name.trim(), $options: "i" } });
    }

    // Direct filter by model
    if (model && typeof model === "string" && model.trim()) {
      matchConditions.push({ model: { $regex: model.trim(), $options: "i" } });
    }

    // General search across name, category, brand, subCategory, model, description, and ID
    const searchTerm = (searchTitle || search || q || "").toString().trim();
    if (searchTerm) {
      const orConditions = [
        { name: { $regex: searchTerm, $options: "i" } },
        { category: { $regex: searchTerm, $options: "i" } },
        { brand: { $regex: searchTerm, $options: "i" } },
        { subCategory: { $regex: searchTerm, $options: "i" } },
        { model: { $regex: searchTerm, $options: "i" } },
        { description: { $regex: searchTerm, $options: "i" } },
      ];

      if (mongoose.Types.ObjectId.isValid(searchTerm)) {
        orConditions.push({ _id: new mongoose.Types.ObjectId(searchTerm) });
      }

      matchConditions.push({ $or: orConditions });
    }

    // Price range filters
    if (minPrice !== undefined && minPrice !== "" && !isNaN(minPrice)) {
      matchConditions.push({ price: { $gte: parseFloat(minPrice) } });
    }
    if (maxPrice !== undefined && maxPrice !== "" && !isNaN(maxPrice)) {
      matchConditions.push({ price: { $lte: parseFloat(maxPrice) } });
    }

    let combinedMatch = {};
    if (matchConditions.length === 1) {
      combinedMatch = matchConditions[0];
    } else if (matchConditions.length > 1) {
      combinedMatch = { $and: matchConditions };
    }

    const query = [];
    if (Object.keys(combinedMatch).length > 0) {
      query.push({ $match: combinedMatch });
    }

    // Lookup to join with product reviews
    query.push(
      {
        $lookup: {
          from: "productreviews",
          localField: "_id",
          foreignField: "productId",
          as: "reviews",
        },
      },
      {
        $addFields: {
          averageRating: { $ifNull: [{ $avg: "$reviews.rating" }, 0] },
          reviewCount: { $size: "$reviews" },
          oldPrice: {
            $add: [
              "$totalAmountWithTax",
              { $multiply: ["$totalAmountWithTax", { $divide: ["$discount", 100] }] },
            ],
          },
          discountedPrice: "$totalAmountWithTax",
        },
      }
    );

    // Sorting logic
    const sortStage = {};
    if (sort === "lowprice") {
      sortStage.price = 1;
    } else if (sort === "highprice") {
      sortStage.price = -1;
    } else if (sort === "toprated") {
      sortStage.averageRating = -1;
    } else if (sort === "bestoffer") {
      sortStage.discount = -1;
    } else if (sort === "newest") {
      sortStage.createdAt = -1;
    }

    if (Object.keys(sortStage).length) {
      query.push({ $sort: sortStage });
    }

    // Pagination
    query.push({ $skip: (currentPage - 1) * pageSize }, { $limit: pageSize });

    // Select only required fields
    query.push({
      $project: {
        _id: 1,
        name: 1,
        price: 1,
        description: 1,
        image: 1,
        discount: 1,
        points: 1,
        averageRating: 1,
        reviewCount: 1,
        category: 1,
        categoryId: 1,
        brand: 1,
        brandId: 1,
        subCategory: 1,
        subCategoryId: 1,
        model: 1,
        deliveryCharge: 1,
        oldPrice: 1,
        discountedPrice: 1,
        isVisible: 1,
        isTopSelling: 1,
        tax: 1,
        totalAmountWithTax: 1,
        totalAmountWithOutTax: 1,
        wholesalerTaxInvoicePrice: 1,
        wholesalerTaxInvoiceDiscount: 1,
        wholesalerTaxInvoiceAmount: 1,
        wholesalerDeliveryNotePrice: 1,
        wholesalerDeliveryNoteDiscount: 1,
        wholesalerDeliveryNoteAmount: 1,
        retailerTaxInvoicePrice: 1,
        retailerTaxInvoiceDiscount: 1,
        retailerTaxInvoiceAmount: 1,
        retailerDeliveryNotePrice: 1,
        retailerDeliveryNoteDiscount: 1,
        retailerDeliveryNoteAmount: 1,
        hsnCode: 1,
        unitPerBox: 1,
        stock: 1,
        damagedStock: 1,
        minSafetyStock: 1,
        createdAt: 1,
        updatedAt: 1,
      },
    });

    // Fetch products using aggregation
    const products = await Product.aggregate(query);
    // Dynamically map prices to customer's account type (Wholesaler vs Retailer) - Strictly Tax Invoice Only
    const customerType = (user && user.customerType) ? user.customerType : 'retailer';
    const mappedProducts = products.map((p) =>
      formatCustomerProductResponse(p, customerType)
    );

    // Get total product count using the exact same match condition
    const totalProducts = await Product.countDocuments(combinedMatch);
    const totalPages = Math.ceil(totalProducts / pageSize);

    return res.status(200).json({
      success: true,
      data: mappedProducts,
      currentPage,
      totalProducts,
      totalPages,
      hasNextPage: currentPage < totalPages,
      hasPrevPage: currentPage > 1,
    });
  } catch (error) {
    console.error("Error fetching products:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

const getProductsForUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const {
      category,
      type,
      sort,
      searchTitle,
      search,
      q,
      id,
      productId,
      name,
      model,
      minPrice,
      maxPrice,
      brand,
      brandId,
      subCategory,
      subCategoryId,
      isTopSelling,
      topSellingOnly,
      includeAll,
      limit = 10,
      page = 1,
    } = req.query;

    const currentPage = parseInt(page) || 1;
    const pageSize = parseInt(limit) || 10;

    let user = null;
    const targetUserId = userId || req.query?.userId || req.query?.customerId || req.user?.id;
    if (targetUserId) {
      user = await findUserByIdentifier(targetUserId);
    }

    const matchConditions = [
      { isVisible: { $ne: false } },
    ];

    const targetBrand = brandId || brand;
    const hasBrandFilter =
      targetBrand !== undefined && targetBrand !== "" && targetBrand !== "null" && targetBrand !== null;
    if (hasBrandFilter) {
      if (mongoose.Types.ObjectId.isValid(targetBrand)) {
        matchConditions.push({
          $or: [
            { brandId: new mongoose.Types.ObjectId(targetBrand) },
            { brand: targetBrand },
          ],
        });
      } else {
        matchConditions.push({ brand: { $regex: new RegExp(`^${targetBrand}$`, "i") } });
      }
    }

    // Filter by category or type
    const targetCategory = category !== undefined ? category : type;
    const hasCategoryFilter =
      targetCategory !== undefined && targetCategory !== "" && targetCategory !== "null" && targetCategory !== null;
    if (targetCategory !== undefined && targetCategory !== "") {
      if (targetCategory === "null" || targetCategory === null) {
        matchConditions.push({ categoryId: null, $or: [{ category: null }, { category: "" }] });
      } else {
        matchConditions.push({ category: targetCategory });
      }
    }

    const targetSubCategory = subCategoryId || subCategory;
    const hasSubCategoryFilter =
      targetSubCategory !== undefined && targetSubCategory !== "" && targetSubCategory !== "null" && targetSubCategory !== null;
    if (hasSubCategoryFilter) {
      if (mongoose.Types.ObjectId.isValid(targetSubCategory)) {
        matchConditions.push({
          $or: [
            { subCategoryId: new mongoose.Types.ObjectId(targetSubCategory) },
            { subCategory: targetSubCategory },
          ],
        });
      } else {
        matchConditions.push({ subCategory: { $regex: new RegExp(`^${targetSubCategory}$`, "i") } });
      }
    }

    const searchTermCheck = (searchTitle || search || q || name || model || "").toString().trim();
    const targetIdCheck = id || productId;
    const hasAnyCatalogOrSearchFilter = Boolean(
      hasBrandFilter ||
        hasCategoryFilter ||
        hasSubCategoryFilter ||
        searchTermCheck ||
        targetIdCheck
    );

    const explicitTopTrue = isTopSelling === "true" || topSellingOnly === "true";
    if (explicitTopTrue) {
      matchConditions.push({ isTopSelling: true });
    }

    // Filter by specific product ID (id or productId)
    const targetId = id || productId;
    if (targetId) {
      if (mongoose.Types.ObjectId.isValid(targetId)) {
        matchConditions.push({ _id: new mongoose.Types.ObjectId(targetId) });
      } else {
        matchConditions.push({ _id: null });
      }
    }

    // Direct filter by name
    if (name && typeof name === "string" && name.trim()) {
      matchConditions.push({ name: { $regex: name.trim(), $options: "i" } });
    }

    // Direct filter by model
    if (model && typeof model === "string" && model.trim()) {
      matchConditions.push({ model: { $regex: model.trim(), $options: "i" } });
    }

    // General search across name, category, model, description, and ID
    const searchTerm = (searchTitle || search || q || "").toString().trim();
    if (searchTerm) {
      const orConditions = [
        { name: { $regex: searchTerm, $options: "i" } },
        { category: { $regex: searchTerm, $options: "i" } },
        { model: { $regex: searchTerm, $options: "i" } },
        { description: { $regex: searchTerm, $options: "i" } },
      ];

      if (mongoose.Types.ObjectId.isValid(searchTerm)) {
        orConditions.push({ _id: new mongoose.Types.ObjectId(searchTerm) });
      }

      matchConditions.push({ $or: orConditions });
    }

    // Price range filters
    if (minPrice !== undefined && minPrice !== "" && !isNaN(minPrice)) {
      matchConditions.push({ price: { $gte: parseFloat(minPrice) } });
    }
    if (maxPrice !== undefined && maxPrice !== "" && !isNaN(maxPrice)) {
      matchConditions.push({ price: { $lte: parseFloat(maxPrice) } });
    }

    const combinedMatch = matchConditions.length === 1 ? matchConditions[0] : { $and: matchConditions };

    const query = [
      { $match: combinedMatch }
    ];

    // Lookup to join with product reviews
    query.push(
      {
        $lookup: {
          from: "productreviews",
          localField: "_id",
          foreignField: "productId",
          as: "reviews",
        },
      },
      {
        $addFields: {
          averageRating: { $ifNull: [{ $avg: "$reviews.rating" }, 0] },
          reviewCount: { $size: "$reviews" },
          oldPrice: {
            $add: [
              "$totalAmountWithTax",
              { $multiply: ["$totalAmountWithTax", { $divide: ["$discount", 100] }] },
            ],
          },
          discountedPrice: "$totalAmountWithTax",
        },
      }
    );

    // Sorting logic
    const sortStage = {};
    if (sort === "lowprice") {
      sortStage.price = 1;
    } else if (sort === "highprice") {
      sortStage.price = -1;
    } else if (sort === "toprated") {
      sortStage.averageRating = -1;
    } else if (sort === "bestoffer") {
      sortStage.discount = -1;
    } else if (sort === "newest") {
      sortStage.createdAt = -1;
    }

    if (Object.keys(sortStage).length) {
      query.push({ $sort: sortStage });
    }

    // Pagination
    query.push({ $skip: (currentPage - 1) * pageSize }, { $limit: pageSize });

    // Select only required fields
    query.push({
      $project: {
        _id: 1,
        name: 1,
        price: 1,
        description: 1,
        image: 1,
        discount: 1,
        points: 1,
        averageRating: 1,
        reviewCount: 1,
        category: 1,
        categoryId: 1,
        brand: 1,
        brandId: 1,
        subCategory: 1,
        subCategoryId: 1,
        model: 1,
        deliveryCharge: 1,
        oldPrice: 1,
        discountedPrice: 1,
        isTopSelling: 1,
        tax: 1,
        totalAmountWithTax: 1,
        totalAmountWithOutTax: 1,
        wholesalerTaxInvoicePrice: 1,
        wholesalerTaxInvoiceDiscount: 1,
        wholesalerTaxInvoiceAmount: 1,
        wholesalerDeliveryNotePrice: 1,
        wholesalerDeliveryNoteDiscount: 1,
        wholesalerDeliveryNoteAmount: 1,
        retailerTaxInvoicePrice: 1,
        retailerTaxInvoiceDiscount: 1,
        retailerTaxInvoiceAmount: 1,
        retailerDeliveryNotePrice: 1,
        retailerDeliveryNoteDiscount: 1,
        retailerDeliveryNoteAmount: 1,
        hsnCode: 1,
        unitPerBox: 1,
        stock: 1,
        damagedStock: 1,
        minSafetyStock: 1,
      },
    });

    // Fetch products using aggregation
    const products = await Product.aggregate(query);
    // Dynamically map prices to customer's account type (Wholesaler vs Retailer) - Strictly Tax Invoice Only
    const customerType = (user && user.customerType) ? user.customerType : 'retailer';
    const mappedProducts = products.map((p) =>
      formatCustomerProductResponse(p, customerType)
    );

    // Get total product count using the exact same match condition
    const totalProducts = await Product.countDocuments(combinedMatch);
    const totalPages = Math.ceil(totalProducts / pageSize);

    return res.status(200).json({
      success: true,
      data: mappedProducts,
      currentPage,
      totalProducts,
      totalPages,
      hasNextPage: currentPage < totalPages,
      hasPrevPage: currentPage > 1,
    });
  } catch (error) {
    console.error("Error fetching products:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};
 
//get product by ID
const getProductById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID" });
    }

    const rawUserId = req.query?.userId || req.query?.customerId || req.params?.userId || req.user?.id;
    let user = null;
    if (rawUserId) {
      user = await findUserByIdentifier(rawUserId);
    }
    const customerType = (user && user.customerType && String(user.customerType).trim()) || (req.query?.customerType && String(req.query.customerType).trim()) || 'retailer';

    const product = await Product.findById(id).lean();

    if (!product || product.isVisible === false) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found or currently unavailable" });
    }

    const mappedProduct = formatCustomerProductResponse(product, customerType, {
      shareableLink: `https://neargud-be.onrender.com/api/admin/products/getProductById/${id}`,
    });

    return res.status(200).json({ success: true, data: mappedProduct });
  } catch (error) {
    console.error("Error fetching product by ID:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// admin getAllProducts
const getAdminProducts = async (req, res) => {
  try {
    const {
      searchTitle,
      search,
      limit,
      page,
      productId,
      startDate,
      endDate,
      brand,
      brandId,
      category,
      categoryId,
      subCategory,
      subCategoryId,
      isTopSelling,
    } = req.query;
    const currentPage = parseInt(page) || 1;
    const pageSize = parseInt(limit) || 10;
    const rawSearch = (searchTitle || search || "").trim();

    const query = [];
    const countMatchConditions = [];

    // Filter by Brand
    const targetBrand = (brandId || brand || "").trim();
    if (targetBrand && targetBrand !== "null" && targetBrand !== "all") {
      let brandFilter;
      if (mongoose.Types.ObjectId.isValid(targetBrand)) {
        brandFilter = {
          $or: [
            { brandId: new mongoose.Types.ObjectId(targetBrand) },
            { brand: targetBrand },
          ],
        };
      } else {
        brandFilter = { brand: { $regex: new RegExp(`^${targetBrand}$`, "i") } };
      }
      query.push({ $match: brandFilter });
      countMatchConditions.push(brandFilter);
    }

    // Filter by Category
    const targetCategory = (categoryId || category || "").trim();
    if (targetCategory && targetCategory !== "null" && targetCategory !== "all") {
      let categoryFilter;
      if (mongoose.Types.ObjectId.isValid(targetCategory)) {
        categoryFilter = {
          $or: [
            { categoryId: new mongoose.Types.ObjectId(targetCategory) },
            { category: targetCategory },
          ],
        };
      } else {
        categoryFilter = { category: { $regex: new RegExp(`^${targetCategory}$`, "i") } };
      }
      query.push({ $match: categoryFilter });
      countMatchConditions.push(categoryFilter);
    }

    // Filter by SubCategory
    const targetSubCategory = (subCategoryId || subCategory || "").trim();
    if (targetSubCategory && targetSubCategory !== "null" && targetSubCategory !== "all") {
      let subCategoryFilter;
      if (mongoose.Types.ObjectId.isValid(targetSubCategory)) {
        subCategoryFilter = {
          $or: [
            { subCategoryId: new mongoose.Types.ObjectId(targetSubCategory) },
            { subCategory: targetSubCategory },
          ],
        };
      } else {
        subCategoryFilter = { subCategory: { $regex: new RegExp(`^${targetSubCategory}$`, "i") } };
      }
      query.push({ $match: subCategoryFilter });
      countMatchConditions.push(subCategoryFilter);
    }

    // Filter by Top Selling status
    if (isTopSelling === "true") {
      const topFilter = { isTopSelling: true };
      query.push({ $match: topFilter });
      countMatchConditions.push(topFilter);
    } else if (isTopSelling === "false") {
      const nonTopFilter = { isTopSelling: { $ne: true } };
      query.push({ $match: nonTopFilter });
      countMatchConditions.push(nonTopFilter);
    }

    // Filter by searchTitle / search
    if (rawSearch) {
      const searchMatch = {
        $or: [
          { name: { $regex: rawSearch, $options: "i" } },
          { category: { $regex: rawSearch, $options: "i" } },
          { brand: { $regex: rawSearch, $options: "i" } },
          { subCategory: { $regex: rawSearch, $options: "i" } },
          { model: { $regex: rawSearch, $options: "i" } },
        ],
      };
      query.push({ $match: searchMatch });
      countMatchConditions.push(searchMatch);
    }

    // Prepare productIdsArray from query param
    let productIdsArray = [];
    if (productId) {
      productIdsArray = Array.isArray(productId)
        ? productId
        : typeof productId === "string" && productId.includes(",")
        ? productId.split(",")
        : [productId];
    }

    // Exclude specific productIds
    if (productIdsArray.length > 0) {
      const objectIdArray = productIdsArray.map(id => new mongoose.Types.ObjectId(id));
      const ninFilter = { _id: { $nin: objectIdArray } };
      query.push({ $match: ninFilter });
      countMatchConditions.push(ninFilter);
    }

    // Date range filter
    if (startDate || endDate) {
      const dateMatch = {};
      if (startDate) {
        const s = new Date(startDate);
        if (!isNaN(s.getTime())) {
          s.setHours(0, 0, 0, 0);
          dateMatch.$gte = s;
        }
      }
      if (endDate) {
        const e = new Date(endDate);
        if (!isNaN(e.getTime())) {
          e.setHours(23, 59, 59, 999);
          dateMatch.$lte = e;
        }
      }
      if (Object.keys(dateMatch).length > 0) {
        query.push({ $match: { createdAt: dateMatch } });
        countMatchConditions.push({ createdAt: dateMatch });
      }
    }

    // Projection
    query.push({
      $project: {
        _id: 1,
        name: 1,
        isVisible: 1,
        isTopSelling: 1,
        description: 1,
        price: 1,
        tax: 1,
        category: 1,
        categoryId: 1,
        brand: 1,
        brandId: 1,
        subCategory: 1,
        subCategoryId: 1,
        model: 1,
        deliveryCharge: 1,
        image: 1,
        points: 1,
        discount: 1,
        totalAmountWithTax: 1,
        totalAmountWithOutTax: 1,
        wholesalerTaxInvoicePrice: 1,
        wholesalerTaxInvoiceDiscount: 1,
        wholesalerTaxInvoiceAmount: 1,
        wholesalerDeliveryNotePrice: 1,
        wholesalerDeliveryNoteDiscount: 1,
        wholesalerDeliveryNoteAmount: 1,
        retailerTaxInvoicePrice: 1,
        retailerTaxInvoiceDiscount: 1,
        retailerTaxInvoiceAmount: 1,
        retailerDeliveryNotePrice: 1,
        retailerDeliveryNoteDiscount: 1,
        retailerDeliveryNoteAmount: 1,
        stock: 1,
        damagedStock: 1,
        minSafetyStock: 1,
        supplierProductId: 1,
        hsnCode: 1,
        unitPerBox: 1,
        isConfigured: 1,
        createdAt: 1,
      },
    });

    // Sorting & Pagination
    query.push({ $sort: { createdAt: -1, _id: 1 } });

    if (currentPage && pageSize) {
      query.push({ $skip: (currentPage - 1) * pageSize });
      query.push({ $limit: pageSize });
    }

    const products = await Product.aggregate(query);

    // Count query
    const finalCountQuery =
      countMatchConditions.length === 0
        ? {}
        : countMatchConditions.length === 1
        ? countMatchConditions[0]
        : { $and: countMatchConditions };

    const totalProducts = await Product.countDocuments(finalCountQuery);
    const totalPages = Math.ceil(totalProducts / pageSize);

    res.status(200).json({
      success: true,
      data: products,
      currentPage,
      totalProducts,
      totalPages,
      hasNextPage: currentPage < totalPages,
      hasPrevPage: currentPage > 1,
    });
  } catch (error) {
    console.error("Error fetching admin products:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const getAdminProductById = async (req, res) => {
  try {
    const { id } = req.params;

    if(!id){
      return res.status(400).json({
        message:'id is required',
        success:false
      })
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID" });
    }
 
    const product = await Product.findById(id);
 
    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }
 
    const productObj = product.toObject ? product.toObject() : product;
    productObj.pricing = getPricingMatrix(productObj);
    res.status(200).json({ success: true, data: productObj, message: 'product fetch successfull' });
  } catch (error) {
    console.error("Error fetching product:", error);
    res.status(500).json({ success: false,error:error.message, message: "Internal server error" });
  }
};
// Delete product
const deleteProduct = async (req, res) => {
  try {

    const { id } = req.params;

    if(!id){
      return res.status(400).json({
        message:'id is required',
        success:false
      })
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID" });
    }

    const deletedReviews = await ProductReview.deleteMany({ productId: id });
    const deletedProduct = await Product.findByIdAndDelete(id);
    // Delete images from Cloudinary
    // do not delete images from cloudinary if product in orders
    const orders = await Order.find({ "products.productId": id });

    if(orders.length === 0) {
    if (deletedProduct.image && deletedProduct.image.length > 0) {
      for (const image of deletedProduct.image) {
      const publicId = image.split("/upload/")[1].split(".")[0].split("/").slice(1).join("/");  // Extract public ID from the URL
      await cloudinary.uploader.destroy(publicId, (error, result) => {
        if (error) {
        console.error(`Error deleting image ${publicId} from Cloudinary:`, error);
        } else {
        console.log(`Image ${publicId} deleted from Cloudinary:`, result);
        }
      });
      }
    }
    }
    if (!deletedProduct) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }
 
    return res
      .status(200)
      .json({ success: true, message: "Product deleted successfully" });
  } catch (error) {
    console.error("Error deleting product:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};
 
// Function to get all categories name of customer
const getCategoriesForAdmin = async (req, res) => {
  try{
    // fetch all categories form existing products
    const categories = await Category.distinct("name", { name: { $ne: null } });
    res.status(200).json({ success: true, data: categories,message:'categories fetched successfully' });
  }
  catch (error) {
    console.error("Error deleting product:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

 
// Function to get all categories name of customer
const getCategories = async (req, res) => {
  try{
    // fetch all categories form existing products
    const categories = await Category.find().select('name image');
    res.status(200).json({ success: true, data: categories,message:'categories fetched successfully' });
  }
  catch (error) {
    console.error("Error deleting product:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// Function to get all categories name of supplier
const getCategoriesForSupplier = async (req, res) => {
  try{
    // fetch all categories form existing products
    const categories = await SupplierCategory.distinct("name", { name: { $ne: null } });
    res.status(200).json({ success: true, data: categories,message:'supplier categories fetched successfully' });
  }
  catch (error) {
    console.error("Error deleting product:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
}; 

const addProductForSupplier = async (req, res) => {
  try {
    const {
      name,
      price,
      tax,
      category,
      brand,
      brandId,
      subCategory,
      subCategoryId,
      description,
      discount,
      points,
      model,
      deliveryCharge,
      hsnCode,
      unitPerBox,
      totalAmountWithTax,
      totalAmountWithOutTax,
    } = req.body;
 
    // Validate required fields
    if (
      !name ||
      !price 
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Missing required fields name and price are required" });
    }
 
    // Handle image upload
    let imageUrl = [];
    if (req.files && req.files.image) {
      imageUrl = req.files.image.map((file) => file.path);
    }
 
   
 
    // Convert values to numbers safely with 2 decimal precision
    const priceNumber = Number((parseFloat(price) || 0).toFixed(2));
    const taxNumber = Number((parseFloat(tax) || 0).toFixed(2));
    const discountNumber = Number((parseFloat(discount) || 0).toFixed(2));
    const pointsNumber = parseFloat(points) || 0;
    const deliveryChargeNumber = Number((parseFloat(deliveryCharge) || 0).toFixed(2));
    let totalAmountWithTaxNumber = 0;
    let totalAmountWithOutTaxNumber = 0;

    if (totalAmountWithTax !== undefined && totalAmountWithTax !== "") {
      totalAmountWithTaxNumber = Number((parseFloat(totalAmountWithTax) || 0).toFixed(2));
    } else {
      const gstAmt = Number(((priceNumber * taxNumber) / 100).toFixed(2));
      const discAmt = Number(((priceNumber * discountNumber) / 100).toFixed(2));
      totalAmountWithTaxNumber = Math.max(0, Number((priceNumber + gstAmt - discAmt + deliveryChargeNumber).toFixed(2)));
    }

    if (totalAmountWithOutTax !== undefined && totalAmountWithOutTax !== "") {
      totalAmountWithOutTaxNumber = Number((parseFloat(totalAmountWithOutTax) || 0).toFixed(2));
    } else {
      const discAmt = Number(((priceNumber * discountNumber) / 100).toFixed(2));
      totalAmountWithOutTaxNumber = Math.max(0, Number((priceNumber - discAmt + deliveryChargeNumber).toFixed(2)));
    }

    if(totalAmountWithTaxNumber < totalAmountWithOutTaxNumber){
      return res.status(400).json({ success: false, message: "Total amount with tax should be greater than or equal to total amount without tax" });
    }
 
    const quantityNumber = Math.max(0, parseInt(req.body.quantity, 10) || 0);

    const product = new SupplierProduct({
      name,
      price: priceNumber,
      tax: taxNumber,
      category:category?category.toLowerCase() :null,
      model: model  ,
      totalAmountWithOutTax: totalAmountWithOutTaxNumber,
      totalAmountWithTax: totalAmountWithTaxNumber,
      deliveryCharge: deliveryChargeNumber,
      description,
      image: imageUrl,
      discount: discountNumber,
      points: pointsNumber,
      quantity: quantityNumber,
      hsnCode: hsnCode ? String(hsnCode).trim() : "8708",
      unitPerBox: unitPerBox !== undefined && unitPerBox !== "" ? Math.max(1, parseInt(unitPerBox, 10) || 1) : 1,
      isTopSelling: req.body.isTopSelling === true || req.body.isTopSelling === "true",
    });
 
    await product.save();

    let customerProduct = null;
    const shouldPublish = req.body.publishToCustomer === true || req.body.publishToCustomer === "true";
    if (shouldPublish) {
      if (!(req.body.brand || "").trim()) {
        return res.status(400).json({ success: false, message: "Brand is required when publishing to Customer Products" });
      }
      const retailerPrice = req.body.retailerTaxInvoicePrice !== undefined && req.body.retailerTaxInvoicePrice !== ""
        ? Math.max(0, parseFloat(req.body.retailerTaxInvoicePrice) || 0)
        : priceNumber;
      const retailerDisc = req.body.retailerTaxInvoiceDiscount !== undefined && req.body.retailerTaxInvoiceDiscount !== ""
        ? Math.max(0, Math.min(100, parseFloat(req.body.retailerTaxInvoiceDiscount) || 0))
        : discountNumber;
      const wholesalerPrice = req.body.wholesalerTaxInvoicePrice !== undefined && req.body.wholesalerTaxInvoicePrice !== ""
        ? Math.max(0, parseFloat(req.body.wholesalerTaxInvoicePrice) || 0)
        : priceNumber;
      const wholesalerDisc = req.body.wholesalerTaxInvoiceDiscount !== undefined && req.body.wholesalerTaxInvoiceDiscount !== ""
        ? Math.max(0, Math.min(100, parseFloat(req.body.wholesalerTaxInvoiceDiscount) || 0))
        : discountNumber;

      const calcAmt = (p, d, t, del, isDeliv) => {
        const discAmt = (p * d) / 100;
        const gstAmt = isDeliv ? 0 : (p * t) / 100;
        return Math.max(0, Number((p + gstAmt - discAmt + del).toFixed(2)));
      };

      const rTaxAmt = calcAmt(retailerPrice, retailerDisc, taxNumber, deliveryChargeNumber, false);
      const rDelivAmt = calcAmt(retailerPrice, retailerDisc, 0, deliveryChargeNumber, true);
      const wTaxAmt = calcAmt(wholesalerPrice, wholesalerDisc, taxNumber, deliveryChargeNumber, false);
      const wDelivAmt = calcAmt(wholesalerPrice, wholesalerDisc, 0, deliveryChargeNumber, true);

      const targetCategory = (req.body.targetCategory || req.body.category || "").trim() || "General";
      const targetCategoryId = req.body.categoryId && mongoose.Types.ObjectId.isValid(req.body.categoryId) ? req.body.categoryId : null;
      const targetBrand = (req.body.brand || "").trim() || null;
      const targetBrandId = req.body.brandId && mongoose.Types.ObjectId.isValid(req.body.brandId) ? req.body.brandId : null;
      const targetSubCategory = (req.body.subCategory || "").trim() || null;
      const targetSubCategoryId = req.body.subCategoryId && mongoose.Types.ObjectId.isValid(req.body.subCategoryId) ? req.body.subCategoryId : null;

      customerProduct = new Product({
        supplierProductId: product._id,
        name: product.name,
        price: retailerPrice || priceNumber,
        tax: taxNumber,
        model: product.model || null,
        category: targetCategory.toLowerCase(),
        categoryId: targetCategoryId,
        brand: targetBrand,
        brandId: targetBrandId,
        subCategory: targetSubCategory,
        subCategoryId: targetSubCategoryId,
        description: product.description || "",
        image: imageUrl,
        discount: retailerDisc,
        totalAmountWithTax: rTaxAmt,
        totalAmountWithOutTax: rDelivAmt,
        wholesalerTaxInvoicePrice: wholesalerPrice,
        wholesalerTaxInvoiceDiscount: wholesalerDisc,
        wholesalerTaxInvoiceAmount: wTaxAmt,
        wholesalerDeliveryNotePrice: wholesalerPrice,
        wholesalerDeliveryNoteDiscount: wholesalerDisc,
        wholesalerDeliveryNoteAmount: wDelivAmt,
        retailerTaxInvoicePrice: retailerPrice,
        retailerTaxInvoiceDiscount: retailerDisc,
        retailerTaxInvoiceAmount: rTaxAmt,
        retailerDeliveryNotePrice: retailerPrice,
        retailerDeliveryNoteDiscount: retailerDisc,
        retailerDeliveryNoteAmount: rDelivAmt,
        deliveryCharge: deliveryChargeNumber,
        points: pointsNumber,
        hsnCode: product.hsnCode,
        unitPerBox: product.unitPerBox,
        stock: quantityNumber,
        totalQuantity: quantityNumber,
        damagedStock: 0,
        minSafetyStock: 10,
        isConfigured: true,
        isVisible: true,
      });
      await customerProduct.save();
    }

    res.status(201).json({
      success: true,
      message: shouldPublish
        ? "Supplier Product added and published to Customer Products successfully"
        : "Supplier Product added successfully",
      data: product,
      customerProduct,
    });
  } catch (error) {
    console.error("Error adding product:", error);
    res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

const getAdminProductsForSupplier = async (req, res) => {
  try {
    const {
      searchTitle,
      limit,
      page,
      productId,
      category,
      startDate,
      endDate,
      sortBy = "createdAt",
      sortOrder = "asc",
    } = req.query;
    const currentPage = parseInt(page) || 1;
    const pageSize = parseInt(limit) || 10;

    // Initialize aggregation match conditions
    const matchConditions = {};

    // Filter by search title
    if (searchTitle && searchTitle.trim()) {
      matchConditions.$or = [
        { name: { $regex: searchTitle.trim(), $options: "i" } },
        { category: { $regex: searchTitle.trim(), $options: "i" } },
      ];
    }

    // Filter by category
    if (category && category !== "all") {
      matchConditions.category = { $regex: new RegExp(`^${category.trim()}$`, "i") };
    }

    // Date range filter
    if (startDate || endDate) {
      matchConditions.createdAt = {};
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        matchConditions.createdAt.$gte = s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        matchConditions.createdAt.$lte = e;
      }
    }

    // Exclude products by productId if provided
    if (productId) {
      if (Array.isArray(productId)) {
        matchConditions._id = { $nin: productId.map((id) => new mongoose.Types.ObjectId(id)) };
      } else {
        matchConditions._id = { $ne: new mongoose.Types.ObjectId(productId) };
      }
    }

    // Build aggregation pipeline
    const query = [];
    if (Object.keys(matchConditions).length > 0) {
      query.push({ $match: matchConditions });
    }

    // Select only the required fields for admin
    query.push({
      $project: {
        _id: 1,
        name: 1,
        description: 1,
        price: 1,
        tax: 1,
        category: 1,
        deliveryCharge: 1,
        image: 1,
        points: 1,
        discount: 1,
        totalAmountWithTax: 1,
        totalAmountWithOutTax: 1,
        createdAt: 1,
      },
    });

    // Sort order
    const direction = sortOrder === "desc" ? -1 : 1;
    const allowedSortFields = ["createdAt", "name", "price", "tax", "points", "discount"];
    const sortField = allowedSortFields.includes(sortBy) ? sortBy : "createdAt";
    query.push({ $sort: { [sortField]: direction, _id: 1 } });

    // Pagination
    query.push({ $skip: (currentPage - 1) * pageSize });
    query.push({ $limit: pageSize });

    // Global summary metrics across supplier products
    const [products, totalProducts, stats, latestProduct, distinctCategories] = await Promise.all([
      SupplierProduct.aggregate(query),
      SupplierProduct.countDocuments(matchConditions),
      SupplierProduct.aggregate([
        {
          $group: {
            _id: null,
            totalCatalogProducts: { $sum: 1 },
            avgPrice: { $avg: "$price" },
          },
        },
      ]),
      SupplierProduct.findOne().sort({ createdAt: -1 }).select("name createdAt"),
      SupplierProduct.distinct("category", { category: { $ne: null } }),
    ]);

    const totalPages = Math.ceil(totalProducts / pageSize) || (totalProducts === 0 ? 0 : 1);
    const summary = {
      totalCatalogProducts: stats[0]?.totalCatalogProducts || 0,
      totalCategories: distinctCategories?.length || 0,
      avgPrice: Math.round(stats[0]?.avgPrice || 0),
      latestProductName: latestProduct?.name || "N/A",
      latestProductDate: latestProduct?.createdAt || null,
      availableCategories: distinctCategories || [],
    };

    res.status(200).json({
      success: true,
      data: products,
      currentPage,
      totalProducts,
      totalPages,
      hasNextPage: currentPage < totalPages,
      hasPrevPage: currentPage > 1,
      summary,
    });
  } catch (error) {
    console.error("Error fetching admin products:", error);
    res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

const getAdminProductByIdForSupplier = async (req, res) => {
  try {
    const { id } = req.params;

    if(!id){
      return res.status(400).json({
        message:'id is required',
        success:false
      })
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID" });
    }
 
    const product = await SupplierProduct.findById(id);
 
    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }
 
    res.status(200).json({ success: true, data: product,message:'supplier product fetched successfully'});
  } catch (error) {
    console.error("Error fetching product:", error);
    res.status(500).json({ success: false,error:error.message, message: "Internal server error" });
  }
};

const updateProductForSupplier = async (req, res) => {
  try {
    const { id } = req.params;

    if(!id){
      return res.status(400).json({
        message:'id is required',
        success:false,
      })
    }
 
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID" });
    }
 
    const {
      name,
      price,
      tax,
      category,
      model,
      description,
      discount,
      points,
      deliveryCharge,
      hsnCode,
      unitPerBox,
     
    } = req.body;
  
    let  existingImages = req.body.existingImages
    
    // Handle file uploads
    let imageUrl = req.body.image || [];
 
    if (req.files?.image) {
      const uploadedImages = req.files.image.map((file) => file.path);
      imageUrl = [...imageUrl, ...uploadedImages];
    }
     
   if(imageUrl.length>0){
    if(!existingImages){
      return res.status(400).json({
        message:'existingImages is required',
        success:false
      })
    }
    existingImages = JSON.parse(existingImages)

    if (!Array.isArray(existingImages)) {
      return res
      .status(400)
      .json({ success: false, message: "Existing images must be an array" });
    }
   }

  if(existingImages && imageUrl.length<=0){
    existingImages = JSON.parse(existingImages)
    if (!Array.isArray(existingImages)) {
      return res
      .status(400)
      .json({ success: false, message: "Existing images must be an array" });
    }
  }
    const product = await SupplierProduct.findById(id)

    if(!product){
      return res.status(400).json({
        message:'product not found',
        success:false
      })
    }

    if(name) product.name = name

    if (price !== undefined && price !== "") {
        const priceValue = Number((parseFloat(price) || 0).toFixed(2));
        product.price = priceValue;
        const taxValue = product.tax || 0;
        const discountValue = product.discount || 0;
        const deliveryVal = product.deliveryCharge || 0;

        const gstAmt = Number(((priceValue * taxValue) / 100).toFixed(2));
        const discAmt = Number(((priceValue * discountValue) / 100).toFixed(2));
        product.totalAmountWithTax = Math.max(0, Number((priceValue + gstAmt - discAmt + deliveryVal).toFixed(2)));
        product.totalAmountWithOutTax = Math.max(0, Number((priceValue - discAmt + deliveryVal).toFixed(2)));
    }

    if (tax !== undefined && tax !== "") {
        const taxValue = Number((parseFloat(tax) || 0).toFixed(2));
        product.tax = taxValue;
        const priceValue = product.price || 0;
        const discountValue = product.discount || 0;
        const deliveryVal = product.deliveryCharge || 0;

        const gstAmt = Number(((priceValue * taxValue) / 100).toFixed(2));
        const discAmt = Number(((priceValue * discountValue) / 100).toFixed(2));
        product.totalAmountWithTax = Math.max(0, Number((priceValue + gstAmt - discAmt + deliveryVal).toFixed(2)));
    }
    
    if (category !== undefined) product.category = category ? category.toLowerCase() : null
    
    if(model) product.model = model

    if(description) product.description=description
 
    if (discount !== undefined && discount !== "") {
        const discountValue = Number((parseFloat(discount) || 0).toFixed(2));
        product.discount = discountValue;
        const priceValue = product.price || 0;
        const taxValue = product.tax || 0;
        const deliveryVal = product.deliveryCharge || 0;

        const gstAmt = Number(((priceValue * taxValue) / 100).toFixed(2));
        const discAmt = Number(((priceValue * discountValue) / 100).toFixed(2));
        product.totalAmountWithTax = Math.max(0, Number((priceValue + gstAmt - discAmt + deliveryVal).toFixed(2)));
        product.totalAmountWithOutTax = Math.max(0, Number((priceValue - discAmt + deliveryVal).toFixed(2)));
    }

    if(points !== undefined && points !== "") product.points = parseFloat(points) || 0;
    
    if(deliveryCharge !== undefined && deliveryCharge !== "") {
        product.deliveryCharge = Number((parseFloat(deliveryCharge) || 0).toFixed(2));
    }

    if(hsnCode !== undefined) product.hsnCode = String(hsnCode).trim();
    if(unitPerBox !== undefined && unitPerBox !== "") {
      product.unitPerBox = Math.max(1, parseInt(unitPerBox, 10) || 1);
    }
    if(req.body.quantity !== undefined && req.body.quantity !== "") {
      product.quantity = Math.max(0, parseInt(req.body.quantity, 10) || 0);
    }

    if (req.body.totalAmountWithOutTax !== undefined && req.body.totalAmountWithOutTax !== "") {
      product.totalAmountWithOutTax = Number((parseFloat(req.body.totalAmountWithOutTax) || 0).toFixed(2));
    }
    if (req.body.totalAmountWithTax !== undefined && req.body.totalAmountWithTax !== "") {
      product.totalAmountWithTax = Number((parseFloat(req.body.totalAmountWithTax) || 0).toFixed(2));
    }

    if (imageUrl.length > 0) {
      const filteredImages = product.image.filter(
        (img) => !existingImages.includes(img)
      );
      // Delete filtered images from Cloudinary
      for (const image of filteredImages) {
        const publicId = image.split("/upload/")[1].split(".")[0].split("/").slice(1).join("/"); // Extract public ID from the URL
        await cloudinary.uploader.destroy(publicId, (error, result) => {
          if (error) {
            console.error(`Error deleting image ${publicId} from Cloudinary:`, error);
          } else {
            console.log(`Image ${publicId} deleted from Cloudinary:`, result);
          }
        });
      }
      existingImages = [...existingImages, ...imageUrl];
      product.image = existingImages;
    }

    // Get filteredImages that are in product.image but not in existingImages
    

    if(existingImages && imageUrl.length<=0){
      const filteredImages = product.image.filter(
        (img) => !existingImages.includes(img)
      );
      // Delete filtered images from Cloudinary
      for (const image of filteredImages) {
        const publicId = image.split("/upload/")[1].split(".")[0].split("/").slice(1).join("/");  // Extract public ID from the URL
        await cloudinary.uploader.destroy(publicId, (error, result) => {
          if (error) {
            console.error(`Error deleting image ${publicId} from Cloudinary:`, error);
          } else {
            console.log(`Image ${publicId} deleted from Cloudinary:`, result);
          }
        });
      }
      product.image=existingImages
    } 

    const updatedProduct = await product.save()
    if (!updatedProduct) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }
 
    res.status(200).json({
      success: true,
      message: "Supplier Product updated successfully",
      data: updatedProduct,
    });
  } catch (error) {
    console.error("Error updating product:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const deleteProductForSupplier = async (req, res) => {
  try {

    const { id } = req.params;

    if(!id){
      return res.status(400).json({
        message:'id is required',
        success:false
      })
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID" });
    }

    const deletedProduct = await SupplierProduct.findByIdAndDelete(id);
    // Delete images from Cloudinary
    // do not delete images from cloudinary if product in orders
    const orders = await Order.find({ "products.productId": id });

    if(orders.length === 0) {
    if (deletedProduct.image && deletedProduct.image.length > 0) {
      for (const image of deletedProduct.image) {
      const publicId = image.split("/upload/")[1].split(".")[0].split("/").slice(1).join("/");  // Extract public ID from the URL
      await cloudinary.uploader.destroy(publicId, (error, result) => {
        if (error) {
        console.error(`Error deleting image ${publicId} from Cloudinary:`, error);
        } else {
        console.log(`Image ${publicId} deleted from Cloudinary:`, result);
        }
      });
      }
    }
    }
    if (!deletedProduct) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }
 
    return res
      .status(200)
      .json({ success: true, message: "Product deleted successfully" });
  } catch (error) {
    console.error("Error deleting product:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};
 

/**
 * Transfer a Supplier Product into the Customer Product Catalog
 * Route: POST /api/admin/products/transfer-supplier-product/:id
 * Route Alias: POST /api/admin/products/transferSupplierProductToCustomer/:id
 */
const transferSupplierProductToCustomer = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Valid supplier product ID is required",
      });
    }

    const supplierProd = await SupplierProduct.findById(id);
    if (!supplierProd) {
      return res.status(404).json({
        success: false,
        message: "Supplier product not found",
      });
    }

    // Check if customer product already exists by supplierProductId or exact same name
    const cleanName = (supplierProd.name || "").trim();
    const escapedName = cleanName.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
    const existingCustomerProd = await Product.findOne({
      $or: [
        { supplierProductId: supplierProd._id },
        { name: { $regex: new RegExp(`^${escapedName}$`, "i") } }
      ]
    });

    if (existingCustomerProd) {
      return res.status(409).json({
        success: false,
        alreadyExists: true,
        message: `Product '${supplierProd.name}' already exists in customer catalog.`,
        product: existingCustomerProd,
      });
    }

    // Cost details from supplier
    const unitCostPrice = Number(supplierProd.price || 0);
    const taxNumber = Number(supplierProd.tax || 0);
    const deliveryChargeNumber = Number(supplierProd.deliveryCharge || 0);

    // Selling rates from request body (or fallback to cost price)
    const retailerPrice = req.body?.retailerTaxInvoicePrice !== undefined && req.body?.retailerTaxInvoicePrice !== ""
      ? Math.max(0, parseFloat(req.body.retailerTaxInvoicePrice) || 0)
      : unitCostPrice;
    const retailerDisc = Math.max(0, Math.min(100, parseFloat(req.body?.retailerTaxInvoiceDiscount) || 0));

    const wholesalerPrice = req.body?.wholesalerTaxInvoicePrice !== undefined && req.body?.wholesalerTaxInvoicePrice !== ""
      ? Math.max(0, parseFloat(req.body.wholesalerTaxInvoicePrice) || 0)
      : unitCostPrice;
    const wholesalerDisc = Math.max(0, Math.min(100, parseFloat(req.body?.wholesalerTaxInvoiceDiscount) || 0));

    // Target taxonomy from request body
    const targetCategory = (req.body?.category || req.body?.targetCategory || "").trim() || supplierProd.category || "General";
    const targetCategoryId = req.body?.categoryId && mongoose.Types.ObjectId.isValid(req.body.categoryId)
      ? req.body.categoryId
      : null;
    const targetBrand = (req.body?.brand || "").trim() || null;
    const targetBrandId = req.body?.brandId && mongoose.Types.ObjectId.isValid(req.body.brandId)
      ? req.body.brandId
      : null;
    const targetSubCategory = (req.body?.subCategory || "").trim() || null;
    const targetSubCategoryId = req.body?.subCategoryId && mongoose.Types.ObjectId.isValid(req.body.subCategoryId)
      ? req.body.subCategoryId
      : null;

    const rTaxAmt = req.body?.retailerTaxInvoiceAmount !== undefined && req.body?.retailerTaxInvoiceAmount !== ""
      ? parseFloat(req.body.retailerTaxInvoiceAmount) || 0
      : calculateFinalAmount(retailerPrice, retailerDisc, taxNumber, deliveryChargeNumber, false);
    const rDelivAmt = req.body?.retailerDeliveryNoteAmount !== undefined && req.body?.retailerDeliveryNoteAmount !== ""
      ? parseFloat(req.body.retailerDeliveryNoteAmount) || 0
      : calculateFinalAmount(retailerPrice, retailerDisc, 0, deliveryChargeNumber, true);
    const wTaxAmt = req.body?.wholesalerTaxInvoiceAmount !== undefined && req.body?.wholesalerTaxInvoiceAmount !== ""
      ? parseFloat(req.body.wholesalerTaxInvoiceAmount) || 0
      : calculateFinalAmount(wholesalerPrice, wholesalerDisc, taxNumber, deliveryChargeNumber, false);
    const wDelivAmt = req.body?.wholesalerDeliveryNoteAmount !== undefined && req.body?.wholesalerDeliveryNoteAmount !== ""
      ? parseFloat(req.body.wholesalerDeliveryNoteAmount) || 0
      : calculateFinalAmount(wholesalerPrice, wholesalerDisc, 0, deliveryChargeNumber, true);

    const hsn = (req.body?.hsnCode || "").trim() || "8708";
    const units = Math.max(1, parseInt(req.body?.unitPerBox, 10) || 1);

    // Compute initial stock from supplier purchase orders and supplier product
    let initialSupplierStock = Number(supplierProd.quantity || 0);
    try {
      const orders = await SupplierOrder.find({
        $or: [
          { "products.productId": supplierProd._id },
          { "products.productName": { $regex: new RegExp(`^${escapedName}$`, "i") } }
        ]
      }).lean();
      for (const order of orders) {
        if (Array.isArray(order.products)) {
          for (const item of order.products) {
            const matchesId = item.productId && item.productId.toString() === supplierProd._id.toString();
            const matchesName = item.productName && item.productName.trim().toLowerCase() === cleanName.toLowerCase();
            if (matchesId || matchesName) {
              initialSupplierStock += Number(item.quantity || 0);
            }
          }
        }
      }
    } catch (err) {
      console.error("Error calculating supplier stock in transferSupplierProductToCustomer:", err);
    }

    const newCustomerProduct = new Product({
      supplierProductId: supplierProd._id,
      name: supplierProd.name,
      price: retailerPrice || unitCostPrice,
      tax: taxNumber,
      model: supplierProd.model || null,
      category: targetCategory.toLowerCase(),
      categoryId: targetCategoryId,
      brand: targetBrand,
      brandId: targetBrandId,
      subCategory: targetSubCategory,
      subCategoryId: targetSubCategoryId,
      description: supplierProd.description || "",
      image: Array.isArray(supplierProd.image) ? supplierProd.image : (supplierProd.image ? [supplierProd.image] : []),
      discount: retailerDisc,
      totalAmountWithTax: rTaxAmt,
      totalAmountWithOutTax: rDelivAmt,
      wholesalerTaxInvoicePrice: wholesalerPrice,
      wholesalerTaxInvoiceDiscount: wholesalerDisc,
      wholesalerTaxInvoiceAmount: wTaxAmt,
      wholesalerDeliveryNotePrice: wholesalerPrice,
      wholesalerDeliveryNoteDiscount: wholesalerDisc,
      wholesalerDeliveryNoteAmount: wDelivAmt,
      retailerTaxInvoicePrice: retailerPrice,
      retailerTaxInvoiceDiscount: retailerDisc,
      retailerTaxInvoiceAmount: rTaxAmt,
      retailerDeliveryNotePrice: retailerPrice,
      retailerDeliveryNoteDiscount: retailerDisc,
      retailerDeliveryNoteAmount: rDelivAmt,
      deliveryCharge: deliveryChargeNumber,
      points: Number(supplierProd.points || 0),
      hsnCode: hsn,
      unitPerBox: units,
      stock: initialSupplierStock,
      totalQuantity: initialSupplierStock,
      damagedStock: 0,
      minSafetyStock: 10,
      isConfigured: true,
      isVisible: true,
    });

    await newCustomerProduct.save();

    if (initialSupplierStock > 0) {
      try {
        await InventoryAdjustmentLog.create({
          productId: newCustomerProduct._id,
          productName: newCustomerProduct.name,
          correctionType: "Stock In",
          actionType: "addition",
          quantity: initialSupplierStock,
          previousStock: 0,
          newStock: initialSupplierStock,
          previousDamagedStock: 0,
          newDamagedStock: 0,
          remarks: `Initial inward stock from Supplier Order(s) upon transfer (${initialSupplierStock} units)`,
          adjustedByName: req.admin?.userName || req.user?.name || "Admin (Transfer)",
        });
      } catch (logErr) {
        console.error("Error creating adjustment log in transferSupplierProductToCustomer:", logErr);
      }
    }

    return res.status(201).json({
      success: true,
      message: `Product '${supplierProd.name}' successfully transferred to Customer Catalog!`,
      product: newCustomerProduct,
    });
  } catch (error) {
    console.error("transferSupplierProductToCustomer Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while transferring supplier product to customer catalog",
      error: error.message,
    });
  }
};

// Bulk update products - update brand, category, subCategory for multiple products
const bulkUpdateProducts = async (req, res) => {
  try {
    const { productIds, brand, brandId, category, categoryId, subCategory, subCategoryId } = req.body;

    // Validate required fields
    if (!productIds || !Array.isArray(productIds) || productIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "productIds array is required and cannot be empty",
      });
    }

    // Brand is mandatory
    if (!brand || !brand.trim()) {
      return res.status(400).json({
        success: false,
        message: "Brand is required for bulk update",
      });
    }

    // Validate all product IDs
    const validProductIds = productIds.filter(id => mongoose.Types.ObjectId.isValid(id));
    if (validProductIds.length !== productIds.length) {
      return res.status(400).json({
        success: false,
        message: "One or more invalid product IDs provided",
      });
    }

    // Convert to ObjectIds
    const objectIds = validProductIds.map(id => new mongoose.Types.ObjectId(id));

    // Prepare update object
    const updateData = {
      brand: brand.trim(),
      brandId: brandId && mongoose.Types.ObjectId.isValid(brandId) ? brandId : null,
    };

    // If category is provided, update it; otherwise remove existing category
    if (category !== undefined && category !== "" && category !== "null") {
      updateData.category = category.toLowerCase();
      updateData.categoryId = categoryId && mongoose.Types.ObjectId.isValid(categoryId) ? categoryId : null;
    } else {
      // Remove category and subCategory when only brand is provided
      updateData.category = null;
      updateData.categoryId = null;
      updateData.subCategory = null;
      updateData.subCategoryId = null;
    }

    // If subCategory is provided (and category is also provided), update it
    if (subCategory !== undefined && subCategory !== "" && subCategory !== "null" && updateData.category) {
      updateData.subCategory = subCategory.trim();
      updateData.subCategoryId = subCategoryId && mongoose.Types.ObjectId.isValid(subCategoryId) ? subCategoryId : null;
    } else if (!updateData.category) {
      // If no category, ensure subCategory is also removed
      updateData.subCategory = null;
      updateData.subCategoryId = null;
    }

    // Perform bulk update
    const result = await Product.updateMany(
      { _id: { $in: objectIds } },
      { $set: updateData }
    );

    // Fetch updated products for response
    const updatedProducts = await Product.find({ _id: { $in: objectIds } })
      .select("_id name brand category subCategory brandId categoryId subCategoryId")
      .lean();

    return res.status(200).json({
      success: true,
      message: `Successfully updated ${result.modifiedCount} product(s)`,
      data: {
        matchedCount: result.matchedCount,
        modifiedCount: result.modifiedCount,
        products: updatedProducts,
      },
    });
  } catch (error) {
    console.error("bulkUpdateProducts Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while bulk updating products",
      error: error.message,
    });
  }
};

const bulkTransferSupplierProductsToCustomer = async (req, res) => {
  try {
    const { productIds, brand, brandId, category, categoryId, subCategory, subCategoryId } = req.body;
    if (!Array.isArray(productIds) || productIds.length === 0) {
      return res.status(400).json({ success: false, message: "Please select at least one supplier product" });
    }
    if (!(brand || "").trim()) {
      return res.status(400).json({ success: false, message: "Brand is required for bulk transfer" });
    }

    const validIds = productIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
    const supplierProds = await SupplierProduct.find({ _id: { $in: validIds } }).lean();

    let transferredCount = 0;
    let skippedCount = 0;

    const targetBrand = brand.trim();
    const targetBrandId = brandId && mongoose.Types.ObjectId.isValid(brandId) ? brandId : null;
    const targetCategoryId = categoryId && mongoose.Types.ObjectId.isValid(categoryId) ? categoryId : null;
    const targetSubCategory = (subCategory || "").trim() || null;
    const targetSubCategoryId = subCategoryId && mongoose.Types.ObjectId.isValid(subCategoryId) ? subCategoryId : null;

    for (const sp of supplierProds) {
      const exists = await Product.findOne({ supplierProductId: sp._id }).select("_id").lean();
      if (exists) {
        skippedCount++;
        continue;
      }

      const unitPrice = Number(sp.price || 0);
      const taxNum = Number(sp.tax || 0);
      const discNum = Number(sp.discount || 0);
      const delivNum = Number(sp.deliveryCharge || 0);
      const gstAmt = (unitPrice * taxNum) / 100;
      const discAmt = (unitPrice * discNum) / 100;
      const withTax = Math.max(0, Number((unitPrice + gstAmt - discAmt + delivNum).toFixed(2)));
      const withoutTax = Math.max(0, Number((unitPrice - discAmt + delivNum).toFixed(2)));
      const targetCat = (category || sp.category || "General").trim().toLowerCase();

      await Product.create({
        supplierProductId: sp._id,
        name: sp.name,
        price: unitPrice,
        tax: taxNum,
        model: sp.model || null,
        category: targetCat,
        categoryId: targetCategoryId,
        brand: targetBrand,
        brandId: targetBrandId,
        subCategory: targetSubCategory,
        subCategoryId: targetSubCategoryId,
        description: sp.description || "",
        image: Array.isArray(sp.image) ? sp.image : (sp.image ? [sp.image] : []),
        discount: discNum,
        totalAmountWithTax: withTax,
        totalAmountWithOutTax: withoutTax,
        wholesalerTaxInvoicePrice: unitPrice,
        wholesalerTaxInvoiceDiscount: discNum,
        wholesalerTaxInvoiceAmount: withTax,
        wholesalerDeliveryNotePrice: unitPrice,
        wholesalerDeliveryNoteDiscount: discNum,
        wholesalerDeliveryNoteAmount: withoutTax,
        retailerTaxInvoicePrice: unitPrice,
        retailerTaxInvoiceDiscount: discNum,
        retailerTaxInvoiceAmount: withTax,
        retailerDeliveryNotePrice: unitPrice,
        retailerDeliveryNoteDiscount: discNum,
        retailerDeliveryNoteAmount: withoutTax,
        deliveryCharge: delivNum,
        points: Number(sp.points || 0),
        hsnCode: sp.hsnCode || "8708",
        unitPerBox: sp.unitPerBox || 1,
        stock: Number(sp.quantity || 0),
        totalQuantity: Number(sp.quantity || 0),
        damagedStock: 0,
        minSafetyStock: 10,
        isConfigured: true,
        isVisible: true,
      });
      transferredCount++;
    }

    return res.status(200).json({
      success: true,
      transferredCount,
      skippedCount,
      message: `${transferredCount} product(s) transferred${skippedCount ? `, ${skippedCount} already existed (skipped)` : ""}`,
    });
  } catch (error) {
    console.error("Error in bulkTransferSupplierProductsToCustomer:", error);
    return res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

module.exports = {
  transferSupplierProductToCustomer,
  bulkTransferSupplierProductsToCustomer,
  bulkUpdateProducts,
  //admin functions for customer products
  addProduct,
  makeProductVisibleOrHiddenForApp,
  toggleTopSellingProduct,
  getAdminProductById,
  updateProduct,
  deleteProduct,
  getAdminProducts,
  getCategoriesForAdmin,
  getCategories,
  //admin functions for supplier products
  addProductForSupplier,
  getAdminProductByIdForSupplier,
  getAdminProductsForSupplier,
  getCategoriesForSupplier,
  updateProductForSupplier,
  deleteProductForSupplier,
  //user functions
  getProducts,
  getProductsForUser,
  getProductById,
};