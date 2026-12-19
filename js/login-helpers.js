/* ======================================================================
 * PURE LOGIN CREDENTIAL MATCHING HELPERS
 * Supports ONLY Unique ID and Email ID (+ Password).
 * ==================================================================== */

export function normalizeLoginIdentifier(raw) {
  const trimmed = String(raw ?? "").trim().toLowerCase();
  if (!trimmed) {
    return {
      raw: "",
      stripped: "",
      compact: "",
    };
  }
  const looksLikeEmail = trimmed.includes("@");
  const stripped = looksLikeEmail
    ? trimmed
    : trimmed
        .replace(/^#+/, "")
        .replace(/^(?:uid|id)\s*[-:#]\s*/i, "")
        .trim();
  const compact = looksLikeEmail ? "" : stripped.replace(/[\s\-_]+/g, "");

  return {
    raw: trimmed,
    stripped,
    compact,
  };
}

export function extractRecordIdentifiers(record) {
  if (!record || typeof record !== "object") {
    return { uniqueIds: new Set(), compactUniqueIds: new Set(), emails: new Set() };
  }

  const uniqueIds = new Set();
  const compactUniqueIds = new Set();
  const emails = new Set();

  const primaryUniqueId = String(record.uniqueId ?? "").trim();
  const uniqueIdCandidates = primaryUniqueId
    ? [primaryUniqueId]
    : [record.renterId, record.flatUniqueId];

  for (const val of uniqueIdCandidates) {
    const s = String(val ?? "").trim().toLowerCase();
    if (!s) continue;
    uniqueIds.add(s);
    const noPrefix = s.replace(/^#+/, "").trim();
    if (noPrefix) {
      uniqueIds.add(noPrefix);
      const comp = noPrefix.replace(/[\s\-_]+/g, "");
      if (comp) compactUniqueIds.add(comp);
    }
  }

  const emailVal = String(record.email ?? "").trim().toLowerCase();
  if (emailVal) {
    emails.add(emailVal);
  }

  return { uniqueIds, compactUniqueIds, emails };
}

export function doesIdentifierMatchRecord(record, rawIdentifier) {
  const norm = normalizeLoginIdentifier(rawIdentifier);
  if (!norm.raw) return false;

  const ids = extractRecordIdentifiers(record);

  if (ids.emails.has(norm.raw)) {
    return true;
  }

  if (
    ids.uniqueIds.has(norm.raw) ||
    (norm.stripped && ids.uniqueIds.has(norm.stripped))
  ) {
    return true;
  }

  // Allow hyphen/space-insensitive matching for structured Unique IDs like FLAT-201 / FLAT201
  if (norm.compact && norm.compact.length >= 3 && ids.compactUniqueIds.has(norm.compact)) {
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
