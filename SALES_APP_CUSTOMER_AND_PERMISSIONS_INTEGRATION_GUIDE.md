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
- [ ] **Skeleton & Fallback Handling**:
  - Implement shimmer skeleton while loading data.
  - Implement empty state views per tab with descriptive messages and action buttons.
  - Implement initials avatar and currency fallbacks for null/missing values.

---

## 8. Skeleton Loaders, Fallback Data & Empty States Guide (Frontend UI)

To maintain a premium, state-of-the-art user experience, the mobile application must never show generic full-screen spinners, blank white screens, or broken `null` / `undefined` text.

---

### 8.1. Fallback Data Rules (Preventing `null` / `undefined` in UI)

Always format missing or nullable fields with sensible fallbacks:

| Data Field | If `null` / `undefined` / Empty | Preferred Fallback in UI |
| :--- | :--- | :--- |
| **`fullName`** | `null` | `"Customer"` or `"Unnamed Customer"` |
| **`phone`** | `null` / `""` | `"-"` or `"Phone not provided"` |
| **`email`** | `null` / `""` | `"-"` or `"Email not provided"` |
| **`address`** | `null` / `""` | `"No address provided"` |
| **`customerType`** | `null` / `""` | `"Retailer"` (Default) |
| **`outstandingAmount`** | `null` / `NaN` / `0` | `"₹ 0"` *(never display NaN or null)* |
| **`image` (Avatar)** | `null` | **Initials Avatar** (e.g. "Ramesh Sharma" $\rightarrow$ Circle avatar with `"RS"` and soft colored background) |
| **KYC Document Images** | `null` | Grey container with `"Document not uploaded"` icon |
| **KYC Rejection Reason** | `null` / `""` | `"KYC rejected by admin. Please review submitted documents."` |

#### Helper Snippet (Dart / JavaScript):
```dart
// Flutter Utility Helper
class DisplayHelper {
  static String formatCurrency(num? amount) {
    if (amount == null || amount.isNaN) return "₹ 0";
    return "₹ ${amount.toStringAsFixed(0).replaceAllMapped(
      RegExp(r'(\d+?)(?=(\d\d)+(\d)(?!\d))'),
      (Match m) => '${m[1]},',
    )}";
  }

  static String getInitials(String? name) {
    if (name == null || name.trim().isEmpty) return "C";
    final parts = name.trim().split(RegExp(r'\s+'));
    if (parts.length >= 2) {
      return "${parts[0][0]}${parts[1][0]}".toUpperCase();
    }
    return parts[0][0].toUpperCase();
  }
}
```

---

### 8.2. Skeleton Loaders (Shimmer Effect during API Calls)

Skeleton screens provide visual feedback that content is loading while preserving the screen layout.

#### Where Skeleton Loaders Are Required:
1. **Dashboard Snapshot Cards**:
   - 5 shimmer cards (width: 140px, height: 90px) showing shimmer rectangles for title and counter.
2. **Outstanding Customers List**:
   - 5 shimmer list tiles with circle avatar (48x48), two lines of text (width: 60%, width: 40%), and a trailing amount badge placeholder.
3. **Customer Directory Screen**:
   - Tab bar displays immediately with cached counts or placeholder badges.
   - List area shows 6 skeleton customer cards with status badge placeholder.
4. **Order / Payment Customer Dropdown**:
   - While searching or fetching customers, display 3-4 mini shimmer rows inside the bottom sheet or dropdown menu.

#### Flutter Implementation Example:
```dart
import 'package:flutter/material.dart';
import 'package:shimmer/shimmer.dart';

class CustomerListSkeleton extends StatelessWidget {
  const CustomerListSkeleton({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Shimmer.fromColors(
      baseColor: Colors.grey.shade300,
      highlightColor: Colors.grey.shade100,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: 6,
        separatorBuilder: (_, __) => const SizedBox(height: 12),
        itemBuilder: (_, __) => Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
          ),
          child: Row(
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: const BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(height: 14, width: 150, color: Colors.white),
                    const SizedBox(height: 8),
                    Container(height: 12, width: 100, color: Colors.white),
                  ],
                ),
              ),
              Container(
                width: 70,
                height: 24,
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(6),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
```

---

### 8.3. Empty State Fallbacks (When Data is Empty or Zero)

When an API returns an empty array `[]` (e.g. `data.customers: []`), display a contextual, beautiful empty state with an icon and an actionable button:

| Screen / Tab | Condition | Empty State Title | Subtitle | Action Button |
| :--- | :--- | :--- | :--- | :--- |
| **Customers -> All** | `totalRecords == 0` | *"No Customers Found"* | *"You have not added any customers yet."* | `[+ Onboard Customer]` |
| **Customers -> Pending** | `pending == 0` | *"No Pending Verifications"* | *"All customer KYCs have been reviewed."* | None |
| **Customers -> Approved** | `approved == 0` | *"No Approved Customers"* | *"Customers will appear here once their KYC is approved."* | None |
| **Customers -> Rejected** | `rejected == 0` | *"No Rejected Customers"* | *"Great! There are no rejected KYC applications."* | None |
| **Customers -> Added by You** | `addedByYou == 0` | *"No Customers Onboarded by You"* | *"Start onboarding retailers and wholesalers now."* | `[+ Add New Customer]` |
| **Outstanding Customers** | `customers.length == 0` | *"All Clear! No Dues"* | *"None of your customers have outstanding balance right now."* | `[Refresh]` |
| **Search Filter** | `customers.length == 0` (with query) | *"No Results Found"* | *"No customer matches your search query."* | `[Clear Search]` |
| **Network / Server Error** | HTTP 500 or Offline | *"Connection Issue"* | *"Unable to connect to the server. Please check your internet."* | `[Try Again]` |

#### Flutter Empty State Component Example:
```dart
class EmptyStateView extends StatelessWidget {
  final IconData icon;
  final String title;
  final String message;
  final String? buttonText;
  final VoidCallback? onButtonPressed;

  const EmptyStateView({
    Key? key,
    required this.icon,
    required this.title,
    required this.message,
    this.buttonText,
    this.onButtonPressed,
  }) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: Colors.blue.shade50,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, size: 54, color: Colors.blue.shade600),
            ),
            const SizedBox(height: 20),
            Text(
              title,
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              message,
              style: TextStyle(fontSize: 14, color: Colors.grey.shade600),
              textAlign: TextAlign.center,
            ),
            if (buttonText != null && onButtonPressed != null) ...[
              const SizedBox(height: 24),
              ElevatedButton.icon(
                onPressed: onButtonPressed,
                icon: const Icon(Icons.add),
                label: Text(buttonText!),
                style: ElevatedButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
```

