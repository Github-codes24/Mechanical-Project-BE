# Customer App Token-Based Authentication, KYC Check-Status & Real-Time Block Logout Guide

## 1. Architecture Summary

All **Customer App APIs** (`/api/user/*`) now enforce **JWT Access Token** authentication via `verifyCustomerToken` ([middleware/customerAuth.middleware.js](middleware/customerAuth.middleware.js)), **excluding** only the 3 public authentication routes (`POST /api/user/register`, `POST /api/user/login`, `POST /api/user/refresh-token`).

Admin Panel (`/api/admin/*`), Sales App (`/api/sales/*`), and Public Catalog (`/api/public/*`, `/api/catalog/*`) routes are **completely unaffected**.

### Token Policy (Yearly Expiry)
| Token | Default Expiry | Storage & Usage |
| :--- | :--- | :--- |
| **Access Token** (`token` / `accessToken`) | **`365d`** (1 Year) | Sent on all authenticated `/api/user/*` requests via `Authorization: Bearer <token>` (or `x-access-token`, or `?token=` for WebView/PDF links). |
| **Refresh Token** (`refreshToken`) | **`365d`** (1 Year) | Stored as a SHA-256 hash in MongoDB (`User.refreshToken`). Rotates on every refresh (`jti`-unique) and is revoked on logout or Admin block. |

---

## 2. Frontend / Mobile App Developer Checklist (What You Must Implement)

1. **Secure Token Storage**: Save `token`, `refreshToken`, `expiresAt`, `kycStatus`, `canAccessApp`, and `user` (`_id`, `userId`, `fullName`) on login/register.
2. **Global Auth Interceptor**: Attach `Authorization: Bearer <token>` automatically to every `/api/user/*` request (except `/login`, `/register`, `/refresh-token`), and handle `401`/`403` auto-refresh or force-logout.
3. **PDF / WebView URL Auth**: Append `?token=<token>` (or send `Authorization: Bearer <token>` header via Dio/Blob downloader) when opening `paymentSlipViewUrl`, `paymentSlipDownloadUrl`, `invoiceViewUrl`, `invoiceDownloadUrl`, or `statement/pdf/:userId`.
4. **Ternary Screen Routing (Splash & Post-Login)**: Gate app entry with `isLoggedIn ? (canAccessApp ? HomeScreen : KycStatusFlow) : LoginScreen` — never let `pending` / `rejected` / `not_submitted` KYC users enter Home without `check-status` returning `canAccessApp === true`.
5. **New `check-status` Integration**: On KYC Pending screen (app open, resume, or "Check Status" button), call `GET /api/user/check-status` with the Bearer token.
6. **New `refresh-token` & `logout` Integration**: Handle `401 TOKEN_EXPIRED` via `POST /api/user/refresh-token`, and call `POST /api/user/logout` on manual sign-out.
7. **Socket.IO Block Listener**: Connect Socket.IO after login, emit `registerUser` with `user._id`, and force-logout immediately if Admin blocks the customer (`account:blocked`, `account:deactivated`, `forceLogout`, `account:status_changed`).

---

## 3. New & Modified Auth/Status APIs

### A. Login (`POST /api/user/login`) — *Modified Response (Public)*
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

### B. Register (`POST /api/user/register`) — *Modified Response (Public)*
Returns `201 Created` with the same token fields (`token`, `accessToken`, `refreshToken`, `expiresIn`, `expiresAt`, `status: "not_submitted"`, `kycStatus: "not_submitted"`, `canAccessApp: false`, `data`) so the user can immediately call `POST /api/user/createKYC` with the returned token.

### C. Check KYC & Account Status (`GET /api/user/check-status` | alias `GET /api/user/kyc-status`) — *NEW API (Token Required)*
Call this after login whenever `kycStatus` is `"pending"`, `"not_submitted"`, or `"rejected"` (on KYC Pending screen load, app foreground resume, or "Refresh / Check Status" button).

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
> If the customer has been blocked by Admin, returns HTTP `403` with `code: "ACCOUNT_BLOCKED"`.

