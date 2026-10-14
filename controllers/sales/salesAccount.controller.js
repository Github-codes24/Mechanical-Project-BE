const SalesExecutive = require("../../models/salesExecutiveModel");
const { formatDateDDMMYYYY, calculateAge } = require("./salesAuth.controller");

/**
 * 1. GET MY PROFILE / ACCOUNT DETAILS (Authenticated)
 * Returns logged in sales executive profile with formatted dates
 */
const getProfile = async (req, res) => {
  try {
    const executive = req.salesExecutive;

    const execObj = executive.toObject ? executive.toObject() : { ...executive };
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
 * 2. CHANGE PASSWORD (Authenticated)
 * Requires valid JWT Token via verifySalesExecutiveToken middleware.
 * Validates old password and sets new plain text password.
 */
const changePassword = async (req, res) => {
  try {
    const {
      oldPassword,
      currentPassword,
      newPassword,
      password,
      confirmPassword,
      confirmNewPassword,
    } = req.body;

    const inputOldPassword = oldPassword || currentPassword;
    const inputNewPassword = newPassword || password;
    const inputConfirmPassword = confirmPassword || confirmNewPassword;

    if (!inputOldPassword || !inputOldPassword.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "Old password is required",
      });
    }

    if (!inputNewPassword || !inputNewPassword.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "New password is required",
      });
    }

    if (!inputConfirmPassword || !inputConfirmPassword.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "Confirm password is required",
      });
    }

    const cleanOld = inputOldPassword.toString().trim();
    const cleanNew = inputNewPassword.toString().trim();
    const cleanConfirm = inputConfirmPassword.toString().trim();

    // Verify Old Plain Text Password
    if (!req.salesExecutive || req.salesExecutive.password !== cleanOld) {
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

    // Space validation
    if (/\s/.test(cleanNew)) {
      return res.status(400).json({
        success: false,
        message: "Password cannot contain spaces",
      });
    }

    // Length validation (min 8 chars)
    if (cleanNew.length < 8) {
      return res.status(400).json({
        success: false,
        message: "New password must be at least 8 characters long",
      });
    }

    // Complexity validation (uppercase, lowercase, number, special char)
    if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#^~_\-])/.test(cleanNew)) {
      return res.status(400).json({
        success: false,
        message:
          "New password must contain at least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character (@$!%*?&#^~_-)",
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
      message:
        "Password Change Successful! Your password has been successfully updated. You can now use your new credentials to log in to your account.",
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
 * 3. LOGOUT (Authenticated)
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
  changePassword,
  logout,
};
