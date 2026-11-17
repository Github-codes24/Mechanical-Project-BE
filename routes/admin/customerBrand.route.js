const express = require("express");
const { storage } = require("../../utils/cloudinary");
const multer = require("multer");
const upload = multer({ storage });
const {
  createCustomerBrand,
  getCustomerBrands,
  getCustomerBrandById,
  updateCustomerBrand,
  deleteCustomerBrand,
  getBrandsByCategoryId,
} = require("../../controllers/admin/customerBrand.controller");

const customerBrandRouter = express.Router();

customerBrandRouter.post(
  "/addCustomerBrand",
  upload.fields([{ name: "image" }]),
  createCustomerBrand
);
customerBrandRouter.get(
  "/getCustomerBrand",
  getCustomerBrands
);
customerBrandRouter.get(
  "/getCustomerBrandById/:id",
  getCustomerBrandById
);
customerBrandRouter.get(
  "/getByCategory/:categoryId",
  getBrandsByCategoryId
);
customerBrandRouter.put(
  "/updateCustomerBrandById/:id",
  upload.fields([{ name: "image" }]),
  updateCustomerBrand
);
customerBrandRouter.delete(
  "/deleteCustomerBrandById/:id",
  deleteCustomerBrand
);

module.exports = customerBrandRouter;

