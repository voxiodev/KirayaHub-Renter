import test from "node:test";
import assert from "node:assert/strict";
import {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  createInitialPasswordDraft,
  resolvePasswordFieldVisibility,
  togglePasswordVisibilityField,
  clampPasswordLength,
  evaluateChangePasswordInputs,
  validateChangePasswordSubmission,
} from "./password-change-helpers.js";

test("clampPasswordLength enforces 20-character maximum", () => {
  assert.equal(MIN_PASSWORD_LENGTH, 6);
  assert.equal(MAX_PASSWORD_LENGTH, 20);
  assert.equal(clampPasswordLength("12345678901234567890"), "12345678901234567890");
  assert.equal(clampPasswordLength("1234567890123456789012345"), "12345678901234567890");
  assert.equal(clampPasswordLength("abc"), "abc");
});

test("evaluateChangePasswordInputs validates length (6-20), real-time match, and Save button state", () => {
  // Empty state: Save disabled, no premature errors
  const empty = evaluateChangePasswordInputs({ newPass: "", confirmPass: "" });
  assert.equal(empty.canSave, false);
  assert.equal(empty.lengthError, "");
  assert.equal(empty.matchError, "");

  // Under 6 chars: shows length error, Save disabled
  const tooShort = evaluateChangePasswordInputs({ newPass: "abc12", confirmPass: "abc12" });
  assert.equal(tooShort.lengthValid, false);
  assert.equal(tooShort.lengthError, "Password must be between 6 and 20 characters.");
  assert.equal(tooShort.matchError, "");
  assert.equal(tooShort.canSave, false);

  // Valid 6 chars, mismatched confirm: shows mismatch error, Save disabled
  const mismatch = evaluateChangePasswordInputs({ newPass: "secret", confirmPass: "secre" });
  assert.equal(mismatch.lengthValid, true);
  assert.equal(mismatch.lengthError, "");
  assert.equal(mismatch.matchError, "Passwords do not match.");
  assert.equal(mismatch.canSave, false);

  // Over 20 chars: invalid length, Save disabled
  const tooLong = evaluateChangePasswordInputs({
    newPass: "123456789012345678901",
    confirmPass: "123456789012345678901",
  });
  assert.equal(tooLong.lengthValid, false);
  assert.equal(tooLong.lengthError, "Password must be between 6 and 20 characters.");
  assert.equal(tooLong.canSave, false);

  // Valid 6-20 chars and exact match: Save enabled, zero errors
  const validMin = evaluateChangePasswordInputs({ newPass: "abc123", confirmPass: "abc123" });
  assert.equal(validMin.lengthValid, true);
  assert.equal(validMin.passwordsMatch, true);
  assert.equal(validMin.lengthError, "");
  assert.equal(validMin.matchError, "");
  assert.equal(validMin.canSave, true);

  const validMax = evaluateChangePasswordInputs({
    newPass: "12345678901234567890",
    confirmPass: "12345678901234567890",
  });
  assert.equal(validMax.canSave, true);
});

test("validateChangePasswordSubmission enforces rules on submit", () => {
  assert.equal(
    validateChangePasswordSubmission({ currentPass: "old123", newPass: "12345", confirmPass: "12345" }).valid,
    false
  );
  assert.equal(
    validateChangePasswordSubmission({ currentPass: "old123", newPass: "123456", confirmPass: "123457" }).error,
    "Passwords do not match."
  );
  assert.equal(
    validateChangePasswordSubmission({ currentPass: "", newPass: "123456", confirmPass: "123456" }).error,
    "Please enter your current password."
  );
  assert.equal(
    validateChangePasswordSubmission({ currentPass: "123456", newPass: "123456", confirmPass: "123456" }).error,
    "New password must be different from your current password."
  );
  assert.equal(
    validateChangePasswordSubmission({ currentPass: "oldpass1", newPass: "newpass1", confirmPass: "newpass1" }).valid,
    true
  );
});

test("togglePasswordVisibilityField toggles New and Confirm password visibility independently and syncs Show all", () => {
  const initial = createInitialPasswordDraft();
  assert.deepEqual(resolvePasswordFieldVisibility(initial), {
    showCurrent: false,
    showNew: false,
    showConfirm: false,
    allVisible: false,
  });

  const onlyNew = togglePasswordVisibilityField(initial, "new");
  assert.equal(onlyNew.showNewPass, true);
  assert.equal(onlyNew.showConfirmPass, false);
  assert.equal(onlyNew.showPass, false);

  const bothNewAndConfirm = togglePasswordVisibilityField(onlyNew, "confirm");
  assert.equal(bothNewAndConfirm.showNewPass, true);
  assert.equal(bothNewAndConfirm.showConfirmPass, true);
  assert.equal(bothNewAndConfirm.showPass, false);

  const allShown = togglePasswordVisibilityField(initial, "all");
  assert.deepEqual(resolvePasswordFieldVisibility(allShown), {
    showCurrent: true,
    showNew: true,
    showConfirm: true,
    allVisible: true,
  });

  const hidNewAfterAll = togglePasswordVisibilityField(allShown, "new");
  assert.equal(hidNewAfterAll.showNewPass, false);
  assert.equal(hidNewAfterAll.showConfirmPass, true);
  assert.equal(hidNewAfterAll.showPass, false);

  const onlyCurrent = togglePasswordVisibilityField(initial, "current");
  assert.equal(onlyCurrent.showCurrentPass, true);
  assert.equal(onlyCurrent.showNewPass, false);
  assert.equal(onlyCurrent.showConfirmPass, false);
  assert.equal(resolvePasswordFieldVisibility(onlyCurrent).showCurrent, true);
});
