# Sales Executive Live Tracking, Attendance & Customer Visit Engine
## Foolproof Implementation Plan & Architecture Specification

---

## 📌 Executive Summary
This document provides the complete, enterprise-grade implementation plan for:
1. **Sales Executive Attendance (Punch-In / Punch-Out)** with automated midnight checkout resolution.
2. **Customer Shop Geotagging & Check-In / Check-Out** with GPS geofence validation ($\le 200\text{m}$).
3. **Real-time Live Tracking Engine** using Socket.IO, adaptive location pinging, and offline buffer sync.
4. **Route History & Analytics Engine** calculating total distance (Haversine formula), Travel Time vs Customer Time, numbered stops ($S \rightarrow 1 \rightarrow 2 \dots \rightarrow 9$), and 1x/2x speed timeline playback.

---

## 🏗️ End-to-End System Architecture

```mermaid
flowchart TD
    subgraph MobileApp ["Sales Mobile Application"]
        PI["Punch In / Out UI"]
        FS["Android Foreground Service"]
        AR["Activity Recognition (Still / Moving)"]
        SQL["Offline SQLite Buffer"]
        CI["Customer Check-In / Geotag UI"]
    end

    subgraph BackendEngine ["Node.js / Express Backend"]
        REST["REST API Controllers"]
        WS["Socket.IO Server (Rooms: admins, track_execId)"]
        CRON["Midnight Auto-Checkout Cron (11:59 PM)"]
        DIST["Haversine Distance & Stop Detection Engine"]
    end

    subgraph Database ["MongoDB Database"]
        MA["SalesAttendance Collection"]
        MP["SalesLocationPing Collection (2dsphere index)"]
        MV["CustomerVisit Collection"]
        MU["User (Customer) with Geotag Location"]
    end

    subgraph AdminPanel ["React Admin Web Panel"]
        MAP1["Screen 1: Live Map View & Active List"]
        MAP2["Screen 2: Route History & Playback Controls"]
    end

    PI --> REST
    FS --> AR
    AR --> SQL
    SQL -->|Online: Batch Upload / Realtime Ping| REST
    SQL -->|Realtime WebSocket| WS
    CI --> REST

    REST --> Database
    CRON --> MA
    DIST --> Database

    WS -->|admin:live_tracking_update| AdminPanel
    REST --> AdminPanel
```

---

## 1. Customer Geotagging & Shop Check-in Flow

### 1.1 The Shop Location Dilemma & Resolution
Customers currently only have text addresses (e.g. *"Shop 12, Gandhibagh, Nagpur"*). Coordinates (`lat`, `lng`) are not yet stored.

#### Solution: Two-Tier Geotagging Strategy
1. **Tier 1 (Instant Approximate Coordinates):**
   - When customer is created/updated, a backend hook calls Google Geocoding API to resolve address $\rightarrow$ approximate `[lat, lng]` with `isGeotagged: false`.
2. **Tier 2 (First-Visit Ground Truth Pinning):**
   - When a sales executive visits the shop for the first time, the mobile app detects `isGeotagged: false`.
   - The app prompts: *"First Visit: Lock shop location at current GPS coordinates?"*
   - Once tapped, the customer's coordinates are permanently locked (`isGeotagged: true`, `geotaggedAt`, `geotaggedBy`).
   - Re-geotagging in the future requires Admin approval to prevent rogue salesmen from re-pinning shop locations from anywhere.

### 1.2 Customer Check-In / Check-Out Workflow
```mermaid
sequenceDiagram
    autonumber
    actor Exec as Sales Executive
    participant App as Sales Mobile App
    participant BE as Backend Server
    participant DB as MongoDB

    Exec->>App: Tap "Customer Visit"
    App->>BE: GET /api/sales/customer-visit/nearby?lat=..&lng=..&radius=500
    BE-->>App: List of customers within 500m
    Exec->>App: Select Customer & Tap "Check-In"
    App->>BE: POST /api/sales/customer-visit/check-in { customerId, lat, lng }
    BE->>DB: Fetch Customer Location
    alt Distance <= 200m
        BE->>DB: Create CustomerVisit (status: in-progress)
        BE-->>App: 200 OK (Check-In Success)
        App->>Exec: Start Visit Timer (00:00:01...)
    else Distance > 200m
        BE-->>App: 400 Bad Request ("You are 450m away from the shop")
        App->>Exec: Show Geofence Warning with Distance
    end

    Note over Exec, App: Executive conducts meeting, takes order, collects payment
    Exec->>App: Tap "Check-Out" with notes / optional shop photo
    App->>BE: POST /api/sales/customer-visit/check-out { visitId, notes, orderId }
    BE->>DB: Update CustomerVisit (checkOutTime, durationMinutes)
    BE-->>App: 200 OK (Visit Logged)
```

