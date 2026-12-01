const mongoose = require("mongoose");
const User = require("../../models/userModel");
const KYC = require("../../models/kycModel");
const Referral = require("../../models/referralModel");
const SalesOrder = require("../../models/salesOrderModel");
const SalesExecutive = require("../../models/salesExecutiveModel");
const OtpVerification = require("../../models/otpVerificationModel");
const adminNotification = require("../../models/adminNotificationModel");
const { createNotificationForAdmin } = require("../../utils/socketHandler");
const { cloudinary } = require("../../utils/cloudinary");
const { formatCurrency, formatOrderId, formatDateTime } = require("./salesDashboard.controller");
const { resolveExecutiveLocation } = require("../../utils/trackingHelper");
const {
  isCustomerVisibleToExecutive,
  fetchMergedOrdersForScope,
} = require("../../utils/customerAccessHelper");

/**
 * 1. FORM HELPER: GET CUSTOMER TYPES DROPDOWN
 * Route: GET /api/sales/customers/customer-types
 */
const getCustomerTypes = async (req, res) => {
  try {
    const customerTypes = [
      { type: "Retailer", label: "Retailer" },
      { "type": "Wholesaler", label: "Wholesaler" },
    ];
    return res.status(200).json({
      success: true,
      message: "Customer types fetched successfully",
      data: customerTypes,
      customerTypes: ["Retailer", "Wholesaler"],
    });
  } catch (error) {
    console.error("getCustomerTypes Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching customer types",
      error: error.message,
    });
  }
};

/**
 * 2. SEND OTP FOR MOBILE VERIFICATION
 * Triggered when executive taps "Verify" next to Contact Number
 * Route: POST /api/sales/customers/send-otp
 */
const sendCustomerOtp = async (req, res) => {
  try {
    const rawPhone = req.body.phone || req.body.contactNumber;
    if (!rawPhone) {
      return res.status(400).json({
        success: false,
        message: "Contact number is required",
      });
    }

    const cleanPhone = String(rawPhone).trim().replace(/^\+91/, "").replace(/\D/g, "");
    const phoneRegex = /^[0-9]{10}$/;
    if (!phoneRegex.test(cleanPhone)) {
      return res.status(400).json({
        success: false,
        message: "Contact number must be exactly 10 digits",
      });
    }

    // Check if phone number is already registered
    const existingUser = await User.findOne({ phone: cleanPhone });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "Customer already exists with this mobile number",
      });
    }

    // Generate 4-digit numeric OTP
    const otp = Math.floor(1000 + Math.random() * 9000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes expiry

    await OtpVerification.findOneAndUpdate(
      { phone: cleanPhone, purpose: "customer_registration" },
      { otp, isVerified: false, expiresAt },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({
      success: true,
      message: `A 4 digit OTP has been sent to customer mobile number ${cleanPhone}`,
      data: {
        phone: cleanPhone,
        otp, // included for app testing & demo
        expiresIn: "10 minutes",
      },
    });
  } catch (error) {
    console.error("sendCustomerOtp Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while sending OTP",
      error: error.message,
    });
  }
};

/**
 * 3. VERIFY CUSTOMER OTP
 * Triggered from the "Verify OTP" modal
 * Route: POST /api/sales/customers/verify-otp
 */
const verifyCustomerOtp = async (req, res) => {
  try {
    const rawPhone = req.body.phone || req.body.contactNumber;
    const rawOtp = req.body.otp;

    if (!rawPhone || !rawOtp) {
      return res.status(400).json({
        success: false,
        message: "Phone number and OTP are required",
      });
    }

    const cleanPhone = String(rawPhone).trim().replace(/^\+91/, "").replace(/\D/g, "");
    const cleanOtp = String(rawOtp).trim();

    if (!/^[0-9]{4}$/.test(cleanOtp)) {
      return res.status(400).json({
        success: false,
        message: "OTP must be exactly 4 digits",
      });
    }

    const record = await OtpVerification.findOne({
      phone: cleanPhone,
      purpose: "customer_registration",
    });

    if (!record) {
      return res.status(400).json({
        success: false,
        message: "No OTP request found for this phone number. Please request a new OTP.",
      });
    }

    if (new Date() > new Date(record.expiresAt)) {
      return res.status(400).json({
        success: false,
        message: "OTP has expired. Please request a new OTP.",
      });
    }

    if (record.otp !== cleanOtp) {
      return res.status(400).json({
        success: false,
        message: "Invalid OTP. Please check and try again.",
      });
    }

    record.isVerified = true;
    await record.save();

    return res.status(200).json({
      success: true,
      message: "Mobile number verified successfully",
      isVerified: true,
      phone: cleanPhone,
    });
  } catch (error) {
    console.error("verifyCustomerOtp Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while verifying OTP",
      error: error.message,
    });
  }
};

