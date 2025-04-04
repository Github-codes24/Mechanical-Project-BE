const { default: mongoose } = require("mongoose");
const Cart = require("../models/cartModel");
const KYC = require("../models/kycModel");
const Order = require("../models/orderModel");
const productReviewModel = require("../models/productReviewModel");
const Referral = require("../models/referralModel");
const User = require("../models/userModel");
const verifyLocation = require("../utils/validateLocation");
const referralCodes = require("referral-codes");
const { cloudinary } = require("../utils/cloudinary");

 

// Create User
exports.registerUser = async (req, res) => {
  try {

    const { userId, mpin } = req.body;
 
    if (!userId || !mpin) {
      return res.status(400).json({ message: "userId and mpin are required", success: false });
    }
  
    const userIdRegex = /^[a-zA-Z0-9]{6,}$/; // Alphanumeric and at least 6 characters
    if (!userIdRegex.test(userId)) {
      return res.status(400).json({ message: "userId must be alphanumeric and at least 6 characters long", success: false });
    }
    const mpinRegex = /^[0-9]{4}$/; // Exactly 4 digits
    if (!mpinRegex.test(mpin)) {
      return res.status(400).json({ message: "mpin must be exactly 4 digits", success: false });
    }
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

    
    if(!newReferral){
     const deletedUser = await User.findByIdAndDelete(newUser._id);
      return res.status(400).json({ message: "User not created", success: false });
    }
 
    res.status(201).json({ message: "User created successfully", data: newUser, success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

// Login User
exports.loginUser = async (req, res) => {
 
  try {
    const { userId, mpin } = req.body;

    if (!userId || !mpin) {
      return res.status(400).json({ message: "userId and mpin are required",success:false });
    }
    const userIdRegex = /^[a-zA-Z0-9]{6,}$/; // Alphanumeric and at least 6 characters
    if (!userIdRegex.test(userId)) {
      return res.status(400).json({ message: "userId must be alphanumeric and at least 6 characters long",success:false });
    }
    const mpinRegex = /^[0-9]{4}$/; // Exactly 4 digits
    if (!mpinRegex.test(mpin)) {
      return res.status(400).json({ message: "mpin must be exactly 4 digits",success:false });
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
    if (!userId) {
      return res.status(400).json({ message: "userId is required",success:false });
    }
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: "Invalid userId",success:false });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: "User not found",success:false }); 
    }
    const capitalizeFirstLetter = (name) => {
      return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
    };
 if(fullName){
 const updatedFullName = capitalizeFirstLetter(fullName)
    user.fullName = updatedFullName;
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
    res.status(500).json({success:false, message: 'Server error', error:error.message });
  }
};
exports.getUserById = async (req, res) => {
  try {
      const { userId } = req.params;
      if (!userId) {
          return res.status(400).json({ message: 'userId is required',success:false });
      }
      if (!mongoose.Types.ObjectId.isValid(userId)) {
          return res.status(400).json({ message: 'Invalid userId',success:false });
      }

      const user = await User.findById(userId);
      if (!user) {
          return res.status(404).json({ message: 'User not found',success:false });
      }

      res.status(200).json({data:user,success:true,message:'User found'});
  } catch (error) {
      res.status(500).json({ message: 'Server error', error:error.message ,success:false});
  }
};

// adminAddUser
exports.adminAddUser = async (req, res) => {
  try{
    const {fullName,userId,mpin,address,aadhaarNumber}= req.body;
    const image = req.files?.image? req.files?.image[0].path : null;
    const aadhaarFront = req.files?.aadhaarFront ? req.files.aadhaarFront[0].path : null;
    const aadhaarBack = req.files?.aadhaarBack ? req.files.aadhaarBack[0].path : null;
    const shopPhoto = req.files?.shopPhoto ? req.files.shopPhoto[0].path : null; 
    if (!fullName || !userId || !mpin || !address || !aadhaarNumber  || !aadhaarFront || !aadhaarBack || !shopPhoto) {
      return res.status(400).json({ message: "All fields are  required",success:false });
    }
  const capitalizeFirstLetter = (name) => {
    return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
  };

  const formattedFullName = capitalizeFirstLetter(fullName);
    const userIdRegex = /^[a-zA-Z0-9]{6,}$/; // Alphanumeric and at least 6 characters
    if (!userIdRegex.test(userId)) {
      return res.status(400).json({ message: "userId must be alphanumeric and at least 6 characters long",success:false });
    }
    const mpinRegex = /^[0-9]{4}$/; // Exactly 4 digits
    if (!mpinRegex.test(mpin)) {
      return res.status(400).json({ message: "mpin must be exactly 4 digits",success:false });
    }
    const user = await User.findOne({ userId });
    if (user) {
      return res.status(400).json({ message: "UserId already exists",success:false });
    }
    const validAddress = await verifyLocation(address.trim());
    if (!validAddress) {
      return res.status(400).json({ message: "Invalid location",success:false });
    }

    const AadhaarNumberRegex = /^[0-9]{12}$/; // Exactly 12 digits
    if (!aadhaarNumber || !AadhaarNumberRegex.test(aadhaarNumber)) {
      return res.status(400).json({ message: "Aadhaar number must be exactly 12 digits",success:false });
    }
    const isValidAadhaar = await KYC.findOne({aadhaarNumber});
    if(isValidAadhaar){
      return res.status(400).json({ message: "Aadhaar number already exists",success:false });
    }
    const newUser = new User({ fullName:formattedFullName,userId,mpin,address,image });
    await newUser.save();

    if(!newUser){
      return res.status(400).json({ message: "User not created",success:false });
    }
    
    const newKYC = new KYC({ userId:newUser._id, aadhaarFront, aadhaarBack, shopPhoto, aadhaarNumber,location:address }); 
    await newKYC.save();

    if(!newKYC){
      const deletedUser = await User.findByIdAndDelete(newUser._id);
      return res.status(400).json({ message: "KYC not created",success:false });
    }
    const referralCode = referralCodes.generate({
      length: 8, // Length of referral code
      count: 1,  // Generate one code
    })[0]; // Get the first code from the array
    const newReferral = new Referral({ userId:newUser._id, referralCode });
    await newReferral.save();
    if(!newReferral){
      const deletedUser = await User.findByIdAndDelete(newUser._id);
      const deletedKYC = await KYC.findOneAndDelete({aadhaarNumber});
      return res.status(400).json({ message: "User not created",success:false });
    }
    res.status(201).json({ message: "User created successfully", user:newUser,kycDetails:newKYC,success:true });
  }
  catch(error){
    const { userId } = req.body;
    if(userId){
      const deletedUser = await User.findOneAndDelete({userId});
    }
    const {aadhaarNumber} = req.body;
    if(aadhaarNumber){
      const deletedKYC = await KYC.findOneAndDelete({aadhaarNumber});
    }
    console.log(error);
    res.status(500).json({ message: 'Server error', error:error.message ,success:false});
  }
}
exports.getAllUsers = async (req, res) => {
  try {
      const page = parseInt(req.query.page) || 1;  
      const limit = parseInt(req.query.limit) || 10; 
      const searchTitle = req.query.searchTitle || '';
      
     
      const skip = (page - 1) * limit;

      const query = [];
      if (searchTitle) {
        query.push({
          $match: {
            $or: [ 
              { userId: { $regex: searchTitle, $options: 'i' } },
              { fullName: { $regex: searchTitle, $options: 'i' } },
              { phone: { $regex: searchTitle, $options: 'i' } },
              { email: { $regex: searchTitle, $options: 'i' } },
              { address: { $regex: searchTitle, $options: 'i' } },  
            ]
          }
        });
      }
     
 
     
      const users = await User.aggregate(query)
        .skip(skip)
        .limit(limit);
    
      const totalUsersResult = await User.aggregate([...query, { $count: "total" }]);
      const totalUsers = totalUsersResult.length > 0 ? totalUsersResult[0].total : 0;
      const  totalPages= Math.ceil(totalUsers / limit)

     return res.status(200).json({
          success:true,
          message:'All users fetched successfully',
          users,
          currentPage:page,
          totalPages,
          totalUsers,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
      });
  } catch (error) {
    console.log(error)
      res.status(500).json({ message: 'Server error', error:error.message ,success:false});
  }
};

// Get a user by ID
exports.getAdminUserById = async (req, res) => {
  try {
      const { userId } = req.params;
      if(!userId){
        return res.status(400).json({ message: 'userId is required',success:false });
      }

      if(!mongoose.Types.ObjectId.isValid(userId)){
        return res.status(400).json({ message: 'Invalid userId',success:false });
      }

      const user = await User.findById( userId);
      if (!user) {
          return res.status(404).json({ message: 'User not found',success:false });
      }

      const kyc = await KYC.findOne({ userId });

      if (!kyc) {
          return res.status(404).json({ message: 'KYC not found for this user',success:false });
      }
      

      res.status(200).json({ user,kycDetails:kyc,success:true,message:'User data fetch successfull' });
  } catch (error) {
    console.log(error)
      res.status(500).json({ message: 'Server error', error:error.message ,success:false});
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
          kycStatus,
          aadhaarNumber // Extract KYC status separately
      } = req.body;

      const image = req.files?.image ? req.files?.image[0].path : null;


      if (!userDocId) {
          return res.status(400).json({ message: 'userDocId is required',success:false });
      }
if (!mongoose.Types.ObjectId.isValid(userDocId)) {
    return res.status(400).json({ message: 'Invalid Id', success: false });
}

     

      // Create an object with only the fields that are provided in the request
      let updateFields = {};
      if (mpin){ 
        const mpinRegex = /^[0-9]{4}$/; // Exactly 4 digits
        if (!mpin || !mpinRegex.test(mpin)) {
          return res.status(400).json({ message: 'mpin must be exactly 4 digits',success:false });
        }
        updateFields.mpin = mpin;
      }
      if(userId){
        const userIdRegex = /^[a-zA-Z0-9]{6,}$/; // Alphanumeric and at least 6 characters
        if (!userIdRegex.test(userId)) {
          return res.status(400).json({ message: 'userId must be alphanumeric and at least 6 characters long',success:false });
        }
        const existingUser = await User.findOne({ userId });

        if (existingUser && existingUser._id.toString() !== userDocId) {
          return res.status(400).json({ message: 'UserId already exists', success: false });
        }
        updateFields.userId = userId;
      } 

      if (fullName) updateFields.fullName = fullName;
      if (address) {
          const isValidLocation = await verifyLocation(address.trim());
          if (!isValidLocation) {
              return res.status(400).json({ message: 'Invalid location',success:false });
          }
          updateFields.address = address;
      }
      if (gender){
         const validGender = ["male","female","other"].includes(gender.toLowerCase());
         if(!validGender){
           return res.status(400).json({
            message:'invalid gender',
            success:false,
           })
         }
         updateFields.gender=gender
      }
      if (phone)  {
        const phoneRegex = /^[0-9]{10}$/;
        if (!phone || !phoneRegex.test(phone)) {
          return res.status(400).json({
            success: false,
            message: "Phone number must be exactly 10 digits.",
          });
        }
        const existingUser = await User
        .findOne({ phone });
        if(existingUser && existingUser._id.toString()!==userDocId ){
          return res.status(400).json({ message: "Phone number already exists",success:false });
        }
        updateFields.phone = phone;
      }
      if (email){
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
         const existingUser =
        await User
        .findOne({ email });
        if(existingUser && existingUser._id.toString() !== userDocId){
          return res.status(400).json({ message: "Email already exists",success:false });
        }
        updateFields.email = email;
      }
      if (bio) updateFields.bio = bio;
      if (image){
        const existingUser = await User.findById(userDocId );
        if( existingUser.image){
          const publicId = existingUser.image?.split("/").pop().split(".")[0]; // Extract public ID from the URL
          await cloudinary.uploader.destroy(publicId, (error, result) => {
            if (error) {
              console.error(`Error deleting image ${publicId} from Cloudinary:`, error);
            } else {
              console.log(`Image ${publicId} deleted from Cloudinary:`, result);
            }
          });
        }
       
        updateFields.image = image;
 
      } 
      // Update user details only if at least one field is provided
      let updatedUser = null;
      if (Object.keys(updateFields).length > 0) {
          updatedUser = await User.findByIdAndUpdate(userDocId, updateFields, { new: true });
          if (!updatedUser) {
              return res.status(404).json({ message: 'User not found',success:false });
          }
      }

      // If kycStatus is provided, update KYC status
      let updatedKYC = await KYC.findOne({userId:userDocId});
      if (kycStatus) {
          const validKYCStatus = ['pending', 'approved', 'rejected'].includes(kycStatus);
          if (!validKYCStatus) {
              return res.status(400).json({ message: 'Invalid KYC status',success:false });
          }
          updatedKYC.status=kycStatus

         
      }
      if(aadhaarNumber){
        const AadhaarNumberRegex = /^[0-9]{12}$/; // Exactly 12 digits
        if (!aadhaarNumber || !AadhaarNumberRegex.test(aadhaarNumber)) {
          return res.status(400).json({ message: "Aadhaar number must be exactly 12 digits",success:false });
        }
        const existingUser = await KYC.findOne({aadhaarNumber});
        if(existingUser && existingUser.userId.toString() !== userDocId.toString()){
          return res.status(400).json({ message: "Aadhaar number already exists",success:false });
        }
        updatedKYC.aadhaarNumber=aadhaarNumber
    
      }

      await updatedKYC.save()

      if (!updatedKYC) {
        return res.status(404).json({ message: 'KYC record not found for this user',suceess:false });
    }


      res.status(200).json({ 
          message: 'User updated successfully', 
          user: updatedUser ,
          kycDetails: updatedKYC,
          success:true
      });

  } catch (error) {
      res.status(500).json({ message: 'Server error', error:error.message,success:false });
  }
};

