import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDateDDMMMYYYY,
  formatMonthYear,
  buildPaymentHistoryLedger,
  computePaymentHistoryStats,
  filterPaymentHistory,
  recordDownloadedReceiptEntry,
  removeDownloadedReceiptEntry,
  buildPaymentHistoryCsv,
  buildDownloadableReceiptHtml,
  resolveBillPaymentDateLabel,
  PAYMENT_HISTORY_PAGE_SIZE,
  paginatePaymentHistory,
} from "./payment-history-helpers.js";

const sampleBills = [
  {
    id: "BILL-2026-12",
    billingMonth: "December 2026",
    issuedDate: "01-12-2026",
    createdAtMs: 1796083200000,
    baseRent: 12000,
    electricity: { charge: 850, units: 100, ratePerUnit: 8.5, prevReading: 500, currentReading: 600 },
    water: { charge: 300, units: 1, ratePerUnit: 300 },
    pngGas: { charge: 450, units: 10, ratePerUnit: 45 },
    grandTotalBilled: 13600,
    totalAmountPaid: 5000,
    closingBalance: 8600,
    paymentMode: "UPI",
    status: "Partial",
    renterName: "Aarav Sharma",
    uniqueId: "RNT-1006",
    propertyName: "Kiraya Residency",
    flatName: "Flat 202",
  },
  {
    id: "BILL-2026-11",
    billingMonth: "November 2026",
    issuedDate: "01-11-2026",
    createdAtMs: 1793491200000,
    baseRent: 12000,
    electricity: { charge: 700, units: 80, ratePerUnit: 8.75 },
    water: { charge: 300 },
    pngGas: { charge: 400 },
    grandTotalBilled: 13400,
    totalAmountPaid: 13400,
    closingBalance: 0,
    paymentMode: "GPay",
    status: "Settled",
    renterName: "Aarav Sharma",
    uniqueId: "RNT-1006",
    propertyName: "Kiraya Residency",
    flatName: "Flat 202",
  },
];

const sampleUtrs = [
  {
    id: "UTR_1",
    utrNumber: "634018294710",
    amount: 5000,
    billingMonth: "December 2026",
    receiptId: "BILL-2026-12",
    paymentDate: "2026-12-05",
    paymentMode: "PhonePe",
    status: "Pending",
    proofUrl: "https://example.com/proof1.jpg",
  },
  {
    id: "UTR_2",
    utrNumber: "521018294799",
    amount: 13400,
    billingMonth: "November 2026",
    receiptId: "BILL-2026-11",
    paymentDate: "2026-11-04",
    paymentMode: "GPay",
    status: "Approved",
    proofUrl: "https://example.com/proof2.jpg",
  },
];

test("recordDownloadedReceiptEntry tracks new downloads and increments count on repeat", () => {
  let log = recordDownloadedReceiptEntry([], {
    bill: sampleBills[1],
    format: "HTML Receipt",
    nowMs: 1000,
    downloadedAtLabel: "14 Dec 2026, 09:00 AM",
  });
  assert.equal(log.length, 1);
  assert.equal(log[0].receiptId, "BILL-2026-11");
  assert.equal(log[0].downloadCount, 1);
  assert.equal(log[0].status, "Paid");

  log = recordDownloadedReceiptEntry(log, {
    bill: sampleBills[1],
    format: "Print / PDF",
    nowMs: 2000,
    downloadedAtLabel: "14 Dec 2026, 09:15 AM",
  });
  assert.equal(log.length, 1);
  assert.equal(log[0].downloadCount, 2);
  assert.equal(log[0].format, "Print / PDF");

  const removed = removeDownloadedReceiptEntry(log, "BILL-2026-11");
  assert.equal(removed.length, 0);
});