/**
 * 4. CREATE CUSTOMER (Add Customer Screen)
 * Saves customer with createdBy: "salesExecutive", creates KYC & Referral
 * Route: POST /api/sales/customers/create
 */
const createCustomer = async (req, res) => {
  try {
    const executive = req.salesExecutive;
    let {
      fullName, // Shop Name (Mandatory)
      customerType, // 'Retailer' or 'Wholesaler' (Optional, defaults to Retailer)
      userId, // User ID (Mandatory)
      mpin, // 4-digit MPIN (Optional, defaults to last 4 digits of phone or 1234)
      address, // Shop Address (Compulsory)
      shopAddress,
      city, // City (Compulsory)
      contactPersonName, // Owner Name (Optional)
      ownerName,
      phone, // Contact Person Number (Compulsory & Unique)
      contactNumber,
      alternateNumber, // Alternate Contact Number (Optional)
      gender, // Optional
      aadhaarNumber, // Optional
      email, // Optional
    } = req.body;

    // Field consolidation & normalization
    const cleanOwnerName = (contactPersonName || ownerName || "").toString().trim() || null;
    const cleanPhone = (phone || contactNumber || "").toString().trim().replace(/^\+91/, "").replace(/\D/g, "");
    const cleanAlt = (alternateNumber || "").toString().trim().replace(/^\+91/, "").replace(/\D/g, "");
    userId = typeof userId === "string" ? userId.trim() : "";
    mpin = typeof mpin === "string" ? mpin.trim() : "";
    fullName = typeof fullName === "string" ? fullName.trim() : "";
    customerType = typeof customerType === "string" ? customerType.trim() : "";
    email = typeof email === "string" ? email.trim() : "";
    aadhaarNumber = typeof aadhaarNumber === "string" ? aadhaarNumber.trim().replace(/\s+/g, "") : "";

    // 1. Mandatory Shop Name validation
    if (!fullName) {
      return res.status(400).json({
        success: false,
        message: "Shop Name (Full Name) is required",
      });
    }

    // 2. Mandatory User ID validation
    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "User ID is required",
      });
    }

    if (/\s/.test(userId)) {
      return res.status(400).json({
        success: false,
        message: "userId cannot contain spaces",
      });
    }

    // 3. Mandatory Mobile Number (Phone) validation
    if (!cleanPhone) {
      return res.status(400).json({
        success: false,
        message: "Contact Person Number (Mobile Number) is required",
      });
    }

    if (!/^[0-9]{10}$/.test(cleanPhone)) {
      return res.status(400).json({
        success: false,
        message: "Contact Person Number must be exactly 10 digits",
      });
    }
    const validatedPhone = cleanPhone;

    // 4. MPIN validation (Optional: defaults to last 4 digits of phone or 1234)
    if (!mpin) {
      mpin = cleanPhone.length >= 4 ? cleanPhone.slice(-4) : "1234";
    } else if (!/^[0-9]{4}$/.test(mpin)) {
      return res.status(400).json({
        success: false,
        message: "mpin must be exactly 4 digits",
      });
    }

    // 5. Customer Type validation (Optional, defaults to Retailer)
    let normalizedCustomerType = "Retailer";
    if (customerType) {
      const lowerType = customerType.toLowerCase();
      if (lowerType !== "retailer" && lowerType !== "wholesaler") {
        return res.status(400).json({
          success: false,
          message: "customerType must be 'Retailer' or 'Wholesaler'",
        });
      }
      normalizedCustomerType = lowerType === "wholesaler" ? "Wholesaler" : "Retailer";
    }

    // 6. Resolve City (Compulsory with executive fallback)
    const execCities = executive && Array.isArray(executive.cities) && executive.cities.length > 0 
      ? executive.cities 
      : (executive && executive.city ? [executive.city] : []);
    const cleanCity = (city || req.body.city || "").toString().trim() || execCities[0] || (executive && executive.city) || "Nagpur";

    // 7. Shop Address validation (with city fallback)
    let cleanAddress = (address || shopAddress || "").toString().trim();
    if (!cleanAddress) {
      cleanAddress = cleanCity ? `${fullName}, ${cleanCity}` : fullName;
    }

    // 8. Alternate Number validation (Optional)
    let validatedAltNumber = null;
    if (cleanAlt) {
      if (!/^[0-9]{10}$/.test(cleanAlt)) {
        return res.status(400).json({
          success: false,
          message: "Alternate Number must be exactly 10 digits",
        });
      }
      validatedAltNumber = cleanAlt;
    }

    // 9. Gender validation (Optional)
    let cleanGender = null;
    if (gender !== undefined && gender !== null && gender !== "") {
      const g = gender.toString().trim().toLowerCase();
      if (!["male", "female", "other"].includes(g)) {
        return res.status(400).json({
          success: false,
          message: "gender must be 'male', 'female', or 'other'",
        });
      }
      cleanGender = g;
    }

    // 10. Aadhaar number format validation (Optional)
    if (aadhaarNumber) {
      if (!/^[0-9]{12}$/.test(aadhaarNumber)) {
        return res.status(400).json({
          success: false,
          message: "Aadhaar number must be exactly 12 digits",
        });
      }
      if (mongoose.connection.readyState === 1) {
        const existingAadhaar = await KYC.findOne({ aadhaarNumber });
        if (existingAadhaar) {
          return res.status(400).json({
            success: false,
            message: "Aadhaar number already exists",
          });
        }
      }
    }

    // 11. Email format validation (Optional)
    let cleanEmail = null;
    if (email) {
      cleanEmail = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({
          success: false,
          message: "Invalid email format",
        });
      }
      if (mongoose.connection.readyState === 1) {
        const existingEmail = await User.findOne({ email: cleanEmail });
        if (existingEmail) {
          return res.status(400).json({
            success: false,
            message: "Email already exists",
          });
        }
      }
    }

    // 12. Check unique phone (Mobile Number) across customers
    if (mongoose.connection.readyState === 1) {
      const existingPhone = await User.findOne({ phone: validatedPhone });
      if (existingPhone) {
        return res.status(400).json({
          success: false,
          message: "Customer already exists with this mobile number",
        });
      }
    }

    // 13. Check unique userId (case-insensitive)
    if (mongoose.connection.readyState === 1) {
      const existingUserId = await User.findOne({
        userId: { $regex: new RegExp(`^${userId}$`, "i") },
      });
      if (existingUserId) {
        return res.status(400).json({
          success: false,
          message: "UserId already exists",
        });
      }
    }

    // 13. Extract uploaded image URLs from multer
    const image = req.files?.image?.[0]?.path || null;
    const aadhaarFront = req.files?.aadhaarFront?.[0]?.path || null;
    const aadhaarBack = req.files?.aadhaarBack?.[0]?.path || null;
    const shopPhoto =
      req.files?.shopPhoto?.[0]?.path ||
      req.files?.shopImage?.[0]?.path ||
      image ||
      null;

    // Executive GPS Location
    const executiveLocation = await resolveExecutiveLocation(executive?._id, req.body, req.headers);

    let assignedExecutiveIds = [];
    if (executive && normalizedCustomerType === "Wholesaler") {
      assignedExecutiveIds = [executive._id];
    }

    // 9. Create new User with tracking fields (No OTP check needed - direct registration)
    const newUser = new User({
      userId,
      mpin,
      fullName, // Shop Name
      contactPersonName: cleanOwnerName,
      customerType: normalizedCustomerType,
      address: cleanAddress,
      city: cleanCity,
      phone: validatedPhone,
      alternateNumber: validatedAltNumber,
      email: cleanEmail,
      gender: null, // Removed
      image,
      isBlock: false,
      isKycSubmitted: true,
      createdBy: "salesExecutive",
      salesExecutiveId: executive ? executive._id : null,
      salesExecutiveIds: assignedExecutiveIds,
      executiveLocation: executiveLocation || null,
      isPhoneVerified: true,
    });
    await newUser.save();

    if (assignedExecutiveIds.length > 0 && executive && mongoose.connection.readyState === 1) {
      await SalesExecutive.findByIdAndUpdate(executive._id, {
        $addToSet: { assignedWholesalers: newUser._id },
      });
    }

    // 10. Create KYC record with pending status (routes to Admin for approval)
    const newKYC = new KYC({
      userId: newUser._id,
      aadhaarNumber: aadhaarNumber || null,
      aadhaarFront,
      aadhaarBack,
      shopPhoto,
      location: cleanAddress || null,
      status: "pending",
    });
    await newKYC.save();

    // 11. Generate Referral Code
    let referralCode = "";
    try {
      const referralCodes = await import("referral-codes");
      referralCode = referralCodes.generate({ length: 8, count: 1 })[0];
    } catch (err) {
      referralCode = Math.random().toString(36).substring(2, 10).toUpperCase();
    }
    const newReferral = new Referral({ userId: newUser._id, referralCode });
    await newReferral.save();

    // Trigger real-time Admin Notification for new customer registration
    try {
      const notification = new adminNotification({
        orderId: newUser._id,
        orderModel: "User",
        dummyOrderId: newUser.userId,
        customerName: newUser.fullName,
        customerPhone: newUser.phone || "N/A",
        orderType: "customerRegistration",
        salesExecutiveId: executive ? executive._id : null,
        salesExecutiveName: executive ? executive.executiveName : "Sales Executive",
        products: [],
        totalPrice: 0,
        totalQuantity: 0,
        isRead: false,
      });
      await notification.save();
      await createNotificationForAdmin(notification);
      console.log(`[createCustomer] Real-time admin notification sent for new customer ${newUser.userId}`);
    } catch (notifErr) {
      console.error("Admin notification error in createCustomer:", notifErr);
    }

    return res.status(201).json({
      success: true,
      message: "Customer created successfully and submitted for Admin Approval",
      data: {
        _id: newUser._id,
        userId: newUser.userId,
        fullName: newUser.fullName,
        contactPersonName: newUser.contactPersonName,
        customerType: newUser.customerType,
        phone: newUser.phone,
        alternateNumber: newUser.alternateNumber,
        email: newUser.email,
        address: newUser.address,
        city: newUser.city,
        image: newUser.image,
        isPhoneVerified: newUser.isPhoneVerified,
        createdBy: newUser.createdBy,
        salesExecutiveId: newUser.salesExecutiveId,
        kyc: {
          _id: newKYC._id,
          aadhaarNumber: newKYC.aadhaarNumber,
          aadhaarFront: newKYC.aadhaarFront,
          aadhaarBack: newKYC.aadhaarBack,
          shopPhoto: newKYC.shopPhoto,
          status: newKYC.status,
        },
        referralCode,
      },
    });
  } catch (error) {
    console.error("createCustomer Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while creating customer",
      error: error.message,
    });
  }
};

