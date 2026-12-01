# Customer App API & UI Integration Guide
## Flexible Brand / Category / Direct-Product Catalog Flow & Top Selling Products

> **Scope:** Updated catalog drill-down flow, optional category/subcategory product support, and Admin-controlled Top Selling (`getAllProducts`) behavior.

---

## 1. Summary of Backend & Admin Changes

1. **Brand Parent Category is Optional**
   - Admin can now create/edit a Brand without linking any parent category (`categoryIds` can be empty).
2. **Product Category & Subcategory are Optional**
   - Admin can now add/edit a Product with only a **Brand** (no category, no subcategory), OR with **Brand + Category** (no subcategory), OR with **Brand + Category + Subcategory**.
3. **Dynamic Catalog Drill-Down (`displayMode` + `directProducts`)**
   - Brands load first on Screen 1.
   - Clicking a Brand can return **Categories only**, **Direct Products only**, or **Mixed (both Categories and Direct Products)**.
   - Clicking a Category can return **Subcategories only**, **Direct Products only**, or **Mixed (both Subcategories and Direct Products)**.
4. **Top Selling Filter for Customer `getAllProducts`**
   - Admin panel now has a **Golden Star** toggle (`isTopSelling`) on each product row and in Add/Edit Product forms.
   - Customer `getAllProducts` / home product feed endpoints now return **only** products marked as **Top Selling (`isTopSelling: true`)** by Admin.
   - Browsing inside Brands / Categories / Subcategories or searching continues to show all matching visible products (regardless of `isTopSelling`).

---

## 2. Updated Endpoints Reference

### Base Prefixes
- Catalog routes: `/api/public/catalog/...` (also mounted at `/api/public/...`, `/api/catalog/...`, `/api/user/catalog/...`)
- User Product routes: `/api/user/products/...`
- Admin Product routes: `/api/admin/products/...`

---

### A. Screen 1 — Load Brands (Entry Screen)
**`GET /api/public/catalog/brands`**
*(or `GET /api/public/catalog/explore` with no query params)*

**Query Params:**
- `page` (default `1`), `limit` (default `50`), `search` (optional)

**New Fields Added to Each Brand Item:**
```json
{
  "_id": "69f1a...",
  "name": "Bosch",
  "image": "https://...",
  "categoryCount": 2,
  "directProductCount": 3,
  "productCount": 14,
  "hasCategories": true,
  "hasDirectProducts": true,
  "displayMode": "mixed"
}
```

**`displayMode` values on a Brand:**
- `"categories_only"` -> Brand has linked/product categories, 0 uncategorized products.
- `"products_only"` -> Brand has 0 categories, >0 direct products without category.
- `"mixed"` -> Brand has **both** categories and uncategorized direct products.
- `"empty"` -> No categories and no products under this brand.

---

### B. Screen 2 — Click a Brand (Categories & Direct Brand Products)
**`GET /api/public/catalog/categories?brandId=<BRAND_ID>&userId=<USER_ID>&page=1&limit=20`**
*(or `GET /api/public/catalog/explore?brandId=<BRAND_ID>&userId=<USER_ID>`)*

> Pass `userId` (or `customerType=wholesaler|retailer`) so `directProducts` return resolved pricing (`retailer` vs `wholesaler`, 2-decimal formatted fields, etc.).

**Query Params:**
- `brandId` or `brand` (Brand `_id` or exact brand name)
- `userId` / `customerType` (optional, for tier pricing resolution on `directProducts`)
- `search` (optional keyword filter — filters both categories and `directProducts`)
- `page`, `limit` (for categories pagination)
- `productsLimit` (optional, default `50`, max `100` for direct products preview)

