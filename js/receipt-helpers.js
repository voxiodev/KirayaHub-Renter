const toFiniteNumber = (val, fallback = 0) => {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

const formatINRPlain = (val) => {
  const n = toFiniteNumber(val, 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n);
};

export function formatReceiptDateDDMMYYYY(bill) {
  const candidates = [
    bill?.issuedDate,
    bill?.billingDate,
    bill?.createdAt,
    bill?.createdAtMs,
    bill?.dueDate,
  ];
  for (const raw of candidates) {
    if (raw === null || raw === undefined || raw === "") continue;
    if (typeof raw === "number" && Number.isFinite(raw)) {
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) {
        const dd = String(d.getDate()).padStart(2, "0");
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        return `${dd}-${mm}-${d.getFullYear()}`;
      }
      continue;
    }
    const str = String(raw).trim();
    const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmy) {
      return `${dmy[1].padStart(2, "0")}-${dmy[2].padStart(2, "0")}-${dmy[3]}`;
    }
    const ymd = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
    if (ymd) {
      return `${ymd[3].padStart(2, "0")}-${ymd[2].padStart(2, "0")}-${ymd[1]}`;
    }
    const parsed = Date.parse(str);
    if (!Number.isNaN(parsed)) {
      const d = new Date(parsed);
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      return `${dd}-${mm}-${d.getFullYear()}`;
    }
  }
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${now.getFullYear()}`;
}

export function formatUtilitySubline(u) {
  const prev = toFiniteNumber(u?.prevReading, 0);
  const curr = toFiniteNumber(u?.currentReading, 0);
  const units = toFiniteNumber(u?.units, 0);
  const rate = toFiniteNumber(u?.ratePerUnit, 0);
  const addl = toFiniteNumber(u?.additionalCharge, 0);
  const addlSuffix = addl > 0 ? ` + ₹${addl}` : "";

  if (prev > 0 || curr > 0) {
    return `${prev} → ${curr} · ${units} U × ₹${rate}${addlSuffix}`;
  }
  return `${units} Units × ₹${rate}${addlSuffix}`;
}

export function computeReceiptSummary(bill, property = null, flat = null) {
  const b = bill || {};
  const baseRent = toFiniteNumber(b.baseRent, 0);
  const elecCharge = toFiniteNumber(b.electricity?.charge, 0);
  const pngCharge = toFiniteNumber(b.pngGas?.charge, 0);
  const waterCharge = toFiniteNumber(b.water?.charge, 0);

  const explicitAdditional =
    b.additionalCharge ??
    b.lateFee ??
    b.extraCharge ??
    b.otherCharges ??
    b.adjustment ??
    0;
  const additionalCharge = toFiniteNumber(explicitAdditional, 0);

  const currentItemsSum =
    baseRent + elecCharge + pngCharge + waterCharge + additionalCharge;

  const hasExplicitCarryForward = [
    b.carryForwardBalance,
    b.carriedForward,
    b.previousBalance,
    b.openingBalance,
    b.prevBalance,
    b.arrears,
  ].some((v) => v !== undefined && v !== null && v !== "");

  const rawGrandTotal =
    b.grandTotalBilled !== undefined && b.grandTotalBilled !== null && b.grandTotalBilled !== ""
      ? toFiniteNumber(b.grandTotalBilled, currentItemsSum)
      : currentItemsSum;

  let carryForward = 0;
    if (hasExplicitCarryForward) {
    carryForward = toFiniteNumber(
      b.carryForwardBalance ??
        b.carriedForward ??
        b.previousBalance ??
        b.openingBalance ??
        b.prevBalance ??
        b.arrears,
      0
    );
  } else if (
    b.grandTotalBilled !== undefined &&
    b.grandTotalBilled !== null &&
    b.grandTotalBilled !== "" &&
    rawGrandTotal !== currentItemsSum
  ) {
    carryForward = Math.round((rawGrandTotal - currentItemsSum) * 100) / 100;
  }

  const paidAmount = toFiniteNumber(b.totalAmountPaid ?? b.paidAmount, 0);
  const closingBalance =
    b.closingBalance !== undefined && b.closingBalance !== null && b.closingBalance !== ""
      ? toFiniteNumber(b.closingBalance, Math.max(0, rawGrandTotal - paidAmount))
      : Math.max(0, rawGrandTotal - paidAmount);

  const settled =
    closingBalance <= 0 ||
    ["paid", "settled"].includes(String(b.status || "").trim().toLowerCase());

  const payableAmount = settled ? 0 : closingBalance;

  const propName = String(b.propertyName || property?.name || "").trim();
  const flatName = String(b.flatName || flat?.flatName || "").trim();
  const unitLabel =
    propName && flatName
      ? `${propName} - ${flatName}`
      : flatName || propName || "—";

  const paymentModeRaw = String(
    b.paymentMode || b.lastPaymentMode || b.mode || ""
  ).trim();
  const paymentMode = paymentModeRaw || "—";

  let breakdownText = "";
  if (settled) {
    breakdownText = `${formatINRPlain(rawGrandTotal)} Total · ${formatINRPlain(paidAmount || rawGrandTotal)} Paid`;
  } else if (carryForward > 0 && paidAmount > 0) {
    breakdownText = `${formatINRPlain(currentItemsSum)} Current + ${formatINRPlain(carryForward)} Carried Forward − ${formatINRPlain(paidAmount)} Paid`;
  } else if (carryForward > 0) {
    breakdownText = `${formatINRPlain(currentItemsSum)} Current + ${formatINRPlain(carryForward)} Carried Forward`;
  } else if (paidAmount > 0) {
    breakdownText = `${formatINRPlain(rawGrandTotal)} Billed − ${formatINRPlain(paidAmount)} Paid`;
  } else {
    breakdownText = `${formatINRPlain(currentItemsSum)} Current Charges`;
  }

  return {
    baseRent,
    elecCharge,
    pngCharge,
    waterCharge,
    additionalCharge,
    carryForward,
    currentCharges: currentItemsSum,
    grandTotal: rawGrandTotal,
    paidAmount,
    closingBalance,
    payableAmount,
    settled,
    unitLabel,
    paymentMode,
    issuedDate: formatReceiptDateDDMMYYYY(b),
    breakdownText,
    elecSubline: formatUtilitySubline(b.electricity),
    pngSubline: formatUtilitySubline(b.pngGas),
    waterSubline: formatUtilitySubline(b.water),
    additionalNote: String(b.additionalChargeNote || b.lateFeeNote || "Monthly adjustment").trim(),
  };
}

export function computeAdditionalChargeSummary(bill, receiptSummary = null) {
  const b = bill || {};
  const rs = receiptSummary || computeReceiptSummary(b);
  const amount = toFiniteNumber(rs.additionalCharge, 0);
  const explicitNote = String(
    b.additionalChargeNote ?? b.lateFeeNote ?? b.extraChargeNote ?? ""
  ).trim();

  let subtext;
  if (explicitNote) {
    subtext = explicitNote;
  } else if (amount > 0) {
    subtext = "Late fee or extra adjustment";
  } else if (amount < 0) {
    subtext = "Discount or fee waiver";
  } else {
    subtext = "No extra fee or late charge";
  }

  return {
    title: "Additional Charge / Late Fee",
    amount,
    displayAmount: amount > 0 ? `+${formatINRPlain(amount)}` : formatINRPlain(amount),
    subtext,
    tone: amount > 0 ? "charge" : amount < 0 ? "credit" : "neutral",
  };
}

export function computeDueAndOverpaidSummary(bill, receiptSummary = null) {
  const b = bill || {};
  const rs = receiptSummary || computeReceiptSummary(b);

  const explicitPriorDue = toFiniteNumber(
    b.previousDue ?? b.dueCarryForward ?? 0,
    0
  );
  const dueCarryForward =
    rs.carryForward > 0 ? rs.carryForward : explicitPriorDue > 0 ? explicitPriorDue : 0;

  const explicitOverpaid = toFiniteNumber(
    b.overpaidAmount ??
      b.overpaid ??
      b.advanceCredit ??
      b.advanceAmount ??
      b.creditBalance ??
      b.previousOverpaid ??
      b.previousAdvance ??
      0,
    0
  );
  const priorOverpaid = rs.carryForward < 0 ? Math.abs(rs.carryForward) : 0;
  const currentOverpaid =
    rs.paidAmount > rs.grandTotal
      ? Math.round((rs.paidAmount - rs.grandTotal) * 100) / 100
      : rs.closingBalance < 0
      ? Math.abs(rs.closingBalance)
      : 0;

  const overpaidAmount = Math.max(explicitOverpaid, priorOverpaid, currentOverpaid);

  if (dueCarryForward > 0 && overpaidAmount > 0) {
    return {
      title: "Due & Overpaid",
      kind: "both",
      dueAmount: dueCarryForward,
      overpaidAmount,
      displayAmount: `-${formatINRPlain(overpaidAmount)}`,
      subtext: `Prior due ${formatINRPlain(dueCarryForward)} · Overpaid ${formatINRPlain(overpaidAmount)}`,
      tone: "overpaid",
    };
  }

  if (overpaidAmount > 0) {
    return {
      title: "Due & Overpaid",
      kind: "overpaid",
      dueAmount: 0,
      overpaidAmount,
      displayAmount: `-${formatINRPlain(overpaidAmount)}`,
      subtext:
        currentOverpaid > 0
          ? "Overpaid · Credited to next month"
          : "Overpaid advance credit applied",
      tone: "overpaid",
    };
  }

  if (dueCarryForward > 0) {
    return {
      title: "Due & Overpaid",
      kind: "due",
      dueAmount: dueCarryForward,
      overpaidAmount: 0,
      displayAmount: `+${formatINRPlain(dueCarryForward)}`,
      subtext: "Previous due carried forward",
      tone: "due",
    };
  }

  if (rs.closingBalance > 0) {
    return {
      title: "Due & Overpaid",
      kind: "neutral",
      dueAmount: 0,
      overpaidAmount: 0,
      displayAmount: formatINRPlain(0),
      subtext: `No prior due or overpaid · ${formatINRPlain(rs.closingBalance)} current due`,
      tone: "neutral",
    };
  }

  return {
    title: "Due & Overpaid",
    kind: "neutral",
    dueAmount: 0,
    overpaidAmount: 0,
    displayAmount: formatINRPlain(0),
    subtext: "No pending due or overpaid balance",
    tone: "neutral",
  };
}

