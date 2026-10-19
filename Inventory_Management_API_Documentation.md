# Admin Inventory Management API Documentation

> **Base URL:** `{{baseUrl}}/api/admin/inventory`  
> **Target Audience:** Frontend Developers (Admin Panel Web App)  
> **Figma Reference:**
> 1. Screen 1: Inventory Management Table + Stock Adjustment Modal
> 2. Screen 2: Configuration Settings Cards Grid + Configure/Edit Product Modal

---

## 1. Architecture & Business Rules

### 1.1 Sellable Stock vs Damaged Stock Separation
- **`stock` (Sellable Stock):** Represents active inventory available to be sold to customers and retailer shops.
- **`damagedStock` (Unsellable Stock):** Defective, broken, or expired units set aside. They are tracked separately so total physical warehouse counts remain auditable while preventing broken items from being purchased.

### 1.2 The 5 Stock Adjustment Correction Types (Modal in Screen 1)
| Correction Type | Effect on Sellable `stock` | Effect on `damagedStock` | Description |
| :--- | :--- | :--- | :--- |
| **`Stock In`** | ➕ Increases (+quantity) | Unchanged | Fresh shipment arrival from manufacturer/supplier. |
| **`Return`** | ➕ Increases (+quantity) | Unchanged | Returned goods restocked into sellable condition. |
| **`Broken`** | ➖ Decreases (-quantity) | ➕ Increases (+quantity) | Goods physically broken during handling; moved to damaged inventory. |
| **`Damaged`** | ➖ Decreases (-quantity) | ➕ Increases (+quantity) | Goods discovered leaking, damaged or expired; moved to damaged inventory. |
| **`Stock Out`** | ➖ Decreases (-quantity) | Unchanged | Manual write-off, internal transfer, or sample dispatch. |

*Validation Rule:* For `Broken`, `Damaged`, and `Stock Out`, if the requested `quantity > stock`, the API rejects with HTTP `400 Bad Request` and message: `"Cannot mark X item(s) as Damaged. Only Y item(s) currently available in stock."`

### 1.3 Dynamic Stock Status & Badge Coloring
Stock status is dynamically computed on every query using `stock` and `minSafetyStock`:
| Status | Condition | Figma Color | Badge Text | Background Hex | Text Hex |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`Out of Stock`** | `stock <= 0` | 🔴 Red | `Out of Stock` | `#FCE8E6` | `#C5221F` |
| **`Low Stock`** | `stock > 0` AND `stock <= minSafetyStock` | 🟠 Orange | `Low Stock` | `#FEF7E0` | `#B06000` |
| **`Available`** | `stock > minSafetyStock` (or minSafetyStock is null) | 🟢 Green | `Available` | `#E6F4EA` | `#137333` |

---

## 2. API Endpoints Overview

| # | Endpoint | Method | Purpose | Screen |
|---|---|---|---|---|
| 1 | `/api/admin/inventory` | `GET` | Inventory Table List with Search, Filter & Pagination | Screen 1 (Table) |
| 2 | `/api/admin/inventory/adjust` | `POST` | Stock Adjustment (Return, Broken, Damaged, Stock In, Stock Out) | Screen 1 (Modal) |
| 3 | `/api/admin/inventory/configurations` | `GET` | Configured Minimum Safety Stock Cards Grid | Screen 2 (Cards) |
| 4 | `/api/admin/inventory/configurations` | `POST` | Configure Minimum Safety Stock for a Product | Screen 2 (Modal Add) |
| 5 | `/api/admin/inventory/configurations/:productId` | `PUT` | Edit / Update Minimum Safety Stock | Screen 2 (Modal Edit) |
| 6 | `/api/admin/inventory/configurations/:productId` | `DELETE` | Remove Safety Stock Configuration | Screen 2 (Card Delete) |
| 7 | `/api/admin/inventory/form/categories` | `GET` | Distinct categories list for dropdown filter | Common / Modals |
| 8 | `/api/admin/inventory/form/products` | `GET` | Product dropdown list filtered by category | Screen 2 (Modal) |
| 9 | `/api/admin/inventory/logs/:productId?` | `GET` | Audit Trail of all adjustments with timestamps | Audit / History |

---

