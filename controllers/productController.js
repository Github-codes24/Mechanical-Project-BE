const Product = require("../models/productModel");
const mongoose = require('mongoose')
 
 
const addProduct = async (req, res) => {
  try {
    const { name, price, category, description, discount } = req.body;
    console.log(req.files)
    const image = req.files?.image? req.files?.image[0].path : null;
    console.log(req.body)
 
    if (!name || !price || !category || !image) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }
 
    const priceNumber = parseFloat(price);
    const discountNumber = parseFloat(discount);
    
 
    const product = new Product({
      name,
      price: priceNumber,
      category,
      description,
      image,
      discount: discountNumber?discountNumber:0,
    });
 
    await product.save();
 
    res.status(201).json({ success: true, message: "Product added successfully", data: product });
  } catch (error) {
    console.error("Error adding product:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};
 //get all products
const getProducts = async (req, res) => {
  try {
    const products = await Product.find();
    const {category,isTopRated}=req.query
    res.status(200).json({ success: true, data: products });
  } catch (error) {
    console.error("Error fetching products:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};
 
// get product Id
const getProductById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid Product ID" });
    }
 
    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
 
    res.status(200).json({ success: true, data: product });
  } catch (error) {
    console.error("Error fetching product:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};
 
const updateProduct = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid Product ID" });
    }
 
    const { name, price, category, description, discount } = req.body;
    const image = req.file ? req.file.path : req.body.image;
 
    const updatedProduct = await Product.findByIdAndUpdate(
      id,
      { name, price: parseFloat(price), category, description, image, discount: parseFloat(discount) },
      { new: true }
    );
 
    if (!updatedProduct) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
 
    res.status(200).json({ success: true, message: "Product updated successfully", data: updatedProduct });
  } catch (error) {
    console.error("Error updating product:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};
 
const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid Product ID" });
    }
 
    const deletedProduct = await Product.findByIdAndDelete(id);
    if (!deletedProduct) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
 
    res.status(200).json({ success: true, message: "Product deleted successfully" });
  } catch (error) {
    console.error("Error deleting product:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};
 
module.exports = { addProduct, getProducts, getProductById, updateProduct, deleteProduct };