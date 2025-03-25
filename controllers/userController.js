const User = require("../models/userModel");
const verifyLocation = require("../utils/validateLocation");
const referralCodes = require("referral-codes");

 

// Create User
exports.registerUser = async (req, res) => {
  const { userId, mpin } = req.body;
 
  if (!userId || !mpin) {
    return res.status(400).json({ message: "userId and mpin are required", success: false });
  }
 
  try {
    const existingUser = await User.findOne({ userId });
    if (existingUser) {
      return res.status(400).json({ success: false, message: "UserId already exists", success: false });
    }
    // Generate a referral code
    const referralCode = referralCodes.generate({
      length: 8, // Length of referral code
      count: 1,  // Generate one code
    })[0]; // Get the first code from the array
    const newUser = new User({ userId, mpin });
    await newUser.save();
 
    // Save referral code in ReferralModel
    const newReferral = new Referral({ userId, referralCode });
    await newReferral.save();
 
    res.status(201).json({ message: "User created successfully", data: newUser, success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Login User
exports.loginUser = async (req, res) => {
  const { userId, mpin } = req.body;

  if (!userId || !mpin) {
    return res.status(400).json({ message: "userId and mpin are required",success:false });
  }

  try {
    const user = await User.findOne({ userId, mpin });
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials",success:false });
    }

    res.status(200).json({ message: "Login successful", data: user,success:true });
  } catch (error) {
    res.status(500).json({ message: error.message,success:false });
  }
};

// Update User (excluding userId & mpin)
exports.updateUser = async (req, res) => {
  const { userId } = req.params;
  const {fullName,gender, email,address,bio,phone} = req.body;  
  const image =   req.files?.image? req.files?.image[0].path : null;

  try {
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: "User not found",success:false }); 
    }

 if(fullName){
    user.fullName = fullName;
    }

 if(gender){
  const validGender = ['male','female','other'].includes(gender.toLowerCase());
  if(!validGender){
    return res.status(400).json({ message : "Invalid gender",success:false });
  }
    user.gender=gender.toLowerCase();
 }

    if(email){ 

    const catchEmail = email.split('@');
    if(catchEmail.length !== 2){
      return res.status(400).json({ message: "Invalid email address",success:false });
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid email format." });
    }
     const validEmail =
    await User
    .findOne({ email });
    if(validEmail){
      return res.status(400).json({ message: "Email already exists",success:false });
    }
      user.email = email;

    }

 if(phone){
    const phoneRegex = /^[0-9]{10}$/;
    if (!phone || !phoneRegex.test(phone)) {
      return res.status(400).json({
        success: false,
        message: "Phone number must be exactly 10 digits.",
      });
    }
    const validPhone = await User
    .findOne({ phone });
    if(validPhone){
      return res.status(400).json({ message: "Phone number already exists",success:false });
    }
    user.phone = phone;
    }

    if(image){
      user.image = image;
    }   
    if(address){
      const isValidLocation = await verifyLocation(address.trim())
       
      if(!isValidLocation){
        return res.status(400).json({
          message:'invalid location',
          success:false,
        })
      }
      user.address = address;
    }
    if(bio){
      user.bio = bio;
    }
    const updatedUser = await user.save();
    res.status(200).json({ message: "User updated successfully", success:true, data: updatedUser });
  } catch (error) {
    res.status(500).json({success:false, message: error.message });
  }
};
exports.getUserById = async (req, res) => {
  try {
      const { userId } = req.params;

      const user = await User.findById(userId);
      if (!user) {
          return res.status(404).json({ message: 'User not found',success:false });
      }

      res.status(200).json({data:user,success:true,message:'User found'});
  } catch (error) {
      res.status(500).json({ message: 'Server error', error ,success:false});
  }
};
