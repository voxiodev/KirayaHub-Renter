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
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

const round2 = (n) => Math.round(toFiniteNumber(n, 0) * 100) / 100;

export function parseBillMonthInfo(bill) {
  const keyRaw = String(bill?.billingMonthKey || "").trim();
  const keyMatch = keyRaw.match(/^(\d{4})-(\d{1,2})$/);
  if (keyMatch) {
    const year = Number(keyMatch[1]);
    const month = Number(keyMatch[2]);
    if (month >= 1 && month <= 12) {
      return {
        monthKey: `${year}-${String(month).padStart(2, "0")}`,
        label: `${SHORT_MONTHS[month]} '${String(year).slice(-2)}`,
        fullLabel: `${SHORT_MONTHS[month]} ${year}`,
        sortScore: year * 100 + month,
      };
    }
  }

  const labelRaw = String(bill?.billingMonth || "").trim();
  const wordMatch = labelRaw.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (wordMatch) {
    const m = MONTH_NAME_MAP[wordMatch[1].toLowerCase()];
    const y = Number(wordMatch[2]);
    if (m && y >= 1970 && y <= 2200) {
      return {
        monthKey: `${y}-${String(m).padStart(2, "0")}`,
        label: `${SHORT_MONTHS[m]} '${String(y).slice(-2)}`,
        fullLabel: `${SHORT_MONTHS[m]} ${y}`,
        sortScore: y * 100 + m,
      };
    }
  }

  const ymdMatch = labelRaw.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ymdMatch) {
    const y = Number(ymdMatch[1]);
    const m = Number(ymdMatch[2]);
    if (m >= 1 && m <= 12) {
      return {
        monthKey: `${y}-${String(m).padStart(2, "0")}`,
        label: `${SHORT_MONTHS[m]} '${String(y).slice(-2)}`,
        fullLabel: `${SHORT_MONTHS[m]} ${y}`,
        sortScore: y * 100 + m,
      };
    }
  }

  const parsed = Date.parse(`01 ${labelRaw}`);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    return {
      monthKey: `${y}-${String(m).padStart(2, "0")}`,
      label: `${SHORT_MONTHS[m]} '${String(y).slice(-2)}`,
      fullLabel: `${SHORT_MONTHS[m]} ${y}`,
      sortScore: y * 100 + m,
    };
  }

  const fallbackTs = toFiniteNumber(bill?.createdAtMs, 0);
  if (fallbackTs > 0) {
    const d = new Date(fallbackTs);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = d.getMonth() + 1;
      return {
        monthKey: `${y}-${String(m).padStart(2, "0")}`,
        label: `${SHORT_MONTHS[m]} '${String(y).slice(-2)}`,
        fullLabel: `${SHORT_MONTHS[m]} ${y}`,
        sortScore: y * 100 + m,
      };
    }
  }

  const idFallback = String(bill?.id || "unknown").trim();
  return {
    monthKey: `id-${idFallback}`,
    label: labelRaw || "Cycle",
    fullLabel: labelRaw || "Billing Cycle",
    sortScore: 0,
  };
}

function extractUtilityMetrics(utilityObj) {
  const u = utilityObj && typeof utilityObj === "object" ? utilityObj : {};
  const prevReading = round2(toFiniteNumber(u.prevReading, 0));
  const currentReading = round2(toFiniteNumber(u.currentReading, 0));
  const explicitUnits = u.units !== undefined && u.units !== null && u.units !== ""
    ? toFiniteNumber(u.units, NaN)
    : NaN;

  let units = 0;
  if (Number.isFinite(explicitUnits) && explicitUnits >= 0) {
    units = round2(explicitUnits);
  } else if (currentReading > prevReading) {
    units = round2(currentReading - prevReading);
  }

  const charge = round2(Math.max(0, toFiniteNumber(u.charge, 0)));
  const ratePerUnit = round2(Math.max(0, toFiniteNumber(u.ratePerUnit, 0)));

  return { units, charge, prevReading, currentReading, ratePerUnit };
}

export function buildMeterConsumptionSeries(bills = [], range = "6") {
  const list = Array.isArray(bills) ? bills : [];
  const byMonth = new Map();

  for (const bill of list) {
    if (!bill || typeof bill !== "object") continue;
    const info = parseBillMonthInfo(bill);
    const createdAtMs = toFiniteNumber(bill.createdAtMs, 0);

    const existing = byMonth.get(info.monthKey);
    if (existing && existing._createdAtMs > createdAtMs) {
      continue;
    }

    const electricity = extractUtilityMetrics(bill.electricity);
    const pngGas = extractUtilityMetrics(bill.pngGas);
    const water = extractUtilityMetrics(bill.water);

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
