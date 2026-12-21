const FinancialYear = require("../models/financialYearModel");

/**
 * Deterministically calculate Indian Financial Year (01-Apr to 31-Mar) from any date.
 * @param {Date|string} inputDate
 * @returns {{ yearCode: string, shortCode: string, displayName: string }}
 */
function getFYFromDate(inputDate = new Date()) {
  const d = inputDate instanceof Date ? inputDate : new Date(inputDate);
  const validDate = isNaN(d.getTime()) ? new Date() : d;
  const month = validDate.getMonth(); // 0 = Jan, 3 = Apr
  const year = validDate.getFullYear();
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  const yearCode = `${startYear}-${endYear}`;
  const shortCode = `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
  return {
    yearCode,
    shortCode,
    displayName: `FY ${yearCode}`,
  };
}

/**
 * Check if a given Financial Year is locked in the database.
 * @param {string} yearCode
 * @returns {Promise<boolean>}
 */
async function isFYLocked(yearCode) {
  if (!yearCode) return false;
  const fy = await FinancialYear.findOne({ yearCode }).select("isLocked").lean();
  return Boolean(fy?.isLocked);
}

module.exports = {
  getFYFromDate,
  isFYLocked,
};
