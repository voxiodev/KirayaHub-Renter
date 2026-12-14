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

function sanitizePayeeName(payeeName) {
  return (
    String(payeeName ?? "")
      .replace(/\s+/g, " ")
      .trim() || "KirayaHub"
  );
}

/**
 * Builds a clean P2P-compatible UPI Intent deep link (`upi://pay?...`) for the
 * "Open UPI App" button.
 *
 * Omits `am` and `tn` (as well as merchant-only `mc`/`tr`/`mode`) because NPCI
 * and apps like BHIM, Google Pay, and PhonePe reject unsigned browser intent
 * links with pre-filled amounts to personal VPAs (especially above ₹2,000).
 * Keeping only `pa`, `pn`, and `cu=INR` opens the standard Send Money screen
 * reliably so the renter can confirm and enter the rent amount without errors.
 */
export function buildUpiIntentUri(upiId, payeeName) {
  const cleanUpi = sanitizeUpiVpa(upiId);
  if (!cleanUpi) return "";
  const cleanName = sanitizePayeeName(payeeName);
  return `upi://pay?pa=${cleanUpi}&pn=${encodeURIComponent(cleanName)}&cu=INR`;
}

/**
 * Builds an NPCI-compliant UPI payment URI (`upi://pay?...`) for QR codes.
 *
 * Unlike `URLSearchParams`, this keeps `@` unencoded in `pa` (VPA) and uses
 * `%20` instead of `+` for spaces in `pn` and `tn`.
 */
export function buildUpiUri(upiId, payeeName, amount, note) {
  const cleanUpi = sanitizeUpiVpa(upiId);
  if (!cleanUpi) return "";

  const cleanName = sanitizePayeeName(payeeName);
  const params = [
    `pa=${cleanUpi}`,
    `pn=${encodeURIComponent(cleanName)}`,
  ];

  const numericAmount = Number(amount);
  if (Number.isFinite(numericAmount) && numericAmount > 0) {
    const rounded = Math.round(numericAmount * 100) / 100;
    const formattedAmount = Number.isInteger(rounded)
      ? String(rounded)
      : rounded.toFixed(2);
    params.push(`am=${formattedAmount}`);
  }

  params.push("cu=INR");

  const cleanNote = String(note ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 50);
  if (cleanNote) {
    params.push(`tn=${encodeURIComponent(cleanNote)}`);
  }

  return `upi://pay?${params.join("&")}`;
}
