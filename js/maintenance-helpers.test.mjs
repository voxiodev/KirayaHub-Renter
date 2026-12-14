import test from "node:test";
import assert from "node:assert/strict";
import {
  MAINTENANCE_CATEGORIES,
  URGENCY_LEVELS,
  normalizeUrgencyLevel,
  normalizeTicketStatus,
  toggleCategoryTagSelection,
  validateMaintenanceDraft,
  buildMaintenanceTicketPayload,
  summarizeTickets,
  filterAndSortTickets,
  extractTicketCategoryTags,
} from "./maintenance-helpers.js";

test("maintenance categories and urgency levels are well-formed", () => {
  assert.ok(MAINTENANCE_CATEGORIES.length >= 6);
  assert.equal(URGENCY_LEVELS.length, 4);
  assert.equal(normalizeUrgencyLevel("Urgent"), "Emergency");
  assert.equal(normalizeUrgencyLevel("high"), "High");
  assert.equal(normalizeUrgencyLevel("low"), "Low");
  assert.equal(normalizeUrgencyLevel(""), "Normal");
  assert.equal(normalizeTicketStatus("In Progress"), "In Progress");
  assert.equal(normalizeTicketStatus("resolved"), "Resolved");
  assert.equal(normalizeTicketStatus("open"), "Pending");
});

test("toggleCategoryTagSelection keeps at least 1 tag and caps at maxTags", () => {
  let tags = ["Plumbing & Water"];
  // Removing the last remaining tag is prevented
  tags = toggleCategoryTagSelection(tags, "Plumbing & Water");
  assert.deepEqual(tags, ["Plumbing & Water"]);

  // Adding up to 3 tags works
  tags = toggleCategoryTagSelection(tags, "Electrical");
  tags = toggleCategoryTagSelection(tags, "Appliance / Geyser / Fan");
  assert.deepEqual(tags, ["Plumbing & Water", "Electrical", "Appliance / Geyser / Fan"]);

  // Adding a 4th replaces the 3rd slot when maxTags = 3
  tags = toggleCategoryTagSelection(tags, "Painting & Seepage", 3);
  assert.equal(tags.length, 3);
  assert.equal(tags[2], "Painting & Seepage");

  // Removing one of multiple works
  tags = toggleCategoryTagSelection(tags, "Electrical");
  assert.deepEqual(tags, ["Plumbing & Water", "Painting & Seepage"]);
});

test("validateMaintenanceDraft rejects invalid inputs and normalizes valid drafts", () => {
  const noTags = validateMaintenanceDraft({
    categoryTags: [],
    urgency: "High",
    description: "Kitchen tap leaking continuously",
  });
  assert.equal(noTags.valid, false);

  const shortDesc = validateMaintenanceDraft({
    categoryTags: ["Electrical"],
    urgency: "Normal",
    description: "broken",
  });
  assert.equal(shortDesc.valid, false);

  const ok = validateMaintenanceDraft({
    title: "  Geyser MCB tripping  ",
    categoryTags: ["Electrical", "Appliance / Geyser / Fan"],
    urgency: "Emergency",
    location: "Bathroom",
    description: "Bathroom geyser trips the main MCB within 2 minutes of turning on.",
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.clean.title, "Geyser MCB tripping");
  assert.equal(ok.clean.category, "Electrical");
  assert.deepEqual(ok.clean.categoryTags, ["Electrical", "Appliance / Geyser / Fan"]);
  assert.equal(ok.clean.urgency, "Emergency");
  assert.equal(ok.clean.priority, "Urgent");
  assert.equal(ok.clean.location, "Bathroom");
});

test("buildMaintenanceTicketPayload produces Firestore and legacy compatible fields", () => {
  const { clean } = validateMaintenanceDraft({
    title: "Sink drain leak",
    categoryTags: ["Plumbing & Water", "PNG Gas & Kitchen"],
    urgency: "High",
    location: "Kitchen",
    description: "Water leaks under the kitchen sink cabinet whenever the tap runs.",
  });
  const payload = buildMaintenanceTicketPayload({
    session: { uniqueId: "RNT-1006", name: "Aarav", propertyId: "p1", flatId: "f1" },
    flat: { id: "f1", flatName: "Flat 202", renterName: "Aarav Sharma" },
    property: { id: "p1", name: "Kiraya Residency" },
    draft: clean,
    nowMs: 1730000123456,
    dateStr: "2026-12-14",
    updatedAtStr: "14 Dec 2026, 10:00 AM",
  });

  assert.equal(payload.ticketId, "TKT-123456");
  assert.equal(payload.category, "Plumbing & Water");
  assert.deepEqual(payload.categoryTags, ["Plumbing & Water", "PNG Gas & Kitchen"]);
  assert.equal(payload.urgency, "High");
  assert.equal(payload.priority, "High");
  assert.equal(payload.location, "Kitchen");
  assert.equal(payload.status, "Pending");
  assert.deepEqual(extractTicketCategoryTags(payload), ["Plumbing & Water", "PNG Gas & Kitchen"]);
});

test("summarizeTickets and filterAndSortTickets accurately filter and prioritize", () => {
  const tickets = [
    {
      id: "t1",
      ticketId: "TKT-100001",
      title: "Leaking tap",
      category: "Plumbing & Water",
      categoryTags: ["Plumbing & Water"],
      urgency: "Low",
      location: "Kitchen",
      description: "Minor drip in kitchen faucet",
      status: "Resolved",
      createdAtMs: 1000,
    },
    {
      id: "t2",
      ticketId: "TKT-100002",
      title: "Gas pipe smell",
      category: "PNG Gas & Kitchen",
      categoryTags: ["PNG Gas & Kitchen"],
      urgency: "Emergency",
      location: "Kitchen",
      description: "Strong PNG smell near meter valve",
      status: "Pending",
      createdAtMs: 2000,
    },
    {
      id: "t3",
      ticketId: "TKT-100003",
      title: "Bedroom fan noise",
      category: "Appliance / Geyser / Fan",
      categoryTags: ["Appliance / Geyser / Fan", "Electrical"],
      priority: "High",
      location: "Master Bedroom",
      description: "Ceiling fan wobbling loudly",
      status: "In Progress",
      createdAtMs: 3000,
    },
  ];

  const stats = summarizeTickets(tickets);
  assert.deepEqual(stats, {
    total: 3,
    openCount: 1,
    inProgressCount: 1,
    resolvedCount: 1,
    emergencyOpenCount: 2,
  });

  // Urgency sort places Emergency before High before Low
  const byUrgency = filterAndSortTickets(tickets, { sortBy: "urgency" });
  assert.deepEqual(
    byUrgency.map((t) => t.id),
    ["t2", "t3", "t1"]
  );

  // Category tag filter matches secondary tags too
  const electrical = filterAndSortTickets(tickets, { category: "Electrical" });
  assert.deepEqual(electrical.map((t) => t.id), ["t3"]);

  // Status + search filter
  const searchGas = filterAndSortTickets(tickets, { status: "pending", search: "valve" });
  assert.deepEqual(searchGas.map((t) => t.id), ["t2"]);
});
