# API Documentation: Brand, Category, Subcategory & Product Modules

This document provides a comprehensive technical reference for the **Category**, **Subcategory**, **Brand**, and **Product** modules of the Mechanical E-Commerce & Admin Platform.

---

## 1. System Architecture & Entity Relationships

The catalog is organized in a hierarchical, multi-relational structure designed for both administrative management and mobile app consumption:

```mermaid
erDiagram
    CATEGORY ||--o{ SUBCATEGORY : "has many"
    CATEGORY }o--o{ BRAND : "associated with (many-to-many)"
    CATEGORY ||--o{ PRODUCT : "classifies"
    BRAND ||--o{ PRODUCT : "manufactures"
    SUBCATEGORY ||--o{ PRODUCT : "refines"

    CATEGORY {
        ObjectId _id PK
        string name "Unique lowercase"
        string image "Cloudinary CDN URL"
        date createdAt
        date updatedAt
    }

    SUBCATEGORY {
        ObjectId _id PK
        string name "Unique per category"
        ObjectId categoryId FK "Parent Category"
        string categoryName
        string image "Cloudinary CDN URL"
    }

    BRAND {
        ObjectId _id PK
        string name "Unique per category set"
        ObjectId categoryId FK "Primary Category"
        string categoryName
        ObjectId[] categoryIds "Multi-category associations"
        object[] categories "Array of {categoryId, categoryName}"
        string image "Cloudinary CDN URL"
    }

    PRODUCT {
        ObjectId _id PK
        string name
        string category
        ObjectId categoryId FK
        string brand
        ObjectId brandId FK
        string subCategory
        ObjectId subCategoryId FK
        string model
        string hsnCode "Default 8708"
        number unitPerBox "Default 1"
        number wholesalerTaxInvoicePrice
        number wholesalerDeliveryNotePrice
        number retailerTaxInvoicePrice
        number retailerDeliveryNotePrice
        string[] image "Cloudinary CDN URLs"
        boolean isVisible "App visibility toggle"
    }
```

### Base URLs
- **Development Local:** `http://localhost:8000`
- **Default Content-Types:**
  - `application/json` (Standard JSON requests)
  - `multipart/form-data` (Endpoints accepting image file uploads)

---

## 2. Public Unified Catalog APIs (`/api/public/catalog`)

These public GET endpoints require **no authentication** or admin privileges. They power client-side catalog navigation, app home screens, category drawers, brand directories, and product browsing.

### 2.1 Get Full Public Catalog (Tree + Flat Lists + Stats + Banners)
- **Endpoints:**
  - `GET /api/public/catalog`
  - `GET /api/catalog` (Alias)
  - `GET /api/user/catalog` (Alias)
- **Description:** Returns the complete e-commerce catalog in a single response, including the hierarchical category tree (with nested subcategories and brands), flat lists of categories, subcategories, brands, active promotional banners, and totals.
- **Use Case:** App initialization, landing page, and category navigation.
- **Auth Required:** No

#### Query Parameters
| Parameter | Type | Required | Default | Description | Example |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `treeOnly` | Boolean | No | `false` | When `true`, returns only the nested category tree | `treeOnly=true` |
| `flatOnly` | Boolean | No | `false` | When `true`, returns flat arrays without nested tree | `flatOnly=true` |
| `includeProducts` | Boolean | No | `false` | When `true`, attaches sample/featured products to each category | `includeProducts=true` |
| `productsLimit` | Integer | No | `6` | Maximum products attached per category (1-20) | `productsLimit=6` |
| `search` | String | No | `""` | Search keyword across categories, subcategories, brands | `search=light` |
| `categoryId` | String | No | - | Slice catalog for a specific category ID or name | `categoryId=68bbd31f5fa8efb21b480c5c` |
| `brandId` | String | No | - | Slice catalog for a specific brand ID or name | `brandId=6afb09912e489cc4aec097e1` |
| `customerType` | String | No | `"retailer"` | Pricing tier for included products: `'wholesaler'` or `'retailer'` | `customerType=wholesaler` |
| `userId` | String | No | - | Customer ID to resolve pricing tier automatically | `userId=6989f2cca3d76313c772beed` |

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Public catalog fetched successfully",
  "tree": [
    {
      "_id": "68bbd31f5fa8efb21b480c5c",
      "name": "light",
      "image": "https://res.cloudinary.com/.../light.png",
      "productCount": 1,
      "subcategories": [
        {
          "_id": "6afbea48b7ba8bdbcd974385",
          "name": "tube light",
          "categoryId": "68bbd31f5fa8efb21b480c5c",
          "categoryName": "light",
          "image": null,
          "productCount": 1
        }
      ],
      "brands": [
        {
          "_id": "6afb09912e489cc4aec097e1",
          "name": "NVIDIA",
          "categoryIds": ["68bbd31f5fa8efb21b480c5c"],
          "image": null,
          "productCount": 1
        }
      ]
    }
  ],
  "categories": [
    {
      "_id": "68bbd31f5fa8efb21b480c5c",
      "name": "light",
      "image": "https://res.cloudinary.com/.../light.png",
      "productCount": 1
    }
  ],
  "subcategories": [
    {
      "_id": "6afbea48b7ba8bdbcd974385",
      "name": "tube light",
      "categoryId": "68bbd31f5fa8efb21b480c5c",
      "categoryName": "light",
      "productCount": 1
    }
  ],
  "brands": [
    {
      "_id": "6afb09912e489cc4aec097e1",
      "name": "NVIDIA",
      "categoryIds": ["68bbd31f5fa8efb21b480c5c"],
      "productCount": 1
    }
  ],
  "banners": [
    {
      "_id": "6ada53061e275288546965e6",
      "title": "Special Festive Offer",
      "image": "https://res.cloudinary.com/.../banner.jpg"
    }
  ],
  "stats": {
    "totalCategories": 23,
    "totalSubcategories": 1,
    "totalBrands": 1,
    "totalProducts": 119
  }
}
```

---

### 2.2 Get Lightweight Catalog Tree
- **Endpoint:** `GET /api/public/catalog/tree`
- **Description:** Optimized convenience endpoint returning only the nested Category $\rightarrow$ Subcategories + Brands tree.
- **Use Case:** Side drawer menus, category expander trees, and navigation accordions.
- **Query Parameters:** Supports `search`, `categoryId`, `brandId`.

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Catalog tree fetched successfully",
  "count": 23,
  "tree": [
    {
      "_id": "68bbd31f5fa8efb21b480c5c",
      "name": "light",
      "image": "https://res.cloudinary.com/.../light.png",
      "productCount": 1,
      "subcategories": [...],
      "brands": [...]
    }
  ],
  "stats": {
    "totalCategories": 23,
    "totalSubcategories": 1,
    "totalBrands": 1,
    "totalProducts": 119
  }
}
```

