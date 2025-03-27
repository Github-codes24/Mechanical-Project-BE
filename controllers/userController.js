const Cart = require("../models/cartModel");
const KYC = require("../models/kycModel");
const Order = require("../models/orderModel");
const productReviewModel = require("../models/productReviewModel");
const Referral = require("../models/referralModel");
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
    const newReferral = new Referral({ userId:newUser._id, referralCode });
    await newReferral.save();
 
    res.status(201).json({ message: "User created successfully", data: newUser, success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Login User
exports.loginUser = async (req, res) => {
 
  try {
    const { userId, mpin } = req.body;

    if (!userId || !mpin) {
      return res.status(400).json({ message: "userId and mpin are required",success:false });
    }

    const kyc = await KYC.findOne({ userId });
    if (!kyc) {
      return res.status(401).json({ message: "KYC not submitted",success:false });
    }

    const isKycApproved = kyc.status === "approved";
    if (!isKycApproved) {
      return res.status(401).json({ message: "KYC not approved",success:false });
    }
  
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

// adminAddUser
exports.adminAddUser = async (req, res) => {
  try{
    const {name,userId,mpin,address,aadhaarNumber}= req.body;
    const image = req.files?.image ? req.files?.image[0].path : null;
    const aadhaarFront = req.files['aadhaarFront'] ? req.files['aadhaarFront'][0].path : null;
    const aadhaarBack = req.files['aadhaarBack'] ? req.files['aadhaarBack'][0].path : null;
    const shopPhoto = req.files['shopPhoto'] ? req.files['shopPhoto'][0].path : null; 

    if (!name || !userId || !mpin || !address || !aadhaarNumber  || !aadhaarFront || !aadhaarBack || !shopPhoto) {
      return res.status(400).json({ message: "All fields are  required",success:false });
    }
    const user = await User.findOne({ userId });
    if (user) {
      return res.status(400).json({ message: "UserId already exists",success:false });
    }
    const validAddress = await verifyLocation(address.trim());
    if (!validAddress) {
      return res.status(400).json({ message: "Invalid location",success:false });
    }
    const newUser = new User({ name,userId,mpin,address,image });
    await newUser.save();

    if(!newUser){
      return res.status(400).json({ message: "User not created",success:false });
    }

    const isValidAadhaar = await KYC.findOne({aadhaarNumber});
    if(isValidAadhaar){
      return res.status(400).json({ message: "Aadhaar number already exists",success:false });
    }
    const newKYC = new KYC({ userId:newUser._id, aadhaarFront, aadhaarBack, shopPhoto, aadhaarNumber });
    await newKYC.save();

    if(!newKYC){
      return res.status(400).json({ message: "KYC not created",success:false });
    }

    const referralCode = referralCodes.generate({
      length: 8, // Length of referral code
      count: 1,  // Generate one code
    })[0]; // Get the first code from the array
    const newReferral = new Referral({ userId:newUser._id, referralCode });
    await newReferral.save();
    res.status(201).json({ message: "User created successfully", data:{...newUser.doc,...newKYC.doc},success:true });
  }
  catch{
    consloe.log('error')
    res.status(500).json({ message: 'Server error', error ,success:false});
  }
}

exports.getAllUsers = async (req, res) => {
  try {
      const page = parseInt(req.query.page) || 1;  
      const limit = parseInt(req.query.limit) || 10; 
      const searchTitle = req.query.searchTitle || '';
      const skip = (page - 1) * limit;

      const query = {};
      if (searchTitle) {
        query.$or = [
          { userId: { $regex: searchTitle, $options: 'i' } },
          { fullName: { $regex: searchTitle, $options: 'i' } },
          { email: { $regex: searchTitle, $options: 'i' } },
          { phone: { $regex: searchTitle, $options: 'i' } },
        ]
      }

      const users = await User.find(query).skip(skip).limit(limit);
      const totalUsers = await User.countDocuments();

      res.status(200).json({
          page,
          totalPages: Math.ceil(totalUsers / limit),
          totalUsers,
          users,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
      });
  } catch (error) {
      res.status(500).json({ message: 'Server error', error });
  }
};

// Get a user by ID
exports.getAdminUserById = async (req, res) => {
  try {
      const { userId } = req.params;

      const user = await User.findOne({ userId });
      if (!user) {
          return res.status(404).json({ message: 'User not found',success:false });
      }

      const kyc = await KYC.findOne({ userId });
      

      res.status(200).json({ data : {...user.doc,...kyc.doc},success:true,message:'User data fetch successfull' });
  } catch (error) {
      res.status(500).json({ message: 'Server error', error });
  }
};


// Update a user by ID and optionally update KYC status
exports.adminUpdateUser = async (req, res) => {
  try {
      const { userDocId } = req.params;
      const {
        userId,
          mpin,
          fullName,
          address,
          gender,
          phone,
          email,
          bio,
          isBlock,
          kycStatus // Extract KYC status separately
      } = req.body;

      const image = req.files?.image ? req.files?.image[0].path : null;

      // Create an object with only the fields that are provided in the request
      let updateFields = {};
      if (mpin !== undefined) updateFields.mpin = mpin;
      if(userId !== undefined){
        const existingUser = await User.findOne({ userId });
        if (existingUser) {
          return res.status(400).json({ message: 'UserId already exists',success:false });
      }
        updateFields.userId = userId;
      } 
      if (fullName !== undefined) updateFields.fullName = fullName;
      if (address !== undefined) {
          const isValidLocation = await verifyLocation(address.trim());
          if (!isValidLocation) {
              return res.status(400).json({ message: 'Invalid location',success:false });
          }
          updateFields.address = address;
      }
      if (gender !== undefined){
         const validGender = ["male","female","other"].includes(gender.toLowerCase());
         if(!validGender){
           return res.status(400).json({
            message:'invalid gender',
            success:false,
           })
         }
      }
      if (phone !== undefined)  {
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
        updateFields.phone = phone;
      }
      if (email !== undefined){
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
        updateFields.email = email;
      }
      if (bio !== undefined) updateFields.bio = bio;
      if (image !== undefined) updateFields.image = image;
      if (isBlock !== undefined) updateFields.isBlock = isBlock;

      // Update user details only if at least one field is provided
      let updatedUser = null;
      if (Object.keys(updateFields).length > 0) {
          updatedUser = await User.findByIdAndUpdate(userDocId, updateFields, { new: true });
          if (!updatedUser) {
              return res.status(404).json({ message: 'User not found',success:false });
          }
      }

      // If kycStatus is provided, update KYC status
      let updatedKYC = null;
      if (kycStatus !== undefined) {
          const validKYCStatus = ['pending', 'approved', 'rejected'].includes(kycStatus);
          if (!validKYCStatus) {
              return res.status(400).json({ message: 'Invalid KYC status',success:false });
          }
          updatedKYC = await KYC.findOneAndUpdate(
              { userId },
              { status: kycStatus, updatedAt: Date.now() },
              { new: true }
          );

          if (!updatedKYC) {
              return res.status(404).json({ message: 'KYC record not found for this user',suceess:false });
          }
      }

      res.status(200).json({ 
          message: 'User updated successfully', 
          user: updatedUser ,
          kyc: updatedKYC,
          success:true
      });

  } catch (error) {
      res.status(500).json({ message: 'Server error', error,success:false });
  }
};

// Delete a user by ID
exports.deleteUser = async (req, res) => {
  try {
      const { userId } = req.params;

      await productReviewModel.deleteMany({ userId });
      await Cart.deleteOne({ userId });
      await KYC.findOneAndDelete({ userId });
      await Referral.findOneAndDelete({ userId });
      await Order.deleteMany({ userId });
      const deletedUser = await User.findByIdAndDelete(userId);
    
      if (!deletedUser) {
          return res.status(404).json({ message: 'User not found',success:false });
      }

      res.status(200).json({ message: 'User deleted successfully',success:false });
  } catch (error) {
      res.status(500).json({ message: 'Server error', error ,success:false});
  }
};

exports.submitKYC = async (req, res) => {
  try {
      const { location,userId,aadhaarNumber } = req.body;

      // Check if the user exists
      const user = await User.findById(userId);
      if (!user) {
          return res.status(404).json({ message: 'User not found' ,success:false});
      }

      // Check if KYC already exists
      const existingKYC = await KYC.findOne({userId});
      if (existingKYC) {
          return res.status(400).json({ message: 'KYC already submitted for this user',success:false });
      }

      if(req.files.length < 3){
        return res.status(400).json({ message: 'Please upload all required documents',success:false });
      }

      const exitsAdharNumber = await KYC.findOne({aadhaarNumber});
      if(exitsAdharNumber){
        return res.status(400).json({ message: 'Aadhaar number already exists',success:false });
      }
  

      const aadhaarFront = req.files['aadhaarFront'] ? req.files['aadhaarFront'][0].path : null;
      const aadhaarBack = req.files['aadhaarBack'] ? req.files['aadhaarBack'][0].path : null;
      const shopPhoto = req.files['shopPhoto'] ? req.files['shopPhoto'][0].path : null;

      if(!aadhaarFront || !aadhaarBack || !shopPhoto){
        return res.status(400).json({ message: 'Please upload all required documents',success:false });
      }

      
      // Check if location is valid
      const isValidLocation = await verifyLocation(location.trim());
      if (!isValidLocation) {
          return res.status(400).json({ message: 'Invalid location',success:false });
      }


      // Create and save new KYC record
      const newKYC = new KYC({
          userId,
          aadhaarFront,
          aadhaarBack,
          location,
          shopPhoto,
          aadhaarNumber
      });

      await newKYC.save();
      res.status(201).json({ message: 'KYC submitted successfully', kyc: newKYC,success:true });

  } catch (error) {
      res.status(500).json({ message: 'Server error', error ,success:false});
  }
};
