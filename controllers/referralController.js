const mongoose = require("mongoose");
const Referral = require("../models/referralModel");
 
// Get Total Rewards and Referral History
const getTotalRewardsAndHistory = async (req, res) => {
    try {
        const { userId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({ message: "Invalid User ID", success: false });
        }
 
        const referral = await Referral.findOne({ userId })
            .select("referralCode history redeemHistory")
            .lean();
 
        if (!referral) {
            return res.status(404).json({ message: "Referral record not found", success: false });
        }
 
        // Ensure history and redeemHistory are arrays to avoid TypeError
        const history = referral.history || [];
        const redeemHistory = referral.redeemHistory || [];
 
        referral.totalReward = history.reduce((sum, entry) => sum + entry.points, 0) -
            redeemHistory.reduce((sum, entry) => sum + (entry.status === "Successful" ? entry.points : 0), 0);
 
        return res.status(200).json({
            message: "Total reward and referral history retrieved successfully",
            data: referral,
            success: true,
        });
    } catch (error) {
        console.error("Error fetching total rewards and referral history:", error);
        return res.status(500).json({ message: "Internal server error", success: false });
    }
};
 
// Redeem Referral Reward
const redeemReferralReward = async (req, res) => {
    try {
        const { referralId } = req.params;
        const { reward, bankIfscCode, accountNumber, upiId, cardNumber, cardHolderName, expiryDate, cvv } = req.body;
 
        // Validate referralId
        if (!mongoose.Types.ObjectId.isValid(referralId)) {
            return res.status(400).json({ message: "Invalid Referral ID", success: false });
        }
 
        // Validate reward amount (minimum 100 points)
        if (!reward || typeof reward !== "number" || reward < 100) {
            return res.status(400).json({ message: "Minimum redeemable amount is 100 points", success: false });
        }
 
        // Fetch referral data
        const referral = await Referral.findById(referralId);
        if (!referral) {
            return res.status(404).json({ message: "Referral not found", success: false });
        }
 
        // Calculate total redeemable points
        const totalReward = (referral.history || []).reduce((sum, entry) => sum + entry.points, 0) -
            (referral.redeemHistory || []).reduce((sum, entry) => sum + (entry.status === "Successful" ? entry.points : 0), 0);
 
        // Check if user has enough points to redeem
        if (totalReward < reward) {
            return res.status(400).json({ message: "Insufficient reward balance", success: false });
        }
 
        // Validate at least one payment method
        if (!bankIfscCode && !accountNumber && !upiId && !cardNumber) {
            return res.status(400).json({ message: "At least one payment method is required", success: false });
        }
 
        // Prepare payment details
        const paymentDetails = {};
        if (bankIfscCode) paymentDetails.bankIfscCode = bankIfscCode;
        if (accountNumber) paymentDetails.accountNumber = accountNumber;
        if (upiId) paymentDetails.upiId = upiId;
        if (cardNumber && cardHolderName && expiryDate && cvv) {
            paymentDetails.cardNumber = cardNumber;
            paymentDetails.cardHolderName = cardHolderName;
            paymentDetails.expiryDate = expiryDate;
            paymentDetails.cvv = cvv;
        }
 
        // Create redemption entry
        const redemptionEntry = {
            type: "Redeemed Points",
            status: "Pending",
            points: reward,
            paymentDetails,
        };
 
        // Ensure redeemHistory exists
        if (!Array.isArray(referral.redeemHistory)) {
            referral.redeemHistory = [];
        }
 
        // Push redemption entry and save
        referral.redeemHistory.push(redemptionEntry);
        await referral.save();
 
        return res.status(200).json({
            message: "Reward redemption request successful",
            data: { totalReward, redemptionEntry },
            success: true,
        });
    } catch (error) {
        console.error("Error redeeming referral reward:", error);
        return res.status(500).json({ message: "Internal server error", success: false });
    }
};
 
// Calculate Redeemed Points (Based on ₹ Amount)
const calculateRedeemedPoints = async (req, res) => {
    try {
        const { points } = req.body;
        if (!points || typeof points !== "number" || points < 100) {
            return res.status(400).json({ message: "Minimum redeemable points required is 100", success: false });
        }
 
        const youReceiveAmount = (points / 100) * 10;
        return res.status(200).json({
            message: "Referral points calculated successfully",
            data: { points, youReceiveAmount },
            success: true,
        });
    } catch (error) {
        console.error("Error calculating referral points:", error);
        return res.status(500).json({ message: "Internal server error", success: false });
    }
};
 
