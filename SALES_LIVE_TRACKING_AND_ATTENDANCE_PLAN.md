# Sales Executive Live Tracking & Attendance Engine (Phase 1)
## Foolproof Architecture & Implementation Plan

> **Scope**: Sales Executive Attendance (Punch In / Out), Midnight Auto-Checkout, Real-Time Location Pinging, and Admin Live Map Dashboard.  
> *(Note: Customer Shop Visits, Geotagging, and Route History Playback are decoupled into Phase 2 / separate plan).*

---

## 📌 Executive Summary

This plan provides the complete, production-ready specification for:
1. **Attendance Engine (Punch-In / Punch-Out)**:
   - IST Timezone-safe date and shift tracking (`Asia/Kolkata`).
   - Seamless shift resuming if accidentally punched out (prevents `E11000 duplicate key` crashes).
   - Automated 11:59 PM IST Midnight Auto-Checkout via `node-cron`.
   - Real-time Admin alerts on attendance changes via Socket.IO.
2. **Live Tracking Engine**:
   - Adaptive battery-saving pings (30s moving, 3–5 min stationary).
   - Jitter suppression and deadband filtering ($< 20\text{m}$ drift discarded).
   - Strict MongoDB GeoJSON coordinate order (`[longitude, latitude]`).
   - React Native Expo background resilience using `expo-location` and `expo-task-manager` + REST batch upload.
3. **Admin Live Map Dashboard (Screen 1)**:
   - Real-time map displaying all active executives with live markers.
   - Live sidebar cards showing Battery %, Speed, Current Address, Status (Moving / Idle / Offline), and Punch-in time.
   - Zero-lockin dual map provider support (Google Maps or Leaflet.js / OpenStreetMap).

---

## 🏗️ System Architecture Flow

```mermaid
flowchart TD
    subgraph MobileApp ["Sales Executive Mobile App (React Native Expo)"]
        UI["Punch In / Out Screen"]
        BG["Expo Task Manager (Background Location)"]
        JITTER["Client Jitter Filter (Accuracy <= 35m)"]
        SYNC["Offline Local SQLite Buffer"]
    end

    subgraph BackendEngine ["Node.js / Express Backend"]
        AUTH["Sales Auth Middleware"]
        ATT_CTRL["salesAttendance.controller.js"]
        TRACK_CTRL["salesTracking.controller.js"]
        CRON["Midnight Auto-Checkout Cron (11:59 PM IST)"]
        WS["Socket.IO Server (Room: 'admins')"]
    end

    subgraph Database ["MongoDB Database"]
        MA["SalesAttendance Collection"]
        MP["SalesLocationPing Collection (2dsphere index)"]
    end

    subgraph AdminPanel ["Admin Web Panel (React / Vite)"]
        ADMIN_WS["Socket.IO Client ('admin:live_tracking_update')"]
        LIVE_MAP["Screen 1: Live Fleet Map & Active Sidebar"]
    end

    UI -->|Punch In / Out REST API| ATT_CTRL
    BG -->|Background Pings| JITTER
    JITTER -->|Online: POST /api/sales/tracking/ping| TRACK_CTRL
    JITTER -->|Offline: Save Local| SYNC
    SYNC -->|Network Reconnect: POST /batch-sync| TRACK_CTRL

    ATT_CTRL --> MA
    CRON --> MA
    TRACK_CTRL --> MP
    TRACK_CTRL --> MA

    TRACK_CTRL -->|Emit Live Update| WS
    ATT_CTRL -->|Emit Attendance Event| WS

    WS -->|Realtime WebSocket| ADMIN_WS
    ADMIN_WS --> LIVE_MAP
```

---

## 1. Attendance Engine (Punch-In / Punch-Out)

### 1.1 Shift States & Transition Lifecycle

| Shift State | Trigger Condition | System Actions |
|---|---|---|
| **`punched_out`** | Default state before morning punch-in or after shift completion. | Background tracking stopped. Location pings rejected. |
| **`active`** | Executive taps **"Punch In"**. | Capture GPS, battery level, address & optional selfie $\rightarrow$ Start Expo background location tracking $\rightarrow$ Emit `admin:attendance_update` to admins. |
| **`completed`** | Executive taps **"Punch Out"**. | Capture final GPS & battery $\rightarrow$ Stop background tracking $\rightarrow$ Set `checkOutTime = Date.now()` $\rightarrow$ Status becomes `completed`. |
| **`auto_checkout`** | Cron job runs at 11:59 PM IST. | Find all shifts with `status: 'active'` $\rightarrow$ Set `checkOutTime = lastPingTime` $\rightarrow$ Mark status `auto_checkout`. |

