import { showToast } from "./utils.js";
import {
  isStandaloneDisplayMode,
  isIOSUserAgent,
  shouldHideInstallUI,
  resolveInstallAction,
} from "./pwa-helpers.js";

/* ======================================================================
 * PWA RUNTIME STATE (CAPTURED IMMEDIATELY ON SCRIPT LOAD)
 * ==================================================================== */
export const pwaState = {
  deferredPrompt: null,
  isStandalone: isStandaloneDisplayMode(),
  isInstalled: isStandaloneDisplayMode(),
  isIOS: isIOSUserAgent(
    typeof navigator !== "undefined" ? navigator.userAgent : "",
    typeof navigator !== "undefined" ? navigator.maxTouchPoints : 0
  ),
  iosGuideOpen: false,
  installing: false,
  icon192Url: "./icons/icon-192.png?v=3",
  icon512Url: "./icons/icon-512.png?v=3",
  iconMaskable512Url: "./icons/icon-maskable-512.png?v=3",
  appleTouchIconUrl: "./icons/apple-touch-icon.png?v=3",
  manifestBlobUrl: "",
  swRegistered: false,
};

let onPwaUpdateCallback = () => {};
let pwaInitialized = false;
let swReloading = false;

function notifyPwaUpdate() {
  try {
    onPwaUpdateCallback();
  } catch (_) {}
}

// Hydrate any beforeinstallprompt / appinstalled captured by the inline <head>
// script before ES modules (and remote Firebase imports) finished loading.
if (typeof window !== "undefined") {
  if (window.__khDeferredPrompt) {
    pwaState.deferredPrompt = window.__khDeferredPrompt;
  }
  if (window.__khAppInstalled) {
    pwaState.isInstalled = true;
    pwaState.deferredPrompt = null;
  }

  const syncPromptFromWindow = () => {
    if (window.__khDeferredPrompt) {
      pwaState.deferredPrompt = window.__khDeferredPrompt;
      notifyPwaUpdate();
    }
  };

  const handleInstalled = () => {
    pwaState.isInstalled = true;
    pwaState.deferredPrompt = null;
    window.__khDeferredPrompt = null;
    window.__khAppInstalled = true;
    pwaState.iosGuideOpen = false;
    pwaState.installing = false;
    notifyPwaUpdate();
    showToast("KirayaHub has been added to your home screen.", "success", {
      title: "App Installed",
    });
  };

  window.addEventListener("kh:install-prompt-ready", syncPromptFromWindow);
  window.addEventListener("kh:app-installed", handleInstalled);

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    window.__khDeferredPrompt = event;
    pwaState.deferredPrompt = event;
    notifyPwaUpdate();
  });

  window.addEventListener("appinstalled", handleInstalled);

  try {
    const syncStandaloneAttr = () => {
      try {
        document.documentElement.dataset.standalone = isStandaloneDisplayMode()
          ? "true"
          : "false";
      } catch (_) {}
    };
    syncStandaloneAttr();
    const standaloneMedia = window.matchMedia("(display-mode: standalone)");
    const handleDisplayModeChange = (ev) => {
      if (ev.matches || isStandaloneDisplayMode()) {
        pwaState.isStandalone = true;
        pwaState.isInstalled = true;
        pwaState.deferredPrompt = null;
        pwaState.iosGuideOpen = false;
        syncStandaloneAttr();
        notifyPwaUpdate();
      }
    };
    if (standaloneMedia?.addEventListener) {
      standaloneMedia.addEventListener("change", handleDisplayModeChange);
    } else if (standaloneMedia?.addListener) {
      standaloneMedia.addListener(handleDisplayModeChange);
    }
  } catch (_) {}
}

/* ======================================================================
 * HTML5 CANVAS PNG ICON GENERATOR (192x192, 512x512, MASKABLE, APPLE)
 * ==================================================================== */
function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Generates a crisp PNG Data URL on an HTML5 <canvas>:
 * Deep teal KirayaHub squircle with a white pitched roof, warm 2x2 window, and golden key.
 */
