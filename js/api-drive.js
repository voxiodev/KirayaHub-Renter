import {
  GOOGLE_APPS_SCRIPT_URL,
  GOOGLE_DRIVE_FOLDER_ID,
  CHAT_DRIVE_CONFIG,
} from "./config.js";
import {
  sanitizeUserFacingMessage,
  sanitizeChatKey,
  assertActiveRenterSession,
} from "./utils.js";

/* ======================================================================
 * GOOGLE DRIVE URL EXTRACTION, VALIDATION & FALLBACKS
 * ==================================================================== */
export function extractGoogleDriveFileId(raw) {
  const url = String(raw || "").trim();
  if (!url) return "";

  const patterns = [
    /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/i,
    /drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]{10,})/i,
    /drive\.usercontent\.google\.com\/(?:u\/\d+\/)?(?:download|uc)\?[^#]*\bid=([a-zA-Z0-9_-]{10,})/i,
    /docs\.google\.com\/(?:uc|file\/d)\/(?:[^?#]*\bid=)?([a-zA-Z0-9_-]{10,})/i,
    /docs\.google\.com\/uc\?[^#]*\bid=([a-zA-Z0-9_-]{10,})/i,
    /lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]{10,})(?:=[^/?#\s]*)?/i,
  ];

  for (const re of patterns) {
    const m = url.match(re);
    if (m?.[1]) return m[1];
  }

  const shortPatterns = [
    /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i,
    /drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i,
    /drive\.usercontent\.google\.com\/[^?#]*\?[^#]*\bid=([a-zA-Z0-9_-]+)/i,
    /docs\.google\.com\/uc\?[^#]*\bid=([a-zA-Z0-9_-]+)/i,
    /lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)(?:=[^/?#\s]*)?/i,
  ];
  for (const re of shortPatterns) {
    const m = url.match(re);
    if (m?.[1]) return m[1];
  }

  return "";
}

export function normalizeDriveDirectUrl(raw, fallbackFileId) {
  const url = String(raw || "").trim();
  const explicitId = String(fallbackFileId || "").trim();
  const extractedId = extractGoogleDriveFileId(url) || explicitId;
  if (extractedId && /^[a-zA-Z0-9_-]+$/.test(extractedId)) {
    return `https://lh3.googleusercontent.com/d/${extractedId}`;
  }
  return url;
}

export const normalizeDriveUrl = (raw) => {
  const url = String(raw || "").trim();
  if (!url) return "";
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;
  return normalizeDriveDirectUrl(url);
};

export function isPrivateOrLoopbackHost(hostname) {
  const h = hostname.toLowerCase();
  if (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "::1" ||
    h === "[::1]" ||
    h === "0.0.0.0" ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  ) {
    return true;
  }
  if (/^10\.\d+\.\d+\.\d+$/.test(h)) return true;
  if (/^192\.168\.\d+\.\d+$/.test(h)) return true;
  if (/^169\.254\.\d+\.\d+$/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(h)) return true;
  return false;
}

export function isSafeAccessibleImageUrl(raw) {
  const url = String(raw || "").trim();
  if (!url) return false;
  if (/^(?:data:|blob:|javascript:|vbscript:|file:)/i.test(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    if (!parsed.hostname || isPrivateOrLoopbackHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function getDriveImageFallbackUrls(rawUrl, fallbackFileId) {
  const url = String(rawUrl || "").trim();
  const explicitId = String(fallbackFileId || "").trim();
  const driveId =
    extractGoogleDriveFileId(url) ||
    (/^[a-zA-Z0-9_-]+$/.test(explicitId) ? explicitId : "");

  const candidates = [];
  if (driveId) {
    candidates.push(
      `https://lh3.googleusercontent.com/d/${driveId}`,
      `https://drive.google.com/thumbnail?id=${driveId}&sz=w1600`,
      `https://drive.google.com/uc?export=view&id=${driveId}`
    );
  }
  if (url) {
    candidates.push(url);
  }

  const deduped = [];
  for (const c of candidates) {
    if (isSafeAccessibleImageUrl(c) && !deduped.includes(c)) {
      deduped.push(c);
    }
  }
  return deduped;
}

export function extractMessageImageFields(raw) {
  if (!raw || typeof raw !== "object") {
    return { imageUrl: "", driveFileId: "", rawUrl: "" };
  }
  const att =
    typeof raw.attachment === "object" && raw.attachment !== null
      ? raw.attachment
      : null;

  const rawCandidates = [
    raw.imageUrl,
    raw.fileUrl,
    raw.photoUrl,
    raw.attachmentUrl,
    raw.mediaUrl,
    raw.directUrl,
    raw.image,
    raw.url,
    att?.imageUrl,
    att?.directUrl,
    att?.fileUrl,
    att?.url,
  ]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean);

  const rawUrl = rawCandidates[0] || "";
  const explicitFileId = String(
    raw.driveFileId || raw.fileId || att?.driveFileId || att?.fileId || ""
  ).trim();

  const driveFileId = extractGoogleDriveFileId(rawUrl) || explicitFileId;
  const normalized = normalizeDriveDirectUrl(rawUrl, driveFileId);
  const imageUrl = normalized && isSafeAccessibleImageUrl(normalized) ? normalized : "";

  return { imageUrl, driveFileId, rawUrl };
}

export function validateChatImageFile(file) {
  if (!file) throw new Error("No image file selected.");
  const mime = String(file.type || "").trim().toLowerCase();
  const name = String(file.name || "").trim().toLowerCase();
  const hasAllowedExt = /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i.test(name);
  if (mime && !CHAT_DRIVE_CONFIG.allowedMimeTypes.has(mime) && !mime.startsWith("image/")) {
    throw new Error("Only image files (JPG, PNG, WebP, GIF) can be uploaded in private chat.");
  }
  if (!mime && !hasAllowedExt) {
    throw new Error("Unsupported file type. Please choose a valid image.");
  }
  const size = Number(file.size || 0);
  if (size > CHAT_DRIVE_CONFIG.maxFileBytes) {
    throw new Error("Image is too large. Maximum allowed size is 15 MB.");
  }
}

export function buildDriveChatUploadRequest(params) {
  const s = assertActiveRenterSession(params.session);
  const b64 = String(params.fileBase64 || "").trim();
  if (!b64) {
    throw new Error("Encoded image payload is empty.");
  }
  const nowMs = Number(params.nowMs || Date.now());
  const safeUid = sanitizeChatKey(s.uniqueId).toUpperCase();
  const folderId = String(params.folderId || CHAT_DRIVE_CONFIG.parentFolderId).trim();

  return {
    action: "upload_drive_file",
    folderId,
    parentFolderId: folderId,
    subfolderName: CHAT_DRIVE_CONFIG.dedicatedSubfolderName,
    dedicatedFolder: CHAT_DRIVE_CONFIG.dedicatedSubfolderName,
    driveFolderPath: `${CHAT_DRIVE_CONFIG.dedicatedSubfolderName}/${safeUid}`,
    fileBase64: b64,
    fileName: `CHAT_${safeUid}_${nowMs}.jpg`,
    mimeType: params.mimeType || "image/jpeg",
    category: CHAT_DRIVE_CONFIG.category,
    label: `${s.uniqueId}_site3_to_site2_chat`,
    renterId: s.uniqueId,
    renterUniqueId: s.uniqueId,
    sourceSite: "site3_renter",
    targetSite: "site2_admin",
    makePublicReadable: true,
  };
}

export function extractDriveDirectUrl(uploadResponse) {
  const res = uploadResponse || {};
  const d = typeof res.data === "object" && res.data !== null ? res.data : res;
  if (res.ok === false) {
    throw new Error(sanitizeUserFacingMessage(res.error, "Photo upload failed. Please try again."));
  }

  const rawUrlCandidates = [
    d.directUrl,
    d.imageUrl,
    d.fileUrl,
    d.webContentLink,
    d.webViewLink,
    d.thumbnailLink,
    d.url,
  ]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean);

  const rawCandidate = rawUrlCandidates[0] || "";
  const explicitFileId = String(d.fileId || d.id || "").trim();
  const fileId = explicitFileId || extractGoogleDriveFileId(rawCandidate);

  const normalized = normalizeDriveDirectUrl(rawCandidate, fileId);
  if (!isSafeAccessibleImageUrl(normalized)) {
    throw new Error(
      "Could not verify the uploaded image link. Please try uploading again."
    );
  }

  return {
    fileId,
    imageUrl: normalized,
    fallbackUrls: getDriveImageFallbackUrls(normalized, fileId),
    driveFolder: String(d.folderName || d.subfolderName || CHAT_DRIVE_CONFIG.dedicatedSubfolderName),
  };
}

/* ======================================================================
 * GOOGLE APPS SCRIPT CLIENT (STRICTLY ISOLATED BY UNIQUE ID)
 * ==================================================================== */
export async function callAppsScript(action, payload = {}) {
  const res = await fetch(GOOGLE_APPS_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    redirect: "follow",
    body: JSON.stringify({ action, ...payload }),
  });
  if (!res.ok) throw new Error(`Server request failed (${res.status}). Please try again.`);
  return JSON.parse(await res.text());
}

export async function sendAppsScriptNoCors(payload) {
  await fetch(GOOGLE_APPS_SCRIPT_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  });
}

export async function uploadImageToDrive({ fileBase64, fileName, mimeType, category, label }) {
  const res = await callAppsScript("upload_drive_file", {
    folderId: GOOGLE_DRIVE_FOLDER_ID,
    fileBase64,
    fileName,
    mimeType,
    category,
    label,
  });
  const d = res.data || res;
  if (res.ok === false || (!d.fileId && !d.directUrl && !d.fileUrl)) {
    throw new Error(sanitizeUserFacingMessage(res.error, "Photo upload failed. Please try again."));
  }
  const fileId = String(d.fileId || "");
  const directUrl =
    String(d.directUrl || "").trim() ||
    (fileId ? `https://lh3.googleusercontent.com/d/${fileId}` : String(d.fileUrl || ""));
  return { fileId, directUrl };
}

/**
 * Site 3 Private Chat dedicated Google Drive uploader.
 * Saves chat images directly into the dedicated Drive folder and returns
 * ONLY the validated accessible HTTPS direct URL to store in Firebase.
 */
export async function uploadChatImageToDrive({ session, fileBase64, mimeType }) {
  const uploadPayload = buildDriveChatUploadRequest({
    session,
    fileBase64,
    mimeType,
    folderId: GOOGLE_DRIVE_FOLDER_ID,
  });
  const { action, ...restPayload } = uploadPayload;
  const res = await callAppsScript(action, restPayload);
  return extractDriveDirectUrl(res);
}