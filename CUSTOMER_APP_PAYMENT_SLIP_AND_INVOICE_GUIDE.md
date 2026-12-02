# Customer Mobile App & Admin API Integration Guide — Persisted Payment Slips & Invoices

## Overview of Flow Changes

Previously, the Customer App displayed a standalone **`Payment Slip`** tab powered by `/api/user/orders/getAllPaymentSlips/:userId`, which mixed confirmed `Order` entries (sometimes showing `"Pending"` badge even after Admin confirmation), unapproved `DummyOrder` entries, and `Payment` entries together without persisted PDFs.

### New Clean UX & Persistence Model
1. **Remove the standalone `Payment Slip` tab** from the **Payments & Ledger** screen in the Customer App.
   - Keep only **`Payment History`** (or **Payment Ledger / Statement**) and **`Order History`**.
2. **Payment Slips live inside Payment History cards** (only for **approved/paid** payments with `paymentAmount > 0`):
   - **Auto-generated** when Admin creates/approves a payment (controlled by `paymentSlipConfig.autoGenerateOnApproval`).
   - **Manual generate/regenerate** available in Admin Panel.
   - **Lazy on-demand cache**: When a customer or admin taps **View Slip** or **Download Slip**, the backend returns the saved Cloudinary PDF if it already exists (`cached: true`); if not yet generated, it generates the PDF, allocates the next receipt number (`26-27 / XXX`), saves it to Cloudinary & MongoDB, and serves it (`cached: false`).
   - **Pending / Rejected / ₹0 order-debit entries are strictly blocked** (returns HTTP `400`).
3. **Order Invoices live inside Order History cards** (only for **confirmed/approved** orders):
   - **Auto-generated** when Admin confirms/creates an order (controlled by `paymentSlipConfig.autoGenerateInvoiceOnOrderApproval`).
   - **Pending / DummyOrder / Rejected / Cancelled orders are strictly blocked** (returns HTTP `400`).
   - Same lazy-cache behavior: returns existing Cloudinary PDF if present, or generates + saves + serves it.
4. *(Backward Compatibility)* `/api/user/orders/getAllPaymentSlips/:userId` remains active for older app builds and now correctly reports confirmed `Order` rows as `"Approved"` instead of `"Pending"` along with `hasInvoice`, `invoicePdfUrl`, `hasPaymentSlip`, and `paymentSlipUrl`.

---

## 1. API Reference

### A. Customer Payment Slip View / Download (`GET`)
Supports both Order Router and Payment Router mounts:
- `GET /api/user/orders/payment-slip/:paymentId`
- `GET /api/user/payment/payment-slip/:paymentId`
- *(Admin equivalent)* `GET /api/admin/orders/payment-slip/:paymentId`

**Query Parameters:**
| Parameter | Default | Values | Description |
| :--- | :--- | :--- | :--- |
| `download` | `"false"` | `"true"` / `"false"` | `"false"` serves `Content-Disposition: inline` (View); `"true"` serves `attachment` (Download). |
| `responseType` | `"pdf"` | `"pdf"` / `"json"` | `"pdf"` streams raw binary `application/pdf` bytes; `"json"` returns `{ success, cached, paymentId, receiptNo, paymentSlipUrl, viewUrl, downloadUrl }`. |
| `forceRegenerate` | `"false"` | `"true"` / `"false"` | Rebuilds & overwrites the cached PDF even if `paymentSlipUrl` already exists. |

**Error Responses (`400` / `404`):**
- `400`: Pending payment (`"Payment slip cannot be generated while payment is Pending approval."`)
- `400`: Rejected payment (`"Payment slip cannot be generated for rejected payments."`)
- `400`: Order debit entry (`"Payment slip is only generated for actual payments with amount greater than 0."`)

---

### B. Customer Order Invoice View / Download (`GET`)
- `GET /api/user/orders/invoice-pdf/:orderId`
- `GET /api/user/payment/invoice-pdf/:orderId`
- *(Admin equivalent)* `GET /api/admin/orders/invoice-pdf/:orderId`

