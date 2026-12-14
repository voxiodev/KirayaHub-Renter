/* ======================================================================
 * PURE FORGOT PASSWORD HELPERS (SITE 3 + SITE 5 SHARED LOGIC)
 * - 6-digit cryptographic OTP (valid 5 minutes)
 * - Strict max 5 OTPs per email per rolling 24 hours
 * - 64-char cryptographic reset token (valid 15 minutes)
 * - Site 5 clickable reset link builder & token verifier
 * ==================================================================== */

export const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes (300000 ms)
export const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes (900000 ms)
export const OTP_RATE_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MAX_OTPS_PER_24H = 5;
export const MAX_OTP_VERIFY_ATTEMPTS = 5;

export function normalizeResetEmail(raw) {
  return String(raw ?? "").trim().toLowerCase();
}

export function isValidResetEmail(raw) {
  const email = normalizeResetEmail(raw);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function generateSixDigitOtp() {
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    // Rejection sampling to avoid modulo bias for [100000, 999999]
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

export function evaluateOtpRateLimit(existingTimestamps, nowMs = Date.now()) {
  const cutoff = Number(nowMs) - OTP_RATE_WINDOW_MS;
  const recent = (Array.isArray(existingTimestamps) ? existingTimestamps : [])
    .map((v) => Number(v))
    .filter((ts) => Number.isFinite(ts) && ts > cutoff && ts <= Number(nowMs) + 60000)
    .sort((a, b) => a - b);

  const count = recent.length;
  const allowed = count < MAX_OTPS_PER_24H;
  const remaining = Math.max(0, MAX_OTPS_PER_24H - count);
  const nextAvailableAtMs = !allowed && recent.length > 0 ? recent[0] + OTP_RATE_WINDOW_MS : 0;

  return {
    allowed,
    count,
    remaining,
    recentTimestamps: recent,
    nextAvailableAtMs,
  };
}

export function buildOtpFirestoreRecord({
  email,
  otp,
  recentTimestamps = [],
  nowMs = Date.now(),
}) {
  const ts = Number(nowMs);
  const normalizedEmail = normalizeResetEmail(email);
  return {
    email: normalizedEmail,
    otp: String(otp),
    otpCreatedAt: ts,
    otpExpiresAt: ts + OTP_TTL_MS,
    otpAttempts: 0,
    otpTimestamps: [...recentTimestamps, ts],
  };
}

export function verifyOtpSubmission(passwordResetRecord, enteredOtp, nowMs = Date.now()) {
  const rec = passwordResetRecord && typeof passwordResetRecord === "object" ? passwordResetRecord : null;
  const cleanEntered = String(enteredOtp ?? "").replace(/\s+/g, "").trim();

  if (!/^\d{6}$/.test(cleanEntered)) {
    return { valid: false, code: "INVALID_FORMAT", error: "Please enter the 6-digit OTP sent to your email." };
  }
  if (!rec || !rec.otp) {
    return { valid: false, code: "NO_OTP", error: "No active OTP found. Please request a new OTP." };
  }

  const attempts = Number(rec.otpAttempts || 0);
  if (attempts >= MAX_OTP_VERIFY_ATTEMPTS) {
    return {
      valid: false,
      code: "TOO_MANY_ATTEMPTS",
      error: "Too many incorrect OTP attempts. Please request a new OTP.",
    };
  }

  const expiresAt = Number(rec.otpExpiresAt || 0);
  if (!expiresAt || Number(nowMs) > expiresAt) {
    return {
      valid: false,
      code: "EXPIRED",
      error: "This OTP has expired (valid for 5 minutes). Please request a new OTP.",
    };
  }

  const stored = String(rec.otp).trim();
  // Constant-length comparison
  let diff = stored.length ^ cleanEntered.length;
  for (let i = 0; i < Math.max(stored.length, cleanEntered.length); i++) {
    diff |= (stored.charCodeAt(i) || 0) ^ (cleanEntered.charCodeAt(i) || 0);
  }
  if (diff !== 0) {
    const nextAttempts = attempts + 1;
    return {
      valid: false,
      code: "MISMATCH",
      nextAttempts,
      lockedOut: nextAttempts >= MAX_OTP_VERIFY_ATTEMPTS,
      error:
        nextAttempts >= MAX_OTP_VERIFY_ATTEMPTS
          ? "Too many incorrect OTP attempts. Please request a new OTP."
          : "Incorrect OTP. Please check your email and try again.",
    };
  }

  return { valid: true, code: "OK" };
}

export function buildResetTokenFirestoreRecord({
  email,
  token,
  existingOtpTimestamps = [],
  nowMs = Date.now(),
}) {
  const ts = Number(nowMs);
  const { recentTimestamps } = evaluateOtpRateLimit(existingOtpTimestamps, ts);
  return {
    email: normalizeResetEmail(email),
    otp: "",
    otpExpiresAt: 0,
    otpAttempts: 0,
    otpTimestamps: recentTimestamps,
    resetToken: String(token),
    resetTokenCreatedAt: ts,
    resetTokenExpiresAt: ts + RESET_TOKEN_TTL_MS,
    resetTokenUsed: false,
  };
}

export function buildSite5ResetLink(baseUrl, email, token) {
  const cleanBase = String(baseUrl || "").trim().replace(/[?#].*$/, "");
  const normalizedBase = cleanBase.endsWith("/") ? cleanBase : `${cleanBase}/`;
  const params = new URLSearchParams({
    email: normalizeResetEmail(email),
    token: String(token || "").trim(),
  });
  return `${normalizedBase}?${params.toString()}`;
}

export function verifyResetTokenRecord(passwordResetRecord, email, token, nowMs = Date.now()) {
  const rec = passwordResetRecord && typeof passwordResetRecord === "object" ? passwordResetRecord : null;
  const cleanEmail = normalizeResetEmail(email);
  const cleanToken = String(token ?? "").trim();

  if (!cleanEmail || !cleanToken) {
    return { valid: false, code: "MISSING_PARAMS", error: "Invalid password reset link." };
  }
  if (!rec || !rec.resetToken || rec.resetTokenUsed === true) {
    return { valid: false, code: "INVALID_OR_USED", error: "Link Expired" };
  }
  if (rec.email && normalizeResetEmail(rec.email) !== cleanEmail) {
    return { valid: false, code: "EMAIL_MISMATCH", error: "Link Expired" };
  }

  const storedToken = String(rec.resetToken).trim();
  let diff = storedToken.length ^ cleanToken.length;
  for (let i = 0; i < Math.max(storedToken.length, cleanToken.length); i++) {
    diff |= (storedToken.charCodeAt(i) || 0) ^ (cleanToken.charCodeAt(i) || 0);
  }
  if (diff !== 0) {
    return { valid: false, code: "TOKEN_MISMATCH", error: "Link Expired" };
  }

  const expiresAt = Number(rec.resetTokenExpiresAt || 0);
  if (!expiresAt || Number(nowMs) > expiresAt) {
    return { valid: false, code: "EXPIRED", error: "Link Expired" };
  }

  return { valid: true, code: "OK", expiresAt };
}

export function findRenterRecordByEmail(records, rawEmail) {
  const target = normalizeResetEmail(rawEmail);
  if (!target || !Array.isArray(records)) return null;
  const matches = records.filter(
    (r) => r && normalizeResetEmail(r.email) === target
  );
  if (!matches.length) return null;
  const activeRenter = matches.find((r) => {
    const role = String(r.role ?? "").trim().toLowerCase();
    const st = String(r.status ?? "active").trim().toLowerCase();
    return (
      role === "renter" &&
      r.isBlocked !== true &&
      r.blocked !== true &&
      !["blocked", "inactive", "suspended", "deleted", "disabled", "revoked"].includes(st)
    );
  });
  return activeRenter || matches[0];
}
