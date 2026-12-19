import test from "node:test";
import assert from "node:assert/strict";
import {
  MOBILE_PREFIX_91,
  enforceMobilePrefix91,
  normalizeMobileNumber,
  isValidMobileNumber,
  hasEmailChanged,
  validatePersonalDetailsDraft,
  decidePersonalDetailsSaveAction,
  buildPersonalDetailsFirestorePatch,
  isValidProfileAction,
  isReadOnlyProfileAction,
  resolveRenterPhotoUrl,
  buildReadOnlyRecordModel,
} from "./profile-details-helpers.js";

test("hasEmailChanged compares emails case-insensitively and trimmed", () => {
  assert.equal(hasEmailChanged("User@Gmail.com", " user@gmail.com "), false);
  assert.equal(hasEmailChanged("user@gmail.com", "newuser@gmail.com"), true);
  assert.equal(hasEmailChanged("", "user@gmail.com"), true);
});

test("decidePersonalDetailsSaveAction skips OTP when Email ID is unchanged and Display Name or Mobile No. is edited", () => {
  const res = decidePersonalDetailsSaveAction({
    currentEmail: "renter@gmail.com",
    draft: {
      displayName: "Rahul Sharma",
      mobile: "+91 98765 43210",
      email: "RENTER@gmail.com ",
    },
  });
  assert.equal(res.valid, true);
  assert.equal(res.emailChanged, false);
  assert.equal(res.action, "direct_save");
  assert.deepEqual(res.normalized, {
    displayName: "Rahul Sharma",
    mobile: "+91 98765 43210",
    email: "renter@gmail.com",
  });
});

test("decidePersonalDetailsSaveAction requires OTP only when Email ID changes to a different address", () => {
  const res = decidePersonalDetailsSaveAction({
    currentEmail: "renter@gmail.com",
    draft: {
      displayName: "Rahul Sharma",
      mobile: "9876543210",
      email: "rahul.new@gmail.com",
    },
  });
  assert.equal(res.valid, true);
  assert.equal(res.emailChanged, true);
  assert.equal(res.action, "require_email_otp");
  assert.equal(res.normalized?.email, "rahul.new@gmail.com");
});

test("validatePersonalDetailsDraft rejects invalid name, mobile, or email and allows empty mobile", () => {
  assert.equal(
    validatePersonalDetailsDraft({ displayName: "A", mobile: "", email: "a@b.com" }).valid,
    false
  );
  assert.equal(
    validatePersonalDetailsDraft({ displayName: "Rahul", mobile: "123", email: "a@b.com" }).valid,
    false
  );
  assert.equal(
    validatePersonalDetailsDraft({ displayName: "Rahul", mobile: "", email: "bad-email" }).valid,
    false
  );
  assert.equal(
    validatePersonalDetailsDraft({ displayName: "Rahul", mobile: "", email: "rahul@gmail.com" }).valid,
    true
  );
  assert.equal(normalizeMobileNumber("  9876543210 "), "9876543210");
  assert.equal(normalizeMobileNumber("+91 "), "");
  assert.equal(isValidMobileNumber("9876543210"), true);
  assert.equal(isValidMobileNumber("+91 9876543210"), true);
  assert.equal(isValidMobileNumber("+91 12345678"), false);
  assert.equal(enforceMobilePrefix91(""), MOBILE_PREFIX_91);
  assert.equal(enforceMobilePrefix91("+9"), "+91 ");
  assert.equal(enforceMobilePrefix91("9876543210"), "+91 9876543210");
  assert.equal(enforceMobilePrefix91("91 9876543210"), "+91 9876543210");
  assert.equal(enforceMobilePrefix91("+99876543210"), "+91 9876543210");
  assert.equal(enforceMobilePrefix91("+91 9876543210999"), "+91 9876543210");
  assert.equal(
    validatePersonalDetailsDraft({ displayName: "Rahul", mobile: "+91 ", email: "rahul@gmail.com" }).valid,
    true
  );
  assert.equal(
    validatePersonalDetailsDraft({ displayName: "Rahul", mobile: "+91 98765", email: "rahul@gmail.com" }).valid,
    false
  );
});

test("buildPersonalDetailsFirestorePatch includes email only when includeEmail is true", () => {
  const directPatch = buildPersonalDetailsFirestorePatch({
    displayName: "Rahul Sharma",
    mobile: "9876543210",
    email: "renter@gmail.com",
    includeEmail: false,
    nowMs: 123456,
  });
  assert.deepEqual(directPatch, {
    name: "Rahul Sharma",
    phone: "9876543210",
    mobile: "9876543210",
    updatedAtMs: 123456,
  });

  const emailPatch = buildPersonalDetailsFirestorePatch({
    displayName: "Rahul Sharma",
    mobile: "9876543210",
    email: "New@Gmail.com",
    includeEmail: true,
    nowMs: 123456,
  });
  assert.deepEqual(emailPatch, {
    name: "Rahul Sharma",
    phone: "9876543210",
    mobile: "9876543210",
    email: "new@gmail.com",
    updatedAtMs: 123456,
  });
});

