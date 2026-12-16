import test from "node:test";
import assert from "node:assert/strict";
import {
  computeReceiptSummary,
  computeAdditionalChargeSummary,
  computeDueAndOverpaidSummary,
  formatReceiptDateDDMMYYYY,
  formatUtilitySubline,
} from "./receipt-helpers.js";

test("computes receipt summary matching reference statement with carry-forward", () => {
  const bill = {
    id: "76456178",
    propertyName: "Patna",
    flatName: "G-01-BHK",
    renterName: "Rimpu Shekh",
    billingMonth: "November 2026",
    billingDate: "2026-12-11",
    baseRent: 3100,
    electricity: { prevReading: 3006, currentReading: 3014, units: 8, ratePerUnit: 8, charge: 64 },
    pngGas: { prevReading: 0, currentReading: 0, units: 0, ratePerUnit: 0, charge: 0 },
    water: { prevReading: 0, currentReading: 0, units: 0, ratePerUnit: 0, charge: 0 },
    additionalCharge: 0,
    previousBalance: 220,
    grandTotalBilled: 3384,
    totalAmountPaid: 0,
    closingBalance: 3384,
  };

  const s = computeReceiptSummary(bill);
  assert.equal(s.issuedDate, "11-12-2026");
  assert.equal(s.unitLabel, "Patna - G-01-BHK");
  assert.equal(s.settled, false);
  assert.equal(s.paymentMode, "—");
  assert.equal(s.payableAmount, 3384);
  assert.equal(s.carryForward, 220);
  assert.equal(s.elecSubline, "3006 → 3014 · 8 U × ₹8");
  assert.equal(s.pngSubline, "0 Units × ₹0");
  assert.equal(s.waterSubline, "0 Units × ₹0");
  assert.equal(s.breakdownText, "₹3,164 Current + ₹220 Carried Forward");
});

test("derives carry-forward when omitted explicitly but present in grandTotalBilled", () => {
  const bill = {
    baseRent: 3100,
    electricity: { units: 8, ratePerUnit: 8, charge: 64 },
    grandTotalBilled: 3384,
    closingBalance: 3384,
  };
  const s = computeReceiptSummary(bill);
  assert.equal(s.carryForward, 220);
  assert.equal(s.breakdownText, "₹3,164 Current + ₹220 Carried Forward");
});

test("handles settled bills accurately", () => {
  const bill = {
    baseRent: 3100,
    grandTotalBilled: 3100,
    totalAmountPaid: 3100,
    closingBalance: 0,
    paymentMode: "UPI",
  };
  const s = computeReceiptSummary(bill);
  assert.equal(s.settled, true);
  assert.equal(s.payableAmount, 0);
  assert.equal(s.paymentMode, "UPI");
  assert.equal(s.breakdownText, "₹3,100 Total · ₹3,100 Paid");
});

test("formats dates and utility sublines consistently", () => {
  assert.equal(formatReceiptDateDDMMYYYY({ billingDate: "11-12-2026" }), "11-12-2026");
  assert.equal(formatReceiptDateDDMMYYYY({ billingDate: "2026-12-11T10:00:00Z" }), "11-12-2026");
  assert.equal(
    formatUtilitySubline({ prevReading: 100, currentReading: 112, units: 12, ratePerUnit: 9, additionalCharge: 20 }),
    "100 → 112 · 12 U × ₹9 + ₹20"
  );
});

test("computeAdditionalChargeSummary handles zero, late fee, and custom note", () => {
  const empty = computeAdditionalChargeSummary({ baseRent: 3100 });
  assert.equal(empty.amount, 0);
  assert.equal(empty.displayAmount, "₹0");
  assert.equal(empty.tone, "neutral");

  const late = computeAdditionalChargeSummary({ lateFee: 150, lateFeeNote: "Late fee after 10th" });
  assert.equal(late.amount, 150);
  assert.equal(late.displayAmount, "+₹150");
  assert.equal(late.subtext, "Late fee after 10th");
  assert.equal(late.tone, "charge");
});

test("computeDueAndOverpaidSummary handles prior due, prior overpaid, current overpaid, and settled", () => {
  const withDue = computeDueAndOverpaidSummary({
    baseRent: 3100,
    previousBalance: 220,
    grandTotalBilled: 3320,
    closingBalance: 3320,
  });
  assert.equal(withDue.kind, "due");
  assert.equal(withDue.dueAmount, 220);
  assert.equal(withDue.displayAmount, "+₹220");
  assert.equal(withDue.tone, "due");

  const priorOverpaid = computeDueAndOverpaidSummary({
    baseRent: 3100,
    grandTotalBilled: 2800,
    closingBalance: 2800,
  });
  assert.equal(priorOverpaid.kind, "overpaid");
  assert.equal(priorOverpaid.overpaidAmount, 300);
  assert.equal(priorOverpaid.displayAmount, "-₹300");
  assert.equal(priorOverpaid.tone, "overpaid");

  const currentOverpaid = computeDueAndOverpaidSummary({
    baseRent: 3100,
    grandTotalBilled: 3100,
    totalAmountPaid: 3500,
    closingBalance: 0,
  });
  assert.equal(currentOverpaid.kind, "overpaid");
  assert.equal(currentOverpaid.overpaidAmount, 400);
  assert.equal(currentOverpaid.displayAmount, "-₹400");
  assert.equal(currentOverpaid.subtext, "Overpaid · Credited to next month");

  const settled = computeDueAndOverpaidSummary({
    baseRent: 3100,
    grandTotalBilled: 3100,
    totalAmountPaid: 3100,
    closingBalance: 0,
  });
  assert.equal(settled.kind, "neutral");
  assert.equal(settled.displayAmount, "₹0");
});