## 3. Detailed Endpoint Specifications

### 3.1 Inventory Table List (Screen 1)
Fetches the main inventory table matching Figma columns: `SR. No.`, `Product Name` (with image thumbnail), `Category`, `Price`, `Stock`, `Status` (Badge), and `Action`.

- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/admin/inventory`
- **Query Parameters:**
  - `page` (optional, default: `1`): Page number
  - `limit` (optional, default: `10`): Items per page
  - `search` (optional): Case-insensitive search on product name, model, or category
  - `category` (optional): Filter by exact category (e.g. `engine oil`, `air filters`)
  - `status` (optional): Filter by status: `Available`, `Low Stock`, or `Out of Stock`

#### Example Request:
```http
GET {{baseUrl}}/api/admin/inventory?page=1&limit=10&search=Castrol&status=Available
```

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "message": "Inventory list retrieved successfully",
  "pagination": {
    "totalRecords": 1,
    "currentPage": 1,
    "totalPages": 1,
    "limit": 10,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "data": [
    {
      "srNo": 1,
      "_id": "692069dd3f241331a17bee4c",
      "name": "Castrol Activ 4T 20W-40 900ml",
      "image": "https://res.cloudinary.com/di2uufflb/image/upload/v1792136865/Mechanical-App-Project/castrol.jpg",
      "category": "engine oil",
      "price": 499,
      "formattedPrice": "₹ 499",
      "stock": 50,
      "damagedStock": 2,
      "minSafetyStock": 15,
      "status": "Available",
      "badge": {
        "text": "Available",
        "color": "green",
        "bgHex": "#E6F4EA",
        "textHex": "#137333"
      },
      "isConfigured": true,
      "createdAt": "2026-10-15T09:22:15.123Z"
    }
  ]
}
```

---

### 3.2 Stock Adjustment (Screen 1 Modal)
Adjusts stock quantity for a selected product and automatically logs an immutable audit trail entry.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/admin/inventory/adjust`
- **Headers:** `Content-Type: application/json`

#### Request Body:
```json
{
  "productId": "692069dd3f241331a17bee4c",
  "correction": "Stock In",
  "quantity": 25,
  "remarks": "Received fresh batch from supplier"
}
```

#### Field Specifications:
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `productId` | `String` | Yes | Valid 24-character MongoDB ObjectId |
| `correction` | `String` | Yes | Enum: `"Return"`, `"Broken"`, `"Damaged"`, `"Stock In"`, `"Stock Out"` |
| `quantity` | `Number` | Yes | Positive integer greater than 0 |
| `remarks` | `String` | No | Optional reason or notes |

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "message": "Stock successfully adjusted for 'Castrol Activ 4T 20W-40 900ml' (Stock In: 25)",
  "data": {
    "productId": "692069dd3f241331a17bee4c",
    "productName": "Castrol Activ 4T 20W-40 900ml",
    "correction": "Stock In",
    "actionType": "addition",
    "adjustedQuantity": 25,
    "previousStock": 50,
    "currentStock": 75,
    "damagedStock": 2,
    "minSafetyStock": 15,
    "status": "Available",
    "badge": {
      "text": "Available",
      "color": "green",
      "bgHex": "#E6F4EA",
      "textHex": "#137333"
    },
    "logId": "6ad5e55cacd8867705ad95e2",
    "adjustedAt": "2026-10-19T09:39:40.133Z"
  }
}
```

#### Error Response Example (`400 Bad Request` - Insufficient stock for Damaged):
```json
{
  "success": false,
  "message": "Cannot mark 20 item(s) as Damaged. Only 5 item(s) currently available in stock."
}
```

---

### 3.3 Configuration Settings Cards Grid (Screen 2)
Displays the grid of cards for products configured with safety stock thresholds.

- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/admin/inventory/configurations`
- **Query Parameters:**
  - `page` (optional, default: `1`): Page number
  - `limit` (optional, default: `12`): Cards per page
  - `search` (optional): Search by product name or category
  - `category` (optional): Filter by category

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "message": "Configured products retrieved successfully",
  "pagination": {
    "totalRecords": 8,
    "currentPage": 1,
    "totalPages": 1,
    "limit": 12,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "data": [
    {
      "_id": "692069dd3f241331a17bee4c",
      "productId": "692069dd3f241331a17bee4c",
      "productName": "Castrol Activ 4T 20W-40 900ml",
      "category": "engine oil",
      "minSafetyStock": 15,
      "currentStock": 10,
      "status": "Low Stock",
      "badge": {
        "text": "Low Stock",
        "color": "orange",
        "bgHex": "#FEF7E0",
        "textHex": "#B06000"
      },
      "image": "https://res.cloudinary.com/di2uufflb/image/upload/v1792136865/Mechanical-App-Project/castrol.jpg",
      "updatedAt": "2026-10-19T09:40:00.000Z"
    }
  ]
}
```

---

### 3.4 Configure Minimum Safety Stock (Screen 2 Modal - Add)
Adds or sets minimum safety stock threshold for a product.

- **Method:** `POST`
- **URL:** `{{baseUrl}}/api/admin/inventory/configurations`
- **Headers:** `Content-Type: application/json`

#### Request Body:
```json
{
  "productId": "692069dd3f241331a17bee4c",
  "minSafetyStock": 20
}
```

#### Success Response (`201 Created`):
```json
{
  "success": true,
  "message": "Configuration saved for 'Castrol Activ 4T 20W-40 900ml' (Minimum Safety Stock: 20)",
  "data": {
    "_id": "692069dd3f241331a17bee4c",
    "productId": "692069dd3f241331a17bee4c",
    "productName": "Castrol Activ 4T 20W-40 900ml",
    "category": "engine oil",
    "minSafetyStock": 20,
    "currentStock": 50,
    "status": "Available",
    "badge": {
      "text": "Available",
      "color": "green",
      "bgHex": "#E6F4EA",
      "textHex": "#137333"
    },
    "isConfigured": true
  }
}
```

---

### 3.5 Edit Safety Stock Configuration (Screen 2 Modal - Update)
Updates the minimum safety stock quantity for a configured product.

- **Method:** `PUT`
- **URL:** `{{baseUrl}}/api/admin/inventory/configurations/:productId`
- **Headers:** `Content-Type: application/json`

#### Request Body:
```json
{
  "minSafetyStock": 25
}
```

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "message": "Configuration updated for 'Castrol Activ 4T 20W-40 900ml'",
  "data": {
    "_id": "692069dd3f241331a17bee4c",
    "productId": "692069dd3f241331a17bee4c",
    "productName": "Castrol Activ 4T 20W-40 900ml",
    "category": "engine oil",
    "minSafetyStock": 25,
    "currentStock": 50,
    "status": "Available",
    "badge": {
      "text": "Available",
      "color": "green",
      "bgHex": "#E6F4EA",
      "textHex": "#137333"
    }
  }
}
```

---

### 3.6 Delete Safety Stock Configuration (Screen 2 Card Delete Icon)
Removes the safety stock threshold for a product, removing it from the configuration cards view.

- **Method:** `DELETE`
- **URL:** `{{baseUrl}}/api/admin/inventory/configurations/:productId`

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "message": "Configuration removed for 'Castrol Activ 4T 20W-40 900ml'",
  "data": {
    "productId": "692069dd3f241331a17bee4c",
    "productName": "Castrol Activ 4T 20W-40 900ml",
    "minSafetyStock": null,
    "isConfigured": false
  }
}
```

---

### 3.7 Form Helper: Categories Dropdown
Fetches the list of all distinct product categories in the system for dropdown selection.

- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/admin/inventory/form/categories`

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "message": "Categories fetched successfully",
  "data": [
    "air filters",
    "break shoe",
    "control cable",
    "coolant",
    "engine oil",
    "gear oil",
    "grease"
  ]
}
```

---

### 3.8 Form Helper: Products Dropdown By Category (For Screen 2 Add Modal)
Provides products for the dropdown in the "Configure Product" modal.

- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/admin/inventory/form/products`
- **Query Parameters:**
  - `category` (optional): Filter products belonging to a category
  - `unconfiguredOnly` (optional, boolean `true`/`false`): Pass `true` to only show products not yet configured

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "message": "Products dropdown fetched successfully",
  "data": [
    {
      "_id": "692069dd3f241331a17bee4c",
      "name": "Castrol Activ 4T 20W-40 900ml",
      "category": "engine oil",
      "price": 499,
      "stock": 50,
      "minSafetyStock": null,
      "isConfigured": false
    }
  ]
}
```

