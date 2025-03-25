const mongoose = require("mongoose");
 
const historySchema = new mongoose.Schema({
    type: { type: String, enum: ["Added Points", "Bonus Points", "Redeemed Points"], required: true }, 
    points: { type: Number, default: 0, min: 0 }, 
    amount: { type: Number, default: 0, min: 0 }, 
    date: { type: Date, default: Date.now },
});
 
const redeemPointsHistorySchema = new mongoose.Schema({
    type: { type: String, enum: ["Redeemed Points"], required: true }, 
    status: { type: String, enum: ["Pending", "Successful", "Cancelled","Approved"], default: "Pending" },
    points: { type: Number, default: 0, min: 0 }, 
    paymentDetails: {
        bankIfscCode: { 
            type: String, 
            default: "", 
            match: [/^[A-Z]{4}0[A-Z0-9]{6}$/, "Invalid IFSC Code"] 
        },
        accountNumber: { 
            type: String, 
            default: "", 
            match: [/^\d{9,18}$/, "Invalid Account Number"] 
        },
        upiId: { type: String, default: "" },
    },
});
 
const referralSchema = new mongoose.Schema(
    {
        userId: { type: String, required: true, unique: true, index: true },
        referralCode: { type: String, required: true, unique: true, index: true },
        referrer: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
        referredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
        history: [historySchema], 
        redeemPoints: [redeemPointsHistorySchema], 
    },
    { timestamps: true }
);
 
// Virtual property for totalReward calculation (DOES NOT store in DB)
referralSchema.virtual("totalReward").get(function () {
    return this.history.reduce((sum, entry) => sum + entry.points, 0) - 
           this.redeemPoints.reduce((sum, entry) => sum + (entry.status === "Successful" ? entry.points : 0), 0);
});
 
const Referral = mongoose.model("Referral", referralSchema);
module.exports = Referral;