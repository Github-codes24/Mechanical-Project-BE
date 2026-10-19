# Sales Executive Live Tracking & Attendance: Complete API Documentation & Frontend Implementation Guide

This guide contains the full **API Reference**, **React Native Expo Mobile Implementation**, **Admin Web Panel Live Map Implementation**, and **Socket.IO Event Specifications** for the Attendance and Live Tracking Engine.

---

## 📌 1. API Endpoints Overview

| # | Endpoint | Method | Role | Description |
|---|---|---|---|---|
| **1** | `/api/sales/attendance/punch-in` | `POST` | Sales Executive | Punch in to start shift. Captures GPS, battery, address, optional selfie. |
| **2** | `/api/sales/attendance/punch-out` | `POST` | Sales Executive | Punch out to end shift. Captures final GPS, battery, and marks shift completed. |
| **3** | `/api/sales/attendance/today-status` | `GET` | Sales Executive | Fetches today's shift status (`active`, `completed`, or `none`) and elapsed minutes. |
| **4** | `/api/sales/tracking/ping` | `POST` | Sales Executive | Real-time GPS location ping sent by mobile app in foreground/background. |
| **5** | `/api/sales/tracking/batch-sync` | `POST` | Sales Executive | Batch syncs offline buffered location pings collected during poor network. |
| **6** | `/api/admin/salesExecutive/tracking/live` | `GET` | Admin | Fetches live status of all active executives, today's shift stats, battery, speed, and GPS coordinates. |

---

## 🔐 2. Detailed REST API Reference

### 2.1 Punch In (Start Shift)
- **Endpoint**: `POST /api/sales/attendance/punch-in`
- **Headers**:
  ```http
  Authorization: Bearer <salesExecutiveToken>
  Content-Type: application/json
  ```
- **Request Body**:
  ```json
  {
    "lat": 21.1458,
    "lng": 79.0882,
    "address": "Sitabuldi, Nagpur",
    "battery": 92,
    "accuracy": 12.5,
    "selfieUrl": "https://res.cloudinary.com/.../selfie.jpg"
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "message": "Punched in successfully. Have a safe and productive shift!",
    "data": {
      "attendanceId": "6714beef0011223344556677",
      "status": "active",
      "checkInTime": "2026-10-19T09:15:00.000Z",
      "sessionNumber": 1,
      "date": "2026-10-19",
      "checkInLocation": {
        "lat": 21.1458,
        "lng": 79.0882,
        "address": "Sitabuldi, Nagpur"
      }
    }
  }
  ```
- **Error Response (`400 Bad Request`)**:
  ```json
  {
    "success": false,
    "message": "You already have an active shift today."
  }
  ```

---

### 2.2 Punch Out (End Shift)
- **Endpoint**: `POST /api/sales/attendance/punch-out`
- **Headers**:
  ```http
  Authorization: Bearer <salesExecutiveToken>
  Content-Type: application/json
  ```
- **Request Body**:
  ```json
  {
    "lat": 21.1490,
    "lng": 79.0820,
    "address": "Gandhibagh, Nagpur",
    "battery": 46,
    "accuracy": 15.0
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "message": "Punched out successfully. Great job today!",
    "data": {
      "attendanceId": "6714beef0011223344556677",
      "status": "completed",
      "checkInTime": "2026-10-19T09:15:00.000Z",
      "checkOutTime": "2026-10-19T18:45:00.000Z",
      "totalTravelMinutes": 570,
      "date": "2026-10-19"
    }
  }
  ```
- **Error Response (`400 Bad Request`)**:
  ```json
  {
    "success": false,
    "message": "No active shift found to punch out."
  }
  ```

---

### 2.3 Today's Shift Status
- **Endpoint**: `GET /api/sales/attendance/today-status`
- **Headers**:
  ```http
  Authorization: Bearer <salesExecutiveToken>
  ```
- **Success Response (`200 OK`) - Active Shift**:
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

---

