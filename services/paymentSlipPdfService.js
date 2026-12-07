const axios = require("axios");
const PDFDocument = require("pdfkit");
const { numberToIndianWords } = require("../utils/numberToIndianWords");

/**
 * Fetch image URL or Base64 data URL into a Buffer for PDFKit embedding.
 */
async function getImageBuffer(source) {
  if (!source || typeof source !== "string") return null;
  const trimmed = source.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.startsWith("data:")) {
      const base64Data = trimmed.replace(/^data:image\/\w+;base64,/, "");
      return Buffer.from(base64Data, "base64");
    }
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const res = await axios.get(trimmed, {
        responseType: "arraybuffer",
        timeout: 5000,
      });
      return Buffer.from(res.data);
    }
  } catch (err) {
    console.warn("Failed to fetch image for Payment Slip PDFKit:", err.message);
  }
  return null;
}

const formatReceiptMoney = (val) => {
  const num = Number(val || 0);
  if (isNaN(num)) return "0.00";
  return num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const formatReceiptDate = (d) => {
  if (typeof d === "string") {
    const trimmed = d.trim();
    const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (ymdMatch) {
      return `${ymdMatch[3]}/${ymdMatch[2]}/${ymdMatch[1]}`;
    }
  }
  const dt = d ? new Date(d) : new Date();
  if (isNaN(dt.getTime())) return "-";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(dt);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.day}/${map.month}/${map.year}`;
};

/**
 * Generates a single-page Payment Receipt / Payment Slip PDF matching the client receipt template.
 * Supports either streaming to `streamOrRes` OR returning a `Buffer`.
 */
function buildPaymentSlipPdf({ companyConfig = {}, slipData = {} }, streamOrRes = null) {
  return new Promise(async (resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: [595.28, 390], // Compact single landscape receipt page (prevents blank overflow pages)
        margins: { top: 14, bottom: 14, left: 16, right: 16 },
        autoFirstPage: true,
      });

      const buffers = [];
      if (!streamOrRes || typeof streamOrRes.write !== "function") {
        doc.on("data", (chunk) => buffers.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(buffers)));
      } else {
        doc.pipe(streamOrRes);
        doc.on("end", () => resolve(true));
      }

      doc.on("error", (err) => reject(err));

      const psc = companyConfig.paymentSlipConfig || {};
      const companyName =
        psc.companyName ||
        companyConfig.companyName ||
        "MAHARASHTRA AUTO SALE CORPORATION";
      const companyAddress =
        psc.address ||
        companyConfig.worksAddress ||
        "Near Punyai Hall, Ramkrishna Nagar, Dattawadi, Nagpur-23.";
      const companyPhone = psc.phone || companyConfig.phone || "+91 9921118893";
      const customerSigLabel = psc.customerSignatureLabel || "Customer Signature :";
      const authorizedSigLabel = psc.authorizedSignatureLabel || "Signature By";

      const logoUrl = companyConfig.logo || companyConfig.logoUrl || null;
      const sigUrl =
        psc.signatureImage ||
        companyConfig.signatureImage ||
        companyConfig.stampUrl ||
        null;

      const [logoBuffer, stampBuffer] = await Promise.all([
        getImageBuffer(logoUrl),
        getImageBuffer(sigUrl),
      ]);

      const pageW = doc.page.width;
      const pageH = doc.page.height;
      const boxX = 16;
      const boxY = 14;
      const boxW = pageW - 32;
      const boxH = pageH - 28;
      const pad = 12;
      const innerX = boxX + pad;
      const innerW = boxW - pad * 2;

      // Outer receipt frame
      doc.lineWidth(1.3).strokeColor("#111827").rect(boxX, boxY, boxW, boxH).stroke();

      let curY = boxY + 10;

      // Optional Logo on Top-Right
      if (logoBuffer) {
        try {
          doc.image(logoBuffer, boxX + boxW - pad - 48, curY, {
            fit: [48, 38],
            align: "right",
          });
        } catch (e) {
          // ignore invalid image
        }
      }

      // Company Header (Top-Left matching template)
      doc
        .font("Helvetica-Bold")
        .fontSize(15)
        .fillColor("#000000")
        .text(companyName.toUpperCase(), innerX, curY, {
          width: logoBuffer ? innerW - 56 : innerW,
        });

      curY = doc.y + 1;
      doc
        .font("Helvetica-Oblique")
        .fontSize(9.5)
        .fillColor("#1F2937")
        .text(`Add : ${companyAddress}`, innerX, curY, {
          width: logoBuffer ? innerW - 56 : innerW,
        });

      curY = doc.y + 1;
      doc
        .font("Helvetica-BoldOblique")
        .fontSize(9.5)
        .fillColor("#111827")
        .text(`M : ${companyPhone}`, innerX, curY);

      curY = Math.max(doc.y + 7, boxY + 58);

      // Divider under header
      doc
        .lineWidth(0.8)
        .strokeColor("#111827")
        .moveTo(boxX, curY)
        .lineTo(boxX + boxW, curY)
        .stroke();

      curY += 10;

      // Receipt No. and Date Row
      const receiptNo = slipData.receiptNo || `${psc.receiptPrefix || "26-27 /"} 001`;
      const dateStr = formatReceiptDate(slipData.date);

      doc
        .font("Helvetica-Bold")
        .fontSize(10.5)
        .fillColor("#000000")
        .text(`Receipt No. ${receiptNo}`, innerX, curY, { width: 290 });

      const dateLabelX = innerX + 320;
      doc.text("Date :", dateLabelX, curY, { width: 45 });
      doc.font("Helvetica").text(dateStr, dateLabelX + 40, curY, { width: innerW - 360 });
      doc
        .lineWidth(0.6)
        .moveTo(dateLabelX + 36, curY + 13)
        .lineTo(innerX + innerW, curY + 13)
        .stroke();

      curY += 24;

      // Received From Row
      const customerName = slipData.customerName || "Customer";
      doc.font("Helvetica-Bold").fontSize(10.5).text("Received From", innerX, curY, { width: 92 });
      doc
        .font("Helvetica")
        .fontSize(10.5)
        .text(customerName, innerX + 94, curY, { width: innerW - 94 });
      doc
        .lineWidth(0.6)
        .moveTo(innerX + 86, curY + 13)
        .lineTo(innerX + innerW, curY + 13)
        .stroke();

      curY += 24;

      // "of Rs." Row (amount in figures + Indian words)
      const receivedAmt = Number(slipData.amountReceived || 0);
      const wordsStr = numberToIndianWords(receivedAmt);
      const rsText = `Rs. ${formatReceiptMoney(receivedAmt)}  (${wordsStr})`;

      doc.font("Helvetica-Bold").fontSize(10.5).text("of Rs.", innerX, curY, { width: 42 });
      doc.font("Helvetica").fontSize(10).text(rsText, innerX + 44, curY, {
        width: innerW - 44,
      });

      const lineAfterWordsY = curY + 14;
      doc
        .lineWidth(0.6)
        .moveTo(innerX + 38, lineAfterWordsY)
        .lineTo(innerX + innerW, lineAfterWordsY)
        .stroke();

      const secondUnderlineY = lineAfterWordsY + 18;
      doc
        .lineWidth(0.6)
        .moveTo(innerX, secondUnderlineY)
        .lineTo(innerX + innerW, secondUnderlineY)
        .stroke();

      curY = secondUnderlineY + 14;

      // Dual Side-by-Side Tables
      const rowH = 23;
      const leftTableW = Math.round(innerW * 0.56);
      const gapW = 14;
      const rightTableX = innerX + leftTableW + gapW;
      const rightTableW = innerW - leftTableW - gapW;

      const leftCol1W = Math.round(leftTableW * 0.52);
      const leftCol2W = leftTableW - leftCol1W;

      const modeDisplay = (slipData.paymentMode || "Cash").toString().trim();
      const modeHeaderUpper = /^cheque$/i.test(modeDisplay)
        ? "CHEQUE"
        : /online|upi|neft/i.test(modeDisplay)
        ? "ONLINE"
        : "CASH";

      const leftRows = [
        { label: "", value: modeHeaderUpper, header: true },
        { label: "Total Amount Due", value: `Rs. ${formatReceiptMoney(slipData.totalAmountDue)}` },
        { label: "Amount Received", value: `Rs. ${formatReceiptMoney(receivedAmt)}`, boldVal: true },
        { label: "Balance Due", value: `Rs. ${formatReceiptMoney(slipData.balanceDue)}` },
      ];

      leftRows.forEach((r, idx) => {
        const y = curY + idx * rowH;
        doc.lineWidth(0.8).strokeColor("#111827");
        doc.rect(innerX, y, leftCol1W, rowH).stroke();
        doc.rect(innerX + leftCol1W, y, leftCol2W, rowH).stroke();

        if (r.label) {
          doc
            .font("Helvetica-Bold")
            .fontSize(9.5)
            .fillColor("#000000")
            .text(r.label, innerX + 6, y + 6, { width: leftCol1W - 12 });
        }

        doc
          .font(r.header || r.boldVal ? "Helvetica-Bold" : "Helvetica")
          .fontSize(r.header ? 10 : 9.5)
          .fillColor("#000000")
          .text(r.value, innerX + leftCol1W + 6, y + 6, {
            width: leftCol2W - 12,
            align: r.header ? "center" : "right",
          });
      });

      // Right Details Table
      const modeChannelLabel = /online|upi|neft/i.test(modeDisplay)
        ? `Online (${modeDisplay})`
        : modeDisplay;
      const txnIdStr = slipData.referenceNumber || slipData.transactionId || "-";
      const rightName = slipData.channelName || psc.defaultOnlineName || customerName || "-";
      const receiptTaxType =
        slipData.taxType === "withoutTax" || slipData.deliveryMemo
          ? "Delivery Memo"
          : "Tax Invoice";

      const rightRows = [
        { text: modeChannelLabel, bold: true },
        { text: `Name : ${rightName}` },
        { text: `Type : ${receiptTaxType}` },
        { text: `Transaction ID : ${txnIdStr}` },
      ];

      rightRows.forEach((r, idx) => {
        const y = curY + idx * rowH;
        doc.lineWidth(0.8).strokeColor("#111827").rect(rightTableX, y, rightTableW, rowH).stroke();
        doc
          .font(r.bold ? "Helvetica-Bold" : "Helvetica")
          .fontSize(9)
          .fillColor("#000000")
          .text(r.text, rightTableX + 6, y + 7, {
            width: rightTableW - 12,
            ellipsis: true,
          });
      });

      curY += rowH * 4 + 22;

      // Signature Footer
      const sigBoxW = 140;
      const sigBoxH = 28;
      const custLabelX = innerX + 14;
      const custBoxX = custLabelX + 112;

      doc
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .fillColor("#000000")
        .text(customerSigLabel, custLabelX, curY + 8, { width: 110 });
      doc.lineWidth(0.8).rect(custBoxX, curY, sigBoxW, sigBoxH).stroke();

      const authLabelX = innerX + 278;
      const authBoxX = authLabelX + 78;
      doc
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .fillColor("#000000")
        .text(authorizedSigLabel, authLabelX, curY + 8, { width: 76 });
      doc.lineWidth(0.8).rect(authBoxX, curY, sigBoxW, sigBoxH).stroke();

      if (stampBuffer) {
        try {
          doc.image(stampBuffer, authBoxX + 4, curY + 2, {
            fit: [sigBoxW - 8, sigBoxH - 4],
            align: "center",
            valign: "center",
          });
        } catch (e) {
          // ignore
        }
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

module.exports = {
  buildPaymentSlipPdf,
  formatReceiptMoney,
  formatReceiptDate,
};