---

### 1.2 Multi-Session & Accidental Punch-Out Safety Rule

> [!IMPORTANT]
> **No Duplicate Key Crashes:**
> Standard systems crash with `E11000 duplicate key error` if an executive punches out at lunch and tries to punch in again.
> Our system allows **Resuming Shift** within the same calendar day (IST):
> - If an active shift exists $\rightarrow$ Prompt: *"You already have an active shift."*
> - If a completed shift exists for today (IST) $\rightarrow$ Prompt: *"Resume today's shift or start session 2?"* Reopening updates the existing shift record without throwing database conflicts.

---

### 1.3 Midnight Auto-Checkout Cron Job (IST Timezone Safe)

Servers running on UTC execute midnight crons at 5:29 AM IST if timezone is omitted. We explicitly bind `node-cron` to `Asia/Kolkata`:

```javascript
// backend/cron/autoCheckout.cron.js
const cron = require('node-cron');
const moment = require('moment-timezone');
const SalesAttendance = require('../models/salesAttendanceModel');
const { getIO } = require('../utils/socketHandler');

cron.schedule('59 23 * * *', async () => {
  const todayIST = moment().tz('Asia/Kolkata').format('YYYY-MM-DD');
  console.log(`[CRON] Running 11:59 PM IST Midnight Auto-Checkout for: ${todayIST}`);

  try {
    const openShifts = await SalesAttendance.find({
      date: todayIST,
      status: 'active'
    });

    for (const shift of openShifts) {
      shift.status = 'auto_checkout';
      shift.checkOutTime = shift.lastPingTime || new Date();
      await shift.save();

      // Notify Admins
      try {
        const io = getIO();
        io.to('admins').emit('admin:attendance_update', {
          executiveId: shift.executiveId,
          status: 'auto_checkout',
          checkOutTime: shift.checkOutTime,
          date: todayIST
        });
      } catch (e) {}
    }

    console.log(`[CRON] Auto-checked out ${openShifts.length} active sessions.`);
  } catch (error) {
    console.error('[CRON ERROR] Midnight auto-checkout failed:', error);
  }
}, {
  scheduled: true,
  timezone: "Asia/Kolkata" // 🔒 CRITICAL FOR INDIAN OPERATIONS
});
```

---

## 2. Live Tracking Engine

### 2.1 Adaptive Ping Frequency (Battery vs Live Accuracy)

Continuously requesting high-accuracy GPS drains phone batteries within 2–3 hours. The mobile app applies an **Adaptive Interval Strategy**:

| Executive Status | Speed / Condition | Ping Frequency | Distance Threshold | Accuracy Mode |
|---|---|---|---|---|
| **Moving on Vehicle / Bike** | Speed $> 10\text{ km/h}$ | Every 30 seconds | Displacement $\ge 40\text{ meters}$ | `HighAccuracy` |
| **Walking / In Market** | Speed $2 - 10\text{ km/h}$ | Every 60 seconds | Displacement $\ge 20\text{ meters}$ | `Balanced` |
| **Stationary / Inside Building** | Speed $< 2\text{ km/h}$ for $> 3\text{ min}$ | Every 4 minutes | Jitter noise discarded | `LowPower` (Heartbeat) |

---

### 2.2 Ghost Distance & GPS Jitter Suppression

> [!CAUTION]
> **The Stationary Drift Trap:**
> When a phone rests on a desk, GPS multipath jitter jumps 10–25 meters randomly. Over 8 hours, this adds **~5–8 km of fake travel distance**!
> **Solution**: Discard any movement where `distance < 20 meters` AND `speed < 2.5 km/h`. Only update `lastLocation` if displacement exceeds this deadband.

---

### 2.3 Strict GeoJSON Coordinate Standard

MongoDB 2dsphere indexes strictly mandate `[longitude, latitude]`. The backend utility guarantees conversion:

