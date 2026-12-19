import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeLoginIdentifier,
  doesIdentifierMatchRecord,
  doesPasswordMatchRecord,
  matchLoginAccount,
  isStaleSessionConflict,
} from "./login-helpers.js";

const SAMPLE_RECORDS = [
  {
    docId: "adm_1",
    collection: "admins",
    role: "admin",
    status: "active",
    isBlocked: false,
    username: "ranjan21104",
    userId: "ADM-1001",
    email: "admin@example.com",
    password: "adminpass",
  },
  {
    docId: "usr_1",
    collection: "admins",
    role: "renter",
    status: "active",
    isBlocked: false,
    username: "9661980908",
    uniqueId: "110",
    renterId: "110",
    userId: "RNT-1006",
    phone: "+91 9661980908",
    email: "renter110@example.com",
    password: "secret1234",
  },
  {
    docId: "usr_2",
    collection: "admins",
    role: "renter",
    status: "blocked",
    isBlocked: true,
    username: "9508088543",
    uniqueId: "112",
    renterId: "112",
    userId: "RNT-1010",
    phone: "+91 9508088543",
    password: "blockedpass",
  },
];

test("matches renter by uniqueId (exact, spaced, # prefixed, UID- prefixed)", () => {
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "110", "secret1234")?.docId, "usr_1");
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "  110  ", "secret1234")?.docId, "usr_1");
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "#110", "secret1234")?.docId, "usr_1");
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "UID-110", "secret1234")?.docId, "usr_1");
});

test("matches renter by email ID (case-insensitive, trimmed)", () => {
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "renter110@example.com", "secret1234")?.docId, "usr_1");
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "  RENTER110@EXAMPLE.COM  ", "secret1234")?.docId, "usr_1");
});

test("rejects login via username, userId, or phone number when only Unique ID and Email ID are allowed", () => {
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "9661980908", "secret1234"), null);
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "@9661980908", "secret1234"), null);
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "+91 9661980908", "secret1234"), null);
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "+919661980908", "secret1234"), null);
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "RNT-1006", "secret1234"), null);
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "rnt-1006", "secret1234"), null);
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "RNT1006", "secret1234"), null);
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "ranjan21104", "adminpass"), null);
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "ADM-1001", "adminpass"), null);
});

test("matches structured uniqueId and falls back to renterId only when uniqueId is missing", () => {
  const withUniqueId = {
    docId: "usr_custom",
    role: "renter",
    status: "active",
    uniqueId: "FLAT-201",
    renterId: "RN-99",
    userId: "RNT-2099",
    email: "flat201@example.com",
    password: "pw",
  };
  assert.equal(doesIdentifierMatchRecord(withUniqueId, "FLAT-201"), true);
  assert.equal(doesIdentifierMatchRecord(withUniqueId, "flat201"), true);
  assert.equal(doesIdentifierMatchRecord(withUniqueId, "flat201@example.com"), true);
  assert.equal(doesIdentifierMatchRecord(withUniqueId, "RNT-2099"), false);

  const legacyOnlyRenterId = {
    docId: "usr_legacy",
    role: "renter",
    status: "active",
    renterId: "RN-99",
    password: "pw",
  };
  assert.equal(doesIdentifierMatchRecord(legacyOnlyRenterId, "RN-99"), true);
});

test("rejects wrong passwords and tolerates accidental surrounding whitespace on pasted password", () => {
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "110", "wrongpass"), null);
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "renter110@example.com", ""), null);
  assert.equal(matchLoginAccount(SAMPLE_RECORDS, "110", " secret1234 ")?.docId, "usr_1");
  assert.equal(doesPasswordMatchRecord({ password: "abc" }, "abcd"), false);
});

test("prefers active renter if duplicate identifier exists", () => {
  const dupes = [
    { docId: "old_blocked", role: "renter", status: "blocked", isBlocked: true, uniqueId: "110", password: "pw" },
    { docId: "new_active", role: "renter", status: "active", isBlocked: false, uniqueId: "110", password: "pw" },
  ];
  assert.equal(matchLoginAccount(dupes, "110", "pw")?.docId, "new_active");
});

test("returns admin record by email so caller can show Access Denied instead of invalid credentials", () => {
  const matched = matchLoginAccount(SAMPLE_RECORDS, "admin@example.com", "adminpass");
  assert.equal(matched?.role, "admin");
});

test("normalizeLoginIdentifier handles empty values safely", () => {
  const empty = normalizeLoginIdentifier("   ");
  assert.equal(empty.raw, "");
  assert.equal(empty.compact, "");
});

test("isStaleSessionConflict ignores older pre-login snapshots but flags newer sessions", () => {
  assert.equal(isStaleSessionConflict(1000, 2000), true);
  assert.equal(isStaleSessionConflict(2000, 2000), false);
  assert.equal(isStaleSessionConflict(3000, 2000), false);
  assert.equal(isStaleSessionConflict(0, 2000), false);
});
