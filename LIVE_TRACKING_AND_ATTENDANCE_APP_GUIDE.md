# Sales Mobile App - Live Tracking, Attendance & Sockets Implementation Guide

> **Focus:** Strictly **Punch-In**, **Punch-Out**, **Live GPS Tracking**, **Socket.IO Events**, and **Edge Cases** for React Native (Expo) Sales App.  
> **Backend Base URL:** `https://mechanical-project-be-p5yk.onrender.com` (Live Prod) / `http://localhost:8000` (Local Dev)  
> **Auth Header Required:** `Authorization: Bearer <salesExecutiveToken>`

---

## 📌 1. Architecture: Socket vs REST (Kaha Socket Aur Kaha REST?)

```
+-----------------------------------------------------------------------------------+
|                                 MOBILE APP (EXPO)                                 |
|                                                                                   |
|  [Foreground (App Open)]                      [Background (Screen Locked/Pocket)] |
|        |                                                     |                    |
|        v                                                     v                    |
|  Socket.IO Client                             expo-task-manager (Location Task)   |
|  - Connects to backend                        - Runs every 30s / 30 meters        |
|  - socket.emit("registerUser", execId)        - Calls HTTP POST /tracking/ping    |
|  - Listens: "admin:auto_checkout"             - Buffers offline if no network     |
+-----------------------------------------------------------------------------------+
                                       |
                   HTTP POST /api/sales/tracking/ping
                                       |
                                       v
+-----------------------------------------------------------------------------------+
|                                BACKEND SERVER                                     |
|  1. Receives HTTP Ping & saves to MongoDB (salesLocationPingModel)                |
|  2. Updates SalesAttendance lastLocation coordinates                              |
|  3. Instantly emits WebSocket event: admin:live_tracking_update                   |
+-----------------------------------------------------------------------------------+
                                       |
                         WebSocket: admin:live_tracking_update
                                       |
                                       v
+-----------------------------------------------------------------------------------+
|                               ADMIN PANEL (WEB)                                   |
|  Google Maps pin moves live & real-time telemetry updates (speed, battery, time) |
+-----------------------------------------------------------------------------------+
```

### ❓ Kyu Location Pings REST API se bhejte hain Socket se nahi?
* **Android aur iOS Rules:** Jab phone lock ho jata hai ya app minimize hoti hai, OS battery optimization WebSockets ko **disconnect/kill** kar deta hai.
* `expo-task-manager` aur Android Foreground Service sirf **HTTP REST calls** ko background me bina rukawat chalne dete hain.
* Mobile app background me **REST API** call karegi, aur **Backend WebSocket broadcast karke Admin Google Map par pin move karwa dega.**
* Mobile app me Socket.IO sirf **Foreground** me use hoga (e.g. shift auto-checkout alerts).

---

## 📋 2. Attendance & Live Tracking APIs