### 2.4 Live Real-Time Location Ping
- **Endpoint**: `POST /api/sales/tracking/ping`
- **Headers**:
  ```http
  Authorization: Bearer <salesExecutiveToken>
  Content-Type: application/json
  ```
- **Request Body**:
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
- **Success Response (`200 OK`)**:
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

### 2.5 Offline Batch Sync Location Pings
- **Endpoint**: `POST /api/sales/tracking/batch-sync`
- **Headers**:
  ```http
  Authorization: Bearer <salesExecutiveToken>
  Content-Type: application/json
  ```
- **Request Body**:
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
- **Success Response (`200 OK`)**:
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

### 2.6 Admin Live Active Fleet Map
- **Endpoint**: `GET /api/admin/salesExecutive/tracking/live`
- **Headers**:
  ```http
  Authorization: Bearer <adminToken>
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "message": "Live sales fleet tracking fetched successfully.",
    "data": {
      "date": "2026-10-19",
      "summary": {
        "totalExecutives": 15,
        "onlineCount": 11,
        "offlineCount": 4,
        "onShiftCount": 12,
        "completedCount": 2,
        "notStartedCount": 1
      },
      "executives": [
        {
          "executiveId": "6701a1b2c3d4e5f6a7b8c9d0",
          "name": "Rahul Sharma",
          "phone": "9876543210",
          "email": "rahul.sharma@example.com",
          "avatar": "https://res.cloudinary.com/.../rahul.jpg",
          "hasShiftToday": true,
          "shiftStatus": "active",
          "isOnline": true,
          "isMoving": true,
          "speed": 24.5,
          "battery": 82,
          "lastPingTime": "2026-10-19T12:35:10.000Z",
          "checkInTime": "2026-10-19T09:15:00.000Z",
          "checkOutTime": null,
          "location": {
            "lat": 21.1472,
            "lng": 79.0845,
            "address": "Near Central Avenue, Nagpur"
          }
        }
      ]
    }
  }
  ```

---

## ⚡ 3. Real-time Socket.IO Events

### 3.1 Admin Room Connection
Admin connects to Socket.IO and joins the `'admins'` room:
```javascript
const socket = io('https://your-api-domain.com');
socket.emit('registerAdmin', adminId); // Automatically joins 'admins' room
```

### 3.2 Real-time Live Tracking Update
- **Event Name**: `admin:live_tracking_update`
- **Payload**:
  ```json
  {
    "executiveId": "6701a1b2c3d4e5f6a7b8c9d0",
    "executiveName": "Rahul Sharma",
    "attendanceId": "6714beef0011223344556677",
    "location": {
      "lat": 21.1472,
      "lng": 79.0845,
      "address": "Near Central Avenue, Nagpur"
    },
    "speed": 24.5,
    "battery": 82,
    "isMoving": true,
    "timestamp": "2026-10-19T12:35:10.000Z"
  }
  ```

### 3.3 Real-time Attendance Status Update
- **Event Name**: `admin:attendance_update`
- **Payload**:
  ```json
  {
    "executiveId": "6701a1b2c3d4e5f6a7b8c9d0",
    "executiveName": "Rahul Sharma",
    "attendanceId": "6714beef0011223344556677",
    "status": "active", // or "completed" or "auto_checkout"
    "checkInTime": "2026-10-19T09:15:00.000Z",
    "checkOutTime": null,
    "battery": 92,
    "location": { "lat": 21.1458, "lng": 79.0882, "address": "Sitabuldi, Nagpur" },
    "date": "2026-10-19"
  }
  ```

---

## 📱 4. Sales Executive App (React Native Expo Implementation)

### 4.1 Required Expo Packages
```bash
npx expo install expo-location expo-task-manager expo-battery
```

---

### 4.2 Background Tracking Task (`tasks/backgroundLocationTask.js`)

