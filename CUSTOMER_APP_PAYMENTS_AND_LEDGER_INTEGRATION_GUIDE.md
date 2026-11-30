# Customer App: Payments, Ledger & Statement Integration Guide

## 1. Executive Summary & Core Accounting Principles

This document provides complete API specifications, data contracts, dummy responses, and UI integration guidelines for mobile app developers (Flutter, React Native, Android/iOS) building the **Payments & Ledger** module and the **Customer Ledger Statement** screen.

### 1.1 Outstanding Balance & Ledger Fundamentals

In customer ledger accounting (dues / receivable balance):

* **Order Delivery (DEBIT / `+`)**:
  * Increases the customer's outstanding debt.
  * Entry Type: `DEBIT`
  * Sign: `+`
  * Badge Color: Orange / Amber
  * Example: `+ ₹5,250.00`
* **Customer Payment (CREDIT / `-`)**:
  * Decreases the customer's outstanding debt.
  * Entry Type: `CREDIT`
  * Sign: `-`
  * Badge Color: Green
  * Example: `- ₹5,000.00`

### 1.2 Root Cause of Previous Visual Discrepancies

1. **Hardcoded `+ ₹` in UI**:
   * Previously, the mobile app UI hardcoded `+ ₹${item.paymentAmount}` on payment cards. Because payments reduce balance, showing a `+` badge confused customers into thinking payments were adding to their dues.
2. **Missing Intermediate Orders in Statement Screen**:
   * When opening the **Customer Ledger Statement**, the app was filtering out orders and showing only payment rows (`#3`, `#7`, `#8`, `#11`).
   * When orders `#4`, `#5`, and `#6` occurred between payment `#3` and payment `#7`, the balance jumped from `₹36,770` to `₹43,250`. Without the order rows visible on screen, customers perceived this as a calculation bug.
   * **Solution**: The statement API (`paymentSummary`) now returns the complete chronological ledger (both Orders and Payments) by default (`type=all`).
3. **Missing Previous Balance Context**:
   * When looking at payment records in descending order (newest first), showing only the after-payment balance made it hard to verify.
   * **Solution**: Both `paymentSummary` and `paymentHistory` now return `previousBalance` and `balanceRemaining`, guaranteeing:
     $$
     \text{previousBalance} - \text{paymentAmount} = \text{balanceRemaining}
     $$

---

## 2. Screen-to-API Mapping

| UI Screen / Tab                                           | HTTP Method | API URL                                         | Key Query Params                      | Primary Purpose                                                                                      |
| --------------------------------------------------------- | ----------- | ----------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Customer Ledger Statement** (Full Modal / Screen) | `GET`     | `/api/user/orders/paymentSummary/:userId`     | `taxType=all&limit=100`             | Chronological list of all transactions (Debits & Credits) matching the Admin Panel Table row-by-row. |
| **Payments & Ledger: Tab 1 (Payment Ledger)**       | `GET`     | `/api/user/orders/paymentSummary/:userId`     | `taxType=all&limit=50`              | Full ledger feed with signed amounts for orders and payments.                                        |
| **Payments & Ledger: Tab 2 (Payment History)**      | `GET`     | `/api/user/orders/paymentHistory/:userId`     | `taxType=all&type=payment&limit=20` | Payment receipts list with negative signs (`- ₹5,000`), previous balance, and remaining balance.  |
| **Payments & Ledger: Tab 3 (Payment Slip)**         | `GET`     | `/api/user/orders/getAllPaymentSlips/:userId` | `page=1&limit=20`                   | Payment proof slips / uploaded receipts.                                                             |

---

## 3. API Reference & Dummy Responses

### 3.1 Endpoint 1: Customer Ledger Statement & Payment Ledger

* **HTTP Method**: `GET`
* **Base URL**: `https://mechanical-project-be.onrender.com`
* **Path**: `/api/user/orders/paymentSummary/:userId`
* **Alternative Route Alias**: `/api/user/payment/paymentSummary/:userId`

#### Query Parameters:

