import { signOut } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  deleteField,
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import {
  auth,
  db,
  COLLECTIONS,
  STORAGE_KEYS,
  SESSION_REVOCATION_MESSAGES,
  ACCESS_DENIED_MSG,
  configureFirebaseAuthPersistence,
} from "./config.js";
import {
  normStr,
  normUid,
  isRenterRoleValue,
  normalizeAccountStatus,
  showToast,
} from "./utils.js";
import {
  state,
  saveStoredBranding,
  resetPortalHistoryTracker,
} from "./state-router.js";
import { evaluateCrossTabStorageEvent } from "./session-persistence.js";
import { isStaleSessionConflict } from "./login-helpers.js";

/* ======================================================================
 * SESSION CLEANUP & RENDER CALLBACK REGISTRATION
 * ==================================================================== */
const sessionCleanupCallbacks = new Set();
let authHandlers = {
  onRender: () => {},
};

export function registerSessionCleanup(fn) {
  if (typeof fn === "function") {
    sessionCleanupCallbacks.add(fn);
  }
}

export function initAuthHandlers({ onRender } = {}) {
  if (typeof onRender === "function") {
    authHandlers.onRender = onRender;
  }
}

export async function signOutFirebaseAuthSafe() {
  try {
    await signOut(auth);
  } catch (_) {}
}

/* ======================================================================
 * SINGLE-DEVICE SESSION ID GENERATION & SNAPSHOT VALIDATION
 * ==================================================================== */
