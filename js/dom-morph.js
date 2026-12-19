/* ======================================================================
 * PURE RENDER-DIGEST, LOADING-STATE & IN-PLACE DOM MORPH HELPERS
 * Prevents full-DOM teardown/recreation blinks during live data loading.
 * ==================================================================== */

export function computeRenderDigest(value) {
  if (value === null || value === undefined) return String(value);
  const t = typeof value;
  if (t === "string" || t === "number" || t === "boolean") {
    return `${t}:${String(value)}`;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(Date.now());
  }
}

export function hasStateSliceChanged(prevDigest, nextValue) {
  const nextDigest = computeRenderDigest(nextValue);
  return {
    changed: prevDigest !== nextDigest,
    digest: nextDigest,
  };
}

/**
 * Only show the dashboard billing sync placeholder on cold initial load when
 * no billing statement is available yet and the first workspace sync hasn't
 * completed. Once cached or fetched data exists, background refreshes keep the
 * statement visible so the card never collapses or blinks.
 */
export function shouldShowDashboardBillingSync({
  loadingWorkspace,
  hasLatestBill,
  hasSyncedWorkspace,
} = {}) {
  return Boolean(loadingWorkspace) && !Boolean(hasLatestBill) && !Boolean(hasSyncedWorkspace);
}

export function getNodeMorphKey(node) {
  if (!node || node.nodeType !== 1) return "";
  const explicitKey =
    typeof node.getAttribute === "function" ? node.getAttribute("data-morph-key") : "";
  if (explicitKey) return `k:${explicitKey}`;
  const id = typeof node.getAttribute === "function" ? node.getAttribute("id") : node.id;
  if (id) return `id:${id}`;
  return "";
}

export function shouldPreserveElementChildren(el) {
  if (!el || el.nodeType !== 1) return false;
  const id = typeof el.getAttribute === "function" ? el.getAttribute("id") : el.id;
  if (id === "kh-meter-trend-chart-root") return true;
  if (typeof el.getAttribute === "function" && el.getAttribute("data-preserve-children") === "true") {
    return true;
  }
  return false;
}

export function resolveInputSyncAction({
  tagName,
  inputType,
  isFocused,
  oldValue,
  oldDefaultValue,
  oldAttrValue,
  newAttrValue,
  oldAttrChecked,
  newAttrChecked,
}) {
  const tag = String(tagName || "").toUpperCase();
  const type = String(inputType || "text").toLowerCase();

  if (tag === "INPUT" && (type === "checkbox" || type === "radio")) {
    if (isFocused) return { updateChecked: false, updateValue: false };
    if (Boolean(oldAttrChecked) !== Boolean(newAttrChecked)) {
      return { updateChecked: true, nextChecked: Boolean(newAttrChecked), updateValue: false };
    }
    return { updateChecked: false, updateValue: false };
  }

  if (tag === "INPUT" && type === "file") {
    return { updateChecked: false, updateValue: false };
  }

  if (tag === "INPUT" || tag === "TEXTAREA") {
    if (isFocused) return { updateChecked: false, updateValue: false };
    const prevAttr = oldAttrValue ?? "";
    const nextAttr = newAttrValue ?? "";
    const userDirty = String(oldValue ?? "") !== String(oldDefaultValue ?? "");
    if (!userDirty && prevAttr !== nextAttr) {
      return { updateChecked: false, updateValue: true, nextValue: nextAttr };
    }
    return { updateChecked: false, updateValue: false };
  }

  return { updateChecked: false, updateValue: false };
}

function isCompatibleElement(oldNode, newNode) {
  if (!oldNode || !newNode) return false;
  if (oldNode.nodeType !== newNode.nodeType) return false;
  if (oldNode.nodeType !== 1) return true;
  return (
    oldNode.tagName === newNode.tagName &&
    getNodeMorphKey(oldNode) === getNodeMorphKey(newNode)
  );
}

function syncElementAttributes(oldEl, newEl) {
  const tag = oldEl.tagName.toUpperCase();
  const isCanvas = tag === "CANVAS";
  const oldAttrs = oldEl.attributes;
  const newAttrs = newEl.attributes;

  for (let i = oldAttrs.length - 1; i >= 0; i--) {
    const attrName = oldAttrs[i].name;
    if (!newEl.hasAttribute(attrName)) {
      if (isCanvas && (attrName === "width" || attrName === "height")) {
        continue;
      }
      oldEl.removeAttribute(attrName);
    }
  }

  for (let i = 0; i < newAttrs.length; i++) {
    const { name, value } = newAttrs[i];
    if (oldEl.getAttribute(name) !== value) {
      oldEl.setAttribute(name, value);
    }
  }
}

function captureScrollPositions(rootEl) {
  const saved = [];
  if (!rootEl || typeof rootEl.querySelectorAll !== "function") return saved;
  const selectors = [
    "#chat-scroll-box",
    '[data-maint-tags-scroll="1"]',
    '[data-testid="ph-table"]',
  ];
  selectors.forEach((sel) => {
    rootEl.querySelectorAll(sel).forEach((el) => {
      if (el.scrollTop > 0 || el.scrollLeft > 0) {
        saved.push({
          el,
          scrollTop: el.scrollTop,
          scrollLeft: el.scrollLeft,
        });
      }
    });
  });
  return saved;
}

function restoreScrollPositions(saved) {
  saved.forEach(({ el, scrollTop, scrollLeft }) => {
    if (!el || !el.isConnected) return;
    if (el.scrollTop !== scrollTop) el.scrollTop = scrollTop;
    if (el.scrollLeft !== scrollLeft) el.scrollLeft = scrollLeft;
  });
}

