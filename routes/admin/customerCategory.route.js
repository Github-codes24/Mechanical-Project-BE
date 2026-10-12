const express = require("express");
const { storage } = require("../../utils/cloudinary");
const multer = require("multer");
const upload = multer({ storage });
const {
  createCustomerCategory,
  getCustomerCategories,
  deleteCustomerCategory,
  updateCustomerCategory,
  getCustomerCategoryById,
} = require("../../controllers/admin/customerCategory.controller");
const customerCategoryRouter = express.Router();
 
customerCategoryRouter.post("/addCustomerCategory",upload.fields([{ name: 'image' }]), createCustomerCategory);
customerCategoryRouter.get("/getCustomerCategory", getCustomerCategories);
customerCategoryRouter.get("/getCustomerCategoryById/:id", getCustomerCategoryById);
customerCategoryRouter.put("/updateCustomerCategoryById/:id",upload.fields([{ name: 'image' }]), updateCustomerCategory);
customerCategoryRouter.delete("/deleteCustomerCategoryById/:id", deleteCustomerCategory);

module.exports = customerCategoryRouter