| Parameter     | Type   | Required   | Default | Description                                                                                |
| ------------- | ------ | ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `userId`    | String | Yes (Path) | -       | MongoDB ObjectId of the customer                                                           |
| `taxType`   | String | No         | `all` | Filter by `all`, `withoutTax` (Delivery Memo), or `withTax` (Tax Invoice)            |
| `type`      | String | No         | `all` | `all` (returns complete ledger), `payment` (only payments), or `order` (only orders) |
| `page`      | Number | No         | `1`   | Page number for pagination                                                                 |
| `limit`     | Number | No         | `50`  | Number of records per page (use `100` for full statement)                                |
| `sort`      | String | No         | `asc` | `asc` (oldest first - recommended for statement) or `desc` (newest first)              |
| `startDate` | String | No         | -       | Filter from date (`YYYY-MM-DD`)                                                          |
| `endDate`   | String | No         | -       | Filter to date (`YYYY-MM-DD`)                                                            |

#### JSON Response Schema:

```json
{
  "message": "Customer payment statement / ledger retrieved successfully",
  "success": true,
  "summary": {
    "customerName": "String",
    "phoneNumber": "String",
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
      "_id": "66a011111111111111111111",
      "paymentId": "66a011111111111111111111",
      "orderId": "ORD-101",
      "invoiceNo": "INV-101",
      "type": "order",
      "entryType": "DEBIT",
      "badgeText": "ORDER",
      "badgeColor": "orange",
      "sign": "+",
      "displaySign": "+",
      "displayAmount": "₹34,650.00",
      "formattedSignedAmount": "₹34,650.00",
      "signedDisplayAmount": "+ ₹34,650.00",
      "orderTotalAmount": 34650,
      "formattedOrderTotalAmount": "34,650.00",
      "paymentAmount": 0,
      "formattedPaymentAmount": "0.00",
      "totalAmount": 34650,
      "formattedAmount": "34,650.00",
      "previousBalance": 0.00,
      "formattedPreviousBalance": "0.00",
      "balanceRemaining": 34650.00,
      "formattedBalanceRemaining": "34,650.00",
      "totalBalanceRemaining": 34650.00,
      "formattedTotalBalanceRemaining": "34,650.00",
      "paymentMode": "Cash",
      "remark": "Delivery Memo Order",
      "status": "Outstanding Payment",
      "taxType": "withoutTax",
      "productName": "Delivery Memo Order",
      "productsName": [
        { "name": "Delivery Memo Order", "id": "ORD-101" }
      ],
      "date": "24 Jul 2025",
      "dateIso": "2025-07-24T05:30:00.000Z"
    }
  ],
  "transactions": [...],
  "fullLedger": [...],
  "payments": [...],
  "orders": [...],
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

#### Complete Dummy Response (`paymentSummary`):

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
      "orderTotalAmount": 34650,
      "formattedOrderTotalAmount": "34,650.00",
      "paymentAmount": 0,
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
      "badgeText": "ORDER",
      "badgeColor": "orange",
      "sign": "+",
      "displaySign": "+",
      "displayAmount": "₹7,120.00",
      "formattedSignedAmount": "₹7,120.00",
      "signedDisplayAmount": "+ ₹7,120.00",
      "orderTotalAmount": 7120,
      "formattedOrderTotalAmount": "7,120.00",
      "paymentAmount": 0,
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
      "orderTotalAmount": 0,
      "formattedOrderTotalAmount": "0.00",
      "paymentAmount": 5000,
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
    },
    {
      "srNo": 4,
      "_id": "684541b8b25c0fd4c999bf84",
      "orderId": "ORD-003",
      "invoiceNo": "INV-003",
      "type": "order",
      "entryType": "DEBIT",
      "sign": "+",
      "displaySign": "+",
      "displayAmount": "+ ₹5,250.00",
      "orderTotalAmount": 5250,
      "formattedOrderTotalAmount": "5,250.00",
      "paymentAmount": 0,
      "formattedPaymentAmount": "0.00",
      "previousBalance": 36770.00,
      "formattedPreviousBalance": "36,770.00",
      "balanceRemaining": 42020.00,
      "formattedBalanceRemaining": "42,020.00",
      "paymentMode": "Cash",
      "status": "Outstanding Payment",
      "taxType": "withoutTax",
      "productName": "Pneumatic Valves",
      "date": "08 Aug 2025"
    },
    {
      "srNo": 5,
      "_id": "684541b8b25c0fd4c999bf85",
      "orderId": "ORD-004",
      "invoiceNo": "INV-004",
      "type": "order",
      "entryType": "DEBIT",
      "sign": "+",
      "displaySign": "+",
      "displayAmount": "+ ₹4,230.00",
      "orderTotalAmount": 4230,
      "formattedOrderTotalAmount": "4,230.00",
      "paymentAmount": 0,
      "formattedPaymentAmount": "0.00",
      "previousBalance": 42020.00,
      "formattedPreviousBalance": "42,020.00",
      "balanceRemaining": 46250.00,
      "formattedBalanceRemaining": "46,250.00",
      "paymentMode": "Cash",
      "status": "Outstanding Payment",
      "taxType": "withoutTax",
      "productName": "Gasket Sets",
      "date": "10 Aug 2025"
    },
    {
      "srNo": 6,
      "_id": "684541b8b25c0fd4c999bf86",
      "orderId": "ORD-005",
      "invoiceNo": "INV-005",
      "type": "order",
      "entryType": "DEBIT",
      "sign": "+",
      "displaySign": "+",
      "displayAmount": "+ ₹2,000.00",
      "orderTotalAmount": 2000,
      "formattedOrderTotalAmount": "2,000.00",
      "paymentAmount": 0,
      "formattedPaymentAmount": "0.00",
      "previousBalance": 46250.00,
      "formattedPreviousBalance": "46,250.00",
      "balanceRemaining": 48250.00,
      "formattedBalanceRemaining": "48,250.00",
      "paymentMode": "Cash",
      "status": "Outstanding Payment",
      "taxType": "withoutTax",
      "productName": "Seal Rings",
      "date": "11 Aug 2025"
    },
    {
      "srNo": 7,
      "_id": "684541b8b25c0fd4c999bf87",
      "orderId": "-",
      "invoiceNo": "-",
      "type": "payment",
      "entryType": "CREDIT",
      "sign": "-",
      "displaySign": "-",
      "displayAmount": "- ₹5,000.00",
      "orderTotalAmount": 0,
      "formattedOrderTotalAmount": "0.00",
      "paymentAmount": 5000,
      "formattedPaymentAmount": "5,000.00",
      "previousBalance": 48250.00,
      "formattedPreviousBalance": "48,250.00",
      "balanceRemaining": 43250.00,
      "formattedBalanceRemaining": "43,250.00",
      "paymentMode": "Online",
      "status": "Paid",
      "taxType": "withoutTax",
      "productName": "Payment (Online)",
      "date": "12 Aug 2025"
    }
  ],
  "pagination": {
    "currentPage": 1,
    "totalPages": 1,
    "totalTransactions": 7,
    "pageSize": 50,
    "hasNextPage": false,
    "hasPrevPage": false
  }
}
```

