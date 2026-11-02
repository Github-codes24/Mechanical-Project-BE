# Sales Executive Mobile App – Customer Onboarding & KYC API Documentation

## 1. Overview of Changes

The customer onboarding process for the Sales Executive Mobile App has been streamlined:
1. **OTP Verification Removed:** There is no need to send or verify SMS OTP when registering a customer. Registration is now done in a **single direct API call**.
2. **Shop-First Identity:** The primary identity is now the **Shop Name** (`fullName`).
3. **Owner / Contact Person Name:** Added `contactPersonName` for the owner/contact person.
4. **Mandatory Fields:** Shop Name (`fullName`), Shop Address (`address`), City (`city`), Shop Storefront Photo (`shopPhoto`), User ID (`userId`), MPIN (`mpin`), and Customer Type (`customerType`).
5. **Optional Phone Numbers:** Contact Person Number (`phone`) and Alternate Number (`alternateNumber`) are both optional. (If entered, must be 10 digits).
6. **Gender Removed:** Gender has been completely removed from the form and payload.
7. **Approval Workflow:** Customers added by a Sales Executive are created with KYC status **"pending"** awaiting Admin Approval. Admin receives an instant notification to review and approve/reject.

---

## 2. Removed / Deprecated APIs

The following endpoints are **no longer required** for customer onboarding and should be removed from the onboarding screen flow:

### • `POST /api/sales/customers/send-otp` (or `/sendOtp`)
- **Status:** **REMOVED FROM ONBOARDING FLOW**
- **Reason:** Phone number OTP verification is no longer required before adding a customer.

### • `POST /api/sales/customers/verify-otp` (or `/verifyOtp`)
- **Status:** **REMOVED FROM ONBOARDING FLOW**
- **Reason:** Customers are created directly in one API call without OTP verification.

> **Mobile UI Action:** Remove the OTP input dialog/screen from the Add Customer flow. The form now submits directly to the Create Customer API.

---

## 3. Modified APIs

### API 1: Create Customer (Single API Onboarding)

Creates a new retailer or wholesaler customer directly without OTP verification.

- **Endpoint:** `POST /api/sales/customers/create` *(alias: `/api/sales/customers/add`)*
- **Method:** `POST`
- **Authentication:** `Bearer <Sales_Executive_Token>`
- **Content-Type:** `multipart/form-data`

#### Request Parameters (Form Data)

| Field Name | Type | Mandatory / Optional | Description |
| :--- | :--- | :--- | :--- |
| **`fullName`** | String | **Mandatory** | **Shop Name** (e.g. "Sharma Auto Spares") |
| **`address`** | String | **Mandatory** | **Shop / Delivery Address** (Shop number, street, area) |
| **`city`** | String | **Mandatory** | **City / Town** (e.g. "Nagpur", "Pune") |
| **`shopPhoto`** | File (Image) | **Mandatory** | **Shop Storefront Photo** *(accepted as `shopPhoto` or `shopImage`)* |
| **`userId`** | String | **Mandatory** | Unique username (5 to 10 characters, no spaces) |
| **`mpin`** | String | **Mandatory** | 4-digit numeric login PIN |
| **`customerType`** | String | **Mandatory** | `"Retailer"` or `"Wholesaler"` |
| **`contactPersonName`** | String | **Optional** | Owner or contact person's name (e.g. "Rajesh Sharma") |
| **`phone`** | String | **Optional** | Primary Contact Person Number (10 digits if provided; alias: `contactNumber`) |
| **`alternateNumber`** | String | **Optional** | Alternate Contact Number (10 digits if provided) |
| **`email`** | String | **Optional** | Valid email address |
| **`aadhaarNumber`** | String | **Optional** | 12-digit Aadhaar number |
| **`aadhaarFront`** | File (Image) | **Optional** | Aadhaar card front side photo |
| **`aadhaarBack`** | File (Image) | **Optional** | Aadhaar card back side photo |
| **`image`** | File (Image) | **Optional** | Customer profile avatar photo |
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
    "isPhoneVerified": false,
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

> **Note on KYC Status:** The newly created customer will have `kyc.status = "pending"`. The Sales Executive can view the customer in their customer list under the "Pending" tab until approved by Admin.

---

### API 2: Update / Resubmit Customer (When KYC Rejected)

Allows the Sales Executive to edit and resubmit customer details if the Admin has rejected their KYC.

- **Endpoint:** `PUT /api/sales/customers/update/:customerId`
- **Method:** `PUT`
- **Authentication:** `Bearer <Sales_Executive_Token>`
- **Content-Type:** `multipart/form-data`

#### Request Parameters (Form Data)

