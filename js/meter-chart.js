import {
  buildMeterConsumptionSeries,
  summarizeMeterTrends,
  formatUtilityAxisValue,
  formatUtilityTooltipValue,
} from "./meter-chart-helpers.js";

let activeChartRoot = null;
let activeThemeObserver = null;
let activeContainer = null;

// Preserve user's chart toggle/filter selections across parent app.js re-renders
const chartUiPrefs = {
  range: "6",
  metric: "units",
  chartType: "area",
  selectedUtility: "all",
};

const SERIES_META = [
  {
    key: "electricity",
    label: "Electricity",
    unitsKey: "electricityUnits",
    costKey: "electricityCost",
    prevKey: "electricityPrev",
    currKey: "electricityCurr",
    lightColor: "#0f766e",
    darkColor: "#2dd4bf",
    lightBg: "rgba(15, 118, 110, 0.1)",
    darkBg: "rgba(45, 212, 191, 0.14)",
  },
  {
    key: "pngGas",
    label: "PNG Gas",
    unitsKey: "pngUnits",
    costKey: "pngCost",
    prevKey: "pngPrev",
    currKey: "pngCurr",
    lightColor: "#d97706",
    darkColor: "#fbbf24",
    lightBg: "rgba(217, 119, 6, 0.1)",
    darkBg: "rgba(251, 191, 36, 0.14)",
  },
  {
    key: "water",
    label: "Water",
    unitsKey: "waterUnits",
    costKey: "waterCost",
    prevKey: "waterPrev",
    currKey: "waterCurr",
    lightColor: "#0284c7",
    darkColor: "#38bdf8",
    lightBg: "rgba(2, 132, 199, 0.1)",
    darkBg: "rgba(56, 189, 248, 0.14)",
  },
];

function isDarkMode() {
  return document.documentElement.getAttribute("data-theme") === "dark";
}

function CustomTooltip({ active, payload, metric, dark }) {
  const React = window.React;
  const h = React.createElement;
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload || {};

  return h(
    "div",
    {
      className: dark
        ? "rounded-2xl border border-slate-700 bg-slate-900/95 backdrop-blur-md p-3 shadow-xl text-slate-100 min-w-[190px]"
        : "rounded-2xl border border-slate-200 bg-white/95 backdrop-blur-md p-3 shadow-xl text-slate-900 min-w-[190px]",
    },
    h(
      "p",
      {
        className: `font-display text-xs font-bold mb-2 ${
          dark ? "text-teal-300" : "text-[#0F4C4C]"
        }`,
      },
      row.fullLabel || row.month || ""
    ),
    h(
      "div",
      { className: "space-y-1.5" },
      payload.map((entry) => {
        const meta = SERIES_META.find(
          (m) => m.unitsKey === entry.dataKey || m.costKey === entry.dataKey
        );
        if (!meta) return null;
        const prev = Number(row[meta.prevKey] || 0);
        const curr = Number(row[meta.currKey] || 0);
        const hasReadings = prev > 0 || curr > 0;
        const unitsVal = Number(row[meta.unitsKey] || 0);
        const costVal = Number(row[meta.costKey] || 0);

        return h(
          "div",
          {
            key: meta.key,
            className: "flex items-start justify-between gap-3 text-[11.5px]",
          },
          h(
            "div",
            { className: "flex items-center gap-1.5 min-w-0" },
            h("span", {
              className: "h-2 w-2 rounded-full shrink-0 mt-1",
              style: { backgroundColor: entry.color },
            }),
            h(
              "div",
              { className: "min-w-0" },
              h("span", { className: "font-semibold block leading-tight" }, meta.label),
              metric === "units" && hasReadings
                ? h(
                    "span",
                    {
                      className: `font-mono text-[10px] ${
                        dark ? "text-slate-400" : "text-slate-500"
                      }`,
                    },
                    `${prev} → ${curr}`
                  )
                : metric === "units" && costVal > 0
                ? h(
                    "span",
                    {
                      className: `font-mono text-[10px] ${
                        dark ? "text-slate-400" : "text-slate-500"
                      }`,
                    },
                    formatUtilityTooltipValue(costVal, "cost")
                  )
                : metric === "cost" && unitsVal > 0
                ? h(
                    "span",
                    {
                      className: `font-mono text-[10px] ${
                        dark ? "text-slate-400" : "text-slate-500"
                      }`,
                    },
                    `${unitsVal} U`
                  )
                : null
            )
          ),
          h(
            "span",
            { className: "font-mono font-bold tabular-nums shrink-0" },
            metric === "units" && unitsVal === 0 && costVal > 0
              ? "Fixed"
              : formatUtilityTooltipValue(entry.value, metric)
          )
        );
      })
    )
  );
}