---

### 2.3 Get Public Categories List
- **Endpoints:**
  - `GET /api/public/catalog/categories`
  - `GET /api/public/categories`
  - `GET /api/user/categories`
- **Description:** Public paginated categories list with product counts and search.
- **Query Parameters:**
  - `page` (default: 1), `limit` (default: 20)
  - `search` (keyword search)
  - `sortBy` (default: `name`), `sortOrder` (`1` or `-1`)

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Categories fetched successfully",
  "data": [
    {
      "_id": "68392657f03d0b8c2fa3650a",
      "name": "air filters",
      "image": null,
      "productCount": 17,
      "createdAt": "2025-05-30T03:30:31.082Z"
    }
  ],
  "total": 23,
  "currentPage": 1,
  "totalPages": 2,
  "limit": 20
}
```

---

### 2.4 Get Public Category Details by ID
- **Endpoint:** `GET /api/public/catalog/category/:id`
- **Description:** Retrieves detailed category information, including its nested subcategories, associated brands, and product count.
- **Path Parameter:** `id` (Category ObjectId or lowercase category name string)

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Category details fetched successfully",
  "data": {
    "_id": "68bbd31f5fa8efb21b480c5c",
    "name": "light",
    "image": "https://res.cloudinary.com/.../light.png",
    "productCount": 1,
    "subcategories": [
      {
        "_id": "6afbea48b7ba8bdbcd974385",
        "name": "tube light",
        "categoryId": "68bbd31f5fa8efb21b480c5c"
      }
    ],
    "brands": [
      {
        "_id": "6afb09912e489cc4aec097e1",
        "name": "NVIDIA",
        "categoryIds": ["68bbd31f5fa8efb21b480c5c"]
      }
    ]
  }
}
```

---

### 2.5 Get Public Subcategories List
- **Endpoints:**
  - `GET /api/public/catalog/subcategories`
  - `GET /api/public/catalog/subcategories/:categoryId`
- **Description:** Returns subcategories. Supports filtering by parent category ID or name.
- **Query Parameters:** `categoryId`, `categoryName`, `search`, `page`, `limit`.

---

### 2.6 Get Public Brands List
- **Endpoints:**
  - `GET /api/public/catalog/brands`
  - `GET /api/public/catalog/brands/:categoryId`
- **Description:** Returns brands with their logos and linked categories. Supports category filtering.
- **Query Parameters:** `categoryId`, `categoryName`, `search`, `page`, `limit`.

---

### 2.7 Get Public Products Catalog (Browsing & Multi-Tier Pricing)
- **Endpoints:**
  - `GET /api/public/catalog/products`
  - `GET /api/public/products`