**Response Shape:**
```json
{
  "success": true,
  "message": "Categories fetched successfully",
  "displayMode": "mixed",
  "hasCategories": true,
  "hasDirectProducts": true,
  "brand": {
    "_id": "69f1a...",
    "name": "Bosch",
    "image": "https://..."
  },
  "data": [
    {
      "_id": "69f1b...",
      "name": "Filters",
      "image": "https://...",
      "productCount": 11,
      "subcategoryCount": 3,
      "directProductCount": 2,
      "hasSubCategories": true,
      "hasDirectProducts": true,
      "displayMode": "mixed"
    }
  ],
  "categories": [ /* same as data */ ],
  "directProducts": [
    {
      "_id": "69f1c...",
      "name": "Bosch Spark Plug Direct",
      "brand": "Bosch",
      "brandId": "69f1a...",
      "category": null,
      "categoryId": null,
      "subCategory": null,
      "subCategoryId": null,
      "isTopSelling": true,
      "price": "120.00",
      "totalAmountWithTax": "141.60",
      "pricing": { "...": "..." }
    }
  ],
  "directProductCount": 1,
  "customerTier": "retailer",
  "total": 1,
  "currentPage": 1,
  "totalPages": 1
}
```

**Important for Mobile Pagination on Direct Products:**
If `directProductCount > directProducts.length`, fetch more direct brand products via:
`GET /api/public/catalog/products?brandId=<BRAND_ID>&withoutCategory=true&userId=<USER_ID>&page=2&limit=12`

---

### C. Screen 3 — Click a Category (Subcategories & Direct Category Products)
**`GET /api/public/catalog/subcategories?categoryId=<CATEGORY_ID>&brandId=<BRAND_ID>&userId=<USER_ID>`**
*(or `GET /api/public/catalog/explore?brandId=<BRAND_ID>&categoryId=<CATEGORY_ID>&userId=<USER_ID>`)*

> Always pass `brandId` along with `categoryId` when drilling down from a Brand so direct products and counts remain scoped to the selected Brand!

**Response Shape:**
```json
{
  "success": true,
  "message": "Subcategories fetched successfully",
  "displayMode": "mixed",
  "hasSubCategories": true,
  "hasDirectProducts": true,
  "category": {
    "_id": "69f1b...",
    "name": "Filters",
    "image": "https://..."
  },
  "brand": {
    "_id": "69f1a...",
    "name": "Bosch",
    "image": "https://..."
  },
  "data": [
    {
      "_id": "69f1d...",
      "name": "Oil Filters",
      "categoryId": "69f1b...",
      "productCount": 6
    }
  ],
  "subcategories": [ /* same as data */ ],
  "directProducts": [
    {
      "_id": "69f1e...",
      "name": "Bosch Universal Cabin Filter",
      "brandId": "69f1a...",
      "categoryId": "69f1b...",
      "subCategory": null,
      "subCategoryId": null,
      "isTopSelling": false
    }
  ],
  "directProductCount": 1,
  "customerTier": "retailer",
  "count": 1,
  "total": 1,
  "currentPage": 1,
  "totalPages": 1
}
```

**For Paginated Direct Category Products (when `directProductCount > directProducts.length`):**
`GET /api/public/catalog/products?brandId=<BRAND_ID>&categoryId=<CATEGORY_ID>&withoutSubCategory=true&userId=<USER_ID>&page=2&limit=12`

---

### D. Screen 4 — Click a Subcategory (or General Product Filter)
**`GET /api/public/catalog/products`** (or `/api/public/catalog/explore?brandId=...&categoryId=...&subCategoryId=...`)

**Useful Query Params Supported:**
- `brandId` / `brand`
- `categoryId` / `category`
- `subCategoryId` / `subCategory`
- `withoutCategory=true` -> Only products without a category
- `withoutSubCategory=true` -> Only products without a subcategory
- `directOnly=true` -> Automatically sets `withoutCategory` (if no category passed) or `withoutSubCategory` (if category passed without subCategory)
- `isTopSelling=true` (optional filter on catalog search)
- `search`, `model`, `minPrice`, `maxPrice`, `sort` (`lowprice`, `highprice`, `newest`), `userId`, `customerType`, `page`, `limit`

---

### E. Home / "Top Selling / All Products" Customer Endpoints
1. `GET /api/user/products/getAllProducts/:userId`
2. `GET /api/user/products/getAllProducts`
3. `GET /api/user/products/topSelling/:userId`
4. `GET /api/user/products/topSelling`
5. `GET /api/user/products/getProducts/:userId` *(when called with NO `brand`, `category`, `subCategory`, `search`, `id` filter -> defaults to `isTopSelling: true`)*