```javascript
// utils/geoHelper.js
export const formatGeoPoint = (lat, lng) => {
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (isNaN(latitude) || isNaN(longitude)) throw new Error('Invalid coordinates');
  return {
    type: 'Point',
    coordinates: [longitude, latitude] // 🔒 Longitude FIRST, Latitude SECOND
  };
};
```

---

### 2.4 React Native Expo Background Tracking Architecture

Because mobile operating systems kill WebSockets in the background within 60 seconds, location tracking uses **Expo Background Location Task** communicating via lightweight REST:

```javascript
// mobile/tasks/locationTask.js
import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import axios from 'axios';
import { getStoredToken } from '../utils/authStorage';

export const LOCATION_TASK_NAME = 'SALES_EXECUTIVE_BACKGROUND_TRACKING';

TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
  if (error) {
    console.error('Background location error:', error);
    return;
  }
  if (data) {
    const { locations } = data;
    const latest = locations[0];
    if (!latest) return;

    // Filter out low accuracy pings (GPS warmup)
    if (latest.coords.accuracy > 40) return;

    const payload = {
      lat: latest.coords.latitude,
      lng: latest.coords.longitude,
      speed: Math.max(0, (latest.coords.speed || 0) * 3.6), // Convert m/s to km/h
      accuracy: latest.coords.accuracy,
      timestamp: latest.timestamp,
    };

    try {
      const token = await getStoredToken();
      await axios.post('https://your-api.com/api/sales/tracking/ping', payload, {
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch (err) {
      // Offline fallback: Save to local SQLite buffer
      savePingToLocalBuffer(payload);
    }
  }
});
```

---

## 3. Database Models (MongoDB / Mongoose)

### 3.1 `SalesAttendance` Model (`models/salesAttendanceModel.js`)

```javascript
const mongoose = require('mongoose');

const salesAttendanceSchema = new mongoose.Schema({
  executiveId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'SalesExecutive', 
    required: true, 
    index: true 
  },
  date: { 
    type: String, 
    required: true, 
    index: true 
  }, // "YYYY-MM-DD" in Asia/Kolkata
  sessionNumber: { 
    type: Number, 
    default: 1 
  },

  checkInTime: { type: Date, required: true },
  checkInLocation: {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    address: { type: String, default: "" }
  },
  checkInBattery: { type: Number, default: 100 },
  checkInSelfie: { type: String, default: null },

  checkOutTime: { type: Date, default: null },
  checkOutLocation: {
    lat: Number,
    lng: Number,
    address: String
  },
  checkOutBattery: Number,

  status: { 
    type: String, 
    enum: ['active', 'completed', 'auto_checkout'], 
    default: 'active',
    index: true 
  },

  // Live snapshot updated on every ping (Powers fast Admin live map)
  lastPingTime: { type: Date, default: Date.now },
  lastLocation: {
    lat: Number,
    lng: Number,
    speed: { type: Number, default: 0 },
    battery: Number,
    address: { type: String, default: "" },
    isMoving: { type: Boolean, default: false }
  }
}, { timestamps: true });

// Prevent duplicate active session on same day
salesAttendanceSchema.index({ executiveId: 1, date: 1, sessionNumber: 1 }, { unique: true });

module.exports = mongoose.model('SalesAttendance', salesAttendanceSchema);
```

---

### 3.2 `SalesLocationPing` Model (`models/salesLocationPingModel.js`)

```javascript
const mongoose = require('mongoose');

const salesLocationPingSchema = new mongoose.Schema({
  attendanceId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'SalesAttendance', 
    required: true, 
    index: true 
  },
  executiveId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'SalesExecutive', 
    required: true, 
    index: true 
  },
  date: { 
    type: String, 
    required: true, 
    index: true 
  },
  location: {
    type: { type: String, default: "Point" },
    coordinates: { type: [Number], required: true } // [longitude, latitude]
  },
  speed: { type: Number, default: 0 },
  batteryLevel: { type: Number, default: 100 },
  accuracy: { type: Number, default: 0 },
  timestamp: { type: Date, required: true, index: true }
}, { timestamps: true });

salesLocationPingSchema.index({ location: "2dsphere" });
salesLocationPingSchema.index({ executiveId: 1, date: 1, timestamp: 1 });
// 90-day auto-expiry to protect DB storage
salesLocationPingSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.model('SalesLocationPing', salesLocationPingSchema);
```

