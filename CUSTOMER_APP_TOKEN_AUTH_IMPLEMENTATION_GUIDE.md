# Customer App Token-Based Authentication, KYC Check-Status & Real-Time Block Logout Guide

## 1. Architecture Summary

All **Customer App APIs** (`/api/user/*`) now enforce **JWT Access Token** authentication via `verifyCustomerToken` ([middleware/customerAuth.middleware.js](middleware/customerAuth.middleware.js)), **excluding** only the 3 public authentication routes (`POST /api/user/register`, `POST /api/user/login`, `POST /api/user/refresh-token`).

Admin Panel (`/api/admin/*`), Sales App (`/api/sales/*`), and Public Catalog (`/api/public/*`, `/api/catalog/*`) routes are **completely unaffected**.

### Token Policy (Yearly Expiry)
| Token | Default Expiry | Purpose |
| :--- | :--- | :--- |
| **Access Token** (`token` / `accessToken`) | **`365d`** (1 Year) | Sent on all authenticated `/api/user/*` requests via `Authorization: Bearer <token>` (or `x-access-token`, or `?token=` for WebView/PDF links). |
| **Refresh Token** (`refreshToken`) | **`365d`** (1 Year) | Stored as a SHA-256 hash in MongoDB (`User.refreshToken`). Rotates on refresh and is revoked on logout or Admin block. |

---

## 2. Authentication & Status Endpoints

### A. Login (`POST /api/user/login`) — *Public*
**Request Body:**
```json
{
  "userId": "9876543210",
  "mpin": "1234"
}
```
**Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Login successful",
  "token": "<yearly_jwt_access_token>",
  "accessToken": "<yearly_jwt_access_token>",
  "refreshToken": "<yearly_jwt_refresh_token>",
  "expiresIn": "365d",
  "refreshExpiresIn": "365d",
  "expiresAt": "2027-12-03T06:50:00.000Z",
  "data": { "_id": "...", "userId": "...", "fullName": "...", "isBlock": false },
  "kyc": { "status": "pending" },
  "status": "pending",
  "kycStatus": "pending",
  "canAccessApp": false,
  "statusMessage": "Your KYC verification is pending admin approval."
}
```
**Blocked Account (`403 Forbidden`):**
```json
{
  "success": false,
  "code": "ACCOUNT_BLOCKED",
  "isBlocked": true,
  "isBlock": true,
  "message": "Your account has been blocked by administrator. Please contact customer support for assistance."
}
```

### B. Register (`POST /api/user/register`) — *Public*
Returns `201 Created` with the same token fields (`token`, `accessToken`, `refreshToken`, `expiresIn`, `expiresAt`, `status: "not_submitted"`, `kycStatus: "not_submitted"`, `canAccessApp: false`, `data`).

### C. Check KYC & Account Status (`GET /api/user/check-status` | alias `GET /api/user/kyc-status`) — *Token Required*
Call this after login whenever `kycStatus` is `"pending"` / `"not_submitted"` / `"rejected"` (e.g., on splash screen / KYC pending screen / pull-to-refresh) to check if Admin has approved KYC.

**Headers:**
`Authorization: Bearer <token>`

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "_id": "684541b8b25c0fd4c999bf88",
  "userId": "9876543210",
  "fullName": "Sai Auto Parts",
  "isBlock": false,
  "isBlocked": false,
  "isKycSubmitted": true,
  "status": "approved",
  "kycStatus": "approved",
  "statusMessage": "Account verified and active.",
  "canAccessApp": true,
  "kyc": { "_id": "...", "status": "approved" }
}
```
> If the customer has been blocked by Admin, this endpoint returns `403` with `code: "ACCOUNT_BLOCKED"`.

### D. Refresh Access Token (`POST /api/user/refresh-token`) — *Public (with Refresh Token)*
**Request Body:**
```json
{
  "refreshToken": "<yearly_jwt_refresh_token>"
}
```
**Success Response (`200 OK`):**
Returns fresh rotated `token`, `accessToken`, `refreshToken`, `expiresIn`, `refreshExpiresIn`, `expiresAt`.

### E. Logout (`POST /api/user/logout`) — *Token Required*
Revokes the active session (`tokenVersion` incremented + `refreshToken` cleared in DB). Any subsequent request using the old token returns `401` (`code: "SESSION_REVOKED"`).

---

## 3. All Modified Protected Customer APIs (`Authorization: Bearer <token>`)

Every endpoint mounted under `/api/user/*` now enforces `verifyCustomerToken`:

| Route Group | Base Prefix | Auth Required | Notes |
| :--- | :--- | :--- | :--- |
| Customer Auth (Public) | `/api/user/login`, `/api/user/register`, `/api/user/refresh-token` | **No** | Issues / rotates yearly tokens |
| Customer Profile & KYC | `/api/user/check-status`, `/api/user/kyc-status`, `/api/user/logout`, `/api/user/update/:userId`, `/api/user/getUserById/:userId`, `/api/user/createKYC` | **Yes** | Protected by `verifyCustomerToken` |
| Products | `/api/user/products/*` | **Yes** | All customer product endpoints |
| Catalog | `/api/user/catalog/*` | **Yes** | Customer app catalog endpoints (`/api/public/*` remains public) |
| Categories / Brands / SubCategories | `/api/user/categories/*`, `/api/user/brands/*`, `/api/user/subCategories/*` | **Yes** | Admin routes under `/api/admin/*` unaffected |
| Cart | `/api/user/cart/*` | **Yes** | Add/update/remove/view cart |
| Orders & PDFs | `/api/user/orders/*` | **Yes** | Includes `orderHistory`, `paymentHistory`, `paymentSummary`, `payment-slip/:paymentId`, `invoice-pdf/:orderId`, `statement/pdf/:userId` (`?token=` also accepted for direct PDF download/view) |
| Payments | `/api/user/payment/*`, `/api/user/paymnet/*` | **Yes** | All payment ledger & PDF endpoints |
| Notifications | `/api/user/notification/*` | **Yes** | Customer notifications |
| Banners & Policies | `/api/user/banner/*`, `/api/user/aboutUs/*`, `/api/user/privacyAndPolicy/*`, `/api/user/termsAndConditions/*`, `/api/user/referAndEarnPolicy/*` | **Yes** | App info & banners |
| Product Reviews & Referrals | `/api/user/productReview/*`, `/api/user/referAndEarn/*` | **Yes** | Reviews & referral endpoints |

