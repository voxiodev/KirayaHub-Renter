import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDialHref,
  formatWhatsAppUrl,
  getOfficeInitials,
  resolveContactModalData,
} from "./contact-helpers.js";

test("resolves all 5 contact fields from Apps Script contact record including secondaryPhone as WhatsApp No.", () => {
  const res = resolveContactModalData(
    {
      name: "Sunrise Residency Office",
      phone: "+91 98765 43210",
      email: "support@sunriseresidency.in",
      secondaryPhone: "9811122233",
      address: "Plot 14, Sector 18, Noida, UP 201301",
      scopeLabel: "Sunrise Residency",
    },
    null
  );

  assert.equal(res.hasAnyData, true);
  assert.equal(res.officeName, "Sunrise Residency Office");
  assert.equal(res.officeInitials, "SR");
  assert.equal(res.scopeLabel, "Sunrise Residency");
  assert.equal(res.primaryPhone, "+91 98765 43210");
  assert.equal(res.primaryPhoneHref, "tel:+919876543210");
  assert.equal(res.supportEmail, "support@sunriseresidency.in");
  assert.equal(res.supportEmailHref, "mailto:support@sunriseresidency.in");
  assert.equal(res.whatsappNo, "9811122233");
  assert.equal(res.whatsappHref, "https://wa.me/919811122233");
  assert.equal(res.whatsappIsFallback, false);
  assert.equal(res.officeAddress, "Plot 14, Sector 18, Noida, UP 201301");
});

test("prefers explicit whatsapp field over secondaryPhone and falls back to primary phone when both are blank", () => {
  const explicit = resolveContactModalData({
    name: "Green View Management",
    phone: "9988776655",
    whatsappNo: "+91 90000 11111",
    secondaryPhone: "9111122222",
  });
  assert.equal(explicit.whatsappNo, "+91 90000 11111");
  assert.equal(explicit.whatsappHref, "https://wa.me/919000011111");
  assert.equal(explicit.whatsappIsFallback, false);

  const fallback = resolveContactModalData({
    name: "Green View Management",
    phone: "9988776655",
  });
  assert.equal(fallback.whatsappNo, "9988776655");
  assert.equal(fallback.whatsappHref, "https://wa.me/919988776655");
  assert.equal(fallback.whatsappIsFallback, true);
});

test("falls back cleanly to property fields and reports hasAnyData=false when unpublished", () => {
  const fromProp = resolveContactModalData(null, {
    name: "Maple Heights",
    upiDisplayName: "Maple Heights Office",
    ownerPhone: "9876500001",
    address: "42 MG Road, Bengaluru",
  });
  assert.equal(fromProp.hasAnyData, true);
  assert.equal(fromProp.officeName, "Maple Heights Office");
  assert.equal(fromProp.primaryPhone, "9876500001");
  assert.equal(fromProp.officeAddress, "42 MG Road, Bengaluru");
  assert.equal(fromProp.supportEmail, "");
  assert.equal(fromProp.supportEmailHref, "");

  const empty = resolveContactModalData(null, null);
  assert.equal(empty.hasAnyData, false);
  assert.equal(empty.officeName, "");
  assert.equal(empty.primaryPhoneHref, "");
  assert.equal(empty.whatsappHref, "");
});

test("format helpers normalize Indian 10-digit numbers, international numbers, and initials safely", () => {
  assert.equal(formatDialHref(" +91 (987) 654-3210 "), "tel:+919876543210");
  assert.equal(formatDialHref(""), "");
  assert.equal(formatWhatsAppUrl("9876543210"), "https://wa.me/919876543210");
  assert.equal(formatWhatsAppUrl("+91 98765 43210"), "https://wa.me/919876543210");
  assert.equal(formatWhatsAppUrl(""), "");
  assert.equal(getOfficeInitials("KirayaHub"), "KI");
  assert.equal(getOfficeInitials(""), "KH");
});
