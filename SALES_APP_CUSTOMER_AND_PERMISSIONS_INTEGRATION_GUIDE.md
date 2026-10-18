# Sales Executive App - Customer Scopes, Permissions & Frontend Integration Guide

This guide details all API updates, business logic rules, permission flags, tab filtering, dropdown endpoints, and the solution for the mobile app single-customer cache bug.

---

## 1. Summary of Business Rules & Scopes

| Feature / Screen | Scope | Key Conditions | New Keys in Response |
| :--- | :--- | :--- | :--- |
| **Dashboard Snapshot (Totals)** | **Only Logged-in Executive's Data** | Customer onboarded by him, orders placed by him | `snapshot.customerOnboarded`, `snapshot.totalOrder`, etc. |
| **Outstanding Customers List** | **ALL Customers across system** | `isBlock: false`, `outstandingAmount > 0` | `canEdit`, `isAddedByYou`, `kycStatus` |
| **Customer Directory Screen** | **ALL Customers across system** | `isBlock: false` | `canEdit`, `isAddedByYou`, `kycStatus`, `counts` |
| **Customer Edit Permission** | **Strictly Conditional** | **`canEdit = (isAddedByYou === true && kycStatus === 'rejected')`** | If condition fails, UI must hide/disable edit & backend returns `403` |
| **Create Order Dropdown** | **Approved Customers Only** | `isBlock: false` AND KYC status is `approved` | Searchable list of order-ready customers |
| **Create Payment Dropdown** | **Approved Customers Only** | `isBlock: false` AND KYC status is `approved` | Searchable list of payment-ready customers |

---

## 2. Customer Edit Permission (`canEdit`)

### Rule:
A sales executive can **ONLY** edit a customer if **BOTH** of the following conditions are met:
1. **Added by Logged-in Executive**: The customer was onboarded/created by this sales executive (`customer.salesExecutiveId === executive._id`).
2. **KYC Status is Rejected**: The customer's KYC status is `"rejected"` by admin.

$$\text{canEdit} = \text{isAddedByYou} \land (\text{kycStatus} == \text{"rejected"})$$

- If customer is `approved` -> Cannot edit (`canEdit: false`).
- If customer is `pending` -> Cannot edit (`canEdit: false`).
- If customer was added by another executive or admin -> Cannot edit (`canEdit: false`).
- **If added by this executive AND KYC is `rejected`** -> **Can edit (`canEdit: true`)**.

### Backend Behavior on Update:
- **Endpoint**: `PUT /api/sales/customers/update/:customerId`
- **Security Check**: The backend validates that `user.salesExecutiveId.toString() === executive._id.toString()` and `kyc.status === "rejected"`. If unauthorized, it returns:
  ```json
  {
    "success": false,
    "message": "You can only edit customers that you onboarded and whose KYC was rejected by admin."
  }
  ```
  *(HTTP Status: 403 Forbidden)*
- **Automatic KYC Reset**: When successfully updated, `kyc.status` is automatically reset to `"pending"` so that the admin can review the corrected details.

---

## 3. API Endpoints Reference

### 3.1. Dashboard Overview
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

### 3.2. Outstanding Customers (Full List & Search)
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

### 3.3. Customer Directory with Filter Tabs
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

### 3.4. Customer Details Screen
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

### 3.5. Update Customer (Edit Profile & KYC)
- **Endpoint**: `PUT /api/sales/customers/update/:customerId`
- **Content-Type**: `multipart/form-data` or `application/json`
- **Payload fields**:
  - `fullName`, `phone`, `email`, `address`, `city`, `state`, `pincode`, `customerType`
  - KYC document uploads: `aadhaarFront`, `aadhaarBack`, `panCard`, `gstCertificate`, `shopImage`
  - KYC numbers: `aadhaarNumber`, `panNumber`, `gstNumber`
- **Response on Success (200)**:
  ```json
  {
    "success": true,
    "message": "Customer updated successfully and submitted for admin verification",
    "data": {
      "customer": { },
      "kyc": {
        "status": "pending",
        "updatedAt": "2026-10-18T10:00:00.000Z"
      }
    }
  }
  ```
- **Response on Unauthorized (403)**:
  ```json
  {
    "success": false,
    "message": "You can only edit customers that you onboarded and whose KYC was rejected by admin."
  }
  ```

---

### 3.6. Dropdown Selectors (Create Order & Create Payment)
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

## 4. Frontend & Mobile App Bug Diagnosis & Solution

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

## 5. UI Checklist for Frontend Dev

- [ ] **Tab Bar on Customers Screen**:
  - Tabs: `All (${counts.all})`, `Pending (${counts.pending})`, `Approved (${counts.approved})`, `Rejected (${counts.rejected})`, `Added by You (${counts.addedByYou})`.
  - Pass `?filter=all` / `?filter=pending` / etc. to `/api/sales/dashboard/customers`.
- [ ] **Customer Card / View Screen**:
  - Show status badge: `KYC Status: Pending / Approved / Rejected`.
  - If `isAddedByYou == true`, show a small badge: *"Added by You"*.
  - Show Edit button **only if `canEdit === true`**.
- [ ] **Order & Payment Creation Dropdowns**:
  - Use `/api/sales/orders/form/customers` for Create Order.
  - Use `/api/sales/payments/form/customers` for Create Payment.
  - Both return only approved, active customers.