---

### 3.2 Endpoint 2: Payment History (Receipts Tab)

* **HTTP Method**: `GET`
* **Base URL**: `https://mechanical-project-be.onrender.com`
* **Path**: `/api/user/orders/paymentHistory/:userId`
* **Alternative Route Alias**: `/api/user/payment/paymentHistory/:userId`

#### Query Parameters:

| Parameter   | Type   | Required   | Default     | Description                                                           |
| ----------- | ------ | ---------- | ----------- | --------------------------------------------------------------------- |
| `userId`  | String | Yes (Path) | -           | MongoDB ObjectId of the customer                                      |
| `taxType` | String | No         | `all`     | `all`, `withoutTax` (Delivery Memo), or `withTax` (Tax Invoice) |
| `type`    | String | No         | `payment` | Defaults to `payment` (returns genuine payment receipts only)       |
| `page`    | Number | No         | `1`       | Page number                                                           |
| `limit`   | Number | No         | `20`      | Records per page                                                      |
| `sort`    | String | No         | `desc`    | `desc` (newest first - standard for payment receipts tab)           |

#### Complete Dummy Response (`paymentHistory`):

```json
{
  "message": "Payment history retrieved successfully",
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
  "payments": [
    {
      "_id": "66a099999999999999999999",
      "orderId": "-",
      "invoiceNo": "-",
      "type": "payment",
      "entryType": "CREDIT",
      "sign": "-",
      "displaySign": "-",
      "displayAmount": "- ₹5,000.00",
      "formattedSignedAmount": "- ₹5,000.00",
      "paymentAmount": 5000,
      "formattedPaymentAmount": "5,000.00",
      "previousBalance": 41250.00,
      "formattedPreviousBalance": "41,250.00",
      "balanceRemaining": 36250.00,
      "formattedBalanceRemaining": "36,250.00",
      "paymentMode": "Online",
      "taxType": "withoutTax",
      "status": "Paid",
      "productName": "Payment (Online)",
      "date": "08 Jun 2028",
      "dateIso": "2028-06-08T10:00:00.000Z"
    },
    {
      "_id": "66a088888888888888888888",
      "orderId": "-",
      "invoiceNo": "-",
      "type": "payment",
      "entryType": "CREDIT",
      "sign": "-",
      "displaySign": "-",
      "displayAmount": "- ₹5,000.00",
      "formattedSignedAmount": "- ₹5,000.00",
      "paymentAmount": 5000,
      "formattedPaymentAmount": "5,000.00",
      "previousBalance": 41350.00,
      "formattedPreviousBalance": "41,350.00",
      "balanceRemaining": 36350.00,
      "formattedBalanceRemaining": "36,350.00",
      "paymentMode": "Online",
      "taxType": "withoutTax",
      "status": "Paid",
      "productName": "Payment (Online)",
      "date": "05 Jun 2025",
      "dateIso": "2025-06-05T08:30:00.000Z"
    },
    {
      "_id": "66a077777777777777777777",
      "orderId": "-",
      "invoiceNo": "-",
      "type": "payment",
      "entryType": "CREDIT",
      "sign": "-",
      "displaySign": "-",
      "displayAmount": "- ₹5,000.00",
      "formattedSignedAmount": "- ₹5,000.00",
      "paymentAmount": 5000,
      "formattedPaymentAmount": "5,000.00",
      "previousBalance": 40150.00,
      "formattedPreviousBalance": "40,150.00",
      "balanceRemaining": 35150.00,
      "formattedBalanceRemaining": "35,150.00",
      "paymentMode": "Online",
      "taxType": "withoutTax",
      "status": "Paid",
      "productName": "Payment (Online)",
      "date": "01 Jun 2025",
      "dateIso": "2025-06-01T14:15:00.000Z"
    },
    {
      "_id": "66a066666666666666666666",
      "orderId": "-",
      "invoiceNo": "-",
      "type": "payment",
      "entryType": "CREDIT",
      "sign": "-",
      "displaySign": "-",
      "displayAmount": "- ₹5,000.00",
      "formattedSignedAmount": "- ₹5,000.00",
      "paymentAmount": 5000,
      "formattedPaymentAmount": "5,000.00",
      "previousBalance": 45150.00,
      "formattedPreviousBalance": "45,150.00",
      "balanceRemaining": 40150.00,
      "formattedBalanceRemaining": "40,150.00",
      "paymentMode": "Online",
      "taxType": "withoutTax",
      "status": "Paid",
      "productName": "Payment (Online)",
      "date": "30 May 2025",
      "dateIso": "2025-05-30T11:45:00.000Z"
    }
  ],
  "orders": [...],
  "pagination": {
    "currentPage": 1,
    "totalPages": 1,
    "totalCount": 4,
    "pageSize": 20,
    "hasNextPage": false,
    "hasPrevPage": false
  }
}
```

