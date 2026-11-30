# Customer App 4-Screen Catalog Browsing Integration Guide
## (Brands ➔ Categories ➔ Subcategories ➔ Products)

This guide provides technical specifications, sequence flows, data contracts, dummy responses, and UI integration rules for mobile app developers (Flutter, React Native, Android/iOS) implementing the 4-stage hierarchical catalog flow:

```
┌─────────────────┐       ┌────────────────────┐       ┌───────────────────────┐       ┌──────────────────────┐
│    Screen 1     │  ──>  │      Screen 2      │  ──>  │       Screen 3        │  ──>  │       Screen 4       │
│  All Brands     │       │  Brand Categories  │       │ Category Subcategories│       │   Products Listing   │
│ (Brand Listing) │       │ (Brand's Categories│       │ (Types & Components)  │       │(Filters, Sort, Search│
└─────────────────┘       └────────────────────┘       └───────────────────────┘       └──────────────────────┘
```

---

## 1. System Architecture & Navigation Flow

The catalog follows an intuitive top-down hierarchy. Each screen acts as a funnel to narrow down products quickly:

```mermaid
flowchart TD
    S1["Screen 1: Brands Directory\nAPI: GET /api/public/catalog/brands\n• Brand Logo\n• Brand Name\n• Product Count"]
    S2["Screen 2: Categories by Brand\nAPI: GET /api/public/catalog/categories?brandId={brandId}\n• Category Icon\n• Category Name\n• Product Count"]
    S3["Screen 3: Subcategories by Category\nAPI: GET /api/public/catalog/subcategories?categoryId={categoryId}\n• Subcategory Icon & Name\n• 'View All' Category Products option"]
    S4["Screen 4: Products Listing\nAPI: GET /api/user/products/getProducts/{userId}\n?brandId={brandId}&categoryId={categoryId}&subCategoryId={subCategoryId}\n• Multi-Tier Wholesaler / Retailer Pricing\n• Sort, Model Filter, Search, Pagination"]

    S1 -->|"Navigate with: brandId, brandName"| S2
    S2 -->|"Navigate with: brandId, brandName, categoryId, categoryName"| S3
    S3 -->|"Navigate with: brandId, categoryId, subCategoryId"| S4
```

---

## 2. API Endpoints Quick Reference

| Screen # | Screen Purpose | HTTP Method & Route | Mandatory Query / Path Params | Key Optional Filters |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **All Brands** | `GET /api/public/catalog/brands` | None (Public) | `search`, `page`, `limit` (default: 50) |
| **2** | **Categories for Brand** | `GET /api/public/catalog/categories` | `brandId={brandId}` | `search`, `page`, `limit` (default: 50) |
| **3** | **Subcategories for Category** | `GET /api/public/catalog/subcategories` | `categoryId={categoryId}` | `search`, `page`, `limit` (default: 50) |
| **4** | **Products Listing** | `GET /api/user/products/getProducts/:userId` | `userId` (in Path or Query) | `brandId`, `categoryId`, `subCategoryId`, `sort`, `search`, `model`, `minPrice`, `maxPrice`, `page`, `limit` |

> **Base URLs:**
> - Production: `https://mechanical-project-be.onrender.com`
> - Local Dev: `http://localhost:8000`

---

## 3. Screen-by-Screen Detailed Integration Specifications

---

### 3.1 Screen 1: Brands Directory (`BrandsScreen`)

Displays an interactive grid or list of all component and spare parts manufacturers (e.g. *Brembo*, *Bosch*, *Castrol*, *Fortune*).

* **URL:** `GET https://mechanical-project-be.onrender.com/api/public/catalog/brands`
* **Alias:** `GET https://mechanical-project-be.onrender.com/api/user/brands`
* **Auth Required:** No (Public endpoint)

#### Query Parameters:
| Parameter | Type | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `page` | Integer | No | `1` | Page number |
| `limit` | Integer | No | `50` | Brands per page |
| `search` | String | No | - | Keyword search matching brand name |