---

## 4. REST API & WebSocket Specifications

### 4.1 Attendance APIs (Sales Executive Mobile App)

#### 1. Punch In
- **Method**: `POST /api/sales/attendance/punch-in`
- **Headers**: `Authorization: Bearer <executiveToken>`
- **Body**:
  ```json
  {
    "lat": 21.1458,
    "lng": 79.0882,
    "address": "Sitabuldi, Nagpur",
    "battery": 88,
    "selfieUrl": "https://cloudinary.com/..."
  }
  ```
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "message": "Punched in successfully. Have a productive shift!",
    "data": {
      "attendanceId": "6714a...",
      "status": "active",
      "checkInTime": "2026-10-19T09:15:00.000Z",
      "date": "2026-10-19"
    }
  }
  ```

#### 2. Punch Out
- **Method**: `POST /api/sales/attendance/punch-out`
- **Body**:
  ```json
  {
    "lat": 21.1490,
    "lng": 79.0820,
    "address": "Gandhibagh, Nagpur",
    "battery": 42
  }
  ```
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "message": "Punched out successfully. Shift completed.",
    "data": {
      "attendanceId": "6714a...",
      "status": "completed",
      "checkOutTime": "2026-10-19T18:45:00.000Z"
    }
  }
  ```

#### 3. Today's Shift Status
- **Method**: `GET /api/sales/attendance/today-status`
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "hasShiftToday": true,
      "status": "active", // "active" | "completed" | "none"
      "checkInTime": "2026-10-19T09:15:00.000Z",
      "elapsedMinutes": 185,
      "attendanceId": "6714a..."
    }
  }
  ```

---

### 4.2 Location Tracking APIs (Sales App)

#### 1. Live Ping (Realtime)
- **Method**: `POST /api/sales/tracking/ping`
- **Body**:
  ```json
  {
    "lat": 21.1472,
    "lng": 79.0845,
    "speed": 24.5,
    "battery": 82,
    "accuracy": 12.0,
    "address": "Near Central Avenue, Nagpur",
    "timestamp": "2026-10-19T10:30:15.000Z"
  }
  ```
- **Behavior**:
  - Updates `lastLocation` and `lastPingTime` in `SalesAttendance`.
  - Appends record in `SalesLocationPing`.
  - Emits real-time event `admin:live_tracking_update` to `admins` room.

#### 2. Offline Batch Sync
- **Method**: `POST /api/sales/tracking/batch-sync`
- **Body**:
  ```json
  {
    "pings": [
      { "lat": 21.1460, "lng": 79.0830, "speed": 18.0, "battery": 78, "timestamp": "2026-10-19T11:00:00Z" },
      { "lat": 21.1475, "lng": 79.0855, "speed": 22.0, "battery": 77, "timestamp": "2026-10-19T11:01:00Z" }
    ]
  }
  ```
- **Behavior**: Performs `bulkWrite` insert to `SalesLocationPing` and updates latest ping in `SalesAttendance`.

---

### 4.3 Admin Live Map APIs (Web Panel)

#### 1. Live Active Fleet Map
- **Method**: `GET /api/admin/salesExecutive/tracking/live`
- **Headers**: `Authorization: Bearer <adminToken>`
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "totalExecutives": 15,
      "onlineCount": 11,
      "offlineCount": 4,
      "executives": [
        {
          "executiveId": "6701...",
          "name": "Rahul Sharma",
          "phone": "9876543210",
          "avatar": "https://...",
          "attendanceId": "6714a...",
          "status": "active",
          "isOnline": true, // lastPing within 5 minutes
          "checkInTime": "2026-10-19T09:15:00.000Z",
          "lastPingTime": "2026-10-19T12:35:10.000Z",
          "battery": 82,
          "speed": 24.5,
          "isMoving": true,
          "currentLocation": {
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

## 5. Admin Panel Live Map UI Specification (Screen 1)

### 5.1 Layout & Visual Components

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  LIVE SALES FLEET TRACKING              [ 🟢 11 Online ]  [ ⚪ 4 Offline ]   │
├─────────────────────────────────────────────┬────────────────────────────────┤
│                                             │  ACTIVE EXECUTIVES             │
│                                             │ ┌────────────────────────────┐ │
│                                             │ │ 🟢 Rahul Sharma            │ │
│               MAP VIEW                      │ │ 🚲 Moving: 24 km/h         │ │
│        (Leaflet / Google Maps)              │ │ 🔋 82%  •  Last: 12s ago   │ │
│                                             │ │ 📍 Central Avenue, Nagpur  │ │
│          [ Marker: Rahul ]                  │ └────────────────────────────┘ │
│            (Pulsing Green)                  │ ┌────────────────────────────┐ │
│                                             │ │ 🟡 Amit Verma              │ │
│                                             │ │ ⏸️ Stationary (Shop)       │ │
│                                             │ │ 🔋 45%  •  Last: 2m ago    │ │
│                                             │ └────────────────────────────┘ │
│                                             │ ┌────────────────────────────┐ │
│          [ Marker: Amit ]                   │ │ ⚪ Suresh Patil            │ │
│                                             │ │ 💤 Punched Out (18:10)     │ │
│                                             │ └────────────────────────────┘ │
└─────────────────────────────────────────────┴────────────────────────────────┘
```

