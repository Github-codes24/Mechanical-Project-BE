# Customer App - Modified & New APIs Documentation

This document covers the updated and newly added APIs for the **Customer Mobile Application**, specifically focusing on:
1. **Product Search & Multi-field Filtering API** (`getProducts`)
2. **Customer Payment History API** (`paymentHistory` - with actual payment receipts, debits, and running balance)
3. **Customer Payment Summary & Ledger API** (`paymentSummary` / `paymentLedger` - exact statement table as seen in Admin Panel)

---

## 📌 Issue Summary & Root Cause

### Why were Order History and Payment History showing identical data?
* **Previous State:** The backend endpoint `GET /api/user/orders/paymentHistory/:userId` was querying the `Order` collection instead of the `Payment` collection. It was merely projecting order fields with a label `"Outstanding Payment"`.
* **The Missing Data:** When a customer made a direct payment (e.g. **₹2,000** online transfer), that entry existed only in the `Payment` collection. Because the endpoint only looked at orders, actual payments made by the customer were **completely invisible** in the app.
* **Resolution:**
  1. Upgraded `paymentHistory` to query the `Payment` collection chronologically, computing the true running balance after every debit (order) and credit (payment).
  2. Maintained backward compatibility: both `payments` and `orders` keys are returned with enriched card items so current mobile UI won't break while immediately showing customer payment cards.
  3. Added a dedicated statement ledger endpoint `paymentSummary` matching the Admin Panel customer ledger table.
  4. Added multi-attribute search and filtering to `getProducts`.

---

## 🌐 Base URL
* **Development:** `http://localhost:8000`
* **Production:** `{{base_url}}` (e.g. `https://your-api-domain.com`)

---

## 📋 Summary of Endpoints

| Category | Method | Endpoint | Description | Mobile Screen |
|---|---|---|---|---|
| **Products** | `GET` | `/api/user/products/getProducts/:userId` | Get products with search, category/type, ID, model, price & sort | **Products / Home Screen Search** |
| **Products** | `GET` | `/api/user/products/getProducts` | Same as above (user ID optional) | **Products / Catalog** |
| **Payment** | `GET` | `/api/user/orders/paymentHistory/:userId` | Customer payment & order card feed with running balance | **Payment Tab -> Payment History** |
| **Payment** | `GET` | `/api/user/orders/paymentSummary/:userId` | Detailed customer payment ledger statement table | **Payment Summary / Ledger Statement** |
| **Payment (Alias)** | `GET` | `/api/user/payment/paymentHistory/:userId` | Alias under `/payment` route | **Payment Tab** |
| **Payment (Alias)** | `GET` | `/api/user/payment/paymentSummary/:userId` | Alias under `/payment` route | **Payment Summary** |

---

# 1. Product Search & Filter API

Retrieves a paginated list of products for a user with comprehensive full-text search and specific attribute filtering.

* **URL:** `/api/user/products/getProducts/:userId`
* **Alias:** `/api/user/products/getProducts`
* **Method:** `GET`
* **Auth Required:** No

### Query Parameters

| Parameter | Type | Required | Description | Example |
|---|---|---|---|---|
| `page` | `Number` | No (Default: `1`) | Current page number | `page=1` |
| `limit` | `Number` | No (Default: `10`) | Items per page | `limit=10` |
| `search` or `searchTitle` or `q` | `String` | No | Global search across product `name`, `model`, `category`, `description`, and `_id` | `search=Fortune` |
| `id` or `productId` | `String` | No | Filter by exact MongoDB `_id` | `id=67054b419b6748ba9779df30` |
| `name` | `String` | No | Case-insensitive regex filter on product name | `name=Air Filter` |
| `model` | `String` | No | Filter by part number / vehicle model | `model=20W40` |
| `type` or `category` | `String` | No | Filter by product category / type | `type=Engine Oil` |
| `minPrice` | `Number` | No | Minimum price threshold | `minPrice=500` |
| `maxPrice` | `Number` | No | Maximum price threshold | `maxPrice=4000` |
| `sort` | `String` | No | Sorting criteria: `lowprice`, `highprice`, `toprated`, `bestoffer`, `newest` | `sort=newest` |

### Example Request
```http
GET /api/user/products/getProducts/6989f2cca3d76313c772beed?page=1&limit=10&search=Fortune&sort=lowprice HTTP/1.1
Host: localhost:8000
```

