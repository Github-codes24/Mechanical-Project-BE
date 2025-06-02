const mongoose = require("mongoose");
 
const notificationSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    customerTypes: [{
      type: String,
      enum: ["Wholesaler", "Retailer"],
      required: true,
    }],
    readBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
  },
  { timestamps: true }
);
 
const Notification = mongoose.model("Notification", notificationSchema);
module.exports = Notification