export function isStandaloneDisplayMode(env = {}) {
  const matchMediaFn =
    typeof env.matchMedia === "function"
      ? env.matchMedia
      : typeof globalThis.matchMedia === "function"
      ? globalThis.matchMedia.bind(globalThis)
      : null;

  const nav = env.navigator !== undefined ? env.navigator : globalThis.navigator;
  const doc = env.document !== undefined ? env.document : globalThis.document;

  try {
    if (
      matchMediaFn &&
      (matchMediaFn("(display-mode: standalone)")?.matches ||
        matchMediaFn("(display-mode: fullscreen)")?.matches ||
        matchMediaFn("(display-mode: window-controls-overlay)")?.matches)
    ) {
      return true;
    }
  } catch (_) {}

  try {
    if (nav && nav.standalone === true) {
      return true;
    }
  } catch (_) {}

  try {
    if (doc && typeof doc.referrer === "string" && doc.referrer.startsWith("android-app://")) {
      return true;
    }
  } catch (_) {}

  return false;
}

export function isIOSUserAgent(userAgent = "", maxTouchPoints = 0) {
  const ua = String(userAgent || "");
  if (/android/i.test(ua)) return false;
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  if (/macintosh/i.test(ua) && Number(maxTouchPoints) > 1) return true;
  return false;
}

export function isAndroidUserAgent(userAgent = "") {
  return /android/i.test(String(userAgent || ""));
}

export function shouldHideInstallUI({ isStandalone = false, isInstalled = false } = {}) {
  return Boolean(isStandalone || isInstalled);
}

/**
 * Resolves what action clicking "Install KirayaHub App" should take:
 * - "hidden": already running standalone or installed
 * - "native-prompt": Android/Chromium beforeinstallprompt captured -> direct deferredPrompt.prompt()
 * - "ios-guide": iOS Safari (WebKit does not fire beforeinstallprompt) -> Share -> Add to Home Screen modal
 * - "unavailable": browser hasn't provided native prompt yet (NO 3-step manual Android popup)
 */
export function resolveInstallAction({
  hasDeferredPrompt = false,
  isStandalone = false,
  isInstalled = false,
  isIOS = false,
} = {}) {
  if (shouldHideInstallUI({ isStandalone, isInstalled })) {
    return "hidden";
  }
  if (hasDeferredPrompt) {
    return "native-prompt";
  }
  if (isIOS) {
    return "ios-guide";
  }
  return "unavailable";
}

/**
 * Resolves relative GitHub Pages / root URLs cleanly for dynamic Blob manifests.
 * Relative "./" inside a blob: manifest fails to resolve against the page origin,
 * so when baseHref is provided (e.g. https://voxiodev.github.io/KirayaHub/),
 * we resolve "./" against baseHref to get the exact subpath scope.
 */
export function resolveRelativeBaseUrl(baseHref = "") {
  const raw = String(baseHref || "").trim();
  if (!raw) return "./";
  try {
    const u = new URL("./", raw);
    return u.href;
  } catch {
    return "./";
  }
}

export function buildDynamicManifest({
  baseHref = "",
  icon192 = "./icons/icon-192.png?v=3",
  icon512 = "./icons/icon-512.png?v=3",
  iconMaskable512 = "./icons/icon-maskable-512.png?v=3",
} = {}) {
  const resolvedScope = resolveRelativeBaseUrl(baseHref);
  return {
    id: resolvedScope,
    name: "KirayaHub",
    short_name: "KirayaHub",
    description:
      "KirayaHub Renter Portal for viewing rent bills, submitting payments, uploading meter photos, and contacting property management.",
    start_url: resolvedScope,
    scope: resolvedScope,
    display: "standalone",
    display_override: ["standalone"],
    orientation: "portrait",
    dir: "ltr",
    lang: "en",
    theme_color: "#0F4C4C",
    background_color: "#0F4C4C",
    prefer_related_applications: false,
    launch_handler: {
      client_mode: ["navigate-existing", "auto"],
    },
    categories: ["finance", "utilities", "lifestyle"],
    icons: [
      {
        src: icon192,
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: icon512,
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: iconMaskable512,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
