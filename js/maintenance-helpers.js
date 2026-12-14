/* ======================================================================
 * PURE MAINTENANCE TICKETING HELPERS
 * - Structured repair category tags & urgency levels
 * - Input validation & Firestore/Apps Script compatible ticket builder
 * - Client-side filtering, sorting & ticket summary metrics
 * ==================================================================== */

export const MAINTENANCE_CATEGORIES = [
  { id: "Plumbing & Water", label: "Plumbing & Water", hint: "Leaks, taps, drainage, water supply" },
  { id: "Electrical", label: "Electrical", hint: "Switches, wiring, MCB, sockets, lights" },
  { id: "PNG Gas & Kitchen", label: "PNG Gas & Kitchen", hint: "Gas line, stove connection, sink, chimney" },
  { id: "Door / Lock / Carpentry", label: "Door / Lock / Carpentry", hint: "Locks, hinges, cupboards, windows" },
  { id: "Painting & Seepage", label: "Painting & Seepage", hint: "Wall dampness, ceiling leak, peeling paint" },
  { id: "Appliance / Geyser / Fan", label: "Appliance / Geyser / Fan", hint: "Geyser, ceiling fan, AC, exhaust" },
  { id: "Internet & Fixtures", label: "Internet & Fixtures", hint: "Fiber line, intercom, bathroom fittings" },
  { id: "Other", label: "Other", hint: "General flat or common-area repair" },
];

export const MAINTENANCE_LOCATIONS = [
  "Kitchen",
  "Bathroom",
  "Master Bedroom",
  "Bedroom 2",
  "Living Room",
  "Balcony",
  "Entrance / Main Door",
  "Common Area",
  "Whole Flat",
];

export const URGENCY_LEVELS = [
  {
    id: "Low",
    label: "Low",
    sla: "Routine · 5–7 days",
    description: "Minor wear or cosmetic fix that can wait.",
    rank: 1,
  },
  {
    id: "Normal",
    label: "Normal",
    sla: "Standard · 2–3 days",
    description: "Everyday repair needed in normal schedule.",
    rank: 2,
  },
  {
    id: "High",
    label: "High",
    sla: "Priority · Within 24 hrs",
    description: "Disrupts daily living (geyser, lock, active leak).",
    rank: 3,
  },
  {
    id: "Emergency",
    label: "Emergency",
    sla: "Critical · Immediate",
    description: "Safety hazard, gas smell, major flooding, power outage.",
    rank: 4,
  },
];

const URGENCY_RANK_MAP = new Map(URGENCY_LEVELS.map((u) => [u.id.toLowerCase(), u]));
const VALID_CATEGORY_SET = new Set(MAINTENANCE_CATEGORIES.map((c) => c.id));

export function normalizeUrgencyLevel(raw) {
  const cleaned = String(raw ?? "").trim().toLowerCase();
  if (!cleaned) return "Normal";
  if (cleaned === "urgent" || cleaned === "emergency" || cleaned === "critical") return "Emergency";
  if (cleaned === "high") return "High";
  if (cleaned === "low") return "Low";
  return "Normal";
}

export function getUrgencyMeta(raw) {
  const normalized = normalizeUrgencyLevel(raw);
  return URGENCY_RANK_MAP.get(normalized.toLowerCase()) || URGENCY_LEVELS[1];
}

export function normalizeTicketStatus(raw) {
  const s = String(raw ?? "Pending").trim().toLowerCase();
  if (s === "resolved" || s === "closed" || s === "completed" || s === "done") return "Resolved";
  if (s.includes("progress") || s === "assigned" || s === "working" || s === "scheduled") {
    return "In Progress";
  }
  return "Pending";
}

export function extractTicketCategoryTags(ticket) {
  const tags = [];
  if (Array.isArray(ticket?.categoryTags)) {
    ticket.categoryTags.forEach((tag) => {
      const clean = String(tag ?? "").trim();
      if (clean && !tags.includes(clean)) tags.push(clean);
    });
  }
  const primary = String(ticket?.category ?? "").trim();
  if (primary && !tags.includes(primary)) {
    tags.unshift(primary);
  }
  return tags.length ? tags : ["Other"];
}

export function toggleCategoryTagSelection(currentTags, clickedTag, maxTags = 3) {
  const cleanClicked = String(clickedTag ?? "").trim();
  const list = Array.isArray(currentTags)
    ? currentTags.map((t) => String(t ?? "").trim()).filter((t) => VALID_CATEGORY_SET.has(t))
    : [];

  if (!VALID_CATEGORY_SET.has(cleanClicked)) return list.length ? list : [MAINTENANCE_CATEGORIES[0].id];

  if (list.includes(cleanClicked)) {
    // Always keep at least one category tag selected
    if (list.length === 1) return list;
    return list.filter((t) => t !== cleanClicked);
  }

  if (list.length >= maxTags) {
    return [...list.slice(0, maxTags - 1), cleanClicked];
  }
  return [...list, cleanClicked];
}