export function generateCanvasAppIcon(size, { maskable = false } = {}) {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.clearRect(0, 0, size, size);

  // 1. Deep teal brand gradient (full-bleed for maskable, rounded squircle otherwise)
  ctx.save();
  if (maskable) {
    ctx.beginPath();
    ctx.rect(0, 0, size, size);
  } else {
    drawRoundedRectPath(ctx, 0, 0, size, size, size * 0.22);
  }
  ctx.clip();

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, "#0B3B3B");
  grad.addColorStop(0.52, "#0F5A58");
  grad.addColorStop(1, "#149184");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const glow = ctx.createRadialGradient(
    size * 0.265,
    size * 0.18,
    size * 0.02,
    size * 0.265,
    size * 0.18,
    size * 0.7
  );
  glow.addColorStop(0, "rgba(94, 234, 212, 0.34)");
  glow.addColorStop(0.55, "rgba(20, 184, 166, 0.06)");
  glow.addColorStop(1, "rgba(15, 76, 76, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  if (!maskable) {
    drawRoundedRectPath(
      ctx,
      size * 0.02,
      size * 0.02,
      size * 0.96,
      size * 0.96,
      size * 0.2
    );
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = Math.max(2, size * 0.01);
    ctx.stroke();
  }

  // 2. Foreground House + Key emblem (72% safe zone on maskable)
  const scale = maskable ? 0.72 : 1;
  ctx.translate(size / 2, size / 2);
  ctx.scale(scale, scale);
  ctx.translate(-size / 2, -size / 2);
  const s = size / 512;

  ctx.save();
  ctx.shadowColor = "rgba(4, 34, 34, 0.34)";
  ctx.shadowBlur = 12 * s;
  ctx.shadowOffsetY = 8 * s;

  // Chimney
  ctx.fillStyle = "#FFFFFF";
  drawRoundedRectPath(ctx, 334 * s, 128 * s, 32 * s, 58 * s, 9 * s);
  ctx.fill();

  // Pitched Roof
  ctx.beginPath();
  ctx.moveTo(98 * s, 228 * s);
  ctx.lineTo(256 * s, 106 * s);
  ctx.lineTo(414 * s, 228 * s);
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 34 * s;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();

  // Warm 2x2 Lit Window
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#FCD34D";
  drawRoundedRectPath(ctx, 228 * s, 188 * s, 23 * s, 23 * s, 5 * s);
  ctx.fill();
  drawRoundedRectPath(ctx, 261 * s, 188 * s, 23 * s, 23 * s, 5 * s);
  ctx.fill();
  drawRoundedRectPath(ctx, 228 * s, 221 * s, 23 * s, 23 * s, 5 * s);
  ctx.fill();
  drawRoundedRectPath(ctx, 261 * s, 221 * s, 23 * s, 23 * s, 5 * s);
  ctx.fill();

  // Sleek Horizontal Golden Key
  ctx.shadowColor = "rgba(4, 34, 34, 0.34)";
  ctx.shadowBlur = 10 * s;
  ctx.shadowOffsetY = 6 * s;
  const keyGrad = ctx.createLinearGradient(128 * s, 290 * s, 396 * s, 390 * s);
  keyGrad.addColorStop(0, "#FDE68A");
  keyGrad.addColorStop(0.55, "#FBBF24");
  keyGrad.addColorStop(1, "#F59E0B");
  ctx.fillStyle = keyGrad;

  ctx.beginPath();
  ctx.arc(174 * s, 336 * s, 62 * s, 0, Math.PI * 2);
  ctx.arc(174 * s, 336 * s, 30 * s, 0, Math.PI * 2, true);
  ctx.fill("evenodd");

  drawRoundedRectPath(ctx, 222 * s, 321 * s, 176 * s, 30 * s, 15 * s);
  ctx.fill();
  drawRoundedRectPath(ctx, 312 * s, 338 * s, 26 * s, 52 * s, 11 * s);
  ctx.fill();
  drawRoundedRectPath(ctx, 356 * s, 338 * s, 26 * s, 40 * s, 11 * s);
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.beginPath();
  ctx.arc(174 * s, 336 * s, 11 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
  return canvas.toDataURL("image/png");
}

/* ======================================================================
 * STATIC MANIFEST LINK & ICON VERIFICATION
 * ==================================================================== */
export function injectDynamicManifestAndIcons() {
  if (typeof document === "undefined" || typeof window === "undefined") return;

  try {
    // Keep <link rel="manifest" href="./manifest.json"> pointing to the real
    // HTTP/HTTPS manifest.json & static ./icons/*.png?v=3 files required by Chrome/Android
    // WebAPK standalone installation (Chrome rejects blob: manifest URLs for installation).
    let manifestLink =
      document.getElementById("kh-pwa-manifest") ||
      document.querySelector('link[rel="manifest"]');
    if (!manifestLink) {
      manifestLink = document.createElement("link");
      manifestLink.rel = "manifest";
      manifestLink.id = "kh-pwa-manifest";
      manifestLink.href = "./manifest.json";
      document.head.appendChild(manifestLink);
    } else if (!String(manifestLink.getAttribute("href") || "").includes("manifest.json")) {
      manifestLink.href = "./manifest.json";
    }
  } catch (_) {}
}

function initOfflineIndicator() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const syncOfflineBanner = () => {
    const banner = document.getElementById("kh-offline-banner");
    if (!banner) return;
    if (navigator.onLine === false) {
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
    }
  };
  syncOfflineBanner();
  window.addEventListener("online", syncOfflineBanner);
  window.addEventListener("offline", syncOfflineBanner);
}

/* ======================================================================
 * NETWORK-FIRST SERVICE WORKER REGISTRATION & AUTOMATIC UPDATES
 * ==================================================================== */
