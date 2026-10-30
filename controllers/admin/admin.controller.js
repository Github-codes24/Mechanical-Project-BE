const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
 
const nodemailer = require("nodemailer");
const Admin = require("../../models/adminModel");
const { cloudinary } = require("../../utils/cloudinary");

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: process.env.EMAIL, pass: process.env.APP_PASSWORD },
  connectionTimeout: 3000,
  greetingTimeout: 3000,
  socketTimeout: 3000,
});
 
const generateOTP = () => Math.floor(1000 + Math.random() * 9000).toString();

exports.register = async (req, res) => {
  try {
    const { userName, email, password} = req.body;
    const image =   req.files?.image? req.files?.image[0].path : null;
    if (!userName || !email || !password) return res.status(400).json({ message: "All fields are required",success:false });

    const existingAdmin = await Admin.findOne({email});

    if(existingAdmin){
      return res.status(400).json({ message: "Admin already exists", success: false });
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ message: "Invalid email format", success: false });
    }
 
    const hashedPassword = await bcrypt.hash(password, 10);
    const admin = new Admin({ userName, email, password: hashedPassword, image });
    await admin.save();
    const createdAdmin = await Admin.findById(admin._id).select('-password')
   return res.status(201).json({ message: "Admin created successfully",data:createdAdmin,success:true });
  } catch (error) {
    return res.status(500).json({message:'internal server error',error:error.message,success:false });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    
    const admin = await Admin.findOne({email})
    
    if (!admin) return res.status(400).json({ message: "Invalid email or password", success: false });

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) return res.status(400).json({ message: "Invalid email or password", success: false });
    
    const loginAdmin = await Admin.findById(admin._id).select('-password')
    const token = jwt.sign({ id: admin._id }, process.env.JWT_SECRET, { expiresIn: "1h" });
    return res.status(200).json({
      message:'login successful',
      success:true,
      data:loginAdmin,
      token
    })
   
  } catch (error) {
   return res.status(500).json({ message: "Internal server error", error:error.message, success: false });
  }
};


exports.getAdminById = async (req, res) => {
  try {
    const { id } = req.params;
    const admin = await Admin.findById(id).select('-password');
    if (!admin) return res.status(404).json({ message: "Admin not found", success: false });
    return res.status(200).json({ message: "Admin found", data: admin, success: true });
  } catch (error) {
    return res.status(500).json({ message: "Internal server error", error: error.message, success: false });
  }
}
 

exports.updateAdmin = async (req, res) => {
  try {
    const {id} = req.params 
    const { email, userName,newPassword, confirmPassword } = req.body;
    const image =   req.files?.image? req.files?.image[0].path : null;

    const admin = await Admin.findById(id)

    if(!admin){
      return res.status(404).json({
        message:'admin not found',
        success:false
      })
    }

    if (email) {
      if (!/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ message: "Invalid email format", success: false });
      }
      const existingAdmin = await Admin.findOne({ email }) ;
      if (existingAdmin && existingAdmin._id.toString() !== id) {
      return res.status(400).json({ message: "Email already in use by another admin", success: false });
      }
      admin.email = email;
    }

    if(userName) admin.userName=userName

    if (image) {
      if (admin.image) {
        try {
          const publicId = admin.image.split("/upload/")[1].split(".")[0].split("/").slice(1).join("/");
          await cloudinary.uploader.destroy(publicId);
        } catch (err) {
          console.warn("Failed to delete old image from Cloudinary:", err.message);
        }
      }
      admin.image = image;
    }
    
    if(newPassword && confirmPassword) {
      if(newPassword !== confirmPassword){
        return res.status(400).json({
          message:"newpassword and confirmPassword not same",
          success:false
        })
      }
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      admin.password = hashedPassword;
    }
     

    await  admin.save() 

    const updatedAdmin = await Admin.findById(admin._id).select('-password')
   return res.status(200).json({ message: "Admin updated", data:updatedAdmin,success:true });
  } catch (error) {
    return res.status(500).json({message:'internal server error',error:error.message,success:false});
  }
};

