const axios = require("axios");
const PDFDocument = require("pdfkit");
const { formatIndianCurrency } = require("../utils/productPricingHelper");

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
    console.warn("Failed to fetch image for Statement PDFKit:", err.message);
  }
  return null;
}

/**
 * Builds a professional A4 Landscape Customer Ledger Statement PDF
 * matching the Admin Panel customer ledger table with running balances.
 *
 * @param {Object} statementData
 * @param {Object} statementData.companyConfig - Company branding and contact details
 * @param {Object} statementData.customer - Customer details (fullName, phone, address, etc.)
 * @param {Object} statementData.summary - Financial summary (totalOrderAmount, totalPaidAmount, totalOutstandingBalance)
 * @param {Array}  statementData.ledger - Array of ledger transaction objects
 * @param {Object} statementData.filters - Filter criteria (taxType, startDate, endDate)
 * @param {Stream|Response} streamOrRes - Node.js writable stream or Express res object
 */
function buildCustomerStatementPdf(statementData, streamOrRes) {
  return new Promise(async (resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        layout: "landscape",
        margins: { top: 25, bottom: 15, left: 25, right: 25 },
        autoFirstPage: true,
        bufferPages: true,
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
        customer = {},
        summary = {},
        ledger = [],
        filters = {},
      } = statementData;

      const logoBuffer = await getImageBuffer(companyConfig.logo || companyConfig.logoUrl);

      // Company info
      const companyName = companyConfig.companyName || "MAHARASHTRA AUTO SALES CORPORATION";
      const companyAddress = companyConfig.worksAddress || companyConfig.address || "KH 202, Ramkrishna Nagar, Wadi, Nagpur - 440023, Maharashtra";
      const companyPhone = companyConfig.phone || companyConfig.mobile || "+91 98765 43210";
      const companyGstin = companyConfig.gstin || "27AAAAA0000A1Z5";

      // Customer info
      const customerName = customer.fullName || customer.userId || "Valued Customer";
      const customerPhone = customer.phone || customer.alternateNumber || "N/A";
      const customerAddress = customer.address || customer.city || "N/A";

      // Filter info
      let filterTaxLabel = "All Transactions (Tax Invoice + Delivery Memo)";
      if (filters.taxType === "withoutTax") filterTaxLabel = "Delivery Memo Only (Without Tax)";
      if (filters.taxType === "withTax") filterTaxLabel = "Tax Invoice Only (With Tax)";

      const dateRangeText =
        filters.startDate || filters.endDate
          ? `Period: ${filters.startDate || "Beginning"} to ${filters.endDate || "Today"}`
          : "Period: Complete Account History";

      const primaryColor = "#B71B36"; // Brand maroon
      const textDark = "#1F2937";
      const textGray = "#4B5563";
      const borderGray = "#D1D5DB";
      const lightBg = "#F9FAFB";
      const zebraBg = "#F3F4F6";

      const pageWidth = 841.89;
      const marginLeft = 25;
      const marginRight = 841.89 - 25;
      const contentWidth = marginRight - marginLeft; // ~791.89 pt

      // Helper to draw header on every page
      const drawHeader = (isFirstPage = true) => {
        let currentY = 25;

        // Top Header Bar
        doc.rect(marginLeft, currentY, contentWidth, 50).fill(lightBg);
        doc.rect(marginLeft, currentY, contentWidth, 50).stroke(borderGray);

        if (logoBuffer && isFirstPage) {
          try {
            doc.image(logoBuffer, marginLeft + 10, currentY + 5, { fit: [80, 40] });
          } catch (e) {
            // ignore logo render failure
          }
        }

        const textStartX = logoBuffer && isFirstPage ? marginLeft + 100 : marginLeft + 15;
        doc
          .fillColor(primaryColor)
          .fontSize(14)
          .font("Helvetica-Bold")
          .text(companyName, textStartX, currentY + 8);

        doc
          .fillColor(textGray)
          .fontSize(8)
          .font("Helvetica")
          .text(`${companyAddress} | Ph: ${companyPhone} | GSTIN: ${companyGstin}`, textStartX, currentY + 28);

        // Statement Title on Right
        doc
          .fillColor(primaryColor)
          .fontSize(14)
          .font("Helvetica-Bold")
          .text("CUSTOMER LEDGER STATEMENT", marginLeft, currentY + 8, {
            align: "right",
            width: contentWidth - 15,
          });

        doc
          .fillColor(textGray)
          .fontSize(8)
          .font("Helvetica")
          .text(`${dateRangeText} | Generated: ${new Date().toLocaleDateString("en-GB")}`, marginLeft, currentY + 28, {
            align: "right",
            width: contentWidth - 15,
          });

        currentY += 58;

        if (isFirstPage) {
          // Customer & Summary Details Box
          const boxHeight = 52;
          doc.rect(marginLeft, currentY, contentWidth, boxHeight).fill("#FFFFFF").stroke(borderGray);

          // Left Box: Customer Details
          doc.fillColor(textDark).fontSize(9).font("Helvetica-Bold").text("CUSTOMER DETAILS", marginLeft + 12, currentY + 8);
          doc.font("Helvetica").fontSize(8.5).fillColor(textGray);
          doc.text(`Name: ${customerName}`, marginLeft + 12, currentY + 22);
          doc.text(`Phone: ${customerPhone}  |  Address: ${customerAddress.slice(0, 45)}`, marginLeft + 12, currentY + 36);

          // Middle Box: Statement Filter
          const midX = marginLeft + 350;
          doc.fillColor(textDark).fontSize(9).font("Helvetica-Bold").text("STATEMENT FILTER", midX, currentY + 8);
          doc.font("Helvetica").fontSize(8.5).fillColor(textGray);
          doc.text(`Type: ${filterTaxLabel}`, midX, currentY + 22);
          doc.text(`Total Entries: ${ledger.length} Transactions`, midX, currentY + 36);

          // Right Box: Financial Highlights
          const rightX = marginLeft + contentWidth - 210;
          doc.rect(rightX - 10, currentY + 4, 210, boxHeight - 8).fill(zebraBg).stroke("#E5E7EB");
          doc.fillColor(textDark).fontSize(8).font("Helvetica-Bold");
          doc.text("Total Orders:", rightX, currentY + 9);
          doc.text(`Rs. ${summary.formattedTotalOrderAmount || formatIndianCurrency(summary.totalOrderAmount || 0)}`, rightX + 80, currentY + 9, { align: "right", width: 110 });

          doc.text("Total Paid:", rightX, currentY + 21);
          doc.fillColor("#16A34A").text(`Rs. ${summary.formattedTotalPaidAmount || formatIndianCurrency(summary.totalPaidAmount || 0)}`, rightX + 80, currentY + 21, { align: "right", width: 110 });

          doc.fillColor(primaryColor).text("Balance Due:", rightX, currentY + 33);
          doc.text(`Rs. ${summary.formattedTotalOutstandingBalance || formatIndianCurrency(summary.totalOutstandingBalance || 0)}`, rightX + 80, currentY + 33, { align: "right", width: 110 });

          currentY += boxHeight + 10;
        }

        return currentY;
      };

      // Table Column Definitions
      const columns = [
        { label: "#", key: "srNo", width: 28, align: "center" },
        { label: "Date", key: "date", width: 68, align: "center" },
        { label: "Particulars / Description", key: "productName", width: 215, align: "left" },
        { label: "Ref / Invoice", key: "invoiceNo", width: 95, align: "center" },
        { label: "Mode", key: "paymentMode", width: 65, align: "center" },
        { label: "Debit (+)", key: "debit", width: 100, align: "right" },
        { label: "Credit (-)", key: "credit", width: 100, align: "right" },
        { label: "Balance (Rs.)", key: "balanceRemaining", width: 120, align: "right" },
      ];

      const drawTableHeader = (startY) => {
        const headerHeight = 22;
        doc.rect(marginLeft, startY, contentWidth, headerHeight).fill(primaryColor);

        let curX = marginLeft;
        doc.fillColor("#FFFFFF").fontSize(8.5).font("Helvetica-Bold");

        columns.forEach((col) => {
          doc.text(col.label, curX + 4, startY + 6, {
            width: col.width - 8,
            align: col.align,
          });
          curX += col.width;
        });

        return startY + headerHeight;
      };

      let tableTop = drawHeader(true);
      tableTop = drawTableHeader(tableTop);

      let rowY = tableTop;
      const rowHeight = 20;
      const pageBottomLimit = 535;

      let totalDebits = 0;
      let totalCredits = 0;

      if (!ledger || ledger.length === 0) {
        doc.rect(marginLeft, rowY, contentWidth, rowHeight).fill("#FFFFFF").stroke("#E5E7EB");
        doc
          .fillColor(textGray)
          .fontSize(8.5)
          .font("Helvetica-Oblique")
          .text("No transactions recorded for this account.", marginLeft, rowY + 6, {
            align: "center",
            width: contentWidth,
          });
        rowY += rowHeight;
      }

      ledger.forEach((item, index) => {
        // Page overflow check
        if (rowY + rowHeight > pageBottomLimit) {
          doc.addPage();
          let newTop = drawHeader(false);
          rowY = drawTableHeader(newTop);
        }

        const isCredit = item.entryType === "CREDIT" || item.type === "payment" || (item.paymentAmount > 0 && !item.orderTotalAmount);
        const isZebra = index % 2 === 1;

        if (isZebra) {
          doc.rect(marginLeft, rowY, contentWidth, rowHeight).fill(zebraBg);
        } else {
          doc.rect(marginLeft, rowY, contentWidth, rowHeight).fill("#FFFFFF");
        }
        doc.rect(marginLeft, rowY, contentWidth, rowHeight).stroke("#E5E7EB");

        const debitAmt = !isCredit ? Number(item.orderTotalAmount || item.totalAmount || 0) : 0;
        const creditAmt = isCredit ? Number(item.paymentAmount || item.totalAmount || 0) : 0;

        totalDebits += debitAmt;
        totalCredits += creditAmt;

        const debitStr = debitAmt > 0 ? `+ Rs. ${formatIndianCurrency(debitAmt)}` : "-";
        const creditStr = creditAmt > 0 ? `- Rs. ${formatIndianCurrency(creditAmt)}` : "-";
        const balanceStr = `Rs. ${formatIndianCurrency(item.balanceRemaining != null ? item.balanceRemaining : 0)}`;

        let curX = marginLeft;
        doc.fontSize(8).font("Helvetica");

        // Sr No
        doc.fillColor(textGray).text(String(item.srNo || index + 1), curX + 2, rowY + 5, { width: columns[0].width - 4, align: "center" });
        curX += columns[0].width;

        // Date
        doc.fillColor(textDark).text(item.date || "-", curX + 2, rowY + 5, { width: columns[1].width - 4, align: "center" });
        curX += columns[1].width;

        // Particulars
        const particulars = (item.productName || (isCredit ? `Payment (${item.paymentMode || "Online"})` : "Order Delivery")).slice(0, 38);
        doc.fillColor(textDark).font(isCredit ? "Helvetica-Bold" : "Helvetica").text(particulars, curX + 6, rowY + 5, { width: columns[2].width - 10, align: "left" });
        curX += columns[2].width;

        // Ref / Invoice
        const refNo = item.orderId && item.orderId !== "-" ? item.orderId : (item.invoiceNo || "-");
        doc.fillColor(textGray).font("Helvetica").text(refNo, curX + 2, rowY + 5, { width: columns[3].width - 4, align: "center" });
        curX += columns[3].width;

        // Mode
        doc.fillColor(textGray).text(item.paymentMode || "Cash", curX + 2, rowY + 5, { width: columns[4].width - 4, align: "center" });
        curX += columns[4].width;

        // Debit (+) in Orange
        doc.fillColor(debitAmt > 0 ? "#C2410C" : textGray).text(debitStr, curX + 2, rowY + 5, { width: columns[5].width - 6, align: "right" });
        curX += columns[5].width;

        // Credit (-) in Green
        doc.fillColor(creditAmt > 0 ? "#15803D" : textGray).text(creditStr, curX + 2, rowY + 5, { width: columns[6].width - 6, align: "right" });
        curX += columns[6].width;

        // Running Balance in Blue
        doc.fillColor("#1E40AF").font("Helvetica-Bold").text(balanceStr, curX + 2, rowY + 5, { width: columns[7].width - 6, align: "right" });

        rowY += rowHeight;
      });

      // Total Summary Footer Row
      if (rowY + 24 > pageBottomLimit) {
        doc.addPage();
        let newTop = drawHeader(false);
        rowY = drawTableHeader(newTop);
      }

      doc.rect(marginLeft, rowY, contentWidth, 24).fill("#E5E7EB").stroke(borderGray);
      doc.fillColor(textDark).font("Helvetica-Bold").fontSize(9);

      const labelWidth = columns[0].width + columns[1].width + columns[2].width + columns[3].width + columns[4].width;
      doc.text("TOTALS / CLOSING BALANCE", marginLeft + 10, rowY + 7, { width: labelWidth - 20, align: "right" });

      let curX = marginLeft + labelWidth;
      // Total Debits
      doc.fillColor("#C2410C").text(`Rs. ${formatIndianCurrency(totalDebits)}`, curX + 2, rowY + 7, { width: columns[5].width - 6, align: "right" });
      curX += columns[5].width;

      // Total Credits
      doc.fillColor("#15803D").text(`Rs. ${formatIndianCurrency(totalCredits)}`, curX + 2, rowY + 7, { width: columns[6].width - 6, align: "right" });
      curX += columns[6].width;

      // Closing Balance
      const finalBalance = summary.totalOutstandingBalance != null
        ? summary.totalOutstandingBalance
        : (ledger.length > 0 ? ledger[ledger.length - 1].balanceRemaining : 0);
      doc.fillColor(primaryColor).text(`Rs. ${formatIndianCurrency(finalBalance)}`, curX + 2, rowY + 7, { width: columns[7].width - 6, align: "right" });

      rowY += 32;

      // Legal disclaimer and stamp / signature note
      if (rowY + 30 <= pageBottomLimit) {
        doc.rect(marginLeft, rowY, contentWidth, 22).fill(lightBg).stroke("#E5E7EB");
        doc
          .fillColor(textGray)
          .fontSize(8)
          .font("Helvetica-Oblique")
          .text("This is an electronically generated statement from Maharashtra Auto Sales Corporation and does not require a physical signature.", marginLeft, rowY + 6, {
            align: "center",
            width: contentWidth,
          });
      }

      // Add Page Numbers to all pages safely without triggering auto-page-break
      const pageRange = doc.bufferedPageRange();
      for (let i = 0; i < pageRange.count; i++) {
        doc.switchToPage(i);
        doc
          .fillColor(textGray)
          .fontSize(7.5)
          .font("Helvetica")
          .text(
            `Page ${i + 1} of ${pageRange.count}  |  Customer: ${customerName} (${customerPhone})`,
            marginLeft,
            560,
            { align: "center", width: contentWidth, lineBreak: false }
          );
      }

      doc.end();
    } catch (err) {
      console.error("Error in buildCustomerStatementPdf:", err);
      reject(err);
    }
  });
}

module.exports = {
  buildCustomerStatementPdf,
};