### Middleware Error Codes for Auto-Logout
When any protected API returns HTTP `401` or `403` with one of these `code` values, clear local auth storage and redirect to Login:
- `401` + `TOKEN_MISSING` / `TOKEN_INVALID` / `TOKEN_EXPIRED` / `SESSION_REVOKED` / `USER_NOT_FOUND`
- `403` + `ACCOUNT_BLOCKED` (`isBlocked: true`)

*(Tip: On `TOKEN_EXPIRED`, optionally attempt one `POST /api/user/refresh-token` call; if refresh also returns `401`/`403`, force-logout immediately.)*

---

## 4. Real-Time Block Logout via Socket.IO

1. After customer login succeeds, connect Socket.IO to the backend base URL and emit registration:
   ```js
   socket.emit("registerUser", user._id);
   // Alias also supported: socket.emit("registerCustomer", user._id);
   ```
2. Listen for Admin Block force-logout events (matching the Sales Executive pattern):
   - `"account:blocked"`
   - `"account:deactivated"`
   - `"forceLogout"`
   - `"account:status_changed"` (check `payload.isBlock === true` or `payload.isBlocked === true`)
3. When any of these events fire:
   - Disconnect socket, clear `token`, `refreshToken`, and cached user data from secure storage.
   - Show the blocked message (`payload.message`) and navigate immediately to the **Login** screen.

---

## 5. Ready-to-Use AI Implementation Prompt (For Mobile App Developer)

Copy and paste the prompt below into your Mobile App AI coding assistant (Flutter / React Native):

```text
You are updating our Customer Mobile App to integrate JWT token-based authentication, yearly token lifecycle, KYC pending status polling/checking, and real-time Admin block force-logout via Socket.IO.

Implement the following changes cleanly:

1. AUTH STORAGE & LOGIN/REGISTER FLOW:
   - On `POST /api/user/login` and `POST /api/user/register`, read and securely store:
     - `token` (Access Token, 365-day expiry)
     - `refreshToken` (Refresh Token, 365-day expiry)
     - `expiresAt`
     - `kycStatus` (`"not_submitted" | "pending" | "approved" | "rejected"`) and `canAccessApp`
   - If login returns HTTP `403` with `code == "ACCOUNT_BLOCKED"`, show the blocked message and prevent login.

2. GLOBAL AUTH HEADER INTERCEPTOR:
   - Attach `Authorization: Bearer <token>` to EVERY request under `/api/user/*` (except `/login`, `/register`, `/refresh-token`).
   - For direct PDF download/view URLs opened in an external browser or WebView (`paymentSlipViewUrl`, `paymentSlipDownloadUrl`, `invoiceViewUrl`, `invoiceDownloadUrl`, `statement/pdf`), pass `?token=<token>` or the `Authorization: Bearer <token>` header.
   - In the HTTP response interceptor:
     - If status is `401` with `code == "TOKEN_EXPIRED"`, call `POST /api/user/refresh-token` once with `{ refreshToken }`. Save the new `token` & `refreshToken` and retry the failed request. If refresh fails (`401`/`403`), force-logout.
     - If status is `401` (`TOKEN_MISSING`, `TOKEN_INVALID`, `SESSION_REVOKED`, `USER_NOT_FOUND`) or `403` (`ACCOUNT_BLOCKED`), immediately clear stored tokens/session, disconnect Socket.IO, show `message`, and reset navigation to the Login screen.

3. KYC PENDING CHECK-STATUS FLOW:
   - Immediately after login (or on app launch when already logged in), if `kycStatus` is `"pending"`, `"not_submitted"`, or `"rejected"` (`canAccessApp == false`):
     - Keep the user on the KYC Submission / KYC Pending Verification screen (do not allow main home/catalog/order access until `canAccessApp == true`).
     - Provide a "Check Status" button (and optional lifecycle resume / periodic check) that calls `GET /api/user/check-status` with `Authorization: Bearer <token>`.
     - When `GET /api/user/check-status` returns `canAccessApp == true` (`kycStatus == "approved"`), update local state and navigate to the main Customer Home screen.

4. LOGOUT FLOW:
   - On manual logout, call `POST /api/user/logout` with `Authorization: Bearer <token>`, disconnect Socket.IO, clear stored `token` & `refreshToken`, and navigate to Login.

5. REAL-TIME SOCKET FORCE-LOGOUT ON ADMIN BLOCK:
   - After login (and on app startup when authenticated), connect Socket.IO and emit `registerUser` with `user._id`.
   - Listen to `account:blocked`, `account:deactivated`, `forceLogout`, and `account:status_changed`.
   - Whenever `account:blocked`, `account:deactivated`, or `forceLogout` is received (or `account:status_changed` has `isBlock == true`), immediately clear stored tokens, disconnect socket, display the server `message`, and redirect the user to the Login screen.
```