/**
 * 5. GET CUSTOMER DETAILS (Customer Details Screen)
 * Serves the screen showing Customer info, KYC photos, Outstanding Balance & Past Orders
 * Route: GET /api/sales/customers/details/:customerId
 */
const getCustomerDetails = async (req, res) => {
  try {
    const { customerId } = req.params;

    if (!customerId) {
      return res.status(400).json({
        success: false,
        message: "customerId is required",
      });
    }

    const cleanId = customerId.toString().trim();

    // Query user by ObjectId or by userId string
    let user = null;
    if (mongoose.Types.ObjectId.isValid(cleanId)) {
      user = await User.findById(cleanId).lean();
    }
    if (!user) {
      user = await User.findOne({ userId: cleanId }).lean();
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    // Verify customer is accessible to this executive
    if (!isCustomerVisibleToExecutive(user, req.salesExecutive)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to view this customer's profile. Access is restricted to retailers in your assigned city and wholesalers assigned to you.",
      });
    }

    // 1. Fetch KYC details
    const kyc = await KYC.findOne({ userId: user._id }).lean();

    // 2. Compute Outstanding Balance
    const outstandingAmount =
      (user.totalWithTaxOrdersPendingAmount || 0) +
      (user.totalWithoutTaxOrdersPendingAmount || 0);

    // 3. Fetch Past Order History Preview (Merged SalesOrder + Order history for this customer)
    const allCustomerOrders = await fetchMergedOrdersForScope(
      { userId: user._id },
      { populateUser: false }
    );
    const recentOrders = allCustomerOrders.slice(0, 10);

    const formattedOrders = recentOrders.map((o) => ({
      _id: o._id,
      orderId: o.orderId,
      formattedOrderId: formatOrderId(o.orderId),
      status: o.status || "Pending",
      source: o._sourceCollection || "salesOrder",
      orderCreatedBy: o.orderCreatedBy || "salesExecutive",
      customerName: user.fullName || "Customer",
      address: o.deliveryDetails?.address || user.address || "",
      phone: o.deliveryDetails?.phone || user.phone || "",
      date: o.date || o.createdAt,
      dateTimeFormatted: formatDateTime(o.date || o.createdAt),
      totalAmount: o.totalAmount || 0,
      formattedTotalAmount: formatCurrency(o.totalAmount || 0),
      itemCount: Array.isArray(o.products) ? o.products.length : 0,
    }));

    return res.status(200).json({
      success: true,
      message: "Customer details retrieved successfully",
      data: {
        _id: user._id,
        userId: user.userId,
        fullName: user.fullName || "Customer",
        contactPersonName: user.contactPersonName || null,
        customerType: user.customerType || "",
        phone: user.phone || "",
        alternateNumber: user.alternateNumber || null,
        city: user.city || "",
        email: user.email || "",
        address: user.address || "",
        image: user.image || null,
        isPhoneVerified: user.isPhoneVerified !== false,
        gender: user.gender || null,
        createdBy: user.createdBy || "self",
        salesExecutiveId: user.salesExecutiveId || null,
        isAddedByYou: Boolean(
          user.salesExecutiveId &&
          req.salesExecutive &&
          user.salesExecutiveId.toString() === req.salesExecutive._id.toString()
        ),
        canEdit: Boolean(
          user.salesExecutiveId &&
          req.salesExecutive &&
          user.salesExecutiveId.toString() === req.salesExecutive._id.toString() &&
          (kyc?.status || "pending").toLowerCase() === "rejected"
        ),
        outstandingBalance: {
          amount: outstandingAmount,
          formattedAmount: formatCurrency(outstandingAmount),
        },
        kyc: {
          aadhaarNumber: kyc?.aadhaarNumber || "",
          aadhaarFront: kyc?.aadhaarFront || null,
          aadhaarBack: kyc?.aadhaarBack || null,
          shopImage: kyc?.shopPhoto || null,
          shopPhoto: kyc?.shopPhoto || null,
          status: kyc?.status || "pending",
        },
        pastOrderHistory: {
          totalOrders: allCustomerOrders.length,
          orders: formattedOrders,
        },
      },
    });
  } catch (error) {
    console.error("getCustomerDetails Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching customer details",
      error: error.message,
    });
  }
};

