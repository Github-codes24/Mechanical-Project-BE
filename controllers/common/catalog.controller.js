const mongoose = require("mongoose");
const Category = require("../../models/customerCategoryModel");
const SubCategory = require("../../models/customerSubCategoryModel");
const Brand = require("../../models/customerBrandModel");
const Product = require("../../models/productModel");
const Banner = require("../../models/bannerModel");
const User = require("../../models/userModel");
const { resolveProductPrice, formatIndianCurrency, buildUserProductPriceFields } = require("../../utils/productPricingHelper");

const escapeRegex = (val = "") => String(val).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildEmptyFieldFilter = (idField, nameField) => ({
  $and: [
    { [idField]: null },
    { $or: [{ [nameField]: null }, { [nameField]: "" }, { [nameField]: { $exists: false } }] },
  ],
});

const resolveEntityByIdOrName = async (Model, identifier) => {
  const clean = (identifier || "").toString().trim();
  if (!clean || clean === "all" || clean === "null") return null;
  if (mongoose.isValidObjectId(clean)) {
    const byId = await Model.findById(clean).lean();
    if (byId) return byId;
  }
  return Model.findOne({ name: new RegExp(`^${escapeRegex(clean)}$`, "i") }).lean();
};

const buildBrandFilter = (targetBrand, foundBrand = null) => {
  const clean = (targetBrand || "").toString().trim();
  if (!clean || clean === "all" || clean === "null") return null;

  const orClauses = [];
  if (foundBrand) {
    orClauses.push({ brandId: foundBrand._id });
    if (foundBrand.name) {
      orClauses.push({ brand: new RegExp(`^${escapeRegex(foundBrand.name)}$`, "i") });
    }
  } else if (mongoose.isValidObjectId(clean)) {
    orClauses.push({ brandId: new mongoose.Types.ObjectId(clean) });
    orClauses.push({ brand: clean });
  } else {
    orClauses.push({ brand: new RegExp(`^${escapeRegex(clean)}$`, "i") });
  }

  return orClauses.length === 1 ? orClauses[0] : { $or: orClauses };
};

const buildCategoryFilter = (targetCategory, foundCategory = null) => {
  const clean = (targetCategory || "").toString().trim();
  if (!clean || clean === "all" || clean === "null") return null;

  const orClauses = [];
  if (foundCategory) {
    orClauses.push({ categoryId: foundCategory._id });
    if (foundCategory.name) {
      orClauses.push({ category: new RegExp(`^${escapeRegex(foundCategory.name)}$`, "i") });
    }
  } else if (mongoose.isValidObjectId(clean)) {
    orClauses.push({ categoryId: new mongoose.Types.ObjectId(clean) });
    orClauses.push({ category: clean });
  } else {
    orClauses.push({ category: new RegExp(`^${escapeRegex(clean)}$`, "i") });
  }

  return orClauses.length === 1 ? orClauses[0] : { $or: orClauses };
};

const buildSubCategoryFilter = (targetSubCategory, foundSubCategory = null) => {
  const clean = (targetSubCategory || "").toString().trim();
  if (!clean || clean === "all" || clean === "null") return null;

  const orClauses = [];
  if (foundSubCategory) {
    orClauses.push({ subCategoryId: foundSubCategory._id });
    if (foundSubCategory.name) {
      orClauses.push({ subCategory: new RegExp(`^${escapeRegex(foundSubCategory.name)}$`, "i") });
    }
  } else if (mongoose.isValidObjectId(clean)) {
    orClauses.push({ subCategoryId: new mongoose.Types.ObjectId(clean) });
    orClauses.push({ subCategory: clean });
  } else {
    orClauses.push({ subCategory: new RegExp(`^${escapeRegex(clean)}$`, "i") });
  }

  return orClauses.length === 1 ? orClauses[0] : { $or: orClauses };
};