- **Description:** Public product search and filter with tiered pricing dynamically resolved based on `customerType` (`retailer` vs `wholesaler`) or `userId`.
- **Query Parameters:**
  - `search` / `q`: Keyword search across title, model, category, brand, subcategory, description
  - `brand` / `brandId`: Filter by brand
  - `category` / `categoryId`: Filter by category
  - `subCategory` / `subCategoryId`: Filter by subcategory
  - `model`: Vehicle / component model
  - `minPrice` / `maxPrice`: Price range
  - `sort`: `'lowprice'`, `'highprice'`, `'newest'`
  - `page`, `limit`: Pagination (default: 12)
  - `customerType`: `'retailer'` (default) or `'wholesaler'`
  - `userId`: Customer ID to automatically detect wholesaler/retailer status

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Products fetched successfully",
  "currentPage": 1,
  "totalProducts": 119,
  "totalPages": 10,
  "limit": 12,
  "customerTier": "retailer",
  "data": [
    {
      "_id": "6afbefd2b7ba8bdbcd9744a3",
      "name": "Test Brake Pad",
      "brand": "NVIDIA",
      "brandId": "6afb09912e489cc4aec097e1",
      "category": "light",
      "categoryId": "68bbd31f5fa8efb21b480c5c",
      "subCategory": "tube light",
      "subCategoryId": "6afbea48b7ba8bdbcd974385",
      "hsnCode": "8708",
      "unitPerBox": 1,
      "price": 150,
      "discount": 0,
      "totalAmountWithTax": 150,
      "totalAmountWithOutTax": 150,
      "pricing": {
        "wholesaler": {
          "taxInvoice": { "price": 120, "discount": 0, "amount": 120 },
          "deliveryNote": { "price": 120, "discount": 0, "amount": 120 }
        },
        "retailer": {
          "taxInvoice": { "price": 150, "discount": 0, "amount": 150 },
          "deliveryNote": { "price": 150, "discount": 0, "amount": 150 }
        }
      }
    }
  ]
}
```

---

## 3. Category APIs (`/api/admin/customerCategory`)

Categories represent top-level divisions (e.g., *Engine Oil*, *Brake Systems*, *Electrical*, *Air Filters*).

### 2.1 Add Category
- **Endpoint:** `POST /api/admin/customerCategory/addCustomerCategory`
- **Description:** Creates a new top-level customer product category with an optional banner/icon image.
- **Use Case:** Admin creates a new catalog department from the Admin Portal.
- **Content-Type:** `multipart/form-data`
- **Request Parameters:** None

#### Request Body (`multipart/form-data`)
| Field | Type | Required | Description | Example |
| :--- | :--- | :--- | :--- | :--- |
| `name` | String | **Yes** | Unique name of the category (stored lowercase) | `Brake Systems` |
| `image` | Binary File | No | Banner/icon image file (JPG, PNG, WEBP) | `brake_banner.png` |

#### Success Response (`201 Created`)
```json
{
  "success": true,
  "message": "Category created successfully!",
  "category": {
    "_id": "68bbd31f5fa8efb21b480c5c",
    "name": "brake systems",
    "image": "https://res.cloudinary.com/.../categories/image_123.png",
    "createdAt": "2026-11-16T10:00:00.000Z",
    "updatedAt": "2026-11-16T10:00:00.000Z",
    "__v": 0
  }
}
```

#### Error Responses
- `400 Bad Request` (Missing name):
  ```json
  { "success": false, "message": "Category name is required" }
  ```
- `400 Bad Request` (Duplicate name):
  ```json
  { "success": false, "message": "Category already exists" }
  ```
- `500 Internal Server Error`:
  ```json
  { "success": false, "message": "Internal Server Error", "error": "Error details" }
  ```

---

### 2.2 Get All Categories (with Metrics & Pagination)
- **Endpoint:** `GET /api/admin/customerCategory/getCustomerCategory`
- **Description:** Retrieves paginated categories with linked product counts, filter by image    presence, date range, search query, and catalog KPI metrics.
- **Use Case:** Powers the main Customer Product Categories dashboard grid and table view in the Admin Portal.
- **Content-Type:** `application/json`

#### Query Parameters
| Parameter | Type | Required | Default | Description | Example |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `page` | Integer | No | `1` | Page number | `1` |
| `limit` | Integer | No | `10` | Records per page | `10` |
| `search` | String | No | `""` | Search keyword matching category name | `Brake` |
| `hasImage` | String | No | `"all"` | Filter: `'all'`, `'yes'` (configured), `'no'` (missing) | `yes` |
| `sortBy` | String | No | `"createdAt"` | Field to sort by (`name`, `createdAt`) | `createdAt` |
| `sortOrder` | Integer | No | `1` | `1` for Ascending, `-1` for Descending | `1` |
| `startDate`| Date String | No | - | Start date filter (YYYY-MM-DD) | `2026-01-01` |
| `endDate` | Date String | No | - | End date filter (YYYY-MM-DD) | `2026-12-31` |

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Categories fetched successfully",
  "data": [
    {
      "_id": "68bbd31f5fa8efb21b480c5c",
      "name": "brake systems",
      "image": "https://res.cloudinary.com/.../image.png",
      "createdAt": "2026-11-16T10:00:00.000Z",
      "updatedAt": "2026-11-16T10:00:00.000Z",
      "productCount": 14
    }
  ],
  "total": 23,
  "totalCategories": 23,
  "currentPage": 1,
  "totalPages": 3,
  "limit": 10,
  "summary": {
    "totalCategories": 23,
    "withImageCount": 5,
    "withoutImageCount": 18,
    "totalProductsCount": 152,
    "latestCategoryName": "Maxzon Engineering",
    "latestCategoryDate": "2026-11-16T11:00:00.000Z"
  }
}
```

---

### 2.3 Get Category by ID
- **Endpoint:** `GET /api/admin/customerCategory/getCustomerCategoryById/:id`
- **Description:** Retrieves full category details by MongoDB ObjectId.
- **Use Case:** Edit category screen loading.

#### Path Parameters
| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `id` | String | **Yes** | 24-char hex MongoDB ObjectId |

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Category fetched successfully",
  "category": {
    "_id": "68bbd31f5fa8efb21b480c5c",
    "name": "brake systems",
    "image": "https://res.cloudinary.com/.../image.png",
    "createdAt": "2026-11-16T10:00:00.000Z",
    "updatedAt": "2026-11-16T10:00:00.000Z"
  }
}
```

---

### 2.4 Update Category by ID
- **Endpoint:** `PUT /api/admin/customerCategory/updateCustomerCategoryById/:id`
- **Description:** Updates the name and/or banner image of an existing category. Automatically destroys old Cloudinary image assets if replaced.
- **Use Case:** Editing category details in the Admin Portal.
- **Content-Type:** `multipart/form-data`

#### Path Parameters
| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `id` | String | **Yes** | MongoDB ObjectId |

#### Request Body (`multipart/form-data`)
| Field | Type | Required | Description | Example |
| :--- | :--- | :--- | :--- | :--- |
| `name` | String | No | New category name | `Brake Systems & Fluids` |
| `image` | Binary File | No | Replacement banner image file | `new_brake.png` |

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Category updated successfully!",
  "category": {
    "_id": "68bbd31f5fa8efb21b480c5c",
    "name": "brake systems & fluids",
    "image": "https://res.cloudinary.com/.../new_image.png",
    "updatedAt": "2026-11-17T05:30:00.000Z"
  }
}
```

