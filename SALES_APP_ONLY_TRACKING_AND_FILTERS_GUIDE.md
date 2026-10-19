# Sales Executive Mobile App - Attendance, Live Tracking & Filters Integration Guide

> **Target Audience:** React Native (Expo) Sales Mobile App Developers  
> **Backend Base URL:** `http://localhost:8000` (Dev) / `https://your-production-domain.com` (Prod)  
> **Auth Header Required:** `Authorization: Bearer <salesExecutiveToken>`

---

## 📌 1. Feature Overview & Architecture for Mobile App

This document covers everything needed to integrate:
1. **Attendance (Punch-In / Punch-Out)** with live battery & GPS capture.
2. **Shift Status Check** on app launch (`active`, `completed`, or `none`).
3. **Continuous Background GPS Tracking** using `expo-location` and `expo-task-manager` that works even when phone is locked or app is minimized.
4. **Offline Buffer & Auto-Sync** when travelling through no-network/poor-signal areas.
5. **App-wide Filter Specifications** for Customers, Orders, Payments, and Date Ranges (`today`, `this_week`, `this_month`, `custom`).

---

## 📋 2. Attendance REST APIs

### 2.1 Punch In (Start Shift)
Call this when the executive taps **"Punch In"** on the mobile dashboard.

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
    "address": "Sitabuldi, Nagpur, Maharashtra",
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
        "address": "Sitabuldi, Nagpur, Maharashtra"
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
Call this when the executive taps **"Punch Out"** to end their workday.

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
    "address": "Gandhibagh, Nagpur, Maharashtra",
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

---

### 2.3 Today's Shift Status
Call this on mobile dashboard mount / focus to determine UI state:

- **Endpoint**: `GET /api/sales/attendance/today-status`
- **Headers**:
  ```http
  Authorization: Bearer <salesExecutiveToken>
  ```
- **Success Response (`200 OK`)**:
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

## 📡 3. Live Location Tracking APIs

### 3.1 Live Location Ping (Periodic)
The mobile app emits this endpoint during an active shift:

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

### 3.2 Offline Batch Sync (Reconnection Recovery)
When traveling through basements or remote rural zones without signal, queue pings in local storage. Once online, upload all queued pings at once:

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

## 🔍 4. App-Wide Filter Specifications

### 4.1 Date Range & Timeframe Filters (Dashboard, Orders, Payments, Customers)
Pass query parameters on endpoints:
- `timeframe`: `all` | `today` | `this_week` | `this_month` | `this_year` | `custom`
- When `timeframe=custom`: provide `startDate` and `endDate` (`YYYY-MM-DD`).

**Example Request:**
```http
GET /api/sales/dashboard/customers?timeframe=this_month&filter=approved
```

---

### 4.2 Customer Category Filter Chips
On the **Customers Screen**, display filter chips with dynamic count badges:
- `All (${counts.all})` $\rightarrow$ `?filter=all`
- `Pending (${counts.pending})` $\rightarrow$ `?filter=pending`
- `Approved (${counts.approved})` $\rightarrow$ `?filter=approved`
- `Rejected (${counts.rejected})` $\rightarrow$ `?filter=rejected`
- `Added by You (${counts.addedByYou})` $\rightarrow$ `?filter=addedByYou`

---

### 4.3 Order & Payment Status Filters
On **Orders List** (`GET /api/sales/orders`):
- `?status=all`
- `?status=pending`
- `?status=approved`
- `?status=rejected`

On **Payments List** (`GET /api/sales/payments`):
- `?status=all`
- `?status=pending`
- `?status=approved`
- `?status=rejected`

---

## 🛠️ 5. React Native Expo Drop-in Code

### 5.1 Step 1: Install Required Packages
Run in your Expo project root:
```bash
npx expo install expo-location expo-task-manager expo-battery @react-native-async-storage/async-storage @react-native-community/netinfo
```

---

### 5.2 Step 2: Background Location Task (`services/trackingService.js`)

