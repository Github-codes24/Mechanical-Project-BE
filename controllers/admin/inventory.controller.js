const mongoose = require("mongoose");
const Product = require("../../models/productModel");
const SupplierOrder = require("../../models/supplierOrderModel");
const SupplierProduct = require("../../models/supplierProductsModel");
const InventoryAdjustmentLog = require("../../models/inventoryAdjustmentLogModel");
const AdminNotification = require("../../models/adminNotificationModel");
const {
  checkAndNotifyLowStock,
  checkAllProductsLowStock,
} = require("../../utils/inventoryNotificationHelper");

/**
 * Calculates total inward quantity received from supplier purchase orders and supplier product definition.
 */
const calculateSupplierInwardQuantity = async (product) => {
  try {
    let totalQty = 0;
    const supplierProdId = product.supplierProductId;
    const prodName = (product.name || "").trim();
    const escapedName = prodName.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");

    // 1. Check if SupplierProduct has a base quantity
    if (supplierProdId && mongoose.Types.ObjectId.isValid(supplierProdId)) {
      const sp = await SupplierProduct.findById(supplierProdId).lean();
      if (sp && Number(sp.quantity || 0) > 0) {
        totalQty += Number(sp.quantity);
      }
    } else if (prodName) {
      const sp = await SupplierProduct.findOne({
        name: { $regex: new RegExp(`^${escapedName}$`, "i") },
      }).lean();
      if (sp) {
        if (!product.supplierProductId) {
          product.supplierProductId = sp._id;
        }
        if (Number(sp.quantity || 0) > 0) {
          totalQty += Number(sp.quantity);
        }
      }
    }

    // 2. Query SupplierOrder collection for any purchase orders containing this product
    const orderConditions = [];
    if (product.supplierProductId && mongoose.Types.ObjectId.isValid(product.supplierProductId)) {
      orderConditions.push({ "products.productId": product.supplierProductId });
    }
    if (prodName) {
      orderConditions.push({ "products.productName": { $regex: new RegExp(`^${escapedName}$`, "i") } });
    }

    if (orderConditions.length > 0) {
      const orders = await SupplierOrder.find({ $or: orderConditions }).lean();
      for (const order of orders) {
        if (Array.isArray(order.products)) {
          for (const item of order.products) {
            const matchesId = product.supplierProductId && item.productId && item.productId.toString() === product.supplierProductId.toString();
            const matchesName = prodName && item.productName && item.productName.trim().toLowerCase() === prodName.toLowerCase();
            if (matchesId || matchesName) {
              totalQty += Number(item.quantity || 0);
            }
          }
        }
      }
    }

    return totalQty;
  } catch (err) {
    console.error("calculateSupplierInwardQuantity Error:", err);
    return 0;
  }
};

/**
 * Format currency in Indian Rupees format (e.g. ₹ 499)
 */
const formatCurrency = (amount) => {
  const num = Number(amount || 0);
  return `₹ ${num.toLocaleString("en-IN")}`;
};

/**
 * Calculate dynamic stock status based on stock & minimum safety threshold
 * - "Out of Stock" (Red)    : stock === 0
 * - "Low Stock" (Orange)    : stock > 0 and stock <= minSafetyStock
 * - "Available" (Green)     : stock > minSafetyStock
 */
const calculateStockStatus = (stock, minSafetyStock) => {
  const s = Number(stock || 0);
  if (s <= 0) return "Out of Stock";
  if (
    minSafetyStock !== null &&
    minSafetyStock !== undefined &&
    minSafetyStock !== "" &&
    s <= Number(minSafetyStock)
  ) {
    return "Low Stock";
  }
  return "Available";
};

/**
 * Visual badge color helper matching Figma design
 */
const getStatusBadge = (status) => {
  switch (status) {
    case "Available":
      return { text: "Available", color: "green", bgHex: "#E6F4EA", textHex: "#137333" };
    case "Low Stock":
      return { text: "Low Stock", color: "orange", bgHex: "#FEF7E0", textHex: "#B06000" };
    case "Out of Stock":
      return { text: "Out of Stock", color: "red", bgHex: "#FCE8E6", textHex: "#C5221F" };
    case "Not Configured":
      return { text: "Not Configured", color: "gray", bgHex: "#F1F3F4", textHex: "#5F6368" };
    default:
      return { text: status, color: "gray", bgHex: "#F1F3F4", textHex: "#5F6368" };
  }
};

/**
 * 1. INVENTORY MANAGEMENT TABLE LIST (Screen 1)
 * Route: GET /api/admin/inventory
 * Supports: pagination, search by product name/model, filter by category, filter by status
 */
