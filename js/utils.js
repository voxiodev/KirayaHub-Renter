import {
  BLOCKED_STATUS_VALUES,
  BLOCKED_STATUSES,
  TOAST_AUTO_DISMISS_MS,
  TOAST_FADE_OUT_MS,
} from "./config.js";
export { buildUpiUri, buildUpiIntentUri } from "./upi-helpers.js";

/* ======================================================================
 * STRICT UNIQUE ID ISOLATION & FORMATTING HELPERS
 * ==================================================================== */
export const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export function sanitizeUserFacingMessage(raw, fallback = "Something went wrong. Please try again.") {
  const text = String(raw ?? "").trim();
  if (!text) return fallback;
  const cleaned = text
    .replace(/google\s+apps\s+script/gi, "the server")
    .replace(/apps\s+script/gi, "the server")
    .replace(/google\s+drive/gi, "cloud storage")
    .replace(/firebase\s+firestore/gi, "the server")
    .replace(/firestore/gi, "the server")
    .replace(/firebase/gi, "the server")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned || fallback;
}

export function showToast(message, type = "info", options = {}) {
  const cleanMsg = sanitizeUserFacingMessage(message, "");
  if (!cleanMsg) return null;
  const root = document.getElementById("kh-toast-root");
  if (!root) return null;

  const kind = type === "success" || type === "error" ? type : "info";
  const defaultTitle =
    kind === "success" ? "Success" : kind === "error" ? "Notice" : "Notification";
  const title = sanitizeUserFacingMessage(options?.title || defaultTitle, defaultTitle);
  const durationMs = Number(options?.durationMs) > 0 ? Number(options.durationMs) : TOAST_AUTO_DISMISS_MS;

  const iconSvg =
    kind === "success"
      ? `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`
      : kind === "error"
      ? `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`;

  const card = document.createElement("div");
  card.className = "kh-toast-card";
  card.setAttribute("role", kind === "error" ? "alert" : "status");
  card.setAttribute("data-kh-toast", kind);
  card.innerHTML = `
    <span class="kh-toast-icon kh-toast-icon-${kind}" aria-hidden="true">${iconSvg}</span>
    <div class="kh-toast-body">
      <p class="kh-toast-title">${esc(title)}</p>
      <p class="kh-toast-message">${esc(cleanMsg)}</p>
    </div>
    <button type="button" class="kh-toast-close" aria-label="Dismiss notification">
      <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
    </button>
    <span class="kh-toast-timer kh-toast-timer-${kind}" style="animation-duration: ${durationMs}ms;" aria-hidden="true"></span>
  `;

  while (root.children.length >= 4) {
    root.firstElementChild?.remove();
  }
  root.appendChild(card);

  let closed = false;
  let dismissTimer = 0;
  let removeTimer = 0;

  const dismiss = () => {
    if (closed) return;
    closed = true;
    if (dismissTimer) clearTimeout(dismissTimer);
    card.classList.add("kh-toast-leaving");
    removeTimer = window.setTimeout(() => {
      card.remove();
    }, TOAST_FADE_OUT_MS);
  };

  const closeBtn = card.querySelector(".kh-toast-close");
  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      if (removeTimer) clearTimeout(removeTimer);
      dismiss();
    });
  }

  dismissTimer = window.setTimeout(dismiss, durationMs);
  return card;
}

export function normStr(v) {
  return String(v ?? "").trim();
}

export const normUid = (raw) => String(raw ?? "").trim().toUpperCase();

export const matchUid = (a, b) => {
  const x = normUid(a);
  const y = normUid(b);
  return Boolean(x && y && x === y);
};

export const isRenterRole = (role) =>
  String(role || "").trim().toLowerCase() === "renter";

export function isRenterRoleValue(role) {
  return normStr(role).toLowerCase() === "renter";
}

export const isBlockedUser = (u) => {
  if (!u) return true;
  if (u.isBlocked === true || u.blocked === true) return true;
  const st = String(u.status || "Active").trim().toLowerCase();
  return ["blocked", "inactive", "suspended", "deleted", "disabled"].includes(st);
};

export function normalizeAccountStatus(record) {
  if (!record || typeof record !== "object") return "blocked";
  if (record.isBlocked === true || record.blocked === true) return "blocked";
  const st = normStr(record.status || "active").toLowerCase();
  if (BLOCKED_STATUS_VALUES.has(st)) return "blocked";
  return "active";
}

export function isStoredSessionShapeValid(parsed) {
  if (!parsed || typeof parsed !== "object") return false;
  if (!normUid(parsed.uniqueId) || !normStr(parsed.docId) || !normStr(parsed.collection)) return false;
  if (!isRenterRoleValue(parsed.role)) return false;
  if (normalizeAccountStatus(parsed) === "blocked") return false;
  return true;
}

