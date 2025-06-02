const express = require("express");
const {
  createCustomerCategory,
  getCustomerCategories,
  deleteCustomerCategory,
  updateCustomerCategory,
  getCustomerCategoryById,
} = require("../controllers/customerCategoryController");
const categoryRouter = express.Router();
 
categoryRouter.post("/addCustomerCategory", createCustomerCategory);
categoryRouter.get("/getCustomerCategory", getCustomerCategories);
categoryRouter.get("/getCustomerCategoryById/:id", getCustomerCategoryById);
categoryRouter.put("/updateCustomerCategoryById/:id", updateCustomerCategory);
categoryRouter.delete("/deleteCustomerCategoryById/:id", deleteCustomerCategory);

module.exports = categoryRouter