function morphSingleNode(oldNode, newNode, activeEl) {
  if (oldNode.nodeType !== 1) {
    if (oldNode.nodeValue !== newNode.nodeValue) {
      oldNode.nodeValue = newNode.nodeValue;
    }
    return oldNode;
  }

  if (shouldPreserveElementChildren(oldNode)) {
    syncElementAttributes(oldNode, newNode);
    return oldNode;
  }

  // Fast skip when an entire subtree is structurally identical (preserves SVGs,
  // CSS animations, canvas buffers, images, and form values untouched).
  if (
    typeof oldNode.isEqualNode === "function" &&
    oldNode.isEqualNode(newNode)
  ) {
    return oldNode;
  }

  const tag = oldNode.tagName.toUpperCase();
  if (tag === "SVG" && oldNode.namespaceURI !== newNode.namespaceURI) {
    const imported = document.importNode(newNode, true);
    oldNode.parentNode?.replaceChild(imported, oldNode);
    return imported;
  }

  const isFocused = activeEl === oldNode;
  const oldAttrValue = oldNode.getAttribute("value");
  const oldAttrChecked = oldNode.hasAttribute("checked");
  const oldValueProp = "value" in oldNode ? oldNode.value : undefined;
  const oldDefaultValue = "defaultValue" in oldNode ? oldNode.defaultValue : undefined;

  syncElementAttributes(oldNode, newNode);

  if (tag === "INPUT" || tag === "TEXTAREA") {
    const newAttrValue =
      tag === "TEXTAREA" ? newNode.textContent : newNode.getAttribute("value");
    const syncAct = resolveInputSyncAction({
      tagName: tag,
      inputType: oldNode.type,
      isFocused,
      oldValue: oldValueProp,
      oldDefaultValue,
      oldAttrValue: tag === "TEXTAREA" ? oldDefaultValue : oldAttrValue,
      newAttrValue,
      oldAttrChecked,
      newAttrChecked: newNode.hasAttribute("checked"),
    });
    if (syncAct.updateChecked) {
      oldNode.checked = syncAct.nextChecked;
    }
    if (syncAct.updateValue) {
      oldNode.value = syncAct.nextValue;
    }
    if (tag === "TEXTAREA") {
      return oldNode;
    }
  }

  if (tag === "SELECT") {
    const prevSelected = oldNode.value;
    morphChildList(oldNode, newNode, activeEl);
    if (isFocused && prevSelected !== undefined) {
      oldNode.value = prevSelected;
    } else {
      const explicitSelected = Array.from(newNode.options || []).find((o) =>
        o.hasAttribute("selected")
      );
      if (explicitSelected && oldNode.value !== explicitSelected.value && !isFocused) {
        oldNode.value = explicitSelected.value;
      }
    }
    return oldNode;
  }

  morphChildList(oldNode, newNode, activeEl);
  return oldNode;
}

function morphChildList(oldParent, newParent, activeEl) {
  const newChildren = Array.from(newParent.childNodes);
  const oldKeyMap = new Map();

  Array.from(oldParent.childNodes).forEach((child) => {
    const key = getNodeMorphKey(child);
    if (key && !oldKeyMap.has(key)) {
      oldKeyMap.set(key, child);
    }
  });

  let cursor = oldParent.firstChild;

  for (let i = 0; i < newChildren.length; i++) {
    const newChild = newChildren[i];
    const newKey = getNodeMorphKey(newChild);

    // Skip empty whitespace-only text nodes when aligning keyed siblings? No, preserve exact structure,
    // just advance past cursor if matching.
    if (newKey && oldKeyMap.has(newKey)) {
      const matched = oldKeyMap.get(newKey);
      oldKeyMap.delete(newKey);
      if (matched !== cursor && matched.tagName === newChild.tagName) {
        oldParent.insertBefore(matched, cursor);
        cursor = matched;
      }
    }

    // If cursor is a keyed node that belongs later in newChildren, insert a new node before it
    // instead of destroying/morphing the keyed node out of place.
    while (cursor && getNodeMorphKey(cursor) && getNodeMorphKey(cursor) !== newKey) {
      const cursorKey = getNodeMorphKey(cursor);
      const neededLater = newChildren
        .slice(i + 1)
        .some((nc) => getNodeMorphKey(nc) === cursorKey);
      if (neededLater) {
        break;
      }
      const toRemove = cursor;
      cursor = cursor.nextSibling;
      oldParent.removeChild(toRemove);
    }

    if (
      cursor &&
      isCompatibleElement(cursor, newChild) &&
      (!getNodeMorphKey(cursor) || getNodeMorphKey(cursor) === newKey)
    ) {
      const nextCursor = cursor.nextSibling;
      morphSingleNode(cursor, newChild, activeEl);
      cursor = nextCursor;
    } else {
      const imported = document.importNode(newChild, true);
      oldParent.insertBefore(imported, cursor);
    }
  }

  while (cursor) {
    const toRemove = cursor;
    cursor = cursor.nextSibling;
    oldParent.removeChild(toRemove);
  }
}

export function morphElementTree(targetRoot, newHtml) {
  if (!targetRoot || typeof document === "undefined") return;
  const tpl = document.createElement("template");
  tpl.innerHTML = String(newHtml ?? "");

  const activeEl = document.activeElement;
  const savedScrolls = captureScrollPositions(targetRoot);

  morphChildList(targetRoot, tpl.content, activeEl);
  restoreScrollPositions(savedScrolls);
}