### Example Response (`200 OK`)
```json
{
  "success": true,
  "data": [
    {
      "_id": "67054b419b6748ba9779df30",
      "name": "Fortune 20W40 4T 900 ml",
      "price": 3127,
      "description": "High performance 4-stroke engine oil",
      "image": [
        "https://res.cloudinary.com/.../fortune_20w40.png"
      ],
      "discount": 0,
      "points": 10,
      "averageRating": 4.5,
      "reviewCount": 8,
      "category": "Engine Oil",
      "model": "20W40",
      "deliveryCharge": 0,
      "oldPrice": 3127,
      "discountedPrice": 3127,
      "isVisible": true,
      "tax": 18,
      "totalAmountWithTax": 3127,
      "totalAmountWithOutTax": 2650
    }
  ],
  "currentPage": 1,
  "totalProducts": 1,
  "totalPages": 1,
  "hasNextPage": false,
  "hasPrevPage": false
}
```

---

# 2. Customer Payment History API (Card Feed)

Returns the chronological transaction history (both **Orders Debited** and **Payments Received**) for a customer, calculating running balances and cumulative totals.

* **URL:** `/api/user/orders/paymentHistory/:userId`
* **Alias:** `/api/user/payment/paymentHistory/:userId`
* **Method:** `GET`
* **Auth Required:** No

> **Developer Note on Backward Compatibility:**
> The response includes both `payments` and `orders` arrays containing the exact same enriched objects. If your existing code renders `response.data.orders.map(...)`, it will continue to work immediately without modification, while also rendering payments made by the customer (e.g. ₹2,000 received).

### Query Parameters

| Parameter | Type | Required | Description | Example |
|---|---|---|---|---|
| `taxType` | `String` | No (Default: `"all"`) | Filter by ledger type: `"all"`, `"withTax"`, or `"withoutTax"` | `taxType=withoutTax` |
| `searchTitle` or `search` | `String` | No | Search by order ID, status (`"outstanding"`, `"completed"`, `"payment"`), payment mode, remark, or product name | `search=Online` |
| `startDate` | `String` | No | Start date filter (`YYYY-MM-DD`) | `startDate=2026-10-01` |
| `endDate` | `String` | No | End date filter (`YYYY-MM-DD`) | `endDate=2026-10-15` |
| `sort` | `String` | No (Default: `"desc"`) | Sort order: `"desc"` (newest first for cards) or `"asc"` | `sort=desc` |
| `page` | `Number` | No (Default: `1`) | Current page | `page=1` |
| `limit` | `Number` | No (Default: `20`) | Items per page | `limit=10` |

### Example Request
```http
GET /api/user/orders/paymentHistory/6989f2cca3d76313c772beed?page=1&limit=10 HTTP/1.1
Host: localhost:8000
```