| Field Name | Type | Status | Description |
| :--- | :--- | :--- | :--- |
| **`fullName`** | String | Optional | Updated Shop Name |
| **`contactPersonName`** | String | Optional | Updated Owner / Contact Person Name |
| **`phone`** | String | Optional | Updated Contact Person Number (10 digits) |
| **`alternateNumber`** | String | Optional | Updated Alternate Number (10 digits) |
| **`city`** | String | Optional | Updated City / Town |
| **`address`** | String | Optional | Updated Shop Address |
| **`customerType`** | String | Optional | `"Retailer"` or `"Wholesaler"` |
| **`shopPhoto`** | File | Optional | New Shop Photo |
| **`aadhaarNumber`** | String | Optional | 12-digit Aadhaar number |
| **`aadhaarFront`** | File | Optional | New Aadhaar front side |
| **`aadhaarBack`** | File | Optional | New Aadhaar back side |
| **`image`** | File | Optional | New Profile photo |
| **`email`** | String | Optional | Updated Email |
| ~~`userId`~~ | — | **Cannot be changed** | User ID cannot be edited by Sales Executive |
| ~~`gender`~~ | — | **DO NOT SEND** | Removed |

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

Fetches full details of a single customer.

- **Endpoint:** `GET /api/sales/customers/details/:customerId`
- **Method:** `GET`
- **Authentication:** `Bearer <Sales_Executive_Token>`

#### Response Updates in `data`:
- `fullName`: Contains the **Shop Name**.
- `contactPersonName`: Contains the **Owner / Contact Person Name** (or `null`).
- `phone`: Primary **Contact Person Number** (or `""`).
- `alternateNumber`: **Alternate Contact Number** (or `null`).
- `city`: **Shop City / Town** (or `""`).
- `address`: **Shop / Delivery Address**.
- `kyc.shopPhoto` & `kyc.shopImage`: Storefront photo URL.
- `gender`: Deprecated / removed.

---

### API 4: Customer Directory List

Fetches the list of customers assigned to or added by the Sales Executive.

- **Endpoint:** `GET /api/sales/dashboard/customers`
- **Method:** `GET`
- **Authentication:** `Bearer <Sales_Executive_Token>`
- **Query Parameters:**
  - `page`: Page number (default: 1)
  - `limit`: Records per page (default: 10)
  - `filter`: Tab filter — `"all"`, `"added_by_you"`, `"approved"`, `"pending"`, `"rejected"`
  - `customerType`: `"Retailer"` or `"Wholesaler"`
  - `search`: Keyword string

#### Search Enhancement:
The `search` query parameter now searches across all of the following fields:
- Shop Name (`fullName`)
- Owner / Contact Person Name (`contactPersonName`)
- Contact Person Number (`phone`)
- Alternate Number (`alternateNumber`)
- City (`city`)
- Address (`address`)
- User ID (`userId`)
- Email (`email`)

#### Customer Item in Response `data[]`:
Each customer item in the array now includes:
```json
{
  "_id": "6724a1b2c3d4e5f6a7b8c9d0",
  "userId": "sharma99",
  "fullName": "Sharma Auto Spares",
  "contactPersonName": "Rajesh Sharma",
  "phone": "9876543210",
  "alternateNumber": "9123456780",
  "city": "Nagpur",
  "email": "sharma@example.com",
  "address": "Shop 12, Main Market Road",
  "image": "https://res.cloudinary.com/.../profile.jpg",
  "customerType": "Retailer",
  "kycStatus": "approved",
  "isVerified": true,
  "isAddedByYou": true,
  "canEdit": false,
  "outstandingAmount": 1500,
  "formattedAmount": "₹1,500.00"
}
```

---

### API 5: Customers Outstanding List

Fetches customers with outstanding balances.

- **Endpoint:** `GET /api/sales/dashboard/customers-outstanding`
- **Method:** `GET`
- **Authentication:** `Bearer <Sales_Executive_Token>`

#### Search & Fields:
- The `search` parameter searches Shop Name (`fullName`), Owner Name (`contactPersonName`), Phone (`phone`), Alternate Number (`alternateNumber`), and City (`city`).
- Each customer object returned in `data[]` includes `contactPersonName`, `alternateNumber`, and `city`.

---

## 4. Summary of Mobile App UI Checklist

| Screen | UI Changes Required |
| :--- | :--- |
| **Add Customer Screen** | • Rename input label **"Full Name"** $\rightarrow$ **"Shop Name *"** (Mandatory).<br>• Add input **"Owner / Contact Person Name"** (Optional).<br>• Label **"Contact Person Number"** (Optional, 10 digits).<br>• Add input **"Alternate Contact Number"** (Optional, 10 digits).<br>• Mark **"City *"** as Mandatory.<br>• Mark **"Shop / Delivery Address *"** as Mandatory.<br>• Mark **"Shop Photo *"** as Mandatory (Required file upload).<br>• **Remove "Gender" dropdown** completely.<br>• Mark Aadhaar number & Aadhaar photos as Optional.<br>• **Remove OTP screen / Send OTP button** — submit form directly to `POST /api/sales/customers/create`. |
| **Customer List Screen** | • Display **Shop Name** as primary title.<br>• Display **Owner Name** & **Contact Person Number** as subtitle.<br>• Display **City** badge.<br>• Search bar can search by Shop Name, Owner Name, City, or Mobile Number. |
| **Customer Details Screen** | • Show **Shop Name** prominently.<br>• Show **Owner Name**, **Contact Person Number**, **Alternate Number**, **City**, and **Address**.<br>• Display **Shop Photo** prominently under KYC photos.<br>• Show KYC badge: **"Pending Admin Approval"**, **"Approved"**, or **"Rejected"**. |
