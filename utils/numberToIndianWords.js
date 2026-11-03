/**
 * Converts a numeric amount to Indian Currency Words format (Lakhs, Crores)
 * e.g. 36580 -> "INR Thirty Six Thousand Five Hundred Eighty Only"
 */

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function convertLessThanOneThousand(n) {
  let str = "";

  if (n >= 100) {
    str += ONES[Math.floor(n / 100)] + " Hundred ";
    n %= 100;
  }

  if (n >= 20) {
    str += TENS[Math.floor(n / 10)] + " ";
    n %= 10;
  }

  if (n > 0) {
    str += ONES[n] + " ";
  }

  return str.trim();
}

function numberToIndianWords(amount) {
  const num = Number(amount);
  if (isNaN(num) || num === null || num === undefined) {
    return "INR Zero Only";
  }

  if (num === 0) {
    return "INR Zero Only";
  }

  const isNegative = num < 0;
  const absNum = Math.abs(num);

  const rupees = Math.floor(absNum);
  const paise = Math.round((absNum - rupees) * 100);

  let words = "";

  const crore = Math.floor(rupees / 10000000);
  let remainder = rupees % 10000000;

  const lakh = Math.floor(remainder / 100000);
  remainder = remainder % 100000;

  const thousand = Math.floor(remainder / 1000);
  remainder = remainder % 1000;

  if (crore > 0) {
    words += convertLessThanOneThousand(crore) + " Crore ";
  }

  if (lakh > 0) {
    words += convertLessThanOneThousand(lakh) + " Lakh ";
  }

  if (thousand > 0) {
    words += convertLessThanOneThousand(thousand) + " Thousand ";
  }

  if (remainder > 0) {
    words += convertLessThanOneThousand(remainder) + " ";
  }

  words = words.trim();

  let result = "INR " + words;

  if (paise > 0) {
    result += " and " + convertLessThanOneThousand(paise) + " Paise";
  }

  result += " Only";

  return isNegative ? "Minus " + result : result;
}

module.exports = { numberToIndianWords };