**Query Parameters:**
| Parameter | Default | Values | Description |
| :--- | :--- | :--- | :--- |
| `download` | `"false"` | `"true"` / `"false"` | `"false"` for View (`inline`), `"true"` for Download (`attachment`). |
| `responseType` | `"pdf"` | `"pdf"` / `"json"` | `"pdf"` streams binary PDF; `"json"` returns `{ success, cached, orderId, invoiceNo, invoicePdfUrl, viewUrl, downloadUrl }`. |
| `copyType` | `"Original"` | `"Original"` / `"Duplicate"` / `"Triplicate"` | Copy header label. Only `"Original"` with default tax type reads/writes the persistent cache. |
| `taxType` | auto | `"withTax"` / `"withoutTax"` | Overrides Tax Invoice vs Delivery Memo format if supplied. |
| `forceRegenerate` | `"false"` | `"true"` / `"false"` | Forces rebuild & Cloudinary overwrite. |

**Error Responses (`400` / `404`):**
- `400`: Order is still pending in `DummyOrder` (`"Invoice can only be generated after the order is approved by Admin."`)
- `400`: Order is `Rejected` or `Cancelled`.

---

### C. Admin Edit & Manual Generation / Regeneration (`GET` / `POST` / `PUT`)
- **Get Editable Payment Slip Data**: `GET /api/admin/orders/payment-slip-details/:paymentId`
  - Response: `{ success, data: { payment, companyConfig, slipData } }`
- **Edit & Generate New Payment Slip PDF**: `PUT /api/admin/orders/payment-slip/:paymentId`
  - Body (editable overrides): `{ receiptNo, date, customerName, totalAmountDue, amountReceived, balanceDue, paymentMode, channelName, referenceNumber, companyName, address, phone, customerSignatureLabel, authorizedSignatureLabel }`
  - Saves `paymentSlipOverrides` on `Payment` and regenerates/overwrites persisted Cloudinary PDF + `paymentSlipUrl`.
- **Generate/Regenerate Payment Slip**: `POST /api/admin/orders/payment-slip/generate/:paymentId`
  - Optional body/query: `{ forceRegenerate: true, overrides }`
  - Response: `{ success, cached, message, data: { paymentId, receiptNo, paymentSlipUrl, generatedAt } }`
- **Edit & Auto-Regenerate Order Invoice PDF**: `PUT /api/admin/orders/updateInvoiceDetails/:orderId`
  - Saves updated `invoiceNo`, `invoiceDate`, `transportDetails`, `deliveryDetails`, `products`, `deliveryCharge` AND immediately regenerates/saves the new `invoicePdfUrl`.
- **Generate/Regenerate Order Invoice**: `POST /api/admin/orders/invoice/generate/:orderId`
  - Optional body/query: `{ forceRegenerate: true, copyType: "Original" }`
  - Response: `{ success, cached, message, data: { _id, orderId, invoiceNo, invoicePdfUrl, generatedAt } }`

---

### D. Updated `paymentHistory` & `paymentSummary` Payloads
- `GET /api/user/orders/paymentHistory/:userId?taxType=all&type=payment&limit=20&sort=desc&page=1`

Each item in `payments[]` now includes:
```json
{
  "_id": "67...",
  "paymentId": "67...",
  "status": "Paid",
  "approvalStatus": "Approved",
  "paymentAmount": 5000,
  "formattedPaymentAmount": "5,000.00",
  "paymentMode": "Online",
  "receiptNo": "26-27 / 001",
  "hasPaymentSlip": true,
  "paymentSlipEligible": true,
  "paymentSlipGenerated": true,
  "paymentSlipUrl": "https://res.cloudinary.com/.../payment_slip_67....pdf",
  "paymentSlipViewUrl": "/api/user/orders/payment-slip/67...?download=false",
  "paymentSlipDownloadUrl": "/api/user/orders/payment-slip/67...?download=true",
  "proofImage": null
}
```
> When `approvalStatus` is `"Pending"` or `"Rejected"`, `status` is `"Pending"` / `"Rejected"`, `hasPaymentSlip` is `false`, and `paymentSlipViewUrl` / `paymentSlipDownloadUrl` / `paymentSlipUrl` are `null`.

---

### E. Updated `orderHistory` Payload
- `GET /api/user/orders/orderHistory/:userId?page=1&limit=10`