// Get Redeemed Records for a User
const getRedeemedRecords = async (req, res) => {
    try {
        const { userId } = req.params;
 
        // Validate userId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({ message: "Invalid User ID", success: false });
        }
 
        // Fetch referral record with redeemHistory
        const referral = await Referral.findOne({ userId })
            .select("redeemHistory")
            .lean();
 
        if (!referral) {
            return res.status(404).json({ message: "Referral record not found", success: false });
        }
 
        // Ensure redeemHistory is an array
        const redeemedRecords = Array.isArray(referral.redeemHistory) ? referral.redeemHistory : [];
 
        if (redeemedRecords.length === 0) {
            return res.status(404).json({
                message: "No redeemed records found",
                data: [],
                success: false,
            });
        }
 
        return res.status(200).json({
            message: "Redeemed records retrieved successfully",
            data: redeemedRecords,
            success: true,
        });
    } catch (error) {
        console.error("Error fetching redeemed records:", error);
        return res.status(500).json({ message: "Internal server error", success: false });
    }
};
 
// Update Admin Redeem Records
const updateAdminRedeemRecords = async (req, res) => {
    try {
        const { redeemId } = req.params;
        const { status } = req.body;
 
        // Validate redeemId
        if (!mongoose.Types.ObjectId.isValid(redeemId)) {
            return res.status(400).json({ message: "Invalid Redeem ID", success: false });
        }
 
        // Validate status
        const validStatuses = ["Pending", "Successful", "Reject", "Approved"];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ message: "Invalid status", success: false });
        }
 
        // Find the referral document that contains the redeemId
        const referral = await Referral.findOne({ "redeemHistory._id": redeemId });
 
        if (!referral) {
            return res.status(404).json({ message: "Redeem record not found", success: false });
        }
 
        // Update the specific redeem record inside the redeemHistory array
        const redeemEntry = referral.redeemHistory.id(redeemId);
        if (!redeemEntry) {
            return res.status(404).json({ message: "Redeem entry not found", success: false });
        }
 
        redeemEntry.status = status;
 
        // Save the updated document
        await referral.save();
 
        return res.status(200).json({
            message: "Redeem record updated successfully",
            success: true,
            data: redeemEntry,
        });
    } catch (error) {
        console.error("Error updating admin redeemed records:", error);
        return res.status(500).json({ message: "Internal server error", success: false });
    }
};
 
// Get All Redeem Records to show to Admin Panel
const adminGetRedeemRecords = async (req, res) => {
    try {
        // Fetch referrals that have at least one redeem history entry
        const referrals = await Referral.find({ redeemHistory: { $exists: true, $ne: [] } })
            .populate("userId", "fullName email phone") // Populate user details
            .select("totalPoints redeemPoints redeemHistory") // Select relevant fields
            .lean({ virtuals: true }); // Include virtual fields like totalReward
 
        if (!referrals.length) {
            return res.status(404).json({ message: "No redeem requests found", success: false });
        }
 
        return res.status(200).json({
            message: "All referral records with redeem requests retrieved successfully",
            success: true,
            data: referrals,
        });
    } catch (error) {
        console.error("Error fetching referral records and redeem points:", error);
        return res.status(500).json({ message: "Internal server error", success: false });
    }
};
 
// Get Single Redeem Record for Admin
const getSingleRedeemRecord = async (req, res) => {
    try {
        const { redeemId } = req.params;
 
        // Validate redeemId
        if (!mongoose.Types.ObjectId.isValid(redeemId)) {
            return res.status(400).json({ message: "Invalid Redeem ID", success: false });
        }
 
        // Find referral containing the specific redeemHistory entry
        const referral = await Referral.findOne(
            { "redeemHistory._id": redeemId },
            {
                userId: 1,
                totalPoints: 1,
                redeemPoints: 1,
                redeemHistory: { $elemMatch: { _id: redeemId } } // Fetch only the specific redeem entry
            }
        ).populate("userId", "fullName email phone").lean();
 
        if (!referral || !referral.redeemHistory.length) {
            return res.status(404).json({ message: "Redeem record not found", success: false });
        }
 
        return res.status(200).json({
            message: "Redeem record retrieved successfully",
            success: true,
            data: {
                user: referral.userId, // User details
                totalPoints: referral.totalPoints,
                redeemPoints: referral.redeemPoints,
                redeemRecord: referral.redeemHistory[0], // Extract the single redeem entry
            },
        });
    } catch (error) {
        console.error("Error fetching redeem record:", error);
        return res.status(500).json({ message: "Internal server error", success: false });
    }
};
 
 
module.exports = {
    getTotalRewardsAndHistory,
    getRedeemedRecords,
    redeemReferralReward,
    calculateRedeemedPoints,
    updateAdminRedeemRecords,
    adminGetRedeemRecords,
    getSingleRedeemRecord
};