```javascript
// tasks/backgroundLocationTask.js
import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

export const LOCATION_BACKGROUND_TASK = 'SALES_EXECUTIVE_LOCATION_TASK';

// Define the headless background task
TaskManager.defineTask(LOCATION_BACKGROUND_TASK, async ({ data, error }) => {
  if (error) {
    console.error('[BG Location Task Error]:', error);
    return;
  }

  if (data) {
    const { locations } = data;
    const latest = locations[0];
    if (!latest) return;

    // Filter low accuracy pings (warmup noise)
    if (latest.coords.accuracy > 40) return;

    const payload = {
      lat: latest.coords.latitude,
      lng: latest.coords.longitude,
      speed: Math.max(0, (latest.coords.speed || 0) * 3.6), // Convert m/s to km/h
      accuracy: latest.coords.accuracy,
      timestamp: latest.timestamp,
    };

    try {
      const token = await AsyncStorage.getItem('userToken');
      if (!token) return;

      await axios.post('https://your-api-domain.com/api/sales/tracking/ping', payload, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 8000,
      });
    } catch (err) {
      // Offline fallback: save to AsyncStorage queue
      await bufferPingLocally(payload);
    }
  }
});

// Helper to buffer offline pings
async function bufferPingLocally(ping) {
  try {
    const raw = await AsyncStorage.getItem('OFFLINE_PINGS_QUEUE');
    const queue = raw ? JSON.parse(raw) : [];
    queue.push(ping);
    // Keep max 200 pings to prevent storage overflow
    if (queue.length > 200) queue.shift();
    await AsyncStorage.setItem('OFFLINE_PINGS_QUEUE', JSON.stringify(queue));
  } catch (e) {}
}

// Function to sync buffered offline pings when internet resumes
export async function syncOfflinePings() {
  try {
    const raw = await AsyncStorage.getItem('OFFLINE_PINGS_QUEUE');
    if (!raw) return;
    const queue = JSON.parse(raw);
    if (!queue || queue.length === 0) return;

    const token = await AsyncStorage.getItem('userToken');
    if (!token) return;

    const res = await axios.post(
      'https://your-api-domain.com/api/sales/tracking/batch-sync',
      { pings: queue },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (res.data.success) {
      await AsyncStorage.removeItem('OFFLINE_PINGS_QUEUE');
      console.log(`Synced ${res.data.data.syncedCount} offline pings successfully.`);
    }
  } catch (e) {
    console.error('Offline sync failed:', e.message);
  }
}
```

---

### 4.3 Attendance Card Component (`components/AttendanceCard.jsx`)