---

## 2. Sales Executive Attendance (Punch-In / Out) Lifecycle

### 2.1 Shift States & Transition Rules
| State | Trigger | Actions Executed |
|---|---|---|
| **PUNCHED_OUT** | Default state / after checkout | Background service stopped. Location pinging inactive. |
| **PUNCHED_IN** | Executive taps Punch In | Capture GPS + Battery % + Selfie (optional) $\rightarrow$ Start Android Foreground Service $\rightarrow$ Open `SalesAttendance` record. |
| **COMPLETED** | Executive taps Punch Out | Capture final GPS + Battery $\rightarrow$ Stop Foreground Service $\rightarrow$ Compute shift summary (Distance, Customer Time, Travel Time). |
| **AUTO_CHECKOUT** | Midnight Cron triggers (11:59 PM) | Find active session $\rightarrow$ Set `checkOutTime = lastPingTime` $\rightarrow$ Mark status `auto_checkout`. |

---

## 3. Real-Time Live Tracking Engine (Screen 1)

### 3.1 Adaptive Ping Algorithm (Battery vs Accuracy)
Pinging GPS every second drains mobile batteries in 2–3 hours. The mobile app will use an **Adaptive Strategy**:

| Executive Activity | Speed / Threshold | Ping Interval | Distance Threshold | Accuracy Mode |
|---|---|---|---|---|
| **In Vehicle / Bike** | Speed $> 10\text{ km/h}$ | Every 30–45 sec | $\Delta d \ge 50\text{ meters}$ | `PRIORITY_HIGH_ACCURACY` |
| **Walking / In Market** | Speed $2 - 10\text{ km/h}$ | Every 60 sec | $\Delta d \ge 25\text{ meters}$ | `BALANCED_POWER_ACCURACY` |
| **Stationary at Shop** | Speed $< 2\text{ km/h}$ for $> 3\text{ min}$ | Every 5 minutes | Jitter filter ($< 15\text{m}$ discarded) | Low power keep-alive |

### 3.2 Live Socket.IO Tracking Mechanism
1. Mobile app emits `sales:location_ping` to Node.js backend.
2. Backend saves ping to `SalesLocationPing` and updates `SalesAttendance.lastPingTime` and `lastLocation`.
3. Server emits `admin:live_tracking_update` to the `'admins'` room.
4. Admin Web Panel (Screen 1):
   - Marker smoothly interpolates between coordinates using `Leaflet.MovingMarker` or Google Maps Symbol transition.
   - Right sidebar card updates: **Battery Status**, **Speed**, **Last Ping Time**, and **Current Address**.

---

## 4. Route History & Analytics Engine (Screen 2)

### 4.1 Daily Activity Metrics Calculation
When Admin selects an Executive and a Date (e.g. *Rahul Sharma on 10 Oct 2026*):
1. **Check-in Time:** `attendance.checkInTime` (e.g. `10:00 AM`).
2. **Check-out Time:** `attendance.checkOutTime` (e.g. `07:00 PM`).
3. **Visits Count:** Total records in `CustomerVisit` for this attendance (e.g. `10`).
4. **Total Distance (56 km):**
   - Computed by iterating over chronologically sorted `SalesLocationPing` coordinates using the **Haversine Formula**:
     $$d = 2R \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)}\right)$$
   - Outliers (speed $> 120\text{ km/h}$ or GPS teleportation jumps) are filtered out.
5. **At Customer Time (4h 50m):**
   $$\sum (\text{visit.checkOutTime} - \text{visit.checkInTime})$$
6. **Travel Time (3h 10m):**
   $$\text{Total Shift Time} - \text{At Customer Time} - \text{Stationary Lunch/Idle Time}$$

### 4.2 Journey Map & Playback Controls
- **Numbered Stop Pins:** Each completed `CustomerVisit` creates a numbered marker pin ($1, 2, \dots, 9$).
- **Polyline Route:** GPS pings draw a colored polyline along the road.
- **Playback Scrubber:**
  - Slider controls progress from Start ($S$) to End ($E$).
  - Speed toggle ($1\times, 2\times, 4\times$).
  - Bike/Vehicle icon moves along the polyline corresponding to the timeline scrubber.

