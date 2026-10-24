# Sales App API Documentation

Comprehensive API documentation for the **Sales Mobile Application**, covering **Authentication (Sign In, Forgot Password, OTP, Reset Password)** and **Account (Profile Details, Edit Profile with Avatar, Change Password, Logout)**.

---

## 📌 Architecture & Design Highlights
1. **Password Policy:** Plain-text passwords without bcrypt hashing (as provisioned by Admin and matched directly upon login).
2. **Flexible Login:** Sales Executives can log in using either their registered **Email** OR **10-digit Mobile Number**.
3. **Session Management:** Secure **JWT Bearer Token** issued upon login with a 30-day validity.
4. **Account & Profile:** Protected routes requiring `Authorization: Bearer <token>`.
5. **OTP Verification:** 4-digit numeric OTP with 10-minute expiry for password recovery.
6. **Avatar Upload:** Direct integration with Cloudinary for profile pictures (`multipart/form-data`).

---

## 🌐 Base URL
* **Development:** `http://localhost:8000`
* **Production:** `https://your-domain.com`

---

## 🧪 Test Sales Executive Credentials (Currently in Database)
* **Mobile Number:** `9876543210`
* **Email:** `leslie.alexander@example.com`
* **Plain Password:** `Leslie@9876`

---

## 📋 Summary of Endpoints

| Category | Method | Endpoint | Auth Required | UI Screen |
|---|---|---|---|---|
| **Auth** | `POST` | `/api/sales/auth/login` | No | **Sign In** |
| **Auth** | `POST` | `/api/sales/auth/forgot-password` | No | **Forgot Password** |
| **Auth** | `POST` | `/api/sales/auth/verify-otp` | No | **Verify OTP** |
| **Auth** | `POST` | `/api/sales/auth/reset-password` | No | **Reset Password** |
| **Account** | `GET` | `/api/sales/account/profile` | Bearer Token | **Account Tab / My Profile** |
| **Account** | `PUT` | `/api/sales/account/change-password` | Bearer Token | **Change Password** |
| **Account** | `POST` | `/api/sales/account/logout` | Bearer Token | **Logout** |
| **Dashboard** | `GET` | `/api/sales/dashboard` | Bearer Token | **Home / Dashboard Tab** |
| **Dashboard** | `GET` | `/api/sales/dashboard/customers-outstanding` | Bearer Token | **Customer's Outstanding (View All)** |
| **Customers** | `GET` | `/api/sales/dashboard/customers` | Bearer Token | **Customers Tab (View All)** |
| **Orders** | `GET` | `/api/sales/orders` | Bearer Token | **Orders Tab (View All)** |
| **Orders** | `GET` | `/api/sales/orders/form/customers` | Bearer Token | **Select Customer Dropdown** |
| **Orders** | `GET` | `/api/sales/orders/form/categories` | Bearer Token | **Product Category Dropdown** |
| **Orders** | `GET` | `/api/sales/orders/form/products` | Bearer Token | **Search Product Dropdown** |
| **Orders** | `POST` | `/api/sales/orders/create` | Bearer Token | **Submit Order Action** |
| **Orders** | `GET` | `/api/sales/orders/details/:orderId` | Bearer Token | **Order Details Screen** |
| **Customers** | `GET` | `/api/sales/customers/customer-types` | Bearer Token | **Customer Type Dropdown** |
| **Customers** | `POST` | `/api/sales/customers/send-otp` | Bearer Token | **Contact Number Verify (Send OTP)** |
| **Customers** | `POST` | `/api/sales/customers/verify-otp` | Bearer Token | **Verify OTP Modal Action** |
| **Customers** | `POST` | `/api/sales/customers/create` | Bearer Token | **Add Customer Action** |
| **Customers** | `GET` | `/api/sales/customers/details/:customerId` | Bearer Token | **Customer Details Screen** |
| **Customers** | `PUT` | `/api/sales/customers/update/:customerId` | Bearer Token | **Edit Customer Action** |
| **Visits** | `GET` | `/api/sales/visits/form/customers` | Bearer Token | **Screen 2: Choose Customer Dropdown** |
| **Visits** | `POST` | `/api/sales/visits/add` | Bearer Token | **Screen 2: Add Visit Data Action** |
| **Visits** | `GET` | `/api/sales/visits/my-visits` | Bearer Token | **Screen 4: My Visit Screen (with Date Filters)** |
| **Visits** | `GET` | `/api/sales/visits/details/:visitId` | Bearer Token | **Single Visit Details** |

---

# 1. Authentication Endpoints

---

### 1.1 Sign In (Login)
Authenticates a sales executive using their email address or 10-digit mobile number along with their plain text password.

* **URL:** `/api/sales/auth/login`
* **Method:** `POST`
* **Headers:** `Content-Type: application/json`
* **Auth Required:** No

#### Request Body
| Field | Type | Required | Description |
|---|---|---|---|
| `identifier` | `String` | Yes | Registered Email (e.g. `leslie.alexander@example.com`) OR Mobile Number (e.g. `9876543210`). *(Aliases: `emailOrMobile`, `email`, `mobileNumber`)* |
| `password` | `String` | Yes | Plain text password |

#### Example Request
```json
{
  "identifier": "9876543210",
  "password": "Leslie@9876"
}
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Login successful",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "data": {
    "_id": "6ace0f24f5eb1f0888cf1add",
    "executiveName": "Leslie Alexander",
    "dob": "1996-12-31T18:30:00.000Z",
    "mobileNumber": "9876543210",
    "email": "leslie.alexander@example.com",
    "password": "Leslie@9876",
    "address": "3517 W. Gray St. Utica, Pennsylvania 57867",
    "joiningDate": "2024-01-14T18:30:00.000Z",
    "image": "https://res.cloudinary.com/.../profile.jpg",
    "status": "active",
    "createdAt": "2026-10-13T10:59:48.100Z",
    "updatedAt": "2026-10-13T10:59:48.100Z",
    "dobFormatted": "01/01/1997",
    "joiningDateFormatted": "15/01/2024",
    "age": 29
  }
}
```

