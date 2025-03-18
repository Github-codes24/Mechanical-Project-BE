const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
 
const nodemailer = require("nodemailer");
const Admin = require("../models/adminModel");

const JWT_SECRET = "your_secret_key";

// Nodemailer Setup
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: "your-email@gmail.com", pass: "your-email-password" },
});

// Helper function to generate OTP
const generateOTP = () => Math.floor(1000 + Math.random() * 9000).toString();

exports.register = async (req, res) => {
  try {
    const { userName, email, password, image } = req.body;
    if (!userName || !email || !password) return res.status(400).json({ message: "All fields are required" });

    const existingAdmin = await Admin.findOne({ email });
    if (existingAdmin) return res.status(400).json({ message: "Email already exists" });

    const hashedPassword = await bcrypt.hash(password, 10);
    const admin = new Admin({ userName, email, password: hashedPassword, image });
    await admin.save();

    res.status(201).json({ message: "Admin created successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const admin = await Admin.findOne({ email });
    if (!admin) return res.status(400).json({ message: "Invalid email or password" });

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) return res.status(400).json({ message: "Invalid email or password" });

    const otp = generateOTP();
    admin.otp = otp;
    await admin.save();

    setTimeout(async () => {
      admin.otp = null;
      await admin.save();
    }, 60000);

    res.json({ message: "OTP sent", otp });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.verifyOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    const admin = await Admin.findOne({ email });
    if (!admin || admin.otp !== otp) return res.status(400).json({ message: "Invalid OTP" });

    admin.otp = null;
    await admin.save();

    const token = jwt.sign({ id: admin._id }, JWT_SECRET, { expiresIn: "1d" });
    res.json({ message: "OTP verified", admin, token });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.updateAdmin = async (req, res) => {
  try {
    const { email, userName, password, image } = req.body;
    let updateData = { email, userName, image };
    if (password) updateData.password = await bcrypt.hash(password, 10);

    const updatedAdmin = await Admin.findOneAndUpdate({ email }, updateData, { new: true });
    res.json({ message: "Admin updated", updatedAdmin });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.sendOtp = async (req, res) => {
  try {
    const { email } = req.body;
    const admin = await Admin.findOne({ email });
    if (!admin) return res.status(400).json({ message: "Admin not found" });

    const otp = generateOTP();
    admin.otp = otp;
    await admin.save();

    res.json({ message: "OTP sent", otp });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.verifyResetOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    const admin = await Admin.findOne({ email });
    if (!admin || admin.otp !== otp) return res.status(400).json({ message: "Invalid OTP" });

    admin.otp = null;
    await admin.save();
    res.json({ message: "OTP verified, you can now reset your password" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { email, newPassword } = req.body;
    const admin = await Admin.findOne({ email });
    if (!admin) return res.status(400).json({ message: "Admin not found" });

    admin.password = await bcrypt.hash(newPassword, 10);
    await admin.save();
    res.json({ message: "Password updated successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