// Delete a user by ID
exports.deleteUser = async (req, res) => {
  try {
      const { userId } = req.params;

      if (!userId) {
          return res.status(400).json({ message: 'userId is required',success:false });
      }
      if (!mongoose.Types.ObjectId.isValid(userId)) {
          return res.status(400).json({ message: 'Invalid userId',success:false });
      }

      await productReviewModel.deleteMany({ userId });
      await Cart.deleteOne({ userId });
     const kycDetails= await KYC.findOneAndDelete({ userId });
    if (kycDetails) {
      const { aadhaarFront, aadhaarBack, shopPhoto } = kycDetails;

      const deleteImageFromCloudinary = async (imageUrl) => {
        if (imageUrl) {
          const publicId = imageUrl.split("/").pop().split(".")[0]; // Extract public ID from the URL
          await cloudinary.uploader.destroy(publicId, (error, result) => {
            if (error) {
              console.error(`Error deleting image ${publicId} from Cloudinary:`, error);
            } else {
              console.log(`Image ${publicId} deleted from Cloudinary:`, result);
            }
          });
        }
      };

      await deleteImageFromCloudinary(aadhaarFront);
      await deleteImageFromCloudinary(aadhaarBack);
      await deleteImageFromCloudinary(shopPhoto);
    }
      await Referral.findOneAndDelete({ userId });
      await Order.deleteMany({ userId });
      const deletedUser = await User.findByIdAndDelete(userId);

      if(deletedUser.image){
        const publicId = deletedUser.image.split("/").pop().split(".")[0]; // Extract public ID from the URL
        await cloudinary.uploader.destroy(publicId, (error, result) => {
          if (error) {
            console.error(`Error deleting image ${publicId} from Cloudinary:`, error);
          } else {
            console.log(`Image ${publicId} deleted from Cloudinary:`, result);
          }
        });
      }
    
      if (!deletedUser) {
          return res.status(404).json({ message: 'User not found',success:false });
      }

      res.status(200).json({ message: 'User deleted successfully',success:true });
  } catch (error) {
      res.status(500).json({ message: 'Server error', error:error.message ,success:false});
  }
};

