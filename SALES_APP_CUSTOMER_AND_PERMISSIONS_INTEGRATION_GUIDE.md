# Sales Executive App - Customer Scopes, Permissions & Frontend Integration Guide

This guide details all API updates, business logic rules, permission flags, uniqueness validations, tab filtering, dropdown endpoints, admin notifications, and the solution for the mobile app single-customer cache bug.

---

## 1. Summary of Business Rules & Scopes

| Feature / Screen | Scope | Key Conditions | New Keys in Response |
| :--- | :--- | :--- | :--- |
| **Dashboard Snapshot (Totals)** | **Only Logged-in Executive's Data** | Customers onboarded by him, orders placed by him | `snapshot.customerOnboarded`, `snapshot.totalOrder`, etc. |
| **Outstanding Customers List** | **ALL Customers across system** | `isBlock: false`, `outstandingAmount > 0` | `canEdit`, `isAddedByYou`, `kycStatus` |
| **Customer Directory Screen** | **ALL Customers across system** | `isBlock: false` | `canEdit`, `isAddedByYou`, `kycStatus`, `counts` |
| **Customer Edit Permission** | **Strictly Conditional** | **`canEdit = (isAddedByYou === true && kycStatus === 'rejected')`** | If condition fails, UI must hide/disable edit & backend returns `403` |
| **User ID Modification** | **Admin Only** | **Sales Executive CANNOT edit customer User ID** | Backend rejects change with `400 Bad Request` |
| **Uniqueness (Email, Mobile, UserId)** | **Global & Strict** | Add and Edit must check uniqueness across all users | Backend rejects collision with `400 Bad Request` |
| **Admin Notifications** | **Real-time Socket & DB** | Customer Add, Customer Edit (KYC resubmit), Order Create, Payment Create | Dispatched to `admins` room and saved in `adminNotification` collection |
| **Create Order Dropdown** | **Approved Customers Only** | `isBlock: false` AND KYC status is `approved` | Searchable list of order-ready customers |
| **Create Payment Dropdown** | **Approved Customers Only** | `isBlock: false` AND KYC status is `approved` | Searchable list of payment-ready customers |

---

## 2. Customer Edit Permission (`canEdit`) & User ID Rules

### 2.1. The `canEdit` Rule:
A sales executive can **ONLY** edit a customer if **BOTH** of the following conditions are met:
1. **Added by Logged-in Executive**: The customer was onboarded/created by this sales executive (`customer.salesExecutiveId === executive._id`).
2. **KYC Status is Rejected**: The customer's KYC status is `"rejected"` by admin.

$$\text{canEdit} = \text{isAddedByYou} \land (\text{kycStatus} == \text{"rejected"})$$

- If customer is `approved` -> Cannot edit (`canEdit: false`).
- If customer is `pending` -> Cannot edit (`canEdit: false`).
- If customer was added by another executive or admin -> Cannot edit (`canEdit: false`).
- **If added by this executive AND KYC is `rejected`** -> **Can edit (`canEdit: true`)**.

### 2.2. User ID Restriction:
- **Sales Executive CANNOT edit `userId`**:
  Customer `userId` can **ONLY** be modified by an Admin from the Admin Panel.
  If a sales executive attempts to send a modified `userId` in `PUT /api/sales/customers/update/:customerId`, the backend returns:
  ```json
  {
    "success": false,
    "message": "Customer User ID cannot be changed by Sales Executive. Only Admin can change User ID."
  }
  ```
  *(HTTP Status: 400 Bad Request)*
- **Frontend Guidance**: The `userId` field should be **disabled / read-only** on the customer edit screen in the Sales Executive App.

### 2.3. Backend Behavior on Update:
- **Endpoint**: `PUT /api/sales/customers/update/:customerId`
- **Security Check**: The backend validates that `user.salesExecutiveId.toString() === executive._id.toString()` and `kyc.status === "rejected"`. If unauthorized, it returns `403 Forbidden`.
- **Automatic KYC Reset**: When successfully updated, `kyc.status` is automatically reset to `"pending"` so that the admin can review the corrected details.

---

## 3. Uniqueness Constraints (Add and Edit)

The system strictly enforces uniqueness across **all customers** for the following fields during both **Customer Creation** and **Customer Editing**:

