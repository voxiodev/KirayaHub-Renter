
import { PAYMENT_ROSE_CELEBRATED_KEY } from "./config.js";
import { esc } from "./utils.js";
import { state } from "./state-router.js";
import { registerSessionCleanup } from "./auth-session.js";

/* ======================================================================
 * PAYMENT ROSE STATE CALCULATOR & CURRENCY FORMATTER
 * ==================================================================== */
export function toSafeNonNegativeNumber(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n;
}

export function formatRoseINR(val) {
  const n = Number.isFinite(val) ? val : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n);
}

export function computePaymentRoseState(latestBill) {
  const rawTotal = latestBill?.grandTotalBilled ?? latestBill?.totalBill ?? 0;
  const rawPaid = latestBill?.totalAmountPaid ?? latestBill?.paidAmount;
  const rawBalance = latestBill?.closingBalance ?? latestBill?.balanceDue;

  const totalBill = toSafeNonNegativeNumber(rawTotal);

  let paidAmount;
  if (rawPaid !== undefined && rawPaid !== null && rawPaid !== "") {
    paidAmount = toSafeNonNegativeNumber(rawPaid);
  } else if (rawBalance !== undefined && rawBalance !== null && rawBalance !== "") {
    const bal = Number(rawBalance);
    paidAmount = Number.isFinite(bal) ? Math.max(0, totalBill - bal) : 0;
  } else {
    paidAmount = 0;
  }

  const totalFmt = formatRoseINR(totalBill);
  const paidFmt = formatRoseINR(paidAmount);

  if (totalBill <= 0) {
    if (paidAmount > 0) {
      return {
        stage: 5,
        totalBill: 0,
        paidAmount,
        extraAmount: paidAmount,
        rawPercent: 100,
        displayPercent: 100,
        barPercent: 100,
        advancePercent: 100,
        pillLabel: "Royal Gold Bloom",
        stageTag: "OVERPAID / ADVANCE",
        headline: "100% Bloomed — Royal Advance Paid!",
        subtext: `You paid ${paidFmt} of ${totalFmt} (+${paidFmt} Advance). Extra amount credited to next month!`,
        accentColor: "#f59e0b",
        barGradient: "linear-gradient(90deg, #d97706 0%, #f59e0b 55%, #fde047 100%)",
        tagColorClass: "text-amber-300",
        footerAccentClass: "text-amber-300",
        isRoyalGold: true,
        isZeroBillFallback: true,
      };
    }

    return {
      stage: 4,
      totalBill: 0,
      paidAmount: 0,
      extraAmount: 0,
      rawPercent: 100,
      displayPercent: 100,
      barPercent: 100,
      advancePercent: 0,
      pillLabel: "Fully Bloomed!",
      stageTag: "FULLY PAID",
      headline: "100% Bloomed — Rent Fully Paid!",
      subtext: latestBill
        ? `You paid ${paidFmt} of ${totalFmt}. Your rose is fully bloomed & healthy! Thank you.`
        : "No pending bill due right now. Your rose is fully bloomed & healthy!",
      accentColor: "#10b981",
      barGradient: "linear-gradient(90deg, #059669 0%, #10b981 55%, #34d399 100%)",
      tagColorClass: "text-emerald-300",
      footerAccentClass: "text-emerald-300",
      isRoyalGold: false,
      isZeroBillFallback: true,
    };
  }

  const rawPercent = (paidAmount / totalBill) * 100;

  if (paidAmount <= 0) {
    return {
      stage: 1,
      totalBill,
      paidAmount: 0,
      extraAmount: 0,
      rawPercent: 0,
      displayPercent: 0,
      barPercent: 0,
      advancePercent: 0,
      pillLabel: "Wilted",
      stageTag: "UNPAID / DUE",
      headline: "0% Bloomed — Rent Unpaid",
      subtext: `You paid ${formatRoseINR(0)} of ${totalFmt}. Water your rose by paying rent!`,
      accentColor: "#9ca3af",
      barGradient: "linear-gradient(90deg, #6b7280 0%, #9ca3af 100%)",
      tagColorClass: "text-slate-300",
      footerAccentClass: "text-slate-300",
      isRoyalGold: false,
      isZeroBillFallback: false,
    };
  }

  if (paidAmount > totalBill) {
    const extraAmount = Math.round((paidAmount - totalBill) * 100) / 100;
    const displayPercent = Math.max(101, Math.round(rawPercent));
    const advancePercent = Math.max(1, displayPercent - 100);
    return {
      stage: 5,
      totalBill,
      paidAmount,
      extraAmount,
      rawPercent,
      displayPercent,
      barPercent: 100,
      advancePercent,
      pillLabel: "Royal Gold Bloom",
      stageTag: "OVERPAID / ADVANCE",
      headline: `${displayPercent}% Bloomed — Royal Advance Paid!`,
      subtext: `You paid ${paidFmt} of ${totalFmt} (+${formatRoseINR(extraAmount)} Advance). Extra amount credited to next month!`,
      accentColor: "#f59e0b",
      barGradient: "linear-gradient(90deg, #d97706 0%, #f59e0b 55%, #fde047 100%)",
      tagColorClass: "text-amber-300",
      footerAccentClass: "text-amber-300",
      isRoyalGold: true,
      isZeroBillFallback: false,
    };
  }

  if (paidAmount === totalBill || rawPercent >= 100) {
    return {
      stage: 4,
      totalBill,
      paidAmount,
      extraAmount: 0,
      rawPercent: 100,
      displayPercent: 100,
      barPercent: 100,
      advancePercent: 0,
      pillLabel: "Fully Bloomed!",
      stageTag: "FULLY PAID",
      headline: "100% Bloomed — Rent Fully Paid!",
      subtext: `You paid ${paidFmt} of ${totalFmt}. Your rose is fully bloomed & healthy! Thank you.`,
      accentColor: "#10b981",
      barGradient: "linear-gradient(90deg, #059669 0%, #10b981 55%, #34d399 100%)",
      tagColorClass: "text-emerald-300",
      footerAccentClass: "text-emerald-300",
      isRoyalGold: false,
      isZeroBillFallback: false,
    };
  }

  if (rawPercent < 50) {
    const displayPercent = Math.min(49, Math.max(1, Math.round(rawPercent)));
    return {
      stage: 2,
      totalBill,
      paidAmount,
      extraAmount: 0,
      rawPercent,
      displayPercent,
      barPercent: displayPercent,
      advancePercent: 0,
      pillLabel: "Budding",
      stageTag: "PARTIAL PAYMENT",
      headline: `${displayPercent}% Bloomed — Budding Rose`,
      subtext: `You paid ${paidFmt} of ${totalFmt}. Budding — first payment made!`,
      accentColor: "#f472b6",
      barGradient: "linear-gradient(90deg, #ec4899 0%, #f472b6 60%, #f9a8d4 100%)",
      tagColorClass: "text-pink-300",
      footerAccentClass: "text-pink-300",
      isRoyalGold: false,
      isZeroBillFallback: false,
    };
  }

  const displayPercent = Math.min(99, Math.max(50, Math.round(rawPercent)));
  return {
    stage: 3,
    totalBill,
    paidAmount,
    extraAmount: 0,
    rawPercent,
    displayPercent,
    barPercent: displayPercent,
    advancePercent: 0,
    pillLabel: "Half-Bloomed",
    stageTag: "OVER HALF PAID",
    headline: `${displayPercent}% Bloomed — Almost There!`,
    subtext: `You paid ${paidFmt} of ${totalFmt}. Half-bloomed — almost there!`,
    accentColor: "#e11d48",
    barGradient: "linear-gradient(90deg, #be123c 0%, #e11d48 55%, #fb7185 100%)",
    tagColorClass: "text-rose-300",
    footerAccentClass: "text-rose-300",
    isRoyalGold: false,
    isZeroBillFallback: false,
  };
}