#### Error Responses
* **400 Bad Request (Missing Fields / Invalid Password):**
```json
{
  "success": false,
  "message": "Invalid Email/Mobile Number or Password"
}
```
* **403 Forbidden (Inactive Account):**
```json
{
  "success": false,
  "message": "Your account is deactivated. Please contact administrator."
}
```

---

### 1.2 Forgot Password (Request 4-digit OTP)
Generates and sends a 4-digit OTP to the registered phone/email for password recovery.

* **URL:** `/api/sales/auth/forgot-password`
* **Method:** `POST`
* **Headers:** `Content-Type: application/json`
* **Auth Required:** No

#### Request Body
| Field | Type | Required | Description |
|---|---|---|---|
| `identifier` | `String` | Yes | Registered Email OR Mobile Number. *(Aliases: `emailOrMobile`, `email`, `mobileNumber`)* |

#### Example Request
```json
{
  "identifier": "9876543210"
}
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "A 4 digit OTP has been sent to +91 9876543210",
  "data": {
    "identifier": "9876543210",
    "mobileNumber": "9876543210",
    "email": "leslie.alexander@example.com",
    "maskedPhone": "+91 9876543210",
    "maskedEmail": "le****@example.com",
    "otp": "4821"
  }
}
```

#### Error Responses
* **404 Not Found:**
```json
{
  "success": false,
  "message": "No sales executive found with the provided Email or Mobile Number"
}
```

---

### 1.3 Verify OTP
Validates the 4-digit OTP submitted by the user.

* **URL:** `/api/sales/auth/verify-otp`
* **Method:** `POST`
* **Headers:** `Content-Type: application/json`
* **Auth Required:** No

#### Request Body
| Field | Type | Required | Description |
|---|---|---|---|
| `identifier` | `String` | Yes | Registered Email OR Mobile Number |
| `otp` | `String` | Yes | Exactly 4 digits OTP (e.g. `"4821"`) |

#### Example Request
```json
{
  "identifier": "9876543210",
  "otp": "4821"
}
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "OTP verified successfully. Please create your new password.",
  "data": {
    "identifier": "9876543210",
    "isOtpVerified": true
  }
}
```

#### Error Responses
* **400 Bad Request (Invalid OTP):**
```json
{
  "success": false,
  "message": "Invalid OTP. Please check and try again."
}
```
* **400 Bad Request (Expired OTP):**
```json
{
  "success": false,
  "message": "OTP has expired. Please request a new OTP."
}
```

---

### 1.4 Reset Password
Sets the new plain-text password for the executive after successful OTP verification.

* **URL:** `/api/sales/auth/reset-password`
* **Method:** `POST` *(also supports `PUT`)*
* **Headers:** `Content-Type: application/json`
* **Auth Required:** No

#### Request Body
| Field | Type | Required | Description |
|---|---|---|---|
| `identifier` | `String` | Yes | Registered Email OR Mobile Number |
| `newPassword` | `String` | Yes | New plain text password (min 6 characters) |
| `confirmPassword`| `String` | Yes | Must match `newPassword` |

#### Example Request
```json
{
  "identifier": "9876543210",
  "newPassword": "Leslie@New2026",
  "confirmPassword": "Leslie@New2026"
}
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Password Reset Successful! Your password has been successfully updated. You can now use your new credentials to sign in to your account."
}
```

#### Error Responses
* **400 Bad Request (Mismatch):**
```json
{
  "success": false,
  "message": "New password and Confirm password do not match"
}
```
* **400 Bad Request (Unverified OTP):**
```json
{
  "success": false,
  "message": "Please verify OTP before resetting your password"
}
```

---

# 2. Account & Profile Endpoints (Authenticated)

> **Authorization:** All endpoints in this section require the header:  
> `Authorization: Bearer <YOUR_JWT_TOKEN>`

---

### 2.1 Get My Profile / Account Details
Fetches the logged-in sales executive's personal profile information matching the UI screen.

* **URL:** `/api/sales/account/profile`
* **Method:** `GET`
* **Headers:**  
  * `Authorization: Bearer <token>`
* **Auth Required:** Yes

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Sales executive profile retrieved successfully",
  "data": {
    "_id": "6ace0f24f5eb1f0888cf1add",
    "executiveName": "Leslie Alexander",
    "dob": "1996-12-31T18:30:00.000Z",
    "mobileNumber": "9876543210",
    "email": "leslie.alexander@example.com",
    "password": "Leslie@9876",
    "address": "3517 W. Gray St. Utica, Pennsylvania 57867",
    "joiningDate": "2024-01-14T18:30:00.000Z",
    "image": "https://res.cloudinary.com/.../profile.jpg",
    "status": "active",
    "createdAt": "2026-10-13T10:59:48.100Z",
    "updatedAt": "2026-10-13T10:59:48.100Z",
    "dobFormatted": "01/01/1997",
    "joiningDateFormatted": "15/01/2024",
    "age": 29
  }
}
```

#### Error Response (401 Unauthorized)
```json
{
  "success": false,
  "message": "Access denied. No authentication token provided."
}
```

---

### 2.2 Change Password (Authenticated)
Allows the logged-in sales executive to update their password from the app's Account settings screen.

* **URL:** `/api/sales/account/change-password`
* **Method:** `PUT`
* **Headers:**  
  * `Authorization: Bearer <token>`  
  * `Content-Type: application/json`
* **Auth Required:** Yes

#### Request Body
| Field | Type | Required | Description |
|---|---|---|---|
| `oldPassword` | `String` | Yes | Current plain-text password |
| `newPassword` | `String` | Yes | New plain-text password (min 6 characters) |
| `confirmPassword` | `String` | Yes | Must match `newPassword` |

#### Example Request
```json
{
  "oldPassword": "Leslie@9876",
  "newPassword": "Leslie@NewPass2026",
  "confirmPassword": "Leslie@NewPass2026"
}
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Password Change Successful! Your password has been successfully updated. You can now use your new credentials to log in to your account."
}
```

#### Error Responses
* **400 Bad Request (Wrong Old Password):**
```json
{
  "success": false,
  "message": "Old password is incorrect"
}
```
* **400 Bad Request (Mismatch):**
```json
{
  "success": false,
  "message": "New password and Confirm password do not match"
}
```
* **400 Bad Request (Reused Same Password):**
```json
{
  "success": false,
  "message": "New password cannot be the same as your old password"
}
```

---

### 2.4 Logout
Terminates the executive's session.

* **URL:** `/api/sales/account/logout`
* **Method:** `POST`
* **Headers:**  
  * `Authorization: Bearer <token>`
* **Auth Required:** Yes

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Logout successful. You have been signed out."
}
```

