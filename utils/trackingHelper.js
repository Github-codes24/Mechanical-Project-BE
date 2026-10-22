const moment = require("moment");

/**
 * Returns today's date in Indian Standard Time (Asia/Kolkata) as 'YYYY-MM-DD'
 */
const getTodayISTDateString = (date = new Date()) => {
  return moment(date).utcOffset("+05:30").format("YYYY-MM-DD");
};

/**
 * Validates latitude and longitude ranges
 */
const isValidCoordinate = (lat, lng) => {
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (isNaN(latitude) || isNaN(longitude)) return false;
  if (latitude < -90 || latitude > 90) return false;
  if (longitude < -180 || longitude > 180) return false;
  return true;
};

/**
 * Calculates straight line distance in meters using the Haversine formula
 */
const haversineDistanceMeters = (lat1, lon1, lat2, lon2) => {
  const R = 6371e3; // Earth radius in meters
  const toRad = (deg) => (deg * Math.PI) / 180;

  const φ1 = toRad(lat1);
  const φ2 = toRad(lat2);
  const Δφ = toRad(lat2 - lat1);
  const Δλ = toRad(lon2 - lon1);

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

/**
 * Converts lat, lng to GeoJSON Point format: [longitude, latitude]
 */
const toGeoJSONPoint = (lat, lng) => {
  if (!isValidCoordinate(lat, lng)) {
    throw new Error("Invalid coordinate pair for GeoJSON Point");
  }
  return {
    type: "Point",
    coordinates: [Number(lng), Number(lat)], // GeoJSON standard: Lng first, Lat second
  };
};

/**
 * Resolves current GPS coordinates and human address for a sales executive.
 * Priority order:
 * 1. Coordinates explicitly provided in reqBody / headers (if any)
 * 2. Executive's active shift snapshot (SalesAttendance.lastLocation)
 * 3. Most recent ping from historical logs (SalesLocationPing)
 * 4. Punch-in location (SalesAttendance.punchInLocation)
 *
 * @param {string|ObjectId} executiveId - Sales executive ObjectId
 * @param {Object} [reqBody={}] - Request body
 * @param {Object} [reqHeaders={}] - Request headers
 * @returns {Promise<{lat: number, lng: number, address: string, capturedAt: Date}|null>}
 */
const resolveExecutiveLocation = async (executiveId, reqBody = {}, reqHeaders = {}) => {
  try {
    // 1. Direct coordinates from payload or custom headers (if frontend sends them)
    const directLat =
      reqBody.lat ??
      reqBody.latitude ??
      reqHeaders["x-latitude"] ??
      reqHeaders["x-lat"];
    const directLng =
      reqBody.lng ??
      reqBody.longitude ??
      reqHeaders["x-longitude"] ??
      reqHeaders["x-lng"];
    const directAddress =
      reqBody.address ??
      reqBody.locationAddress ??
      reqHeaders["x-address"] ??
      "";

    if (isValidCoordinate(directLat, directLng)) {
      return {
        lat: Number(directLat),
        lng: Number(directLng),
        address: typeof directAddress === "string" ? directAddress.trim() : "",
        capturedAt: new Date(),
      };
    }

    if (!executiveId) return null;

    // 2. Active shift snapshot from SalesAttendance
    const SalesAttendance = require("../models/salesAttendanceModel");
    const activeShift = await SalesAttendance.findOne({
      executiveId,
      status: "active",
    })
      .sort({ createdAt: -1 })
      .lean();

    if (activeShift?.lastLocation?.lat && activeShift?.lastLocation?.lng) {
      return {
        lat: Number(activeShift.lastLocation.lat),
        lng: Number(activeShift.lastLocation.lng),
        address: activeShift.lastLocation.address ? activeShift.lastLocation.address.trim() : "",
        capturedAt: activeShift.lastPingTime || activeShift.updatedAt || new Date(),
      };
    }

    // 3. Fallback: Most recent ping from SalesLocationPing
    const SalesLocationPing = require("../models/salesLocationPingModel");
    const latestPing = await SalesLocationPing.findOne({ executiveId })
      .sort({ timestamp: -1 })
      .lean();

    if (
      latestPing?.location?.coordinates &&
      Array.isArray(latestPing.location.coordinates) &&
      latestPing.location.coordinates.length >= 2
    ) {
      // GeoJSON Point format: [lng, lat]
      const [lng, lat] = latestPing.location.coordinates;
      return {
        lat: Number(lat),
        lng: Number(lng),
        address: latestPing.address ? latestPing.address.trim() : "",
        capturedAt: latestPing.timestamp || latestPing.createdAt || new Date(),
      };
    }

    // 4. Fallback: Punch-in location
    if (activeShift?.punchInLocation?.lat && activeShift?.punchInLocation?.lng) {
      return {
        lat: Number(activeShift.punchInLocation.lat),
        lng: Number(activeShift.punchInLocation.lng),
        address: activeShift.punchInLocation.address ? activeShift.punchInLocation.address.trim() : "",
        capturedAt: activeShift.checkInTime || new Date(),
      };
    }

    return null;
  } catch (error) {
    console.error("Error in resolveExecutiveLocation:", error);
    return null;
  }
};

module.exports = {
  getTodayISTDateString,
  isValidCoordinate,
  haversineDistanceMeters,
  toGeoJSONPoint,
  resolveExecutiveLocation,
};