### Example Response (`200 OK`)
```json
{
  "message": "Payment history retrieved successfully",
  "success": true,
  "summary": {
    "customerName": "Bhimrao automobile",
    "phoneNumber": "9860423678",
    "totalWithTaxOutstanding": 0,
    "totalWithoutTaxOutstanding": 10850,
    "totalOutstandingBalance": 10850,
    "totalPaidAmount": 2000,
    "totalOrderAmount": 12850,
    "filteredTaxType": "all"
  },
  "payments": [
    {
      "_id": "6acf7cd42f2f69d58f4fe201",
      "paymentId": "6acf7cd42f2f69d58f4fe201",
      "orderId": "ORD-MH00804",
      "invoiceNo": "INV-ORD-MH00804",
      "type": "order",
      "orderTotalAmount": 4200,
      "paymentAmount": 0,
      "totalAmount": 4200,
      "balanceRemaining": 10850,
      "totalBalanceRemaining": 10850,
      "paymentMode": "-",
      "taxType": "withoutTax",
      "remark": "",
      "status": "Outstanding Payment",
      "productsName": [
        { "name": "Air Filter Splendor Foam", "id": "6705..." },
        { "name": "Air filter Super splendor", "id": "6706..." }
      ],
      "products": [],
      "effectiveTime": 1791982076809,
      "date": "14 Oct 2026",
      "createdAt": "2026-10-14T12:47:56.809Z",
      "dateIso": "2026-10-14T12:47:56.809Z"
    },
    {
      "_id": "6ac7d969df267b93b6a1889e",
      "paymentId": "6ac7d969df267b93b6a1889e",
      "orderId": "-",
      "invoiceNo": "-",
      "type": "payment",
      "orderTotalAmount": 0,
      "paymentAmount": 2000,
      "totalAmount": 2000,
      "balanceRemaining": 6650,
      "totalBalanceRemaining": 6650,
      "paymentMode": "Online",
      "taxType": "withoutTax",
      "remark": "Online transfer received",
      "status": "Payment Received",
      "productsName": [
        { "name": "Payment Received (Online)", "id": "6ac7d969df267b93b6a1889e" }
      ],
      "products": [],
      "effectiveTime": 1791484200000,
      "date": "08 Oct 2026",
      "createdAt": "2026-10-08T00:00:00.000Z",
      "dateIso": "2026-10-08T00:00:00.000Z"
    },
    {
      "_id": "6ac7d948df267b93b6a18877",
      "paymentId": "6ac7d948df267b93b6a18877",
      "orderId": "ORD-MH00803",
      "invoiceNo": "INV-ORD-MH00803",
      "type": "order",
      "orderTotalAmount": 6000,
      "paymentAmount": 0,
      "totalAmount": 6000,
      "balanceRemaining": 8650,
      "totalBalanceRemaining": 8650,
      "paymentMode": "-",
      "taxType": "withoutTax",
      "remark": "",
      "status": "Outstanding Payment",
      "productsName": [
        { "name": "Fortune 80w90 Gear oil 1 litr", "id": "6703..." }
      ],
      "products": [],
      "effectiveTime": 1791482081969,
      "date": "08 Oct 2026",
      "createdAt": "2026-10-08T17:54:41.969Z",
      "dateIso": "2026-10-08T17:54:41.969Z"
    },
    {
      "_id": "6ac7d7d9df267b93b6a1877e",
      "paymentId": "6ac7d7d9df267b93b6a1877e",
      "orderId": "ORD-MH00802",
      "invoiceNo": "INV-ORD-MH00802",
      "type": "order",
      "orderTotalAmount": 2650,
      "paymentAmount": 0,
      "totalAmount": 2650,
      "balanceRemaining": 2650,
      "totalBalanceRemaining": 2650,
      "paymentMode": "-",
      "taxType": "withoutTax",
      "remark": "",
      "status": "Outstanding Payment",
      "productsName": [
        { "name": "Fortune 20W40 4T 900 ml", "id": "6701..." }
      ],
      "products": [],
      "effectiveTime": 1791481386489,
      "date": "08 Oct 2026",
      "createdAt": "2026-10-08T17:43:06.489Z",
      "dateIso": "2026-10-08T17:43:06.489Z"
    }
  ],
  "orders": [ /* identical to payments array */ ],
  "pagination": {
    "currentPage": 1,
    "totalPages": 1,
    "totalCount": 4,
    "pageSize": 10,
    "hasNextPage": false,
    "hasPrevPage": false
  }
}
```

---

# 3. Customer Payment Summary & Ledger Statement API

Provides the structured statement table matching the **Admin Panel Customer Payment Statement** (`#`, `Date`, `Order Total Amount`, `Payment Amount`, `Balance Remaining`, `Payment Mode`, `Remarks`).

* **URL:** `/api/user/orders/paymentSummary/:userId`
* **Aliases:**
  * `/api/user/orders/paymentLedger/:userId`
  * `/api/user/payment/paymentSummary/:userId`
  * `/api/user/orders/payments/user/:userId`
* **Method:** `GET`
* **Auth Required:** No

### Query Parameters

| Parameter | Type | Required | Description | Example |
|---|---|---|---|---|
| `taxType` | `String` | No (Default: `"all"`) | `"all"`, `"withTax"`, or `"withoutTax"` | `taxType=withoutTax` |
| `startDate` | `String` | No | Start date (`YYYY-MM-DD`) | `startDate=2026-10-01` |
| `endDate` | `String` | No | End date (`YYYY-MM-DD`) | `endDate=2026-10-31` |
| `sort` | `String` | No (Default: `"asc"`) | `"asc"` (chronological oldest to newest) or `"desc"` | `sort=asc` |
| `page` | `Number` | No (Default: `1`) | Current page | `page=1` |
| `limit` | `Number` | No (Default: `50`) | Items per page | `limit=50` |

