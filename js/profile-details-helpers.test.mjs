import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeMobileNumber,
  isValidMobileNumber,
  hasEmailChanged,
  validatePersonalDetailsDraft,
  decidePersonalDetailsSaveAction,
  buildPersonalDetailsFirestorePatch,
} from "./profile-details-helpers.js";

test("hasEmailChanged compares emails case-insensitively and trimmed", () => {
  assert.equal(hasEmailChanged("User@Gmail.com", " user@gmail.com "), false);
  assert.equal(hasEmailChanged("user@gmail.com", "newuser@gmail.com"), true);
  assert.equal(hasEmailChanged("", "user@gmail.com"), true);
});

test("decidePersonalDetailsSaveAction skips OTP when Email ID is unchanged and Display Name or Mobile No. is edited", () => {
  const res = decidePersonalDetailsSaveAction({
    currentEmail: "renter@gmail.com",
    draft: {
      displayName: "Rahul Sharma",
      mobile: "+91 98765 43210",
      email: "RENTER@gmail.com ",
    },
  });
  assert.equal(res.valid, true);
  assert.equal(res.emailChanged, false);
  assert.equal(res.action, "direct_save");
  assert.deepEqual(res.normalized, {
    displayName: "Rahul Sharma",
    mobile: "+91 98765 43210",
    email: "renter@gmail.com",
  });
});

test("decidePersonalDetailsSaveAction requires OTP only when Email ID changes to a different address", () => {
  const res = decidePersonalDetailsSaveAction({
    currentEmail: "renter@gmail.com",
    draft: {
      displayName: "Rahul Sharma",
      mobile: "9876543210",
      email: "rahul.new@gmail.com",
    },
  });
  assert.equal(res.valid, true);
  assert.equal(res.emailChanged, true);
  assert.equal(res.action, "require_email_otp");
  assert.equal(res.normalized?.email, "rahul.new@gmail.com");
});

test("validatePersonalDetailsDraft rejects invalid name, mobile, or email and allows empty mobile", () => {
  assert.equal(
    validatePersonalDetailsDraft({ displayName: "A", mobile: "", email: "a@b.com" }).valid,
    false
  );
  assert.equal(
    validatePersonalDetailsDraft({ displayName: "Rahul", mobile: "123", email: "a@b.com" }).valid,
    false
  );
  assert.equal(
    validatePersonalDetailsDraft({ displayName: "Rahul", mobile: "", email: "bad-email" }).valid,
    false
  );
  assert.equal(
    validatePersonalDetailsDraft({ displayName: "Rahul", mobile: "", email: "rahul@gmail.com" }).valid,
    true
  );
  assert.equal(normalizeMobileNumber("  9876543210 "), "9876543210");
  assert.equal(isValidMobileNumber("9876543210"), true);
});

test("buildPersonalDetailsFirestorePatch includes email only when includeEmail is true", () => {
  const directPatch = buildPersonalDetailsFirestorePatch({
    displayName: "Rahul Sharma",
    mobile: "9876543210",
    email: "renter@gmail.com",
    includeEmail: false,
    nowMs: 123456,
  });
  assert.deepEqual(directPatch, {
    name: "Rahul Sharma",
    phone: "9876543210",
    mobile: "9876543210",
    updatedAtMs: 123456,
  });

  const emailPatch = buildPersonalDetailsFirestorePatch({
    displayName: "Rahul Sharma",
    mobile: "9876543210",
    email: "New@Gmail.com",
    includeEmail: true,
    nowMs: 123456,
  });
  assert.deepEqual(emailPatch, {
    name: "Rahul Sharma",
    phone: "9876543210",
    mobile: "9876543210",
    email: "new@gmail.com",
    updatedAtMs: 123456,
  });
});
