const { default: mongoose } = require("mongoose");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const Cart = require("../../models/cartModel");
const KYC = require("../../models/kycModel");
const Order = require("../../models/orderModel");
const productReviewModel = require("../../models/productReviewModel");
const Referral = require("../../models/referralModel");
const User = require("../../models/userModel");
const SalesExecutive = require("../../models/salesExecutiveModel");
const verifyLocation = require("../../utils/validateLocation");
const { cloudinary } = require("../../utils/cloudinary");
const Payment = require("../../models/paymentModel");
const SalesOrder = require("../../models/salesOrderModel");
const dummyOrder = require("../../models/dummyOrder");
const { emitCustomerAccountStatus } = require("../../utils/socketHandler");
const {
  getCustomerAccessSecret,
  getCustomerRefreshSecret,
  getCustomerAccessExpiry,
  getCustomerRefreshExpiry,
} = require("../../middleware/customerAuth.middleware");

const hashRefreshToken = (token) =>
  crypto.createHash("sha256").update(String(token)).digest("hex");

const resolveCustomerKycStatus = async (userId) => {
  const kyc = await KYC.findOne({ userId });
  let status = "not_submitted";
  let statusMessage = "Please submit your KYC verification to access full features.";

  if (kyc) {
    const kycStatusLower = (kyc.status || "").toLowerCase();
    if (kycStatusLower === "approved") {
      status = "approved";
      statusMessage = "Account verified and active.";
    } else if (kycStatusLower === "rejected") {
      status = "rejected";
      statusMessage = "Your KYC verification was rejected. Please re-submit your documents.";
    } else {
      status = "pending";
      statusMessage = "Your KYC verification is pending admin approval.";
    }
  }

  return { kyc: kyc || null, status, statusMessage };
};

const issueCustomerTokens = async (user) => {
  const expiresIn = getCustomerAccessExpiry();
  const refreshExpiresIn = getCustomerRefreshExpiry();
  const tokenVersion = Number(user.tokenVersion || 0);

  const payload = {
    id: user._id.toString(),
    userId: user.userId,
    role: "customer",
    tokenVersion,
  };

  const token = jwt.sign(
    { ...payload, tokenType: "access", jti: crypto.randomUUID() },
    getCustomerAccessSecret(),
    { expiresIn }
  );

  const refreshToken = jwt.sign(
    { ...payload, tokenType: "refresh", jti: crypto.randomUUID() },
    getCustomerRefreshSecret(),
    { expiresIn: refreshExpiresIn }
  );

  await User.updateOne(
    { _id: user._id },
    { $set: { refreshToken: hashRefreshToken(refreshToken) } }
  );

  const decoded = jwt.decode(token);
  const expiresAt = decoded?.exp ? new Date(decoded.exp * 1000).toISOString() : null;

  return {
    token,
    accessToken: token,
    refreshToken,
    expiresIn,
    refreshExpiresIn,
    expiresAt,
  };
};

 

const escapeRegex = (str = "") => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const findUserByUserIdCaseInsensitive = (userId) => {
  const escaped = escapeRegex(String(userId || "").trim());
  return User.findOne({ userId: { $regex: new RegExp(`^${escaped}$`, "i") } });
};

// Create User
exports.registerUser = async (req, res) => {
  try {
    let { userId, mpin } = req.body;

    userId = typeof userId === 'string' ? userId.trim() : '';
    mpin = typeof mpin === 'string' ? mpin.trim() : '';
 
    if (!userId || !mpin) {
      return res.status(400).json({ message: "userId and mpin are required", success: false });
    }

    if (/\s/.test(userId)) {
      return res.status(400).json({ message: "userId cannot contain spaces", success: false });
    }
  
    if (userId.length > 10 || userId.length < 5) {
      return res.status(400).json({ message: "userId must be greater than 4 and less than 11 digit", success: false });
    }
   
    const mpinRegex = /^[0-9]{4}$/; // Exactly 4 digits
    if (!mpinRegex.test(mpin)) {
      return res.status(400).json({ message: "mpin must be exactly 4 digits", success: false });
    }
    const existingUser = await findUserByUserIdCaseInsensitive(userId);
    if (existingUser) {
      return res.status(400).json({ success: false, message: "UserId already exists" });
    }
    const referralCodes = await import("referral-codes");
    // Generate a referral code
    const referralCode = referralCodes.generate({
      length: 8, // Length of referral code
      count: 1,  // Generate one code
    })[0]; // Get the first code from the array
    const newUser = new User({ userId, mpin, createdBy: "self" });
    await newUser.save();

  
    // Save referral code in ReferralModel
    const newReferral = new Referral({ userId:newUser._id, referralCode });
    await newReferral.save();

    
    if(!newReferral){
     const deletedUser = await User.findByIdAndDelete(newUser._id);
      return res.status(400).json({ message: "User not created", success: false });
    }

    const tokens = await issueCustomerTokens(newUser);
    const userObj = newUser.toObject ? newUser.toObject() : { ...newUser };
    delete userObj.refreshToken;

    res.status(201).json({
      message: "User created successfully",
      ...tokens,
      data: userObj,
      status: "not_submitted",
      kycStatus: "not_submitted",
      canAccessApp: false,
      success: true,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({ success: false, message: "UserId already exists" });
    }
    res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

// Login User
exports.loginUser = async (req, res) => {
  try {
    let { userId, mpin } = req.body;

    userId = typeof userId === 'string' ? userId.trim() : '';
    mpin = typeof mpin === 'string' ? mpin.trim() : '';

    if (!userId || !mpin) {
      return res.status(400).json({ message: "userId and mpin are required", success: false });
    }
    
    const mpinRegex = /^[0-9]{4}$/; // Exactly 4 digits
    if (!mpinRegex.test(mpin)) {
      return res.status(400).json({ message: "mpin must be exactly 4 digits", success: false });
    }
 
    const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
    const cleanMpin = typeof mpin === 'string' ? mpin.trim() : '';
    const escapedUserId = cleanUserId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const user = await User.findOne({
      $or: [
        { userId: cleanUserId, mpin: cleanMpin },
        { userId: { $regex: new RegExp(`^\\s*${escapedUserId}\\s*$`, 'i') }, mpin: cleanMpin },
        { phone: cleanUserId, mpin: cleanMpin }
      ]
    });
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials", success: false });
    }

    if (user.isBlock) {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_BLOCKED",
        isBlocked: true,
        isBlock: true,
        message: "Your account has been blocked by administrator. Please contact customer support for assistance."
      });
    }

    const [{ kyc, status, statusMessage }, tokens] = await Promise.all([
      resolveCustomerKycStatus(user._id),
      issueCustomerTokens(user),
    ]);

    const userObj = user.toObject ? user.toObject() : { ...user };
    delete userObj.refreshToken;

    return res.status(200).json({
      message: "Login successful",
      ...tokens,
      data: userObj,
      kyc,
      status,
      kycStatus: status,
      canAccessApp: status === "approved",
      statusMessage,
      success: true
    });
  } catch (error) {
    res.status(500).json({ message: error.message, success: false });
  }
};