export async function registerPwaServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;

  try {
    const hadController = Boolean(navigator.serviceWorker.controller);

    // Reload automatically when a newly deployed service worker takes control
    // of an already-open installed app, so future updates appear automatically.
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || swReloading) return;
      swReloading = true;
      window.location.reload();
    });

    const registration = await navigator.serviceWorker.register("./service-worker.js", {
      scope: "./",
      updateViaCache: "none",
    });
    pwaState.swRegistered = true;

    // Immediately trigger waiting worker if any
    if (registration.waiting) {
      registration.waiting.postMessage({ type: "SKIP_WAITING" });
    }
    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        if (installing.state === "installed" && navigator.serviceWorker.controller) {
          installing.postMessage({ type: "SKIP_WAITING" });
        }
      });
    });

    // Check for latest site version immediately and whenever returning to the app
    registration.update().catch(() => {});
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        registration.update().catch(() => {});
      }
    });

    return registration;
  } catch (_) {
    return null;
  }
}

/* ======================================================================
 * PUBLIC API FOR APP VIEWS & INSTALL BUTTON
 * ==================================================================== */
export function initPwa({ onUpdate } = {}) {
  if (typeof onUpdate === "function") {
    onPwaUpdateCallback = onUpdate;
  }
  if (pwaInitialized) return;
  pwaInitialized = true;

  pwaState.isStandalone = isStandaloneDisplayMode();
  if (pwaState.isStandalone) {
    pwaState.isInstalled = true;
  }
  try {
    document.documentElement.dataset.standalone = pwaState.isStandalone
      ? "true"
      : "false";
  } catch (_) {}

  injectDynamicManifestAndIcons();
  initOfflineIndicator();
  void registerPwaServiceWorker();
}

export function shouldHidePwaInstall() {
  if (isStandaloneDisplayMode()) {
    pwaState.isStandalone = true;
    pwaState.isInstalled = true;
  }
  return shouldHideInstallUI({
    isStandalone: pwaState.isStandalone,
    isInstalled: pwaState.isInstalled,
  });
}

export function getPwaInstallAction() {
  if (typeof window !== "undefined" && window.__khDeferredPrompt && !pwaState.deferredPrompt) {
    pwaState.deferredPrompt = window.__khDeferredPrompt;
  }
  return resolveInstallAction({
    hasDeferredPrompt: Boolean(pwaState.deferredPrompt),
    isStandalone: pwaState.isStandalone,
    isInstalled: pwaState.isInstalled,
    isIOS: pwaState.isIOS,
  });
}

export function closeIosInstallGuide() {
  pwaState.iosGuideOpen = false;
}

export async function triggerPwaInstall() {
  if (typeof window !== "undefined" && window.__khDeferredPrompt && !pwaState.deferredPrompt) {
    pwaState.deferredPrompt = window.__khDeferredPrompt;
  }
  const action = getPwaInstallAction();

  if (action === "hidden") {
    notifyPwaUpdate();
    showToast("KirayaHub is already installed on this device and updates automatically.", "success", {
      title: "App Installed",
    });
    return { status: "hidden" };
  }

  // Direct Native Auto-Install on Android Chrome / Chromium (NO 3-step manual popup).
  // CRITICAL: Call promptEvent.prompt() SYNCHRONOUSLY before any DOM re-render so
  // the browser preserves transient user activation.
  if (action === "native-prompt" && pwaState.deferredPrompt) {
    const promptEvent = pwaState.deferredPrompt;
    try {
      const promptPromise = promptEvent.prompt();
      pwaState.installing = true;
      notifyPwaUpdate();

      await promptPromise;
      const choice = await promptEvent.userChoice;
      pwaState.deferredPrompt = null;
      if (typeof window !== "undefined") {
        window.__khDeferredPrompt = null;
      }
      pwaState.installing = false;
      if (choice?.outcome === "accepted") {
        pwaState.isInstalled = true;
        notifyPwaUpdate();
        return { status: "accepted" };
      }
      notifyPwaUpdate();
      return { status: "dismissed" };
    } catch (_) {
      pwaState.installing = false;
      pwaState.deferredPrompt = null;
      if (typeof window !== "undefined") {
        window.__khDeferredPrompt = null;
      }
      notifyPwaUpdate();
      return { status: "error" };
    }
  }

  // iOS Safari (WebKit does not support beforeinstallprompt)
  if (action === "ios-guide") {
    pwaState.iosGuideOpen = true;
    notifyPwaUpdate();
    return { status: "ios-guide" };
  }

  // Check if running inside an embedded preview iframe (browsers block beforeinstallprompt in iframes)
  let inIframe = false;
  try {
    inIframe = typeof window !== "undefined" && window.self !== window.top;
  } catch (_) {
    inIframe = true;
  }

  if (inIframe) {
    showToast(
      "Open KirayaHub directly in a full Chrome tab (outside the preview frame) to install the app.",
      "info",
      { title: "Open in Browser to Install" }
    );
    return { status: "iframe-blocked" };
  }

  // Fallback when browser hasn't provided beforeinstallprompt (guide users to full WebAPK install, not shortcut)
  showToast(
    "Remove any old home-screen shortcut, open Chrome menu (⋮), and tap 'Install app' for full-screen view with no URL bar.",
    "info",
    { title: "Install KirayaHub App" }
  );
  return { status: "unavailable" };
}
