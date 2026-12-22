import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import {
  db,
  COLLECTIONS,
  STORAGE_KEYS,
  ACCESS_DENIED_MSG,
  SESSION_REVOCATION_MESSAGES,
  SITE_5_RESET_URL,
  configureFirebaseAuthPersistence,
} from "./config.js";
import {
  mountMeterConsumptionChart,
  unmountMeterConsumptionChart,
} from "./meter-chart.js";
import {
  sanitizeUserFacingMessage,
  showToast,
  matchUid,
  isRenterRole,
  isBlockedUser,
  normalizeAccountStatus,
  sanitizeMediaUid,
  formatMonthLabel,
  formatDateTimeIST,
  todayISOIST,
  compressAndStampImage,
} from "./utils.js";
import {
  callAppsScript,
  sendAppsScriptNoCors,
  uploadImageToDrive,
} from "./api-drive.js";
import {
  state,
  applyTheme,
  normalizePortalTab,
  saveStoredSession,
  saveStoredUiState,
  syncPortalHistory,
  initRouterListeners,
  loadDownloadedReceipts,
  saveDownloadedReceipts,
} from "./state-router.js";
import { isSessionRemembered } from "./session-persistence.js";
import {
  initAuthHandlers,
  generateSessionId,
  persistSessionToFirestore,
  forceLogout,
} from "./auth-session.js";
import {
  initSyncHandlers,
  startBrandingListener,
  refreshAppsScriptData,
  startSessionListeners,
} from "./firebase-sync.js";
import {
  initChatHandlers,
  markChatRead,
  sendChat,
} from "./chat.js";
import { mountPaymentRoseEffects } from "./payment-rose.js";
import {
  initPwa,
  triggerPwaInstall,
  closeIosInstallGuide,
} from "./pwa.js";
import {
  renderLogin,
  renderPortal,
  renderForgotPasswordPanelHtml,
} from "./views.js";
import { morphElementTree } from "./dom-morph.js";
import { matchLoginAccount } from "./login-helpers.js";
import {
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
import {
  MOBILE_PREFIX_91,
  enforceMobilePrefix91,
  decidePersonalDetailsSaveAction,
  buildPersonalDetailsFirestorePatch,
} from "./profile-details-helpers.js";
import {
  createInitialPasswordDraft,
  resolvePasswordFieldVisibility,
  togglePasswordVisibilityField,
  clampPasswordLength,
  evaluateChangePasswordInputs,
  validateChangePasswordSubmission,
} from "./password-change-helpers.js";
import {
  toggleCategoryTagSelection,
  validateMaintenanceDraft,
  buildMaintenanceTicketPayload,
  normalizeUrgencyLevel,
} from "./maintenance-helpers.js";
import {
  buildPaymentHistoryLedger,
  recordDownloadedReceiptEntry,
  removeDownloadedReceiptEntry,
  buildPaymentHistoryCsv,
  buildDownloadableReceiptHtml,
} from "./payment-history-helpers.js";

function triggerBlobDownload(content, filename, mimeType) {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  } catch (_) {
    return false;
  }
}

function handleReceiptDownload(billId, mode = "html") {
  const bill = state.bills.find((b) => String(b.id) === String(billId));
  if (!bill) {
    showToast("Receipt not found.", "error", { title: "Unavailable" });
    return;
  }
  const nowMs = Date.now();
  const timestampLabel = formatDateTimeIST(nowMs);
  const formatLabel = mode === "print" ? "Print / PDF" : "HTML Receipt";

  if (mode === "print") {
    state.selectedReceipt = bill;
  } else {
    const html = buildDownloadableReceiptHtml({
      bill,
      property: state.property,
      flat: state.flat,
      renterName: state.flat?.renterName || state.session?.name || "Renter",
      uniqueId: state.session?.uniqueId || "",
      generatedAtLabel: timestampLabel,
    });
    const safeMonth = String(bill.billingMonth || bill.id || "Receipt")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    triggerBlobDownload(html, `KirayaHub-Receipt-${safeMonth}-${bill.id}.html`, "text/html;charset=utf-8");
  }

  state.downloadedReceipts = recordDownloadedReceiptEntry(state.downloadedReceipts, {
    bill,
    property: state.property,
    flat: state.flat,
    format: formatLabel,
    nowMs,
    downloadedAtLabel: timestampLabel,
  });
  saveDownloadedReceipts(state.downloadedReceipts);
  render({ historyMode: "skip" });

  if (mode === "print") {
    setTimeout(() => {
      try {
        window.print();
      } catch (_) {}
    }, 80);
    showToast("Receipt logged in Payment History and sent to Print / PDF.", "success", {
      title: "Print / Save PDF",
    });
  } else {
    showToast("Receipt downloaded and tracked in Payment History.", "success", {
      title: "Receipt Downloaded",
    });
  }
}

/* ======================================================================
 * APPLICATION RENDER ORCHESTRATOR
 * ==================================================================== */
let syncRenderRafId = 0;
let syncRenderTimerId = 0;
let wasChatOpen = false;
let lastChatScrollCount = 0;
let eventsAbortController = null;
let fpAbortController = null;

function cancelScheduledSyncRender() {
  if (syncRenderRafId && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(syncRenderRafId);
  }
  if (syncRenderTimerId) {
    clearTimeout(syncRenderTimerId);
  }
  syncRenderRafId = 0;
  syncRenderTimerId = 0;
}

export function scheduleSyncRender() {
  if (syncRenderRafId || syncRenderTimerId) return;
  const flush = () => {
    syncRenderRafId = 0;
    syncRenderTimerId = 0;
    render({ historyMode: "skip" });
  };
  if (
    typeof requestAnimationFrame === "function" &&
    typeof document !== "undefined" &&
    !document.hidden
  ) {
    syncRenderRafId = requestAnimationFrame(flush);
  } else {
    syncRenderTimerId = window.setTimeout(flush, 16);
  }
}

export function render(options = {}) {
  cancelScheduledSyncRender();
  const historyMode = options?.historyMode || "auto";
  if (state.session) {
    state.activeTab = normalizePortalTab(state.activeTab, "dashboard");
    state.selectedReceiptId = state.selectedReceipt?.id
      ? String(state.selectedReceipt.id)
      : "";
    saveStoredUiState();
    syncPortalHistory(historyMode);
  }
  const root = document.getElementById("app");
  if (!root) return;
  const shouldKeepMeterChart = Boolean(state.session && state.activeTab === "upload-photo");
  if (!shouldKeepMeterChart) {
    unmountMeterConsumptionChart();
  }
  const nextHtml = state.session ? renderPortal() : renderLogin();
  morphElementTree(root, nextHtml);
  bindEvents();
  mountPaymentRoseEffects();
  if (shouldKeepMeterChart) {
    mountMeterConsumptionChart("kh-meter-trend-chart-root", state.bills);
  }

  // Render QR canvases if visible and URI changed
  ["upi-qr-canvas", "receipt-qr-canvas"].forEach((id) => {
    const canvas = document.getElementById(id);
    if (canvas && canvas.dataset.upiUri && window.QRCode) {
      if (canvas.__renderedUpiUri !== canvas.dataset.upiUri) {
        canvas.__renderedUpiUri = canvas.dataset.upiUri;
        window.QRCode.toCanvas(canvas, canvas.dataset.upiUri, {
          width: id === "upi-qr-canvas" ? 200 : 164,
          margin: 1,
        });
      }
    }
  });

  const isChatOpen = Boolean(state.session && state.chatOpen);
  const chatBox = document.getElementById("chat-scroll-box");
  if (chatBox && (!wasChatOpen || state.chatMessages.length !== lastChatScrollCount)) {
    chatBox.scrollTop = chatBox.scrollHeight;
  }
  wasChatOpen = isChatOpen;
  lastChatScrollCount = isChatOpen ? state.chatMessages.length : 0;
}

/* ======================================================================
 * DOM EVENT BINDINGS
 * ==================================================================== */
let maintTagsScrollLeft = 0;

