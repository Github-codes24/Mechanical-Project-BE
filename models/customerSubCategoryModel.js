const mongoose = require('mongoose');

const subCategorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true,
    },
    categoryName: {
      type: String,
      required: true,
      trim: true,
    },
    image: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

// Compound index to ensure subcategory names are unique per category (case-insensitive handling in controller)
subCategorySchema.index({ categoryId: 1, name: 1 });
subCategorySchema.index({ categoryName: 1 });

const SubCategory = mongoose.model('SubCategory', subCategorySchema);

module.exports = SubCategory;

