# Sales Executive Deactivation - API & Socket Integration Spec

## 1. Socket.IO (Real-Time Push)

### A. Register Executive Socket Room
* **Event Name (Emit):** `registerExecutive`
* **Payload:** `executiveId` (String - Mongo `_id` of the logged-in sales executive)
* **Kaha use karna hai (Where):** Login successful hone ke turant baad, ya jab app open/resume ho aur token pehle se stored ho.
* **Kyu use karna hai (Why):** Executive ke socket connection ko backend me uske private room (`executive_<executiveId>`) se jodne ke liye, taaki admin ke Inactive karte hi backend directly isi executive ke phone par instant alert bhej sake.

### B. Listen for Deactivation Event
* **Event Name (Listen):** `account:deactivated`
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
* **Kaha use karna hai (Where):** App ke global/root level socket listener me.
* **Kyu use karna hai (Why):** Agar executive app open karke baitha hua hai aur admin ne usi time use Inactive kiya, toh bina kisi API call ya app refresh ke **0 second me instant screen par popup dikhane** aur auto-logout trigger karne ke liye.

---

## 2. HTTP API Guard (Fail-Safe Interceptor)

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
* **Kaha use karna hai (Where):** Global HTTP Response Interceptor (Axios / Fetch) me jo har API call ke response ko check karta hai.
* **Kyu use karna hai (Why):** Yeh fail-safe backup hai. Agar socket kisi vajah se disconnected ho ya packet drop ho jaye, toh phone se aane wali kisi bhi agli API request par (jaise periodic background location ping, orders list, customer add, ya app open hone par profile check) backend turant `403` bhej dega aur app popup show karke user ko logout kar degi.

---

## 3. Login API (Relogin Restriction)

* **Endpoint:** `POST /api/sales/auth/login`
* **Error Status:** `403 Forbidden`
* **Error Response Payload:**
  ```json
  {
    "success": false,
    "code": "ACCOUNT_INACTIVE",
    "accountStatus": "inactive",
    "message": "Your account is deactivated. Please contact administrator."
  }
  ```
* **Kaha use karna hai (Where):** Login screen ke submit handler ke error/catch block me.
* **Kyu use karna hai (Why):** Jab koi Inactive executive dubara login karne ki koshish kare, toh normal "Invalid Password" ka error na dikhe, balki backend ka exact deactivation message (`message` field) login screen par red warning alert ke roop me display ho aur login block rahe.
