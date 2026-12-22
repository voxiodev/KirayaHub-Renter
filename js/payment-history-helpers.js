/* ======================================================================
 * PURE PAYMENT HISTORY & DOWNLOADED RECEIPTS HELPERS
 * - Unified rent transaction ledger (monthly bills + UTR submissions)
 * - Persistent downloaded receipt log helpers
 * - Live filtering, summary totals, CSV export & standalone HTML receipt
 * ==================================================================== */

import { computeReceiptSummary } from "./receipt-helpers.js";

const toNum = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const escHtml = (str) =>
  String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const formatINRPlain = (val) => {
  const n = toNum(val, 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n);
};

export function normalizeTransactionStatus(rawStatus, closingBalance = null, paidAmount = null) {
  const s = String(rawStatus ?? "").trim().toLowerCase();
  if (s === "approved" || s === "verified" || s === "settled" || s === "paid") return "Paid";
  if (s === "rejected" || s === "failed" || s === "declined") return "Rejected";
  if (s === "pending" || s === "under review" || s === "processing") return "Pending";
  if (closingBalance !== null && toNum(closingBalance, 0) <= 0) return "Paid";
  if (paidAmount !== null && toNum(paidAmount, 0) > 0 && toNum(closingBalance, 0) > 0) {
    return "Partial";
  }
  return "Due";
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL_MONTH_MAP = {
  january: 0, jan: 0,
  february: 1, feb: 1,
  march: 2, mar: 2,
  april: 3, apr: 3,
  may: 4,
  june: 5, jun: 5,
  july: 6, jul: 6,
  august: 7, aug: 7,
  september: 8, sep: 8, sept: 8,
  october: 9, oct: 9,
  november: 10, nov: 10,
  december: 11, dec: 11,
};

function formatPartsDDMMMYYYY(day, monthIdx, year) {
  const d = Number(day);
  const m = Number(monthIdx);
  const y = Number(year);
  if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(y)) return "";
  if (d < 1 || d > 31 || m < 0 || m > 11 || y < 1900 || y > 2999) return "";
  return `${String(d).padStart(2, "0")} ${SHORT_MONTHS[m]} ${y}`;
}

export function formatDateDDMMMYYYY(raw) {
  if (raw === null || raw === undefined || raw === "") return "";
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    const dt = new Date(raw);
    if (!Number.isNaN(dt.getTime())) {
      const iso = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(dt);
      const parts = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (parts) return formatPartsDDMMMYYYY(parts[3], Number(parts[2]) - 1, parts[1]);
    }
    return "";
  }

  const str = String(raw).trim();
  if (!str || str === "—") return "";
  if (/^\d{10,13}$/.test(str)) {
    const ms = str.length === 10 ? Number(str) * 1000 : Number(str);
    return formatDateDDMMMYYYY(ms);
  }

  const dmy = str.match(/^(\d{1,2})[-/\s](\d{1,2})[-/\s](\d{4})$/);
  if (dmy) {
    return formatPartsDDMMMYYYY(dmy[1], Number(dmy[2]) - 1, dmy[3]);
  }

  const ymdOnly = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymdOnly) {
    return formatPartsDDMMMYYYY(ymdOnly[3], Number(ymdOnly[2]) - 1, ymdOnly[1]);
  }

  const ymdTime = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T\s].*$/);
  if (ymdTime) {
    const parsed = Date.parse(str);
    if (Number.isFinite(parsed)) return formatDateDDMMMYYYY(parsed);
    return formatPartsDDMMMYYYY(ymdTime[3], Number(ymdTime[2]) - 1, ymdTime[1]);
  }

  const dMmmY = str.match(/^(\d{1,2})[\s-]+([A-Za-z]+)[\s,-]+(\d{4})$/);
  if (dMmmY) {
    const mIdx = FULL_MONTH_MAP[dMmmY[2].toLowerCase()];
    if (mIdx !== undefined) return formatPartsDDMMMYYYY(dMmmY[1], mIdx, dMmmY[3]);
  }

  const mmmDY = str.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (mmmDY) {
    const mIdx = FULL_MONTH_MAP[mmmDY[1].toLowerCase()];
    if (mIdx !== undefined) return formatPartsDDMMMYYYY(mmmDY[2], mIdx, mmmDY[3]);
  }

  const ym = str.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ym) {
    return formatPartsDDMMMYYYY(1, Number(ym[2]) - 1, ym[1]);
  }

  const monthYear = str.match(/^([A-Za-z]+)[\s-]+(\d{4})$/);
  if (monthYear) {
    const mIdx = FULL_MONTH_MAP[monthYear[1].toLowerCase()];
    if (mIdx !== undefined) return formatPartsDDMMMYYYY(1, mIdx, monthYear[2]);
  }

  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) return formatDateDDMMMYYYY(parsed);
  return "";
}

