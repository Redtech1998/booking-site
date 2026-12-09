export const RSE_COMPANY_INFO = {
  legalName: "Red Smile Entertainments",
  address: "Near Sargansan Cross Road, SG Highway, Gandhinagar, Gujarat, 382022",
  gstin: "24CKOPR2474R1Z6",
  mobile: "9313553726",
  pan: "CKOPR2474R",
  email: "redofficegnr@gmail.com",
  instagram: "https://www.instagram.com/rse.2025",
  placeOfSupply: "Gujarat",
};

export const RSE_BANK_DEFAULTS = {
  accountName: "Keyur Rao",
  accountNumber: "359301010035517",
  ifsc: "UBIN0535931",
  bankName: "Union Bank of India, GANDHINAGAR (GUJARAT)",
  upiId: "7572889251@upi",
};

export function getCurrentFinancialYearCode(date = new Date()): string {
  const yr = date.getFullYear();
  const fyStart = date.getMonth() >= 3 ? yr : yr - 1;
  return `${String(fyStart).slice(-2)}-${String(fyStart + 1).slice(-2)}`;
}

export function formatInvoiceDateDDMMYYYY(isoDate?: string): string {
  if (!isoDate) return "";
  const clean = isoDate.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function numberToIndianWords(num: number): string {
  const n = Math.round(Math.max(0, num || 0));
  if (n === 0) return "Zero Rupees";

  const ones = [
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
  const tens = [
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

  const twoDigits = (x: number) =>
    x < 20
      ? ones[x]
      : `${tens[Math.floor(x / 10)]}${x % 10 ? " " + ones[x % 10] : ""}`.trim();

  const threeDigits = (x: number) => {
    const h = Math.floor(x / 100);
    const rem = x % 100;
    const head = h > 0 ? `${ones[h]} Hundred` : "";
    const tail = rem > 0 ? twoDigits(rem) : "";
    return [head, tail].filter(Boolean).join(" ");
  };

  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;

  if (crore > 0) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest > 0) parts.push(threeDigits(rest));

  return `${parts.join(" ")} Rupees`.trim();
}
