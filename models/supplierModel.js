const mongoose = require('mongoose');
 
const supplierSchema = new mongoose.Schema({
    supplier_name: {
        type: String,
        trim: true
    },
    supplier_Mobile: {
        type: String,
        trim: true
    },
    supplier_email: {
        type: String,
        unique: true,
        trim: true
    },
    supplier_address: {
        type: String,
        trim: true
    },
    },{ timestamps: true });
 
const Supplier = mongoose.model('Supplier', supplierSchema);
module.exports =  Supplier 