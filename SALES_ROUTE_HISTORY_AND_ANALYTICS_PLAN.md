# Sales Executive Route History & Analytics Engine
## Architecture & Production API Specification

> **Status**: **Implemented & Active**  
> **Route History Page**: Admin Panel $\rightarrow$ Sales Exe. Management $\rightarrow$ Route History  
> **Endpoints**:
> - `GET /api/admin/salesExecutive/tracking/route-history/executives` (Dropdown list)
> - `GET /api/admin/salesExecutive/tracking/route-history` (Daily Activity & Customer Visits)
> **Figma Match**: Screen 2 Route History (Sales Executive picker, Date picker, Daily Activity bar, Customer Visits list, and Map Overview waypoints).

---

## 📌 Executive Summary

The Route History Engine powers the complete **Route History** dashboard in the Admin Panel matching the Figma screen:
1. **Sales Executive & Date Selection**:
   - Executive dropdown automatically populated with active executives.
   - Defaults to the first active executive and today's date if omitted for immediate page load.
2. **Daily Activity Bar**:
   - **Check in**: Formatted check-in time (`10:00 AM`) from attendance.
   - **Visits**: Exact count of customer visits on that day (`10`).
   - **Distance**: Calculated / logged distance in km (`56 km`).
   - **At Customer**: Total time spent across all customer visits (`4h 50m`), dynamically calculated from visit `fromTime` and `toTime`.
   - **Travel Time**: Estimated travel time between visits (`3h 10m`).
   - **Check out**: Formatted checkout time (`07:00 PM`) or `"Active Now"` if shift is in progress.
   - **Shift Hours**: Header time range (`10:00 AM - 07:00 PM`).
3. **Customer Visits List (Right Panel)**:
   - Zero-padded sequence numbers (`01`, `02`, `03`... `10`).
   - Customer name (e.g. `Apex Distributors`), initials (`AD`), avatar, and shop address.
   - Time range (`11:09 AM - 11:59 AM`).
   - Duration badge (`50 min`).
   - Visit reasons & executive GPS coordinates.
4. **Journey Map & Route Playback Data**:
   - `startPoint`: Green `[S]` start marker at check-in location.
   - `endPoint`: Red `[Last stop]` marker at checkout location.
   - `visitStops`: Numbered stop markers `1..N` placed at customer visit coordinates.
   - `waypoints`: Timestamped GPS pings array for polyline drawing and playback slider.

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

### 2.1 Sales Executives Dropdown List (Screen 2 Dropdown)
Fetches active sales executives to populate the "Sales Executive" dropdown picker.

* **URL:** `GET /api/admin/salesExecutive/tracking/route-history/executives` *(or alias `/dropdown`)*
* **Method:** `GET`
* **Auth:** Admin Session

#### Success Response (200 OK)
```json
{
  "success": true,
  "message": "Sales executives for route history dropdown fetched successfully",
  "data": [
    {
      "_id": "6ad1d6b398da39d09703a093",
      "name": "Rahul Sharma",
      "phone": "9876543210",
      "email": "rahul.sharma@example.com",
      "image": null,
      "address": "Andheri West, Mumbai",
      "status": "active"
    }
  ]
}
```

---

### 2.2 Route History Details (Daily Activity, Customer Visits & Map Data)
Fetches the full daily activity metrics and customer visit list for the selected executive and date.

* **URL:** `GET /api/admin/salesExecutive/tracking/route-history` *(or alias `/details`)*
* **Method:** `GET`
* **Query Parameters:**
  * `salesExecutiveId` / `executiveId` *(optional)*: MongoDB ObjectId. *(If omitted, defaults automatically to the first active sales executive)*
  * `date` *(optional)*: Input date string. Supports `"10 Oct 2026"`, `"2026-10-10"`, `"10/10/2026"`, or `"10-10-2026"`. *(Defaults to today in IST)*

