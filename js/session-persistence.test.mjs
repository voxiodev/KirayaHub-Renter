import test from "node:test";
import assert from "node:assert/strict";
import {
  PERSISTENCE_MODES,
  SESSION_STORAGE_KEY_DEFAULT,
  resolvePersistenceMode,
  isSessionRemembered,
  saveSessionToStorage,
  loadSessionFromStorage,
  clearSessionFromStorage,
  getScopedStoresForSession,
  evaluateCrossTabStorageEvent,
} from "./session-persistence.js";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    clear() {
      map.clear();
    },
    get size() {
      return map.size;
    },
  };
}

const sampleSession = {
  docId: "renter_doc_1",
  collection: "admins",
  uniqueId: "RN-101",
  name: "Rimpu Shekh",
  role: "renter",
  status: "active",
  sessionId: "sess_12345_abc",
};

test("Remember Me CHECKED saves exclusively to localStorage and survives simulated browser restart", () => {
  const localStore = createMemoryStorage();
  const sessionStore = createMemoryStorage();

  // Seed a stale sessionStorage entry to ensure it gets cleaned up
  sessionStore.setItem(SESSION_STORAGE_KEY_DEFAULT, JSON.stringify({ ...sampleSession, sessionId: "old_sess" }));

  const saved = saveSessionToStorage(
    { ...sampleSession, username: "legacy_handle", userName: "legacy_camel" },
    true,
    { localStore, sessionStore }
  );
  assert.equal(saved.rememberMe, true);
  assert.equal(saved.persistence, PERSISTENCE_MODES.LOCAL);
  assert.equal("username" in saved, false);
  assert.equal("userName" in saved, false);
  assert.equal(resolvePersistenceMode(true), "local");
  assert.equal(isSessionRemembered(saved), true);

  // Exclusively in localStorage
  assert.ok(localStore.getItem(SESSION_STORAGE_KEY_DEFAULT));
  assert.equal(sessionStore.getItem(SESSION_STORAGE_KEY_DEFAULT), null);

  // Simulate closing browser / rebooting phone (fresh empty sessionStorage, same localStorage)
  const freshSessionStore = createMemoryStorage();
  const hydrated = loadSessionFromStorage({ localStore, sessionStore: freshSessionStore });
  assert.ok(hydrated);
  assert.equal(hydrated.uniqueId, "RN-101");
  assert.equal(hydrated.rememberMe, true);
  assert.equal(hydrated.persistence, "local");
});

test("Remember Me UNCHECKED saves exclusively to sessionStorage and logs out when browser/tab closes", () => {
  const localStore = createMemoryStorage();
  const sessionStore = createMemoryStorage();

  // Seed a prior localStorage session to prove logging in without Remember Me clears it
  localStore.setItem(SESSION_STORAGE_KEY_DEFAULT, JSON.stringify({ ...sampleSession, rememberMe: true }));

  const saved = saveSessionToStorage(sampleSession, false, { localStore, sessionStore });
  assert.equal(saved.rememberMe, false);
  assert.equal(saved.persistence, PERSISTENCE_MODES.SESSION);
  assert.equal(resolvePersistenceMode(false), "session");
  assert.equal(isSessionRemembered(saved), false);

  // Exclusively in sessionStorage; removed from localStorage
  assert.equal(localStore.getItem(SESSION_STORAGE_KEY_DEFAULT), null);
  assert.ok(sessionStore.getItem(SESSION_STORAGE_KEY_DEFAULT));

  // Same tab reload keeps user logged in
  const reloadedSameTab = loadSessionFromStorage({ localStore, sessionStore });
  assert.ok(reloadedSameTab);
  assert.equal(reloadedSameTab.uniqueId, "RN-101");
  assert.equal(reloadedSameTab.rememberMe, false);
  assert.equal(reloadedSameTab.persistence, "session");

  // Simulate closing browser/tab (sessionStorage cleared, localStorage persists)
  const afterCloseSessionStore = createMemoryStorage();
  const afterClose = loadSessionFromStorage({ localStore, sessionStore: afterCloseSessionStore });
  assert.equal(afterClose, null);
});

