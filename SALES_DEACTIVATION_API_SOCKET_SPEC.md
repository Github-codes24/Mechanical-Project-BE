# Sales Executive Deactivation - API & Socket Integration Specification

> **Note:** Socket.IO is already configured in the app. You only need to add the specific event listeners and handlers outlined below.

---

## 1. Socket.IO Events

### Event 1: Join Executive Room (Emit)
* **Event Name:** `registerExecutive`
* **Payload:** `executiveId` *(String - MongoDB `_id` of the logged-in sales executive)*
* **Where to use:** 
  * Immediately after successful login.
  * On app launch or app resume when a stored session/token is detected.
* **Why to use:** 
  * Links the executive's active socket connection to their private room (`executive_<executiveId>`) on the server.
  * Allows the server to push real-time alerts directly to this specific executive's device when their account status changes.

---

### Event 2: Account Deactivated (Listen)
* **Event Name:** `account:deactivated`
* **Received Payload:**
  ```json
  {
    "success": false,
    "code": "ACCOUNT_INACTIVE",
    "accountStatus": "inactive",
    "message": "Your account is deactivated. Please contact administrator.",
    "timestamp": "2026-10-22T09:00:00.000Z"
  }
  ```
* **Where to use:** 
  * In the existing global socket listener (or root navigation wrapper).
* **Why to use:** 
  * **Instant 0-second alert:** If the executive is actively using the app when the admin deactivates them, this event triggers immediately.
  * Shows the non-dismissible popup modal on screen and forces the logout sequence (clearing tokens and redirecting to Login) without requiring any page refresh or API call.

---

## 2. HTTP API Response Interceptor (Fail-Safe Guard)

* **HTTP Status Code:** `403 Forbidden`
* **Error Response Payload:**
  ```json
  {
    "success": false,
    "code": "ACCOUNT_INACTIVE",
    "accountStatus": "inactive",
    "message": "Your account is deactivated. Please contact administrator."
  }
  ```
* **Where to use:** 
  * In the existing global HTTP response interceptor (Axios / Fetch) that handles incoming API responses.
* **Why to use:** 
  * Acts as a 100% reliable backup if the socket drops or disconnects due to network issues.
  * Whenever the app makes any API request (e.g., 30-second background GPS ping, fetching orders, onboarding customers, or resume profile checks), the backend responds with this `403`.
  * The interceptor detects `code: "ACCOUNT_INACTIVE"` and immediately triggers the deactivation popup and logout flow.

---

## 3. Login API (Relogin Restriction)

* **Endpoint:** `POST /api/sales/auth/login`
* **HTTP Status Code:** `403 Forbidden`
* **Response Payload:**
  ```json
  {
    "success": false,
    "code": "ACCOUNT_INACTIVE",
    "accountStatus": "inactive",
    "message": "Your account is deactivated. Please contact administrator."
  }
  ```
* **Where to use:** 
  * In the error/catch block of the Login Screen submit handler.
* **Why to use:** 
  * When a deactivated executive tries to log back in, they are blocked.
  * Displays the exact error `message` from the backend in a red warning banner instead of a generic "Invalid password" message.