/* ======================================================================
 * 5-STAGE INLINE VECTOR SVG GENERATOR
 * ==================================================================== */
export function renderPaymentRoseSvg(stage, uidPrefix = "rose") {
  const id = (name) => `${uidPrefix}_${name}_${stage}`;

  if (stage === 1) {
    return `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112" class="h-20 w-20 sm:h-24 sm:w-24 kh-rose-svg kh-rose-stage-1" role="img" aria-label="Wilted rose illustration">
        <defs>
          <linearGradient id="${id("stem")}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#8b8378"/>
            <stop offset="100%" stop-color="#57534e"/>
          </linearGradient>
          <linearGradient id="${id("petal")}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#b8b2aa"/>
            <stop offset="55%" stop-color="#9ca3af"/>
            <stop offset="100%" stop-color="#6b6560"/>
          </linearGradient>
          <linearGradient id="${id("petalDark")}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#78716c"/>
            <stop offset="100%" stop-color="#44403c"/>
          </linearGradient>
          <linearGradient id="${id("leaf")}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#8c8376"/>
            <stop offset="100%" stop-color="#57534e"/>
          </linearGradient>
        </defs>
        <path d="M52 104 C50 82, 46 58, 52 38 C56 26, 68 24, 72 34" fill="none" stroke="url(#${id("stem")})" stroke-width="4.2" stroke-linecap="round"/>
        <path d="M49 66 C34 62, 22 72, 18 86 C29 85, 42 78, 49 66 Z" fill="url(#${id("leaf")})" stroke="#44403c" stroke-width="0.9"/>
        <path d="M47 67 C36 72, 28 78, 21 84" fill="none" stroke="#a8a29e" stroke-width="0.8" opacity="0.5"/>
        <path d="M51 74 C63 72, 74 82, 75 94 C64 92, 54 84, 51 74 Z" fill="url(#${id("leaf")})" stroke="#44403c" stroke-width="0.9"/>
        <g transform="translate(73 42) rotate(26)">
          <g class="kh-rose-head-droop">
          <path d="M-8 -10 C-4 -16, 4 -16, 8 -10 L4 -2 L-4 -2 Z" fill="#6b6560"/>
          <path d="M-10 -8 C-14 -2, -12 5, -7 7" fill="none" stroke="#57534e" stroke-width="2" stroke-linecap="round"/>
          <path d="M10 -8 C14 -2, 12 5, 7 7" fill="none" stroke="#57534e" stroke-width="2" stroke-linecap="round"/>
          <path d="M-12 -5 C-20 4, -18 18, -8 22 C-4 14, -4 3, -7 -5 Z" fill="url(#${id("petalDark")})" stroke="#44403c" stroke-width="0.8"/>
          <path d="M12 -5 C20 4, 18 18, 8 22 C4 14, 4 3, 7 -5 Z" fill="url(#${id("petalDark")})" stroke="#44403c" stroke-width="0.8"/>
          <path d="M-9 -6 C-13 5, -9 20, 0 24 C9 20, 13 5, 9 -6 Z" fill="url(#${id("petal")})" stroke="#52525b" stroke-width="0.9"/>
          <path d="M-5 -4 C-7 5, -4 14, 0 18 C4 14, 7 5, 5 -4 Z" fill="#a8a29e" opacity="0.85"/>
          <path d="M-2 2 C0 8, 2 12, 0 16" fill="none" stroke="#57534e" stroke-width="1"/>
          </g>
        </g>
        <ellipse cx="34" cy="99" rx="5.5" ry="2.4" transform="rotate(-14 34 99)" fill="#78716c" opacity="0.7"/>
      </svg>
    `;
  }

  if (stage === 2) {
    return `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112" class="h-20 w-20 sm:h-24 sm:w-24 kh-rose-svg kh-rose-stage-2" role="img" aria-label="Budding pink rose illustration">
        <defs>
          <radialGradient id="${id("glow")}" cx="50%" cy="40%" r="48%">
            <stop offset="0%" stop-color="#f472b6" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="#f472b6" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="${id("stem")}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#4ade80"/>
            <stop offset="100%" stop-color="#15803d"/>
          </linearGradient>
          <linearGradient id="${id("budOuter")}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fbcfe8"/>
            <stop offset="50%" stop-color="#f472b6"/>
            <stop offset="100%" stop-color="#db2777"/>
          </linearGradient>
          <linearGradient id="${id("budInner")}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#fdf2f8"/>
            <stop offset="100%" stop-color="#f472b6"/>
          </linearGradient>
          <linearGradient id="${id("leaf")}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#4ade80"/>
            <stop offset="100%" stop-color="#166534"/>
          </linearGradient>
        </defs>
        <circle class="kh-rose-halo" cx="56" cy="46" r="40" fill="url(#${id("glow")})"/>
        <circle class="kh-rose-shockwave kh-rose-shockwave-1" cx="56" cy="42" r="18" fill="none" stroke="#f9a8d4" stroke-width="1.6"/>
        <path d="M56 104 C56 85, 57 68, 56 50" fill="none" stroke="url(#${id("stem")})" stroke-width="4.2" stroke-linecap="round"/>
        <g class="kh-rose-leaves">
          <path d="M55 78 C40 73, 27 65, 22 54 C35 55, 48 63, 55 78 Z" fill="url(#${id("leaf")})" stroke="#14532d" stroke-width="0.9"/>
          <path d="M54 77 C42 70, 32 63, 25 56" fill="none" stroke="#bbf7d0" stroke-width="0.9" opacity="0.65"/>
          <path d="M57 84 C72 80, 84 72, 90 61 C76 62, 64 70, 57 84 Z" fill="url(#${id("leaf")})" stroke="#14532d" stroke-width="0.9"/>
          <path d="M58 83 C70 76, 79 69, 86 63" fill="none" stroke="#bbf7d0" stroke-width="0.9" opacity="0.65"/>
        </g>
        <g transform="translate(56 42)">
          <g class="kh-rose-bloom-group">
          <path class="kh-rose-petal-outer" d="M0 -24 C10 -18, 15 -4, 12 10 C6 15, -6 15, -12 10 C-15 -4, -10 -18, 0 -24 Z" fill="url(#${id("budOuter")})" stroke="#be185d" stroke-width="0.8"/>
          <path class="kh-rose-petal-mid" d="M-2 -22 C-11 -14, -12 1, -4 11 C2 6, 4 -10, -2 -22 Z" fill="url(#${id("budInner")})" opacity="0.92"/>
          <path class="kh-rose-petal-inner" d="M4 -20 C12 -11, 12 2, 4 11 C-2 5, -3 -9, 4 -20 Z" fill="url(#${id("budOuter")})" opacity="0.9"/>
          <path class="kh-rose-petal-swirl" d="M-4 -14 C0 -19, 6 -16, 4 -10 C2 -6, -3 -7, -2 -11" fill="none" stroke="#9d174d" stroke-width="1.2" stroke-linecap="round"/>
          <path d="M-11 8 C-7 16, 7 16, 11 8 C6 11, -6 11, -11 8 Z" fill="#15803d"/>
          <path d="M-9 10 C-15 3, -15 -5, -11 -10 C-11 -2, -8 4, -4 9 Z" fill="#22c55e" stroke="#14532d" stroke-width="0.7"/>
          <path d="M9 10 C15 3, 15 -5, 11 -10 C11 -2, 8 4, 4 9 Z" fill="#22c55e" stroke="#14532d" stroke-width="0.7"/>
          <path d="M0 14 C-4 10, -4 4, 0 1 C4 4, 4 10, 0 14 Z" fill="#16a34a"/>
          </g>
        </g>
      </svg>
    `;
  }

  if (stage === 3) {
    return `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112" class="h-20 w-20 sm:h-24 sm:w-24 kh-rose-svg kh-rose-stage-3" role="img" aria-label="Half-bloomed rose-pink flower illustration">
        <defs>
          <radialGradient id="${id("glow")}" cx="50%" cy="42%" r="48%">
            <stop offset="0%" stop-color="#fb7185" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#e11d48" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="${id("stem")}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#34d399"/>
            <stop offset="100%" stop-color="#047857"/>
          </linearGradient>
          <linearGradient id="${id("outer")}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fda4af"/>
            <stop offset="50%" stop-color="#e11d48"/>
            <stop offset="100%" stop-color="#9f1239"/>
          </linearGradient>
          <linearGradient id="${id("mid")}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#fecdd3"/>
            <stop offset="45%" stop-color="#f43f5e"/>
            <stop offset="100%" stop-color="#be123c"/>
          </linearGradient>
          <linearGradient id="${id("leaf")}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#34d399"/>
            <stop offset="100%" stop-color="#065f46"/>
          </linearGradient>
        </defs>
        <circle class="kh-rose-halo" cx="56" cy="46" r="42" fill="url(#${id("glow")})"/>
        <circle class="kh-rose-shockwave kh-rose-shockwave-1" cx="56" cy="45" r="20" fill="none" stroke="#fda4af" stroke-width="1.6"/>
        <path d="M56 105 L56 62" stroke="url(#${id("stem")})" stroke-width="4.2" stroke-linecap="round"/>
        <g class="kh-rose-leaves">
          <path d="M55 82 C38 78, 22 69, 17 57 C32 57, 46 66, 55 82 Z" fill="url(#${id("leaf")})" stroke="#064e3b" stroke-width="0.9"/>
          <path d="M54 81 C41 73, 30 66, 20 59" fill="none" stroke="#a7f3d0" stroke-width="0.9" opacity="0.6"/>
          <path d="M57 86 C74 82, 89 72, 95 60 C80 60, 66 69, 57 86 Z" fill="url(#${id("leaf")})" stroke="#064e3b" stroke-width="0.9"/>
          <path d="M58 85 C71 77, 82 70, 91 62" fill="none" stroke="#a7f3d0" stroke-width="0.9" opacity="0.6"/>
        </g>
        <g transform="translate(56 45)">
          <g class="kh-rose-bloom-group">
          <path class="kh-rose-petal-outer" d="M-24 -6 C-28 -18, -14 -28, 0 -24 C14 -28, 28 -18, 24 -6 C27 8, 15 19, 0 18 C-15 19, -27 8, -24 -6 Z" fill="url(#${id("outer")})" stroke="#881337" stroke-width="0.8"/>
          <path class="kh-rose-petal-mid" d="M-22 0 C-24 -12, -13 -20, -2 -14 C-4 2, -10 14, -22 0 Z" fill="url(#${id("mid")})" stroke="#9f1239" stroke-width="0.7"/>
          <path class="kh-rose-petal-mid" d="M22 0 C24 -12, 13 -20, 2 -14 C4 2, 10 14, 22 0 Z" fill="url(#${id("mid")})" stroke="#9f1239" stroke-width="0.7"/>
          <path class="kh-rose-petal-inner" d="M-16 4 C-14 -10, -4 -18, 0 -18 C4 -18, 14 -10, 16 4 C10 16, -10 16, -16 4 Z" fill="url(#${id("mid")})" stroke="#9f1239" stroke-width="0.8"/>
          <path class="kh-rose-petal-core" d="M-10 -2 C-9 -12, 9 -12, 10 -2 C8 8, -8 8, -10 -2 Z" fill="#e11d48" stroke="#881337" stroke-width="0.7"/>
          <path class="kh-rose-petal-swirl" d="M-6 -4 C-3 -10, 6 -9, 6 -3 C6 3, -3 5, -5 0 C-6 -3, 0 -6, 2 -3 C3 -1, 0 1, -1 -1" fill="none" stroke="#ffe4e6" stroke-width="1.35" stroke-linecap="round" opacity="0.9"/>
          <path d="M-12 14 C-5 20, 5 20, 12 14 C5 16, -5 16, -12 14 Z" fill="#10b981"/>
          </g>
        </g>
      </svg>
    `;
  }

  if (stage === 4) {
    return `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112" class="h-20 w-20 sm:h-24 sm:w-24 kh-rose-svg kh-rose-stage-4" role="img" aria-label="Fully bloomed crimson red rose illustration">
        <defs>
          <radialGradient id="${id("glow")}" cx="50%" cy="48%" r="48%">
            <stop offset="0%" stop-color="#ef4444" stop-opacity="0.42"/>
            <stop offset="60%" stop-color="#10b981" stop-opacity="0.18"/>
            <stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="${id("petalOut")}" cx="45%" cy="30%" r="70%">
            <stop offset="0%" stop-color="#f87171"/>
            <stop offset="45%" stop-color="#dc2626"/>
            <stop offset="100%" stop-color="#7f1d1d"/>
          </radialGradient>
          <radialGradient id="${id("petalMid")}" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#fca5a5"/>
            <stop offset="40%" stop-color="#ef4444"/>
            <stop offset="100%" stop-color="#991b1b"/>
          </radialGradient>
          <linearGradient id="${id("leaf")}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#34d399"/>
            <stop offset="55%" stop-color="#10b981"/>
            <stop offset="100%" stop-color="#065f46"/>
          </linearGradient>
        </defs>
        <circle class="kh-rose-halo" cx="56" cy="54" r="48" fill="url(#${id("glow")})"/>
        <circle class="kh-rose-shockwave kh-rose-shockwave-1" cx="56" cy="51" r="22" fill="none" stroke="#6ee7b7" stroke-width="2"/>
        <circle class="kh-rose-shockwave kh-rose-shockwave-2" cx="56" cy="51" r="22" fill="none" stroke="#fda4af" stroke-width="1.5"/>
        <g class="kh-rose-leaves">
          <path d="M56 58 C34 58, 17 65, 11 78 C27 81, 45 74, 56 58 Z" fill="url(#${id("leaf")})" stroke="#064e3b" stroke-width="0.9"/>
          <path d="M56 58 C78 58, 95 65, 101 78 C85 81, 67 74, 56 58 Z" fill="url(#${id("leaf")})" stroke="#064e3b" stroke-width="0.9"/>
          <path d="M56 62 C44 76, 36 90, 38 102 C50 96, 56 80, 56 62 Z" fill="url(#${id("leaf")})" stroke="#064e3b" stroke-width="0.9"/>
          <path d="M56 62 C68 76, 76 90, 74 102 C62 96, 56 80, 56 62 Z" fill="url(#${id("leaf")})" stroke="#064e3b" stroke-width="0.9"/>
          <path d="M54 58 C36 42, 22 36, 12 41 C21 53, 37 59, 54 58 Z" fill="url(#${id("leaf")})" stroke="#064e3b" stroke-width="0.9"/>
          <path d="M58 58 C76 42, 90 36, 100 41 C91 53, 75 59, 58 58 Z" fill="url(#${id("leaf")})" stroke="#064e3b" stroke-width="0.9"/>
        </g>
        <g transform="translate(56 51)">
          <g class="kh-rose-bloom-group">
          <path class="kh-rose-petal-outer" d="M0 -34 C14 -37, 26 -26, 26 -12 C37 -4, 36 14, 24 22 C20 34, 6 38, 0 32 C-6 38, -20 34, -24 22 C-36 14, -37 -4, -26 -12 C-26 -26, -14 -37, 0 -34 Z" fill="url(#${id("petalOut")})" stroke="#7f1d1d" stroke-width="0.9"/>
          <path class="kh-rose-petal-mid" d="M-24 -8 C-26 -22, -10 -30, 0 -24 C10 -30, 26 -22, 24 -8 C31 4, 21 22, 9 24 C0 29, -9 24, -9 24 C-21 22, -31 4, -24 -8 Z" fill="url(#${id("petalMid")})" stroke="#7f1d1d" stroke-width="0.8"/>
          <path class="kh-rose-petal-inner" d="M-18 -4 C-19 -17, -6 -22, 0 -17 C6 -22, 19 -17, 18 -4 C22 8, 12 19, 0 18 C-12 19, -22 8, -18 -4 Z" fill="url(#${id("petalOut")})" stroke="#991b1b" stroke-width="0.8"/>
          <path class="kh-rose-petal-core" d="M-12 -2 C-12 -13, 12 -13, 12 -2 C13 9, -13 9, -12 -2 Z" fill="url(#${id("petalMid")})" stroke="#7f1d1d" stroke-width="0.7"/>
          <path class="kh-rose-petal-swirl" d="M-8 -4 C-4 -11, 8 -10, 9 -2 C9 6, -4 9, -7 2 C-9 -4, 1 -8, 4 -3 C6 1, 0 4, -2 1 C-3 -1, 0 -3, 1 -1" fill="none" stroke="#fecaca" stroke-width="1.35" stroke-linecap="round" opacity="0.88"/>
          <path class="kh-rose-petal-swirl" d="M-20 -12 C-14 -19, -4 -21, 3 -19" fill="none" stroke="#fecaca" stroke-width="1" stroke-linecap="round" opacity="0.55"/>
          <path class="kh-rose-petal-swirl" d="M12 -18 C20 -14, 24 -5, 22 4" fill="none" stroke="#fecaca" stroke-width="1" stroke-linecap="round" opacity="0.5"/>
          </g>
        </g>
        <g class="kh-rose-sparkle" fill="#fde68a">
          <path class="kh-rose-star-1" d="M22 22 L23.4 25.6 L27 27 L23.4 28.4 L22 32 L20.6 28.4 L17 27 L20.6 25.6 Z" opacity="0.85"/>
          <path class="kh-rose-star-2" d="M90 25 L91 27.6 L93.6 28.6 L91 29.6 L90 32.2 L89 29.6 L86.4 28.6 L89 27.6 Z" opacity="0.75"/>
          <path class="kh-rose-star-3" d="M88 81 L89 83.4 L91.4 84.4 L89 85.4 L88 87.8 L87 85.4 L84.6 84.4 L87 83.4 Z" fill="#a7f3d0" opacity="0.8"/>
        </g>
      </svg>
    `;
  }

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112" class="h-20 w-20 sm:h-24 sm:w-24 kh-rose-svg kh-rose-stage-5" role="img" aria-label="Royal golden-edged crimson rose illustration">
      <defs>
        <radialGradient id="${id("goldHalo")}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#fde047" stop-opacity="0.56"/>
          <stop offset="55%" stop-color="#f59e0b" stop-opacity="0.24"/>
          <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="${id("goldEdge")}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fef08a"/>
          <stop offset="50%" stop-color="#f59e0b"/>
          <stop offset="100%" stop-color="#fde047"/>
        </linearGradient>
        <radialGradient id="${id("royalOut")}" cx="45%" cy="32%" r="70%">
          <stop offset="0%" stop-color="#ef4444"/>
          <stop offset="55%" stop-color="#b91c1c"/>
          <stop offset="100%" stop-color="#7f1d1d"/>
        </radialGradient>
        <radialGradient id="${id("royalMid")}" cx="50%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#f87171"/>
          <stop offset="45%" stop-color="#dc2626"/>
          <stop offset="100%" stop-color="#881337"/>
        </radialGradient>
        <linearGradient id="${id("leaf")}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#4ade80"/>
          <stop offset="55%" stop-color="#059669"/>
          <stop offset="100%" stop-color="#064e3b"/>
        </linearGradient>
      </defs>
      <circle class="kh-rose-halo" cx="56" cy="54" r="50" fill="url(#${id("goldHalo")})"/>
      <circle class="kh-rose-shockwave kh-rose-shockwave-1" cx="56" cy="51" r="22" fill="none" stroke="#fde047" stroke-width="2.1"/>
      <circle class="kh-rose-shockwave kh-rose-shockwave-2" cx="56" cy="51" r="22" fill="none" stroke="#fbbf24" stroke-width="1.5"/>
      <g class="kh-rose-leaves">
        <path d="M56 58 C34 58, 17 65, 11 78 C27 81, 45 74, 56 58 Z" fill="url(#${id("leaf")})" stroke="#fbbf24" stroke-width="0.85"/>
        <path d="M56 58 C78 58, 95 65, 101 78 C85 81, 67 74, 56 58 Z" fill="url(#${id("leaf")})" stroke="#fbbf24" stroke-width="0.85"/>
        <path d="M56 62 C44 76, 36 90, 38 102 C50 96, 56 80, 56 62 Z" fill="url(#${id("leaf")})" stroke="#fbbf24" stroke-width="0.85"/>
        <path d="M56 62 C68 76, 76 90, 74 102 C62 96, 56 80, 56 62 Z" fill="url(#${id("leaf")})" stroke="#fbbf24" stroke-width="0.85"/>
        <path d="M54 58 C36 42, 22 36, 12 41 C21 53, 37 59, 54 58 Z" fill="url(#${id("leaf")})" stroke="#fbbf24" stroke-width="0.85"/>
        <path d="M58 58 C76 42, 90 36, 100 41 C91 53, 75 59, 58 58 Z" fill="url(#${id("leaf")})" stroke="#fbbf24" stroke-width="0.85"/>
      </g>
      <g transform="translate(56 51)">
        <g class="kh-rose-bloom-group">
        <path class="kh-rose-petal-outer" d="M0 -34 C14 -37, 26 -26, 26 -12 C37 -4, 36 14, 24 22 C20 34, 6 38, 0 32 C-6 38, -20 34, -24 22 C-36 14, -37 -4, -26 -12 C-26 -26, -14 -37, 0 -34 Z" fill="url(#${id("royalOut")})" stroke="url(#${id("goldEdge")})" stroke-width="1.6"/>
        <path class="kh-rose-petal-mid" d="M-24 -8 C-26 -22, -10 -30, 0 -24 C10 -30, 26 -22, 24 -8 C31 4, 21 22, 9 24 C0 29, -9 24, -9 24 C-21 22, -31 4, -24 -8 Z" fill="url(#${id("royalMid")})" stroke="url(#${id("goldEdge")})" stroke-width="1.45"/>
        <path class="kh-rose-petal-inner" d="M-18 -4 C-19 -17, -6 -22, 0 -17 C6 -22, 19 -17, 18 -4 C22 8, 12 19, 0 18 C-12 19, -22 8, -18 -4 Z" fill="url(#${id("royalOut")})" stroke="url(#${id("goldEdge")})" stroke-width="1.35"/>
        <path class="kh-rose-petal-core" d="M-12 -2 C-12 -13, 12 -13, 12 -2 C13 9, -13 9, -12 -2 Z" fill="url(#${id("royalMid")})" stroke="#fde047" stroke-width="1.2"/>
        <path class="kh-rose-petal-swirl" d="M-8 -4 C-4 -11, 8 -10, 9 -2 C9 6, -4 9, -7 2 C-9 -4, 1 -8, 4 -3 C6 1, 0 4, -2 1 C-3 -1, 0 -3, 1 -1" fill="none" stroke="#fef08a" stroke-width="1.5" stroke-linecap="round"/>
        </g>
      </g>
      <g class="kh-rose-sparkle" fill="#fde047">
        <path class="kh-rose-star-1" d="M18 18 L20 23 L25 25 L20 27 L18 32 L16 27 L11 25 L16 23 Z"/>
        <path class="kh-rose-star-2" d="M93 17 L94.7 21.3 L99 23 L94.7 24.7 L93 29 L91.3 24.7 L87 23 L91.3 21.3 Z"/>
        <path class="kh-rose-star-3" d="M95 82 L96.2 85 L99.2 86.2 L96.2 87.4 L95 90.4 L93.8 87.4 L90.8 86.2 L93.8 85 Z" opacity="0.9"/>
        <circle class="kh-rose-star-2" cx="24" cy="88" r="2" fill="#fef08a" opacity="0.85"/>
        <circle class="kh-rose-star-1" cx="56" cy="9" r="1.8" fill="#fef08a" opacity="0.9"/>
        <circle class="kh-rose-star-3" cx="101" cy="52" r="1.6" fill="#fbbf24" opacity="0.85"/>
      </g>
    </svg>
  `;
}

/* ======================================================================
 * BLOOM TRANSITIONS & CANVAS PARTICLE CELEBRATION ENGINE
 * ==================================================================== */
export function buildRoseBillKey(latestBill) {
  if (!latestBill) return "zero_fallback";
  const id = String(latestBill.id || latestBill.billId || "").trim();
  const mk = String(latestBill.monthKey || latestBill.billingMonth || latestBill.billingDate || "").trim();
  const total = toSafeNonNegativeNumber(latestBill.grandTotalBilled ?? latestBill.totalBill ?? 0);
  return id || `${mk || "latest"}::${total}`;
}

export function evaluateRoseTransition(prevSnapshot, nextRose, billKey, celebratedKeys) {
  const stage = Number(nextRose?.stage || 1);
  const barPercent = Number(nextRose?.barPercent || 0);
  const isSettled = stage >= 4;
  const celebrationKey = `${billKey}::s${stage}`;
  const sameBill = Boolean(prevSnapshot && prevSnapshot.billKey === billKey);
  const didSettleNow = Boolean(
    prevSnapshot &&
      ((prevSnapshot.stage < 4 && stage >= 4) || (prevSnapshot.stage === 4 && stage === 5))
  );
  const isFirstSettledView = Boolean(
    isSettled && !(celebratedKeys && celebratedKeys.has(celebrationKey))
  );
  const shouldCelebrate = didSettleNow || isFirstSettledView;
  const didAdvancePartial = Boolean(
    prevSnapshot && prevSnapshot.stage < stage && stage > 1 && stage < 4
  );

  let animateFromPercent = barPercent;
  if (sameBill && Number.isFinite(prevSnapshot.barPercent) && prevSnapshot.barPercent !== barPercent) {
    animateFromPercent = prevSnapshot.barPercent;
  } else if (didSettleNow && prevSnapshot && Number.isFinite(prevSnapshot.barPercent)) {
    animateFromPercent = prevSnapshot.barPercent;
  } else if (shouldCelebrate && barPercent >= 100) {
    animateFromPercent = 62;
  } else if (didAdvancePartial) {
    animateFromPercent = Math.max(0, barPercent - 24);
  }

  const celebrationTier = shouldCelebrate
    ? stage === 5
      ? "royal"
      : "settled"
    : didAdvancePartial
    ? "progress"
    : "idle";

  return {
    isSettled,
    didSettleNow,
    isFirstSettledView,
    shouldCelebrate,
    didAdvancePartial,
    animateFromPercent,
    celebrationTier,
    celebrationKey,
  };
}

export function createRoseCelebrationParticles(originX, originY, width, height, tier, rng = Math.random) {
  const palettes = {
    settled: {
      petals: ["#ef4444", "#fb7185", "#fda4af", "#dc2626", "#f43f5e"],
      sparkles: ["#34d399", "#a7f3d0", "#fde68a", "#ffffff"],
      countPetals: 24,
      countSparkles: 26,
    },
    royal: {
      petals: ["#fde047", "#fbbf24", "#ef4444", "#fb7185", "#fef08a"],
      sparkles: ["#fef08a", "#fde047", "#f59e0b", "#ffffff", "#6ee7b7"],
      countPetals: 28,
      countSparkles: 32,
    },
    progress: {
      petals: ["#f472b6", "#fbcfe8", "#fb7185"],
      sparkles: ["#6ee7b7", "#fbcfe8", "#fffbeb"],
      countPetals: 10,
      countSparkles: 12,
    },
  };
  const pal = palettes[tier] || palettes.settled;
  const particles = [];

  for (let i = 0; i < pal.countPetals; i++) {
    const spreadAngle = -Math.PI * 0.88 + rng() * Math.PI * 1.56;
    const speed = (tier === "progress" ? 56 : 95) + rng() * (tier === "royal" ? 148 : 126);
    const maxLife = (tier === "progress" ? 1.25 : 1.85) + rng() * 0.95;
    const spawnDist = 14 + rng() * 18;
    particles.push({
      kind: "petal",
      x: originX + Math.cos(spreadAngle) * spawnDist,
      y: originY + Math.sin(spreadAngle) * spawnDist,
      vx: Math.cos(spreadAngle) * speed + (tier === "progress" ? 18 : 42 + rng() * 56),
      vy: Math.sin(spreadAngle) * speed - (26 + rng() * 34),
      size: 5.8 + rng() * 4.8,
      rotation: rng() * Math.PI * 2,
      vRot: (rng() - 0.5) * 4.4,
      tumble: rng() * Math.PI * 2,
      vTumble: 3.2 + rng() * 3.8,
      flutterFreq: 3.0 + rng() * 2.8,
      flutterAmp: 14 + rng() * 18,
      phase: rng() * Math.PI * 2,
      color: pal.petals[Math.floor(rng() * pal.petals.length)],
      age: 0,
      maxLife,
      alpha: 0.94,
      ambient: false,
    });
  }

  for (let i = 0; i < pal.countSparkles; i++) {
    const angle = rng() * Math.PI * 2;
    const speed = (tier === "progress" ? 48 : 78) + rng() * (tier === "royal" ? 172 : 146);
    const maxLife = (tier === "progress" ? 1.05 : 1.5) + rng() * 0.95;
    const isStar = rng() > 0.36;
    const spawnDist = 12 + rng() * 20;
    particles.push({
      kind: isStar ? "star" : "mote",
      x: originX + Math.cos(angle) * spawnDist,
      y: originY + Math.sin(angle) * spawnDist,
      vx: Math.cos(angle) * speed + (rng() > 0.3 ? 34 + rng() * 58 : 0),
      vy: Math.sin(angle) * speed - (12 + rng() * 22),
      size: isStar ? 3.8 + rng() * 4.0 : 2.1 + rng() * 2.4,
      rotation: rng() * Math.PI,
      vRot: (rng() - 0.5) * 2.8,
      tumble: 0,
      vTumble: 0,
      flutterFreq: 4 + rng() * 4,
      flutterAmp: 6 + rng() * 8,
      phase: rng() * Math.PI * 2,
      color: pal.sparkles[Math.floor(rng() * pal.sparkles.length)],
      age: 0,
      maxLife,
      alpha: 0.98,
      ambient: false,
    });
  }

  particles.push({
    kind: "ring",
    x: originX,
    y: originY,
    vx: 0,
    vy: 0,
    size: 18,
    maxRadius: Math.min(Math.max(width * 0.42, 108), 192),
    rotation: 0,
    vRot: 0,
    tumble: 0,
    vTumble: 0,
    flutterFreq: 0,
    flutterAmp: 0,
    phase: 0,
    color: tier === "royal" ? "#fde047" : tier === "progress" ? "#f9a8d4" : "#34d399",
    age: 0,
    maxLife: tier === "progress" ? 0.78 : 1.12,
    alpha: 0.68,
    ambient: false,
  });

  if (tier !== "progress") {
    particles.push({
      kind: "ring",
      x: originX,
      y: originY,
      vx: 0,
      vy: 0,
      size: 10,
      maxRadius: Math.min(Math.max(width * 0.28, 80), 132),
      rotation: 0,
      vRot: 0,
      tumble: 0,
      vTumble: 0,
      flutterFreq: 0,
      flutterAmp: 0,
      phase: 0,
      color: tier === "royal" ? "#fef08a" : "#fb7185",
      age: 0,
      maxLife: 0.88,
      alpha: 0.52,
      ambient: false,
    });
  }

  return particles;
}

export function createRoseAmbientMote(width, height, tier, rng = Math.random, initial = false) {
  const colors =
    tier === "royal"
      ? ["#fde047", "#fef08a", "#fbbf24", "#fffbeb"]
      : ["#a7f3d0", "#fde68a", "#6ee7b7", "#fffbeb"];
  const maxLife = 3.6 + rng() * 3.2;
  return {
    kind: rng() > 0.68 ? "star" : "mote",
    x: 16 + rng() * Math.max(24, width - 32),
    y: initial ? 12 + rng() * Math.max(24, height - 24) : height + 6,
    vx: (rng() - 0.5) * 8,
    vy: -(9 + rng() * 14),
    size: 1.4 + rng() * 2.0,
    rotation: rng() * Math.PI,
    vRot: (rng() - 0.5) * 0.9,
    tumble: 0,
    vTumble: 0,
    flutterFreq: 1.4 + rng() * 1.6,
    flutterAmp: 4 + rng() * 6,
    phase: rng() * Math.PI * 2,
    color: colors[Math.floor(rng() * colors.length)],
    age: initial ? rng() * maxLife : 0,
    maxLife,
    alpha: 0.18 + rng() * 0.2,
    ambient: true,
  };
}

export function stepRoseParticles(particles, dtSec, width, height, rng = Math.random) {
  const dt = Math.min(Math.max(Number(dtSec) || 0, 0), 0.05);
  const drag = Math.pow(0.968, dt * 60);
  const sparkDrag = Math.pow(0.952, dt * 60);
  const next = [];

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.maxLife) {
      if (p.ambient) {
        next.push(
          createRoseAmbientMote(
            width,
            height,
            p.color === "#fbbf24" || p.color === "#fde047" ? "royal" : "settled",
            rng,
            false
          )
        );
      }
      continue;
    }

    if (p.kind === "ring") {
      next.push(p);
      continue;
    }

    if (p.ambient) {
      p.x += (p.vx + Math.sin(p.age * p.flutterFreq + p.phase) * p.flutterAmp) * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
      if (p.y < -10) {
        p.y = height + 8;
        p.x = 16 + rng() * Math.max(24, width - 32);
        p.age = 0;
      }
      next.push(p);
      continue;
    }

    if (p.kind === "petal") {
      p.vx *= drag;
      p.vy = p.vy * drag + 42 * dt;
      p.x += (p.vx + Math.sin(p.age * p.flutterFreq + p.phase) * p.flutterAmp) * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
      p.tumble += p.vTumble * dt;
    } else {
      p.vx *= sparkDrag;
      p.vy = p.vy * sparkDrag - 8 * dt;
      p.x += (p.vx + Math.sin(p.age * p.flutterFreq + p.phase) * p.flutterAmp) * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
    }
    next.push(p);
  }

  return next;
}

const roseTransitionTracker = {
  lastSnapshot: null,
  activeCelebration: null,
  cleanups: [],
  mountedCards: new Set(),
};

export function loadCelebratedRoseKeys() {
  const set = new Set();
  try {
    const raw = sessionStorage.getItem(PAYMENT_ROSE_CELEBRATED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) parsed.forEach((k) => set.add(String(k)));
    }
  } catch (_) {}
  return set;
}

export function markCelebratedRoseKey(key) {
  if (!key) return;
  try {
    const set = loadCelebratedRoseKeys();
    set.add(String(key));
    const arr = Array.from(set).slice(-24);
    sessionStorage.setItem(PAYMENT_ROSE_CELEBRATED_KEY, JSON.stringify(arr));
  } catch (_) {}
}

export function cleanupPaymentRoseEffects() {
  roseTransitionTracker.cleanups.forEach((fn) => {
    try {
      fn();
    } catch (_) {}
  });
  roseTransitionTracker.cleanups = [];
  roseTransitionTracker.mountedCards.clear();
}

export function resetPaymentRoseTransitionState() {
  cleanupPaymentRoseEffects();
  roseTransitionTracker.lastSnapshot = null;
  roseTransitionTracker.activeCelebration = null;
  try {
    sessionStorage.removeItem(PAYMENT_ROSE_CELEBRATED_KEY);
  } catch (_) {}
}

registerSessionCleanup(resetPaymentRoseTransitionState);

export function drawRoseParticle(ctx, p) {
  const progress = Math.min(1, Math.max(0, p.age / p.maxLife));

  if (p.kind === "ring") {
    const eased = 1 - Math.pow(1 - progress, 3);
    const radius = p.size + (p.maxRadius - p.size) * eased;
    const alpha = p.alpha * (1 - eased);
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(1, 2.4 * (1 - eased));
    ctx.stroke();
    ctx.restore();
    return;
  }

  let fade;
  if (p.ambient) {
    fade = Math.sin(progress * Math.PI);
  } else if (progress < 0.14) {
    fade = progress / 0.14;
  } else {
    fade = Math.pow(1 - (progress - 0.14) / 0.86, 1.35);
  }
  const alpha = p.alpha * Math.max(0, fade);
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rotation);
  ctx.globalAlpha = alpha;

  if (p.kind === "petal") {
    const flipScale = 0.42 + 0.58 * Math.abs(Math.cos(p.tumble));
    ctx.scale(1, flipScale);
    const s = p.size;
    ctx.shadowColor = "rgba(15, 23, 42, 0.22)";
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.94, -s * 0.62, s * 0.86, s * 0.55, 0, s);
    ctx.bezierCurveTo(-s * 0.86, s * 0.55, -s * 0.94, -s * 0.62, 0, -s);
    ctx.closePath();
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.55);
    ctx.quadraticCurveTo(s * 0.28, 0, 0, s * 0.52);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.48)";
    ctx.lineWidth = 0.85;
    ctx.stroke();
  } else if (p.kind === "star") {
    const twinkle = 0.75 + 0.25 * Math.sin(p.age * 9 + p.phase);
    const s = p.size * twinkle;
    if (!p.ambient) {
      const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 2.1);
      halo.addColorStop(0, p.color);
      halo.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, s * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.quadraticCurveTo(s * 0.18, -s * 0.18, s, 0);
    ctx.quadraticCurveTo(s * 0.18, s * 0.18, 0, s);
    ctx.quadraticCurveTo(-s * 0.18, s * 0.18, -s, 0);
    ctx.quadraticCurveTo(-s * 0.18, -s * 0.18, 0, -s);
    ctx.closePath();
    ctx.fill();
  } else {
    const r = p.size;
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.5);
    grad.addColorStop(0, p.color);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function attachRoseCardEffects(card, transition) {
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stage = Number(card.dataset.roseStage || 1);
  const targetPercent = Number(card.dataset.roseBarPercent || 0);
  const isSettled = stage >= 4;
  const barEl = card.querySelector("[data-rose-progress-bar]");
  const visualEl = card.querySelector("[data-rose-visual]");
  const canvas = card.querySelector("[data-rose-canvas]");

  // Smooth progress bar transition from previous percentage
  if (
    barEl &&
    !reducedMotion &&
    Number.isFinite(transition.animateFromPercent) &&
    transition.animateFromPercent !== targetPercent
  ) {
    barEl.style.transition = "none";
    barEl.style.width = `${transition.animateFromPercent}%`;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        barEl.style.transition = "";
        barEl.style.width = `${targetPercent}%`;
      });
    });
  }

  if (reducedMotion || !canvas) return;

  let rafId = 0;
  let celebrateTimer = 0;
  let lastTime = performance.now();
  let particles = [];
  let width = 0;
  let height = 0;
  let disposed = false;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const syncCanvasSize = () => {
    const rect = card.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const getRoseOrigin = () => {
    const cardRect = card.getBoundingClientRect();
    if (visualEl) {
      const visRect = visualEl.getBoundingClientRect();
      if (visRect.width > 0 && visRect.height > 0) {
        return {
          x: visRect.left - cardRect.left + visRect.width * 0.5,
          y: visRect.top - cardRect.top + visRect.height * 0.46,
        };
      }
    }
    return { x: Math.min(72, width * 0.16), y: height * 0.48 };
  };

  syncCanvasSize();

  if (isSettled) {
    const ambientTier = stage === 5 ? "royal" : "settled";
    const ambientCount = stage === 5 ? 14 : 10;
    for (let i = 0; i < ambientCount; i++) {
      particles.push(createRoseAmbientMote(width, height, ambientTier, Math.random, true));
    }
  }

  const triggerBloomBurst = (tier) => {
    if (disposed) return;
    syncCanvasSize();
    const origin = getRoseOrigin();
    const burst = createRoseCelebrationParticles(origin.x, origin.y, width, height, tier);
    particles = particles.filter((p) => p.ambient).concat(burst);

    card.classList.remove("kh-rose-celebrating", "kh-rose-progressing");
    void card.offsetWidth;
    card.classList.add(tier === "progress" ? "kh-rose-progressing" : "kh-rose-celebrating");
    card.dataset.roseBurstCount = String(Number(card.dataset.roseBurstCount || 0) + 1);

    if (celebrateTimer) clearTimeout(celebrateTimer);
    celebrateTimer = window.setTimeout(() => {
      card.classList.remove("kh-rose-celebrating", "kh-rose-progressing");
    }, tier === "progress" ? 1050 : 1750);

    ensureLoop();
  };

  const tick = (now) => {
    if (disposed) return;
    if (document.hidden) {
      lastTime = now;
      rafId = requestAnimationFrame(tick);
      return;
    }
    const dtSec = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    ctx.clearRect(0, 0, width, height);
    particles = stepRoseParticles(particles, dtSec, width, height);
    for (let i = 0; i < particles.length; i++) {
      drawRoseParticle(ctx, particles[i]);
    }

    if (particles.length > 0) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  };

  const ensureLoop = () => {
    if (rafId || disposed) return;
    lastTime = performance.now();
    rafId = requestAnimationFrame(tick);
  };

  if (transition.shouldCelebrate) {
    triggerBloomBurst(transition.celebrationTier);
  } else if (transition.didAdvancePartial) {
    triggerBloomBurst("progress");
  } else if (particles.length > 0) {
    ensureLoop();
  }

  const onReplay = (e) => {
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    if (e.type === "keydown") e.preventDefault();
    triggerBloomBurst(stage === 5 ? "royal" : "settled");
  };

  if (visualEl && isSettled) {
    visualEl.addEventListener("click", onReplay);
    visualEl.addEventListener("keydown", onReplay);
  }

  let resizeObserver = null;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      if (!disposed) syncCanvasSize();
    });
    resizeObserver.observe(card);
  }

  roseTransitionTracker.cleanups.push(() => {
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (celebrateTimer) clearTimeout(celebrateTimer);
    if (resizeObserver) resizeObserver.disconnect();
    if (visualEl && isSettled) {
      visualEl.removeEventListener("click", onReplay);
      visualEl.removeEventListener("keydown", onReplay);
    }
  });
}

export function mountPaymentRoseEffects() {
  if (!state.session || state.activeTab !== "dashboard") {
    cleanupPaymentRoseEffects();
    return;
  }

  const cards = Array.from(document.querySelectorAll('[data-payment-rose-card="true"]'));
  if (!cards.length) {
    cleanupPaymentRoseEffects();
    return;
  }

  const latest = state.bills[0] || null;
  const rose = computePaymentRoseState(latest);
  const billKey = buildRoseBillKey(latest);
  const visibleCards = cards.filter((card) => card.offsetWidth > 0 && card.offsetHeight > 0);
  if (!visibleCards.length) {
    cleanupPaymentRoseEffects();
    return;
  }

  const prev = roseTransitionTracker.lastSnapshot;
  const snapshotUnchanged =
    prev &&
    prev.billKey === billKey &&
    prev.stage === rose.stage &&
    prev.barPercent === rose.barPercent &&
    prev.paidAmount === rose.paidAmount;
  const sameMountedCards =
    snapshotUnchanged &&
    roseTransitionTracker.mountedCards.size === visibleCards.length &&
    visibleCards.every((card) => roseTransitionTracker.mountedCards.has(card) && card.isConnected);

  if (sameMountedCards) {
    return;
  }

  cleanupPaymentRoseEffects();

  const celebratedKeys = loadCelebratedRoseKeys();
  const transition = evaluateRoseTransition(
    prev,
    rose,
    billKey,
    celebratedKeys
  );

  roseTransitionTracker.lastSnapshot = {
    billKey,
    stage: rose.stage,
    barPercent: rose.barPercent,
    paidAmount: rose.paidAmount,
  };

  let effectiveTransition = transition;
  const nowMs = Date.now();
  if (transition.shouldCelebrate) {
    roseTransitionTracker.activeCelebration = {
      key: transition.celebrationKey,
      tier: transition.celebrationTier,
      expiresAt: nowMs + 1500,
    };
    markCelebratedRoseKey(transition.celebrationKey);
  } else if (
    roseTransitionTracker.activeCelebration &&
    roseTransitionTracker.activeCelebration.key === transition.celebrationKey &&
    nowMs < roseTransitionTracker.activeCelebration.expiresAt
  ) {
    effectiveTransition = {
      ...transition,
      shouldCelebrate: true,
      celebrationTier: roseTransitionTracker.activeCelebration.tier,
    };
  } else if (
    roseTransitionTracker.activeCelebration &&
    nowMs >= roseTransitionTracker.activeCelebration.expiresAt
  ) {
    roseTransitionTracker.activeCelebration = null;
  }

  visibleCards.forEach((card) => {
    roseTransitionTracker.mountedCards.add(card);
    attachRoseCardEffects(card, effectiveTransition);
  });
}

/* ======================================================================
 * PAYMENT ROSE GLASSMORPHIC CARD TEMPLATE
 * ==================================================================== */
export function renderPaymentRoseCardHtml(latestBill, uidPrefix = "rose") {
  const rose = computePaymentRoseState(latestBill);
  const svg = renderPaymentRoseSvg(rose.stage, uidPrefix);
  const paidFmt = formatRoseINR(rose.paidAmount);
  const totalFmt = formatRoseINR(rose.totalBill);
  const isSettled = rose.stage >= 4;
  const billKey = buildRoseBillKey(latestBill);

  const cardSurfaceClass = rose.isRoyalGold
    ? "kh-rose-card kh-rose-settled kh-rose-card-royal border border-amber-400/55 text-white"
    : isSettled
    ? "kh-rose-card kh-rose-settled kh-rose-card-settled border border-emerald-300/35 text-white"
    : "kh-rose-card border border-white/15 text-white";

  const pillClass = rose.isRoyalGold
    ? "bg-amber-950/70 border border-amber-400/55 text-amber-200"
    : isSettled
    ? "bg-emerald-950/65 border border-emerald-400/40 text-emerald-200"
    : "bg-slate-950/50 border border-white/15 text-slate-100";

  const statusIcon =
    rose.stage === 5
      ? `<svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="currentColor"><path d="m12 2 2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2Z"/></svg>`
      : rose.stage === 4
      ? `<svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0 text-emerald-300" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm4.3 7.61-4.88 5.2a1 1 0 0 1-1.45.02l-2.28-2.28a1 1 0 1 1 1.42-1.42l1.55 1.56 4.18-4.45a1 1 0 0 1 1.46 1.37Z"/></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0 ${rose.footerAccentClass}" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`;

  const sparkleKickerIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="currentColor"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>`;

  const interactiveAttrs = isSettled
    ? `role="button" tabindex="0" data-rose-replayable="true" aria-label="Replay payment bloom celebration" title="Tap to replay bloom celebration" class="flex items-center justify-center kh-rose-emblem-interactive"`
    : `class="flex items-center justify-center"`;

  return `
    <div data-payment-rose-card="true" data-rose-stage="${rose.stage}" data-rose-settled="${isSettled ? "true" : "false"}" data-rose-bar-percent="${rose.barPercent}" data-rose-bill-key="${esc(billKey)}" class="mt-4 rounded-2xl px-3.5 py-3.5 sm:px-5 sm:py-4 ${cardSurfaceClass}">
      <canvas class="kh-rose-particles-canvas" data-rose-canvas="true" aria-hidden="true"></canvas>
      <div class="kh-rose-sheen" aria-hidden="true"></div>
      <div class="kh-rose-card-inner flex items-center gap-3 sm:gap-5">
        <div class="shrink-0 flex flex-col items-center justify-center w-[84px] sm:w-[104px]">
          <div data-rose-visual="true" ${interactiveAttrs}>${svg}</div>
          <span class="kh-rose-pill mt-1 inline-flex items-center justify-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-tight ${pillClass}">
            ${rose.pillLabel}
          </span>
        </div>

        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5 text-[9.5px] sm:text-[11px] font-bold uppercase tracking-[0.07em] sm:tracking-[0.11em] whitespace-nowrap overflow-hidden">
            ${sparkleKickerIcon}
            <span class="text-teal-100/90 shrink-0">Your Payment Rose</span>
            <span class="text-white/35 shrink-0">&bull;</span>
            <span class="${rose.tagColorClass} truncate">${rose.stageTag}</span>
          </div>

          <h3 class="mt-1 font-display text-[15px] sm:text-lg font-bold leading-snug text-white">
            ${rose.headline}
          </h3>

          <p class="mt-0.5 text-[11px] sm:text-xs leading-relaxed text-teal-50/85">
            ${rose.subtext}
          </p>

          <div class="mt-2.5 h-2 w-full rounded-full bg-white/15 overflow-hidden" role="progressbar" aria-label="Rent payment bloom progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, rose.displayPercent)}">
            <div data-rose-progress-bar="true" class="kh-rose-progress-bar h-full rounded-full" style="width: ${rose.barPercent}%; background: ${rose.barGradient};"></div>
          </div>

          <div class="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] font-medium tabular-nums">
            <span class="inline-flex items-center gap-1.5 min-w-0">
              ${statusIcon}
              <span class="font-semibold whitespace-nowrap ${rose.footerAccentClass}">${rose.displayPercent}% Paid</span>
              <span class="text-white/35">&bull;</span>
              <span class="font-mono text-teal-50/85 whitespace-nowrap">${paidFmt} / ${totalFmt}</span>
            </span>
            ${
              rose.stage === 5 && rose.advancePercent > 0
                ? `<span class="font-semibold text-amber-300 whitespace-nowrap">+${rose.advancePercent}% Advance Credit</span>`
                : ""
            }
          </div>
        </div>
      </div>
    </div>
  `;
}
