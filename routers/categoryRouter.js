const express = require("express");
const {
  createCategory,
  getCategories,
  deleteCategory,
  updateCategory,
  getCategoryById,
} = require("../controllers/categoryController");
const categoryRouter = express.Router();
 
categoryRouter.post("/addCategory", createCategory);
categoryRouter.get("/getCategory", getCategories);
categoryRouter.get("/getCategoryById/:id", getCategoryById);
categoryRouter.put("/updateCategoryById/:id", updateCategory);
categoryRouter.delete("/deleteCategoryById/:id", deleteCategory);
 
module.exports = categoryRouter