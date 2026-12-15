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

export function resolveContactModalData(contactInfo, property) {
  const c = contactInfo && typeof contactInfo === "object" ? contactInfo : null;
  const p = property && typeof property === "object" ? property : null;

  const officeName = cleanStr(
    c?.officeName ||
      c?.contactName ||
      c?.name ||
      p?.upiDisplayName ||
      p?.name ||
      ""
  );

  const primaryPhone = cleanStr(
    c?.primaryPhone || c?.phone || p?.ownerPhone || ""
  );

  const supportEmail = cleanStr(c?.supportEmail || c?.email || "");

  const explicitWhatsApp = cleanStr(
    c?.whatsapp ||
      c?.whatsappNo ||
      c?.whatsappNumber ||
      c?.whatsApp ||
      c?.secondaryPhone ||
      ""
  );
  const whatsappNo = explicitWhatsApp || primaryPhone;
  const whatsappIsFallback = Boolean(!explicitWhatsApp && primaryPhone);

  const officeAddress = cleanStr(
    c?.officeAddress || c?.propertyAddress || c?.address || p?.address || ""
  );

  const rawScope = cleanStr(c?.scopeLabel || p?.name || "");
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
    officeInitials: getOfficeInitials(officeName || p?.name || "KH"),
    scopeLabel,
    primaryPhone,
    primaryPhoneHref: formatDialHref(primaryPhone),
    supportEmail,
    supportEmailHref: supportEmail ? `mailto:${supportEmail}` : "",
    whatsappNo,
    whatsappHref: formatWhatsAppUrl(whatsappNo),
    whatsappIsFallback,
    officeAddress,
  };
}
