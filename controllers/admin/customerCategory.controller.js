const mongoose = require("mongoose");
const Category = require("../../models/customerCategoryModel");
const Product = require("../../models/productModel");
const { cloudinary } = require("../../utils/cloudinary");

// Create a new category for customer
const createCustomerCategory = async (req, res) => {
  try {
    const { name } = req.body;
    const image = req.files?.image ? req.files.image[0].path : null;


    if (!name) {
      return res
        .status(400)
        .json({ success: false, message: "Category name is required" });
    }

    const existingCategory = await Category.findOne({ name: name.toLowerCase() });
    if (existingCategory) {
      return res
        .status(400)
        .json({ success: false, message: "Category already exists" });
    }

    const newCategory = new Category({ name: name.toLowerCase(), image });
    await newCategory.save();

    res.status(201).json({
      success: true,
      message: "Category created successfully!",
      category: newCategory,
    });
  } catch (error) {
    console.error("Error creating category:", error.message);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

// Get all categories with filtering, product counts, and summary metrics
const getCustomerCategories = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      hasImage = "all", // 'all', 'yes', 'no'
      sortBy = "createdAt",
      sortOrder = 1, // Default to ascending (newest record at the end)
      startDate,
      endDate,
    } = req.query;

    const parsedSortOrder = parseInt(sortOrder);
    const sortValue = parsedSortOrder === -1 ? -1 : 1; // Default to 1 (ascending)

    // Build Match conditions
    const matchConditions = {};

    if (search && search.trim()) {
      matchConditions.name = { $regex: search.trim(), $options: "i" };
    }

    if (hasImage === "yes") {
      matchConditions.image = { $nin: [null, ""] };
    } else if (hasImage === "no") {
      matchConditions.$or = [{ image: null }, { image: "" }];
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

    // Sort stage
    const sortStage = {
      [sortBy]: sortValue,
      _id: 1,
    };

    // Aggregation pipeline with product counts lookup
    const aggregatePipeline = [
      { $match: matchConditions },
      { $sort: sortStage },
      {
        $lookup: {
          from: "products",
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

    const [result, totalCategories, withImageCount, withoutImageCount, totalProductsCount, latestCategory] =
      await Promise.all([
        Category.aggregate(aggregatePipeline),
        Category.countDocuments(),
        Category.countDocuments({ image: { $nin: [null, ""] } }),
        Category.countDocuments({ $or: [{ image: null }, { image: "" }] }),
        Product.countDocuments({ category: { $nin: [null, ""] } }),
        Category.findOne().sort({ createdAt: -1 }).select("name createdAt"),
      ]);

    const categories = result[0]?.data || [];
    const totalCount = result[0]?.totalCount[0]?.count || 0;

    const summary = {
      totalCategories,
      withImageCount,
      withoutImageCount,
      totalProductsCount,
      latestCategoryName: latestCategory?.name || null,
      latestCategoryDate: latestCategory?.createdAt || null,
    };

    res.status(200).json({
      success: true,
      message: "Categories fetched successfully",
      categories,
      data: categories,
      total: totalCount,
      totalCategories: totalCount,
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
const updateCustomerCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;
    const image = req.files?.image ? req.files.image[0].path : null;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid category ID format" });
    }

    const category = await Category.findById(id)

    if (!category) {
      return res
        .status(404)
        .json({ success: false, message: "Category not found" });
    }

    // if (!name) {
    //   return res
    //     .status(400)
    //     .json({ success: false, message: "Category name is required" });
    // }


    if (name) {
      const existingCategory = await Category.findOne({ name: name.toLowerCase() });
      if (existingCategory && (category.name !== existingCategory.name)) {
        return res
          .status(400)
          .json({ success: false, message: "Category already exists with same name" });
      }
      category.name = name.toLowerCase()
    }

    if (image) {
      if(category?.image){
      const publicId = category?.image?.split("/upload/")[1].split(".")[0].split("/").slice(1).join("/");
      await cloudinary.uploader.destroy(publicId);
      }
     
      category.image = image
    }

    const updateCategory = await category.save()



    // const category = await Category.findByIdAndUpdate(
    //   id,
    //   { name:name.toLowerCase() },
    //   { new: true }
    // );

    // if (!category) {
    //   return res
    //     .status(404)
    //     .json({ success: false, message: "Category not found" });
    // }

    res.status(200).json({
      success: true,
      message: "Category updated successfully!",
      category: updateCategory,
    });
  } catch (error) {
    console.error("Error updating category:", error.message);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

// Delete category by ID
const deleteCustomerCategory = async (req, res) => {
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
    const linkedProductsCount = await Product.countDocuments({
      category: category.name.toLowerCase(),
    });

    if (linkedProductsCount > 0 && force !== "true") {
      return res.status(400).json({
        success: false,
        hasLinkedProducts: true,
        linkedProductsCount,
        message: `Cannot delete '${category.name}' because ${linkedProductsCount} product(s) are currently linked to it. Please reassign or delete these products first.`,
      });
    }

    // Clean up cloudinary image if present
    if (category.image && category.image.includes("/upload/")) {
      try {
        const publicId = category.image.split("/upload/")[1].split(".")[0].split("/").slice(1).join("/");
        await cloudinary.uploader.destroy(publicId);
      } catch (cloudErr) {
        console.error("Cloudinary image deletion failed:", cloudErr.message);
      }
    }

    await Category.findByIdAndDelete(id);

    res.status(200).json({
      success: true,
      message: "Category deleted successfully!",
    });
  } catch (error) {
    console.error("Error deleting category:", error.message);
    res.status(500).json({ success: false, message: "Internal Server Error", error: error.message });
  }
};

// Get single category by ID
const getCustomerCategoryById = async (req, res) => {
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
      message: "Category fetched successfully",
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
  createCustomerCategory,
  getCustomerCategories,
  updateCustomerCategory,
  deleteCustomerCategory,
  getCustomerCategoryById,
};