// Refresh Customer Access Token using Refresh Token
exports.refreshCustomerToken = async (req, res) => {
  try {
    const rawRefreshToken =
      req.body?.refreshToken ||
      req.headers["x-refresh-token"] ||
      (req.headers.authorization
        ? req.headers.authorization.toString().replace(/^Bearer\s+/i, "").trim()
        : null);

    if (!rawRefreshToken) {
      return res.status(401).json({
        success: false,
        code: "REFRESH_TOKEN_MISSING",
        message: "Refresh token is required.",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(rawRefreshToken, getCustomerRefreshSecret());
    } catch (err) {
      return res.status(401).json({
        success: false,
        code: err.name === "TokenExpiredError" ? "REFRESH_TOKEN_EXPIRED" : "REFRESH_TOKEN_INVALID",
        expired: err.name === "TokenExpiredError",
        message: "Refresh token is invalid or expired. Please log in again.",
      });
    }

    if (
      !decoded?.id ||
      !mongoose.Types.ObjectId.isValid(decoded.id) ||
      decoded.tokenType !== "refresh"
    ) {
      return res.status(401).json({
        success: false,
        code: "REFRESH_TOKEN_INVALID",
        message: "Invalid refresh token.",
      });
    }

    const user = await User.findById(decoded.id).select("+refreshToken");
    if (!user) {
      return res.status(401).json({
        success: false,
        code: "USER_NOT_FOUND",
        message: "Customer account not found.",
      });
    }

    if (user.isBlock) {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_BLOCKED",
        isBlocked: true,
        isBlock: true,
        message: "Your account has been blocked by administrator.",
      });
    }

    if (
      user.tokenVersion !== undefined &&
      decoded.tokenVersion !== undefined &&
      Number(decoded.tokenVersion) !== Number(user.tokenVersion)
    ) {
      return res.status(401).json({
        success: false,
        code: "SESSION_REVOKED",
        message: "Session has been revoked. Please log in again.",
      });
    }

    if (!user.refreshToken || user.refreshToken !== hashRefreshToken(rawRefreshToken)) {
      return res.status(401).json({
        success: false,
        code: "REFRESH_TOKEN_REVOKED",
        message: "Refresh token has been revoked. Please log in again.",
      });
    }

    const tokens = await issueCustomerTokens(user);
    return res.status(200).json({
      success: true,
      message: "Token refreshed successfully",
      ...tokens,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Server error refreshing token",
      error: error.message,
    });
  }
};

// Check Customer KYC & Block Status (used after login when KYC is pending)
exports.checkCustomerStatus = async (req, res) => {
  try {
    const customer = req.customer || req.user;
    if (!customer?._id) {
      return res.status(401).json({
        success: false,
        code: "UNAUTHORIZED",
        message: "Authentication required.",
      });
    }

    const freshUser = await User.findById(customer._id).lean();
    if (!freshUser) {
      return res.status(404).json({
        success: false,
        code: "USER_NOT_FOUND",
        message: "Customer account not found.",
      });
    }

    if (freshUser.isBlock) {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_BLOCKED",
        isBlock: true,
        isBlocked: true,
        canAccessApp: false,
        message: "Your account has been blocked by administrator.",
      });
    }

    const { kyc, status, statusMessage } = await resolveCustomerKycStatus(freshUser._id);

    return res.status(200).json({
      success: true,
      _id: freshUser._id,
      userId: freshUser.userId,
      fullName: freshUser.fullName || null,
      customerType: freshUser.customerType || "Retailer",
      isBlock: Boolean(freshUser.isBlock),
      isBlocked: Boolean(freshUser.isBlock),
      isKycSubmitted: Boolean(freshUser.isKycSubmitted || kyc),
      status,
      kycStatus: status,
      statusMessage,
      canAccessApp: !freshUser.isBlock && status === "approved",
      kyc,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Server error checking customer status",
      error: error.message,
    });
  }
};

// Logout Customer (revokes current access & refresh tokens)
exports.logoutCustomer = async (req, res) => {
  try {
    const customer = req.customer || req.user;
    if (!customer?._id) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    await User.updateOne(
      { _id: customer._id },
      { $set: { refreshToken: null }, $inc: { tokenVersion: 1 } }
    );

    return res.status(200).json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Server error during logout",
      error: error.message,
    });
  }
};

