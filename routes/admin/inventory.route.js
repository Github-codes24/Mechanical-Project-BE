const express = require("express");
const {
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
  getStockStatement,
  getMovementHistory,
  getMonthlyPLReport,
} = require("../../controllers/admin/inventory.controller");

const inventoryRouter = express.Router();

// ==========================================
// 1. INVENTORY LIST & SEARCH (Screen 1)
// ==========================================
// GET /api/admin/inventory
// GET /api/admin/inventory/list
inventoryRouter.get("/", getInventoryList);
inventoryRouter.get("/list", getInventoryList);
inventoryRouter.get("/monthly-pl-report", getMonthlyPLReport);

// ==========================================
// 2. STOCK ADJUSTMENT (Screen 1 Modal)
// ==========================================
// POST /api/admin/inventory/adjust
inventoryRouter.post("/adjust", adjustStock);
inventoryRouter.post("/stock-adjustment", adjustStock);

// ==========================================
// 3. LOW STOCK NOTIFICATION SCAN
// ==========================================
// POST /api/admin/inventory/check-low-stock
// GET /api/admin/inventory/check-low-stock
inventoryRouter.post("/check-low-stock", triggerLowStockCheck);
inventoryRouter.get("/check-low-stock", triggerLowStockCheck);

// ==========================================
// 4. CONFIGURATIONS CRUD (Screen 2 Grid & Modals)
// ==========================================
// GET /api/admin/inventory/configurations - List configured products
inventoryRouter.get("/configurations", getConfigurations);

// POST /api/admin/inventory/configurations - Configure safety stock for product
inventoryRouter.post("/configurations", configureProduct);

// PUT /api/admin/inventory/configurations/:productId - Update safety stock
inventoryRouter.put("/configurations/:productId", updateConfiguration);

// DELETE /api/admin/inventory/configurations/:productId - Remove safety stock configuration
inventoryRouter.delete("/configurations/:productId", deleteConfiguration);

// ==========================================
// 5. FORM / DROPDOWN HELPERS
// ==========================================
// GET /api/admin/inventory/form/categories - Distinct categories
inventoryRouter.get("/form/categories", getInventoryCategories);
inventoryRouter.get("/categories", getInventoryCategories);

// GET /api/admin/inventory/form/products - Products dropdown by category
inventoryRouter.get("/form/products", getInventoryProductsDropdown);
inventoryRouter.get("/products", getInventoryProductsDropdown);

// ==========================================
// 6. AUDIT TRAIL / ADJUSTMENT LOGS
// ==========================================
// GET /api/admin/inventory/logs - All logs
// GET /api/admin/inventory/logs/:productId - Product-specific logs
inventoryRouter.get("/logs", getAdjustmentLogs);
inventoryRouter.get("/logs/:productId", getAdjustmentLogs);


// ==========================================
// 7. STOCK STATEMENT & MOVEMENT HISTORY
// ==========================================
// GET /api/admin/inventory/statement - Comprehensive stock statement table & export
inventoryRouter.get("/statement", getStockStatement);
inventoryRouter.get("/stock-statement", getStockStatement);

// GET /api/admin/inventory/movement-history - In/Out Audit trail ledger & export
inventoryRouter.get("/movement-history", getMovementHistory);
inventoryRouter.get("/movements", getMovementHistory);

module.exports = inventoryRouter;
