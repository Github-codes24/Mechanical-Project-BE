# Sales Executive Route History & Analytics Engine (Phase 2 - Deferred)
## Architecture & Implementation Specification

> **Status**: **Phase 2 (To be implemented after Phase 1 Live Tracking)**  
> **Scope**: Historical Route Queries, Jitter-Free Haversine Distance Engine, Stop Detection, Customer Time vs Travel Time, and Interactive Playback Scrubber ($1\times/2\times/4\times$).

---

## 📌 Executive Summary

Once Phase 1 Live Tracking and Attendance are operational, this engine provides deep historical analytics for any past day:
1. **Interactive Route Playback (Screen 2)**:
   - Polyline drawn on map showing the exact path traveled.
   - Timeline slider scrubber (09:00 AM to 06:30 PM).
   - Animated vehicle/bike icon moving smoothly across the polyline at variable playback speeds ($1\times, 2\times, 4\times$).
2. **Clean Distance & Activity Analytics**:
   - Jitter-filtered Haversine calculation (eliminating stationary GPS noise).
   - Travel Time vs Idle / Lunch Time vs Customer Visit Time.
   - Stop Identification ($S \rightarrow 1 \rightarrow 2 \dots \rightarrow E$).
3. **Data Compression & Archival**:
   - Douglas-Peucker polyline simplification reducing payload size from 1,200 points to 150 points for instant UI rendering.
   - Raw ping archival strategy (90-day retention).

---

## 🏗️ Phase 2 System Architecture

```mermaid
flowchart TD
    subgraph AdminUI ["Admin Web Panel (Screen 2)"]
        DATE_PICKER["Select Executive & Date"]
        PLAYBACK["Timeline Scrubber Slider (1x / 2x / 4x)"]
        ROUTE_MAP["Leaflet / Google Maps Polyline"]
        STATS_PANEL["Daily Metrics Card (Distance, Stops, Travel Time)"]
    end

    subgraph BackendAPI ["Node.js Route Analytics Engine"]
        ROUTE_CTRL["GET /api/admin/salesExecutive/tracking/route-history"]
        HAVERSINE["Haversine Math + Outlier Discard"]
        STOP_DETECT["Stop Clustering Engine (> 10 min stationary)"]
        COMPRESS["Douglas-Peucker Polyline Simplification"]
    end

    subgraph DB ["MongoDB"]
        PINGS["SalesLocationPing (Historical Coordinates)"]
        ATT["SalesAttendance (Shift Summary)"]
        VISITS["CustomerVisit (Shop Visits - when added)"]
    end

    DATE_PICKER --> ROUTE_CTRL
    ROUTE_CTRL --> ATT
    ROUTE_CTRL --> PINGS
    ROUTE_CTRL --> VISITS

    PINGS --> HAVERSINE
    HAVERSINE --> STOP_DETECT
    STOP_DETECT --> COMPRESS

    COMPRESS --> ROUTE_MAP
    STOP_DETECT --> STATS_PANEL
    ROUTE_MAP --> PLAYBACK
```

---

## 1. Mathematical Algorithms & Data Processing

### 1.1 Clean Distance Calculation (Haversine + Deadband Filter)

To prevent phantom movement when an executive is stationary, the backend applies this strict filtering algorithm:

```javascript
// backend/utils/distanceEngine.js

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // Earth radius in meters
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function computeFilteredDistanceKm(pings) {
  if (!pings || pings.length < 2) return 0;

  let totalMeters = 0;

  for (let i = 1; i < pings.length; i++) {
    const prev = pings[i - 1];
    const curr = pings[i];

    // 1. Skip inaccurate pings (accuracy > 35m)
    if ((curr.accuracy && curr.accuracy > 35) || (prev.accuracy && prev.accuracy > 35)) {
      continue;
    }

    const distMeters = haversineMeters(
      prev.location.coordinates[1], prev.location.coordinates[0],
      curr.location.coordinates[1], curr.location.coordinates[0]
    );

    const timeDiffSec = (new Date(curr.timestamp) - new Date(prev.timestamp)) / 1000;
    if (timeDiffSec <= 0) continue;

    const speedKmH = (distMeters / timeDiffSec) * 3.6;

    // 2. Deadband Filter: Discard stationary GPS jitter (< 20m at < 2.5 km/h)
    if (distMeters < 20 && speedKmH < 2.5) {
      continue;
    }

    // 3. Teleportation Outlier Filter: Discard satellite jumps (> 120 km/h)
    if (speedKmH > 120) {
      continue;
    }

    totalMeters += distMeters;
  }

  return Number((totalMeters / 1000).toFixed(2));
}
```

---

### 1.2 Automated Stop Detection Engine

When the executive stops at a tea stall, customer shop, or traffic signal for $> 10\text{ minutes}$:
- The engine clusters consecutive pings within a $35\text{m}$ radius.
- Computes `stopDuration = (lastPingInCluster - firstPingInCluster)`.
- Assigns a sequential **Stop Pin ($1, 2, 3 \dots$)** on the route map.

