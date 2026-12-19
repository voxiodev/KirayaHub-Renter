/* ======================================================================
 * PURE CHANGE-PASSWORD VALIDATION HELPERS
 * - Enforces 6–20 character length limit on New Password
 * - Real-time password matching between New & Confirm Password
 * - Controls Save button enablement and submission validation
 * ==================================================================== */

export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 20;

export function createInitialPasswordDraft() {
  return {
    currentPass: "",
    newPass: "",
    confirmPass: "",
    showPass: false,
    showCurrentPass: false,
    showNewPass: false,
    showConfirmPass: false,
  };
}

export function resolvePasswordFieldVisibility(draft = {}) {
  const showCurrent = Boolean(
    typeof draft?.showCurrentPass === "boolean" ? draft.showCurrentPass : draft?.showPass
  );
  const showNew = Boolean(
    typeof draft?.showNewPass === "boolean" ? draft.showNewPass : draft?.showPass
  );
  const showConfirm = Boolean(
    typeof draft?.showConfirmPass === "boolean" ? draft.showConfirmPass : draft?.showPass
  );
  return {
    showCurrent,
    showNew,
    showConfirm,
    allVisible: showCurrent && showNew && showConfirm,
  };
}

export function togglePasswordVisibilityField(draft = {}, target = "new") {
  const current = resolvePasswordFieldVisibility(draft);
  if (target === "all") {
    const nextAll = !current.allVisible;
    return {
      ...draft,
      showPass: nextAll,
      showCurrentPass: nextAll,
      showNewPass: nextAll,
      showConfirmPass: nextAll,
    };
  }
  if (target === "current") {
    const nextCurrent = !current.showCurrent;
    return {
      ...draft,
      showCurrentPass: nextCurrent,
      showPass: nextCurrent && current.showNew && current.showConfirm,
    };
  }
  if (target === "new") {
    const nextNew = !current.showNew;
    return {
      ...draft,
      showNewPass: nextNew,
      showPass: current.showCurrent && nextNew && current.showConfirm,
    };
  }
  if (target === "confirm") {
    const nextConfirm = !current.showConfirm;
    return {
      ...draft,
      showConfirmPass: nextConfirm,
      showPass: current.showCurrent && current.showNew && nextConfirm,
    };
  }
  return { ...draft };
}

export function clampPasswordLength(raw) {
  const s = String(raw ?? "");
  return s.length > MAX_PASSWORD_LENGTH ? s.slice(0, MAX_PASSWORD_LENGTH) : s;
}

export function evaluateChangePasswordInputs({
  currentPass = "",
  newPass = "",
  confirmPass = "",
} = {}) {
  const curVal = String(currentPass ?? "");
  const newVal = String(newPass ?? "");
  const confirmVal = String(confirmPass ?? "");

  const lengthValid =
    newVal.length >= MIN_PASSWORD_LENGTH && newVal.length <= MAX_PASSWORD_LENGTH;
  const lengthError =
    newVal.length > 0 && !lengthValid
      ? `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`
      : "";

  const passwordsMatch = newVal === confirmVal;
  const matchError =
    confirmVal.length > 0 && !passwordsMatch ? "Passwords do not match." : "";

  const canSave = lengthValid && passwordsMatch;

  return {
    lengthValid,
    lengthError,
    passwordsMatch,
    matchError,
    canSave,
    hasCurrent: curVal.length > 0,
  };
}

export function validateChangePasswordSubmission({
  currentPass = "",
  newPass = "",
  confirmPass = "",
} = {}) {
  const curVal = String(currentPass ?? "");
  const newVal = String(newPass ?? "");
  const confirmVal = String(confirmPass ?? "");

  if (newVal.length < MIN_PASSWORD_LENGTH || newVal.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      title: "Invalid Password Length",
      error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
    };
  }
  if (newVal !== confirmVal) {
    return {
      valid: false,
      title: "Password Mismatch",
      error: "Passwords do not match.",
    };
  }
  if (!curVal) {
    return {
      valid: false,
      title: "Missing Fields",
      error: "Please enter your current password.",
    };
  }
  if (newVal === curVal) {
    return {
      valid: false,
      title: "Invalid Password",
      error: "New password must be different from your current password.",
    };
  }
  return {
    valid: true,
    title: "",
    error: "",
  };
}
