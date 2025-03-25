const express = require('express');
const { 
    getTotalRewardsAndHistory,
    getRedeemedRecords,
    redeemReferralReward,
    calculateRedeemedPoints,
    getAdminRedeemRecords,
    updateAdminRedeemRecords } = require('../controllers/referralController');
 
const referralRouter = express.Router();
const adminRedeemedRouter = express.Router();
 
referralRouter.get("/history-points/:userId", getTotalRewardsAndHistory);
referralRouter.post("/amount-calculate/:referralId", calculateRedeemedPoints);
referralRouter.get("/redeemed-records/:userId", getRedeemedRecords);
referralRouter.post("/redeem/:referralId", redeemReferralReward);
 
// Admin Routes
adminRedeemedRouter.get("/redeemed-records", getAdminRedeemRecords);
adminRedeemedRouter.put("/update-redeemed/:redeemId", updateAdminRedeemRecords);
 
module.exports = {referralRouter, adminRedeemedRouter};