const getInventoryList = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 10));
    const skip = (page - 1) * limit;

    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const brand = typeof req.query.brand === "string" ? req.query.brand.trim() : "";
    const subCategory = typeof req.query.subCategory === "string" ? req.query.subCategory.trim() : "";
    const statusFilter = typeof req.query.status === "string" ? req.query.status.trim() : "";

    const andConditions = [];

    // 1. Search filter
    if (search) {
      andConditions.push({
        $or: [
          { name: { $regex: search, $options: "i" } },
          { model: { $regex: search, $options: "i" } },
          { category: { $regex: search, $options: "i" } },
          { brand: { $regex: search, $options: "i" } },
          { subCategory: { $regex: search, $options: "i" } },
        ],
      });
    }

    // 2. Category, Brand & Sub-Category filters
    if (category) {
      andConditions.push({
        category: { $regex: new RegExp(`^${category}$`, "i") },
      });
    }
    if (brand) {
      andConditions.push({
        brand: { $regex: new RegExp(`^${brand}$`, "i") },
      });
    }
    if (subCategory) {
      andConditions.push({
        subCategory: { $regex: new RegExp(`^${subCategory}$`, "i") },
      });
    }

    // 3. Status filter & Configured vs Unconfigured separation
    const isUnconfiguredRequested =
      statusFilter.toLowerCase() === "not configured" ||
      statusFilter.toLowerCase() === "not_configured" ||
      statusFilter.toLowerCase() === "unconfigured" ||
      req.query.configured === "false";

    if (isUnconfiguredRequested) {
      // Return ONLY unconfigured products
      andConditions.push({
        $or: [
          { isConfigured: false },
          { isConfigured: { $exists: false } },
          { isConfigured: null },
          { minSafetyStock: null },
          { minSafetyStock: { $exists: false } },
        ],
      });
    } else if (statusFilter && statusFilter.toLowerCase() !== "all") {
      if (statusFilter.toLowerCase() === "out of stock") {
        andConditions.push({
          $or: [
            { stock: { $lte: 0 } },
            { stock: null },
            { stock: { $exists: false } },
          ],
        });
      } else if (statusFilter.toLowerCase() === "low stock") {
        andConditions.push({
          $expr: {
            $and: [
              { $gt: [{ $ifNull: ["$stock", 0] }, 0] },
              { $ne: ["$minSafetyStock", null] },
              { $lte: [{ $ifNull: ["$stock", 0] }, "$minSafetyStock"] },
            ],
          },
        });
      } else if (statusFilter.toLowerCase() === "available") {
        andConditions.push({
          $expr: {
            $and: [
              { $gt: [{ $ifNull: ["$stock", 0] }, 0] },
              { $gt: [{ $ifNull: ["$stock", 0] }, "$minSafetyStock"] },
            ],
          },
        });
      } else if (statusFilter.toLowerCase() === "configured") {
        andConditions.push({
          isConfigured: true,
          minSafetyStock: { $ne: null, $exists: true },
        });
      }
    }
    // When statusFilter is "All" or empty, no condition is added: ALL products are returned

    const query = andConditions.length > 0 ? { $and: andConditions } : {};

    const [totalRecords, products] = await Promise.all([
      Product.countDocuments(query),
      Product.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

    // Fetch supplier procurement pricing & GST for these products
    const supplierProductIds = products.map((p) => p.supplierProductId).filter(Boolean);
    const productNames = products.map((p) => (p.name || "").trim()).filter(Boolean);

    const [supplierProducts, supplierOrders] = await Promise.all([
      supplierProductIds.length > 0 || productNames.length > 0
        ? SupplierProduct.find({
            $or: [
              ...(supplierProductIds.length > 0 ? [{ _id: { $in: supplierProductIds } }] : []),
              ...(productNames.length > 0 ? [{ name: { $in: productNames } }] : []),
            ],
          }).lean()
        : [],
      supplierProductIds.length > 0 || productNames.length > 0
        ? SupplierOrder.find({
            $or: [
              ...(supplierProductIds.length > 0 ? [{ "products.productId": { $in: supplierProductIds } }] : []),
              ...(productNames.length > 0 ? [{ "products.productName": { $in: productNames } }] : []),
            ],
          })
            .sort({ date: -1, createdAt: -1 })
            .lean()
        : [],
    ]);

    const spMapById = new Map();
    const spMapByName = new Map();
    supplierProducts.forEach((sp) => {
      spMapById.set(sp._id.toString(), sp);
      if (sp.name) spMapByName.set(sp.name.trim().toLowerCase(), sp);
    });

    const soMapById = new Map();
    const soMapByName = new Map();
    const soInwardQtyById = new Map();
    const soInwardQtyByName = new Map();
    supplierOrders.forEach((order) => {
      if (Array.isArray(order.products)) {
        order.products.forEach((item) => {
          const qty = Number(item.quantity || 0);
          if (item.productId) {
            const k = item.productId.toString();
            if (!soMapById.has(k)) {
              soMapById.set(k, item);
            }
            soInwardQtyById.set(k, (soInwardQtyById.get(k) || 0) + qty);
          }
          if (item.productName) {
            const k = item.productName.trim().toLowerCase();
            if (!soMapByName.has(k)) {
              soMapByName.set(k, item);
            }
            soInwardQtyByName.set(k, (soInwardQtyByName.get(k) || 0) + qty);
          }
        });
      }
    });

    // Format rows matching Figma table columns
    const rows = products.map((p, idx) => {
      const stock = Number(p.stock || 0);
      const damagedStock = Number(p.damagedStock || 0);
      const minSafetyStock =
        p.minSafetyStock !== null && p.minSafetyStock !== undefined
          ? Number(p.minSafetyStock)
          : null;
      
      const isItemConfigured = Boolean(
        p.isConfigured && p.minSafetyStock !== null && p.minSafetyStock !== undefined
      );

      const status = isItemConfigured
        ? calculateStockStatus(stock, minSafetyStock)
        : "Not Configured";

      const badge = isItemConfigured
        ? getStatusBadge(status)
        : { text: "Not Configured", color: "gray", bgHex: "#F1F3F4", textHex: "#5F6368" };

      const prodName = (p.name || "").trim().toLowerCase();
      const supId = p.supplierProductId ? p.supplierProductId.toString() : null;

      const orderItem = (supId && soMapById.get(supId)) || soMapByName.get(prodName);
      const spDoc = (supId && spMapById.get(supId)) || spMapByName.get(prodName);

      let purchasePrice = 0;
      let purchaseGst = 0;
      let purchaseTotalWithTax = 0;
      let purchaseTotalWithoutTax = 0;

      if (orderItem) {
        purchasePrice = Number(orderItem.amount || 0);
        purchaseGst = Number(orderItem.taxPercentage ?? (spDoc ? spDoc.tax : p.tax) ?? 0);
        purchaseTotalWithTax = Number(orderItem.totalAmountWithTax || (purchasePrice + (purchasePrice * purchaseGst) / 100));
        purchaseTotalWithoutTax = Number(orderItem.totalAmountWithOutTax || purchasePrice);
      } else if (spDoc) {
        purchasePrice = Number(spDoc.price || 0);
        purchaseGst = Number(spDoc.tax || 0);
        purchaseTotalWithTax = Number(spDoc.totalAmountWithTax || (purchasePrice + (purchasePrice * purchaseGst) / 100));
        purchaseTotalWithoutTax = Number(spDoc.totalAmountWithOutTax || purchasePrice);
      } else {
        purchasePrice = Number(p.price || 0);
        purchaseGst = Number(p.tax || 0);
        purchaseTotalWithTax = Number(p.totalAmountWithTax || (purchasePrice + (purchasePrice * purchaseGst) / 100));
        purchaseTotalWithoutTax = Number(p.totalAmountWithOutTax || purchasePrice);
      }

      // Supplier Inward Qty from orders + supplier product initial quantity
      const orderInwardQty = (supId && soInwardQtyById.get(supId)) || soInwardQtyByName.get(prodName) || 0;
      const spQty = Number(spDoc?.quantity || 0);
      const supplierInwardQty = orderInwardQty + spQty;

      return {
        srNo: skip + idx + 1,
        _id: p._id,
        name: p.name || "",
        image: Array.isArray(p.image) && p.image.length > 0 ? p.image[0] : null,
        brand: p.brand || "",
        category: p.category || "",
        subCategory: p.subCategory || "",
        price: Number(p.price || 0),
        formattedPrice: formatCurrency(p.price),
        purchasePrice: Number(purchasePrice.toFixed(2)),
        formattedPurchasePrice: formatCurrency(purchasePrice),
        purchaseGst,
        purchaseTotalWithTax: Number(purchaseTotalWithTax.toFixed(2)),
        purchaseTotalWithoutTax: Number(purchaseTotalWithoutTax.toFixed(2)),
        stock,
        damagedStock,
        minSafetyStock,
        supplierInwardQty,
        status,
        badge,
        isConfigured: isItemConfigured,
        createdAt: p.createdAt,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Inventory list retrieved successfully",
      pagination: {
        totalRecords,
        currentPage: page,
        totalPages,
        limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: rows,
    });
  } catch (error) {
    console.error("getInventoryList Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching inventory list",
      error: error.message,
    });
  }
};

/**
 * 2. STOCK ADJUSTMENT (Screen 1 Modal)
 * Route: POST /api/admin/inventory/adjust
 * Body: { productId, correction, quantity, remarks }
 * Correction Types: Return, Broken, Damaged, Stock In, Stock Out
 */
const adjustStock = async (req, res) => {
  try {
    const { productId, correction, quantity, remarks } = req.body;

    // 1. Validate productId
    if (!productId || !productId.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "productId is required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid productId format",
      });
    }

    // 2. Validate correction type
    const validCorrections = ["Return", "Broken", "Damaged", "Stock In", "Stock Out"];
    if (!correction || !validCorrections.includes(correction.toString().trim())) {
      return res.status(400).json({
        success: false,
        message: `Invalid correction type. Allowed: ${validCorrections.join(", ")}`,
      });
    }

    const cleanCorrection = correction.toString().trim();

    // 3. Validate quantity
    const parsedQty = parseInt(quantity, 10);
    if (isNaN(parsedQty) || parsedQty <= 0) {
      return res.status(400).json({
        success: false,
        message: "Stock quantity must be a positive integer greater than 0",
      });
    }

    // 4. Fetch product
    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const previousStock = Number(product.stock || 0);
    const previousDamaged = Number(product.damagedStock || 0);

    let newStock = previousStock;
    let newDamaged = previousDamaged;
    let actionType = "addition";

    // 5. Apply business logic per correction type
    switch (cleanCorrection) {
      case "Stock In":
      case "Return":
        // Restock sellable inventory (+)
        newStock = previousStock + parsedQty;
        actionType = "addition";
        break;

      case "Broken":
      case "Damaged":
        // Item is unsellable: Deduct from available stock (-), accumulate into damagedStock (+)
        if (previousStock < parsedQty) {
          return res.status(400).json({
            success: false,
            message: `Cannot mark ${parsedQty} item(s) as ${cleanCorrection}. Only ${previousStock} item(s) currently available in stock. Product stock cannot be negative.`,
          });
        }
        newStock = previousStock - parsedQty;
        newDamaged = previousDamaged + parsedQty;
        actionType = "reduction";
        break;

      case "Stock Out":
        // Deduct from available stock (-)
        if (previousStock < parsedQty) {
          return res.status(400).json({
            success: false,
            message: `Cannot stock out ${parsedQty} item(s). Only ${previousStock} item(s) currently available in stock. Product stock cannot be negative.`,
          });
        }
        newStock = previousStock - parsedQty;
        actionType = "reduction";
        break;

      default:
        return res.status(400).json({
          success: false,
          message: "Unsupported correction type",
        });
    }

    // Safety guard: Product stock must never become negative under any circumstance
    if (newStock < 0) {
      return res.status(400).json({
        success: false,
        message: `Product stock cannot become negative. Current stock is ${previousStock}, requested adjustment would result in ${newStock}.`,
      });
    }

    // 6. Update Product document
    product.stock = newStock;
    product.damagedStock = newDamaged;
    await product.save();

    // 6.1 Check and notify admin if stock is low or out of stock
    try {
      await checkAndNotifyLowStock(product);
    } catch (notifErr) {
      console.error("Error triggering low stock notification in adjustStock:", notifErr);
    }

    // 7. Save immutable audit log
    const adjustmentLog = new InventoryAdjustmentLog({
      productId: product._id,
      productName: product.name,
      correctionType: cleanCorrection,
      actionType,
      quantity: parsedQty,
      previousStock,
      newStock,
      previousDamagedStock: previousDamaged,
      newDamagedStock: newDamaged,
      remarks: remarks ? remarks.toString().trim() : null,
      adjustedBy: req.admin?._id || null,
      adjustedByName: req.admin?.userName || "Admin",
    });
    await adjustmentLog.save();

    const currentStatus = calculateStockStatus(newStock, product.minSafetyStock);

    return res.status(200).json({
      success: true,
      message: `Stock successfully adjusted for '${product.name}' (${cleanCorrection}: ${parsedQty})`,
      data: {
        productId: product._id,
        productName: product.name,
        correction: cleanCorrection,
        actionType,
        adjustedQuantity: parsedQty,
        previousStock,
        currentStock: newStock,
        damagedStock: newDamaged,
        minSafetyStock: product.minSafetyStock,
        status: currentStatus,
        badge: getStatusBadge(currentStatus),
        logId: adjustmentLog._id,
        adjustedAt: adjustmentLog.createdAt,
      },
    });
  } catch (error) {
    console.error("adjustStock Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while adjusting stock",
      error: error.message,
    });
  }
};

