const mongoose = require('mongoose');
 
const kycSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    aadhaarNumber: {
        type: String,
        required: true
    },
    aadhaarFront: {
        type: String, // URL or file path
        required: true
    },
    aadhaarBack: {
        type: String, // URL or file path
        required: true
    },
    location: {
        type: String,
        required: true
    },
    shopPhoto: {
        type: String, // URL or file path
        required: true
    },
    status: {
        type: String,
        enum: ['pending', 'fulfilled', 'rejected'],
        default: 'pending'
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
});
 
const KYC = mongoose.model('KYC', kycSchema);
module.exports = KYC;