### D. Refresh Access Token (`POST /api/user/refresh-token`) — *NEW API (Public with Refresh Token)*
**Request Body:**
```json
{
  "refreshToken": "<yearly_jwt_refresh_token>"
}
```
**Success Response (`200 OK`):**
Returns rotated `token`, `accessToken`, `refreshToken`, `expiresIn`, `refreshExpiresIn`, `expiresAt`.

### E. Logout (`POST /api/user/logout`) — *NEW API (Token Required)*
**Headers:** `Authorization: Bearer <token>`  
Revokes the active session (`tokenVersion` incremented + `refreshToken` cleared in DB). Any subsequent request using the old token returns `401` (`code: "SESSION_REVOKED"`).

---

## 4. Complete Table of All Modified Existing Customer APIs (Now Require Token)

Previously these endpoints worked without any `Authorization` header. **Every single one below now requires `Authorization: Bearer <token>`** (or `x-access-token` / `?token=`).

> **`:userId` in URL is OPTIONAL & Token-Locked (Option 2 Security)!** Both `/endpoint/:userId` *(legacy)* and `/endpoint` *(clean token-only)* work seamlessly, and `applyCustomerIdentityLock` always forces `req.params.userId`, `req.query.userId`, and `req.body.userId` to the logged-in customer's token `_id` (preventing cross-customer IDOR spoofing).

| Module | Endpoint Prefix / Examples | Before | Now |
| :--- | :--- | :--- | :--- |
| **Customer Profile & KYC** | `GET /api/user/getUserById` *(or `/:userId`, `/profile`)*, `PUT /api/user/update` *(or `/:userId`, `/profile`)*, `POST /api/user/createKYC` | No Auth | **Token Required** (`:userId` optional; resolved from token) |
| **Products** | `GET /api/user/products/getAllProducts`, `GET /api/user/products/getProductById/:id`, etc. | No Auth | **Token Required** |
| **Catalog (4-Screen Flow)** | `GET /api/user/catalog/*` (`/brands`, `/categories`, `/subcategories`, `/products`, `/search`) | No Auth | **Token Required** (`/api/public/catalog/*` stays public) |
| **Categories / Brands / SubCategories** | `GET /api/user/categories/*`, `GET /api/user/brands/*`, `GET /api/user/subCategories/*` | No Auth | **Token Required** |
| **Cart** | `GET /api/user/cart` *(or `/:userId`)*, `POST /api/user/cart/*`, `PUT /api/user/cart/*`, `DELETE /api/user/cart/*` | No Auth | **Token Required** (`:userId` & `body.userId` optional) |
| **Orders & Order History** | `POST /api/user/orders/createOrder`, `GET /api/user/orders/orderHistory` *(or `/:userId`)*, `GET /api/user/orders/order-summary/:orderId`, `GET /api/user/orders/getAllOrdersOverview` *(or `/:userId`)* | No Auth | **Token Required** (`:userId` & `body.userId` optional) |
| **Payments & Ledger** | `GET /api/user/orders/paymentHistory` *(or `/:userId`)*, `GET /api/user/orders/paymentSummary` *(or `/:userId`)*, `GET /api/user/payment/*`, `GET /api/user/orders/getAllPendingAmount` *(or `/:userId`)*, `GET /api/user/orders/getAllPaymentSlips` *(or `/:userId`)* | No Auth | **Token Required** (`:userId` optional) |
| **PDF View & Download** | `GET /api/user/orders/payment-slip/:paymentId`, `GET /api/user/orders/invoice-pdf/:orderId`, `GET /api/user/orders/statement/pdf` *(or `/:userId`)*, `GET /api/user/payment/payment-slip/:paymentId`, `GET /api/user/payment/invoice-pdf/:orderId` | No Auth | **Token Required** (`Authorization: Bearer` header OR `?token=<jwt>` query param) |
| **Notifications** | `GET /api/user/notification/*`, `PUT /api/user/notification/*` | No Auth | **Token Required** |
| **Banners & App Content** | `GET /api/user/banner/*`, `GET /api/user/aboutUs/*`, `GET /api/user/privacyAndPolicy/*`, `GET /api/user/termsAndConditions/*`, `GET /api/user/referAndEarnPolicy/*` | No Auth | **Token Required** |
| **Reviews & Referrals** | `POST /api/user/productReview/*`, `GET /api/user/referAndEarn/redeem-status` *(or `/:userId`)*, `/referral-code` *(or `/:userId`)*, `/refer-account` *(or `/:userId`)* | No Auth | **Token Required** (`:userId` optional) |

