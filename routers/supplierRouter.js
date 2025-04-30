 
 
const express = require('express');
const { getAllSuppliers, getSupplierById, createSupplier, updateSupplier, deleteSupplier, getSupplierList, getSupliersProductsNames } = require('../controllers/supplierController');
 
const supplierRouter = express.Router();
 
supplierRouter.get('/get-all-suppliers', getAllSuppliers);
 
 
supplierRouter.get('/supplierById/:id', getSupplierById);
 
supplierRouter.post('/create-supplier', createSupplier);
 
 
supplierRouter.put('/supplier-update/:id', updateSupplier);
 
 
supplierRouter.delete('/delete-supplier/:id', deleteSupplier);
 
 
supplierRouter.get('/supplier-list', getSupplierList);

supplierRouter.get('/supplier-products-lists', getSupliersProductsNames);
 
 
 
module.exports =  supplierRouter;
 
 
 
 