export function isActiveRenterSession(session) {
  if (!session || typeof session !== "object") return false;
  if (String(session.role || "").trim().toLowerCase() !== "renter") return false;
  if (!normUid(session.uniqueId) || !String(session.docId || "").trim() || !String(session.collection || "").trim()) {
    return false;
  }
  if (session.isBlocked === true || session.blocked === true) return false;
  const st = String(session.status || "Active").trim().toLowerCase();
  if (BLOCKED_STATUSES.has(st)) return false;
  return true;
}

export function assertActiveRenterSession(session) {
  if (!isActiveRenterSession(session)) {
    throw new Error("Access Denied: Only active Renters can transmit messages in this private chat.");
  }
  return session;
}

export const sanitizeChatKey = (raw) =>
  String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "unknown";

export const buildChatRoomId = (uid) => `renter_${sanitizeChatKey(uid)}`;

export const sanitizeMediaUid = (uid) =>
  String(uid || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .toUpperCase();

export const formatINR = (val) => {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "₹0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n);
};

export const getCurrentMonthKeyIST = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  return `${y}-${m}`;
};

export const formatMonthLabel = (mk) => {
  const s = String(mk ?? "").trim();
  if (!s) return "";
  const ym = s.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2}(?:[T\s].*)?)?$/);
  if (ym) {
    return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(
      new Date(Number(ym[1]), Number(ym[2]) - 1, 1)
    );
  }
  const my = s.match(/^(\d{1,2})[-/](\d{4})$/);
  if (my && Number(my[1]) >= 1 && Number(my[1]) <= 12) {
    return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(
      new Date(Number(my[2]), Number(my[1]) - 1, 1)
    );
  }
  const parsed = Date.parse(/^[A-Za-z]+[\s-]+\d{4}$/.test(s) ? `01 ${s.replace("-", " ")}` : s);
  if (!Number.isNaN(parsed)) {
    return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(
      new Date(parsed)
    );
  }
  return s;
};

export const formatBillMonthYear = (b) => {
  if (!b) return formatMonthLabel(getCurrentMonthKeyIST());
  const candidates = [
    b.billingMonth,
    b.billingMonthKey,
    b.month,
    b.monthKey,
    b.billingPeriod,
    b.billingDate,
    b.dueDate,
    b.createdAt,
  ];
  for (const c of candidates) {
    const label = formatMonthLabel(c);
    if (label) return label;
  }
  if (b.createdAtMs) {
    const d = new Date(Number(b.createdAtMs));
    if (!Number.isNaN(d.getTime())) {
      return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(d);
    }
  }
  return formatMonthLabel(getCurrentMonthKeyIST());
};

export const formatDateTimeIST = (v) => {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v || "");
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
};

export const formatTimeIST = (v) => {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
};

export const formatDateDividerIST = (v) => {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const target = fmt.format(d);
  if (target === fmt.format(new Date())) return "Today";
  if (target === fmt.format(new Date(Date.now() - 86400000))) return "Yesterday";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
};

export const todayISOIST = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());


export function getInitials(name, fallback = "RN") {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export async function compressAndStampImage(file, watermarkLines = []) {
  const dataUrl = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(new Error("Could not read image file."));
    r.readAsDataURL(file);
  });
  const img = await new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("Invalid image file."));
    im.src = dataUrl;
  });
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  const maxD = 1280;
  if (w > maxD || h > maxD) {
    if (w >= h) {
      h = Math.round((h * maxD) / w);
      w = maxD;
    } else {
      w = Math.round((w * maxD) / h);
      h = maxD;
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  if (watermarkLines.length) {
    const fs = Math.max(14, Math.round(w * 0.022));
    const lh = Math.round(fs * 1.45);
    const px = Math.round(fs * 0.9);
    const py = Math.round(fs * 0.7);
    const bh = watermarkLines.length * lh + py * 2;
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    ctx.fillRect(0, h - bh, w, bh);
    ctx.fillStyle = "#F8FAFC";
    ctx.font = `600 ${fs}px "JetBrains Mono", monospace`;
    ctx.textBaseline = "top";
    watermarkLines.forEach((line, idx) => ctx.fillText(line, px, h - bh + py + idx * lh));
  }
  const out = canvas.toDataURL("image/jpeg", 0.78);
  return {
    dataUrl: out,
    base64: out.includes(",") ? out.split(",")[1] : out,
    mimeType: "image/jpeg",
  };
}

export function sortBillsReverse(bills) {
  const score = (b) => {
    const m = String(b.billingMonthKey || "").match(/^(\d{4})-(\d{1,2})$/);
    if (m) return Number(m[1]) * 100 + Number(m[2]);
    const p = Date.parse("01 " + (b.billingMonth || ""));
    if (!Number.isNaN(p)) {
      const dt = new Date(p);
      return dt.getFullYear() * 100 + (dt.getMonth() + 1);
    }
    return 0;
  };
  return [...bills].sort(
    (a, b) => score(b) - score(a) || Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0)
  );
}