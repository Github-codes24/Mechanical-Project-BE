const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const SalesExecutive = require("../../models/salesExecutiveModel");

// Format Date to DD/MM/YYYY
const formatDateDDMMYYYY = (date) => {
  if (!date) return "";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

// Calculate exact age in years
const calculateAge = (dob) => {
  if (!dob) return null;
  const d = new Date(dob);
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) {
    age--;
  }
  return age;
};

// Helper: Normalize identifier (email or phone)
const findExecutiveByIdentifier = async (rawIdentifier) => {
  if (!rawIdentifier) return null;
  const trimmed = rawIdentifier.toString().trim();

  // Clean phone number (strip whitespace, dashes, leading +91 or 91)
  const phoneClean = trimmed.replace(/\s+/g, "").replace(/^(\+91|91)/, "");
  const emailClean = trimmed.toLowerCase();

  return await SalesExecutive.findOne({
    $or: [
      { email: emailClean },
      { mobileNumber: phoneClean },
      { mobileNumber: trimmed },
    ],
  });
};

// Mask email for security display (e.g. el***@more.com)
const maskEmail = (email) => {
  if (!email || !email.includes("@")) return email;
  const [user, domain] = email.split("@");
  if (user.length <= 2) return `${user[0]}*@${domain}`;
  return `${user.slice(0, 2)}${"*".repeat(Math.max(2, user.length - 2))}@${domain}`;
};

// Mask phone number (e.g. +91 9876543210 -> +91 98****3210)
const maskPhone = (phone) => {
  if (!phone) return "";
  const clean = phone.toString().trim();
  if (clean.length < 6) return clean;
  return `+91 ${clean.slice(0, 2)}****${clean.slice(-4)}`;
};

/**
 * 1. SIGN IN (Sales Executive Login)
 * Uses Email OR Mobile Number + Plain Text Password
 */
const login = async (req, res) => {
  try {
    const {
      identifier,
      emailOrMobile,
      email,
      mobileNumber,
      mobile,
      password,
    } = req.body;

    const inputIdentifier =
      identifier || emailOrMobile || email || mobileNumber || mobile;

    if (!inputIdentifier || !inputIdentifier.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "Email or Mobile Number is required",
      });
    }

    if (!password || !password.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "Password is required",
      });
    }

    const executive = await findExecutiveByIdentifier(inputIdentifier);

    if (!executive) {
      return res.status(400).json({
        success: false,
        message: "Invalid Email/Mobile Number or Password",
      });
    }

    // Verify Plain Text Password (no hashing)
    if (executive.password !== password.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "Invalid Email/Mobile Number or Password",
      });
    }

    // Verify Active Status
    if (executive.status === "inactive") {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_INACTIVE",
        accountStatus: "inactive",
        message: "Your account is deactivated. Please contact administrator.",
      });
    }

    // Generate JWT Token
    const jwtSecret = process.env.JWT_SECRET || "MORE_APP_@987";
    const token = jwt.sign(
      {
        id: executive._id,
        email: executive.email,
        mobileNumber: executive.mobileNumber,
        role: "sales_executive",
      },
      jwtSecret,
      { expiresIn: "30d" }
    );

    const execObj = executive.toObject();
    delete execObj.resetOtp;
    delete execObj.resetOtpExpires;
    delete execObj.isOtpVerified;

    return res.status(200).json({
      success: true,
      message: "Login successful",
      token,
      data: {
        ...execObj,
        dobFormatted: formatDateDDMMYYYY(executive.dob),
        joiningDateFormatted: formatDateDDMMYYYY(executive.joiningDate),
        age: calculateAge(executive.dob),
      },
    });
  } catch (error) {
    console.error("Sales Executive Login Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error during login",
      error: error.message,
    });
  }
};

/**
 * 2. FORGOT PASSWORD (Request 4-digit OTP)
 * Sends OTP to registered email or mobile number
 */
