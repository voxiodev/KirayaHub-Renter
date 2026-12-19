export const SESSION_STORAGE_KEY_DEFAULT = "kirayahub_site3_renter_session_v1";

export const PERSISTENCE_MODES = {
  LOCAL: "local",
  SESSION: "session",
};

const BLOCKED_STATUS_SET = new Set([
  "blocked",
  "inactive",
  "suspended",
  "deleted",
  "disabled",
  "revoked",
]);

function safeGetItem(store, key) {
  try {
    return store && typeof store.getItem === "function" ? store.getItem(key) : null;
  } catch (_) {
    return null;
  }
}

function safeSetItem(store, key, value) {
  try {
    if (store && typeof store.setItem === "function") {
      store.setItem(key, value);
    }
  } catch (_) {}
}

function safeRemoveItem(store, key) {
  try {
    if (store && typeof store.removeItem === "function") {
      store.removeItem(key);
    }
  } catch (_) {}
}

function defaultLocalStore() {
  try {
    return globalThis.localStorage || null;
  } catch (_) {
    return null;
  }
}

function defaultSessionStore() {
  try {
    return globalThis.sessionStorage || null;
  } catch (_) {
    return null;
  }
}

export function resolvePersistenceMode(rememberMe) {
  return rememberMe ? PERSISTENCE_MODES.LOCAL : PERSISTENCE_MODES.SESSION;
}

export function isSessionRemembered(session) {
  if (!session || typeof session !== "object") return false;
  if (typeof session.rememberMe === "boolean") return session.rememberMe;
  if (session.persistence === PERSISTENCE_MODES.LOCAL) return true;
  if (session.persistence === PERSISTENCE_MODES.SESSION) return false;
  return false;
}

export function isValidSessionPayload(parsed) {
  if (!parsed || typeof parsed !== "object") return false;
  const uid = String(parsed.uniqueId ?? "").trim();
  const docId = String(parsed.docId ?? "").trim();
  const col = String(parsed.collection ?? "").trim();
  if (!uid || !docId || !col) return false;
  if (String(parsed.role ?? "").trim().toLowerCase() !== "renter") return false;
  if (parsed.isBlocked === true || parsed.blocked === true) return false;
  const st = String(parsed.status || "active").trim().toLowerCase();
  if (BLOCKED_STATUS_SET.has(st)) return false;
  return true;
}

function normalizeStatus(parsed) {
  if (!parsed || typeof parsed !== "object") return "blocked";
  if (parsed.isBlocked === true || parsed.blocked === true) return "blocked";
  const st = String(parsed.status || "active").trim().toLowerCase();
  return BLOCKED_STATUS_SET.has(st) ? "blocked" : "active";
}

export function normalizeSessionRecord(parsed, rememberMe) {
  const persistent = Boolean(rememberMe);
  const { username: _dropUsername, userName: _dropUserName, ...cleanParsed } = parsed || {};
  return {
    ...cleanParsed,
    status: normalizeStatus(cleanParsed),
    sessionId: String(cleanParsed.sessionId || "").trim(),
    rememberMe: persistent,
    persistence: resolvePersistenceMode(persistent),
  };
}

/**
 * Persists the authenticated renter session according to the Remember Me rule:
 * - rememberMe === true  -> localStorage only (survives browser/tab close & device reboot)
 * - rememberMe === false -> sessionStorage only (auto-clears when browser/tab closes)
 */
export function saveSessionToStorage(session, rememberMe, options = {}) {
  const key = options.key || SESSION_STORAGE_KEY_DEFAULT;
  const localStore = options.localStore !== undefined ? options.localStore : defaultLocalStore();
  const sessionStore = options.sessionStore !== undefined ? options.sessionStore : defaultSessionStore();
  const persistent = Boolean(rememberMe);
  const normalized = normalizeSessionRecord(session, persistent);
  const serialized = JSON.stringify(normalized);

  if (persistent) {
    safeSetItem(localStore, key, serialized);
    safeRemoveItem(sessionStore, key);
  } else {
    safeSetItem(sessionStore, key, serialized);
    safeRemoveItem(localStore, key);
  }

  return normalized;
}

/**
 * Hydrates an active renter session on app load:
 * 1. Checks sessionStorage first (active tab session-only login).
 * 2. Falls back to localStorage (permanent "Remember Me" device login).
 */
export function loadSessionFromStorage(options = {}) {
  const key = options.key || SESSION_STORAGE_KEY_DEFAULT;
  const localStore = options.localStore !== undefined ? options.localStore : defaultLocalStore();
  const sessionStore = options.sessionStore !== undefined ? options.sessionStore : defaultSessionStore();

  const rawSession = safeGetItem(sessionStore, key);
  if (rawSession) {
    try {
      const parsed = JSON.parse(rawSession);
      if (isValidSessionPayload(parsed)) {
        return normalizeSessionRecord(parsed, false);
      }
    } catch (_) {}
    safeRemoveItem(sessionStore, key);
  }

  const rawLocal = safeGetItem(localStore, key);
  if (rawLocal) {
    try {
      const parsed = JSON.parse(rawLocal);
      if (parsed && (parsed.rememberMe === false || parsed.persistence === PERSISTENCE_MODES.SESSION)) {
        safeRemoveItem(localStore, key);
        return null;
      }
      if (isValidSessionPayload(parsed)) {
        return normalizeSessionRecord(parsed, true);
      }
    } catch (_) {}
    safeRemoveItem(localStore, key);
  }

  return null;
}

export function clearSessionFromStorage(options = {}) {
  const key = options.key || SESSION_STORAGE_KEY_DEFAULT;
  const localStore = options.localStore !== undefined ? options.localStore : defaultLocalStore();
  const sessionStore = options.sessionStore !== undefined ? options.sessionStore : defaultSessionStore();
  safeRemoveItem(localStore, key);
  safeRemoveItem(sessionStore, key);
}

export function getScopedStoresForSession(session, options = {}) {
  const localStore = options.localStore !== undefined ? options.localStore : defaultLocalStore();
  const sessionStore = options.sessionStore !== undefined ? options.sessionStore : defaultSessionStore();
  const persistent = isSessionRemembered(session);
  return {
    primary: persistent ? localStore : sessionStore,
    secondary: persistent ? sessionStore : localStore,
    persistent,
  };
}

/**
 * Evaluates a cross-tab `window.storage` event (which only fires for localStorage)
 * so session-only tabs are not accidentally logged out when localStorage changes,
 * while persistent sessions stay strictly synchronized across tabs.
 */
export function evaluateCrossTabStorageEvent(event, currentSession, sessionKey = SESSION_STORAGE_KEY_DEFAULT) {
  if (!currentSession || !event) return { action: "none" };

  if (event.key === null) {
    return { action: "logout", reason: "Your session ended. Please sign in again." };
  }

  if (event.key === sessionKey && !event.newValue) {
    if (isSessionRemembered(currentSession)) {
      return { action: "logout", reason: "Your session ended. Please sign in again." };
    }
    return { action: "none" };
  }

  if (event.key === sessionKey && event.newValue) {
    try {
      const next = JSON.parse(event.newValue);
      if (
        next?.sessionId &&
        currentSession.sessionId &&
        String(next.sessionId) !== String(currentSession.sessionId)
      ) {
        const sameAccount =
          String(next.uniqueId || "").trim().toUpperCase() ===
          String(currentSession.uniqueId || "").trim().toUpperCase();
        if (isSessionRemembered(currentSession) || sameAccount) {
          return { action: "replaced" };
        }
      }
    } catch (_) {}
  }

  return { action: "none" };
}