---

### 3.9 Audit Trail / Adjustment Logs
View immutable audit logs for stock adjustments.

- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/admin/inventory/logs` (or `{{baseUrl}}/api/admin/inventory/logs/:productId`)
- **Query Parameters:**
  - `page` (optional, default: `1`)
  - `limit` (optional, default: `20`)

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "message": "Inventory adjustment logs retrieved successfully",
  "pagination": {
    "totalRecords": 15,
    "currentPage": 1,
    "totalPages": 1,
    "limit": 20,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "data": [
    {
      "_id": "6ad5e55cacd8867705ad95e2",
      "productId": "692069dd3f241331a17bee4c",
      "productName": "Castrol Activ 4T 20W-40 900ml",
      "correctionType": "Stock In",
      "actionType": "addition",
      "quantity": 25,
      "previousStock": 50,
      "newStock": 75,
      "previousDamagedStock": 2,
      "newDamagedStock": 2,
      "remarks": "Received fresh batch from supplier",
      "adjustedByName": "Super Admin",
      "createdAt": "2026-10-19T09:39:40.133Z"
    }
  ]
}
```

---

## 4. Frontend TypeScript Types (Ready to Copy-Paste)

```typescript
export type CorrectionType = 'Return' | 'Broken' | 'Damaged' | 'Stock In' | 'Stock Out';

export type StockStatus = 'Available' | 'Low Stock' | 'Out of Stock';

export interface StatusBadge {
  text: StockStatus;
  color: 'green' | 'orange' | 'red' | 'gray';
  bgHex: string;
  textHex: string;
}

export interface InventoryItem {
  srNo: number;
  _id: string;
  name: string;
  image: string | null;
  category: string;
  price: number;
  formattedPrice: string;
  stock: number;
  damagedStock: number;
  minSafetyStock: number | null;
  status: StockStatus;
  badge: StatusBadge;
  isConfigured: boolean;
  createdAt: string;
}

export interface AdjustStockPayload {
  productId: string;
  correction: CorrectionType;
  quantity: number;
  remarks?: string;
}

export interface SafetyStockConfigCard {
  _id: string;
  productId: string;
  productName: string;
  category: string;
  minSafetyStock: number;
  currentStock: number;
  status: StockStatus;
  badge: StatusBadge;
  image: string | null;
  updatedAt: string;
}
```

---

## 5. Frontend React / Axios Integration Example

```javascript
import axios from 'axios';

const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:8000',
});

// 1. Fetch Inventory Table List
export const fetchInventoryList = async ({ page = 1, limit = 10, search = '', category = '', status = '' }) => {
  const { data } = await api.get('/api/admin/inventory', {
    params: { page, limit, search, category, status }
  });
  return data;
};

// 2. Adjust Stock (Screen 1 Modal)
export const submitStockAdjustment = async ({ productId, correction, quantity, remarks }) => {
  const { data } = await api.post('/api/admin/inventory/adjust', {
    productId,
    correction,
    quantity,
    remarks
  });
  return data;
};

// 3. Fetch Configured Cards (Screen 2)
export const fetchSafetyStockConfigurations = async ({ page = 1, limit = 12, search = '', category = '' }) => {
  const { data } = await api.get('/api/admin/inventory/configurations', {
    params: { page, limit, search, category }
  });
  return data;
};

// 4. Configure / Edit Safety Stock (Screen 2 Modal)
export const saveSafetyStockConfiguration = async ({ productId, minSafetyStock, isEdit = false }) => {
  if (isEdit) {
    const { data } = await api.put(`/api/admin/inventory/configurations/${productId}`, { minSafetyStock });
    return data;
  }
  const { data } = await api.post('/api/admin/inventory/configurations', { productId, minSafetyStock });
  return data;
};

// 5. Delete Safety Stock Configuration (Screen 2 Card Trash Icon)
export const deleteSafetyStockConfiguration = async (productId) => {
  const { data } = await api.delete(`/api/admin/inventory/configurations/${productId}`);
  return data;
};
```