// Update User (excluding mpin)
exports.updateUser = async (req, res) => {
  const { userId } = req.params;
  const { gender, phone, phoneNumber, mobile, fullName, email, newUserId, address, bio } = req.body;
  
  const rawPhone = phone || phoneNumber || mobile;
  let cleanPhone = rawPhone ? String(rawPhone).trim() : null;
  if (cleanPhone) {
    cleanPhone = cleanPhone.replace(/^\+91/, '').replace(/\D/g, '');
  }

  const image = req.files?.image
    ? Array.isArray(req.files.image)
      ? req.files.image[0].path
      : req.files.image.path
    : req.file?.path || null;

  // Basic validation
  if (!userId) {
    return res.status(400).json({ success: false, message: "userId is required" });
  }

  try {
    let user = null;
    if (mongoose.Types.ObjectId.isValid(userId)) {
      user = await User.findById(userId);
    }
    if (!user) {
      user = await User.findOne({ userId });
    }
    if (!user) {
      user = await User.findOne({ phone: userId });
    }

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    // Validate and update gender
    if (gender) {
      const allowedGenders = ['male', 'female', 'other'];
      if (!allowedGenders.includes(gender.toLowerCase())) {
        return res.status(400).json({ success: false, message: "Invalid gender" });
      }
      user.gender = gender.toLowerCase();
    }

    if (address !== undefined) {
      user.address = typeof address === 'string' ? address.trim() : address;
    }

    if (bio !== undefined) {
      user.bio = typeof bio === 'string' ? bio.trim() : bio;
    }

    if (newUserId) {
      const cleanNewUserId = typeof newUserId === 'string' ? newUserId.trim() : '';
      if (/\s/.test(cleanNewUserId)) {
        return res.status(400).json({ message: "userId cannot contain spaces", success: false });
      }
      if (cleanNewUserId.length >= 10 || cleanNewUserId.length <= 4) {
        return res.status(400).json({ message: "userId must be greater than 4 and less than 11 digit", success: false });
      }

      const existingUser = await User.findOne({ userId: cleanNewUserId, _id: { $ne: user._id } });
      if (existingUser) {
        return res.status(400).json({ success: false, message: "UserId already exists" });
      }
      user.userId = cleanNewUserId;
    }

    // Validate and update phone
    if (cleanPhone) {
      const phoneRegex = /^[0-9]{10}$/;
      if (!phoneRegex.test(cleanPhone)) {
        return res.status(400).json({ success: false, message: "Phone number must be exactly 10 digits." });
      }

      const existingUser = await User.findOne({ phone: cleanPhone, _id: { $ne: user._id } });
      if (existingUser) {
        return res.status(400).json({ success: false, message: "Phone number already exists" });
      }

      user.phone = cleanPhone;
    }

    // Update image if provided
    if (image) {
      // Delete old image from cloudinary if exists
      if (user.image && user.image.includes("/upload/")) {
        try {
          const publicId = user.image.split("/upload/")[1].split(".")[0].split("/").slice(1).join("/");
          await cloudinary.uploader.destroy(publicId);
        } catch (imgErr) {
          console.error("Error deleting image from Cloudinary:", imgErr);
        }
      }
      user.image = image;
    }

    if (fullName !== undefined) {
      user.fullName = typeof fullName === 'string' ? fullName.trim() : fullName;
    }

    if (email !== undefined && email !== null && String(email).trim() !== "") {
      const cleanEmail = String(email).trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        return res.status(400).json({ success: false, message: "Invalid email format" });
      }
      const existingEmailUser = await User.findOne({ email: cleanEmail, _id: { $ne: user._id } });
      if (existingEmailUser) {
        return res.status(400).json({ success: false, message: "Email already exists" });
      }
      user.email = cleanEmail;
    }

    // Save updated user
    const updatedUser = await user.save();

    return res.status(200).json({
      success: true,
      message: "User updated successfully",
      data: updatedUser,
    });
  } catch (error) {
    console.error("Update User Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};
exports.getUserById = async (req, res) => {
  try {
      const { userId } = req.params;
      if (!userId) {
          return res.status(400).json({ message: 'userId is required', success: false });
      }

      let user = null;
      if (mongoose.Types.ObjectId.isValid(userId)) {
          user = await User.findById(userId).populate("salesExecutiveId", "executiveName name email phone mobile mobileNumber employeeId profileImage image");
      }
      if (!user) {
          user = await User.findOne({ userId }).populate("salesExecutiveId", "executiveName name email phone mobile mobileNumber employeeId profileImage image");
      }
      if (!user) {
          user = await User.findOne({ phone: userId }).populate("salesExecutiveId", "executiveName name email phone mobile mobileNumber employeeId profileImage image");
      }

      if (!user) {
          return res.status(404).json({ message: 'User not found', success: false });
      }

      const kyc = await KYC.findOne({ userId: user._id });

      let status = "not_submitted";
      let statusMessage = "Please submit your KYC verification to access full features.";

      if (kyc) {
        const kycStatusLower = (kyc.status || "").toLowerCase();
        if (kycStatusLower === "approved") {
          status = "approved";
          statusMessage = "Account verified and active.";
        } else if (kycStatusLower === "rejected") {
          status = "rejected";
          statusMessage = "Your KYC verification was rejected. Please re-submit your documents.";
        } else {
          status = "pending";
          statusMessage = "Your KYC verification is pending admin approval.";
        }
      }

      return res.status(200).json({
        data: user,
        user: user,
        customerType: user.customerType || "Retailer",
        kyc: kyc || null,
        kycDetails: kyc || null,
        status,
        statusMessage,
        success: true,
        message: 'User found'
      });
  } catch (error) {
      return res.status(500).json({ message: 'Server error', error: error.message, success: false });
  }
};

exports.getAllUsersWithSpecificFields = async (req, res) => {
  try {
      const users = await User.find({ isBlock: false }, { _id: 1, fullName: 1, customerType: 1, contactPersonName: 1, address: 1, city: 1, phone: 1, totalWithTaxOrdersPendingAmount: 1, totalWithoutTaxOrdersPendingAmount: 1 });
      return res.status(200).json({ success: true, message: "Users list fetched successfully", data: users });
    
  } catch (error) {
      res.status(500).json({ message: 'Server error', error:error.message ,success:false});
  }
};

// adminAddUser
exports.adminAddUser = async (req, res) => {
  try {
    let {
      fullName,
      customerType,
      userId,
      mpin,
      address,
      city,
      contactPersonName,
      ownerName,
      phone,
      contactNumber,
      alternateNumber,
      email,
      aadhaarNumber,
    } = req.body;

    userId = typeof userId === 'string' ? userId.trim() : '';
    mpin = typeof mpin === 'string' ? mpin.trim() : '';
    fullName = typeof fullName === 'string' ? fullName.trim() : '';
    customerType = typeof customerType === 'string' ? customerType.trim() : '';
    address = typeof address === 'string' ? address.trim() : '';
    const cleanCity = (city || req.body.city || '').toString().trim();
    const cleanOwnerName = (contactPersonName || ownerName || '').toString().trim() || null;
    const cleanPhone = (phone || contactNumber || '').toString().trim().replace(/^\+91/, '').replace(/\D/g, '');
    const cleanAlt = (alternateNumber || '').toString().trim().replace(/^\+91/, '').replace(/\D/g, '');
    aadhaarNumber = typeof aadhaarNumber === 'string' ? aadhaarNumber.trim().replace(/\s+/g, '') : '';

    if (userId && /\s/.test(userId)) {
      return res.status(400).json({ message: "userId cannot contain spaces", success: false });
    }

    const image = req.files?.image ? req.files?.image[0].path : null;
    const aadhaarFront = req.files?.aadhaarFront ? req.files.aadhaarFront[0].path : null;
    const aadhaarBack = req.files?.aadhaarBack ? req.files.aadhaarBack[0].path : null;
    const shopPhoto = req.files?.shopPhoto ? req.files.shopPhoto[0].path : null;

    // MANDATORY VALIDATIONS:
    // 1. Shop Name (fullName)
    if (!fullName) {
      return res.status(400).json({ message: "Shop Name (Full Name) is required", success: false });
    }
    // 2. User ID
    if (!userId) {
      return res.status(400).json({ message: "User ID is required", success: false });
    }
    // 3. MPIN (4 digits)
    const mpinRegex = /^[0-9]{4}$/;
    if (!mpin || !mpinRegex.test(mpin)) {
      return res.status(400).json({ message: "MPIN must be exactly 4 digits", success: false });
    }
    // 4. Customer Type
    if (!customerType || (customerType !== "Retailer" && customerType !== "Wholesaler")) {
      return res.status(400).json({ message: "customerType must be 'Retailer' or 'Wholesaler'", success: false });
    }
    // 5. Shop Address (Compulsory)
    if (!address) {
      return res.status(400).json({ message: "Shop Address is compulsory", success: false });
    }
    // 6. City (Compulsory)
    if (!cleanCity) {
      return res.status(400).json({ message: "City is compulsory", success: false });
    }
    // 7. Shop Photo (Mandatory)
    if (!shopPhoto) {
      return res.status(400).json({ message: "Shop Photo is mandatory for KYC", success: false });
    }

    const existingUser = await findUserByUserIdCaseInsensitive(userId);
    if (existingUser) {
      return res.status(400).json({ message: "UserId already exists", success: false });
    }

    // OPTIONAL Contact Person Number
    let validatedPhone = null;
    if (cleanPhone) {
      const phoneRegex = /^[0-9]{10}$/;
      if (!phoneRegex.test(cleanPhone)) {
        return res.status(400).json({ message: "Contact Person Number must be exactly 10 digits", success: false });
      }
      const existingPhoneUser = await User.findOne({ phone: cleanPhone });
      if (existingPhoneUser) {
        return res.status(400).json({ message: "Customer already exists with this mobile number", success: false });
      }
      validatedPhone = cleanPhone;
    }

    // OPTIONAL Alternate Number
    let validatedAltNumber = null;
    if (cleanAlt) {
      const phoneRegex = /^[0-9]{10}$/;
      if (!phoneRegex.test(cleanAlt)) {
        return res.status(400).json({ message: "Alternate Number must be exactly 10 digits", success: false });
      }
      validatedAltNumber = cleanAlt;
    }

    // OPTIONAL Aadhaar Number
    if (aadhaarNumber) {
      const AadhaarNumberRegex = /^[0-9]{12}$/;
      if (!AadhaarNumberRegex.test(aadhaarNumber)) {
        return res.status(400).json({ message: "Aadhaar number must be exactly 12 digits", success: false });
      }
      const isValidAadhaar = await KYC.findOne({ aadhaarNumber });
      if (isValidAadhaar) {
        return res.status(400).json({ message: "Aadhaar number already exists", success: false });
      }
    }

    // OPTIONAL Email
    let cleanEmail = null;
    if (req.body.email) {
      cleanEmail = req.body.email.toString().trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ message: "Invalid email format", success: false });
      }
      const existingEmail = await User.findOne({ email: cleanEmail });
      if (existingEmail) {
        return res.status(400).json({ message: "Email already exists", success: false });
      }
    }

    let initialExecutives = [];
    if (customerType === "Wholesaler" && (req.body.salesExecutiveIds || req.body.salesExecutiveId)) {
      let rawE = req.body.salesExecutiveIds || req.body.salesExecutiveId;
      if (typeof rawE === "string") {
        try {
          rawE = JSON.parse(rawE);
        } catch (e) {
          rawE = rawE.split(",").map((s) => s.trim());
        }
      }
      if (Array.isArray(rawE)) {
        initialExecutives = rawE
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
          .map((id) => new mongoose.Types.ObjectId(id));
      } else if (mongoose.Types.ObjectId.isValid(rawE)) {
        initialExecutives = [new mongoose.Types.ObjectId(rawE)];
      }
    }

    const newUser = new User({
      fullName, // Shop Name
      contactPersonName: cleanOwnerName,
      userId,
      mpin,
      customerType,
      address,
      city: cleanCity,
      salesExecutiveIds: initialExecutives,
      salesExecutiveId: initialExecutives[0] || null,
      image,
      phone: validatedPhone,
      alternateNumber: validatedAltNumber,
      email: cleanEmail,
      createdBy: "admin",
      isKycSubmitted: true,
    });
    await newUser.save();

    // Two-way sync: Add this wholesaler to assigned executives
    if (initialExecutives.length > 0 && mongoose.connection.readyState === 1) {
      await SalesExecutive.updateMany(
        { _id: { $in: initialExecutives } },
        { $addToSet: { assignedWholesalers: newUser._id } }
      );
    }

    if (!newUser) {
      return res
        .status(400)
        .json({ message: "User not created", success: false });
    }

    const newKYC = new KYC({
      userId: newUser._id,
      aadhaarFront: aadhaarFront || null,
      aadhaarBack: aadhaarBack || null,
      shopPhoto: shopPhoto || null,
      aadhaarNumber: aadhaarNumber || null,
      location: address ? address : null,
      status: "approved",
    });
    await newKYC.save();

    if (!newKYC) {
      const deletedUser = await User.findByIdAndDelete(newUser._id);
      return res
        .status(400)
        .json({ message: "KYC not created", success: false });
    }

    await User.findByIdAndUpdate(newUser._id, {
      $set: { isKycSubmitted: true },
    });

    const referralCodes = await import("referral-codes");

    // Generate a referral code
    const referralCode = referralCodes.generate({
      length: 8, // Length of referral code
      count: 1, // Generate one code
    })[0]; // Get the first code from the array
    const newReferral = new Referral({ userId: newUser._id, referralCode });
    await newReferral.save();
    if (!newReferral) {
      const deletedUser = await User.findByIdAndDelete(newUser._id);
      const deletedKYC = await KYC.findOneAndDelete({ aadhaarNumber });
      return res
        .status(400)
        .json({ message: "User not created", success: false });
    }
    res
      .status(201)
      .json({
        message: "User created successfully",
        user: newUser,
        kycDetails: newKYC,
        success: true,
      });
  } catch (error) {
    if (error?.code === 11000) {
      return res
        .status(400)
        .json({ message: "UserId or mobile number already exists", success: false });
    }
    console.log(error);
    res
      .status(500)
      .json({ message: "Server error", error: error.message, success: false });
  }
};

