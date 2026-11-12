# Sales Mobile App – Customer Onboarding API Specification & Documentation

> **Last Updated:** November 2026  
> **Target Audience:** Mobile App Developers (Flutter / React Native / Android / iOS) & Backend Engineers  
> **Base URL:** `https://your-api-domain.com` *(or localhost:5000 in development)*  

---

## 1. Executive Summary of Changes

1. **Mobile Number (`phone` / `contactNumber`) is now COMPULSORY & UNIQUE:**
   - Every customer onboarded by a sales executive must have a valid 10-digit mobile number.
   - If missing: `400 Bad Request` with `"Contact Person Number (Mobile Number) is required"`.
   - If invalid: `400 Bad Request` with `"Contact Person Number must be exactly 10 digits"`.
   - If already registered with another customer: `400 Bad Request` with **`"Customer already exists with this mobile number"`**.

2. **Smart Defaults for Frictionless Onboarding:**
   - **`mpin`:** Optional in the app. If omitted, the backend automatically defaults the MPIN to the **last 4 digits of the customer's mobile number** (e.g. phone `9881017979` -> MPIN `7979`). If provided by the app, it must be exactly 4 digits.
   - **`customerType`:** Defaults to `"Retailer"` if omitted. Accepts `"Retailer"` or `"Wholesaler"`.
   - **`address` / `shopAddress`:** Recommended. If omitted by the app, it automatically defaults to `${fullName}, ${city}` without blocking registration.
   - **`city`:** Defaults to the Sales Executive's assigned city (or `"Nagpur"`).
   - **`shopPhoto`:** Optional at initial onboarding. KYC is submitted with `"pending"` status and can be uploaded later.

3. **No OTP Verification Required for Onboarding:**
   - Registration happens in **one single API call** (`POST /api/sales/customers/create`). Do not block user flow with OTP verification popups.

---

## 2. API Reference: Create Customer (Single API Call)

Registers a new customer under the logged-in Sales Executive and submits KYC for Admin approval.

- **Endpoint:** `POST /api/sales/customers/create`  
  *(Alias endpoint: `POST /api/sales/customers/add`)*  
- **Method:** `POST`  
- **Authentication:** `Bearer <Sales_Executive_JWT_Token>` *(Required in `Authorization` header)*  
- **Content-Type:** `multipart/form-data` *(recommended when uploading images)* OR `application/json` *(if no files are uploaded)*  

---

### Request Fields Specification (Payload)

| Field Name | Type | Mandatory? | Default Value | Description & Constraints |
| :--- | :--- | :---: | :--- | :--- |
| **`fullName`** | String | **REQUIRED** | — | **Shop Name** (e.g. `"Vaidehi Automobile"`). Cannot be empty. |
| **`phone`** | String | **REQUIRED** | — | **10-Digit Mobile Number** (e.g. `"9881017979"`). Must be unique across all customers. *(Alias: `contactNumber`)* |
| **`userId`** | String | **REQUIRED** | — | **Unique Customer Username** (5 to 10 characters, strictly no spaces, e.g. `"vaidehiwdh"`). |
| **`customerType`** | String | Optional | `"Retailer"` | Either `"Retailer"` or `"Wholesaler"`. If omitted, defaults to `"Retailer"`. |
| **`address`** | String | Optional | `${fullName}, ${city}` | **Shop / Delivery Address** (e.g. `"Plot 42, MIDC Hingna Road"`). *(Alias: `shopAddress`)* |
| **`city`** | String | Optional | Executive's City | City / Town name (e.g. `"Nagpur"`). |
| **`mpin`** | String | Optional | Last 4 digits of `phone` | 4-digit security PIN for customer app login. If omitted, defaults to last 4 digits of customer phone number (or `"1234"`). |
| **`contactPersonName`** | String | Optional | `null` | Owner / Contact Person Name (e.g. `"Amol Nandanwar"`). *(Alias: `ownerName`)* |
| **`alternateNumber`** | String | Optional | `null` | 10-digit alternate mobile number. |
| **`email`** | String | Optional | `null` | Valid email address (must be unique if provided). |
| **`aadhaarNumber`** | String | Optional | `null` | Exactly 12-digit numeric Aadhaar number (must be unique if provided). |
| **`shopPhoto`** | File (Image) | Optional | `null` | Shop storefront photo. *(Alias: `shopImage`)* |
| **`image`** | File (Image) | Optional | `null` | Customer profile avatar photo. |
| **`aadhaarFront`** | File (Image) | Optional | `null` | Aadhaar card front image. |
| **`aadhaarBack`** | File (Image) | Optional | `null` | Aadhaar card back image. |
| ~~`gender`~~ | String | Optional | `null` | Removed from UI form. (If sent, must be `"male"`, `"female"`, or `"other"`). |

---

## 3. Sample Payloads

### A. Minimal Required Payload (`multipart/form-data`)

```http
POST /api/sales/customers/create HTTP/1.1
Host: api.yourapp.com
Authorization: Bearer eyJhbGciOiJIUzI1Ni...
Content-Type: multipart/form-data; boundary=----WebKitFormBoundary7MA4YWxkTrZu0gW

------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="fullName"

Vaidehi Automobile
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="phone"

9881017979
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="userId"

vaidehiwdh
------WebKitFormBoundary7MA4YWxkTrZu0gW--
```