---

## 4. Mobile App UI Integration Guidelines

### Rule 1: Never Hardcode `+ ₹` on Payment Cards

* **Wrong (Previous Bug)**:
  ```dart
  // DON'T DO THIS
  Text("+ ₹${item.amount}", style: TextStyle(color: Colors.green));
  ```
* **Correct**:
  ```dart
  // DO THIS
  Text(
    item.displayAmount, // e.g. "- ₹5,000.00" or "+ ₹5,250.00"
    style: TextStyle(
      color: item.entryType == "CREDIT" ? Color(0xFF16A34A) : Color(0xFFEA580C),
      fontWeight: FontWeight.bold,
      fontSize: 16,
    ),
  );
  ```

---

### Rule 2: Customer Ledger Statement Screen (Full Modal / Screen)

On the **Customer Ledger Statement** screen:

1. Call `GET /api/user/orders/paymentSummary/:userId?taxType=all&limit=100`.
2. Iterate through `response.data.ledger`.
3. Render each entry as a statement card:
   * **Header**:
     * Left: `"#${item.srNo}  ${item.date}"`
     * Right: Badge showing `DEBIT` (Orange) for orders, or `CREDIT` (Green) for payments.
   * **Title & Amount**:
     * Title: `item.productName` (e.g. `"Payment (Online)"` or `"Hardware Order"`)
     * Amount: `item.displayAmount` (`"- ₹5,000.00"` in green, or `"+ ₹5,250.00"` in orange).
   * **Footer**:
     * Left Tag: `item.taxType == "withTax" ? "Tax Invoice" : "Delivery Memo"`
     * Right: `"Running Bal: ₹${item.formattedBalanceRemaining}"`