export function validateMaintenanceDraft({
  title = "",
  categoryTags = [],
  urgency = "Normal",
  location = "",
  description = "",
} = {}) {
  const cleanTags = (Array.isArray(categoryTags) ? categoryTags : [])
    .map((t) => String(t ?? "").trim())
    .filter((t) => VALID_CATEGORY_SET.has(t));

  if (!cleanTags.length) {
    return { valid: false, error: "Please select at least one repair category tag." };
  }

  const cleanUrgency = normalizeUrgencyLevel(urgency);
  const cleanTitle = String(title ?? "").trim().replace(/\s+/g, " ");
  const cleanLocation = String(location ?? "").trim();
  const cleanDesc = String(description ?? "").trim();

  if (cleanTitle.length > 100) {
    return { valid: false, error: "Request title must be 100 characters or fewer." };
  }
  if (cleanDesc.length < 8) {
    return { valid: false, error: "Please describe the repair issue in at least 8 characters." };
  }
  if (cleanDesc.length > 1200) {
    return { valid: false, error: "Description must be 1,200 characters or fewer." };
  }

  return {
    valid: true,
    error: "",
    clean: {
      title: cleanTitle || `${cleanTags[0]} repair request`,
      category: cleanTags[0],
      categoryTags: cleanTags,
      urgency: cleanUrgency,
      // Keep legacy priority field synced for Site 2 Admin & Sheets compatibility
      priority: cleanUrgency === "Emergency" ? "Urgent" : cleanUrgency,
      location: cleanLocation || "Whole Flat",
      description: cleanDesc,
    },
  };
}

export function buildMaintenanceTicketPayload({
  session,
  flat = null,
  property = null,
  draft,
  photoUrl = "",
  photoFileId = "",
  nowMs = Date.now(),
  dateStr = "",
  updatedAtStr = "",
}) {
  const ts = Number(nowMs) || Date.now();
  const ticketId = `TKT-${String(ts).slice(-6)}`;
  const renterName = flat?.renterName || session?.name || "Renter";
  return {
    id: `tkt_${ts}`,
    ticketId,
    uniqueId: session?.uniqueId || "",
    renterId: session?.uniqueId || "",
    userName: renterName,
    renterName,
    propertyId: property?.id || session?.propertyId || "",
    propertyName: property?.name || session?.assignedProperty || "",
    flatId: flat?.id || session?.flatId || "",
    flatName: flat?.flatName || session?.assignedFlat || "",
    title: draft.title,
    category: draft.category,
    categoryTags: draft.categoryTags,
    urgency: draft.urgency,
    priority: draft.priority,
    location: draft.location,
    issue: draft.description,
    description: draft.description,
    photoUrl: String(photoUrl || ""),
    photoFileId: String(photoFileId || ""),
    status: "Pending",
    adminNotes: "",
    date: dateStr,
    createdAtMs: ts,
    updatedAt: updatedAtStr,
  };
}

export function summarizeTickets(tickets = []) {
  const list = Array.isArray(tickets) ? tickets : [];
  let openCount = 0;
  let inProgressCount = 0;
  let resolvedCount = 0;
  let emergencyOpenCount = 0;

  for (const t of list) {
    const status = normalizeTicketStatus(t?.status);
    const urgency = normalizeUrgencyLevel(t?.urgency || t?.priority);
    if (status === "Resolved") {
      resolvedCount++;
    } else if (status === "In Progress") {
      inProgressCount++;
      if (urgency === "Emergency" || urgency === "High") emergencyOpenCount++;
    } else {
      openCount++;
      if (urgency === "Emergency" || urgency === "High") emergencyOpenCount++;
    }
  }

  return {
    total: list.length,
    openCount,
    inProgressCount,
    resolvedCount,
    emergencyOpenCount,
  };
}

export function filterAndSortTickets(
  tickets = [],
  { status = "all", urgency = "all", category = "all", search = "", sortBy = "newest" } = {}
) {
  const list = Array.isArray(tickets) ? tickets : [];
  const statusFilter = String(status || "all").trim().toLowerCase();
  const urgencyFilter = String(urgency || "all").trim().toLowerCase();
  const categoryFilter = String(category || "all").trim().toLowerCase();
  const q = String(search || "").trim().toLowerCase();

  const filtered = list.filter((t) => {
    const normStatus = normalizeTicketStatus(t?.status).toLowerCase();
    if (statusFilter !== "all") {
      if (statusFilter === "in_progress" && normStatus !== "in progress") return false;
      if (statusFilter !== "in_progress" && normStatus !== statusFilter) return false;
    }

    const normUrgency = normalizeUrgencyLevel(t?.urgency || t?.priority).toLowerCase();
    if (urgencyFilter !== "all" && normUrgency !== urgencyFilter) return false;

    const tags = extractTicketCategoryTags(t);
    if (
      categoryFilter !== "all" &&
      !tags.some((tag) => tag.toLowerCase() === categoryFilter)
    ) {
      return false;
    }

    if (q) {
      const hay = [
        t?.ticketId,
        t?.id,
        t?.title,
        t?.category,
        ...tags,
        t?.location,
        t?.issue,
        t?.description,
        t?.adminNotes,
        normStatus,
        normUrgency,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  return filtered.sort((a, b) => {
    if (sortBy === "urgency") {
      const rankDiff =
        getUrgencyMeta(b?.urgency || b?.priority).rank -
        getUrgencyMeta(a?.urgency || a?.priority).rank;
      if (rankDiff !== 0) return rankDiff;
    }
    return Number(b?.createdAtMs || 0) - Number(a?.createdAtMs || 0);
  });
}
