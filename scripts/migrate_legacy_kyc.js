const mongoose = require("mongoose");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const User = require("../models/userModel");
const KYC = require("../models/kycModel");

async function migrateLegacyKyc() {
  const mongoUri = process.env.MONODB_URL;
  if (!mongoUri) {
    console.error("MONODB_URL environment variable is missing.");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  console.log("Connected to MongoDB successfully.");

  // Find all users except salesExecutive onboarded ones
  const users = await User.find({
    createdBy: { $ne: "salesExecutive" },
  });

  console.log(`Found ${users.length} legacy/admin/self users to verify.`);

  let updatedKycCount = 0;
  let createdKycCount = 0;
  let updatedUserCount = 0;
  let skippedRejectedCount = 0;

  for (const user of users) {
    const existingKyc = await KYC.findOne({ userId: user._id });

    // Preserve explicitly rejected test accounts (e.g. imran04)
    if (existingKyc && (existingKyc.status || "").toLowerCase() === "rejected") {
      console.log(`Skipping explicitly rejected user: ${user.userId}`);
      skippedRejectedCount++;
      continue;
    }

    if (existingKyc) {
      if ((existingKyc.status || "").toLowerCase() !== "approved") {
        existingKyc.status = "approved";
        await existingKyc.save();
        updatedKycCount++;
      }
    } else {
      const newKyc = new KYC({
        userId: user._id,
        status: "approved",
        location: user.address || null,
      });
      await newKyc.save();
      createdKycCount++;
    }

    if (!user.isKycSubmitted) {
      user.isKycSubmitted = true;
      await user.save();
      updatedUserCount++;
    }
  }

  console.log("\n--- Migration Summary ---");
  console.log(`Updated existing KYCs to 'approved': ${updatedKycCount}`);
  console.log(`Created new 'approved' KYCs: ${createdKycCount}`);
  console.log(`Updated users isKycSubmitted to true: ${updatedUserCount}`);
  console.log(`Skipped rejected accounts: ${skippedRejectedCount}`);

  await mongoose.disconnect();
  console.log("Disconnected from MongoDB.");
}

if (require.main === module) {
  migrateLegacyKyc()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Migration Error:", err);
      process.exit(1);
    });
}

module.exports = migrateLegacyKyc;
