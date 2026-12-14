/* ======================================================================
 * PURE LOGIN CREDENTIAL MATCHING HELPERS
 * Supports Username, Unique ID, Renter ID, User ID (e.g. RNT-1006),
 * Email, and Phone/Mobile numbers without short-circuiting ID fields.
 * ==================================================================== */

export function normalizeLoginIdentifier(raw) {
  const trimmed = String(raw ?? "").trim().toLowerCase();
  if (!trimmed) {
    return {
      raw: "",
      stripped: "",
      compact: "",
      digits: "",
      last10Digits: "",
    };
  }
  const stripped = trimmed
    .replace(/^[@#]+/, "")
    .replace(/^(?:uid|id)\s*[-:#]\s*/i, "")
    .trim();
  const compact = stripped.replace(/[\s\-_]+/g, "");
  const digits = trimmed.replace(/\D+/g, "");
  const last10Digits = digits.length >= 10 ? digits.slice(-10) : "";

  return {
    raw: trimmed,
    stripped,
    compact,
    digits,
    last10Digits,
  };
}

export function extractRecordIdentifiers(record) {
  if (!record || typeof record !== "object") {
    return { exact: new Set(), compact: new Set(), phones: new Set() };
  }

  const exact = new Set();
  const compact = new Set();
  const phones = new Set();

  const idFields = [
    record.username,
    record.userName,
    record.uniqueId,
    record.renterId,
    record.userId,
    record.tenantId,
    record.flatUniqueId,
    record.email,
  ];

  for (const val of idFields) {
    const s = String(val ?? "").trim().toLowerCase();
    if (!s) continue;
    exact.add(s);
    const noPrefix = s.replace(/^[@#]+/, "").trim();
    if (noPrefix) {
      exact.add(noPrefix);
      const comp = noPrefix.replace(/[\s\-_]+/g, "");
      if (comp) compact.add(comp);
    }
  }

  const phoneFields = [record.phone, record.mobile, record.username, record.userName];
  for (const val of phoneFields) {
    const s = String(val ?? "").trim().toLowerCase();
    if (!s) continue;
    const digits = s.replace(/\D+/g, "");
    if (digits.length >= 10) {
      phones.add(digits);
      phones.add(digits.slice(-10));
    }
  }

  return { exact, compact, phones };
}

export function doesIdentifierMatchRecord(record, rawIdentifier) {
  const norm = normalizeLoginIdentifier(rawIdentifier);
  if (!norm.raw) return false;

  const ids = extractRecordIdentifiers(record);

  if (ids.exact.has(norm.raw) || (norm.stripped && ids.exact.has(norm.stripped))) {
    return true;
  }

  // Allow hyphen/space-insensitive matching for structured IDs like RNT-1006 / RNT1006 / RNT 1006
  if (norm.compact && norm.compact.length >= 3 && ids.compact.has(norm.compact)) {
    return true;
  }

  // Allow phone matching only when the user input looks like a phone number (10+ digits, no letters)
  if (
    norm.last10Digits &&
    !/[a-z]/i.test(norm.raw) &&
    (ids.phones.has(norm.digits) || ids.phones.has(norm.last10Digits))
  ) {
    return true;
  }

  return false;
}

export function doesPasswordMatchRecord(record, rawPassword) {
  if (!record || typeof record !== "object") return false;
  const stored = String(record.password ?? "");
  const entered = String(rawPassword ?? "");
  if (!stored || !entered) return false;
  if (stored === entered) return true;
  const trimmedStored = stored.trim();
  const trimmedEntered = entered.trim();
  return Boolean(trimmedStored && trimmedEntered && trimmedStored === trimmedEntered);
}

function isCandidateActiveRenter(record) {
  if (!record || typeof record !== "object") return false;
  const role = String(record.role ?? "").trim().toLowerCase();
  if (role !== "renter") return false;
  if (record.isBlocked === true || record.blocked === true) return false;
  const st = String(record.status ?? "active").trim().toLowerCase();
  return !["blocked", "inactive", "suspended", "deleted", "disabled", "revoked"].includes(st);
}

export function matchLoginAccount(records, rawIdentifier, rawPassword) {
  if (!Array.isArray(records) || !records.length) return null;
  const matches = records.filter(
    (r) => doesIdentifierMatchRecord(r, rawIdentifier) && doesPasswordMatchRecord(r, rawPassword)
  );
  if (!matches.length) return null;
  return matches.find(isCandidateActiveRenter) || matches[0];
}

export function isStaleSessionConflict(remoteUpdatedAtMs, localLoggedInAtMs) {
  const remoteMs = Number(remoteUpdatedAtMs || 0);
  const localMs = Number(localLoggedInAtMs || 0);
  return localMs > 0 && remoteMs > 0 && remoteMs < localMs;
}