const FULL_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function formatMonthYear(raw) {
  if (raw === null || raw === undefined || raw === "") return "";
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    const dt = new Date(raw);
    if (!Number.isNaN(dt.getTime())) {
      const iso = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
      }).format(dt);
      const parts = iso.match(/^(\d{4})-(\d{2})$/);
      if (parts) {
        const mIdx = Number(parts[2]) - 1;
        if (mIdx >= 0 && mIdx <= 11) return `${FULL_MONTHS[mIdx]} ${parts[1]}`;
      }
    }
    return "";
  }

  const str = String(raw).trim();
  if (!str || str === "—") return "";
  if (/^\d{10,13}$/.test(str)) {
    const ms = str.length === 10 ? Number(str) * 1000 : Number(str);
    return formatMonthYear(ms);
  }

  const monthYear = str.match(/^([A-Za-z]+)[\s-]+(\d{4})$/);
  if (monthYear) {
    const mIdx = FULL_MONTH_MAP[monthYear[1].toLowerCase()];
    if (mIdx !== undefined) return `${FULL_MONTHS[mIdx]} ${monthYear[2]}`;
  }

  const ym = str.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ym) {
    const mIdx = Number(ym[2]) - 1;
    if (mIdx >= 0 && mIdx <= 11) return `${FULL_MONTHS[mIdx]} ${ym[1]}`;
  }

  const dmy = str.match(/^(\d{1,2})[-/\s](\d{1,2})[-/\s](\d{4})$/);
  if (dmy) {
    const mIdx = Number(dmy[2]) - 1;
    if (mIdx >= 0 && mIdx <= 11) return `${FULL_MONTHS[mIdx]} ${dmy[3]}`;
  }

  const ymdOnly = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymdOnly) {
    const mIdx = Number(ymdOnly[2]) - 1;
    if (mIdx >= 0 && mIdx <= 11) return `${FULL_MONTHS[mIdx]} ${ymdOnly[1]}`;
  }

  const dMmmY = str.match(/^(\d{1,2})[\s-]+([A-Za-z]+)[\s,-]+(\d{4})$/);
  if (dMmmY) {
    const mIdx = FULL_MONTH_MAP[dMmmY[2].toLowerCase()];
    if (mIdx !== undefined) return `${FULL_MONTHS[mIdx]} ${dMmmY[3]}`;
  }

  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) return formatMonthYear(parsed);
  return "";
}