```jsx
// components/AttendanceCard.jsx
import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import * as Location from 'expo-location';
import * as Battery from 'expo-battery';
import { Ionicons } from '@expo/vector-icons';
import api from '../services/api';
import { LOCATION_BACKGROUND_TASK, syncOfflinePings } from '../tasks/backgroundLocationTask';

export default function AttendanceCard() {
  const [shiftStatus, setShiftStatus] = useState('loading'); // 'active' | 'completed' | 'none'
  const [shiftData, setShiftData] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    fetchTodayStatus();
  }, []);

  const fetchTodayStatus = async () => {
    try {
      const res = await api.get('/api/sales/attendance/today-status');
      if (res.data.success) {
        setShiftStatus(res.data.data.status);
        setShiftData(res.data.data);

        // If shift is active, ensure background tracking is running
        if (res.data.data.status === 'active') {
          startBackgroundLocationTracking();
        }
      }
    } catch (err) {
      setShiftStatus('none');
    }
  };

  const startBackgroundLocationTracking = async () => {
    const { status: fgStatus } = await Location.requestForegroundPermissionsAsync();
    if (fgStatus !== 'granted') return;

    const { status: bgStatus } = await Location.requestBackgroundPermissionsAsync();
    if (bgStatus !== 'granted') return;

    const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_BACKGROUND_TASK);
    if (!hasStarted) {
      await Location.startLocationUpdatesAsync(LOCATION_BACKGROUND_TASK, {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 30000, // 30 sec
        distanceInterval: 30, // 30 meters
        deferredUpdatesInterval: 30000,
        foregroundService: {
          notificationTitle: 'Sales Field Tracking Active',
          notificationBody: 'Recording location for shift attendance and travel metrics.',
          notificationColor: '#2563EB',
        },
      });
    }
  };

  const stopBackgroundLocationTracking = async () => {
    const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_BACKGROUND_TASK);
    if (hasStarted) {
      await Location.stopLocationUpdatesAsync(LOCATION_BACKGROUND_TASK);
    }
  };

  const handlePunchIn = async () => {
    try {
      setIsProcessing(true);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'GPS location permission is required to punch in.');
        return;
      }

      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const batteryLevel = await Battery.getBatteryLevelAsync();
      const batteryPercent = Math.round(batteryLevel * 100);

      // Reverse geocode human address
      const [geo] = await Location.reverseGeocodeAsync({
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
      });
      const address = geo ? `${geo.name || ''}, ${geo.city || ''}, ${geo.region || ''}` : '';

      const res = await api.post('/api/sales/attendance/punch-in', {
        lat: loc.coords.latitude,
        lng: loc.coords.longitude,
        address,
        battery: batteryPercent,
        accuracy: loc.coords.accuracy,
      });

      if (res.data.success) {
        Alert.alert('Success! 🎉', 'Punched in successfully. Have a safe shift!');
        setShiftStatus('active');
        setShiftData(res.data.data);
        await startBackgroundLocationTracking();
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to punch in.';
      Alert.alert('Punch In Failed', msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePunchOut = async () => {
    Alert.alert(
      'Punch Out Confirmation',
      'Are you sure you want to end your shift for today?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Punch Out',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsProcessing(true);
              const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
              const batteryLevel = await Battery.getBatteryLevelAsync();

              const res = await api.post('/api/sales/attendance/punch-out', {
                lat: loc.coords.latitude,
                lng: loc.coords.longitude,
                battery: Math.round(batteryLevel * 100),
              });

              if (res.data.success) {
                Alert.alert('Shift Completed 🎉', `You worked ${res.data.data.totalTravelMinutes} minutes today.`);
                setShiftStatus('completed');
                await stopBackgroundLocationTracking();
                await syncOfflinePings(); // Upload any remaining offline pings
              }
            } catch (err) {
              const msg = err.response?.data?.message || 'Failed to punch out.';
              Alert.alert('Punch Out Failed', msg);
            } finally {
              setIsProcessing(false);
            }
          },
        },
      ]
    );
  };

  if (shiftStatus === 'loading') {
    return (
      <View style={styles.card}>
        <ActivityIndicator size="small" color="#2563EB" />
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Ionicons
            name={shiftStatus === 'active' ? 'radio-button-on' : 'briefcase-outline'}
            size={20}
            color={shiftStatus === 'active' ? '#16A34A' : '#64748B'}
          />
          <Text style={styles.cardTitle}>Today's Attendance</Text>
        </View>
        <View
          style={[
            styles.statusBadge,
            shiftStatus === 'active' && styles.activeBadge,
            shiftStatus === 'completed' && styles.completedBadge,
          ]}
        >
          <Text style={styles.statusText}>
            {shiftStatus === 'active' ? '🟢 ON SHIFT' : shiftStatus === 'completed' ? '✓ COMPLETED' : '⚪ NOT STARTED'}
          </Text>
        </View>
      </View>

      {shiftStatus === 'active' && (
        <View style={styles.shiftInfo}>
          <Text style={styles.shiftDetail}>
            ⏱️ Started at: <Text style={styles.boldText}>{new Date(shiftData.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
          </Text>
          <Text style={styles.shiftDetail}>
            📍 Location: <Text style={styles.boldText}>{shiftData.lastLocation?.address || shiftData.checkInLocation?.address || 'Tracking Active'}</Text>
          </Text>
        </View>
      )}

      {shiftStatus === 'none' && (
        <TouchableOpacity
          style={[styles.btn, styles.punchInBtn]}
          onPress={handlePunchIn}
          disabled={isProcessing}
        >
          {isProcessing ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="log-in-outline" size={20} color="#FFFFFF" />
              <Text style={styles.btnText}>Punch In</Text>
            </>
          )}
        </TouchableOpacity>
      )}

      {shiftStatus === 'active' && (
        <TouchableOpacity
          style={[styles.btn, styles.punchOutBtn]}
          onPress={handlePunchOut}
          disabled={isProcessing}
        >
          {isProcessing ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="log-out-outline" size={20} color="#FFFFFF" />
              <Text style={styles.btnText}>Punch Out</Text>
            </>
          )}
        </TouchableOpacity>
      )}

      {shiftStatus === 'completed' && (
        <TouchableOpacity
          style={[styles.btn, styles.resumeBtn]}
          onPress={handlePunchIn}
          disabled={isProcessing}
        >
          <Ionicons name="refresh-outline" size={18} color="#2563EB" />
          <Text style={styles.resumeBtnText}>Start Session 2 / Resume Shift</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginHorizontal: 16,
    marginTop: 12,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  statusBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  activeBadge: {
    backgroundColor: '#DCFCE7',
  },
  completedBadge: {
    backgroundColor: '#EFF6FF',
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  shiftInfo: {
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  shiftDetail: {
    fontSize: 13,
    color: '#475569',
    marginBottom: 4,
  },
  boldText: {
    fontWeight: '700',
    color: '#0F172A',
  },
  btn: {
    flexDirection: 'row',
    height: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  punchInBtn: {
    backgroundColor: '#16A34A',
  },
  punchOutBtn: {
    backgroundColor: '#DC2626',
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  resumeBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  resumeBtnText: {
    color: '#2563EB',
    fontWeight: '700',
    fontSize: 13,
  },
});
```