| Field | Add Customer Rule | Edit Customer Rule | Error Response |
| :--- | :--- | :--- | :--- |
| **`userId`** | Required, no spaces, case-insensitive uniqueness check | **Locked**: Sales Executive cannot change `userId` | `400: "UserId already exists"` / `"Customer User ID cannot be changed by Sales Executive..."` |
| **`phone` / Mobile** | Required, 10 digits (`/^[0-9]{10}$/`), global uniqueness | If provided, 10 digits, uniqueness checked against all other users (`_id != currentUserId`) | `400: "Contact number already exists"` |
| **`email`** | Optional. If provided, must match email format and be globally unique | If provided, must match email format, uniqueness checked against all other users (`_id != currentUserId`) | `400: "Email already exists"` / `"Invalid email format"` |
| **`aadhaarNumber`** | Optional. If provided, must be 12 digits and unique in KYC records | If provided, must be 12 digits, uniqueness checked against all other KYCs | `400: "Aadhaar number already exists"` |

---

## 4. Real-time Admin Notifications

Whenever an action is performed in the Sales Executive App, a notification record is saved in MongoDB (`adminNotification` collection) and a real-time event is emitted via Socket.IO to connected admins:

| Trigger Action | DB `orderType` | Socket Events Emitted | Admin Portal Impact |
| :--- | :--- | :--- | :--- |
| **Customer Add** | `"customerRegistration"` | `adminNotification`, `newCustomerRegistered` | Appears in notification list, triggers toast, increments unread counter |
| **Customer Edit** (KYC Resubmitted) | `"customerKycUpdated"` | `adminNotification`, `customerKycUpdated` | Appears in notification list, notifies admin that rejected KYC was corrected |
| **Order Create** | `"salesOrder"` | `adminNotification`, `newSalesOrderReceived`, `newAppOrderReceived` | Appears in notification list, sounds chime/alert, updates order counter |
| **Payment Create** | `"salesPayment"` | `adminNotification`, `newPaymentReceived` | Appears in notification list, notifies admin to review submitted payment |

### Socket Event Payloads:
- **`adminNotification`**: Broadcasts `notificationData` containing `customerName`, `customerPhone`, `orderId` (e.g. userId / transactionId / orderId), `salesExecutiveName`, `orderType`, `totalPrice`, and `totalunReadCount`.
- **`newCustomerRegistered`**: `{ customerId, mongoUserId, customerName, salesExecutiveName, totalunReadCount }`
- **`customerKycUpdated`**: `{ customerId, mongoUserId, customerName, salesExecutiveName, totalunReadCount }`
- **`newSalesOrderReceived`**: `{ orderId, mongoOrderId, totalunReadCount, salesExecutiveName }`
- **`newPaymentReceived`**: `{ transactionId, customerName, paymentAmount, salesExecutiveName, totalunReadCount }`

---

## 5. API Endpoints Reference

### 5.1. Dashboard Overview
- **Endpoint**: `GET /api/sales/dashboard`
- **Headers**: `Authorization: Bearer <token>`
- **Query Params**:
  - `timeframe`: `all` | `today` | `this_week` | `this_month` | `this_year` | `custom`
  - `startDate`, `endDate` (for `custom`)
- **Response**:
  ```json
  {
    "success": true,
    "data": {
      "snapshot": {
        "customerOnboarded": 4,
        "totalOrder": 12,
        "approvedOrder": 8,
        "rejectedOrder": 1,
        "pendingOrder": 3
      },
      "customersOutstanding": [
        {
          "_id": "67...a1",
          "userId": "USR-0012",
          "fullName": "Ramesh Enterprises",
          "phone": "9876543210",
          "outstandingAmount": 45000,
          "isAddedByYou": false,
          "kycStatus": "approved",
          "canEdit": false
        },
        {
          "_id": "67...b2",
          "userId": "USR-0045",
          "fullName": "Sharma Spares",
          "phone": "9811122233",
          "outstandingAmount": 12500,
          "isAddedByYou": true,
          "kycStatus": "rejected",
          "canEdit": true
        }
      ]
    }
  }
  ```

---

### 5.2. Outstanding Customers (Full List & Search)
- **Endpoint**: `GET /api/sales/dashboard/customers-outstanding`
- **Query Params**:
  - `page`: default `1`
  - `limit`: default `20`
  - `search`: search by `fullName`, `phone`, `address`, `userId`
- **Response**:
  ```json
  {
    "success": true,
    "data": {
      "customers": [
        {
          "_id": "67...b2",
          "userId": "USR-0045",
          "fullName": "Sharma Spares",
          "phone": "9811122233",
          "outstandingAmount": 12500,
          "isAddedByYou": true,
          "kycStatus": "rejected",
          "canEdit": true
        }
      ],
      "pagination": {
        "total": 48,
        "page": 1,
        "limit": 20,
        "pages": 3
      }
    }
  }
  ```

---