function parseSortableTime(item) {
  const candidates = [
    item?.paidAtMs,
    item?.paymentDateMs,
    item?.createdAtMs,
    item?.updatedAtMs,
    item?.paymentDate,
    item?.issuedDate,
    item?.billingDate,
    item?.createdAt,
  ];
  for (const c of candidates) {
    if (typeof c === "number" && Number.isFinite(c) && c > 0) return c;
    if (typeof c === "string" && c.trim()) {
      const str = c.trim();
      const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
      if (dmy) {
        const ms = Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
        if (Number.isFinite(ms)) return ms;
      }
      const parsed = Date.parse(str);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
}

export function resolveBillPaymentDateLabel(bill, myUtrs = []) {
  const b = bill || {};
  const installments = Array.isArray(b.installments) ? b.installments : [];
  const lastInstallment = installments.length ? installments[installments.length - 1] : null;
  const directRaw =
    b.paymentDate ??
    b.paidDate ??
    b.lastPaymentDate ??
    b.paidAt ??
    b.paidAtMs ??
    b.paymentDateMs ??
    lastInstallment?.paymentDate ??
    lastInstallment?.date ??
    lastInstallment?.paidAt ??
    lastInstallment?.createdAtMs ??
    "";
  const directLabel = formatDateDDMMMYYYY(directRaw);
  if (directLabel) return directLabel;

  const billId = String(b.id || "").trim();
  if (billId && Array.isArray(myUtrs) && myUtrs.length) {
    const linked = myUtrs.filter(
      (u) => u && String(u.receiptId || "").trim() === billId
    );
    const preferred =
      linked.find((u) => {
        const st = normalizeTransactionStatus(u.status);
        return st === "Paid";
      }) ||
      linked.find((u) => normalizeTransactionStatus(u.status) !== "Rejected") ||
      null;
    if (preferred) {
      const utrRaw =
        preferred.paymentDate ??
        preferred.date ??
        preferred.paidAtMs ??
        preferred.paymentDateMs ??
        preferred.createdAtMs ??
        preferred.createdAt ??
        "";
      const utrLabel = formatDateDDMMMYYYY(utrRaw);
      if (utrLabel) return utrLabel;
    }
  }
  return "";
}

export function buildPaymentHistoryLedger({
  bills = [],
  myUtrs = [],
  downloadedReceipts = [],
  property = null,
  flat = null,
} = {}) {
  const dlMap = new Map(
    (Array.isArray(downloadedReceipts) ? downloadedReceipts : []).map((d) => [
      String(d.receiptId),
      d,
    ])
  );

  const billById = new Map();
  const entries = [];

  (Array.isArray(bills) ? bills : []).forEach((b) => {
    if (!b || !b.id) return;
    billById.set(String(b.id), b);
    const rs = computeReceiptSummary(b, property, flat);
    const status = normalizeTransactionStatus(b.status, rs.closingBalance, rs.paidAmount);
    const dlInfo = dlMap.get(String(b.id)) || null;
    const monthLabel = String(b.billingMonth || b.monthLabel || rs.issuedDate || "Monthly Rent").trim();
    const rawBillDate =
      b.issuedDate ??
      b.billingDate ??
      b.createdAt ??
      b.createdAtMs ??
      b.dueDate ??
      rs.issuedDate ??
      b.billingMonth;
    const displayDate =
      formatDateDDMMMYYYY(rawBillDate) || formatDateDDMMMYYYY(rs.issuedDate) || monthLabel;
    const receiptMonthYear =
      formatMonthYear(b.billingMonth || b.monthLabel || rawBillDate) || monthLabel;
    const payDateLabel = resolveBillPaymentDateLabel(b) || "—";

    entries.push({
      id: `bill_${b.id}`,
      kind: "statement",
      receiptId: String(b.id),
      billingMonth: monthLabel,
      receiptMonthYear,
      displayDate,
      dateLabel: rs.issuedDate,
      payDateLabel,
      sortMs: parseSortableTime(b),
      billedAmount: rs.grandTotal,
      paidAmount: rs.paidAmount,
      balanceDue: rs.closingBalance,
      displayAmount: rs.paidAmount > 0 ? rs.paidAmount : rs.grandTotal,
      paymentMode: rs.paymentMode,
      reference: `#${b.id}`,
      utrNumber: String(b.utrNumber || "").trim(),
      status,
      proofUrl: "",
      rejectionReason: "",
      receiptDownloaded: Boolean(dlInfo),
      downloadCount: dlInfo ? Number(dlInfo.downloadCount || 1) : 0,
      lastDownloadedAt: dlInfo?.downloadedAtLabel || "",
    });
  });

  (Array.isArray(myUtrs) ? myUtrs : []).forEach((u) => {
    if (!u) return;
    const status = normalizeTransactionStatus(u.status || "Pending");
    const linkedReceiptId = String(u.receiptId || "").trim();
    const hasLinkedBill = linkedReceiptId && billById.has(linkedReceiptId);
    const dlInfo = linkedReceiptId ? dlMap.get(linkedReceiptId) || null : null;
    const rawUtrDate =
      u.paymentDate ??
      u.date ??
      u.paidAtMs ??
      u.paymentDateMs ??
      u.createdAtMs ??
      u.createdAt ??
      u.billingMonth;
    const utrBillingMonth = String(u.billingMonth || "Rent Payment").trim();
    const displayDate = formatDateDDMMMYYYY(rawUtrDate) || utrBillingMonth;
    const receiptMonthYear =
      formatMonthYear(u.billingMonth || rawUtrDate) || utrBillingMonth;
    const payDateLabel =
      formatDateDDMMMYYYY(
        u.paymentDate ?? u.date ?? u.paidAt ?? u.paidAtMs ?? u.paymentDateMs ?? u.createdAt
      ) || "—";

    entries.push({
      id: `utr_${u.id || u.utrNumber || Date.now()}`,
      kind: "utr",
      receiptId: hasLinkedBill ? linkedReceiptId : "",
      billingMonth: utrBillingMonth,
      receiptMonthYear,
      displayDate,
      dateLabel: String(u.paymentDate || u.date || "—").trim(),
      payDateLabel,
      sortMs: parseSortableTime(u),
      billedAmount: toNum(u.amount, 0),
      paidAmount: status === "Paid" ? toNum(u.amount, 0) : 0,
      balanceDue: 0,
      displayAmount: toNum(u.amount, 0),
      paymentMode: String(u.paymentMode || "UPI").trim(),
      reference: u.utrNumber ? `UTR ${u.utrNumber}` : "UTR Submission",
      utrNumber: String(u.utrNumber || "").trim(),
      status,
      proofUrl: String(u.proofUrl || "").trim(),
      rejectionReason: String(u.rejectionReason || "").trim(),
      receiptDownloaded: Boolean(dlInfo),
      downloadCount: dlInfo ? Number(dlInfo.downloadCount || 1) : 0,
      lastDownloadedAt: dlInfo?.downloadedAtLabel || "",
    });
  });

  return entries.sort((a, b) => b.sortMs - a.sortMs);
}

export function computePaymentHistoryStats({
  bills = [],
  myUtrs = [],
  downloadedReceipts = [],
  property = null,
  flat = null,
} = {}) {
  const billList = Array.isArray(bills) ? bills : [];
  const utrList = Array.isArray(myUtrs) ? myUtrs : [];
  const dlList = Array.isArray(downloadedReceipts) ? downloadedReceipts : [];

  let totalPaid = 0;
  let totalBilled = 0;
  let settledBills = 0;

  billList.forEach((b) => {
    const rs = computeReceiptSummary(b, property, flat);
    totalPaid += rs.paidAmount;
    totalBilled += rs.grandTotal;
    if (rs.settled) settledBills++;
  });

  // Latest statement's closing balance represents current outstanding balance
  const latestBill = billList[0] || null;
  const outstandingBalance = latestBill
    ? computeReceiptSummary(latestBill, property, flat).closingBalance
    : 0;

  const pendingUtrCount = utrList.filter(
    (u) => normalizeTransactionStatus(u?.status || "Pending") === "Pending"
  ).length;

  const totalDownloads = dlList.reduce((acc, item) => acc + Math.max(1, toNum(item?.downloadCount, 1)), 0);

  return {
    totalPaid,
    totalBilled,
    outstandingBalance,
    settledBills,
    totalBills: billList.length,
    transactionCount: billList.length + utrList.length,
    pendingUtrCount,
    downloadedReceiptsCount: dlList.length,
    totalDownloads,
  };
}

export function filterPaymentHistory(
  entries = [],
  { status = "all", kind = "all", mode = "all", search = "" } = {}
) {
  const list = Array.isArray(entries) ? entries : [];
  const st = String(status || "all").trim().toLowerCase();
  const kd = String(kind || "all").trim().toLowerCase();
  const md = String(mode || "all").trim().toLowerCase();
  const q = String(search || "").trim().toLowerCase();

  return list.filter((item) => {
    if (st !== "all" && String(item.status || "").toLowerCase() !== st) return false;
    if (kd !== "all" && String(item.kind || "").toLowerCase() !== kd) return false;
    if (md !== "all" && String(item.paymentMode || "").toLowerCase() !== md) return false;
    if (q) {
      const hay = [
        item.billingMonth,
        item.dateLabel,
        item.reference,
        item.utrNumber,
        item.receiptId,
        item.paymentMode,
        item.status,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export const PAYMENT_HISTORY_PAGE_SIZE = 12;

export function paginatePaymentHistory(
  entries = [],
  page = 1,
  pageSize = PAYMENT_HISTORY_PAGE_SIZE
) {
  const list = Array.isArray(entries) ? entries : [];
  const totalItems = list.length;
  const size = Math.max(1, Math.floor(Number(pageSize) || PAYMENT_HISTORY_PAGE_SIZE));
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const rawPage = Math.floor(Number(page) || 1);
  const currentPage = Math.min(Math.max(1, rawPage), totalPages);
  const startIdx = (currentPage - 1) * size;
  const endIdx = Math.min(startIdx + size, totalItems);

  return {
    items: list.slice(startIdx, endIdx),
    currentPage,
    totalPages,
    totalItems,
    pageSize: size,
    startNumber: totalItems === 0 ? 0 : startIdx + 1,
    endNumber: endIdx,
    hasPrev: currentPage > 1,
    hasNext: currentPage < totalPages,
    showPagination: totalItems > size,
  };
}

export function recordDownloadedReceiptEntry(
  existingList = [],
  {
    bill,
    property = null,
    flat = null,
    format = "HTML Receipt",
    nowMs = Date.now(),
    downloadedAtLabel = "",
  } = {}
) {
  if (!bill || !bill.id) return Array.isArray(existingList) ? [...existingList] : [];
  const list = Array.isArray(existingList) ? existingList.filter(Boolean) : [];
  const receiptId = String(bill.id);
  const rs = computeReceiptSummary(bill, property, flat);
  const prev = list.find((item) => String(item.receiptId) === receiptId);
  const nextEntry = {
    receiptId,
    billingMonth: String(bill.billingMonth || bill.monthLabel || rs.issuedDate || "Monthly Rent").trim(),
    unitLabel: rs.unitLabel,
    billedAmount: rs.grandTotal,
    paidAmount: rs.paidAmount,
    closingBalance: rs.closingBalance,
    status: rs.settled ? "Paid" : rs.paidAmount > 0 ? "Partial" : "Due",
    paymentMode: rs.paymentMode,
    format: String(format || "HTML Receipt"),
    downloadedAtMs: Number(nowMs) || Date.now(),
    downloadedAtLabel: downloadedAtLabel || new Date(Number(nowMs) || Date.now()).toISOString(),
    downloadCount: prev ? Number(prev.downloadCount || 1) + 1 : 1,
  };

  const withoutPrev = list.filter((item) => String(item.receiptId) !== receiptId);
  return [nextEntry, ...withoutPrev].slice(0, 60);
}

export function removeDownloadedReceiptEntry(existingList = [], receiptId = "") {
  const target = String(receiptId ?? "").trim();
  if (!target) return Array.isArray(existingList) ? [...existingList] : [];
  return (Array.isArray(existingList) ? existingList : []).filter(
    (item) => String(item?.receiptId) !== target
  );
}

const csvCell = (val) => {
  const s = String(val ?? "").replace(/"/g, '""');
  return /[",\r\n]/.test(s) ? `"${s}"` : s;
};

export function buildPaymentHistoryCsv(entries = []) {
  const headers = [
    "Date",
    "Billing Month",
    "Type",
    "Reference / UTR",
    "Payment Mode",
    "Billed (INR)",
    "Paid (INR)",
    "Balance Due (INR)",
    "Status",
    "Receipt Downloaded",
  ];
  const rows = (Array.isArray(entries) ? entries : []).map((e) => [
    e.dateLabel,
    e.billingMonth,
    e.kind === "utr" ? "UTR Payment" : "Rent Statement",
    e.reference,
    e.paymentMode,
    e.billedAmount,
    e.paidAmount,
    e.balanceDue,
    e.status,
    e.receiptDownloaded ? `Yes (${e.downloadCount}x)` : "No",
  ]);
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export function buildDownloadableReceiptHtml({
  bill,
  property = null,
  flat = null,
  renterName = "Renter",
  uniqueId = "",
  generatedAtLabel = "",
} = {}) {
  const b = bill || {};
  const rs = computeReceiptSummary(b, property, flat);
  const titleMonth = String(b.billingMonth || b.monthLabel || rs.issuedDate || "Monthly Rent").trim();

  const rows = [
    { label: "Base Monthly Rent", sub: `Fixed rent for ${titleMonth}`, amount: formatINRPlain(rs.baseRent) },
    { label: "Electricity", sub: rs.elecSubline, amount: formatINRPlain(rs.elecCharge) },
    { label: "PNG Gas", sub: rs.pngSubline, amount: formatINRPlain(rs.pngCharge) },
    { label: "Water", sub: rs.waterSubline, amount: formatINRPlain(rs.waterCharge) },
  ];
  if (rs.additionalCharge > 0) {
    rows.push({
      label: "Additional Charge / Late Fee",
      sub: rs.additionalNote,
      amount: formatINRPlain(rs.additionalCharge),
    });
  }
  if (rs.carryForward > 0) {
    rows.push({
      label: "Carry-Forward Balance",
      sub: "Carried forward from prior month",
      amount: `+${formatINRPlain(rs.carryForward)}`,
    });
  }
  if (rs.paidAmount > 0) {
    rows.push({
      label: "Amount Paid",
      sub: "Verified payments credited",
      amount: `-${formatINRPlain(rs.paidAmount)}`,
    });
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>KirayaHub Rent Receipt — ${escHtml(titleMonth)} (#${escHtml(b.id || "")})</title>
  <style>
    body { margin: 0; padding: 28px 16px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f3f6f8; color: #0f172a; }
    .sheet { max-width: 680px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 16px; overflow: hidden; }
    .head { background: #0f4c4c; color: #ffffff; padding: 24px 28px; display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
    .head h1 { margin: 0; font-size: 20px; letter-spacing: 0.02em; }
    .muted-head { margin: 4px 0 0; font-size: 12px; color: #ccfbf1; }
    .body { padding: 24px 28px; }
    .meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; padding: 14px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; margin-bottom: 20px; }
    .meta-k { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; margin: 0; }
    .meta-v { font-size: 14px; font-weight: 700; margin: 3px 0 0; }
    .hero { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 16px 20px; border-radius: 12px; background: #f0fdfa; border: 1px solid #99f6e4; margin-bottom: 20px; flex-wrap: wrap; }
    .hero-amt { font-size: 28px; font-weight: 800; color: #0f4c4c; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 700; }
    .sub { display: block; font-size: 11px; color: #64748b; margin-top: 2px; }
    .foot { margin-top: 20px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div>
        <h1>KIRAYAHUB RENT RECEIPT</h1>
        <p class="muted-head">Receipt #${escHtml(b.id || "—")} &middot; ${escHtml(titleMonth)}</p>
      </div>
      <div style="text-align:right">
        <div style="font-weight:700;font-size:14px;">${escHtml(rs.unitLabel)}</div>
        <p class="muted-head">Issued: ${escHtml(rs.issuedDate)}</p>
      </div>
    </div>
    <div class="body">
      <div class="meta">
        <div><p class="meta-k">Tenant</p><p class="meta-v">${escHtml(b.renterName || renterName)}</p></div>
        <div><p class="meta-k">Unique ID</p><p class="meta-v">${escHtml(b.uniqueId || uniqueId || "—")}</p></div>
        <div><p class="meta-k">Status</p><p class="meta-v">${rs.settled ? "Settled" : "Balance Due"}</p></div>
        <div><p class="meta-k">Payment Mode</p><p class="meta-v">${escHtml(rs.paymentMode)}</p></div>
      </div>
      <div class="hero">
        <div>
          <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#0f766e;">${rs.settled ? "Balance Settled" : "Amount Payable"}</div>
          <div style="font-size:12px;color:#475569;margin-top:2px;">${escHtml(rs.breakdownText)}</div>
        </div>
        <div class="hero-amt">${escHtml(formatINRPlain(rs.payableAmount))}</div>
      </div>
      <table>
        <thead>
          <tr><th>Description</th><th class="num">Amount</th></tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) =>
                `<tr><td><strong>${escHtml(r.label)}</strong><span class="sub">${escHtml(r.sub)}</span></td><td class="num">${escHtml(r.amount)}</td></tr>`
            )
            .join("")}
        </tbody>
      </table>
      <div class="foot">
        <span>Generated by KirayaHub Renter Portal</span>
        <span>${escHtml(generatedAtLabel || rs.issuedDate)}</span>
      </div>
    </div>
  </div>
</body>
</html>`;
}