/**
 * 3. CONFIGURATION SETTINGS LIST (Screen 2 Grid of Cards)
 * Route: GET /api/admin/inventory/configurations
 * Fetches all products that have been configured with minimum safety stock
 */
const getConfigurations = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 12));
    const skip = (page - 1) * limit;

    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";

    // Query for configured products
    const query = {
      isConfigured: true,
      minSafetyStock: { $ne: null },
    };

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { model: { $regex: search, $options: "i" } },
        { category: { $regex: search, $options: "i" } },
      ];
    }

    if (category) {
      query.category = { $regex: new RegExp(`^${category}$`, "i") };
    }

    const [totalRecords, products] = await Promise.all([
      Product.countDocuments(query),
      Product.find(query)
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

    const cards = products.map((p) => {
      const stock = Number(p.stock || 0);
      const minSafetyStock = Number(p.minSafetyStock || 0);
      const status = calculateStockStatus(stock, minSafetyStock);

      return {
        _id: p._id,
        productId: p._id,
        productName: p.name,
        category: p.category,
        minSafetyStock,
        currentStock: stock,
        status,
        badge: getStatusBadge(status),
        image: Array.isArray(p.image) && p.image.length > 0 ? p.image[0] : null,
        updatedAt: p.updatedAt,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Configured products retrieved successfully",
      pagination: {
        totalRecords,
        currentPage: page,
        totalPages,
        limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: cards,
    });
  } catch (error) {
    console.error("getConfigurations Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching inventory configurations",
      error: error.message,
    });
  }
};

/**
 * 4. CONFIGURE PRODUCT (Screen 2 Modal - Add)
 * Route: POST /api/admin/inventory/configurations
 * Body: { productId, minSafetyStock, initialStock }
 */
const configureProduct = async (req, res) => {
  try {
    const { productId, minSafetyStock, initialStock } = req.body;

    if (!productId || !productId.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "productId is required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid productId format",
      });
    }

    if (minSafetyStock === undefined || minSafetyStock === null || minSafetyStock === "") {
      return res.status(400).json({
        success: false,
        message: "minSafetyStock is required",
      });
    }

    const parsedMin = parseInt(minSafetyStock, 10);
    if (isNaN(parsedMin) || parsedMin < 0) {
      return res.status(400).json({
        success: false,
        message: "minSafetyStock must be a non-negative number (0 or greater). Product safety stock cannot be negative.",
      });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    product.minSafetyStock = parsedMin;
    product.isConfigured = true;

    // Determine initial stock:
    // If initialStock is explicitly provided in body, use it.
    // Otherwise, if product stock is 0, calculate supplier inward quantity!
    let targetStock = null;
    if (initialStock !== undefined && initialStock !== null && initialStock !== "") {
      const parsedInitial = parseInt(initialStock, 10);
      if (!isNaN(parsedInitial) && parsedInitial >= 0) {
        targetStock = parsedInitial;
      }
    }

    const currentStock = Number(product.stock || 0);
    if (targetStock === null && currentStock === 0) {
      const supplierQty = await calculateSupplierInwardQuantity(product);
      if (supplierQty > 0) {
        targetStock = supplierQty;
      }
    }

    if (targetStock !== null && targetStock !== currentStock) {
      product.stock = targetStock;
      if (product.totalQuantity !== undefined) {
        product.totalQuantity = targetStock;
      }

      try {
        await InventoryAdjustmentLog.create({
          productId: product._id,
          productName: product.name,
          correctionType: "Stock In",
          actionType: "addition",
          quantity: Math.max(0, targetStock - currentStock),
          previousStock: currentStock,
          newStock: targetStock,
          previousDamagedStock: Number(product.damagedStock || 0),
          newDamagedStock: Number(product.damagedStock || 0),
          remarks: `Initial stock configured from supplier purchase quantity (${targetStock} units)`,
          adjustedByName: req.admin?.userName || req.user?.name || "Admin (Inventory Configuration)",
        });
      } catch (logErr) {
        console.error("Error creating adjustment log in configureProduct:", logErr);
      }
    }

    await product.save();

    // Check and notify admin if product is already below or at newly configured safety stock
    try {
      await checkAndNotifyLowStock(product);
    } catch (notifErr) {
      console.error("Error triggering low stock notification in configureProduct:", notifErr);
    }

    const currentStatus = calculateStockStatus(product.stock, product.minSafetyStock);

    return res.status(201).json({
      success: true,
      message: `Configuration saved for '${product.name}' (Minimum Safety Stock: ${parsedMin})`,
      data: {
        _id: product._id,
        productId: product._id,
        productName: product.name,
        category: product.category,
        minSafetyStock: product.minSafetyStock,
        currentStock: Number(product.stock || 0),
        status: currentStatus,
        badge: getStatusBadge(currentStatus),
        isConfigured: true,
      },
    });
  } catch (error) {
    console.error("configureProduct Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while configuring product safety stock",
      error: error.message,
    });
  }
};

