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

module.exports = {
  getTodayISTDateString,
  isValidCoordinate,
  haversineDistanceMeters,
  toGeoJSONPoint,
};
