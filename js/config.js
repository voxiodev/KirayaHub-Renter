import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

/* ======================================================================
 * EXACT SITE 2 FIREBASE & GOOGLE APPS SCRIPT CONFIGURATION
 * ==================================================================== */
export const firebaseConfig = {
  apiKey: "AIzaSyDBIXE4m7J7DjfHzzC1Ch3bBW43r4JrZ_s",
  authDomain: "kirayahub-3ad7c.firebaseapp.com",
  projectId: "kirayahub-3ad7c",
  storageBucket: "kirayahub-3ad7c.firebasestorage.app",
  messagingSenderId: "141520570952",
  appId: "1:141520570952:web:eaa82d621469bca45ee67d",
  measurementId: "G-T50BX6X44G",
};

export const GOOGLE_APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbxdP-IGfc06RaGbc42RFCAOmjqk2jp35woL_wR50ij5EPBdMNnOI_q7Rw2zMrNBJYZw1A/exec";

export const GOOGLE_DRIVE_FOLDER_ID = "17gWKZoBMIt4EeHqzjOLJHpRAoRLqlBWF";

export const SITE_5_RESET_URL = "https://voxiodev.github.io/KirayaHub-Forget-Password/";

export const COLLECTIONS = {
  PRIMARY_USERS: "admins",
  FALLBACK_USERS: "users",
  APP_CONFIG: "app_config",
  RENTER_DOCUMENTS: "renter_documents",
  NOTIFICATIONS: "notifications",
  MEDIA_GLOBAL: "media_verification_global",
  MEDIA_RENTERS: "media_verification_renters",
  MEDIA_HISTORY: "media_verification_history",
  CHAT_ROOMS: "private_chat_rooms",
  MAINTENANCE: "maintenanceTickets",
  SESSIONS: "renter_sessions",
  OTP_LIMITS: "otp_limits",
  PASSWORD_OTPS: "password_otps",
  RESET_TOKENS: "reset_tokens",
};

export const STORAGE_KEYS = {
  SESSION: "kirayahub_site3_renter_session_v1",
  READ_NOTIFS: "kirayahub_site3_read_notifications_v1",
  THEME: "kirayahub_site3_theme_v1",
  BRANDING: "kirayahub_site3_branding_v1",
  ACTIVE_TAB: "kirayahub_site3_active_tab_v1",
  UI_STATE: "kirayahub_site3_ui_state_v1",
  WORKSPACE_CACHE: "kirayahub_site3_workspace_cache_v1",
  DOWNLOADED_RECEIPTS: "kirayahub_site3_downloaded_receipts_v1",
};

export const ACCESS_DENIED_MSG =
  "Access Denied: Only Active Renters can log into this portal.";

export const BLOCKED_STATUS_VALUES = new Set([
  "blocked",
  "inactive",
  "suspended",
  "deleted",
  "disabled",
  "revoked",
]);

export const SESSION_REVOCATION_MESSAGES = {
  DELETED:
    "Your Renter account was removed by the Administrator. You have been signed out.",
  BLOCKED:
    "Your account has been blocked by the Administrator. You have been signed out.",
  ROLE_REVOCED:
    "Access Denied: Only Active Renters can log into this portal.",
  SESSION_REPLACED:
    "You have been signed out because your account was logged in on another device or browser.",
  UID_CHANGED:
    "Your Unique ID assignment changed. Please sign in again.",
};

export const CHAT_DRIVE_CONFIG = {
  parentFolderId: GOOGLE_DRIVE_FOLDER_ID,
  dedicatedSubfolderName: "KirayaHub_Private_Chat_Images",
  category: "private_chat",
  maxFileBytes: 15 * 1024 * 1024,
  allowedMimeTypes: new Set([
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/avif",
    "image/heic",
    "image/heif",
  ]),
};

export const MAX_CHAT_TEXT_LENGTH = 4000;

export const ADMIN_ROLES = new Set([
  "admin",
  "super_admin",
  "superadmin",
  "site2_admin",
  "property_admin",
  "owner",
  "landlord",
  "manager",
]);

export const INTERNAL_ONLY_VISIBILITIES = new Set([
  "internal_admin",
  "admin_only",
  "admins_only",
  "private_admin",
]);

export const BLOCKED_STATUSES = new Set([
  "blocked",
  "inactive",
  "suspended",
  "deleted",
  "disabled",
]);

export const PAYMENT_ROSE_CELEBRATED_KEY = "kirayahub_site3_rose_celebrated_v1";
export const TOAST_AUTO_DISMISS_MS = 3000;
export const TOAST_FADE_OUT_MS = 300;

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

export async function configureFirebaseAuthPersistence(rememberMe) {
  const mode = rememberMe ? browserLocalPersistence : browserSessionPersistence;
  try {
    await setPersistence(auth, mode);
  } catch (_) {}
  return rememberMe ? "local" : "session";
}