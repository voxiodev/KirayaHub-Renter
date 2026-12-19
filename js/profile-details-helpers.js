/* ======================================================================
 * PURE PERSONAL DETAILS & CONDITIONAL EMAIL OTP HELPERS
 * - Only sends & requires an Email OTP when Email ID is changed to a
 *   different address (case-insensitive, trimmed comparison).
 * - Direct save without OTP when only Display Name or Mobile No. changes.
 * ==================================================================== */

import {
  normalizeResetEmail,
  isValidResetEmail,
} from "./forgot-password-helpers.js";

export const MOBILE_PREFIX_91 = "+91 ";

export function extractLocalDigitsAfter91(raw) {
  const s = String(raw ?? "").trim();
  if (!s || /^\+9?1?$/.test(s)) return "";
  let localPart = null;
  const plus91 = s.match(/^\+91[\s-]*(.*)$/);
  if (plus91) {
    localPart = plus91[1];
  } else {
    const partialPlus9 = s.match(/^\+9\s+(.*)$/) || s.match(/^\+9(\d{10})$/);
    if (partialPlus9) {
      localPart = partialPlus9[1];
    } else {
      const bare91Space = s.match(/^91\s+(.*)$/);
      if (bare91Space) {
        localPart = bare91Space[1];
      }
    }
  }
  if (localPart !== null) {
    return localPart.replace(/\D+/g, "").slice(0, 10);
  }
  let digits = s.replace(/\D+/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function enforceMobilePrefix91(raw) {
  return `${MOBILE_PREFIX_91}${extractLocalDigitsAfter91(raw)}`;
}

export function normalizeMobileNumber(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || /^\+91[\s-]*$/.test(trimmed)) return "";
  return trimmed;
}

export function isValidMobileNumber(raw) {
  const cleaned = normalizeMobileNumber(raw);
  if (!cleaned) return true; // Mobile No. is optional unless digits are entered
  if (/^\+91/.test(cleaned)) {
    const localDigits = extractLocalDigitsAfter91(cleaned);
    return localDigits.length === 10;
  }
  const digits = cleaned.replace(/\D+/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

export function hasEmailChanged(currentEmail, nextEmail) {
  const prev = normalizeResetEmail(currentEmail);
  const next = normalizeResetEmail(nextEmail);
  return prev !== next;
}

export function validatePersonalDetailsDraft(draft = {}) {
  const displayName = String(draft.displayName ?? "").trim();
  const mobile = normalizeMobileNumber(draft.mobile);
  const email = normalizeResetEmail(draft.email);

  if (displayName.length < 2) {
    return {
      valid: false,
      error: "Display Name must be at least 2 characters.",
    };
  }
  if (!isValidMobileNumber(mobile)) {
    return {
      valid: false,
      error: "Please enter a valid 10–15 digit Mobile No.",
    };
  }
  if (!isValidResetEmail(email)) {
    return {
      valid: false,
      error: "Please enter a valid Email ID.",
    };
  }

  return {
    valid: true,
    error: "",
    normalized: {
      displayName,
      mobile,
      email,
    },
  };
}

export function decidePersonalDetailsSaveAction({ currentEmail, draft }) {
  const validation = validatePersonalDetailsDraft(draft);
  if (!validation.valid) {
    return {
      valid: false,
      action: "invalid",
      emailChanged: false,
      error: validation.error,
      normalized: null,
    };
  }

  const emailChanged = hasEmailChanged(currentEmail, validation.normalized.email);
  return {
    valid: true,
    action: emailChanged ? "require_email_otp" : "direct_save",
    emailChanged,
    error: "",
    normalized: validation.normalized,
  };
}

export function buildPersonalDetailsFirestorePatch({
  displayName,
  mobile,
  email,
  includeEmail = false,
  nowMs = Date.now(),
}) {
  const patch = {
    name: String(displayName ?? "").trim(),
    phone: normalizeMobileNumber(mobile),
    mobile: normalizeMobileNumber(mobile),
    updatedAtMs: Number(nowMs),
  };
  if (includeEmail) {
    patch.email = normalizeResetEmail(email);
  }
  return patch;
}

export const PROFILE_ACTION_VALUES = Object.freeze([
  "",
  "record-kyc",
  "record-rent",
  "record-flat",
  "name",
  "email",
  "password",
  "theme",
]);

export function isValidProfileAction(val) {
  return typeof val === "string" && PROFILE_ACTION_VALUES.includes(val);
}

export function isReadOnlyProfileAction(val) {
  return val === "record-kyc" || val === "record-rent" || val === "record-flat";
}

function firstNonEmpty(...values) {
  for (const v of values) {
    if (v === undefined || v === null) continue;
    const s = String(v).trim();
    if (s !== "") return s;
  }
  return "";
}

function firstDefinedNumber(...values) {
  for (const v of values) {
    if (v === undefined || v === null || v === "") continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function formatInrPlain(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return "₹ 0";
  return `₹ ${Math.round(n).toLocaleString("en-IN")}`;
}

export function resolveRenterPhotoUrl({
  session = {},
  flat = {},
  renterDocs = {},
} = {}) {
  const s = session || {};
  const f = flat || {};
  const d = renterDocs || {};
  return firstNonEmpty(
    d.renterPhotoUrl,
    d.photoUrl,
    f.renterPhotoUrl,
    f.photoUrl,
    s.renterPhotoUrl,
    s.photoUrl
  );
}

export function buildReadOnlyRecordModel({
  session = {},
  flat = {},
  property = {},
  renterDocs = {},
  contactInfo = {},
  latestBill = null,
} = {}) {
  const s = session || {};
  const f = flat || {};
  const p = property || {};
  const d = renterDocs || {};
  const c = contactInfo || {};
  const b = latestBill || {};

  const propertyName = firstNonEmpty(f.propertyName, p.name, b.propertyName, c.scopeLabel, "Property");
  const flatName = firstNonEmpty(f.flatNumber, f.flatName, f.flatLabel, f.unitName, f.name, b.flatName, s.flatName, "—");
  const renterName = firstNonEmpty(f.renterName, b.renterName, s.name, "Renter");
  const uniqueId = firstNonEmpty(s.uniqueId, f.uniqueId, f.renterId, b.uniqueId, b.renterId, "—");

  const aadhaarNo = firstNonEmpty(
    f.aadhaarNumber,
    f.aadhaarNo,
    f.aadhaar,
    d.aadhaarNumber,
    d.aadhaarNo,
    d.aadhaar,
    s.aadhaar,
    "Not recorded"
  );
  const mobile = firstNonEmpty(
    f.mobileNumber,
    f.phone,
    f.renterPhone,
    f.mobile,
    s.phone,
    s.mobile,
    "N.A"
  );
  const altMobile = firstNonEmpty(
    f.altMobileNumber,
    f.altMobile,
    f.altPhone,
    f.alternatePhone,
    f.alternateMobile,
    "N.A"
  );
  const renterAddress = firstNonEmpty(f.renterAddress, f.permanentAddress, f.address, "N.A");
  const paymentMode = firstNonEmpty(f.rentPaymentMode, f.paymentMode, b.paymentMode, "Rent in Arrears");
  const numericFamilyFromArray =
    Array.isArray(f.familyMembers) && f.familyMembers.length > 0 ? f.familyMembers.length : undefined;
  const familyMembers = firstDefinedNumber(
    f.totalFamilyMembers,
    Array.isArray(f.familyMembers) ? undefined : f.familyMembers,
    numericFamilyFromArray,
    1
  );
  const rawStatus = firstNonEmpty(f.renterStatus, f.status, s.status, "Active");
  const statusLabel = rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1).toLowerCase();
  const joinDate = firstNonEmpty(f.joinDate, f.moveInDate, f.joinedDate, "—");

  const renterPhotoUrl = resolveRenterPhotoUrl({ session: s, flat: f, renterDocs: d });
  const aadhaarFrontUrl = firstNonEmpty(d.aadhaarFrontUrl, f.aadhaarFrontUrl, s.aadhaarFrontUrl);
  const aadhaarBackUrl = firstNonEmpty(d.aadhaarBackUrl, f.aadhaarBackUrl, s.aadhaarBackUrl);

  const uploadedDocsCount =
    (renterPhotoUrl ? 1 : 0) + (aadhaarFrontUrl ? 1 : 0) + (aadhaarBackUrl ? 1 : 0);
  const aadhaarUploadedCount = (aadhaarFrontUrl ? 1 : 0) + (aadhaarBackUrl ? 1 : 0);
  const aadhaarStatusLabel =
    aadhaarUploadedCount === 2
      ? `Uploaded (${uploadedDocsCount}/3 Uploaded)`
      : aadhaarUploadedCount === 1
      ? `Partial (${uploadedDocsCount}/3 Uploaded)`
      : `Not Uploaded (${uploadedDocsCount}/3 Uploaded)`;

  const rentAmount = firstDefinedNumber(f.rentAmount, f.baseRent, b.baseRent, 0);
  const pngNumber = firstNonEmpty(f.pngNumber, f.pngNo, f.pngConsumerNumber, "0");
  const pngMeter = firstNonEmpty(f.pngMeterNumber, f.pngMeter, f.pngMeterNo, "0");
  const pngFixedRate = firstDefinedNumber(f.pngFixedRate, f.pngRate, b.pngFixedRate, 0);
  const waterNumber = firstNonEmpty(f.waterNumber, f.waterNo, f.waterConsumerNumber, "0");
  const waterMeter = firstNonEmpty(f.waterMeterNumber, f.waterMeter, f.waterMeterNo, "0");
  const waterFixedRate = firstDefinedNumber(f.waterFixedRate, f.waterRate, b.waterFixedRate, 0);
  const electricityMeter = firstNonEmpty(
    f.electricityMeterNumber,
    f.electricityMeter,
    f.electricMeterNumber,
    f.electricMeter,
    "0"
  );
  const elecFixedRate = firstDefinedNumber(
    f.electricityFixedRate,
    f.elecFixedRate,
    f.electricityRate,
    b.electricityFixedRate,
    0
  );
  const propertyAddress = firstNonEmpty(p.address, c.address, f.propertyAddress, f.address, "N.A");
  const ownerPhone = firstNonEmpty(p.ownerPhone, c.phone, f.ownerPhone, b.ownerPhone, "N.A");

  const bhk = f.bhk && typeof f.bhk === "object" ? f.bhk : {};
  const rooms = firstDefinedNumber(bhk.rooms, f.rooms, 0);
  const kitchen = firstDefinedNumber(bhk.kitchen, f.kitchen, 0);
  const bathroom = firstDefinedNumber(bhk.bathroom, f.bathroom, 0);
  const hall = firstDefinedNumber(bhk.hall, f.hall, 0);
  const bhkType = rooms > 0 ? `${rooms} BHK` : firstNonEmpty(f.bhkType, f.flatType, "Flat");
  const bhkSummary =
    rooms || kitchen || bathroom || hall
      ? `${bhkType} (${rooms} ${rooms === 1 ? "Room" : "Rooms"}, ${kitchen} Kitchen, ${bathroom} Bathroom, ${hall} Hall)`
      : "Flat specification not recorded";

  const chk = f.checklist && typeof f.checklist === "object" ? f.checklist : {};
  const inv = f.inventory && typeof f.inventory === "object" ? f.inventory : {};
  const flatLocation = firstNonEmpty(
    bhk.flatLocation,
    f.flatLocation,
    f.floor,
    chk.flatLocation,
    chk.floor,
    inv.flatLocation,
    inv.floor,
    "Not specified"
  );
  const ceilingFans = firstDefinedNumber(chk.ceilingFans, inv.ceilingFans, inv.fans, f.ceilingFans, 0);
  const ledBulbs = firstDefinedNumber(
    chk.ledBulbsTubes,
    chk.ledBulbs,
    inv.ledBulbsTubes,
    inv.ledBulbs,
    inv.bulbs,
    f.ledBulbsTubes,
    f.ledBulbs,
    0
  );
  const geyserExhaust = firstDefinedNumber(
    chk.geyserExhaust,
    inv.geyserExhaust,
    inv.geyser,
    f.geyserExhaust,
    0
  );
  const doorKeys = firstDefinedNumber(
    chk.doorKeysHanded,
    chk.doorKeys,
    inv.doorKeysHanded,
    inv.doorKeys,
    inv.keys,
    f.doorKeysHanded,
    f.doorKeys,
    0
  );
  const subMeterSeal = firstNonEmpty(
    chk.subMeterSealStatus,
    chk.subMeterSeal,
    inv.subMeterSealStatus,
    inv.subMeterSeal,
    f.subMeterSealStatus,
    f.subMeterSeal,
    "Not Applicable"
  );
  const wallPaintTaps = firstNonEmpty(
    chk.wallPaintAndTaps,
    chk.wallPaintTaps,
    inv.wallPaintAndTaps,
    inv.wallPaintTaps,
    inv.wallPaint,
    f.wallPaintAndTaps,
    f.wallPaintTaps,
    "Fresh / Good Condition"
  );
  const remarks = firstNonEmpty(chk.remarks, inv.remarks, f.remarks, "");

  return {
    breadcrumbTitle: `${propertyName} – ${flatName} / ${renterName}`,
    uniqueId,
    kyc: {
      renterName,
      aadhaarNo,
      mobile,
      altMobile,
      address: renterAddress,
      paymentMode,
      familyMembers,
      statusLabel,
      isActive: statusLabel.toLowerCase() === "active",
      joinDate,
      renterPhotoUrl,
      aadhaarFrontUrl,
      aadhaarBackUrl,
      uploadedDocsCount,
      aadhaarUploadedCount,
      aadhaarStatusLabel,
    },
    rent: {
      rentAmountFormatted: formatInrPlain(rentAmount),
      flatName,
      pngNumber,
      pngMeter,
      pngFixedRateFormatted: `₹${Math.round(pngFixedRate).toLocaleString("en-IN")}`,
      waterNumber,
      waterMeter,
      waterFixedRateFormatted: `₹${Math.round(waterFixedRate).toLocaleString("en-IN")}`,
      electricityMeter,
      elecFixedRateFormatted: `₹ ${Math.round(elecFixedRate).toLocaleString("en-IN")}`,
      address: propertyAddress,
      ownerPhone,
    },
    flatInfo: {
      bhkSummary,
      flatLocation,
      rooms,
      kitchen,
      bathroom,
      hall,
      ceilingFans,
      ledBulbs,
      geyserExhaust,
      doorKeys,
      subMeterSeal,
      wallPaintTaps,
      remarks,
    },
  };
}

export function resolvePortalHeaderCopy({
  activeTab = "dashboard",
  currentLabel = "Home",
  renterName = "Renter",
  propName = "KirayaHub",
  flatName = "",
} = {}) {
  const cleanTab = String(activeTab || "dashboard").trim().toLowerCase();
  const isHome = cleanTab === "dashboard";
  const cleanName = String(renterName || "Renter").trim() || "Renter";
  const cleanLabel = String(currentLabel || "Home").trim() || "Home";
  const scopeParts = [propName, flatName]
    .map((v) => String(v || "").trim())
    .filter(Boolean);
  const scopeSuffix = scopeParts.join(" · ");

  if (isHome) {
    return {
      isHome: true,
      primaryTitle: `Welcome back, ${cleanName}`,
      primarySuffix: "",
      secondaryLabel: cleanLabel,
    };
  }

  return {
    isHome: false,
    primaryTitle: cleanLabel,
    primarySuffix: "",
    secondaryLabel: "",
  };
}


