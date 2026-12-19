import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDialHref,
  formatWhatsAppUrl,
  getOfficeInitials,
  hasUploadedContactFields,
  resolveBackendContactSetting,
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

test("prefers explicit whatsapp field over secondaryPhone and leaves WhatsApp empty when not uploaded", () => {
  const explicit = resolveContactModalData({
    name: "Green View Management",
    phone: "9988776655",
    whatsappNo: "+91 90000 11111",
    secondaryPhone: "9111122222",
  });
  assert.equal(explicit.whatsappNo, "+91 90000 11111");
  assert.equal(explicit.whatsappHref, "https://wa.me/919000011111");
  assert.equal(explicit.whatsappIsFallback, false);

  const phoneOnly = resolveContactModalData({
    name: "Green View Management",
    phone: "9988776655",
  });
  assert.equal(phoneOnly.primaryPhone, "9988776655");
  assert.equal(phoneOnly.whatsappNo, "");
  assert.equal(phoneOnly.whatsappHref, "");
  assert.equal(phoneOnly.whatsappIsFallback, false);
});

test("does not fabricate contact details from property fields when contact settings are not uploaded", () => {
  const withPropertyOnly = resolveContactModalData(null, {
    name: "Maple Heights",
    upiDisplayName: "Maple Heights Office",
    ownerPhone: "9876500001",
    address: "42 MG Road, Bengaluru",
  });
  assert.equal(withPropertyOnly.hasAnyData, false);
  assert.equal(withPropertyOnly.officeName, "");
  assert.equal(withPropertyOnly.scopeLabel, "");
  assert.equal(withPropertyOnly.primaryPhone, "");
  assert.equal(withPropertyOnly.whatsappNo, "");
  assert.equal(withPropertyOnly.officeAddress, "");
  assert.equal(withPropertyOnly.supportEmail, "");

  const empty = resolveContactModalData({}, null);
  assert.equal(empty.hasAnyData, false);
});

test("resolveBackendContactSetting ignores blank rows and matches property or global uploaded records", () => {
  assert.equal(hasUploadedContactFields({ scopeKey: "all", scopeLabel: "Maple", name: "", phone: "" }), false);
  assert.equal(
    resolveBackendContactSetting({ data: [{ scopeKey: "all", scopeLabel: "Maple", name: "", phone: "", address: "" }] }, "P1"),
    null
  );
  assert.equal(resolveBackendContactSetting({ data: [] }, "P1"), null);

  const matched = resolveBackendContactSetting(
    {
      data: [
        { scopeKey: "all", name: "Global Office", phone: "9000000001" },
        { scopeKey: "prop:P1", officeName: "Block A Desk", primaryPhone: "9876543210", officeAddress: "Tower A" },
      ],
    },
    "P1"
  );
  assert.equal(matched?.officeName, "Block A Desk");
  assert.equal(matched?.primaryPhone, "9876543210");
  assert.equal(matched?.officeAddress, "Tower A");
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
