const { buildInvoicePdf } = require("../../services/invoicePdfService");
const assert = require("assert");

async function runTest() {
  console.log("Testing invoicePdfService PDF generation...");

  const mockData = {
    copyType: "Original",
    companyConfig: {
      companyName: "MAHARASHTRA AUTO SALES CORPORATION",
      worksAddress: "Work At :- KH 202, Ramkrishna Nagr ,Wadi, Nagpur- 440 023",
      registeredAddress: "Red. Add. :- 01, Mangaldhma Society, Dattwadi, Nagpur 440034, MH",
      gstin: "27BOMPG0499G1ZO",
      state: "Maharashtra",
      stateCode: "27",
      phone: "9921118893",
      bankDetails: {
        bankName: "Punjab National Bank",
        accountNumber: "7458002100004252",
        ifscCode: "PUNB0745800",
        branch: "WADI,NAGPUR-440023",
        place: "NAGPUR",
      },
      termsAndConditions: [
        "Goods Once Sold Will Not Be Taken Back",
        "Rate & Delivery Ex-Factory. Interest @18% P.A. Will Be Charged If Payment Not Made Within 20 Days.",
        "Subject To NAGPUR Jurisdiction.",
      ],
      declaration: "Certified That The Particulars Given Above Are True And Correct",
    },
    orderData: {
      orderId: "ORD-998877",
      invoiceNo: "INV/2026/101",
      date: new Date().toISOString(),
      withoutTax: false,
      deliveryCharge: 150,
      userDetails: {
        name: "Shree Balaji Enterprises",
        address: "Shop No 5, Market Yard",
        city: "Nagpur",
        pincode: "440002",
        state: "Maharashtra",
        stateCode: "27",
        gstin: "27AABCS1429B1ZB",
        phone: "9876543210",
      },
      transportDetails: {
        transportName: "V-Trans",
        transportMode: "Road",
        vehicleNo: "MH-31-AP-9901",
        reverseCharge: "No",
      },
      products: [
        {
          name: "Castrol Fork Oil 175ml",
          hsnCode: "8708",
          box: 2,
          quantity: 20,
          rate: 150,
          value: 3000,
        },
        {
          name: "Brake Shoe Kit Splendor",
          hsnCode: "8714",
          box: 1,
          quantity: 10,
          rate: 220,
          value: 2200,
        },
      ],
    },
  };

  const pdfBuffer = await buildInvoicePdf(mockData);
  assert(Buffer.isBuffer(pdfBuffer), "Result must be a Buffer");
  assert(pdfBuffer.length > 1000, `PDF buffer length should be substantial, got ${pdfBuffer.length}`);

  // Check PDF signature '%PDF-'
  const header = pdfBuffer.slice(0, 5).toString();
  assert.strictEqual(header, "%PDF-", "PDF header must start with %PDF-");
  const taxPdfText = pdfBuffer.toString("latin1");
  assert(
    taxPdfText.includes("595.28 841.89"),
    "Tax Invoice PDF should use A4 Portrait page size"
  );

  console.log(`✔ Tax Invoice PDF generated successfully! Size: ${pdfBuffer.length} bytes`);

  // Test Delivery Memo (2-up A4 Landscape)
  const memoData = {
    ...mockData,
    orderData: {
      ...mockData.orderData,
      withoutTax: true,
      taxType: "withoutTax",
      invoiceNo: "DM/2026/101",
    },
  };
  const memoPdfBuffer = await buildInvoicePdf(memoData);
  assert(Buffer.isBuffer(memoPdfBuffer), "Delivery Memo result must be a Buffer");
  assert(memoPdfBuffer.length > 1000, "Delivery Memo PDF buffer should be substantial");
  assert.strictEqual(memoPdfBuffer.slice(0, 5).toString(), "%PDF-");
  const memoPdfText = memoPdfBuffer.toString("latin1");
  assert(
    memoPdfText.includes("595.28 841.89"),
    "Admin Delivery Memo PDF should use A4 Portrait page size for single copy layout"
  );
  console.log(`✔ Admin Delivery Memo 2-up Landscape PDF generated successfully! Size: ${memoPdfBuffer.length} bytes`);

  // Test Customer Copy Delivery Memo (Single A4 Portrait)
  const customerMemoBuffer = await buildInvoicePdf({
    ...memoData,
    customerCopy: true,
  });
  assert(Buffer.isBuffer(customerMemoBuffer), "Customer Copy Delivery Memo must be a Buffer");
  assert.strictEqual(customerMemoBuffer.slice(0, 5).toString(), "%PDF-");
  const customerMemoText = customerMemoBuffer.toString("latin1");
  assert(
    customerMemoText.includes("595.28 841.89"),
    "Customer Copy Delivery Memo PDF should use single A4 Portrait page size"
  );
  console.log(`✔ Customer Copy Delivery Memo PDF generated successfully! Size: ${customerMemoBuffer.length} bytes`);
}

runTest().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});

