/* ======================================================================
 * PURE FORGOT PASSWORD HELPERS
 * - Case-insensitive lookup across 'users' and 'admins' collections
 * - Daily OTP limit (max 5/day per Gmail) stored in 'otp_limits'
 * - 6-digit OTP (5-minute expiry) stored in 'password_otps'
 * - Unique reset token (15-minute expiry) stored in 'reset_tokens'
 * - Google Apps Script no-cors JSON payload builders
 * ==================================================================== */

export const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const MAX_OTPS_PER_DAY = 5;

export const FORGOT_PASSWORD_MESSAGES = {
  EMAIL_NOT_FOUND: "Email not found in our records.",
  DAILY_LIMIT_REACHED:
    "Daily limit of 5 OTPs reached for this Gmail. Try again tomorrow.",
  OTP_SENT:
    "A 6-digit OTP has been sent to your Gmail (valid for 5 minutes).",
  OTP_EXPIRED:
    "This OTP has expired (valid for 5 minutes). Please request a new OTP.",
  OTP_INVALID: "Invalid OTP. Please check your Gmail and try again.",
  OTP_MISSING: "Invalid or expired OTP. Please request a new OTP.",
  LINK_SENT:
    "OTP verified! A password reset link valid for 15 minutes has been sent to your Gmail.",
};

export function normalizeResetEmail(raw) {
  return String(raw ?? "").trim().toLowerCase();
}

