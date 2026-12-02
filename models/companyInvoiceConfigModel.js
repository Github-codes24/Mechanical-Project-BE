const mongoose = require("mongoose");

const companyInvoiceConfigSchema = new mongoose.Schema(
  {
    // Company / Business Identity (Mandatory)
    companyName: {
      type: String,
      required: true,
      trim: true,
      default: "MAHARASHTRA AUTO SALES CORPORATION",
    },
    logo: {
      type: String,
      default: null, // URL of uploaded company logo
    },
    signatureImage: {
      type: String,
      default: null, // URL of uploaded stamp / signature
    },
    qrCode: {
      type: String,
      default: null, // URL of uploaded Tax Invoice QR Code (UPI / Verification)
    },

    // Addresses (Mandatory)
    worksAddress: {
      type: String,
      required: true,
      trim: true,
      default: "KH 202, Ramkrishna Nagr ,Wadi, Nagpur- 440 023",
    },
    registeredAddress: {
      type: String,
      required: true,
      trim: true,
      default: "01, Mangaldhma Society, Dattwadi, Nagpur 440034, MH",
    },

    // Tax & Compliance (Mandatory)
    gstin: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      default: "27BOMPG0499G1ZO",
    },
    state: {
      type: String,
      required: true,
      trim: true,
      default: "Maharashtra",
    },
    stateCode: {
      type: String,
      required: true,
      trim: true,
      default: "27",
    },

    // Contact (Mandatory)
    phone: {
      type: String,
      required: true,
      trim: true,
      default: "9921118893",
    },
    alternatePhone: {
      type: String,
      trim: true,
      default: "",
    },
    email: {
      type: String,
      trim: true,
      default: "",
    },

    // Bank Details (Mandatory)
    bankDetails: {
      bankName: {
        type: String,
        required: true,
        trim: true,
        default: "Punjab National Bank",
      },
      accountNumber: {
        type: String,
        required: true,
        trim: true,
        default: "7458002100004252",
      },
      ifscCode: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        default: "PUNB0745800",
      },
      branch: {
        type: String,
        required: true,
        trim: true,
        default: "WADI,NAGPUR-440023",
      },
      place: {
        type: String,
        required: true,
        trim: true,
        default: "NAGPUR",
      },
    },

    // Terms & Conditions (Default exact 3 clauses from Bill Format.xlsx)
    termsAndConditions: {
      type: [String],
      default: [
        "Goods Once Sold Will Not Be Taken Back",
        "Rate & Delivery Ex-Factory. Interest @18% P.A. Will Be Charged If Payment Not Made Within 20 Days.",
        "Subject To NAGPUR Jurisdiction.",
      ],
    },

    // Legal Declaration
    declaration: {
      type: String,
      default: "Certified That The Particulars Given Above Are True And Correct",
    },

    // Delivery Memo Configuration (Slip Format matching physical memo)
    deliveryMemoConfig: {
      memoTitle: {
        type: String,
        trim: true,
        default: "Delivery Memo",
      },
      companyName: {
        type: String,
        trim: true,
        default: "MAHARASHTRA AUTO SALES CORPORATION",
      },
      phone: {
        type: String,
        trim: true,
        default: "+91 9921118883",
      },
      address: {
        type: String,
        trim: true,
        default: "Near Punyai Hall, Ramkrishna Nagar, Dattawadi, Nagpur-23",
      },
      email: {
        type: String,
        trim: true,
        default: "fortuneoil01@gmail.com",
      },
      website: {
        type: String,
        trim: true,
        default: "www.indiamart.com/maharashtraautosalescorporation",
      },
      note: {
        type: String,
        trim: true,
        default: "Goods Once Sold will not be taken Back",
      },
      signatoryLabel: {
        type: String,
        trim: true,
        default: "For Maharashtra Auto Sales Corporation",
      },
      logo: {
        type: String,
        default: null,
      },
      signatureImage: {
        type: String,
        default: null,
      },
      qrCode: {
        type: String,
        default: null, // URL of uploaded Delivery Memo QR Code
      },
    },

    // Payment Slip Configuration (Receipt Format)
    paymentSlipConfig: {
      receiptTitle: {
        type: String,
        trim: true,
        default: "Payment Receipt",
      },
      companyName: {
        type: String,
        trim: true,
        default: "MAHARASHTRA AUTO SALE CORPORATION",
      },
      address: {
        type: String,
        trim: true,
        default: "Near Punyai Hall, Ramkrishna Nagar, Dattawadi, Nagpur-23",
      },
      phone: {
        type: String,
        trim: true,
        default: "+91 9921118893",
      },
      receiptPrefix: {
        type: String,
        trim: true,
        default: "26-27 /",
      },
      nextReceiptNumber: {
        type: Number,
        default: 1,
        min: 1,
      },
      customerSignatureLabel: {
        type: String,
        trim: true,
        default: "Customer Signature :",
      },
      authorizedSignatureLabel: {
        type: String,
        trim: true,
        default: "Signature By",
      },
      defaultOnlineName: {
        type: String,
        trim: true,
        default: "",
      },
      autoGenerateOnApproval: {
        type: Boolean,
        default: true,
      },
      autoGenerateInvoiceOnOrderApproval: {
        type: Boolean,
        default: true,
      },
      signatureImage: {
        type: String,
        default: null,
      },
    },

    // Status flag: whether invoice configuration is complete and enabled
    isConfigured: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

const CompanyInvoiceConfig = mongoose.model(
  "CompanyInvoiceConfig",
  companyInvoiceConfigSchema
);

module.exports = CompanyInvoiceConfig;