### Example Request
```http
GET /api/user/orders/paymentSummary/6989f2cca3d76313c772beed?taxType=withoutTax HTTP/1.1
Host: localhost:8000
```

### Example Response (`200 OK`)
```json
{
  "message": "Customer payment statement / ledger retrieved successfully",
  "success": true,
  "summary": {
    "customerName": "Bhimrao automobile",
    "phoneNumber": "9860423678",
    "totalWithTaxOutstanding": 0,
    "totalWithoutTaxOutstanding": 10850,
    "totalOutstandingBalance": 10850,
    "totalPaidAmount": 2000,
    "totalOrderAmount": 12850,
    "filteredTaxType": "withoutTax"
  },
  "ledger": [
    {
      "srNo": 1,
      "_id": "6ac7d7d9df267b93b6a1877e",
      "paymentId": "6ac7d7d9df267b93b6a1877e",
      "date": "24 Jul 2025",
      "dateIso": "2025-07-24T10:00:00.000Z",
      "effectiveTime": 1753351200000,
      "orderId": "ORD-MH00801",
      "invoiceNo": "INV-ORD-MH00801",
      "type": "order",
      "entryType": "DEBIT",
      "sign": "+",
      "displaySign": "+",
      "displayAmount": "+ ₹34,650.00",
      "formattedSignedAmount": "+ ₹34,650.00",
      "orderTotalAmount": 34650,
      "formattedOrderTotalAmount": "34,650.00",
      "paymentAmount": 0,
      "formattedPaymentAmount": "0.00",
      "totalAmount": 34650,
      "amount": 34650,
      "formattedAmount": "34,650.00",
      "previousBalance": 0,
      "formattedPreviousBalance": "0.00",
      "balanceRemaining": 34650,
      "formattedBalanceRemaining": "34,650.00",
      "totalBalanceRemaining": 34650,
      "formattedTotalBalanceRemaining": "34,650.00",
      "paymentMode": "Cash",
      "remark": "Order Placed",
      "status": "Outstanding Payment",
      "taxType": "withoutTax",
      "products": [],
      "productsName": [
        { "name": "Fortune 20W40 4T 900 ml", "id": "6701..." }
      ],
      "productName": "Fortune 20W40 4T 900 ml"
    },
    {
      "srNo": 2,
      "_id": "6ac7d948df267b93b6a18877",
      "paymentId": "6ac7d948df267b93b6a18877",
      "date": "04 Aug 2025",
      "dateIso": "2025-08-04T11:00:00.000Z",
      "effectiveTime": 1754305200000,
      "orderId": "ORD-MH00802",
      "invoiceNo": "INV-ORD-MH00802",
      "type": "order",
      "entryType": "DEBIT",
      "sign": "+",
      "displaySign": "+",
      "displayAmount": "+ ₹7,120.00",
      "formattedSignedAmount": "+ ₹7,120.00",
      "orderTotalAmount": 7120,
      "formattedOrderTotalAmount": "7,120.00",
      "paymentAmount": 0,
      "formattedPaymentAmount": "0.00",
      "totalAmount": 7120,
      "amount": 7120,
      "formattedAmount": "7,120.00",
      "previousBalance": 34650,
      "formattedPreviousBalance": "34,650.00",
      "balanceRemaining": 41770,
      "formattedBalanceRemaining": "41,770.00",
      "totalBalanceRemaining": 41770,
      "formattedTotalBalanceRemaining": "41,770.00",
      "paymentMode": "Cash",
      "remark": "Order Placed",
      "status": "Outstanding Payment",
      "taxType": "withoutTax",
      "products": [],
      "productsName": [
        { "name": "Fortune 80w90 Gear oil 1 litr", "id": "6703..." }
      ],
      "productName": "Fortune 80w90 Gear oil 1 litr"
    },
    {
      "srNo": 3,
      "_id": "6ac7d969df267b93b6a1889e",
      "paymentId": "6ac7d969df267b93b6a1889e",
      "date": "07 Aug 2025",
      "dateIso": "2025-08-07T12:00:00.000Z",
      "effectiveTime": 1754568000000,
      "orderId": "-",
      "invoiceNo": "-",
      "type": "payment",
      "entryType": "CREDIT",
      "sign": "-",
      "displaySign": "-",
      "displayAmount": "- ₹5,000.00",
      "formattedSignedAmount": "- ₹5,000.00",
      "orderTotalAmount": 0,
      "formattedOrderTotalAmount": "0.00",
      "paymentAmount": 5000,
      "formattedPaymentAmount": "5,000.00",
      "totalAmount": 5000,
      "amount": 5000,
      "formattedAmount": "5,000.00",
      "previousBalance": 41770,
      "formattedPreviousBalance": "41,770.00",
      "balanceRemaining": 36770,
      "formattedBalanceRemaining": "36,770.00",
      "totalBalanceRemaining": 36770,
      "formattedTotalBalanceRemaining": "36,770.00",
      "paymentMode": "Online",
      "remark": "Customer Paid Online",
      "status": "Payment Received",
      "taxType": "withoutTax",
      "products": [],
      "productsName": [
        { "name": "Payment Received (Online)", "id": "6ac7d969df267b93b6a1889e" }
      ],
      "productName": "Payment Received (Online)"
    },
    {
      "srNo": 4,
      "_id": "6acf7cd42f2f69d58f4fe201",
      "paymentId": "6acf7cd42f2f69d58f4fe201",
      "date": "08 Aug 2025",
      "dateIso": "2025-08-08T14:30:00.000Z",
      "effectiveTime": 1754663400000,
      "orderId": "ORD-MH00803",
      "invoiceNo": "INV-ORD-MH00803",
      "type": "order",
      "entryType": "DEBIT",
      "sign": "+",
      "displaySign": "+",
      "displayAmount": "+ ₹5,250.00",
      "formattedSignedAmount": "+ ₹5,250.00",
      "orderTotalAmount": 5250,
      "formattedOrderTotalAmount": "5,250.00",
      "paymentAmount": 0,
      "formattedPaymentAmount": "0.00",
      "totalAmount": 5250,
      "amount": 5250,
      "formattedAmount": "5,250.00",
      "previousBalance": 36770,
      "formattedPreviousBalance": "36,770.00",
      "balanceRemaining": 42020,
      "formattedBalanceRemaining": "42,020.00",
      "totalBalanceRemaining": 42020,
      "formattedTotalBalanceRemaining": "42,020.00",
      "paymentMode": "Cash",
      "remark": "Order Placed",
      "status": "Outstanding Payment",
      "taxType": "withoutTax",
      "products": [],
      "productsName": [
        { "name": "Air Filter Splendor Foam", "id": "6705..." }
      ],
      "productName": "Air Filter Splendor Foam"
    }
  ],
  "pagination": {
    "currentPage": 1,
    "totalPages": 1,
    "totalTransactions": 4,
    "pageSize": 50,
    "hasNextPage": false,
    "hasPrevPage": false
  }
}
```