export function isValidResetEmail(raw) {
  const email = normalizeResetEmail(raw);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/**
 * Produces a Firestore-safe document ID keyed by email (lowercased & trimmed).
 * Replaces characters invalid or awkward in Firebase keys while preserving uniqueness.
 */
export function sanitizeEmailForDocId(raw) {
  return normalizeResetEmail(raw)
    .replace(/[.#$/[\]\s]/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Returns YYYY-MM-DD in IST (Asia/Kolkata) for consistent daily OTP limit tracking.
 */
export function getTodayDateKey(nowMs = Date.now()) {
  const dt = new Date(Number(nowMs));
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
}

export function generateSixDigitOtp() {
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const range = 900000;
    const maxUnbiased = Math.floor(0xffffffff / range) * range;
    const buf = new Uint32Array(1);
    let val = 0;
    do {
      globalThis.crypto.getRandomValues(buf);
      val = buf[0];
    } while (val >= maxUnbiased);
    return String(100000 + (val % range));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function generateResetToken() {
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  const part = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
  return (part() + part() + part()).slice(0, 64);
}

/**
 * Finds a matching account across 'users' and 'admins' collections (case-insensitive).
 * Returns { collectionName, docId, email, data } or null.
 */
export function findAccountByEmail(records, rawEmail) {
  const target = normalizeResetEmail(rawEmail);
  if (!target || !Array.isArray(records)) return null;

  for (const r of records) {
    if (!r || typeof r !== "object") continue;
    if (normalizeResetEmail(r.email) === target) {
      const collectionName = String(r.collectionName || r.collection || "").trim();
      const docId = String(r.docId || r.id || "").trim();
      if (collectionName && docId) {
        return {
          ...r,
          collectionName,
          docId,
          email: normalizeResetEmail(r.email),
        };
      }
    }
  }
  return null;
}

/**
 * Evaluates and computes the next otp_limits/{sanitizedEmail} record for today (YYYY-MM-DD).
 * Max 5 OTPs per day per Gmail.
 */
export function evaluateDailyOtpLimit(existingLimitDoc, todayStr) {
  const rec =
    existingLimitDoc && typeof existingLimitDoc === "object"
      ? existingLimitDoc
      : null;
  const sameDay = Boolean(rec && String(rec.date || "").trim() === todayStr);
  const currentCount = sameDay ? Math.max(0, Number(rec.count || 0)) : 0;

  if (sameDay && currentCount >= MAX_OTPS_PER_DAY) {
    return {
      allowed: false,
      currentCount,
      nextCount: currentCount,
      remainingAfter: 0,
      nextRecord: { date: todayStr, count: currentCount },
      error: FORGOT_PASSWORD_MESSAGES.DAILY_LIMIT_REACHED,
    };
  }

  const nextCount = sameDay ? currentCount + 1 : 1;
  return {
    allowed: true,
    currentCount,
    nextCount,
    remainingAfter: Math.max(0, MAX_OTPS_PER_DAY - nextCount),
    nextRecord: { date: todayStr, count: nextCount },
    error: "",
  };
}

/**
 * Builds the document stored in Firestore collection 'password_otps'.
 */
export function buildPasswordOtpRecord({
  otp,
  collectionName,
  docId,
  nowMs = Date.now(),
}) {
  const ts = Number(nowMs);
  return {
    otp: String(otp).trim(),
    expiresAt: ts + OTP_TTL_MS,
    collectionName: String(collectionName || "").trim(),
    docId: String(docId || "").trim(),
  };
}

/**
 * Verifies an entered 6-digit OTP against the Firestore 'password_otps' document.
 */
export function verifyPasswordOtpRecord(otpRecord, enteredOtp, nowMs = Date.now()) {
  const rec = otpRecord && typeof otpRecord === "object" ? otpRecord : null;
  const cleanEntered = String(enteredOtp ?? "").replace(/\s+/g, "").trim();

  if (!/^\d{6}$/.test(cleanEntered)) {
    return {
      valid: false,
      code: "INVALID_FORMAT",
      error: "Please enter the 6-digit OTP sent to your Gmail.",
    };
  }
  if (!rec || !rec.otp) {
    return {
      valid: false,
      code: "NO_OTP",
      error: FORGOT_PASSWORD_MESSAGES.OTP_MISSING,
    };
  }

  const expiresAt = Number(rec.expiresAt || 0);
  if (!expiresAt || Number(nowMs) > expiresAt) {
    return {
      valid: false,
      code: "EXPIRED",
      error: FORGOT_PASSWORD_MESSAGES.OTP_EXPIRED,
    };
  }

  const stored = String(rec.otp).trim();
  let diff = stored.length ^ cleanEntered.length;
  for (let i = 0; i < Math.max(stored.length, cleanEntered.length); i++) {
    diff |= (stored.charCodeAt(i) || 0) ^ (cleanEntered.charCodeAt(i) || 0);
  }
  if (diff !== 0) {
    return {
      valid: false,
      code: "MISMATCH",
      error: FORGOT_PASSWORD_MESSAGES.OTP_INVALID,
    };
  }

  return {
    valid: true,
    code: "OK",
    collectionName: String(rec.collectionName || "").trim(),
    docId: String(rec.docId || "").trim(),
  };
}

/**
 * Builds the document stored under Firestore collection 'reset_tokens/{token}'.
 */
export function buildResetTokenRecord({
  collectionName,
  docId,
  nowMs = Date.now(),
}) {
  const ts = Number(nowMs);
  return {
    collectionName: String(collectionName || "").trim(),
    docId: String(docId || "").trim(),
    expiresAt: ts + RESET_TOKEN_TTL_MS,
  };
}

/**
 * Builds the Site 5 reset link with token and URL-encoded email:
 * https://voxiodev.github.io/KirayaHub-Forget-Password/?token=<generated_token>&email=<encoded_email>
 */
export function buildSite5ResetLink(baseUrl, token, email = "") {
  const cleanBase = String(baseUrl || "").trim().replace(/[?#].*$/, "");
  const normalizedBase = cleanBase.endsWith("/") ? cleanBase : `${cleanBase}/`;
  const params = [];
  const rawToken = String(token ?? "").trim();
  const cleanEmail = normalizeResetEmail(email);
  if (rawToken) params.push(`token=${encodeURIComponent(rawToken)}`);
  if (cleanEmail) params.push(`email=${encodeURIComponent(cleanEmail)}`);
  return params.length ? `${normalizedBase}?${params.join("&")}` : normalizedBase;
}

export function buildAppsScriptOtpPayload(email, otp) {
  return {
    type: "otp",
    email: normalizeResetEmail(email),
    otp: String(otp).trim(),
  };
}

export function buildAppsScriptLinkPayload(email, link) {
  return {
    type: "link",
    email: normalizeResetEmail(email),
    link: String(link).trim(),
  };
}
