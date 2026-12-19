const MONTH_NAME_MAP = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const SHORT_MONTHS = [
  "",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const toFiniteNumber = (val, fallback = 0) => {
  if (val === null || val === undefined || typeof val === "boolean") {
    return fallback;
  }
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : fallback;
  }
  const cleaned = String(val)
    .replace(/[₹,\s]/g, "")
    .replace(/(?:INR|Rs\.?|units?|u)$/i, "")
    .trim();
  if (!cleaned) return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
};

const round2 = (n) => Math.round(toFiniteNumber(n, 0) * 100) / 100;

function formatMonthDescriptor(year, month) {
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return null;
  }
  if (year < 1970 || year > 2200) return null;
  return {
    monthKey: `${year}-${String(month).padStart(2, "0")}`,
    label: `${SHORT_MONTHS[month]} '${String(year).slice(-2)}`,
    fullLabel: `${SHORT_MONTHS[month]} ${year}`,
    sortScore: year * 100 + month,
  };
}

function normalizeYear(rawYear) {
  const y = Number(rawYear);
  if (!Number.isFinite(y)) return NaN;
  return rawYear.length === 2 ? 2000 + y : y;
}

function parseMonthCandidate(raw) {
  if (raw === null || raw === undefined || raw === "") return null;

  if (typeof raw === "object") {
    if (typeof raw.toMillis === "function") {
      const ms = raw.toMillis();
      if (Number.isFinite(ms) && ms > 0) {
        const d = new Date(ms);
        return formatMonthDescriptor(d.getFullYear(), d.getMonth() + 1);
      }
    }
    if (Number.isFinite(Number(raw.seconds)) && Number(raw.seconds) > 0) {
      const d = new Date(Number(raw.seconds) * 1000);
      return formatMonthDescriptor(d.getFullYear(), d.getMonth() + 1);
    }
    return null;
  }

  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      return formatMonthDescriptor(d.getFullYear(), d.getMonth() + 1);
    }
    return null;
  }

  const str = String(raw).trim();
  if (!str) return null;

  // 1. YYYY-MM or YYYY/MM
  const ym = str.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ym) {
    const desc = formatMonthDescriptor(Number(ym[1]), Number(ym[2]));
    if (desc) return desc;
  }

  // 2. YYYY-MM-DD (ISO date or timestamp)
  const ymd = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (ymd) {
    const desc = formatMonthDescriptor(Number(ymd[1]), Number(ymd[2]));
    if (desc) return desc;
  }

  // 3. DD-MM-YYYY or DD/MM/YYYY
  const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[T\s].*)?$/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const year = Number(dmy[3]);
    const month = second >= 1 && second <= 12 ? second : first;
    const desc = formatMonthDescriptor(year, month);
    if (desc) return desc;
  }

  // 4. MM-YYYY or MM/YYYY
  const my = str.match(/^(\d{1,2})[-/](\d{4})$/);
  if (my) {
    const desc = formatMonthDescriptor(Number(my[2]), Number(my[1]));
    if (desc) return desc;
  }

  // 5. "Month YYYY", "Mon-YYYY", "Mon, YYYY", "Mon '26"
  const wordYear = str.match(/^([A-Za-z]+)[\s,/-]+'?(\d{2}|\d{4})$/);
  if (wordYear) {
    const m = MONTH_NAME_MAP[wordYear[1].toLowerCase()];
    const y = normalizeYear(wordYear[2]);
    const desc = formatMonthDescriptor(y, m);
    if (desc) return desc;
  }

  // 6. "DD Mon YYYY" or "DD-Mon-YYYY"
  const dayWordYear = str.match(/^(\d{1,2})[\s/-]+([A-Za-z]+)[\s,/-]+'?(\d{2}|\d{4})(?:\s.*)?$/);
  if (dayWordYear) {
    const m = MONTH_NAME_MAP[dayWordYear[2].toLowerCase()];
    const y = normalizeYear(dayWordYear[3]);
    const desc = formatMonthDescriptor(y, m);
    if (desc) return desc;
  }

  // 7. Generic Date.parse fallback
  const parsed = Date.parse(str);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const desc = formatMonthDescriptor(d.getFullYear(), d.getMonth() + 1);
    if (desc) return desc;
  }

  return null;
}

export function parseBillMonthInfo(bill, indexFallback = 0) {
  const candidates = [
    bill?.billingMonthKey,
    bill?.monthKey,
    bill?.billingMonth,
    bill?.month,
    bill?.monthLabel,
    bill?.billingPeriod,
    bill?.billingDate,
    bill?.issuedDate,
    bill?.dueDate,
    bill?.createdAtMs,
    bill?.createdAt,
  ];

  for (const candidate of candidates) {
    const parsed = parseMonthCandidate(candidate);
    if (parsed) return parsed;
  }

  const labelRaw = String(
    bill?.billingMonth || bill?.monthLabel || bill?.month || ""
  ).trim();
  const idFallback = String(bill?.id || `row-${indexFallback}`).trim();
  return {
    monthKey: `id-${idFallback}`,
    label: labelRaw || "Cycle",
    fullLabel: labelRaw || "Billing Cycle",
    sortScore: 0,
  };
}

