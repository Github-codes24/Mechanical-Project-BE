const mongoose = require("mongoose");
const Category = require("../../models/supplierCategoryModel");
 
// Create a new category for Supplier
const createSupplierCategory = async (req, res) => {
  try {
    const { name } = req.body;
 
    if (!name) {
      return res
        .status(400)
        .json({ success: false, message: "Category name is required" });
    }
 
    const existingCategory = await Category.findOne({ name:name.toLowerCase() });
    if (existingCategory) {
      return res
        .status(400)
        .json({ success: false, message: "Category already exists" });
    }
 
    const newCategory = new Category({ name:name.toLowerCase() });
    await newCategory.save();
 
    res.status(201).json({
      success: true,
      message: "Supplier Category created successfully!",
      category: newCategory,
    });
  } catch (error) {
    console.error("Error creating category:", error.message);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};
 
// Get all categories
const getSupplierCategories = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 5,
      search = "",
      sortBy = "createdAt",
      sortOrder = 1, // Default to ascending (newest record at the end)
    } = req.query;
 
    const parsedSortOrder = parseInt(sortOrder);
    const sortValue = parsedSortOrder === -1 ? -1 : 1; // Default to 1 (ascending)
 
    // Search stage
    const matchStage = {
      name: { $regex: search, $options: "i" },
    };
 
    // Sort stage
    const sortStage = {
      [sortBy]: sortValue,
      _id: 1,
    };
 
    // Aggregation pipeline
    const aggregatePipeline = [
      { $match: matchStage },
      { $sort: sortStage },
      {
        $facet: {
          data: [
            { $skip: (parseInt(page) - 1) * parseInt(limit) },
            { $limit: parseInt(limit) },
          ],
          totalCount: [{ $count: "count" }],
        },
      },
    ];
 
    const result = await Category.aggregate(aggregatePipeline);
 
    const categories = result[0].data;
    const totalCount = result[0].totalCount[0]?.count || 0;
 
    res.status(200).json({
      success: true,
      message: "Supplier Categories fetched successfully",
      categories,
      total: totalCount,
      currentPage: parseInt(page),
      totalPages: Math.ceil(totalCount / limit),
      limit
    });
  } catch (error) {
    console.error("Error fetching categories:", error.message);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};
 
// Update category by ID
const updateSupplierCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;
 
    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid category ID format" });
    }
 
    if (!name) {
      return res
        .status(400)
        .json({ success: false, message: "Category name is required" });
    }

    const existingCategory = await Category.findOne({ name:name.toLowerCase() });
    if (existingCategory) {
        return res
            .status(400)
            .json({ success: false, message: "Category already exists" });
        }
        
 
    const category = await Category.findByIdAndUpdate(
      id,
      { name:name.toLowerCase() },
      { new: true }
    );
 
    if (!category) {
      return res
        .status(404)
        .json({ success: false, message: "Category not found" });
    }
 
    res.status(200).json({
      success: true,
      message: "Supplier Category updated successfully!",
      category,
    });
  } catch (error) {
    console.error("Error updating category:", error.message);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};
 
// Delete category by ID
const deleteSupplierCategory = async (req, res) => {
  try {
    const { id } = req.params;
 
    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid category ID format" });
    }
 
    const deletedCategory = await Category.findByIdAndDelete(id);
 
    if (!deletedCategory) {
      return res
        .status(404)
        .json({ success: false, message: "Category not found" });
    }
 
    res.status(200).json({
      success: true,
      message: "Supplier Category deleted successfully!",
    });
  } catch (error) {
    console.error("Error deleting category:", error.message);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};
 
// Get single category by ID
const getSupplierCategoryById = async (req, res) => {
  try {
    const { id } = req.params;
 
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID format",
      });
    }
 
    const category = await Category.findById(id);
 
    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }
 
    res.status(200).json({
      success: true,
      message: "Supplier Category fetched successfully",
      category,
    });
  } catch (error) {
    console.error("Error fetching category by ID:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
        error: error.message,
    });
  }
};
 
module.exports = {
  createSupplierCategory,
  getSupplierCategories,
  updateSupplierCategory,
  deleteSupplierCategory,
  getSupplierCategoryById,
};