### 5.3. Customer Directory with Filter Tabs
- **Endpoint**: `GET /api/sales/dashboard/customers` (or `GET /api/sales/customers`)
- **Query Params**:
  - `filter`: Tab filter:
    - `all` (Default - all non-blocked customers)
    - `pending` (KYC pending)
    - `approved` (KYC approved)
    - `rejected` (KYC rejected)
    - `added_by_you` (Customers created by this executive)
  - `search`: string to search customer name, phone, address, or customer ID
  - `page`: default `1`
  - `limit`: default `20`
- **Response**:
  ```json
  {
    "success": true,
    "data": {
      "counts": {
        "all": 62,
        "pending": 8,
        "approved": 50,
        "rejected": 4,
        "addedByYou": 12
      },
      "customers": [
        {
          "_id": "67...c3",
          "userId": "USR-0089",
          "fullName": "Gupta Machinery",
          "phone": "9988776655",
          "email": "gupta@example.com",
          "address": "Shop 4, Industrial Area",
          "image": null,
          "customerType": "Retailer",
          "kycStatus": "rejected",
          "isAddedByYou": true,
          "canEdit": true,
          "createdAt": "2026-10-15T08:30:00.000Z"
        }
      ],
      "pagination": {
        "total": 62,
        "page": 1,
        "limit": 20,
        "pages": 4
      }
    }
  }
  ```

---

### 5.4. Customer Details Screen
- **Endpoint**: `GET /api/sales/customers/details/:customerId`
- **Response**:
  ```json
  {
    "success": true,
    "data": {
      "_id": "67...c3",
      "userId": "USR-0089",
      "fullName": "Gupta Machinery",
      "phone": "9988776655",
      "email": "gupta@example.com",
      "address": "Shop 4, Industrial Area",
      "customerType": "Retailer",
      "kyc": {
        "status": "rejected",
        "rejectionReason": "PAN card photo is blurred"
      },
      "isAddedByYou": true,
      "canEdit": true
    }
  }
  ```

---

### 5.5. Create Customer (Add Customer Screen)
- **Endpoint**: `POST /api/sales/customers/create`
- **Headers**: `Authorization: Bearer <token>`
- **Content-Type**: `multipart/form-data`
- **Body Fields**:
  - `userId` *(Required, unique, no spaces)*
  - `mpin` *(Required, 4 digits)*
  - `fullName` *(Required)*
  - `phone` / `contactNumber` *(Required, 10 digits, unique)*
  - `email` *(Optional, valid email, unique)*
  - `customerType` *(Required, "Retailer" or "Wholesaler")*
  - `address` / `shopAddress` *(Required)*
  - `gender` *(Optional, "male", "female", "other")*
  - `aadhaarNumber` *(Optional, 12 digits, unique)*
  - File attachments: `image`, `aadhaarFront`, `aadhaarBack`, `shopImage`
- **Response**: `201 Created`

---

### 5.6. Update Customer (Edit Profile & KYC Screen)
- **Endpoint**: `PUT /api/sales/customers/update/:customerId`
- **Headers**: `Authorization: Bearer <token>`
- **Content-Type**: `multipart/form-data` or `application/json`
- **Body Fields**:
  - `fullName`, `address`, `customerType`, `gender`
  - `phone` / `contactNumber` *(Optional: if modified, must be unique across all users)*
  - `email` *(Optional: if modified, must be unique across all users)*
  - `aadhaarNumber` *(Optional: if modified, must be unique)*
  - File attachments: `image`, `aadhaarFront`, `aadhaarBack`, `shopImage`
  - **NOTE**: Do NOT allow modifying `userId`!
- **Response on Success (200)**:
  ```json
  {
    "success": true,
    "message": "Customer details updated successfully",
    "data": {
      "_id": "67...c3",
      "userId": "USR-0089",
      "fullName": "Gupta Machinery",
      "phone": "9988776655",
      "email": "gupta@example.com",
      "address": "Shop 4, Industrial Area",
      "kyc": {
        "status": "pending",
        "aadhaarNumber": "123456789012"
      }
    }
  }
  ```
- **Response if unauthorized (403)**:
  ```json
  {
    "success": false,
    "message": "You can only edit customer details if KYC has been rejected"
  }
  ```
- **Response if executive tries to edit `userId` (400)**:
  ```json
  {
    "success": false,
    "message": "Customer User ID cannot be changed by Sales Executive. Only Admin can change User ID."
  }
  ```

---

### 5.7. Dropdown Selectors (Create Order & Create Payment)
Only customers who are **KYC Approved** and **Not Blocked** are eligible for orders and payments.

- **For Create Order Screen**:
  - `GET /api/sales/orders/form/customers?search=`
- **For Create Payment Screen**:
  - `GET /api/sales/payments/form/customers?search=`
  - *(or alias `GET /api/sales/payments/customers?search=`)*