---

## 5. Foolproof Edge Cases & Resilience Matrix

| Edge Case | Problem Description | Fail-safe Solution |
|---|---|---|
| **1. Missed Punch-Out** | Executive forgets to punch out at end of day and goes home. | **Midnight Cron Job (11:59 PM):** Detects open sessions, sets `checkOutTime = lastPingTime`, marks status as `auto_checkout`. Next morning, app displays resolution notice before allowing new punch-in. |
| **2. Offline / No Network** | Executive travels through basements, rural zones, or tunnels. | **Local SQLite / Room Buffer:** Mobile logs all pings locally with timestamp and accuracy. When network resumes, `/api/sales/tracking/batch-sync` uploads the buffer. Route polyline remains unbroken. |
| **3. Dead Battery / Power Off** | Executive's battery dies mid-shift. | `SalesAttendance.lastLocation` stores the last received battery percentage (e.g. $4\%$). Admin screen flags status as *"Offline (Battery Dead)"*. On phone boot, a BroadcastReceiver automatically resumes tracking if shift is active. |
| **4. Fake GPS / Mock Location** | Executive uses GPS spoofing apps from home. | Mobile checks native `location.isFromMockProvider()` (Android) or `location.isSimulatedBySoftware()` (iOS). If true, punch-in / check-in is rejected, and an audit flag is recorded. |
| **5. Ghost Customer Visits** | Executive checks in and immediately checks out in 10 seconds. | Visits with duration $< 3\text{ minutes}$ are flagged as *"Suspicious Quick Checkouts"* in Admin panel. |
| **6. OS Killing Background App** | Aggressive OEM battery savers (Xiaomi, Samsung, Oppo). | Foreground Service runs with a sticky, non-dismissible notification. App prompts user to disable Battery Optimization on first launch. |

---

## 6. Database Schemas (MongoDB / Mongoose)

### 6.1 Customer (`User`) Location Fields
```javascript
// Add to models/userModel.js
location: {
  lat: { type: Number, default: null },
  lng: { type: Number, default: null },
  isGeotagged: { type: Boolean, default: false },
  geotaggedAt: { type: Date, default: null },
  geotaggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesExecutive', default: null }
}
```

### 6.2 `SalesAttendance` Model
```javascript
const salesAttendanceSchema = new mongoose.Schema({
  executiveId: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesExecutive', required: true, index: true },
  date: { type: String, required: true, index: true }, // "YYYY-MM-DD"
  checkInTime: { type: Date, required: true },
  checkInLocation: { lat: Number, lng: Number, address: String },
  checkInBattery: Number,
  checkInSelfie: String,

  checkOutTime: { type: Date, default: null },
  checkOutLocation: { lat: Number, lng: Number, address: String },
  checkOutBattery: Number,

  status: { type: String, enum: ['active', 'completed', 'auto_checkout'], default: 'active' },
  totalDistanceKm: { type: Number, default: 0 },
  totalTravelMinutes: { type: Number, default: 0 },
  totalAtCustomerMinutes: { type: Number, default: 0 },
  totalVisitsCount: { type: Number, default: 0 },

  lastPingTime: { type: Date, default: Date.now },
  lastLocation: { lat: Number, lng: Number, address: String, speed: Number, battery: Number }
}, { timestamps: true });

salesAttendanceSchema.index({ executiveId: 1, date: 1 }, { unique: true });
```

### 6.3 `SalesLocationPing` Model
```javascript
const salesLocationPingSchema = new mongoose.Schema({
  attendanceId: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesAttendance', required: true, index: true },
  executiveId: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesExecutive', required: true, index: true },
  date: { type: String, required: true, index: true },
  location: {
    type: { type: String, default: "Point" },
    coordinates: [Number] // [longitude, latitude]
  },
  address: String,
  speed: { type: Number, default: 0 },
  batteryLevel: Number,
  accuracy: Number,
  timestamp: { type: Date, required: true, index: true },
  isStopPoint: { type: Boolean, default: false },
  stopNumber: { type: Number, default: null }
}, { timestamps: true });

salesLocationPingSchema.index({ location: "2dsphere" });
salesLocationPingSchema.index({ executiveId: 1, date: 1, timestamp: 1 });
```