/**
 * 6. UPDATE CUSTOMER (Edit Customer Screen)
 * Only allowed if:
 * 1. Customer was created / added by the logged-in Sales Executive
 * 2. Customer's KYC status is 'rejected'
 * Route: PUT /api/sales/customers/update/:customerId
 */
const updateCustomer = async (req, res) => {
  try {
    const { customerId } = req.params;

    if (!customerId) {
      return res.status(400).json({
        success: false,
        message: "customerId is required",
      });
    }

    const cleanId = customerId.toString().trim();

    let user = null;
    if (mongoose.Types.ObjectId.isValid(cleanId)) {
      user = await User.findById(cleanId);
    }
    if (!user) {
      user = await User.findOne({ userId: cleanId });
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    const executive = req.salesExecutive;

    // Rule 1: Customer must be added by this logged-in Sales Executive
    const isAddedByExecutive = Boolean(
      user.salesExecutiveId &&
      executive &&
      user.salesExecutiveId.toString() === executive._id.toString()
    );

    if (!isAddedByExecutive) {
      return res.status(403).json({
        success: false,
        message: "You can only edit customers onboarded by you",
      });
    }

    // Rule 2: Customer's KYC status must be 'rejected'
    let kyc = await KYC.findOne({ userId: user._id });
    const kycStatus = (kyc?.status || "pending").toLowerCase();

    if (kycStatus !== "rejected") {
      return res.status(403).json({
        success: false,
        message: "You can only edit customer details if KYC has been rejected",
      });
    }

    const {
      fullName,
      customerType,
      address,
      shopAddress,
      userId: newUserId,
      email,
      phone,
      contactNumber,
      gender,
      aadhaarNumber,
    } = req.body;

    // Rule 3: Sales Executive CANNOT change customer User ID (Only Admin can)
    const incomingUserId = (newUserId || req.body.userId || "").toString().trim();
    if (incomingUserId && incomingUserId.toLowerCase() !== (user.userId || "").toLowerCase()) {
      return res.status(400).json({
        success: false,
        message: "Customer User ID cannot be changed by Sales Executive. Only Admin can change User ID.",
      });
    }

    // Validate and update Contact Number if provided (check uniqueness)
    const incomingPhone = phone || contactNumber;
    if (incomingPhone !== undefined && incomingPhone !== null && incomingPhone !== "") {
      const cleanPhone = incomingPhone.toString().trim().replace(/^\+91/, "").replace(/\D/g, "");
      if (!/^[0-9]{10}$/.test(cleanPhone)) {
        return res.status(400).json({
          success: false,
          message: "Contact number must be exactly 10 digits",
        });
      }
      if (cleanPhone !== user.phone) {
        const existingPhone = await User.findOne({
          phone: cleanPhone,
          _id: { $ne: user._id },
        });
        if (existingPhone) {
          return res.status(400).json({
            success: false,
            message: "Customer already exists with this mobile number",
          });
        }
        user.phone = cleanPhone;
      }
    }

    // Validate customerType if provided
    if (customerType) {
      const lowerType = customerType.trim().toLowerCase();
      if (lowerType !== "retailer" && lowerType !== "wholesaler") {
        return res.status(400).json({
          success: false,
          message: "customerType must be 'Retailer' or 'Wholesaler'",
        });
      }
      user.customerType = lowerType === "wholesaler" ? "Wholesaler" : "Retailer";
    }

    if (gender !== undefined && gender !== null && gender !== "") {
      const g = gender.toString().trim().toLowerCase();
      if (!["male", "female", "other"].includes(g)) {
        return res.status(400).json({
          success: false,
          message: "gender must be 'male', 'female', or 'other'",
        });
      }
      user.gender = g;
    }

    if (fullName) {
      user.fullName = fullName.trim();
    }

    if (req.body.contactPersonName !== undefined || req.body.ownerName !== undefined) {
      const cp = req.body.contactPersonName || req.body.ownerName;
      user.contactPersonName = cp ? cp.toString().trim() : null;
    }

    if (req.body.alternateNumber !== undefined) {
      const alt = req.body.alternateNumber ? String(req.body.alternateNumber).trim().replace(/^\+91/, "").replace(/\D/g, "") : null;
      if (alt && !/^[0-9]{10}$/.test(alt)) {
        return res.status(400).json({
          success: false,
          message: "Alternate Number must be exactly 10 digits",
        });
      }
      user.alternateNumber = alt;
    }

    if (address || shopAddress) {
      user.address = (address || shopAddress).trim();
    }

    if (req.body.city) {
      user.city = req.body.city.toString().trim();
    }

    // Validate and update email if provided (check uniqueness)
    if (email !== undefined) {
      const cleanEmail = email ? email.toString().trim().toLowerCase() : "";
      if (cleanEmail) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return res.status(400).json({
            success: false,
            message: "Invalid email format",
          });
        }
        if (cleanEmail !== (user.email || "").toLowerCase()) {
          const existingEmail = await User.findOne({
            email: cleanEmail,
            _id: { $ne: user._id },
          });
          if (existingEmail) {
            return res.status(400).json({
              success: false,
              message: "Email already exists",
            });
          }
        }
        user.email = cleanEmail;
      } else {
        user.email = null;
      }
    }

    // Update avatar image
    if (req.files?.image?.[0]?.path) {
      user.image = req.files.image[0].path;
    }

    await user.save();

    // Update KYC details
    if (!kyc) {
      kyc = new KYC({ userId: user._id });
    }

    if (aadhaarNumber) {
      const cleanAadhaar = aadhaarNumber.trim().replace(/\s+/g, "");
      if (!/^[0-9]{12}$/.test(cleanAadhaar)) {
        return res.status(400).json({
          success: false,
          message: "Aadhaar number must be exactly 12 digits",
        });
      }
      const existingAadhaar = await KYC.findOne({ aadhaarNumber: cleanAadhaar });
      if (existingAadhaar && existingAadhaar.userId.toString() !== user._id.toString()) {
        return res.status(400).json({
          success: false,
          message: "Aadhaar number already exists",
        });
      }
      kyc.aadhaarNumber = cleanAadhaar;
    }

    if (req.files?.aadhaarFront?.[0]?.path) {
      kyc.aadhaarFront = req.files.aadhaarFront[0].path;
    }

    if (req.files?.aadhaarBack?.[0]?.path) {
      kyc.aadhaarBack = req.files.aadhaarBack[0].path;
    }

    const shopPhotoPath =
      req.files?.shopImage?.[0]?.path ||
      req.files?.shopPhoto?.[0]?.path;
    if (shopPhotoPath) {
      kyc.shopPhoto = shopPhotoPath;
    }

    if (user.address) {
      kyc.location = user.address;
    }

    // Reset KYC status to 'pending' for admin re-verification
    kyc.status = "pending";
    await kyc.save();

    // Trigger real-time Admin Notification for customer KYC resubmission
    try {
      const notification = new adminNotification({
        orderId: user._id,
        orderModel: "User",
        dummyOrderId: user.userId,
        customerName: user.fullName,
        customerPhone: user.phone,
        orderType: "customerKycUpdated",
        salesExecutiveId: executive ? executive._id : null,
        salesExecutiveName: executive ? executive.executiveName : "Sales Executive",
        products: [],
        totalPrice: 0,
        totalQuantity: 0,
        isRead: false,
      });
      await notification.save();
      await createNotificationForAdmin(notification);
      console.log(`[updateCustomer] Real-time admin notification sent for customer KYC resubmission ${user.userId}`);
    } catch (notifErr) {
      console.error("Admin notification error in updateCustomer:", notifErr);
    }

    return res.status(200).json({
      success: true,
      message: "Customer details updated successfully",
      data: {
        _id: user._id,
        userId: user.userId,
        fullName: user.fullName,
        contactPersonName: user.contactPersonName || null,
        customerType: user.customerType,
        phone: user.phone,
        alternateNumber: user.alternateNumber || null,
        city: user.city || "",
        email: user.email,
        address: user.address,
        gender: user.gender || null,
        image: user.image,
        kyc: {
          aadhaarNumber: kyc.aadhaarNumber,
          aadhaarFront: kyc.aadhaarFront,
          aadhaarBack: kyc.aadhaarBack,
          shopImage: kyc.shopPhoto,
          status: kyc.status,
        },
      },
    });
  } catch (error) {
    console.error("updateCustomer Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while updating customer",
      error: error.message,
    });
  }
};

module.exports = {
  getCustomerTypes,
  sendCustomerOtp,
  verifyCustomerOtp,
  createCustomer,
  getCustomerDetails,
  updateCustomer,
};
