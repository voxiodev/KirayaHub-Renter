import test from "node:test";
import assert from "node:assert/strict";
import {
  isStandaloneDisplayMode,
  isIOSUserAgent,
  isAndroidUserAgent,
  shouldHideInstallUI,
  resolveInstallAction,
  resolveRelativeBaseUrl,
  buildDynamicManifest,
} from "./pwa-helpers.js";

test("detects standalone mode via matchMedia, iOS navigator.standalone, and android-app referrer", () => {
  assert.equal(
    isStandaloneDisplayMode({
      matchMedia: (q) => ({ matches: q === "(display-mode: standalone)" }),
      navigator: {},
      document: { referrer: "" },
    }),
    true
  );

  assert.equal(
    isStandaloneDisplayMode({
      matchMedia: (q) => ({ matches: q === "(display-mode: fullscreen)" }),
      navigator: {},
      document: { referrer: "" },
    }),
    true
  );

  assert.equal(
    isStandaloneDisplayMode({
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: true },
      document: { referrer: "" },
    }),
    true
  );

  assert.equal(
    isStandaloneDisplayMode({
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: false },
      document: { referrer: "android-app://com.kirayahub.twa" },
    }),
    true
  );

  assert.equal(
    isStandaloneDisplayMode({
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: false },
      document: { referrer: "https://google.com" },
    }),
    false
  );
});

test("detects iOS vs Android user agents accurately", () => {
  assert.equal(isIOSUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"), true);
  assert.equal(isIOSUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), true);
  assert.equal(isIOSUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8)"), false);
  assert.equal(isAndroidUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8)"), true);
});

test("hides install UI when standalone or appinstalled", () => {
  assert.equal(shouldHideInstallUI({ isStandalone: true, isInstalled: false }), true);
  assert.equal(shouldHideInstallUI({ isStandalone: false, isInstalled: true }), true);
  assert.equal(shouldHideInstallUI({ isStandalone: false, isInstalled: false }), false);
});

test("resolves direct native prompt on Android/Chrome and iOS modal only on iOS Safari", () => {
  assert.equal(
    resolveInstallAction({ hasDeferredPrompt: true, isStandalone: false, isInstalled: false, isIOS: false }),
    "native-prompt"
  );
  assert.equal(
    resolveInstallAction({ hasDeferredPrompt: false, isStandalone: false, isInstalled: false, isIOS: true }),
    "ios-guide"
  );
  assert.equal(
    resolveInstallAction({ hasDeferredPrompt: false, isStandalone: false, isInstalled: false, isIOS: false }),
    "unavailable"
  );
  assert.equal(
    resolveInstallAction({ hasDeferredPrompt: true, isStandalone: true, isInstalled: false, isIOS: false }),
    "hidden"
  );
});

test("builds GitHub Pages subpath-safe dynamic manifest with 192x192, 512x512, and maskable PNG icons", () => {
  assert.equal(
    resolveRelativeBaseUrl("https://voxiodev.github.io/KirayaHub/index.html#dashboard"),
    "https://voxiodev.github.io/KirayaHub/"
  );
  assert.equal(resolveRelativeBaseUrl(""), "./");

  const manifest = buildDynamicManifest({
    baseHref: "https://voxiodev.github.io/KirayaHub/",
    icon192: "data:image/png;base64,AAA",
    icon512: "data:image/png;base64,BBB",
    iconMaskable512: "data:image/png;base64,CCC",
  });

  assert.equal(manifest.name, "KirayaHub");
  assert.equal(manifest.short_name, "KirayaHub");
  assert.ok(manifest.short_name.length <= 12);
  assert.equal(manifest.display, "standalone");
  assert.deepEqual(manifest.display_override, ["standalone"]);
  assert.equal(manifest.prefer_related_applications, false);
  assert.equal(manifest.background_color, "#0F4C4C");
  assert.deepEqual(manifest.launch_handler, { client_mode: ["navigate-existing", "auto"] });
  assert.equal(manifest.start_url, "https://voxiodev.github.io/KirayaHub/");
  assert.equal(manifest.scope, "https://voxiodev.github.io/KirayaHub/");
  assert.equal(manifest.icons.length, 3);
  assert.deepEqual(
    manifest.icons.map((i) => ({ sizes: i.sizes, purpose: i.purpose, type: i.type })),
    [
      { sizes: "192x192", purpose: "any", type: "image/png" },
      { sizes: "512x512", purpose: "any", type: "image/png" },
      { sizes: "512x512", purpose: "maskable", type: "image/png" },
    ]
  );
});
