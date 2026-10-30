const mongoose = require("mongoose");
const Category = require("../../models/supplierCategoryModel");
const SupplierProduct = require("../../models/supplierProductsModel");

// Create a new category for Supplier
const createSupplierCategory = async (req, res) => {
  try {
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res
        .status(400)
        .json({ success: false, message: "Category name is required" });
    }

    const trimmedName = name.trim().toLowerCase();

    const existingCategory = await Category.findOne({ name: trimmedName });
    if (existingCategory) {
      return res
        .status(400)
        .json({ success: false, message: "Category already exists" });
    }

    const newCategory = new Category({ name: trimmedName });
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

// Get all categories with filtering, product counts, and summary metrics
const getSupplierCategories = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      hasProducts = "all", // 'all', 'yes', 'no'
      sortBy = "createdAt",
      sortOrder = 1,
      startDate,
      endDate,
    } = req.query;

    const parsedSortOrder = parseInt(sortOrder);
    const sortValue = parsedSortOrder === -1 ? -1 : 1;

    // Match conditions
    const matchConditions = {};

    if (search && search.trim()) {
      matchConditions.name = { $regex: search.trim(), $options: "i" };
    }

    if (startDate || endDate) {
      matchConditions.createdAt = {};
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        matchConditions.createdAt.$gte = s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        matchConditions.createdAt.$lte = e;
      }
    }

    // Sort configuration
    let sortStage = { [sortBy]: sortValue, _id: 1 };
    if (sortBy === "productCount") {
      sortStage = { productCount: sortValue, _id: 1 };
    }

    // Aggregation pipeline with product counts lookup
    const aggregatePipeline = [
      { $match: matchConditions },
      {
        $lookup: {
          from: "supplierproducts",
          let: { catName: "$name" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: [
                    { $toLower: "$category" },
                    { $toLower: "$$catName" },
                  ],
                },
              },
            },
            { $count: "count" },
          ],
          as: "productData",
        },
      },
      {
        $addFields: {
          productCount: {
            $ifNull: [{ $arrayElemAt: ["$productData.count", 0] }, 0],
          },
        },
      },
      {
        $project: {
          productData: 0,
        },
      },
    ];

    if (hasProducts === "yes") {
      aggregatePipeline.push({ $match: { productCount: { $gt: 0 } } });
    } else if (hasProducts === "no") {
      aggregatePipeline.push({ $match: { productCount: 0 } });
    }

    aggregatePipeline.push({ $sort: sortStage });
    aggregatePipeline.push({
      $facet: {
        data: [
          { $skip: (parseInt(page) - 1) * parseInt(limit) },
          { $limit: parseInt(limit) },
        ],
        totalCount: [{ $count: "count" }],
      },
    });

    const [result, categoryStats, totalProductsCount, latestCategory] =
      await Promise.all([
        Category.aggregate(aggregatePipeline),
        Category.aggregate([
          {
            $lookup: {
              from: "supplierproducts",
              let: { catName: "$name" },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $eq: [
                        { $toLower: "$category" },
                        { $toLower: "$$catName" },
                      ],
                    },
                  },
                },
                { $limit: 1 },
              ],
              as: "matchedProduct",
            },
          },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              activeCount: {
                $sum: {
                  $cond: [{ $gt: [{ $size: "$matchedProduct" }, 0] }, 1, 0],
                },
              },
              emptyCount: {
                $sum: {
                  $cond: [{ $eq: [{ $size: "$matchedProduct" }, 0] }, 1, 0],
                },
              },
            },
          },
        ]),
        SupplierProduct.countDocuments(),
        Category.findOne().sort({ createdAt: -1 }).select("name createdAt"),
      ]);

    const categories = result[0]?.data || [];
    const totalCount = result[0]?.totalCount[0]?.count || 0;

    const stats = categoryStats[0] || { total: 0, activeCount: 0, emptyCount: 0 };
    const totalCategories = stats.total;
    const activeCategoriesCount = stats.activeCount;
    const emptyCategoriesCount = stats.emptyCount;

    const summary = {
      totalCategories,
      activeCategoriesCount,
      emptyCategoriesCount,
      totalProductsCount,
      latestCategoryName: latestCategory?.name || null,
      latestCategoryDate: latestCategory?.createdAt || null,
    };

    res.status(200).json({
      success: true,
      message: "Supplier Categories fetched successfully",
      categories,
      data: categories,
      total: totalCount,
      totalCategories,
      currentPage: parseInt(page),
      totalPages: Math.ceil(totalCount / parseInt(limit)) || (totalCount === 0 ? 0 : 1),
      limit: parseInt(limit),
      summary,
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

    if (!name || !name.trim()) {
      return res
        .status(400)
        .json({ success: false, message: "Category name is required" });
    }

    const trimmedName = name.trim().toLowerCase();

    // Check if another category already has this name
    const existingCategory = await Category.findOne({
      _id: { $ne: id },
      name: trimmedName,
    });
    if (existingCategory) {
      return res
        .status(400)
        .json({ success: false, message: "Category already exists with this name" });
    }

    const currentCategory = await Category.findById(id);
    if (!currentCategory) {
      return res
        .status(404)
        .json({ success: false, message: "Category not found" });
    }

    const oldName = currentCategory.name;

    currentCategory.name = trimmedName;
    await currentCategory.save();

    // If category name was renamed, cascade update linked supplier products
    if (oldName !== trimmedName) {
      try {
        await SupplierProduct.updateMany(
          { category: { $regex: new RegExp(`^${oldName}$`, "i") } },
          { category: trimmedName }
        );
      } catch (cascadeErr) {
        console.error("Cascade category name update warning:", cascadeErr.message);
      }
    }

    res.status(200).json({
      success: true,
      message: "Supplier Category updated successfully!",
      category: currentCategory,
    });
  } catch (error) {
    console.error("Error updating category:", error.message);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

// Delete category by ID with product safeguard
const deleteSupplierCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { force } = req.query;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid category ID format" });
    }

    const category = await Category.findById(id);

    if (!category) {
      return res
        .status(404)
        .json({ success: false, message: "Category not found" });
    }

    // Safety check: Check if products exist in this category
    const linkedProductsCount = await SupplierProduct.countDocuments({
      category: { $regex: new RegExp(`^${category.name}$`, "i") },
    });

    if (linkedProductsCount > 0 && force !== "true") {
      return res.status(400).json({
        success: false,
        hasLinkedProducts: true,
        linkedProductsCount,
        message: `Cannot delete '${category.name}' because ${linkedProductsCount} supplier product(s) are currently linked to it. Please reassign or delete these products first.`,
      });
    }

    await Category.findByIdAndDelete(id);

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

    const category = await Category.findById(id).lean();

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    const productCount = await SupplierProduct.countDocuments({
      category: { $regex: new RegExp(`^${category.name}$`, "i") },
    });
    category.productCount = productCount;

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