---

# 3. Dashboard & Operations Endpoints

---

### 3.1 Get Consolidated Dashboard
Fetches the complete initial state for the **Home / Dashboard** screen:
- Executive profile greeting (e.g. `Good Morning,\nEleanor Pena!`)
- Filterable Snapshot metrics (Customer Onboarded, Total Orders, Approved Orders, Rejected Orders)
- Top 5 preview for Customer's Outstanding with pending amounts formatted as `₹ XX,XXX`
- Top 5 preview for Recent Customers
- Top 5 preview for Recent Orders with `#` orderId, status tags, and formatted dates

* **URL:** `/api/sales/dashboard`
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes
* **Query Parameters:**
  * `timeframe` *(optional)*: `this_month` (default), `today`, `this_week`, `this_year`, `all`
  * `startDate` *(optional)*: Custom range start (e.g. `2026-10-01`)
  * `endDate` *(optional)*: Custom range end (e.g. `2026-10-31`)

#### Example Request
```http
GET /api/sales/dashboard?timeframe=this_month HTTP/1.1
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Dashboard data retrieved successfully",
  "data": {
    "executive": {
      "_id": "6ace0f24f5eb1f0888cf1add",
      "executiveName": "Eleanor Pena",
      "mobileNumber": "9876543210",
      "email": "leslie.alexander@example.com",
      "greeting": "Good Morning,\nEleanor Pena!",
      "timeGreeting": "Good Morning"
    },
    "snapshot": {
      "timeframe": "this_month",
      "customerOnboarded": 75,
      "totalOrder": 1,
      "approvedOrder": 0,
      "rejectedOrder": 0,
      "pendingOrder": 1
    },
    "customersOutstanding": {
      "totalCount": 80,
      "totalOutstandingAmount": 1126224.68,
      "formattedTotalOutstandingAmount": "₹ 11,26,224.68",
      "preview": [
        {
          "_id": "6aae37002ee87b90fe9e75ea",
          "userId": "swayam",
          "fullName": "ProCare Automotive",
          "phone": "9876543210",
          "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
          "image": "https://res.cloudinary.com/di2uufflb/image/upload/.../profile.jpg",
          "outstandingAmount": 12900,
          "formattedAmount": "₹ 12,900"
        }
      ]
    },
    "customers": {
      "totalCount": 140,
      "preview": [
        {
          "_id": "686b471919676c70d8a8909e",
          "userId": "Cllubricant",
          "fullName": "ProCare Automotive",
          "phone": "9876543210",
          "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
          "image": "https://res.cloudinary.com/.../img.png",
          "customerType": "Wholesaler",
          "outstandingAmount": 12900,
          "formattedAmount": "₹ 12,900",
          "createdAt": "2025-07-07T04:03:37.931Z"
        }
      ]
    },
    "orders": {
      "totalCount": 1,
      "preview": [
        {
          "_id": "6ad08d06c4427968612ff6ea",
          "orderId": "ODN000000001",
          "formattedOrderId": "#ODN000000001",
          "status": "Pending",
          "customerName": "ProCare Automotive",
          "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
          "phone": "9876543210",
          "date": "2026-10-15T08:21:26.224Z",
          "dateTimeFormatted": "15/10/2026 - 01:51 PM",
          "totalAmount": 11610,
          "formattedTotalAmount": "₹ 11,610",
          "pendingAmount": 11610,
          "itemCount": 2
        }
      ]
    }
  }
}
```

---

### 3.2 Customer's Outstanding (View All Screen)
Serves the dedicated **Customer's Outstanding** screen containing full search across names, phone numbers, addresses, and user IDs, along with pagination and outstanding summary totals.

* **URL:** `/api/sales/dashboard/customers-outstanding` *(or alias `/api/sales/customers/outstanding`)*
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes
* **Query Parameters:**
  * `search` *(optional)*: Search keyword (e.g. `ProCare`, `9876543210`, `Andheri`)
  * `page` *(optional)*: Page number (default: `1`)
  * `limit` *(optional)*: Records per page (default: `10`)

#### Example Request
```http
GET /api/sales/dashboard/customers-outstanding?page=1&limit=10&search=ProCare HTTP/1.1
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Customer's outstanding list retrieved successfully",
  "pagination": {
    "totalRecords": 80,
    "currentPage": 1,
    "totalPages": 8,
    "limit": 10,
    "hasNextPage": true,
    "hasPrevPage": false
  },
  "summary": {
    "totalOutstandingAmount": 1126224.68,
    "formattedTotalOutstandingAmount": "₹ 11,26,224.68",
    "totalCustomersWithOutstanding": 80
  },
  "data": [
    {
      "_id": "68c7fab3d7529c167b2175fb",
      "userId": "swayam",
      "fullName": "ProCare Automotive",
      "phone": "9876543210",
      "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
      "image": "https://res.cloudinary.com/.../file.jpg",
      "customerType": "Wholesaler",
      "kycStatus": "approved",
      "isVerified": true,
      "outstandingAmount": 12900,
      "formattedAmount": "₹ 12,900",
      "createdAt": "2026-09-19T07:17:20.967Z"
    }
  ]
}
```

---

### 3.3 All Customers List (Customers Tab / View All)
Serves the **Customers Tab** listing all customers with search and pagination.