exports.getCustomerTypes = async (req, res) => {
  try {
    const customerTypes = ["Retailer", "Wholesaler"];
    return res.status(200).json({
      success: true,
      message: "Customer types fetched successfully",
      customerTypes,
    });

  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: 'Server error', error: error.message, success: false });
  }
};

exports.getAllUsers = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const searchTitle = req.query.searchTitle || '';
    const status = req.query.status; // 'active', 'blocked', 'all'
    const customerType = req.query.customerType; // 'Retailer', 'Wholesaler'
    const kycStatus = req.query.kycStatus; // 'approved', 'pending', 'rejected', 'not_submitted'
    const createdBy = req.query.createdBy; // 'self', 'admin', 'salesExecutive'
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;
    const sortOrder = req.query.sortOrder || req.query.sort;
    const sortDirection = (sortOrder === "asc" || sortOrder === "1") ? 1 : -1;

    const skip = (page - 1) * limit;

    const matchConditions = {};

    if (searchTitle) {
      matchConditions.$or = [
        { userId: { $regex: searchTitle, $options: 'i' } },
        { fullName: { $regex: searchTitle, $options: 'i' } },
        { contactPersonName: { $regex: searchTitle, $options: 'i' } },
        { phone: { $regex: searchTitle, $options: 'i' } },
        { alternateNumber: { $regex: searchTitle, $options: 'i' } },
        { email: { $regex: searchTitle, $options: 'i' } },
        { address: { $regex: searchTitle, $options: 'i' } },
        { city: { $regex: searchTitle, $options: 'i' } },
      ];
    }

    if (status === 'active') {
      matchConditions.isBlock = false;
    } else if (status === 'blocked') {
      matchConditions.isBlock = true;
    }

    if (customerType && customerType !== 'all') {
      matchConditions.customerType = { $regex: new RegExp(`^${customerType}$`, 'i') };
    }

    if (createdBy && createdBy !== 'all') {
      matchConditions.createdBy = createdBy;
    }

    if (startDate || endDate) {
      matchConditions.createdAt = {};
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        matchConditions.createdAt.$gte = s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        matchConditions.createdAt.$lte = e;
      }
    }

    const basePipeline = [
      { $match: matchConditions },
      {
        $lookup: {
          from: "kycs",
          localField: "_id",
          foreignField: "userId",
          as: "kycData",
        },
      },
      {
        $lookup: {
          from: "salesexecutives",
          localField: "salesExecutiveId",
          foreignField: "_id",
          as: "salesExecutiveData",
        },
      },
      {
        $lookup: {
          from: "salesexecutives",
          localField: "salesExecutiveIds",
          foreignField: "_id",
          pipeline: [
            { $project: { executiveName: 1, mobileNumber: 1, email: 1, cities: 1, city: 1 } },
          ],
          as: "assignedExecutives",
        },
      },
      {
        $addFields: {
          kycStatus: {
            $let: {
              vars: { kycDoc: { $arrayElemAt: ["$kycData", 0] } },
              in: {
                $cond: {
                  if: { $ne: ["$$kycDoc", null] },
                  then: "$$kycDoc.status",
                  else: {
                    $cond: {
                      if: { $eq: ["$isKycSubmitted", true] },
                      then: "pending",
                      else: "not_submitted",
                    },
                  },
                },
              },
            },
          },
          salesExecutiveName: {
            $ifNull: [{ $arrayElemAt: ["$salesExecutiveData.executiveName", 0] }, null],
          },
          salesExecutiveMobile: {
            $ifNull: [{ $arrayElemAt: ["$salesExecutiveData.mobileNumber", 0] }, null],
          },
        },
      },
    ];

    if (kycStatus && kycStatus !== 'all') {
      basePipeline.push({
        $match: {
          kycStatus: { $regex: new RegExp(`^${kycStatus}$`, 'i') },
        },
      });
    }

    const facetPipeline = [
      ...basePipeline,
      {
        $facet: {
          totalData: [
            { $sort: { createdAt: sortDirection, _id: sortDirection } },
            { $skip: skip },
            { $limit: limit },
            {
              $project: {
                kycData: 0,
                salesExecutiveData: 0,
              },
            },
          ],
          totalCount: [{ $count: "count" }],
        },
      },
    ];

    const [facetResult, summaryRaw, kycPendingCount, kycApprovedCount, kycRejectedCount] = await Promise.all([
      User.aggregate(facetPipeline),
      User.aggregate([
        {
          $group: {
            _id: null,
            totalCustomers: { $sum: 1 },
            activeCount: { $sum: { $cond: [{ $eq: ["$isBlock", false] }, 1, 0] } },
            blockedCount: { $sum: { $cond: [{ $eq: ["$isBlock", true] }, 1, 0] } },
            retailerCount: {
              $sum: {
                $cond: [
                  { $or: [{ $eq: ["$customerType", "Retailer"] }, { $eq: ["$customerType", null] }] },
                  1,
                  0
                ]
              }
            },
            wholesalerCount: { $sum: { $cond: [{ $eq: ["$customerType", "Wholesaler"] }, 1, 0] } },
            totalWithTaxDues: { $sum: { $ifNull: ["$totalWithTaxOrdersPendingAmount", 0] } },
            totalWithoutTaxDues: { $sum: { $ifNull: ["$totalWithoutTaxOrdersPendingAmount", 0] } },
          }
        }
      ]),
      KYC.countDocuments({ status: { $regex: /^pending$/i } }),
      KYC.countDocuments({ status: { $regex: /^approved$/i } }),
      KYC.countDocuments({ status: { $regex: /^rejected$/i } }),
    ]);

    const users = facetResult[0]?.totalData || [];
    const totalUsers = facetResult[0]?.totalCount[0]?.count || 0;
    const totalPages = Math.ceil(totalUsers / limit) || (totalUsers === 0 ? 0 : 1);

    const totalDues = (summaryRaw[0]?.totalWithTaxDues || 0) + (summaryRaw[0]?.totalWithoutTaxDues || 0);

    const summary = {
      totalCustomers: summaryRaw[0]?.totalCustomers || 0,
      activeCount: summaryRaw[0]?.activeCount || 0,
      blockedCount: summaryRaw[0]?.blockedCount || 0,
      retailerCount: summaryRaw[0]?.retailerCount || 0,
      wholesalerCount: summaryRaw[0]?.wholesalerCount || 0,
      kycPendingCount: kycPendingCount || 0,
      kycApprovedCount: kycApprovedCount || 0,
      kycRejectedCount: kycRejectedCount || 0,
      totalPendingDues: totalDues,
    };

    return res.status(200).json({
      success: true,
      message: 'All users fetched successfully',
      users,
      currentPage: page,
      totalPages,
      totalUsers,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
      summary,
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: 'Server error', error: error.message, success: false });
  }
};

