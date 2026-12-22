import { STORAGE_KEYS } from "./config.js";
import {
  matchUid,
  getCurrentMonthKeyIST,
} from "./utils.js";
import {
  saveSessionToStorage,
  loadSessionFromStorage,
  clearSessionFromStorage,
  getScopedStoresForSession,
} from "./session-persistence.js";
import { isValidProfileAction } from "./profile-details-helpers.js";

/* ======================================================================
 * PERSISTENCE LOADERS (SESSION, THEME, BRANDING, UI & WORKSPACE CACHE)
 * ==================================================================== */
export function loadStoredSession() {
  return loadSessionFromStorage({ key: STORAGE_KEYS.SESSION });
}

export function saveStoredSession(session, rememberMe) {
  return saveSessionToStorage(session, rememberMe, { key: STORAGE_KEYS.SESSION });
}

export function clearStoredSession() {
  clearSessionFromStorage({ key: STORAGE_KEYS.SESSION });
}

export function loadReadNotifs() {
  try {
    const arr = JSON.parse(localStorage.getItem(STORAGE_KEYS.READ_NOTIFS) || "[]");
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

const systemDarkMedia = window.matchMedia
  ? window.matchMedia("(prefers-color-scheme: dark)")
  : null;

export function loadTheme() {
  try {
    const t = localStorage.getItem(STORAGE_KEYS.THEME) || "light";
    return ["dark", "light", "system"].includes(t) ? t : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(mode) {
  const valid = ["dark", "light", "system"].includes(mode) ? mode : "light";
  const effective =
    valid === "system" ? (systemDarkMedia?.matches ? "dark" : "light") : valid;
  document.documentElement.dataset.theme = effective;
  document.documentElement.dataset.themeMode = valid;
  try {
    const themeColor = effective === "dark" ? "#0B1120" : "#0F4C4C";
    let themeMeta = document.getElementById("kh-theme-color");
    if (!themeMeta) {
      themeMeta = document.createElement("meta");
      themeMeta.setAttribute("name", "theme-color");
      themeMeta.id = "kh-theme-color";
      document.head.appendChild(themeMeta);
    }
    themeMeta.setAttribute("content", themeColor);
  } catch (_) {}
  try {
    localStorage.setItem(STORAGE_KEYS.THEME, valid);
  } catch (_) {}
}

if (systemDarkMedia?.addEventListener) {
  systemDarkMedia.addEventListener("change", () => {
    if (state.theme === "system") applyTheme("system");
  });
}

export function loadStoredBranding() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.BRANDING);
    if (!raw) return { iconUrl: "" };
    const p = JSON.parse(raw);
    return {
      iconUrl: typeof p?.iconUrl === "string" ? p.iconUrl : "",
    };
  } catch {
    return { iconUrl: "" };
  }
}

export function saveStoredBranding(b) {
  try {
    localStorage.setItem(
      STORAGE_KEYS.BRANDING,
      JSON.stringify({ iconUrl: b?.iconUrl || "" })
    );
  } catch (_) {}
}

/* ======================================================================
 * TAB NORMALIZATION, HASH PARSING & BROWSER HISTORY ROUTER
 * ==================================================================== */
export const VALID_PORTAL_TABS = new Set([
  "dashboard",
  "payment",
  "payment-history",
  "upload-photo",
  "receipt",
  "maintenance",
  "profile",
  "manage-profile",
]);

export const TAB_HASH_ALIASES = {
  home: "dashboard",
  dashboard: "dashboard",
  pay: "payment",
  payment: "payment",
  history: "payment-history",
  payments: "payment-history",
  "payment-history": "payment-history",
  meters: "upload-photo",
  "upload-photo": "upload-photo",
  receipts: "receipt",
  receipt: "receipt",
  maintenance: "maintenance",
  profile: "profile",
  "manage-profile": "manage-profile",
};

export function normalizePortalTab(rawTab, fallback = "dashboard") {
  const cleaned = String(rawTab ?? "")
    .trim()
    .replace(/^#+/, "")
    .replace(/^\/+/, "")
    .toLowerCase();
  if (!cleaned) return fallback;
  if (TAB_HASH_ALIASES[cleaned]) return TAB_HASH_ALIASES[cleaned];
  if (VALID_PORTAL_TABS.has(cleaned)) return cleaned;
  return fallback;
}

export function parseTabFromLocationHash(hash) {
  const cleaned = String(hash ?? "")
    .trim()
    .replace(/^#+/, "")
    .replace(/^\/+/, "")
    .toLowerCase();
  if (!cleaned) return { tab: null };
  if (cleaned === "chat" || cleaned === "admin-chat") {
    return { tab: null, chatOpen: true };
  }
  if (cleaned === "notices" || cleaned === "notifications") {
    return { tab: null, notifsOpen: true };
  }
  if (TAB_HASH_ALIASES[cleaned]) {
    return { tab: TAB_HASH_ALIASES[cleaned] };
  }
  if (VALID_PORTAL_TABS.has(cleaned)) {
    return { tab: cleaned };
  }
  return { tab: null };
}

export function loadStoredUiState(session = null) {
  let base = {
    activeTab: "dashboard",
    profileAction: "",
    chatOpen: false,
    notifsOpen: false,
    contactOpen: false,
    qrOpen: false,
    selectedReceiptId: "",
  };
  try {
    const { primary } = getScopedStoresForSession(session);
    const rawUi = primary?.getItem(STORAGE_KEYS.UI_STATE);
    const rawTab = primary?.getItem(STORAGE_KEYS.ACTIVE_TAB);
    if (rawUi) {
      const p = JSON.parse(rawUi);
      if (p && typeof p === "object") {
        base = {
          activeTab: normalizePortalTab(p.activeTab || rawTab, "dashboard"),
          profileAction: isValidProfileAction(p.profileAction) ? p.profileAction : "",
          chatOpen: Boolean(p.chatOpen),
          notifsOpen: Boolean(p.notifsOpen),
          contactOpen: Boolean(p.contactOpen),
          qrOpen: Boolean(p.qrOpen),
          selectedReceiptId:
            typeof p.selectedReceiptId === "string" ? p.selectedReceiptId : "",
        };
      }
    } else if (rawTab) {
      base.activeTab = normalizePortalTab(rawTab, "dashboard");
    }
  } catch (_) {}

  try {
    const fromHash = parseTabFromLocationHash(window.location.hash);
    if (fromHash.tab) base.activeTab = fromHash.tab;
    if (fromHash.chatOpen) base.chatOpen = true;
    if (fromHash.notifsOpen) base.notifsOpen = true;
  } catch (_) {}

  return base;
}

export function saveStoredUiState() {
  if (!state.session) return;
  try {
    const activeTab = normalizePortalTab(state.activeTab, "dashboard");
    const payload = {
      activeTab,
      profileAction: isValidProfileAction(state.profileAction) ? state.profileAction : "",
      chatOpen: Boolean(state.chatOpen),
      notifsOpen: Boolean(state.notifsOpen),
      contactOpen: Boolean(state.contactOpen),
      qrOpen: Boolean(state.qrOpen),
      selectedReceiptId: state.selectedReceipt?.id
        ? String(state.selectedReceipt.id)
        : String(state.selectedReceiptId || ""),
    };
    const { primary, secondary } = getScopedStoresForSession(state.session);
    primary?.setItem(STORAGE_KEYS.ACTIVE_TAB, activeTab);
    primary?.setItem(STORAGE_KEYS.UI_STATE, JSON.stringify(payload));
    secondary?.removeItem(STORAGE_KEYS.ACTIVE_TAB);
    secondary?.removeItem(STORAGE_KEYS.UI_STATE);
  } catch (_) {}
}

export function buildHomeHistorySnapshot() {
  return {
    khNav: true,
    activeTab: "dashboard",
    profileAction: "",
    chatOpen: false,
    notifsOpen: false,
    contactOpen: false,
    mobileMenuOpen: false,
    profileMenuOpen: false,
    profileModalOpen: false,
    qrOpen: false,
    selectedReceiptId: "",
    lightboxOpen: false,
  };
}

export function buildNavHistorySnapshot(s) {
  const activeTab = normalizePortalTab(s?.activeTab, "dashboard");
  const profileAction = isValidProfileAction(s?.profileAction) ? s.profileAction : "";
  const selectedReceiptId = s?.selectedReceipt?.id
    ? String(s.selectedReceipt.id)
    : typeof s?.selectedReceiptId === "string"
    ? s.selectedReceiptId
    : "";
  return {
    khNav: true,
    activeTab,
    profileAction,
    chatOpen: Boolean(s?.chatOpen),
    notifsOpen: Boolean(s?.notifsOpen),
    contactOpen: Boolean(s?.contactOpen),
    mobileMenuOpen: Boolean(s?.mobileMenuOpen),
    profileMenuOpen: Boolean(s?.profileMenuOpen),
    profileModalOpen: Boolean(s?.profileModalOpen),
    qrOpen: Boolean(s?.qrOpen),
    selectedReceiptId,
    lightboxOpen: Boolean(s?.lightbox ?? s?.lightboxOpen),
  };
}

export function buildNavHistoryKey(snap) {
  return [
    snap.activeTab,
    snap.profileAction,
    snap.chatOpen ? "1" : "0",
    snap.notifsOpen ? "1" : "0",
    snap.contactOpen ? "1" : "0",
    snap.mobileMenuOpen ? "1" : "0",
    snap.profileMenuOpen ? "1" : "0",
    snap.profileModalOpen ? "1" : "0",
    snap.qrOpen ? "1" : "0",
    snap.selectedReceiptId,
    snap.lightboxOpen ? "1" : "0",
  ].join("|");
}

export function isHomeHistorySnapshot(snap) {
  return buildNavHistoryKey(snap) === buildNavHistoryKey(buildHomeHistorySnapshot());
}

export function isTransientMenuSnapshot(snap) {
  return Boolean(snap && (snap.mobileMenuOpen || snap.profileMenuOpen));
}

export function resolvePopstateSnapshot(eventState, locationHash) {
  if (eventState && typeof eventState === "object" && eventState.khNav === true) {
    return buildNavHistorySnapshot(eventState);
  }
  const parsed = parseTabFromLocationHash(locationHash);
  return buildNavHistorySnapshot({
    activeTab: parsed.tab || "dashboard",
    chatOpen: Boolean(parsed.chatOpen),
    notifsOpen: Boolean(parsed.notifsOpen),
  });
}

export function decideHistoryAction(prevSnapshot, nextSnapshot, stackKeys, requestedMode = "auto") {
  if (requestedMode === "skip") return "skip";
  const nextKey = buildNavHistoryKey(nextSnapshot);
  const prevKey = prevSnapshot ? buildNavHistoryKey(prevSnapshot) : "";
  if (prevKey && nextKey === prevKey) return "skip";
  if (requestedMode === "replace") return "replace";

  if (
    isTransientMenuSnapshot(prevSnapshot) &&
    !isTransientMenuSnapshot(nextSnapshot) &&
    stackKeys.length >= 2 &&
    stackKeys[stackKeys.length - 2] !== nextKey
  ) {
    return "replace";
  }

  if (
    requestedMode === "pop-if-back" &&
    stackKeys.length >= 2 &&
    stackKeys[stackKeys.length - 2] === nextKey
  ) {
    return "back";
  }

  return "push";
}

const navHistory = {
  initialized: false,
  lastSnapshot: null,
  stackKeys: [],
  suppressPopKey: "",
};

export function resetPortalHistoryTracker() {
  navHistory.initialized = false;
  navHistory.lastSnapshot = null;
  navHistory.stackKeys = [];
  navHistory.suppressPopKey = "";
}

export function initPortalHistory(currentSnap) {
  const homeSnap = buildHomeHistorySnapshot();
  const homeKey = buildNavHistoryKey(homeSnap);
  const curKey = buildNavHistoryKey(currentSnap);
  navHistory.initialized = true;

  try {
    if (isHomeHistorySnapshot(currentSnap)) {
      window.history.replaceState(homeSnap, "", "#dashboard");
      navHistory.lastSnapshot = homeSnap;
      navHistory.stackKeys = [homeKey];
    } else if (window.history.state && window.history.state.khNav === true) {
      window.history.replaceState(currentSnap, "", "#" + currentSnap.activeTab);
      navHistory.lastSnapshot = currentSnap;
      navHistory.stackKeys = [homeKey, curKey];
    } else {
      window.history.replaceState(homeSnap, "", "#dashboard");
      window.history.pushState(currentSnap, "", "#" + currentSnap.activeTab);
      navHistory.lastSnapshot = currentSnap;
      navHistory.stackKeys = [homeKey, curKey];
    }
  } catch (_) {
    navHistory.lastSnapshot = currentSnap;
    navHistory.stackKeys = [curKey];
  }
}

export function syncPortalHistory(requestedMode = "auto") {
  if (!state.session) return;
  const nextSnap = buildNavHistorySnapshot(state);
  const nextKey = buildNavHistoryKey(nextSnap);
  const targetHash = "#" + nextSnap.activeTab;

  if (!navHistory.initialized) {
    initPortalHistory(nextSnap);
    return;
  }

  const action = decideHistoryAction(
    navHistory.lastSnapshot,
    nextSnap,
    navHistory.stackKeys,
    requestedMode
  );
  if (action === "skip") return;

  try {
    if (action === "push") {
      window.history.pushState(nextSnap, "", targetHash);
      navHistory.stackKeys.push(nextKey);
      navHistory.lastSnapshot = nextSnap;
    } else if (action === "replace") {
      window.history.replaceState(nextSnap, "", targetHash);
      if (navHistory.stackKeys.length) {
        navHistory.stackKeys[navHistory.stackKeys.length - 1] = nextKey;
      } else {
        navHistory.stackKeys.push(nextKey);
      }
      navHistory.lastSnapshot = nextSnap;
    } else if (action === "back") {
      navHistory.stackKeys.pop();
      navHistory.lastSnapshot = nextSnap;
      navHistory.suppressPopKey = nextKey;
      window.history.back();
    }
  } catch (_) {
    navHistory.lastSnapshot = nextSnap;
  }
}

export function applyHistorySnapshotToState(snap) {
  state.activeTab = normalizePortalTab(snap.activeTab, "dashboard");
  state.profileAction = snap.profileAction || "";
  state.chatOpen = Boolean(snap.chatOpen);
  state.notifsOpen = Boolean(snap.notifsOpen);
  state.contactOpen = Boolean(snap.contactOpen);
  state.mobileMenuOpen = Boolean(snap.mobileMenuOpen);
  state.profileMenuOpen = Boolean(snap.profileMenuOpen);
  state.profileModalOpen = Boolean(snap.profileModalOpen);
  state.qrOpen = Boolean(snap.qrOpen);
  state.selectedReceiptId = snap.selectedReceiptId || "";
  state.selectedReceipt = state.selectedReceiptId
    ? state.bills.find((b) => String(b.id) === String(state.selectedReceiptId)) || null
    : null;
  if (!snap.lightboxOpen) {
    state.lightbox = null;
  }
}

export function loadStoredWorkspaceCache(session) {
  const empty = {
    property: null,
    flat: null,
    bills: [],
    myUtrs: [],
    allUtrNumbers: [],
    contactInfo: null,
  };
  if (!session?.uniqueId) return empty;
  try {
    const { primary } = getScopedStoresForSession(session);
    const raw = primary?.getItem(STORAGE_KEYS.WORKSPACE_CACHE);
    if (!raw) return empty;
    const p = JSON.parse(raw);
    if (!p || !matchUid(p.uniqueId, session.uniqueId)) return empty;
    return {
      property: p.property || null,
      flat: p.flat || null,
      bills: Array.isArray(p.bills) ? p.bills : [],
      myUtrs: Array.isArray(p.myUtrs) ? p.myUtrs : [],
      allUtrNumbers: Array.isArray(p.allUtrNumbers) ? p.allUtrNumbers : [],
      contactInfo: p.contactInfo || null,
    };
  } catch {
    return empty;
  }
}

export function saveStoredWorkspaceCache() {
  if (!state.session?.uniqueId) return;
  try {
    const { primary, secondary } = getScopedStoresForSession(state.session);
    primary?.setItem(
      STORAGE_KEYS.WORKSPACE_CACHE,
      JSON.stringify({
        uniqueId: state.session.uniqueId,
        property: state.property,
        flat: state.flat,
        bills: state.bills,
        myUtrs: state.myUtrs,
        allUtrNumbers: state.allUtrNumbers,
        contactInfo: state.contactInfo,
      })
    );
    secondary?.removeItem(STORAGE_KEYS.WORKSPACE_CACHE);
  } catch (_) {}
}

export function loadDownloadedReceipts(session = null) {
  const uid = String(session?.uniqueId || "").trim();
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DOWNLOADED_RECEIPTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const scoped = parsed[uid] || parsed[uid.toLowerCase()];
      return Array.isArray(scoped) ? scoped : [];
    }
    return [];
  } catch {
    return [];
  }
}

export function saveDownloadedReceipts(list = [], session = null) {
  const activeSession = session || state.session;
  const uid = String(activeSession?.uniqueId || "").trim();
  if (!uid) return;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DOWNLOADED_RECEIPTS);
    let map = {};
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        map = parsed;
      }
    }
    map[uid] = Array.isArray(list) ? list : [];
    localStorage.setItem(STORAGE_KEYS.DOWNLOADED_RECEIPTS, JSON.stringify(map));
  } catch (_) {}
}