* **URL:** `/api/sales/dashboard/customers` *(or alias `/api/sales/customers`)*
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes
* **Query Parameters:**
  * `search` *(optional)*: Keyword matching name, phone, address, or email
  * `customerType` *(optional)*: Filter by customer category (e.g. `Wholesaler`, `Retailer`)
  * `page` *(optional)*: Default `1`
  * `limit` *(optional)*: Default `10`

#### Example Request
```http
GET /api/sales/dashboard/customers?page=1&limit=10 HTTP/1.1
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Customers list retrieved successfully",
  "pagination": {
    "totalRecords": 140,
    "currentPage": 1,
    "totalPages": 14,
    "limit": 10,
    "hasNextPage": true,
    "hasPrevPage": false
  },
  "data": [
    {
      "_id": "686b471919676c70d8a8909e",
      "userId": "Cllubricant",
      "fullName": "ProCare Automotive",
      "phone": "9876543210",
      "email": "customer@example.com",
      "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
      "image": "https://res.cloudinary.com/.../img.png",
      "customerType": "Wholesaler",
      "kycStatus": "pending",
      "isVerified": false,
      "outstandingAmount": 12900,
      "formattedAmount": "₹ 12,900",
      "createdAt": "2025-07-07T04:03:37.931Z"
    }
  ]
}
```

# 4. Order Creation & Orders Management Flow

---

### 4.1 Form Helper: Select Customer Dropdown
Fetches active customers for the **Select Customer** searchable dropdown on the Create Order screen.
> [!NOTE]
> **Verified Only:** This dropdown strictly filters and returns **only customers whose KYC status is `approved`**. Unverified or pending customers will not appear in this selector.

* **URL:** `/api/sales/orders/form/customers`
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes
* **Query Parameters:**
  * `search` *(optional)*: Search keyword matching customer name, phone, or address

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Customers for order dropdown fetched successfully",
  "data": [
    {
      "_id": "68c7fab3d7529c167b2175fb",
      "userId": "swayam",
      "fullName": "ProCare Automotive",
      "phone": "9876543210",
      "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
      "image": null,
      "customerType": "Wholesaler",
      "outstandingAmount": 29300
    }
  ]
}
```

---

### 4.2 Form Helper: Product Categories Dropdown
Fetches distinct product categories for the **Product Category** searchable dropdown.

* **URL:** `/api/sales/orders/form/categories`
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes
* **Query Parameters:**
  * `search` *(optional)*: Filter category names (e.g. `oil`)

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Product categories fetched successfully",
  "data": [
    { "raw": "engine oil", "displayName": "Engine Oil" },
    { "raw": "control cable", "displayName": "Control Cable" },
    { "raw": "coolant", "displayName": "Coolant" },
    { "raw": "metal parts", "displayName": "Metal Parts" }
  ]
}
```

---

### 4.3 Form Helper: Search Product Dropdown
Fetches products for the **Search Product** searchable dropdown. Returns live unit prices, images, stock count, and visual availability tags (`Available` / `Out of stock`).

