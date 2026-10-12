const express = require("express");
const {
  createSupplierCategory,
  getSupplierCategories,
  deleteSupplierCategory,
  updateSupplierCategory,
  getSupplierCategoryById,
} = require("../../controllers/admin/supplierCategory.controller");
const supplierCategoryRouter = express.Router();
 
supplierCategoryRouter.post("/addSupplierCategory", createSupplierCategory);
supplierCategoryRouter.get("/getSupplierCategory", getSupplierCategories);
supplierCategoryRouter.get("/getSupplierCategoryById/:id", getSupplierCategoryById);
supplierCategoryRouter.put("/updateSupplierCategoryById/:id", updateSupplierCategory);
supplierCategoryRouter.delete("/deleteSupplierCategoryById/:id", deleteSupplierCategory);

module.exports = supplierCategoryRouter