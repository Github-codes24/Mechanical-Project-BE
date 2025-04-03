const mongoose = require('mongoose');
 
const referralPointsSchema = new mongoose.Schema({
    points: {
        type: Number,
        required: true,
    },
    ruppes:{
        type:Number,
        required : true
    }
},{ timestamps: true });
 
const ReferralPoints = mongoose.model('ReferralPoints', referralPointsSchema);
 
module.exports = ReferralPoints;