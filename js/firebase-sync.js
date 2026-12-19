import {
  collection,
  deleteField,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import {
  db,
  COLLECTIONS,
  STORAGE_KEYS,
  ACCESS_DENIED_MSG,
  SESSION_REVOCATION_MESSAGES,
} from "./config.js";
import {
  matchUid,
  sanitizeMediaUid,
  normalizeAccountStatus,
  sortBillsReverse,
  showToast,
} from "./utils.js";
import {
  callAppsScript,
  normalizeDriveUrl,
  extractMessageImageFields,
} from "./api-drive.js";
import {
  state,
  saveStoredBranding,
  saveStoredWorkspaceCache,
  saveStoredSession,
} from "./state-router.js";
import { isSessionRemembered } from "./session-persistence.js";
import {
  forceLogout,
  evaluateUserDocSnapshot,
  evaluateSessionDocSnapshot,
  registerSessionCleanup,
} from "./auth-session.js";
import {
  mergeAndIsolateChatMessages,
  markChatRead,
  parseMessageTimestamp,
} from "./chat.js";
import { buildChatRoomId } from "./utils.js";
import { resolveBackendContactSetting } from "./contact-helpers.js";
import { computeRenderDigest, hasStateSliceChanged } from "./dom-morph.js";

/* ======================================================================
 * LISTENER LIFECYCLE & RENDER CALLBACKS
 * ==================================================================== */
let unsubs = [];
let brandingUnsub = null;
let syncHandlers = {
  onRender: () => {},
};

export function initSyncHandlers({ onRender } = {}) {
  if (typeof onRender === "function") {
    syncHandlers.onRender = onRender;
  }
}

export function clearSessionUnsubs() {
  unsubs.forEach((fn) => {
    try {
      fn();
    } catch (_) {}
  });
  unsubs = [];
}

registerSessionCleanup(clearSessionUnsubs);

/* ======================================================================
 * DYNAMIC BRANDING LISTENER (ICON ONLY)
 * ==================================================================== */
export function startBrandingListener() {
  if (brandingUnsub) return brandingUnsub;
  brandingUnsub = onSnapshot(doc(db, COLLECTIONS.APP_CONFIG, "branding"), (snap) => {
    if (snap.exists()) {
      const d = snap.data() || {};
      if (d.iconUrl || d.logoUrl || d.homeIconUrl) {
        const nextIconUrl = normalizeDriveUrl(d.iconUrl || d.logoUrl || d.homeIconUrl);
        if (nextIconUrl !== state.branding.iconUrl) {
          state.branding.iconUrl = nextIconUrl;
          saveStoredBranding(state.branding);
          syncHandlers.onRender();
        }
      }
    }
  });
  return brandingUnsub;
}

/* ======================================================================
 * GOOGLE APPS SCRIPT WORKSPACE SYNC (STRICTLY ISOLATED BY UNIQUE ID)
 * ==================================================================== */
export async function refreshAppsScriptData(options = {}) {
  if (!state.session) return;
  const uid = state.session.uniqueId;
  const wasLoading = Boolean(state.loadingWorkspace);
  state.loadingWorkspace = true;
  if (!wasLoading) {
    syncHandlers.onRender();
  }

  try {
    const [wsRes, utrRes, contactRes] = await Promise.all([
      callAppsScript("get_workspace"),
      callAppsScript("get_utr_payments").catch(() => ({ data: [] })),
      callAppsScript("get_contact_settings").catch(() => ({ data: [] })),
    ]);

    const ws = wsRes.data || wsRes;
    const allFlats = Array.isArray(ws.flats) ? ws.flats : [];
    const allBills = Array.isArray(ws.bills) ? ws.bills : [];
    const allProps = Array.isArray(ws.properties) ? ws.properties : [];
    const allHistory = Array.isArray(ws.renterHistory) ? ws.renterHistory : [];

    // STRICT UNIQUE ID ISOLATION
    const myFlats = allFlats.filter(
      (f) => matchUid(f.uniqueId, uid) || matchUid(f.renterId, uid)
    );
    const myHistory = allHistory.filter(
      (h) => matchUid(h.uniqueId, uid) || matchUid(h.renterId, uid)
    );
    const activeFlat =
      myFlats.find((f) => String(f.renterStatus || f.status || "Active").toLowerCase() !== "left") ||
      myFlats[0] ||
      myHistory[myHistory.length - 1] ||
      null;
    const myBills = sortBillsReverse(
      allBills.filter((b) => matchUid(b.uniqueId, uid) || matchUid(b.renterId, uid))
    );

    const propId = String(activeFlat?.propertyId || myBills[0]?.propertyId || "").trim();
    const prop =
      (propId && allProps.find((p) => String(p.id || "").trim() === propId)) ||
      allProps.find(
        (p) =>
          (activeFlat?.propertyName || myBills[0]?.propertyName) &&
          String(p.name || "").trim().toLowerCase() ===
            String(activeFlat?.propertyName || myBills[0]?.propertyName || "").trim().toLowerCase()
      ) ||
      null;

    state.property = prop;
    state.flat = activeFlat
      ? { ...activeFlat, propertyName: prop?.name || activeFlat.propertyName || myBills[0]?.propertyName || "" }
      : null;
    state.bills = myBills;

    const allUtrs = Array.isArray(utrRes.data) ? utrRes.data : [];
    state.allUtrNumbers = allUtrs.map((u) => String(u.utrNumber || "").trim()).filter(Boolean);
    state.myUtrs = allUtrs.filter((u) => matchUid(u.uniqueId, uid));

    state.contactInfo = resolveBackendContactSetting(
      contactRes,
      prop?.id || propId || ""
    );

    if (state.selectedReceiptId) {
      state.selectedReceipt =
        myBills.find((b) => String(b.id) === String(state.selectedReceiptId)) ||
        state.selectedReceipt;
    }
    saveStoredWorkspaceCache();
    if (options?.notify) {
      showToast("Account details refreshed.", "success", { title: "Updated" });
    }
  } catch (err) {
    console.error("Workspace sync error:", err);
    if (options?.notify) {
      showToast("Could not refresh right now. Please try again.", "error", { title: "Refresh Failed" });
    }
  } finally {
    state.loadingWorkspace = false;
    state.hasSyncedWorkspace = true;
    syncHandlers.onRender();
  }
}

/* ======================================================================
 * REAL-TIME FIREBASE SESSION LISTENERS
 * ==================================================================== */
export function startSessionListeners(session) {
  clearSessionUnsubs();
  const uid = session.uniqueId;

  // 1. REAL-TIME STATUS ('active'/'blocked'), SESSION ID & ACCOUNT REVOCATION WATCHER
  let kicked = false;
  const triggerKick = (reason) => {
    if (kicked) return;
    kicked = true;
    forceLogout(reason);
  };

  const userRef = doc(db, session.collection, session.docId);
  unsubs.push(
    onSnapshot(
      userRef,
      (snap) => {
        if (!snap.exists() && snap.metadata?.fromCache) return;
        const verdict = evaluateUserDocSnapshot({
          exists: snap.exists(),
          data: snap.exists() ? snap.data() : null,
          localSession: state.session || session,
        });
        if (!verdict.valid) {
          triggerKick(verdict.reason || ACCESS_DENIED_MSG);
          return;
        }
        const d = snap.data() || {};
        if (d.username !== undefined || d.userName !== undefined) {
          updateDoc(userRef, {
            username: deleteField(),
            userName: deleteField(),
          }).catch(() => {});
        }
        if (state.session) {
          const liveName = String(d.name || state.session.name || "").trim();
          const liveEmail = String(d.email || state.session.email || "").trim();
          const livePhone = String(d.phone || d.mobile || state.session.phone || state.session.mobile || "").trim();
          const liveStatus = normalizeAccountStatus(d);
          if (
            liveName !== state.session.name ||
            state.session.username !== undefined ||
            state.session.userName !== undefined ||
            liveEmail !== (state.session.email || "") ||
            livePhone !== (state.session.phone || state.session.mobile || "") ||
            liveStatus !== state.session.status
          ) {
            state.session = saveStoredSession(
              {
                ...state.session,
                name: liveName || state.session.name,
                email: liveEmail,
                phone: livePhone,
                mobile: livePhone,
                status: liveStatus,
              },
              isSessionRemembered(state.session)
            );
            syncHandlers.onRender();
          }
        }
      },
      (err) => {
        if (err && err.code === "permission-denied") {
          triggerKick("Your account access was revoked or deleted. You have been signed out.");
        }
      }
    )
  );

  // 1b. REAL-TIME DEDICATED SESSION DOCUMENT WATCHER (renter_sessions/{uniqueId})
  const sessionDocRef = doc(db, COLLECTIONS.SESSIONS, uid);
  unsubs.push(
    onSnapshot(
      sessionDocRef,
      (snap) => {
        const verdict = evaluateSessionDocSnapshot({
          exists: snap.exists(),
          data: snap.exists() ? snap.data() : null,
          localSession: state.session || session,
        });
        if (!verdict.valid) {
          triggerKick(verdict.reason || SESSION_REVOCATION_MESSAGES.SESSION_REPLACED);
        }
      },
      () => {}
    )
  );

  // 2. LIVE METER PHOTO VERIFICATION
  const mk = state.monthKey;
  let lastMediaGlobalDigest = computeRenderDigest(state.mediaGlobal);
  let lastMediaRenterDigest = computeRenderDigest(state.mediaRenter);
  let lastRenterDocsDigest = computeRenderDigest(state.renterDocs);
  let lastTicketsDigest = computeRenderDigest(state.tickets);
  let lastNotificationsDigest = computeRenderDigest(state.notifications);

  unsubs.push(
    onSnapshot(doc(db, COLLECTIONS.MEDIA_GLOBAL, mk), (snap) => {
      const nextVal = snap.exists() ? snap.data() : null;
      const diff = hasStateSliceChanged(lastMediaGlobalDigest, nextVal);
      state.mediaGlobal = nextVal;
      if (diff.changed) {
        lastMediaGlobalDigest = diff.digest;
        syncHandlers.onRender();
      }
    })
  );
  unsubs.push(
    onSnapshot(doc(db, COLLECTIONS.MEDIA_RENTERS, `${sanitizeMediaUid(uid)}__${mk}`), (snap) => {
      const nextVal = snap.exists() ? snap.data() : null;
      const diff = hasStateSliceChanged(lastMediaRenterDigest, nextVal);
      state.mediaRenter = nextVal;
      if (diff.changed) {
        lastMediaRenterDigest = diff.digest;
        syncHandlers.onRender();
      }
    })
  );

  // 3. KYC RENTER DOCUMENTS (FILTERED BY UNIQUE ID)
  unsubs.push(
    onSnapshot(
      query(collection(db, COLLECTIONS.RENTER_DOCUMENTS), where("uniqueId", "==", uid)),
      (snap) => {
        const nextVal = snap.empty ? null : snap.docs[0].data();
        const diff = hasStateSliceChanged(lastRenterDocsDigest, nextVal);
        state.renterDocs = nextVal;
        if (diff.changed) {
          lastRenterDocsDigest = diff.digest;
          syncHandlers.onRender();
        }
      },
      () => {}
    )
  );

  // 4. MAINTENANCE TICKETS (100% LIVE FIREBASE SYNC, FILTERED BY UNIQUE ID)
  unsubs.push(
    onSnapshot(
      query(collection(db, COLLECTIONS.MAINTENANCE), where("uniqueId", "==", uid)),
      (snap) => {
        const list = [];
        snap.forEach((d) => {
          const v = d.data() || {};
          if (matchUid(v.uniqueId || v.renterId, uid)) {
            list.push({ id: d.id, ...v });
          }
        });
        const nextTickets = list.sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0));
        const diff = hasStateSliceChanged(lastTicketsDigest, nextTickets);
        state.tickets = nextTickets;
        if (diff.changed) {
          lastTicketsDigest = diff.digest;
          syncHandlers.onRender();
        }
      }
    )
  );

  // 5. NOTIFICATIONS (FILTERED TO ALL / RENTERS / MY PROPERTY / MY FLAT / MY UNIQUE ID)
  unsubs.push(
    onSnapshot(collection(db, COLLECTIONS.NOTIFICATIONS), (snap) => {
      const list = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
      const nextNotifs = list
        .filter((n) => {
          if (n.active === false) return false;
          const sc = String(n.targetScope || "all").trim().toLowerCase();
          const lb = String(n.targetLabel || "").trim().toLowerCase();
          if (
            ["all", "renters", "renter", "all_renters", "site3"].includes(sc) ||
            lb.includes("all active users") ||
            lb.includes("renters only")
          ) {
            return true;
          }
          const pid = String(state.property?.id || state.flat?.propertyId || session.propertyId || "").toLowerCase();
          const fid = String(state.flat?.id || session.flatId || "").toLowerCase();
          if (sc.startsWith("prop:") && pid) return sc.slice(5).trim() === pid;
          if (sc.startsWith("flat:") && fid) return sc.slice(5).trim() === fid;
          if (sc.startsWith("renter:")) return matchUid(sc.slice(7), uid);
          if (sc.startsWith("uid:")) return matchUid(sc.slice(4), uid);
          return matchUid(sc, uid);
        })
        .sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0));
      const diff = hasStateSliceChanged(lastNotificationsDigest, nextNotifs);
      state.notifications = nextNotifs;
      if (diff.changed) {
        lastNotificationsDigest = diff.digest;
        syncHandlers.onRender();
      }
    })
  );

  // 7. PRIVATE CHAT ROOM & MESSAGES (SITE 2 ADMIN <-> SITE 3 RENTER STRICT ISOLATION)
  const roomId = buildChatRoomId(uid);
  let clearedAt = 0;
  let rawRoomMsgs = [];
  let rawChatsSubMsgs = [];
  let rawChatsDocArr = [];
  let rawChatsDocTop = null;
  let lastChatViewDigest = computeRenderDigest({
    unread: Number(state.chatRoom?.unreadCountByRole?.renter || 0),
    messages: state.chatMessages,
  });

  const syncMsgs = () => {
    state.chatMessages = mergeAndIsolateChatMessages({
      roomMessages: rawRoomMsgs,
      chatsSubMessages: rawChatsSubMsgs,
      chatsDocArrayMessages: rawChatsDocArr,
      chatsDocTopMessage: rawChatsDocTop,
      renterUid: uid,
      clearedAtMs: clearedAt,
    });
    if (state.chatOpen) markChatRead();
    const diff = hasStateSliceChanged(lastChatViewDigest, {
      unread: Number(state.chatRoom?.unreadCountByRole?.renter || 0),
      messages: state.chatMessages,
    });
    if (diff.changed) {
      lastChatViewDigest = diff.digest;
      syncHandlers.onRender();
    }
  };

  unsubs.push(
    onSnapshot(
      doc(db, COLLECTIONS.CHAT_ROOMS, roomId),
      (snap) => {
        const data = snap.exists() ? snap.data() : null;
        const scopedUid = data?.isolatedToRenterId || data?.renterUniqueId || data?.renterId || "";
        if (data && scopedUid && !matchUid(scopedUid, uid)) {
          state.chatRoom = null;
          return;
        }
        state.chatRoom = data;
        clearedAt = Number(state.chatRoom?.clearedAtMs || 0);
        syncMsgs();
      },
      () => {}
    )
  );
  unsubs.push(
    onSnapshot(
      collection(db, COLLECTIONS.CHAT_ROOMS, roomId, "messages"),
      (snap) => {
        rawRoomMsgs = [];
        snap.forEach((d) => rawRoomMsgs.push({ id: d.id, ...d.data() }));
        syncMsgs();
      },
      () => {}
    )
  );
  // Exact Firebase path chats/{renterId} (document & messages subcollection) using field imageUrl
  unsubs.push(
    onSnapshot(
      doc(db, "chats", uid),
      (snap) => {
        rawChatsDocArr = [];
        rawChatsDocTop = null;
        if (snap.exists()) {
          const d = snap.data() || {};
          const docOwnerUid = d.isolatedToRenterId || d.renterId || d.uniqueId || "";
          if (docOwnerUid && !matchUid(docOwnerUid, uid)) {
            syncMsgs();
            return;
          }
          if (Number(d.clearedAtMs || 0) > clearedAt) {
            clearedAt = Number(d.clearedAtMs || 0);
          }
          if (Array.isArray(d.messages)) {
            d.messages.forEach((item, idx) => {
              if (item && typeof item === "object") {
                rawChatsDocArr.push({
                  id: item.id || `chats_arr_${idx}_${parseMessageTimestamp(item)}`,
                  ...item,
                });
              }
            });
          }
          const topExtracted = extractMessageImageFields(d);
          if (topExtracted.imageUrl) {
            const topTs = Number(d.lastMessageAtMs || d.updatedAtMs || d.createdAtMs || 0);
            const rawCaption = String(d.text ?? d.message ?? "").trim();
            rawChatsDocTop = {
              id: String(d.lastMessageId || `chats_top_${topTs || "img"}`),
              roomId,
              renterId: uid,
              text: rawCaption,
              imageUrl: topExtracted.imageUrl,
              driveFileId: topExtracted.driveFileId,
              senderRole: d.senderRole || d.lastMessageSenderRole || "admin",
              senderName: d.senderName || "Admin",
              createdAtMs: topTs || Date.now(),
            };
          }
        }
        syncMsgs();
      },
      () => {}
    )
  );
  unsubs.push(
    onSnapshot(
      collection(db, "chats", uid, "messages"),
      (snap) => {
        rawChatsSubMsgs = [];
        snap.forEach((d) => rawChatsSubMsgs.push({ id: d.id, ...d.data() }));
        syncMsgs();
      },
      () => {}
    )
  );

  refreshAppsScriptData();
}

