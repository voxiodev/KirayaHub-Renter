import test from "node:test";
import assert from "node:assert/strict";
import {
  OTP_TTL_MS,
  RESET_TOKEN_TTL_MS,
  OTP_RATE_WINDOW_MS,
  generateSixDigitOtp,
  generateResetToken,
  evaluateOtpRateLimit,
  buildOtpFirestoreRecord,
  verifyOtpSubmission,
  buildResetTokenFirestoreRecord,
  buildSite5ResetLink,
  verifyResetTokenRecord,
  findRenterRecordByEmail,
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

test("enforces strict max 5 OTPs per email within rolling 24 hours", () => {
  const now = 1_800_000_000_000;
  const timestamps = [
    now - 10_000,
    now - 20_000,
    now - 30_000,
    now - 40_000,
  ];
  const fifth = evaluateOtpRateLimit(timestamps, now);
  assert.equal(fifth.allowed, true);
  assert.equal(fifth.remaining, 1);

  const sixth = evaluateOtpRateLimit([...timestamps, now - 5_000], now);
  assert.equal(sixth.allowed, false);
  assert.equal(sixth.remaining, 0);
  assert.equal(sixth.nextAvailableAtMs, now - 40_000 + OTP_RATE_WINDOW_MS);

  // Timestamps older than 24h expire out of the window
  const expiredWindow = evaluateOtpRateLimit(
    [now - OTP_RATE_WINDOW_MS - 1000, ...timestamps],
    now
  );
  assert.equal(expiredWindow.allowed, true);
  assert.equal(expiredWindow.count, 4);
  assert.equal(expiredWindow.remaining, 1);
});

test("verifies OTP within 5-minute window and rejects expired, mismatched, or brute-forced OTPs", () => {
  const now = 1_800_000_000_000;
  const rec = buildOtpFirestoreRecord({
    email: "Renter@Example.com",
    otp: "482910",
    recentTimestamps: [],
    nowMs: now,
  });
  assert.equal(rec.otpExpiresAt, now + OTP_TTL_MS);

  // Valid right at 5-minute boundary
  assert.equal(verifyOtpSubmission(rec, "482910", now + OTP_TTL_MS).valid, true);

  // Expired 1ms past 5 minutes
  const expired = verifyOtpSubmission(rec, "482910", now + OTP_TTL_MS + 1);
  assert.equal(expired.valid, false);
  assert.equal(expired.code, "EXPIRED");

  // Mismatch increments attempt count
  const wrong = verifyOtpSubmission(rec, "000000", now + 1000);
  assert.equal(wrong.valid, false);
  assert.equal(wrong.code, "MISMATCH");
  assert.equal(wrong.nextAttempts, 1);

  // 5th failed attempt locks out the OTP
  const locked = verifyOtpSubmission({ ...rec, otpAttempts: 4 }, "000000", now + 1000);
  assert.equal(locked.valid, false);
  assert.equal(locked.lockedOut, true);
});

test("builds 15-minute reset token record, Site 5 URL, and validates expiry cleanly", () => {
  const now = 1_800_000_000_000;
  const token = generateResetToken();
  const tokenRec = buildResetTokenFirestoreRecord({
    email: "Tenant@Gmail.com",
    token,
    existingOtpTimestamps: [now - 60_000],
    nowMs: now,
  });

  assert.equal(tokenRec.otp, "");
  assert.equal(tokenRec.resetTokenExpiresAt, now + RESET_TOKEN_TTL_MS);
  assert.equal(tokenRec.otpTimestamps.length, 1);

  const link = buildSite5ResetLink(
    "https://voxiodev.github.io/KirayaHub-Forget-Password/",
    "Tenant@Gmail.com",
    token
  );
  assert.equal(
    link,
    `https://voxiodev.github.io/KirayaHub-Forget-Password/?email=tenant%40gmail.com&token=${token}`
  );

  // Valid at 15 minutes
  assert.equal(
    verifyResetTokenRecord(tokenRec, "tenant@gmail.com", token, now + RESET_TOKEN_TTL_MS).valid,
    true
  );

  // Expired 1ms after 15 minutes
  const exp = verifyResetTokenRecord(tokenRec, "tenant@gmail.com", token, now + RESET_TOKEN_TTL_MS + 1);
  assert.equal(exp.valid, false);
  assert.equal(exp.error, "Link Expired");

  // Rejected if already used
  const used = verifyResetTokenRecord({ ...tokenRec, resetTokenUsed: true }, "tenant@gmail.com", token, now + 5000);
  assert.equal(used.valid, false);
  assert.equal(used.error, "Link Expired");
});

test("findRenterRecordByEmail prefers active renter record when matching email", () => {
  const records = [
    { docId: "adm", role: "admin", email: "user@example.com", status: "active" },
    { docId: "rnt", role: "renter", email: "USER@example.com", status: "active", isBlocked: false },
  ];
  assert.equal(findRenterRecordByEmail(records, "user@example.com")?.docId, "rnt");
});