export function generateSessionId(nowMs = Date.now()) {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `sess_${nowMs}_${globalThis.crypto.randomUUID().replace(/-/g, "")}`;
  }
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `sess_${nowMs}_${hex}`;
  }
  const fallback = `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  return `sess_${nowMs}_${fallback}`;
}

export function buildFirestoreSessionClaim(params) {
  const sid = normStr(params.sessionId);
  const uid = normStr(params.uniqueId);
  if (!sid) throw new Error("Cannot start session without a valid session ID.");
  if (!uid) throw new Error("Cannot start session without a valid account ID.");
  const nowMs = Number(params.nowMs || Date.now());

  const userDocPatch = {
    status: "active",
    isBlocked: false,
    sessionId: sid,
    activeSessionId: sid,
    lastLoginAtMs: nowMs,
    sessionUpdatedAtMs: nowMs,
    lastSessionSite: "site3_renter",
  };

  const sessionRegistryDoc = {
    uniqueId: uid,
    renterId: uid,
    userDocId: normStr(params.docId),
    userCollection: normStr(params.collection),
    name: normStr(params.name || ""),
    role: "renter",
    status: "active",
    sessionId: sid,
    loggedInAtMs: nowMs,
    updatedAtMs: nowMs,
    site: "site3_renter",
  };

  return { userDocPatch, sessionRegistryDoc };
}

export function evaluateUserDocSnapshot(params) {
  const { exists, data, localSession } = params;
  if (!exists || !data) {
    return {
      valid: false,
      status: "blocked",
      code: "DELETED",
      reason: SESSION_REVOCATION_MESSAGES.DELETED,
    };
  }
  const accountStatus = normalizeAccountStatus(data);
  if (accountStatus === "blocked") {
    return {
      valid: false,
      status: "blocked",
      code: "BLOCKED",
      reason: SESSION_REVOCATION_MESSAGES.BLOCKED,
    };
  }
  if (!isRenterRoleValue(data.role)) {
    return {
      valid: false,
      status: "blocked",
      code: "ROLE_REVOKED",
      reason: SESSION_REVOCATION_MESSAGES.ROLE_REVOKED || ACCESS_DENIED_MSG,
    };
  }
  const liveUid = normUid(data.uniqueId || data.renterId || data.userId || "");
  if (liveUid && liveUid !== normUid(localSession.uniqueId)) {
    return {
      valid: false,
      status: "blocked",
      code: "UID_CHANGED",
      reason: SESSION_REVOCATION_MESSAGES.UID_CHANGED,
    };
  }
  const localSid = normStr(localSession.sessionId);
  const remoteSid = normStr(data.sessionId || data.activeSessionId || "");
  if (localSid && remoteSid && remoteSid !== localSid) {
    const remoteUpdatedMs = Number(data.sessionUpdatedAtMs || data.lastLoginAtMs || 0);
    if (!isStaleSessionConflict(remoteUpdatedMs, localSession.loggedInAtMs)) {
      return {
        valid: false,
        status: "active",
        code: "SESSION_REPLACED",
        reason: SESSION_REVOCATION_MESSAGES.SESSION_REPLACED,
      };
    }
  }
  return { valid: true, status: "active" };
}

export function evaluateSessionDocSnapshot(params) {
  const { exists, data, localSession } = params;
  if (!exists || !data) {
    return { valid: true, status: "active" };
  }
  const accountStatus = normalizeAccountStatus(data);
  if (accountStatus === "blocked") {
    return {
      valid: false,
      status: "blocked",
      code: "BLOCKED",
      reason: SESSION_REVOCATION_MESSAGES.BLOCKED,
    };
  }
  const localSid = normStr(localSession.sessionId);
  const remoteSid = normStr(data.sessionId || data.activeSessionId || "");
  if (localSid && remoteSid && remoteSid !== localSid) {
    const remoteUpdatedMs = Number(data.updatedAtMs || data.loggedInAtMs || 0);
    if (!isStaleSessionConflict(remoteUpdatedMs, localSession.loggedInAtMs)) {
      return {
        valid: false,
        status: "active",
        code: "SESSION_REPLACED",
        reason: SESSION_REVOCATION_MESSAGES.SESSION_REPLACED,
      };
    }
  }
  return { valid: true, status: "active" };
}

/* ======================================================================
 * FIREBASE SESSION PERSISTENCE & REAL-TIME KICKOUT HANDLER
 * ==================================================================== */
export async function persistSessionToFirestore(session) {
  if (!session || !session.uniqueId || !session.sessionId) return;
  const { userDocPatch, sessionRegistryDoc } = buildFirestoreSessionClaim({
    sessionId: session.sessionId,
    uniqueId: session.uniqueId,
    docId: session.docId,
    collection: session.collection,
    name: session.name,
    nowMs: session.loggedInAtMs || Date.now(),
  });
  const userRef = doc(db, session.collection, session.docId);
  const sessRef = doc(db, COLLECTIONS.SESSIONS, session.uniqueId);
  const claimPromise = Promise.allSettled([
    setDoc(
      userRef,
      { ...userDocPatch, username: deleteField(), userName: deleteField() },
      { merge: true }
    ),
    setDoc(
      sessRef,
      { ...sessionRegistryDoc, username: deleteField(), userName: deleteField() },
      { merge: true }
    ),
  ]);
  await Promise.race([
    claimPromise,
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]);
}

export async function releaseSessionInFirestore(session) {
  if (!session || !session.uniqueId || !session.sessionId) return;
  try {
    const userRef = doc(db, session.collection, session.docId);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const d = snap.data() || {};
      if (String(d.sessionId || d.activeSessionId || "") === session.sessionId) {
        await updateDoc(userRef, {
          sessionId: "",
          activeSessionId: "",
          sessionUpdatedAtMs: Date.now(),
        }).catch(() => {});
      }
    }
  } catch (_) {}
  try {
    const sessRef = doc(db, COLLECTIONS.SESSIONS, session.uniqueId);
    const sSnap = await getDoc(sessRef);
    if (sSnap.exists()) {
      const sd = sSnap.data() || {};
      if (String(sd.sessionId || "") === session.sessionId) {
        await updateDoc(sessRef, {
          sessionId: "",
          updatedAtMs: Date.now(),
        }).catch(() => {});
      }
    }
  } catch (_) {}
}

export function forceLogout(reason = "", options = {}) {
  const prevSession = state.session;
  sessionCleanupCallbacks.forEach((fn) => {
    try {
      fn();
    } catch (_) {}
  });
  if (options?.clearRemote && prevSession) {
    void releaseSessionInFirestore(prevSession);
  }
  void signOutFirebaseAuthSafe();
  void configureFirebaseAuthPersistence(false);
  try {
    const preservedBranding = { iconUrl: state.branding?.iconUrl || "" };
    localStorage.clear();
    sessionStorage.clear();
    if (preservedBranding.iconUrl) {
      saveStoredBranding(preservedBranding);
    }
  } catch (_) {}

  state.session = null;
  state.rememberMe = false;
  state.loadingWorkspace = false;
  state.hasSyncedWorkspace = false;
  state.property = null;
  state.flat = null;
  state.bills = [];
  state.myUtrs = [];
  state.allUtrNumbers = [];
  state.contactInfo = null;
  state.mediaGlobal = null;
  state.mediaRenter = null;
  state.renterDocs = null;
  state.tickets = [];
  state.notifications = [];
  state.readNotifIds = new Set();
  state.chatRoom = null;
  state.chatMessages = [];
  state.chatSending = false;
  state.chatError = "";
  state.selectedReceipt = null;
  state.selectedReceiptId = "";
  state.chatOpen = false;
  state.notifsOpen = false;
  state.contactOpen = false;
  state.lightbox = null;
  state.mobileMenuOpen = false;
  state.activeTab = "dashboard";
  state.maintDraft = {
    title: "",
    categoryTags: ["Plumbing & Water"],
    urgency: "Normal",
    location: "Kitchen",
    description: "",
  };
  state.maintFilters = {
    status: "all",
    urgency: "all",
    category: "all",
    search: "",
    sortBy: "newest",
  };
  state.downloadedReceipts = [];
  state.paymentHistoryView = "transactions";
  state.paymentHistoryFilters = {
    status: "all",
    kind: "all",
    mode: "all",
    search: "",
  };
  state.passwordFeedback = { error: "", success: "", busy: false };
  state.passwordDraft = {
    currentPass: "",
    newPass: "",
    confirmPass: "",
    showPass: false,
    showNewPass: false,
    showConfirmPass: false,
  };
  state.profileAction = "";
  state.profileFeedback = { error: "", success: "", busy: false };
  state.profileDetailsDraft = null;
  state.emailChangeOtp = {
    pending: false,
    targetEmail: "",
    pendingName: "",
    pendingMobile: "",
    otp: "",
    busy: false,
    remainingToday: 5,
  };
  state.profileMenuOpen = false;
  state.profileModalOpen = false;
  state.qrOpen = false;
  state.loginUser = "";
  state.showForgotHelp = false;
  state.forgotPass = {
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
  };
  state.kickoutNotice = reason || "";

  resetPortalHistoryTracker();
  try {
    if (window.location.hash !== "") {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search
      );
    }
    window.scrollTo(0, 0);
  } catch (_) {}

  authHandlers.onRender({ historyMode: "skip" });
  if (reason) {
    showToast(reason, "error", { title: "Session Ended" });
  } else if (options?.notifyLogout) {
    showToast("Signed out successfully.", "info", { title: "Signed Out" });
  }
}

// Cross-tab logout & single-session sync
window.addEventListener("storage", (e) => {
  if (!state.session) return;
  const verdict = evaluateCrossTabStorageEvent(e, state.session, STORAGE_KEYS.SESSION);
  if (verdict.action === "logout") {
    forceLogout(verdict.reason || "Your session ended. Please sign in again.");
  } else if (verdict.action === "replaced") {
    forceLogout(SESSION_REVOCATION_MESSAGES.SESSION_REPLACED);
  }
});