test("isValidProfileAction and isReadOnlyProfileAction allow inline record views", () => {
  assert.equal(isValidProfileAction("record-kyc"), true);
  assert.equal(isValidProfileAction("record-rent"), true);
  assert.equal(isValidProfileAction("record-flat"), true);
  assert.equal(isValidProfileAction("theme"), true);
  assert.equal(isValidProfileAction("unknown-action"), false);
  assert.equal(isReadOnlyProfileAction("record-kyc"), true);
  assert.equal(isReadOnlyProfileAction("record-rent"), true);
  assert.equal(isReadOnlyProfileAction("record-flat"), true);
  assert.equal(isReadOnlyProfileAction("password"), false);
});

test("buildReadOnlyRecordModel formats complete renter, rent, and flat inventory records", () => {
  const model = buildReadOnlyRecordModel({
    session: { uniqueId: "115", name: "Rimpu Shekh", phone: "+91 6203803166", status: "active" },
    property: { name: "Patna", address: "West Ramkrishna Nagar", ownerPhone: "+91 7004211085" },
    flat: {
      flatNumber: "G-01-BHK",
      renterName: "Rimpu Shekh",
      aadhaarNumber: "9532-9804-7399",
      rentPaymentMode: "Rent in Arrears",
      totalFamilyMembers: 2,
      joinDate: "08/25/2024",
      rentAmount: 3100,
      electricityFixedRate: 8,
      waterFixedRate: 0,
      pngFixedRate: 0,
      flatLocation: "Ground Floor",
      bhk: { rooms: 1, kitchen: 1, bathroom: 1, hall: 1 },
      inventory: {
        ceilingFans: 2,
        ledBulbs: 4,
        geyserExhaust: 1,
        doorKeys: 2,
        subMeterSeal: "Sealed #402",
        wallPaintTaps: "Fresh / Good Condition",
      },
    },
    renterDocs: { renterPhotoUrl: "https://example.com/photo.jpg" },
  });

  assert.equal(model.breadcrumbTitle, "Patna – G-01-BHK / Rimpu Shekh");
  assert.equal(model.uniqueId, "115");
  assert.equal(model.kyc.aadhaarStatusLabel, "Not Uploaded (1/3 Uploaded)");
  assert.equal(model.kyc.isActive, true);
  assert.equal(model.rent.rentAmountFormatted, "₹ 3,100");
  assert.equal(model.rent.elecFixedRateFormatted, "₹ 8");
  assert.equal(model.rent.ownerPhone, "+91 7004211085");
  assert.equal(model.flatInfo.bhkSummary, "1 BHK (1 Room, 1 Kitchen, 1 Bathroom, 1 Hall)");
  assert.equal(model.flatInfo.ceilingFans, 2);
  assert.equal(model.flatInfo.subMeterSeal, "Sealed #402");
});

test("buildReadOnlyRecordModel handles sparse/missing fields cleanly", () => {
  const model = buildReadOnlyRecordModel({ session: { uniqueId: "999" } });
  assert.equal(model.uniqueId, "999");
  assert.equal(model.kyc.aadhaarNo, "Not recorded");
  assert.equal(model.kyc.aadhaarStatusLabel, "Not Uploaded (0/3 Uploaded)");
  assert.equal(model.rent.rentAmountFormatted, "₹ 0");
  assert.equal(model.flatInfo.bhkSummary, "Flat specification not recorded");
  assert.equal(model.flatInfo.wallPaintTaps, "Fresh / Good Condition");
});

test("resolveRenterPhotoUrl prioritizes renterDocs over flat and session and falls back cleanly", () => {
  assert.equal(
    resolveRenterPhotoUrl({
      renterDocs: { renterPhotoUrl: "https://drive.google.com/file/d/docsPhoto1234/view" },
      flat: { renterPhotoUrl: "https://example.com/flat.jpg" },
      session: { renterPhotoUrl: "https://example.com/session.jpg" },
    }),
    "https://drive.google.com/file/d/docsPhoto1234/view"
  );
  assert.equal(
    resolveRenterPhotoUrl({
      renterDocs: { photoUrl: " https://example.com/doc-photo.jpg " },
      flat: { renterPhotoUrl: "https://example.com/flat.jpg" },
    }),
    "https://example.com/doc-photo.jpg"
  );
  assert.equal(
    resolveRenterPhotoUrl({
      flat: { photoUrl: "https://example.com/flat-photo.jpg" },
      session: { renterPhotoUrl: "https://example.com/session.jpg" },
    }),
    "https://example.com/flat-photo.jpg"
  );
  assert.equal(
    resolveRenterPhotoUrl({
      session: { photoUrl: "https://example.com/session-photo.jpg" },
    }),
    "https://example.com/session-photo.jpg"
  );
  assert.equal(resolveRenterPhotoUrl({}), "");
});