### 5.2 Realtime Socket Integration (React Admin)

```jsx
// src/pages/LiveTrackingMap.jsx
import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import api from '../services/api';

export default function LiveTrackingMap() {
  const [executives, setExecutives] = useState([]);

  useEffect(() => {
    // 1. Initial Load via REST
    api.get('/api/admin/salesExecutive/tracking/live').then((res) => {
      if (res.data.success) {
        setExecutives(res.data.data.executives);
      }
    });

    // 2. Real-time Updates via Socket.IO
    const socket = io('https://your-api.com', {
      auth: { token: localStorage.getItem('token') }
    });

    socket.emit('joinRoom', 'admins');

    socket.on('admin:live_tracking_update', (update) => {
      setExecutives((prev) =>
        prev.map((exec) =>
          exec.executiveId === update.executiveId
            ? {
                ...exec,
                lastPingTime: update.timestamp,
                battery: update.battery,
                speed: update.speed,
                isMoving: update.speed > 3,
                isOnline: true,
                currentLocation: {
                  lat: update.lat,
                  lng: update.lng,
                  address: update.address || exec.currentLocation?.address
                }
              }
            : exec
        )
      );
    });

    return () => socket.disconnect();
  }, []);

  // Map rendering with markers...
}
```

---

## 6. Implementation Checklist for Phase 1

### Backend Tasks:
- [ ] Create branch `feature/sales-attendance-and-live-tracking`.
- [ ] Install `moment-timezone` if needed for strict IST date handling.
- [ ] Create `models/salesAttendanceModel.js` with session safety and live snapshot fields.
- [ ] Create `models/salesLocationPingModel.js` with 2dsphere index and 90-day TTL index.
- [ ] Implement `controllers/sales/salesAttendance.controller.js` (`punchIn`, `punchOut`, `getTodayStatus`).
- [ ] Implement `controllers/sales/salesTracking.controller.js` (`pingLocation`, `batchSyncPings`).
- [ ] Mount routes under `routes/sales/salesAttendance.route.js` and `routes/sales/salesTracking.route.js`.
- [ ] Implement `cron/autoCheckout.cron.js` scheduled at 11:59 PM with `timezone: 'Asia/Kolkata'`.
- [ ] Implement Admin live route `GET /api/admin/salesExecutive/tracking/live` in `controllers/admin/adminSalesTracking.controller.js`.
- [ ] Add Socket.IO emission helper for `admin:live_tracking_update` and `admin:attendance_update`.
- [ ] Verify test suite to maintain 100% passing tests.

### Sales Mobile App (React Native Expo) Tasks:
- [ ] Build **Punch In / Punch Out Card** on Dashboard.
- [ ] Integrate Camera/Selfie and Battery level API (`expo-battery`).
- [ ] Configure `expo-location` and `expo-task-manager` for background location pings.
- [ ] Add offline SQLite buffer for ping caching during internet drops.

### Admin Web Panel Tasks:
- [ ] Build **Screen 1: Live Fleet Tracking Map** (Leaflet or Google Maps).
- [ ] Build Active Executives sidebar with real-time battery, speed, and status indicators.
- [ ] Connect Socket.IO listener for `admin:live_tracking_update`.
