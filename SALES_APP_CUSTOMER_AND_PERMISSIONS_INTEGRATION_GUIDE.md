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

### How to Fix in React Native Expo App:

#### Fix 1: Separate List State from Selected/Detail State
Ensure your state management (Zustand, Redux Toolkit, or Context API) keeps the customer directory array completely separate from single customer details:

```javascript
// ✅ CORRECT State Architecture (Zustand / Redux)
const useCustomerStore = create((set, get) => ({
  // 1. Directory state (All customers)
  customers: [],
  tabCounts: { all: 0, pending: 0, approved: 0, rejected: 0, addedByYou: 0 },
  activeFilter: 'all',
  isListLoading: false,

  // 2. Single customer details (View / Edit screen)
  selectedCustomer: null,
  isDetailLoading: false,

  // Actions
  fetchCustomers: async (filter = 'all', search = '') => {
    set({ isListLoading: true });
    try {
      const res = await api.get(`/api/sales/dashboard/customers?filter=${filter}&search=${search}`);
      if (res.data.success) {
        set({
          customers: res.data.data.customers,
          tabCounts: res.data.data.counts,
          activeFilter: filter,
        });
      }
    } finally {
      set({ isListLoading: false });
    }
  },

  fetchCustomerDetails: async (customerId) => {
    set({ isDetailLoading: true });
    try {
      const res = await api.get(`/api/sales/customers/details/${customerId}`);
      if (res.data.success) {
        // Only set selectedCustomer, NEVER overwrite `customers` array!
        set({ selectedCustomer: res.data.data });
      }
    } finally {
      set({ isDetailLoading: false });
    }
  },
}));
```

#### Fix 2: Refresh List on Tab Focus (`useFocusEffect`)
In React Navigation bottom tabs (`@react-navigation/bottom-tabs`), screens do not unmount by default. Use `useFocusEffect` so that when a sales executive returns to the Customers tab, the list automatically re-syncs:

```javascript
import React, { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';

export default function CustomersScreen({ navigation }) {
  const { customers, tabCounts, activeFilter, fetchCustomers, isListLoading } = useCustomerStore();

  useFocusEffect(
    useCallback(() => {
      // Re-fetch all customers whenever this tab or screen regains focus
      fetchCustomers(activeFilter);
    }, [activeFilter])
  );

  return (
    // Screen JSX...
  );
}
```

#### Fix 3: Respect `canEdit` in React Native UI
In both Outstanding Customer card and Customer Detail screen, conditionally render the Edit button:

```javascript
import { TouchableOpacity, Text, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const CustomerCard = ({ customer, onEdit, onView }) => {
  return (
    <View style={styles.card}>
      <TouchableOpacity onPress={() => onView(customer._id)} style={styles.cardContent}>
        <Text style={styles.name}>{customer.fullName}</Text>
        <Text style={styles.phone}>{customer.phone}</Text>
      </TouchableOpacity>

      {/* Only show Edit button if canEdit is true */}
      {customer.canEdit ? (
        <TouchableOpacity
          style={styles.editBtn}
          onPress={() => onEdit(customer._id)}
        >
          <Ionicons name="create-outline" size={18} color="#2563EB" />
          <Text style={styles.editText}>Edit KYC</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.statusBadge}>
          <Text style={styles.statusText}>{customer.kycStatus.toUpperCase()}</Text>
        </View>
      )}
    </View>
  );
};
```

---

## 7. UI Checklist for React Native Expo Developer

- [ ] **Tab Bar on Customers Screen**:
  - Tabs: `All (${counts.all})`, `Pending (${counts.pending})`, `Approved (${counts.approved})`, `Rejected (${counts.rejected})`, `Added by You (${counts.addedByYou})`.
  - Pass `?filter=all` / `?filter=pending` / etc. to `/api/sales/dashboard/customers`.
- [ ] **Customer Card / View Screen**:
  - Show status badge: `KYC Status: Pending / Approved / Rejected`.
  - If `isAddedByYou === true`, show a badge: `"Added by You"`.
  - Show Edit button **only if `customer.canEdit === true`**.
  - In Edit Screen, make **User ID disabled / read-only**.
- [ ] **Order & Payment Creation Dropdowns**:
  - Use `/api/sales/orders/form/customers` for Create Order.
  - Use `/api/sales/payments/form/customers` for Create Payment.
  - Both return only approved, active customers.
