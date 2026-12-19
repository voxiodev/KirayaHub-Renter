import test from "node:test";
import assert from "node:assert/strict";
import {
  computeRenderDigest,
  hasStateSliceChanged,
  shouldShowDashboardBillingSync,
  getNodeMorphKey,
  shouldPreserveElementChildren,
  resolveInputSyncAction,
} from "./dom-morph.js";

test("computeRenderDigest and hasStateSliceChanged detect unchanged null/empty payloads", () => {
  const first = computeRenderDigest(null);
  assert.equal(hasStateSliceChanged(first, null).changed, false);
  assert.equal(hasStateSliceChanged(first, { active: true }).changed, true);

  const emptyArr = computeRenderDigest([]);
  assert.equal(hasStateSliceChanged(emptyArr, []).changed, false);
  assert.equal(hasStateSliceChanged(emptyArr, [{ id: "1" }]).changed, true);
});

test("shouldShowDashboardBillingSync only hides summary on cold uncached sync", () => {
  assert.equal(
    shouldShowDashboardBillingSync({
      loadingWorkspace: true,
      hasLatestBill: false,
      hasSyncedWorkspace: false,
    }),
    true
  );
  // Cached or previously loaded bills must never be replaced by loading text
  assert.equal(
    shouldShowDashboardBillingSync({
      loadingWorkspace: true,
      hasLatestBill: true,
      hasSyncedWorkspace: false,
    }),
    false
  );
  // Manual refresh after initial sync with 0 bills must not blink to loading text
  assert.equal(
    shouldShowDashboardBillingSync({
      loadingWorkspace: true,
      hasLatestBill: false,
      hasSyncedWorkspace: true,
    }),
    false
  );
  assert.equal(
    shouldShowDashboardBillingSync({
      loadingWorkspace: false,
      hasLatestBill: false,
      hasSyncedWorkspace: false,
    }),
    false
  );
});

test("getNodeMorphKey prefers data-morph-key then id", () => {
  const withMorphKey = {
    nodeType: 1,
    getAttribute: (name) => (name === "data-morph-key" ? "overlay-contact" : "x"),
  };
  assert.equal(getNodeMorphKey(withMorphKey), "k:overlay-contact");

  const withIdOnly = {
    nodeType: 1,
    getAttribute: (name) => (name === "id" ? "kh-login-screen" : ""),
  };
  assert.equal(getNodeMorphKey(withIdOnly), "id:kh-login-screen");

  assert.equal(getNodeMorphKey({ nodeType: 3 }), "");
});

test("shouldPreserveElementChildren protects React chart root", () => {
  assert.equal(
    shouldPreserveElementChildren({
      nodeType: 1,
      getAttribute: (name) => (name === "id" ? "kh-meter-trend-chart-root" : ""),
    }),
    true
  );
  assert.equal(
    shouldPreserveElementChildren({
      nodeType: 1,
      getAttribute: (name) => (name === "data-preserve-children" ? "true" : ""),
    }),
    true
  );
  assert.equal(
    shouldPreserveElementChildren({
      nodeType: 1,
      getAttribute: () => "",
    }),
    false
  );
});

test("resolveInputSyncAction preserves focused or user-edited inputs while updating untouched defaults", () => {
  // User typing in focused input -> never clobber
  assert.deepEqual(
    resolveInputSyncAction({
      tagName: "INPUT",
      inputType: "text",
      isFocused: true,
      oldValue: "UTR123",
      oldDefaultValue: "",
      oldAttrValue: "",
      newAttrValue: "",
    }),
    { updateChecked: false, updateValue: false }
  );

  // User typed into unfocused input -> preserve dirty value
  assert.deepEqual(
    resolveInputSyncAction({
      tagName: "INPUT",
      inputType: "text",
      isFocused: false,
      oldValue: "634018294710",
      oldDefaultValue: "",
      oldAttrValue: "",
      newAttrValue: "",
    }),
    { updateChecked: false, updateValue: false }
  );

  // Untouched prefilled amount updated when bill data arrives -> sync new default value
  assert.deepEqual(
    resolveInputSyncAction({
      tagName: "INPUT",
      inputType: "number",
      isFocused: false,
      oldValue: "",
      oldDefaultValue: "",
      oldAttrValue: "",
      newAttrValue: "18500",
    }),
    { updateChecked: false, updateValue: true, nextValue: "18500" }
  );
});
