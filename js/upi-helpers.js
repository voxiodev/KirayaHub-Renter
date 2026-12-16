function sanitizeUpiVpa(upiId) {
  let rawUpi = String(upiId ?? "").trim();
  if (!rawUpi) return "";

  // Recover accidentally percent-encoded VPAs such as "9117275135%40Indie"
  if (rawUpi.includes("%")) {
    try {
      rawUpi = decodeURIComponent(rawUpi);
    } catch (_) {}
  }

  return rawUpi.replace(/[\s&#?]+/g, "").toLowerCase();
}

function sanitizeUpiToken(value, fallback = "", allowDash = false) {
  const regex = allowDash ? /[^a-zA-Z0-9_-]+/g : /[^a-zA-Z0-9]+/g;
  const cleaned = String(value ?? "")
    .replace(regex, "")
    .trim();
  return cleaned || fallback;
}

function parseCleanAmount(amount) {
  if (typeof amount === "number") {
    return Number.isFinite(amount) && amount > 0 ? amount : 0;
  }
  const cleaned = String(amount ?? "").replace(/[₹,\s]+/g, "").trim();
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Builds a clean UPI payment URI (`upi://pay?...`) strictly compliant across
 * Google Pay, PhonePe, Paytm, BHIM, and all Android/iOS UPI apps:
 * - Exact parameter order: pa, pn, [am], cu=INR, [tn]
 * - Zero spaces, zero `%20`, zero `+`, zero `%40`
 * - Comma-free 2-decimal amount (e.g., 4951.00)
 */
export function buildUpiUri(upiId, payeeName, amount, note) {
  const cleanUpi = sanitizeUpiVpa(upiId);
  if (!cleanUpi) return "";

  const cleanName = sanitizeUpiToken(payeeName, "KirayaHub", false);
  const params = [`pa=${cleanUpi}`, `pn=${cleanName}`];

  const numericAmount = parseCleanAmount(amount);
  if (numericAmount > 0) {
    const rounded = Math.round(numericAmount * 100) / 100;
    params.push(`am=${rounded.toFixed(2)}`);
  }

  params.push("cu=INR");

  const cleanNote = sanitizeUpiToken(note, "", true).slice(0, 50);
  if (cleanNote) {
    params.push(`tn=${cleanNote}`);
  }

  return `upi://pay?${params.join("&")}`;
}

export function buildUpiIntentUri(upiId, payeeName, amount, note) {
  return buildUpiUri(upiId, payeeName, amount, note);
}
