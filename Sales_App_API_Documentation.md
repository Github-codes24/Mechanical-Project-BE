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
| **Account** | `PUT` | `/api/sales/account/update-profile` | Bearer Token | **Edit Profile / Upload Avatar** |
| **Account** | `PUT` | `/api/sales/account/change-password` | Bearer Token | **Change Password** |
| **Account** | `POST` | `/api/sales/account/logout` | Bearer Token | **Logout** |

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

### 2.2 Update Profile & Avatar Image
Allows the sales executive to update their display name, Date of Birth, Address, and/or upload a new avatar image to Cloudinary.

* **URL:** `/api/sales/account/update-profile`
* **Method:** `PUT`
* **Headers:**  
  * `Authorization: Bearer <token>`  
  * `Content-Type: multipart/form-data` *(or `application/json` if not sending file)*
* **Auth Required:** Yes

#### Form-Data / JSON Fields
| Field | Type | Required | Description |
|---|---|---|---|
| `executiveName` | `String` | No | Updated Executive Name |
| `dob` | `String` | No | Updated Date of Birth (`DD/MM/YYYY` or `YYYY-MM-DD`, Age 18+) |
| `address` | `String` | No | Updated residential/office address |
| `image` | `File` / `String` | No | Profile photo file (uploaded to Cloudinary) or existing image URL |

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Profile updated successfully",
  "data": {
    "_id": "6ace0f24f5eb1f0888cf1add",
    "executiveName": "Leslie Alexander",
    "dob": "1996-12-31T18:30:00.000Z",
    "mobileNumber": "9876543210",
    "email": "leslie.alexander@example.com",
    "password": "Leslie@9876",
    "address": "2715 Ash Dr. San Jose, Mumbai, Maharashtra, 895746",
    "joiningDate": "2024-01-14T18:30:00.000Z",
    "image": "https://res.cloudinary.com/di2uufflb/image/upload/v12345/avatar.jpg",
    "status": "active",
    "dobFormatted": "01/01/1997",
    "joiningDateFormatted": "15/01/2024",
    "age": 29
  }
}
```

---

### 2.3 Change Password (Authenticated)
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