---

### 2.5 Delete Category by ID
- **Endpoint:** `DELETE /api/admin/customerCategory/deleteCustomerCategoryById/:id`
- **Description:** Deletes a category. Prevents deletion if any products are currently associated unless the `force=true` query parameter is provided.
- **Use Case:** Admin category removal with referential integrity protection.

#### Path & Query Parameters
| Parameter | Location | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | Path | String | **Yes** | - | Category ObjectId |
| `force` | Query | Boolean | No | `false` | When `"true"`, bypasses the linked products block |

#### Responses
- `200 OK` (Successfully deleted):
  ```json
  { "success": true, "message": "Category deleted successfully!" }
  ```
- `400 Bad Request` (Blocked by linked products):
  ```json
  {
    "success": false,
    "hasLinkedProducts": true,
    "linkedProductsCount": 14,
    "message": "Cannot delete 'brake systems' because 14 product(s) are currently linked to it. Please reassign or delete these products first."
  }
  ```

---

### 2.6 Get Category Names (Lightweight Lists)
- **Admin Distinct Names:** `GET /api/admin/products/getProductsCategories`
  - Response: `{ "success": true, "data": ["brake systems", "engine oil", "light"] }`
- **User / Customer App Categories:** `GET /api/user/products/getProductsCategories`
  - Response: `{ "success": true, "data": [{ "_id": "...", "name": "brake systems", "image": "..." }] }`

---

## 3. Subcategory APIs (`/api/admin/customerSubCategory` & `/api/user/subCategories`)

Subcategories refine categories into specific product types (e.g., *Category: Brake Systems* $\rightarrow$ *Subcategories: Brake Pads, Brake Shoes, Brake Discs*).

### 3.1 Add Subcategory
- **Endpoint:** `POST /api/admin/customerSubCategory/addCustomerSubCategory`
- **Description:** Creates a subcategory associated with a parent category. Enforces name uniqueness within the same parent category.
- **Use Case:** Admin creating subcategories to organize products under a specific category.
- **Content-Type:** `multipart/form-data`

#### Request Body (`multipart/form-data`)
| Field | Type | Required | Description | Example |
| :--- | :--- | :--- | :--- | :--- |
| `name` | String | **Yes** | Name of the subcategory | `Brake Pads` |
| `categoryId` | String | **Yes\*** | ObjectId of the parent category | `68bbd31f5fa8efb21b480c5c` |
| `categoryName` | String | **Yes\*** | Name of parent category (if `categoryId` not passed) | `brake systems` |
| `image` | Binary File | No | Subcategory thumbnail/icon | `pads.png` |

*\*Either `categoryId` or `categoryName` must be provided.*

#### Success Response (`201 Created`)
```json
{
  "success": true,
  "message": "Subcategory created successfully!",
  "data": {
    "_id": "6afbea48b7ba8bdbcd974385",
    "name": "Brake Pads",
    "categoryId": "68bbd31f5fa8efb21b480c5c",
    "categoryName": "brake systems",
    "image": "https://res.cloudinary.com/.../subcategories/pads.png",
    "createdAt": "2026-11-16T12:00:00.000Z",
    "updatedAt": "2026-11-16T12:00:00.000Z"
  }
}
```

#### Error Responses
- `400 Bad Request` (Duplicate in same category):
  ```json
  {
    "success": false,
    "message": "Subcategory 'Brake Pads' already exists under 'brake systems'"
  }
  ```
- `404 Not Found` (Parent category doesn't exist):
  ```json
  { "success": false, "message": "Parent category not found. Please select a valid category." }
  ```

---

### 3.2 Get All Subcategories (with Pagination & Filters)
- **Endpoint:** `GET /api/admin/customerSubCategory/getCustomerSubCategory`
- **Description:** Lists subcategories with linked product counts, KPI summary metrics, search, and category filtering.
- **Content-Type:** `application/json`

#### Query Parameters
| Parameter | Type | Required | Default | Description | Example |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `page` | Integer | No | `1` | Current page | `1` |
| `limit` | Integer | No | `10` | Records per page | `10` |
| `search` | String | No | `""` | Search subcategory or parent category name | `Brake` |
| `categoryId` | String | No | - | Filter by parent Category ObjectId | `68bbd31f5fa8efb21b480c5c` |
| `categoryName`| String | No | - | Filter by parent category name string | `brake systems` |
| `hasImage` | String | No | `"all"` | `'all'`, `'yes'`, `'no'` | `yes` |
| `sortBy` | String | No | `"createdAt"` | Sort attribute | `createdAt` |
| `sortOrder` | Integer | No | `1` | `1` (Ascending) or `-1` (Descending) | `1` |

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Subcategories fetched successfully",
  "data": [
    {
      "_id": "6afbea48b7ba8bdbcd974385",
      "name": "Brake Pads",
      "categoryId": "68bbd31f5fa8efb21b480c5c",
      "categoryName": "brake systems",
      "image": "https://res.cloudinary.com/.../pads.png",
      "productCount": 8,
      "createdAt": "2026-11-16T12:00:00.000Z"
    }
  ],
  "total": 45,
  "currentPage": 1,
  "totalPages": 5,
  "limit": 10,
  "summary": {
    "totalSubcategories": 45,
    "withImageCount": 12,
    "withoutImageCount": 33,
    "totalProductsCount": 152,
    "latestSubcategoryName": "Brake Pads"
  }
}
```

---

### 3.3 Get Subcategories by Parent Category (Dropdown Population)
- **Endpoints:**
  - Admin: `GET /api/admin/customerSubCategory/getByCategory/:categoryId`
  - User: `GET /api/user/subCategories/getByCategory/:categoryId`
- **Description:** Returns an array of subcategories filtered for a specific category. Used by cascading dropdowns in Add/Edit Product screens and filter bars.
- **Path Parameters:**
  - `categoryId`: MongoDB ObjectId or exact category name string.

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "count": 3,
  "subcategories": [
    {
      "_id": "6afbea48b7ba8bdbcd974385",
      "name": "Brake Pads",
      "categoryId": "68bbd31f5fa8efb21b480c5c",
      "categoryName": "brake systems"
    },
    {
      "_id": "6afbea58b7ba8bdbcd974390",
      "name": "Brake Shoes",
      "categoryId": "68bbd31f5fa8efb21b480c5c",
      "categoryName": "brake systems"
    }
  ]
}
```

