# 💳 Sales Executive Payment Collection API & Integration Guide

Complete reference and integration manual for the **Sales Executive Mobile / Web Application** to collect customer payments, view payment histories, and track real-time approval status.

---

## 📌 Table of Contents
1. [Architecture & Workflow Overview](#1-architecture--workflow-overview)
2. [Security & Isolation Rules](#2-security--isolation-rules)
3. [Base URL & Authentication](#3-base-url--authentication)
4. [API Endpoints Reference](#4-api-endpoints-reference)
   - [API 1: Get Customer Payment Summary (Screen 2)](#api-1-get-customer-payment-summary-for-create-payment-screen)
   - [API 2: Submit Customer Payment (Screen 2 ➔ 3)](#api-2-submit-customer-payment)
   - [API 3: Get Sales Executive Payments List (Screen 1)](#api-3-get-sales-executive-payments-list-screen-1)
   - [API 4: Get Single Payment Details (Screen 4)](#api-4-get-single-payment-details-screen-4)
5. [Payment Modes & Field Requirements](#5-payment-modes--field-requirements)
6. [Approval Lifecycle & Admin Synchronization](#6-approval-lifecycle--admin-synchronization)
7. [Frontend / Mobile Integration Code Samples](#7-frontend--mobile-integration-code-samples)
8. [Common Error Codes & Troubleshooting](#8-common-error-codes--troubleshooting)

---

## 1. Architecture & Workflow Overview

```
                                ┌────────────────────────┐
                                │  Sales Executive App   │
                                └──────────┬─────────────┘
                                           │
          1. Select Customer ──────────────┼──────────────► GET /customer-summary/:customerId
          Shows: Gross Outstanding,       │                Returns: Gross Outstanding,
          Payment Under Review & Net       │                Under Review & Net to collect
                                           │
          2. Submit Payment ───────────────┼──────────────► POST /create (Multipart Form-Data)
          (Cash, Cheque, or UPI/NEFT       │                - Generates #TRN... Transaction ID
           with proof photo attachment)    │                - Saves status = "Pending"
                                           │                - Triggers real-time Admin Socket Alert
                                           │
                                ┌──────────┴─────────────┐
                                │   Admin Review Panel   │
                                └──────────┬─────────────┘
                                           │
                       ┌───────────────────┴───────────────────┐
                       │                                       │
                [ Admin Approves ]                     [ Admin Rejects ]
                       │                                       │
        - status = "Approved"                  - status = "Rejected"
        - approvedDate recorded                - rejectedDate & reason recorded
        - Deducted from customer's             - Customer pending balance untouched
          actual pending balance               - Marked with line-through in admin
                                               - Excluded from calculations
```

---

## 2. Security & Isolation Rules

1. **Strict Executive Isolation:**
   - In `GET /api/sales/payments`, sales executives can **only see payments added by themselves**.
   - No executive can view or access payments collected by other sales executives.
2. **Amount Cap Validation:**
   - A sales executive **cannot submit a payment amount greater than the customer's total gross outstanding balance**.
   - If customer gross outstanding is ₹12,450.00, submitting ₹12,451.00 will immediately return `400 Bad Request`.
3. **Pending Status by Default:**
   - When submitted by a sales executive, payment status is always `"Pending"` (displayed as **"Payment Under Review"**).
   - In the mobile app, pending payments are subtracted from gross outstanding to show the net amount left to collect.
4. **Token Expiration & Refresh:**
   - All endpoints require a valid JWT token issued at `/api/sales/auth/login`.

---

## 3. Base URL & Authentication

- **Base URL (Local):** `http://localhost:8000/api/sales/payments`
- **Base URL (Production):** `https://your-api-domain.com/api/sales/payments`

### Authentication Header
Every request must include the JWT token in the `Authorization` header:
```http
Authorization: Bearer <your_sales_executive_jwt_token>
```
*(Alternatively, `x-access-token: <your_token>` is also supported).*

---

## 4. API Endpoints Reference

---

### API 1: Get Customer Payment Summary (for Create Payment Screen)

Fetches the customer's balance metrics to render the two cards shown on **Create Payment (Screen 2)**:
- **Outstanding Amount** (Net amount left to collect)
- **Payment Under Review** (Sum of pending payments currently awaiting admin approval)

#### Endpoint
```http
GET /api/sales/payments/customer-summary/:customerId
```

#### Parameters
| Name | In | Type | Required | Description |
| :--- | :--- | :--- | :--- | :--- |
| `customerId` | Path | `String` | Yes | MongoDB `_id` or Customer `userId` (e.g., `68486ce20cfe118e178186c1`) |

#### Sample Response (`200 OK`)
```json
{
  "success": true,
  "message": "Customer payment summary retrieved successfully",
  "data": {
    "customerId": "68486ce20cfe118e178186c1",
    "userId": "CUST-10492",
    "customerName": "ProCore Automotive",
    "phoneNumber": "9876543210",
    "address": "202/B Nova Residency, Ring Road, Rajkot, Gujarat",
    "customerType": "Wholesaler",
    "grossOutstandingAmount": 20450.00,
    "formattedGrossOutstandingAmount": "₹20,450.00",
    "paymentUnderReview": 8000.00,
    "formattedPaymentUnderReview": "₹8,000.00",
    "outstandingAmount": 12450.00,
    "formattedOutstandingAmount": "₹12,450.00",
    "withTaxOutstanding": 12450.00,
    "withoutTaxOutstanding": 0.00
  }
}
```

---

### API 2: Submit Customer Payment

Submits a payment collection entry with proof attachment. Sends real-time notification to the Admin panel.

#### Endpoint
```http
POST /api/sales/payments/create
```
**Content-Type:** `multipart/form-data`

#### Request Body Fields (Form-Data)

| Field Name | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `userId` / `customerId` | `String` | **Yes** | Customer MongoDB `_id` |
| `paymentAmount` | `Number` | **Yes** | Amount collected (must be `> 0` and `<= grossOutstandingAmount`) |
| `date` / `paymentDate` | `String` | **Yes** | Payment collection date (`YYYY-MM-DD` or `DD/MM/YYYY`) |
| `paymentMode` | `String` | **Yes** | One of: `"Cash"`, `"Cheque"`, or `"UPI/NEFT"` |
| `deliveryMemo` | `Boolean` | No | `true` if Delivery Memo checkbox is checked, else `false` |
| `taxType` | `String` | No | `"withTax"` (default) or `"withoutTax"` |
| `remarks` / `remark` | `String` | No | Note or comment regarding the transaction |

#### Mode-Specific Fields & File Uploads

##### When `paymentMode = "Cash"`:
| Field Name | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `cashVoucherImage` (or `proofImage`) | `File` | Recommended | Photo of Cash payment voucher |

##### When `paymentMode = "Cheque"`:
| Field Name | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `chequeReferenceNumber` | `String` | **Yes** | Cheque leaf number / reference |
| `chequeDate` | `String` | **Yes** | Date on the cheque leaf (`YYYY-MM-DD`) |
| `chequeImage` (or `proofImage`) | `File` | Recommended | Photo of cheque leaf |

##### When `paymentMode = "UPI/NEFT"`:
| Field Name | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `transactionReferenceNumber` | `String` | **Yes** | UTR / UPI Transaction Reference Number |
| `upiScreenImage` (or `proofImage`) | `File` | Recommended | Screenshot of UPI / NEFT success screen |

#### Sample Response (`201 Created`)
```json
{
  "success": true,
  "message": "Payment of ₹12,450.00 recorded successfully under review (#TRN522SHNK)",
  "data": {
    "paymentId": "6920f1883f241331a17bee99",
    "transactionId": "#TRN522SHNK",
    "customer": {
      "customerId": "68486ce20cfe118e178186c1",
      "customerName": "ProCore Automotive",
      "phone": "9876543210"
    },
    "paymentAmount": 12450.00,
    "formattedPaymentAmount": "₹12,450.00",
    "paymentMode": "Cash",
    "deliveryMemo": true,
    "status": "Pending",
    "statusLabel": "Payment Under Review",
    "date": "2026-10-17T11:30:00.000Z",
    "formattedDate": "17/10/2026",
    "salesExecutive": {
      "salesExecutiveId": "6ace0f24f5eb1f0888cf1add",
      "salesExecutiveName": "Ravi Kumar"
    },
    "proofImages": {
      "cashVoucherImage": "https://res.cloudinary.com/.../cash_voucher.jpg",
      "chequeImage": null,
      "upiScreenImage": null
    },
    "balanceMetrics": {
      "grossOutstanding": 20450.00,
      "paymentUnderReview": 20450.00,
      "netOutstanding": 0.00,
      "formattedNetOutstanding": "₹0.00"
    }
  }
}
```

---

### API 3: Get Sales Executive Payments List (Screen 1)

Returns list of payments collected **by the logged-in sales executive only**. Supports status filter tabs, search by transaction ID or customer name, and pagination.

#### Endpoint
```http
GET /api/sales/payments
```

#### Query Parameters
| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `status` | `String` | `"all"` | Filter by tab: `"all"`, `"pending"`, `"approved"`, `"rejected"` |
| `search` | `String` | `""` | Search query matching transaction ID (`#TRN...`) or customer name |
| `page` | `Number` | `1` | Page number |
| `limit` | `Number` | `20` | Results per page |

#### Sample Request
```http
GET /api/sales/payments?status=all&page=1&limit=20
```

#### Sample Response (`200 OK`)
```json
{
  "success": true,
  "message": "Sales executive payments retrieved successfully",
  "data": {
    "counts": {
      "all": 14,
      "pending": 3,
      "approved": 10,
      "rejected": 1
    },
    "payments": [
      {
        "paymentId": "6920f1883f241331a17bee99",
        "transactionId": "#TRN522SHNK",
        "customerName": "ProCore Automotive",
        "customerId": "68486ce20cfe118e178186c1",
        "phoneNumber": "9876543210",
        "paymentAmount": 12450.00,
        "formattedPaymentAmount": "₹12,450.00",
        "paymentMode": "Cash",
        "deliveryMemo": true,
        "status": "Pending",
        "statusColor": "amber",
        "date": "2026-10-17T11:30:00.000Z",
        "formattedDate": "17/10/2026",
        "createdAt": "2026-10-17T11:30:00.000Z",
        "proofImage": "https://res.cloudinary.com/.../cash_voucher.jpg"
      },
      {
        "paymentId": "691f9b33a18d1219b16cbb41",
        "transactionId": "#TRN419KPLA",
        "customerName": "Apex Spares Ltd",
        "customerId": "684541b8b25c0fd4c999bf88",
        "phoneNumber": "9822334455",
        "paymentAmount": 5000.00,
        "formattedPaymentAmount": "₹5,000.00",
        "paymentMode": "UPI/NEFT",
        "deliveryMemo": false,
        "status": "Approved",
        "statusColor": "green",
        "date": "2026-10-15T09:15:00.000Z",
        "formattedDate": "15/10/2026",
        "createdAt": "2026-10-15T09:15:00.000Z",
        "proofImage": "https://res.cloudinary.com/.../upi_screen.jpg"
      }
    ],
    "pagination": {
      "totalRecords": 14,
      "totalPages": 1,
      "currentPage": 1,
      "limit": 20
    }
  }
}
```

---

### API 4: Get Single Payment Details (Screen 4)

Returns comprehensive details for the **Payment Details Screen (Screen 4)**.

#### Endpoint
```http
GET /api/sales/payments/details/:paymentId
```

#### Parameters
| Parameter | In | Type | Required | Description |
| :--- | :--- | :--- | :--- | :--- |
| `paymentId` | Path | `String` | Yes | MongoDB `_id` or `#TRN...` transaction ID |

#### Sample Response (`200 OK`)
```json
{
  "success": true,
  "message": "Payment details retrieved successfully",
  "data": {
    "paymentId": "6920f1883f241331a17bee99",
    "transactionId": "#TRN522SHNK",
    "status": "Pending",
    "statusColor": "amber",
    "statusLabel": "Pending Review",
    "date": "2026-10-17T11:30:00.000Z",
    "formattedDate": "17/10/2026",
    "dateTimeFormatted": "17/10/2026 - 11:30 AM",
    "customer": {
      "customerName": "ProCore Automotive",
      "phoneNumber": "9876543210",
      "address": "202/B Nova Residency, Ring Road, Rajkot, Gujarat",
      "image": "https://res.cloudinary.com/.../customer.jpg",
      "customerType": "Wholesaler"
    },
    "transactionDetails": {
      "paymentAmount": 12450.00,
      "formattedPaymentAmount": "₹12,450.00",
      "paymentMode": "Cheque",
      "deliveryMemo": true,
      "taxType": "withTax",
      "chequeReferenceNumber": "CHQ-882194",
      "chequeDate": "16/10/2026",
      "transactionReferenceNumber": "",
      "cashVoucherImage": null,
      "chequeImage": "https://res.cloudinary.com/.../cheque_leaf.jpg",
      "upiScreenImage": null,
      "proofImage": "https://res.cloudinary.com/.../cheque_leaf.jpg",
      "remarks": "Received first installment against Order #ODN00021"
    },
    "workflow": {
      "createdBy": "salesExecutive",
      "salesExecutiveName": "Ravi Kumar",
      "approvedDate": null,
      "rejectedDate": null,
      "rejectionReason": ""
    }
  }
}
```

---

## 5. Payment Modes & Field Requirements

| Mode | Mobile Radio Label | Backend Value | Required Validation Fields | File Attachment Field |
| :--- | :--- | :--- | :--- | :--- |
| **Cash** | Cash | `"Cash"` | None (Amount & Date are always required) | `cashVoucherImage` |
| **Cheque** | Cheque | `"Cheque"` | `chequeReferenceNumber`, `chequeDate` | `chequeImage` |
| **UPI/NEFT** | UPI/NEFT | `"UPI/NEFT"` | `transactionReferenceNumber` | `upiScreenImage` |

---

## 6. Approval Lifecycle & Admin Synchronization

1. **Pending Stage:**
   - Executive creates payment ➔ Status = `"Pending"`.
   - Admin panel receives instant audio-visual notification + badge count increment.
   - Shows in executive app under **"Payment Under Review"**.
2. **Approved Stage:**
   - Admin verifies proof and clicks **Approve**.
   - Admin balance updates: `totalWithTaxOrdersPendingAmount` is permanently reduced.
   - Payment status becomes `"Approved"`.
3. **Rejected Stage:**
   - Admin rejects payment with reason (e.g., *Cheque bounced / voucher unreadable*).
   - Status becomes `"Rejected"`.
   - In Admin ledger, the row is marked with **line-cut (`line-through`)** and excluded from financial sums.
   - Customer pending balance remains unchanged.

---

## 7. Frontend / Mobile Integration Code Samples

### A. React Native / Axios Form Submission

```javascript
import axios from 'axios';

const submitCustomerPayment = async ({
  customerId,
  paymentAmount,
  paymentDate,
  paymentMode,
  deliveryMemo,
  remarks,
  chequeReferenceNumber,
  chequeDate,
  transactionReferenceNumber,
  proofImageUri,
  token,
}) => {
  const formData = new FormData();
  formData.append('customerId', customerId);
  formData.append('paymentAmount', String(paymentAmount));
  formData.append('date', paymentDate);
  formData.append('paymentMode', paymentMode);
  formData.append('deliveryMemo', String(deliveryMemo));
  if (remarks) formData.append('remarks', remarks);

  if (paymentMode === 'Cheque') {
    formData.append('chequeReferenceNumber', chequeReferenceNumber);
    formData.append('chequeDate', chequeDate);
    if (proofImageUri) {
      formData.append('chequeImage', {
        uri: proofImageUri,
        type: 'image/jpeg',
        name: 'cheque_leaf.jpg',
      });
    }
  } else if (paymentMode === 'UPI/NEFT') {
    formData.append('transactionReferenceNumber', transactionReferenceNumber);
    if (proofImageUri) {
      formData.append('upiScreenImage', {
        uri: proofImageUri,
        type: 'image/jpeg',
        name: 'upi_screenshot.jpg',
      });
    }
  } else if (paymentMode === 'Cash') {
    if (proofImageUri) {
      formData.append('cashVoucherImage', {
        uri: proofImageUri,
        type: 'image/jpeg',
        name: 'cash_voucher.jpg',
      });
    }
  }

  const response = await axios.post(
    'http://localhost:8000/api/sales/payments/create',
    formData,
    {
      headers: {
        'Content-Type': 'multipart/form-data',
        Authorization: `Bearer ${token}`,
      },
    }
  );

  return response.data;
};
```

---

## 8. Common Error Codes & Troubleshooting

| Status Code | Message / Error | Root Cause | Fix |
| :--- | :--- | :--- | :--- |
| `400` | `"Payment amount exceeds customer's total outstanding balance of ₹..."` | Executive entered amount higher than gross debt | Cap amount input at `grossOutstandingAmount` |
| `400` | `"Cheque Reference Number is required for Cheque payment mode"` | Cheque mode selected without leaf number | Ensure input is not empty before form submit |
| `400` | `"Transaction Reference Number is required for UPI/NEFT payment mode"` | UPI mode selected without UTR/ref number | Prompt user to enter transaction ID |
| `401` | `"Access denied. No authentication token provided."` | Missing `Authorization` header | Pass `Bearer <token>` in headers |
| `401` | `"Authentication token has expired. Please log in again."` | JWT token expired | Redirect to executive login screen |
| `404` | `"Customer not found"` | Invalid or non-existent customer ID | Select valid customer from customer dropdown |
