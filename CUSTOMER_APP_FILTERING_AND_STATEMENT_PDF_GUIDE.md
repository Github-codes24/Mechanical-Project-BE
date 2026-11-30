# Customer App: Comprehensive APIs, Filters & Statement PDF Integration Guide

## 1. Overview & Scope

This document specifies the complete query parameters, filtering options, dummy responses, and integration instructions for the **Customer Mobile App** (Flutter, React Native, Android/iOS).

### Supported Filter Capabilities Across Endpoints:
1. **Date Range Filtering**: `startDate` and `endDate` (`YYYY-MM-DD`).
2. **Search Filtering**: `search`, `searchTitle`, or `q` (searches Order ID, Invoice #, Product Name, Payment Mode, Status, Amount).
3. **Status Filtering**: `pending`, `approved`, `completed`, `canceled` (or `cancelled`), `ordered`, `all`.
4. **Tax / Invoice Type Filtering**: `all`, `withoutTax` (Delivery Memo), `withTax` (Tax Invoice).
5. **PDF Statement Generation**: Server-side branded A4 Landscape PDF statement download matching Admin Panel customer ledger statement.

---

## 2. API Summary Table

| # | Endpoint | Method | Purpose & Description |
|---|---|---|---|
| **1** | `/api/user/orders/orderHistory/:userId` | `GET` | Customer Order History with date, search, status, and tax filters. |
| **2** | `/api/user/orders/getAllPaymentSlips/:userId` | `GET` | Customer Payment & Order Slips with date, search, status, and proof image URLs. |
| **3** | `/api/user/orders/paymentSummary/:userId` | `GET` | Customer Ledger Statement & Payment Ledger tab (signed amounts & running balance). |
| **4** | `/api/user/orders/paymentHistory/:userId` | `GET` | Pure Payment Receipts history (credit amounts & balance tracker). |
| **5** | `/api/user/orders/statement/pdf/:userId` | `GET` | **NEW**: Download official Customer Ledger Statement PDF (A4 Landscape). |

---

## 3. Detailed API Specifications & Dummy Responses

### 3.1 Endpoint 1: Order History

* **URL**: `GET https://mechanical-project-be.onrender.com/api/user/orders/orderHistory/:userId`

#### Query Parameters:
| Parameter | Type | Required | Default | Allowed Values & Description |
|---|---|---|---|---|
| `userId` | String | Yes (Path) | - | MongoDB ObjectId, userId string, or 10-digit phone number. |
| `status` | String | No | `all` | `pending`, `approved`, `completed`, `canceled` (or `cancelled`), `ordered`, `all`. |
| `startDate` | String | No | - | `YYYY-MM-DD` (e.g. `2025-01-01`). |
| `endDate` | String | No | - | `YYYY-MM-DD` (e.g. `2025-12-31`). |
| `search` | String | No | - | Free text search across Order ID, Invoice #, Product Names, Amount. (Aliases: `searchTitle`, `q`). |
| `taxType` | String | No | `all` | `all`, `withoutTax` (Delivery Memo), `withTax` (Tax Invoice). |
| `page` | Number | No | `1` | Page number. |
| `limit` | Number | No | `10` | Records per page. |
| `sort` | String | No | `desc` | `desc` (newest first) or `asc` (oldest first). |

#### Status Filter Mapping:
* `pending`: Unapproved orders / dummy app orders awaiting admin confirmation.
* `approved`: Confirmed orders approved by Admin.
* `completed`: Orders marked as `"Completed"`, `"Payment Completed"`, or `"delivered"`.
* `canceled` / `cancelled`: Orders marked as `"Cancelled"` or `"Rejected"`.
* `ordered`: All active placed orders (excludes cancelled/rejected).
* `all`: Returns all orders.

#### Sample Request:
```http
GET /api/user/orders/orderHistory/6aae37002ee87b90fe9e75ea?status=completed&taxType=withoutTax&startDate=2025-01-01&endDate=2025-12-31&page=1&limit=10 HTTP/1.1
Host: mechanical-project-be.onrender.com
```

#### Sample Response:
```json
{
  "message": "Order history retrieved successfully",
  "success": true,
  "orders": [
    {
      "_id": "684541b8b25c0fd4c999bf88",
      "orderId": "ORD-001045",
      "invoiceNo": "INV-2025-045",
      "status": "Completed",
      "taxType": "withoutTax",
      "paymentMode": "Cash",
      "totalAmount": 7120.00,
      "formattedTotalAmount": "7,120.00",
      "paidAmount": 7120.00,
      "formattedPaidAmount": "7,120.00",
      "pendingAmount": 0.00,
      "formattedPendingAmount": "0.00",
      "date": "Aug 04, 2025",
      "createdAt": "2025-08-04T10:30:00.000Z",
      "productsName": [
        {
          "id": "66a011111111111111111111",
          "name": "Industrial Fasteners Grade 8",
          "amount": 7120.00,
          "formattedAmount": "7,120.00",
          "price": 7120.00,
          "formattedPrice": "7,120.00"
        }
      ]
    }
  ],
  "totalOrders": 1,
  "totalPages": 1,
  "currentPage": 1,
  "limit": 10,
  "hasNextPage": false,
  "hasPrevPage": false
}
```

---

### 3.2 Endpoint 2: Payment Slips & Proofs

* **URL**: `GET https://mechanical-project-be.onrender.com/api/user/orders/getAllPaymentSlips/:userId`

#### Query Parameters:
| Parameter | Type | Required | Default | Allowed Values & Description |
|---|---|---|---|---|
| `userId` | String | Yes (Path) | - | MongoDB ObjectId, userId string, or 10-digit phone number. |
| `status` | String | No | `all` | `pending`, `approved`, `completed` / `paid`, `canceled` / `rejected`, `all`. |
| `startDate` | String | No | - | `YYYY-MM-DD`. |
| `endDate` | String | No | - | `YYYY-MM-DD`. |
| `search` | String | No | - | Search by Order ID, Invoice #, Title, Mode, Amount. (Aliases: `searchTitle`, `q`). |
| `taxType` | String | No | `all` | `all`, `withoutTax`, `withTax`. |
| `page` | Number | No | `1` | Page number. |
| `limit` | Number | No | `10` | Records per page. |
| `sort` | String | No | `desc` | `desc` or `asc`. |

#### Sample Request:
```http
GET /api/user/orders/getAllPaymentSlips/6aae37002ee87b90fe9e75ea?status=all&page=1&limit=10 HTTP/1.1
Host: mechanical-project-be.onrender.com
```

#### Sample Response:
```json
{
  "message": "Payment slips retrieved successfully",
  "success": true,
  "paymentSlips": [
    {
      "_id": "66a033333333333333333333",
      "slipId": "66a033333333333333333333",
      "type": "payment",
      "title": "Payment Receipt (Online)",
      "orderId": "-",
      "invoiceNo": "-",
      "amount": 5000.00,
      "formattedAmount": "5,000.00",
      "totalAmount": 5000.00,
      "formattedTotalAmount": "5,000.00",
      "paymentAmount": 5000.00,
      "formattedPaymentAmount": "5,000.00",
      "paymentMode": "Online",
      "taxType": "withoutTax",
      "status": "Paid",
      "proofImage": "https://storage.googleapis.com/mechanical-app/slips/upi-slip-101.jpg",
      "date": "07 Aug 2025",
      "createdAt": "2025-08-07T12:00:00.000Z"
    },
    {
      "_id": "684541b8b25c0fd4c999bf88",
      "slipId": "684541b8b25c0fd4c999bf88",
      "type": "order",
      "title": "Industrial Fasteners Grade 8",
      "orderId": "ORD-001045",
      "invoiceNo": "INV-2025-045",
      "amount": 7120.00,
      "formattedAmount": "7,120.00",
      "totalAmount": 7120.00,
      "formattedTotalAmount": "7,120.00",
      "paymentMode": "Cash",
      "taxType": "withoutTax",
      "status": "Approved",
      "proofImage": null,
      "date": "04 Aug 2025",
      "createdAt": "2025-08-04T10:30:00.000Z"
    }
  ],
  "totalCount": 2,
  "totalPages": 1,
  "currentPage": 1,
  "pageSize": 10,
  "hasNextPage": false,
  "hasPrevPage": false
}
```

---

### 3.3 Endpoint 3: Customer Payment Summary & Statement Ledger

* **URL**: `GET https://mechanical-project-be.onrender.com/api/user/orders/paymentSummary/:userId`
* **Alias**: `GET https://mechanical-project-be.onrender.com/api/user/payment/paymentSummary/:userId`

#### Query Parameters:
| Parameter | Type | Required | Default | Allowed Values & Description |
|---|---|---|---|---|
| `userId` | String | Yes (Path) | - | MongoDB ObjectId, userId string, or 10-digit phone number. |
| `type` | String | No | `all` | `all` (full ledger: both debits & credits), `payment` (only payments), `order` (only orders). |
| `taxType` | String | No | `all` | `all`, `withoutTax`, `withTax`. |
| `status` | String | No | `all` | `pending`, `approved`, `completed`, `canceled`, `ordered`, `paid`, `all`. |
| `startDate` | String | No | - | `YYYY-MM-DD`. |
| `endDate` | String | No | - | `YYYY-MM-DD`. |
| `search` | String | No | - | Search Order ID, Invoice #, Remark, Mode, Product Name, Amount. (Aliases: `searchTitle`, `q`). |
| `page` | Number | No | `1` | Page number. |
| `limit` | Number | No | `50` | Records per page (recommended `100` for statement). |
| `sort` | String | No | `asc` | `asc` (oldest first - chronological statement) or `desc` (newest first). |

#### Sample Request:
```http
GET /api/user/orders/paymentSummary/6aae37002ee87b90fe9e75ea?taxType=all&limit=100 HTTP/1.1
Host: mechanical-project-be.onrender.com
```

#### Sample Response:
```json
{
  "message": "Customer payment statement / ledger retrieved successfully",
  "success": true,
  "summary": {
    "customerName": "Sunil Enterprises",
    "phoneNumber": "9876543210",
    "totalWithTaxOutstanding": 0.00,
    "formattedTotalWithTaxOutstanding": "0.00",
    "totalWithoutTaxOutstanding": 36250.00,
    "formattedTotalWithoutTaxOutstanding": "36,250.00",
    "totalOutstandingBalance": 36250.00,
    "formattedTotalOutstandingBalance": "36,250.00",
    "totalPaidAmount": 247000.00,
    "formattedTotalPaidAmount": "2,47,000.00",
    "totalOrderAmount": 283250.00,
    "formattedTotalOrderAmount": "2,83,250.00",
    "filteredTaxType": "all"
  },
  "ledger": [
    {
      "srNo": 1,
      "_id": "684541b8b25c0fd4c999bf81",
      "orderId": "ORD-001",
      "invoiceNo": "INV-001",
      "type": "order",
      "entryType": "DEBIT",
      "sign": "+",
      "displaySign": "+",
      "displayAmount": "+ ₹34,650.00",
      "orderTotalAmount": 34650.00,
      "formattedOrderTotalAmount": "34,650.00",
      "paymentAmount": 0.00,
      "formattedPaymentAmount": "0.00",
      "previousBalance": 0.00,
      "formattedPreviousBalance": "0.00",
      "balanceRemaining": 34650.00,
      "formattedBalanceRemaining": "34,650.00",
      "paymentMode": "Cash",
      "status": "Outstanding Payment",
      "taxType": "withoutTax",
      "productName": "Hardware Batch A",
      "date": "24 Jul 2025"
    },
    {
      "srNo": 2,
      "_id": "684541b8b25c0fd4c999bf82",
      "orderId": "ORD-002",
      "invoiceNo": "INV-002",
      "type": "order",
      "entryType": "DEBIT",
      "sign": "+",
      "displaySign": "+",
      "displayAmount": "+ ₹7,120.00",
      "orderTotalAmount": 7120.00,
      "formattedOrderTotalAmount": "7,120.00",
      "paymentAmount": 0.00,
      "formattedPaymentAmount": "0.00",
      "previousBalance": 34650.00,
      "formattedPreviousBalance": "34,650.00",
      "balanceRemaining": 41770.00,
      "formattedBalanceRemaining": "41,770.00",
      "paymentMode": "Cash",
      "status": "Outstanding Payment",
      "taxType": "withoutTax",
      "productName": "Industrial Fasteners",
      "date": "04 Aug 2025"
    },
    {
      "srNo": 3,
      "_id": "684541b8b25c0fd4c999bf83",
      "orderId": "-",
      "invoiceNo": "-",
      "type": "payment",
      "entryType": "CREDIT",
      "badgeText": "PAID",
      "badgeColor": "green",
      "sign": "-",
      "displaySign": "-",
      "displayAmount": "₹5,000.00",
      "formattedSignedAmount": "₹5,000.00",
      "signedDisplayAmount": "- ₹5,000.00",
      "orderTotalAmount": 0.00,
      "formattedOrderTotalAmount": "0.00",
      "paymentAmount": 5000.00,
      "formattedPaymentAmount": "5,000.00",
      "previousBalance": 41770.00,
      "formattedPreviousBalance": "41,770.00",
      "balanceRemaining": 36770.00,
      "formattedBalanceRemaining": "36,770.00",
      "paymentMode": "Online",
      "status": "Paid",
      "taxType": "withoutTax",
      "productName": "Payment (Online)",
      "date": "07 Aug 2025"
    }
  ],
  "pagination": {
    "currentPage": 1,
    "totalPages": 1,
    "totalTransactions": 3,
    "pageSize": 50,
    "hasNextPage": false,
    "hasPrevPage": false
  }
}
```

---

### 3.4 Endpoint 4: Customer Payment History

* **URL**: `GET https://mechanical-project-be.onrender.com/api/user/orders/paymentHistory/:userId`
* **Alias**: `GET https://mechanical-project-be.onrender.com/api/user/payment/paymentHistory/:userId`

#### Query Parameters:
| Parameter | Type | Required | Default | Allowed Values & Description |
|---|---|---|---|---|
| `userId` | String | Yes (Path) | - | MongoDB ObjectId, userId string, or 10-digit phone number. |
| `type` | String | No | `payment` | `payment` (default: only payments), `all`, `order`. |
| `taxType` | String | No | `all` | `all`, `withoutTax`, `withTax`. |
| `status` | String | No | `all` | `pending`, `approved`, `completed`, `canceled`, `ordered`, `paid`, `all`. |
| `startDate` | String | No | - | `YYYY-MM-DD`. |
| `endDate` | String | No | - | `YYYY-MM-DD`. |
| `search` | String | No | - | Search by Order ID, Remark, Mode, Amount. (Aliases: `searchTitle`, `q`). |
| `page` | Number | No | `1` | Page number. |
| `limit` | Number | No | `20` | Records per page. |
| `sort` | String | No | `desc` | `desc` (newest first) or `asc`. |

#### Sample Response:
```json
{
  "message": "Payment history retrieved successfully",
  "success": true,
  "summary": {
    "customerName": "Sunil Enterprises",
    "phoneNumber": "9876543210",
    "totalOutstandingBalance": 36250.00,
    "formattedTotalOutstandingBalance": "36,250.00",
    "totalPaidAmount": 247000.00,
    "formattedTotalPaidAmount": "2,47,000.00",
    "totalOrderAmount": 283250.00,
    "formattedTotalOrderAmount": "2,83,250.00"
  },
  "payments": [
    {
      "_id": "66a099999999999999999999",
      "orderId": "-",
      "type": "payment",
      "entryType": "CREDIT",
      "badgeText": "PAID",
      "badgeColor": "green",
      "sign": "-",
      "displaySign": "-",
      "displayAmount": "₹5,000.00",
      "formattedSignedAmount": "₹5,000.00",
      "signedDisplayAmount": "- ₹5,000.00",
      "paymentAmount": 5000.00,
      "formattedPaymentAmount": "5,000.00",
      "previousBalance": 41250.00,
      "formattedPreviousBalance": "41,250.00",
      "balanceRemaining": 36250.00,
      "formattedBalanceRemaining": "36,250.00",
      "paymentMode": "Online",
      "taxType": "withoutTax",
      "status": "Paid",
      "productName": "Payment (Online)",
      "date": "08 Jun 2028"
    }
  ],
  "pagination": {
    "currentPage": 1,
    "totalPages": 1,
    "totalCount": 1,
    "pageSize": 20
  }
}
```

---

### 3.5 Endpoint 5: Download Customer Statement PDF (NEW)

* **URL**: `GET https://mechanical-project-be.onrender.com/api/user/orders/statement/pdf/:userId`
* **Alternative Route**: `GET https://mechanical-project-be.onrender.com/api/user/orders/downloadStatementPdf/:userId`

#### Query Parameters:
| Parameter | Type | Required | Default | Allowed Values & Description |
|---|---|---|---|---|
| `userId` | String | Yes (Path) | - | MongoDB ObjectId, userId string, or 10-digit phone number. |
| `taxType` | String | No | `all` | `all`, `withoutTax` (Delivery Memo), `withTax` (Tax Invoice). |
| `startDate` | String | No | - | Filter statement from date (`YYYY-MM-DD`). |
| `endDate` | String | No | - | Filter statement to date (`YYYY-MM-DD`). |
| `search` | String | No | - | Optional keyword filter. |
| `download` | String | No | `true` | `true` (attachment download) or `false` (inline PDF preview in mobile browser). |

#### Response Headers:
* `Content-Type: application/pdf`
* `Content-Disposition: attachment; filename="Statement_Sunil_Enterprises_2026-11-30.pdf"`

#### What is Generated in the PDF:
1. **Document Format**: A4 Landscape layout (842 x 595 pt) — ideal for complete financial columns without cramped tables.
2. **Company Header**:
   * Brand Name: `MAHARASHTRA AUTO SALES CORPORATION`
   * Address: `KH 202, Ramkrishna Nagar, Wadi, Nagpur - 440023`
   * Phone, GSTIN, and Logo.
3. **Customer Details Bar**: Name, Phone, Delivery Address, Statement Period.
4. **Summary Card**:
   * Total Orders: `₹2,83,250.00`
   * Total Paid: `₹2,47,000.00` (in Green)
   * Net Balance Due: `₹36,250.00` (in Brand Maroon)
5. **Statement Table (Auto-paginated)**:
   * `#` (Sr No)
   * `Date` (DD-MMM-YYYY)
   * `Particulars / Description` (Item Name or Payment Mode)
   * `Ref / Invoice #`
   * `Mode` (Cash, Online, Cheque)
   * `Debit (+)` (in Orange: e.g. `+ Rs. 34,650.00`)
   * `Credit (-)` (in Green: e.g. `- Rs. 5,000.00`)
   * `Balance (Rs.)` (in Blue: e.g. `Rs. 36,770.00`)
6. **Footer**:
   * Total Debits, Total Credits, Closing Balance Due.
   * Electronic signature disclaimer & page numbers (`Page X of Y`).

---

## 4. Mobile App Integration Guide

### 4.1 Filter Bar UI State
In the customer app, maintain a state object for active filters:
```dart
class CustomerFilterState {
  String status = 'all';      // 'all' | 'pending' | 'approved' | 'completed' | 'canceled' | 'ordered'
  String taxType = 'all';     // 'all' | 'withoutTax' | 'withTax'
  String? startDate;          // 'YYYY-MM-DD'
  String? endDate;            // 'YYYY-MM-DD'
  String searchQuery = '';
}
```

### 4.2 Flutter Code to Download & Open Statement PDF
```dart
import 'package:dio/dio.dart';
import 'package:path_provider/path_provider.dart';
import 'package:open_file/open_file.dart';

Future<void> downloadCustomerStatementPdf({
  required String userId,
  String taxType = 'all',
  String? startDate,
  String? endDate,
}) async {
  try {
    final queryParams = {
      'taxType': taxType,
      if (startDate != null) 'startDate': startDate,
      if (endDate != null) 'endDate': endDate,
      'download': 'true',
    };

    final uri = Uri.https(
      'mechanical-project-be.onrender.com',
      '/api/user/orders/statement/pdf/$userId',
      queryParams,
    );

    final dir = await getApplicationDocumentsDirectory();
    final filePath = '${dir.path}/Statement_$userId.pdf';

    final dio = Dio();
    await dio.download(
      uri.toString(),
      filePath,
      onReceiveProgress: (received, total) {
        if (total != -1) {
          print('Download Progress: ${(received / total * 100).toStringAsFixed(0)}%');
        }
      },
    );

    // Open downloaded PDF in viewer
    await OpenFile.open(filePath);
  } catch (e) {
    print('Error downloading statement PDF: $e');
  }
}
```

### 4.3 React Native / TypeScript Code to Download Statement PDF
```typescript
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function downloadCustomerStatementPdf(
  userId: string,
  taxType: string = 'all',
  startDate?: string,
  endDate?: string
) {
  try {
    const params = new URLSearchParams({ taxType, download: 'true' });
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);

    const url = `https://mechanical-project-be.onrender.com/api/user/orders/statement/pdf/${userId}?${params.toString()}`;
    const fileUri = `${FileSystem.documentDirectory}Statement_${userId}.pdf`;

    const downloadRes = await FileSystem.downloadAsync(url, fileUri);
    if (downloadRes.status === 200 && (await Sharing.isAvailableAsync())) {
      await Sharing.shareAsync(downloadRes.uri);
    }
  } catch (error) {
    console.error('Failed to download statement PDF:', error);
  }
}
```

---

## 5. QA Verification Checklist

| # | Test Scenario | Expected Outcome | Result |
|---|---|---|---|
| **1** | Filter by `status=pending` on `orderHistory` | Returns only pending / unapproved orders. | [x] |
| **2** | Filter by `status=completed` on `orderHistory` | Returns completed / delivered orders. | [x] |
| **3** | Filter by `status=canceled` on `orderHistory` | Returns cancelled / rejected orders. | [x] |
| **4** | Date range `startDate` & `endDate` on all 4 APIs | Only returns records within given dates. | [x] |
| **5** | Keyword search across orderId, invoiceNo, product | Matches records containing query string. | [x] |
| **6** | Tax toggle: `all`, `withoutTax`, `withTax` | Isolates Delivery Memo or Tax Invoice correctly. | [x] |
| **7** | `GET /api/user/orders/statement/pdf/:userId` | Streams valid A4 Landscape PDF with company branding, totals, and zebra-striped table. | [x] |
| **8** | Statement PDF math tally | `Total Debits - Total Credits == Net Closing Balance`. | [x] |
