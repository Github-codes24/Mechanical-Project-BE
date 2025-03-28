const mongoose = require("mongoose");
 
const historySchema = new mongoose.Schema({
    type: {
        type: String,
        enum: ["Added Points", "Bonus Points", "Redeemed Points"],
        required: true
    },
    points: {
        type: Number,
        required: true,
        min: 0
    },
    amount: {
        type: Number,
        min: 0,
        default: 0
    },
    date: {
        type: Date,
        default: Date.now
    }
});
 
const paymentDetailsSchema = new mongoose.Schema({
    bankIfscCode: {
        type: String,
        trim: true,
        match: [/^[A-Z]{4}0[A-Z0-9]{6}$/, "Invalid IFSC Code"]
    },
    accountNumber: {
        type: String,
        trim: true,
        match: [/^\d{9,18}$/, "Invalid Account Number"]
    },
    upiId: {
        type: String,
        trim: true,
        match: [/^[\w.-]+@[\w.-]+$/, "Invalid UPI ID format"]
    },
    cardNumber: {
        type: String,
        trim: true,
        match: [/^\d{16}$/, "Invalid Card Number"]
    },
    cardHolderName: {
        type: String,
        trim: true,
        match: [/^[a-zA-Z\s]+$/, "Invalid Card Holder Name"]
    },
    expiryDate: {
        type: String,
        trim: true,
        match: [/^(0[1-9]|1[0-2])\/\d{2}$/, "Invalid Expiry Date (MM/YY)"]
    },
    cvv: {
        type: String,
        trim: true,
        match: [/^\d{3,4}$/, "Invalid CVV"]
    }
}, { _id: false });
 
const redeemPointsHistorySchema = new mongoose.Schema({
    type: {
        type: String,
        enum: ["Redeemed Points"],
        required: true
    },
    status: {
        type: String,
        enum: ["Pending", "Successful", "Reject", "Approved"],
        default: "Pending"
    },
    points: {
        type: Number,
        required: true,
        min: 0
    },
    paymentDetails: paymentDetailsSchema,
    createdAt: {
        type: Date,
        default: Date.now
    }
});
 
const referralSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        unique: true,
        index: true
    },
    referralCode: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    totalPoints: {
        type: Number,
        default: 0,
        min: 0
    },
    history: [historySchema],
    redeemPoints: {
        type: Number,
        default: 0,
        min: 0
    },
    redeemHistory: [redeemPointsHistorySchema]
}, {
    timestamps: true,
});
 
referralSchema.virtual("totalReward").get(function () {
    const earnedPoints = this.history.reduce((sum, entry) => sum + entry.points, 0);
    const redeemedPoints = this.redeemHistory.reduce((sum, entry) => sum + (entry.status === "Successful" ? entry.points : 0), 0);
    return earnedPoints - redeemedPoints;
});
 
const Referral = mongoose.model("Referral", referralSchema);
module.exports = Referral;