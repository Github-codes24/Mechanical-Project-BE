const express = require('express')
const { addProduct, makeProductVisibleOrHiddenForApp, getProducts, getProductById, updateProduct, deleteProduct, getAdminProducts, getAdminProductById, 
    getProductsForUser, getCategoriesForAdmin,  getCategories, addProductForSupplier, getAdminProductsForSupplier,getAdminProductByIdForSupplier, updateProductForSupplier, deleteProductForSupplier, getCategoriesForSupplier, transferSupplierProductToCustomer } = require('../../controllers/common/product.controller')
const multer = require("multer");
const { storage } = require("../../utils/cloudinary");
const upload = multer({ storage });
 
const userProductRouter = express.Router()
const adminProductRouter = express.Router()
 
// admin product routes
adminProductRouter.post('/addProduct', upload.fields([{ name: 'image' }]),addProduct)
adminProductRouter.put('/makeProductVisibleOrHiddenForApp/:id', makeProductVisibleOrHiddenForApp)
adminProductRouter.put('/updateProduct/:id',upload.fields([{ name: 'image' }]),updateProduct)
adminProductRouter.delete('/deleteProduct/:id',deleteProduct)
adminProductRouter.get('/getProducts',getAdminProducts)

// admin supplier product routes
adminProductRouter.post('/addProductForSupplier', upload.fields([{ name: 'image' }]), addProductForSupplier)
adminProductRouter.get('/getProductsForSupplier', getAdminProductsForSupplier)
adminProductRouter.get('/getProductByIdForSupplier/:id', getAdminProductByIdForSupplier)
adminProductRouter.put('/updateProductForSupplier/:id', upload.fields([{ name: 'image' }]), updateProductForSupplier)
adminProductRouter.delete('/deleteProductForSupplier/:id', deleteProductForSupplier)
adminProductRouter.post('/transfer-supplier-product/:id', transferSupplierProductToCustomer)
adminProductRouter.post('/transferSupplierProductToCustomer/:id', transferSupplierProductToCustomer)


// customer product categories
adminProductRouter.get('/getProductsCategories',getCategoriesForAdmin)
userProductRouter.get('/getProductsCategories',getCategories)

// supplier product categories
adminProductRouter.get('/getProductsCategoriesForSupplier',getCategoriesForSupplier)

adminProductRouter.get('/getProductById/:id',getAdminProductById)
userProductRouter.get('/getProducts/:userId',getProducts)
userProductRouter.get('/getAllProducts/:userId',getProducts)
userProductRouter.get('/getProductById/:id/:userId',getProductById)
userProductRouter.get('/getProductById/:id',getProductById)
userProductRouter.get('/getProducts',getProductsForUser)
userProductRouter.get('/getAllProducts',getProductsForUser)
 
 
module.exports = {userProductRouter,adminProductRouter}