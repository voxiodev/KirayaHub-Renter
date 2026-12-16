import test from "node:test";
import assert from "node:assert/strict";
import { buildUpiUri, buildUpiIntentUri } from "./upi-helpers.js";

test("buildUpiUri matches exact clean UPI format without %20, +, %40, or commas", () => {
  const uri = buildUpiUri(
    "9117275135@Indie",
    "Receiver Name",
    4951,
    "Order Payment"
  );
  assert.equal(
    uri,
    "upi://pay?pa=9117275135@indie&pn=ReceiverName&am=4951.00&cu=INR&tn=OrderPayment"
  );
  assert.ok(!uri.includes("%20"), "UPI URI must not contain %20");
  assert.ok(!uri.includes("+"), "UPI URI must not contain +");
  assert.ok(!uri.includes("%40"), "UPI VPA must not encode @ as %40");
  assert.ok(!uri.includes(","), "UPI amount must not contain commas");
});

test("strips commas from formatted amount strings and formats to 2 decimal places", () => {
  const uri = buildUpiUri(
    "9117275135%40Indie",
    "  Nishant   Raj  ",
    "₹4,951",
    "Rent March 2026 KH-101"
  );
  assert.equal(
    uri,
    "upi://pay?pa=9117275135@indie&pn=NishantRaj&am=4951.00&cu=INR&tn=RentMarch2026KH-101"
  );
  assert.equal(
    buildUpiIntentUri("owner@upi", "Green Valley", "12,345.5", "RentPayment"),
    "upi://pay?pa=owner@upi&pn=GreenValley&am=12345.50&cu=INR&tn=RentPayment"
  );
});

test("omits amount when zero/invalid and returns empty string when UPI ID is missing", () => {
  assert.equal(buildUpiUri("", "Nishant Raj", 500, "Rent"), "");
  assert.equal(buildUpiIntentUri("", "Nishant Raj", 500, "Rent"), "");
  assert.equal(
    buildUpiUri("owner@upi", "", 0, ""),
    "upi://pay?pa=owner@upi&pn=KirayaHub&cu=INR"
  );
});
