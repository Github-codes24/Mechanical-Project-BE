const SalesExecutive = require("../../models/salesExecutiveModel");
const { cloudinary } = require("../../utils/cloudinary");
const { formatDateDDMMYYYY, calculateAge } = require("./salesAuth.controller");

// Helper: Parse dates in DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD or ISO
const parseDate = (dateStr) => {
  if (!dateStr) return null;
  if (dateStr instanceof Date && !isNaN(dateStr.getTime())) return dateStr;

  if (typeof dateStr === "string") {
    const trimmed = dateStr.trim();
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

    const standard = new Date(trimmed);
    if (!isNaN(standard.getTime())) {
      return standard;
    }
  }
  return null;
};

/**
 * 1. GET MY PROFILE / ACCOUNT DETAILS
 * Returns logged in sales executive profile with formatted dates
 */
const getProfile = async (req, res) => {
  try {
    const executive = req.salesExecutive;

    const execObj = executive.toObject();
    delete execObj.resetOtp;
    delete execObj.resetOtpExpires;
    delete execObj.isOtpVerified;

    return res.status(200).json({
      success: true,
      message: "Sales executive profile retrieved successfully",
      data: {
        ...execObj,
        dobFormatted: formatDateDDMMYYYY(executive.dob),
        joiningDateFormatted: formatDateDDMMYYYY(executive.joiningDate),
        age: calculateAge(executive.dob),
      },
    });
  } catch (error) {
    console.error("Get Profile Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching profile",
      error: error.message,
    });
  }
};

/**
 * 2. UPDATE MY PROFILE
 * Updates profile details (executiveName, dob, address) and/or avatar image
 */
const updateProfile = async (req, res) => {
  try {
    const executive = await SalesExecutive.findById(req.salesExecutive._id);
    if (!executive) {
      return res.status(404).json({
        success: false,
        message: "Sales Executive not found",
      });
    }

    const { executiveName, dob, gender, address } = req.body;

    // 1. Update Executive Name
    if (executiveName !== undefined && executiveName.toString().trim()) {
      const cleanName = executiveName.toString().trim();
      if (cleanName.length < 2) {
        return res.status(400).json({
          success: false,
          message: "Name must be at least 2 characters",
        });
      }
      executive.executiveName = cleanName;
    }

    // 2. Update Gender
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

    // 2. Update Date of Birth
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
      executive.dob = parsedDob;
    }

    // 3. Update Address
    if (address !== undefined && address.toString().trim()) {
      executive.address = address.toString().trim();
    }

    // 4. Update Profile Image (Avatar)
    const newImageUrl =
      req.files?.image?.[0]?.path ||
      req.file?.path ||
      (typeof req.body.image === "string" ? req.body.image.trim() : null);

    if (newImageUrl) {
      // If an existing Cloudinary image exists, attempt deletion
      if (executive.image && executive.image.includes("/upload/")) {
        try {
          const publicId = executive.image
            .split("/upload/")[1]
            .split(".")[0]
            .split("/")
            .slice(1)
            .join("/");
          if (publicId) {
            await cloudinary.uploader.destroy(publicId);
          }
        } catch (imgErr) {
          console.warn("Failed to delete old avatar image:", imgErr.message);
        }
      }
      executive.image = newImageUrl;
    }

    const updated = await executive.save();
    const updatedObj = updated.toObject();
    delete updatedObj.resetOtp;
    delete updatedObj.resetOtpExpires;
    delete updatedObj.isOtpVerified;

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      data: {
        ...updatedObj,
        dobFormatted: formatDateDDMMYYYY(updated.dob),
        joiningDateFormatted: formatDateDDMMYYYY(updated.joiningDate),
        age: calculateAge(updated.dob),
      },
    });
  } catch (error) {
    console.error("Update Profile Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while updating profile",
      error: error.message,
    });
  }
};

/**
 * 3. CHANGE PASSWORD (Authenticated)
 * Validates old password and sets new plain text password
 */
const changePassword = async (req, res) => {
  try {
    const { oldPassword, newPassword, confirmPassword } = req.body;

    if (!oldPassword || !oldPassword.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "Old password is required",
      });
    }

    if (!newPassword || !newPassword.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "New password is required",
      });
    }

    if (!confirmPassword || !confirmPassword.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "Confirm password is required",
      });
    }

    const cleanOld = oldPassword.toString().trim();
    const cleanNew = newPassword.toString().trim();
    const cleanConfirm = confirmPassword.toString().trim();

    // Verify Old Plain Text Password
    if (req.salesExecutive.password !== cleanOld) {
      return res.status(400).json({
        success: false,
        message: "Old password is incorrect",
      });
    }

    // Verify New and Confirm match
    if (cleanNew !== cleanConfirm) {
      return res.status(400).json({
        success: false,
        message: "New password and Confirm password do not match",
      });
    }

    // Prevent reusing current password
    if (cleanNew === cleanOld) {
      return res.status(400).json({
        success: false,
        message: "New password cannot be the same as your old password",
      });
    }

    if (cleanNew.length < 6) {
      return res.status(400).json({
        success: false,
        message: "New password must be at least 6 characters long",
      });
    }

    const executive = await SalesExecutive.findById(req.salesExecutive._id);
    if (!executive) {
      return res.status(404).json({
        success: false,
        message: "Sales Executive not found",
      });
    }

    executive.password = cleanNew; // Stored in plain text as requested
    await executive.save();

    return res.status(200).json({
      success: true,
      message: "Password Change Successful! Your password has been successfully updated. You can now use your new credentials to log in to your account.",
    });
  } catch (error) {
    console.error("Change Password Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while changing password",
      error: error.message,
    });
  }
};

/**
 * 4. LOGOUT
 * Acknowledges sales executive logout
 */
const logout = async (req, res) => {
  try {
    return res.status(200).json({
      success: true,
      message: "Logout successful. You have been signed out.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Server error during logout",
      error: error.message,
    });
  }
};

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
  logout,
};