// Get a user by ID
exports.getAdminUserById = async (req, res) => {
  try {
      const { userId } = req.params;
      if(!userId){
        return res.status(400).json({ message: 'userId is required', success: false });
      }

      if(!mongoose.Types.ObjectId.isValid(userId)){
        return res.status(400).json({ message: 'Invalid userId', success: false });
      }

      const user = await User.findById(userId)
        .populate('salesExecutiveId', 'executiveName mobileNumber email cities city')
        .populate('salesExecutiveIds', 'executiveName mobileNumber email cities city');
      if (!user) {
          return res.status(404).json({ message: 'User not found', success: false });
      }

      const kyc = await KYC.findOne({ userId });

      res.status(200).json({ user, kycDetails: kyc ? kyc : [], success: true, message: 'User data fetch successfull' });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: 'Server error', error: error.message, success: false });
  }
};


// Update a user by ID and optionally update KYC status
exports.adminUpdateUser = async (req, res) => {
  try {
      const { userDocId } = req.params;
      let {
        userId,
        mpin,
        fullName,
        address,
        kycStatus,
        status,
        aadhaarNumber,
        phone,
        email,
        gender,
        customerType,
        bio,
      } = req.body;

      const image = req.files?.image ? req.files?.image[0].path : null;
      const aadhaarFront = req.files?.aadhaarFront ? req.files.aadhaarFront[0].path : null;
      const aadhaarBack = req.files?.aadhaarBack ? req.files.aadhaarBack[0].path : null;
      const shopPhoto = req.files?.shopPhoto ? req.files.shopPhoto[0].path : null; 

      if (!userDocId) {
          return res.status(400).json({ message: 'userDocId is required', success: false });
      }
      if (!mongoose.Types.ObjectId.isValid(userDocId)) {
          return res.status(400).json({ message: 'Invalid Id', success: false });
      }

      // Create an object with only the fields that are provided in the request
      let updateFields = {};
      if (mpin) { 
        const mpinRegex = /^[0-9]{4}$/; // Exactly 4 digits
        if (!mpinRegex.test(mpin)) {
          return res.status(400).json({ message: 'mpin must be exactly 4 digits', success: false });
        }
        updateFields.mpin = mpin;
      }

      if (userId) {
        const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
        if (/\s/.test(cleanUserId)) {
          return res.status(400).json({ message: "userId cannot contain spaces", success: false });
        }
        const existingUser = await findUserByUserIdCaseInsensitive(cleanUserId);

        if (existingUser && existingUser._id.toString() !== userDocId) {
          return res.status(400).json({ message: 'UserId already exists', success: false });
        }
        updateFields.userId = cleanUserId;
      } 

      if (fullName !== undefined) updateFields.fullName = fullName;
      if (req.body.contactPersonName !== undefined) {
        updateFields.contactPersonName = req.body.contactPersonName ? req.body.contactPersonName.toString().trim() : null;
      }
      if (req.body.alternateNumber !== undefined) {
        const cleanAlt = req.body.alternateNumber ? String(req.body.alternateNumber).trim().replace(/^\+91/, '').replace(/\D/g, '') : null;
        if (cleanAlt && !/^[0-9]{10}$/.test(cleanAlt)) {
          return res.status(400).json({ message: "Alternate number must be exactly 10 digits", success: false });
        }
        updateFields.alternateNumber = cleanAlt;
      }
      if (address !== undefined) updateFields.address = address;
      if (req.body.city !== undefined) {
        updateFields.city = req.body.city ? req.body.city.toString().trim() : "";
      }
      if (bio !== undefined) updateFields.bio = bio;

      if (customerType !== undefined && customerType !== null && customerType !== "") {
        const ct = customerType.toString().trim();
        if (ct.toLowerCase() !== "retailer" && ct.toLowerCase() !== "wholesaler") {
          return res.status(400).json({ message: "customerType must be 'Retailer' or 'Wholesaler'", success: false });
        }
        updateFields.customerType = ct.toLowerCase() === "wholesaler" ? "Wholesaler" : "Retailer";
      }

      // Sales Executive assignment (Only for Wholesalers)
      if (req.body.salesExecutiveIds !== undefined || req.body.salesExecutiveId !== undefined) {
        const currentUser = await User.findById(userDocId);
        const effectiveType = (updateFields.customerType || currentUser?.customerType || "").toLowerCase();

        if (effectiveType === "wholesaler") {
          let rawE = req.body.salesExecutiveIds !== undefined ? req.body.salesExecutiveIds : req.body.salesExecutiveId;
          if (typeof rawE === "string") {
            try {
              rawE = JSON.parse(rawE);
            } catch (e) {
              rawE = rawE.split(",").map((s) => s.trim());
            }
          }
          let newExecutiveIds = [];
          if (Array.isArray(rawE)) {
            newExecutiveIds = rawE
              .filter((id) => mongoose.Types.ObjectId.isValid(id))
              .map((id) => new mongoose.Types.ObjectId(id));
          } else if (mongoose.Types.ObjectId.isValid(rawE)) {
            newExecutiveIds = [new mongoose.Types.ObjectId(rawE)];
          }

          // Two-way sync with SalesExecutive.assignedWholesalers
          const oldExecutiveIds = (currentUser?.salesExecutiveIds || []).map((id) => id.toString());
          const newExecutiveIdStrs = newExecutiveIds.map((id) => id.toString());

          const removedExecIds = oldExecutiveIds.filter((id) => !newExecutiveIdStrs.includes(id));
          const addedExecIds = newExecutiveIds.filter((id) => !oldExecutiveIds.includes(id.toString()));

          if (mongoose.connection.readyState === 1) {
            if (removedExecIds.length > 0) {
              await SalesExecutive.updateMany(
                { _id: { $in: removedExecIds } },
                { $pull: { assignedWholesalers: new mongoose.Types.ObjectId(userDocId) } }
              );
            }
            if (addedExecIds.length > 0) {
              await SalesExecutive.updateMany(
                { _id: { $in: addedExecIds } },
                { $addToSet: { assignedWholesalers: new mongoose.Types.ObjectId(userDocId) } }
              );
            }
          }

          updateFields.salesExecutiveIds = newExecutiveIds;
          updateFields.salesExecutiveId = newExecutiveIds[0] || null;
        } else if (req.body.salesExecutiveIds || req.body.salesExecutiveId) {
          return res.status(400).json({
            message: "Sales executives can only be assigned to Wholesaler customers",
            success: false,
          });
        }
      }

      if (email !== undefined) {
        const cleanEmail = email ? email.toString().trim().toLowerCase() : null;
        if (cleanEmail) {
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({ message: "Invalid email format", success: false });
          }
          const existingEmail = await User.findOne({ email: cleanEmail });
          if (existingEmail && existingEmail._id.toString() !== userDocId) {
            return res.status(400).json({ message: "Email already exists", success: false });
          }
        }
        updateFields.email = cleanEmail;
      }

      if (gender !== undefined) {
        const g = gender ? gender.toString().trim().toLowerCase() : null;
        if (g && !["male", "female", "other"].includes(g)) {
          return res.status(400).json({ message: "gender must be 'male', 'female', or 'other'", success: false });
        }
        updateFields.gender = g;
      }

      if (image) {
        const existingUser = await User.findById(userDocId);
        if (existingUser && existingUser.image) {
          const publicId = existingUser.image?.split("/upload/")[1]?.split(".")[0]?.split("/").slice(1).join("/");
          if (publicId) {
            await cloudinary.uploader.destroy(publicId, (error, result) => {
              if (error) {
                console.error(`Error deleting image ${publicId} from Cloudinary:`, error);
              } else {
                console.log(`Image ${publicId} deleted from Cloudinary:`, result);
              }
            });
          }
        }
       
        updateFields.image = image;
      } 

      if (phone !== undefined) {
        const cleanPhone = phone ? String(phone).trim().replace(/^\+91/, '').replace(/\D/g, '') : null;
        if (cleanPhone) {
          const phoneRegex = /^[0-9]{10}$/;
          if (!phoneRegex.test(cleanPhone)) {
            return res.status(400).json({ message: 'Phone number must be exactly 10 digits.', success: false });
          }
          const existingUser = await User.findOne({ phone: cleanPhone });
          if (existingUser && existingUser._id.toString() !== userDocId) {
            return res.status(400).json({ message: 'Phone number already exists', success: false });
          }
          updateFields.phone = cleanPhone;
        } else {
          updateFields.phone = null;
        }
      }
     
      // Update user details only if at least one field is provided
      let updatedUser = null;
      if (Object.keys(updateFields).length > 0) {
          updatedUser = await User.findByIdAndUpdate(userDocId, updateFields, { new: true });
          if (!updatedUser) {
              return res.status(404).json({ message: 'User not found', success: false });
          }
      }

      // If kycStatus or status is provided, update KYC status
      const incomingStatus = (kycStatus || status)?.toString()?.toLowerCase()?.trim();
      let updatedKYC = await KYC.findOne({ userId: userDocId });

      if (incomingStatus) {
          const validKYCStatus = ['pending', 'approved', 'rejected'];
          if (!validKYCStatus.includes(incomingStatus)) {
              return res.status(400).json({ message: 'Invalid KYC status. Allowed: pending, approved, rejected', success: false });
          }
          if (!updatedKYC) {
              updatedKYC = new KYC({
                  userId: userDocId,
                  status: incomingStatus
              });
          } else {
              updatedKYC.status = incomingStatus;
          }

          if (incomingStatus === 'approved') {
              await User.findByIdAndUpdate(userDocId, { $set: { isKycSubmitted: true } });
          }
      }

      if (aadhaarNumber) {
        const cleanAadhaar = String(aadhaarNumber).trim();
        const AadhaarNumberRegex = /^[0-9]{12}$/; // Exactly 12 digits
        if (!AadhaarNumberRegex.test(cleanAadhaar)) {
          return res.status(400).json({ message: "Aadhaar number must be exactly 12 digits", success: false });
        }
        const existingUser = await KYC.findOne({ aadhaarNumber: cleanAadhaar });
        if (existingUser && existingUser.userId.toString() !== userDocId.toString()) {
          return res.status(400).json({ message: "Aadhaar number already exists", success: false });
        }
        if (!updatedKYC) {
          updatedKYC = new KYC({ userId: userDocId, aadhaarNumber: cleanAadhaar });
        } else {
          updatedKYC.aadhaarNumber = cleanAadhaar;
        }
      }

      if (aadhaarFront) {
        if (updatedKYC && updatedKYC.aadhaarFront) {
          const publicId = updatedKYC.aadhaarFront?.split("/upload/")[1]?.split(".")[0]?.split("/").slice(1).join("/");
          if (publicId) {
            await cloudinary.uploader.destroy(publicId, (error, result) => {
              if (error) console.error(`Error deleting image ${publicId} from Cloudinary:`, error);
            });
          }
        }
        if (!updatedKYC) updatedKYC = new KYC({ userId: userDocId });
        updatedKYC.aadhaarFront = aadhaarFront;
      } 

      if (aadhaarBack) {
        if (updatedKYC && updatedKYC.aadhaarBack) {
          const publicId = updatedKYC.aadhaarBack?.split("/upload/")[1]?.split(".")[0]?.split("/").slice(1).join("/");
          if (publicId) {
            await cloudinary.uploader.destroy(publicId, (error, result) => {
              if (error) console.error(`Error deleting image ${publicId} from Cloudinary:`, error);
            });
          }
        }
        if (!updatedKYC) updatedKYC = new KYC({ userId: userDocId });
        updatedKYC.aadhaarBack = aadhaarBack;
      } 

      if (shopPhoto) {
        if (updatedKYC && updatedKYC.shopPhoto) {
          const publicId = updatedKYC.shopPhoto?.split("/upload/")[1]?.split(".")[0]?.split("/").slice(1).join("/");
          if (publicId) {
            await cloudinary.uploader.destroy(publicId, (error, result) => {
              if (error) console.error(`Error deleting image ${publicId} from Cloudinary:`, error);
            });
          }
        }
        if (!updatedKYC) updatedKYC = new KYC({ userId: userDocId });
        updatedKYC.shopPhoto = shopPhoto;
      } 

      if (updatedKYC) {
        if (address !== undefined) {
          updatedKYC.location = address;
        }
        await updatedKYC.save();
      }

      const newUser = await User.findById(userDocId)
        .populate('salesExecutiveId', 'executiveName mobileNumber email cities city')
        .populate('salesExecutiveIds', 'executiveName mobileNumber email cities city');
      return res.status(200).json({ 
          message: 'User updated successfully', 
          user: newUser,
          kycDetails: updatedKYC,
          success: true
      });

  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: 'Server error', error: error.message, success: false });
  }
};

