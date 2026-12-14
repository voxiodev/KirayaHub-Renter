import { state } from "./state-router.js";
import { esc } from "./utils.js";
import { normalizeDriveUrl } from "./api-drive.js";
import {
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_LOCATIONS,
  URGENCY_LEVELS,
  normalizeUrgencyLevel,
  normalizeTicketStatus,
  extractTicketCategoryTags,
  summarizeTickets,
  filterAndSortTickets,
} from "./maintenance-helpers.js";

function urgencyTextClass(urgency) {
  const u = normalizeUrgencyLevel(urgency);
  if (u === "Emergency") return "text-red-700 font-semibold";
  if (u === "High") return "text-amber-700 font-semibold";
  if (u === "Low") return "text-slate-500 font-medium";
  return "text-[#0F4C4C] font-semibold";
}

function statusTextClass(status) {
  const s = normalizeTicketStatus(status);
  if (s === "Resolved") return "text-[#137333] font-semibold";
  if (s === "In Progress") return "text-amber-700 font-semibold";
  return "text-slate-700 font-semibold";
}

function urgencyCardStyle(id, active) {
  if (!active) {
    return "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50";
  }
  if (id === "Emergency") {
    return "border-red-600 bg-red-50/90 text-red-950 ring-2 ring-red-600/15";
  }
  if (id === "High") {
    return "border-amber-600 bg-amber-50/90 text-amber-950 ring-2 ring-amber-600/15";
  }
  return "border-[#0F4C4C] bg-[#0F4C4C]/8 text-[#0F4C4C] ring-2 ring-[#0F4C4C]/15";
}

