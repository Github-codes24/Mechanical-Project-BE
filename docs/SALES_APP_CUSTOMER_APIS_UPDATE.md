# Sales Mobile App – Customer Onboarding API Changes

## 1. Removed APIs (OTP Flow Removed)

Mobile OTP verification has been removed from customer onboarding. Do not call these endpoints:

| Endpoint | Method | Status | Reason |
| :--- | :--- | :--- | :--- |
| `/api/sales/customers/send-otp` | `POST` | **REMOVED** | OTP is no longer required before customer registration. |
| `/api/sales/customers/verify-otp` | `POST` | **REMOVED** | Customer is created directly in one API call without OTP verification. |

> **App UI Action:** Remove the OTP verification screen/popup. The registration form now directly submits to the Create Customer API.

---

## 2. Modified APIs

### API 1: Create Customer (Single API Call)

Registers a new customer directly without OTP.

- **Endpoint:** `POST /api/sales/customers/create` *(alias: `POST /api/sales/customers/add`)*
- **Method:** `POST`
- **Auth:** `Bearer <Sales_Executive_Token>`
- **Content-Type:** `multipart/form-data`

#### Request Parameters (Form Data)

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| **`fullName`** | String | **Yes** | **Shop Name** (e.g., "Sharma Auto Spares") |
| **`address`** | String | **Yes** | **Shop / Delivery Address** |
| **`city`** | String | **Yes** | **City / Town** (e.g., "Nagpur", "Pune") |
| **`shopPhoto`** | File (Image) | **Yes** | **Shop Storefront Photo** *(accepted as `shopPhoto` or `shopImage`)* |
| **`userId`** | String | **Yes** | Unique username (5-10 chars, no spaces) |
| **`mpin`** | String | **Yes** | 4-digit PIN |
| **`customerType`** | String | **Yes** | `"Retailer"` or `"Wholesaler"` |
| **`contactPersonName`** | String | No | Owner / Contact Person Name (e.g., "Rajesh Sharma") |
| **`phone`** | String | No | Contact Person Number (10 digits if provided; alias: `contactNumber`) |
| **`alternateNumber`** | String | No | Alternate Contact Number (10 digits if provided) |
| **`email`** | String | No | Email address |
| **`aadhaarNumber`** | String | No | 12-digit Aadhaar number |
| **`aadhaarFront`** | File (Image) | No | Aadhaar front photo |
| **`aadhaarBack`** | File (Image) | No | Aadhaar back photo |
| **`image`** | File (Image) | No | Profile photo |
| ~~`gender`~~ | — | **DO NOT SEND** | Field has been removed |

#### Success Response (`HTTP 201 Created`)

```json
{
  "success": true,
  "message": "Customer created successfully and submitted for Admin Approval",
  "data": {
    "_id": "6724a1b2c3d4e5f6a7b8c9d0",
    "userId": "sharma99",
    "fullName": "Sharma Auto Spares",
    "contactPersonName": "Rajesh Sharma",
    "customerType": "Retailer",
    "phone": "9876543210",
    "alternateNumber": "9123456780",
    "email": "sharma@example.com",
    "address": "Shop 12, Main Market Road",
    "city": "Nagpur",
    "image": "https://res.cloudinary.com/.../profile.jpg",
    "createdBy": "salesExecutive",
    "salesExecutiveId": "671fb2c3d4e5f6a7b8c9d012",
    "kyc": {
      "_id": "6724a1b2c3d4e5f6a7b8c9d1",
      "aadhaarNumber": "123456789012",
      "aadhaarFront": "https://res.cloudinary.com/.../front.jpg",
      "aadhaarBack": "https://res.cloudinary.com/.../back.jpg",
      "shopPhoto": "https://res.cloudinary.com/.../shop.jpg",
      "status": "pending"
    },
    "referralCode": "AB12CD34"
  }
}
```

> **Approval Note:** Customer KYC status will be `"pending"` until approved by Admin.

---

### API 2: Update Customer (When KYC Rejected)

Allows Sales Executive to edit and resubmit customer details if Admin rejected KYC.

- **Endpoint:** `PUT /api/sales/customers/update/:customerId`
- **Method:** `PUT`
- **Auth:** `Bearer <Sales_Executive_Token>`
- **Content-Type:** `multipart/form-data`

#### Request Parameters (Form Data)

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| **`fullName`** | String | No | Updated Shop Name |
| **`contactPersonName`** | String | No | Updated Owner / Contact Person Name |
| **`phone`** | String | No | Updated Contact Person Number (10 digits) |
| **`alternateNumber`** | String | No | Updated Alternate Number (10 digits) |
| **`city`** | String | No | Updated City / Town |
| **`address`** | String | No | Updated Shop Address |
| **`customerType`** | String | No | `"Retailer"` or `"Wholesaler"` |
| **`shopPhoto`** | File (Image) | No | New Shop Photo |
| **`aadhaarNumber`** | String | No | 12-digit Aadhaar number |
| **`aadhaarFront`** | File (Image) | No | New Aadhaar front photo |
| **`aadhaarBack`** | File (Image) | No | New Aadhaar back photo |
| **`image`** | File (Image) | No | New profile photo |
| **`email`** | String | No | Updated email |
| ~~`userId`~~ | — | **DO NOT SEND** | User ID cannot be edited by Sales Executive |
| ~~`gender`~~ | — | **DO NOT SEND** | Field has been removed |

#### Success Response (`HTTP 200 OK`)

```json
{
  "success": true,
  "message": "Customer details updated successfully",
  "data": {
    "_id": "6724a1b2c3d4e5f6a7b8c9d0",
    "userId": "sharma99",
    "fullName": "Sharma Auto Spares",
    "contactPersonName": "Rajesh Sharma",
    "customerType": "Retailer",
    "phone": "9876543210",
    "alternateNumber": "9123456780",
    "city": "Nagpur",
    "email": "sharma@example.com",
    "address": "Shop 12, Main Market Road",
    "image": "https://res.cloudinary.com/.../profile.jpg",
    "kyc": {
      "aadhaarNumber": "123456789012",
      "aadhaarFront": "https://res.cloudinary.com/.../front.jpg",
      "aadhaarBack": "https://res.cloudinary.com/.../back.jpg",
      "shopImage": "https://res.cloudinary.com/.../shop.jpg",
      "status": "pending"
    }
  }
}
```

---

### API 3: Get Customer Details

- **Endpoint:** `GET /api/sales/customers/details/:customerId`
- **Method:** `GET`
- **Auth:** `Bearer <Sales_Executive_Token>`

#### Updated Fields in `data`:
- `fullName`: Contains the **Shop Name**.
- `contactPersonName`: Contains the **Owner / Contact Person Name** (or `null`).
- `phone`: **Contact Person Number** (or `""`).
- `alternateNumber`: **Alternate Contact Number** (or `null`).
- `city`: **Shop City / Town** (or `""`).
- `address`: **Shop / Delivery Address**.
- `kyc.shopPhoto` & `kyc.shopImage`: Storefront photo URL.
- ~~`gender`~~: Removed.
