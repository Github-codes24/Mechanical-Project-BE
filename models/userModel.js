const mongoose = require('mongoose');
 
const userSchema = new mongoose.Schema({
    userId: { type: String, unique: true, required: true, trim: true },
    customerType: { type: String, trim: true },
    mpin: { type: String, required: true, trim: true },
    fullName: { type: String, trim: true }, // Shop Name (Mandatory)
    contactPersonName: { type: String, trim: true, default: null }, // Owner / Contact Person Name
    address: { type: String, trim: true }, // Shop Address (Compulsory)
    city: { type: String, trim: true, default: "", index: true }, // City (Compulsory)
    pincode: { type: String, trim: true, default: "" }, // Pincode
    state: { type: String, trim: true, default: "Maharashtra" }, // State
    stateCode: { type: String, trim: true, default: "27" }, // State Code
    gstin: { type: String, trim: true, uppercase: true, default: "URP" }, // Customer GSTIN (or 'URP' for unregistered)
    gender: { 
        type: String, 
        default: null,
    }, // Deprecated / removed from forms
    phone: { type: String, trim: true, default: null }, // Contact Person Number (Optional)
    alternateNumber: { type: String, trim: true, default: null }, // Alternate Contact Number (Optional)
    email: { type: String, trim: true },
    bio: { type: String, default: null },
    image: { type: String, default: null },
    isBlock:{type:Boolean,default:false},
    isKycSubmitted:{type:Boolean,default:false},
    totalWithTaxOrdersPendingAmount: { type: Number, default: 0, min: 0 },
    totalWithoutTaxOrdersPendingAmount: { type: Number, default: 0, min: 0 },
    createdBy: {
        type: String,
        enum: ['self', 'admin', 'salesExecutive', null],
        default: null
    },
    salesExecutiveId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SalesExecutive',
        default: null,
        index: true
    },
    salesExecutiveIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SalesExecutive',
        index: true
    }],
    executiveLocation: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null },
        address: { type: String, default: "" },
        capturedAt: { type: Date, default: null },
    },
    isPhoneVerified: {
        type: Boolean,
        default: false
    },
    refreshToken: {
        type: String,
        default: null,
        select: false
    },
    tokenVersion: {
        type: Number,
        default: 0
    },
}, { timestamps: true });
 
const User= mongoose.model('User', userSchema);
module.exports =  User 