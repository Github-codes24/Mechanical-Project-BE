const mongoose = require("mongoose");
const SubCategory = require("../../models/customerSubCategoryModel");
const Category = require("../../models/customerCategoryModel");
const Product = require("../../models/productModel");
const { cloudinary } = require("../../utils/cloudinary");

// Create a new subcategory related to a category
const createCustomerSubCategory = async (req, res) => {
  try {
    const { name, categoryId, categoryName } = req.body;
    const image = req.files?.image ? req.files.image[0].path : null;

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: "Subcategory name is required",
      });
    }

    if (!categoryId && !categoryName) {
      return res.status(400).json({
        success: false,
        message: "Parent category is required",
      });
    }

    // Resolve parent category
    let parentCategory = null;
    if (categoryId && mongoose.isValidObjectId(categoryId)) {
      parentCategory = await Category.findById(categoryId);
    } else if (categoryName) {
      parentCategory = await Category.findOne({
        name: { $regex: new RegExp(`^${categoryName.trim()}$`, "i") },
      });
    }

    if (!parentCategory) {
      return res.status(404).json({
        success: false,
        message: "Parent category not found. Please select a valid category.",
      });
    }

    // Check duplicate subcategory in the same category
    const cleanName = name.trim();
    const existingSubCategory = await SubCategory.findOne({
      categoryId: parentCategory._id,
      name: { $regex: new RegExp(`^${cleanName}$`, "i") },
    });

    if (existingSubCategory) {
      return res.status(400).json({
        success: false,
        message: `Subcategory '${cleanName}' already exists under '${parentCategory.name}'`,
      });
    }

    const newSubCategory = new SubCategory({
      name: cleanName,
      categoryId: parentCategory._id,
      categoryName: parentCategory.name,
      image,
    });

    await newSubCategory.save();

    res.status(201).json({
      success: true,
      message: "Subcategory created successfully!",
      subcategory: newSubCategory,
      data: newSubCategory,
    });
  } catch (error) {
    console.error("Error creating subcategory:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

// Get all subcategories with filtering, product counts, and summary metrics
const getCustomerSubCategories = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      categoryId = "",
      categoryName = "",
      hasImage = "all", // 'all', 'yes', 'no'
      sortBy = "createdAt",
      sortOrder = 1,
      startDate,
      endDate,
    } = req.query;

    const parsedSortOrder = parseInt(sortOrder) === -1 ? -1 : 1;

    // Match conditions
    const matchConditions = {};

    if (search && search.trim()) {
      matchConditions.$or = [
        { name: { $regex: search.trim(), $options: "i" } },
        { categoryName: { $regex: search.trim(), $options: "i" } },
      ];
    }

    if (categoryId && mongoose.isValidObjectId(categoryId)) {
      matchConditions.categoryId = new mongoose.Types.ObjectId(categoryId);
    } else if (categoryName && categoryName.trim()) {
      matchConditions.categoryName = {
        $regex: new RegExp(`^${categoryName.trim()}$`, "i"),
      };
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

    const sortStage = {
      [sortBy]: parsedSortOrder,
      _id: 1,
    };

    const aggregatePipeline = [
      { $match: matchConditions },
      { $sort: sortStage },
      // Lookup product counts linked to this subcategory
      {
        $lookup: {
          from: "products",
          let: { subCatName: "$name", subCatId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $or: [
                    { $eq: ["$subCategoryId", "$$subCatId"] },
                    {
                      $and: [
                        { $ne: ["$subCategory", null] },
                        {
                          $eq: [
                            { $toLower: "$subCategory" },
                            { $toLower: "$$subCatName" },
                          ],
                        },
                      ],
                    },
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

    const [
      result,
      totalSubcategories,
      withImageCount,
      withoutImageCount,
      totalProductsCount,
      latestSubcategory,
    ] = await Promise.all([
      SubCategory.aggregate(aggregatePipeline),
      SubCategory.countDocuments(),
      SubCategory.countDocuments({ image: { $nin: [null, ""] } }),
      SubCategory.countDocuments({ $or: [{ image: null }, { image: "" }] }),
      Product.countDocuments({ subCategory: { $nin: [null, ""] } }),
      SubCategory.findOne().sort({ createdAt: -1 }).select("name categoryName createdAt"),
    ]);

    const subcategories = result[0]?.data || [];
    const totalCount = result[0]?.totalCount[0]?.count || 0;

    const summary = {
      totalCategories: totalSubcategories,
      totalSubcategories,
      withImageCount,
      withoutImageCount,
      totalProductsCount,
      latestCategoryName: latestSubcategory?.name || null,
      latestSubcategoryName: latestSubcategory?.name || null,
      latestCategoryDate: latestSubcategory?.createdAt || null,
    };

    res.status(200).json({
      success: true,
      message: "Subcategories fetched successfully",
      categories: subcategories,
      subcategories,
      data: subcategories,
      total: totalCount,
      totalSubcategories: totalCount,
      currentPage: parseInt(page),
      totalPages:
        Math.ceil(totalCount / parseInt(limit)) || (totalCount === 0 ? 0 : 1),
      limit: parseInt(limit),
      summary,
    });
  } catch (error) {
    console.error("Error fetching subcategories:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

// Get single subcategory by ID
const getCustomerSubCategoryById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid subcategory ID format",
      });
    }

    const subcategory = await SubCategory.findById(id).populate("categoryId", "name image");

    if (!subcategory) {
      return res.status(404).json({
        success: false,
        message: "Subcategory not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Subcategory fetched successfully",
      category: subcategory,
      subcategory,
      data: subcategory,
    });
  } catch (error) {
    console.error("Error fetching subcategory by ID:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

// Update subcategory by ID
const updateCustomerSubCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, categoryId, categoryName } = req.body;
    const image = req.files?.image ? req.files.image[0].path : null;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid subcategory ID format",
      });
    }

    const subcategory = await SubCategory.findById(id);

    if (!subcategory) {
      return res.status(404).json({
        success: false,
        message: "Subcategory not found",
      });
    }

    if (categoryId && mongoose.isValidObjectId(categoryId)) {
      const parentCat = await Category.findById(categoryId);
      if (parentCat) {
        subcategory.categoryId = parentCat._id;
        subcategory.categoryName = parentCat.name;
      }
    } else if (categoryName && categoryName.trim()) {
      const parentCat = await Category.findOne({
        name: { $regex: new RegExp(`^${categoryName.trim()}$`, "i") },
      });
      if (parentCat) {
        subcategory.categoryId = parentCat._id;
        subcategory.categoryName = parentCat.name;
      }
    }

    if (name && name.trim()) {
      const cleanName = name.trim();
      const existing = await SubCategory.findOne({
        _id: { $ne: subcategory._id },
        categoryId: subcategory.categoryId,
        name: { $regex: new RegExp(`^${cleanName}$`, "i") },
      });

      if (existing) {
        return res.status(400).json({
          success: false,
          message: `Subcategory '${cleanName}' already exists under '${subcategory.categoryName}'`,
        });
      }
      subcategory.name = cleanName;
    }

    if (image) {
      if (subcategory.image && subcategory.image.includes("/upload/")) {
        try {
          const publicId = subcategory.image
            .split("/upload/")[1]
            .split(".")[0]
            .split("/")
            .slice(1)
            .join("/");
          await cloudinary.uploader.destroy(publicId);
        } catch (cloudErr) {
          console.error("Cloudinary image deletion failed:", cloudErr.message);
        }
      }
      subcategory.image = image;
    }

    await subcategory.save();

    res.status(200).json({
      success: true,
      message: "Subcategory updated successfully!",
      subcategory,
      data: subcategory,
    });
  } catch (error) {
    console.error("Error updating subcategory:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

// Delete subcategory by ID
const deleteCustomerSubCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { force } = req.query;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid subcategory ID format",
      });
    }

    const subcategory = await SubCategory.findById(id);

    if (!subcategory) {
      return res.status(404).json({
        success: false,
        message: "Subcategory not found",
      });
    }

    // Safety check for linked products
    const linkedProductsCount = await Product.countDocuments({
      $or: [
        { subCategoryId: subcategory._id },
        { subCategory: { $regex: new RegExp(`^${subcategory.name}$`, "i") } },
      ],
    });

    if (linkedProductsCount > 0 && force !== "true") {
      return res.status(400).json({
        success: false,
        hasLinkedProducts: true,
        linkedProductsCount,
        message: `Cannot delete '${subcategory.name}' because ${linkedProductsCount} product(s) are currently linked to it.`,
      });
    }

    if (subcategory.image && subcategory.image.includes("/upload/")) {
      try {
        const publicId = subcategory.image
          .split("/upload/")[1]
          .split(".")[0]
          .split("/")
          .slice(1)
          .join("/");
        await cloudinary.uploader.destroy(publicId);
      } catch (cloudErr) {
        console.error("Cloudinary image deletion failed:", cloudErr.message);
      }
    }

    await SubCategory.findByIdAndDelete(id);

    res.status(200).json({
      success: true,
      message: "Subcategory deleted successfully!",
    });
  } catch (error) {
    console.error("Error deleting subcategory:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

// Get subcategories belonging to a specific category
const getSubCategoriesByCategoryId = async (req, res) => {
  try {
    const { categoryId } = req.params;

    let filter = {};
    if (mongoose.isValidObjectId(categoryId)) {
      filter = { categoryId };
    } else {
      filter = { categoryName: { $regex: new RegExp(`^${categoryId}$`, "i") } };
    }

    const subcategories = await SubCategory.find(filter).sort({ name: 1 });

    res.status(200).json({
      success: true,
      subcategories,
      data: subcategories,
      count: subcategories.length,
    });
  } catch (error) {
    console.error("Error fetching subcategories by category:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

module.exports = {
  createCustomerSubCategory,
  getCustomerSubCategories,
  getCustomerSubCategoryById,
  updateCustomerSubCategory,
  deleteCustomerSubCategory,
  getSubCategoriesByCategoryId,
};