---

## 💻 5. Admin Web Panel (React / Google Maps API Implementation)

### 5.1 Environment Configuration
Add the Google Maps API Key in `frontend/.env`:
```env
VITE_API_BASE_URL=https://mechanical-project-be-p5yk.onrender.com/
VITE_GOOGLE_MAPS_API_KEY=YOUR_GOOGLE_MAPS_API_KEY
```

---

### 5.2 Google Maps Live Tracking Component (`LiveTracking.jsx`)
The Admin panel uses the official **Google Maps JavaScript API** to render:
1. Dynamic vector SVG circular initials markers (`LA`, `AF`, `EH`, `CH`, `LO`, `TJ`, `KB`, `TF`, `JC`, `GS`, `RR`, `TD`).
2. Centered on Nagpur (`21.1458, 79.0882`).
3. Smooth panning animations on executive selection (`map.panTo`).
4. Two-way synchronization: clicking a pin highlights the card on the right; clicking a card centers the pin on Google Maps.
5. Search filtering by executive name.
6. Real-time updates via Socket.IO (`admin:live_tracking_update` and `admin:attendance_update`).
7. Clean fallback and API key input modal if `VITE_GOOGLE_MAPS_API_KEY` is not yet configured.

```jsx
// src/pages/modules/salesExecutive/LiveTracking.jsx
// Generates circular SVG initials marker for Google Maps
const createGoogleMarkerIcon = (initials, isSelected) => {
  const size = isSelected ? 40 : 34;
  const stroke = isSelected ? "#22C55E" : "#FFFFFF";
  const strokeWidth = isSelected ? 3 : 2;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - strokeWidth}" fill="#0F172A" stroke="${stroke}" stroke-width="${strokeWidth}" />
      <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" fill="#FFFFFF" font-size="${Math.round(size * 0.38)}px" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif" font-weight="700">${initials}</text>
    </svg>
  `;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new window.google.maps.Size(size, size),
    anchor: new window.google.maps.Point(size / 2, size / 2),
  };
};
```

