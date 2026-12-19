function cleanStr(value) {
  return String(value ?? "").trim();
}

export function formatDialHref(rawPhone) {
  const cleaned = cleanStr(rawPhone).replace(/[^\d+]/g, "");
  if (!cleaned) return "";
  return `tel:${cleaned}`;
}

export function formatWhatsAppUrl(rawPhone) {
  const digits = cleanStr(rawPhone).replace(/\D/g, "");
  if (!digits) return "";
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}`;
}

export function getOfficeInitials(name) {
  const parts = cleanStr(name)
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "KH";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function hasUploadedContactFields(record) {
  if (!record || typeof record !== "object") return false;
  return [
    record.officeName,
    record.contactName,
    record.name,
    record.primaryPhone,
    record.phone,
    record.supportEmail,
    record.email,
    record.whatsapp,
    record.whatsappNo,
    record.whatsappNumber,
    record.whatsApp,
    record.secondaryPhone,
    record.officeAddress,
    record.propertyAddress,
    record.address,
  ].some((v) => cleanStr(v) !== "");
}

export function resolveBackendContactSetting(contactRes, propertyId = "") {
  const rawData =
    contactRes && typeof contactRes === "object" && "data" in contactRes
      ? contactRes.data
      : contactRes;

  let list = [];
  if (Array.isArray(rawData)) {
    list = rawData;
  } else if (rawData && typeof rawData === "object") {
    if (Array.isArray(rawData.contacts)) list = rawData.contacts;
    else if (Array.isArray(rawData.settings)) list = rawData.settings;
    else if (Array.isArray(rawData.items)) list = rawData.items;
    else if (hasUploadedContactFields(rawData)) list = [rawData];
  }

  const nonEmptyContacts = list.filter((c) => hasUploadedContactFields(c));
  if (!nonEmptyContacts.length) return null;

  const pid = cleanStr(propertyId);
  const propScope = pid ? `prop:${pid}`.toLowerCase() : "";
  const matched =
    (propScope &&
      nonEmptyContacts.find(
        (c) => cleanStr(c.scopeKey).toLowerCase() === propScope
      )) ||
    nonEmptyContacts.find((c) => cleanStr(c.scopeKey).toLowerCase() === "all") ||
    nonEmptyContacts[0] ||
    null;

  return matched ? { ...matched } : null;
}

export function resolveContactModalData(contactInfo, _property = null) {
  const c = contactInfo && typeof contactInfo === "object" ? contactInfo : null;

  const officeName = cleanStr(
    c?.officeName || c?.contactName || c?.name || ""
  );

  const primaryPhone = cleanStr(c?.primaryPhone || c?.phone || "");

  const supportEmail = cleanStr(c?.supportEmail || c?.email || "");

  const whatsappNo = cleanStr(
    c?.whatsapp ||
      c?.whatsappNo ||
      c?.whatsappNumber ||
      c?.whatsApp ||
      c?.secondaryPhone ||
      ""
  );

  const officeAddress = cleanStr(
    c?.officeAddress || c?.propertyAddress || c?.address || ""
  );

  const rawScope = cleanStr(c?.scopeLabel || "");
  const scopeLabel =
    rawScope && rawScope.toLowerCase() !== officeName.toLowerCase()
      ? rawScope
      : "";

  const hasAnyData = Boolean(
    officeName || primaryPhone || supportEmail || whatsappNo || officeAddress
  );

  return {
    hasAnyData,
    officeName: officeName || (hasAnyData ? "Property Admin" : ""),
    officeInitials: getOfficeInitials(officeName || "KH"),
    scopeLabel,
    primaryPhone,
    primaryPhoneHref: formatDialHref(primaryPhone),
    supportEmail,
    supportEmailHref: supportEmail ? `mailto:${supportEmail}` : "",
    whatsappNo,
    whatsappHref: formatWhatsAppUrl(whatsappNo),
    whatsappIsFallback: false,
    officeAddress,
  };
}