---

### 3.4 Update Subcategory by ID
- **Endpoint:** `PUT /api/admin/customerSubCategory/updateCustomerSubCategoryById/:id`
- **Description:** Updates the subcategory name, parent category, or thumbnail image.
- **Content-Type:** `multipart/form-data`

#### Request Body (`multipart/form-data`)
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `name` | String | No | New subcategory name |
| `categoryId` | String | No | Reassign to new parent category ObjectId |
| `image` | Binary File | No | New thumbnail image file |

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Subcategory updated successfully!",
  "data": {
    "_id": "6afbea48b7ba8bdbcd974385",
    "name": "Ceramic Brake Pads",
    "categoryId": "68bbd31f5fa8efb21b480c5c",
    "categoryName": "brake systems"
  }
}
```

---

### 3.5 Delete Subcategory by ID
- **Endpoint:** `DELETE /api/admin/customerSubCategory/deleteCustomerSubCategoryById/:id`
- **Description:** Deletes a subcategory. Protected against deletion if products reference this subcategory unless `force=true`.
- **Query Parameter:** `force=true` (optional).

#### Responses
- `200 OK`: `{ "success": true, "message": "Subcategory deleted successfully!" }`
- `400 Bad Request` (Linked items exist):
  ```json
  {
    "success": false,
    "hasLinkedProducts": true,
    "linkedProductsCount": 8,
    "message": "Cannot delete 'Brake Pads' because 8 product(s) are currently linked to it."
  }
  ```

---

## 4. Brand APIs (`/api/admin/customerBrand` & `/api/user/brands`)

Brands represent component manufacturers (e.g., *Bosch*, *Brembo*, *Castrol*, *NVIDIA*). A Brand can be associated with **multiple categories at once**.

> [!IMPORTANT]
> **Strict Referential Integrity Rule:**
> If any product/service is associated with a Brand, that Brand **cannot be deleted under any circumstance** (even force flag is blocked). The associated items must first be reassigned or deleted.

### 4.1 Add Brand (Multi-Category Support)
- **Endpoint:** `POST /api/admin/customerBrand/addCustomerBrand`
- **Description:** Creates a brand and links it to one or more categories.
- **Content-Type:** `multipart/form-data` or `application/json`

#### Request Body
| Field | Type | Required | Description | Example |
| :--- | :--- | :--- | :--- | :--- |
| `name` | String | **Yes** | Brand name | `Brembo` |
| `categoryIds` | Array or JSON String | **Yes** | Array of category ObjectIds the brand operates in | `["68bbd31f5fa8efb21b480c5c", "68bbd3205fa8efb21b480c60"]` |
| `image` | Binary File | No | Brand logo file | `brembo_logo.png` |

#### Success Response (`201 Created`)
```json
{
  "success": true,
  "message": "Brand created successfully!",
  "brand": {
    "_id": "6afb09912e489cc4aec097e1",
    "name": "Brembo",
    "categoryId": "68bbd31f5fa8efb21b480c5c",
    "categoryName": "brake systems, performance parts",
    "categoryIds": [
      "68bbd31f5fa8efb21b480c5c",
      "68bbd3205fa8efb21b480c60"
    ],
    "categories": [
      { "categoryId": "68bbd31f5fa8efb21b480c5c", "categoryName": "brake systems" },
      { "categoryId": "68bbd3205fa8efb21b480c60", "categoryName": "performance parts" }
    ],
    "image": "https://res.cloudinary.com/.../brembo.png",
    "createdAt": "2026-11-16T13:00:00.000Z"
  }
}
```

---

### 4.2 Get All Brands (with Metrics & Pagination)
- **Endpoint:** `GET /api/admin/customerBrand/getCustomerBrand`
- **Description:** Lists all brands with associated product counts, search query, category filter, date filters, and summary metrics.
- **Content-Type:** `application/json`

#### Query Parameters
| Parameter | Type | Required | Default | Description | Example |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `page` | Integer | No | `1` | Page number | `1` |
| `limit` | Integer | No | `10` | Records per page | `10` |
| `search` | String | No | `""` | Search brand name or associated category name | `Brembo` |
| `categoryId` | String | No | - | Filter brands belonging to a Category ObjectId | `68bbd31f5fa8efb21b480c5c` |
| `categoryName`| String | No | - | Filter brands by category name string | `brake systems` |
| `hasImage` | String | No | `"all"` | `'all'`, `'yes'`, `'no'` | `all` |
| `sortBy` | String | No | `"createdAt"`| Sort key | `createdAt` |
| `sortOrder` | Integer | No | `1` | `1` (Ascending) or `-1` (Descending) | `1` |

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Brands fetched successfully",
  "data": [
    {
      "_id": "6afb09912e489cc4aec097e1",
      "name": "Brembo",
      "categoryName": "brake systems, performance parts",
      "categoryIds": ["68bbd31f5fa8efb21b480c5c"],
      "categories": [
        { "categoryId": "68bbd31f5fa8efb21b480c5c", "categoryName": "brake systems" }
      ],
      "productCount": 12,
      "image": "https://res.cloudinary.com/.../brembo.png"
    }
  ],
  "total": 18,
  "currentPage": 1,
  "totalPages": 2,
  "summary": {
    "totalBrands": 18,
    "withImageCount": 15,
    "withoutImageCount": 3,
    "totalProductsCount": 152,
    "latestBrandName": "Brembo"
  }
}
```

