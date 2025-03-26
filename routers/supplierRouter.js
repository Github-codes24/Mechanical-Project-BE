 
 
const express = require('express');
const { getAllSuppliers, getSupplierById, createSupplier, updateSupplier, deleteSupplier, getSupplierList } = require('../controllers/supplierController');
 
const supplierRouter = express.Router();
 
supplierRouter.get('/get-all-suppliers', getAllSuppliers);
 
 
supplierRouter.get('/supplierById/:id', getSupplierById);
 
supplierRouter.post('/create-supplier', createSupplier);
 
 
supplierRouter.put('/supplier-update/:id', updateSupplier);
 
 
supplierRouter.delete('/delete-supplier/:id', deleteSupplier);
 
 
supplierRouter.get('/supplier-list', getSupplierList);
 
 
 
module.exports =  supplierRouter;
 
 
 
 