const mongoose = require("mongoose");
const Brand = require("../../models/customerBrandModel");
const Category = require("../../models/customerCategoryModel");
const Product = require("../../models/productModel");
const { cloudinary } = require("../../utils/cloudinary");

// Helper to extract and normalize category IDs from request body (supports single, arrays, JSON strings)
const extractCategoryIds = (body) => {
  let ids = [];
  if (Array.isArray(body.categoryIds)) {
    ids = body.categoryIds;
  } else if (body["categoryIds[]"]) {
    if (Array.isArray(body["categoryIds[]"])) {
      ids = body["categoryIds[]"];
    } else {
      ids = [body["categoryIds[]"]];
    }
  } else if (typeof body.categoryIds === "string") {
    try {
      const parsed = JSON.parse(body.categoryIds);
      if (Array.isArray(parsed)) ids = parsed;
      else ids = [body.categoryIds];
    } catch (e) {
      ids = body.categoryIds.split(",").map((s) => s.trim()).filter(Boolean);
    }
  } else if (body.categoryId) {
    ids = [body.categoryId];
  }
  return ids
    .map((id) => (typeof id === "object" && id?._id ? id._id : id))
    .filter(Boolean);
};

// Create a new brand related to one or multiple categories
const createCustomerBrand = async (req, res) => {
  try {
    const { name, categoryName } = req.body;
    const image = req.files?.image ? req.files.image[0].path : null;

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: "Brand name is required",
      });
    }

    const rawCategoryIds = extractCategoryIds(req.body);
    const validObjectIds = rawCategoryIds.filter((id) =>
      mongoose.isValidObjectId(id)
    );

    let categoriesFound = [];
    if (validObjectIds.length > 0) {
      categoriesFound = await Category.find({ _id: { $in: validObjectIds } });
    }

    if (
      categoriesFound.length === 0 &&
      (categoryName || req.body.categoryNames)
    ) {
      const names = Array.isArray(req.body.categoryNames)
        ? req.body.categoryNames
        : [categoryName || req.body.categoryNames].filter(Boolean);
      categoriesFound = await Category.find({
        name: { $in: names.map((n) => new RegExp(`^${n.trim()}$`, "i")) },
      });
    }

    const categoriesData = categoriesFound.map((cat) => ({
      categoryId: cat._id,
      categoryName: cat.name,
    }));
    const categoryIds = categoriesFound.map((cat) => cat._id);
    const primaryCategoryId = categoriesFound.length > 0 ? categoriesFound[0]._id : null;
    const primaryCategoryName = categoriesFound.length > 0
      ? categoriesFound.map((c) => c.name).join(", ")
      : "";

    // Check duplicate brand: if categories selected, check within those categories;
    // if standalone (no category), check standalone brands with same name.
    const cleanName = name.trim();
    const escBrandName = cleanName.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
    const dupFilter = {
      name: { $regex: new RegExp(`^${escBrandName}$`, "i") },
    };
    if (categoryIds.length > 0) {
      dupFilter.$or = [
        { categoryIds: { $in: categoryIds } },
        { categoryId: { $in: categoryIds } },
        { "categories.categoryId": { $in: categoryIds } },
      ];
    } else {
      dupFilter.$or = [
        { categoryIds: { $size: 0 } },
        { categoryIds: { $exists: false } },
      ];
      dupFilter.categoryId = null;
    }

    const existingBrand = await Brand.findOne(dupFilter);

    if (existingBrand) {
      return res.status(400).json({
        success: false,
        message: categoryIds.length > 0
          ? `Brand '${cleanName}' already exists under one of the selected categories`
          : `Standalone brand '${cleanName}' already exists`,
      });
    }

    const newBrand = new Brand({
      name: cleanName,
      categoryId: primaryCategoryId,
      categoryName: primaryCategoryName,
      categoryIds,
      categories: categoriesData,
      image,
    });

    await newBrand.save();

    res.status(201).json({
      success: true,
      message: "Brand created successfully!",
      brand: newBrand,
      data: newBrand,
    });
  } catch (error) {
    console.error("Error creating brand:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

// Get all brands with filtering, product counts, and summary metrics
const getCustomerBrands = async (req, res) => {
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
      const searchRegex = new RegExp(search.trim(), "i");
      matchConditions.$or = [
        { name: searchRegex },
        { categoryName: searchRegex },
        { "categories.categoryName": searchRegex },
      ];
    }

    if (categoryId && mongoose.isValidObjectId(categoryId)) {
      const catObjId = new mongoose.Types.ObjectId(categoryId);
      matchConditions.$or = [
        { categoryId: catObjId },
        { categoryIds: catObjId },
        { "categories.categoryId": catObjId },
      ];
    } else if (categoryName && categoryName.trim()) {
      const reg = new RegExp(`^${categoryName.trim()}$`, "i");
      matchConditions.$or = [
        { categoryName: reg },
        { "categories.categoryName": reg },
      ];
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
      // Lookup product counts associated with this brand
      {
        $lookup: {
          from: "products",
          let: { brandName: "$name", brandId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $or: [
                    { $eq: ["$brandId", "$$brandId"] },
                    {
                      $and: [
                        { $ne: ["$brand", null] },
                        {
                          $eq: [
                            { $toLower: "$brand" },
                            { $toLower: "$$brandName" },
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
      totalBrands,
      withImageCount,
      withoutImageCount,
      totalProductsCount,
      latestBrand,
    ] = await Promise.all([
      Brand.aggregate(aggregatePipeline),
      Brand.countDocuments(),
      Brand.countDocuments({ image: { $nin: [null, ""] } }),
      Brand.countDocuments({ $or: [{ image: null }, { image: "" }] }),
      Product.countDocuments({ brand: { $nin: [null, ""] } }),
      Brand.findOne()
        .sort({ createdAt: -1 })
        .select("name categoryName categories createdAt"),
    ]);

    const brands = result[0]?.data || [];
    const totalCount = result[0]?.totalCount[0]?.count || 0;

    const summary = {
      totalCategories: totalBrands,
      totalBrands,
      withImageCount,
      withoutImageCount,
      totalProductsCount,
      latestCategoryName: latestBrand?.name || null,
      latestBrandName: latestBrand?.name || null,
      latestCategoryDate: latestBrand?.createdAt || null,
    };

    res.status(200).json({
      success: true,
      message: "Brands fetched successfully",
      brands,
      data: brands,
      total: totalCount,
      totalBrands: totalCount,
      currentPage: parseInt(page),
      totalPages:
        Math.ceil(totalCount / parseInt(limit)) || (totalCount === 0 ? 0 : 1),
      limit: parseInt(limit),
      summary,
    });
  } catch (error) {
    console.error("Error fetching brands:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

// Get single brand by ID
const getCustomerBrandById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid brand ID format",
      });
    }

    const brand = await Brand.findById(id)
      .populate("categoryId", "name image")
      .populate("categoryIds", "name image");

    if (!brand) {
      return res.status(404).json({
        success: false,
        message: "Brand not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Brand fetched successfully",
      brand,
      data: brand,
    });
  } catch (error) {
    console.error("Error fetching brand by ID:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

// Update brand by ID
const updateCustomerBrand = async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;
    const image = req.files?.image ? req.files.image[0].path : null;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid brand ID format",
      });
    }

    const brand = await Brand.findById(id);

    if (!brand) {
      return res.status(404).json({
        success: false,
        message: "Brand not found",
      });
    }

    // Update categories if provided or explicitly cleared
    const hasCategoryPayload =
      req.body.categoryIds !== undefined ||
      req.body["categoryIds[]"] !== undefined ||
      req.body.categoryId !== undefined ||
      req.body.categoryName !== undefined ||
      req.body.clearCategories === "true" ||
      req.body.clearCategories === true;

    const rawCategoryIds = extractCategoryIds(req.body);
    const validObjectIds = rawCategoryIds.filter((cid) =>
      mongoose.isValidObjectId(cid)
    );

    if (validObjectIds.length > 0) {
      const categoriesFound = await Category.find({ _id: { $in: validObjectIds } });
      if (categoriesFound.length > 0) {
        brand.categories = categoriesFound.map((cat) => ({
          categoryId: cat._id,
          categoryName: cat.name,
        }));
        brand.categoryIds = categoriesFound.map((cat) => cat._id);
        brand.categoryId = categoriesFound[0]._id;
        brand.categoryName = categoriesFound.map((c) => c.name).join(", ");
      }
    } else if (hasCategoryPayload) {
      brand.categories = [];
      brand.categoryIds = [];
      brand.categoryId = null;
      brand.categoryName = "";
    }

    if (name && name.trim()) {
      const cleanName = name.trim();
      const escBrandName = cleanName.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
      const currentCatIds =
        brand.categoryIds && brand.categoryIds.length > 0
          ? brand.categoryIds
          : [brand.categoryId].filter(Boolean);

      const dupFilter = {
        _id: { $ne: brand._id },
        name: { $regex: new RegExp(`^${escBrandName}$`, "i") },
      };

      if (currentCatIds.length > 0) {
        dupFilter.$or = [
          { categoryIds: { $in: currentCatIds } },
          { categoryId: { $in: currentCatIds } },
          { "categories.categoryId": { $in: currentCatIds } },
        ];
      } else {
        dupFilter.$or = [
          { categoryIds: { $size: 0 } },
          { categoryIds: { $exists: false } },
        ];
        dupFilter.categoryId = null;
      }

      const existing = await Brand.findOne(dupFilter);

      if (existing) {
        return res.status(400).json({
          success: false,
          message: currentCatIds.length > 0
            ? `Brand '${cleanName}' already exists under one of the selected categories`
            : `Standalone brand '${cleanName}' already exists`,
        });
      }
      brand.name = cleanName;
    }

    if (image) {
      if (brand.image && brand.image.includes("/upload/")) {
        try {
          const publicId = brand.image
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
      brand.image = image;
    }

    await brand.save();

    res.status(200).json({
      success: true,
      message: "Brand updated successfully!",
      brand,
      data: brand,
    });
  } catch (error) {
    console.error("Error updating brand:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

// Delete brand by ID (RESTRICTED: cannot be deleted if any items/services are associated with it)
const deleteCustomerBrand = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid brand ID format",
      });
    }

    const brand = await Brand.findById(id);

    if (!brand) {
      return res.status(404).json({
        success: false,
        message: "Brand not found",
      });
    }

    // STRICT CHECK: Count any items/services/products associated with this brand
    const linkedProductsCount = await Product.countDocuments({
      $or: [
        { brandId: brand._id },
        { brand: { $regex: new RegExp(`^${brand.name.trim()}$`, "i") } },
      ],
    });

    if (linkedProductsCount > 0) {
      return res.status(400).json({
        success: false,
        hasLinkedProducts: true,
        linkedProductsCount,
        message: `Cannot delete brand '${brand.name}' because ${linkedProductsCount} item(s)/service(s) are currently associated with it. Please reassign or remove these items first.`,
      });
    }

    if (brand.image && brand.image.includes("/upload/")) {
      try {
        const publicId = brand.image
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

    await Brand.findByIdAndDelete(id);

    res.status(200).json({
      success: true,
      message: "Brand deleted successfully!",
    });
  } catch (error) {
    console.error("Error deleting brand:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

// Get brands belonging to a specific category (supports single & multiple categories)
const getBrandsByCategoryId = async (req, res) => {
  try {
    const { categoryId } = req.params;

    let filter = {};
    if (mongoose.isValidObjectId(categoryId)) {
      const catObjId = new mongoose.Types.ObjectId(categoryId);
      filter = {
        $or: [
          { categoryId: catObjId },
          { categoryIds: catObjId },
          { "categories.categoryId": catObjId },
        ],
      };
    } else {
      const reg = new RegExp(`^${categoryId}$`, "i");
      filter = {
        $or: [
          { categoryName: reg },
          { "categories.categoryName": reg },
        ],
      };
    }

    const brands = await Brand.find(filter).sort({ name: 1 });

    res.status(200).json({
      success: true,
      brands,
      data: brands,
      count: brands.length,
    });
  } catch (error) {
    console.error("Error fetching brands by category:", error.message);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

module.exports = {
  createCustomerBrand,
  getCustomerBrands,
  getCustomerBrandById,
  updateCustomerBrand,
  deleteCustomerBrand,
  getBrandsByCategoryId,
};
