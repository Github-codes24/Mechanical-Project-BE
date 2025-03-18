const ProductReview = require("../models/productReviewModel");
const Product = require("../models/productModel");
const User = require("../models/userModel");
const mongoose = require("mongoose");
const moment = require("moment");
const calculateProductReviewStats = require("../utils/calculateRating");
 
 
// Create or Update a Product Review
const createOrUpdateReview = async (req, res) => {
    try {
        const { userId, productId, rating, message } = req.body;
 
        if (!userId || !productId || !rating || !message) {
            return res.status(400).json({
                message: "All fields are required",
                success: false,
            });
        }
 
        if (!mongoose.isValidObjectId(productId) || !mongoose.isValidObjectId(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid productId or userId format",
            });
        }
 
        const product = await Product.findById(productId);
        if (!product) {
            return res.status(400).json({
                message: "Product not found",
                success: false,
            });
        }
 
        const user = await User.findById(userId);
        if (!user) {
            return res.status(400).json({
                message: "User not found",
                success: false,
            });
        }
 
        let existingReview = await ProductReview.findOne({ userId, productId });
 
        if (existingReview) {
            existingReview.rating = rating || existingReview.rating;
            existingReview.message = message || existingReview.message;
            existingReview.updatedAt = moment().format("YYYY-MM-DD HH:mm:ss");
            await existingReview.save();
        } else {
            existingReview = new ProductReview({
                userId,
                productId,
                rating,
                message,
                createdAt: moment().format("YYYY-MM-DD HH:mm:ss"),
            });
 
            await existingReview.save();
        }
 
        const { averageRating, reviewCount } = await calculateProductReviewStats(productId);
 
        res.status(200).json({
            success:true,
            message: existingReview ? "Review updated successfully!" : "Review added successfully!",
            review: existingReview,
            averageRating,
            reviewCount,
            success: true,
        });
    } catch (error) {
        console.error("Error creating/updating review:", error.message);
        res.status(500).json({ success: false, message: "Internal Server Error" });
    }
};
 
// Get all reviews for a product
const getAllReviewsByProductId = async (req, res) => {
    try {
        const { productId } = req.params;
 
        if (!mongoose.isValidObjectId(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid productId format",
            });
        }
 
        const reviews = await ProductReview.find({ productId })
            .populate("userId", "name")
            .sort({ createdAt: -1 });
 
        if (!reviews.length) {
            return res.status(404).json({
                success: false,
                message: "No reviews found for this product",
            });
        }
 
        res.status(200).json({
            success: true,
            reviews,
        });
    } catch (error) {
        console.error("Error fetching reviews:", error);
        res.status(500).json({ success: false, message: "Internal Server Error" });
    }
};
 
const deleteReviewByUserId = async (req, res) => {
    try {
        const { userId, productId } = req.params;
 
        if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid userId or productId format",
            });
        }
 
   
        const deletedReview = await ProductReview.findOneAndDelete({ userId, productId });
 
        if (!deletedReview) {
            return res.status(404).json({
                success: false,
                message: "Review not found for this user and product",
            });
        }
 
      
        const { averageRating, reviewCount } = await calculateProductReviewStats(productId);
 
        res.status(200).json({
            success: true,
            message: "Review deleted successfully!",
            averageRating,
            reviewCount,
        });
    } catch (error) {
        console.error("Error deleting review:", error);
        res.status(500).json({ success: false, message: "Internal Server Error" });
    }
};
 
 
module.exports = { createOrUpdateReview, getAllReviewsByProductId, deleteReviewByUserId };