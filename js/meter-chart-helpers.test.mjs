import test from "node:test";
import assert from "node:assert/strict";
import {
  parseBillMonthInfo,
  buildMeterConsumptionSeries,
  summarizeMeterTrends,
  formatUtilityAxisValue,
  formatUtilityTooltipValue,
} from "./meter-chart-helpers.js";

test("parseBillMonthInfo parses YYYY-MM keys, month words, and handles fallbacks", () => {
  const a = parseBillMonthInfo({ billingMonthKey: "2026-08", billingMonth: "August 2026" });
  assert.equal(a.monthKey, "2026-08");
  assert.equal(a.label, "Aug '26");
  assert.equal(a.sortScore, 202608);

  const b = parseBillMonthInfo({ billingMonth: "October 2026" });
  assert.equal(b.monthKey, "2026-10");
  assert.equal(b.label, "Oct '26");
  assert.equal(b.sortScore, 202610);
});

test("buildMeterConsumptionSeries sorts chronologically, derives missing units, deduplicates, and slices range", () => {
  const bills = [
    {
      id: "b3",
      billingMonthKey: "2026-10",
      createdAtMs: 300,
      electricity: { prevReading: 1200, currentReading: 1340, units: 140, charge: 1260 },
      pngGas: { prevReading: 40, currentReading: 48, units: 8, charge: 400 },
      water: { units: 0, charge: 200 },
    },
    {
      id: "b1",
      billingMonthKey: "2026-08",
      createdAtMs: 100,
      electricity: { prevReading: 1000, currentReading: 1100, charge: 900 }, // derives 100 units
      pngGas: { prevReading: 30, currentReading: 34, units: 4, charge: 200 },
      water: { units: 0, charge: 200 },
    },
    {
      id: "b2-old",
      billingMonthKey: "2026-09",
      createdAtMs: 150,
      electricity: { units: 90, charge: 810 },
      pngGas: { units: 5, charge: 250 },
      water: { units: 0, charge: 200 },
    },
    {
      id: "b2-new",
      billingMonthKey: "2026-09",
      createdAtMs: 250,
      electricity: { prevReading: 1100, currentReading: 1200, units: 100, charge: 900 },
      pngGas: { prevReading: 34, currentReading: 40, units: 6, charge: 300 },
      water: { units: 0, charge: 200 },
    },
    {
      id: "b4",
      billingMonthKey: "2026-11",
      createdAtMs: 400,
      electricity: { prevReading: 1340, currentReading: 1466, units: 126, charge: 1134 },
      pngGas: { prevReading: 48, currentReading: 55, units: 7, charge: 350 },
      water: { units: 0, charge: 200 },
    },
  ];

  const allSeries = buildMeterConsumptionSeries(bills, "all");
  assert.equal(allSeries.length, 4);
  assert.deepEqual(
    allSeries.map((p) => p.monthKey),
    ["2026-08", "2026-09", "2026-10", "2026-11"]
  );
  // Derived units for August
  assert.equal(allSeries[0].electricityUnits, 100);
  // Newer duplicate kept for September
  assert.equal(allSeries[1].electricityUnits, 100);
  assert.equal(allSeries[1].pngUnits, 6);
  // Range slicing keeps newest 3 months
  const threeSeries = buildMeterConsumptionSeries(bills, "3");
  assert.deepEqual(
    threeSeries.map((p) => p.monthKey),
    ["2026-09", "2026-10", "2026-11"]
  );
});

test("summarizeMeterTrends computes averages, deltas, trends, and active utilities accurately", () => {
  const series = buildMeterConsumptionSeries(
    [
      {
        id: "b1",
        billingMonthKey: "2026-09",
        createdAtMs: 100,
        electricity: { units: 100, charge: 900 },
        pngGas: { units: 0, charge: 0 },
        water: { units: 10, charge: 200 },
      },
      {
        id: "b2",
        billingMonthKey: "2026-10",
        createdAtMs: 200,
        electricity: { units: 120, charge: 1080 },
        pngGas: { units: 0, charge: 0 },
        water: { units: 8, charge: 160 },
      },
    ],
    "6"
  );

  const summary = summarizeMeterTrends(series);
  assert.equal(summary.hasAnyData, true);
  assert.deepEqual(summary.activeUtilities, ["electricity", "water"]);

  assert.equal(summary.utilities.electricity.latestUnits, 120);
  assert.equal(summary.utilities.electricity.avgUnits, 110);
  assert.equal(summary.utilities.electricity.deltaUnits, 20);
  assert.equal(summary.utilities.electricity.deltaUnitsPct, 20);
  assert.equal(summary.utilities.electricity.trendUnits, "up");

  assert.equal(summary.utilities.water.latestUnits, 8);
  assert.equal(summary.utilities.water.deltaUnits, -2);
  assert.equal(summary.utilities.water.deltaUnitsPct, -20);
  assert.equal(summary.utilities.water.trendUnits, "down");

  assert.equal(summary.utilities.pngGas.hasData, false);
});

test("summarizeMeterTrends handles empty bills safely", () => {
  const summary = summarizeMeterTrends([]);
  assert.equal(summary.hasAnyData, false);
  assert.deepEqual(summary.activeUtilities, []);
});

test("formatUtilityAxisValue and formatUtilityTooltipValue format units and INR cleanly", () => {
  assert.equal(formatUtilityAxisValue(150, "units"), "150");
  assert.equal(formatUtilityAxisValue(1500, "cost"), "₹1.5k");
  assert.equal(formatUtilityAxisValue(2000, "cost"), "₹2k");
  assert.equal(formatUtilityTooltipValue(126, "units"), "126 U");
  assert.equal(formatUtilityTooltipValue(1260, "cost"), "₹1,260");
});