#### Example Request:
```http
GET {{baseUrl}}/api/admin/salesExecutive/tracking/route-history?salesExecutiveId=6ad1d6b398da39d09703a093&date=10 Oct 2026
```

#### Success Response (200 OK - Exact Match to Figma Screen 2)
```json
{
  "success": true,
  "message": "Route history retrieved successfully.",
  "data": {
    "executivesDropdown": [
      {
        "_id": "6ad1d6b398da39d09703a093",
        "name": "Rahul Sharma",
        "phone": "9876543210",
        "email": "rahul.sharma@example.com",
        "image": null,
        "address": "Andheri West, Mumbai",
        "status": "active"
      }
    ],
    "salesExecutive": {
      "_id": "6ad1d6b398da39d09703a093",
      "name": "Rahul Sharma",
      "phone": "9876543210",
      "email": "rahul.sharma@example.com",
      "image": null,
      "status": "active"
    },
    "date": {
      "formatted": "10 Oct 2026",
      "isoDate": "2026-10-10"
    },
    "dailyActivity": {
      "shiftStatus": "completed",
      "shiftHours": "10:00 AM - 07:00 PM",
      "checkIn": {
        "time": "10:00 AM",
        "rawTime": "2026-10-10T04:30:00.000Z",
        "address": "Andheri East, Mumbai",
        "battery": 95
      },
      "visitsCount": 10,
      "distance": {
        "formatted": "56 km",
        "km": 56
      },
      "atCustomer": {
        "formatted": "4h 50m",
        "totalMinutes": 290
      },
      "travelTime": {
        "formatted": "3h 10m",
        "totalMinutes": 190
      },
      "checkOut": {
        "time": "07:00 PM",
        "rawTime": "2026-10-10T13:30:00.000Z",
        "address": "Bandra West, Mumbai",
        "battery": 24
      }
    },
    "customerVisits": {
      "totalVisits": 10,
      "list": [
        {
          "sequence": "01",
          "_id": "6ad6f890acd8867705ad9901",
          "customerId": "6aae4e466677220d497242c0",
          "customerName": "Apex Distributors",
          "customerInitials": "AD",
          "customerImage": null,
          "customerAddress": "Shop 12, Main Market, Mumbai",
          "fromTime": "11:09 AM",
          "toTime": "11:59 AM",
          "timeRange": "11:09 AM - 11:59 AM",
          "duration": "50 min",
          "durationMinutes": 50,
          "reasons": [
            "Customer Onboarding",
            "Order Creation"
          ],
          "formattedReason": "Customer Onboarding, Order Creation",
          "otherReason": null,
          "location": "Shop 12, Main Market, Mumbai",
          "coordinates": {
            "latitude": 19.076,
            "longitude": 72.8777
          },
          "status": "completed",
          "createdAt": "2026-10-10T11:09:00.000Z"
        }
      ]
    },
    "mapOverview": {
      "hasRouteData": true,
      "pingsCount": 42,
      "startPoint": {
        "label": "Start",
        "time": "10:00 AM",
        "lat": 19.1136,
        "lng": 72.8697,
        "address": "Andheri East, Mumbai"
      },
      "endPoint": {
        "label": "Last stop",
        "time": "07:00 PM",
        "lat": 19.0607,
        "lng": 72.8362,
        "address": "Bandra West, Mumbai"
      },
      "visitStops": [
        {
          "stopNumber": 1,
          "sequence": "01",
          "customerId": "6aae4e466677220d497242c0",
          "customerName": "Apex Distributors",
          "timeRange": "11:09 AM - 11:59 AM",
          "duration": "50 min",
          "lat": 19.076,
          "lng": 72.8777,
          "address": "Shop 12, Main Market, Mumbai"
        }
      ],
      "waypoints": [
        {
          "lat": 19.1136,
          "lng": 72.8697,
          "speed": 0,
          "battery": 95,
          "address": "Andheri East, Mumbai",
          "timestamp": "2026-10-10T04:30:00.000Z",
          "time": "10:00 AM"
        }
      ]
    }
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
