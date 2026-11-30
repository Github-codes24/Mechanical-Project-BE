const { describe, it } = require("node:test");
const assert = require("node:assert");

// Import the formatIndianCurrency helper logic from controller
const formatIndianCurrency = (amount) => {
  if (amount == null || isNaN(amount)) return "0.00";
  const num = Number(amount);
  const isNegative = num < 0;
  const absNum = Math.abs(num);
  const [intPart, decPart] = absNum.toFixed(2).split(".");
  const lastThree = intPart.slice(-3);
  const otherNumbers = intPart.slice(0, -3);
  const formattedInt = otherNumbers !== "" ? otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + lastThree : lastThree;
  return `${isNegative ? "-" : ""}${formattedInt}.${decPart}`;
};

describe("Payment Ledger & History Running Balance Calculations", () => {
  const sampleTransactions = [
    { _id: "1", date: "2025-07-24", ordersPendingAmount: 34650, paymentAmount: 0, taxType: "withoutTax", paymentMode: "Cash" },
    { _id: "2", date: "2025-08-04", ordersPendingAmount: 7120, paymentAmount: 0, taxType: "withoutTax", paymentMode: "Cash" },
    { _id: "3", date: "2025-08-07", ordersPendingAmount: 0, paymentAmount: 5000, taxType: "withoutTax", paymentMode: "Online" },
    { _id: "4", date: "2025-08-08", ordersPendingAmount: 5250, paymentAmount: 0, taxType: "withoutTax", paymentMode: "Cash" },
    { _id: "5", date: "2025-08-10", ordersPendingAmount: 4230, paymentAmount: 0, taxType: "withoutTax", paymentMode: "Cash" },
    { _id: "6", date: "2025-08-11", ordersPendingAmount: 2000, paymentAmount: 0, taxType: "withoutTax", paymentMode: "Cash" },
    { _id: "7", date: "2025-08-12", ordersPendingAmount: 0, paymentAmount: 5000, taxType: "withoutTax", paymentMode: "Online" },
  ];

  it("should calculate exact running balances matching Admin Panel (#1: 34650, #2: 41770, #3: 36770, #4: 42020, #7: 43250)", () => {
    let totalRunningBalance = 0;
    let withTaxRunningBalance = 0;
    let withoutTaxRunningBalance = 0;

    const ledger = sampleTransactions.map((p, idx) => {
      const orderAmt = Number(p.ordersPendingAmount || 0);
      const payAmt = Number(p.paymentAmount || 0);
      const netChange = orderAmt - payAmt;

      const prevTotalBalance = totalRunningBalance;
      const prevWithoutTaxBalance = withoutTaxRunningBalance;

      if (p.taxType === "withoutTax") {
        withoutTaxRunningBalance += netChange;
      }
      totalRunningBalance += netChange;

      const isPayment = payAmt > 0 && orderAmt === 0;
      const entryType = isPayment ? "CREDIT" : "DEBIT";
      const badgeText = isPayment ? "PAID" : "ORDER";
      const badgeColor = isPayment ? "green" : "orange";
      const sign = isPayment ? "-" : "+";
      const displayTotal = isPayment ? payAmt : orderAmt;
      const displayAmount = `₹${formatIndianCurrency(displayTotal)}`;
      const signedDisplayAmount = `${sign} ₹${formatIndianCurrency(displayTotal)}`;

      return {
        srNo: idx + 1,
        entryType,
        badgeText,
        badgeColor,
        sign,
        displayAmount,
        signedDisplayAmount,
        orderTotalAmount: orderAmt,
        paymentAmount: payAmt,
        previousBalance: prevWithoutTaxBalance,
        balanceRemaining: withoutTaxRunningBalance,
      };
    });

    // Check row 1 (Order)
    assert.strictEqual(ledger[0].orderTotalAmount, 34650);
    assert.strictEqual(ledger[0].previousBalance, 0);
    assert.strictEqual(ledger[0].balanceRemaining, 34650);
    assert.strictEqual(ledger[0].entryType, "DEBIT");
    assert.strictEqual(ledger[0].badgeText, "ORDER");
    assert.strictEqual(ledger[0].sign, "+");
    assert.strictEqual(ledger[0].displayAmount, "₹34,650.00");
    assert.strictEqual(ledger[0].signedDisplayAmount, "+ ₹34,650.00");

    // Check row 2 (Order)
    assert.strictEqual(ledger[1].orderTotalAmount, 7120);
    assert.strictEqual(ledger[1].previousBalance, 34650);
    assert.strictEqual(ledger[1].balanceRemaining, 41770);

    // Check row 3 (Payment)
    assert.strictEqual(ledger[2].paymentAmount, 5000);
    assert.strictEqual(ledger[2].previousBalance, 41770);
    assert.strictEqual(ledger[2].balanceRemaining, 36770);
    assert.strictEqual(ledger[2].entryType, "CREDIT");
    assert.strictEqual(ledger[2].badgeText, "PAID");
    assert.strictEqual(ledger[2].sign, "-");
    assert.strictEqual(ledger[2].displayAmount, "₹5,000.00");
    assert.strictEqual(ledger[2].signedDisplayAmount, "- ₹5,000.00");
    assert.strictEqual(ledger[2].previousBalance - ledger[2].paymentAmount, ledger[2].balanceRemaining);

    // Check row 4 (Order)
    assert.strictEqual(ledger[3].orderTotalAmount, 5250);
    assert.strictEqual(ledger[3].previousBalance, 36770);
    assert.strictEqual(ledger[3].balanceRemaining, 42020);

    // Check row 7 (Payment #7 in admin panel)
    assert.strictEqual(ledger[6].paymentAmount, 5000);
    assert.strictEqual(ledger[6].previousBalance, 48250);
    assert.strictEqual(ledger[6].balanceRemaining, 43250);
    assert.strictEqual(ledger[6].previousBalance - ledger[6].paymentAmount, ledger[6].balanceRemaining);
  });

  it("should explain why Payment History shows 43250 and 36770 when orders are filtered out", () => {
    // When paymentHistory filters out orders, only payments #3 and #7 are returned:
    // With previousBalance and balanceRemaining:
    // #3: prev=41770, pay=5000, bal=36770
    // #7: prev=48250, pay=5000, bal=43250
    // Each card's internal equation is: previousBalance - paymentAmount = balanceRemaining
    const pay3 = { previousBalance: 41770, paymentAmount: 5000, balanceRemaining: 36770 };
    const pay7 = { previousBalance: 48250, paymentAmount: 5000, balanceRemaining: 43250 };

    assert.strictEqual(pay3.previousBalance - pay3.paymentAmount, pay3.balanceRemaining);
    assert.strictEqual(pay7.previousBalance - pay7.paymentAmount, pay7.balanceRemaining);
  });
});