function MeterConsumptionTrendCard({ bills }) {
  const React = window.React;
  const Recharts = window.Recharts;
  const h = React.createElement;
  const { useState, useEffect, useMemo } = React;

  const {
    ResponsiveContainer,
    AreaChart,
    Area,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
  } = Recharts;

  const [range, setRange] = useState(() => chartUiPrefs.range);
  const [metric, setMetric] = useState(() => chartUiPrefs.metric);
  const [chartType, setChartType] = useState(() => chartUiPrefs.chartType);
  const [selectedUtility, setSelectedUtility] = useState(
    () => chartUiPrefs.selectedUtility
  );
  const [dark, setDark] = useState(isDarkMode);

  const updateRange = (next) => {
    chartUiPrefs.range = next;
    setRange(next);
  };
  const updateMetric = (next) => {
    chartUiPrefs.metric = next;
    setMetric(next);
  };
  const updateChartType = (next) => {
    chartUiPrefs.chartType = next;
    setChartType(next);
  };
  const updateSelectedUtility = (updater) => {
    setSelectedUtility((curr) => {
      const next = typeof updater === "function" ? updater(curr) : updater;
      chartUiPrefs.selectedUtility = next;
      return next;
    });
  };

  useEffect(() => {
    const obs = new MutationObserver(() => {
      setDark(isDarkMode());
    });
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    activeThemeObserver = obs;
    return () => {
      obs.disconnect();
      if (activeThemeObserver === obs) activeThemeObserver = null;
    };
  }, []);

  const series = useMemo(
    () => buildMeterConsumptionSeries(bills, range),
    [bills, range]
  );
  const summary = useMemo(() => summarizeMeterTrends(series), [series]);

  // Reset stale isolated utility selection if range/bills no longer include it
  useEffect(() => {
    if (
      selectedUtility !== "all" &&
      !summary.utilities[selectedUtility]?.hasData
    ) {
      chartUiPrefs.selectedUtility = "all";
      setSelectedUtility("all");
    }
  }, [selectedUtility, summary]);

  const effectiveSelectedUtility =
    selectedUtility !== "all" && summary.utilities[selectedUtility]?.hasData
      ? selectedUtility
      : "all";

  const visibleMeta = useMemo(() => {
    if (effectiveSelectedUtility !== "all") {
      return SERIES_META.filter((m) => m.key === effectiveSelectedUtility);
    }
    const active = SERIES_META.filter((m) => summary.utilities[m.key]?.hasData);
    return active.length ? active : SERIES_META;
  }, [effectiveSelectedUtility, summary]);

  const gridColor = dark ? "rgba(148, 163, 184, 0.16)" : "rgba(15, 76, 76, 0.08)";
  const axisColor = dark ? "#94a3b8" : "#64748b";

  const pillBtnClass = (active) =>
    `px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
      active
        ? dark
          ? "bg-teal-500 text-slate-950 shadow-xs"
          : "bg-[#0F4C4C] text-white shadow-xs"
        : dark
        ? "text-slate-300 hover:bg-slate-800"
        : "text-slate-600 hover:bg-slate-200/70"
    }`;

  const headerSubtitle =
    series.length === 1
      ? `Showing 1 billing cycle (${series[0].month})`
      : series.length > 1
      ? `Showing ${series.length} billing cycles (${series[0].month} – ${series[series.length - 1].month})`
      : "Monthly Electricity, PNG Gas & Water trends";

  const dotBg = dark ? "#0f172a" : "#ffffff";
  const areaDotRadius = series.length <= 2 ? 5 : 3.5;

  return h(
    "section",
    {
      className:
        "kh-card bg-white border border-slate-200/80 p-4 sm:p-6 space-y-5 overflow-hidden",
      "aria-label": "Utility meter consumption trends",
    },
    // Header + Controls
    h(
      "div",
      {
        className:
          "flex flex-col lg:flex-row lg:items-center justify-between gap-4",
      },
      h(
        "div",
        { className: "min-w-0" },
        h(
          "p",
          {
            className: `text-[11px] font-bold uppercase tracking-wider ${
              dark ? "text-teal-300" : "text-[#0F4C4C]"
            }`,
          },
          "Consumption Trends"
        ),
        h(
          "h3",
          { className: "font-display text-lg font-bold text-slate-900 mt-0.5" },
          "Utility Meter Usage Over Time"
        ),
        h("p", { className: "text-xs text-slate-500 mt-0.5" }, headerSubtitle)
      ),
      summary.hasAnyData
        ? h(
            "div",
            { className: "flex flex-wrap items-center gap-2" },
            // Units vs Cost toggle
            h(
              "div",
              {
                className: `inline-flex items-center p-1 rounded-xl border ${
                  dark
                    ? "bg-slate-900 border-slate-700"
                    : "bg-[#F3F6F8] border-slate-200"
                }`,
              },
              h(
                "button",
                {
                  type: "button",
                  "aria-pressed": metric === "units",
                  onClick: () => updateMetric("units"),
                  className: pillBtnClass(metric === "units"),
                },
                "Units"
              ),
              h(
                "button",
                {
                  type: "button",
                  "aria-pressed": metric === "cost",
                  onClick: () => updateMetric("cost"),
                  className: pillBtnClass(metric === "cost"),
                },
                "Cost (₹)"
              )
            ),
            // Area vs Bar toggle
            h(
              "div",
              {
                className: `inline-flex items-center p-1 rounded-xl border ${
                  dark
                    ? "bg-slate-900 border-slate-700"
                    : "bg-[#F3F6F8] border-slate-200"
                }`,
              },
              h(
                "button",
                {
                  type: "button",
                  "aria-pressed": chartType === "area",
                  onClick: () => updateChartType("area"),
                  className: pillBtnClass(chartType === "area"),
                },
                "Area"
              ),
              h(
                "button",
                {
                  type: "button",
                  "aria-pressed": chartType === "bar",
                  onClick: () => updateChartType("bar"),
                  className: pillBtnClass(chartType === "bar"),
                },
                "Bar"
              )
            ),
            // Range selector
            h(
              "div",
              {
                className: `inline-flex items-center p-1 rounded-xl border ${
                  dark
                    ? "bg-slate-900 border-slate-700"
                    : "bg-[#F3F6F8] border-slate-200"
                }`,
              },
              [
                { id: "3", label: "3M" },
                { id: "6", label: "6M" },
                { id: "12", label: "12M" },
                { id: "all", label: "All" },
              ].map((opt) =>
                h(
                  "button",
                  {
                    key: opt.id,
                    type: "button",
                    "aria-pressed": range === opt.id,
                    onClick: () => updateRange(opt.id),
                    className: pillBtnClass(range === opt.id),
                  },
                  opt.label
                )
              )
            )
          )
        : null
    ),

    // Empty State
    !summary.hasAnyData
      ? h(
          "div",
          {
            className: `rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center space-y-2 ${
              dark
                ? "border-slate-700 bg-slate-900/50 text-slate-300"
                : "border-slate-200 bg-[#F3F6F8]/80 text-slate-600"
            }`,
          },
          h(
            "div",
            {
              className: `mx-auto h-11 w-11 rounded-2xl flex items-center justify-center ${
                dark ? "bg-teal-500/15 text-teal-300" : "bg-[#0F4C4C]/10 text-[#0F4C4C]"
              }`,
            },
            h(
              "svg",
              {
                xmlns: "http://www.w3.org/2000/svg",
                className: "h-5 w-5",
                viewBox: "0 0 24 24",
                fill: "none",
                stroke: "currentColor",
                strokeWidth: "2",
                strokeLinecap: "round",
                strokeLinejoin: "round",
              },
              h("path", { d: "M3 3v18h18" }),
              h("path", { d: "m19 9-5 5-4-4-3 3" })
            )
          ),
          h(
            "p",
            { className: "font-display text-sm font-bold text-slate-900" },
            "No utility trend data yet"
          ),
          h(
            "p",
            { className: "text-xs text-slate-500 max-w-md mx-auto" },
            "Once your Property Admin issues monthly bills with Electricity, PNG Gas, or Water readings, your consumption trend chart will appear here automatically."
          )
        )
      : h(
          React.Fragment,
          null,
          // Interactive KPI Filter Cards
          h(
            "div",
            { className: "grid grid-cols-1 sm:grid-cols-3 gap-3" },
            SERIES_META.map((meta) => {
              const st = summary.utilities[meta.key];
              const isSelected = effectiveSelectedUtility === meta.key;
              const color = dark ? meta.darkColor : meta.lightColor;
              const bg = dark ? meta.darkBg : meta.lightBg;
              const showFixedLabel = metric === "units" && st.isFixedChargeOnly;
              const latestVal = metric === "cost" ? st.latestCost : st.latestUnits;
              const avgVal = metric === "cost" ? st.avgCost : st.avgUnits;
              const pct = metric === "cost" ? st.deltaCostPct : st.deltaUnitsPct;
              const trend = metric === "cost" ? st.trendCost : st.trendUnits;

              const badgeCls =
                trend === "down"
                  ? dark
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-emerald-100 text-emerald-700"
                  : trend === "up"
                  ? dark
                    ? "bg-amber-500/20 text-amber-300"
                    : "bg-amber-100 text-amber-800"
                  : dark
                  ? "bg-slate-700 text-slate-300"
                  : "bg-slate-200 text-slate-600";

              return h(
                "button",
                {
                  key: meta.key,
                  type: "button",
                  disabled: !st.hasData,
                  "aria-pressed": isSelected,
                  onClick: () =>
                    updateSelectedUtility((curr) =>
                      curr === meta.key ? "all" : meta.key
                    ),
                  className: `text-left rounded-2xl border p-3.5 transition ${
                    !st.hasData
                      ? dark
                        ? "opacity-50 cursor-not-allowed border-slate-800 bg-slate-900/40"
                        : "opacity-55 cursor-not-allowed border-slate-200 bg-[#F3F6F8]"
                      : isSelected
                      ? dark
                        ? "border-teal-400 bg-slate-800/90 shadow-sm cursor-pointer"
                        : "border-[#0F4C4C] bg-[#F3F6F8] shadow-sm cursor-pointer"
                      : dark
                      ? "border-slate-700 bg-slate-900/60 hover:border-slate-600 cursor-pointer"
                      : "border-slate-200 bg-[#F3F6F8]/70 hover:bg-slate-100 cursor-pointer"
                  }`,
                },
                h(
                  "div",
                  { className: "flex items-center justify-between gap-2" },
                  h(
                    "span",
                    {
                      className: `inline-flex items-center gap-1.5 text-xs font-bold ${
                        dark ? "text-slate-100" : "text-slate-800"
                      }`,
                    },
                    h("span", {
                      className: "h-2.5 w-2.5 rounded-full shrink-0",
                      style: { backgroundColor: color },
                    }),
                    meta.label
                  ),
                  !showFixedLabel && pct !== null && st.hasData
                    ? h(
                        "span",
                        {
                          className: `px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${badgeCls}`,
                        },
                        `${pct > 0 ? "+" : ""}${pct}%`
                      )
                    : st.hasData
                    ? h(
                        "span",
                        {
                          className: "text-[10px] font-semibold px-1.5 py-0.5 rounded-md",
                          style: { backgroundColor: bg, color },
                        },
                        showFixedLabel ? "Fixed" : "Active"
                      )
                    : h("span", { className: "text-[10px] text-slate-400" }, "No data")
                ),
                h(
                  "p",
                  {
                    className: `font-mono text-lg font-bold mt-2 tabular-nums leading-none ${
                      dark ? "text-white" : "text-slate-900"
                    }`,
                  },
                  !st.hasData
                    ? "—"
                    : showFixedLabel
                    ? formatUtilityTooltipValue(st.latestCost, "cost")
                    : formatUtilityTooltipValue(latestVal, metric)
                ),
                h(
                  "p",
                  { className: "text-[11px] text-slate-500 mt-1" },
                  !st.hasData
                    ? "Not billed in selected range"
                    : showFixedLabel
                    ? `Fixed · Avg ${formatUtilityTooltipValue(st.avgCost, "cost")} / mo`
                    : `Avg ${formatUtilityTooltipValue(avgVal, metric)} / mo`
                )
              );
            })
          ),

          // Recharts Visualization Canvas
          h(
            "div",
            { className: "w-full min-w-0 h-[260px] sm:h-[310px]" },
            h(
              ResponsiveContainer,
              { width: "100%", height: "100%", minWidth: 0 },
              chartType === "area"
                ? h(
                    AreaChart,
                    {
                      data: series,
                      margin: { top: 14, right: 20, left: -4, bottom: 6 },
                    },
                    h(
                      "defs",
                      null,
                      visibleMeta.map((meta) => {
                        const color = dark ? meta.darkColor : meta.lightColor;
                        return h(
                          "linearGradient",
                          {
                            key: `grad-${meta.key}`,
                            id: `kh-grad-${meta.key}`,
                            x1: "0",
                            y1: "0",
                            x2: "0",
                            y2: "1",
                          },
                          h("stop", { offset: "5%", stopColor: color, stopOpacity: 0.34 }),
                          h("stop", { offset: "95%", stopColor: color, stopOpacity: 0.02 })
                        );
                      })
                    ),
                    h(CartesianGrid, {
                      strokeDasharray: "4 4",
                      vertical: false,
                      stroke: gridColor,
                    }),
                    h(XAxis, {
                      dataKey: "month",
                      tick: {
                        fill: axisColor,
                        fontSize: 11,
                        fontFamily: "JetBrains Mono, monospace",
                      },
                      axisLine: false,
                      tickLine: false,
                      minTickGap: 14,
                      padding: { left: 12, right: 14 },
                      dy: 6,
                    }),
                    h(YAxis, {
                      tick: {
                        fill: axisColor,
                        fontSize: 11,
                        fontFamily: "JetBrains Mono, monospace",
                      },
                      tickFormatter: (v) => formatUtilityAxisValue(v, metric),
                      axisLine: false,
                      tickLine: false,
                      width: 52,
                    }),
                    h(Tooltip, {
                      content: h(CustomTooltip, { metric, dark }),
                      cursor: {
                        stroke: dark
                          ? "rgba(94, 234, 212, 0.35)"
                          : "rgba(15, 76, 76, 0.25)",
                        strokeWidth: 1,
                        strokeDasharray: "4 4",
                      },
                    }),
                    visibleMeta.map((meta) => {
                      const color = dark ? meta.darkColor : meta.lightColor;
                      return h(Area, {
                        key: meta.key,
                        type: "monotone",
                        dataKey: metric === "cost" ? meta.costKey : meta.unitsKey,
                        name: meta.label,
                        stroke: color,
                        strokeWidth: 2.5,
                        fill: `url(#kh-grad-${meta.key})`,
                        isAnimationActive: false,
                        dot: {
                          r: areaDotRadius,
                          strokeWidth: 2,
                          stroke: color,
                          fill: dotBg,
                        },
                        activeDot: {
                          r: 6,
                          strokeWidth: 2.5,
                          stroke: dotBg,
                          fill: color,
                        },
                      });
                    })
                  )
                : h(
                    BarChart,
                    {
                      data: series,
                      margin: { top: 14, right: 16, left: -4, bottom: 6 },
                      barGap: 4,
                    },
                    h(CartesianGrid, {
                      strokeDasharray: "4 4",
                      vertical: false,
                      stroke: gridColor,
                    }),
                    h(XAxis, {
                      dataKey: "month",
                      tick: {
                        fill: axisColor,
                        fontSize: 11,
                        fontFamily: "JetBrains Mono, monospace",
                      },
                      axisLine: false,
                      tickLine: false,
                      minTickGap: 14,
                      padding: { left: 10, right: 10 },
                      dy: 6,
                    }),
                    h(YAxis, {
                      tick: {
                        fill: axisColor,
                        fontSize: 11,
                        fontFamily: "JetBrains Mono, monospace",
                      },
                      tickFormatter: (v) => formatUtilityAxisValue(v, metric),
                      axisLine: false,
                      tickLine: false,
                      width: 52,
                    }),
                    h(Tooltip, {
                      content: h(CustomTooltip, { metric, dark }),
                      cursor: {
                        fill: dark
                          ? "rgba(148, 163, 184, 0.08)"
                          : "rgba(15, 76, 76, 0.05)",
                      },
                    }),
                    visibleMeta.map((meta) => {
                      const color = dark ? meta.darkColor : meta.lightColor;
                      return h(Bar, {
                        key: meta.key,
                        dataKey: metric === "cost" ? meta.costKey : meta.unitsKey,
                        name: meta.label,
                        fill: color,
                        radius: [7, 7, 0, 0],
                        maxBarSize: 34,
                        isAnimationActive: false,
                      });
                    })
                  )
            )
          ),

          // Footer hint
          h(
            "div",
            {
              className:
                "flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500",
            },
            h(
              "span",
              null,
              effectiveSelectedUtility === "all"
                ? "Tip: Click any utility card above to isolate its trend."
                : `Isolated view: ${
                    SERIES_META.find((m) => m.key === effectiveSelectedUtility)
                      ?.label || ""
                  }`
            ),
            effectiveSelectedUtility !== "all"
              ? h(
                  "button",
                  {
                    type: "button",
                    onClick: () => updateSelectedUtility("all"),
                    className: `font-semibold hover:underline cursor-pointer ${
                      dark ? "text-teal-300" : "text-[#0F4C4C]"
                    }`,
                  },
                  "Show all utilities"
                )
              : null
          )
        )
  );
}

export function unmountMeterConsumptionChart() {
  if (activeThemeObserver) {
    try {
      activeThemeObserver.disconnect();
    } catch (_) {}
    activeThemeObserver = null;
  }
  if (activeChartRoot) {
    try {
      activeChartRoot.unmount();
    } catch (_) {}
    activeChartRoot = null;
  }
  activeContainer = null;
}

export function mountMeterConsumptionChart(
  elementId = "kh-meter-trend-chart-root",
  bills = []
) {
  const el = document.getElementById(elementId);
  if (!el) {
    unmountMeterConsumptionChart();
    return false;
  }
  if (!window.React || !window.ReactDOM || !window.Recharts) {
    return false;
  }

  const normalizedBills = Array.isArray(bills) ? bills : [];

  if (activeChartRoot && activeContainer === el && el.isConnected) {
    activeChartRoot.render(
      window.React.createElement(MeterConsumptionTrendCard, {
        bills: normalizedBills,
      })
    );
    return true;
  }

  unmountMeterConsumptionChart();

  activeContainer = el;
  activeChartRoot = window.ReactDOM.createRoot(el);
  activeChartRoot.render(
    window.React.createElement(MeterConsumptionTrendCard, {
      bills: normalizedBills,
    })
  );
  return true;
}