export function renderMaintenanceTab(session) {
  const s = session || state.session || {};
  const draft = state.maintDraft || {
    title: "",
    categoryTags: ["Plumbing & Water"],
    urgency: "Normal",
    location: "Kitchen",
    description: "",
  };
  const filters = state.maintFilters || {
    status: "all",
    urgency: "all",
    category: "all",
    search: "",
    sortBy: "newest",
  };
  const selectedTags =
    Array.isArray(draft.categoryTags) && draft.categoryTags.length
      ? draft.categoryTags
      : ["Plumbing & Water"];
  const selectedUrgency = normalizeUrgencyLevel(draft.urgency);

  const stats = summarizeTickets(state.tickets);
  const filteredTickets = filterAndSortTickets(state.tickets, filters);
  const hasActiveFilter =
    filters.status !== "all" ||
    filters.urgency !== "all" ||
    filters.category !== "all" ||
    Boolean(String(filters.search || "").trim());

  const statusTabs = [
    { id: "all", label: "All", count: stats.total },
    { id: "pending", label: "Pending", count: stats.openCount },
    { id: "in_progress", label: "In Progress", count: stats.inProgressCount },
    { id: "resolved", label: "Resolved", count: stats.resolvedCount },
  ];

  const propName =
    state.property?.name || state.flat?.propertyName || s.assignedProperty || "Assigned Property";
  const flatName =
    state.flat?.flatName || state.flat?.flatNumber || s.assignedFlat || `Unit ${s.uniqueId || ""}`;

  return `
    <div class="space-y-6" data-testid="maintenance-view">
      <!-- Header & 4-Column Ticket Summary Strip -->
      <div class="kh-card bg-white border border-slate-200/80 overflow-hidden">
        <div class="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display text-xl font-bold text-slate-900">Maintenance &amp; Repair Tickets</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">
              ${esc(propName)} &middot; ${esc(flatName)} &middot; Track requests synced live with Property Management
            </p>
          </div>
          <button type="button" data-maint-focus-form="1" class="px-4 py-2 rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition">
            New Repair Request
          </button>
        </div>
        <div class="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-100">
          <div class="px-5 py-4">
            <p class="text-xs font-medium text-slate-500">Total Tickets</p>
            <p class="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums" data-testid="maint-stat-total">${stats.total}</p>
          </div>
          <div class="px-5 py-4">
            <p class="text-xs font-medium text-slate-500">Open / Pending</p>
            <p class="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums" data-testid="maint-stat-open">${stats.openCount}</p>
          </div>
          <div class="px-5 py-4">
            <p class="text-xs font-medium text-slate-500">In Progress</p>
            <p class="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">${stats.inProgressCount}</p>
          </div>
          <div class="px-5 py-4">
            <p class="text-xs font-medium text-slate-500">Resolved</p>
            <p class="mt-1 font-display text-2xl font-bold text-[#137333] tabular-nums">${stats.resolvedCount}</p>
          </div>
        </div>
      </div>

      <!-- Submit Repair Request Card -->
      <div class="kh-card bg-white border border-slate-200/80 p-5 sm:p-6">
        <div class="pb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="font-display text-lg font-bold text-slate-900">Submit Repair Request</h3>
            <p class="text-xs text-slate-500 mt-0.5">Select up to 3 category tags, choose an urgency level, and describe the issue clearly.</p>
          </div>
          <span class="font-mono text-xs text-slate-500 tabular-nums">${selectedTags.length}/3 tags selected</span>
        </div>

        ${
          state.maintFeedback.error
            ? `<div role="alert" class="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">${esc(state.maintFeedback.error)}</div>`
            : ""
        }
        ${
          state.maintFeedback.success
            ? `<div role="status" class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">${esc(state.maintFeedback.success)}</div>`
            : ""
        }

        <form id="maint-form" class="mt-5 space-y-5" novalidate>
          <!-- Category Tags Picker -->
          <fieldset class="space-y-2">
            <legend class="block text-xs font-semibold text-slate-700">
              Category Tags <span class="font-normal text-slate-500">(select 1–3 relevant repair areas)</span>
            </legend>
            <div class="flex flex-wrap gap-2" role="group" aria-label="Repair category tags">
              ${MAINTENANCE_CATEGORIES.map((cat) => {
                const isSelected = selectedTags.includes(cat.id);
                return `
                  <button
                    type="button"
                    data-maint-category="${esc(cat.id)}"
                    aria-pressed="${isSelected ? "true" : "false"}"
                    title="${esc(cat.hint)}"
                    class="min-h-[40px] px-3.5 py-2 rounded-lg border text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                      isSelected
                        ? "bg-[#0F4C4C] border-[#0F4C4C] text-white shadow-xs"
                        : "bg-white border-slate-200 text-slate-700 hover:border-[#0F4C4C]/40 hover:bg-slate-50"
                    }"
                  >
                    ${esc(cat.label)}
                  </button>
                `;
              }).join("")}
            </div>
          </fieldset>

          <!-- Urgency Level Selector -->
          <fieldset class="space-y-2">
            <legend class="block text-xs font-semibold text-slate-700">Urgency Level</legend>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5" role="group" aria-label="Urgency level">
              ${URGENCY_LEVELS.map((u) => {
                const active = selectedUrgency === u.id;
                return `
                  <button
                    type="button"
                    data-maint-urgency="${esc(u.id)}"
                    aria-pressed="${active ? "true" : "false"}"
                    class="min-h-[44px] rounded-xl border px-3.5 py-3 text-left transition cursor-pointer ${urgencyCardStyle(u.id, active)}"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-display text-sm font-bold">${esc(u.label)}</span>
                      <span class="text-[11px] font-medium opacity-80 whitespace-nowrap">${active ? "Selected" : ""}</span>
                    </div>
                    <p class="mt-1 text-xs opacity-85">${esc(u.sla)}</p>
                  </button>
                `;
              }).join("")}
            </div>
          </fieldset>

          <!-- Title & Location -->
          <div class="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div class="md:col-span-7">
              <label for="maint-title" class="block text-xs font-semibold text-slate-700 mb-1.5">
                Issue Title
              </label>
              <input
                id="maint-title"
                type="text"
                maxlength="100"
                value="${esc(draft.title || "")}"
                placeholder="e.g. Leaking kitchen sink pipe or tripping geyser switch"
                class="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F4C4C] focus:outline-none focus:ring-2 focus:ring-[#0F4C4C]/15"
              />
            </div>
            <div class="md:col-span-5">
              <label for="maint-location" class="block text-xs font-semibold text-slate-700 mb-1.5">
                Area / Room
              </label>
              <select
                id="maint-location"
                class="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F4C4C] focus:outline-none focus:ring-2 focus:ring-[#0F4C4C]/15"
              >
                ${MAINTENANCE_LOCATIONS.map(
                  (loc) =>
                    `<option value="${esc(loc)}" ${draft.location === loc ? "selected" : ""}>${esc(loc)}</option>`
                ).join("")}
              </select>
            </div>
          </div>

          <!-- Description -->
          <div>
            <label for="maint-desc" class="block text-xs font-semibold text-slate-700 mb-1.5">
              Repair Details <span class="text-red-600">*</span>
            </label>
            <textarea
              id="maint-desc"
              rows="3"
              required
              maxlength="1200"
              placeholder="Describe what happened, when it started, and any helpful access timing..."
              class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F4C4C] focus:outline-none focus:ring-2 focus:ring-[#0F4C4C]/15"
            >${esc(draft.description || "")}</textarea>
          </div>

          <!-- Optional Photo -->
          <div>
            <label for="maint-file" class="block text-xs font-semibold text-slate-700 mb-1.5">
              Attach Issue Photo <span class="font-normal text-slate-500">(optional)</span>
            </label>
            <div class="rounded-xl border border-dashed border-slate-300 bg-[#F3F6F8] p-3">
              <input id="maint-file" type="file" accept="image/*" class="w-full text-sm text-slate-600" />
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p class="text-xs text-slate-500">
              Selected: <span class="font-medium text-slate-700">${esc(selectedTags.join(" · "))}</span> &middot;
              <span class="${urgencyTextClass(selectedUrgency)}">Urgency: ${esc(selectedUrgency)}</span>
            </p>
            <div class="flex items-center gap-2.5">
              <button
                type="button"
                data-maint-reset="1"
                class="min-h-[42px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm whitespace-nowrap cursor-pointer transition"
              >
                Reset
              </button>
              <button
                type="submit"
                ${state.maintFeedback.busy ? "disabled" : ""}
                class="min-h-[42px] px-5 py-2.5 rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] disabled:opacity-60 text-white font-semibold text-xs sm:text-sm whitespace-nowrap cursor-pointer transition"
              >
                ${state.maintFeedback.busy ? "Submitting..." : "Submit Repair Request"}
              </button>
            </div>
          </div>
        </form>
      </div>

      <!-- Ticket Tracker & Live Filter Bar -->
      <div class="kh-card bg-white border border-slate-200/80 overflow-hidden">
        <div class="px-5 sm:px-6 py-4 border-b border-slate-100 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="font-display text-lg font-bold text-slate-900">Your Maintenance Tickets</h3>
              <p class="text-xs text-slate-500 tabular-nums">
                Showing ${filteredTickets.length} of ${state.tickets.length} requests
              </p>
            </div>

            <!-- Status Segmented Control -->
            <div class="flex items-center gap-1 p-1 rounded-xl bg-[#F3F6F8] border border-slate-200/70 overflow-x-auto max-w-full" role="tablist" aria-label="Filter tickets by status">
              ${statusTabs
                .map((tab) => {
                  const active = filters.status === tab.id;
                  return `
                    <button
                      type="button"
                      role="tab"
                      aria-selected="${active ? "true" : "false"}"
                      data-maint-filter-status="${tab.id}"
                      class="min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer tabular-nums ${
                        active
                          ? "bg-white text-[#0F4C4C] shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }"
                    >
                      ${esc(tab.label)} (${tab.count})
                    </button>
                  `;
                })
                .join("")}
            </div>
          </div>

          <!-- Secondary Filters: Search, Urgency, Category, Sort -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
            <div class="lg:col-span-5">
              <label for="maint-search" class="sr-only">Search tickets</label>
              <input
                id="maint-search"
                type="search"
                value="${esc(filters.search || "")}"
                placeholder="Search by ticket ID, title, room, or issue..."
                class="w-full min-h-[40px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-[#0F4C4C] focus:outline-none"
              />
            </div>
            <div class="lg:col-span-3">
              <label for="maint-filter-urgency" class="sr-only">Filter by urgency</label>
              <select
                id="maint-filter-urgency"
                class="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800 focus:border-[#0F4C4C] focus:outline-none"
              >
                <option value="all" ${filters.urgency === "all" ? "selected" : ""}>All Urgency Levels</option>
                ${URGENCY_LEVELS.map(
                  (u) =>
                    `<option value="${esc(u.id)}" ${filters.urgency === u.id ? "selected" : ""}>Urgency: ${esc(u.label)}</option>`
                ).join("")}
              </select>
            </div>
            <div class="lg:col-span-2">
              <label for="maint-filter-category" class="sr-only">Filter by category</label>
              <select
                id="maint-filter-category"
                class="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800 focus:border-[#0F4C4C] focus:outline-none"
              >
                <option value="all" ${filters.category === "all" ? "selected" : ""}>All Categories</option>
                ${MAINTENANCE_CATEGORIES.map(
                  (c) =>
                    `<option value="${esc(c.id)}" ${filters.category === c.id ? "selected" : ""}>${esc(c.label)}</option>`
                ).join("")}
              </select>
            </div>
            <div class="lg:col-span-2">
              <label for="maint-sort" class="sr-only">Sort tickets</label>
              <select
                id="maint-sort"
                class="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800 focus:border-[#0F4C4C] focus:outline-none"
              >
                <option value="newest" ${filters.sortBy === "newest" ? "selected" : ""}>Newest First</option>
                <option value="urgency" ${filters.sortBy === "urgency" ? "selected" : ""}>Highest Urgency</option>
              </select>
            </div>
          </div>
        </div>

        <!-- Ticket List -->
        <div class="divide-y divide-slate-100" data-testid="maint-ticket-list">
          ${
            !filteredTickets.length
              ? `
                <div class="p-8 sm:p-10 text-center space-y-3">
                  <p class="font-display text-base font-bold text-slate-900">
                    ${hasActiveFilter ? "No tickets match your filters" : "No maintenance tickets logged yet"}
                  </p>
                  <p class="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                    ${
                      hasActiveFilter
                        ? "Try adjusting your status, urgency, category, or search keywords."
                        : "Submit a repair request above with category tags and urgency level, and track Admin progress right here."
                    }
                  </p>
                  ${
                    hasActiveFilter
                      ? `<button type="button" data-maint-clear-filters="1" class="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F4C4C] cursor-pointer">Clear Filters</button>`
                      : ""
                  }
                </div>
              `
              : filteredTickets
                  .map((t) => {
                    const tags = extractTicketCategoryTags(t);
                    const urgency = normalizeUrgencyLevel(t.urgency || t.priority);
                    const status = normalizeTicketStatus(t.status);
                    const displayTitle = t.title || `${tags[0]} repair`;
                    const displayDesc = t.issue || t.description || "";
                    const dateMeta = t.updatedAt || t.date || "";
                    return `
                      <article class="px-5 sm:px-6 py-4 hover:bg-slate-50/70 transition space-y-2.5" data-ticket-id="${esc(t.ticketId || t.id)}">
                        <div class="flex flex-wrap items-start justify-between gap-2">
                          <div class="min-w-0 space-y-1">
                            <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                              <span class="font-mono font-semibold text-slate-700">${esc(t.ticketId || t.id)}</span>
                              <span aria-hidden="true">&middot;</span>
                              <span>${esc(tags.join(" / "))}</span>
                              ${t.location ? `<span aria-hidden="true">&middot;</span><span>${esc(t.location)}</span>` : ""}
                              ${dateMeta ? `<span aria-hidden="true">&middot;</span><span>${esc(dateMeta)}</span>` : ""}
                            </div>
                            <h4 class="font-display text-sm sm:text-base font-bold text-slate-900">${esc(displayTitle)}</h4>
                          </div>
                          <div class="flex items-center gap-3 text-xs shrink-0 whitespace-nowrap">
                            <span class="${urgencyTextClass(urgency)}">Urgency: ${esc(urgency)}</span>
                            <span aria-hidden="true" class="text-slate-300">|</span>
                            <span class="${statusTextClass(status)}">${esc(status)}</span>
                          </div>
                        </div>

                        ${displayDesc ? `<p class="text-sm text-slate-700 leading-relaxed">${esc(displayDesc)}</p>` : ""}

                        <div class="flex flex-wrap items-center gap-3 pt-0.5">
                          ${
                            t.photoUrl
                              ? `<button type="button" data-zoom-src="${esc(normalizeDriveUrl(t.photoUrl))}" data-zoom-title="Ticket ${esc(t.ticketId || t.id)}" class="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F4C4C] cursor-pointer transition">View Attached Photo</button>`
                              : ""
                          }
                        </div>

                        ${
                          t.adminNotes
                            ? `<div class="rounded-xl bg-[#F3F6F8] border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-700"><strong class="text-slate-900">Admin Note:</strong> ${esc(t.adminNotes)}</div>`
                            : ""
                        }
                      </article>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>
    </div>
  `;
}
