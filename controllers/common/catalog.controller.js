const mongoose = require("mongoose");
const Category = require("../../models/customerCategoryModel");
const SubCategory = require("../../models/customerSubCategoryModel");
const Brand = require("../../models/customerBrandModel");
const Product = require("../../models/productModel");
const Banner = require("../../models/bannerModel");
const User = require("../../models/userModel");
const { resolveProductPrice, formatIndianCurrency } = require("../../utils/productPricingHelper");

/**
 * Helper to resolve customer type for pricing
 */
const resolveCustomerType = async (userId, explicitType) => {
  if (explicitType && ["wholesaler", "retailer"].includes(explicitType.toLowerCase())) {
    return explicitType.toLowerCase();
  }
  if (userId) {
    let user = null;
    if (mongoose.isValidObjectId(userId)) {
      user = await User.findById(userId).select("customerType");
    }
    if (!user) {
      user = await User.findOne({ userId }).select("customerType");
    }
    if (user && user.customerType) {
      return user.customerType.toLowerCase();
    }
  }
  return "retailer";
};

/**
 * GET /api/public/catalog
 * Complete Public Catalog API
 * Returns nested category tree (with subcategories & brands), flat lists, and summary metrics.
 */
const getPublicCatalog = async (req, res) => {
  try {
    const {
      treeOnly = "false",
      flatOnly = "false",
      includeProducts = "false",
      productsLimit = 6,
      categoryId,
      brandId,
      search = "",
      userId,
      customerType,
    } = req.query;

    const isTreeOnly = treeOnly === "true";
    const isFlatOnly = flatOnly === "true";
    const shouldIncludeProducts = includeProducts === "true";
    const pLimit = Math.max(1, Math.min(20, parseInt(productsLimit, 10) || 6));
    const cleanSearch = (search || "").trim();

    // 1. Parallel Aggregations: Product Counts & Catalogs Data
    const [
      categoryFacet,
      subCategoryFacet,
      brandFacet,
      rawCategories,
      rawSubCategories,
      rawBrands,
      banners,
      totalActiveProducts,
    ] = await Promise.all([
      // Count products per Category
      Product.aggregate([
        { $match: { isVisible: { $ne: false } } },
        {
          $facet: {
            byId: [
              { $match: { categoryId: { $ne: null } } },
              { $group: { _id: "$categoryId", count: { $sum: 1 } } },
            ],
            byName: [
              { $match: { category: { $ne: null } } },
              { $group: { _id: { $toLower: "$category" }, count: { $sum: 1 } } },
            ],
          },
        },
      ]),
      // Count products per Subcategory
      Product.aggregate([
        { $match: { isVisible: { $ne: false } } },
        {
          $facet: {
            byId: [
              { $match: { subCategoryId: { $ne: null } } },
              { $group: { _id: "$subCategoryId", count: { $sum: 1 } } },
            ],
            byName: [
              { $match: { subCategory: { $ne: null } } },
              { $group: { _id: { $toLower: "$subCategory" }, count: { $sum: 1 } } },
            ],
          },
        },
      ]),
      // Count products per Brand
      Product.aggregate([
        { $match: { isVisible: { $ne: false } } },
        {
          $facet: {
            byId: [
              { $match: { brandId: { $ne: null } } },
              { $group: { _id: "$brandId", count: { $sum: 1 } } },
            ],
            byName: [
              { $match: { brand: { $ne: null } } },
              { $group: { _id: { $toLower: "$brand" }, count: { $sum: 1 } } },
            ],
          },
        },
      ]),
      // Fetch Categories
      Category.find().sort({ name: 1 }).lean(),
      // Fetch Subcategories
      SubCategory.find().sort({ name: 1 }).lean(),
      // Fetch Brands
      Brand.find().sort({ name: 1 }).lean(),
      // Fetch active Banners
      Banner.find().sort({ createdAt: -1 }).limit(10).lean(),
      // Total visible products count
      Product.countDocuments({ isVisible: { $ne: false } }),
    ]);

    // 2. Build Count Lookup Maps
    const catCountMap = new Map();
    (categoryFacet[0]?.byId || []).forEach((item) => {
      if (item._id) catCountMap.set(item._id.toString(), item.count);
    });
    (categoryFacet[0]?.byName || []).forEach((item) => {
      if (item._id) {
        const existing = catCountMap.get(item._id) || 0;
        catCountMap.set(item._id, Math.max(existing, item.count));
      }
    });

    const subCatCountMap = new Map();
    (subCategoryFacet[0]?.byId || []).forEach((item) => {
      if (item._id) subCatCountMap.set(item._id.toString(), item.count);
    });
    (subCategoryFacet[0]?.byName || []).forEach((item) => {
      if (item._id) {
        const existing = subCatCountMap.get(item._id) || 0;
        subCatCountMap.set(item._id, Math.max(existing, item.count));
      }
    });

    const brandCountMap = new Map();
    (brandFacet[0]?.byId || []).forEach((item) => {
      if (item._id) brandCountMap.set(item._id.toString(), item.count);
    });
    (brandFacet[0]?.byName || []).forEach((item) => {
      if (item._id) {
        const existing = brandCountMap.get(item._id) || 0;
        brandCountMap.set(item._id, Math.max(existing, item.count));
      }
    });

    // 3. Optional Products by Category (if requested)
    let productsByCategoryMap = new Map();
    if (shouldIncludeProducts) {
      const resolvedType = await resolveCustomerType(userId, customerType);
      const sampleProducts = await Product.find({ isVisible: { $ne: false } })
        .sort({ createdAt: -1 })
        .select(
          "_id name price tax discount category categoryId brand brandId subCategory subCategoryId image totalAmountWithTax totalAmountWithOutTax wholesalerTaxInvoicePrice wholesalerDeliveryNotePrice retailerTaxInvoicePrice retailerDeliveryNotePrice"
        )
        .lean();

      sampleProducts.forEach((prod) => {
        const catKey = prod.categoryId ? prod.categoryId.toString() : (prod.category || "").toLowerCase();
        if (!productsByCategoryMap.has(catKey)) {
          productsByCategoryMap.set(catKey, []);
        }
        const list = productsByCategoryMap.get(catKey);
        if (list.length < pLimit) {
          const resolved = resolveProductPrice(prod, resolvedType, "withTax");
          const formattedPrice = formatIndianCurrency(resolved.price);
          const formattedTotal = formatIndianCurrency(resolved.totalAmountWithTax);
          list.push({
            _id: prod._id,
            name: prod.name,
            brand: prod.brand,
            brandId: prod.brandId,
            subCategory: prod.subCategory,
            subCategoryId: prod.subCategoryId,
            price: resolved.price,
            discount: resolved.discount,
            totalAmountWithTax: resolved.totalAmountWithTax,
            formattedPrice,
            formattedDiscountedPrice: formattedTotal,
            formattedTotalAmountWithTax: formattedTotal,
            displayPrice: formattedPrice,
            priceString: formattedPrice,
            image: prod.image || [],
          });
        }
      });
    }

    // 4. Filter data by query params if specified
    let filteredCategories = rawCategories;
    let filteredSubCategories = rawSubCategories;
    let filteredBrands = rawBrands;

    if (cleanSearch) {
      const searchRegex = new RegExp(cleanSearch, "i");
      filteredCategories = filteredCategories.filter((c) => searchRegex.test(c.name));
      filteredSubCategories = filteredSubCategories.filter(
        (s) => searchRegex.test(s.name) || searchRegex.test(s.categoryName)
      );
      filteredBrands = filteredBrands.filter(
        (b) => searchRegex.test(b.name) || searchRegex.test(b.categoryName)
      );
    }

    if (categoryId) {
      const targetCatId = categoryId.toString();
      filteredCategories = filteredCategories.filter(
        (c) => c._id.toString() === targetCatId || c.name.toLowerCase() === targetCatId.toLowerCase()
      );
      filteredSubCategories = filteredSubCategories.filter(
        (s) =>
          (s.categoryId && s.categoryId.toString() === targetCatId) ||
          (s.categoryName && s.categoryName.toLowerCase() === targetCatId.toLowerCase())
      );
      filteredBrands = filteredBrands.filter((b) => {
        const ids = (b.categoryIds || []).map((id) => id.toString());
        if (b.categoryId) ids.push(b.categoryId.toString());
        return (
          ids.includes(targetCatId) ||
          (b.categoryName && b.categoryName.toLowerCase().includes(targetCatId.toLowerCase()))
        );
      });
    }

    if (brandId) {
      const targetBrandId = brandId.toString();
      filteredBrands = filteredBrands.filter(
        (b) => b._id.toString() === targetBrandId || b.name.toLowerCase() === targetBrandId.toLowerCase()
      );
    }

    // 5. Enrich Flat Items with Product Counts
    const enrichedCategories = filteredCategories.map((c) => ({
      _id: c._id,
      name: c.name,
      image: c.image || null,
      productCount: catCountMap.get(c._id.toString()) || catCountMap.get(c.name.toLowerCase()) || 0,
      createdAt: c.createdAt,
    }));

    const enrichedSubCategories = filteredSubCategories.map((s) => ({
      _id: s._id,
      name: s.name,
      categoryId: s.categoryId,
      categoryName: s.categoryName,
      image: s.image || null,
      productCount: subCatCountMap.get(s._id.toString()) || subCatCountMap.get(s.name.toLowerCase()) || 0,
      createdAt: s.createdAt,
    }));

    const enrichedBrands = filteredBrands.map((b) => ({
      _id: b._id,
      name: b.name,
      categoryId: b.categoryId,
      categoryName: b.categoryName,
      categoryIds: b.categoryIds || [],
      categories: b.categories || [],
      image: b.image || null,
      productCount: brandCountMap.get(b._id.toString()) || brandCountMap.get(b.name.toLowerCase()) || 0,
      createdAt: b.createdAt,
    }));

    // 6. Build Hierarchical Catalog Tree
    const tree = enrichedCategories.map((cat) => {
      const catIdStr = cat._id.toString();
      const catNameLower = (cat.name || "").toLowerCase();

      // Subcategories belonging to this category
      const subcategories = enrichedSubCategories.filter(
        (s) =>
          (s.categoryId && s.categoryId.toString() === catIdStr) ||
          (s.categoryName && s.categoryName.toLowerCase() === catNameLower)
      );

      // Brands operating in this category
      const brands = enrichedBrands.filter((b) => {
        const ids = (b.categoryIds || []).map((id) => id.toString());
        if (b.categoryId) ids.push(b.categoryId.toString());
        if (ids.includes(catIdStr)) return true;
        if (b.categories && Array.isArray(b.categories)) {
          if (b.categories.some((c) => c.categoryId && c.categoryId.toString() === catIdStr)) {
            return true;
          }
        }
        return false;
      });

      const node = {
        _id: cat._id,
        name: cat.name,
        image: cat.image,
        productCount: cat.productCount,
        subcategories,
        brands,
      };

      if (shouldIncludeProducts) {
        node.featuredProducts = productsByCategoryMap.get(catIdStr) || productsByCategoryMap.get(catNameLower) || [];
      }

      return node;
    });

    // 7. Assemble Stats
    const stats = {
      totalCategories: rawCategories.length,
      totalSubcategories: rawSubCategories.length,
      totalBrands: rawBrands.length,
      totalProducts: totalActiveProducts,
    };

    // 8. Return tailored response based on mode
    if (isTreeOnly) {
      return res.status(200).json({
        success: true,
        message: "Catalog tree fetched successfully",
        count: tree.length,
        tree,
        data: tree,
        stats,
      });
    }

    if (isFlatOnly) {
      return res.status(200).json({
        success: true,
        message: "Catalog flat data fetched successfully",
        categories: enrichedCategories,
        subcategories: enrichedSubCategories,
        brands: enrichedBrands,
        banners,
        stats,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Public catalog fetched successfully",
      tree,
      categories: enrichedCategories,
      subcategories: enrichedSubCategories,
      brands: enrichedBrands,
      banners,
      stats,
    });
  } catch (error) {
    console.error("Error fetching public catalog:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error fetching catalog",
      error: error.message,
    });
  }
};

