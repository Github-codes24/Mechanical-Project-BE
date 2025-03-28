const express = require('express');
const {
    getTotalRewardsAndHistory,
    getRedeemedRecords,
    redeemReferralReward,
    calculateRedeemedPoints,
    updateAdminRedeemRecords,
    adminGetRedeemRecords,
    getSingleRedeemRecord } = require('../controllers/referralController');
 
const referralRouter = express.Router();
const adminRedeemedRouter = express.Router();
 
// Get total rewards and referral history (for a specific user)
referralRouter.get("/history/:userId", getTotalRewardsAndHistory);
 
// Get redeemed records for a user
referralRouter.get("/redeemed/:userId", getRedeemedRecords);
 
// Redeem referral reward
referralRouter.post("/redeem/:referralId", redeemReferralReward);
 
// Calculate redeemed points conversion
referralRouter.post("/calculate-redeem", calculateRedeemedPoints);
 
// Admin Routes
// Update Admin Redeem Records 
adminRedeemedRouter.put("/redeem/:redeemId", updateAdminRedeemRecords);
 
// Get All Redeem Records to show to Admin Panel
adminRedeemedRouter.get("/redeemed-records", adminGetRedeemRecords);
 
// Get a single redeem record by ID
adminRedeemedRouter.get("/redeemed-records/:redeemId", getSingleRedeemRecord);
 
module.exports = { referralRouter, adminRedeemedRouter };