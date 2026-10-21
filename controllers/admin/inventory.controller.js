const mongoose = require("mongoose");
const Product = require("../../models/productModel");
const InventoryAdjustmentLog = require("../../models/inventoryAdjustmentLogModel");
const AdminNotification = require("../../models/adminNotificationModel");
const {
  checkAndNotifyLowStock,
  checkAllProductsLowStock,
} = require("../../utils/inventoryNotificationHelper");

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
    const statusFilter = typeof req.query.status === "string" ? req.query.status.trim() : "";

    const andConditions = [];

    // 1. Search filter
    if (search) {
      andConditions.push({
        $or: [
          { name: { $regex: search, $options: "i" } },
          { model: { $regex: search, $options: "i" } },
          { category: { $regex: search, $options: "i" } },
        ],
      });
    }

    // 2. Category filter
    if (category) {
      andConditions.push({
        category: { $regex: new RegExp(`^${category}$`, "i") },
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
    } else {
      // Default / "All" / "Available" / "Low Stock" / "Out of Stock":
      // STRICTLY MUST BE CONFIGURED! Unconfigured items must NEVER appear in All Configured or standard status tabs.
      andConditions.push({
        isConfigured: true,
        minSafetyStock: { $ne: null, $exists: true },
      });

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
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const totalPages = Math.ceil(totalRecords / limit) || (totalRecords === 0 ? 0 : 1);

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

      return {
        srNo: skip + idx + 1,
        _id: p._id,
        name: p.name || "",
        image: Array.isArray(p.image) && p.image.length > 0 ? p.image[0] : null,
        category: p.category || "",
        price: Number(p.price || 0),
        formattedPrice: formatCurrency(p.price),
        stock,
        damagedStock,
        minSafetyStock,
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
 * Body: { productId, minSafetyStock }
 */
const configureProduct = async (req, res) => {
  try {
    const { productId, minSafetyStock } = req.body;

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
    const unconfiguredOnly = req.query.unconfiguredOnly === "true";

    const query = {};
    if (category) {
      query.category = { $regex: new RegExp(`^${category}$`, "i") };
    }
    if (unconfiguredOnly) {
      query.$or = [{ isConfigured: false }, { isConfigured: null }, { minSafetyStock: null }];
    }

    const products = await Product.find(query)
      .select("_id name category price stock minSafetyStock isConfigured image")
      .sort({ name: 1 })
      .lean();

    const formatted = products.map((p) => ({
      _id: p._id,
      name: p.name,
      category: p.category,
      price: p.price,
      stock: Number(p.stock || 0),
      minSafetyStock: p.minSafetyStock,
      isConfigured: p.isConfigured || false,
    }));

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
        .sort({ createdAt: -1 })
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

module.exports = {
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