/**
 * GET /api/public/catalog/tree
 * Lightweight endpoint returning strictly the category -> subcategories + brands tree.
 */
const getPublicCatalogTree = async (req, res) => {
  req.query.treeOnly = "true";
  return getPublicCatalog(req, res);
};

/**
 * GET /api/public/catalog/categories
 * Public endpoint to get paginated categories with search and product counts
 */
const getPublicCategories = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      search = "",
      sortBy = "name",
      sortOrder = 1,
      brandId,
      brand,
    } = req.query;
    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
    const parsedOrder = parseInt(sortOrder, 10) === -1 ? -1 : 1;

    const matchConditions = {};
    if (search && search.trim()) {
      matchConditions.name = { $regex: search.trim(), $options: "i" };
    }

    // Optional Brand filter: return only categories linked to or containing products of this brand
    const targetBrand = (brandId || brand || "").toString().trim();
    if (targetBrand && targetBrand !== "all") {
      let catIds = [];
      let foundBrand = null;
      if (mongoose.isValidObjectId(targetBrand)) {
        foundBrand = await Brand.findById(targetBrand).lean();
      }
      if (!foundBrand) {
        foundBrand = await Brand.findOne({ name: new RegExp(`^${targetBrand}$`, "i") }).lean();
      }
      if (foundBrand) {
        if (Array.isArray(foundBrand.categoryIds) && foundBrand.categoryIds.length > 0) {
          catIds = catIds.concat(foundBrand.categoryIds);
        }
        if (foundBrand.categoryId) {
          catIds.push(foundBrand.categoryId);
        }
      }
      // Also discover categories from products with this brand
      const productCatIds = await Product.distinct("categoryId", {
        isVisible: { $ne: false },
        $or: [
          mongoose.isValidObjectId(targetBrand) ? { brandId: new mongoose.Types.ObjectId(targetBrand) } : null,
          { brand: new RegExp(`^${targetBrand}$`, "i") },
        ].filter(Boolean),
      });
      catIds = Array.from(
        new Set([...catIds.map((id) => id.toString()), ...productCatIds.filter(Boolean).map((id) => id.toString())])
      )
        .filter((id) => mongoose.isValidObjectId(id))
        .map((id) => new mongoose.Types.ObjectId(id));

      matchConditions._id = { $in: catIds };
    }

    const prodCountMatch = { isVisible: { $ne: false } };
    if (targetBrand && targetBrand !== "all") {
      if (mongoose.isValidObjectId(targetBrand)) {
        prodCountMatch.$or = [
          { brandId: new mongoose.Types.ObjectId(targetBrand) },
          { brand: targetBrand },
        ];
      } else {
        prodCountMatch.brand = new RegExp(`^${targetBrand}$`, "i");
      }
    }

    const [categories, totalCategories, categoryProductCounts, categorySubCountData] = await Promise.all([
      Category.find(matchConditions)
        .sort({ [sortBy]: parsedOrder })
        .skip((currentPage - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      Category.countDocuments(matchConditions),
      Product.aggregate([
        { $match: prodCountMatch },
        {
          $facet: {
            byId: [
              { $match: { categoryId: { $ne: null } } },
              { $group: { _id: "$categoryId", count: { $sum: 1 } } },
            ],
            byName: [
              { $match: { category: { $ne: null } } },
              { $group: { _id: { $toLower: "$category" }, count: { $sum: 1 } } },
            ],
          },
        },
      ]),
      SubCategory.aggregate([
        {
          $facet: {
            byId: [
              { $match: { categoryId: { $ne: null } } },
              { $group: { _id: "$categoryId", count: { $sum: 1 } } },
            ],
            byName: [
              { $match: { categoryName: { $ne: null } } },
              { $group: { _id: { $toLower: "$categoryName" }, count: { $sum: 1 } } },
            ],
          },
        },
      ]),
    ]);

    const catCountMap = new Map();
    (categoryProductCounts[0]?.byId || []).forEach((item) => {
      if (item._id) catCountMap.set(item._id.toString(), item.count);
    });
    (categoryProductCounts[0]?.byName || []).forEach((item) => {
      if (item._id) {
        const existing = catCountMap.get(item._id) || 0;
        catCountMap.set(item._id, Math.max(existing, item.count));
      }
    });

    const subCatCountPerCategoryMap = new Map();
    (categorySubCountData[0]?.byId || []).forEach((item) => {
      if (item._id) subCatCountPerCategoryMap.set(item._id.toString(), item.count);
    });
    (categorySubCountData[0]?.byName || []).forEach((item) => {
      if (item._id) {
        const existing = subCatCountPerCategoryMap.get(item._id) || 0;
        subCatCountPerCategoryMap.set(item._id, Math.max(existing, item.count));
      }
    });

    const enriched = categories.map((c) => ({
      _id: c._id,
      name: c.name,
      image: c.image || null,
      productCount: catCountMap.get(c._id.toString()) || catCountMap.get(c.name.toLowerCase()) || 0,
      subcategoryCount: subCatCountPerCategoryMap.get(c._id.toString()) || subCatCountPerCategoryMap.get(c.name.toLowerCase()) || 0,
      subcategoriesCount: subCatCountPerCategoryMap.get(c._id.toString()) || subCatCountPerCategoryMap.get(c.name.toLowerCase()) || 0,
      createdAt: c.createdAt,
    }));

    return res.status(200).json({
      success: true,
      message: "Categories fetched successfully",
      data: enriched,
      categories: enriched,
      total: totalCategories,
      currentPage,
      totalPages: Math.ceil(totalCategories / pageSize) || (totalCategories === 0 ? 0 : 1),
      limit: pageSize,
    });
  } catch (error) {
    console.error("Error fetching public categories:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error fetching categories",
      error: error.message,
    });
  }
};

