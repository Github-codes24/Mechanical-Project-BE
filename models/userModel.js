const mongoose = require('mongoose');
 
const userSchema = new mongoose.Schema({
    userId: { type: String, unique: true, required: true },
    customerType: { type: String },
    mpin: { type: String, required: true },
    fullName: { type: String },
    address: { type: String },
    gender: { type: String, enum: ['male', 'female', 'other'], default: null }, 
    phone: { type: String },
    email: { type: String },
    bio: { type: String, default: null },
    image: { type: String, default: null },
    isBlock:{type:Boolean,default:false},
    isKycSubmitted:{type:Boolean,default:false},
    totalWithTaxOrdersPendingAmount: { type: Number, default: 0, min: 0 },
    totalWithoutTaxOrdersPendingAmount: { type: Number, default: 0, min: 0 },
}, { timestamps: true });
 
const User= mongoose.model('User', userSchema);
module.exports =  User 