const forgotPassword = async (req, res) => {
  try {
    const {
      identifier,
      emailOrMobile,
      email,
      mobileNumber,
      mobile,
    } = req.body;

    const inputIdentifier =
      identifier || emailOrMobile || email || mobileNumber || mobile;

    if (!inputIdentifier || !inputIdentifier.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "Email or Mobile Number is required",
      });
    }

    const executive = await findExecutiveByIdentifier(inputIdentifier);

    if (!executive) {
      return res.status(404).json({
        success: false,
        message: "No sales executive found with the provided Email or Mobile Number",
      });
    }

    if (executive.status === "inactive") {
      return res.status(403).json({
        success: false,
        message: "Your account is deactivated. Please contact administrator.",
      });
    }

    // Generate 4-digit numeric OTP
    const otp = Math.floor(1000 + Math.random() * 9000).toString();

    // Store OTP with 10 minutes expiry
    executive.resetOtp = otp;
    executive.resetOtpExpires = new Date(Date.now() + 10 * 60 * 1000);
    executive.isOtpVerified = false;
    await executive.save();

    // Attempt email delivery if credentials exist
    if (process.env.EMAIL && process.env.APP_PASSWORD && executive.email) {
      try {
        const transporter = nodemailer.createTransport({
          service: "gmail",
          auth: {
            user: process.env.EMAIL,
            pass: process.env.APP_PASSWORD,
          },
        });

        const mailOptions = {
          from: `"${process.env.COMPANY_NAME || "MORE"}" <${process.env.EMAIL}>`,
          to: executive.email,
          subject: `${process.env.COMPANY_NAME || "MORE"} - Password Reset OTP`,
          html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
              <h2 style="color: #9b111e;">Password Reset Request</h2>
              <p>Hello <strong>${executive.executiveName}</strong>,</p>
              <p>Your 4-digit OTP to reset your Sales App password is:</p>
              <h1 style="letter-spacing: 5px; color: #9b111e; font-size: 32px;">${otp}</h1>
              <p>This OTP is valid for <strong>10 minutes</strong>. Do not share it with anyone.</p>
              <p>Best regards,<br>${process.env.COMPANY_NAME || "MORE"} Team</p>
            </div>
          `,
        };

        transporter.sendMail(mailOptions, (mailErr, info) => {
          if (mailErr) {
            console.warn("Failed to send reset email:", mailErr.message);
          } else {
            console.log("Password reset OTP email sent:", info.response);
          }
        });
      } catch (mailException) {
        console.warn("Email transport error:", mailException.message);
      }
    }

    console.log(`[Sales Auth] Generated OTP for ${executive.executiveName} (${executive.mobileNumber}): ${otp}`);

    return res.status(200).json({
      success: true,
      message: `A 4 digit OTP has been sent to +91 ${executive.mobileNumber}`,
      data: {
        identifier: inputIdentifier,
        mobileNumber: executive.mobileNumber,
        email: executive.email,
        maskedPhone: `+91 ${executive.mobileNumber}`,
        maskedEmail: maskEmail(executive.email),
        otp, // Included for development/testing ease
      },
    });
  } catch (error) {
    console.error("Sales Forgot Password Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while requesting OTP",
      error: error.message,
    });
  }
};

/**
 * 3. VERIFY OTP
 * Validates the 4-digit OTP
 */
const verifyOtp = async (req, res) => {
  try {
    const {
      identifier,
      emailOrMobile,
      email,
      mobileNumber,
      mobile,
      otp,
    } = req.body;

    const inputIdentifier =
      identifier || emailOrMobile || email || mobileNumber || mobile;

    if (!inputIdentifier || !inputIdentifier.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "Email or Mobile Number is required",
      });
    }

    if (!otp || !otp.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "4-digit OTP is required",
      });
    }

    const cleanOtp = otp.toString().trim();
    if (!/^[0-9]{4}$/.test(cleanOtp)) {
      return res.status(400).json({
        success: false,
        message: "OTP must be exactly 4 digits",
      });
    }

    const executive = await findExecutiveByIdentifier(inputIdentifier);

    if (!executive) {
      return res.status(404).json({
        success: false,
        message: "Sales Executive not found",
      });
    }

    if (!executive.resetOtp || executive.resetOtp !== cleanOtp) {
      return res.status(400).json({
        success: false,
        message: "Invalid OTP. Please check and try again.",
      });
    }

    if (new Date() > new Date(executive.resetOtpExpires)) {
      return res.status(400).json({
        success: false,
        message: "OTP has expired. Please request a new OTP.",
      });
    }

    // Mark as verified
    executive.isOtpVerified = true;
    await executive.save();

    return res.status(200).json({
      success: true,
      message: "OTP verified successfully. Please create your new password.",
      data: {
        identifier: inputIdentifier,
        isOtpVerified: true,
      },
    });
  } catch (error) {
    console.error("Sales Verify OTP Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while verifying OTP",
      error: error.message,
    });
  }
};

/**
 * 4. RESET PASSWORD
 * Sets new plain text password after OTP verification
 */
const resetPassword = async (req, res) => {
  try {
    const {
      identifier,
      emailOrMobile,
      email,
      mobileNumber,
      mobile,
      newPassword,
      confirmPassword,
      password,
    } = req.body;

    const inputIdentifier =
      identifier || emailOrMobile || email || mobileNumber || mobile;
    const finalNewPassword = newPassword || password;

    if (!inputIdentifier || !inputIdentifier.toString().trim()) {
      return res.status(400).json({
        success: false,
        message: "Email or Mobile Number is required",
      });
    }

    if (!finalNewPassword || !finalNewPassword.toString().trim()) {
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

    const cleanNewPass = finalNewPassword.toString().trim();
    const cleanConfirmPass = confirmPassword.toString().trim();

    if (cleanNewPass !== cleanConfirmPass) {
      return res.status(400).json({
        success: false,
        message: "New password and Confirm password do not match",
      });
    }

    if (cleanNewPass.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters long",
      });
    }

    const executive = await findExecutiveByIdentifier(inputIdentifier);

    if (!executive) {
      return res.status(404).json({
        success: false,
        message: "Sales Executive not found",
      });
    }

    // Verify that OTP verification took place
    if (!executive.isOtpVerified) {
      return res.status(400).json({
        success: false,
        message: "Please verify OTP before resetting your password",
      });
    }

    // Check expiry
    if (new Date() > new Date(executive.resetOtpExpires)) {
      return res.status(400).json({
        success: false,
        message: "Session expired. Please request a new OTP.",
      });
    }

    // Update plain text password
    executive.password = cleanNewPass;
    executive.resetOtp = null;
    executive.resetOtpExpires = null;
    executive.isOtpVerified = false;
    await executive.save();

    return res.status(200).json({
      success: true,
      message: "Password Reset Successful! Your password has been successfully updated. You can now use your new credentials to sign in to your account.",
    });
  } catch (error) {
    console.error("Sales Reset Password Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while resetting password",
      error: error.message,
    });
  }
};

module.exports = {
  login,
  forgotPassword,
  verifyOtp,
  resetPassword,
  formatDateDDMMYYYY,
  calculateAge,
};