const formatCatalogProduct = (p, resolvedType) => {
  const resolved = resolveProductPrice(p, resolvedType, "withTax");
  return {
    _id: p._id,
    name: p.name,
    brand: p.brand,
    brandId: p.brandId || null,
    category: p.category || null,
    categoryId: p.categoryId || null,
    subCategory: p.subCategory || null,
    subCategoryId: p.subCategoryId || null,
    model: p.model,
    hsnCode: p.hsnCode,
    unitPerBox: p.unitPerBox,
    stock: p.stock ?? 0,
    isTopSelling: Boolean(p.isTopSelling),
    image: p.image || [],
    ...buildUserProductPriceFields(p, resolvedType),
    pricing: resolved.pricing,
  };
};

const resolveDisplayMode = (hasChildren, hasDirectProducts, childType) => {
  if (hasChildren && hasDirectProducts) return "mixed";
  if (hasChildren) return `${childType}_only`;
  if (hasDirectProducts) return "products_only";
  return "empty";
};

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
          list.push({
            _id: prod._id,
            name: prod.name,
            brand: prod.brand,
            brandId: prod.brandId,
            subCategory: prod.subCategory,
            subCategoryId: prod.subCategoryId,
            ...buildUserProductPriceFields(prod, resolvedType),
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
 * Public endpoint to get paginated categories with search, product counts,
 * and (when filtered by brand) any direct brand products that have no category.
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
      productsLimit = 50,
      userId,
      customerType,
    } = req.query;
    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
    const directProdLimit = Math.max(1, Math.min(100, parseInt(productsLimit, 10) || 50));
    const parsedOrder = parseInt(sortOrder, 10) === -1 ? -1 : 1;
    const cleanSearch = (search || "").toString().trim();

    const matchConditions = {};
    if (cleanSearch) {
      matchConditions.name = { $regex: cleanSearch, $options: "i" };
    }

    const targetBrand = (brandId || brand || "").toString().trim();
    const hasBrandFilter = Boolean(targetBrand && targetBrand !== "all" && targetBrand !== "null");
    let foundBrand = null;
    let brandProductFilter = null;

    if (hasBrandFilter) {
      foundBrand = await resolveEntityByIdOrName(Brand, targetBrand);
      brandProductFilter = buildBrandFilter(targetBrand, foundBrand);

      let catIds = [];
      if (foundBrand) {
        if (Array.isArray(foundBrand.categoryIds) && foundBrand.categoryIds.length > 0) {
          catIds = catIds.concat(foundBrand.categoryIds);
        }
        if (foundBrand.categoryId) {
          catIds.push(foundBrand.categoryId);
        }
        if (Array.isArray(foundBrand.categories)) {
          foundBrand.categories.forEach((c) => {
            if (c?.categoryId) catIds.push(c.categoryId);
          });
        }
      }

      const [productCatIds, productCatNames] = await Promise.all([
        Product.distinct("categoryId", { isVisible: { $ne: false }, ...brandProductFilter }),
        Product.distinct("category", { isVisible: { $ne: false }, ...brandProductFilter }),
      ]);

      catIds = Array.from(
        new Set([...catIds.filter(Boolean).map((id) => id.toString()), ...productCatIds.filter(Boolean).map((id) => id.toString())])
      )
        .filter((id) => mongoose.isValidObjectId(id))
        .map((id) => new mongoose.Types.ObjectId(id));

      const cleanCatNames = productCatNames
        .filter((n) => typeof n === "string" && n.trim() !== "")
        .map((n) => new RegExp(`^${escapeRegex(n.trim())}$`, "i"));

      const brandCatOr = [];
      if (catIds.length > 0) brandCatOr.push({ _id: { $in: catIds } });
      if (cleanCatNames.length > 0) brandCatOr.push({ name: { $in: cleanCatNames } });

      if (brandCatOr.length === 0) {
        matchConditions._id = { $in: [] };
      } else if (brandCatOr.length === 1) {
        Object.assign(matchConditions, brandCatOr[0]);
      } else {
        matchConditions.$and = [...(cleanSearch ? [{ name: matchConditions.name }] : []), { $or: brandCatOr }];
        delete matchConditions.name;
      }
    }

    const prodCountMatch = {
      isVisible: { $ne: false },
      ...(brandProductFilter || {}),
    };

    // Build query for direct products (products linked to this brand WITHOUT any category)
    let directProductsPromise = Promise.resolve([]);
    let directProductCountPromise = Promise.resolve(0);
    if (hasBrandFilter && brandProductFilter) {
      const directMatchParts = [
        { isVisible: { $ne: false } },
        brandProductFilter,
        buildEmptyFieldFilter("categoryId", "category"),
      ];
      if (cleanSearch) {
        directMatchParts.push({
          $or: [
            { name: { $regex: cleanSearch, $options: "i" } },
            { model: { $regex: cleanSearch, $options: "i" } },
            { description: { $regex: cleanSearch, $options: "i" } },
          ],
        });
      }
      const directFilter = { $and: directMatchParts };
      directProductsPromise = Product.find(directFilter)
        .sort({ createdAt: -1 })
        .limit(directProdLimit)
        .lean();
      directProductCountPromise = Product.countDocuments(directFilter);
    }

    const [
      categories,
      totalCategories,
      categoryProductCounts,
      categoryDirectCounts,
      categorySubCountData,
      rawDirectProducts,
      directProductCount,
      resolvedType,
    ] = await Promise.all([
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
              { $match: { category: { $nin: [null, ""] } } },
              { $group: { _id: { $toLower: "$category" }, count: { $sum: 1 } } },
            ],
          },
        },
      ]),
      Product.aggregate([
        { $match: { ...prodCountMatch, ...buildEmptyFieldFilter("subCategoryId", "subCategory") } },
        {
          $facet: {
            byId: [
              { $match: { categoryId: { $ne: null } } },
              { $group: { _id: "$categoryId", count: { $sum: 1 } } },
            ],
            byName: [
              { $match: { category: { $nin: [null, ""] } } },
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
              { $match: { categoryName: { $nin: [null, ""] } } },
              { $group: { _id: { $toLower: "$categoryName" }, count: { $sum: 1 } } },
            ],
          },
        },
      ]),
      directProductsPromise,
      directProductCountPromise,
      resolveCustomerType(userId, customerType),
    ]);

    const buildFacetMap = (facetResult) => {
      const map = new Map();
      (facetResult?.[0]?.byId || []).forEach((item) => {
        if (item._id) map.set(item._id.toString(), item.count);
      });
      (facetResult?.[0]?.byName || []).forEach((item) => {
        if (item._id) {
          const existing = map.get(item._id) || 0;
          map.set(item._id, Math.max(existing, item.count));
        }
      });
      return map;
    };

    const catCountMap = buildFacetMap(categoryProductCounts);
    const catDirectCountMap = buildFacetMap(categoryDirectCounts);
    const subCatCountPerCategoryMap = buildFacetMap(categorySubCountData);

    const enriched = categories.map((c) => {
      const subCount =
        subCatCountPerCategoryMap.get(c._id.toString()) ||
        subCatCountPerCategoryMap.get(c.name.toLowerCase()) ||
        0;
      const directInCat =
        catDirectCountMap.get(c._id.toString()) || catDirectCountMap.get(c.name.toLowerCase()) || 0;

      return {
        _id: c._id,
        name: c.name,
        image: c.image || null,
        productCount: catCountMap.get(c._id.toString()) || catCountMap.get(c.name.toLowerCase()) || 0,
        subcategoryCount: subCount,
        subcategoriesCount: subCount,
        directProductCount: directInCat,
        hasSubCategories: subCount > 0,
        hasDirectProducts: directInCat > 0,
        displayMode: resolveDisplayMode(subCount > 0, directInCat > 0, "subcategories"),
        createdAt: c.createdAt,
      };
    });

    const directProducts = rawDirectProducts.map((p) => formatCatalogProduct(p, resolvedType));
    const hasCategories = totalCategories > 0;
    const hasDirectProducts = directProductCount > 0;

    return res.status(200).json({
      success: true,
      message: "Categories fetched successfully",
      data: enriched,
      categories: enriched,
      directProducts,
      products: directProducts,
      directProductCount,
      hasCategories,
      hasDirectProducts,
      displayMode: resolveDisplayMode(hasCategories, hasDirectProducts, "categories"),
      brand: foundBrand
        ? { _id: foundBrand._id, name: foundBrand.name, image: foundBrand.image || null }
        : null,
      customerTier: resolvedType,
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
 * Public endpoint to list subcategories with optional category & brand filter,
 * plus any direct products inside the category that have no subcategory.
 */
const getPublicSubCategories = async (req, res) => {
  try {
    const {
      categoryId,
      categoryName,
      category,
      brandId,
      brand,
      search = "",
      page = 1,
      limit = 50,
      productsLimit = 50,
      userId,
      customerType,
    } = req.query;

    const filter = {};
    const targetCategory = (categoryId || categoryName || category || "").toString().trim();
    const hasCategoryFilter = Boolean(targetCategory && targetCategory !== "all" && targetCategory !== "null");
    const foundCategory = hasCategoryFilter ? await resolveEntityByIdOrName(Category, targetCategory) : null;

    if (hasCategoryFilter) {
      if (foundCategory) {
        filter.$or = [
          { categoryId: foundCategory._id },
          { categoryName: new RegExp(`^${escapeRegex(foundCategory.name)}$`, "i") },
        ];
      } else if (mongoose.isValidObjectId(targetCategory)) {
        filter.categoryId = new mongoose.Types.ObjectId(targetCategory);
      } else {
        filter.categoryName = new RegExp(`^${escapeRegex(targetCategory)}$`, "i");
      }
    }

    const cleanSearch = (search || "").toString().trim();
    if (cleanSearch) {
      const searchOr = [
        { name: { $regex: cleanSearch, $options: "i" } },
        { categoryName: { $regex: cleanSearch, $options: "i" } },
      ];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
        delete filter.$or;
      } else {
        filter.$or = searchOr;
      }
    }

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));
    const directProdLimit = Math.max(1, Math.min(100, parseInt(productsLimit, 10) || 50));

    const targetBrand = (brandId || brand || "").toString().trim();
    const hasBrandFilter = Boolean(targetBrand && targetBrand !== "all" && targetBrand !== "null");
    const foundBrand = hasBrandFilter ? await resolveEntityByIdOrName(Brand, targetBrand) : null;
    const brandProductFilter = hasBrandFilter ? buildBrandFilter(targetBrand, foundBrand) : null;
    const categoryProductFilter = hasCategoryFilter ? buildCategoryFilter(targetCategory, foundCategory) : null;

    const prodCountMatch = {
      isVisible: { $ne: false },
      ...(brandProductFilter || {}),
    };

    // Direct products within this category (+ optional brand) that have NO subCategory
    let directProductsPromise = Promise.resolve([]);
    let directProductCountPromise = Promise.resolve(0);
    if (hasCategoryFilter && categoryProductFilter) {
      const directMatchParts = [
        { isVisible: { $ne: false } },
        categoryProductFilter,
        buildEmptyFieldFilter("subCategoryId", "subCategory"),
      ];
      if (brandProductFilter) directMatchParts.push(brandProductFilter);
      if (cleanSearch) {
        directMatchParts.push({
          $or: [
            { name: { $regex: cleanSearch, $options: "i" } },
            { model: { $regex: cleanSearch, $options: "i" } },
            { description: { $regex: cleanSearch, $options: "i" } },
          ],
        });
      }
      const directFilter = { $and: directMatchParts };
      directProductsPromise = Product.find(directFilter)
        .sort({ createdAt: -1 })
        .limit(directProdLimit)
        .lean();
      directProductCountPromise = Product.countDocuments(directFilter);
    }

    const [
      subcategories,
      total,
      subCategoryProductCounts,
      rawDirectProducts,
      directProductCount,
      resolvedType,
    ] = await Promise.all([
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
              { $match: { subCategory: { $nin: [null, ""] } } },
              { $group: { _id: { $toLower: "$subCategory" }, count: { $sum: 1 } } },
            ],
          },
        },
      ]),
      directProductsPromise,
      directProductCountPromise,
      resolveCustomerType(userId, customerType),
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

    const directProducts = rawDirectProducts.map((p) => formatCatalogProduct(p, resolvedType));
    const hasSubCategories = total > 0;
    const hasDirectProducts = directProductCount > 0;

    return res.status(200).json({
      success: true,
      message: "Subcategories fetched successfully",
      data: enrichedSubcategories,
      subcategories: enrichedSubcategories,
      directProducts,
      products: directProducts,
      directProductCount,
      hasSubCategories,
      hasDirectProducts,
      displayMode: resolveDisplayMode(hasSubCategories, hasDirectProducts, "subcategories"),
      category: foundCategory
        ? { _id: foundCategory._id, name: foundCategory.name, image: foundCategory.image || null }
        : null,
      brand: foundBrand
        ? { _id: foundBrand._id, name: foundBrand.name, image: foundBrand.image || null }
        : null,
      customerTier: resolvedType,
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
 * Public endpoint to list brands with category/direct product counts and displayMode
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
      const reg = new RegExp(`^${escapeRegex(categoryName.trim())}$`, "i");
      filter.$or = [{ categoryName: reg }, { "categories.categoryName": reg }];
    }

    if (search && search.trim()) {
      filter.name = { $regex: search.trim(), $options: "i" };
    }

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));

    const [brands, total, productStats] = await Promise.all([
      Brand.find(filter)
        .sort({ name: 1 })
        .skip((currentPage - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      Brand.countDocuments(filter),
      Product.aggregate([
        { $match: { isVisible: { $ne: false } } },
        {
          $project: {
            brandId: 1,
            brandLower: { $toLower: { $ifNull: ["$brand", ""] } },
            isDirect: {
              $and: [
                { $eq: [{ $ifNull: ["$categoryId", null] }, null] },
                { $in: [{ $ifNull: ["$category", ""] }, ["", null]] },
              ],
            },
            catKey: {
              $cond: [
                { $ne: [{ $ifNull: ["$categoryId", null] }, null] },
                { $toString: "$categoryId" },
                { $toLower: { $ifNull: ["$category", ""] } },
              ],
            },
          },
        },
        {
          $facet: {
            byId: [
              { $match: { brandId: { $ne: null } } },
              {
                $group: {
                  _id: { $toString: "$brandId" },
                  totalProducts: { $sum: 1 },
                  directProducts: { $sum: { $cond: ["$isDirect", 1, 0] } },
                  catKeys: { $addToSet: "$catKey" },
                },
              },
            ],
            byName: [
              { $match: { brandLower: { $ne: "" } } },
              {
                $group: {
                  _id: "$brandLower",
                  totalProducts: { $sum: 1 },
                  directProducts: { $sum: { $cond: ["$isDirect", 1, 0] } },
                  catKeys: { $addToSet: "$catKey" },
                },
              },
            ],
          },
        },
      ]),
    ]);

    const statsMap = new Map();
    const mergeStats = (entries = []) => {
      entries.forEach((entry) => {
        if (!entry._id) return;
        statsMap.set(entry._id, {
          totalProducts: entry.totalProducts || 0,
          directProducts: entry.directProducts || 0,
          catKeys: (entry.catKeys || []).filter((k) => k && k !== ""),
        });
      });
    };
    mergeStats(productStats[0]?.byId);
    mergeStats(productStats[0]?.byName);

    const enrichedBrands = brands.map((b) => {
      const idStats = statsMap.get(b._id.toString());
      const nameStats = statsMap.get((b.name || "").toLowerCase());
      const linkedCatCount = new Set(
        [
          ...(Array.isArray(b.categoryIds) ? b.categoryIds.map((id) => id.toString()) : []),
          b.categoryId ? b.categoryId.toString() : null,
          ...(idStats?.catKeys || []),
          ...(nameStats?.catKeys || []),
        ].filter(Boolean)
      ).size;

      const directProductCount = Math.max(
        idStats?.directProducts || 0,
        nameStats?.directProducts || 0
      );
      const productCount = Math.max(
        idStats?.totalProducts || 0,
        nameStats?.totalProducts || 0
      );
      const hasCategories = linkedCatCount > 0;
      const hasDirectProducts = directProductCount > 0;

      return {
        ...b,
        categoryCount: linkedCatCount,
        categoriesCount: linkedCatCount,
        directProductCount,
        productCount,
        hasCategories,
        hasDirectProducts,
        displayMode: resolveDisplayMode(hasCategories, hasDirectProducts, "categories"),
      };
    });

    return res.status(200).json({
      success: true,
      message: "Brands fetched successfully",
      data: enrichedBrands,
      brands: enrichedBrands,
      count: enrichedBrands.length,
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
      directOnly,
      uncategorizedOnly,
      withoutCategory,
      withoutSubCategory,
      isTopSelling,
      topSellingOnly,
    } = req.query;

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.max(1, Math.min(50, parseInt(limit, 10) || 12));

    const matchConditions = [{ isVisible: { $ne: false } }];

    const targetBrand = (brandId || brand || "").toString().trim();
    if (targetBrand && targetBrand !== "all" && targetBrand !== "null") {
      const foundBrand = await resolveEntityByIdOrName(Brand, targetBrand);
      const brandFilter = buildBrandFilter(targetBrand, foundBrand);
      if (brandFilter) matchConditions.push(brandFilter);
    }

    const targetCategory = (categoryId || category || "").toString().trim();
    if (targetCategory && targetCategory !== "all" && targetCategory !== "null") {
      const foundCat = await resolveEntityByIdOrName(Category, targetCategory);
      const catFilter = buildCategoryFilter(targetCategory, foundCat);
      if (catFilter) matchConditions.push(catFilter);
    }

    const targetSubCategory = (subCategoryId || subCategory || "").toString().trim();
    if (targetSubCategory && targetSubCategory !== "all" && targetSubCategory !== "null") {
      const foundSub = await resolveEntityByIdOrName(SubCategory, targetSubCategory);
      const subFilter = buildSubCategoryFilter(targetSubCategory, foundSub);
      if (subFilter) matchConditions.push(subFilter);
    }

    const isDirect = directOnly === "true" || directOnly === true || uncategorizedOnly === "true";
    if (withoutCategory === "true" || (isDirect && !targetCategory && !targetSubCategory)) {
      matchConditions.push(buildEmptyFieldFilter("categoryId", "category"));
    }
    if (withoutSubCategory === "true" || (isDirect && targetCategory && !targetSubCategory)) {
      matchConditions.push(buildEmptyFieldFilter("subCategoryId", "subCategory"));
    }

    if (isTopSelling === "true" || topSellingOnly === "true") {
      matchConditions.push({ isTopSelling: true });
    }

    if (model && model.trim()) {
      matchConditions.push({ model: { $regex: model.trim(), $options: "i" } });
    }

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

    if (minPrice !== undefined && minPrice !== "" && !isNaN(minPrice)) {
      matchConditions.push({ price: { $gte: parseFloat(minPrice) } });
    }
    if (maxPrice !== undefined && maxPrice !== "" && !isNaN(maxPrice)) {
      matchConditions.push({ price: { $lte: parseFloat(maxPrice) } });
    }

    const finalMatch = matchConditions.length === 1 ? matchConditions[0] : { $and: matchConditions };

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

    const mappedProducts = products.map((p) => formatCatalogProduct(p, resolvedType));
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

/**
 * GET /api/public/catalog/explore (alias: /drilldown)
 * Unified dynamic catalog drill-down endpoint:
 * - No params -> returns Brands
 * - brandId / brand -> returns Categories + Direct brand products (displayMode: categories_only | products_only | mixed | empty)
 * - categoryId / category -> returns SubCategories + Direct category products (displayMode: subcategories_only | products_only | mixed | empty)
 * - subCategoryId / subCategory -> returns Products
 */
const explorePublicCatalog = async (req, res) => {
  try {
    const { brandId, brand, categoryId, category, categoryName, subCategoryId, subCategory } = req.query;

    const hasSub = Boolean((subCategoryId || subCategory || "").toString().trim());
    const hasCat = Boolean((categoryId || category || categoryName || "").toString().trim());
    const hasBrand = Boolean((brandId || brand || "").toString().trim());

    if (hasSub) {
      return getPublicProducts(req, res);
    }
    if (hasCat) {
      return getPublicSubCategories(req, res);
    }
    if (hasBrand) {
      return getPublicCategories(req, res);
    }
    return getPublicBrands(req, res);
  } catch (error) {
    console.error("Error in catalog explore:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error exploring catalog",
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
  explorePublicCatalog,
};