### 2.1 Check Today's Shift Status
App launch hote hi sabse pehle call karein:
* **Method & URL:** `GET /api/sales/attendance/today-status`
* **Headers:** `Authorization: Bearer <salesExecutiveToken>`
* **Success Response (`200 OK`):**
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
        "isMoving": true
      },
      "lastPingTime": "2026-10-19T12:20:00.000Z"
    }
  }
  ```
* **Status values:**
  * `"active"`: Shift chalu hai $\rightarrow$ "Punch Out" button dikhao aur background tracking on rakho.
  * `"none"`: Aaj punch nahi kiya $\rightarrow$ "Punch In" button dikhao.
  * `"completed"`: Shift punch-out ho chuki hai.

---

### 2.2 Punch In (Start Shift)
Executive jab "Punch In" par tap kare:
* **Method & URL:** `POST /api/sales/attendance/punch-in`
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
* **Action After Success:** Immediately call `Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, ...)`.

---

### 2.3 Punch Out (End Shift)
Executive jab workday khatam karke "Punch Out" tap kare:
* **Method & URL:** `POST /api/sales/attendance/punch-out`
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
* **Action After Success:** Immediately call `Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME)`.

---

### 2.4 Live Location Ping (Background Periodic)
Background location task har 30 seconds me ye endpoint call karta hai:
* **Method & URL:** `POST /api/sales/tracking/ping`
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
    "address": "Central Avenue, Nagpur",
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

### 2.5 Offline Batch Sync (Network Recovery)
No-network area se bahar aane par buffered pings ek sath bhejein:
* **Method & URL:** `POST /api/sales/tracking/batch-sync`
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
        "address": "Railway Station, Nagpur",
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

---

## ⚡ 3. Socket.IO Implementation in Mobile App

### Kaha aur Kaise Lagana Hai:
1. `npm install socket.io-client`
2. Jab App **Foreground** me aaye, socket connect karein:
   ```javascript
   import { io } from 'socket.io-client';

   const socket = io('https://mechanical-project-be-p5yk.onrender.com', {
     transports: ['websocket', 'polling'],
     reconnection: true,
   });

   socket.on('connect', () => {
     console.log('Connected to socket server:', socket.id);
     // Register current executive with their executiveId
     socket.emit('registerUser', executiveId);
   });
   ```
3. **Listen for Shift Auto-Checkout (`admin:auto_checkout`):**
   Agar executive 11:59 PM tak punch-out nahi karta, to backend cron auto-checkout karta hai aur socket emit karta hai:
   ```javascript
   socket.on('admin:auto_checkout', (data) => {
     if (data.executiveId === currentExecutiveId) {
       // 1. Stop background tracking
       stopTracking();
       // 2. Reset UI button to "Punch In"
       setShiftStatus('completed');
       Alert.alert('Shift Closed', 'Your shift was auto-checked out at 11:59 PM.');
     }
   });
   ```

---

## 🛡️ 4. All Cases & Edge Cases Handling

| Scenario / Case | Problem / Trigger | What App Must Do (Client Side) | Backend Behavior |
| :--- | :--- | :--- | :--- |
| **Case 1: Duplicate Punch-In** | User taps Punch-In twice or on 2 devices | Show alert: *"You already have an active shift."* | Returns `400 Bad Request`: `{"message": "You already have an active shift today."}` |
| **Case 2: Punch-Out Without Punch-In** | User taps Punch-Out when no shift is active | Show alert: *"No active shift to punch out."* | Returns `400 Bad Request`: `{"message": "No active shift found to punch out."}` |
| **Case 3: App Killed / Phone Rebooted** | User kills app or restarts phone | On app start, call `GET /attendance/today-status`. If `status === 'active'`, restart `startLocationUpdatesAsync`. | Backend preserves shift state and resumes pings seamlessly. |
| **Case 4: No Network / Tunnel / Basement** | Internet connection drops | `axios.post(/tracking/ping)` fails $\rightarrow$ catch error and save ping into `AsyncStorage`. | When internet restores, send all via `POST /tracking/batch-sync`. |
| **Case 5: Location Permission Denied** | User denies GPS permission | Show dialog: *"Location permission is required for punch-in. Please enable in Settings."* | API requires `lat` & `lng`, returns `400` if missing. |
| **Case 6: Inaccurate GPS Fix (< 35m accuracy)** | Phone GPS warming up, giving 100m+ inaccurate drift | Discard points where `coords.accuracy > 35` to avoid inaccurate jumps on map. | Backend deadband filter ignores movements < 20m. |
| **Case 7: Multiple Shifts in One Day** | User punches out for lunch and punches in again | App allows Punch In again. Session number becomes 2. | Backend creates new attendance record with `sessionNumber: 2`. |
| **Case 8: Midnight Auto-Checkout** | Executive forgets to punch out | Socket receives `admin:auto_checkout` $\rightarrow$ Stop tracking & reset UI to Punch In. | Backend cron at 11:59 PM IST automatically marks active shifts as `auto_checkout`. |

---

## 💻 5. Ready-to-Use Code Files

### 5.1 Background Tracking Task (`services/trackingService.js`)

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

    // Discard inaccurate GPS warmup readings (> 35 meters)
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
      // Offline fallback: save to local queue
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
    if (queue.length > 250) queue.shift();
    await AsyncStorage.setItem(OFFLINE_PINGS_KEY, JSON.stringify(queue));
  } catch (e) {}
}

// Flush offline queue when online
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
      timeInterval: 30000, // 30 seconds
      distanceInterval: 30, // 30 meters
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

### 5.2 Foreground Socket Service (`services/socketService.js`)

```javascript
// services/socketService.js
import { io } from 'socket.io-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';

const SOCKET_URL = 'https://mechanical-project-be-p5yk.onrender.com';
let socket = null;

