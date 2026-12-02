const express = require("express");
const multer = require("multer");
const { storage } = require("../../utils/cloudinary");
const {
  getCompanyInvoiceConfig,
  updateCompanyInvoiceConfig,
} = require("../../controllers/admin/companyInvoiceConfig.controller");

const upload = multer({ storage });

const companyInvoiceConfigRouter = express.Router();

// GET company invoice config
companyInvoiceConfigRouter.get("/", getCompanyInvoiceConfig);

// UPDATE company invoice config with optional logo, signature & QR code uploads
companyInvoiceConfigRouter.put(
  "/",
  upload.fields([
    { name: "logo", maxCount: 1 },
    { name: "signatureImage", maxCount: 1 },
    { name: "qrCode", maxCount: 1 },
    { name: "deliveryMemoQrCode", maxCount: 1 },
    { name: "paymentSlipSignatureImage", maxCount: 1 },
  ]),
  updateCompanyInvoiceConfig
);

// Backward-compatible POST aliases
companyInvoiceConfigRouter.post(
  "/",
  upload.fields([
    { name: "logo", maxCount: 1 },
    { name: "signatureImage", maxCount: 1 },
    { name: "qrCode", maxCount: 1 },
    { name: "deliveryMemoQrCode", maxCount: 1 },
    { name: "paymentSlipSignatureImage", maxCount: 1 },
  ]),
  updateCompanyInvoiceConfig
);

module.exports = companyInvoiceConfigRouter;

