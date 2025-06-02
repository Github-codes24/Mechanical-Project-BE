const express = require("express");
const {
  createCustomerCategory,
  getCustomerCategories,
  deleteCustomerCategory,
  updateCustomerCategory,
  getCustomerCategoryById,
} = require("../controllers/customerCategoryController");
const customerCategoryRouter = express.Router();
 
customerCategoryRouter.post("/addCustomerCategory", createCustomerCategory);
customerCategoryRouter.get("/getCustomerCategory", getCustomerCategories);
customerCategoryRouter.get("/getCustomerCategoryById/:id", getCustomerCategoryById);
customerCategoryRouter.put("/updateCustomerCategoryById/:id", updateCustomerCategory);
customerCategoryRouter.delete("/deleteCustomerCategoryById/:id", deleteCustomerCategory);

module.exports = customerCategoryRouter