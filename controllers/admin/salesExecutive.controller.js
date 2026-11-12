const mongoose = require("mongoose");
const SalesExecutive = require("../../models/salesExecutiveModel");
const SalesAttendance = require("../../models/salesAttendanceModel");
const User = require("../../models/userModel");
const Order = require("../../models/orderModel");
const SalesOrder = require("../../models/salesOrderModel");
const Payment = require("../../models/paymentModel");
const SalesVisit = require("../../models/salesVisitModel");
const {
  emitExecutiveAccountStatus,
  emitAttendanceUpdate,
} = require("../../utils/socketHandler");

// Helper: Normalize and deduplicate city/cities input
const normalizeCitiesInput = (input) => {
  if (!input) return [];
  let raw = [];
  if (Array.isArray(input)) {
    raw = input;
  } else if (typeof input === "string") {
    const trimmed = input.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) raw = parsed;
      } catch (e) {
        raw = trimmed.slice(1, -1).split(",");
      }
    } else {
      raw = trimmed.split(",");
    }
  }

  const seen = new Set();
  const result = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const clean = item.trim();
      const lower = clean.toLowerCase();
      if (clean.length > 0 && !seen.has(lower)) {
        seen.add(lower);
        result.push(clean);
      }
    }
  }
  return result;
};

// Helper: Parse dates in DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD or ISO format
const parseDate = (dateStr) => {
  if (!dateStr) return null;
  if (dateStr instanceof Date && !isNaN(dateStr.getTime())) return dateStr;

  if (typeof dateStr === "string") {
    const trimmed = dateStr.trim();
    // Match DD/MM/YYYY or DD-MM-YYYY
    const ddmmyyyy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (ddmmyyyy) {
      const day = parseInt(ddmmyyyy[1], 10);
      const month = parseInt(ddmmyyyy[2], 10) - 1;
      const year = parseInt(ddmmyyyy[3], 10);
      const d = new Date(year, month, day);
      if (
        !isNaN(d.getTime()) &&
        d.getDate() === day &&
        d.getMonth() === month &&
        d.getFullYear() === year
      ) {
        return d;
      }
    }

    // Try standard ISO / YYYY-MM-DD parse
    const standard = new Date(trimmed);
    if (!isNaN(standard.getTime())) {
      return standard;
    }
  }
  return null;
};

// Helper: Calculate exact age in years from Date of Birth
const calculateAge = (dob) => {
  if (!dob) return null;
  const d = dob instanceof Date ? dob : new Date(dob);
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) {
    age--;
  }
  return age;
};