* **URL:** `/api/sales/orders/form/products`
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes
* **Query Parameters:**
  * `category` *(optional)*: Category filter (e.g. `engine oil`)
  * `search` *(optional)*: Search product name (e.g. `Castrol`, `Honda`)

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Products for order dropdown fetched successfully",
  "data": [
    {
      "_id": "692069dd3f241331a17bee4c",
      "name": "Honda Motor",
      "category": "motor",
      "price": 6900,
      "formattedPrice": "₹ 6,900",
      "image": "https://res.cloudinary.com/.../file.jpg",
      "stock": 45,
      "isAvailable": true,
      "stockStatus": "Available",
      "tax": 0,
      "discount": 0,
      "description": ""
    },
    {
      "_id": "692069dd3f241331a17bee4e",
      "name": "Kawasaki Motor",
      "category": "motor",
      "price": 16900,
      "formattedPrice": "₹ 16,900",
      "image": "https://res.cloudinary.com/.../kawasaki.jpg",
      "stock": 0,
      "isAvailable": false,
      "stockStatus": "Out of stock",
      "tax": 0,
      "discount": 0,
      "description": ""
    }
  ]
}
```

---

### 4.4 Submit Order (Create Sales Order)
Submits a newly configured order with optional discount percentage. 
- Saved cleanly in the dedicated `SalesOrder` collection with `status: "Pending"`.
- Triggers real-time notification to Admin panel (`orderType: "salesOrder"`).
- Automatically updates customer's pending amount.

* **URL:** `/api/sales/orders/create` *(aliases: `/api/sales/orders/createOrder`, `POST /api/sales/orders`)*
* **Method:** `POST`
* **Headers:** 
  * `Authorization: Bearer <token>`
  * `Content-Type: application/json`
* **Auth Required:** Yes

#### Request Body
```json
{
  "userId": "68c7fab3d7529c167b2175fb",
  "products": [
    {
      "productId": "692069dd3f241331a17bee4c",
      "quantity": 1
    },
    {
      "productId": "691593155ce1900ca4705bc9",
      "quantity": 10
    }
  ],
  "discountPercentage": 10,
  "orderRemark": "Priority delivery requested"
}
```

#### Success Response (201 Created)
```json
{
  "success": true,
  "message": "Order Successfully Created",
  "data": {
    "_id": "6ad08d06c4427968612ff6ea",
    "orderId": "ODN000000001",
    "formattedOrderId": "#ODN000000001",
    "status": "Pending",
    "date": "2026-10-15T08:21:26.224Z",
    "dateTimeFormatted": "15/10/2026 - 01:51 PM",
    "deliveryDetails": {
      "name": "ProCare Automotive",
      "phone": "9876543210",
      "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
      "email": ""
    },
    "products": [
      {
        "productId": "692069dd3f241331a17bee4c",
        "name": "Honda Motor",
        "quantity": 1,
        "amount": 8900,
        "productsTotalAmount": 8900,
        "image": "https://res.cloudinary.com/.../honda.jpg"
      },
      {
        "productId": "691593155ce1900ca4705bc9",
        "name": "Castrol 4T 900ml Engine Oil",
        "quantity": 10,
        "amount": 400,
        "productsTotalAmount": 4000,
        "image": "https://res.cloudinary.com/.../castrol.jpg"
      }
    ],
    "amountDetails": {
      "subTotal": 12900,
      "formattedSubTotal": "₹ 12,900",
      "discountPercentage": 10,
      "discountAmount": 1290,
      "formattedDiscountAmount": "- ₹ 1,290",
      "totalAmount": 11610,
      "formattedTotalAmount": "₹ 11,610",
      "totalAmountPaid": 0,
      "formattedTotalAmountPaid": "₹ 0"
    },
    "customer": {
      "_id": "68c7fab3d7529c167b2175fb",
      "fullName": "ProCare Automotive",
      "phone": "9876543210",
      "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
      "image": null
    }
  }
}
```

---

### 4.5 Get Order Details (Order Details Screen)
Serves the complete **Order Details** screen shown in Screenshot 5.

* **URL:** `/api/sales/orders/details/:orderId` *(or alias `/api/sales/orders/:orderId`)*
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes
* **Path Parameter:** `orderId` (e.g. `ODN000000001` or `#ODN000000001`)

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Order details retrieved successfully",
  "data": {
    "_id": "6ad08d06c4427968612ff6ea",
    "orderId": "ODN000000001",
    "formattedOrderId": "#ODN000000001",
    "status": "Pending",
    "date": "2026-10-15T08:21:26.224Z",
    "dateTimeFormatted": "15/10/2026 - 01:51 PM",
    "deliveryAddress": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
    "products": [
      {
        "productId": "692069dd3f241331a17bee4c",
        "name": "Honda Motor",
        "quantity": 1,
        "price": 8900,
        "formattedPrice": "₹ 8,900",
        "productsTotalAmount": 8900,
        "formattedProductsTotalAmount": "₹ 8,900",
        "image": "https://res.cloudinary.com/.../honda.jpg"
      },
      {
        "productId": "691593155ce1900ca4705bc9",
        "name": "Castrol 4T 900ml Engine Oil",
        "quantity": 10,
        "price": 400,
        "formattedPrice": "₹ 400",
        "productsTotalAmount": 4000,
        "formattedProductsTotalAmount": "₹ 4,000",
        "image": "https://res.cloudinary.com/.../castrol.jpg"
      }
    ],
    "amountDetails": {
      "subTotal": 12900,
      "formattedSubTotal": "₹ 12,900",
      "discountPercentage": 10,
      "discountAmount": 1290,
      "formattedDiscountAmount": "- ₹ 1,290",
      "totalAmount": 11610,
      "formattedTotalAmount": "₹ 11,610",
      "totalAmountPaid": 0,
      "formattedTotalAmountPaid": "₹ 0"
    },
    "customer": {
      "_id": "68c7fab3d7529c167b2175fb",
      "fullName": "ProCare Automotive",
      "phone": "9876543210",
      "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
      "image": null
    }
  }
}
```

---

### 4.6 Get Executive's Orders List (Orders Tab / View All)
Fetches orders created exclusively by the authenticated sales executive. Serves both the dedicated **Orders Tab** and the **View All** action on the **Dashboard (Home)** screen. Supports filter tabs: `All`, `Pending`, `Approved`, `Rejected`, search by order ID / customer details, and pagination.

* **URL:** `/api/sales/orders` *(or alias `/api/sales/dashboard/orders`)*
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes
* **Query Parameters:**
  * `orderId` *(optional)*: Filter by exact Order ID (e.g. `ODN000000001` or `#ODN000000001`)
  * `status` *(optional)*: `All` (default), `Pending`, `Approved`, `Rejected`
  * `customerId` or `userId` *(optional)*: Filter orders for a specific customer
  * `search` *(optional)*: Search keyword matching orderId, customer name, phone, address
  * `page` *(optional)*: Page number (default: `1`)
  * `limit` *(optional)*: Records per page (default: `10`)

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Sales executive orders retrieved successfully",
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
      "_id": "6ad08d06c4427968612ff6ea",
      "orderId": "ODN000000001",
      "formattedOrderId": "#ODN000000001",
      "status": "Pending",
      "customerName": "ProCare Automotive",
      "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
      "phone": "9876543210",
      "date": "2026-10-15T08:21:26.224Z",
      "dateTimeFormatted": "15/10/2026 - 01:51 PM",
      "totalAmount": 11610,
      "formattedTotalAmount": "₹ 11,610",
      "itemCount": 2
    }
  ]
}
```

---

# 5. Customer Onboarding & Management Flow (Sales App)

---

### 5.1 Form Helper: Customer Types Dropdown
Fetches the allowed customer categories for the **Customer Type** dropdown on the Add / Edit Customer screen.

* **URL:** `/api/sales/customers/customer-types`
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Customer types fetched successfully",
  "data": [
    { "type": "Retailer", "label": "Retailer" },
    { "type": "Wholesaler", "label": "Wholesaler" }
  ],
  "customerTypes": ["Retailer", "Wholesaler"]
}
```

---

### 5.2 Contact Number Verify: Request OTP
Triggered when the Sales Executive enters the customer's 10-digit mobile number and taps **Verify**.

* **URL:** `/api/sales/customers/send-otp`
* **Method:** `POST`
* **Headers:** 
  * `Authorization: Bearer <token>`
  * `Content-Type: application/json`
* **Auth Required:** Yes

#### Request Body
```json
{
  "phone": "9876543210"
}
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "A 4 digit OTP has been sent to customer mobile number 9876543210",
  "data": {
    "phone": "9876543210",
    "otp": "9216",
    "expiresIn": "10 minutes"
  }
}
```

---

### 5.3 Contact Number Verify: Verify OTP (Modal Action)
Validates the 4-digit OTP entered in the **Verify OTP** popup modal.

* **URL:** `/api/sales/customers/verify-otp`
* **Method:** `POST`
* **Headers:** 
  * `Authorization: Bearer <token>`
  * `Content-Type: application/json`
* **Auth Required:** Yes

