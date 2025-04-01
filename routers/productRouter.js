const express = require('express')
const { addProduct, getProducts, getProductById, updateProduct, deleteProduct, getAdminProducts } = require('../controllers/productController')
const multer = require("multer");
const { storage } = require("../utils/cloudinary");
const upload = multer({ storage });
 
const userProductRouter = express.Router()
const adminProductRouter = express.Router()
 
adminProductRouter.post('/addProduct', upload.fields([{ name: 'image' },{ name: 'video' }]),addProduct)
userProductRouter.get('/getProducts/:userId',getProducts)
userProductRouter.get('/getProductById/:id',getProductById)
adminProductRouter.put('/updateProduct/:id',upload.fields([{ name: 'image' },{ name: 'video' }]),updateProduct)
adminProductRouter.delete('/deleteProduct/:id',deleteProduct)
userProductRouter.get('/getProducts',getProducts)
adminProductRouter.get('/getProducts',getAdminProducts)
adminProductRouter.get('/getProductById/:id',getProductById)
 
module.exports = {userProductRouter,adminProductRouter}