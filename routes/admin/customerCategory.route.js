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
const { getPublicCategories } = require("../../controllers/common/catalog.controller");
const customerCategoryRouter = express.Router();
 
customerCategoryRouter.post("/addCustomerCategory",upload.fields([{ name: 'image' }]), createCustomerCategory);
customerCategoryRouter.get("/getCustomerCategory", getCustomerCategories);
customerCategoryRouter.get("/getCustomerCategoryById/:id", getCustomerCategoryById);
customerCategoryRouter.get("/getByBrand/:brandId", (req, res, next) => {
  req.query.brandId = req.params.brandId;
  return getPublicCategories(req, res, next);
});
customerCategoryRouter.put("/updateCustomerCategoryById/:id",upload.fields([{ name: 'image' }]), updateCustomerCategory);
customerCategoryRouter.delete("/deleteCustomerCategoryById/:id", deleteCustomerCategory);

module.exports = customerCategoryRouter