// Helper: Format Date to DD/MM/YYYY string for clean table display
const formatDateDDMMYYYY = (date) => {
  if (!date) return "";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

// Helper: Validate strong password
// Minimum 8 characters, at least 1 uppercase, 1 lowercase, 1 number, 1 special character, no spaces
const validatePasswordRule = (password) => {
  if (!password || typeof password !== "string") {
    return "Password is required";
  }
  if (password.includes(" ")) {
    return "Password must not contain any spaces";
  }
  if (password.length < 8) {
    return "Password must be at least 8 characters long";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must contain at least one uppercase letter (A-Z)";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must contain at least one lowercase letter (a-z)";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must contain at least one number (0-9)";
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(password)) {
    return "Password must contain at least one special character (!@#$%^&*)";
  }
  return null; // Valid
};

/**
 * 1. CREATE SALES EXECUTIVE (Add)
 */
const createSalesExecutive = async (req, res) => {
  try {
    const {
      executiveName,
      dob,
      gender,
      mobileNumber,
      email,
      password,
      address,
      joiningDate,
      status,
    } = req.body;

    // 1. Mandatory Field Validation
    if (!executiveName || !executiveName.toString().trim()) {
      return res.status(400).json({ success: false, message: "Executive Name is required" });
    }
    if (!dob) {
      return res.status(400).json({ success: false, message: "Date of Birth is required" });
    }
    if (!mobileNumber || !mobileNumber.toString().trim()) {
      return res.status(400).json({ success: false, message: "Mobile Number is required" });
    }
    if (!email || !email.toString().trim()) {
      return res.status(400).json({ success: false, message: "Email is required" });
    }
    if (!password) {
      return res.status(400).json({ success: false, message: "Password is required" });
    }
    if (!address || !address.toString().trim()) {
      return res.status(400).json({ success: false, message: "Address is required" });
    }

    // 2. Clean and Trim Inputs
    const cleanName = executiveName.toString().trim();
    const cleanMobile = mobileNumber.toString().trim().replace(/\s+/g, "");
    const cleanEmail = email.toString().trim().toLowerCase();
    const cleanPassword = password.toString().trim();
    const cleanAddress = address.toString().trim();

    if (cleanName.length < 2) {
      return res.status(400).json({ success: false, message: "Executive Name must be at least 2 characters" });
    }

    // 3. Mobile Validation (10 digits)
    const mobileRegex = /^[0-9]{10}$/;
    if (!mobileRegex.test(cleanMobile)) {
      return res.status(400).json({ success: false, message: "Mobile Number must be exactly 10 digits" });
    }

    // 4. Email Validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: "Invalid email format" });
    }

    // 5. Password Validation
    const passwordError = validatePasswordRule(cleanPassword);
    if (passwordError) {
      return res.status(400).json({ success: false, message: passwordError });
    }

    // 6. DOB Validation (Age 18+ to max 99)
    const parsedDob = parseDate(dob);
    if (!parsedDob) {
      return res.status(400).json({
        success: false,
        message: "Invalid Date of Birth format. Please use DD/MM/YYYY or YYYY-MM-DD",
      });
    }

    const age = calculateAge(parsedDob);
    if (age < 18) {
      return res.status(400).json({
        success: false,
        message: `Sales Executive must be at least 18 years old (Current age: ${age})`,
      });
    }
    if (age > 99) {
      return res.status(400).json({
        success: false,
        message: `Sales Executive age cannot exceed 99 years (Current age: ${age})`,
      });
    }

    // 7. Gender Validation (male, female, other)
    let cleanGender = "male";
    if (gender !== undefined && gender !== null && gender !== "") {
      const g = gender.toString().trim().toLowerCase();
      if (!["male", "female", "other"].includes(g)) {
        return res.status(400).json({
          success: false,
          message: "Invalid gender. Allowed values: male, female, other",
        });
      }
      cleanGender = g;
    }

    // 7. Database Uniqueness Checks (When DB is connected)
    if (mongoose.connection.readyState === 1) {
      // Check unique mobile number
      const existingMobile = await SalesExecutive.findOne({ mobileNumber: cleanMobile });
      if (existingMobile) {
        return res.status(400).json({
          success: false,
          message: "Mobile number already registered with another sales executive",
        });
      }

      // Check unique email
      const existingEmail = await SalesExecutive.findOne({ email: cleanEmail });
      if (existingEmail) {
        return res.status(400).json({
          success: false,
          message: "Email already registered with another sales executive",
        });
      }

      // Check unique password across executives as requested
      const existingPassword = await SalesExecutive.findOne({ password: cleanPassword });
      if (existingPassword) {
        return res.status(400).json({
          success: false,
          message: "Password already in use. Please choose a unique password",
        });
      }
    }

    // 7. Joining Date Parsing
    let parsedJoiningDate = new Date();
    if (joiningDate) {
      const parsedJ = parseDate(joiningDate);
      if (parsedJ) {
        parsedJoiningDate = parsedJ;
      }
    }

    // 8. Image upload handling (from Cloudinary/multer or direct URL)
    let imageUrl = "";
    if (req.files?.image?.[0]?.path) {
      imageUrl = req.files.image[0].path;
    } else if (req.file?.path) {
      imageUrl = req.file.path;
    } else if (req.body.image && typeof req.body.image === "string") {
      imageUrl = req.body.image.trim();
    }

    // 9. Normalize assigned cities (Multi-city support)
    const citiesInput =
      req.body.cities !== undefined
        ? req.body.cities
        : req.body.city || req.body.assignedCities || "";
    const cleanCities = normalizeCitiesInput(citiesInput);
    const primaryCity = cleanCities[0] || "";

    // 10. Initial assigned wholesalers (if any)
    let initialWholesalers = [];
    if (req.body.assignedWholesalers) {
      let rawW = req.body.assignedWholesalers;
      if (typeof rawW === "string") {
        try {
          rawW = JSON.parse(rawW);
        } catch (e) {
          rawW = rawW.split(",").map((s) => s.trim());
        }
      }
      if (Array.isArray(rawW)) {
        initialWholesalers = rawW
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
          .map((id) => new mongoose.Types.ObjectId(id));
      }
    }

    // 11. Create and save new Sales Executive
    const newExecutive = new SalesExecutive({
      executiveName: cleanName,
      dob: parsedDob,
      gender: cleanGender,
      mobileNumber: cleanMobile,
      email: cleanEmail,
      password: cleanPassword, // Stored in plain text as requested by user
      address: cleanAddress,
      cities: cleanCities,
      city: primaryCity,
      assignedWholesalers: initialWholesalers,
      joiningDate: parsedJoiningDate,
      image: imageUrl,
      status: status && ["active", "inactive"].includes(status.toLowerCase()) ? status.toLowerCase() : "active",
    });

    const savedExecutive = await newExecutive.save();

    // Two-way sync: Add this executive to assigned wholesalers
    if (initialWholesalers.length > 0 && mongoose.connection.readyState === 1) {
      await User.updateMany(
        { _id: { $in: initialWholesalers }, customerType: /^wholesaler$/i },
        {
          $addToSet: { salesExecutiveIds: savedExecutive._id },
          $set: { salesExecutiveId: savedExecutive._id },
        }
      );
    }

    return res.status(201).json({
      success: true,
      message: "Sales Executive created successfully",
      data: {
        ...savedExecutive.toObject(),
        cities: savedExecutive.cities || [],
        city: savedExecutive.city || primaryCity,
        assignedWholesalers: savedExecutive.assignedWholesalers || [],
        dobFormatted: formatDateDDMMYYYY(savedExecutive.dob),
        joiningDateFormatted: formatDateDDMMYYYY(savedExecutive.joiningDate),
        age,
      },
    });
  } catch (error) {
    console.error("Error creating sales executive:", error);
    if (error.code === 11000) {
      const duplicateField = Object.keys(error.keyPattern || {})[0] || "field";
      let friendlyMessage = `Duplicate entry: ${duplicateField} already exists`;
      if (duplicateField === "mobileNumber") {
        friendlyMessage = "Mobile number already registered with another sales executive";
      } else if (duplicateField === "email") {
        friendlyMessage = "Email already registered with another sales executive";
      } else if (duplicateField === "password") {
        friendlyMessage = "Password already in use. Please choose a unique password";
      }
      return res.status(400).json({
        success: false,
        message: friendlyMessage,
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal server error while creating sales executive",
      error: error.message,
    });
  }
};

/**
 * 2. UPDATE SALES EXECUTIVE (Edit)
 */
const updateSalesExecutive = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid Sales Executive ID format" });
    }

    const executive = await SalesExecutive.findById(id);
    if (!executive) {
      return res.status(404).json({ success: false, message: "Sales Executive not found" });
    }

    const {
      executiveName,
      dob,
      gender,
      mobileNumber,
      email,
      password,
      address,
      joiningDate,
      status,
    } = req.body;

    // 1. Validate Executive Name
    if (executiveName !== undefined) {
      const cleanName = executiveName.toString().trim();
      if (cleanName.length < 2) {
        return res.status(400).json({ success: false, message: "Executive Name must be at least 2 characters" });
      }
      executive.executiveName = cleanName;
    }

    // 2. Validate Gender
    if (gender !== undefined && gender !== null && gender !== "") {
      const cleanGender = gender.toString().trim().toLowerCase();
      if (!["male", "female", "other"].includes(cleanGender)) {
        return res.status(400).json({
          success: false,
          message: "Invalid gender. Allowed values: male, female, other",
        });
      }
      executive.gender = cleanGender;
    }

    // 2. Validate Mobile Number (uniqueness check excluding current record)
    if (mobileNumber !== undefined) {
      const cleanMobile = mobileNumber.toString().trim().replace(/\s+/g, "");
      const mobileRegex = /^[0-9]{10}$/;
      if (!mobileRegex.test(cleanMobile)) {
        return res.status(400).json({ success: false, message: "Mobile Number must be exactly 10 digits" });
      }

      if (mongoose.connection.readyState === 1) {
        const existingMobile = await SalesExecutive.findOne({
          mobileNumber: cleanMobile,
          _id: { $ne: executive._id },
        });
        if (existingMobile) {
          return res.status(400).json({
            success: false,
            message: "Mobile number already registered with another sales executive",
          });
        }
      }
      executive.mobileNumber = cleanMobile;
    }

    // 3. Validate Email (uniqueness check excluding current record)
    if (email !== undefined) {
      const cleanEmail = email.toString().trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        return res.status(400).json({ success: false, message: "Invalid email format" });
      }

      if (mongoose.connection.readyState === 1) {
        const existingEmail = await SalesExecutive.findOne({
          email: cleanEmail,
          _id: { $ne: executive._id },
        });
        if (existingEmail) {
          return res.status(400).json({
            success: false,
            message: "Email already registered with another sales executive",
          });
        }
      }
      executive.email = cleanEmail;
    }

    // 4. Validate Password (uniqueness check excluding current record)
    if (password !== undefined && password.toString().trim()) {
      const cleanPassword = password.toString().trim();
      const passwordError = validatePasswordRule(cleanPassword);
      if (passwordError) {
        return res.status(400).json({ success: false, message: passwordError });
      }

      if (mongoose.connection.readyState === 1) {
        const existingPassword = await SalesExecutive.findOne({
          password: cleanPassword,
          _id: { $ne: executive._id },
        });
        if (existingPassword) {
          return res.status(400).json({
            success: false,
            message: "Password already in use. Please choose a unique password",
          });
        }
      }
      executive.password = cleanPassword;
    }

    // 5. Validate DOB (Age 18+ to max 99)
    if (dob !== undefined && dob) {
      const parsedDob = parseDate(dob);
      if (!parsedDob) {
        return res.status(400).json({
          success: false,
          message: "Invalid Date of Birth format. Please use DD/MM/YYYY or YYYY-MM-DD",
        });
      }

      const age = calculateAge(parsedDob);
      if (age < 18) {
        return res.status(400).json({
          success: false,
          message: `Sales Executive must be at least 18 years old (Current age: ${age})`,
        });
      }
      if (age > 99) {
        return res.status(400).json({
          success: false,
          message: `Sales Executive age cannot exceed 99 years (Current age: ${age})`,
        });
      }
      executive.dob = parsedDob;
    }

    // 6. Address
    if (address !== undefined) {
      const cleanAddress = address.toString().trim();
      if (!cleanAddress) {
        return res.status(400).json({ success: false, message: "Address cannot be empty" });
      }
      executive.address = cleanAddress;
    }

    // 7. Joining Date
    if (joiningDate !== undefined && joiningDate) {
      const parsedJ = parseDate(joiningDate);
      if (parsedJ) {
        executive.joiningDate = parsedJ;
      }
    }

    // 8. Image
    if (req.files?.image?.[0]?.path) {
      executive.image = req.files.image[0].path;
    } else if (req.file?.path) {
      executive.image = req.file.path;
    } else if (req.body.image && typeof req.body.image === "string") {
      executive.image = req.body.image.trim();
    }

    // 9. Status
    let statusChangedToInactive = false;
    if (status !== undefined) {
      const cleanStatus = status.toString().trim().toLowerCase();
      if (["active", "inactive"].includes(cleanStatus)) {
        if (cleanStatus === "inactive" && executive.status !== "inactive") {
          statusChangedToInactive = true;
        }
        executive.status = cleanStatus;
      }
    }

    // 10. Assigned Cities (Multi-city update)
    if (
      req.body.cities !== undefined ||
      req.body.city !== undefined ||
      req.body.assignedCities !== undefined
    ) {
      const citiesInput =
        req.body.cities !== undefined
          ? req.body.cities
          : req.body.city || req.body.assignedCities || "";
      const cleanCities = normalizeCitiesInput(citiesInput);
      executive.cities = cleanCities;
      executive.city = cleanCities[0] || "";
    }

    // 11. Assigned Wholesalers update with two-way sync
    if (req.body.assignedWholesalers !== undefined) {
      let rawW = req.body.assignedWholesalers;
      if (typeof rawW === "string") {
        try {
          rawW = JSON.parse(rawW);
        } catch (e) {
          rawW = rawW.split(",").map((s) => s.trim());
        }
      }
      if (Array.isArray(rawW)) {
        const newWholesalerIds = rawW
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
          .map((id) => new mongoose.Types.ObjectId(id));

        const oldWholesalerIds = (executive.assignedWholesalers || []).map((id) => id.toString());
        const newWholesalerIdStrs = newWholesalerIds.map((id) => id.toString());

        const removedIds = oldWholesalerIds.filter((id) => !newWholesalerIdStrs.includes(id));
        const addedIds = newWholesalerIds.filter((id) => !oldWholesalerIds.includes(id.toString()));

        if (mongoose.connection.readyState === 1) {
          if (removedIds.length > 0) {
            await User.updateMany(
              { _id: { $in: removedIds } },
              { $pull: { salesExecutiveIds: executive._id } }
            );
          }
          if (addedIds.length > 0) {
            await User.updateMany(
              { _id: { $in: addedIds }, customerType: /^wholesaler$/i },
              {
                $addToSet: { salesExecutiveIds: executive._id },
                $set: { salesExecutiveId: executive._id },
              }
            );
          }
        }
        executive.assignedWholesalers = newWholesalerIds;
      }
    }

    const updatedExecutive = await executive.save();

    // If deactivated, auto-checkout any active shift and emit real-time alert
    if (statusChangedToInactive) {
      try {
        if (mongoose.connection.readyState === 1) {
          const activeAttendance = await SalesAttendance.findOne({
            executiveId: executive._id,
            status: "active",
          });
          if (activeAttendance) {
            activeAttendance.status = "completed";
            activeAttendance.punchOutTime = new Date();
            activeAttendance.punchOutReason = "Auto-checkout: Account deactivated by admin";
            await activeAttendance.save();

            emitAttendanceUpdate({
              executiveId: executive._id,
              status: "completed",
              message: "Executive checked out due to account deactivation",
            });
          }
        }
      } catch (attErr) {
        console.error("Error auto-closing attendance on deactivation:", attErr);
      }

      emitExecutiveAccountStatus(executive._id, {
        code: "ACCOUNT_INACTIVE",
        status: "inactive",
        message: "Your account is deactivated. Please contact administrator.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Sales Executive updated successfully",
      data: {
        ...updatedExecutive.toObject(),
        dobFormatted: formatDateDDMMYYYY(updatedExecutive.dob),
        joiningDateFormatted: formatDateDDMMYYYY(updatedExecutive.joiningDate),
        age: calculateAge(updatedExecutive.dob),
      },
    });
  } catch (error) {
    console.error("Error updating sales executive:", error);
    if (error.code === 11000) {
      const duplicateField = Object.keys(error.keyPattern || {})[0] || "field";
      let friendlyMessage = `Duplicate entry: ${duplicateField} already exists`;
      if (duplicateField === "mobileNumber") {
        friendlyMessage = "Mobile number already registered with another sales executive";
      } else if (duplicateField === "email") {
        friendlyMessage = "Email already registered with another sales executive";
      } else if (duplicateField === "password") {
        friendlyMessage = "Password already in use. Please choose a unique password";
      }
      return res.status(400).json({
        success: false,
        message: friendlyMessage,
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal server error while updating sales executive",
      error: error.message,
    });
  }
};

