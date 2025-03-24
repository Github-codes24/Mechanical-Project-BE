const mongoose = require("mongoose");
 
const aboutUsSchema = new mongoose.Schema(
  {
    content: {
      type: String,
    },
    
  },
  { timestamps: true }
);
 
const aboutUsModel = mongoose.model("aboutUs", aboutUsSchema);
 
module.exports = aboutUsModel;