---

### Rule 3: Payment History Tab

On the **Payment History** tab:

1. Call `GET /api/user/orders/paymentHistory/:userId?taxType=all&type=payment&limit=20`.
2. Iterate through `response.data.payments`.
3. Render each payment card:
   * **Title**: `Payment (${item.paymentMode || 'Online'})`
   * **Date**: `item.date`
   * **Paid Amount**: `"- ₹${item.formattedPaymentAmount}"` (in Green)
   * **Balance Tracker**:
     ```
     Prev Bal: ₹41,250.00  →  Remaining Bal: ₹36,250.00
     ```
   * **Status Tag**: `Paid` (Green tick icon).

---

### Rule 4: Top Summary Card

Bind the top summary card directly from the `summary` object:

* **Outstanding Balance**: `₹${summary.formattedTotalOutstandingBalance}` (Large font, Red/Maroon)
* **Total Orders**: `₹${summary.formattedTotalOrderAmount}`
* **Total Paid**: `₹${summary.formattedTotalPaidAmount}`

---

## 5. Ready-to-Use Code Snippets

### 5.1 Flutter / Dart Implementation

#### Data Models (`ledger_models.dart`)

```dart
class LedgerSummary {
  final String customerName;
  final String phoneNumber;
  final double totalOutstandingBalance;
  final String formattedTotalOutstandingBalance;
  final double totalPaidAmount;
  final String formattedTotalPaidAmount;
  final double totalOrderAmount;
  final String formattedTotalOrderAmount;

  LedgerSummary({
    required this.customerName,
    required this.phoneNumber,
    required this.totalOutstandingBalance,
    required this.formattedTotalOutstandingBalance,
    required this.totalPaidAmount,
    required this.formattedTotalPaidAmount,
    required this.totalOrderAmount,
    required this.formattedTotalOrderAmount,
  });

  factory LedgerSummary.fromJson(Map<String, dynamic> json) {
    return LedgerSummary(
      customerName: json['customerName'] ?? '',
      phoneNumber: json['phoneNumber'] ?? '',
      totalOutstandingBalance: (json['totalOutstandingBalance'] ?? 0).toDouble(),
      formattedTotalOutstandingBalance: json['formattedTotalOutstandingBalance'] ?? '0.00',
      totalPaidAmount: (json['totalPaidAmount'] ?? 0).toDouble(),
      formattedTotalPaidAmount: json['formattedTotalPaidAmount'] ?? '0.00',
      totalOrderAmount: (json['totalOrderAmount'] ?? 0).toDouble(),
      formattedTotalOrderAmount: json['formattedTotalOrderAmount'] ?? '0.00',
    );
  }
}

class LedgerTransaction {
  final int srNo;
  final String id;
  final String orderId;
  final String type;
  final String entryType; // "DEBIT" or "CREDIT"
  final String sign;      // "+" or "-"
  final String displayAmount;
  final double paymentAmount;
  final String formattedPaymentAmount;
  final double orderTotalAmount;
  final String formattedOrderTotalAmount;
  final double previousBalance;
  final String formattedPreviousBalance;
  final double balanceRemaining;
  final String formattedBalanceRemaining;
  final String paymentMode;
  final String taxType;
  final String productName;
  final String date;

  LedgerTransaction({
    required this.srNo,
    required this.id,
    required this.orderId,
    required this.type,
    required this.entryType,
    required this.sign,
    required this.displayAmount,
    required this.paymentAmount,
    required this.formattedPaymentAmount,
    required this.orderTotalAmount,
    required this.formattedOrderTotalAmount,
    required this.previousBalance,
    required this.formattedPreviousBalance,
    required this.balanceRemaining,
    required this.formattedBalanceRemaining,
    required this.paymentMode,
    required this.taxType,
    required this.productName,
    required this.date,
  });

  factory LedgerTransaction.fromJson(Map<String, dynamic> json) {
    return LedgerTransaction(
      srNo: json['srNo'] ?? 0,
      id: json['_id'] ?? '',
      orderId: json['orderId'] ?? '-',
      type: json['type'] ?? 'payment',
      entryType: json['entryType'] ?? (json['type'] == 'order' ? 'DEBIT' : 'CREDIT'),
      sign: json['sign'] ?? (json['type'] == 'order' ? '+' : '-'),
      displayAmount: json['displayAmount'] ?? '${json['sign'] ?? '-'} ₹${json['formattedAmount'] ?? '0.00'}',
      paymentAmount: (json['paymentAmount'] ?? 0).toDouble(),
      formattedPaymentAmount: json['formattedPaymentAmount'] ?? '0.00',
      orderTotalAmount: (json['orderTotalAmount'] ?? 0).toDouble(),
      formattedOrderTotalAmount: json['formattedOrderTotalAmount'] ?? '0.00',
      previousBalance: (json['previousBalance'] ?? 0).toDouble(),
      formattedPreviousBalance: json['formattedPreviousBalance'] ?? '0.00',
      balanceRemaining: (json['balanceRemaining'] ?? 0).toDouble(),
      formattedBalanceRemaining: json['formattedBalanceRemaining'] ?? '0.00',
      paymentMode: json['paymentMode'] ?? 'Cash',
      taxType: json['taxType'] ?? 'withoutTax',
      productName: json['productName'] ?? '',
      date: json['date'] ?? '',
    );
  }
}
```