### 6.4 `CustomerVisit` Model
```javascript
const customerVisitSchema = new mongoose.Schema({
  attendanceId: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesAttendance', required: true, index: true },
  executiveId: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesExecutive', required: true, index: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  customerName: { type: String, required: true },
  stopNumber: { type: Number, required: true },
  
  checkInTime: { type: Date, required: true },
  checkInLocation: { lat: Number, lng: Number, address: String },
  checkInDistanceMeters: Number, // Distance from shop geofence

  checkOutTime: { type: Date, default: null },
  durationMinutes: { type: Number, default: 0 },
  status: { type: String, enum: ['in-progress', 'completed', 'flagged'], default: 'in-progress' },
  
  remarks: { type: String, default: "" },
  orderId: { type: String, default: null },
  paymentCollected: { type: Number, default: 0 }
}, { timestamps: true });
```

---

## 7. Complete API & WebSocket Specifications

### 7.1 Attendance & Tracking APIs (Sales Mobile App)
1. `POST /api/sales/attendance/punch-in`
   - Body: `{ lat, lng, address, battery, selfieUrl }`
2. `POST /api/sales/attendance/punch-out`
   - Body: `{ lat, lng, address, battery }`
3. `GET /api/sales/attendance/today-status`
   - Returns: Current shift status, elapsed hours, active customer visit if any.
4. `POST /api/sales/tracking/ping`
   - Body: `{ lat, lng, speed, battery, address, timestamp }`
5. `POST /api/sales/tracking/batch-sync`
   - Body: `{ pings: [ { lat, lng, speed, battery, timestamp } ] }`

### 7.2 Customer Visit & Geotagging APIs
1. `POST /api/sales/customer-visit/geotag-shop`
   - Body: `{ customerId, lat, lng }`
   - Locks the shop's true ground GPS coordinates.
2. `GET /api/sales/customer-visit/nearby`
   - Query: `lat=21.1458&lng=79.0882&radius=500`
   - Returns sorted list of customers within 500 meters.
3. `POST /api/sales/customer-visit/check-in`
   - Body: `{ customerId, lat, lng, address }`
   - Validates distance $\le 200\text{m}$.
4. `POST /api/sales/customer-visit/check-out`
   - Body: `{ visitId, remarks, orderId, paymentCollected }`

### 7.3 Admin Panel Management APIs
1. `GET /api/admin/salesExecutive/tracking/live`
   - Returns: List of active executives with latest coordinates, battery %, check-in time, and address.
2. `GET /api/admin/salesExecutive/tracking/route-history`
   - Query: `executiveId=...&date=YYYY-MM-DD`
   - Returns:
     - `summary`: `{ checkInTime, checkOutTime, totalVisits, totalDistanceKm, atCustomerMinutes, travelMinutes }`
     - `route`: Array of `[lat, lng, timestamp, speed, stopNumber]` for polyline and playback slider.
     - `visits`: Array of customer visits with start/end time and duration (e.g. 50 min).

---

## 8. Implementation Phasing Roadmap

```mermaid
gantt
    title Sales Tracking & Attendance Implementation Roadmap
    dateFormat  YYYY-MM-DD
    section Phase 1: DB & Attendance
    Schemas & Model Setup           :2026-10-17, 1d
    Punch In/Out REST APIs          :2026-10-18, 1d
    Midnight Auto-Checkout Cron     :2026-10-19, 1d
    section Phase 2: Geotag & Visits
    Customer Geotagging Logic       :2026-10-20, 1d
    Nearby Customers & Check-in/out :2026-10-21, 2d
    section Phase 3: Live Tracking
    Smart Location Pings & Sockets  :2026-10-23, 2d
    Batch Sync & Offline Resilience :2026-10-25, 1d
    section Phase 4: Route Analytics
    Haversine Distance Engine       :2026-10-26, 1d
    Stop Detection & Metric Calcs   :2026-10-27, 1d
    section Phase 5: Admin UI
    Admin Live Tracking Screen 1    :2026-10-28, 2d
    Admin Route History Screen 2    :2026-10-30, 2d
```

---

## 9. Infrastructure Cost Analysis & Optimization Strategy (Google Maps vs OSM)

### 9.1 The Google Maps $200 Monthly Free Tier
Google Cloud automatically provisions a **recurring monthly credit of $200 (approx. ₹16,500 INR)** on every active billing account. Charges only apply if consumption exceeds this $200 threshold in a given calendar month.

```
Monthly Credit: $200.00 (~₹16,500 INR)
Reset Cycle: 1st of every month
Expected Monthly Bill for 10–25 Execs: $0.00 (100% Covered by Free Tier)
```

