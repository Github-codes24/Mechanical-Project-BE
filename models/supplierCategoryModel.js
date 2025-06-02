const mongoose = require('mongoose');
 
const supplierCategorySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    unique: true,
  }
}, { timestamps: true });

const SupplierCategory = mongoose.model('supplierCategory', supplierCategorySchema);
 
module.exports = SupplierCategory