test("buildPaymentHistoryLedger, stats, and filtering combine bills and UTRs accurately", () => {
  const downloads = recordDownloadedReceiptEntry([], {
    bill: sampleBills[1],
    nowMs: 1000,
    downloadedAtLabel: "14 Dec 2026, 09:00 AM",
  });

  const ledger = buildPaymentHistoryLedger({
    bills: sampleBills,
    myUtrs: sampleUtrs,
    downloadedReceipts: downloads,
  });
  assert.equal(ledger.length, 4);
  const novBill = ledger.find((e) => e.id === "bill_BILL-2026-11");
  assert.equal(novBill.receiptDownloaded, true);
  assert.equal(novBill.downloadCount, 1);

  const stats = computePaymentHistoryStats({
    bills: sampleBills,
    myUtrs: sampleUtrs,
    downloadedReceipts: downloads,
  });
  assert.equal(stats.totalPaid, 18400);
  assert.equal(stats.outstandingBalance, 8600);
  assert.equal(stats.transactionCount, 4);
  assert.equal(stats.pendingUtrCount, 1);
  assert.equal(stats.downloadedReceiptsCount, 1);

  const pendingOnly = filterPaymentHistory(ledger, { status: "Pending" });
  assert.equal(pendingOnly.length, 1);
  assert.equal(pendingOnly[0].utrNumber, "634018294710");

  const searchUtr = filterPaymentHistory(ledger, { search: "521018294799" });
  assert.equal(searchUtr.length, 1);
  assert.equal(searchUtr[0].paymentMode, "GPay");
});

test("CSV export and standalone downloadable HTML receipt escape content safely", () => {
  const ledger = buildPaymentHistoryLedger({ bills: sampleBills, myUtrs: sampleUtrs });
  const csv = buildPaymentHistoryCsv(ledger);
  assert.ok(csv.startsWith("Date,Billing Month,Type,"));
  assert.ok(csv.includes("BILL-2026-12"));
  assert.ok(csv.includes("UTR 634018294710"));

  const html = buildDownloadableReceiptHtml({
    bill: { ...sampleBills[0], renterName: '<script>alert("x")</script>' },
    renterName: "Aarav",
    uniqueId: "RNT-1006",
    generatedAtLabel: "14 Dec 2026",
  });
  assert.ok(html.includes("KIRAYAHUB RENT RECEIPT"));
  assert.ok(!html.includes("<script>alert"));
  assert.ok(html.includes("&lt;script&gt;alert"));
});

test("formatDateDDMMMYYYY and buildPaymentHistoryLedger format dates as dd mmm yyyy", () => {
  assert.equal(formatDateDDMMMYYYY("01-12-2026"), "01 Dec 2026");
  assert.equal(formatDateDDMMMYYYY("2026-12-05"), "05 Dec 2026");
  assert.equal(formatDateDDMMMYYYY("2026-09-09"), "09 Sep 2026");
  assert.equal(formatDateDDMMMYYYY("December 2026"), "01 Dec 2026");
  assert.equal(formatDateDDMMMYYYY(1796083200000), "01 Dec 2026");
  assert.equal(formatDateDDMMMYYYY(""), "");

  const ledger = buildPaymentHistoryLedger({ bills: sampleBills, myUtrs: sampleUtrs });
  const decBill = ledger.find((e) => e.id === "bill_BILL-2026-12");
  const decUtr = ledger.find((e) => e.id === "utr_UTR_1");
  const novBill = ledger.find((e) => e.id === "bill_BILL-2026-11");
  assert.equal(decBill.displayDate, "01 Dec 2026");
  assert.equal(decUtr.displayDate, "05 Dec 2026");
  assert.equal(novBill.displayDate, "01 Nov 2026");
});

test("formatMonthYear and buildPaymentHistoryLedger expose receiptMonthYear", () => {
  assert.equal(formatMonthYear("December 2026"), "December 2026");
  assert.equal(formatMonthYear("Dec 2026"), "December 2026");
  assert.equal(formatMonthYear("2026-12"), "December 2026");
  assert.equal(formatMonthYear("01-12-2026"), "December 2026");
  assert.equal(formatMonthYear("2026-11-05"), "November 2026");
  assert.equal(formatMonthYear(1796083200000), "December 2026");
  assert.equal(formatMonthYear(""), "");

  const ledger = buildPaymentHistoryLedger({ bills: sampleBills, myUtrs: sampleUtrs });
  const decBill = ledger.find((e) => e.id === "bill_BILL-2026-12");
  const decUtr = ledger.find((e) => e.id === "utr_UTR_1");
  const novBill = ledger.find((e) => e.id === "bill_BILL-2026-11");
  assert.equal(decBill.receiptMonthYear, "December 2026");
  assert.equal(decUtr.receiptMonthYear, "December 2026");
  assert.equal(novBill.receiptMonthYear, "November 2026");
});

