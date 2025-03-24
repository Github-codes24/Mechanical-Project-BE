 
const mongoose = require("mongoose");
const Banner = require("../models/bannerModel");
 
// Create Banner
const createBanner = async (req, res) => {
  try {
    const { category, status } = req.body;
 
    const image = req.files?.image? req.files?.image[0].path : null;
    if (!category || !image) {
      return res.status(400).json({ success: false, message: "Category and image are required" });
    }
    const isValidCategory = ["offer banner", "discount", "other banner"].includes(category.toLowerCase())
    if(!isValidCategory){
      return res.status(400).json({
        message:'invalid category',
        success:false,
      })
    }
    if(status){
      const isValidStatus =  ["published", "unpublished"].includes(status.toLowerCase())
      if(!isValidStatus){
        return res.status(400).json({
          message:'invalid status',
          success:false,
        })
      }
    }
    
    const newBanner = new Banner({ category:category.toLowerCase(), image, status: status ? status.toLowerCase() : "unpublished"  });
    await newBanner.save();
 
    res.status(201).json({ success: true, message: "Banner created successfully", data: newBanner });
  } catch (error) {
    console.error("Error creating banner:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};
 
// Update Banner
const updateBanner = async (req, res) => {
  try {
    const { bannerId } = req.params;
    let { category, status } = req.body;
    const image = req.file ? req.file.path : undefined;
 
    if (!mongoose.isValidObjectId(bannerId)) {
      return res.status(400).json({ success: false, message: "Invalid banner ID" });
    }

    if(category){
      const isValidCategory = ["offer banner", "discount", "other banner"].includes(category.toLowerCase())
    if(!isValidCategory){
      return res.status(400).json({
        message:'invalid category',
        success:false,
      })
    }
    category=category.toLowerCase()
    }

    if(status){
      const isValidStatus =  ["published", "unpublished"].includes(status.toLowerCase())
      if(!isValidStatus){
        return res.status(400).json({
          message:'invalid status',
          success:false,
        })
      }
      status = status.toLowerCase()
    }
 
    const updatedBanner = await Banner.findByIdAndUpdate(
      bannerId,
      { category, status, ...(image && { image }) },
      { new: true }
    );
 
    if (!updatedBanner) {
      return res.status(404).json({ success: false, message: "Banner not found" });
    }
 
    res.status(200).json({ success: true, message: "Banner updated successfully", data: updatedBanner });
  } catch (error) {
    console.error("Error updating banner:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};
 
// Get All Banners
const getAllBanners = async (req, res) => {
  try {
    const {limit=10,page=1,searchTitle} = req.query
   const currentPage = parseInt(page)
 
 
   const totalBanners = await Banner.find().sort({ createdAt: -1 }).countDocuments()
   const totalPage = Math.ceil(totalBanners / parseInt(limit));

    const banners = await Banner.find().sort({ createdAt: -1 })
    .skip((page-1) * limit)
    .limit(parseInt(limit));
 
    res.status(200).json({ 
      message:'banners data fethed successfull',
      success: true,
       data: banners,
        totalBanners,
        totalPage,
        currentPage,
        hasNextPage: currentPage < totalPage,
      hasPrevPage: currentPage > 1,});
  } catch (error) {
    console.error("Error fetching banners:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};
 
// Get Banner by ID
const getBannerById = async (req, res) => {
  try {
    const { bannerId } = req.params;
 
    if (!mongoose.isValidObjectId(bannerId)) {
      return res.status(400).json({ success: false, message: "Invalid banner ID" });
    }
 
    const banner = await Banner.findById(bannerId);
    if (!banner) {
      return res.status(404).json({ success: false, message: "Banner not found" });
    }
 
    res.status(200).json({ success: true, data: banner });
  } catch (error) {
    console.error("Error fetching banner:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};
 
// Delete Banner by ID
const deleteBannerById = async (req, res) => {
  try {
    const { bannerId } = req.params;
 
    if (!mongoose.isValidObjectId(bannerId)) {
      return res.status(400).json({ success: false, message: "Invalid banner ID" });
    }
 
    const deletedBanner = await Banner.findByIdAndDelete(bannerId);
    if (!deletedBanner) {
      return res.status(404).json({ success: false, message: "Banner not found" });
    }
 
    res.status(200).json({ success: true, message: "Banner deleted successfully" });
  } catch (error) {
    console.error("Error deleting banner:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};
 
// Get Banners by Category using req.query
const getBannersByCategory = async (req, res) => {
  try {
    const { category } = req.query;
 
    if (!category) {
      return res.status(400).json({ success: false, message: "Category is required" });
    }
 
    const banners = await Banner.find({ category });
    if (!banners.length) {
      return res.status(404).json({ success: false, message: "No banners found for this category",data:[] });
    }
 
    res.status(200).json({ success: true, data: banners });
  } catch (error) {
    console.error("Error fetching banners by category:", error);
    res.status(500).json({ success: false,error, message: "Internal Server Error" });
  }
};
 
 
module.exports = {
  createBanner,
  updateBanner,
  getAllBanners,
  getBannerById,
  deleteBannerById,
  getBannersByCategory,
};