#### Sample Response (`200 OK`):
```json
{
  "success": true,
  "message": "Brands fetched successfully",
  "data": [
    {
      "_id": "6afb09912e489cc4aec097e1",
      "name": "Brembo",
      "image": "https://res.cloudinary.com/.../brembo_logo.png",
      "categoryIds": [
        "68bbd31f5fa8efb21b480c5c",
        "68bbd3205fa8efb21b480c60"
      ],
      "categories": [
        { "categoryId": "68bbd31f5fa8efb21b480c5c", "categoryName": "brake systems" },
        { "categoryId": "68bbd3205fa8efb21b480c60", "categoryName": "performance parts" }
      ],
      "productCount": 14
    },
    {
      "_id": "6afb09912e489cc4aec097e9",
      "name": "Fortune",
      "image": "https://res.cloudinary.com/.../fortune_logo.png",
      "categoryIds": ["68bbd31f5fa8efb21b480c70"],
      "productCount": 26
    }
  ],
  "total": 18,
  "currentPage": 1,
  "totalPages": 1
}
```

#### Navigation Action:
When user taps a Brand card:
```dart
Navigator.pushNamed(context, '/categories', arguments: {
  'brandId': brand['_id'],
  'brandName': brand['name'],
  'brandImage': brand['image'],
});
```

---

### 3.2 Screen 2: Categories by Brand (`CategoriesScreen`)

Displays only the product categories that belong to or have active products under the selected Brand.

* **URL:** `GET https://mechanical-project-be.onrender.com/api/public/catalog/categories`
* **Dedicated Route Alias:** `GET https://mechanical-project-be.onrender.com/api/public/catalog/categories/byBrand/:brandId`
* **Auth Required:** No (Public endpoint)

#### Query Parameters:
| Parameter | Type | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `brandId` | String | **Yes** | - | 24-character Brand ObjectId |
| `search` | String | No | - | Keyword search matching category name |
| `page` | Integer | No | `1` | Page number |
| `limit` | Integer | No | `50` | Categories per page |

#### Sample Request:
```http
GET /api/public/catalog/categories?brandId=6afb09912e489cc4aec097e1&limit=50 HTTP/1.1
Host: mechanical-project-be.onrender.com
```

#### Sample Response (`200 OK`):
```json
{
  "success": true,
  "message": "Categories fetched successfully",
  "data": [
    {
      "_id": "68bbd31f5fa8efb21b480c5c",
      "name": "Brake Systems",
      "image": "https://res.cloudinary.com/.../brake_systems.png",
      "productCount": 14,
      "createdAt": "2026-11-16T10:00:00.000Z"
    },
    {
      "_id": "68bbd3205fa8efb21b480c60",
      "name": "Performance Parts",
      "image": "https://res.cloudinary.com/.../performance.png",
      "productCount": 5,
      "createdAt": "2026-11-16T11:00:00.000Z"
    }
  ],
  "total": 2,
  "currentPage": 1,
  "totalPages": 1
}
```

#### UI Rules & App Bar:
* Set App Bar Title: `"[brandName] Categories"` (e.g. *"Brembo Categories"*).
* Display product count badge on each category card.

#### Navigation Action:
When user taps a Category card:
```dart
Navigator.pushNamed(context, '/subcategories', arguments: {
  'brandId': args['brandId'],
  'brandName': args['brandName'],
  'categoryId': category['_id'],
  'categoryName': category['name'],
});
```

---

### 3.3 Screen 3: Subcategories Screen (`SubcategoriesScreen`)

Refines the selected Category into specific item types (e.g., *Category: Brake Systems* $\rightarrow$ *Subcategories: Brake Pads, Brake Shoes, Brake Discs*).

* **URL:** `GET https://mechanical-project-be.onrender.com/api/public/catalog/subcategories`
* **Route Alias:** `GET https://mechanical-project-be.onrender.com/api/public/catalog/subcategories/:categoryId`
* **Auth Required:** No (Public endpoint)

#### Query Parameters:
| Parameter | Type | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `categoryId` | String | **Yes** | - | 24-char parent Category ObjectId |
| `search` | String | No | - | Search subcategory name |
| `page` | Integer | No | `1` | Page number |
| `limit` | Integer | No | `50` | Subcategories per page |

#### Sample Request:
```http
GET /api/public/catalog/subcategories?categoryId=68bbd31f5fa8efb21b480c5c HTTP/1.1
Host: mechanical-project-be.onrender.com
```

