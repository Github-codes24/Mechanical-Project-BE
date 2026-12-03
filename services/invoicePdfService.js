const axios = require("axios");
const PDFDocument = require("pdfkit");
const { numberToIndianWords } = require("../utils/numberToIndianWords");

/**
 * Generates an official, pixel-perfect A4 GST Tax Invoice / Delivery Memo PDF
 * strictly conforming to the layout and calculations of Bill Format.xlsx.
 */

/**
 * Helper to fetch image as a Buffer from URL or Base64 data URL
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
    console.warn("Failed to fetch image for PDFKit:", err.message);
  }
  return null;
}

function resolveLineRateAndTotal(item) {
  const qty = Number(item.quantity) || 1;
  const rawRate = Number(item.rate) || Number(item.amount) || Number(item.price) || 0;
  const rawVal =
    Number(item.value) || Number(item.totalAmount) || Number(item.productsTotalAmount) || 0;
  const amount = rawVal > 0 ? rawVal : Number((rawRate * qty).toFixed(2));
  const rate =
    rawVal > 0 && qty > 0 && (!rawRate || Math.abs(rawRate * qty - rawVal) >= 0.5)
      ? Number((rawVal / qty).toFixed(2))
      : rawRate;
  return { qty, rate, amount };
}

function formatMemoDateShort(rawDate) {
  const dt = rawDate ? new Date(rawDate) : new Date();
  if (isNaN(dt.getTime())) return rawDate ? String(rawDate) : new Date().toLocaleDateString("en-GB");
  const d = String(dt.getDate()).padStart(2, "0");
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const y = String(dt.getFullYear()).slice(-2);
  return `${d}/${m}/${y}`;
}

/**
 * Generates a 2-up A4 Landscape Red (#B71B36) Delivery Memo PDF
 * matching the frontend DeliveryMemo.jsx print layout (Original + Duplicate).
 */