```javascript
// services/trackingService.js
import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

export const LOCATION_TASK_NAME = 'SALES_EXECUTIVE_BACKGROUND_LOCATION';
const OFFLINE_PINGS_KEY = '@sales_offline_pings';

// 1. Define the Background Task
TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
  if (error) {
    console.error('Location task error:', error);
    return;
  }

  if (data) {
    const { locations } = data;
    const latest = locations[0];
    if (!latest) return;

    // Discard inaccurate warmup GPS fixes
    if (latest.coords.accuracy > 40) return;

    const pingPayload = {
      lat: latest.coords.latitude,
      lng: latest.coords.longitude,
      speed: Math.max(0, (latest.coords.speed || 0) * 3.6), // m/s to km/h
      accuracy: latest.coords.accuracy,
      timestamp: latest.timestamp,
    };

    try {
      const token = await AsyncStorage.getItem('userToken');
      if (!token) return;

      await axios.post('https://your-api-domain.com/api/sales/tracking/ping', pingPayload, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 7000,
      });
    } catch (err) {
      // Offline fallback: save to local queue
      await bufferPingLocally(pingPayload);
    }
  }
});

// 2. Buffer Ping Locally in AsyncStorage
async function bufferPingLocally(ping) {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_PINGS_KEY);
    const queue = raw ? JSON.parse(raw) : [];
    queue.push(ping);
    if (queue.length > 250) queue.shift(); // Bound storage size
    await AsyncStorage.setItem(OFFLINE_PINGS_KEY, JSON.stringify(queue));
  } catch (e) {}
}

// 3. Flush Offline Buffer when connection resumes
export async function flushOfflinePings() {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_PINGS_KEY);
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
      await AsyncStorage.removeItem(OFFLINE_PINGS_KEY);
      console.log(`Synced ${res.data.data.syncedCount} buffered location pings.`);
    }
  } catch (err) {
    console.warn('Batch sync offline flush error:', err.message);
  }
}

// 4. Start Background Tracking
export async function startTracking() {
  const { status: fg } = await Location.requestForegroundPermissionsAsync();
  if (fg !== 'granted') return false;

  const { status: bg } = await Location.requestBackgroundPermissionsAsync();
  if (bg !== 'granted') return false;

  const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
  if (!hasStarted) {
    await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 30000, // 30 sec interval
      distanceInterval: 30, // 30 meters displacement
      deferredUpdatesInterval: 30000,
      foregroundService: {
        notificationTitle: 'Sales Field Tracking Active',
        notificationBody: 'Recording location for shift attendance and travel metrics.',
        notificationColor: '#2563EB',
      },
    });
  }
  return true;
}

// 5. Stop Background Tracking
export async function stopTracking() {
  const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
  if (hasStarted) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
  }
}
```

---

### 5.3 Step 3: Attendance Dashboard Card Component (`components/AttendanceCard.jsx`)

```jsx
// components/AttendanceCard.jsx
import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import * as Location from 'expo-location';
import * as Battery from 'expo-battery';
import { Ionicons } from '@expo/vector-icons';
import api from '../utils/api'; // Your Axios instance with token
import { startTracking, stopTracking, flushOfflinePings } from '../services/trackingService';

export default function AttendanceCard() {
  const [shiftStatus, setShiftStatus] = useState('loading'); // 'active' | 'completed' | 'none'
  const [shiftData, setShiftData] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    checkShiftStatus();
  }, []);

  const checkShiftStatus = async () => {
    try {
      const res = await api.get('/api/sales/attendance/today-status');
      if (res.data.success) {
        setShiftStatus(res.data.data.status);
        setShiftData(res.data.data);

        // Resume tracking if active shift is running
        if (res.data.data.status === 'active') {
          startTracking();
        }
      }
    } catch (err) {
      setShiftStatus('none');
    }
  };

  const handlePunchIn = async () => {
    try {
      setIsProcessing(true);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'GPS location is required to punch in.');
        return;
      }

      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const batteryLevel = await Battery.getBatteryLevelAsync();
      const batteryPercent = Math.round(batteryLevel * 100);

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
        Alert.alert('Punched In! 🎉', 'Have a productive shift.');
        setShiftStatus('active');
        setShiftData(res.data.data);
        await startTracking();
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to punch in.';
      Alert.alert('Error', msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePunchOut = async () => {
    Alert.alert('Confirm Punch Out', 'Are you sure you want to complete your shift today?', [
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
              Alert.alert('Shift Completed 🎉', `Total duration: ${res.data.data.totalTravelMinutes} mins`);
              setShiftStatus('completed');
              await stopTracking();
              await flushOfflinePings();
            }
          } catch (err) {
            const msg = err.response?.data?.message || 'Failed to punch out.';
            Alert.alert('Error', msg);
          } finally {
            setIsProcessing(false);
          }
        },
      },
    ]);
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
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Ionicons
            name={shiftStatus === 'active' ? 'radio-button-on' : 'briefcase-outline'}
            size={18}
            color={shiftStatus === 'active' ? '#16A34A' : '#64748B'}
          />
          <Text style={styles.title}>Daily Attendance</Text>
        </View>
        <View
          style={[
            styles.badge,
            shiftStatus === 'active' && styles.activeBadge,
            shiftStatus === 'completed' && styles.completedBadge,
          ]}
        >
          <Text style={styles.badgeText}>
            {shiftStatus === 'active' ? '🟢 ON SHIFT' : shiftStatus === 'completed' ? '✓ COMPLETED' : '⚪ NOT STARTED'}
          </Text>
        </View>
      </View>

      {shiftStatus === 'active' && (
        <View style={styles.infoBox}>
          <Text style={styles.infoText}>
            ⏱️ Check-in: <Text style={styles.bold}>{new Date(shiftData.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
          </Text>
          <Text style={styles.infoText}>
            📍 Location: <Text style={styles.bold}>{shiftData.lastLocation?.address || shiftData.checkInLocation?.address || 'Tracking Active'}</Text>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  badge: {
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
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  infoBox: {
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  infoText: {
    fontSize: 13,
    color: '#475569',
    marginBottom: 4,
  },
  bold: {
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