export function resolveMediaSlots() {
  const g = state.mediaGlobal;
  const r = state.mediaRenter;
  const reqActive =
    r?.personalOverride === "closed"
      ? false
      : r?.personalOverride === "active" || r?.requestStatus === "active" || Boolean(g?.active);

  const defs = [
    { key: "electricity", title: "Photo 1: Electricity Meter", sub: "Capture current kWh reading clearly" },
    { key: "water", title: "Photo 2: Water Meter / Bill", sub: "Capture water meter dial or slip" },
    { key: "png", title: "Photo 3: PNG Gas Meter", sub: "Capture PNG gas reading in good light" },
  ];

  return defs
    .map((d) => {
      const raw = r?.slots?.[d.key] || {};
      const st = String(raw.status || "empty").toLowerCase();
      if (["na", "n/a", "not_applicable"].includes(st) || raw.notApplicable === true) return null;
      const uploaded = st === "uploaded" && Boolean(raw.imageUrl || raw.fileId);
      const recapture = st === "recapture_requested" || st === "rejected";
      const canUpload = !uploaded && (recapture || reqActive);
      return {
        ...d,
        uploaded,
        recapture,
        canUpload,
        waiting: !uploaded && !canUpload,
        imageUrl: normalizeDriveUrl(raw.imageUrl || (raw.fileId ? `https://lh3.googleusercontent.com/d/${raw.fileId}` : "")),
        uploadedAt: String(raw.uploadedAt || ""),
        reason: String(raw.rejectionReason || ""),
      };
    })
    .filter(Boolean);
}