/**
 * 5. EDIT CONFIGURATION (Screen 2 Modal - Update)
 * Route: PUT /api/admin/inventory/configurations/:productId
 * Body: { minSafetyStock }
 */
const updateConfiguration = async (req, res) => {
  try {
    const { productId } = req.params;
    const { minSafetyStock } = req.body;

    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid productId parameter",
      });
    }

    if (minSafetyStock === undefined || minSafetyStock === null || minSafetyStock === "") {
      return res.status(400).json({
        success: false,
        message: "minSafetyStock is required",
      });
    }

    const parsedMin = parseInt(minSafetyStock, 10);
    if (isNaN(parsedMin) || parsedMin < 0) {
      return res.status(400).json({
        success: false,
        message: "minSafetyStock must be a non-negative number (0 or greater). Product safety stock cannot be negative.",
      });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    product.minSafetyStock = parsedMin;
    product.isConfigured = true;
    await product.save();

    // Check and notify admin if product is below or at updated safety stock
    try {
      await checkAndNotifyLowStock(product);
    } catch (notifErr) {
      console.error("Error triggering low stock notification in updateConfiguration:", notifErr);
    }

    const currentStatus = calculateStockStatus(product.stock, product.minSafetyStock);

    return res.status(200).json({
      success: true,
      message: `Configuration updated for '${product.name}'`,
      data: {
        _id: product._id,
        productId: product._id,
        productName: product.name,
        category: product.category,
        minSafetyStock: product.minSafetyStock,
        currentStock: Number(product.stock || 0),
        status: currentStatus,
        badge: getStatusBadge(currentStatus),
      },
    });
  } catch (error) {
    console.error("updateConfiguration Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while updating configuration",
      error: error.message,
    });
  }
};

/**
 * 6. DELETE CONFIGURATION (Screen 2 Card Delete Icon)
 * Route: DELETE /api/admin/inventory/configurations/:productId
 * Resets safety stock configuration for a product
 */