---

### 4.3 Get Brands by Category (Cascading Dependency)
- **Endpoints:**
  - Admin: `GET /api/admin/customerBrand/getByCategory/:categoryId`
  - User: `GET /api/user/brands/getByCategory/:categoryId`
- **Description:** Returns all brands that have the given `categoryId` in their linked category list. Used when selecting Category first to restrict Brand choices.
- **Path Parameter:**
  - `categoryId`: Category ObjectId or category name string.

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "count": 2,
  "brands": [
    {
      "_id": "6afb09912e489cc4aec097e1",
      "name": "Brembo",
      "categoryIds": ["68bbd31f5fa8efb21b480c5c", "68bbd3205fa8efb21b480c60"],
      "image": "https://res.cloudinary.com/.../brembo.png"
    },
    {
      "_id": "6afb09912e489cc4aec097e9",
      "name": "Bosch",
      "categoryIds": ["68bbd31f5fa8efb21b480c5c"],
      "image": "https://res.cloudinary.com/.../bosch.png"
    }
  ]
}
```

---

### 4.4 Update Brand by ID
- **Endpoint:** `PUT /api/admin/customerBrand/updateCustomerBrandById/:id`
- **Description:** Updates brand name, category associations, or brand logo.
- **Content-Type:** `multipart/form-data` or `application/json`

#### Request Body
| Field | Type | Description |
| :--- | :--- | :--- |
| `name` | String | Updated brand name |
| `categoryIds` | Array / JSON | Updated array of parent category ObjectIds |
| `image` | Binary File | Optional replacement logo image |

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Brand updated successfully!",
  "brand": {
    "_id": "6afb09912e489cc4aec097e1",
    "name": "Brembo Racing",
    "categoryIds": ["68bbd31f5fa8efb21b480c5c"],
    "image": "https://res.cloudinary.com/.../new_brembo.png"
  }
}
```

---

### 4.5 Delete Brand by ID (Deletion Guarded)
- **Endpoint:** `DELETE /api/admin/customerBrand/deleteCustomerBrandById/:id`
- **Description:** Attempts to delete a brand. If **any** products or services are associated with this brand, the deletion is rejected with HTTP `400 Bad Request`.
- **Path Parameter:** `id` (Brand ObjectId)

#### Responses
- `200 OK` (Safe deletion when no products reference this brand):
  ```json
  { "success": true, "message": "Brand deleted successfully!" }
  ```
- `400 Bad Request` (Blocked by linked products):
  ```json
  {
    "success": false,
    "hasLinkedProducts": true,
    "linkedProductsCount": 5,
    "message": "Cannot delete brand 'Brembo' because 5 item(s)/service(s) are currently associated with it. Please reassign or remove these items first."
  }
  ```

---

## 5. Product APIs (`/api/admin/products` & `/api/user/products`)

Products are catalog items with tiered wholesaler and retailer pricing, brand, category, subcategory associations, HSN codes, and app visibility controls.

### 5.1 Add Product
- **Endpoint:** `POST /api/admin/products/addProduct`
- **Description:** Creates a new customer product with brand, category, subcategory, pricing matrices, packaging, and multiple images.
- **Content-Type:** `multipart/form-data`

#### Request Body Fields (`multipart/form-data`)
| Field | Type | Required | Description | Example |
| :--- | :--- | :--- | :--- | :--- |
| `name` | String | **Yes** | Product title | `Brembo Premium Ceramic Brake Pad` |
| `brand` | String | **Yes** | Brand name string | `Brembo` |
| `brandId` | String | **Yes** | Brand ObjectId | `6afb09912e489cc4aec097e1` |
| `category` | String | **Yes** | Category name string | `brake systems` |
| `categoryId` | String | **Yes** | Category ObjectId | `68bbd31f5fa8efb21b480c5c` |
| `subCategory` | String | No | Subcategory name string | `Brake Pads` |
| `subCategoryId`| String | No | Subcategory ObjectId | `6afbea48b7ba8bdbcd974385` |
| `model` | String | No | Compatible vehicle models | `Hero Splendor, Pulsar 150` |
| `hsnCode` | String | No | HSN/SAC code (Default: `8708`) | `8708` |
| `unitPerBox` | Number | No | Packaging unit count (Default: `1`) | `2` |
| `tax` | Number | No | GST percentage | `18` |
| `deliveryCharge`| Number | No | Extra delivery fee | `0` |
| `wholesalerTaxInvoicePrice` | Number | No | Wholesaler Tax Invoice Rate (₹) | `450` |
| `wholesalerTaxInvoiceDiscount` | Number | No | Wholesaler Tax Discount (%) | `10` |
| `wholesalerDeliveryNotePrice` | Number | No | Wholesaler Delivery Note Rate (₹) | `400` |
| `retailerTaxInvoicePrice` | Number | No | Retailer Tax Invoice Rate (₹) | `600` |
| `retailerTaxInvoiceDiscount` | Number | No | Retailer Tax Discount (%) | `5` |
| `retailerDeliveryNotePrice` | Number | No | Retailer Delivery Note Rate (₹) | `550` |
| `description` | String | No | Detailed description / specs | `High-performance ceramic pad.` |
| `image` | Binary Files | No | Product photo(s) (supports multiple) | `[pad1.jpg, pad2.jpg]` |