/**
 * GET /api/public/catalog/category/:id
 * Public endpoint to get single category details with its subcategories and brands
 */
const getPublicCategoryById = async (req, res) => {
  try {
    const { id } = req.params;
    let category = null;

    if (mongoose.isValidObjectId(id)) {
      category = await Category.findById(id).lean();
    } else {
      category = await Category.findOne({ name: { $regex: new RegExp(`^${id}$`, "i") } }).lean();
    }

    if (!category) {
      return res.status(404).json({ success: false, message: "Category not found" });
    }

    const catIdStr = category._id.toString();
    const catNameLower = category.name.toLowerCase();

    const [subcategories, brands, productCount] = await Promise.all([
      SubCategory.find({
        $or: [{ categoryId: category._id }, { categoryName: { $regex: new RegExp(`^${category.name}$`, "i") } }],
      })
        .sort({ name: 1 })
        .lean(),
      Brand.find({
        $or: [
          { categoryId: category._id },
          { categoryIds: category._id },
          { "categories.categoryId": category._id },
          { categoryName: { $regex: new RegExp(`^${category.name}$`, "i") } },
        ],
      })
        .sort({ name: 1 })
        .lean(),
      Product.countDocuments({
        isVisible: { $ne: false },
        $or: [{ categoryId: category._id }, { category: catNameLower }],
      }),
    ]);

    return res.status(200).json({
      success: true,
      message: "Category details fetched successfully",
      data: {
        _id: category._id,
        name: category.name,
        image: category.image || null,
        productCount,
        subcategories,
        brands,
        createdAt: category.createdAt,
      },
    });
  } catch (error) {
    console.error("Error fetching category details:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error fetching category details",
      error: error.message,
    });
  }
};

