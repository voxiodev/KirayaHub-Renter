import test from "node:test";
import assert from "node:assert/strict";
import {
  OTP_TTL_MS,
  RESET_TOKEN_TTL_MS,
  MAX_OTPS_PER_DAY,
  FORGOT_PASSWORD_MESSAGES,
  normalizeResetEmail,
  isValidResetEmail,
  sanitizeEmailForDocId,
  getTodayDateKey,
  generateSixDigitOtp,
  generateResetToken,
  findAccountByEmail,
  evaluateDailyOtpLimit,
  buildPasswordOtpRecord,
  verifyPasswordOtpRecord,
  buildResetTokenRecord,
  buildSite5ResetLink,
  buildAppsScriptOtpPayload,
  buildAppsScriptLinkPayload,
} from "./forgot-password-helpers.js";

test("generates 6-digit numeric OTP and 64-char unique reset tokens", () => {
  for (let i = 0; i < 20; i++) {
    const otp = generateSixDigitOtp();
    assert.match(otp, /^[1-9]\d{5}$/);
  }
  const t1 = generateResetToken();
  const t2 = generateResetToken();
  assert.equal(t1.length, 64);
  assert.equal(t2.length, 64);
  assert.notEqual(t1, t2);
});

test("sanitizes email cleanly for Firestore document IDs and validates format", () => {
  assert.equal(normalizeResetEmail("  AbhiS21104@Gmail.COM "), "abhis21104@gmail.com");
  assert.equal(isValidResetEmail("abhis21104@gmail.com"), true);
  assert.equal(isValidResetEmail("not-an-email"), false);
  assert.equal(sanitizeEmailForDocId("  John.Doe@Gmail.com "), "john_doe@gmail_com");
  assert.equal(sanitizeEmailForDocId("a/b.c$d[e]@gmail.com").includes("/"), false);
});

test("finds matching account case-insensitively across both users and admins collections", () => {
  const records = [
    { collectionName: "users", docId: "u1", email: "Renter.One@Gmail.com", password: "pw1" },
    { collectionName: "admins", docId: "a1", email: "Admin.Two@Gmail.com", password: "pw2" },
  ];

  const userMatch = findAccountByEmail(records, "renter.one@gmail.com");
  assert.equal(userMatch?.collectionName, "users");
  assert.equal(userMatch?.docId, "u1");

  const adminMatch = findAccountByEmail(records, "ADMIN.TWO@GMAIL.COM");
  assert.equal(adminMatch?.collectionName, "admins");
  assert.equal(adminMatch?.docId, "a1");

  assert.equal(findAccountByEmail(records, "unknown@gmail.com"), null);
});

test("enforces daily limit of 5 OTPs per Gmail keyed by YYYY-MM-DD and resets on a new date", () => {
  const today = "2026-12-15";
  const yesterday = "2026-12-14";

  // First request ever
  const first = evaluateDailyOtpLimit(null, today);
  assert.equal(first.allowed, true);
  assert.deepEqual(first.nextRecord, { date: today, count: 1 });
  assert.equal(first.remainingAfter, 4);

  // 5th request today is still allowed
  const fifth = evaluateDailyOtpLimit({ date: today, count: 4 }, today);
  assert.equal(fifth.allowed, true);
  assert.deepEqual(fifth.nextRecord, { date: today, count: MAX_OTPS_PER_DAY });
  assert.equal(fifth.remainingAfter, 0);

  // 6th request today is blocked with exact error message
  const sixth = evaluateDailyOtpLimit({ date: today, count: 5 }, today);
  assert.equal(sixth.allowed, false);
  assert.equal(sixth.error, FORGOT_PASSWORD_MESSAGES.DAILY_LIMIT_REACHED);
  assert.equal(
    sixth.error,
    "Daily limit of 5 OTPs reached for this Gmail. Try again tomorrow."
  );

  // New day resets count to 1
  const nextDay = evaluateDailyOtpLimit({ date: yesterday, count: 5 }, today);
  assert.equal(nextDay.allowed, true);
  assert.deepEqual(nextDay.nextRecord, { date: today, count: 1 });
  assert.equal(nextDay.remainingAfter, 4);

  // getTodayDateKey returns YYYY-MM-DD
  assert.match(getTodayDateKey(Date.UTC(2026, 11, 15, 10, 0, 0)), /^\d{4}-\d{2}-\d{2}$/);
});

test("builds password_otps record with 5-minute expiry and verifies valid, expired, and mismatched OTPs", () => {
  const now = 1_800_000_000_000;
  const otpDoc = buildPasswordOtpRecord({
    otp: "482910",
    collectionName: "admins",
    docId: "admin_42",
    nowMs: now,
  });

  assert.deepEqual(otpDoc, {
    otp: "482910",
    expiresAt: now + OTP_TTL_MS,
    collectionName: "admins",
    docId: "admin_42",
  });

  // Valid at exact 5-minute boundary
  const ok = verifyPasswordOtpRecord(otpDoc, "482910", now + OTP_TTL_MS);
  assert.equal(ok.valid, true);
  assert.equal(ok.collectionName, "admins");
  assert.equal(ok.docId, "admin_42");

  // Expired 1ms past 5 minutes
  const expired = verifyPasswordOtpRecord(otpDoc, "482910", now + OTP_TTL_MS + 1);
  assert.equal(expired.valid, false);
  assert.equal(expired.code, "EXPIRED");

  // Wrong OTP
  const wrong = verifyPasswordOtpRecord(otpDoc, "111111", now + 1000);
  assert.equal(wrong.valid, false);
  assert.equal(wrong.code, "MISMATCH");

  // Missing OTP doc
  const missing = verifyPasswordOtpRecord(null, "482910", now + 1000);
  assert.equal(missing.valid, false);
  assert.equal(missing.code, "NO_OTP");
});

test("builds reset_tokens record with 15-minute expiry, reset link with URL-encoded email, and Apps Script payloads", () => {
  const now = 1_800_000_000_000;
  const token = generateResetToken();

  const tokenDoc = buildResetTokenRecord({
    collectionName: "users",
    docId: "user_99",
    nowMs: now,
  });
  assert.deepEqual(tokenDoc, {
    collectionName: "users",
    docId: "user_99",
    expiresAt: now + RESET_TOKEN_TTL_MS,
  });

  const link = buildSite5ResetLink(
    "https://voxiodev.github.io/KirayaHub-Forget-Password/",
    token,
    "Test+User@Gmail.com"
  );
  assert.equal(
    link,
    `https://voxiodev.github.io/KirayaHub-Forget-Password/?token=${token}&email=test%2Buser%40gmail.com`
  );
  const parsed = new URL(link);
  assert.equal(parsed.searchParams.get("token"), token);
  assert.equal(parsed.searchParams.get("email"), "test+user@gmail.com");

  const emailOnlyLink = buildSite5ResetLink(
    "https://your-site-5-url.com",
    "",
    "Test@Gmail.com"
  );
  assert.equal(emailOnlyLink, "https://your-site-5-url.com/?email=test%40gmail.com");

  assert.deepEqual(buildAppsScriptOtpPayload("Test@Gmail.com", "123456"), {
    type: "otp",
    email: "test@gmail.com",
    otp: "123456",
  });

  assert.deepEqual(buildAppsScriptLinkPayload("Test+User@Gmail.com", link), {
    type: "link",
    email: "test+user@gmail.com",
    link,
  });
});
