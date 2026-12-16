/* ======================================================================
 * PURE PERSONAL DETAILS & CONDITIONAL EMAIL OTP HELPERS
 * - Only sends & requires an Email OTP when Email ID is changed to a
 *   different address (case-insensitive, trimmed comparison).
 * - Direct save without OTP when only Display Name or Mobile No. changes.
 * ==================================================================== */

import {
  normalizeResetEmail,
  isValidResetEmail,
} from "./forgot-password-helpers.js";

export function normalizeMobileNumber(raw) {
  return String(raw ?? "").trim();
}

export function isValidMobileNumber(raw) {
  const cleaned = normalizeMobileNumber(raw);
  if (!cleaned) return true; // Mobile No. is optional unless provided
  const digits = cleaned.replace(/\D+/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

export function hasEmailChanged(currentEmail, nextEmail) {
  const prev = normalizeResetEmail(currentEmail);
  const next = normalizeResetEmail(nextEmail);
  return prev !== next;
}

export function validatePersonalDetailsDraft(draft = {}) {
  const displayName = String(draft.displayName ?? "").trim();
  const mobile = normalizeMobileNumber(draft.mobile);
  const email = normalizeResetEmail(draft.email);

  if (displayName.length < 2) {
    return {
      valid: false,
      error: "Display Name must be at least 2 characters.",
    };
  }
  if (!isValidMobileNumber(mobile)) {
    return {
      valid: false,
      error: "Please enter a valid 10–15 digit Mobile No.",
    };
  }
  if (!isValidResetEmail(email)) {
    return {
      valid: false,
      error: "Please enter a valid Email ID.",
    };
  }

  return {
    valid: true,
    error: "",
    normalized: {
      displayName,
      mobile,
      email,
    },
  };
}

export function decidePersonalDetailsSaveAction({ currentEmail, draft }) {
  const validation = validatePersonalDetailsDraft(draft);
  if (!validation.valid) {
    return {
      valid: false,
      action: "invalid",
      emailChanged: false,
      error: validation.error,
      normalized: null,
    };
  }

  const emailChanged = hasEmailChanged(currentEmail, validation.normalized.email);
  return {
    valid: true,
    action: emailChanged ? "require_email_otp" : "direct_save",
    emailChanged,
    error: "",
    normalized: validation.normalized,
  };
}

export function buildPersonalDetailsFirestorePatch({
  displayName,
  mobile,
  email,
  includeEmail = false,
  nowMs = Date.now(),
}) {
  const patch = {
    name: String(displayName ?? "").trim(),
    phone: normalizeMobileNumber(mobile),
    mobile: normalizeMobileNumber(mobile),
    updatedAtMs: Number(nowMs),
  };
  if (includeEmail) {
    patch.email = normalizeResetEmail(email);
  }
  return patch;
}