/**
 * GET /api/public/catalog/subcategories
 * Public endpoint to list subcategories with optional category filter
 */
const getPublicSubCategories = async (req, res) => {
  try {
    const { categoryId, categoryName, brandId, brand, search = "", page = 1, limit = 50 } = req.query;
    const filter = {};

    if (categoryId && mongoose.isValidObjectId(categoryId)) {
      filter.categoryId = new mongoose.Types.ObjectId(categoryId);
    } else if (categoryName && categoryName.trim()) {
      filter.categoryName = { $regex: new RegExp(`^${categoryName.trim()}$`, "i") };
    }

    if (search && search.trim()) {
      filter.$or = [
        { name: { $regex: search.trim(), $options: "i" } },
        { categoryName: { $regex: search.trim(), $options: "i" } },
      ];
    }

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));

    // Optional brand scoping on product counts
    const prodCountMatch = { isVisible: { $ne: false } };
    const targetBrand = (brandId || brand || "").toString().trim();
    if (targetBrand && targetBrand !== "all") {
      if (mongoose.isValidObjectId(targetBrand)) {
        prodCountMatch.$or = [
          { brandId: new mongoose.Types.ObjectId(targetBrand) },
          { brand: targetBrand },
        ];
      } else {
        prodCountMatch.brand = new RegExp(`^${targetBrand}$`, "i");
      }
    }

    const [subcategories, total, subCategoryProductCounts] = await Promise.all([
      SubCategory.find(filter)
        .sort({ name: 1 })
        .skip((currentPage - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      SubCategory.countDocuments(filter),
      Product.aggregate([
        { $match: prodCountMatch },
        {
          $facet: {
            byId: [
              { $match: { subCategoryId: { $ne: null } } },
              { $group: { _id: "$subCategoryId", count: { $sum: 1 } } },
            ],
            byName: [
              { $match: { subCategory: { $ne: null } } },
              { $group: { _id: { $toLower: "$subCategory" }, count: { $sum: 1 } } },
            ],
          },
        },
      ]),
    ]);

    const subCatCountMap = new Map();
    (subCategoryProductCounts[0]?.byId || []).forEach((item) => {
      if (item._id) subCatCountMap.set(item._id.toString(), item.count);
    });
    (subCategoryProductCounts[0]?.byName || []).forEach((item) => {
      if (item._id) {
        const existing = subCatCountMap.get(item._id) || 0;
        subCatCountMap.set(item._id, Math.max(existing, item.count));
      }
    });

    const enrichedSubcategories = subcategories.map((s) => ({
      ...s,
      productCount: subCatCountMap.get(s._id.toString()) || subCatCountMap.get(s.name.toLowerCase()) || 0,
    }));

    return res.status(200).json({
      success: true,
      message: "Subcategories fetched successfully",
      data: enrichedSubcategories,
      subcategories: enrichedSubcategories,
      count: enrichedSubcategories.length,
      total,
      currentPage,
      totalPages: Math.ceil(total / pageSize) || (total === 0 ? 0 : 1),
    });
  } catch (error) {
    console.error("Error fetching public subcategories:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error fetching subcategories",
      error: error.message,
    });
  }
};