exports.submitKYC = async (req, res) => {
  try {
      const { location,userId,aadhaarNumber } = req.body;

      // Check if the user exists
      if (!userId) {
          return res.status(400).json({ message: 'userId is required',success:false });
      }
      if (!aadhaarNumber) {
          return res.status(400).json({ message: 'Aadhaar number is required',success:false });
      }
      if (!mongoose.Types.ObjectId.isValid(userId)) {
          return res.status(400).json({ message: 'Invalid userId',success:false });
      }
      const AadhaarNumberRegex = /^[0-9]{12}$/; // Exactly 12 digits
      if (!aadhaarNumber || !AadhaarNumberRegex.test(aadhaarNumber)) {
          return res.status(400).json({ message: 'Aadhaar number must be exactly 12 digits',success:false });
      }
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
  

      const aadhaarFront = req.files.aadhaarFront? req.files.aadhaarFront[0].path : null;
      const aadhaarBack = req.files.aadhaarBack ? req.files.aadhaarBack[0].path : null;
      const shopPhoto = req.files.shopPhoto ? req.files.shopPhoto[0].path : null;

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
    console.log(error);
      res.status(500).json({ message: 'Server error', error:error.message ,success:false});
  }
};


exports.adminUserBlockUnblock = async (req,res)=>{
  try {
    const { userId } = req.params;
 
    if (!userId) {
      return res.status(400).json({ message: "User ID is required", success: false });
    }
 
    // Find the user by userId
    const user = await User.findById( userId );
    
    if (!user) {
      return res.status(404).json({ message: "User not found", success: false });
    }
 
    // Toggle the isBlock status
    user.isBlock = !user.isBlock;
    await user.save();
 
    return res.status(200).json({ 
      message: `User block status updated successfully`, 
      success: true, 
      userId: user.userId,
      isBlock: user.isBlock
    });
 
  } catch (error) {
    console.error("Error toggling user block status:", error);
    return res.status(500).json({ message: "Server error", error: error.message, success: false });
  }
}

exports.getAllUsersList = async (req, res) => {
  try {
    const users = await User.find({}, { _id: 1, fullName: 1 });
    
    return res.status(200).json({ message: "Users list fetched successfully", data: users, success: true });

  }
  catch (error) {
    console.error("Error getting users list:", error);
    return res.status(500).json({ message: "Server error", error: error.message, success: false });
  }
}