#### Success Response (`201 Created`)
```json
{
  "success": true,
  "message": "Product added successfully",
  "data": {
    "_id": "6afbefd2b7ba8bdbcd9744a3",
    "name": "Brembo Premium Ceramic Brake Pad",
    "brand": "Brembo",
    "brandId": "6afb09912e489cc4aec097e1",
    "category": "brake systems",
    "categoryId": "68bbd31f5fa8efb21b480c5c",
    "subCategory": "Brake Pads",
    "subCategoryId": "6afbea48b7ba8bdbcd974385",
    "hsnCode": "8708",
    "unitPerBox": 2,
    "wholesalerTaxInvoicePrice": 450,
    "retailerTaxInvoicePrice": 600,
    "totalAmountWithTax": 570,
    "totalAmountWithOutTax": 550,
    "isVisible": true,
    "image": [
      "https://res.cloudinary.com/.../pad1.jpg"
    ],
    "createdAt": "2026-11-17T06:00:00.000Z"
  }
}
```

---

### 5.2 Get Admin Products (Catalog Table with Multi-Filter)
- **Endpoint:** `GET /api/admin/products/getProducts`
- **Description:** Returns paginated products with columns for Brand, Category, Subcategory, tiered pricing, and supports compounding filters.
- **Content-Type:** `application/json`

#### Query Parameters
| Parameter | Type | Required | Description | Example |
| :--- | :--- | :--- | :--- | :--- |
| `page` | Integer | No | Page number (default: `1`) | `1` |
| `limit` | Integer | No | Page size (default: `10`) | `10` |
| `search` / `searchTitle` | String | No | Fuzzy search across name, category, brand, subcategory, model | `Brembo` |
| `brand` / `brandId` | String | No | Filter by Brand ObjectId or Name | `6afb09912e489cc4aec097e1` |
| `category` / `categoryId` | String | No | Filter by Category ObjectId or Name | `68bbd31f5fa8efb21b480c5c` |
| `subCategory` / `subCategoryId` | String | No | Filter by Subcategory ObjectId or Name | `6afbea48b7ba8bdbcd974385` |
| `startDate` | Date | No | Filter products created on/after YYYY-MM-DD | `2026-01-01` |
| `endDate` | Date | No | Filter products created on/before YYYY-MM-DD | `2026-12-31` |
| `productId` | String | No | Exclude specific product IDs (supports comma-separated) | `id1,id2` |

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "currentPage": 1,
  "totalProducts": 152,
  "totalPages": 16,
  "hasNextPage": true,
  "hasPrevPage": false,
  "data": [
    {
      "_id": "6afbefd2b7ba8bdbcd9744a3",
      "name": "Brembo Premium Ceramic Brake Pad",
      "brand": "Brembo",
      "brandId": "6afb09912e489cc4aec097e1",
      "category": "brake systems",
      "categoryId": "68bbd31f5fa8efb21b480c5c",
      "subCategory": "Brake Pads",
      "subCategoryId": "6afbea48b7ba8bdbcd974385",
      "model": "Hero Splendor",
      "wholesalerTaxInvoicePrice": 450,
      "wholesalerDeliveryNotePrice": 400,
      "retailerTaxInvoicePrice": 600,
      "retailerDeliveryNotePrice": 550,
      "tax": 18,
      "unitPerBox": 2,
      "hsnCode": "8708",
      "isVisible": true,
      "createdAt": "2026-11-17T06:00:00.000Z"
    }
  ]
}
```

---

### 5.3 Get Admin Product by ID
- **Endpoint:** `GET /api/admin/products/getProductById/:id`
- **Description:** Returns product details including the complete pricing matrix calculated across Wholesaler & Retailer tax invoices and delivery memos.
- **Path Parameter:** `id` (Product ObjectId)

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "product fetch successfull",
  "data": {
    "_id": "6afbefd2b7ba8bdbcd9744a3",
    "name": "Brembo Premium Ceramic Brake Pad",
    "brand": "Brembo",
    "brandId": "6afb09912e489cc4aec097e1",
    "category": "brake systems",
    "categoryId": "68bbd31f5fa8efb21b480c5c",
    "subCategory": "Brake Pads",
    "subCategoryId": "6afbea48b7ba8bdbcd974385",
    "pricing": {
      "wholesaler": {
        "taxInvoice": { "rate": 450, "discount": 10, "final": 405 },
        "deliveryNote": { "rate": 400, "discount": 10, "final": 360 }
      },
      "retailer": {
        "taxInvoice": { "rate": 600, "discount": 5, "final": 570 },
        "deliveryNote": { "rate": 550, "discount": 5, "final": 522.5 }
      }
    }
  }
}
```

---

### 5.4 Update Product by ID
- **Endpoint:** `PUT /api/admin/products/updateProduct/:id`
- **Description:** Updates any product attributes (brand, category, subcategory, pricing, image additions/removals).
- **Content-Type:** `multipart/form-data`

#### Path Parameter
| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `id` | String | **Yes** | Product ObjectId |