/**
 * GET /api/public/catalog/brands
 * Public endpoint to list brands with optional category filter
 */
const getPublicBrands = async (req, res) => {
  try {
    const { categoryId, categoryName, search = "", page = 1, limit = 50 } = req.query;
    const filter = {};

    if (categoryId && mongoose.isValidObjectId(categoryId)) {
      const catObjId = new mongoose.Types.ObjectId(categoryId);
      filter.$or = [
        { categoryId: catObjId },
        { categoryIds: catObjId },
        { "categories.categoryId": catObjId },
      ];
    } else if (categoryName && categoryName.trim()) {
      const reg = new RegExp(`^${categoryName.trim()}$`, "i");
      filter.$or = [{ categoryName: reg }, { "categories.categoryName": reg }];
    }

    if (search && search.trim()) {
      filter.name = { $regex: search.trim(), $options: "i" };
    }

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));

    const [brands, total] = await Promise.all([
      Brand.find(filter)
        .sort({ name: 1 })
        .skip((currentPage - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      Brand.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: "Brands fetched successfully",
      data: brands,
      brands,
      count: brands.length,
      total,
      currentPage,
      totalPages: Math.ceil(total / pageSize) || (total === 0 ? 0 : 1),
    });
  } catch (error) {
    console.error("Error fetching public brands:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error fetching brands",
      error: error.message,
    });
  }
};