- **Response**:
  ```json
  {
    "success": true,
    "message": "Customers for order dropdown fetched successfully",
    "data": [
      {
        "_id": "670c...",
        "userId": "USR-0012",
        "fullName": "Agrawal Auto Store",
        "phone": "9823011223",
        "address": "Bhopal",
        "image": null,
        "customerType": "Wholesaler",
        "outstandingAmount": 32000
      }
    ]
  }
  ```

---

## 6. Frontend & Mobile App Bug Diagnosis & Solution

### The Bug Described:
> *"Home page pe outstanding customer k view me jaane k if edit pe click kr dete h then back aa k bottom navigation customers me jate h to all customer dikhne ki jagah wo single dikhta h"*

### Root Cause Analysis:
In Flutter/React Native applications using state management (Provider, Riverpod, BLoC, Redux, or Zustand):
1. **Shared State Variable Collision**:
   The app often uses the same controller/state model for both **Customer List** and **Customer Details / Edit**.
   For example, when `fetchCustomerDetails(id)` or `editCustomer(id)` executes, buggy code often updates:
   ```dart
   // ❌ BUG: Overwriting the global customer list with a single item
   state.customerList = [selectedCustomer];
   ```
   Or the repository assigns `currentCustomer` to the same list container that the list view consumes.
2. **Missing Re-fetch / Cache Persistence on Bottom Tab Switch**:
   Bottom Navigation bars in Flutter (`IndexedStack` or `PageView`) and React Native (`BottomTabNavigator`) keep tabs mounted. When navigating back from a child route to the root or switching bottom tabs, `initState` or `useEffect` does NOT re-run unless triggered by focus listeners or route pop callbacks.
   Because the state was contaminated with that single customer, the customer list continues showing only that single customer.

### How to Fix in Mobile App:

#### Fix 1: Separate List State from Selected/Detail State
Ensure the state model has separate fields:
```dart
// ✅ CORRECT State Architecture
class CustomerState {
  final List<Customer> customerList; // List of all customers
  final Customer? selectedCustomer;   // Only for view/edit screen
  final Map<String, int> tabCounts;   // {all: 10, pending: 2, etc.}
  final String activeFilter;          // 'all', 'pending', etc.
  
  CustomerState({
    this.customerList = const [],
    this.selectedCustomer,
    this.tabCounts = const {},
    this.activeFilter = 'all',
  });
}
```

#### Fix 2: Refresh List on Tab Focus or Route Pop
In Flutter, if you navigate to Edit screen, refresh the customer list when popped:
```dart
// When clicking Edit or View:
final result = await Navigator.pushNamed(
  context, 
  '/customer-edit', 
  arguments: customerId
);

// If user updated or came back, refresh list
if (context.mounted) {
  context.read<CustomerBloc>().add(FetchAllCustomersEvent(filter: currentFilter));
}
```
Or in React Native:
```javascript
import { useFocusEffect } from '@react-navigation/native';

useFocusEffect(
  React.useCallback(() => {
    // Re-fetch all customers whenever Customer tab comes into focus
    dispatch(fetchCustomers({ filter: activeTabFilter }));
  }, [activeTabFilter])
);
```

#### Fix 3: Respect `canEdit` in the UI
In both Outstanding Customer card and Customer Detail screen:
```dart
// Only show the Edit button if canEdit is true
if (customer.canEdit == true) {
  IconButton(
    icon: Icon(Icons.edit, color: Colors.blue),
    onPressed: () => navigateToEdit(customer),
  )
} else {
  // Hide edit button or show disabled info tooltip:
  // "Editing is only permitted if customer was onboarded by you and rejected by admin."
}
```

---

## 7. UI Checklist for Frontend Dev

- [ ] **Tab Bar on Customers Screen**:
  - Tabs: `All (${counts.all})`, `Pending (${counts.pending})`, `Approved (${counts.approved})`, `Rejected (${counts.rejected})`, `Added by You (${counts.addedByYou})`.
  - Pass `?filter=all` / `?filter=pending` / etc. to `/api/sales/dashboard/customers`.
- [ ] **Customer Card / View Screen**:
  - Show status badge: `KYC Status: Pending / Approved / Rejected`.
  - If `isAddedByYou == true`, show a small badge: *"Added by You"*.
  - Show Edit button **only if `canEdit === true`**.
  - In Edit Screen, make **User ID disabled / read-only**.
- [ ] **Order & Payment Creation Dropdowns**:
  - Use `/api/sales/orders/form/customers` for Create Order.
  - Use `/api/sales/payments/form/customers` for Create Payment.
  - Both return only approved, active customers.