### Error Codes Handled by App Interceptor
| HTTP Status | `code` | Meaning | App Action |
| :--- | :--- | :--- | :--- |
| `401` | `TOKEN_EXPIRED` | Yearly token expired | Try `POST /api/user/refresh-token` once; if refresh fails -> Logout |
| `401` | `TOKEN_MISSING`, `TOKEN_INVALID`, `SESSION_REVOKED`, `USER_NOT_FOUND` | Missing, forged, or logged-out/revoked token | Clear storage, disconnect socket, go to **Login Screen** |
| `403` | `ACCOUNT_BLOCKED` | Admin blocked customer (`isBlocked: true`) | Clear storage, disconnect socket, show `message`, go to **Login Screen** |

---

## 5. Ternary & Conditional Routing Logic (App Navigation + UI States)

Use clean ternary / conditional checks in **Splash Screen**, **Post-Login**, and **KYC Verification Screen**:

```dart
// 1. Root / Splash Screen Routing Ternary
Widget buildRootScreen({
  required String? token,
  required bool isBlocked,
  required String kycStatus, // "not_submitted" | "pending" | "approved" | "rejected"
}) {
  return (token == null || token.isEmpty || isBlocked)
      ? const LoginScreen()
      : kycStatus == "approved"
          ? const CustomerHomeScreen()
          : kycStatus == "pending"
              ? const KycPendingScreen() // Calls GET /api/user/check-status
              : const KycSubmissionScreen(
                  isRejected: kycStatus == "rejected", // Show rejection banner if true
                );
}
```

```tsx
// React Native / TSX Equivalent Ternary Navigation
const renderAppNavigator = () =>
  !token || isBlocked ? (
    <AuthStack />
  ) : kycStatus === "approved" && canAccessApp ? (
    <CustomerMainTabs />
  ) : kycStatus === "pending" ? (
    <KycPendingStatusScreen /> // Calls GET /api/user/check-status
  ) : (
    <KycUploadScreen isRejected={kycStatus === "rejected"} />
  );
```

### Ternary Inside `KycPendingScreen` ("Check Status" Action)
- Button text: `checking ? "Checking..." : "Check Status"`
- Badge color: `kycStatus === "approved" ? Colors.green : kycStatus === "rejected" ? Colors.red : Colors.amber`
- On `GET /api/user/check-status` response:
  - `res.canAccessApp === true` -> save `kycStatus = "approved"` & navigate to `CustomerHomeScreen` (`pushAndRemoveUntil`).
  - `res.kycStatus === "rejected"` -> navigate to `KycUploadScreen(isRejected: true)` so customer can re-submit documents.
  - `res.kycStatus === "pending"` -> stay on `KycPendingScreen` and show `res.statusMessage`.

---

## 6. Real-Time Block Logout via Socket.IO

### Step 1: Connect & Register Customer Room
Right after `login` / `register` (and on app startup if `token != null`):
```js
const socket = io(SOCKET_BASE_URL, {
  transports: ["websocket"],
  auth: { token }, // optional handshake metadata
});

socket.on("connect", () => {
  socket.emit("registerUser", user._id); // Joins room `customer_<user._id>`
});
```