- [ ] **Skeleton & Fallback Handling in Expo**:
  - Implement shimmer skeleton while loading data.
  - Implement empty state views per tab with descriptive messages and action buttons.
  - Implement initials avatar and currency fallbacks for null/missing values.

---

## 8. React Native Expo: Skeleton Loaders, Fallback Data & Empty States

To maintain a premium, state-of-the-art user experience, the React Native Expo app must never display generic spinners, blank white screens, or broken `null` / `undefined` / `NaN` values.

---

### 8.1. Fallback Data Helpers (`utils/displayHelper.js`)

Create a shared utility file in your Expo project:

```javascript
// utils/displayHelper.js

export const formatCurrency = (amount) => {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return '₹ 0';
  }
  const num = Math.round(Number(amount));
  return `₹ ${num.toLocaleString('en-IN')}`;
};

export const getInitials = (fullName) => {
  if (!fullName || typeof fullName !== 'string' || !fullName.trim()) {
    return 'C';
  }
  const parts = fullName.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return parts[0].substring(0, 2).toUpperCase();
};

export const getAvatarBgColor = (name = '') => {
  const colors = [
    '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6',
    '#EC4899', '#06B6D4', '#6366F1', '#14B8A6'
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % colors.length;
  return colors[index];
};
```

---

### 8.2. Initials Avatar Component (`components/InitialsAvatar.jsx`)

Handles customer profile photos with graceful fallback to initials:

```jsx
// components/InitialsAvatar.jsx
import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { getInitials, getAvatarBgColor } from '../utils/displayHelper';

export default function InitialsAvatar({ name, imageUrl, size = 48 }) {
  if (imageUrl) {
    return (
      <Image
        source={{ uri: imageUrl }}
        style={[styles.image, { width: size, height: size, borderRadius: size / 2 }]}
        resizeMode="cover"
      />
    );
  }

  const bgColor = getAvatarBgColor(name || '');
  const fontSize = Math.round(size * 0.38);

  return (
    <View
      style={[
        styles.initialsContainer,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bgColor,
        },
      ]}
    >
      <Text style={[styles.initialsText, { fontSize }]}>
        {getInitials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: {
    backgroundColor: '#E2E8F0',
  },
  initialsContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: {
    color: '#FFFFFF',
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});
```

---

### 8.3. React Native Expo Shimmer Skeleton Components

This pure React Native component uses the built-in `Animated` API and works seamlessly on **Expo Go, iOS, Android, and Web** without requiring any native compilation or external pods:

```jsx
// components/CustomerListSkeleton.jsx
import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated } from 'react-native';

export function ShimmerBox({ width, height, borderRadius = 6, style }) {
  const opacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.8,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.3,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        styles.skeletonBox,
        { width, height, borderRadius, opacity },
        style,
      ]}
    />
  );
}

export default function CustomerListSkeleton({ count = 6 }) {
  return (
    <View style={styles.listContainer}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.card}>
          {/* Avatar Circle */}
          <ShimmerBox width={48} height={48} borderRadius={24} />

          {/* Details lines */}
          <View style={styles.details}>
            <ShimmerBox width="65%" height={16} borderRadius={4} />
            <ShimmerBox width="45%" height={12} borderRadius={4} style={{ marginTop: 8 }} />
            <ShimmerBox width="30%" height={10} borderRadius={4} style={{ marginTop: 6 }} />
          </View>

          {/* Trailing badge */}
          <ShimmerBox width={72} height={26} borderRadius={13} />
        </View>
      ))}
    </View>
  );
}

// Skeleton for Dashboard Snapshot Cards
export function DashboardCardsSkeleton() {
  return (
    <View style={styles.cardsRow}>
      {Array.from({ length: 4 }).map((_, idx) => (
        <View key={idx} style={styles.snapshotCard}>
          <ShimmerBox width={32} height={32} borderRadius={16} />
          <ShimmerBox width="50%" height={20} borderRadius={4} style={{ marginTop: 10 }} />
          <ShimmerBox width="80%" height={12} borderRadius={4} style={{ marginTop: 6 }} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  skeletonBox: {
    backgroundColor: '#CBD5E1', // Slate 300
  },
  listContainer: {
    padding: 16,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 3,
    elevation: 1,
  },
  details: {
    flex: 1,
    marginLeft: 14,
  },
  cardsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 12,
    justifyContent: 'space-between',
  },
  snapshotCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 12,
    marginBottom: 12,
  },
});
```

