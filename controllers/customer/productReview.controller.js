const Product = require("../../models/productModel");
const User = require("../../models/userModel");
const mongoose = require("mongoose");
const moment = require("moment");
const calculateProductReviewStats = require("../../utils/calculateRating");
const ProductReview = require("../../models/productReviewModel");
const Order = require("../../models/orderModel");
const DummyOrder = require("../../models/dummyOrder");

// Create or Update a Product Review
const createReview = async (req, res) => {
    try {
        const { userId, productId, rating } = req.body;
        const reviewText = req.body.message || req.body.review || req.body.comment;

        if (!userId || !productId || rating === undefined || rating === null || !reviewText) {
            return res.status(400).json({ message: "All fields are required", success: false });
        }

        if (!mongoose.isValidObjectId(productId) || !mongoose.isValidObjectId(userId)) {
            return res.status(400).json({ success: false, message: "Invalid productId or userId format" });
        }

        const product = await Product.findById(productId);
        if (!product) {
            return res.status(400).json({ message: "Product not found", success: false });
        }

        const user = await User.findById(userId);
        if (!user) {
            return res.status(400).json({ message: "User not found", success: false });
        }

        const userObjId = new mongoose.Types.ObjectId(userId);
        const productObjId = new mongoose.Types.ObjectId(productId);

        const purchaseQuery = {
            $and: [
                { $or: [{ userId: userId }, { userId: userObjId }, { userId: String(userId) }] },
                {
                    products: {
                        $elemMatch: {
                            $or: [
                                { productId: productId },
                                { productId: productObjId },
                                { productId: String(productId) }
                            ]
                        }
                    }
                }
            ]
        };

        const order = await Order.findOne(purchaseQuery);
        const dummyOrder = !order ? await DummyOrder.findOne(purchaseQuery) : null;

        if (!order && !dummyOrder) {
            return res.status(400).json({ message: "User has not purchased this product", success: false });
        }

        const existingReview = await ProductReview.findOne({
            userId: { $in: [userId, userObjId] },
            productId: { $in: [productId, productObjId] }
        });

        let savedReview;
        let isNew = false;
        if (existingReview) {
            existingReview.rating = Number(rating);
            existingReview.message = String(reviewText);
            savedReview = await existingReview.save();
        } else {
            isNew = true;
            const newReview = new ProductReview({
                userId,
                productId,
                rating: Number(rating),
                message: String(reviewText),
            });
            savedReview = await newReview.save();
        }

        const stats = await calculateProductReviewStats(productId);

        return res.status(isNew ? 201 : 200).json({
            success: true,
            message: isNew ? "Review added successfully!" : "Review updated successfully!",
            review: {
                ...savedReview.toObject(),
                review: savedReview.message
            },
            averageRating: stats.averageRating,
            reviewCount: stats.reviewCount
        });
    } catch (error) {
        console.error("Error creating review:", error.message);
        return res.status(500).json({ success: false, message: "Internal Server Error" });
    }
};

// Update an Existing Product Review
const updateReview = async (req, res) => {
    try {
        const { id } = req.params;
        const { rating, message, review, comment } = req.body;
        const reviewText = message || review || comment;

        if (!id) {
            return res.status(400).json({ message: "id is required", success: false });
        }

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({ success: false, message: "Invalid review ID format" });
        }

        const existingReview = await ProductReview.findById(id);
        if (!existingReview) {
            return res.status(404).json({ message: "Review not found", success: false });
        }

        if (rating !== undefined && rating !== null) existingReview.rating = Number(rating);
        if (reviewText) existingReview.message = String(reviewText);
        await existingReview.save();

        const stats = await calculateProductReviewStats(existingReview.productId);

        return res.status(200).json({
            success: true,
            message: "Review updated successfully!",
            review: {
                ...existingReview.toObject(),
                review: existingReview.message
            },
            averageRating: stats.averageRating,
            reviewCount: stats.reviewCount
        });
    } catch (error) {
        console.error("Error updating review:", error.message);
        return res.status(500).json({ success: false, message: "Internal Server Error" });
    }
};

// Get all reviews for a product
const getAllReviewsByProductId = async (req, res) => {
    try {
        const { productId } = req.params;

        if (!productId) {
            return res.status(400).json({ message: "productId is required", success: false });
        }

        if (!mongoose.isValidObjectId(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid productId format",
            });
        }

        const productObjId = new mongoose.Types.ObjectId(productId);
        const reviews = await ProductReview.find({
            productId: { $in: [productId, productObjId] }
        })
            .populate("userId", "fullName image")
            .sort({ createdAt: -1 });

        const stats = await calculateProductReviewStats(productId);

        if (!reviews.length) {
            return res.status(200).json({
                success: true,
                message: "No reviews found for this product",
                reviews: [],
                averageRating: stats.averageRating || 5.0,
                totalReviews: 0,
                reviewCount: 0
            });
        }

        const formattedReviews = reviews.map((review) => {
            const obj = review.toObject();
            return {
                ...obj,
                review: obj.message,
                timeAgo: moment(review.updatedAt || review.createdAt).fromNow(),
            };
        });

        return res.status(200).json({
            success: true,
            message: "Reviews fetched successfully",
            reviews: formattedReviews,
            averageRating: stats.averageRating,
            totalReviews: stats.reviewCount,
            reviewCount: stats.reviewCount
        });
    } catch (error) {
        console.error("Error fetching reviews:", error);
        return res.status(500).json({ success: false, message: "Internal Server Error" });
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

        const userObjId = new mongoose.Types.ObjectId(userId);
        const productObjId = new mongoose.Types.ObjectId(productId);

        const deletedReview = await ProductReview.findOneAndDelete({
            userId: { $in: [userId, userObjId] },
            productId: { $in: [productId, productObjId] }
        });

        if (!deletedReview) {
            return res.status(404).json({
                success: false,
                message: "Review not found for this user and product",
            });
        }

        const { averageRating, reviewCount } = await calculateProductReviewStats(productId);

        return res.status(200).json({
            success: true,
            message: "Review deleted successfully!",
            averageRating,
            reviewCount,
        });
    } catch (error) {
        console.error("Error deleting review:", error);
        return res.status(500).json({ success: false, message: "Internal Server Error" });
    }
};

module.exports = { createReview, updateReview, getAllReviewsByProductId, deleteReviewByUserId };