// Delete a user by ID
exports.deleteUser = async (req, res) => {
  try {
    const { userId } = req.params;

    // Validate ObjectId format
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid customer ID format",
        error: "Invalid customer ID format"
      });
    }

    // Check if the user exists
    const existingUser = await User.findById(userId);
    if (!existingUser) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
        error: "Customer not found"
      });
    }

    // 1. Check outstanding balance
    const withTaxOutstanding = Number(existingUser.totalWithTaxOrdersPendingAmount || 0);
    const withoutTaxOutstanding = Number(existingUser.totalWithoutTaxOrdersPendingAmount || 0);
    const totalOutstanding = Number((withTaxOutstanding + withoutTaxOutstanding).toFixed(2));

    if (totalOutstanding > 0) {
      return res.status(400).json({
        success: false,
        message: `Customer cannot be deleted because they have an outstanding balance of ₹${totalOutstanding.toFixed(2)}. Only fresh customers without pending balance or orders can be deleted.`,
        error: `Customer has pending outstanding balance of ₹${totalOutstanding.toFixed(2)}`
      });
    }

    // 2. Check Customer App Orders
    const orderCount = await Order.countDocuments({ userId });
    if (orderCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Customer cannot be deleted because they have ${orderCount} existing order(s). Only fresh customers with no order history can be deleted.`,
        error: `Customer has ${orderCount} existing order(s)`
      });
    }

    // 3. Check Sales Orders (created by sales executive)
    const salesOrderCount = await SalesOrder.countDocuments({ userId });
    if (salesOrderCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Customer cannot be deleted because they have ${salesOrderCount} sales order(s). Only fresh customers with no order history can be deleted.`,
        error: `Customer has ${salesOrderCount} existing sales order(s)`
      });
    }

    // 4. Check Dummy / Pending Orders
    const dummyOrderCount = await dummyOrder.countDocuments({ userId });
    if (dummyOrderCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Customer cannot be deleted because they have ${dummyOrderCount} pending/unconfirmed order(s). Only fresh customers can be deleted.`,
        error: `Customer has ${dummyOrderCount} pending order(s)`
      });
    }

    // 5. Check Payments
    if (existingUser.phone) {
      const paymentCount = await Payment.countDocuments({ phoneNumber: existingUser.phone });
      if (paymentCount > 0) {
        return res.status(400).json({
          success: false,
          message: `Customer cannot be deleted because they have ${paymentCount} payment transaction(s). Only fresh customers with no transactions can be deleted.`,
          error: `Customer has ${paymentCount} existing payment record(s)`
        });
      }
    }

    // 6. Check Product Reviews
    const reviewCount = await productReviewModel.countDocuments({ userId });
    if (reviewCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Customer cannot be deleted because they have posted ${reviewCount} product review(s). Only fresh customers can be deleted.`,
        error: `Customer has ${reviewCount} product review(s)`
      });
    }

    // Clean up fresh customer assets/records if any exist (e.g. initial empty cart, KYC doc, referral code)
    const deletedCart = await Cart.deleteOne({ userId });
    const deletedKYC = await KYC.findOneAndDelete({ userId });
    const deletedReferral = await Referral.findOneAndDelete({ userId });

    // Delete user
    await User.findByIdAndDelete(userId);

    return res.status(200).json({
      success: true,
      message: "Customer deleted successfully",
      data: {
        userId,
        deletedCartCount: deletedCart ? deletedCart.deletedCount : 0,
        deletedKYCCount: deletedKYC ? 1 : 0,
        deletedReferralCount: deletedReferral ? 1 : 0
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error deleting customer",
      error: error.message
    });
  }
};

