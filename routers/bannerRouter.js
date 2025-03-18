const express = require("express");
 
const { storage } = require("../utils/cloudinary");
const multer = require("multer");
const { createBanner, updateBanner, getAllBanners, getBannerById, deleteBannerById, getBannersByCategory } = require("../controllers/bannerController");
const upload = multer({ storage });
 
const bannerRouter = express.Router();
 
bannerRouter.post("/addBanner", upload.single("image"), createBanner);
bannerRouter.put("/:bannerId", upload.single("image"), updateBanner);
bannerRouter.get("/getAllBanners", getAllBanners);
bannerRouter.get("/:bannerId", getBannerById);
bannerRouter.delete("/:bannerId", deleteBannerById);
bannerRouter.get("/category", getBannersByCategory);
 
module.exports = bannerRouter;