### Step 2: Listen for Admin Block Events
```js
const handleForceLogout = async (payload) => {
  socket.disconnect();
  await clearAuthStorage(); // Remove token, refreshToken, kycStatus, user
  showAlert(payload?.message || "Your account has been blocked by administrator.");
  resetNavigationTo("LoginScreen");
};

socket.on("account:blocked", handleForceLogout);
socket.on("account:deactivated", handleForceLogout);
socket.on("forceLogout", handleForceLogout);
socket.on("account:status_changed", (payload) => {
  if (payload?.isBlock === true || payload?.isBlocked === true) {
    handleForceLogout(payload);
  }
});
```

---

## 7. Reference Interceptor Code (Flutter Dio & React Native Axios)

### Flutter (`Dio` Interceptor with Auto-Refresh & Force-Logout)
```dart
dio.interceptors.add(InterceptorsWrapper(
  onRequest: (options, handler) async {
    final isPublic = options.path.contains('/api/user/login') ||
        options.path.contains('/api/user/register') ||
        options.path.contains('/api/user/refresh-token');
    if (!isPublic) {
      final token = await storage.read(key: 'token');
      if (token != null && token.isNotEmpty) {
        options.headers['Authorization'] = 'Bearer $token';
      }
    }
    handler.next(options);
  },
  onError: (err, handler) async {
    final status = err.response?.statusCode;
    final code = err.response?.data?['code'];

    if (status == 401 && code == 'TOKEN_EXPIRED' && err.requestOptions.extra['retried'] != true) {
      final refreshToken = await storage.read(key: 'refreshToken');
      if (refreshToken != null && refreshToken.isNotEmpty) {
        try {
          final refreshRes = await refreshDio.post(
            '/api/user/refresh-token',
            data: {'refreshToken': refreshToken},
          );
          final newToken = refreshRes.data['token'];
          final newRefresh = refreshRes.data['refreshToken'];
          await storage.write(key: 'token', value: newToken);
          await storage.write(key: 'refreshToken', value: newRefresh);

          err.requestOptions.extra['retried'] = true;
          err.requestOptions.headers['Authorization'] = 'Bearer $newToken';
          final retryRes = await dio.fetch(err.requestOptions);
          return handler.resolve(retryRes);
        } catch (_) {
          await forceLogoutUser(err.response?.data?['message']);
          return handler.next(err);
        }
      }
    }

    if (status == 403 && code == 'ACCOUNT_BLOCKED') {
      await forceLogoutUser(err.response?.data?['message']);
    } else if (status == 401 &&
        (code == 'TOKEN_MISSING' ||
         code == 'TOKEN_INVALID' ||
         code == 'SESSION_REVOKED' ||
         code == 'USER_NOT_FOUND')) {
      await forceLogoutUser(err.response?.data?['message']);
    }
    handler.next(err);
  },
));
```

### React Native (`Axios` Interceptor)
```ts
apiClient.interceptors.request.use(async (config) => {
  const url = config.url || "";
  const isPublic =
    url.includes("/api/user/login") ||
    url.includes("/api/user/register") ||
    url.includes("/api/user/refresh-token");

  if (!isPublic) {
    const token = await AsyncStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  async (error) => {
    const status = error?.response?.status;
    const code = error?.response?.data?.code;
    const originalReq = error?.config;

    if (status === 401 && code === "TOKEN_EXPIRED" && !originalReq._retry) {
      originalReq._retry = true;
      const refreshToken = await AsyncStorage.getItem("refreshToken");
      if (refreshToken) {
        try {
          const r = await axios.post(`${BASE_URL}/api/user/refresh-token`, { refreshToken });
          await AsyncStorage.setItem("token", r.data.token);
          await AsyncStorage.setItem("refreshToken", r.data.refreshToken);
          originalReq.headers.Authorization = `Bearer ${r.data.token}`;
          return apiClient(originalReq);
        } catch {
          await forceLogoutUser(error?.response?.data?.message);
          return Promise.reject(error);
        }
      }
    }

    if (
      (status === 403 && code === "ACCOUNT_BLOCKED") ||
      (status === 401 &&
        ["TOKEN_MISSING", "TOKEN_INVALID", "SESSION_REVOKED", "USER_NOT_FOUND"].includes(code))
    ) {
      await forceLogoutUser(error?.response?.data?.message);
    }
    return Promise.reject(error);
  }
);
```