---

### 1.3 Active Shift Safe Metric Calculations

If an Admin checks today's ongoing route before the executive punches out:
- `checkOutTime` is `null`.
- The engine dynamically uses `lastPingTime || Date.now()`, preventing `NaN` crashes in total travel time.

---

## 2. API Specification for Route History

### `GET /api/admin/salesExecutive/tracking/route-history`

- **Headers**: `Authorization: Bearer <adminToken>`
- **Query Params**:
  - `executiveId`: `6701a...` (Required)
  - `date`: `2026-10-19` (Required, "YYYY-MM-DD" in IST)
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "summary": {
        "executiveName": "Rahul Sharma",
        "date": "2026-10-19",
        "checkInTime": "2026-10-19T09:15:00.000Z",
        "checkOutTime": "2026-10-19T18:45:00.000Z",
        "isShiftActive": false,
        "totalDistanceKm": 54.8,
        "totalShiftMinutes": 570,
        "atCustomerMinutes": 240,
        "travelMinutes": 210,
        "idleMinutes": 120,
        "totalStopsCount": 7
      },
      "stops": [
        {
          "stopNumber": 1,
          "lat": 21.1458,
          "lng": 79.0882,
          "address": "Sitabuldi Market, Nagpur",
          "arrivalTime": "2026-10-19T09:45:00.000Z",
          "departureTime": "2026-10-19T10:30:00.000Z",
          "durationMinutes": 45,
          "isCustomerVisit": true,
          "customerName": "Ramesh Spares"
        }
      ],
      "route": [
        {
          "lat": 21.1458,
          "lng": 79.0882,
          "timestamp": "2026-10-19T09:15:00.000Z",
          "speed": 0,
          "battery": 95
        },
        {
          "lat": 21.1472,
          "lng": 79.0845,
          "timestamp": "2026-10-19T09:18:30.000Z",
          "speed": 28.5,
          "battery": 94
        }
      ]
    }
  }
  ```

---

## 3. Admin UI Specification: Screen 2 (Route History & Playback)

### 3.1 Visual Mockup

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  ROUTE HISTORY: Rahul Sharma  [ Date: 19 Oct 2026 📅 ]   [ Export Report 📥 ]│
├─────────────────────────────────────────────┬────────────────────────────────┤
│                                             │  DAY SUMMARY STATS             │
│                                             │ ┌────────────────────────────┐ │
│                                             │ │ 🚴 Total Distance: 54.8 km │ │
│               MAP VIEW                      │ │ ⏱️ Total Shift: 9h 30m     │ │
│       (Colored Polyline with Stops)         │ │ 🏪 Customer Time: 4h 00m   │ │
│                                             │ │ 🚗 Travel Time: 3h 30m     │ │
│       [S] ─── (1) ─── (2) ─── [E]           │ │ 🛑 Total Stops: 7          │ │
│                ▲                            │ └────────────────────────────┘ │
│         (Bike Marker in Motion)             │  STOPS TIMELINE                │
│                                             │  [S] 09:15 AM - Punch In       │
│                                             │  [1] 09:45 AM - Ramesh Spares  │
│                                             │  [2] 11:20 AM - Gupta Motors   │
│                                             │  [E] 06:45 PM - Punch Out      │
├─────────────────────────────────────────────┴────────────────────────────────┤
│  PLAYBACK SCRUBBER:                                                          │
│  [ ▶ Play ]  [ ⏸️ Pause ]    Speed: [ 1x ] [ 2x ] [ 4x ]                      │
│  09:15 AM ──────────●────────────────────────────────────────────── 06:45 PM │
│  Current Time: 11:35 AM  |  Speed: 32 km/h  |  Battery: 78%                  │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 3.2 Frontend Playback Animation Engine

Using `requestAnimationFrame` or `setInterval` mapped to route timestamps:
1. When user taps `Play`, an interval interpolates the bike marker position between `route[i]` and `route[i+1]`.
2. As the marker advances, the slider thumb tracks the current timestamp.
3. Speed buttons multiply the time advancement rate ($1\text{ sec real} = 1\text{ min route time}$ at $1\times$, etc.).

---

## 4. Phase 2 Implementation Steps (When Scheduled)

1. **Backend Analytics Engine**:
   - Create `controllers/admin/adminRouteAnalytics.controller.js`.
   - Implement `computeFilteredDistanceKm` and stop detection logic.
   - Register route `GET /api/admin/salesExecutive/tracking/route-history`.
2. **Admin Web Panel (Screen 2)**:
   - Create Route History page with Datepicker and Executive dropdown.
   - Implement Leaflet Polyline rendering with colored segments based on speed.
   - Implement custom numbered stop markers ($S, 1, 2 \dots E$).
   - Implement timeline playback scrubber with play/pause and speed toggles ($1\times/2\times/4\times$).