exports.submitKYC = async (req, res) => {
  try {
      const { location, userId, aadhaarNumber } = req.body;

      const resolvedInputId = userId || req.customer?._id?.toString() || req.user?._id?.toString() || '';
      const cleanUserId = typeof resolvedInputId === 'string' ? resolvedInputId.trim() : String(resolvedInputId || '').trim();
      const cleanAadhaar = typeof aadhaarNumber === 'string' ? aadhaarNumber.trim().replace(/\s+/g, '') : String(aadhaarNumber || '').trim().replace(/\s+/g, '');
      const cleanLocation = typeof location === 'string' ? location.trim() : (location ?? null);

      // Check if the user exists
      if (!cleanUserId) {
          return res.status(400).json({ message: 'userId is required', success: false });
      }

      let user = null;
      if (mongoose.Types.ObjectId.isValid(cleanUserId)) {
          user = await User.findById(cleanUserId);
      }
      if (!user) {
          user = await User.findOne({ userId: cleanUserId });
      }

      if (!user) {
          return res.status(404).json({ message: 'User not found', success: false });
      }

      // OPTIONAL Aadhaar Number (validated only if provided)
      if (cleanAadhaar) {
          const AadhaarNumberRegex = /^[0-9]{12}$/; // Exactly 12 digits
          if (!AadhaarNumberRegex.test(cleanAadhaar)) {
              return res.status(400).json({ message: 'Aadhaar number must be exactly 12 digits', success: false });
          }

          const exitsAdharNumber = await KYC.findOne({ aadhaarNumber: cleanAadhaar, userId: { $ne: user._id } });
          if (exitsAdharNumber) {
              return res.status(400).json({ message: 'Aadhaar number already exists', success: false });
          }
      }

      const aadhaarFront = req.files?.aadhaarFront
        ? (Array.isArray(req.files.aadhaarFront) ? req.files.aadhaarFront[0].path : req.files.aadhaarFront.path)
        : null;
      const aadhaarBack = req.files?.aadhaarBack
        ? (Array.isArray(req.files.aadhaarBack) ? req.files.aadhaarBack[0].path : req.files.aadhaarBack.path)
        : null;
      const shopPhoto = req.files?.shopPhoto
        ? (Array.isArray(req.files.shopPhoto) ? req.files.shopPhoto[0].path : req.files.shopPhoto.path)
        : null;

      let existingKYC = await KYC.findOne({ userId: user._id });

      // Matching adminAddUser: only shopPhoto is mandatory on first KYC submission
      if (!existingKYC && !shopPhoto) {
        return res.status(400).json({ message: 'Shop Photo is mandatory for KYC', success: false });
      }

      if (existingKYC) {
        if (existingKYC.status === 'approved') {
          return res.status(400).json({ message: 'KYC already approved for this user', success: false });
        }
        // Update existing KYC record
        if (cleanLocation) existingKYC.location = cleanLocation;
        if (cleanAadhaar) existingKYC.aadhaarNumber = cleanAadhaar;
        if (aadhaarFront) existingKYC.aadhaarFront = aadhaarFront;
        if (aadhaarBack) existingKYC.aadhaarBack = aadhaarBack;
        if (shopPhoto) existingKYC.shopPhoto = shopPhoto;
        existingKYC.status = 'pending';
        existingKYC.updatedAt = new Date();
        await existingKYC.save();

        await User.findByIdAndUpdate(user._id, { $set: { isKycSubmitted: true } });

        return res.status(200).json({
          message: 'KYC submitted successfully',
          kyc: existingKYC,
          status: 'pending',
          statusMessage: 'Your KYC verification is pending admin approval.',
          success: true
        });
      }

      // Create and save new KYC record
      const newKYC = new KYC({
          userId: user._id,
          aadhaarFront,
          aadhaarBack,
          location: cleanLocation || null,
          shopPhoto,
          aadhaarNumber: cleanAadhaar || null,
          status: 'pending'
      });

      await newKYC.save();
      await User.findByIdAndUpdate(user._id, { $set: { isKycSubmitted: true } });

      return res.status(201).json({
        message: 'KYC submitted successfully',
        kyc: newKYC,
        status: 'pending',
        statusMessage: 'Your KYC verification is pending admin approval.',
        success: true
      });

  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: 'Server error', error: error.message, success: false });
  }
};