/**
 * 3. DELETE SALES EXECUTIVE
 */
const deleteSalesExecutive = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid Sales Executive ID format" });
    }

    const execObjectId = new mongoose.Types.ObjectId(id);

    // 1. Check if sales executive exists
    const executive = await SalesExecutive.findById(execObjectId);
    if (!executive) {
      return res.status(404).json({ success: false, message: "Sales Executive not found" });
    }

    // 2. Check for associated business records / work history across all related collections
    const [
      assignedCustomersCount,
      salesOrdersCount,
      regularOrdersCount,
      paymentsCount,
      visitsCount,
      attendanceCount,
    ] = await Promise.all([
      User.countDocuments({
        $or: [
          { salesExecutiveId: execObjectId },
          { salesExecutiveIds: execObjectId },
        ],
      }),
      SalesOrder.countDocuments({
        $or: [
          { salesExecutiveId: execObjectId },
          { salesExecutive: execObjectId },
        ],
      }),
      Order.countDocuments({ salesExecutiveId: execObjectId }),
      Payment.countDocuments({ salesExecutiveId: execObjectId }),
      SalesVisit.countDocuments({
        $or: [
          { salesExecutiveId: execObjectId },
          { salesExecutive: execObjectId },
        ],
      }),
      SalesAttendance.countDocuments({ executiveId: execObjectId }),
    ]);

    const totalOrdersCount = salesOrdersCount + regularOrdersCount;
    const hasWorkHistory =
      assignedCustomersCount > 0 ||
      totalOrdersCount > 0 ||
      paymentsCount > 0 ||
      visitsCount > 0 ||
      attendanceCount > 0;

    if (hasWorkHistory) {
      const records = [];
      if (assignedCustomersCount > 0) records.push(`${assignedCustomersCount} assigned customer(s)`);
      if (totalOrdersCount > 0) records.push(`${totalOrdersCount} order(s)`);
      if (paymentsCount > 0) records.push(`${paymentsCount} payment collection(s)`);
      if (visitsCount > 0) records.push(`${visitsCount} visit record(s)`);
      if (attendanceCount > 0) records.push(`${attendanceCount} attendance shift(s)`);

      return res.status(400).json({
        success: false,
        hasWorkHistory: true,
        message: `Cannot delete '${executive.executiveName}'. They have existing work records (${records.join(", ")}). You can mark their account as 'Inactive' instead of deleting.`,
        activity: {
          customers: assignedCustomersCount,
          orders: totalOrdersCount,
          payments: paymentsCount,
          visits: visitsCount,
          attendance: attendanceCount,
        },
      });
    }

    const deleted = await SalesExecutive.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: "Sales Executive deleted successfully",
      data: {
        _id: deleted._id,
        executiveName: deleted.executiveName,
      },
    });
  } catch (error) {
    console.error("Error deleting sales executive:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while deleting sales executive",
      error: error.message,
    });
  }
};