*(In this minimal payload, `mpin` defaults to `"7979"`, `customerType` defaults to `"Retailer"`, `city` defaults to the executive's city, and `address` defaults to `"Vaidehi Automobile, Nagpur"`).*

---

### B. Full Recommended Payload (`multipart/form-data`)

```http
POST /api/sales/customers/create HTTP/1.1
Host: api.yourapp.com
Authorization: Bearer eyJhbGciOiJIUzI1Ni...
Content-Type: multipart/form-data; boundary=----WebKitFormBoundary7MA4YWxkTrZu0gW

------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="fullName"

Vaidehi Automobile
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="contactPersonName"

Amol Nandanwar
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="phone"

9881017979
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="alternateNumber"

9876543210
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="userId"

vaidehiwdh
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="customerType"

Retailer
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="address"

Shop No. 4, Opposite Bus Stand, Wardha Road
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="city"

Nagpur
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="mpin"

1234
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="email"

amol.vaidehi@gmail.com
------WebKitFormBoundary7MA4YWxkTrZu0gW
Content-Disposition: form-data; name="shopPhoto"; filename="storefront.jpg"
Content-Type: image/jpeg

<binary image data>
------WebKitFormBoundary7MA4YWxkTrZu0gW--
```

---

## 4. Response Specifications

### Success Response (`201 Created`)

```json
{
  "success": true,
  "message": "Customer created successfully and submitted for Admin Approval",
  "data": {
    "_id": "673324d49a7c3b2810a9cf11",
    "userId": "vaidehiwdh",
    "fullName": "Vaidehi Automobile",
    "contactPersonName": "Amol Nandanwar",
    "customerType": "Retailer",
    "phone": "9881017979",
    "alternateNumber": "9876543210",
    "email": "amol.vaidehi@gmail.com",
    "address": "Shop No. 4, Opposite Bus Stand, Wardha Road",
    "city": "Nagpur",
    "image": null,
    "isPhoneVerified": true,
    "createdBy": "salesExecutive",
    "salesExecutiveId": "6724a1b2c3d4e5f6a7b8c9d0",
    "kyc": {
      "_id": "673324d49a7c3b2810a9cf12",
      "aadhaarNumber": null,
      "aadhaarFront": null,
      "aadhaarBack": null,
      "shopPhoto": "https://res.cloudinary.com/your-cloud/image/upload/v1/storefront.jpg",
      "status": "pending"
    },
    "referralCode": "VDH98810"
  }
}
```

---

### Error Responses (`400 Bad Request`)

The backend sends descriptive, user-friendly messages for mobile display:

| Scenario | HTTP Status | Error JSON Response | Action on Mobile App |
| :--- | :---: | :--- | :--- |
| **Duplicate Mobile Number** | `400` | `{"success": false, "message": "Customer already exists with this mobile number"}` | Show toast / error alert: *"Customer already exists with this mobile number"* |
| **Missing Mobile Number** | `400` | `{"success": false, "message": "Contact Person Number (Mobile Number) is required"}` | Highlight the Mobile Number field in red |
| **Invalid Mobile Number Length** | `400` | `{"success": false, "message": "Contact Person Number must be exactly 10 digits"}` | Alert user to enter a 10-digit number |
| **Duplicate User ID** | `400` | `{"success": false, "message": "UserId already exists"}` | Prompt user to change `userId` |
| **Missing Shop Name** | `400` | `{"success": false, "message": "Shop Name (Full Name) is required"}` | Highlight Shop Name field |
| **Missing User ID** | `400` | `{"success": false, "message": "User ID is required"}` | Highlight Customer User ID field |
| **Spaces in User ID** | `400` | `{"success": false, "message": "userId cannot contain spaces"}` | Prompt user to remove spaces |
| **Invalid MPIN Format** | `400` | `{"success": false, "message": "mpin must be exactly 4 digits"}` | Ensure MPIN is 4 numeric digits |
| **Duplicate Email** | `400` | `{"success": false, "message": "Email already exists"}` | Inform user email is registered |
| **Duplicate Aadhaar** | `400` | `{"success": false, "message": "Aadhaar number already exists"}` | Inform user Aadhaar is registered |

---

## 5. cURL Example for Direct Testing

```bash
curl -X POST https://api.yourapp.com/api/sales/customers/create \
  -H "Authorization: Bearer <YOUR_SALES_EXECUTIVE_TOKEN>" \
  -F "fullName=Vaidehi Automobile" \
  -F "phone=9881017979" \
  -F "userId=vaidehiwdh" \
  -F "contactPersonName=Amol Nandanwar" \
  -F "customerType=Retailer" \
  -F "address=Shop No. 4, Wardha Road" \
  -F "city=Nagpur"
```

---

## 6. Mobile App UI Guidelines

1. **Mark Fields Accurately in UI:**
   - **Shop Name**: `Shop Name *` (Required)
   - **Mobile Number**: `Mobile / Contact Number *` (Required - **do NOT label as Optional**)
   - **Customer User ID**: `Customer User ID *` (Required)
   - **Contact Person Name**: `Contact Person Name (Optional)`
   - **Alternate Mobile Number**: `Alternate Number (Optional)`
   - **Customer Type**: Dropdown/Selector `Retailer` (default) or `Wholesaler`
   - **Shop Address**: `Shop Address (Optional)` (If omitted, backend auto-fills with shop name & city)
   - **Store Photo**: Camera/Gallery photo picker (Optional)

2. **Client-side Form Validation Check (Dart / JavaScript):**
   ```javascript
   if (!shopName.trim()) {
     showToast("Please enter Shop Name");
     return;
   }
   if (!mobileNumber.trim() || mobileNumber.replace(/\D/g, '').length !== 10) {
     showToast("Please enter a valid 10-digit Mobile Number");
     return;
   }
   if (!userId.trim()) {
     showToast("Please enter Customer User ID");
     return;
   }
   if (userId.includes(" ")) {
     showToast("Customer User ID cannot contain spaces");
     return;
   }
   ```
   *(Notice: do NOT block form submission if `shopAddress` or `customerType` is empty; default them in the request payload or let the backend apply the defaults!)*