exports.adminUserBlockUnblock = async (req,res)=>{
  try {
    const { userId } = req.params;
 
    if (!userId) {
      return res.status(400).json({ message: "User ID is required", success: false });
    }
 
    let user = null;
    const cleanId = String(userId).trim();
    if (mongoose.Types.ObjectId.isValid(cleanId)) {
      user = await User.findById(cleanId);
    }
    if (!user) {
      user = await User.findOne({ userId: cleanId });
    }
    if (!user) {
      user = await User.findOne({ phone: cleanId });
    }
    
    if (!user) {
      return res.status(404).json({ message: "User not found", success: false });
    }
 
    // Toggle the isBlock status and revoke active tokens on block
    user.isBlock = !user.isBlock;
    if (user.isBlock) {
      user.tokenVersion = Number(user.tokenVersion || 0) + 1;
      user.refreshToken = null;
    }
    await user.save();

    // Emit real-time socket notification to force-logout blocked customer immediately
    emitCustomerAccountStatus(user._id, {
      isBlock: user.isBlock,
      code: user.isBlock ? "ACCOUNT_BLOCKED" : "ACCOUNT_ACTIVE",
      message: user.isBlock
        ? "Your account has been blocked by administrator. Please contact customer support."
        : "Your account has been unblocked.",
    });

    return res.status(200).json({
      message: `User ${user.isBlock ? "blocked" : "unblocked"} successfully`,
      success: true,
      userId: user.userId,
      isBlock: user.isBlock,
    });
 
  } catch (error) {
    console.error("Error toggling user block status:", error);
    return res.status(500).json({ message: "Server error", error: error.message, success: false });
  }
}

exports.getAllUsersList = async (req, res) => {
  try {
    const users = await User.find({}, { _id: 1, fullName: 1, contactPersonName: 1, city: 1, phone: 1 });
    
    return res.status(200).json({ message: "Users list fetched successfully", data: users, success: true });

  }
  catch (error) {
    console.error("Error getting users list:", error);
    return res.status(500).json({ message: "Server error", error: error.message, success: false });
  }
};

/**
 * ASSIGN SALES EXECUTIVE(S) TO WHOLESALER
 * Route: POST /api/admin/users/:userId/executives
 */
exports.assignExecutivesToWholesaler = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: "Invalid user ID format", success: false });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: "Customer not found", success: false });
    }

    if ((user.customerType || "").toLowerCase() !== "wholesaler") {
      return res.status(400).json({
        message: "Sales executives can only be assigned to Wholesaler customers",
        success: false,
      });
    }

    let inputIds = req.body.executiveIds || req.body.executiveId || [];
    if (!Array.isArray(inputIds)) {
      inputIds = [inputIds];
    }
    const cleanIds = inputIds
      .filter((eId) => mongoose.Types.ObjectId.isValid(eId))
      .map((eId) => new mongoose.Types.ObjectId(eId));

    if (cleanIds.length === 0) {
      return res.status(400).json({ message: "No valid executive IDs provided", success: false });
    }

    // Verify executives exist
    const validExecutives = await SalesExecutive.find({ _id: { $in: cleanIds } });
    if (validExecutives.length === 0) {
      return res.status(400).json({ message: "No valid sales executives found", success: false });
    }

    const verifiedIds = validExecutives.map((e) => e._id);

    // Update customer (prevent duplicates with $addToSet)
    await User.findByIdAndUpdate(userId, {
      $addToSet: { salesExecutiveIds: { $each: verifiedIds } },
      $set: { salesExecutiveId: verifiedIds[0] },
    });

    // Bidirectional sync: update executives
    await SalesExecutive.updateMany(
      { _id: { $in: verifiedIds } },
      { $addToSet: { assignedWholesalers: user._id } }
    );

    const updatedUser = await User.findById(userId)
      .populate("salesExecutiveIds", "executiveName mobileNumber email cities city")
      .populate("salesExecutiveId", "executiveName mobileNumber email cities city");

    return res.status(200).json({
      message: `${verifiedIds.length} executive(s) successfully assigned to wholesaler`,
      user: updatedUser,
      success: true,
    });
  } catch (error) {
    console.error("Error assigning executives to wholesaler:", error);
    return res.status(500).json({ message: "Server error", error: error.message, success: false });
  }
};

/**
 * UNASSIGN SALES EXECUTIVE FROM WHOLESALER
 * Route: DELETE /api/admin/users/:userId/executives/:executiveId
 */
exports.unassignExecutiveFromWholesaler = async (req, res) => {
  try {
    const { userId, executiveId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(userId) || !mongoose.Types.ObjectId.isValid(executiveId)) {
      return res.status(400).json({ message: "Invalid ID format", success: false });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: "Customer not found", success: false });
    }

    // Pull from customer
    await User.findByIdAndUpdate(userId, {
      $pull: { salesExecutiveIds: new mongoose.Types.ObjectId(executiveId) },
    });

    // If primary was this executive, pick next remaining
    if (user.salesExecutiveId && user.salesExecutiveId.toString() === executiveId.toString()) {
      const remaining = (user.salesExecutiveIds || []).filter(
        (id) => id.toString() !== executiveId.toString()
      );
      await User.findByIdAndUpdate(userId, {
        $set: { salesExecutiveId: remaining[0] || null },
      });
    }

    // Bidirectional sync: pull from executive
    await SalesExecutive.findByIdAndUpdate(executiveId, {
      $pull: { assignedWholesalers: user._id },
    });

    const updatedUser = await User.findById(userId)
      .populate("salesExecutiveIds", "executiveName mobileNumber email cities city")
      .populate("salesExecutiveId", "executiveName mobileNumber email cities city");

    return res.status(200).json({
      message: "Sales executive successfully unassigned from wholesaler",
      user: updatedUser,
      success: true,
    });
  } catch (error) {
    console.error("Error unassigning executive from wholesaler:", error);
    return res.status(500).json({ message: "Server error", error: error.message, success: false });
  }
};

/**
 * GET AVAILABLE SALES EXECUTIVES FOR WHOLESALER
 * Route: GET /api/admin/users/:userId/available-executives
 */
exports.getAvailableExecutivesForWholesaler = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: "Invalid user ID format", success: false });
    }

    const user = await User.findById(userId).lean();
    if (!user) {
      return res.status(404).json({ message: "Customer not found", success: false });
    }

    const assignedIds = (user.salesExecutiveIds || []).map((id) => id.toString());

    const availableExecutives = await SalesExecutive.find({
      status: "active",
      _id: { $nin: assignedIds.map((id) => new mongoose.Types.ObjectId(id)) },
    })
      .select("_id executiveName mobileNumber email cities city")
      .sort({ executiveName: 1 })
      .lean();

    return res.status(200).json({
      message: "Available executives fetched successfully",
      data: availableExecutives,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching available executives for wholesaler:", error);
    return res.status(500).json({ message: "Server error", error: error.message, success: false });
  }
};