---

## 💡 Frontend/App Integration Guide

1. **Payment Tab Card Feed (`Payment History` Tab):**
   - Call: `GET /api/user/orders/paymentHistory/:userId`
   - Shows both Orders placed and Payments received.
   - For items with `type === 'payment'`, display green/credit indicator with `₹{item.paymentAmount}` and `"Payment Received ({item.paymentMode})"`.
   - For items with `type === 'order'`, display order amount `₹{item.orderTotalAmount}` and `"Outstanding Payment"`.
   - Top banner can display `summary.totalOutstandingBalance`.

2. **Payment Summary Ledger (Table Statement Screen):**
   - Call: `GET /api/user/orders/paymentSummary/:userId?taxType=withoutTax` (or `taxType=withTax` / `taxType=all`).
   - Renders the table matching Admin Panel with columns:
     - `#` (`item.srNo`)
     - `Date` (`item.date`)
     - `Order Total Amount` (`item.orderTotalAmount > 0 ? "₹" + item.orderTotalAmount : "₹0"`)
     - `Payment Amount` (`item.paymentAmount > 0 ? "₹" + item.paymentAmount : "₹0"`)
     - `Balance Remaining` (`"₹" + item.balanceRemaining`)
     - `Remarks` (`item.remark`)
   - Bottom row: **Total Outstanding Balance: ₹{summary.totalOutstandingBalance}**.

3. **Product Search & Catalog Screen:**
   - Call: `GET /api/user/products/getProducts/:userId?search={searchTerm}&page=1&limit=10`
   - As the user types in the search bar, debounce by 300ms and pass `search={text}`.
   - For category chips, pass `type={categoryName}`.
