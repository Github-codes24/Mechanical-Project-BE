const mongoose = require("mongoose");
require("dotenv").config();

async function check() {
  await mongoose.connect(process.env.MONODB_URL);
  const User = require("../models/userModel");
  const KYC = require("../models/kycModel");

  const approvedUserIds = await KYC.distinct("userId", { status: /^approved$/i });
  const count = await User.countDocuments({ _id: { $in: approvedUserIds }, isBlock: false });
  console.log("APPROVED_ACTIVE_CUSTOMERS_IN_DROPDOWN:", count);

  const pendingUserIds = await KYC.distinct("userId", { status: /^pending$/i });
  const pendingCount = await User.countDocuments({ _id: { $in: pendingUserIds }, isBlock: false });
  console.log("PENDING_CUSTOMERS_EXCLUDED:", pendingCount);

  const blockedCount = await User.countDocuments({ isBlock: true });
  console.log("BLOCKED_CUSTOMERS_EXCLUDED:", blockedCount);

  await mongoose.disconnect();
}

check().catch(console.error);