function firstDefinedValue(...values) {
  for (const v of values) {
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

function extractUtilityMetrics(bill, nestedKeys, flatPrefixes) {
  let u = {};
  for (const key of nestedKeys) {
    const candidate = bill?.[key];
    if (candidate && typeof candidate === "object") {
      u = candidate;
      break;
    }
  }

  const getFlat = (suffixes) => {
    for (const prefix of flatPrefixes) {
      for (const suffix of suffixes) {
        const val = bill?.[`${prefix}${suffix}`];
        if (val !== undefined && val !== null && val !== "") return val;
      }
    }
    return undefined;
  };

  const prevRaw = firstDefinedValue(
    u.prevReading,
    u.previousReading,
    u.prev,
    u.startReading,
    getFlat(["PrevReading", "PreviousReading", "Prev"])
  );
  const currRaw = firstDefinedValue(
    u.currentReading,
    u.currReading,
    u.current,
    u.curr,
    u.endReading,
    getFlat(["CurrentReading", "CurrReading", "Curr", "Reading"])
  );
  const unitsRaw = firstDefinedValue(
    u.units,
    u.consumedUnits,
    u.consumed,
    u.usage,
    getFlat(["Units", "ConsumedUnits", "Consumed"])
  );
  const chargeRaw = firstDefinedValue(
    u.charge,
    u.amount,
    u.total,
    u.cost,
    getFlat(["Charge", "Amount", "Cost"])
  );
  const rateRaw = firstDefinedValue(
    u.ratePerUnit,
    u.rate,
    getFlat(["RatePerUnit", "Rate"])
  );

  const prevReading = round2(toFiniteNumber(prevRaw, 0));
  const currentReading = round2(toFiniteNumber(currRaw, 0));
  const explicitUnits = toFiniteNumber(unitsRaw, NaN);
  const readingDiff =
    currentReading > prevReading ? round2(currentReading - prevReading) : 0;

  let units = 0;
  if (Number.isFinite(explicitUnits) && explicitUnits > 0) {
    units = round2(explicitUnits);
  } else if (readingDiff > 0) {
    units = readingDiff;
  } else if (Number.isFinite(explicitUnits) && explicitUnits >= 0) {
    units = round2(explicitUnits);
  }

  const charge = round2(Math.max(0, toFiniteNumber(chargeRaw, 0)));
  const ratePerUnit = round2(Math.max(0, toFiniteNumber(rateRaw, 0)));

  return { units, charge, prevReading, currentReading, ratePerUnit };
}

function resolveBillCreatedMs(bill) {
  const ms = toFiniteNumber(bill?.createdAtMs, NaN);
  if (Number.isFinite(ms) && ms > 0) return ms;
  if (bill?.createdAt && typeof bill.createdAt === "object") {
    if (typeof bill.createdAt.toMillis === "function") {
      const t = bill.createdAt.toMillis();
      if (Number.isFinite(t)) return t;
    }
    if (Number.isFinite(Number(bill.createdAt.seconds))) {
      return Number(bill.createdAt.seconds) * 1000;
    }
  }
  const parsed = Date.parse(String(bill?.createdAt || ""));
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function buildMeterConsumptionSeries(bills = [], range = "6") {
  const list = Array.isArray(bills) ? bills : [];
  const byMonth = new Map();

  for (let i = 0; i < list.length; i++) {
    const bill = list[i];
    if (!bill || typeof bill !== "object") continue;
    const info = parseBillMonthInfo(bill, i);
    const createdAtMs = resolveBillCreatedMs(bill);

    const existing = byMonth.get(info.monthKey);
    if (existing && existing._createdAtMs > createdAtMs) {
      continue;
    }

    const electricity = extractUtilityMetrics(
      bill,
      ["electricity"],
      ["electricity", "elec"]
    );
    const pngGas = extractUtilityMetrics(
      bill,
      ["pngGas", "png", "gas"],
      ["pngGas", "png", "gas"]
    );
    const water = extractUtilityMetrics(bill, ["water"], ["water"]);

    byMonth.set(info.monthKey, {
      monthKey: info.monthKey,
      month: info.label,
      fullLabel: info.fullLabel,
      sortScore: info.sortScore,
      _createdAtMs: createdAtMs,
      electricityUnits: electricity.units,
      electricityCost: electricity.charge,
      electricityPrev: electricity.prevReading,
      electricityCurr: electricity.currentReading,
      electricityRate: electricity.ratePerUnit,
      pngUnits: pngGas.units,
      pngCost: pngGas.charge,
      pngPrev: pngGas.prevReading,
      pngCurr: pngGas.currentReading,
      pngRate: pngGas.ratePerUnit,
      waterUnits: water.units,
      waterCost: water.charge,
      waterPrev: water.prevReading,
      waterCurr: water.currentReading,
      waterRate: water.ratePerUnit,
      totalCost: round2(electricity.charge + pngGas.charge + water.charge),
    });
  }

  const sorted = [...byMonth.values()]
    .sort((a, b) => a.sortScore - b.sortScore || a._createdAtMs - b._createdAtMs)
    .map(({ _createdAtMs, ...point }) => point);

  const normalizedRange = String(range || "6").toLowerCase();
  if (normalizedRange === "all") return sorted;

  const limit = Number(normalizedRange);
  if (Number.isFinite(limit) && limit > 0 && sorted.length > limit) {
    return sorted.slice(-limit);
  }
  return sorted;
}

const UTILITY_DEFS = [
  { key: "electricity", unitKey: "electricityUnits", costKey: "electricityCost", label: "Electricity" },
  { key: "pngGas", unitKey: "pngUnits", costKey: "pngCost", label: "PNG Gas" },
  { key: "water", unitKey: "waterUnits", costKey: "waterCost", label: "Water" },
];

export function summarizeMeterTrends(series = []) {
  const pts = Array.isArray(series) ? series : [];
  const summary = {};
  const activeUtilities = [];

  for (const def of UTILITY_DEFS) {
    const unitValues = pts.map((p) => toFiniteNumber(p[def.unitKey], 0));
    const costValues = pts.map((p) => toFiniteNumber(p[def.costKey], 0));
    const totalUnits = round2(unitValues.reduce((s, v) => s + v, 0));
    const totalCost = round2(costValues.reduce((s, v) => s + v, 0));
    const hasData = totalUnits > 0 || totalCost > 0;

    if (hasData) activeUtilities.push(def.key);

    const nonEmptyCount = pts.length || 1;
    const latestUnits = pts.length ? round2(unitValues[unitValues.length - 1]) : 0;
    const prevUnits = pts.length >= 2 ? round2(unitValues[unitValues.length - 2]) : null;
    const latestCost = pts.length ? round2(costValues[costValues.length - 1]) : 0;
    const prevCost = pts.length >= 2 ? round2(costValues[costValues.length - 2]) : null;

    const deltaUnits = prevUnits !== null ? round2(latestUnits - prevUnits) : null;
    const deltaUnitsPct =
      prevUnits !== null && prevUnits > 0
        ? Math.round(((latestUnits - prevUnits) / prevUnits) * 100)
        : null;

    const deltaCost = prevCost !== null ? round2(latestCost - prevCost) : null;
    const deltaCostPct =
      prevCost !== null && prevCost > 0
        ? Math.round(((latestCost - prevCost) / prevCost) * 100)
        : null;

    const trendUnits =
      deltaUnits === null || deltaUnits === 0 ? "flat" : deltaUnits > 0 ? "up" : "down";
    const trendCost =
      deltaCost === null || deltaCost === 0 ? "flat" : deltaCost > 0 ? "up" : "down";

    summary[def.key] = {
      key: def.key,
      label: def.label,
      hasData,
      isFixedChargeOnly: totalCost > 0 && totalUnits === 0,
      months: pts.length,
      latestUnits,
      prevUnits,
      avgUnits: round2(totalUnits / nonEmptyCount),
      totalUnits,
      deltaUnits,
      deltaUnitsPct,
      trendUnits,
      latestCost,
      prevCost,
      avgCost: round2(totalCost / nonEmptyCount),
      totalCost,
      deltaCost,
      deltaCostPct,
      trendCost,
    };
  }

  return {
    utilities: summary,
    activeUtilities,
    hasAnyData: activeUtilities.length > 0 && pts.length > 0,
  };
}

export function formatUtilityAxisValue(val, metric = "units") {
  const n = toFiniteNumber(val, 0);
  if (metric === "cost") {
    if (n >= 1000) return `₹${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`;
    return `₹${Math.round(n)}`;
  }
  return `${n % 1 === 0 ? n : round2(n)}`;
}

export function formatUtilityTooltipValue(val, metric = "units") {
  const n = toFiniteNumber(val, 0);
  if (metric === "cost") {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: n % 1 === 0 ? 0 : 2,
    }).format(n);
  }
  return `${n % 1 === 0 ? n : round2(n)} U`;
}