/**
 * 4. GET ALL SALES EXECUTIVES (View All with Pagination, Search & Date Filter)
 */
const getAllSalesExecutives = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search,
      searchTitle,
      startDate,
      endDate,
      status,
      gender,
      sortBy = "createdAt",
      sortOrder = "asc", // Default ascending (newest record at the end)
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit, 10) || 10);
    const skip = (pageNum - 1) * limitNum;

    const filter = {};

    // 1. Search Query: Search by executiveName, mobileNumber, email, address
    const searchTerm = (search || searchTitle || "").toString().trim();
    if (searchTerm) {
      const regex = new RegExp(searchTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { executiveName: regex },
        { mobileNumber: regex },
        { email: regex },
        { address: regex },
      ];
    }

    // 2. Status Filter
    if (status && ["active", "inactive"].includes(status.toString().toLowerCase())) {
      filter.status = status.toString().toLowerCase();
    }

    // 2.1 Gender Filter
    if (gender && ["male", "female", "other"].includes(gender.toString().toLowerCase())) {
      filter.gender = gender.toString().toLowerCase();
    }

    // 3. Date Range Filter (startDate, endDate on joiningDate or createdAt)
    if (startDate || endDate) {
      const dateFilter = {};
      if (startDate) {
        const start = parseDate(startDate);
        if (start) {
          start.setHours(0, 0, 0, 0);
          dateFilter.$gte = start;
        }
      }
      if (endDate) {
        const end = parseDate(endDate);
        if (end) {
          end.setHours(23, 59, 59, 999);
          dateFilter.$lte = end;
        }
      }
      if (Object.keys(dateFilter).length > 0) {
        // Apply to joiningDate or createdAt
        filter.joiningDate = dateFilter;
      }
    }

    // 4. Sort Configuration
    const sortConfig = {};
    sortConfig[sortBy] = sortOrder === "desc" ? -1 : 1;
    sortConfig._id = 1;

    // 5. Query execution with total count and populated assigned wholesalers
    const [executives, totalRecords] = await Promise.all([
      SalesExecutive.find(filter)
        .populate("assignedWholesalers", "_id fullName phone userId address city")
        .sort(sortConfig)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      SalesExecutive.countDocuments(filter),
    ]);

    const totalPages = Math.ceil(totalRecords / limitNum) || 1;

    // 6. Enrich Data with formatted fields for table display
    const enrichedData = executives.map((item) => ({
      ...item,
      cities: item.cities || (item.city ? [item.city] : []),
      city: item.city || (item.cities && item.cities[0]) || "",
      assignedWholesalers: item.assignedWholesalers || [],
      dobFormatted: formatDateDDMMYYYY(item.dob),
      joiningDateFormatted: formatDateDDMMYYYY(item.joiningDate),
      age: calculateAge(item.dob),
      // Plain text password is included as explicitly required: "table me bhi dekhega"
    }));

    return res.status(200).json({
      success: true,
      message: "Sales Executives fetched successfully",
      totalRecords,
      totalPages,
      currentPage: pageNum,
      limit: limitNum,
      data: enrichedData,
    });
  } catch (error) {
    console.error("Error fetching sales executives:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while fetching sales executives",
      error: error.message,
    });
  }
};

