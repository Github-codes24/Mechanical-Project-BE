const express = require("express");
const { createSupplier, getAllSuppliers, getSupplierById, updateSupplier, deleteSupplier } = require("../../controllers/admin/supplier.controller");
 
const supplierRouter = express.Router();
 
supplierRouter.post("/createSupplier", createSupplier);
supplierRouter.get("/getAllSuppliers", getAllSuppliers);
supplierRouter.get("/getSupplierById/:id", getSupplierById);
supplierRouter.put("/updateSupplier/:id", updateSupplier);
supplierRouter.delete("/deleteSupplier/:id", deleteSupplier);
 
// Export the router
module.exports = supplierRouter;