#### Request Body
```json
{
  "phone": "9876543210",
  "otp": "9216"
}
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Mobile number verified successfully",
  "isVerified": true,
  "phone": "9876543210"
}
```

---

### 5.4 Add Customer (Create Customer Screen)
Submits a newly onboarded customer with their profile image, shop address, MPIN, and Aadhaar/Shop KYC documents.
- Automatically marks `createdBy: "salesExecutive"` and links `salesExecutiveId`.
- Creates linked `KYC` record with Aadhaar front/back and Shop image.
- Automatically generates unique 8-character `Referral` code.

* **URL:** `/api/sales/customers/create` *(alias: `/api/sales/customers/add`)*
* **Method:** `POST`
* **Headers:** 
  * `Authorization: Bearer <token>`
  * `Content-Type: multipart/form-data`
* **Auth Required:** Yes

#### Form-Data Fields
| Field | Type | Required | Description |
|---|---|---|---|
| `customerType` | `String` | Yes | `"Retailer"` or `"Wholesaler"` |
| `fullName` | `String` | Yes | Customer's full name (e.g. `ProCare Automotive`) |
| `phone` / `contactNumber` | `String` | Yes | 10-digit mobile number (must be OTP verified) |
| `mpin` | `String` | Yes | 4-digit security MPIN (e.g. `1234`) |
| `userId` | `String` | Yes | Unique ID, **no spaces allowed** (e.g. `PROCARE`) |
| `address` / `shopAddress` | `String` | Yes | **Single string shop address** |
| `gender` | `String` | No | Optional (`"male"`, `"female"`, `"other"`) |
| `email` | `String` | No | Optional email address |
| `aadhaarNumber` | `String` | No | 12-digit Aadhaar number |
| `image` | `File` | No | Profile photo / Avatar (Cloudinary) |
| `aadhaarFront` | `File` | No | Aadhaar card front image (Cloudinary) |
| `aadhaarBack` | `File` | No | Aadhaar card back image (Cloudinary) |
| `shopImage` / `shopPhoto`| `File` | No | Shop photo (Cloudinary) |

#### Success Response (201 Created)
```json
{
  "success": true,
  "message": "Customer created successfully",
  "data": {
    "_id": "6ad11bb657152011b4260215",
    "userId": "PROCARE",
    "fullName": "ProCare Automotive",
    "customerType": "Wholesaler",
    "phone": "9876543210",
    "email": "procare@example.com",
    "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
    "gender": "male",
    "image": "https://res.cloudinary.com/.../profile.jpg",
    "isPhoneVerified": true,
    "createdBy": "salesExecutive",
    "salesExecutiveId": "6ace0f24f5eb1f0888cf1add",
    "kyc": {
      "_id": "6ad11bb657152011b4260216",
      "aadhaarNumber": "123456789012",
      "aadhaarFront": "https://res.cloudinary.com/.../aadhaar_front.jpg",
      "aadhaarBack": "https://res.cloudinary.com/.../aadhaar_back.jpg",
      "shopPhoto": "https://res.cloudinary.com/.../shop.jpg",
      "status": "pending"
    },
    "referralCode": "TS9TXKA2"
  }
}
```

---

### 5.5 Customer Details Screen
Serves the complete **Customer Details** screen matching Screenshots 4 & 5. Returns profile, contact with verified badge, single-string shop address, KYC images, **Outstanding Balance**, and **Past Order History**.

* **URL:** `/api/sales/customers/details/:customerId` *(or alias `/api/sales/customers/:customerId`)*
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes
* **Path Parameter:** `customerId` (Mongo `_id` OR string `userId`)

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Customer details retrieved successfully",
  "data": {
    "_id": "6ad11bb657152011b4260215",
    "userId": "PROCARE",
    "fullName": "ProCare Automotive",
    "customerType": "Wholesaler",
    "phone": "9876543210",
    "email": "procare@example.com",
    "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
    "image": "https://res.cloudinary.com/.../avatar.jpg",
    "isPhoneVerified": true,
    "gender": null,
    "createdBy": "salesExecutive",
    "salesExecutiveId": "6ace0f24f5eb1f0888cf1add",
    "outstandingBalance": {
      "amount": 12450,
      "formattedAmount": "₹ 12,450.00"
    },
    "kyc": {
      "aadhaarNumber": "123456789012",
      "aadhaarFront": "https://res.cloudinary.com/.../aadhaar_front.jpg",
      "aadhaarBack": "https://res.cloudinary.com/.../aadhaar_back.jpg",
      "shopImage": "https://res.cloudinary.com/.../shop.jpg",
      "shopPhoto": "https://res.cloudinary.com/.../shop.jpg",
      "status": "pending"
    },
    "pastOrderHistory": {
      "totalOrders": 1,
      "orders": [
        {
          "_id": "6ad08d06c4427968612ff6ea",
          "orderId": "ODN000000001",
          "formattedOrderId": "#ODN000000001",
          "status": "Pending",
          "customerName": "ProCare Automotive",
          "address": "203, Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
          "phone": "9876543210",
          "date": "2026-10-15T08:21:26.224Z",
          "dateTimeFormatted": "15/10/2026 - 01:51 PM",
          "totalAmount": 11610,
          "formattedTotalAmount": "₹ 11,610",
          "itemCount": 2
        }
      ]
    }
  }
}
```

---

### 5.6 Edit Customer Screen
Allows the Sales Executive to update customer profile fields, shop address, or re-upload KYC/avatar images matching Screenshot 4 (Right).

* **URL:** `/api/sales/customers/update/:customerId` *(or alias `PUT /api/sales/customers/:customerId`)*
* **Method:** `PUT`
* **Headers:** 
  * `Authorization: Bearer <token>`
  * `Content-Type: multipart/form-data`
* **Auth Required:** Yes
* **Path Parameter:** `customerId` (Mongo `_id` OR string `userId`)

#### Form-Data Fields (All Optional)
`fullName`, `customerType`, `address`, `gender`, `userId`, `email`, `aadhaarNumber`, `image`, `aadhaarFront`, `aadhaarBack`, `shopImage`

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Customer details updated successfully",
  "data": {
    "_id": "6ad11bb657152011b4260215",
    "userId": "PROCARE",
    "fullName": "ProCare Automotive",
    "customerType": "Retailer",
    "phone": "9876543210",
    "email": "procare@example.com",
    "address": "204, Shree Residency, New Mgroad, Andheri, Maharashtra, 40069",
    "gender": "male",
    "image": "https://res.cloudinary.com/.../new_avatar.jpg",
    "kyc": {
      "aadhaarNumber": "123456789012",
      "aadhaarFront": "https://res.cloudinary.com/.../aadhaar_front.jpg",
      "aadhaarBack": "https://res.cloudinary.com/.../aadhaar_back.jpg",
      "shopImage": "https://res.cloudinary.com/.../shop.jpg",
      "status": "pending"
    }
  }
}
```