/**
 * 5. GET SINGLE SALES EXECUTIVE (View Single)
 */
const getSalesExecutiveById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid Sales Executive ID format" });
    }

    const executive = await SalesExecutive.findById(id)
      .populate("assignedWholesalers", "_id fullName phone userId address city")
      .lean();
    if (!executive) {
      return res.status(404).json({ success: false, message: "Sales Executive not found" });
    }

    return res.status(200).json({
      success: true,
      message: "Sales Executive details fetched successfully",
      data: {
        ...executive,
        cities: executive.cities || (executive.city ? [executive.city] : []),
        city: executive.city || (executive.cities && executive.cities[0]) || "",
        assignedWholesalers: executive.assignedWholesalers || [],
        dobFormatted: formatDateDDMMYYYY(executive.dob),
        joiningDateFormatted: formatDateDDMMYYYY(executive.joiningDate),
        age: calculateAge(executive.dob),
      },
    });
  } catch (error) {
    console.error("Error fetching single sales executive:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while fetching sales executive",
      error: error.message,
    });
  }
};

/**
 * 6. QUICK TOGGLE SALES EXECUTIVE STATUS (Active <-> Inactive)
 */
const toggleSalesExecutiveStatus = async (req, res) => {
  try {
    const { id } = req.params;
    let { status } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid Sales Executive ID format" });
    }

    const executive = await SalesExecutive.findById(id);
    if (!executive) {
      return res.status(404).json({ success: false, message: "Sales Executive not found" });
    }

    let targetStatus;
    if (status !== undefined && status !== null && status !== "") {
      const clean = status.toString().trim().toLowerCase();
      if (!["active", "inactive"].includes(clean)) {
        return res.status(400).json({
          success: false,
          message: "Invalid status value. Allowed values are 'active' or 'inactive'",
        });
      }
      targetStatus = clean;
    } else {
      targetStatus = executive.status === "active" ? "inactive" : "active";
    }

    executive.status = targetStatus;
    const updatedExecutive = await executive.save();

    if (targetStatus === "inactive") {
      try {
        if (mongoose.connection.readyState === 1) {
          const activeAttendance = await SalesAttendance.findOne({
            executiveId: executive._id,
            status: "active",
          });
          if (activeAttendance) {
            activeAttendance.status = "completed";
            activeAttendance.punchOutTime = new Date();
            activeAttendance.punchOutReason = "Auto-checkout: Account deactivated by admin";
            await activeAttendance.save();

            emitAttendanceUpdate({
              executiveId: executive._id,
              status: "completed",
              message: "Executive checked out due to account deactivation",
            });
          }
        }
      } catch (attErr) {
        console.error("Error auto-closing attendance on toggle:", attErr);
      }

      emitExecutiveAccountStatus(executive._id, {
        code: "ACCOUNT_INACTIVE",
        status: "inactive",
        message: "Your account is deactivated. Please contact administrator.",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Sales Executive marked as ${targetStatus} successfully`,
      data: {
        _id: updatedExecutive._id,
        executiveName: updatedExecutive.executiveName,
        status: updatedExecutive.status,
      },
    });
  } catch (error) {
    console.error("Error toggling sales executive status:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while updating status",
      error: error.message,
    });
  }
};

/**
 * 7. ASSIGN WHOLESALER(S) TO SALES EXECUTIVE
 * Route: POST /api/admin/sales-executives/:id/wholesalers
 */
const assignWholesalersToExecutive = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid Sales Executive ID format" });
    }

    const executive = await SalesExecutive.findById(id);
    if (!executive) {
      return res.status(404).json({ success: false, message: "Sales Executive not found" });
    }

    let inputIds = req.body.wholesalerIds || req.body.wholesalerId || [];
    if (!Array.isArray(inputIds)) {
      inputIds = [inputIds];
    }
    const cleanIds = inputIds
      .filter((wId) => mongoose.Types.ObjectId.isValid(wId))
      .map((wId) => new mongoose.Types.ObjectId(wId));

    if (cleanIds.length === 0) {
      return res.status(400).json({ success: false, message: "No valid wholesaler IDs provided" });
    }

    // Verify all targets are Wholesalers
    const validWholesalers = await User.find({
      _id: { $in: cleanIds },
      customerType: /^wholesaler$/i,
    });

    if (validWholesalers.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Only customers with type 'Wholesaler' can be assigned to executives",
      });
    }

    const verifiedIds = validWholesalers.map((w) => w._id);

    // Update executive (prevent duplicates with $addToSet)
    await SalesExecutive.findByIdAndUpdate(id, {
      $addToSet: { assignedWholesalers: { $each: verifiedIds } },
    });

    // Update wholesalers (bidirectional sync)
    await User.updateMany(
      { _id: { $in: verifiedIds } },
      {
        $addToSet: { salesExecutiveIds: executive._id },
        $set: { salesExecutiveId: executive._id },
      }
    );

    const updated = await SalesExecutive.findById(id)
      .populate("assignedWholesalers", "_id fullName phone userId address city")
      .lean();

    return res.status(200).json({
      success: true,
      message: `${verifiedIds.length} wholesaler(s) successfully assigned to executive`,
      data: {
        ...updated,
        cities: updated.cities || (updated.city ? [updated.city] : []),
        city: updated.city || (updated.cities && updated.cities[0]) || "",
        assignedWholesalers: updated.assignedWholesalers || [],
      },
    });
  } catch (error) {
    console.error("Error assigning wholesalers to executive:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while assigning wholesalers",
      error: error.message,
    });
  }
};

/**
 * 8. UNASSIGN WHOLESALER FROM SALES EXECUTIVE
 * Route: DELETE /api/admin/sales-executives/:id/wholesalers/:wholesalerId
 */
const unassignWholesalerFromExecutive = async (req, res) => {
  try {
    const { id, wholesalerId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(wholesalerId)) {
      return res.status(400).json({ success: false, message: "Invalid ID format" });
    }

    const executive = await SalesExecutive.findById(id);
    if (!executive) {
      return res.status(404).json({ success: false, message: "Sales Executive not found" });
    }

    // Pull wholesaler from executive
    await SalesExecutive.findByIdAndUpdate(id, {
      $pull: { assignedWholesalers: new mongoose.Types.ObjectId(wholesalerId) },
    });

    // Pull executive from wholesaler
    const wholesaler = await User.findById(wholesalerId);
    if (wholesaler) {
      await User.findByIdAndUpdate(wholesalerId, {
        $pull: { salesExecutiveIds: executive._id },
      });
      if (wholesaler.salesExecutiveId && wholesaler.salesExecutiveId.toString() === id.toString()) {
        const remaining = (wholesaler.salesExecutiveIds || []).filter(
          (eId) => eId.toString() !== id.toString()
        );
        await User.findByIdAndUpdate(wholesalerId, {
          $set: { salesExecutiveId: remaining[0] || null },
        });
      }
    }

    const updated = await SalesExecutive.findById(id)
      .populate("assignedWholesalers", "_id fullName phone userId address city")
      .lean();

    return res.status(200).json({
      success: true,
      message: "Wholesaler successfully unassigned from executive",
      data: {
        ...updated,
        cities: updated.cities || (updated.city ? [updated.city] : []),
        city: updated.city || (updated.cities && updated.cities[0]) || "",
        assignedWholesalers: updated.assignedWholesalers || [],
      },
    });
  } catch (error) {
    console.error("Error unassigning wholesaler from executive:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while unassigning wholesaler",
      error: error.message,
    });
  }
};

/**
 * 9. GET AVAILABLE WHOLESALERS (Not yet assigned to this executive)
 * Route: GET /api/admin/sales-executives/:id/available-wholesalers
 */
const getAvailableWholesalersForExecutive = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid Sales Executive ID format" });
    }

    const executive = await SalesExecutive.findById(id).lean();
    if (!executive) {
      return res.status(404).json({ success: false, message: "Sales Executive not found" });
    }

    const assignedIds = (executive.assignedWholesalers || []).map((wId) => wId.toString());

    const availableWholesalers = await User.find({
      customerType: /^wholesaler$/i,
      isBlock: false,
      _id: { $nin: assignedIds.map((wId) => new mongoose.Types.ObjectId(wId)) },
    })
      .select("_id fullName phone userId address city")
      .sort({ fullName: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      message: "Available wholesalers fetched successfully",
      data: availableWholesalers,
    });
  } catch (error) {
    console.error("Error fetching available wholesalers:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while fetching available wholesalers",
      error: error.message,
    });
  }
};

module.exports = {
  createSalesExecutive,
  updateSalesExecutive,
  deleteSalesExecutive,
  getAllSalesExecutives,
  getSalesExecutiveById,
  toggleSalesExecutiveStatus,
  assignWholesalersToExecutive,
  unassignWholesalerFromExecutive,
  getAvailableWholesalersForExecutive,
};
