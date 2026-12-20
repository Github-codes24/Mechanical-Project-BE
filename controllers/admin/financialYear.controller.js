const FinancialYear = require("../../models/financialYearModel");

function buildFYPayload(startYear) {
  const endYear = startYear + 1;
  const yearCode = `${startYear}-${endYear}`;
  const shortCode = `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
  return {
    yearCode,
    displayName: `FY ${yearCode}`,
    shortCode,
    startDate: new Date(Date.UTC(startYear, 3, 1, 0, 0, 0, 0)), // 01-Apr
    endDate: new Date(Date.UTC(endYear, 2, 31, 23, 59, 59, 999)), // 31-Mar
  };
}

async function ensureDefaultFinancialYears() {
  const count = await FinancialYear.countDocuments();
  if (count > 0) return;

  const now = new Date();
  const currentStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const prevStartYear = currentStartYear - 1;

  await FinancialYear.insertMany([
    { ...buildFYPayload(prevStartYear), isCurrent: false, isLocked: false },
    { ...buildFYPayload(currentStartYear), isCurrent: true, isLocked: false },
  ]);
}

const getAllFinancialYears = async (req, res) => {
  try {
    await ensureDefaultFinancialYears();
    const years = await FinancialYear.find().sort({ startDate: -1 }).lean();
    return res.status(200).json({ success: true, data: years });
  } catch (error) {
    console.error("Error fetching financial years:", error);
    return res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

const createFinancialYear = async (req, res) => {
  try {
    const startYear = parseInt(req.body.startYear, 10);
    if (!startYear || startYear < 2000 || startYear > 2100) {
      return res.status(400).json({ success: false, message: "Valid startYear (e.g. 2026) is required" });
    }
    const payload = buildFYPayload(startYear);
    const exists = await FinancialYear.findOne({ yearCode: payload.yearCode }).lean();
    if (exists) {
      return res.status(400).json({ success: false, message: `${payload.displayName} already exists` });
    }
    const fy = await FinancialYear.create({ ...payload, isCurrent: false, isLocked: false });
    return res.status(201).json({ success: true, message: `${payload.displayName} created`, data: fy });
  } catch (error) {
    console.error("Error creating financial year:", error);
    return res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

const setActiveFinancialYear = async (req, res) => {
  try {
    const { id } = req.params;
    const fy = await FinancialYear.findById(id);
    if (!fy) return res.status(404).json({ success: false, message: "Financial Year not found" });

    await FinancialYear.updateMany({}, { $set: { isCurrent: false } });
    fy.isCurrent = true;
    await fy.save();

    return res.status(200).json({ success: true, message: `${fy.displayName} set as active`, data: fy });
  } catch (error) {
    console.error("Error activating financial year:", error);
    return res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

const toggleLockFinancialYear = async (req, res) => {
  try {
    const { id } = req.params;
    const fy = await FinancialYear.findById(id);
    if (!fy) return res.status(404).json({ success: false, message: "Financial Year not found" });

    fy.isLocked = !fy.isLocked;
    fy.lockedAt = fy.isLocked ? new Date() : null;
    await fy.save();

    return res.status(200).json({
      success: true,
      message: `${fy.displayName} ${fy.isLocked ? "locked" : "unlocked"}`,
      data: fy,
    });
  } catch (error) {
    console.error("Error toggling financial year lock:", error);
    return res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

module.exports = {
  getAllFinancialYears,
  createFinancialYear,
  setActiveFinancialYear,
  toggleLockFinancialYear,
};