/* ======================================================================
 * CENTRAL APPLICATION STATE
 * ==================================================================== */
const initialSession = loadStoredSession();
const initialUiState = loadStoredUiState(initialSession);
const initialWsCache = loadStoredWorkspaceCache(initialSession);
const initialSelectedReceipt =
  initialUiState.selectedReceiptId && Array.isArray(initialWsCache.bills)
    ? initialWsCache.bills.find(
        (b) => String(b.id) === String(initialUiState.selectedReceiptId)
      ) || null
    : null;

export const state = {
  session: initialSession,
  theme: loadTheme(),
  kickoutNotice: "",
  loginUser: "",
  loginError: "",
  loginBusy: false,
  showPass: false,
  rememberMe: false,
  showForgotHelp: false,
  forgotPass: {
    open: false,
    step: "email",
    email: "",
    emailLocked: false,
    otp: "",
    busy: false,
    error: "",
    success: "",
    docId: "",
    collection: "",
    renterName: "",
    remainingToday: 5,
  },
  branding: loadStoredBranding(),
  activeTab: initialSession ? initialUiState.activeTab : "dashboard",
  mobileMenuOpen: false,
  monthKey: getCurrentMonthKeyIST(),
  loadingWorkspace: false,
  hasSyncedWorkspace: false,
  property: initialWsCache.property,
  flat: initialWsCache.flat,
  bills: initialWsCache.bills,
  myUtrs: initialWsCache.myUtrs,
  allUtrNumbers: initialWsCache.allUtrNumbers,
  contactInfo: initialWsCache.contactInfo,
  mediaGlobal: null,
  mediaRenter: null,
  uploadingSlot: null,
  slotFeedback: {},
  renterDocs: null,
  tickets: [],
  notifications: [],
  readNotifIds: loadReadNotifs(),
  chatRoom: null,
  chatMessages: [],
  chatSending: false,
  chatError: "",
  selectedReceipt: initialSelectedReceipt,
  selectedReceiptId: initialSession ? initialUiState.selectedReceiptId : "",
  chatOpen: initialSession ? initialUiState.chatOpen : false,
  notifsOpen: initialSession ? initialUiState.notifsOpen : false,
  contactOpen: initialSession ? initialUiState.contactOpen : false,
  lightbox: null,
  utrFeedback: { error: "", success: "", busy: false },
  maintFeedback: { error: "", success: "", busy: false, priority: "Normal" },
  maintDraft: {
    title: "",
    categoryTags: ["Plumbing & Water"],
    urgency: "Normal",
    location: "Kitchen",
    description: "",
  },
  maintFilters: {
    status: "all",
    urgency: "all",
    category: "all",
    search: "",
    sortBy: "newest",
  },
  downloadedReceipts: loadDownloadedReceipts(initialSession),
  paymentHistoryView: "transactions",
  paymentHistoryPage: 1,
  paymentHistoryFilters: {
    status: "all",
    kind: "all",
    mode: "all",
    search: "",
  },
  passwordFeedback: { error: "", success: "", busy: false },
  passwordDraft: {
    currentPass: "",
    newPass: "",
    confirmPass: "",
    showPass: false,
    showNewPass: false,
    showConfirmPass: false,
  },
  profileAction: initialSession ? initialUiState.profileAction : "",
  profileFeedback: { error: "", success: "", busy: false },
  profileDetailsDraft: null,
  emailChangeOtp: {
    pending: false,
    targetEmail: "",
    pendingName: "",
    pendingMobile: "",
    otp: "",
    busy: false,
    remainingToday: 5,
  },
  profileMenuOpen: false,
  profileModalOpen: false,
  qrOpen: initialSession ? initialUiState.qrOpen : false,
  upiPayOpen: false,
};

