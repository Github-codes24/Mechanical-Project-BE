# Sales Mobile App (React Native Expo) - Complete Integration & Socket Flow Guide

> **Target Audience:** React Native (Expo) Sales Mobile App Development Team  
> **Backend Base URL:** `https://mechanical-project-be-p5yk.onrender.com` (Live Prod) / `http://localhost:8000` (Local Dev)  
> **WebSocket URL:** `https://mechanical-project-be-p5yk.onrender.com` (Live Prod) / `http://localhost:8000` (Local Dev)  
> **Auth Header Format:** `Authorization: Bearer <salesExecutiveToken>`

---

## 📑 Table of Contents
1. [Architecture Overview & Flow Diagrams](#1-architecture-overview--flow-diagrams)
2. [Socket.IO vs REST: Kaha Socket Lagana Hai Aur Kaha REST?](#2-socketio-vs-rest-kaha-socket-lagana-hai-aur-kaha-rest)
3. [Attendance Flow (Punch-In, Punch-Out & Today Status)](#3-attendance-flow-punch-in-punch-out--today-status)
4. [Continuous Background GPS Live Tracking](#4-continuous-background-gps-live-tracking)
5. [Offline Queue & Batch Sync (No-Network Resilience)](#5-offline-queue--batch-sync-no-network-resilience)
6. [Add Customer Flow: Mobile Input -> OTP Verify -> Form Unlock](#6-add-customer-flow-mobile-input---otp-verify---form-unlock)
7. [App-Wide Filters (Customers, Orders, Payments, Date Ranges)](#7-app-wide-filters-customers-orders-payments-date-ranges)
8. [Expo Configuration & Native Permissions (`app.json`)](#8-expo-configuration--native-permissions-appjson)
9. [Copy-Paste Ready Service Files for Expo App](#9-copy-paste-ready-service-files-for-expo-app)

---

## 1. Architecture Overview & Flow Diagrams

```mermaid
sequenceDiagram
    autonumber
    actor Exec as Sales Executive (Mobile App)
    participant Task as Expo Background Task
    participant API as Backend REST API
    participant WS as Socket.IO Server
    participant Admin as Admin Panel (Google Maps)

    Note over Exec,API: 1. Shift Start
    Exec->>API: POST /api/sales/attendance/punch-in (lat, lng, battery)
    API-->>Exec: 200 OK (attendanceId, status: active)
    API-)WS: emitAttendanceUpdate()
    WS-)Admin: admin:attendance_update (Executive appears on map & active list)
    Exec->>Task: Start Background Location Task

    Note over Task,Admin: 2. Continuous Live Movement (Phone in Pocket)
    loop Every 30-60 Seconds or 30m Displacement
        Task->>API: POST /api/sales/tracking/ping (lat, lng, speed, battery)
        API-->>Task: 200 OK
        API-)WS: emitLiveLocationUpdate()
        WS-)Admin: admin:live_tracking_update (Marker moves smoothly in real-time)
    end

    Note over Exec,Admin: 3. Shift End
    Exec->>API: POST /api/sales/attendance/punch-out (lat, lng, battery)
    API-->>Exec: 200 OK (shift completed)
    Exec->>Task: Stop Background Location Task
    API-)WS: emitAttendanceUpdate()
    WS-)Admin: admin:attendance_update (Executive removed from active list)
```

---

## 2. Socket.IO vs REST: Kaha Socket Lagana Hai Aur Kaha REST?

### ⚠️ Critical Architecture Note for App Developers:
* **Background GPS Pings KAISE bhejni hai?** $\rightarrow$ **REST API (`POST /api/sales/tracking/ping`) ke through.**  
  * **Kyu?** Dono Android aur iOS background me phone screen lock hote hi battery saver mode me WebSockets ko terminate ya suspend kar dete hain.  
  * `expo-task-manager` aur Android Foreground Service sirf **HTTP REST calls** ko background me 100% reliably chalne deti hain.  
  * Jab app backend ko `POST /api/sales/tracking/ping` bhejti hai, **backend khud WebSocket event emit karke Admin Google Map par pin move karwa deta hai!**
* **Socket.IO Mobile App me KAHA lagana hai?**
  * Socket.IO mobile app me tab connect hota hai jab **App Foreground me open ho**.
  * Iska use Admin notifications receive karne, Shift auto-checkout hone par UI reset karne, aur order updates ke liye hota hai.

### Socket.IO Events Reference for Sales App:
| Direction | Event Name | Payload / Description |
| :--- | :--- | :--- |
| **App $\rightarrow$ Server** | `registerUser` | `socket.emit("registerUser", executiveId)` - Connect hone par call karein. |
| **Server $\rightarrow$ App** | `newNotification` | Admin push alerts ya approval status updates. |
| **Server $\rightarrow$ App** | `admin:auto_checkout` | 11:59 PM cron ya admin auto-checkout fire hone par app ko punch-out state par reset karta hai. |

---

## 3. Attendance Flow (Punch-In, Punch-Out & Today Status)

### 3.1 Check Today's Shift Status
App launch ya dashboard screen focus hone par sabse pehle ye call karein:
* **Endpoint:** `GET /api/sales/attendance/today-status`
* **Headers:** `Authorization: Bearer <salesExecutiveToken>`
* **Response:**
  ```json
  {
    "success": true,
    "data": {
      "hasShiftToday": true,
      "status": "active",
      "attendanceId": "6714beef0011223344556677",
      "checkInTime": "2026-10-19T09:15:00.000Z",
      "checkOutTime": null,
      "elapsedMinutes": 185,
      "sessionNumber": 1,
      "date": "2026-10-19",
      "checkInLocation": {
        "lat": 21.1458,
        "lng": 79.0882,
        "address": "Sitabuldi, Nagpur"
      },
      "lastLocation": {
        "lat": 21.1472,
        "lng": 79.0845,
        "speed": 22.5,
        "battery": 82,
        "address": "Central Avenue, Nagpur",
        "isMoving": true
      },
      "lastPingTime": "2026-10-19T12:20:00.000Z"
    }
  }
  ```
* **UI Action:**
  * Agar `status === 'active'`: Dashboard par **"Punch Out"** button dikhayein aur background tracking resume karein agar paused ho.
  * Agar `status === 'none'`: Dashboard par **"Punch In"** button dikhayein.
  * Agar `status === 'completed'`: Dashboard par **"Shift Completed"** banner dikhayein (executive can start a second shift if needed).

---

### 3.2 Punch In (Start Shift)
Executive jab "Punch In" par tap kare:
1. `expo-location` se current coordinates lein.
2. `expo-battery` se battery % lein.
3. API call karein:

* **Endpoint:** `POST /api/sales/attendance/punch-in`
* **Headers:**
  ```http
  Authorization: Bearer <salesExecutiveToken>
  Content-Type: application/json
  ```
* **Request Body:**
  ```json
  {
    "lat": 21.1458,
    "lng": 79.0882,
    "address": "Sitabuldi, Nagpur, Maharashtra",
    "battery": 92,
    "accuracy": 12.5
  }
  ```
* **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Punched in successfully. Have a safe and productive shift!",
    "data": {
      "attendanceId": "6714beef0011223344556677",
      "status": "active",
      "checkInTime": "2026-10-19T09:15:00.000Z",
      "sessionNumber": 1,
      "date": "2026-10-19"
    }
  }
  ```
* **Next Step in App:** Success aate hi `Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, ...)` call karein.

---

### 3.3 Punch Out (End Shift)
Executive jab shift khatam karke "Punch Out" par tap kare:
1. `expo-location` se current coordinates lein.
2. API call karein:

* **Endpoint:** `POST /api/sales/attendance/punch-out`
* **Headers:**
  ```http
  Authorization: Bearer <salesExecutiveToken>
  Content-Type: application/json
  ```
* **Request Body:**
  ```json
  {
    "lat": 21.1490,
    "lng": 79.0820,
    "address": "Gandhibagh, Nagpur, Maharashtra",
    "battery": 46,
    "accuracy": 15.0
  }
  ```
* **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Punched out successfully. Great job today!",
    "data": {
      "attendanceId": "6714beef0011223344556677",
      "status": "completed",
      "checkInTime": "2026-10-19T09:15:00.000Z",
      "checkOutTime": "2026-10-19T18:45:00.000Z",
      "totalTravelMinutes": 570
    }
  }
  ```
* **Next Step in App:** Background task stop karein: `Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME)`.

---

## 4. Continuous Background GPS Live Tracking

Jab shift `active` ho, app background me har 30–60 seconds me backend ko ping bhejti hai:

* **Endpoint:** `POST /api/sales/tracking/ping`
* **Headers:**
  ```http
  Authorization: Bearer <salesExecutiveToken>
  Content-Type: application/json
  ```
* **Request Body:**
  ```json
  {
    "lat": 21.1472,
    "lng": 79.0845,
    "speed": 24.5,
    "battery": 82,
    "accuracy": 12.0,
    "address": "Near Central Avenue, Nagpur",
    "timestamp": "2026-10-19T12:30:15.000Z"
  }
  ```
* **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Location ping recorded successfully.",
    "data": {
      "timestamp": "2026-10-19T12:30:15.000Z",
      "isMoving": true,
      "battery": 82
    }
  }
  ```

---

## 5. Offline Queue & Batch Sync (No-Network Resilience)

Agar executive kisi no-signal area (underground parking, basement, remote road) me ho aur `POST /api/sales/tracking/ping` fail ho jaye (network error):
1. Ping ko local storage (`AsyncStorage` ya `SQLite`) me push karein.
2. NetInfo se jaise hi internet wapas aaye, sabhi queued pings ko ek sath upload karein:

* **Endpoint:** `POST /api/sales/tracking/batch-sync`
* **Headers:**
  ```http
  Authorization: Bearer <salesExecutiveToken>
  Content-Type: application/json
  ```
* **Request Body:**
  ```json
  {
    "pings": [
      {
        "lat": 21.1460,
        "lng": 79.0830,
        "speed": 18.0,
        "battery": 78,
        "accuracy": 14.0,
        "address": "Wardha Road, Nagpur",
        "timestamp": "2026-10-19T11:00:00.000Z"
      },
      {
        "lat": 21.1475,
        "lng": 79.0855,
        "speed": 22.0,
        "battery": 77,
        "accuracy": 10.0,
        "address": "Near Railway Station, Nagpur",
        "timestamp": "2026-10-19T11:01:00.000Z"
      }
    ]
  }
  ```
* **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Batch sync complete. 2 location pings inserted.",
    "data": {
      "syncedCount": 2,
      "totalSubmitted": 2
    }
  }
  ```
3. Success aane par local queue clear kar dein.

---

## 6. Add Customer Flow: Mobile Input -> OTP Verify -> Form Unlock

> **Requirement Rule:**  
> Customer add karte waqt pehle **sirf Mobile Number ka input enable rahega**, baaki saare fields (Name, Address, Type, Aadhaar, GST) **disabled/locked** rahenge.  
> Jaise hi 4-digit OTP verify hoga:
> 1. Phone number field **disable/locked** ho jayega.
> 2. Baaki saara customer form **enable/editable** ho jayega!

### 6.1 Step 1: Send OTP to Customer Mobile
Customer ka 10-digit phone number enter karne ke baad "Send OTP" par tap karein:
* **Endpoint:** `POST /api/sales/customer/send-otp`
* **Headers:** `Authorization: Bearer <salesExecutiveToken>`
* **Body:**
  ```json
  {
    "contactNumber": "9876543210"
  }
  ```
* **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "OTP sent successfully to 9876543210"
  }
  ```

---

### 6.2 Step 2: Verify OTP
Customer se 4-digit OTP lekar verify karein:
* **Endpoint:** `POST /api/sales/customer/verify-otp`
* **Headers:** `Authorization: Bearer <salesExecutiveToken>`
* **Body:**
  ```json
  {
    "contactNumber": "9876543210",
    "otp": "1234"
  }
  ```
* **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "OTP verified successfully. You may now complete customer onboarding."
  }
  ```

---

### 6.3 Step 3: Submit Customer Details
OTP verify hone ke baad form unlock ho jata hai. Executive sabhi details bharkar create karega:
* **Endpoint:** `POST /api/sales/customer/create`
* **Headers:** `Authorization: Bearer <salesExecutiveToken>`
* **Body:**
  ```json
  {
    "firstName": "Ramesh",
    "lastName": "Sharma",
    "contactNumber": "9876543210",
    "customerType": "Retailer",
    "address": "Shop 12, Gandhibagh, Nagpur",
    "city": "Nagpur",
    "pincode": "440002",
    "aadhaarNumber": "123456789012",
    "gstNumber": "27AAAAA0000A1Z5",
    "mpin": "1234",
    "userId": "ramesh_retailer"
  }
  ```
* **Success Response (`201 Created`):**
  ```json
  {
    "success": true,
    "message": "Customer registered successfully.",
    "data": {
      "customerId": "6714beef0011223344558899",
      "firstName": "Ramesh",
      "lastName": "Sharma",
      "contactNumber": "9876543210",
      "kycStatus": "pending"
    }
  }
  ```

---

## 7. App-Wide Filters (Customers, Orders, Payments, Date Ranges)

Mobile app ke screens par filter bar banane ke liye niche diye gaye query params pass karein:

### 7.1 Date Timeframe Filters (Dashboard, Orders, Payments)
* `timeframe`: `all` | `today` | `this_week` | `this_month` | `this_year` | `custom`
* Agar `timeframe=custom`: pass `startDate=YYYY-MM-DD` and `endDate=YYYY-MM-DD`.

### 7.2 Customer Screen Filter Chips
Endpoint: `GET /api/sales/dashboard/customers`
* `?filter=all` $\rightarrow$ All customers
* `?filter=pending` $\rightarrow$ KYC Pending
* `?filter=approved` $\rightarrow$ KYC Approved
* `?filter=rejected` $\rightarrow$ KYC Rejected
* `?filter=addedByYou` $\rightarrow$ Onboarded by this executive

### 7.3 Orders Screen Filters
Endpoint: `GET /api/sales/orders`
* `?status=all`
* `?status=pending`
* `?status=approved`
* `?status=rejected`
* `?timeframe=today` | `this_week` | `this_month`

### 7.4 Payments Screen Filters
Endpoint: `GET /api/sales/payments`
* `?status=all` | `pending` | `approved` | `rejected`
* `?paymentMode=all` | `Cash` | `UPI` | `Cheque`
* `?timeframe=today` | `this_week` | `this_month`

---

## 8. Expo Configuration & Native Permissions (`app.json`)

`app.json` me background location aur persistent foreground notification enable karne ke liye ye add karein:

```json
{
  "expo": {
    "name": "MORE Sales App",
    "slug": "more-sales-app",
    "ios": {
      "infoPlist": {
        "UIBackgroundModes": ["location", "fetch"],
        "NSLocationWhenInUseUsageDescription": "This app requires access to your location for field punch-in and live shift tracking.",
        "NSLocationAlwaysAndWhenInUseUsageDescription": "This app requires continuous background location access while your sales shift is active."
      }
    },
    "android": {
      "permissions": [
        "ACCESS_FINE_LOCATION",
        "ACCESS_COARSE_LOCATION",
        "ACCESS_BACKGROUND_LOCATION",
        "FOREGROUND_SERVICE",
        "FOREGROUND_SERVICE_LOCATION"
      ]
    },
    "plugins": [
      [
        "expo-location",
        {
          "locationAlwaysAndWhenInUsePermission": "Allow MORE Sales App to use your location for active shift tracking."
        }
      ]
    ]
  }
}
```

---

## 9. Copy-Paste Ready Service Files for Expo App

### 9.1 Background Location Task (`services/trackingService.js`)

```javascript
// services/trackingService.js
import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import * as Battery from 'expo-battery';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

export const LOCATION_TASK_NAME = 'SALES_EXECUTIVE_BACKGROUND_LOCATION';
const OFFLINE_PINGS_KEY = '@sales_offline_pings';
const BASE_URL = 'https://mechanical-project-be-p5yk.onrender.com';

// 1. Define Background Task
TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
  if (error) {
    console.error('Location task error:', error);
    return;
  }

  if (data) {
    const { locations } = data;
    const latest = locations[0];
    if (!latest) return;

    // Discard inaccurate warmup GPS fixes (>35 meters accuracy)
    if (latest.coords.accuracy > 35) return;

    let batteryLevel = 100;
    try {
      const b = await Battery.getBatteryLevelAsync();
      if (b >= 0) batteryLevel = Math.round(b * 100);
    } catch (e) {}

    const pingPayload = {
      lat: latest.coords.latitude,
      lng: latest.coords.longitude,
      speed: Math.max(0, Math.round((latest.coords.speed || 0) * 3.6)), // km/h
      accuracy: latest.coords.accuracy,
      battery: batteryLevel,
      timestamp: new Date(latest.timestamp).toISOString(),
    };

    try {
      const token = await AsyncStorage.getItem('userToken');
      if (!token) return;

      await axios.post(`${BASE_URL}/api/sales/tracking/ping`, pingPayload, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 8000,
      });
    } catch (err) {
      // Buffer offline if no network
      await bufferPingLocally(pingPayload);
    }
  }
});

// Buffer offline pings locally
async function bufferPingLocally(ping) {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_PINGS_KEY);
    const queue = raw ? JSON.parse(raw) : [];
    queue.push(ping);
    if (queue.length > 300) queue.shift();
    await AsyncStorage.setItem(OFFLINE_PINGS_KEY, JSON.stringify(queue));
  } catch (e) {}
}

// Flush offline pings when internet restores
export async function flushOfflinePings() {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_PINGS_KEY);
    if (!raw) return;
    const queue = JSON.parse(raw);
    if (!queue || queue.length === 0) return;

    const token = await AsyncStorage.getItem('userToken');
    if (!token) return;

    const res = await axios.post(
      `${BASE_URL}/api/sales/tracking/batch-sync`,
      { pings: queue },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (res.data.success) {
      await AsyncStorage.removeItem(OFFLINE_PINGS_KEY);
      console.log(`Synced ${res.data.data.syncedCount} offline pings successfully.`);
    }
  } catch (err) {
    console.warn('Batch sync offline flush error:', err.message);
  }
}

// Start continuous background tracking
export async function startTracking() {
  const { status: fg } = await Location.requestForegroundPermissionsAsync();
  if (fg !== 'granted') return false;

  const { status: bg } = await Location.requestBackgroundPermissionsAsync();
  if (bg !== 'granted') return false;

  const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
  if (!hasStarted) {
    await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 30000, // Every 30 seconds
      distanceInterval: 30, // Or every 30 meters
      deferredUpdatesInterval: 30000,
      foregroundService: {
        notificationTitle: 'MORE Sales Field Tracking Active',
        notificationBody: 'Recording location for shift attendance and distance metrics.',
        notificationColor: '#16A34A',
      },
    });
  }
  return true;
}

// Stop background tracking
export async function stopTracking() {
  const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
  if (hasStarted) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
  }
}
```

---

### 9.2 Foreground Socket Client (`services/socketService.js`)

```javascript
// services/socketService.js
import { io } from 'socket.io-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';

const SOCKET_URL = 'https://mechanical-project-be-p5yk.onrender.com';
let socket = null;

export const initSocket = async (onAutoCheckout, onNotification) => {
  if (socket && socket.connected) return socket;

  const token = await AsyncStorage.getItem('userToken');
  const executiveId = await AsyncStorage.getItem('executiveId');

  socket = io(SOCKET_URL, {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 3000,
  });

  socket.on('connect', () => {
    console.log('[Socket] Connected with ID:', socket.id);
    if (executiveId) {
      socket.emit('registerUser', executiveId);
    }
  });

  // Listen for shift auto-checkout (11:59 PM cron or admin trigger)
  socket.on('admin:auto_checkout', (data) => {
    console.log('[Socket] Shift auto-checked out:', data);
    if (typeof onAutoCheckout === 'function') {
      onAutoCheckout(data);
    }
  });

  // Listen for admin alerts / order approvals
  socket.on('newNotification', (data) => {
    console.log('[Socket] New notification received:', data);
    if (typeof onNotification === 'function') {
      onNotification(data);
    }
  });

  // AppState listener: reconnect when coming to foreground
  AppState.addEventListener('change', (nextState) => {
    if (nextState === 'active' && socket && !socket.connected) {
      socket.connect();
    }
  });

  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
```

---

### 9.3 Add Customer with OTP Screen (`screens/AddCustomerScreen.jsx`)

```jsx
// screens/AddCustomerScreen.jsx
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BASE_URL = 'https://mechanical-project-be-p5yk.onrender.com';

export default function AddCustomerScreen({ navigation }) {
  // Mobile & OTP States
  const [contactNumber, setContactNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [isOtpVerified, setIsOtpVerified] = useState(false);
  const [loading, setLoading] = useState(false);

  // Customer Form States (Unlocked only after OTP verification)
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [customerType, setCustomerType] = useState('Retailer');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [mpin, setMpin] = useState('1234');
  const [userId, setUserId] = useState('');

  // 1. Send OTP to Customer Mobile
  const handleSendOtp = async () => {
    if (contactNumber.trim().length !== 10) {
      Alert.alert('Validation Error', 'Please enter a valid 10-digit mobile number.');
      return;
    }

    try {
      setLoading(true);
      const token = await AsyncStorage.getItem('userToken');
      const res = await axios.post(
        `${BASE_URL}/api/sales/customer/send-otp`,
        { contactNumber: contactNumber.trim() },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.success) {
        setIsOtpSent(true);
        Alert.alert('OTP Sent', `4-digit OTP sent to ${contactNumber}.`);
      }
    } catch (err) {
      Alert.alert('Failed to send OTP', err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  // 2. Verify OTP and Unlock Form
  const handleVerifyOtp = async () => {
    if (otp.trim().length !== 4) {
      Alert.alert('Validation Error', 'Please enter the 4-digit OTP.');
      return;
    }

    try {
      setLoading(true);
      const token = await AsyncStorage.getItem('userToken');
      const res = await axios.post(
        `${BASE_URL}/api/sales/customer/verify-otp`,
        { contactNumber: contactNumber.trim(), otp: otp.trim() },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.success) {
        setIsOtpVerified(true);
        Alert.alert('Verified! 🎉', 'Mobile number verified. You can now fill customer details.');
      }
    } catch (err) {
      Alert.alert('Verification Failed', err.response?.data?.message || 'Invalid OTP.');
    } finally {
      setLoading(false);
    }
  };

  // 3. Submit Customer Details
  const handleSubmitCustomer = async () => {
    if (!firstName || !lastName || !address || !pincode) {
      Alert.alert('Required Fields', 'Please fill First Name, Last Name, Address, and Pincode.');
      return;
    }

    try {
      setLoading(true);
      const token = await AsyncStorage.getItem('userToken');
      const payload = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        contactNumber: contactNumber.trim(),
        customerType,
        address: address.trim(),
        city: city.trim() || 'Nagpur',
        pincode: pincode.trim(),
        aadhaarNumber: aadhaarNumber.trim(),
        gstNumber: gstNumber.trim(),
        mpin: mpin.trim() || '1234',
        userId: userId.trim() || `${firstName.toLowerCase()}_${contactNumber.slice(-4)}`,
      };

      const res = await axios.post(`${BASE_URL}/api/sales/customer/create`, payload, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.data.success) {
        Alert.alert('Success', 'Customer registered successfully!', [
          { text: 'OK', onPress: () => navigation?.goBack?.() },
        ]);
      }
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to register customer.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={styles.heading}>Add New Customer</Text>

      {/* ─── SECTION 1: MOBILE & OTP VERIFICATION ─── */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>1. Mobile Verification (Required)</Text>

        <Text style={styles.label}>Customer Mobile Number *</Text>
        <TextInput
          style={[styles.input, isOtpVerified && styles.disabledInput]}
          placeholder="10-digit mobile number"
          keyboardType="numeric"
          maxLength={10}
          value={contactNumber}
          onChangeText={setContactNumber}
          editable={!isOtpVerified} // Locked once verified!
        />

        {!isOtpVerified && !isOtpSent && (
          <TouchableOpacity
            style={styles.btnPrimary}
            onPress={handleSendOtp}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Send OTP</Text>}
          </TouchableOpacity>
        )}

        {isOtpSent && !isOtpVerified && (
          <View style={{ marginTop: 12 }}>
            <Text style={styles.label}>Enter 4-Digit OTP</Text>
            <TextInput
              style={styles.input}
              placeholder="4-digit OTP"
              keyboardType="numeric"
              maxLength={4}
              value={otp}
              onChangeText={setOtp}
            />
            <TouchableOpacity
              style={[styles.btnPrimary, { backgroundColor: '#16A34A', marginTop: 8 }]}
              onPress={handleVerifyOtp}
              disabled={loading}
            >
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Verify & Unlock Form</Text>}
            </TouchableOpacity>
          </View>
        )}

        {isOtpVerified && (
          <View style={styles.verifiedBadge}>
            <Text style={styles.verifiedText}>✅ Mobile Verified ({contactNumber})</Text>
          </View>
        )}
      </View>

      {/* ─── SECTION 2: CUSTOMER DETAILS (UNLOCKED ONLY AFTER OTP) ─── */}
      <View style={[styles.card, !isOtpVerified && styles.lockedCard]}>
        <Text style={styles.sectionTitle}>
          2. Customer Details {isOtpVerified ? '🔓' : '🔒 (Verify OTP first)'}
        </Text>

        <Text style={styles.label}>First Name *</Text>
        <TextInput
          style={[styles.input, !isOtpVerified && styles.disabledInput]}
          placeholder="First Name"
          value={firstName}
          onChangeText={setFirstName}
          editable={isOtpVerified}
        />

        <Text style={styles.label}>Last Name *</Text>
        <TextInput
          style={[styles.input, !isOtpVerified && styles.disabledInput]}
          placeholder="Last Name"
          value={lastName}
          onChangeText={setLastName}
          editable={isOtpVerified}
        />

        <Text style={styles.label}>Customer Type</Text>
        <View style={styles.typeRow}>
          {['Retailer', 'Wholesaler'].map((type) => (
            <TouchableOpacity
              key={type}
              style={[styles.typeChip, customerType === type && styles.typeChipActive]}
              onPress={() => isOtpVerified && setCustomerType(type)}
              disabled={!isOtpVerified}
            >
              <Text style={[styles.typeText, customerType === type && styles.typeTextActive]}>
                {type}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Shop / Business Address *</Text>
        <TextInput
          style={[styles.input, !isOtpVerified && styles.disabledInput]}
          placeholder="Full Address"
          value={address}
          onChangeText={setAddress}
          editable={isOtpVerified}
        />

        <Text style={styles.label}>Pincode *</Text>
        <TextInput
          style={[styles.input, !isOtpVerified && styles.disabledInput]}
          placeholder="6-digit pincode"
          keyboardType="numeric"
          maxLength={6}
          value={pincode}
          onChangeText={setPincode}
          editable={isOtpVerified}
        />

        <Text style={styles.label}>Aadhaar Number (12 Digits)</Text>
        <TextInput
          style={[styles.input, !isOtpVerified && styles.disabledInput]}
          placeholder="12-digit Aadhaar"
          keyboardType="numeric"
          maxLength={12}
          value={aadhaarNumber}
          onChangeText={setAadhaarNumber}
          editable={isOtpVerified}
        />

        <Text style={styles.label}>GST Number (Optional)</Text>
        <TextInput
          style={[styles.input, !isOtpVerified && styles.disabledInput]}
          placeholder="GSTIN"
          autoCapitalize="characters"
          value={gstNumber}
          onChangeText={setGstNumber}
          editable={isOtpVerified}
        />

        {isOtpVerified && (
          <TouchableOpacity
            style={[styles.btnPrimary, { backgroundColor: '#2563EB', marginTop: 16 }]}
            onPress={handleSubmitCustomer}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Register Customer</Text>}
          </TouchableOpacity>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', padding: 16 },
  heading: { fontSize: 20, fontWeight: 'bold', color: '#0F172A', marginBottom: 16 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  lockedCard: { opacity: 0.55 },
  sectionTitle: { fontSize: 15, fontWeight: 'bold', color: '#1E293B', marginBottom: 12 },
  label: { fontSize: 13, color: '#475569', marginBottom: 4, marginTop: 8 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: '#0F172A', backgroundColor: '#FFFFFF' },
  disabledInput: { backgroundColor: '#F1F5F9', color: '#64748B' },
  btnPrimary: { backgroundColor: '#2563EB', paddingVertical: 12, borderRadius: 8, alignItems: 'center', marginTop: 10 },
  btnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 14 },
  verifiedBadge: { marginTop: 10, padding: 8, backgroundColor: '#DCFCE7', borderRadius: 8, alignItems: 'center' },
  verifiedText: { color: '#166534', fontWeight: 'bold', fontSize: 13 },
  typeRow: { flexDirection: 'row', gap: 10, marginTop: 4, marginBottom: 8 },
  typeChip: { flex: 1, paddingVertical: 10, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, alignItems: 'center' },
  typeChipActive: { backgroundColor: '#EFF6FF', borderColor: '#2563EB' },
  typeText: { fontSize: 13, color: '#475569' },
  typeTextActive: { color: '#2563EB', fontWeight: 'bold' },
});
```

---

## 10. Summary & Developer Checklist

| Step | Feature | Implementation Method |
| :--- | :--- | :--- |
| 1 | **Shift Status Check** | `GET /api/sales/attendance/today-status` on app launch |
| 2 | **Punch In** | `POST /api/sales/attendance/punch-in` + start `Location.startLocationUpdatesAsync` |
| 3 | **Live GPS Pings** | `POST /api/sales/tracking/ping` inside `expo-task-manager` background task |
| 4 | **No-Network Queue** | Save pings to `AsyncStorage`, then flush via `POST /api/sales/tracking/batch-sync` |
| 5 | **Punch Out** | `POST /api/sales/attendance/punch-out` + stop background task |
| 6 | **Customer Mobile OTP** | `POST /api/sales/customer/send-otp` $\rightarrow$ `verify-otp` $\rightarrow$ Unlock Form $\rightarrow$ `create` |
| 7 | **Foreground Sockets** | Connect `socket.io` for `newNotification` and `admin:auto_checkout` |
