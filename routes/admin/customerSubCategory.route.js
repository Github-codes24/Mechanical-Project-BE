const express = require("express");
const { storage } = require("../../utils/cloudinary");
const multer = require("multer");
const upload = multer({ storage });
const {
  createCustomerSubCategory,
  getCustomerSubCategories,
  getCustomerSubCategoryById,
  updateCustomerSubCategory,
  deleteCustomerSubCategory,
  getSubCategoriesByCategoryId,
} = require("../../controllers/admin/customerSubCategory.controller");

const customerSubCategoryRouter = express.Router();

customerSubCategoryRouter.post(
  "/addCustomerSubCategory",
  upload.fields([{ name: "image" }]),
  createCustomerSubCategory
);
customerSubCategoryRouter.get(
  "/getCustomerSubCategory",
  getCustomerSubCategories
);
customerSubCategoryRouter.get(
  "/getCustomerSubCategoryById/:id",
  getCustomerSubCategoryById
);
customerSubCategoryRouter.get(
  "/getByCategory/:categoryId",
  getSubCategoriesByCategoryId
);
customerSubCategoryRouter.put(
  "/updateCustomerSubCategoryById/:id",
  upload.fields([{ name: "image" }]),
  updateCustomerSubCategory
);
customerSubCategoryRouter.delete(
  "/deleteCustomerSubCategoryById/:id",
  deleteCustomerSubCategory
);

module.exports = customerSubCategoryRouter;