#### Request Body (`multipart/form-data`)
| Field | Type | Description |
| :--- | :--- | :--- |
| `name` | String | Updated title |
| `brand` | String | Updated brand name |
| `brandId` | String | Updated brand ObjectId |
| `category` | String | Updated category name |
| `categoryId` | String | Updated category ObjectId |
| `subCategory` | String | Updated subcategory name |
| `subCategoryId`| String | Updated subcategory ObjectId |
| `existingImages`| JSON String | Array of existing image URLs retained (`"[\"http://...\"]"`) |
| `image` | Binary Files | Additional newly uploaded image files |
| Pricing fields | Number | Any updated rate or discount numbers |

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Product updated successfully",
  "data": {
    "_id": "6afbefd2b7ba8bdbcd9744a3",
    "name": "Brembo Premium Ceramic Brake Pad (V2)",
    "brand": "Brembo",
    "brandId": "6afb09912e489cc4aec097e1",
    "category": "brake systems",
    "categoryId": "68bbd31f5fa8efb21b480c5c",
    "subCategory": "Brake Pads",
    "subCategoryId": "6afbea48b7ba8bdbcd974385",
    "wholesalerTaxInvoicePrice": 460,
    "retailerTaxInvoicePrice": 620
  }
}
```

---

### 5.5 Toggle App Visibility
- **Endpoint:** `PUT /api/admin/products/makeProductVisibleOrHiddenForApp/:id`
- **Description:** Toggles the `isVisible` boolean state of a product. Hidden products are excluded from the mobile app catalog.
- **Path Parameter:** `id` (Product ObjectId)

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Product visibility updated to hidden",
  "data": {
    "_id": "6afbefd2b7ba8bdbcd9744a3",
    "isVisible": false
  }
}
```

---

### 5.6 Delete Product by ID
- **Endpoint:** `DELETE /api/admin/products/deleteProduct/:id`
- **Description:** Permanently deletes a product and removes its associated reviews.
- **Path Parameter:** `id` (Product ObjectId)

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Product deleted successfully"
}
```

---

### 5.7 Get Customer / User Products (App Catalog)
- **Endpoints:**
  - `GET /api/user/products/getProducts`
  - `GET /api/user/products/getProducts/:userId`
- **Description:** App-facing product catalog. Dynamically resolves prices according to the customer's account type (`wholesaler` vs `retailer`). Excludes items marked `isVisible: false`.

#### Query Parameters
| Parameter | Type | Description |
| :--- | :--- | :--- |
| `userId` | String | Customer ObjectId (or passed in path) to resolve customer tier |
| `brand` / `brandId` | String | Filter by Brand |
| `category` / `categoryId` | String | Filter by Category |
| `subCategory` / `subCategoryId` | String | Filter by Subcategory |
| `search` / `q` | String | Keyword search across product name, model, specs |
| `minPrice` / `maxPrice` | Number | Price range filter |
| `sort` | String | `'lowprice'`, `'highprice'`, `'toprated'`, `'bestoffer'`, `'newest'` |
| `page` / `limit` | Integer | Pagination parameters |

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "currentPage": 1,
  "totalProducts": 42,
  "totalPages": 5,
  "data": [
    {
      "_id": "6afbefd2b7ba8bdbcd9744a3",
      "name": "Brembo Premium Ceramic Brake Pad",
      "brand": "Brembo",
      "category": "brake systems",
      "subCategory": "Brake Pads",
      "price": 450,
      "discount": 10,
      "totalAmountWithTax": 405,
      "discountedPrice": 405,
      "averageRating": 4.8,
      "reviewCount": 16,
      "image": ["https://res.cloudinary.com/.../pad1.jpg"]
    }
  ]
}
```

---

### 5.8 Get Customer Product Details by ID
- **Endpoints:**
  - `GET /api/user/products/getProductById/:id`
  - `GET /api/user/products/getProductById/:id/:userId`
- **Description:** Detailed mobile product view with reviews, rating breakdown, stock status, and shareable deep link.

#### Success Response (`200 OK`)
```json
{
  "success": true,
  "data": {
    "_id": "6afbefd2b7ba8bdbcd9744a3",
    "name": "Brembo Premium Ceramic Brake Pad",
    "brand": "Brembo",
    "brandId": "6afb09912e489cc4aec097e1",
    "category": "brake systems",
    "categoryId": "68bbd31f5fa8efb21b480c5c",
    "subCategory": "Brake Pads",
    "subCategoryId": "6afbea48b7ba8bdbcd974385",
    "price": 600,
    "discount": 5,
    "totalAmountWithTax": 570,
    "amount": 570,
    "shareableLink": "https://neargud-be.onrender.com/api/admin/products/getProductById/6afbefd2b7ba8bdbcd9744a3",
    "image": ["https://res.cloudinary.com/.../pad1.jpg"]
  }
}
```

---

## 6. Supplier Products & Migration Endpoints

For managing supplier catalog items and converting them into customer-facing products.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/admin/products/addProductForSupplier` | Adds an item to the supplier catalog |
| `GET` | `/api/admin/products/getProductsForSupplier` | Paginated supplier catalog |
| `GET` | `/api/admin/products/getProductByIdForSupplier/:id` | Single supplier product details |
| `PUT` | `/api/admin/products/updateProductForSupplier/:id` | Edit supplier product |
| `DELETE` | `/api/admin/products/deleteProductForSupplier/:id` | Delete supplier product |
| `POST` | `/api/admin/products/transfer-supplier-product/:id` | Transfers supplier product to customer catalog with pricing |
| `GET` | `/api/admin/products/getProductsCategoriesForSupplier` | Distinct categories for supplier items |

---

## 7. HTTP Status Code Quick Reference

| Status Code | Meaning | Typical Scenario |
| :--- | :--- | :--- |
| `200 OK` | Success | Records retrieved or updated successfully |
| `201 Created` | Created | New Category, Subcategory, Brand, or Product added |
| `400 Bad Request` | Client Error | Missing required fields, invalid ObjectId, duplicate name, or blocked deletion (linked items exist) |
| `404 Not Found` | Not Found | Target ID does not exist in database |
| `500 Server Error` | Server Exception | Uncaught runtime error or database communication failure |

