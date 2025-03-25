const Referral = require("../models/referralModel");
 
// Get Total Rewards and Referral History
const getTotalRewardsAndHistory = async (req, res) => {
    try {
        const { userId } = req.params;
 
        if (!userId) {
            return res.status(400).json({ message: "User ID is required", success: false });
        }
 
        const referral = await Referral.findOne({ userId })
            .populate("referredBy") // Populate referredBy details
            .select("referralCode totalReward history referredBy");
 
        if (!referral) {
            return res.status(404).json({ message: "Referral record not found", success: false });
        }
 
        return res.status(200).json({
            message: "Total reward and referral history retrieved successfully",
            data: {
                totalReward: referral.totalReward,
                history: referral.history,
            },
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
        const { reward, bankIfscCode, accountNumber, upiId } = req.body;
 
        // Validate reward amount
        if (!reward || !Number.isInteger(reward) || reward < 100) {
            return res.status(400).json({
                message: "Minimum redeemable amount is 100 points and should be a whole number",
                success: false,
            });
        }
 
        // Find referral
        const referral = await Referral.findById(referralId);
        if (!referral) {
            return res.status(404).json({ message: "Referral not found", success: false });
        }
        const totalReward = referral.history.reduce((sum, entry) => sum + entry.points, 0) -
        referral.redeemPoints.reduce((sum, entry) => sum + (entry.status === "Successful" ? entry.points : 0), 0);
        
        if (totalReward < reward) {
            return res.status(400).json({ message: "Insufficient reward balance", success: false });
        }
 
        referral.redeemPoints.push({
            type: "Redeemed Points",
            status: "Pending",
            points: reward,
            paymentDetails: { bankIfscCode, accountNumber, upiId },
        });
 
        await referral.save();
 
        return res.status(200).json({
            message: "Reward redemption request successful",
            data: { referralId: referral._id, totalReward, redemptionEntry: referral.redeemPoints },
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
 
        if (!Number.isInteger(points) || points < 100) {
            return res.status(400).json({ message: "Minimum redeemable points required is 100", success: false });
        }
 
        const youReceiveAmount = (points / 100) * 10; // Converting points to amount
 
        return res.status(200).json({
            message: "Referral points calculated successfully",
            data: { pointsToBeSell: points, youReceiveAmount },
            success: true,
        });
    } catch (error) {
        console.error("Error calculating referral points:", error);
        return res.status(500).json({ message: "Internal server error", success: false });
    }
 
};
 
// Get Referral Records
const getRedeemedRecords = async (req, res) => {
    try {
        const { userId } = req.params;
 
        if (!userId) {
            return res.status(400).json({ message: "User ID is required", success: false });
        }
 
        const referral = await Referral.findOne({ userId })
            .populate("referredBy") // Populate referredBy details
            .select("redeemPoints");
 
        if (!referral) {
            return res.status(404).json({ message: "Referral record not found", success: false });
        }
 
        return res.status(200).json({
            message: "Redeemed records retrieved successfully",
            data: {
                redeemPoints: referral.redeemPoints,
            },
            success: true,
        });
    } catch (error) {
        console.error("Error fetching redeemed records:", error);
        return res.status(500).json({ success: false, message: "Internal Server Error" });
    }
};
 
// Get Admin Redeem Records
const getAdminRedeemRecords = async (req, res) => {
    try {
        let { page, limit } = req.query;
        page = parseInt(page) || 1;
        limit = parseInt(limit) || 10;
        const skip = (page - 1) * limit;
 
        const referrals = await Referral.find()
            .populate({ path: "referrer", model: "User", select: "fullName email phone" })
            .populate({ path: "referredBy", model: "User", select: "fullName email phone" }) // Populate referredBy details
            .skip(skip)
            .limit(limit)
            .lean();
        
        const totalRecords = await Referral.countDocuments();
 
        return res.json({
            totalRecords,
            currentPage: page,
            totalPages: Math.ceil(totalRecords / limit),
            referrals: referrals.map(referral => ({
                userId: referral.userId,
                totalPoints: referral.totalReward,
                redeemHistory: referral.redeemPoints,
                referrer: referral.referrer, // Includes fullName, email, phone
                referredBy: referral.referredBy, // Includes fullName, email, phone
            })),
        });
    } catch (error) {
        console.error("Error fetching admin redeemed records:", error);
        return res.status(500).json({ success: false, message: "Internal Server Error" });
    }
};

const updateAdminRedeemRecords = async (req, res) => {
    try{
        const { redeemId } = req.params;
        const { status } = req.body;
 
        if (!redeemId || !status) {
            return res.status(400).json({ message: "Redeem ID and status are required", success: false });
        }
 
        const updatedRecord = await Referral.updateOne(
            { "redeemPoints._id": redeemId },
            { $set: { "redeemPoints.$.status": status } }
        );
 
        if (updatedRecord.modifiedCount === 0) {
            return res.status(404).json({ message: "Redeem record not found", success: false });
        }
 
        return res.status(200).json({
            message: "Redeem record updated successfully",
            success: true,
        });
    }catch(error){
        console.error("Error updating admin redeemed records:", error);
        return res.status(500).json({ success: false, message: "Internal Server Error" });
    }
};
 
 
module.exports = {
    getTotalRewardsAndHistory,
    getRedeemedRecords,
    redeemReferralReward,
    calculateRedeemedPoints,
    getAdminRedeemRecords,
    updateAdminRedeemRecords,
};