test("subsequent profile/sync session updates preserve non-remembered sessionStorage boundary", () => {
  const localStore = createMemoryStorage();
  const sessionStore = createMemoryStorage();

  const initial = saveSessionToStorage(sampleSession, false, { localStore, sessionStore });
  const updated = { ...initial, name: "Rimpu Updated" };
  saveSessionToStorage(updated, isSessionRemembered(updated), { localStore, sessionStore });

  assert.equal(localStore.getItem(SESSION_STORAGE_KEY_DEFAULT), null);
  const hydrated = loadSessionFromStorage({ localStore, sessionStore });
  assert.equal(hydrated?.name, "Rimpu Updated");
  assert.equal(hydrated?.rememberMe, false);
});

test("clearSessionFromStorage wipes both localStorage and sessionStorage on manual logout", () => {
  const localStore = createMemoryStorage();
  const sessionStore = createMemoryStorage();

  saveSessionToStorage(sampleSession, true, { localStore, sessionStore });
  clearSessionFromStorage({ localStore, sessionStore });

  assert.equal(localStore.getItem(SESSION_STORAGE_KEY_DEFAULT), null);
  assert.equal(sessionStore.getItem(SESSION_STORAGE_KEY_DEFAULT), null);
  assert.equal(loadSessionFromStorage({ localStore, sessionStore }), null);
});

test("defensively ignores a non-remembered record if found in localStorage and removes invalid payloads", () => {
  const localStore = createMemoryStorage();
  const sessionStore = createMemoryStorage();

  localStore.setItem(
    SESSION_STORAGE_KEY_DEFAULT,
    JSON.stringify({ ...sampleSession, rememberMe: false, persistence: "session" })
  );
  assert.equal(loadSessionFromStorage({ localStore, sessionStore }), null);
  assert.equal(localStore.getItem(SESSION_STORAGE_KEY_DEFAULT), null);

  // Blocked account is rejected
  localStore.setItem(
    SESSION_STORAGE_KEY_DEFAULT,
    JSON.stringify({ ...sampleSession, status: "blocked", rememberMe: true })
  );
  assert.equal(loadSessionFromStorage({ localStore, sessionStore }), null);
  assert.equal(localStore.getItem(SESSION_STORAGE_KEY_DEFAULT), null);
});

test("getScopedStoresForSession routes cache/UI state to matching storage", () => {
  const localStore = createMemoryStorage();
  const sessionStore = createMemoryStorage();

  const localScoped = getScopedStoresForSession({ ...sampleSession, rememberMe: true }, { localStore, sessionStore });
  assert.equal(localScoped.primary, localStore);
  assert.equal(localScoped.secondary, sessionStore);

  const sessionScoped = getScopedStoresForSession({ ...sampleSession, rememberMe: false }, { localStore, sessionStore });
  assert.equal(sessionScoped.primary, sessionStore);
  assert.equal(sessionScoped.secondary, localStore);
});

test("evaluateCrossTabStorageEvent protects session-only tabs from localStorage removal while syncing remembered tabs", () => {
  const remembered = { ...sampleSession, rememberMe: true };
  const sessionOnly = { ...sampleSession, rememberMe: false };

  // Removal of localStorage key logs out a remembered tab, but NOT a sessionStorage-only tab
  assert.equal(
    evaluateCrossTabStorageEvent({ key: SESSION_STORAGE_KEY_DEFAULT, newValue: null }, remembered).action,
    "logout"
  );
  assert.equal(
    evaluateCrossTabStorageEvent({ key: SESSION_STORAGE_KEY_DEFAULT, newValue: null }, sessionOnly).action,
    "none"
  );

  // Full localStorage.clear() (logout in another tab) logs out both
  assert.equal(evaluateCrossTabStorageEvent({ key: null, newValue: null }, sessionOnly).action, "logout");

  // Replaced sessionId for same account triggers replacement notice
  assert.equal(
    evaluateCrossTabStorageEvent(
      {
        key: SESSION_STORAGE_KEY_DEFAULT,
        newValue: JSON.stringify({ ...sampleSession, sessionId: "sess_99999_new" }),
      },
      sessionOnly
    ).action,
    "replaced"
  );
});