#### Sample Response (`200 OK`):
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
      "image": "https://res.cloudinary.com/.../brake_pads.png",
      "productCount": 8
    },
    {
      "_id": "6afbea58b7ba8bdbcd974390",
      "name": "Brake Shoes",
      "categoryId": "68bbd31f5fa8efb21b480c5c",
      "categoryName": "brake systems",
      "image": "https://res.cloudinary.com/.../brake_shoes.png",
      "productCount": 6
    }
  ],
  "count": 2,
  "total": 2
}
```

#### Essential UX Rule (View All Button):
At the top of Screen 3, include an option:
> **"View All [categoryName] Products"** (e.g. *"View All Brake Systems"*).
> Tapping this button navigates to Screen 4 with `brandId` and `categoryId`, leaving `subCategoryId` blank so the user can see all products in that category.

#### Navigation Action:
When user taps a Subcategory card:
```dart
Navigator.pushNamed(context, '/products', arguments: {
  'brandId': args['brandId'],
  'brandName': args['brandName'],
  'categoryId': args['categoryId'],
  'categoryName': args['categoryName'],
  'subCategoryId': subCategory['_id'],
  'subCategoryName': subCategory['name'],
});
```

---

### 3.4 Screen 4: Products Listing Screen (`ProductsListScreen`)

Displays the filtered products with complete multi-tier wholesaler/retailer pricing, keyword search, price sliders, model filters, and multi-option sorting.

* **Primary Endpoint (User Dynamic Tier Pricing):**
  `GET https://mechanical-project-be.onrender.com/api/user/products/getProducts/:userId`
* **Public Alternative (Guest / Browsing):**
  `GET https://mechanical-project-be.onrender.com/api/public/catalog/products`

#### Comprehensive Query Parameters:

| Parameter | Type | Required | Values & Description |
| :--- | :--- | :---: | :--- |
| `userId` | String | **Yes** | Logged-in Customer ID (in URL path or query). Resolves Wholesaler vs Retailer tier pricing automatically. |
| `brandId` | String | No | Target Brand ObjectId (from Screen 1). |
| `categoryId` | String | No | Target Category ObjectId (from Screen 2). |
| `subCategoryId` | String | No | Target Subcategory ObjectId (from Screen 3). |
| `page` | Integer | No | Page number for infinite scroll / pagination (default: `1`). |
| `limit` | Integer | No | Number of products per page (default: `10` or `12`). |
| `sort` | String | No | Sort parameter:<br>• `lowprice` - Price: Low to High<br>• `highprice` - Price: High to Low<br>• `newest` - Latest Arrivals first (default)<br>• `toprated` - Highest Customer Rating first<br>• `bestoffer` - Highest Discount % first |
| `search` / `q` | String | No | Search keyword across Product Name, Model, Category, Specs. |
| `model` | String | No | Vehicle / Machine model filter (e.g., `Splendor`, `Pulsar 150`, `Activa`). |
| `minPrice` | Number | No | Filter items where price $\ge$ `minPrice`. |
| `maxPrice` | Number | No | Filter items where price $\le$ `maxPrice`. |

#### Sample Request:
```http
GET /api/user/products/getProducts/684541b8b25c0fd4c999bf88?brandId=6afb09912e489cc4aec097e1&categoryId=68bbd31f5fa8efb21b480c5c&subCategoryId=6afbea48b7ba8bdbcd974385&page=1&limit=10&sort=lowprice HTTP/1.1
Host: mechanical-project-be.onrender.com
```

#### Sample Response (`200 OK`):
```json
{
  "success": true,
  "currentPage": 1,
  "totalProducts": 8,
  "totalPages": 1,
  "limit": 10,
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
      "model": "Hero Splendor / Passion Pro",
      "hsnCode": "8708",
      "unitPerBox": 2,
      "price": 600,
      "discount": 10,
      "totalAmountWithTax": 540,
      "totalAmountWithOutTax": 500,
      "discountedPrice": 540,
      "formattedPrice": "600.00",
      "displayPrice": "₹540.00",
      "averageRating": 4.8,
      "reviewCount": 16,
      "isVisible": true,
      "image": [
        "https://res.cloudinary.com/.../pad1.jpg",
        "https://res.cloudinary.com/.../pad2.jpg"
      ]
    }
  ]
}
```

---

## 4. UI / UX Best Practices for Mobile Developers