const deleteConfiguration = async (req, res) => {
  try {
    const { productId } = req.params;

    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid productId parameter",
      });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    product.minSafetyStock = null;
    product.isConfigured = false;
    await product.save();

    // Auto-resolve pending low stock notifications for this product since configuration was deleted
    try {
      await AdminNotification.updateMany(
        { productId: product._id, orderType: "lowStock", isRead: false },
        { isRead: true }
      );
    } catch (e) {
      console.error("Error clearing low-stock notification on deleteConfiguration:", e);
    }

    return res.status(200).json({
      success: true,
      message: `Configuration removed for '${product.name}'`,
      data: {
        productId: product._id,
        productName: product.name,
        minSafetyStock: null,
        isConfigured: false,
      },
    });
  } catch (error) {
    console.error("deleteConfiguration Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while deleting configuration",
      error: error.message,
    });
  }
};

/**
 * 7. FORM HELPER: CATEGORIES DROPDOWN (Modal helper)
 * Route: GET /api/admin/inventory/form/categories
 */
const getInventoryCategories = async (req, res) => {
  try {
    const categories = await Product.distinct("category");
    const clean = categories
      .filter((c) => c && typeof c === "string" && c.trim().length > 0)
      .map((c) => c.trim())
      .sort((a, b) => a.localeCompare(b));

    return res.status(200).json({
      success: true,
      message: "Categories fetched successfully",
      data: clean,
    });
  } catch (error) {
    console.error("getInventoryCategories Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching categories",
      error: error.message,
    });
  }
};

/**
 * 8. FORM HELPER: PRODUCTS DROPDOWN BY CATEGORY (Modal helper)
 * Route: GET /api/admin/inventory/form/products
 * Query: ?category=...&unconfiguredOnly=false
 */
const getInventoryProductsDropdown = async (req, res) => {
  try {
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const brand = typeof req.query.brand === "string" ? req.query.brand.trim() : "";
    const subCategory = typeof req.query.subCategory === "string" ? req.query.subCategory.trim() : "";
    const unconfiguredOnly = req.query.unconfiguredOnly === "true";

    const query = {};
    if (category) {
      query.category = { $regex: new RegExp(`^${category}$`, "i") };
    }
    if (brand) {
      query.brand = { $regex: new RegExp(`^${brand}$`, "i") };
    }
    if (subCategory) {
      query.subCategory = { $regex: new RegExp(`^${subCategory}$`, "i") };
    }
    if (unconfiguredOnly) {
      query.$or = [{ isConfigured: false }, { isConfigured: null }, { minSafetyStock: null }];
    }

    const products = await Product.find(query)
      .select("_id name brand category subCategory price stock minSafetyStock isConfigured image supplierProductId")
      .sort({ name: 1 })
      .lean();

    const formatted = await Promise.all(
      products.map(async (p) => {
        const currentStock = Number(p.stock || 0);
        const supplierInwardQty = await calculateSupplierInwardQuantity(p);
        return {
          _id: p._id,
          name: p.name,
          brand: p.brand || "",
          category: p.category || "",
          subCategory: p.subCategory || "",
          price: p.price,
          stock: supplierInwardQty > 0 ? supplierInwardQty : currentStock,
          supplierInwardQty,
          minSafetyStock: p.minSafetyStock,
          isConfigured: p.isConfigured || false,
        };
      })
    );

    return res.status(200).json({
      success: true,
      message: "Products dropdown fetched successfully",
      data: formatted,
    });
  } catch (error) {
    console.error("getInventoryProductsDropdown Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching products dropdown",
      error: error.message,
    });
  }
};

/**
 * 9. INVENTORY ADJUSTMENT LOGS (Audit History)
 * Route: GET /api/admin/inventory/logs/:productId?
 */