---

### 9.2 Monthly Cost Breakdown by Team Size

Our **Smart Architecture** keeps costs near zero by strictly computing math/distance internally and restricting external Google API calls only to human UI interactions and shop visits:

| Cost Component | Pricing Rate | 10–15 Executives | 25 Executives | 50 Executives | 100 Executives |
|---|---|---|---|---|---|
| **Maps JavaScript API**<br>*(Admin Live View & Route History)* | $7.00 / 1,000 loads | ~1,820 loads/mo<br>**$12.74** | ~2,500 loads/mo<br>**$17.50** | ~4,500 loads/mo<br>**$31.50** | ~8,000 loads/mo<br>**$56.00** |
| **Geocoding API**<br>*(Punch In, Out & Shop Geotag)* | $5.00 / 1,000 reqs | ~3,900 reqs/mo<br>**$19.50** | ~7,800 reqs/mo<br>**$39.00** | ~15,600 reqs/mo<br>**$78.00** | ~31,200 reqs/mo<br>**$156.00** |
| **Internal GPS Math (Haversine)**<br>*(Distance, Speed, Stops)* | Node.js Server<br>*(Zero API Calls)* | **$0.00** | **$0.00** | **$0.00** | **$0.00** |
| **Gross Monthly Cost** | — | **~$32.24 (~₹2,680)** | **~$56.50 (~₹4,690)** | **~$109.50 (~₹9,090)** | **~$212.00 (~₹17,600)** |
| **Google Monthly Credit** | Recurring Credit | **-$200.00** | **-$200.00** | **-$200.00** | **-$200.00** |
| **Net Payable Invoice** | Monthly Billing | 🟢 **₹0.00 (Free)** | 🟢 **₹0.00 (Free)** | 🟢 **₹0.00 (Free)** | 🟡 **~$12.00 (~₹1,000)** |

> [!TIP]
> **Summary for Current Scale:** For up to **45–50 sales executives**, Google Maps Platform is **100% FREE** every month under the recurring $200 credit.

---

### 9.3 Critical Anti-Pattern: Preventing Runaway API Bills
> [!CAUTION]
> **Dangerous Developer Mistake to Avoid:** Calling the Google Geocoding API on *every background location ping*.
> - $12\text{ executives} \times 8\text{ hrs} \times 60\text{ pings/hr} = 5,760\text{ calls/day} \rightarrow 150,000\text{ calls/month}$.
> - $150,000 \times \$5/1,000 = \mathbf{\$750\text{ (\~₹62,000/month)}}$ in unexpected charges!

#### How This Plan Enforces Cost Immunity:
1. **Raw Pings Store Math Only:** Moving location pings save raw `[longitude, latitude]` floating-point numbers. No external API is touched during motion; Haversine distance and speed are computed entirely on the internal server for free.
2. **Reverse Geocoding Gated to Key Milestone Events Only:** Reverse geocoding (coordinates $\rightarrow$ human address) is strictly restricted to:
   - **Punch-In** (1 call per day)
   - **Punch-Out** (1 call per day)
   - **Customer Shop Check-In** (only if customer address is missing, otherwise cached)
   - Maximum ~10–12 calls per executive per day.
3. **Database Address Caching:** Once a customer shop location is locked (`isGeotagged: true`), its text address and coordinates are permanently cached in MongoDB, eliminating repeat geocoding calls on future visits.

---

### 9.4 Google Cloud Console Security & Budget Alerts Setup

To guarantee complete financial and security peace of mind, the following 3 configurations will be applied in Google Cloud Console:

1. **Hard Budget Alerts:**
   - Budget Target: **$50.00 / month**.
   - Alert Thresholds: $25\%$ ($12.50), $50\%$ ($25.00), $90\%$ ($45.00).
   - If billing reaches even 25% of the $200 free tier, email alerts notify administrators immediately.
2. **Daily Quota Caps:**
   - Geocoding API: Cap at **1,000 requests / day** (prevents any loop bug from exceeding free tier).
   - Maps JavaScript API: Cap at **2,000 map loads / day**.
3. **API Key Restrictions:**
   - **Frontend Map Key:** Restricted by **HTTP Referrer** (e.g. `https://admin.yourdomain.com/*` and `http://localhost:5173/*`). Prevent unauthorized domain usage.
   - **Backend Geocoding Key:** Restricted by **Server IP Address** (`IP Whitelist`).

---

