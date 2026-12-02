const CompanyInvoiceConfig = require("../../models/companyInvoiceConfigModel");

// Default initial seed data matching Bill Format.xlsx
const DEFAULT_CONFIG = {
  companyName: "MAHARASHTRA AUTO SALES CORPORATION",
  worksAddress: "Work At :- KH 202, Ramkrishna Nagr ,Wadi, Nagpur- 440 023",
  registeredAddress: "Red. Add. :- 01, Mangaldhma Society, Dattwadi, Nagpur 440034, MH",
  gstin: "27BOMPG0499G1ZO",
  state: "Maharashtra",
  stateCode: "27",
  phone: "9921118893",
  alternatePhone: "",
  email: "",
  bankDetails: {
    bankName: "Punjab National Bank",
    accountNumber: "7458002100004252",
    ifscCode: "PUNB0745800",
    branch: "WADI,NAGPUR-440023",
    place: "NAGPUR",
  },
  logo: null,
  signatureImage: null,
  qrCode: null,
  termsAndConditions: [
    "Goods Once Sold Will Not Be Taken Back",
    "Rate & Delivery Ex-Factory. Interest @18% P.A. Will Be Charged If Payment Not Made Within 20 Days.",
    "Subject To NAGPUR Jurisdiction.",
  ],
  declaration: "Certified That The Particulars Given Above Are True And Correct",
  deliveryMemoConfig: {
    memoTitle: "Delivery Memo",
    companyName: "MAHARASHTRA AUTO SALES CORPORATION",
    phone: "+91 9921118883",
    address: "Near Punyai Hall, Ramkrishna Nagar, Dattawadi, Nagpur-23",
    email: "fortuneoil01@gmail.com",
    website: "www.indiamart.com/maharashtraautosalescorporation",
    note: "Goods Once Sold will not be taken Back",
    signatoryLabel: "For Maharashtra Auto Sales Corporation",
    logo: null,
    signatureImage: null,
    qrCode: null,
  },
  paymentSlipConfig: {
    receiptTitle: "Payment Receipt",
    companyName: "MAHARASHTRA AUTO SALE CORPORATION",
    address: "Near Punyai Hall, Ramkrishna Nagar, Dattawadi, Nagpur-23",
    phone: "+91 9921118893",
    receiptPrefix: "26-27 /",
    nextReceiptNumber: 1,
    customerSignatureLabel: "Customer Signature :",
    authorizedSignatureLabel: "Signature By",
    defaultOnlineName: "",
    autoGenerateOnApproval: true,
    autoGenerateInvoiceOnOrderApproval: true,
    signatureImage: null,
  },
  isConfigured: true,
};

// Helper: Check if all compulsory fields are present
const checkIsConfigured = (config) => {
  if (!config) return false;
  const cName = config.companyName && config.companyName.trim();
  const wAddr = config.worksAddress && config.worksAddress.trim();
  const rAddr = config.registeredAddress && config.registeredAddress.trim();
  const gstin = config.gstin && config.gstin.trim();
  const phone = config.phone && config.phone.trim();
  const state = config.state && config.state.trim();
  const bName = config.bankDetails?.bankName && config.bankDetails.bankName.trim();
  const bAcc = config.bankDetails?.accountNumber && config.bankDetails.accountNumber.trim();
  const bIfsc = config.bankDetails?.ifscCode && config.bankDetails.ifscCode.trim();
  const bBranch = config.bankDetails?.branch && config.bankDetails.branch.trim();

  return Boolean(
    cName && wAddr && rAddr && gstin && phone && state && bName && bAcc && bIfsc && bBranch
  );
};

/**
 * 1. GET Company Invoice Configuration
 * Pre-seeds the default Maharashtra Auto Sales Corporation config if none exists.
 */