const getAdjustmentLogs = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const { productId } = req.params;
    const query = {};

    if (productId && mongoose.Types.ObjectId.isValid(productId)) {
      query.productId = productId;
    }

    const [totalRecords, logs] = await Promise.all([
      InventoryAdjustmentLog.countDocuments(query),
      InventoryAdjustmentLog.find(query)
        .sort({ createdAt: (req.query.sortOrder === "asc" || req.query.sort === "asc") ? 1 : -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

    return res.status(200).json({
      success: true,
      message: "Inventory adjustment logs retrieved successfully",
      pagination: {
        totalRecords,
        currentPage: page,
        totalPages,
        limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: logs,
    });
  } catch (error) {
    console.error("getAdjustmentLogs Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching adjustment logs",
      error: error.message,
    });
  }
};

/**
 * 7. TRIGGER LOW STOCK SCAN / CHECK
 * Route: POST /api/admin/inventory/check-low-stock
 * Evaluates all configured products and dispatches notifications for low/out-of-stock items
 */
const triggerLowStockCheck = async (req, res) => {
  try {
    const alertsTriggered = await checkAllProductsLowStock();
    return res.status(200).json({
      success: true,
      message: `Low stock scan complete. Evaluated ${alertsTriggered} product alert(s).`,
      alertsTriggered,
    });
  } catch (error) {
    console.error("triggerLowStockCheck Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while evaluating low stock alerts",
      error: error.message,
    });
  }
};


/**
 * 11. STOCK STATEMENT API
 * Route: GET /api/admin/inventory/statement
 * Supports search, category filter, status filter, pagination and exportAll
 */
const getStockStatement = async (req, res) => {
  try {
    const isExport = req.query.exportAll === "true" || req.query.export === "true";
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = isExport ? 10000 : Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 10));
    const skip = isExport ? 0 : (page - 1) * limit;

    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const statusFilter = typeof req.query.status === "string" ? req.query.status.trim() : "";

    const andConditions = [];

    if (search) {
      andConditions.push({
        $or: [
          { name: { $regex: search, $options: "i" } },
          { model: { $regex: search, $options: "i" } },
          { category: { $regex: search, $options: "i" } },
        ],
      });
    }

    if (category && category.toLowerCase() !== "all") {
      andConditions.push({
        category: { $regex: new RegExp(`^${category}$`, "i") },
      });
    }

    if (statusFilter && statusFilter.toLowerCase() !== "all") {
      if (statusFilter.toLowerCase() === "out of stock") {
        andConditions.push({
          $or: [
            { stock: { $lte: 0 } },
            { stock: null },
            { stock: { $exists: false } },
          ],
        });
      } else if (statusFilter.toLowerCase() === "low stock") {
        andConditions.push({
          $expr: {
            $and: [
              { $gt: [{ $ifNull: ["$stock", 0] }, 0] },
              { $ne: ["$minSafetyStock", null] },
              { $lte: [{ $ifNull: ["$stock", 0] }, "$minSafetyStock"] },
            ],
          },
        });
      } else if (statusFilter.toLowerCase() === "available") {
        andConditions.push({
          $expr: {
            $and: [
              { $gt: [{ $ifNull: ["$stock", 0] }, 0] },
              { $gt: [{ $ifNull: ["$stock", 0] }, "$minSafetyStock"] },
            ],
          },
        });
      }
    }

    const query = andConditions.length > 0 ? { $and: andConditions } : {};

    const [totalRecords, products] = await Promise.all([
      Product.countDocuments(query),
      Product.find(query)
        .sort({ name: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const productIds = products.map((p) => p._id);

    // Aggregate movement stats for these products from InventoryAdjustmentLog
    const movementAgg = await InventoryAdjustmentLog.aggregate([
      { $match: { productId: { $in: productIds } } },
      {
        $group: {
          _id: "$productId",
          inwardQty: {
            $sum: {
              $cond: [{ $eq: ["$actionType", "addition"] }, "$quantity", 0],
            },
          },
          outwardQty: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$actionType", "reduction"] },
                    { $eq: ["$correctionType", "Stock Out"] },
                  ],
                },
                "$quantity",
                0,
              ],
            },
          },
          damagedLogged: {
            $sum: {
              $cond: [
                { $in: ["$correctionType", ["Damaged", "Broken"]] },
                "$quantity",
                0,
              ],
            },
          },
        },
      },
    ]);

    const movementMap = new Map();
    movementAgg.forEach((m) => {
      movementMap.set(m._id.toString(), m);
    });

    const rows = products.map((p, idx) => {
      const closingStock = Number(p.stock || 0);
      const damagedStock = Number(p.damagedStock || 0);
      const unitPrice = Number(p.price || 0);
      const minSafetyStock = p.minSafetyStock !== null && p.minSafetyStock !== undefined ? Number(p.minSafetyStock) : null;
      
      const mov = movementMap.get(p._id.toString()) || { inwardQty: 0, outwardQty: 0, damagedLogged: 0 };
      const inward = mov.inwardQty;
      const outward = mov.outwardQty;
      
      // Opening stock calculation: Closing + Outward + Damaged - Inward
      const calculatedOpening = closingStock + outward + damagedStock - inward;
      const openingStock = Math.max(0, calculatedOpening);
      const stockValuation = Number((closingStock * unitPrice).toFixed(2));
      
      const status = calculateStockStatus(closingStock, minSafetyStock);
      const badge = getStatusBadge(status);

      return {
        srNo: skip + idx + 1,
        _id: p._id,
        productId: p._id,
        name: p.name || "",
        category: p.category || "",
        model: p.model || "-",
        unitPrice,
        formattedUnitPrice: formatCurrency(unitPrice),
        openingStock,
        inward,
        outward,
        damagedStock,
        closingStock,
        minSafetyStock,
        stockValuation,
        formattedValuation: formatCurrency(stockValuation),
        status,
        badge,
        image: Array.isArray(p.image) && p.image.length > 0 ? p.image[0] : null,
      };
    });

    // Global summary totals across all matching products
    const allProductsAgg = await Product.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalStock: { $sum: { $ifNull: ["$stock", 0] } },
          totalDamaged: { $sum: { $ifNull: ["$damagedStock", 0] } },
          totalValuation: {
            $sum: {
              $multiply: [
                { $ifNull: ["$stock", 0] },
                { $ifNull: ["$price", 0] },
              ],
            },
          },
        },
      },
    ]);

    const summary = {
      totalProducts: totalRecords,
      totalClosingStock: allProductsAgg[0]?.totalStock || 0,
      totalDamagedStock: allProductsAgg[0]?.totalDamaged || 0,
      totalValuation: Number((allProductsAgg[0]?.totalValuation || 0).toFixed(2)),
      formattedTotalValuation: formatCurrency(allProductsAgg[0]?.totalValuation || 0),
    };

    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

    return res.status(200).json({
      success: true,
      message: "Stock statement generated successfully",
      summary,
      pagination: {
        totalRecords,
        currentPage: page,
        totalPages,
        limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: rows,
    });
  } catch (error) {
    console.error("getStockStatement Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while generating stock statement",
      error: error.message,
    });
  }
};

/**
 * 12. IN/OUT MOVEMENT HISTORY API
 * Route: GET /api/admin/inventory/movement-history
 * Comprehensive audit ledger tracking every stock In, Out, Damaged, Broken, Return
 */
