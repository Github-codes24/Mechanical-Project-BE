const { v2: cloudinary } = require("cloudinary");
const { CloudinaryStorage } = require("multer-storage-cloudinary");
const dotenv = require("dotenv");
dotenv.config();

cloudinary.config({
  cloud_name: process.env.CLOUD_NAME,
  api_key: process.env.CLOUD_API_KEY,
  api_secret: process.env.CLOUD_API_SECRET,
});

const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: async (req, file) => {
    const mimetype = file && file.mimetype ? file.mimetype : "";
    const fileType = mimetype.split("/")[0] || "image"; // default to 'image'
    const extension = (mimetype.split("/")[1] || "jpg").toLowerCase();

    return {
      folder: "Mechanical-App-Project",
      resource_type: fileType,
      format: extension,
      use_filename: true,
      unique_filename: true, // ensure new uploaded image is used
      transformation:
        fileType === "image"
          ? [
              { width: 1000, crop: "limit" }, // avoid upscaling
              { quality: "auto" },
              { fetch_format: "auto" },
            ]
          : undefined, // apply video transformations at delivery time
    };
  },
});

module.exports = { cloudinary, storage };