test("buildPaymentHistoryLedger derives payDateLabel from paymentDate, installments, and UTR date", () => {
  const ledger = buildPaymentHistoryLedger({
    bills: [
      { ...sampleBills[0], paymentDate: "2026-12-10" },
      { ...sampleBills[1], installments: [{ paymentDate: "2026-11-08", amount: 13400 }] },
      { id: "BILL-UNPAID", billingMonth: "2026-10-01", baseRent: 12000, status: "Due" },
    ],
    myUtrs: sampleUtrs,
  });
  assert.equal(ledger.find((e) => e.id === "bill_BILL-2026-12").payDateLabel, "10 Dec 2026");
  assert.equal(ledger.find((e) => e.id === "bill_BILL-2026-11").payDateLabel, "08 Nov 2026");
  assert.equal(ledger.find((e) => e.id === "bill_BILL-UNPAID").payDateLabel, "—");
  assert.equal(ledger.find((e) => e.id === "bill_BILL-UNPAID").receiptMonthYear, "October 2026");
  assert.equal(ledger.find((e) => e.id === "utr_UTR_1").payDateLabel, "05 Dec 2026");
});

test("resolveBillPaymentDateLabel resolves bill paymentDate, installment date, and linked UTR date in DD MMM YYYY", () => {
  assert.equal(
    resolveBillPaymentDateLabel({ id: "B1", paymentDate: "2026-12-05" }, sampleUtrs),
    "05 Dec 2026"
  );
  assert.equal(
    resolveBillPaymentDateLabel(
      { id: "B2", installments: [{ paymentDate: "2026-11-08", amount: 5000 }] },
      sampleUtrs
    ),
    "08 Nov 2026"
  );
  assert.equal(
    resolveBillPaymentDateLabel({ id: "BILL-2026-11" }, sampleUtrs),
    "04 Nov 2026"
  );
  assert.equal(resolveBillPaymentDateLabel({ id: "NO-DATE" }, sampleUtrs), "");
});

test("paginatePaymentHistory shows 12 items per page and enables pagination starting at 13", () => {
  assert.equal(PAYMENT_HISTORY_PAGE_SIZE, 12);

  const empty = paginatePaymentHistory([], 1);
  assert.equal(empty.items.length, 0);
  assert.equal(empty.currentPage, 1);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.startNumber, 0);
  assert.equal(empty.endNumber, 0);
  assert.equal(empty.showPagination, false);
  assert.equal(empty.hasPrev, false);
  assert.equal(empty.hasNext, false);

  const twelve = Array.from({ length: 12 }, (_, i) => ({ id: i + 1 }));
  const p12 = paginatePaymentHistory(twelve, 1);
  assert.equal(p12.items.length, 12);
  assert.equal(p12.totalPages, 1);
  assert.equal(p12.startNumber, 1);
  assert.equal(p12.endNumber, 12);
  assert.equal(p12.showPagination, false);
  assert.equal(p12.hasPrev, false);
  assert.equal(p12.hasNext, false);

  const thirteen = Array.from({ length: 13 }, (_, i) => ({ id: i + 1 }));
  const p13a = paginatePaymentHistory(thirteen, 1);
  assert.equal(p13a.items.length, 12);
  assert.equal(p13a.items[0].id, 1);
  assert.equal(p13a.items[11].id, 12);
  assert.equal(p13a.totalPages, 2);
  assert.equal(p13a.startNumber, 1);
  assert.equal(p13a.endNumber, 12);
  assert.equal(p13a.showPagination, true);
  assert.equal(p13a.hasPrev, false);
  assert.equal(p13a.hasNext, true);

  const p13b = paginatePaymentHistory(thirteen, 2);
  assert.equal(p13b.items.length, 1);
  assert.equal(p13b.items[0].id, 13);
  assert.equal(p13b.currentPage, 2);
  assert.equal(p13b.startNumber, 13);
  assert.equal(p13b.endNumber, 13);
  assert.equal(p13b.showPagination, true);
  assert.equal(p13b.hasPrev, true);
  assert.equal(p13b.hasNext, false);

  const clampedLow = paginatePaymentHistory(thirteen, 0);
  assert.equal(clampedLow.currentPage, 1);
  const clampedHigh = paginatePaymentHistory(thirteen, 99);
  assert.equal(clampedHigh.currentPage, 2);

  const twentyFive = Array.from({ length: 25 }, (_, i) => ({ id: i + 1 }));
  const p25 = paginatePaymentHistory(twentyFive, 3);
  assert.equal(p25.totalPages, 3);
  assert.equal(p25.items.length, 1);
  assert.equal(p25.items[0].id, 25);
});