**Behavior Rules:**
- **Default Home Feed / `getAllProducts`:** Returns **only** products where `isTopSelling === true` (and `isVisible !== false`).
- **Catalog Drill-down / Search (`getProducts` with `brandId`, `categoryId`, `subCategoryId`, `search`, etc.):** Returns **all** matching visible products, including non-top-selling products.
- **Explicit Override (if ever needed):** Passing `?includeAll=true` or `?topSellingOnly=false` on `/getProducts` returns all visible products.

---

### F. Admin Endpoint (Golden Star Toggle)
- **`PUT /api/admin/products/toggleTopSelling/:id`**
  - Body (optional): `{ "isTopSelling": true }` or `{ "isTopSelling": false }`
  - If body is omitted, toggles the current `isTopSelling` boolean.
- **`GET /api/admin/products/getProducts?isTopSelling=true|false`**
  - Admin listing also supports filtering by Top Selling status.

---

## 3. Recommended UI Implementation for App Developer

### Step-by-Step Navigation / State Flowchart

```
[Home Screen]
  ├── Section 1: "Top Selling Products" -> Call GET /api/user/products/getAllProducts/:userId
  └── Section 2: "Shop by Brand" -> Call GET /api/public/catalog/brands

[When User Taps a Brand (brand)]
  └── Open BrandCatalogScreen(brandId, brandName)
      Call: GET /api/public/catalog/categories?brandId={brand._id}&userId={userId}
      Switch on response.displayMode:
        ├── "categories_only":
        │     Render Category Grid/List (categories[])
        ├── "products_only":
        │     Skip categories UI -> Directly render Product Grid (directProducts[])
        ├── "mixed":
        │     Render TWO sections on the same screen:
        │       1. "Categories" horizontal/grid list (categories[])
        │       2. "Products" product grid below it (directProducts[])
        └── "empty":
              Show empty state ("No products available in this brand yet")

[When User Taps a Category (category) inside Brand]
  └── Open CategoryCatalogScreen(brandId, categoryId, categoryName)
      Call: GET /api/public/catalog/subcategories?brandId={brandId}&categoryId={category._id}&userId={userId}
      Switch on response.displayMode:
        ├── "subcategories_only":
        │     Render Subcategory Grid/List (subcategories[])
        ├── "products_only":
        │     Directly render Product Grid (directProducts[])
        ├── "mixed":
        │     Render TWO sections on the same screen:
        │       1. "Subcategories" section (subcategories[])
        │       2. "Direct Products" grid below it (directProducts[])
        └── "empty":
              Show empty state

[When User Taps a Subcategory]
  └── Open ProductListScreen(brandId, categoryId, subCategoryId)
      Call: GET /api/public/catalog/products?brandId={brandId}&categoryId={categoryId}&subCategoryId={subCategory._id}&userId={userId}
```

### UI Checklist for Mobile App Team
1. **Use `displayMode` or array lengths (`categories.length` / `directProducts.length`):**
   - Never assume clicking a Brand always goes to a Categories-only screen.
   - Always check `directProducts` alongside `categories` (on Brand tap) and alongside `subcategories` (on Category tap).
2. **Preserve `brandId` in Navigation Stack:**
   - Pass `brandId` into the Category/Subcategory screen API call (`?brandId=...&categoryId=...`) so direct products and product counts reflect only that Brand.
3. **Top Selling Section / Home `All Products`:**
   - Continue calling `/api/user/products/getAllProducts/:userId` for the Home / All Products list—it now automatically shows only Admin-starred Top Selling products (`isTopSelling: true`).
4. **Infinite Scroll on Mixed Screens:**
   - If a Brand or Category has more than `50` direct products (`directProductCount > directProducts.length`), paginate using `/api/public/catalog/products` with `withoutCategory=true` (at Brand level) or `withoutSubCategory=true` (at Category level).