const getMovementHistory = async (req, res) => {
  try {
    const isExport = req.query.exportAll === "true" || req.query.export === "true";
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = isExport ? 10000 : Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 15));
    const skip = isExport ? 0 : (page - 1) * limit;

    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const productId = typeof req.query.productId === "string" ? req.query.productId.trim() : "";
    const correctionType = typeof req.query.correctionType === "string" ? req.query.correctionType.trim() : "";
    const actionType = typeof req.query.actionType === "string" ? req.query.actionType.trim() : "";
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;

    const andConditions = [];

    if (productId && productId.toLowerCase() !== "all" && mongoose.Types.ObjectId.isValid(productId)) {
      andConditions.push({ productId: new mongoose.Types.ObjectId(productId) });
    }

    if (search) {
      andConditions.push({
        $or: [
          { productName: { $regex: search, $options: "i" } },
          { remarks: { $regex: search, $options: "i" } },
          { adjustedByName: { $regex: search, $options: "i" } },
        ],
      });
    }

    if (correctionType && correctionType.toLowerCase() !== "all") {
      if (correctionType.toLowerCase() === "stock in" && req.query.includeSupplierReversals === "true") {
        andConditions.push({
          $or: [
            { correctionType: { $regex: new RegExp(`^${correctionType}$`, "i") } },
            { correctionType: "Stock Out", remarks: { $regex: /^Supplier Order/i } },
          ],
        });
      } else {
        andConditions.push({
          correctionType: { $regex: new RegExp(`^${correctionType}$`, "i") },
        });
      }
    }

    if (actionType && actionType.toLowerCase() !== "all") {
      if (actionType.toLowerCase() === "addition" && req.query.includeSupplierReversals === "true") {
        andConditions.push({
          $or: [
            { actionType: { $regex: new RegExp(`^${actionType}$`, "i") } },
            { correctionType: "Stock Out", remarks: { $regex: /^Supplier Order/i } },
          ],
        });
      } else {
        andConditions.push({
          actionType: { $regex: new RegExp(`^${actionType}$`, "i") },
        });
      }
    }

    if (startDate || endDate) {
      const dateCond = {};
      if (startDate) {
        dateCond.$gte = new Date(new Date(startDate).setHours(0, 0, 0, 0));
      }
      if (endDate) {
        dateCond.$lte = new Date(new Date(endDate).setHours(23, 59, 59, 999));
      }
      andConditions.push({ createdAt: dateCond });
    }

    const query = andConditions.length > 0 ? { $and: andConditions } : {};

    const [
      totalRecords,
      logs,
      totalInward,
      totalOutward,
      totalDamaged,
      totalUnitsAgg,
    ] = await Promise.all([
      InventoryAdjustmentLog.countDocuments(query),
      InventoryAdjustmentLog.find(query)
        .sort({ createdAt: (req.query.sortOrder === "asc" || req.query.sort === "asc") ? 1 : -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      InventoryAdjustmentLog.countDocuments({ actionType: "addition" }),
      InventoryAdjustmentLog.countDocuments({ correctionType: "Stock Out" }),
      InventoryAdjustmentLog.countDocuments({ correctionType: { $in: ["Damaged", "Broken"] } }),
      InventoryAdjustmentLog.aggregate([
        { $match: query },
        { $group: { _id: null, totalUnits: { $sum: "$quantity" } } },
      ]),
    ]);

    const totalUnits = totalUnitsAgg[0]?.totalUnits || 0;

    const formattedLogs = logs.map((log, idx) => {
      let badgeColor = "gray";
      let badgeBg = "#F1F3F4";
      let badgeText = "#5F6368";

      if (log.correctionType === "Stock In" || log.correctionType === "Return") {
        badgeColor = "green";
        badgeBg = "#E6F4EA";
        badgeText = "#137333";
      } else if (log.correctionType === "Stock Out") {
        badgeColor = "red";
        badgeBg = "#FCE8E6";
        badgeText = "#C5221F";
      } else if (log.correctionType === "Damaged" || log.correctionType === "Broken") {
        badgeColor = "orange";
        badgeBg = "#FEF7E0";
        badgeText = "#B06000";
      }

      return {
        srNo: skip + idx + 1,
        _id: log._id,
        productId: log.productId,
        productName: log.productName,
        correctionType: log.correctionType,
        actionType: log.actionType,
        quantity: log.quantity,
        signedQuantity: log.actionType === "addition" ? `+${log.quantity}` : `-${log.quantity}`,
        previousStock: log.previousStock,
        newStock: log.newStock,
        previousDamagedStock: log.previousDamagedStock || 0,
        newDamagedStock: log.newDamagedStock || 0,
        remarks: log.remarks || "-",
        adjustedByName: log.adjustedByName || "Admin",
        createdAt: log.createdAt,
        badge: {
          text: log.correctionType,
          color: badgeColor,
          bgHex: badgeBg,
          textHex: badgeText,
        },
      };
    });

    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

    return res.status(200).json({
      success: true,
      message: "Movement history retrieved successfully",
      summary: {
        totalMovements: totalRecords,
        totalInwardCount: totalInward,
        totalOutwardCount: totalOutward,
        totalDamagedCount: totalDamaged,
        totalUnits,
      },
      pagination: {
        totalRecords,
        currentPage: page,
        totalPages,
        limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: formattedLogs,
    });
  } catch (error) {
    console.error("getMovementHistory Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching movement history",
      error: error.message,
    });
  }
};