function buildDeliveryMemoPdf(invoiceData, streamOrRes) {
  return new Promise(async (resolve, reject) => {
    try {
      const isCustomerCopy = Boolean(invoiceData?.customerCopy);
      const doc = new PDFDocument({
        size: isCustomerCopy ? [595.28, 841.89] : [841.89, 595.28], // Single A4 Portrait for Customer Copy, 2-up A4 Landscape for Admin
        margins: { top: 12, bottom: 12, left: 12, right: 12 },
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

      const { companyConfig = {}, orderData = {} } = invoiceData;
      const dmc = companyConfig.deliveryMemoConfig || {};
      const MEMO_RED = "#B71B36";

      const memoConfig = {
        memoTitle: dmc.memoTitle || "DELIVERY MEMO",
        companyName:
          dmc.companyName ||
          companyConfig.companyName ||
          "MAHARASHTRA AUTO SALES CORPORATION",
        phone: dmc.phone || companyConfig.phone || "+91 9921118893",
        address:
          dmc.address ||
          companyConfig.worksAddress ||
          "Near Punyai Hall, Ramkrishna Nagar, Dattawadi, Nagpur - 23",
        email: dmc.email || companyConfig.email || "",
        website: dmc.website || companyConfig.website || "",
        note: dmc.note || "Goods Once Sold will not be taken Back",
        signatoryLabel:
          dmc.signatoryLabel ||
          `For ${dmc.companyName || companyConfig.companyName || "MAHARASHTRA AUTO SALES CORPORATION"}`,
      };

      const [stampBuffer, qrBuffer] = await Promise.all([
        getImageBuffer(companyConfig.signatureImage || companyConfig.stampUrl),
        getImageBuffer(dmc.qrCode || companyConfig.qrCode),
      ]);

      const user = orderData.userDetails || orderData.deliveryDetails || {};
      const buyer = {
        name: user.name || user.fullName || "-",
        address: user.address || "",
        city: user.city || "",
        phone: user.phone || "",
      };

      const memoNo = orderData.invoiceNo || orderData.orderId || "DM/2026/001";
      const memoDate = formatMemoDateShort(orderData.invoiceDate || orderData.date);

      const rawProducts = Array.isArray(orderData.products) ? orderData.products : [];
      const parsedProducts = rawProducts.map((item, idx) => {
        const { qty, rate, amount } = resolveLineRateAndTotal(item);
        return {
          sr: idx + 1,
          name: item.productName || item.name || "Product Item",
          pieces: item.pieces || `${qty} Pic`,
          box: Number(item.box) || 1,
          rate,
          amount,
          isEmpty: false,
        };
      });

      const totalRowsCount = Math.max(10, parsedProducts.length);
      const rows = [];
      for (let i = 0; i < totalRowsCount; i++) {
        if (parsedProducts[i]) {
          rows.push(parsedProducts[i]);
        } else {
          rows.push({
            sr: i + 1,
            name: "",
            pieces: "",
            box: "",
            rate: "",
            amount: "",
            isEmpty: true,
          });
        }
      }

      const productsTotal = parsedProducts.reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const deliveryCharge = Number(orderData.deliveryCharge) || 0;
      const grandTotal = productsTotal + deliveryCharge;
      const grandTotalWords = numberToIndianWords(grandTotal);

      const drawSingleCopy = (cardX, cardY, cardW, cardH, copyLabel) => {
        const pad = 10;
        const innerX = cardX + pad;
        const innerW = cardW - pad * 2;

        // Outer rounded red border
        doc.lineWidth(1.4).strokeColor(MEMO_RED).roundedRect(cardX, cardY, cardW, cardH, 8).stroke();

        let y = cardY + 9;

        // Top row: Centered pill badge + Top-right mobile
        const badgeText = `${memoConfig.memoTitle} (${copyLabel})`.toUpperCase();
        doc.font("Helvetica-Bold").fontSize(7);
        const badgeTextW = doc.widthOfString(badgeText);
        const badgeW = Math.min(innerW - 105, badgeTextW + 16);
        const badgeX = cardX + (cardW - badgeW) / 2;
        doc.lineWidth(1).strokeColor(MEMO_RED).roundedRect(badgeX, y, badgeW, 15, 4).stroke();
        doc.fillColor(MEMO_RED).text(badgeText, badgeX + 4, y + 4, {
          width: badgeW - 8,
          align: "center",
          lineBreak: false,
        });

        doc.font("Helvetica-Bold").fontSize(7).fillColor(MEMO_RED);
        doc.text(`M. : ${memoConfig.phone}`, innerX + innerW - 102, y + 4, {
          width: 102,
          align: "right",
          lineBreak: false,
        });

        y += 20;

        // Company Name & Address
        doc.font("Helvetica-Bold").fontSize(12).fillColor(MEMO_RED);
        doc.text(memoConfig.companyName.toUpperCase(), innerX, y, {
          width: innerW,
          align: "center",
          lineBreak: false,
        });
        y += 15;

        doc.font("Helvetica-Bold").fontSize(6.5).fillColor(MEMO_RED);
        doc.text(`Add : ${memoConfig.address}`, innerX, y, {
          width: innerW,
          align: "center",
          lineBreak: false,
        });
        y += 9;

        if (memoConfig.email) {
          doc.font("Helvetica").fontSize(6.5).fillColor(MEMO_RED);
          doc.text(`Email : ${memoConfig.email}`, innerX, y, {
            width: innerW,
            align: "center",
            lineBreak: false,
          });
          y += 9;
        }
        if (memoConfig.website) {
          doc.font("Helvetica").fontSize(6.5).fillColor(MEMO_RED);
          doc.text(`Web : ${memoConfig.website}`, innerX, y, {
            width: innerW,
            align: "center",
            lineBreak: false,
          });
          y += 9;
        }

        y += 3;

        // Meta & Customer Box (Top & Bottom #B71B36 lines)
        const metaTopY = y;
        doc.lineWidth(1.2).strokeColor(MEMO_RED).moveTo(innerX, metaTopY).lineTo(innerX + innerW, metaTopY).stroke();
        y += 5;

        // No. and Date
        doc.font("Helvetica-Bold").fontSize(7.5).fillColor(MEMO_RED).text("No.", innerX + 2, y);
        doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#000000").text(String(memoNo), innerX + 22, y, {
          width: 140,
          lineBreak: false,
        });
        doc.lineWidth(0.5).dash(2, { space: 2 }).strokeColor(MEMO_RED).moveTo(innerX + 20, y + 10).lineTo(innerX + 150, y + 10).stroke().undash();

        const dateLabelX = innerX + innerW - 115;
        doc.font("Helvetica-Bold").fontSize(7.5).fillColor(MEMO_RED).text("Date", dateLabelX, y);
        doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#000000").text(memoDate, dateLabelX + 25, y, {
          width: 88,
          align: "right",
          lineBreak: false,
        });
        doc.lineWidth(0.5).dash(2, { space: 2 }).strokeColor(MEMO_RED).moveTo(dateLabelX + 24, y + 10).lineTo(innerX + innerW - 2, y + 10).stroke().undash();

        y += 14;

        // M/s. Customer Name
        doc.font("Helvetica-Bold").fontSize(7.5).fillColor(MEMO_RED).text("M/s.", innerX + 2, y);
        doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#000000").text(buyer.name, innerX + 26, y, {
          width: innerW - 28,
          lineBreak: false,
        });
        doc.lineWidth(0.5).dash(2, { space: 2 }).strokeColor(MEMO_RED).moveTo(innerX + 24, y + 10).lineTo(innerX + innerW - 2, y + 10).stroke().undash();

        y += 14;

        // City / Address + Phone
        const cityAddr = `${buyer.city || buyer.address || "-"}${buyer.phone ? ` (Mob: ${buyer.phone})` : ""}`;
        doc.font("Helvetica-Bold").fontSize(7).fillColor("#000000").text(cityAddr, innerX + 26, y, {
          width: innerW - 28,
          lineBreak: false,
        });
        doc.lineWidth(0.5).dash(2, { space: 2 }).strokeColor(MEMO_RED).moveTo(innerX + 24, y + 10).lineTo(innerX + innerW - 2, y + 10).stroke().undash();

        y += 13;
        doc.lineWidth(1.2).strokeColor(MEMO_RED).moveTo(innerX, y).lineTo(innerX + innerW, y).stroke();
        y += 6;

        // Table Geometry
        const colSr = Math.round(innerW * 0.08);
        const colDesc = Math.round(innerW * 0.44);
        const colPieces = Math.round(innerW * 0.12);
        const colQty = Math.round(innerW * 0.11);
        const colRate = Math.round(innerW * 0.11);
        const colAmt = innerW - (colSr + colDesc + colPieces + colQty + colRate);

        const cX = [
          innerX,
          innerX + colSr,
          innerX + colSr + colDesc,
          innerX + colSr + colDesc + colPieces,
          innerX + colSr + colDesc + colPieces + colQty,
          innerX + colSr + colDesc + colPieces + colQty + colRate,
        ];

        const thH = 20;
        const footerReserve = 128;
        const availableTableH = cardY + cardH - footerReserve - (y + thH);
        const rowH = Math.max(13, Math.min(22, Math.floor(availableTableH / rows.length)));
        const tableTotalH = thH + rowH * rows.length;

        // Table Header Background & Border
        doc.rect(innerX, y, innerW, thH).fillAndStroke("#FDF2F4", MEMO_RED);
        doc.font("Helvetica-Bold").fontSize(6.5).fillColor(MEMO_RED);
        doc.text("Sr.\nNo.", cX[0], y + 2, { width: colSr, align: "center" });
        doc.text("Product Description", cX[1] + 4, y + 6, { width: colDesc - 8, align: "left" });
        doc.text("Pieces", cX[2], y + 6, { width: colPieces, align: "center" });
        doc.text("Qty", cX[3], y + 6, { width: colQty, align: "center" });
        doc.text("Rate", cX[4], y + 6, { width: colRate - 3, align: "right" });
        doc.text("Taxable\nAmount", cX[5], y + 2, { width: colAmt - 4, align: "right" });

        let rowY = y + thH;
        rows.forEach((r) => {
          doc.lineWidth(0.6).strokeColor(MEMO_RED).moveTo(innerX, rowY + rowH).lineTo(innerX + innerW, rowY + rowH).stroke();
          if (!r.isEmpty) {
            doc.font("Helvetica-Bold").fontSize(6.5).fillColor(MEMO_RED);
            doc.text(String(r.sr), cX[0], rowY + (rowH - 7) / 2, { width: colSr, align: "center" });
            doc.font("Helvetica-Bold").fontSize(6.5).fillColor("#111827");
            doc.text(r.name, cX[1] + 4, rowY + (rowH - 7) / 2, { width: colDesc - 8, lineBreak: false });
            doc.text(String(r.pieces), cX[2], rowY + (rowH - 7) / 2, { width: colPieces, align: "center", lineBreak: false });
            doc.text(String(r.box), cX[3], rowY + (rowH - 7) / 2, { width: colQty, align: "center", lineBreak: false });
            doc.text(Number(r.rate).toFixed(2), cX[4], rowY + (rowH - 7) / 2, { width: colRate - 3, align: "right", lineBreak: false });
            doc.font("Helvetica-Bold").fillColor("#000000");
            doc.text(Number(r.amount).toFixed(2), cX[5], rowY + (rowH - 7) / 2, { width: colAmt - 4, align: "right", lineBreak: false });
          } else {
            doc.font("Helvetica").fontSize(6).fillColor("#E5A3AF");
            doc.text(String(r.sr), cX[0], rowY + (rowH - 6) / 2, { width: colSr, align: "center" });
          }
          rowY += rowH;
        });

        // Vertical column dividers + Outer Table Border
        cX.slice(1).forEach((vx) => {
          doc.lineWidth(0.6).strokeColor(MEMO_RED).moveTo(vx, y).lineTo(vx, y + tableTotalH).stroke();
        });
        doc.lineWidth(1.2).strokeColor(MEMO_RED).rect(innerX, y, innerW, tableTotalH).stroke();

        y += tableTotalH + 5;

        // TOTAL Box (Right Aligned)
        const totalBoxW = 155;
        const totalBoxH = 19;
        const totalBoxX = innerX + innerW - totalBoxW;
        doc.lineWidth(1.2).rect(totalBoxX, y, totalBoxW, totalBoxH).fillAndStroke("#FDF2F4", MEMO_RED);
        doc.font("Helvetica-Bold").fontSize(8.5).fillColor(MEMO_RED).text("TOTAL", totalBoxX + 6, y + 5);
        doc.font("Helvetica-Bold").fontSize(9).fillColor("#000000").text(
          `Rs. ${grandTotal.toFixed(2)} /-`,
          totalBoxX + 46,
          y + 4.5,
          { width: totalBoxW - 52, align: "right", lineBreak: false }
        );

        y += totalBoxH + 6;

        // Rs. In Words
        doc.font("Helvetica-Bold").fontSize(7).fillColor(MEMO_RED).text("Rs. In Words :", innerX, y);
        doc.font("Helvetica-Bold").fontSize(7).fillColor("#000000").text(grandTotalWords, innerX + 58, y, {
          width: innerW - 58,
          lineBreak: false,
        });
        doc.lineWidth(0.5).dash(2, { space: 2 }).strokeColor(MEMO_RED).moveTo(innerX + 56, y + 10).lineTo(innerX + innerW, y + 10).stroke().undash();

        y += 14;

        // Note
        doc.font("Helvetica-Bold").fontSize(7).fillColor(MEMO_RED).text(`Note : ${memoConfig.note}`, innerX, y, {
          width: innerW,
          lineBreak: false,
        });

        // Signatures Row anchored at bottom of card
        const sigLineY = cardY + cardH - 18;
        doc.lineWidth(0.7).dash(2, { space: 2 }).strokeColor(MEMO_RED).moveTo(innerX, sigLineY).lineTo(innerX + 105, sigLineY).stroke().undash();
        doc.font("Helvetica-Bold").fontSize(7).fillColor(MEMO_RED).text("Receiver's Signature", innerX, sigLineY + 3, {
          width: 105,
          align: "center",
        });

        if (qrBuffer) {
          try {
            const qrX = cardX + cardW / 2 - 20;
            doc.image(qrBuffer, qrX, sigLineY - 36, { fit: [34, 34], align: "center" });
            doc.font("Helvetica-Bold").fontSize(5.5).fillColor(MEMO_RED).text("SCAN TO PAY", qrX - 8, sigLineY + 1, {
              width: 50,
              align: "center",
            });
          } catch (qrErr) {
            console.warn("PDFKit failed to draw QR code on Delivery Memo:", qrErr.message);
          }
        }

        if (stampBuffer) {
          try {
            doc.image(stampBuffer, innerX + innerW - 105, sigLineY - 30, {
              fit: [95, 26],
              align: "center",
            });
          } catch (stampErr) {
            console.warn("PDFKit failed to draw signature on Delivery Memo:", stampErr.message);
          }
        }

        const rightSigW = 145;
        const rightSigX = innerX + innerW - rightSigW;
        doc.lineWidth(0.7).dash(2, { space: 2 }).strokeColor(MEMO_RED).moveTo(rightSigX, sigLineY).lineTo(rightSigX + rightSigW, sigLineY).stroke().undash();
        doc.font("Helvetica-Bold").fontSize(6.5).fillColor(MEMO_RED).text(memoConfig.signatoryLabel, rightSigX, sigLineY + 3, {
          width: rightSigW,
          align: "center",
          lineBreak: false,
        });
      };

      if (isCustomerCopy) {
        // Customer side receives only the clean single Customer Copy
        drawSingleCopy(24, 24, 547.28, 793.89, "CUSTOMER COPY");
      } else {
        // Admin side receives 2-up sheet: Left Original (Recipient), Center Cut Line, Right Duplicate (Transporter/Office)
        drawSingleCopy(14, 12, 396, 571, "ORIGINAL - RECIPIENT");

        const midX = 420.95;
        doc.lineWidth(1.2).dash(4, { space: 3 }).strokeColor(MEMO_RED).moveTo(midX, 14).lineTo(midX, 581).stroke().undash();
        doc.save();
        doc.translate(midX, 297.6);
        doc.rotate(-90);
        doc.rect(-28, -7, 56, 14).fillAndStroke("#FFFFFF", MEMO_RED);
        doc.font("Helvetica-Bold").fontSize(6).fillColor(MEMO_RED).text("CUT HERE", -26, -3, {
          width: 52,
          align: "center",
        });
        doc.restore();

        drawSingleCopy(431.9, 12, 396, 571, "DUPLICATE - TRANSPORTER / OFFICE");
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function buildInvoicePdf(invoiceData, streamOrRes) {
  const orderData = invoiceData?.orderData || {};
  const isDeliveryMemo =
    orderData.withoutTax === true ||
    orderData.taxType === "withoutTax";

  if (isDeliveryMemo) {
    return buildDeliveryMemoPdf(invoiceData, streamOrRes);
  }

  return new Promise(async (resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        margins: { top: 15, bottom: 15, left: 15, right: 15 },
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

      const {
        companyConfig = {},
        orderData = {},
        copyType = "Original",
      } = invoiceData;

      const logoBuffer = await getImageBuffer(companyConfig.logo || companyConfig.logoUrl);
      const stampBuffer = await getImageBuffer(companyConfig.signatureImage || companyConfig.stampUrl);

      const isDeliveryMemo =
        orderData.withoutTax === true ||
        orderData.taxType === "withoutTax";

      const dmc = companyConfig.deliveryMemoConfig || {};

      // Seller / Company details
      const seller = {
        companyName:
          (isDeliveryMemo && dmc.companyName) ||
          companyConfig.companyName ||
          "MAHARASHTRA AUTO SALES CORPORATION",
        worksAddress:
          (isDeliveryMemo && dmc.address) ||
          companyConfig.worksAddress ||
          "Work At :- KH 202, Ramkrishna Nagr ,Wadi, Nagpur- 440 023 - Maharashtra State Code : 27",
        registeredAddress:
          companyConfig.registeredAddress ||
          "Red. Add. :- 01, Mangaldhma Society, Dattwadi, Nagpur 440034, MH",
        gstin: companyConfig.gstin || "27BOMPG0499G1ZO",
        state: companyConfig.state || "Maharashtra",
        stateCode: companyConfig.stateCode || "27",
        phone:
          (isDeliveryMemo && dmc.phone) ||
          companyConfig.phone ||
          "9921118893",
        email:
          (isDeliveryMemo && dmc.email) ||
          companyConfig.email ||
          "fortuneoil01@gmail.com",
        bankDetails: {
          bankName:
            companyConfig.bankDetails?.bankName || "Punjab National Bank",
          accountNumber:
            companyConfig.bankDetails?.accountNumber || "7458002100004252",
          ifscCode: companyConfig.bankDetails?.ifscCode || "PUNB0745800",
          branch: companyConfig.bankDetails?.branch || "WADI,NAGPUR-440023",
          place: companyConfig.bankDetails?.place || "NAGPUR",
        },
        terms: isDeliveryMemo
          ? [dmc.note || "Goods Once Sold will not be taken Back"]
          : Array.isArray(companyConfig.termsAndConditions)
          ? companyConfig.termsAndConditions
          : [
              "Goods Once Sold Will Not Be Taken Back",
              "Rate & Delivery Ex-Factory. Interest @18% P.A. Will Be Charged If Payment Not Made Within 20 Days.",
              "Subject To NAGPUR Jurisdiction.",
            ],
        declaration: isDeliveryMemo
          ? ""
          : companyConfig.declaration ||
            "Certified That The Particulars Given Above Are True And Correct",
        signatoryLabel:
          (isDeliveryMemo && dmc.signatoryLabel) ||
          `For, ${companyConfig.companyName || "Maharashtra Auto Sales Corporation"}`,
      };

      // Buyer details
      const user =
        orderData.userDetails || orderData.deliveryDetails || {};
      const buyer = {
        name: user.name || user.fullName || "Customer / Wholesaler",
        address: user.address || "Shop Address",
        phone: user.phone || "N/A",
        city: user.city || "Nagpur",
        pincode: user.pincode || "440001",
        state: user.state || "Maharashtra",
        stateCode: user.stateCode || "27",
        gstin: user.gstin || "URP",
      };

      // Transport details
      const transport = orderData.transportDetails || {};
      const meta = {
        invoiceNo:
          orderData.invoiceNo || orderData.orderId || "INV/2026/001",
        invoiceDate: orderData.invoiceDate
          ? new Date(orderData.invoiceDate).toLocaleDateString("en-GB")
          : orderData.date
          ? new Date(orderData.date).toLocaleDateString("en-GB")
          : new Date().toLocaleDateString("en-GB"),
        reverseCharge: transport.reverseCharge || "No",
        transportName: transport.transportName || "Local Transport",
        transportMode: transport.transportMode || "Road",
        vehicleNo: transport.vehicleNo || "—",
      };

      // Products calculation
      const rawProducts = Array.isArray(orderData.products)
        ? orderData.products
        : [];
      const MIN_ROWS = 14;
      const rowsCount = Math.max(MIN_ROWS, rawProducts.length);

      let totalBoxes = 0;
      let totalQty = 0;
      let totalAmountBeforeTax = 0;

      const formattedProducts = [];
      for (let i = 0; i < rowsCount; i++) {
        const item = rawProducts[i];
        if (item) {
          const { qty, rate, amount: val } = resolveLineRateAndTotal(item);
          const box = Number(item.box) || 1;
          const hsn = item.hsnCode || "8708";

          totalBoxes += box;
          totalQty += qty;
          totalAmountBeforeTax += val;

          formattedProducts.push({
            sr: i + 1,
            description: item.productName || item.name || "Product Item",
            hsn,
            box,
            qty,
            rate,
            val,
            isEmpty: false,
          });
        } else {
          formattedProducts.push({
            sr: i + 1,
            description: "",
            hsn: "",
            box: "",
            qty: "",
            rate: "",
            val: 0,
            isEmpty: true,
          });
        }
      }

      // Tax calculations
      const isIntraState =
        !buyer.state ||
        buyer.state.toLowerCase() === "maharashtra" ||
        buyer.stateCode === "27";

      let cgstRate = 0,
        cgstAmount = 0,
        sgstRate = 0,
        sgstAmount = 0,
        igstRate = 0,
        igstAmount = 0;

      if (!isDeliveryMemo) {
        if (isIntraState) {
          cgstRate = 9;
          cgstAmount = Math.round(totalAmountBeforeTax * 0.09 * 100) / 100;
          sgstRate = 9;
          sgstAmount = Math.round(totalAmountBeforeTax * 0.09 * 100) / 100;
        } else {
          igstRate = 18;
          igstAmount = Math.round(totalAmountBeforeTax * 0.18 * 100) / 100;
        }
      }

      const totalTaxAmount = isDeliveryMemo
        ? 0
        : cgstAmount + sgstAmount + igstAmount;
      const deliveryCharge = Number(orderData.deliveryCharge) || 0;
      const totalAmountAfterTax =
        totalAmountBeforeTax + totalTaxAmount + deliveryCharge;

      // ==========================================
      // PAGE BOUNDARIES & COORDINATES
      // ==========================================
      const PAGE_LEFT = 15;
      const PAGE_TOP = 15;
      const PAGE_WIDTH = 565.28;
      const PAGE_HEIGHT = 811.89;
      const PAGE_RIGHT = PAGE_LEFT + PAGE_WIDTH;
      const PAGE_BOTTOM = PAGE_TOP + PAGE_HEIGHT;

      // Draw Main Document Outer Border
      doc.lineWidth(1.5).rect(PAGE_LEFT, PAGE_TOP, PAGE_WIDTH, PAGE_HEIGHT).stroke("#000000");

      let currentY = PAGE_TOP;

      // ------------------------------------------
      // 1. TOP HEADER: TITLE & COPY TICK MARKS
      // ------------------------------------------
      const HEADER_HEIGHT = 28;
      doc.rect(PAGE_LEFT, currentY, PAGE_WIDTH, HEADER_HEIGHT).stroke("#000000");

      // Title
      doc.font("Helvetica-Bold").fontSize(13).fillColor("#000000");
      doc.text(
        isDeliveryMemo ? "DELIVERY MEMO" : "TAX INVOICE",
        PAGE_LEFT,
        currentY + 7,
        { width: PAGE_WIDTH - 120, align: "center" }
      );

      // Copy Indicators (Original / Duplicate / Triplicate)
      const copyBoxX = PAGE_RIGHT - 110;
      doc.lineWidth(0.75).moveTo(copyBoxX - 5, currentY).lineTo(copyBoxX - 5, currentY + HEADER_HEIGHT).stroke();

      const copies = ["Original", "Duplicate", "Triplicate"];
      let copyY = currentY + 3;
      doc.fontSize(6.5).font("Helvetica-Bold");

      copies.forEach((c) => {
        const isChecked = copyType.toLowerCase() === c.toLowerCase();
        // Checkbox square
        doc.rect(copyBoxX, copyY, 6, 6).stroke("#000000");
        if (isChecked) {
          doc.rect(copyBoxX + 1, copyY + 1, 4, 4).fill("#000000");
        }
        doc.fillColor("#000000").text(c, copyBoxX + 10, copyY);
        copyY += 8;
      });

      currentY += HEADER_HEIGHT;

      // ------------------------------------------
      // 2. SELLER BANNER
      // ------------------------------------------
      const BANNER_HEIGHT = 56;
      doc.rect(PAGE_LEFT, currentY, PAGE_WIDTH, BANNER_HEIGHT).stroke("#000000");

      // Draw Logo if available (Left aligned, vertically centered in upper section)
      if (logoBuffer) {
        try {
          doc.image(logoBuffer, PAGE_LEFT + 8, currentY + 3, {
            fit: [75, 34],
            align: "center",
            valign: "center",
          });
        } catch (imgErr) {
          console.warn("PDFKit failed to draw logo:", imgErr.message);
        }
      }

      // Symmetrically bounded center text box so text NEVER collides with left logo
      const sellerTextLeft = logoBuffer ? PAGE_LEFT + 85 : PAGE_LEFT + 10;
      const sellerTextWidth = logoBuffer ? PAGE_WIDTH - 170 : PAGE_WIDTH - 20;

      doc.font("Helvetica-Bold").fontSize(10.5).fillColor("#000000");
      doc.text(seller.companyName, sellerTextLeft, currentY + 4, {
        width: sellerTextWidth,
        align: "center",
      });

      doc.font("Helvetica").fontSize(7).fillColor("#333333");
      doc.text(seller.worksAddress, sellerTextLeft, currentY + 16.5, {
        width: sellerTextWidth,
        align: "center",
      });
      if (seller.registeredAddress) {
        doc.text(seller.registeredAddress, sellerTextLeft, currentY + 26, {
          width: sellerTextWidth,
          align: "center",
        });
      }

      // Horizontal dashed line
      doc
        .lineWidth(0.5)
        .dash(2, { space: 2 })
        .moveTo(PAGE_LEFT + 10, currentY + 38)
        .lineTo(PAGE_RIGHT - 10, currentY + 38)
        .stroke();
      doc.undash();

      doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#000000");
      doc.text(`GSTIN : ${seller.gstin}`, PAGE_LEFT + 15, currentY + 42);
      doc.text(
        `Contact No - ${seller.phone}`,
        PAGE_LEFT,
        currentY + 42,
        { width: PAGE_WIDTH - 15, align: "right" }
      );

      currentY += BANNER_HEIGHT;

      // ------------------------------------------
      // 3. INVOICE META & BUYER / TRANSPORT (TWO COLUMNS)
      // ------------------------------------------
      const META_HEIGHT = 100;
      doc.rect(PAGE_LEFT, currentY, PAGE_WIDTH, META_HEIGHT).stroke("#000000");

      const MID_X = PAGE_LEFT + PAGE_WIDTH / 2;
      doc.moveTo(MID_X, currentY).lineTo(MID_X, currentY + META_HEIGHT).stroke();

      // Horizontal sub-divider in meta section
      doc.moveTo(PAGE_LEFT, currentY + 36).lineTo(PAGE_RIGHT, currentY + 36).stroke();

      // TOP-LEFT: Invoice No & Date
      doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#000000");
      doc.text("Invoice No. :", PAGE_LEFT + 6, currentY + 4);
      doc.font("Helvetica").text(meta.invoiceNo, PAGE_LEFT + 62, currentY + 4);

      doc.font("Helvetica-Bold").text("Invoice Date :", PAGE_LEFT + 6, currentY + 15);
      doc.font("Helvetica").text(meta.invoiceDate, PAGE_LEFT + 62, currentY + 15);

      doc.font("Helvetica-Bold").text("Reverse Charge :", PAGE_LEFT + 6, currentY + 26);
      doc.font("Helvetica").text(meta.reverseCharge, PAGE_LEFT + 74, currentY + 26);

      // TOP-RIGHT: Transport Details
      doc.font("Helvetica-Bold").text("Transport Name :", MID_X + 6, currentY + 4);
      doc.font("Helvetica").text(meta.transportName, MID_X + 78, currentY + 4, { width: 195, lineBreak: false });

      doc.font("Helvetica-Bold").text("Transport Mode :", MID_X + 6, currentY + 15);
      doc.font("Helvetica").text(meta.transportMode, MID_X + 78, currentY + 15);

      doc.font("Helvetica-Bold").text("Vehicle No. :", MID_X + 6, currentY + 26);
      doc.font("Helvetica").text(meta.vehicleNo, MID_X + 78, currentY + 26);

      // BOTTOM-LEFT: BILL TO PARTY
      doc.font("Helvetica-Bold").fontSize(7.5).text("BILL TO PARTY", PAGE_LEFT + 6, currentY + 40);
      doc.font("Helvetica-Bold").fontSize(7).text(`Name :`, PAGE_LEFT + 6, currentY + 50);
      doc.font("Helvetica").text(buyer.name, PAGE_LEFT + 42, currentY + 50, { width: MID_X - PAGE_LEFT - 48, lineBreak: false });

      doc.font("Helvetica-Bold").text(`Address :`, PAGE_LEFT + 6, currentY + 60);
      doc.font("Helvetica").text(`${buyer.address}, ${buyer.city} - ${buyer.pincode}`, PAGE_LEFT + 42, currentY + 60, { width: MID_X - PAGE_LEFT - 48, height: 18, ellipsis: true });

      doc.font("Helvetica-Bold").text(`Mob. No. :`, PAGE_LEFT + 6, currentY + 76);
      doc.font("Helvetica").text(buyer.phone, PAGE_LEFT + 46, currentY + 76);

      doc.font("Helvetica-Bold").text(`State :`, PAGE_LEFT + 150, currentY + 76);
      doc.font("Helvetica").text(`${buyer.state} (${buyer.stateCode})`, PAGE_LEFT + 180, currentY + 76);

      doc.font("Helvetica-Bold").text(`GSTIN :`, PAGE_LEFT + 6, currentY + 87);
      doc.font("Helvetica").text(buyer.gstin, PAGE_LEFT + 42, currentY + 87);

      // BOTTOM-RIGHT: SHIP TO PARTY
      doc.font("Helvetica-Bold").fontSize(7.5).text("SHIP TO PARTY (Consignee)", MID_X + 6, currentY + 40);
      doc.font("Helvetica-Bold").fontSize(7).text(`Name :`, MID_X + 6, currentY + 50);
      doc.font("Helvetica").text(buyer.name, MID_X + 42, currentY + 50, { width: PAGE_RIGHT - MID_X - 48, lineBreak: false });

      doc.font("Helvetica-Bold").text(`Address :`, MID_X + 6, currentY + 60);
      doc.font("Helvetica").text(`${buyer.address}, ${buyer.city} - ${buyer.pincode}`, MID_X + 42, currentY + 60, { width: PAGE_RIGHT - MID_X - 48, height: 18, ellipsis: true });

      doc.font("Helvetica-Bold").text(`Mob. No. :`, MID_X + 6, currentY + 76);
      doc.font("Helvetica").text(buyer.phone, MID_X + 46, currentY + 76);

      doc.font("Helvetica-Bold").text(`State :`, MID_X + 150, currentY + 76);
      doc.font("Helvetica").text(`${buyer.state}`, MID_X + 180, currentY + 76);

      doc.font("Helvetica-Bold").text(`GSTIN :`, MID_X + 6, currentY + 87);
      doc.font("Helvetica").text(buyer.gstin, MID_X + 42, currentY + 87);

      currentY += META_HEIGHT;

      // ------------------------------------------
      // 4. PRODUCTS LINE ITEMS TABLE
      // ------------------------------------------
      // Column Widths
      const colSr = 26;
      const colDesc = 240;
      const colHsn = 54;
      const colBox = 36;
      const colQty = 36;
      const colRate = 78;
      const colVal = PAGE_WIDTH - (colSr + colDesc + colHsn + colBox + colQty + colRate); // 95.28

      const xSr = PAGE_LEFT;
      const xDesc = xSr + colSr;
      const xHsn = xDesc + colDesc;
      const xBox = xHsn + colHsn;
      const xQty = xBox + colBox;
      const xRate = xQty + colQty;
      const xVal = xRate + colRate;

      // Table Header Row
      const TH_HEIGHT = 18;
      doc.rect(PAGE_LEFT, currentY, PAGE_WIDTH, TH_HEIGHT).stroke("#000000");

      doc.font("Helvetica-Bold").fontSize(6.5).fillColor("#000000");
      doc.text("SR.", xSr, currentY + 5, { width: colSr, align: "center" });
      doc.text("ITEM PRODUCT DESCRIPTION", xDesc + 4, currentY + 5, { width: colDesc - 8, align: "left" });
      doc.text("HSN/SAC", xHsn, currentY + 5, { width: colHsn, align: "center" });
      doc.text("BOX", xBox, currentY + 5, { width: colBox, align: "center" });
      doc.text("QTY.", xQty, currentY + 5, { width: colQty, align: "center" });
      doc.text("RATE", xRate, currentY + 5, { width: colRate - 4, align: "right" });
      doc.text("VALUE (INR)", xVal, currentY + 5, { width: colVal - 6, align: "right" });

      currentY += TH_HEIGHT;

      // Table Data Rows
      const ROW_HEIGHT = 17;
      const tableRowsYStart = currentY;

      formattedProducts.forEach((row) => {
        doc.lineWidth(0.5).rect(PAGE_LEFT, currentY, PAGE_WIDTH, ROW_HEIGHT).stroke("#000000");

        doc.font("Helvetica").fontSize(6.5).fillColor("#000000");
        doc.text(row.sr.toString(), xSr, currentY + 4, { width: colSr, align: "center" });

        if (!row.isEmpty) {
          doc.text(row.description, xDesc + 4, currentY + 4, { width: colDesc - 8, lineBreak: false });
          doc.text(row.hsn || "", xHsn, currentY + 4, { width: colHsn, align: "center" });
          doc.text(row.box?.toString() || "", xBox, currentY + 4, { width: colBox, align: "center" });
          doc.text(row.qty?.toString() || "", xQty, currentY + 4, { width: colQty, align: "center" });
          doc.text(row.rate ? row.rate.toFixed(2) : "", xRate, currentY + 4, { width: colRate - 4, align: "right" });
          doc.text(row.val ? row.val.toFixed(2) : "", xVal, currentY + 4, { width: colVal - 6, align: "right" });
        } else {
          doc.text("0.00", xVal, currentY + 4, { width: colVal - 6, align: "right" });
        }

        currentY += ROW_HEIGHT;
      });

      // Draw vertical column gridlines across all rows
      const tableHeight = currentY - tableRowsYStart;
      [xDesc, xHsn, xBox, xQty, xRate, xVal].forEach((colX) => {
        doc.lineWidth(0.5).moveTo(colX, tableRowsYStart - TH_HEIGHT).lineTo(colX, currentY).stroke();
      });

      // Table TOTAL Row
      const TOTAL_ROW_HEIGHT = 18;
      doc.lineWidth(1).rect(PAGE_LEFT, currentY, PAGE_WIDTH, TOTAL_ROW_HEIGHT).stroke("#000000");

      doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#000000");
      doc.text("TOTAL", xDesc, currentY + 5, { width: colDesc + colHsn, align: "center" });
      doc.text(totalBoxes.toString(), xBox, currentY + 5, { width: colBox, align: "center" });
      doc.text(totalQty.toString(), xQty, currentY + 5, { width: colQty, align: "center" });
      doc.text(totalAmountBeforeTax.toFixed(2), xVal, currentY + 5, { width: colVal - 6, align: "right" });

      // Vertical lines for TOTAL row
      [xBox, xQty, xRate, xVal].forEach((colX) => {
        doc.lineWidth(0.5).moveTo(colX, currentY).lineTo(colX, currentY + TOTAL_ROW_HEIGHT).stroke();
      });

      currentY += TOTAL_ROW_HEIGHT;

      // ------------------------------------------
      // 5. BOTTOM SPLIT: TERMS & BANK (LEFT) vs TAX SUMMARY (RIGHT)
      // ------------------------------------------
      const BOTTOM_HEIGHT = 135;
      const BOTTOM_SPLIT_X = PAGE_LEFT + 315;
      doc.lineWidth(1).rect(PAGE_LEFT, currentY, PAGE_WIDTH, BOTTOM_HEIGHT).stroke("#000000");
      doc.moveTo(BOTTOM_SPLIT_X, currentY).lineTo(BOTTOM_SPLIT_X, currentY + BOTTOM_HEIGHT).stroke();

      // LEFT: Terms & Conditions + Bank Details
      let termsY = currentY + 4;
      doc.font("Helvetica-Bold").fontSize(6.5).text("TERMS & CONDITIONS", PAGE_LEFT + 6, termsY);
      termsY += 9;

      doc.font("Helvetica").fontSize(5.5).fillColor("#222222");
      seller.terms.slice(0, 3).forEach((clause) => {
        doc.text(`* ${clause}`, PAGE_LEFT + 6, termsY, { width: BOTTOM_SPLIT_X - PAGE_LEFT - 12 });
        termsY += 7.5;
      });

      // Bank Details
      const bankY = currentY + 48;
      doc.lineWidth(0.5).moveTo(PAGE_LEFT, bankY).lineTo(BOTTOM_SPLIT_X, bankY).stroke();

      doc.font("Helvetica-Bold").fontSize(6.5).fillColor("#000000").text("BANK DETAILS", PAGE_LEFT + 6, bankY + 4);
      doc.font("Helvetica").fontSize(5.5).fillColor("#222222");
      doc.text(`Bank Name : ${seller.bankDetails.bankName}`, PAGE_LEFT + 6, bankY + 14);
      doc.font("Helvetica-Bold").text(`A/C. NO. :- ${seller.bankDetails.accountNumber}`, PAGE_LEFT + 6, bankY + 23);
      doc.font("Helvetica").text(`IFSC CODE :- ${seller.bankDetails.ifscCode}`, PAGE_LEFT + 6, bankY + 32);
      doc.text(`BRANCH :- ${seller.bankDetails.branch}`, PAGE_LEFT + 6, bankY + 41);
      doc.text(`PLACE :- ${seller.bankDetails.place}`, PAGE_LEFT + 6, bankY + 50);

      // RIGHT: Tax Computation Breakdown
      let taxCalcY = currentY + 3;
      const taxLabelW = 150;
      const taxValW = PAGE_RIGHT - BOTTOM_SPLIT_X - taxLabelW - 6;

      const drawTaxRow = (label, valStr, isBold = false) => {
        doc.font(isBold ? "Helvetica-Bold" : "Helvetica").fontSize(6.5).fillColor("#000000");
        doc.text(label, BOTTOM_SPLIT_X + 6, taxCalcY, { width: taxLabelW });
        doc.text(valStr, BOTTOM_SPLIT_X + taxLabelW, taxCalcY, { width: taxValW, align: "right" });
        taxCalcY += 10.5;
      };

      drawTaxRow("Total Amount Before Tax", totalAmountBeforeTax.toFixed(2));
      drawTaxRow("Add : CGST @ 9%", cgstAmount.toFixed(2));
      drawTaxRow("Add : SGST @ 9%", sgstAmount.toFixed(2));
      drawTaxRow("Add : IGST @ 18%", igstAmount.toFixed(2));
      if (deliveryCharge > 0) {
        drawTaxRow("Delivery Charge", deliveryCharge.toFixed(2));
      }
      drawTaxRow("Total Tax Amount :", totalTaxAmount.toFixed(2), true);

      // Emphasized Grand Total Box
      const grandTotalBoxY = taxCalcY + 2;
      doc.lineWidth(1).rect(BOTTOM_SPLIT_X, grandTotalBoxY, PAGE_RIGHT - BOTTOM_SPLIT_X, 22).stroke("#000000");
      doc.font("Helvetica-Bold").fontSize(8).fillColor("#000000");
      doc.text("Total Amount After Tax :", BOTTOM_SPLIT_X + 6, grandTotalBoxY + 6);
      doc.fontSize(9).text(
        `INR ${totalAmountAfterTax.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        BOTTOM_SPLIT_X + 130,
        grandTotalBoxY + 5,
        { width: PAGE_RIGHT - BOTTOM_SPLIT_X - 136, align: "right" }
      );

      doc.font("Helvetica").fontSize(6).text(
        "GST On Reverse Charge :  0.00",
        BOTTOM_SPLIT_X + 6,
        grandTotalBoxY + 27
      );

      currentY += BOTTOM_HEIGHT;

      // ------------------------------------------
      // 6. FOOTER: AMOUNT IN WORDS & SIGNATURES
      // ------------------------------------------
      const FOOTER_HEIGHT = PAGE_BOTTOM - currentY;
      doc.rect(PAGE_LEFT, currentY, PAGE_WIDTH, FOOTER_HEIGHT).stroke("#000000");

      // Amount in Words Bar
      const wordsBarH = 16;
      doc.rect(PAGE_LEFT, currentY, PAGE_WIDTH, wordsBarH).stroke("#000000");
      doc.font("Helvetica-Bold").fontSize(6.5).fillColor("#000000");
      doc.text(
        `Amount In Words :- ${numberToIndianWords(totalAmountAfterTax)}`,
        PAGE_LEFT + 6,
        currentY + 5,
        { width: PAGE_WIDTH - 12 }
      );

      currentY += wordsBarH;

      // Signatures Box (Two Halves)
      const sigHeight = PAGE_BOTTOM - currentY;
      const sigSplitX = PAGE_LEFT + 220;
      doc.moveTo(sigSplitX, currentY).lineTo(sigSplitX, PAGE_BOTTOM).stroke();

      // Left: Receiver's Signature & Stamp
      doc.font("Helvetica-Bold").fontSize(6.5).fillColor("#000000");
      doc.text("RECEIVER'S SIGNATURE & STAMP", PAGE_LEFT + 10, PAGE_BOTTOM - 14);

      // Right: Seller Declaration & Authorised Signatory
      doc.font("Helvetica").fontSize(6).fillColor("#333333");
      doc.text(seller.declaration, sigSplitX + 10, currentY + 4, {
        width: PAGE_RIGHT - sigSplitX - 20,
        align: "right",
      });

      doc.font("Helvetica-Bold").fontSize(7).fillColor("#000000");
      doc.text(`For, ${seller.companyName}`, sigSplitX + 10, currentY + 14, {
        width: PAGE_RIGHT - sigSplitX - 20,
        align: "right",
      });

      if (stampBuffer) {
        try {
          doc.image(stampBuffer, PAGE_RIGHT - 110, PAGE_BOTTOM - 48, {
            fit: [95, 30],
            align: "right",
          });
        } catch (stampErr) {
          console.warn("PDFKit failed to draw stamp:", stampErr.message);
        }
      }

      doc.font("Helvetica-Bold").fontSize(6.5);
      doc.text("AUTHORISED SIGNATORY", sigSplitX + 10, PAGE_BOTTOM - 14, {
        width: PAGE_RIGHT - sigSplitX - 20,
        align: "right",
      });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = {
  buildInvoicePdf,
};

