const Product = require("../models/productModel");
const mongoose = require("mongoose");
const User = require("../models/userModel")
 
const addProduct = async (req, res) => {
  try {
    const {
      name,
      price,
      tax,
      category,
      description,
      discount,
      points,
      deliveryCharge,
    } = req.body;
 
    let imageUrl = [];
    if (req.files && req.files.image) {
      imageUrl = req.files.image.map((file) => file.path);
    }
    let videoUrl = [];
    if (req.files && req.files.video) {
      videoUrl = req.files.video.map((file) => file.path);
    }
 
    if (!name || !price || !category) {
      return res
        .status(400)
        .json({ success: false, message: "Missing required fields" });
    }
 
    const priceNumber = parseFloat(price);
    const taxNumber = parseFloat(tax);
    const discountNumber = parseFloat(discount);
    const pointsNumber = parseFloat(points);
 
    const product = new Product({
      name,
      price: priceNumber,
      tax: taxNumber ? taxNumber : 0,
      category,
      description,
      image: imageUrl.length > 0 ? imageUrl : [],
      video: videoUrl.length > 0 ? videoUrl : [],
      discount: discountNumber ? discountNumber : 0,
      points: pointsNumber ? pointsNumber : 0,
      deliveryCharge: deliveryCharge ? parseFloat(deliveryCharge) : 0,
    });
 
    await product.save();
 
    res.status(201).json({
      success: true,
      message: "Product added successfully",
      data: product,
    });
  } catch (error) {
    console.error("Error adding product:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};
 
 
// Get all products
const getProducts = async (req, res) => {
  try {
    const { userId } = req.params;
    const { category, sort, searchTitle, limit = 10, page = 1 } = req.query;
    const currentPage = parseInt(page);

    if (userId) {
      if (!mongoose.Types.ObjectId.isValid(userId)) {
        return res.status(400).json({ success: false, message: "Invalid userId format" });
      }

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({ success: false, message: "User not found" });
      }
    }

    const query = [];

    // Match category filter
    if (category) {
      query.push({ $match: { category } });
    }

    // Search filter
    if (searchTitle) {
      query.push({
        $match: {
          $or: [
            { name: { $regex: searchTitle, $options: "i" } },
            { category: { $regex: searchTitle, $options: "i" } }
          ]
        }
      });
    }

    // Add ratings directly in the aggregation
    query.push(
      {
        $lookup: {
          from: "productreviews",
          localField: "_id",
          foreignField: "productId",
          as: "reviews"
        }
      },
      {
        $addFields: {
          averageRating: {
            $cond: {
              if: { $gt: [{ $size: "$reviews" }, 0] },
              then: { $avg: "$reviews.rating" },
              else: 0
            }
          }
        }
      }
    );

    // Sorting logic
    const sortStage = {};
    if (sort === "lowprice") {
      sortStage.price = 1;
    } else if (sort === "highprice") {
      sortStage.price = -1;
    } else if (sort === "toprated") {
      sortStage.averageRating = -1;
    } else if (sort === "bestoffer") {
      sortStage.discount = -1;
    }

    if (Object.keys(sortStage).length) {
      query.push({ $sort: sortStage });
    }

    // Pagination
    query.push(
      { $skip: (currentPage - 1) * parseInt(limit) },
      { $limit: parseInt(limit) }
    );

    query.push({
      $project: {
        _id: 1,
        name: 1,
        price: 1,
        description: 1,
        image: 1,
        discount: 1,
        points: 1,
      }
    })

    // Fetch products using aggregation
    const products = await Product.aggregate(query);

    // Get total product count
    const totalProducts = await Product.countDocuments(category ? { category } : {});
    const totalPages = Math.ceil(totalProducts / parseInt(limit));

    return res.status(200).json({
      success: true,
      data: products,
      currentPage,
      totalProducts,
      totalPages,
      hasNextPage: currentPage < totalPages,
      hasPrevPage: currentPage > 1,
    });
  } catch (error) {
    console.error("Error fetching products:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

 
// Get product by ID
const getProductById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID" });
    }

    const query = {}

    query.push({
      $addFields : {discountedPrice : {}}
    })
 
    const product = await Product.findById(id);
    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }
 
    res.status(200).json({ success: true, data: product });
  } catch (error) {
    console.error("Error fetching product:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};
 
// Update product
const updateProduct = async (req, res) => {
  try {
    const { id } = req.params;
 
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID" });
    }
 
    const {
      name,
      price,
      tax,
      category,
      description,
      discount,
      points,
      deliveryCharge,
    } = req.body;
 
    const priceNumber = isNaN(parseFloat(price)) ? 0 : parseFloat(price);
    const taxNumber = isNaN(parseFloat(tax)) ? 0 : parseFloat(tax);
    const discountNumber = isNaN(parseFloat(discount))
      ? 0
      : parseFloat(discount);
    const pointsNumber = isNaN(parseFloat(points)) ? 0 : parseFloat(points);
    const deliveryChargeNumber = isNaN(parseFloat(deliveryCharge))
      ? 0
      : parseFloat(deliveryCharge);
 
    // Handle file uploads
    let imageUrl = req.body.image || [];
    if (req.files?.image) {
      imageUrl = req.files.image.map((file) => file.path);
    }
 
    let videoUrl = req.body.video || [];
    if (req.files?.video) {
      videoUrl = req.files.video.map((file) => file.path);
    }
 
    const updatedProduct = await Product.findByIdAndUpdate(
      id,
      {
        name,
        price: priceNumber,
        tax: taxNumber,
        category,
        description,
        image: imageUrl,
        video: videoUrl,
        discount: discountNumber,
        points: pointsNumber,
        deliveryCharge: deliveryChargeNumber,
      },
      { new: true }
    );
 
    if (!updatedProduct) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }
 
    res.status(200).json({
      success: true,
      message: "Product updated successfully",
      data: updatedProduct,
    });
  } catch (error) {
    console.error("Error updating product:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};
 
// Delete product
const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid Product ID" });
    }
 
    const deletedProduct = await Product.findByIdAndDelete(id);
    if (!deletedProduct) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }
 
    res
      .status(200)
      .json({ success: true, message: "Product deleted successfully" });
  } catch (error) {
    console.error("Error deleting product:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};
 
// admin getAllProducts
const getAdminProducts = async (req, res) => {
  try {
    const { searchTitle, limit = 10, page = 1 } = req.query;
    const currentPage = parseInt(page) || 1;
    const pageSize = parseInt(limit) || 10;
    const sort = req.query.sort || "createdAt";
    const sortOrder = parseInt(req.query.sortOrder, 10) || 1;
 
 
    // Initialize aggregation pipeline
    const query = [];
 
    // Search by product name (case-insensitive)
    if (searchTitle) {
      query.push({
        $match: {
          name: { $regex: searchTitle, $options: "i" },
          category: { $regex: searchTitle, $options: "i" },
        },
      });
    }
 
    if(sort === "category"){
      query.push({ $sort: { category: sortOrder } });
    }
    if(sort === "price"){
      query.push({ $sort: { price: sortOrder } });
    }
      if(sort === "name"){
      query.push({ $sort: { name: sortOrder } });
      }
    // Select only the required fields for admin
    query.push({
      $project: {
        _id: 1,
        name: 1,
        description: 1,
        price: 1,
        tax: 1,
        category:1,
      },
    });
 
    // Pagination
    query.push({ $skip: (currentPage - 1) * pageSize });
    query.push({ $limit: pageSize });
 
    // Fetch products
    const products = await Product.aggregate(query)
 
    // Count total products for pagination
    const totalProducts = await Product.countDocuments({});
    const totalPages = Math.ceil(totalProducts / pageSize);
 
    res.status(200).json({
      success: true,
      data: products,
      currentPage,
      totalProducts,
      totalPages,
      hasNextPage: currentPage < totalPages,
      hasPrevPage: currentPage > 1,
    });
  } catch (error) {
    console.error("Error fetching admin products:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};
module.exports = {
  addProduct,
  getProducts,
  getProductById,
  updateProduct,
  deleteProduct,
  getAdminProducts
};