const getCompanyInvoiceConfig = async (req, res) => {
  try {
    let config = await CompanyInvoiceConfig.findOne();

    if (!config) {
      config = await CompanyInvoiceConfig.create(DEFAULT_CONFIG);
    } else {
      let dirty = false;
      if (!config.deliveryMemoConfig || !config.deliveryMemoConfig.memoTitle) {
        config.deliveryMemoConfig = {
          ...DEFAULT_CONFIG.deliveryMemoConfig,
          ...(config.deliveryMemoConfig?.toObject ? config.deliveryMemoConfig.toObject() : config.deliveryMemoConfig || {}),
        };
        dirty = true;
      }
      if (!config.paymentSlipConfig || !config.paymentSlipConfig.companyName) {
        config.paymentSlipConfig = {
          ...DEFAULT_CONFIG.paymentSlipConfig,
          ...(config.paymentSlipConfig?.toObject ? config.paymentSlipConfig.toObject() : config.paymentSlipConfig || {}),
        };
        dirty = true;
      }
      if (dirty) {
        await config.save().catch(() => {});
      }
    }

    const isConfigured = checkIsConfigured(config);

    return res.status(200).json({
      success: true,
      message: "Company invoice configuration fetched successfully",
      data: config,
      isConfigured,
    });
  } catch (error) {
    console.error("Error fetching company invoice config:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while fetching company invoice configuration",
      error: error.message,
    });
  }
};

/**
 * 2. UPDATE Company Invoice Configuration
 * Validates compulsory fields and processes optional logo/signature uploads.
 */