```

---

# 6. Customer Visit Management Module

> **Postman Collection:** [`Sales_Customer_Visit_Postman_Collection.json`](file:///d:/technokrate/Mechanical-Project-BE/Sales_Customer_Visit_Postman_Collection.json)  
> Direct import karke saare 10 requests with automated bearer token scripts test kar sakte hain.

Covers the full **Sales Executive Customer Visit Flow** matching Figma screens:
* **Screen 1 (Home Screen):** "Add Visit" trigger button on Punch In card.
* **Screen 2 (Add Customer Visit Screen):** Customer dropdown, multi-select reason checkboxes (`Customer Onboarding`, `Order Creation`, `Payment Collection`, `Others`), custom reason input, location pin + address display, and "Add Visit Data" submit action.
* **Screen 3 (Account Screen):** "My Visit >" navigation item.
* **Screen 4 (My Visit History Screen):** Filter pills (`Today`, `This Week`, `This Month`, `This Year`, `Custom Date`), date pickers (`From Date`, `To Date`), and list of cards with Customer Initials Avatar (`PA`), name, formatted date-time, reason, and location.

---

### 🎨 Visual Design & Initials Auto-Generation Logic
* **Initials Circle Avatar (`PA`):**
  In **Screen 4 (My Visit Screen)**, each card on the left displays a circular badge with two letters (e.g. `PA` for **P**roCare **A**utomotive).
  * **Rule:** First letter of the first word + first letter of the second word in uppercase:
    * `"ProCare Automotive"` $\rightarrow$ **`"PA"`**
    * `"Raju Motors"` $\rightarrow$ **`"RM"`**
    * `"Kisan Auto Center"` $\rightarrow$ **`"KA"`**
    * `"AutoCorp"` (single word) $\rightarrow$ **`"AU"`** (first two letters)
  * **Frontend UI Behavior:** If customer has a profile photo (`customerImage !== null`), the app renders their photo. If photo is missing or `null`, the app directly renders the initials badge `PA` inside the circle!

---

### 6.1 Choose Customer Dropdown (Screen 2)
Fetches approved retail & wholesale customers for the dropdown picker in the **Add Customer Visit** screen. When selected, the frontend automatically populates the customer's address at the bottom of the form.

* **URL:** `/api/sales/visits/form/customers` *(or existing alias `/api/sales/orders/form/customers`)*
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes
* **Query Parameters:**
  * `search` *(optional)*: Search customer by name, phone, or address
  * `limit` *(optional, default: `500`)*: Max records to return

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Customers for visit dropdown fetched successfully",
  "data": [
    {
      "_id": "6ad1d6b398da39d09703a093",
      "userId": "PROCARE",
      "fullName": "ProCare Automotive",
      "initials": "PA",
      "phone": "9812345678",
      "address": "203,Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
      "image": null,
      "customerType": "Retailer",
      "outstandingAmount": 12900
    }
  ]
}
```

---

### 6.2 Add Visit Data Action (Screen 2 Submit)
Saves the customer visit record submitted by the sales executive. Automatically checks if the executive is currently punched-in and links the active attendance session.

* **URL:** `/api/sales/visits/add` *(or alias `POST /api/sales/visits`)*
* **Method:** `POST`
* **Headers:** 
  * `Authorization: Bearer <token>`
  * `Content-Type: application/json`
* **Auth Required:** Yes

#### Request Body
```json
{
  "customerId": "6ad1d6b398da39d09703a093",
  "reasons": [
    "Customer Onboarding",
    "Order Creation"
  ],
  "otherReason": "",
  "fromTime": "11:09 AM",
  "toTime": "11:59 AM"
}
```

> **Note on Location:** The frontend does **NOT** send location in the payload (exact same behavior as *Add Customer* and *Add Payment*). The backend automatically captures the sales executive's real-time GPS coordinates (`lat`, `lng`) and `address` from their active shift tracking/GPS pings (`resolveExecutiveLocation`) and saves it under `executiveLocation`.

#### Field Specifications:
| Field | Type | Required | Description |
|---|---|---|---|
| `customerId` | `String` | **Yes** | Valid 24-character MongoDB `_id` of the customer. *(Notice: Only `customerId` is saved in the database; customer name/image/initials are populated dynamically)* |
| `reasons` | `Array<String>` | **Yes** | Allowed values: `"Customer Onboarding"`, `"Order Creation"`, `"Payment Collection"`, `"Others"` |
| `otherReason` | `String` | Conditional | **Required if `"Others"` is included in `reasons`** |
| `fromTime` | `String` | Optional | E.g. `"11:09 AM"` (matching Screen 2 "From Time" input) |
| `toTime` | `String` | Optional | E.g. `"11:59 AM"` (matching Screen 2 "To Time" input) |