#### Statement Card Widget (`statement_card.dart`)

```dart
import 'package:flutter/material.dart';

class StatementCard extends StatelessWidget {
  final LedgerTransaction item;

  const StatementCard({Key? key, required this.item}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final bool isCredit = item.entryType == 'CREDIT';
    final Color badgeColor = isCredit ? Colors.green.shade700 : Colors.orange.shade800;
    final Color badgeBg = isCredit ? Colors.green.shade50 : Colors.orange.shade50;
    final Color amountColor = isCredit ? Colors.green.shade700 : Colors.orange.shade800;

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: isCredit ? Colors.green.shade200 : Colors.orange.shade200),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.03),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header: Sr No + Date + EntryType Badge
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                '#${item.srNo}  ${item.date}',
                style: const TextStyle(color: Colors.grey, fontSize: 13, fontWeight: FontWeight.w500),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: badgeBg,
                  borderRadius: BorderRadius.circular(6),
                  border: Border.all(color: badgeColor.withOpacity(0.3)),
                ),
                child: Text(
                  item.entryType,
                  style: TextStyle(color: badgeColor, fontSize: 11, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),

          // Main Row: Name + Signed Amount
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  item.productName,
                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.black87),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              Text(
                item.displayAmount,
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: amountColor),
              ),
            ],
          ),
          const SizedBox(height: 10),

          // Footer: Tag & Running Balance
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: Colors.grey.shade100,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  item.taxType == 'withTax' ? 'Tax Invoice' : 'Delivery Memo',
                  style: TextStyle(color: Colors.grey.shade700, fontSize: 11),
                ),
              ),
              Text(
                'Running Bal: ₹${item.formattedBalanceRemaining}',
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Colors.black87),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
```

---

### 5.2 React Native / TypeScript Implementation

#### Interfaces (`types.ts`)