exports.sendOtp = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: "Email is required", success: false });
    }
    const sanitizedEmail = String(email).trim().toLowerCase();
    const admin = await Admin.findOne({
      email: { $regex: new RegExp("^" + sanitizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i") }
    });
    if (!admin) return res.status(400).json({ message: "Admin not found with this email", success: false });

    const otp = generateOTP();
    admin.otp = otp;
    await admin.save();

    const mailOptions = {
      from: `"${process.env.COMPANY_NAME || "MORE"}" <${process.env.EMAIL || "admin@more.com"}>`,
      to: admin.email,
      subject: "Your OTP Code - MORE Admin Portal",
      text: `Your OTP is: ${otp}. It is valid for 5 minutes.`,
      html: `<div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;"><div style="text-align: center; margin-bottom: 20px;"><h2 style="color: #b71b36; margin: 0 0 6px 0;">MORE Admin Portal</h2><p style="color: #64748b; font-size: 14px; margin: 0;">Password Reset Verification</p></div><p style="color: #334155; font-size: 15px;">Hello <strong>${admin.userName || "Admin"}</strong>,</p><p style="color: #334155; font-size: 14px; line-height: 1.5;">You have requested a one-time passcode to reset your admin account password. Please enter the following OTP to proceed:</p><div style="text-align: center; margin: 24px 0;"><span style="display: inline-block; font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #b71b36; background: #fff1f2; padding: 12px 28px; border-radius: 8px; border: 1px dashed #f43f5e;">${otp}</span></div><p style="color: #64748b; font-size: 13px; line-height: 1.4;">This OTP is valid for <strong>5 minutes</strong>. If you did not request this code, please safely ignore this email.</p></div>`
    };

    // Send email non-blocking in the background so response is instantaneous and does not hang on cloud hosts
    if (process.env.EMAIL && process.env.APP_PASSWORD) {
      transporter.sendMail(mailOptions).then((info) => {
        console.log("OTP email sent successfully:", info?.messageId);
      }).catch((mailError) => {
        console.error("Transporter email delivery error:", mailError.message);
      });
    }

    setTimeout(async () => {
      try {
        const freshAdmin = await Admin.findById(admin._id);
        if (freshAdmin && freshAdmin.otp === otp) {
          freshAdmin.otp = null;
          await freshAdmin.save();
        }
      } catch (err) {}
    }, 5 * 60 * 1000);

    return res.status(200).json({
      message: "OTP sent successfully to your registered email",
      otp,
      success: true,
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal server error", error: error.message, success: false });
  }
};

exports.verifyResetOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ message: "Email and OTP are required", success: false });
    }
    const sanitizedEmail = String(email).trim().toLowerCase();
    const sanitizedOtp = String(otp).trim();

    const admin = await Admin.findOne({
      email: { $regex: new RegExp("^" + sanitizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i") }
    });

    if (!admin) {
      return res.status(400).json({
        message: "Admin not found with this email",
        success: false,
      });
    }

    if (!admin.otp || String(admin.otp).trim() !== sanitizedOtp) {
      return res.status(400).json({ message: "Invalid OTP or expired", success: false });
    }

    admin.otp = null;
    await admin.save();
    return res.status(200).json({
      message: "OTP verified successfully. You can now reset your password.",
      success: true,
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal server error", error: error.message, success: false });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { email, newPassword, confirmPassword } = req.body;

    if (!email || !newPassword || !confirmPassword) {
      return res.status(400).json({
        message: "New password, confirm password, and email are required",
        success: false,
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        message: "New password and Confirm password do not match",
        success: false,
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        message: "Password must be at least 6 characters long",
        success: false,
      });
    }

    const sanitizedEmail = String(email).trim().toLowerCase();
    const admin = await Admin.findOne({
      email: { $regex: new RegExp("^" + sanitizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i") }
    });
    if (!admin) return res.status(400).json({ message: "Admin not found", success: false });

    admin.password = await bcrypt.hash(newPassword, 10);
    await admin.save();
    return res.status(200).json({ message: "Password updated successfully", success: true });
  } catch (error) {
    return res.status(500).json({ message: "Internal server error", error: error.message, success: false });
  }
};