const getMonthlyPLReport = async (req, res) => {
  try {
    const Order = require("../../models/orderModel");
    const now = new Date();
    const defaultStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const fyParam = (req.query.fy || `${defaultStartYear}-${defaultStartYear + 1}`).trim();
    const [fyStartStr, fyEndStr] = fyParam.split("-");
    const fyStartYear = parseInt(fyStartStr, 10) || defaultStartYear;
    const fyEndYear = parseInt(fyEndStr, 10) || fyStartYear + 1;

    const monthParam = req.query.month || "all";
    let periodStart, periodEnd;
    if (monthParam !== "all") {
      const m = parseInt(monthParam, 10);
      const yr = m >= 4 ? fyStartYear : fyEndYear;
      periodStart = new Date(Date.UTC(yr, m - 1, 1, 0, 0, 0, 0));
      periodEnd = new Date(Date.UTC(yr, m, 0, 23, 59, 59, 999));
    } else {
      periodStart = new Date(Date.UTC(fyStartYear, 3, 1, 0, 0, 0, 0));
      periodEnd = new Date(Date.UTC(fyEndYear, 2, 31, 23, 59, 59, 999));
    }

    const brandFilter = (req.query.brand || "all").trim().toLowerCase();
    const searchFilter = (req.query.search || "").trim().toLowerCase();
    const taxType = req.query.taxType === "withoutTax" ? "withoutTax" : "withTax";

    const productQuery = {};
    if (brandFilter && brandFilter !== "all") {
      productQuery.brand = { $regex: new RegExp(`^${brandFilter.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}$`, "i") };
    }
    if (searchFilter) {
      productQuery.$or = [
        { name: { $regex: searchFilter, $options: "i" } },
        { hsnCode: { $regex: searchFilter, $options: "i" } },
        { brand: { $regex: searchFilter, $options: "i" } },
      ];
    }

    const orderQuery =
      taxType === "withoutTax"
        ? {
            createdAt: { $lte: periodEnd },
            $or: [{ orderType: "delivery_note" }, { withoutTax: true }],
          }
        : {
            createdAt: { $lte: periodEnd },
            orderType: { $ne: "delivery_note" },
            withoutTax: { $ne: true },
          };

    const [products, supplierOrders, customerOrders] = await Promise.all([
      Product.find(productQuery).select("_id name brand hsnCode price tax stock supplierProductId").lean(),
      SupplierOrder.find({ date: { $lte: periodEnd } }).select("date products").lean(),
      Order.find(orderQuery).select("createdAt products").lean(),
    ]);

    const byId = new Map();
    const byName = new Map();
    const bySupplierId = new Map();

    const rowsMap = new Map();
    for (const p of products) {
      const pid = String(p._id);
      const row = {
        productId: pid,
        name: p.name,
        brand: p.brand || "-",
        hsnCode: p.hsnCode || "8708",
        costPrice: Number(p.price || 0),
        taxRate: Number(p.tax || 18),
        openingQty: 0,
        purchaseQty: 0,
        purchaseTaxable: 0,
        purchaseGst: 0,
        salesQty: 0,
        salesTaxable: 0,
        salesGst: 0,
      };
      rowsMap.set(pid, row);
      byId.set(pid, row);
      if (p.name) byName.set(p.name.trim().toLowerCase(), row);
      if (p.supplierProductId) bySupplierId.set(String(p.supplierProductId), row);
    }

    const matchRow = (prodId, prodName) => {
      if (prodId) {
        const s = String(prodId);
        if (byId.has(s)) return byId.get(s);
        if (bySupplierId.has(s)) return bySupplierId.get(s);
      }
      if (prodName) {
        const k = String(prodName).trim().toLowerCase();
        if (byName.has(k)) return byName.get(k);
      }
      return null;
    };

    // Aggregate With-Tax Purchases
    for (const so of supplierOrders) {
      const d = new Date(so.date || so.createdAt);
      const isBefore = d < periodStart;
      const isInPeriod = d >= periodStart && d <= periodEnd;
      for (const item of so.products || []) {
        if (taxType === "withTax" && item.withoutTax === true) continue;
        if (taxType === "withoutTax" && item.withoutTax !== true) continue;
        const row = matchRow(item.productId, item.productName);
        if (!row) continue;
        const qty = Number(item.quantity) || 0;
        const totalAmt = Number(item.productsTotalAmount) || qty * (Number(item.amount) || row.costPrice);
        const taxPct = Number(item.taxPercentage ?? row.taxRate) || 0;
        const taxable = taxPct > 0 ? totalAmt / (1 + taxPct / 100) : totalAmt;
        const gst = totalAmt - taxable;

        if (isBefore) {
          row.openingQty += qty;
        } else if (isInPeriod) {
          row.purchaseQty += qty;
          row.purchaseTaxable += taxable;
          row.purchaseGst += gst;
        }
      }
    }

    // Aggregate With-Tax Sales
    for (const co of customerOrders) {
      const d = new Date(co.createdAt);
      const isBefore = d < periodStart;
      const isInPeriod = d >= periodStart && d <= periodEnd;
      for (const item of co.products || []) {
        const row = matchRow(item.id || item.productId, item.name || item.productName);
        if (!row) continue;
        const qty = Number(item.quantity) || 0;
        const totalAmt =
          Number(item.ProductTotalAmount) ||
          Number(item.totalAmount) ||
          Number(item.finalAmount) ||
          qty * (Number(item.total) || Number(item.price) || Number(item.amount) || row.costPrice);
        const taxPct = Number(row.taxRate) || 0;
        const taxable = taxPct > 0 ? totalAmt / (1 + taxPct / 100) : totalAmt;
        const gst = totalAmt - taxable;

        if (isBefore) {
          row.openingQty = Math.max(0, row.openingQty - qty);
        } else if (isInPeriod) {
          row.salesQty += qty;
          row.salesTaxable += taxable;
          row.salesGst += gst;
        }
      }
    }

    const report = [];
    const summary = {
      totalPurchaseTaxable: 0,
      totalPurchaseGst: 0,
      totalSalesTaxable: 0,
      totalSalesGst: 0,
      totalClosingValue: 0,
      totalGrossProfit: 0,
    };

    for (const row of rowsMap.values()) {
      const avgCost =
        row.purchaseQty > 0
          ? row.purchaseTaxable / row.purchaseQty
          : row.costPrice;
      const openingValue = Number((row.openingQty * avgCost).toFixed(2));
      const closingQty = Math.max(0, row.openingQty + row.purchaseQty - row.salesQty);
      const closingValue = Number((closingQty * avgCost).toFixed(2));
      const cogs = Number((row.salesQty * avgCost).toFixed(2));
      const grossProfit = Number((row.salesTaxable - cogs).toFixed(2));
      const grossMarginPct =
        row.salesTaxable > 0 ? Number(((grossProfit / row.salesTaxable) * 100).toFixed(2)) : 0;

      const entry = {
        ...row,
        avgCost: Number(avgCost.toFixed(2)),
        openingValue,
        purchaseTaxable: Number(row.purchaseTaxable.toFixed(2)),
        purchaseGst: Number(row.purchaseGst.toFixed(2)),
        salesTaxable: Number(row.salesTaxable.toFixed(2)),
        salesGst: Number(row.salesGst.toFixed(2)),
        closingQty,
        closingValue,
        cogs,
        grossProfit,
        grossMarginPct,
      };
      report.push(entry);

      summary.totalPurchaseTaxable += entry.purchaseTaxable;
      summary.totalPurchaseGst += entry.purchaseGst;
      summary.totalSalesTaxable += entry.salesTaxable;
      summary.totalSalesGst += entry.salesGst;
      summary.totalClosingValue += entry.closingValue;
      summary.totalGrossProfit += entry.grossProfit;
    }

    for (const k of Object.keys(summary)) {
      summary[k] = Number(summary[k].toFixed(2));
    }

    return res.status(200).json({
      success: true,
      fy: fyParam,
      month: monthParam,
      periodStart,
      periodEnd,
      summary,
      data: report,
    });
  } catch (error) {
    console.error("Error generating monthly P&L report:", error);
    return res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

module.exports = {
  getMonthlyPLReport,
  calculateSupplierInwardQuantity,
  getStockStatement,
  getMovementHistory,
  getInventoryList,
  adjustStock,
  getConfigurations,
  configureProduct,
  updateConfiguration,
  deleteConfiguration,
  getInventoryCategories,
  getInventoryProductsDropdown,
  getAdjustmentLogs,
  triggerLowStockCheck,
  calculateStockStatus,
  formatCurrency,
  getStatusBadge,
};