export const initSocket = async (onAutoCheckout) => {
  if (socket && socket.connected) return socket;

  const executiveId = await AsyncStorage.getItem('executiveId');

  socket = io(SOCKET_URL, {
    transports: ['websocket', 'polling'],
    reconnection: true,
  });

  socket.on('connect', () => {
    console.log('[Socket] Connected ID:', socket.id);
    if (executiveId) {
      socket.emit('registerUser', executiveId);
    }
  });

  // Shift auto-checkout listener (11:59 PM cron or admin trigger)
  socket.on('admin:auto_checkout', (data) => {
    if (typeof onAutoCheckout === 'function') {
      onAutoCheckout(data);
    }
  });

  // Reconnect when app returns to foreground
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

### 5.3 Punch In / Punch Out Card (`components/AttendanceCard.jsx`)

```jsx
// components/AttendanceCard.jsx
import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import * as Location from 'expo-location';
import * as Battery from 'expo-battery';
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { startTracking, stopTracking } from '../services/trackingService';
import { initSocket } from '../services/socketService';

const BASE_URL = 'https://mechanical-project-be-p5yk.onrender.com';

export default function AttendanceCard() {
  const [shiftStatus, setShiftStatus] = useState('loading'); // 'active' | 'none' | 'completed'
  const [shiftData, setShiftData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchTodayStatus();
    // Initialize socket for auto-checkout alert
    initSocket((checkoutData) => {
      stopTracking();
      setShiftStatus('completed');
      Alert.alert('Shift Ended', 'Your shift was automatically checked out.');
    });
  }, []);

  const fetchTodayStatus = async () => {
    try {
      const token = await AsyncStorage.getItem('userToken');
      const res = await axios.get(`${BASE_URL}/api/sales/attendance/today-status`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.data.success) {
        setShiftStatus(res.data.data.status);
        setShiftData(res.data.data);
        if (res.data.data.status === 'active') {
          startTracking(); // Resume tracking if app was closed
        }
      }
    } catch (err) {
      setShiftStatus('none');
    }
  };

  const handlePunchIn = async () => {
    try {
      setLoading(true);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('GPS Required', 'Please enable location to punch in.');
        return;
      }

      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const batteryLevel = Math.round((await Battery.getBatteryLevelAsync()) * 100);

      const token = await AsyncStorage.getItem('userToken');
      const res = await axios.post(
        `${BASE_URL}/api/sales/attendance/punch-in`,
        {
          lat: loc.coords.latitude,
          lng: loc.coords.longitude,
          battery: batteryLevel,
          accuracy: loc.coords.accuracy,
          address: 'Nagpur, Maharashtra',
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.success) {
        setShiftStatus('active');
        await startTracking();
        Alert.alert('Success', 'Punched in successfully! Have a great shift.');
      }
    } catch (err) {
      Alert.alert('Punch In Failed', err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const handlePunchOut = async () => {
    try {
      setLoading(true);
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const batteryLevel = Math.round((await Battery.getBatteryLevelAsync()) * 100);

      const token = await AsyncStorage.getItem('userToken');
      const res = await axios.post(
        `${BASE_URL}/api/sales/attendance/punch-out`,
        {
          lat: loc.coords.latitude,
          lng: loc.coords.longitude,
          battery: batteryLevel,
          accuracy: loc.coords.accuracy,
          address: 'Nagpur, Maharashtra',
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.success) {
        await stopTracking();
        setShiftStatus('completed');
        Alert.alert('Punched Out', `Shift completed! Travel: ${res.data.data.totalTravelMinutes} minutes.`);
      }
    } catch (err) {
      Alert.alert('Punch Out Failed', err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  if (shiftStatus === 'loading') {
    return <ActivityIndicator size="small" color="#2563EB" />;
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Shift Attendance</Text>

      {shiftStatus === 'active' ? (
        <View>
          <View style={styles.activeBanner}>
            <Text style={styles.activeText}>🟢 SHIFT ACTIVE (Tracking Live)</Text>
          </View>
          <TouchableOpacity style={styles.btnPunchOut} onPress={handlePunchOut} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>PUNCH OUT</Text>}
          </TouchableOpacity>
        </View>
      ) : (
        <View>
          <Text style={styles.subtext}>
            {shiftStatus === 'completed' ? 'You have completed today’s shift.' : 'You have not punched in today.'}
          </Text>
          <TouchableOpacity style={styles.btnPunchIn} onPress={handlePunchIn} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>PUNCH IN</Text>}
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', marginVertical: 8 },
  title: { fontSize: 16, fontWeight: 'bold', color: '#0F172A', marginBottom: 8 },
  subtext: { fontSize: 13, color: '#64748B', marginBottom: 12 },
  activeBanner: { backgroundColor: '#DCFCE7', padding: 10, borderRadius: 8, marginBottom: 12, alignItems: 'center' },
  activeText: { color: '#166534', fontWeight: 'bold', fontSize: 13 },
  btnPunchIn: { backgroundColor: '#16A34A', paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  btnPunchOut: { backgroundColor: '#DC2626', paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 14 },
});
```