const updateCompanyInvoiceConfig = async (req, res) => {
  try {
    let config = await CompanyInvoiceConfig.findOne();

    if (!config) {
      config = new CompanyInvoiceConfig(DEFAULT_CONFIG);
    }

    const body = req.body || {};

    // Validate Compulsory Fields
    const companyName = body.companyName !== undefined ? body.companyName.trim() : config.companyName;
    const worksAddress = body.worksAddress !== undefined ? body.worksAddress.trim() : config.worksAddress;
    const registeredAddress = body.registeredAddress !== undefined ? body.registeredAddress.trim() : config.registeredAddress;
    const gstin = body.gstin !== undefined ? body.gstin.trim().toUpperCase() : config.gstin;
    const phone = body.phone !== undefined ? body.phone.trim() : config.phone;
    const state = body.state !== undefined ? body.state.trim() : config.state;
    const stateCode = body.stateCode !== undefined ? body.stateCode.trim() : config.stateCode;

    // Bank Details validation
    const bankDetails = {
      bankName: body.bankName !== undefined ? body.bankName.trim() : (body.bankDetails?.bankName || config.bankDetails?.bankName || ""),
      accountNumber: body.accountNumber !== undefined ? body.accountNumber.trim() : (body.bankDetails?.accountNumber || config.bankDetails?.accountNumber || ""),
      ifscCode: body.ifscCode !== undefined ? body.ifscCode.trim().toUpperCase() : (body.bankDetails?.ifscCode || config.bankDetails?.ifscCode || ""),
      branch: body.branch !== undefined ? body.branch.trim() : (body.bankDetails?.branch || config.bankDetails?.branch || ""),
      place: body.place !== undefined ? body.place.trim() : (body.bankDetails?.place || config.bankDetails?.place || "NAGPUR"),
    };

    // Compulsory check
    if (!companyName) {
      return res.status(400).json({ success: false, message: "Company Name is compulsory." });
    }
    if (!worksAddress) {
      return res.status(400).json({ success: false, message: "Works Address is compulsory." });
    }
    if (!registeredAddress) {
      return res.status(400).json({ success: false, message: "Registered Office Address is compulsory." });
    }
    if (!gstin) {
      return res.status(400).json({ success: false, message: "GSTIN is compulsory." });
    }
    if (!phone) {
      return res.status(400).json({ success: false, message: "Contact Phone number is compulsory." });
    }
    if (!bankDetails.bankName) {
      return res.status(400).json({ success: false, message: "Bank Name is compulsory." });
    }
    if (!bankDetails.accountNumber) {
      return res.status(400).json({ success: false, message: "Bank Account Number is compulsory." });
    }
    if (!bankDetails.ifscCode) {
      return res.status(400).json({ success: false, message: "Bank IFSC Code is compulsory." });
    }
    if (!bankDetails.branch) {
      return res.status(400).json({ success: false, message: "Bank Branch is compulsory." });
    }

    // Apply updates
    config.companyName = companyName;
    config.worksAddress = worksAddress;
    config.registeredAddress = registeredAddress;
    config.gstin = gstin;
    config.phone = phone;
    config.state = state || "Maharashtra";
    config.stateCode = stateCode || "27";
    config.bankDetails = bankDetails;

    if (body.alternatePhone !== undefined) config.alternatePhone = body.alternatePhone.trim();
    if (body.email !== undefined) config.email = body.email.trim();
    if (body.declaration !== undefined) config.declaration = body.declaration.trim();

    // Process Delivery Memo Configuration
    if (body.deliveryMemoConfig) {
      let dmc = body.deliveryMemoConfig;
      if (typeof dmc === "string") {
        try {
          dmc = JSON.parse(dmc);
        } catch {
          dmc = {};
        }
      }
      if (typeof dmc === "object" && dmc !== null) {
        config.deliveryMemoConfig = {
          memoTitle: dmc.memoTitle !== undefined ? String(dmc.memoTitle).trim() : (config.deliveryMemoConfig?.memoTitle || "Delivery Memo"),
          companyName: dmc.companyName !== undefined ? String(dmc.companyName).trim() : (config.deliveryMemoConfig?.companyName || config.companyName || "MAHARASHTRA AUTO SALES CORPORATION"),
          phone: dmc.phone !== undefined ? String(dmc.phone).trim() : (config.deliveryMemoConfig?.phone || config.phone || "+91 9921118883"),
          address: dmc.address !== undefined ? String(dmc.address).trim() : (config.deliveryMemoConfig?.address || config.worksAddress || "Near Punyai Hall, Ramkrishna Nagar, Dattawadi, Nagpur-23"),
          email: dmc.email !== undefined ? String(dmc.email).trim() : (config.deliveryMemoConfig?.email || config.email || "fortuneoil01@gmail.com"),
          website: dmc.website !== undefined ? String(dmc.website).trim() : (config.deliveryMemoConfig?.website || "www.indiamart.com/maharashtraautosalescorporation"),
          note: dmc.note !== undefined ? String(dmc.note).trim() : (config.deliveryMemoConfig?.note || "Goods Once Sold will not be taken Back"),
          signatoryLabel: dmc.signatoryLabel !== undefined ? String(dmc.signatoryLabel).trim() : (config.deliveryMemoConfig?.signatoryLabel || `For ${config.companyName || "Maharashtra Auto Sales Corporation"}`),
          logo: dmc.logo !== undefined ? dmc.logo : config.deliveryMemoConfig?.logo || null,
          signatureImage: dmc.signatureImage !== undefined ? dmc.signatureImage : config.deliveryMemoConfig?.signatureImage || null,
        };
      }
    }

    // Process Payment Slip Configuration
    if (body.paymentSlipConfig) {
      let psc = body.paymentSlipConfig;
      if (typeof psc === "string") {
        try {
          psc = JSON.parse(psc);
        } catch {
          psc = {};
        }
      }
      if (typeof psc === "object" && psc !== null) {
        const existingPsc = config.paymentSlipConfig?.toObject
          ? config.paymentSlipConfig.toObject()
          : (config.paymentSlipConfig || {});
        config.paymentSlipConfig = {
          receiptTitle:
            psc.receiptTitle !== undefined
              ? String(psc.receiptTitle).trim()
              : (existingPsc.receiptTitle || "Payment Receipt"),
          companyName:
            psc.companyName !== undefined
              ? String(psc.companyName).trim()
              : (existingPsc.companyName || config.companyName || "MAHARASHTRA AUTO SALE CORPORATION"),
          address:
            psc.address !== undefined
              ? String(psc.address).trim()
              : (existingPsc.address || "Near Punyai Hall, Ramkrishna Nagar, Dattawadi, Nagpur-23"),
          phone:
            psc.phone !== undefined
              ? String(psc.phone).trim()
              : (existingPsc.phone || "+91 9921118893"),
          receiptPrefix:
            psc.receiptPrefix !== undefined
              ? String(psc.receiptPrefix).trim()
              : (existingPsc.receiptPrefix || "26-27 /"),
          nextReceiptNumber:
            psc.nextReceiptNumber !== undefined && !isNaN(Number(psc.nextReceiptNumber))
              ? Math.max(1, parseInt(psc.nextReceiptNumber, 10))
              : (existingPsc.nextReceiptNumber || 1),
          customerSignatureLabel:
            psc.customerSignatureLabel !== undefined
              ? String(psc.customerSignatureLabel).trim()
              : (existingPsc.customerSignatureLabel || "Customer Signature :"),
          authorizedSignatureLabel:
            psc.authorizedSignatureLabel !== undefined
              ? String(psc.authorizedSignatureLabel).trim()
              : (existingPsc.authorizedSignatureLabel || "Signature By"),
          defaultOnlineName:
            psc.defaultOnlineName !== undefined
              ? String(psc.defaultOnlineName).trim()
              : (existingPsc.defaultOnlineName || ""),
          autoGenerateOnApproval:
            psc.autoGenerateOnApproval !== undefined
              ? (psc.autoGenerateOnApproval === true || psc.autoGenerateOnApproval === "true")
              : (existingPsc.autoGenerateOnApproval !== false),
          autoGenerateInvoiceOnOrderApproval:
            psc.autoGenerateInvoiceOnOrderApproval !== undefined
              ? (psc.autoGenerateInvoiceOnOrderApproval === true || psc.autoGenerateInvoiceOnOrderApproval === "true")
              : (existingPsc.autoGenerateInvoiceOnOrderApproval !== false),
          signatureImage:
            psc.signatureImage !== undefined
              ? psc.signatureImage
              : (existingPsc.signatureImage || null),
        };
      }
    }

    // Process Terms & Conditions
    if (body.termsAndConditions) {
      let terms = body.termsAndConditions;
      if (typeof terms === "string") {
        try {
          terms = JSON.parse(terms);
        } catch {
          terms = terms.split("\n").map((t) => t.trim()).filter(Boolean);
        }
      }
      if (Array.isArray(terms) && terms.length > 0) {
        config.termsAndConditions = terms;
      }
    }

    // File Uploads (Logo, Signature & QR Codes)
    if (req.files) {
      if (req.files.logo && req.files.logo[0]) {
        config.logo = req.files.logo[0].path || req.files.logo[0].secure_url;
      }
      if (req.files.signatureImage && req.files.signatureImage[0]) {
        config.signatureImage = req.files.signatureImage[0].path || req.files.signatureImage[0].secure_url;
      }
      if (req.files.qrCode && req.files.qrCode[0]) {
        config.qrCode = req.files.qrCode[0].path || req.files.qrCode[0].secure_url;
      }
      if (req.files.deliveryMemoQrCode && req.files.deliveryMemoQrCode[0]) {
        const dmcQr = req.files.deliveryMemoQrCode[0].path || req.files.deliveryMemoQrCode[0].secure_url;
        config.deliveryMemoConfig = {
          ...(config.deliveryMemoConfig?.toObject ? config.deliveryMemoConfig.toObject() : config.deliveryMemoConfig || {}),
          qrCode: dmcQr,
        };
      }
      if (req.files.paymentSlipSignatureImage && req.files.paymentSlipSignatureImage[0]) {
        const slipSig = req.files.paymentSlipSignatureImage[0].path || req.files.paymentSlipSignatureImage[0].secure_url;
        config.paymentSlipConfig = {
          ...(config.paymentSlipConfig?.toObject ? config.paymentSlipConfig.toObject() : config.paymentSlipConfig || {}),
          signatureImage: slipSig,
        };
      }
    }

    // Handle explicit image removals
    if (body.removeLogo === "true") {
      config.logo = null;
    }
    if (body.removeSignature === "true") {
      config.signatureImage = null;
    }
    if (body.removeQrCode === "true") {
      config.qrCode = null;
    }
    if (body.removeDeliveryMemoQrCode === "true") {
      if (config.deliveryMemoConfig) {
        config.deliveryMemoConfig.qrCode = null;
      }
    }
    if (body.removePaymentSlipSignature === "true") {
      if (config.paymentSlipConfig) {
        config.paymentSlipConfig.signatureImage = null;
      }
    }

    config.isConfigured = checkIsConfigured(config);

    const saved = await config.save();

    return res.status(200).json({
      success: true,
      message: "Company invoice configuration updated successfully",
      data: saved,
      isConfigured: saved.isConfigured,
    });
  } catch (error) {
    console.error("Error updating company invoice config:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while updating company invoice configuration",
      error: error.message,
    });
  }
};

module.exports = {
  getCompanyInvoiceConfig,
  updateCompanyInvoiceConfig,
  DEFAULT_CONFIG,
};