### 4.1 Breadcrumb Filter Bar (Screen 4 Header)
Render a horizontal scrollable chip bar above the product list:

```
┌────────────────────────────────────────────────────────┐
│ [Brand: Brembo ✕]  [Category: Brakes ✕]  [Pads ✕]       │
└────────────────────────────────────────────────────────┘
```
* Tapping `✕` on `[Pads ✕]` clears `subCategoryId` and refetches products for `Brembo + Brakes`.
* Tapping `✕` on `[Category: Brakes ✕]` clears category and shows all `Brembo` products.

### 4.2 Sort Bottom Sheet Implementation
Provide a quick bottom modal sheet with clean icons:

```dart
void showSortBottomSheet(BuildContext context) {
  showModalBottomSheet(
    context: context,
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
    builder: (ctx) => Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        ListTile(
          leading: Icon(Icons.arrow_upward, color: Colors.green),
          title: Text("Price: Low to High"),
          onTap: () => applySort("lowprice"),
        ),
        ListTile(
          leading: Icon(Icons.arrow_downward, color: Colors.red),
          title: Text("Price: High to Low"),
          onTap: () => applySort("highprice"),
        ),
        ListTile(
          leading: Icon(Icons.star, color: Colors.amber),
          title: Text("Customer Rating"),
          onTap: () => applySort("toprated"),
        ),
        ListTile(
          leading: Icon(Icons.local_offer, color: Colors.orange),
          title: Text("Best Offers (% Off)"),
          onTap: () => applySort("bestoffer"),
        ),
        ListTile(
          leading: Icon(Icons.access_time, color: Colors.blue),
          title: Text("Newest Arrivals"),
          onTap: () => applySort("newest"),
        ),
      ],
    ),
  );
}
```

### 4.3 Infinite Scroll (Pagination) Handler
```dart
ScrollController _scrollController = ScrollController();

@override
void initState() {
  super.initState();
  _scrollController.addListener(() {
    if (_scrollController.position.pixels >= _scrollController.position.maxScrollExtent * 0.85) {
      if (!isLoadingMore && currentPage < totalPages) {
        fetchProducts(page: currentPage + 1);
      }
    }
  });
}
```

### 4.4 Product Card UI Components
Each product card should display:
* **Image:** `item.image[0]` (with a fallback placeholder).
* **Title:** `item.name`.
* **Vehicle Compatibility:** `item.model` badge (e.g. `Hero Splendor`).
* **Pricing Block:**
  * Selling Price: `₹${item.totalAmountWithTax}` (Bold, Green).
  * Original Price (if `discount > 0`): `₹${item.price}` (Strikethrough).
  * Discount Tag: `${item.discount}% OFF`.
* **Add to Cart Button:** Calls `POST /api/user/cart/addProduct` with `{ productId: item._id, quantity: 1 }`.

---

## 5. Mobile Developer Verification Checklist

| # | Check Item | Expected Behavior | Status |
| :-: | :--- | :--- | :-: |
| 1 | **Screen 1 (Brands)** | Brands load with logo & product count. Search bar filters brands. | [ ] |
| 2 | **Brand Click** | Passes `brandId` and opens Screen 2. | [ ] |
| 3 | **Screen 2 (Categories)** | Calls `/api/public/catalog/categories?brandId={brandId}`. Only linked categories appear. | [ ] |
| 4 | **Category Click** | Passes `brandId` & `categoryId` and opens Screen 3. | [ ] |
| 5 | **Screen 3 (Subcategories)** | Calls `/api/public/catalog/subcategories?categoryId={categoryId}`. Shows subcategories. | [ ] |
| 6 | **View All Button (Screen 3)** | Opens Screen 4 with `brandId` + `categoryId` (all products in category). | [ ] |
| 7 | **Screen 4 (Products)** | Calls `/api/user/products/getProducts/:userId` with all 3 hierarchy IDs. | [ ] |
| 8 | **Screen 4 (Sorting)** | Changing sort to `lowprice`, `highprice`, `newest` refreshes the list instantly. | [ ] |
| 9 | **Screen 4 (Infinite Scroll)**| Scrolling to bottom triggers `page=2`, `page=3` without resetting existing list. | [ ] |
| 10 | **Empty State** | Displays graceful illustration when no products match. | [ ] |
