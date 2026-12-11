const express = require('express')
const { addProduct, makeProductVisibleOrHiddenForApp, toggleTopSellingProduct, getProducts, getProductById, updateProduct, deleteProduct, getAdminProducts, getAdminProductById,
    getProductsForUser, getCategoriesForAdmin,  getCategories, addProductForSupplier, getAdminProductsForSupplier,getAdminProductByIdForSupplier, updateProductForSupplier, deleteProductForSupplier, getCategoriesForSupplier, transferSupplierProductToCustomer, bulkTransferSupplierProductsToCustomer, bulkUpdateProducts } = require('../../controllers/common/product.controller')
const multer = require("multer");
const { storage } = require("../../utils/cloudinary");
const upload = multer({ storage });
 
const userProductRouter = express.Router()
const adminProductRouter = express.Router()
const { applyCustomerIdentityLock } = require('../../middleware/customerAuth.middleware')
applyCustomerIdentityLock(userProductRouter)
 
// admin product routes
adminProductRouter.post('/addProduct', upload.fields([{ name: 'image' }]),addProduct)
adminProductRouter.put('/makeProductVisibleOrHiddenForApp/:id', makeProductVisibleOrHiddenForApp)
adminProductRouter.put('/toggleTopSelling/:id', toggleTopSellingProduct)
adminProductRouter.put('/updateProduct/:id',upload.fields([{ name: 'image' }]),updateProduct)
adminProductRouter.delete('/deleteProduct/:id',deleteProduct)
adminProductRouter.get('/getProducts',getAdminProducts)
adminProductRouter.put('/bulkUpdate', bulkUpdateProducts)

// admin supplier product routes
adminProductRouter.post('/addProductForSupplier', upload.fields([{ name: 'image' }]), addProductForSupplier)
adminProductRouter.get('/getProductsForSupplier', getAdminProductsForSupplier)
adminProductRouter.get('/getProductByIdForSupplier/:id', getAdminProductByIdForSupplier)
adminProductRouter.put('/updateProductForSupplier/:id', upload.fields([{ name: 'image' }]), updateProductForSupplier)
adminProductRouter.delete('/deleteProductForSupplier/:id', deleteProductForSupplier)
adminProductRouter.post('/transfer-supplier-product/:id', transferSupplierProductToCustomer)
adminProductRouter.post('/transferSupplierProductToCustomer/:id', transferSupplierProductToCustomer)
adminProductRouter.post('/bulk-transfer-supplier-products', bulkTransferSupplierProductsToCustomer)


// customer product categories
adminProductRouter.get('/getProductsCategories',getCategoriesForAdmin)
userProductRouter.get('/getProductsCategories',getCategories)

// supplier product categories
adminProductRouter.get('/getProductsCategoriesForSupplier',getCategoriesForSupplier)

const markTopSellingDefault = (req, _res, next) => {
  req.topSellingOnlyDefault = true;
  next();
};

adminProductRouter.get('/getProductById/:id',getAdminProductById)
userProductRouter.get('/getProducts/:userId',getProducts)
userProductRouter.get('/getAllProducts/:userId', markTopSellingDefault, getProducts)
userProductRouter.get('/topSelling/:userId', markTopSellingDefault, getProducts)
userProductRouter.get('/getProductById/:id/:userId',getProductById)
userProductRouter.get('/getProductById/:id',getProductById)
userProductRouter.get('/getProducts',getProductsForUser)
userProductRouter.get('/getAllProducts', markTopSellingDefault, getProductsForUser)
userProductRouter.get('/topSelling', markTopSellingDefault, getProductsForUser)
 
 
module.exports = {userProductRouter,adminProductRouter}