const mongoose = require('mongoose');

const brandSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    // Primary / Legacy category field (first category selected)
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      default: null,
    },
    categoryName: {
      type: String,
      default: '',
      trim: true,
    },
    // Array of Category ObjectIds for multi-category support
    categoryIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Category',
      },
    ],
    // Array of Category detailed objects for fast lookup and display
    categories: [
      {
        _id: false,
        categoryId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Category',
        },
        categoryName: {
          type: String,
          trim: true,
        },
      },
    ],
    image: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

// Indexes for fast querying
brandSchema.index({ categoryIds: 1, name: 1 });
brandSchema.index({ categoryId: 1, name: 1 });
brandSchema.index({ name: 1 });

const Brand = mongoose.model('Brand', brandSchema);

module.exports = Brand;