let routerHandlers = {
  onRender: () => {},
  onChatOpen: () => {},
};

export function handleBrowserHistoryNavigation(eventState) {
  if (!state.session) return;
  const snap = resolvePopstateSnapshot(eventState, window.location.hash);
  const snapKey = buildNavHistoryKey(snap);

  if (navHistory.suppressPopKey && navHistory.suppressPopKey === snapKey) {
    navHistory.suppressPopKey = "";
    navHistory.lastSnapshot = snap;
    return;
  }
  navHistory.suppressPopKey = "";

  if (
    navHistory.stackKeys.length >= 2 &&
    navHistory.stackKeys[navHistory.stackKeys.length - 2] === snapKey
  ) {
    navHistory.stackKeys.pop();
  } else if (navHistory.stackKeys[navHistory.stackKeys.length - 1] !== snapKey) {
    navHistory.stackKeys.push(snapKey);
  }
  navHistory.lastSnapshot = snap;

  applyHistorySnapshotToState(snap);
  if (state.chatOpen) routerHandlers.onChatOpen();
  routerHandlers.onRender({ historyMode: "skip" });
  try {
    window.scrollTo(0, 0);
  } catch (_) {}
}

let routerListenersBound = false;

export function initRouterListeners({ onRender, onChatOpen } = {}) {
  if (typeof onRender === "function") routerHandlers.onRender = onRender;
  if (typeof onChatOpen === "function") routerHandlers.onChatOpen = onChatOpen;
  if (routerListenersBound) return;
  routerListenersBound = true;

  window.addEventListener("popstate", (e) => {
    handleBrowserHistoryNavigation(e.state);
  });

  window.addEventListener("hashchange", () => {
    if (!state.session) return;
    const currentKey = buildNavHistoryKey(buildNavHistorySnapshot(state));
    const parsed = parseTabFromLocationHash(window.location.hash);
    const nextSnap = buildNavHistorySnapshot({
      ...state,
      activeTab: parsed.tab || state.activeTab,
      chatOpen: parsed.chatOpen ? true : state.chatOpen,
      notifsOpen: parsed.notifsOpen ? true : state.notifsOpen,
    });
    if (buildNavHistoryKey(nextSnap) !== currentKey) {
      applyHistorySnapshotToState(nextSnap);
      if (state.chatOpen) routerHandlers.onChatOpen();
      routerHandlers.onRender({ historyMode: "replace" });
    }
  });
}