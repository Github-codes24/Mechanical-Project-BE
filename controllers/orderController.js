const Product = require("../models/productModel"); 
const Order = require("../models/orderModel");
const { default: mongoose } = require("mongoose");
const User = require("../models/userModel");
 
const createOrder = async (req, res) => {
  try {
    const { userId, products } = req.body;
 
    // Validate required fields
    if (!userId || !products || !Array.isArray(products) || products.length === 0) {
      return res.status(400).json({
        message: "Missing or invalid required fields",
        success: false,
      });
    }
 
    // Validate MongoDB ObjectId for userId
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res
        .status(400)
        .json({ message: "Invalid userId", success: false });
    }
 
    // Check if the user exists
    const userExists = await User.findById(userId);
    if (!userExists) {
      return res
        .status(404)
        .json({ message: "User not found", success: false });
    }
 
    // Calculate total amount
    let totalAmount = 0;
    const items = [];
 
    for (const product of products) {
      const { productId, quantity } = product;
 
      // Validate MongoDB ObjectId for productId
      if (!mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({
          message: `Invalid productId: ${productId}`,
          success: false,
        });
      }
 
      // Fetch product details from the database
      const productDetails = await Product.findById(productId);
      if (!productDetails) {
        return res.status(404).json({
          message: `Product with ID ${productId} not found`,
          success: false,
        });
      }
 
      // Calculate total price for the product
      const productTotal = productDetails.price * quantity;
      totalAmount += productTotal;
 
      // Add product details to the items array
      items.push({
        productId,
        name: productDetails.name,
        price: productDetails.price,
        quantity,
        total: productTotal,
      });
    }
 
    // Create a new order
    const newOrder = new Order({
      userId,
      products,
      totalAmount,
      paidAmount: totalAmount, // Assuming payment is done
      status: "Pending", // Status set to "Paid" since payment is done
      createdAt: new Date(),
    });
 
    // Save the order to the database
    const savedOrder = await newOrder.save();
 
    res.status(201).json({
      message: "Order created successfully",
      order: savedOrder,
      success: true,
    });
  } catch (error) {
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      success: false,
    });
  }
};
 
const orderHistory = async (req, res) => {
    try {
      const { userId } = req.params;
  
      // Validate MongoDB ObjectId for userId
      if (!mongoose.Types.ObjectId.isValid(userId)) {
        return res.status(400).json({
          message: "Invalid userId",
          success: false,
        });
      }
  
      // Check if the user exists
      const userExists = await User.findById(userId);
      if (!userExists) {
        return res.status(404).json({
          message: "User not found",
          success: false,
        });
      }
  
      // Fetch all orders for the user
      const orders = await Order.find({ userId });
  
      res.status(200).json({
        message: "Order history retrieved successfully",
        orders,
        success: true,
      });
    } catch (error) {
      res.status(500).json({
        message: "Internal server error",
        error: error.message,
        success: false,
      });
    }
  };
 
module.exports = {
  createOrder,
  orderHistory,
};