---

### 8.4. Empty State Component (`components/EmptyStateView.jsx`)

When an API returns an empty list `[]` (e.g. `data.customers: []`), display this component instead of a blank white screen:

```jsx
// components/EmptyStateView.jsx
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function EmptyStateView({
  icon = 'folder-open-outline',
  title = 'No Data Found',
  message = 'There are no records to display right now.',
  buttonText,
  onPressButton,
}) {
  return (
    <View style={styles.container}>
      <View style={styles.iconCircle}>
        <Ionicons name={icon} size={48} color="#2563EB" />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>

      {buttonText && onPressButton ? (
        <TouchableOpacity style={styles.button} onPress={onPressButton} activeOpacity={0.8}>
          <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.buttonText}>{buttonText}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 48,
  },
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#EFF6FF', // Blue 50
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1E293B',
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563EB',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
```

#### Contextual Tab Usage in Customers Screen:

```jsx
// Render within Customers Screen FlatList ListEmptyComponent:
const renderEmptyState = () => {
  if (isListLoading) return null; // Let skeleton handle loading

  if (searchQuery) {
    return (
      <EmptyStateView
        icon="search-outline"
        title="No Results Found"
        message={`No customers match "${searchQuery}". Please check the spelling or mobile number.`}
        buttonText="Clear Search"
        onPressButton={() => setSearchQuery('')}
      />
    );
  }

  switch (activeFilter) {
    case 'pending':
      return (
        <EmptyStateView
          icon="time-outline"
          title="No Pending KYCs"
          message="All customer KYC documents have been reviewed."
        />
      );
    case 'approved':
      return (
        <EmptyStateView
          icon="checkmark-done-circle-outline"
          title="No Approved Customers"
          message="Customers will appear here once their KYC documents are verified by admin."
        />
      );
    case 'rejected':
      return (
        <EmptyStateView
          icon="shield-checkmark-outline"
          title="No Rejected KYCs"
          message="Great! There are no rejected customer KYC applications right now."
        />
      );
    case 'added_by_you':
      return (
        <EmptyStateView
          icon="person-add-outline"
          title="No Customers Onboarded Yet"
          message="You haven't onboarded any customers yet. Click below to add your first customer."
          buttonText="Add Customer"
          onPressButton={() => navigation.navigate('AddCustomer')}
        />
      );
    default:
      return (
        <EmptyStateView
          icon="people-outline"
          title="No Customers Found"
          message="Start onboarding retailers and wholesalers in your area."
          buttonText="Add Customer"
          onPressButton={() => navigation.navigate('AddCustomer')}
        />
      );
  }
};
```

---

## 9. Date Filters Integration Guide (Across Dashboard, Customers, Orders & Payments)

Date filters are supported across all primary sales executive screens, allowing executives to analyze their activity over specific time horizons or custom date windows.

---

### 9.1. Supported Date Filter Query Parameters

| Query Parameter | Allowed Values | Description | Example |
| :--- | :--- | :--- | :--- |
| **`timeframe`** | `today` | Start of today (00:00:00) to end of today (23:59:59) | `?timeframe=today` |
| | `this_week` / `week` | Monday 00:00:00 to Sunday 23:59:59 of current week | `?timeframe=this_week` |
| | `this_month` / `month` | 1st day of current month to last day of current month | `?timeframe=this_month` |
| | `this_year` / `year` | Jan 1st to Dec 31st of current year | `?timeframe=this_year` |
| | `all` / `all_time` | All-time data (no date boundaries applied) | `?timeframe=all` |
| | `custom` | Custom user-selected start & end date | `?timeframe=custom&startDate=2026-10-01&endDate=2026-10-18` |
| **`startDate`** | `YYYY-MM-DD` | Start date boundary (midnight 00:00:00) | `?startDate=2026-10-01` |
| **`endDate`** | `YYYY-MM-DD` | End date boundary (end of day 23:59:59) | `?endDate=2026-10-18` |

---

### 9.2. Where Date Filters Are Active

1. **Dashboard Screen**:
   - `GET /api/sales/dashboard?timeframe=this_month`
   - Filters the **Snapshot Totals** (`customerOnboarded`, `totalOrder`, `approvedOrder`, `rejectedOrder`, `pendingOrder`).