#### Success Response (201 Created)
```json
{
  "success": true,
  "message": "Visit data added successfully",
  "data": {
    "_id": "6ad6f890acd8867705ad9901",
    "customerId": "6ad1d6b398da39d09703a093",
    "customerName": "ProCare Automotive",
    "customerInitials": "PA",
    "customerImage": null,
    "reasons": [
      "Customer Onboarding",
      "Order Creation"
    ],
    "otherReason": null,
    "formattedReason": "Customer Onboarding, Order Creation",
    "fromTime": "11:09 AM",
    "toTime": "11:59 AM",
    "formattedDateTime": "24/10/2026 11:09 AM - 11:59 AM",
    "location": "Shop 4, Linking Road, Bandra West, Mumbai, Maharashtra 400050",
    "coordinates": {
      "latitude": 19.0607,
      "longitude": 72.8362
    },
    "executiveLocation": {
      "lat": 19.0607,
      "lng": 72.8362,
      "address": "Shop 4, Linking Road, Bandra West, Mumbai, Maharashtra 400050",
      "capturedAt": "2026-10-24T11:09:00.000Z"
    },
    "attendanceLinked": true,
    "createdAt": "2026-10-24T11:09:00.000Z"
  }
}
```

#### Error Responses:
* `400 Bad Request`: `"customerId is required"`
* `400 Bad Request`: `"At least one visit reason must be selected"`
* `400 Bad Request`: `"Please enter the reason when 'Others' is selected"`
* `404 Not Found`: `"Customer not found"`

---

### 6.3 My Visits List with Date Filters (Screen 4)
Fetches the historical list of visits performed by the logged-in sales executive. Supports all tab filter pills (`Today`, `This Week`, `This Month`, `This Year`, `Custom Date`) and search.

* **URL:** `/api/sales/visits/my-visits` *(or alias `GET /api/sales/visits`)*
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes
* **Query Parameters:**
  * `timeframe` *(optional, default: `"this_month"`)*: Values: `"today"`, `"this_week"`, `"this_month"`, `"this_year"`, `"custom"`, `"all"`
  * `startDate` / `fromDate` *(optional, for custom filter)*: `DD/MM/YYYY` or `YYYY-MM-DD`
  * `endDate` / `toDate` *(optional, for custom filter)*: `DD/MM/YYYY` or `YYYY-MM-DD`
  * `search` *(optional)*: Search customer name, address, or reason
  * `page` *(optional, default: `1`)*: Page number
  * `limit` *(optional, default: `20`)*: Records per page

#### Example 1: Fetching Current Month Visits
```http
GET {{baseUrl}}/api/sales/visits/my-visits?timeframe=this_month&page=1&limit=20
```

#### Example 2: Custom Date Range (Screen 4 "Custom Date" Mode)
```http
GET {{baseUrl}}/api/sales/visits/my-visits?timeframe=custom&startDate=01/03/2026&endDate=31/03/2026
```

#### Success Response (200 OK - Exact Match to Screen 4)
```json
{
  "success": true,
  "message": "My visits retrieved successfully",
  "pagination": {
    "totalRecords": 5,
    "currentPage": 1,
    "totalPages": 1,
    "limit": 20,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "summary": {
    "totalVisits": 5,
    "activeFilter": "custom",
    "dateRangeLabel": "01/03/2026 - 31/03/2026"
  },
  "data": [
    {
      "_id": "6ad6f890acd8867705ad9901",
      "customerId": "6ad1d6b398da39d09703a093",
      "customerName": "ProCare Automotive",
      "customerInitials": "PA",
      "customerImage": null,
      "formattedDateTime": "03/03/2026 11:09 AM - 11:59 AM",
      "reason": "Payment Collection",
      "reasons": [
        "Payment Collection"
      ],
      "otherReason": null,
      "location": "203,Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
      "coordinates": {
        "latitude": 19.1136,
        "longitude": 72.8697
      },
      "createdAt": "2026-03-03T11:09:00.000Z"
    },
    {
      "_id": "6ad6f890acd8867705ad9902",
      "customerId": "6ad1d6b398da39d09703a093",
      "customerName": "ProCare Automotive",
      "customerInitials": "PA",
      "customerImage": null,
      "formattedDateTime": "03/03/2026 11:09 AM - 11:59 AM",
      "reason": "Customer Onboarding, Order Creation",
      "reasons": [
        "Customer Onboarding",
        "Order Creation"
      ],
      "otherReason": null,
      "location": "203,Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
      "coordinates": {
        "latitude": 19.1136,
        "longitude": 72.8697
      },
      "createdAt": "2026-03-03T11:09:00.000Z"
    }
  ]
}
```

---

### 6.4 Single Visit Details
Fetches full details of a single visit record.

* **URL:** `/api/sales/visits/details/:visitId` *(or alias `GET /api/sales/visits/:visitId`)*
* **Method:** `GET`
* **Headers:** `Authorization: Bearer <token>`
* **Auth Required:** Yes

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Visit details retrieved successfully",
  "data": {
    "_id": "6ad6f890acd8867705ad9901",
    "customerId": "6ad1d6b398da39d09703a093",
    "customerName": "ProCare Automotive",
    "customerInitials": "PA",
    "customerImage": null,
    "reasons": [
      "Customer Onboarding",
      "Order Creation"
    ],
    "otherReason": null,
    "formattedReason": "Customer Onboarding, Order Creation",
    "formattedDateTime": "24/10/2026 11:09 AM - 11:59 AM",
    "visitTime": "11:09 AM",
    "visitTimeRange": "11:09 AM - 11:59 AM",
    "location": "203,Shree Residency, Mgroad, Andheri, Maharashtra, 40069",
    "coordinates": {
      "latitude": 19.1136,
      "longitude": 72.8697
    },
    "attendanceLinked": true,
    "createdAt": "2026-10-24T11:09:00.000Z"
  }
}
```

---

## 🛡️ Error Codes Reference
| HTTP Status | Meaning | Typical Trigger |
|---|---|---|
| `200 OK` | Success | Successful read, update, or action |
| `201 Created` | Created | Resource successfully created |
| `400 Bad Request` | Client Error | Missing required fields, mismatch passwords, invalid OTP |
| `401 Unauthorized` | Auth Error | Missing or expired JWT token |
| `403 Forbidden` | Access Denied | Account deactivated by administrator |
| `404 Not Found` | Not Found | Executive record not found |
| `500 Server Error`| Server Error | Unexpected database or internal system error |
