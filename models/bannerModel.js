const mongoose = require("mongoose");
 
const bannerSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: ["offer banner", "discount", "other banner"],
      required: true,
    },
    image: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ["published", "unpublished"],
      default: "unpublished",
    },
  },
  { timestamps: true }
);
 
const Banner = mongoose.model("Banner", bannerSchema);
 
module.exports = Banner;