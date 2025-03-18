const mongoose = require("mongoose");
 
const ProductReviewSchema = new mongoose.Schema({
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Product",
    required: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  rating: {
    type: Number,
    required: true,
    min: 1, 
    max: 5,  
  },
  message: {
    type: String,
    required: true,
  },
}, { timestamps: true }); 
 
module.exports = mongoose.model("ProductReview", ProductReviewSchema);