Each item in `orders[]` now includes:
```json
{
  "_id": "67...",
  "orderId": "ORD-MH00824",
  "invoiceNo": "00824",
  "status": "Approved",
  "hasInvoice": true,
  "invoicePdfGenerated": true,
  "invoicePdfUrl": "https://res.cloudinary.com/.../invoice_67....pdf",
  "invoiceViewUrl": "/api/user/orders/invoice-pdf/67...?download=false",
  "invoiceDownloadUrl": "/api/user/orders/invoice-pdf/67...?download=true"
}
```
> For unapproved Customer App orders (`DummyOrder`, status `"Pending"` or `"Rejected"`), `hasInvoice` is `false`, and all invoice URL fields are `null`.

---

## 2. Mobile App UI Implementation Instructions

### Step 1: Update **Payments & Ledger** Navigation Tabs
- Remove **`Payment Slip`** tab from the top tab bar (`TabBar`).
- Keep **2 tabs**:
  1. **`Payment History`**
  2. **`Order History`**

### Step 2: Update **Payment History Card**
- Show a subtle badge for status:
  - `"Paid"` (green)
  - `"Pending"` (amber)
  - `"Rejected"` (red)
- Conditionally render **`View Slip`** and **`Download`** action buttons **ONLY when `item.hasPaymentSlip == true`** (hide or disable on `"Pending"` / `"Rejected"` items).
- Clicking **View Slip**:
  - Open `${BASE_URL}${item.paymentSlipViewUrl}` (or `item.paymentSlipUrl` if you want direct CDN view; prefer `paymentSlipViewUrl` because it auto-generates & persists on first click if `paymentSlipUrl` is null!).
- Clicking **Download**:
  - Download `${BASE_URL}${item.paymentSlipDownloadUrl}` to local device storage / Share Sheet (or pass `?responseType=json` first if using an external download manager to read `paymentSlipUrl`).

### Step 3: Update **Order History Card**
- Conditionally render **`View Invoice`** and **`Download Invoice`** buttons on the order card **ONLY when `order.hasInvoice == true`** (i.e., Approved / Delivered / Completed orders; NEVER on Pending / Rejected orders).
- Clicking **View Invoice**: open `${BASE_URL}${order.invoiceViewUrl}`.
- Clicking **Download Invoice**: download/share `${BASE_URL}${order.invoiceDownloadUrl}`.

### Example Flutter Helper (`Dio` + `open_filex` / `url_launcher`)
```dart
Future<void> openOrDownloadPdf({
  required String baseUrl,
  required String relativeUrl, // e.g. item.paymentSlipViewUrl or order.invoiceDownloadUrl
  required String token,
  required String saveFileName,
  required bool isDownload,
}) async {
  final fullUrl = '$baseUrl$relativeUrl';
  if (!isDownload) {
    // Option A: Fetch signed/persisted Cloudinary URL via ?responseType=json then preview in PDF viewer
    final metaRes = await dio.get(
      '$fullUrl&responseType=json',
      options: Options(headers: {'Authorization': 'Bearer $token'}),
    );
    final pdfUrl = metaRes.data['paymentSlipUrl'] ?? metaRes.data['invoicePdfUrl'];
    if (pdfUrl != null) {
      // Open inside your in-app PDF viewer or launchUrl(Uri.parse(pdfUrl))
      return;
    }
  }
  // Option B: Download raw application/pdf bytes directly to device storage
  final dir = await getApplicationDocumentsDirectory();
  final filePath = '${dir.path}/$saveFileName';
  await dio.download(
    fullUrl,
    filePath,
    options: Options(headers: {'Authorization': 'Bearer $token'}),
  );
  await OpenFilex.open(filePath);
}
```

### Example React Native Helper (`react-native-blob-util` / `Linking`)
```ts
export async function handleAppDocumentPdf(
  baseUrl: string,
  relativeUrl: string,
  token: string,
  download: boolean,
  fileName: string
) {
  const fullUrl = `${baseUrl}${relativeUrl}`;
  if (!download) {
    const res = await fetch(`${fullUrl}&responseType=json`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json();
    const targetUrl = json.paymentSlipUrl || json.invoicePdfUrl || fullUrl;
    return Linking.openURL(targetUrl);
  }

  const dirs = ReactNativeBlobUtil.fs.dirs;
  return ReactNativeBlobUtil.config({
    fileCache: true,
    appendExt: "pdf",
    path: `${dirs.DocumentDir}/${fileName}`,
  }).fetch("GET", fullUrl, { Authorization: `Bearer ${token}` });
}
```