export function bindEvents() {
  if (fpAbortController) {
    fpAbortController.abort();
    fpAbortController = null;
  }
  if (eventsAbortController) {
    eventsAbortController.abort();
  }
  eventsAbortController = new AbortController();
  const { signal } = eventsAbortController;
  const onEl = (el, evt, handler, opts) => {
    if (!el) return;
    el.addEventListener(evt, handler, { ...(opts || {}), signal });
  };

  // Login Form
  const loginRemember = document.getElementById("login-remember");
  if (loginRemember) {
    onEl(loginRemember, "change", () => {
      state.rememberMe = Boolean(loginRemember.checked);
    });
  }

  const loginForm = document.getElementById("login-form");
  if (loginForm) {
    onEl(loginForm, "submit", async (e) => {
      e.preventDefault();
      const rawUser = document.getElementById("login-user").value.trim();
      const p = document.getElementById("login-pass").value;
      const rememberMe = Boolean(document.getElementById("login-remember")?.checked);
      state.loginUser = rawUser;
      state.rememberMe = rememberMe;
      state.loginError = "";
      state.kickoutNotice = "";
      state.loginBusy = true;
      render();
      try {
        const all = [];
        for (const col of [COLLECTIONS.PRIMARY_USERS, COLLECTIONS.FALLBACK_USERS]) {
          try {
            const snap = await getDocs(collection(db, col));
            snap.forEach((d) => all.push({ docId: d.id, collection: col, ...d.data() }));
          } catch (_) {}
        }
        const matched = matchLoginAccount(all, rawUser, p);
        if (!matched) {
          state.loginError = "Invalid Unique ID, Email ID, or Password.";
        } else if (!isRenterRole(matched.role)) {
          state.loginError = ACCESS_DENIED_MSG;
        } else if (normalizeAccountStatus(matched) === "blocked" || isBlockedUser(matched)) {
          state.loginError = SESSION_REVOCATION_MESSAGES.BLOCKED;
        } else {
          const uid = String(matched.uniqueId || matched.renterId || matched.userId || "").trim();
          if (!uid) {
            state.loginError = "Your Renter account is missing a Unique ID.";
          } else {
            const nowMs = Date.now();
            const sessionId = generateSessionId(nowMs);
            const sess = {
              docId: matched.docId,
              collection: matched.collection,
              uniqueId: uid,
              name: String(matched.name || matched.email || "Renter").trim(),
              email: String(matched.email || "").trim(),
              phone: String(matched.phone || matched.mobile || "").trim(),
              mobile: String(matched.mobile || matched.phone || "").trim(),
              role: "renter",
              status: "active",
              sessionId,
              rememberMe,
              aadhaar: String(matched.aadhaar || ""),
              assignedProperty: String(matched.assignedProperty || ""),
              assignedFlat: String(matched.assignedFlat || ""),
              propertyId: String(matched.propertyId || ""),
              flatId: String(matched.flatId || ""),
              renterPhotoUrl: String(matched.renterPhotoUrl || ""),
              aadhaarFrontUrl: String(matched.aadhaarFrontUrl || ""),
              aadhaarBackUrl: String(matched.aadhaarBackUrl || ""),
              loggedInAtMs: nowMs,
            };
            await configureFirebaseAuthPersistence(rememberMe);
            await persistSessionToFirestore(sess);
            const persistedSession = saveStoredSession(sess, rememberMe);
            state.session = persistedSession;
            state.downloadedReceipts = loadDownloadedReceipts(persistedSession);
            state.loginUser = "";
            state.loginBusy = false;
            startSessionListeners(persistedSession);
            render();
            showToast("Signed in successfully.", "success", { title: "Welcome Back" });
            return;
          }
        }
      } catch {
        state.loginError = "Connection error while verifying credentials.";
      }
      state.loginBusy = false;
      if (state.loginError) {
        showToast(state.loginError, "error", { title: "Sign In Failed" });
      }
      render();
    });
  }

  const toggleLoginPass = document.getElementById("toggle-login-pass");
  if (toggleLoginPass) {
    onEl(toggleLoginPass, "click", () => {
      state.showPass = !state.showPass;
      const passInput = document.getElementById("login-pass");
      if (passInput) {
        passInput.type = state.showPass ? "text" : "password";
      }
      toggleLoginPass.setAttribute("aria-label", state.showPass ? "Hide password" : "Show password");
      toggleLoginPass.setAttribute("aria-pressed", state.showPass ? "true" : "false");
      toggleLoginPass.innerHTML = state.showPass
        ? `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>`;
    });
  }

  const syncForgotPassSlot = () => {
    const btn = document.getElementById("forgot-pass-help-btn");
    const slot = document.getElementById("forgot-pass-help-slot");
    if (btn) {
      btn.setAttribute("aria-expanded", state.forgotPass?.open ? "true" : "false");
    }
    if (slot) {
      slot.innerHTML = renderForgotPasswordPanelHtml();
      bindForgotPasswordEvents();
    }
  };

  const resetForgotPassState = (open = false) => {
    state.showForgotHelp = open;
    state.forgotPass = {
      open,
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
  };

  const handleSendResetOtp = async () => {
    const fp = state.forgotPass;
    if (!fp || fp.busy) return;
    const emailEl = document.getElementById("fp-email");
    const rawEmail = fp.emailLocked ? fp.email : String(emailEl?.value || fp.email || "").trim();
    const cleanEmail = normalizeResetEmail(rawEmail);

    fp.email = rawEmail;
    fp.error = "";
    fp.success = "";

    if (!isValidResetEmail(cleanEmail)) {
      fp.error = "Please enter a valid email address.";
      syncForgotPassSlot();
      return;
    }

    fp.busy = true;
    syncForgotPassSlot();

    try {
      const all = [];
      for (const col of [COLLECTIONS.FALLBACK_USERS, COLLECTIONS.PRIMARY_USERS]) {
        try {
          const snap = await getDocs(collection(db, col));
          snap.forEach((d) => all.push({ docId: d.id, collectionName: col, ...d.data() }));
        } catch (_) {}
      }

      const matched = findAccountByEmail(all, cleanEmail);
      if (!matched) {
        fp.busy = false;
        fp.error = FORGOT_PASSWORD_MESSAGES.EMAIL_NOT_FOUND;
        syncForgotPassSlot();
        return;
      }

      const nowMs = Date.now();
      const todayStr = getTodayDateKey(nowMs);
      const emailKey = sanitizeEmailForDocId(cleanEmail);
      const limitRef = doc(db, COLLECTIONS.OTP_LIMITS, emailKey);
      const limitSnap = await getDoc(limitRef);
      const limitEval = evaluateDailyOtpLimit(
        limitSnap.exists() ? limitSnap.data() : null,
        todayStr
      );

      if (!limitEval.allowed) {
        fp.busy = false;
        fp.remainingToday = 0;
        fp.error = limitEval.error;
        showToast(fp.error, "error", { title: "Daily OTP Limit Reached" });
        syncForgotPassSlot();
        return;
      }

      const otp = generateSixDigitOtp();
      const otpRecord = buildPasswordOtpRecord({
        otp,
        collectionName: matched.collectionName,
        docId: matched.docId,
        nowMs,
      });

      await setDoc(doc(db, COLLECTIONS.PASSWORD_OTPS, emailKey), otpRecord);
      await setDoc(limitRef, limitEval.nextRecord);
      await sendAppsScriptNoCors(buildAppsScriptOtpPayload(cleanEmail, otp));

      fp.email = cleanEmail;
      fp.emailLocked = true;
      fp.docId = matched.docId;
      fp.collection = matched.collectionName;
      fp.renterName = String(matched.name || "").trim();
      fp.step = "otp";
      fp.otp = "";
      fp.busy = false;
      fp.remainingToday = limitEval.remainingAfter;
      fp.success = FORGOT_PASSWORD_MESSAGES.OTP_SENT;
      showToast(FORGOT_PASSWORD_MESSAGES.OTP_SENT, "success", { title: "OTP Sent" });
      syncForgotPassSlot();
      document.getElementById("fp-otp")?.focus();
    } catch (err) {
      fp.busy = false;
      fp.error = sanitizeUserFacingMessage(err?.message, "Could not send OTP right now. Please try again.");
      showToast(fp.error, "error", { title: "OTP Failed" });
      syncForgotPassSlot();
    }
  };

  const handleVerifyResetOtp = async () => {
    const fp = state.forgotPass;
    if (!fp || fp.busy || !fp.email) return;
    const otpEl = document.getElementById("fp-otp");
    const enteredOtp = String(otpEl?.value || fp.otp || "").replace(/\s+/g, "").trim();
    fp.otp = enteredOtp;
    fp.error = "";
    fp.success = "";

    if (!/^\d{6}$/.test(enteredOtp)) {
      fp.error = "Please enter the 6-digit OTP sent to your Gmail.";
      syncForgotPassSlot();
      return;
    }

    fp.busy = true;
    syncForgotPassSlot();

    try {
      const cleanEmail = normalizeResetEmail(fp.email);
      const emailKey = sanitizeEmailForDocId(cleanEmail);
      const otpRef = doc(db, COLLECTIONS.PASSWORD_OTPS, emailKey);
      const otpSnap = await getDoc(otpRef);
      const nowMs = Date.now();
      const verdict = verifyPasswordOtpRecord(
        otpSnap.exists() ? otpSnap.data() : null,
        enteredOtp,
        nowMs
      );

      if (!verdict.valid) {
        fp.busy = false;
        fp.error = verdict.error;
        showToast(verdict.error, "error", { title: "OTP Verification Failed" });
        syncForgotPassSlot();
        return;
      }

      await deleteDoc(otpRef);

      const collectionName = verdict.collectionName || fp.collection;
      const docId = verdict.docId || fp.docId;
      const resetToken = generateResetToken();
      const tokenRecord = buildResetTokenRecord({
        collectionName,
        docId,
        nowMs,
      });

      await setDoc(doc(db, COLLECTIONS.RESET_TOKENS, resetToken), tokenRecord);

      const resetLink = buildSite5ResetLink(SITE_5_RESET_URL, resetToken, cleanEmail);
      await sendAppsScriptNoCors(buildAppsScriptLinkPayload(cleanEmail, resetLink));

      fp.step = "sent";
      fp.otp = "";
      fp.busy = false;
      fp.error = "";
      fp.success = FORGOT_PASSWORD_MESSAGES.LINK_SENT;
      showToast(FORGOT_PASSWORD_MESSAGES.LINK_SENT, "success", { title: "Reset Link Sent" });
      syncForgotPassSlot();
    } catch (err) {
      fp.busy = false;
      fp.error = sanitizeUserFacingMessage(err?.message, "Could not verify OTP. Please try again.");
      showToast(fp.error, "error", { title: "Verification Failed" });
      syncForgotPassSlot();
    }
  };

  const bindForgotPasswordEvents = () => {
    if (fpAbortController) {
      fpAbortController.abort();
    }
    fpAbortController = new AbortController();
    const fpSignal = fpAbortController.signal;
    const onFp = (el, evt, handler) => {
      if (!el) return;
      el.addEventListener(evt, handler, { signal: fpSignal });
    };

    const closeBtn = document.getElementById("fp-close-btn");
    if (closeBtn) {
      onFp(closeBtn, "click", () => {
        resetForgotPassState(false);
        syncForgotPassSlot();
      });
    }

    const fpEmail = document.getElementById("fp-email");
    if (fpEmail) {
      onFp(fpEmail, "input", () => {
        if (!state.forgotPass.emailLocked) {
          state.forgotPass.email = fpEmail.value;
        }
      });
      onFp(fpEmail, "keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          void handleSendResetOtp();
        }
      });
    }

    const sendOtpBtn = document.getElementById("fp-send-otp-btn");
    if (sendOtpBtn) {
      onFp(sendOtpBtn, "click", () => {
        void handleSendResetOtp();
      });
    }

    const resendOtpBtn = document.getElementById("fp-resend-otp-btn");
    if (resendOtpBtn) {
      onFp(resendOtpBtn, "click", () => {
        void handleSendResetOtp();
      });
    }

    const fpOtp = document.getElementById("fp-otp");
    if (fpOtp) {
      onFp(fpOtp, "input", () => {
        fpOtp.value = fpOtp.value.replace(/\D+/g, "").slice(0, 6);
        state.forgotPass.otp = fpOtp.value;
      });
      onFp(fpOtp, "keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          void handleVerifyResetOtp();
        }
      });
    }

    const verifyOtpBtn = document.getElementById("fp-verify-otp-btn");
    if (verifyOtpBtn) {
      onFp(verifyOtpBtn, "click", () => {
        void handleVerifyResetOtp();
      });
    }
  };

  const forgotPassHelpBtn = document.getElementById("forgot-pass-help-btn");
  if (forgotPassHelpBtn) {
    onEl(forgotPassHelpBtn, "click", () => {
      const nextOpen = !state.forgotPass?.open;
      resetForgotPassState(nextOpen);
      syncForgotPassSlot();
      if (nextOpen) {
        document.getElementById("fp-email")?.focus();
      }
    });
    if (state.forgotPass?.open) {
      bindForgotPasswordEvents();
    }
  }

  // Tab Switching
  document.querySelectorAll("[data-tab]").forEach((btn) =>
    onEl(btn, "click", () => {
      state.activeTab = btn.dataset.tab;
      state.mobileMenuOpen = false;
      state.passwordFeedback = { error: "", success: "", busy: false };
      state.passwordDraft = createInitialPasswordDraft();
      state.profileFeedback = { error: "", success: "", busy: false };
      if (btn.dataset.tab !== "manage-profile") state.profileAction = "";
      render();
    })
  );

  // Quick Actions
  document.querySelectorAll("[data-action]").forEach((btn) =>
    onEl(btn, "click", (ev) => {
      const act = btn.dataset.action;
      if (act === "logout") forceLogout("", { clearRemote: true, notifyLogout: true });
      if (act === "refresh-ws") refreshAppsScriptData({ notify: true });
      if (act === "open-chat") {
        state.mobileMenuOpen = false;
        state.chatOpen = true;
        markChatRead();
        render();
      }
      if (act === "open-notifs") {
        state.mobileMenuOpen = false;
        state.notifsOpen = true;
        const hadUnread = state.notifications.some((n) => !state.readNotifIds.has(n.id));
        state.notifications.forEach((n) => state.readNotifIds.add(n.id));
        localStorage.setItem(STORAGE_KEYS.READ_NOTIFS, JSON.stringify([...state.readNotifIds]));
        render();
        if (hadUnread) {
          showToast("Notices marked as read.", "info", { title: "Notices" });
        }
      }
      if (act === "open-contact") {
        state.mobileMenuOpen = false;
        state.contactOpen = true;
        render();
        if (!state.loadingWorkspace) {
          void refreshAppsScriptData({ silent: true });
        }
      }
      if (act === "toggle-mobile-menu") {
        const opening = !state.mobileMenuOpen;
        state.mobileMenuOpen = opening;
        render({ historyMode: opening ? "push" : "pop-if-back" });
      }
      if (act === "close-mobile-menu") {
        state.mobileMenuOpen = false;
        render({ historyMode: "pop-if-back" });
      }
      if (act === "toggle-profile-menu") {
        const opening = !state.profileMenuOpen;
        state.profileMenuOpen = opening;
        render({ historyMode: opening ? "push" : "pop-if-back" });
      }
      if (act === "toggle-qr") {
        const opening = !state.qrOpen;
        state.qrOpen = opening;
        render({ historyMode: opening ? "push" : "pop-if-back" });
      }
      if (act === "open-full-profile") {
        state.profileMenuOpen = false;
        state.profileModalOpen = false;
        state.activeTab = "profile";
        state.profileAction = "";
        state.profileFeedback = { error: "", success: "", busy: false };
        state.passwordFeedback = { error: "", success: "", busy: false };
        state.passwordDraft = createInitialPasswordDraft();
        render();
      }
      if (act === "download-renter-photo") {
        const photoUrl = String(btn.dataset.photoUrl || "").trim();
        if (!photoUrl) {
          showToast("No renter photo uploaded yet.", "info", { title: "Photo Unavailable" });
          return;
        }
        try {
          const link = document.createElement("a");
          link.href = photoUrl;
          link.download = `Renter-Photo-${String(state.session?.uniqueId || "renter").replace(/[^a-zA-Z0-9_-]+/g, "")}.jpg`;
          link.rel = "noopener noreferrer";
          link.click();
          showToast("Photo download started.", "success", { title: "Download Photo" });
        } catch (_) {
          showToast("Could not download renter photo.", "error", { title: "Download Failed" });
        }
      }
      if (act === "open-upi-pay") {
        const upiId = btn.dataset.upiId || "";
        if (upiId && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(upiId).catch(() => {});
        }
      }
      if (act === "download-upi-qr") {
        const srcCanvas = document.getElementById("upi-qr-canvas");
        if (!srcCanvas) {
          showToast("QR code is not ready yet.", "error", { title: "Download Failed" });
          return;
        }
        try {
          const out = document.createElement("canvas");
          out.width = 420;
          out.height = 500;
          const ctx = out.getContext("2d");
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, out.width, out.height);
          ctx.fillStyle = "#0F4C4C";
          ctx.font = "bold 22px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(btn.dataset.upiName || "KirayaHub Rent UPI", out.width / 2, 46);
          ctx.drawImage(srcCanvas, 70, 68, 280, 280);
          ctx.fillStyle = "#0F172A";
          ctx.font = "bold 17px monospace";
          ctx.fillText(btn.dataset.upiId || "", out.width / 2, 388);
          if (btn.dataset.upiAmt) {
            ctx.fillStyle = "#0F4C4C";
            ctx.font = "bold 20px sans-serif";
            ctx.fillText(`Payable: ${btn.dataset.upiAmt}`, out.width / 2, 428);
          }
          const amtNum = Number(btn.dataset.upiAmtNum || 0);
          ctx.fillStyle = amtNum > 2000 ? "#B45309" : "#64748B";
          ctx.font = "13px sans-serif";
          ctx.fillText(
            amtNum > 2000
              ? "Gallery scan max ₹2,000 • Pay >₹2,000 via UPI ID"
              : "Scan with BHIM, Google Pay, PhonePe, or Paytm",
            out.width / 2,
            466
          );
          const link = document.createElement("a");
          link.download = "KirayaHub-Rent-UPI-QR.png";
          link.href = out.toDataURL("image/png");
          link.click();
          if (amtNum > 2000) {
            showToast(
              "QR saved, but UPI apps limit gallery QR scans to ₹2,000. Use Pay to UPI ID for amounts above ₹2,000.",
              "error",
              { title: "₹2,000 Gallery QR Limit" }
            );
          } else {
            showToast("QR code saved. Open BHIM or any UPI app and scan from gallery.", "success", {
              title: "QR Downloaded",
            });
          }
        } catch (_) {
          showToast("Could not download QR image.", "error", { title: "Download Failed" });
        }
      }
      if (act === "install-pwa") {
        const wasMenuOpen = state.mobileMenuOpen;
        state.mobileMenuOpen = false;
        void triggerPwaInstall().then((res) => {
          if (wasMenuOpen && (res?.status === "unavailable" || res?.status === "iframe-blocked")) {
            render({ historyMode: "skip" });
          }
        });
      }
      if (act === "export-payment-csv") {
        const entries = buildPaymentHistoryLedger({
          bills: state.bills,
          myUtrs: state.myUtrs,
          downloadedReceipts: state.downloadedReceipts,
          property: state.property,
          flat: state.flat,
        });
        if (!entries.length) {
          showToast("No transactions available to export.", "info", { title: "Nothing to Export" });
          return;
        }
        const csv = buildPaymentHistoryCsv(entries);
        const uid = String(state.session?.uniqueId || "renter").replace(/[^a-zA-Z0-9_-]+/g, "");
        triggerBlobDownload(csv, `KirayaHub-Payment-History-${uid}.csv`, "text/csv;charset=utf-8");
        showToast("Payment history CSV downloaded.", "success", { title: "Export Complete" });
      }
      if (act === "clear-download-log") {
        state.downloadedReceipts = [];
        saveDownloadedReceipts([]);
        render({ historyMode: "skip" });
        showToast("Downloaded receipts log cleared.", "info", { title: "Log Cleared" });
      }
    })
  );

  // Overlays Close
  document.querySelectorAll("[data-close-overlay]").forEach((el) =>
    onEl(el, "click", () => {
      const t = el.dataset.closeOverlay;
      if (t === "receipt") state.selectedReceipt = null;
      if (t === "chat") state.chatOpen = false;
      if (t === "notifs") state.notifsOpen = false;
      if (t === "contact") state.contactOpen = false;
      if (t === "lightbox") state.lightbox = null;
      if (t === "profile-menu") state.profileMenuOpen = false;
      if (t === "profile-modal") {
        state.profileModalOpen = false;
        state.profileAction = "";
      }
      if (t === "upi-pay") {
        state.upiPayOpen = false;
        render({ historyMode: "skip" });
        return;
      }
      if (t === "ios-install") {
        closeIosInstallGuide();
        render({ historyMode: "skip" });
        return;
      }
      render({ historyMode: "pop-if-back" });
    })
  );

  // Open Receipt
  document.querySelectorAll("[data-open-receipt]").forEach((btn) =>
    onEl(btn, "click", () => {
      state.selectedReceipt = state.bills.find((b) => String(b.id) === btn.dataset.openReceipt) || null;
      render();
    })
  );

  // Download & Print Receipt (tracks in Payment History -> Downloaded Receipts)
  document.querySelectorAll("[data-download-receipt]").forEach((btn) =>
    onEl(btn, "click", () => {
      handleReceiptDownload(btn.dataset.downloadReceipt, "html");
    })
  );
  document.querySelectorAll("[data-print-receipt]").forEach((btn) =>
    onEl(btn, "click", () => {
      handleReceiptDownload(btn.dataset.printReceipt, "print");
    })
  );
  document.querySelectorAll("[data-remove-download-log]").forEach((btn) =>
    onEl(btn, "click", () => {
      state.downloadedReceipts = removeDownloadedReceiptEntry(
        state.downloadedReceipts,
        btn.dataset.removeDownloadLog
      );
      saveDownloadedReceipts(state.downloadedReceipts);
      render({ historyMode: "skip" });
      showToast("Removed from downloaded receipts log.", "info", { title: "Entry Removed" });
    })
  );

  // Payment History View Switcher & Filters
  document.querySelectorAll("[data-ph-view]").forEach((btn) =>
    onEl(btn, "click", () => {
      const next = btn.dataset.phView === "downloads" ? "downloads" : "transactions";
      if (state.paymentHistoryView !== next) {
        state.paymentHistoryView = next;
        render({ historyMode: "skip" });
      }
    })
  );
  document.querySelectorAll("[data-ph-filter-status]").forEach((btn) =>
    onEl(btn, "click", () => {
      state.paymentHistoryFilters.status = btn.dataset.phFilterStatus || "all";
      state.paymentHistoryPage = 1;
      render({ historyMode: "skip" });
    })
  );
  const phSearch = document.getElementById("ph-search");
  if (phSearch) {
    onEl(phSearch, "input", () => {
      const pos = phSearch.selectionStart ?? phSearch.value.length;
      state.paymentHistoryFilters.search = phSearch.value;
      state.paymentHistoryPage = 1;
      render({ historyMode: "skip" });
      const nextEl = document.getElementById("ph-search");
      if (nextEl && document.activeElement !== nextEl) {
        nextEl.focus();
        try {
          nextEl.setSelectionRange(pos, pos);
        } catch (_) {}
      }
    });
  }
  const phKind = document.getElementById("ph-filter-kind");
  if (phKind) {
    onEl(phKind, "change", () => {
      state.paymentHistoryFilters.kind = phKind.value || "all";
      state.paymentHistoryPage = 1;
      render({ historyMode: "skip" });
    });
  }
  const phMode = document.getElementById("ph-filter-mode");
  if (phMode) {
    onEl(phMode, "change", () => {
      state.paymentHistoryFilters.mode = phMode.value || "all";
      state.paymentHistoryPage = 1;
      render({ historyMode: "skip" });
    });
  }
  document.querySelectorAll("[data-ph-clear-filters]").forEach((btn) =>
    onEl(btn, "click", () => {
      state.paymentHistoryFilters = { status: "all", kind: "all", mode: "all", search: "" };
      state.paymentHistoryPage = 1;
      render({ historyMode: "skip" });
    })
  );
  document.querySelectorAll("[data-ph-page]").forEach((btn) =>
    onEl(btn, "click", () => {
      if (btn.disabled) return;
      const targetPage = Math.max(1, Number(btn.dataset.phPage) || 1);
      if (state.paymentHistoryPage !== targetPage) {
        state.paymentHistoryPage = targetPage;
        render({ historyMode: "skip" });
      }
    })
  );

  // Zoom Lightbox
  document.querySelectorAll("[data-zoom-src]").forEach((btn) =>
    onEl(btn, "click", () => {
      let fallbacks = [];
      if (btn.dataset.zoomFallbacks) {
        try {
          fallbacks = JSON.parse(btn.dataset.zoomFallbacks);
        } catch (_) {}
      }
      state.lightbox = {
        src: btn.dataset.zoomSrc,
        title: btn.dataset.zoomTitle || "Preview",
        fallbacks,
      };
      render();
    })
  );

  // Resilient Google Drive Chat & Lightbox Image Fallback Loader
  document.querySelectorAll('img[data-chat-img="1"]').forEach((imgEl) => {
    onEl(imgEl, "error", () => {
      let urls = [];
      try {
        urls = JSON.parse(imgEl.dataset.fallbacks || "[]");
      } catch (_) {}
      const nextIdx = Number(imgEl.dataset.fallbackIdx || "0") + 1;
      if (Array.isArray(urls) && nextIdx < urls.length && urls[nextIdx]) {
        imgEl.dataset.fallbackIdx = String(nextIdx);
        imgEl.src = urls[nextIdx];
        const parentBtn = imgEl.closest("[data-zoom-src]");
        if (parentBtn) parentBtn.dataset.zoomSrc = urls[nextIdx];
      } else {
        imgEl.classList.add("hidden");
        const fallbackNotice = imgEl.parentElement?.querySelector('[data-chat-img-fallback="1"]');
        if (fallbackNotice) fallbackNotice.classList.remove("hidden");
      }
    });
    onEl(imgEl, "load", () => {
      const box = document.getElementById("chat-scroll-box");
      if (box) box.scrollTop = box.scrollHeight;
    });
  });

  // Copy UPI
  document.querySelectorAll("[data-copy-upi]").forEach((btn) =>
    onEl(btn, "click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copyUpi);
        btn.textContent = "Copied";
        showToast("UPI ID copied to clipboard.", "success", { title: "Copied" });
        setTimeout(() => (btn.textContent = "Copy"), 1800);
      } catch (_) {
        showToast("Could not copy UPI ID.", "error", { title: "Copy Failed" });
      }
    })
  );

  // Copy Generic Text (e.g. Payable Amount in UPI Pay Modal)
  document.querySelectorAll("[data-copy-text]").forEach((btn) =>
    onEl(btn, "click", async () => {
      const label = btn.dataset.copyLabel || "Text";
      const orig = btn.textContent;
      try {
        await navigator.clipboard.writeText(btn.dataset.copyText || "");
        btn.textContent = "Copied";
        showToast(`${label} copied to clipboard.`, "success", { title: "Copied" });
        setTimeout(() => (btn.textContent = orig), 1800);
      } catch (_) {
        showToast(`Could not copy ${label.toLowerCase()}.`, "error", { title: "Copy Failed" });
      }
    })
  );

  // Meter Photo Capture & Upload
  document.querySelectorAll("[data-trigger-meter]").forEach((btn) =>
    onEl(btn, "click", () => {
      document.querySelector(`[data-meter-input="${btn.dataset.triggerMeter}"]`)?.click();
    })
  );
  document.querySelectorAll("[data-meter-input]").forEach((inp) =>
    onEl(inp, "change", async () => {
      const file = inp.files?.[0];
      if (!file || !state.session) return;
      const cat = inp.dataset.meterInput;
      state.uploadingSlot = cat;
      state.slotFeedback[cat] = "";
      render();
      try {
        const s = state.session;
        const flatName = state.flat?.flatName || s.assignedFlat || "Flat";
        const propName = state.property?.name || s.assignedProperty || "Property";
        const comp = await compressAndStampImage(file, [
          `KirayaHub Verified Meter | ID: ${s.uniqueId} | ${flatName}`,
          `${propName} | ${formatDateTimeIST(Date.now())} IST`,
        ]);
        const up = await uploadImageToDrive({
          fileBase64: comp.base64,
          fileName: `${s.uniqueId}_${cat}_${state.monthKey}.jpg`,
          mimeType: comp.mimeType,
          category: `meter_${cat}`,
          label: `${s.uniqueId}_${flatName}`,
        });
        const nowMs = Date.now();
        const uploadedAt = formatDateTimeIST(nowMs);
        const rDocId = `${sanitizeMediaUid(s.uniqueId)}__${state.monthKey}`;
        const hDocId = `${sanitizeMediaUid(s.uniqueId)}__${cat}__${state.monthKey}`;
        await setDoc(
          doc(db, COLLECTIONS.MEDIA_RENTERS, rDocId),
          {
            id: rDocId,
            uniqueId: s.uniqueId,
            renterName: state.flat?.renterName || s.name,
            flatId: state.flat?.id || s.flatId || "",
            flatName,
            propertyId: state.property?.id || s.propertyId || "",
            propertyName: propName,
            monthKey: state.monthKey,
            monthLabel: formatMonthLabel(state.monthKey),
            slots: {
              [cat]: {
                category: cat,
                status: "uploaded",
                fileId: up.fileId,
                imageUrl: up.directUrl,
                uploadedAt,
                uploadedAtMs: nowMs,
                uploadedBy: `${s.name} (${s.uniqueId})`,
                rejectionReason: "",
              },
            },
            updatedAtMs: nowMs,
            updatedAt: uploadedAt,
          },
          { merge: true }
        );
        await setDoc(
          doc(db, COLLECTIONS.MEDIA_HISTORY, hDocId),
          {
            id: hDocId,
            uniqueId: s.uniqueId,
            renterName: state.flat?.renterName || s.name,
            flatName,
            propertyName: propName,
            category: cat,
            monthKey: state.monthKey,
            fileId: up.fileId,
            imageUrl: up.directUrl,
            uploadedAt,
            uploadedAtMs: nowMs,
          },
          { merge: true }
        );
        state.slotFeedback[cat] = "Photo uploaded and locked for verification.";
        showToast("Photo uploaded and locked for verification.", "success", { title: "Photo Uploaded" });
      } catch (err) {
        const safeErr = sanitizeUserFacingMessage(err?.message, "Photo upload failed. Please try again.");
        state.slotFeedback[cat] = safeErr;
        showToast(safeErr, "error", { title: "Upload Failed" });
      } finally {
        state.uploadingSlot = null;
        render();
      }
    })
  );

  // UTR Payment Submit
  const utrForm = document.getElementById("utr-form");
  if (utrForm) {
    onEl(utrForm, "submit", async (e) => {
      e.preventDefault();
      const utr = document.getElementById("utr-num").value.replace(/\s+/g, "").toUpperCase();
      const amt = Number(document.getElementById("utr-amt").value);
      const mode = document.getElementById("utr-mode").value;
      const file = document.getElementById("utr-file").files?.[0];
      state.utrFeedback = { error: "", success: "", busy: false };

      if (!/^[A-Z0-9]{12,22}$/.test(utr)) {
        state.utrFeedback.error = "UTR must be 12 to 22 letters/digits.";
        showToast(state.utrFeedback.error, "error", { title: "Invalid UTR" });
        return render();
      }
      if (!Number.isFinite(amt) || amt <= 0) {
        state.utrFeedback.error = "Please enter a valid amount paid.";
        showToast(state.utrFeedback.error, "error", { title: "Amount Required" });
        return render();
      }
      if (!String(mode || "").trim()) {
        state.utrFeedback.error = "Please select a payment mode.";
        showToast(state.utrFeedback.error, "error", { title: "Payment Mode Required" });
        return render();
      }
      if (state.allUtrNumbers.some((x) => x.replace(/\s+/g, "").toUpperCase() === utr)) {
        state.utrFeedback.error = `Duplicate UTR detected: ${utr} already submitted.`;
        showToast(state.utrFeedback.error, "error", { title: "Duplicate UTR" });
        return render();
      }
      if (!file) {
        state.utrFeedback.error = "Please attach your payment screenshot.";
        showToast(state.utrFeedback.error, "error", { title: "Attachment Required" });
        return render();
      }

      state.utrFeedback.busy = true;
      render();
      try {
        const s = state.session;
        const comp = await compressAndStampImage(file);
        const up = await uploadImageToDrive({
          fileBase64: comp.base64,
          fileName: `UTR_${s.uniqueId}_${utr}.jpg`,
          mimeType: comp.mimeType,
          category: "utr_payment",
          label: `${s.uniqueId}_${utr}`,
        });
        const latest = state.bills[0];
        const res = await callAppsScript("submit_utr_payment", {
          payment: {
            id: `UTR_${s.uniqueId}_${Date.now()}`,
            renterName: state.flat?.renterName || s.name,
            propertyName: state.property?.name || s.assignedProperty || "",
            flatName: state.flat?.flatName || s.assignedFlat || "",
            uniqueId: s.uniqueId,
            amount: amt,
            utrNumber: utr,
            billingMonth: latest?.billingMonth || "Current Month",
            receiptId: latest?.id || "",
            paymentDate: todayISOIST(),
            paymentMode: mode,
            proofUrl: up.directUrl,
            proofFileId: up.fileId,
            status: "Pending",
          },
        });
        if (res.ok === false) throw new Error(sanitizeUserFacingMessage(res.error, "Payment submission failed."));
        state.allUtrNumbers.push(utr);
        if (Array.isArray(res.data)) {
          state.myUtrs = res.data.filter((u) => matchUid(u.uniqueId, s.uniqueId));
        }
        state.utrFeedback = { error: "", success: `UTR ${utr} submitted for Admin verification.`, busy: false };
        utrForm.reset();
        showToast(state.utrFeedback.success, "success", { title: "Payment Submitted" });
      } catch (err) {
        const safeErr = sanitizeUserFacingMessage(err?.message, "Submission failed. Please try again.");
        state.utrFeedback = { error: safeErr, success: "", busy: false };
        showToast(safeErr, "error", { title: "Submission Failed" });
      }
      render();
    });
  }

  // Maintenance Ticketing Interactive Controls & Submit
  const syncMaintDraftInputs = () => {
    const titleEl = document.getElementById("maint-title");
    const locEl = document.getElementById("maint-location");
    const descEl = document.getElementById("maint-desc");
    if (titleEl) state.maintDraft.title = titleEl.value;
    if (locEl) state.maintDraft.location = locEl.value;
    if (descEl) state.maintDraft.description = descEl.value;
  };

  document.querySelectorAll("[data-maint-focus-form]").forEach((btn) =>
    onEl(btn, "click", () => {
      const formEl = document.getElementById("maint-form");
      if (formEl) {
        formEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      const titleEl = document.getElementById("maint-title");
      if (titleEl) {
        setTimeout(() => titleEl.focus({ preventScroll: true }), 180);
      }
    })
  );

  const maintTagsScroller = document.querySelector("[data-maint-tags-scroll='1']");
  if (maintTagsScroller) {
    if (maintTagsScrollLeft > 0 && maintTagsScroller.scrollLeft !== maintTagsScrollLeft) {
      maintTagsScroller.scrollLeft = maintTagsScrollLeft;
    }
    onEl(
      maintTagsScroller,
      "scroll",
      () => {
        maintTagsScrollLeft = maintTagsScroller.scrollLeft;
      },
      { passive: true }
    );
    onEl(
      maintTagsScroller,
      "wheel",
      (e) => {
        const maxScroll = maintTagsScroller.scrollWidth - maintTagsScroller.clientWidth;
        if (maxScroll <= 0) return;
        if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
        const unit =
          e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? maintTagsScroller.clientWidth : 1;
        const delta = e.deltaY * unit;
        if (delta === 0) return;
        const atStart = maintTagsScroller.scrollLeft <= 1 && delta < 0;
        const atEnd = maintTagsScroller.scrollLeft >= maxScroll - 1 && delta > 0;
        if (atStart || atEnd) return;
        e.preventDefault();
        maintTagsScroller.scrollLeft += delta;
        maintTagsScrollLeft = maintTagsScroller.scrollLeft;
      },
      { passive: false }
    );
  }

  document.querySelectorAll("[data-maint-category]").forEach((btn) =>
    onEl(btn, "click", () => {
      syncMaintDraftInputs();
      if (maintTagsScroller) maintTagsScrollLeft = maintTagsScroller.scrollLeft;
      state.maintDraft.categoryTags = toggleCategoryTagSelection(
        state.maintDraft.categoryTags,
        btn.dataset.maintCategory,
        3
      );
      state.maintFeedback.error = "";
      render({ historyMode: "skip" });
    })
  );

  document.querySelectorAll("[data-maint-urgency]").forEach((btn) =>
    onEl(btn, "click", () => {
      syncMaintDraftInputs();
      state.maintDraft.urgency = normalizeUrgencyLevel(btn.dataset.maintUrgency);
      state.maintFeedback.priority = state.maintDraft.urgency;
      state.maintFeedback.error = "";
      render({ historyMode: "skip" });
    })
  );

  ["maint-title", "maint-location", "maint-desc"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const evt = el.tagName === "SELECT" ? "change" : "input";
    onEl(el, evt, syncMaintDraftInputs);
  });

  document.querySelectorAll("[data-maint-reset]").forEach((btn) =>
    onEl(btn, "click", () => {
      state.maintDraft = {
        title: "",
        categoryTags: ["Plumbing & Water"],
        urgency: "Normal",
        location: "Kitchen",
        description: "",
      };
      state.maintFeedback = { error: "", success: "", busy: false, priority: "Normal" };
      document.getElementById("maint-form")?.reset();
      render({ historyMode: "skip" });
    })
  );

  document.querySelectorAll("[data-maint-filter-status]").forEach((btn) =>
    onEl(btn, "click", () => {
      state.maintFilters.status = btn.dataset.maintFilterStatus || "all";
      render({ historyMode: "skip" });
    })
  );
  const maintSearch = document.getElementById("maint-search");
  if (maintSearch) {
    onEl(maintSearch, "input", () => {
      const pos = maintSearch.selectionStart ?? maintSearch.value.length;
      state.maintFilters.search = maintSearch.value;
      render({ historyMode: "skip" });
      const nextEl = document.getElementById("maint-search");
      if (nextEl && document.activeElement !== nextEl) {
        nextEl.focus();
        try {
          nextEl.setSelectionRange(pos, pos);
        } catch (_) {}
      }
    });
  }
  const maintFilterUrgency = document.getElementById("maint-filter-urgency");
  if (maintFilterUrgency) {
    onEl(maintFilterUrgency, "change", () => {
      state.maintFilters.urgency = maintFilterUrgency.value || "all";
      render({ historyMode: "skip" });
    });
  }
  const maintFilterCategory = document.getElementById("maint-filter-category");
  if (maintFilterCategory) {
    onEl(maintFilterCategory, "change", () => {
      state.maintFilters.category = maintFilterCategory.value || "all";
      render({ historyMode: "skip" });
    });
  }
  const maintSort = document.getElementById("maint-sort");
  if (maintSort) {
    onEl(maintSort, "change", () => {
      state.maintFilters.sortBy = maintSort.value || "newest";
      render({ historyMode: "skip" });
    });
  }
  document.querySelectorAll("[data-maint-clear-filters]").forEach((btn) =>
    onEl(btn, "click", () => {
      state.maintFilters = {
        status: "all",
        urgency: "all",
        category: "all",
        search: "",
        sortBy: "newest",
      };
      render({ historyMode: "skip" });
    })
  );

  const maintForm = document.getElementById("maint-form");
  if (maintForm) {
    onEl(maintForm, "submit", async (e) => {
      e.preventDefault();
      syncMaintDraftInputs();
      const validation = validateMaintenanceDraft(state.maintDraft);
      if (!validation.valid) {
        state.maintFeedback = {
          error: validation.error,
          success: "",
          busy: false,
          priority: state.maintDraft.urgency,
        };
        showToast(validation.error, "error", { title: "Check Repair Form" });
        render({ historyMode: "skip" });
        return;
      }

      const file = document.getElementById("maint-file")?.files?.[0];
      state.maintFeedback = {
        error: "",
        success: "",
        busy: true,
        priority: validation.clean.urgency,
      };
      render({ historyMode: "skip" });

      try {
        const s = state.session;
        const nowMs = Date.now();
        let photoUrl = "";
        let photoFileId = "";
        if (file) {
          const comp = await compressAndStampImage(file);
          const up = await uploadImageToDrive({
            fileBase64: comp.base64,
            fileName: `TKT_${s.uniqueId}_${nowMs}.jpg`,
            mimeType: comp.mimeType,
            category: "maintenance_issue",
            label: `${s.uniqueId}_TKT-${String(nowMs).slice(-6)}`,
          });
          photoUrl = up.directUrl;
          photoFileId = up.fileId;
        }
        const ticket = buildMaintenanceTicketPayload({
          session: s,
          flat: state.flat,
          property: state.property,
          draft: validation.clean,
          photoUrl,
          photoFileId,
          nowMs,
          dateStr: todayISOIST(),
          updatedAtStr: formatDateTimeIST(nowMs),
        });
        await setDoc(doc(db, COLLECTIONS.MAINTENANCE, ticket.id), ticket);
        callAppsScript("submit_maintenance_ticket", { ticket }).catch(() => {});

        // Optimistically prepend so the new ticket is immediately visible in the list
        state.tickets = [
          ticket,
          ...state.tickets.filter((existing) => existing.id !== ticket.id),
        ];
        state.maintDraft = {
          title: "",
          categoryTags: ["Plumbing & Water"],
          urgency: "Normal",
          location: "Kitchen",
          description: "",
        };
        state.maintFeedback = {
          error: "",
          success: `Repair ticket ${ticket.ticketId} (${ticket.urgency} urgency) submitted successfully.`,
          busy: false,
          priority: "Normal",
        };
        maintForm.reset();
        showToast(state.maintFeedback.success, "success", { title: "Ticket Submitted" });
      } catch (err) {
        const safeErr = sanitizeUserFacingMessage(err?.message, "Failed to log request. Please try again.");
        state.maintFeedback = {
          error: safeErr,
          success: "",
          busy: false,
          priority: state.maintDraft.urgency,
        };
        showToast(safeErr, "error", { title: "Submission Failed" });
      }
      render({ historyMode: "skip" });
    });
  }

  // Private Chat Composer
  const chatForm = document.getElementById("chat-form");
  const chatAttachBtn = document.getElementById("chat-attach-btn");
  const chatFile = document.getElementById("chat-file");
  if (chatForm) {
    onEl(chatForm, "submit", async (e) => {
      e.preventDefault();
      const inp = document.getElementById("chat-input");
      const val = inp.value.trim();
      if (!val) return;
      inp.value = "";
      await sendChat(val);
    });
  }
  if (chatAttachBtn && chatFile) {
    onEl(chatAttachBtn, "click", () => chatFile.click());
    onEl(chatFile, "change", async () => {
      if (chatFile.files?.[0]) {
        const inp = document.getElementById("chat-input");
        const txt = inp?.value.trim() || "";
        const fileObj = chatFile.files[0];
        if (inp) inp.value = "";
        chatFile.value = "";
        await sendChat(txt, fileObj);
      }
    });
  }

  // Manage My Profile Actions (Change Name, Email, Password, Theme)
  document.querySelectorAll("[data-profile-action]").forEach((btn) =>
    onEl(btn, "click", () => {
      const target = btn.dataset.profileAction;
      const nextAction = state.profileAction === target ? "" : target;
      state.profileAction = nextAction;
      state.profileFeedback = { error: "", success: "", busy: false };
      state.passwordFeedback = { error: "", success: "", busy: false };
      state.passwordDraft = createInitialPasswordDraft();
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
      render({ historyMode: nextAction ? "push" : "pop-if-back" });
      if (
        (nextAction === "record-kyc" || nextAction === "record-rent" || nextAction === "record-flat") &&
        !state.flat &&
        !state.loadingWorkspace
      ) {
        refreshAppsScriptData();
      }
      if (nextAction === "record-rent" || nextAction === "record-flat") {
        const targetId = nextAction === "record-rent" ? "kh-ro-rent" : "kh-ro-flat";
        requestAnimationFrame(() => {
          const el = document.getElementById(targetId);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
      } else if (
        nextAction === "record-kyc" ||
        nextAction === "email" ||
        nextAction === "password" ||
        nextAction === "theme" ||
        nextAction === ""
      ) {
        requestAnimationFrame(() => {
          try {
            window.scrollTo({ top: 0, behavior: "smooth" });
          } catch (_) {}
        });
      }
    })
  );

  document.querySelectorAll("[data-select-theme]").forEach((btn) =>
    onEl(btn, "click", () => {
      const chosen = btn.dataset.selectTheme || "light";
      state.theme = chosen;
      applyTheme(chosen);
      const labelMap = { dark: "Dark Mode", light: "White Mode", system: "System" };
      state.profileFeedback = {
        error: "",
        success: "",
        busy: false,
      };
      showToast(`Theme switched to ${labelMap[chosen] || "White Mode"}.`, "success", { title: "Theme Updated" });
      render();
    })
  );

  const mpNameForm = document.getElementById("mp-name-form");
  if (mpNameForm) {
    onEl(mpNameForm, "submit", async (e) => {
      e.preventDefault();
      if (!state.session) return;
      const newName = document.getElementById("mp-name-input").value.trim();
      state.profileFeedback = { error: "", success: "", busy: false };
      if (newName.length < 2) {
        state.profileFeedback.error = "Name must be at least 2 characters.";
        showToast(state.profileFeedback.error, "error", { title: "Invalid Name" });
        return render();
      }
      state.profileFeedback.busy = true;
      render();
      try {
        const s = state.session;
        await updateDoc(doc(db, s.collection, s.docId), {
          name: newName,
          updatedAtMs: Date.now(),
        });
        state.session = saveStoredSession(
          { ...s, name: newName },
          isSessionRemembered(s)
        );
        state.profileFeedback = {
          error: "",
          success: "Your display name has been updated.",
          busy: false,
        };
        showToast(state.profileFeedback.success, "success", { title: "Saved Successfully" });
      } catch (err) {
        const safeErr = sanitizeUserFacingMessage(err?.message, "Could not update name. Please try again.");
        state.profileFeedback = {
          error: safeErr,
          success: "",
          busy: false,
        };
        showToast(safeErr, "error", { title: "Update Failed" });
      }
      render();
    });
  }

  // Profile Details (Display Name, Mobile No., Email ID with conditional OTP)

  const mpEmailForm = document.getElementById("mp-email-form");
  if (mpEmailForm) {
    const syncDetailsDraft = () => {
      const nameEl = document.getElementById("mp-details-name-input");
      const mobileEl = document.getElementById("mp-details-mobile-input");
      const emailEl = document.getElementById("mp-email-input");
      state.profileDetailsDraft = {
        displayName: nameEl ? nameEl.value : "",
        mobile: mobileEl ? mobileEl.value : "",
        email: emailEl ? emailEl.value : "",
      };
    };

    ["mp-details-name-input", "mp-email-input"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) onEl(el, "input", syncDetailsDraft);
    });

    const mobileInputEl = document.getElementById("mp-details-mobile-input");
    if (mobileInputEl) {
      const prefixLen = MOBILE_PREFIX_91.length; // 4 ("+91 ")
      const clampCaret = (pos) => {
        try {
          const safePos = Math.max(prefixLen, Math.min(pos, mobileInputEl.value.length));
          mobileInputEl.setSelectionRange(safePos, safePos);
        } catch (_) {}
      };
      const applyPrefixedValue = (rawVal, nextCaretPos) => {
        const nextVal = enforceMobilePrefix91(rawVal);
        mobileInputEl.value = nextVal;
        if (typeof nextCaretPos === "number") {
          clampCaret(nextCaretPos);
        }
        syncDetailsDraft();
      };

      if (!mobileInputEl.value.startsWith(MOBILE_PREFIX_91)) {
        mobileInputEl.value = enforceMobilePrefix91(mobileInputEl.value);
      }

      const guardSelection = () => {
        setTimeout(() => {
          try {
            const start = mobileInputEl.selectionStart ?? mobileInputEl.value.length;
            const end = mobileInputEl.selectionEnd ?? start;
            if (start < prefixLen && start === end) {
              clampCaret(prefixLen);
            } else if (start < prefixLen && end > prefixLen) {
              mobileInputEl.setSelectionRange(prefixLen, end);
            }
          } catch (_) {}
        }, 0);
      };
      onEl(mobileInputEl, "focus", guardSelection);
      onEl(mobileInputEl, "click", guardSelection);

      onEl(mobileInputEl, "keydown", (ev) => {
        const start = mobileInputEl.selectionStart ?? mobileInputEl.value.length;
        const end = mobileInputEl.selectionEnd ?? start;

        if (ev.key === "Home" && !ev.shiftKey) {
          ev.preventDefault();
          clampCaret(prefixLen);
          return;
        }
        if (ev.key === "ArrowLeft" && !ev.shiftKey && start <= prefixLen && end <= prefixLen) {
          ev.preventDefault();
          clampCaret(prefixLen);
          return;
        }
        if (ev.key === "Backspace") {
          if (start <= prefixLen && end <= prefixLen) {
            ev.preventDefault();
            clampCaret(prefixLen);
            return;
          }
          if (start < prefixLen && end > prefixLen) {
            ev.preventDefault();
            const val = mobileInputEl.value;
            applyPrefixedValue(val.slice(0, prefixLen) + val.slice(end), prefixLen);
            return;
          }
        }
        if (ev.key === "Delete" && start < prefixLen) {
          ev.preventDefault();
          if (end > prefixLen) {
            const val = mobileInputEl.value;
            applyPrefixedValue(val.slice(0, prefixLen) + val.slice(end), prefixLen);
          } else {
            clampCaret(prefixLen);
          }
          return;
        }
        if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
          if (!/^\d$/.test(ev.key)) {
            ev.preventDefault();
            return;
          }
          if (start < prefixLen) {
            ev.preventDefault();
            const val = mobileInputEl.value;
            const replaceEnd = Math.max(prefixLen, end);
            applyPrefixedValue(
              val.slice(0, prefixLen) + ev.key + val.slice(replaceEnd),
              prefixLen + 1
            );
          }
        }
      });

      onEl(mobileInputEl, "paste", (ev) => {
        ev.preventDefault();
        const pasted = ev.clipboardData?.getData("text") || "";
        const start = Math.max(prefixLen, mobileInputEl.selectionStart ?? mobileInputEl.value.length);
        const end = Math.max(start, mobileInputEl.selectionEnd ?? start);
        const val = mobileInputEl.value;
        const nextRaw = val.slice(0, start) + pasted + val.slice(end);
        applyPrefixedValue(nextRaw, enforceMobilePrefix91(nextRaw).length);
      });

      onEl(mobileInputEl, "input", () => {
        const curStart = mobileInputEl.selectionStart ?? mobileInputEl.value.length;
        const beforeVal = mobileInputEl.value;
        const nextVal = enforceMobilePrefix91(beforeVal);
        if (nextVal !== beforeVal) {
          mobileInputEl.value = nextVal;
        }
        clampCaret(Math.max(prefixLen, curStart));
        syncDetailsDraft();
      });
    }

    const sendEmailChangeOtp = async ({ targetEmail, displayName, mobile }) => {
      const s = state.session;
      if (!s) return;
      const nowMs = Date.now();
      const todayStr = getTodayDateKey(nowMs);
      const emailKey = sanitizeEmailForDocId(targetEmail);
      const limitRef = doc(db, COLLECTIONS.OTP_LIMITS, emailKey);
      const limitSnap = await getDoc(limitRef);
      const limitEval = evaluateDailyOtpLimit(
        limitSnap.exists() ? limitSnap.data() : null,
        todayStr
      );

      if (!limitEval.allowed) {
        state.profileFeedback = {
          error: limitEval.error,
          success: "",
          busy: false,
        };
        state.emailChangeOtp = {
          ...state.emailChangeOtp,
          busy: false,
          remainingToday: 0,
        };
        showToast(limitEval.error, "error", { title: "Daily OTP Limit Reached" });
        render();
        return;
      }

      const otp = generateSixDigitOtp();
      const otpRecord = buildPasswordOtpRecord({
        otp,
        collectionName: s.collection,
        docId: s.docId,
        nowMs,
      });

      await setDoc(doc(db, COLLECTIONS.PASSWORD_OTPS, emailKey), otpRecord);
      await setDoc(limitRef, limitEval.nextRecord);
      await sendAppsScriptNoCors(buildAppsScriptOtpPayload(targetEmail, otp));

      state.emailChangeOtp = {
        pending: true,
        targetEmail,
        pendingName: displayName,
        pendingMobile: mobile,
        otp: "",
        busy: false,
        remainingToday: limitEval.remainingAfter,
      };
      state.profileFeedback = {
        error: "",
        success: `A 6-digit OTP has been sent to ${targetEmail} (valid for 5 minutes).`,
        busy: false,
      };
      showToast(`6-digit OTP sent to ${targetEmail}.`, "success", { title: "OTP Sent" });
      render();
      document.getElementById("mp-email-otp-input")?.focus();
    };

    const verifyAndSaveEmailOtp = async () => {
      const s = state.session;
      const otpState = state.emailChangeOtp;
      if (!s || !otpState?.pending || otpState.busy) return;
      const otpEl = document.getElementById("mp-email-otp-input");
      const enteredOtp = String(otpEl?.value || otpState.otp || "").replace(/\s+/g, "").trim();
      otpState.otp = enteredOtp;
      state.profileFeedback = { error: "", success: "", busy: false };

      if (!/^\d{6}$/.test(enteredOtp)) {
        state.profileFeedback.error = "Please enter the 6-digit OTP sent to your new Email ID.";
        showToast(state.profileFeedback.error, "error", { title: "Invalid OTP" });
        return render();
      }

      otpState.busy = true;
      render();

      try {
        const emailKey = sanitizeEmailForDocId(otpState.targetEmail);
        const otpRef = doc(db, COLLECTIONS.PASSWORD_OTPS, emailKey);
        const otpSnap = await getDoc(otpRef);
        const nowMs = Date.now();
        const verdict = verifyPasswordOtpRecord(
          otpSnap.exists() ? otpSnap.data() : null,
          enteredOtp,
          nowMs
        );

        if (!verdict.valid) {
          otpState.busy = false;
          state.profileFeedback.error = verdict.error;
          showToast(verdict.error, "error", { title: "OTP Verification Failed" });
          return render();
        }

        await deleteDoc(otpRef);

        const patch = buildPersonalDetailsFirestorePatch({
          displayName: otpState.pendingName,
          mobile: otpState.pendingMobile,
          email: otpState.targetEmail,
          includeEmail: true,
          nowMs,
        });

        await updateDoc(doc(db, s.collection, s.docId), patch);
        state.session = saveStoredSession(
          {
            ...s,
            name: patch.name,
            phone: patch.phone,
            mobile: patch.mobile,
            email: patch.email,
          },
          isSessionRemembered(s)
        );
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
        state.profileFeedback = {
          error: "",
          success: "Email verified and personal details saved successfully.",
          busy: false,
        };
        showToast(state.profileFeedback.success, "success", { title: "Saved Successfully" });
      } catch (err) {
        otpState.busy = false;
        const safeErr = sanitizeUserFacingMessage(err?.message, "Could not verify OTP. Please try again.");
        state.profileFeedback = {
          error: safeErr,
          success: "",
          busy: false,
        };
        showToast(safeErr, "error", { title: "Verification Failed" });
      }
      render();
    };

    const mpEmailOtpInput = document.getElementById("mp-email-otp-input");
    if (mpEmailOtpInput) {
      onEl(mpEmailOtpInput, "input", () => {
        mpEmailOtpInput.value = mpEmailOtpInput.value.replace(/\D+/g, "").slice(0, 6);
        state.emailChangeOtp.otp = mpEmailOtpInput.value;
      });
      onEl(mpEmailOtpInput, "keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          void verifyAndSaveEmailOtp();
        }
      });
    }

    const verifyEmailOtpBtn = document.getElementById("mp-verify-email-otp-btn");
    if (verifyEmailOtpBtn) {
      onEl(verifyEmailOtpBtn, "click", () => {
        void verifyAndSaveEmailOtp();
      });
    }

    const resendEmailOtpBtn = document.getElementById("mp-resend-email-otp-btn");
    if (resendEmailOtpBtn) {
      onEl(resendEmailOtpBtn, "click", async () => {
        if (!state.session || !state.emailChangeOtp?.pending || state.emailChangeOtp.busy) return;
        syncDetailsDraft();
        state.profileFeedback = { error: "", success: "", busy: true };
        render();
        try {
          await sendEmailChangeOtp({
            targetEmail: state.emailChangeOtp.targetEmail,
            displayName: state.emailChangeOtp.pendingName,
            mobile: state.emailChangeOtp.pendingMobile,
          });
        } catch (err) {
          const safeErr = sanitizeUserFacingMessage(err?.message, "Could not resend OTP right now.");
          state.profileFeedback = { error: safeErr, success: "", busy: false };
          showToast(safeErr, "error", { title: "OTP Failed" });
          render();
        }
      });
    }

    const cancelEmailOtpBtn = document.getElementById("mp-cancel-email-otp-btn");
    if (cancelEmailOtpBtn) {
      onEl(cancelEmailOtpBtn, "click", () => {
        state.emailChangeOtp = {
          pending: false,
          targetEmail: "",
          pendingName: "",
          pendingMobile: "",
          otp: "",
          busy: false,
          remainingToday: 5,
        };
        state.profileFeedback = { error: "", success: "", busy: false };
        render();
      });
    }

    onEl(mpEmailForm, "submit", async (e) => {
      e.preventDefault();
      if (!state.session) return;
      syncDetailsDraft();
      const s = state.session;
      const decision = decidePersonalDetailsSaveAction({
        currentEmail: s.email || "",
        draft: state.profileDetailsDraft,
      });

      state.profileFeedback = { error: "", success: "", busy: false };
      if (!decision.valid) {
        state.profileFeedback.error = decision.error;
        showToast(decision.error, "error", { title: "Check Details" });
        return render();
      }

      // If Email ID is UNCHANGED (only Display Name or Mobile No. edited), save directly WITHOUT sending OTP
      if (decision.action === "direct_save") {
        state.emailChangeOtp = {
          pending: false,
          targetEmail: "",
          pendingName: "",
          pendingMobile: "",
          otp: "",
          busy: false,
          remainingToday: 5,
        };
        state.profileFeedback.busy = true;
        render();
        try {
          const patch = buildPersonalDetailsFirestorePatch({
            ...decision.normalized,
            includeEmail: false,
            nowMs: Date.now(),
          });
          await updateDoc(doc(db, s.collection, s.docId), patch);
          state.session = saveStoredSession(
            {
              ...s,
              name: patch.name,
              phone: patch.phone,
              mobile: patch.mobile,
            },
            isSessionRemembered(s)
          );
          state.profileDetailsDraft = null;
          state.profileFeedback = {
            error: "",
            success: "Personal details saved successfully.",
            busy: false,
          };
          showToast(state.profileFeedback.success, "success", { title: "Saved Successfully" });
        } catch (err) {
          const safeErr = sanitizeUserFacingMessage(err?.message, "Could not save details. Please try again.");
          state.profileFeedback = {
            error: safeErr,
            success: "",
            busy: false,
          };
          showToast(safeErr, "error", { title: "Update Failed" });
        }
        return render();
      }

      // Email ID WAS changed to a different address -> send 6-digit OTP automatically
      state.profileFeedback.busy = true;
      render();
      try {
        await sendEmailChangeOtp({
          targetEmail: decision.normalized.email,
          displayName: decision.normalized.displayName,
          mobile: decision.normalized.mobile,
        });
      } catch (err) {
        const safeErr = sanitizeUserFacingMessage(err?.message, "Could not send OTP to the new email. Please try again.");
        state.profileFeedback = {
          error: safeErr,
          success: "",
          busy: false,
        };
        showToast(safeErr, "error", { title: "OTP Failed" });
        render();
      }
    });
  }

  // Change Password Form
  const cpCurrentEl = document.getElementById("cp-current");
  const cpNewEl = document.getElementById("cp-new");
  const cpConfirmEl = document.getElementById("cp-confirm");
  const cpLengthErrEl = document.getElementById("cp-length-error");
  const cpMatchErrEl = document.getElementById("cp-match-error");
  const cpSaveBtn = document.getElementById("cp-save-btn");
  const cpToggleShow = document.getElementById("cp-toggle-show");
  const cpToggleCurrent = document.getElementById("cp-toggle-current");
  const cpToggleNew = document.getElementById("cp-toggle-new");
  const cpToggleConfirm = document.getElementById("cp-toggle-confirm");

  const cpEyeShowSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>`;
  const cpEyeHideSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>`;

  const syncChangePasswordVisibilityDom = () => {
    const vis = resolvePasswordFieldVisibility(state.passwordDraft);
    if (cpCurrentEl) cpCurrentEl.type = vis.showCurrent ? "text" : "password";
    if (cpNewEl) cpNewEl.type = vis.showNew ? "text" : "password";
    if (cpConfirmEl) cpConfirmEl.type = vis.showConfirm ? "text" : "password";
    if (cpToggleShow) cpToggleShow.checked = vis.allVisible;
    if (cpToggleCurrent) {
      cpToggleCurrent.setAttribute(
        "aria-label",
        vis.showCurrent ? "Hide current password" : "Show current password"
      );
      cpToggleCurrent.setAttribute("aria-pressed", vis.showCurrent ? "true" : "false");
      cpToggleCurrent.innerHTML = vis.showCurrent ? cpEyeHideSvg : cpEyeShowSvg;
    }
    if (cpToggleNew) {
      cpToggleNew.setAttribute("aria-label", vis.showNew ? "Hide new password" : "Show new password");
      cpToggleNew.setAttribute("aria-pressed", vis.showNew ? "true" : "false");
      cpToggleNew.innerHTML = vis.showNew ? cpEyeHideSvg : cpEyeShowSvg;
    }
    if (cpToggleConfirm) {
      cpToggleConfirm.setAttribute(
        "aria-label",
        vis.showConfirm ? "Hide confirm password" : "Show confirm password"
      );
      cpToggleConfirm.setAttribute("aria-pressed", vis.showConfirm ? "true" : "false");
      cpToggleConfirm.innerHTML = vis.showConfirm ? cpEyeHideSvg : cpEyeShowSvg;
    }
  };

  const syncChangePasswordLiveState = () => {
    if (!cpNewEl || !cpConfirmEl) return null;
    const clampedNew = clampPasswordLength(cpNewEl.value);
    if (cpNewEl.value !== clampedNew) cpNewEl.value = clampedNew;
    const clampedConfirm = clampPasswordLength(cpConfirmEl.value);
    if (cpConfirmEl.value !== clampedConfirm) cpConfirmEl.value = clampedConfirm;

    const prevDraft = state.passwordDraft || createInitialPasswordDraft();
    state.passwordDraft = {
      ...prevDraft,
      currentPass: cpCurrentEl ? cpCurrentEl.value : "",
      newPass: clampedNew,
      confirmPass: clampedConfirm,
    };

    const verdict = evaluateChangePasswordInputs(state.passwordDraft);

    if (cpLengthErrEl) {
      cpLengthErrEl.textContent = verdict.lengthError;
      cpLengthErrEl.classList.toggle("hidden", !verdict.lengthError);
    }
    if (cpMatchErrEl) {
      cpMatchErrEl.textContent = verdict.matchError;
      cpMatchErrEl.classList.toggle("hidden", !verdict.matchError);
    }

    cpNewEl.classList.toggle("border-red-400", Boolean(verdict.lengthError));
    cpNewEl.classList.toggle("focus:border-red-500", Boolean(verdict.lengthError));
    cpNewEl.classList.toggle("border-slate-300", !verdict.lengthError);
    cpNewEl.classList.toggle("focus:border-[#0F4C4C]", !verdict.lengthError);

    cpConfirmEl.classList.toggle("border-red-400", Boolean(verdict.matchError));
    cpConfirmEl.classList.toggle("focus:border-red-500", Boolean(verdict.matchError));
    cpConfirmEl.classList.toggle("border-slate-300", !verdict.matchError);
    cpConfirmEl.classList.toggle("focus:border-[#0F4C4C]", !verdict.matchError);

    if (cpSaveBtn) {
      cpSaveBtn.disabled = Boolean(state.passwordFeedback.busy || !verdict.canSave);
    }
    return verdict;
  };

  [cpCurrentEl, cpNewEl, cpConfirmEl].forEach((el) => {
    if (el) {
      onEl(el, "input", syncChangePasswordLiveState);
    }
  });

  if (cpToggleCurrent) {
    onEl(cpToggleCurrent, "click", () => {
      state.passwordDraft = togglePasswordVisibilityField(state.passwordDraft, "current");
      syncChangePasswordVisibilityDom();
    });
  }

  if (cpToggleNew) {
    onEl(cpToggleNew, "click", () => {
      state.passwordDraft = togglePasswordVisibilityField(state.passwordDraft, "new");
      syncChangePasswordVisibilityDom();
    });
  }

  if (cpToggleConfirm) {
    onEl(cpToggleConfirm, "click", () => {
      state.passwordDraft = togglePasswordVisibilityField(state.passwordDraft, "confirm");
      syncChangePasswordVisibilityDom();
    });
  }

  if (cpToggleShow) {
    onEl(cpToggleShow, "change", () => {
      const checked = Boolean(cpToggleShow.checked);
      state.passwordDraft = {
        ...(state.passwordDraft || createInitialPasswordDraft()),
        showPass: checked,
        showCurrentPass: checked,
        showNewPass: checked,
        showConfirmPass: checked,
      };
      syncChangePasswordVisibilityDom();
    });
  }

  const cpForm = document.getElementById("change-password-form");
  if (cpForm) {
    syncChangePasswordLiveState();
    onEl(cpForm, "submit", async (e) => {
      e.preventDefault();
      if (!state.session) return;
      const currentPass = cpCurrentEl ? cpCurrentEl.value : "";
      const newPass = clampPasswordLength(cpNewEl ? cpNewEl.value : "");
      const confirmPass = clampPasswordLength(cpConfirmEl ? cpConfirmEl.value : "");
      const prevDraft = state.passwordDraft || createInitialPasswordDraft();
      state.passwordDraft = {
        ...prevDraft,
        currentPass,
        newPass,
        confirmPass,
      };
      state.passwordFeedback = { error: "", success: "", busy: false };

      const verdict = validateChangePasswordSubmission({
        currentPass,
        newPass,
        confirmPass,
      });
      if (!verdict.valid) {
        state.passwordFeedback.error = verdict.error;
        showToast(verdict.error, "error", { title: verdict.title });
        return render();
      }

      state.passwordFeedback.busy = true;
      render();
      try {
        const s = state.session;
        const userRef = doc(db, s.collection, s.docId);
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          forceLogout("Your Renter account was removed by the Administrator. You have been signed out.");
          return;
        }
        const liveData = snap.data() || {};
        if (String(liveData.password || "") !== currentPass) {
          state.passwordFeedback = {
            error: "Current password is incorrect.",
            success: "",
            busy: false,
          };
          showToast(state.passwordFeedback.error, "error", { title: "Incorrect Password" });
          return render();
        }
        const nowMs = Date.now();
        await updateDoc(userRef, {
          password: newPass,
          passwordUpdatedAtMs: nowMs,
          passwordUpdatedAt: formatDateTimeIST(nowMs),
        });
        state.passwordDraft = createInitialPasswordDraft();
        cpForm.reset();
        state.passwordFeedback = {
          error: "",
          success: "Password updated successfully. Logging out...",
          busy: true,
        };
        showToast("Password updated successfully. Logging out...", "success", {
          title: "Password Updated",
        });
        render();
        window.setTimeout(() => {
          if (state.session) {
            forceLogout("", { clearRemote: true });
          }
        }, 700);
        return;
      } catch (err) {
        const safeErr = sanitizeUserFacingMessage(err?.message, "Could not update password. Please try again.");
        state.passwordFeedback = {
          error: safeErr,
          success: "",
          busy: false,
        };
        showToast(safeErr, "error", { title: "Update Failed" });
      }
      render();
    });
  }
}

/* ======================================================================
 * MODULE CALLBACK WIRING & BOOT (FIREBASE SESSION PERSISTENCE HYDRATION)
 * ==================================================================== */
initAuthHandlers({ onRender: render });
initSyncHandlers({ onRender: scheduleSyncRender });
initChatHandlers({ onRender: scheduleSyncRender });
initRouterListeners({ onRender: render, onChatOpen: markChatRead });
initPwa({ onUpdate: scheduleSyncRender });

applyTheme(state.theme);
render();

startBrandingListener();

if (state.session) {
  const remembered = isSessionRemembered(state.session);
  void configureFirebaseAuthPersistence(remembered);
  if (!state.session.sessionId) {
    state.session = saveStoredSession(
      {
        ...state.session,
        status: "active",
        sessionId: generateSessionId(),
      },
      remembered
    );
    persistSessionToFirestore(state.session).finally(() => {
      if (state.session) startSessionListeners(state.session);
    });
  } else {
    startSessionListeners(state.session);
  }
} else {
  void configureFirebaseAuthPersistence(false);
}