---

## 8. Ready-to-Use AI Implementation Prompt (For Mobile App Developer)

Copy and paste the prompt below into your Mobile App AI coding assistant (Flutter / React Native):

```text
You are updating our Customer Mobile App to integrate JWT token-based authentication (yearly expiry), KYC check-status flow, ternary screen gating, and real-time Admin block force-logout via Socket.IO.

Implement all of the following changes cleanly:

1. AUTH STORAGE & LOGIN / REGISTER FLOW:
   - On `POST /api/user/login` and `POST /api/user/register`, read and persist securely:
     - `token` (Access Token, 365-day expiry)
     - `refreshToken` (Refresh Token, 365-day expiry)
     - `expiresAt`
     - `kycStatus` (`"not_submitted" | "pending" | "approved" | "rejected"`) and `canAccessApp`
     - `data` (`_id`, `userId`, `fullName`, `isBlock`)
   - If login returns HTTP `403` with `code == "ACCOUNT_BLOCKED"`, show the server `message` and do not log in.

2. GLOBAL API INTERCEPTOR (ALL `/api/user/*` ENDPOINTS):
   - Attach `Authorization: Bearer <token>` to EVERY `/api/user/*` endpoint (products, catalog, categories, brands, subCategories, cart, orders, payment, notification, banner, productReview, referAndEarn, policies, check-status, logout, update, getUserById, createKYC) EXCEPT `/api/user/login`, `/api/user/register`, and `/api/user/refresh-token`.
   - For external browser / WebView PDF links (`paymentSlipViewUrl`, `paymentSlipDownloadUrl`, `invoiceViewUrl`, `invoiceDownloadUrl`, `statement/pdf`), include `?token=<token>` or send `Authorization: Bearer <token>` header.
   - In the HTTP response interceptor:
     - If `401` and `code == "TOKEN_EXPIRED"`, call `POST /api/user/refresh-token` once with `{ refreshToken }`, store the rotated `token` & `refreshToken`, and retry the original request. If refresh fails, force-logout.
     - If `403` (`ACCOUNT_BLOCKED`) or `401` (`TOKEN_MISSING`, `TOKEN_INVALID`, `SESSION_REVOKED`, `USER_NOT_FOUND`), immediately clear local auth storage, disconnect Socket.IO, show `message`, and reset navigation to the Login screen.

3. TERNARY SCREEN GATING & KYC `check-status` API:
   - At app startup (Splash) and right after login, apply ternary navigation gating:
     `(!token || isBlocked) ? LoginScreen : (kycStatus === "approved" && canAccessApp) ? CustomerHomeScreen : (kycStatus === "pending") ? KycPendingScreen : KycUploadScreen(isRejected: kycStatus === "rejected")`.
   - On `KycPendingScreen`, call `GET /api/user/check-status` (with `Authorization: Bearer <token>`) on mount, app resume, and via a "Check Status" button with loading indicator.
   - When `GET /api/user/check-status` returns `canAccessApp == true` (`kycStatus == "approved"`), update stored state and route to `CustomerHomeScreen`. If `kycStatus == "rejected"`, route to `KycUploadScreen` with re-upload UI.

4. MANUAL LOGOUT:
   - Call `POST /api/user/logout` with `Authorization: Bearer <token>`, disconnect Socket.IO, clear stored tokens/user state, and navigate to Login.

5. REAL-TIME SOCKET.IO FORCE-LOGOUT ON ADMIN BLOCK:
   - Connect Socket.IO after login (and on authenticated app launch) and emit `registerUser` with `user._id`.
   - Listen to `account:blocked`, `account:deactivated`, `forceLogout`, and `account:status_changed` (when `isBlock == true` or `isBlocked == true`).
   - On any block event, disconnect socket, clear all stored tokens/session data, show `payload.message`, and reset navigation to the Login screen immediately.
```