```typescript
export interface LedgerTransaction {
  srNo: number;
  _id: string;
  orderId: string;
  invoiceNo?: string;
  type: 'order' | 'payment';
  entryType: 'DEBIT' | 'CREDIT';
  sign: '+' | '-';
  displaySign: '+' | '-';
  displayAmount: string; // e.g. "- ₹5,000.00"
  paymentAmount: number;
  formattedPaymentAmount: string;
  orderTotalAmount: number;
  formattedOrderTotalAmount: string;
  previousBalance: number;
  formattedPreviousBalance: string;
  balanceRemaining: number;
  formattedBalanceRemaining: string;
  paymentMode: string;
  taxType: 'withTax' | 'withoutTax';
  productName: string;
  date: string;
}
```

#### Statement Item Card Component (`StatementItemCard.tsx`)

```tsx
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { LedgerTransaction } from './types';

interface Props {
  item: LedgerTransaction;
}

export const StatementItemCard: React.FC<Props> = ({ item }) => {
  const isCredit = item.entryType === 'CREDIT';

  return (
    <View style={[styles.card, isCredit ? styles.cardCredit : styles.cardDebit]}>
      {/* Header */}
      <View style={styles.headerRow}>
        <Text style={styles.headerText}>#{item.srNo}  {item.date}</Text>
        <View style={[styles.badge, isCredit ? styles.badgeCredit : styles.badgeDebit]}>
          <Text style={[styles.badgeText, isCredit ? styles.badgeTextCredit : styles.badgeTextDebit]}>
            {item.entryType}
          </Text>
        </View>
      </View>

      {/* Title & Signed Amount */}
      <View style={styles.contentRow}>
        <Text style={styles.title} numberOfLines={1}>{item.productName}</Text>
        <Text style={[styles.amount, isCredit ? styles.amountCredit : styles.amountDebit]}>
          {item.displayAmount}
        </Text>
      </View>

      {/* Footer */}
      <View style={styles.footerRow}>
        <View style={styles.tag}>
          <Text style={styles.tagText}>
            {item.taxType === 'withTax' ? 'Tax Invoice' : 'Delivery Memo'}
          </Text>
        </View>
        <Text style={styles.balanceText}>
          Running Bal: ₹{item.formattedBalanceRemaining}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginHorizontal: 16,
    marginVertical: 6,
    borderWidth: 1,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  cardCredit: { borderColor: '#BBF7D0' },
  cardDebit: { borderColor: '#FED7AA' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerText: { color: '#6B7280', fontSize: 13, fontWeight: '500' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeCredit: { backgroundColor: '#DCFCE7' },
  badgeDebit: { backgroundColor: '#FFEDD5' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  badgeTextCredit: { color: '#16A34A' },
  badgeTextDebit: { color: '#EA580C' },
  contentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  title: { fontSize: 15, fontWeight: '700', color: '#1F2937', flex: 1, marginRight: 8 },
  amount: { fontSize: 16, fontWeight: '700' },
  amountCredit: { color: '#16A34A' },
  amountDebit: { color: '#EA580C' },
  footerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  tag: { backgroundColor: '#F3F4F6', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  tagText: { color: '#4B5563', fontSize: 11, fontWeight: '500' },
  balanceText: { fontSize: 12, fontWeight: '600', color: '#1F2937' },
});
```

---

## 6. Verification Checklist for Developers & QA

| Item #      | Verification Criteria                                         | Expected Outcome                                                       | Pass/Fail |
| ----------- | ------------------------------------------------------------- | ---------------------------------------------------------------------- | --------- |
| **1** | Customer Payment amount displays with negative sign           | `- ₹5,000.00` in green font                                         | [ ]       |
| **2** | Order delivery amount displays with positive sign             | `+ ₹5,250.00` in orange font                                        | [ ]       |
| **3** | Customer Ledger Statement shows both Orders and Payments      | Numbers `#1, #2, #3, #4...` appear sequentially with no missing rows | [ ]       |
| **4** | Mathematical consistency on Payment Receipts card             | `previousBalance - paymentAmount == balanceRemaining`                | [ ]       |
| **5** | Mathematical consistency on Order Delivery card               | `previousBalance + orderTotalAmount == balanceRemaining`             | [ ]       |
| **6** | Outstanding Balance header card matches final ledger row      | Top outstanding balance equals final transaction `balanceRemaining`  | [ ]       |
| **7** | Filter toggle (`All` / `Delivery Memo` / `Tax Invoice`) | Balances update correctly without crashes                              | [ ]       |
