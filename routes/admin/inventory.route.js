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
} = require("../../controllers/admin/inventory.controller");

const inventoryRouter = express.Router();

// ==========================================
// 1. INVENTORY LIST & SEARCH (Screen 1)
// ==========================================
// GET /api/admin/inventory
// GET /api/admin/inventory/list
inventoryRouter.get("/", getInventoryList);
inventoryRouter.get("/list", getInventoryList);

// ==========================================
// 2. STOCK ADJUSTMENT (Screen 1 Modal)
// ==========================================
// POST /api/admin/inventory/adjust
inventoryRouter.post("/adjust", adjustStock);
inventoryRouter.post("/stock-adjustment", adjustStock);

// ==========================================
// 3. CONFIGURATIONS CRUD (Screen 2 Grid & Modals)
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
// 4. FORM / DROPDOWN HELPERS
// ==========================================
// GET /api/admin/inventory/form/categories - Distinct categories
inventoryRouter.get("/form/categories", getInventoryCategories);
inventoryRouter.get("/categories", getInventoryCategories);

// GET /api/admin/inventory/form/products - Products dropdown by category
inventoryRouter.get("/form/products", getInventoryProductsDropdown);
inventoryRouter.get("/products", getInventoryProductsDropdown);

// ==========================================
// 5. AUDIT TRAIL / ADJUSTMENT LOGS
// ==========================================
// GET /api/admin/inventory/logs - All logs
// GET /api/admin/inventory/logs/:productId - Product-specific logs
inventoryRouter.get("/logs", getAdjustmentLogs);
inventoryRouter.get("/logs/:productId", getAdjustmentLogs);

module.exports = inventoryRouter;
