const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
 
const nodemailer = require("nodemailer");
const Admin = require("../models/adminModel");

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: process.env.EMAIL, pass: process.env.APP_PASSWORD },
});
 
const generateOTP = () => Math.floor(1000 + Math.random() * 9000).toString();

exports.register = async (req, res) => {
  try {
    const { userName, email, password} = req.body;
    const image =   req.files?.image? req.files?.image[0].path : null;
    if (!userName || !email || !password) return res.status(400).json({ message: "All fields are required",success:false });

    const existingAdmin = await Admin.findOne({email
    });
    if (existingAdmin) return res.status(400).json({ message: "Admin already exists",success:false });

    const hashedPassword = await bcrypt.hash(password, 10);
    const admin = new Admin({ userName, email, password: hashedPassword, image });
    await admin.save();

    res.status(201).json({ message: "Admin created successfully",data:admin,success:true });
  } catch (error) {
    res.status(500).json({message:'internal server error',error:error.message,success:false });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const admin = await Admin.findOne({ email });

    if (!admin) return res.status(400).json({ message: "Invalid email or password", success: false });

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) return res.status(400).json({ message: "Invalid email or password", success: false });

    const otp = generateOTP();
    admin.otp = otp;
    await admin.save();

 
    const mailOptions = {
      from: "mechanical-app" + process.env.COMPANY_NAME,
      to: email,
      subject: "Your OTP Code",
      text: `Your OTP is: ${otp}. It is valid for 1 minute.`,
    };

    
    transporter.sendMail(mailOptions, (error, info) => {
      if (error) {
        console.error("Error sending email:", error);
        return res.status(500).json({ message: "Error sending email", error, success: false });
      } else {
        console.log("Email sent:", info.response);
        return res.status(200).json({ message: "OTP sent successfully", otp, success: true });
      }
    });
 
    setTimeout(async () => {
      admin.otp = null;
      await admin.save();
    }, 60000);

  } catch (error) {
    res.status(500).json({ message: "Internal server error", error:error.message, success: false });
  }
};


exports.verifyOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    const admin = await Admin.findOne({ email });
    if (!admin || admin.otp !== otp) return res.status(400).json({ message: "Invalid OTP",success:false});

    admin.otp = null;
    await admin.save();

    const token = jwt.sign({ id: admin._id }, process.env.JWT_SECRET, { expiresIn: "1d" });
    res.status(200).json({ message: "OTP verified", data:admin, token,success:true });
  } catch (error) {
    res.status(500).json({ message:'internal server error',error:error.message,success:false });
  }
};

exports.updateAdmin = async (req, res) => {
  try {
    const { email, userName, password,} = req.body;
    const image =   req.files?.image? req.files?.image[0].path : null;

    const admin = await Admin.findOne({email})

    if(!admin){
      return res.status(404).json({
        message:'admin not found',
        success:false
      })
    }

    if(email) admin.email= email

    if(userName) admin.userName=userName

    if(image) admin.image= image
    
    if (password) admin.password = await bcrypt.hash(password, 10);

    const updatedAdmin = await  admin.save()
    res.status(200).json({ message: "Admin updated", data:updatedAdmin,success:true });
  } catch (error) {
    res.status(500).json({message:'internal server error',error:error.message,success:false});
  }
};

exports.sendOtp = async (req, res) => {
  try {
    const { email } = req.body;
    const admin = await Admin.findOne({ email });
    if (!admin) return res.status(400).json({ message: "Admin not found",success:false });

    const otp = generateOTP();
    admin.otp = otp;
    await admin.save();
  
    
    const mailOptions = {
      from: "MORE",
      to: email,
      subject: "Your OTP Code",
      text: `Your OTP is: ${otp}. It is valid for 1 minute.`,
    };

    
    transporter.sendMail(mailOptions, (error, info) => {
      if (error) {
        console.error("Error sending email:", error);
        return res.status(500).json({ message: "Error sending email", error, success: false });
      } else {
        console.log("Email sent:", info.response);
        return res.status(200).json({ message: "OTP sent successfully", otp, success: true });
      }
    });
 
    setTimeout(async () => {
      admin.otp = null;
      await admin.save();
    }, 60000);

    res.status(200).json({ message: "OTP sent", otp,success:true });
  } catch (error) {
    res.status(500).json({message:'internal server error',error:error.message,success:false});
  }
};

exports.verifyResetOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    const admin = await Admin.findOne({ email });
    if (!admin || admin.otp !== otp) return res.status(400).json({ message: "Invalid OTP",success:false });

    admin.otp = null;
    await admin.save();
    res.status(200).json({ message: "OTP verified, you can now reset your password",success:true });
  } catch (error) {
    res.status(500).json({message:'internal server error',error:error.message,success:false});
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { email, newPassword, confirmPassword } = req.body;

    if(!email || !newPassword,!confirmPassword){
      return res.status(400).json({
        message:"newpassword, confirmPassword and email are required",
        success:false
      })
    }

    if(newPassword !== confirmPassword){
      return res.status(400).json({
        message:"newpassword and confirmPassword not same",
        success:false


      })
    }
    const admin = await Admin.findOne({ email });
    if (!admin) return res.status(400).json({ message: "Admin not found",success:false });

    admin.password = await bcrypt.hash(newPassword, 10);
    await admin.save();
    res.status(200).json({ message: "Password updated successfully",success:true });
  } catch (error) {
    res.status(500).json({ message:'internal server error',error:error.message,success:false });
  }
};