/**
 * GET /api/public/catalog/products
 * Public products browsing catalog with multi-tier pricing resolution
 */
const getPublicProducts = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 12,
      search,
      brand,
      brandId,
      category,
      categoryId,
      subCategory,
      subCategoryId,
      model,
      minPrice,
      maxPrice,
      sort,
      userId,
      customerType,
    } = req.query;

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, Math.min(50, parseInt(limit, 10) || 12));

    const matchConditions = [{ isVisible: { $ne: false } }];

    // Brand filter
    const targetBrand = (brandId || brand || "").trim();
    if (targetBrand && targetBrand !== "all" && targetBrand !== "null") {
      if (mongoose.isValidObjectId(targetBrand)) {
        matchConditions.push({
          $or: [
            { brandId: new mongoose.Types.ObjectId(targetBrand) },
            { brand: targetBrand },
          ],
        });
      } else {
        matchConditions.push({ brand: { $regex: new RegExp(`^${targetBrand}$`, "i") } });
      }
    }

    // Category filter
    const targetCategory = (categoryId || category || "").trim();
    if (targetCategory && targetCategory !== "all" && targetCategory !== "null") {
      if (mongoose.isValidObjectId(targetCategory)) {
        matchConditions.push({
          $or: [
            { categoryId: new mongoose.Types.ObjectId(targetCategory) },
            { category: targetCategory },
          ],
        });
      } else {
        matchConditions.push({ category: { $regex: new RegExp(`^${targetCategory}$`, "i") } });
      }
    }

    // Subcategory filter
    const targetSubCategory = (subCategoryId || subCategory || "").trim();
    if (targetSubCategory && targetSubCategory !== "all" && targetSubCategory !== "null") {
      if (mongoose.isValidObjectId(targetSubCategory)) {
        matchConditions.push({
          $or: [
            { subCategoryId: new mongoose.Types.ObjectId(targetSubCategory) },
            { subCategory: targetSubCategory },
          ],
        });
      } else {
        matchConditions.push({ subCategory: { $regex: new RegExp(`^${targetSubCategory}$`, "i") } });
      }
    }

    // Model filter
    if (model && model.trim()) {
      matchConditions.push({ model: { $regex: model.trim(), $options: "i" } });
    }

    // Keyword Search
    const cleanSearch = (search || "").trim();
    if (cleanSearch) {
      matchConditions.push({
        $or: [
          { name: { $regex: cleanSearch, $options: "i" } },
          { category: { $regex: cleanSearch, $options: "i" } },
          { brand: { $regex: cleanSearch, $options: "i" } },
          { subCategory: { $regex: cleanSearch, $options: "i" } },
          { model: { $regex: cleanSearch, $options: "i" } },
          { description: { $regex: cleanSearch, $options: "i" } },
        ],
      });
    }

    // Price range
    if (minPrice !== undefined && minPrice !== "" && !isNaN(minPrice)) {
      matchConditions.push({ price: { $gte: parseFloat(minPrice) } });
    }
    if (maxPrice !== undefined && maxPrice !== "" && !isNaN(maxPrice)) {
      matchConditions.push({ price: { $lte: parseFloat(maxPrice) } });
    }

    const finalMatch = matchConditions.length === 1 ? matchConditions[0] : { $and: matchConditions };

    // Sorting
    const sortStage = {};
    if (sort === "lowprice") sortStage.price = 1;
    else if (sort === "highprice") sortStage.price = -1;
    else if (sort === "newest") sortStage.createdAt = -1;
    else sortStage.createdAt = -1;

    const [products, totalProducts, resolvedType] = await Promise.all([
      Product.find(finalMatch)
        .sort(sortStage)
        .skip((currentPage - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      Product.countDocuments(finalMatch),
      resolveCustomerType(userId, customerType),
    ]);

    const mappedProducts = products.map((p) => {
      const resolved = resolveProductPrice(p, resolvedType, "withTax");
      const formattedPrice = formatIndianCurrency(resolved.price);
      const formattedTotalAmountWithTax = formatIndianCurrency(resolved.totalAmountWithTax);
      const formattedTotalAmountWithOutTax = formatIndianCurrency(resolved.totalAmountWithOutTax);
      return {
        _id: p._id,
        name: p.name,
        brand: p.brand,
        brandId: p.brandId,
        category: p.category,
        categoryId: p.categoryId,
        subCategory: p.subCategory,
        subCategoryId: p.subCategoryId,
        model: p.model,
        hsnCode: p.hsnCode,
        unitPerBox: p.unitPerBox,
        image: p.image || [],
        price: resolved.price,
        discount: resolved.discount,
        totalAmountWithTax: resolved.totalAmountWithTax,
        totalAmountWithOutTax: resolved.totalAmountWithOutTax,
        discountedPrice: resolved.totalAmountWithTax,
        formattedPrice,
        formattedDiscountedPrice: formattedTotalAmountWithTax,
        formattedTotalAmountWithTax,
        formattedTotalAmountWithOutTax,
        displayPrice: formattedPrice,
        priceString: formattedPrice,
        pricing: resolved.pricing,
      };
    });

    const totalPages = Math.ceil(totalProducts / pageSize) || (totalProducts === 0 ? 0 : 1);

    return res.status(200).json({
      success: true,
      message: "Products fetched successfully",
      data: mappedProducts,
      products: mappedProducts,
      currentPage,
      totalProducts,
      totalPages,
      hasNextPage: currentPage < totalPages,
      hasPrevPage: currentPage > 1,
      limit: pageSize,
      customerTier: resolvedType,
    });
  } catch (error) {
    console.error("Error fetching public products:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error fetching products",
      error: error.message,
    });
  }
};

module.exports = {
  getPublicCatalog,
  getPublicCatalogTree,
  getPublicCategories,
  getPublicCategoryById,
  getPublicSubCategories,
  getPublicBrands,
  getPublicProducts,
};
