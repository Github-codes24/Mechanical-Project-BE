const mongoose = require("mongoose");

const UserSchema = new mongoose.Schema(
  {
    fullName: String,
    gender: String,
    userId: { type: String, required: true, unique: true, trim: true },
    email: String,
    mpin: { type: String, required: true },
    address: { type: String, trim: true },
    phone: { type: String, trim: true },
    image: String,
    bio: String,
  },
  { timestamps: true }
);

const User = mongoose.model("User", UserSchema);
module.exports = User;