### 9.5 Zero-Cost Alternative: Leaflet.js + OpenStreetMap (OSM)
For organizations that want complete independence from credit cards, Google Cloud billing, or API quotas:

| Metric | Google Maps Platform | Leaflet.js + OpenStreetMap (OSM) |
|---|---|---|
| **Monthly Cost** | ₹0 (within $200 monthly free tier) | **₹0 Lifetime Free (No credit card or account needed)** |
| **Tile Quality** | Google Maps standard (Nagpur city imagery) | OpenStreetMap Standard / CartoDB Positron tiles |
| **Custom Markers & Scrubber** | Google Marker & Polyline APIs | Leaflet Marker & Polyline (`leaflet-moving-marker`) |
| **Reverse Geocoding** | Google Geocoding API (fast, high accuracy) | Nominatim API (open-source, 1 req/sec limit) or local caching |
| **Scalability Limit** | $\sim 50$ executives before exceeding $200 credit | **Unlimited executives with zero licensing fees** |

#### Dual-Engine Architecture (Zero-Lockin):
The frontend admin map component will be built using a pluggable provider:
```javascript
// MapProvider.jsx
const MAP_PROVIDER = import.meta.env.VITE_MAP_PROVIDER || 'google'; // 'google' | 'leaflet'
```
This enables switching the entire admin panel between Google Maps and Leaflet.js by toggling a single environment variable without any code refactoring.

---

## 10. Phase-by-Phase Execution Checklist

### Phase 1: Database Models & Attendance Core (Ready to Execute)
- [ ] Create Git branch `feature/sales-attendance-live-tracking` in `backend`.
- [ ] Update `models/userModel.js` with `location` schema (`lat`, `lng`, `isGeotagged`, `geotaggedAt`, `geotaggedBy`).
- [ ] Create `models/salesAttendanceModel.js` with shift lifecycle states, battery, and metrics.
- [ ] Create `models/salesLocationPingModel.js` with 2dsphere spatial index.
- [ ] Create `models/customerVisitModel.js` with visit timer, geofence distance, and payment linkage.
- [ ] Implement `controllers/sales/salesAttendance.controller.js` (`punchIn`, `punchOut`, `getTodayStatus`).
- [ ] Mount routes under `routes/sales/salesAttendance.route.js` and register in `index.js`.
- [ ] Implement Midnight Auto-Checkout Cron Job (at 11:59 PM to close open shifts at `lastPingTime`).
- [ ] Run test suite to verify 0 regressions across existing 115 unit/integration tests.

### Phase 2: Customer Geotagging & Check-In / Check-Out
- [ ] Implement `POST /api/sales/customer-visit/geotag-shop` (locks ground truth coordinates).
- [ ] Implement `GET /api/sales/customer-visit/nearby` (500m radius search).
- [ ] Implement `POST /api/sales/customer-visit/check-in` ($\le 200\text{m}$ geofence check).
- [ ] Implement `POST /api/sales/customer-visit/check-out` (duration calculation and stop pin logging).

### Phase 3: Real-Time Live Tracking (Socket.IO & Ping Controller)
- [ ] Implement `POST /api/sales/tracking/ping` and `POST /api/sales/tracking/batch-sync`.
- [ ] Wire Socket.IO events `sales:location_ping` and `admin:live_tracking_update` in `utils/socketHandler.js`.

### Phase 4: Route History & Analytics Engine
- [ ] Implement Haversine distance engine and stop detection in backend.
- [ ] Implement `GET /api/admin/salesExecutive/tracking/live` (Screen 1 data).
- [ ] Implement `GET /api/admin/salesExecutive/tracking/route-history` (Screen 2 data with timeline route).

### Phase 5: Admin Panel UI Integration (Frontend)
- [ ] Admin Screen 1: Live Map View & Active Executives Sidebar card.
- [ ] Admin Screen 2: Route History Map with playback scrubber ($1\times/2\times$) and Customer Visits list.

---

## 11. Final Recommendation & Readiness Confirmation
1. **Engine Recommendation:** Google Maps Platform is safe, robust, and completely free ($\le \$40/\text{mo}$ consumption covered by Google's $\$200/\text{mo}$ credit) for your 10–25 sales executives team. Leaflet + OSM serves as a zero-cost fallback.
2. **Execution Readiness:** All architecture, database schemas, edge cases, APIs, cost projections, and phased plans are finalized. Phase 1 backend implementation can begin immediately upon your confirmation!