2. **Customers Directory Screen**:
   - `GET /api/sales/dashboard/customers?filter=all&timeframe=this_month`
   - `GET /api/sales/dashboard/customers?filter=added_by_you&startDate=2026-10-01&endDate=2026-10-18`
   - Filters customers onboarded within the selected date window.
3. **Orders Screen**:
   - `GET /api/sales/orders?status=all&timeframe=this_month`
   - `GET /api/sales/orders?status=pending&startDate=2026-10-01&endDate=2026-10-18`
   - Filters orders placed by this sales executive in that timeframe.
4. **Payments Screen**:
   - `GET /api/sales/payments?status=all&timeframe=this_month`
   - `GET /api/sales/payments?status=approved&startDate=2026-10-01&endDate=2026-10-18`
   - Filters payments collected by this sales executive in that timeframe.

---

### 9.3. React Native Expo Component: `DateFilterChips.jsx`

A reusable horizontal chip selector for React Native Expo:

```jsx
// components/DateFilterChips.jsx
import React from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const TIMEFRAME_OPTIONS = [
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'this_year', label: 'This Year' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom Range', icon: 'calendar-outline' },
];

export default function DateFilterChips({
  selectedTimeframe = 'this_month',
  onSelectTimeframe,
  onOpenCustomDatePicker,
  customRangeLabel, // e.g. "01 Oct - 18 Oct"
}) {
  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {TIMEFRAME_OPTIONS.map((option) => {
          const isSelected = selectedTimeframe === option.id;
          const displayLabel =
            option.id === 'custom' && customRangeLabel ? customRangeLabel : option.label;

          return (
            <TouchableOpacity
              key={option.id}
              activeOpacity={0.8}
              onPress={() => {
                if (option.id === 'custom') {
                  onOpenCustomDatePicker?.();
                } else {
                  onSelectTimeframe(option.id);
                }
              }}
              style={[styles.chip, isSelected && styles.activeChip]}
            >
              {option.icon ? (
                <Ionicons
                  name={option.icon}
                  size={15}
                  color={isSelected ? '#FFFFFF' : '#475569'}
                  style={{ marginRight: 5 }}
                />
              ) : null}
              <Text style={[styles.chipText, isSelected && styles.activeChipText]}>
                {displayLabel}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 8,
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#F1F5F9', // Slate 100
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  activeChip: {
    backgroundColor: '#2563EB', // Blue 600
    borderColor: '#2563EB',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  activeChipText: {
    color: '#FFFFFF',
  },
});
```

---

### 9.4. How to Integrate Date Filters in React Native Screens

Example of combining Search, Tab Filter, and Date Range Filter in a screen (e.g. `CustomersScreen.jsx`, `OrdersScreen.jsx`, or `PaymentsScreen.jsx`):

```jsx
import React, { useState, useCallback } from 'react';
import { View, FlatList } from 'react-native';
import DateFilterChips from '../components/DateFilterChips';

export default function DirectoryScreen() {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // all, pending, approved, rejected, added_by_you
  const [timeframe, setTimeframe] = useState('this_month');
  const [customDates, setCustomDates] = useState({ startDate: null, endDate: null });
  const [isLoading, setIsLoading] = useState(false);
  const [items, setItems] = useState([]);

  const fetchData = useCallback(async () => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams({
        filter: activeTab,
        search: search.trim(),
        timeframe: timeframe,
      });

      if (timeframe === 'custom' && customDates.startDate && customDates.endDate) {
        params.append('startDate', customDates.startDate);
        params.append('endDate', customDates.endDate);
      }

      const res = await api.get(`/api/sales/dashboard/customers?${params.toString()}`);
      if (res.data.success) {
        setItems(res.data.data.customers);
      }
    } catch (err) {
      console.error('Fetch error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [activeTab, search, timeframe, customDates]);

  return (
    <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
      {/* 1. Quick Date Filter Chips */}
      <DateFilterChips
        selectedTimeframe={timeframe}
        onSelectTimeframe={(newTf) => setTimeframe(newTf)}
        onOpenCustomDatePicker={() => openDatePickerModal()}
      />

      {/* 2. Customer List with Skeleton & Empty States */}
      {/* ... */}
    </View>
  );
}
```



