const express = require("express");
const {
  getPublicCatalog,
  getPublicCatalogTree,
  getPublicCategories,
  getPublicCategoryById,
  getPublicSubCategories,
  getPublicBrands,
  getPublicProducts,
  explorePublicCatalog,
} = require("../../controllers/common/catalog.controller");

const publicCatalogRouter = express.Router();

// 1. Comprehensive Catalog (Tree + Flat Lists + Stats + Banners)
publicCatalogRouter.get("/", getPublicCatalog);

// 2. Dedicated Category -> Subcategories + Brands Tree
publicCatalogRouter.get("/tree", getPublicCatalogTree);

// 3. Public Categories List & Details
publicCatalogRouter.get("/categories", getPublicCategories);
publicCatalogRouter.get("/categories/byBrand/:brandId", (req, res, next) => {
  req.query.brandId = req.params.brandId;
  return getPublicCategories(req, res, next);
});
publicCatalogRouter.get("/categories/:id", (req, res, next) => {
  // If id is explicitly routed or requested as a brand filter
  if (req.query.type === "byBrand" || req.query.brandId) {
    req.query.brandId = req.params.id;
    return getPublicCategories(req, res, next);
  }
  return getPublicCategoryById(req, res, next);
});
publicCatalogRouter.get("/category/:id", getPublicCategoryById);

// 4. Public Subcategories (supports ?categoryId=... or /byCategory/:categoryId)
publicCatalogRouter.get("/subcategories", getPublicSubCategories);
publicCatalogRouter.get("/subcategories/:categoryId", (req, res, next) => {
  req.query.categoryId = req.params.categoryId;
  return getPublicSubCategories(req, res, next);
});

// 5. Public Brands (supports ?categoryId=... or /byCategory/:categoryId)
publicCatalogRouter.get("/brands", getPublicBrands);
publicCatalogRouter.get("/brands/:categoryId", (req, res, next) => {
  req.query.categoryId = req.params.categoryId;
  return getPublicBrands(req, res, next);
});

// 6. Public Products Catalog (search, filter, sort, price resolution)
publicCatalogRouter.get("/products", getPublicProducts);

// 7. Unified Dynamic Catalog Drill-down (Brands -> Categories/DirectProducts -> SubCategories/DirectProducts -> Products)
publicCatalogRouter.get("/explore", explorePublicCatalog);
publicCatalogRouter.get("/drilldown", explorePublicCatalog);

module.exports = { publicCatalogRouter };

