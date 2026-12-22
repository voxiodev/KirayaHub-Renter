import { state } from "./state-router.js";
import { esc, formatINR } from "./utils.js";
import { normalizeDriveUrl } from "./api-drive.js";
import {
  PAYMENT_HISTORY_PAGE_SIZE,
  buildPaymentHistoryLedger,
  filterPaymentHistory,
  paginatePaymentHistory,
} from "./payment-history-helpers.js";

function statusToneClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "paid") return "text-[#137333] font-semibold";
  if (s === "pending" || s === "partial") return "text-amber-700 font-semibold";
  if (s === "due" || s === "rejected") return "text-red-700 font-semibold";
  return "text-slate-600 font-semibold";
}

export function renderPaymentHistoryTab(session) {
  const s = session || state.session || {};
  const filters = state.paymentHistoryFilters || {
    status: "all",
    kind: "all",
    mode: "all",
    search: "",
  };
  const downloads = Array.isArray(state.downloadedReceipts) ? state.downloadedReceipts : [];

  const allEntries = buildPaymentHistoryLedger({
    bills: state.bills,
    myUtrs: state.myUtrs,
    downloadedReceipts: downloads,
    property: state.property,
    flat: state.flat,
  });
  const filteredEntries = filterPaymentHistory(allEntries, filters);
  const pagination = paginatePaymentHistory(
    filteredEntries,
    state.paymentHistoryPage || 1,
    PAYMENT_HISTORY_PAGE_SIZE
  );

  const uniqueModes = [
    ...new Set(
      allEntries
        .map((e) => String(e.paymentMode || "").trim())
        .filter((m) => m && m !== "—")
    ),
  ];

  const hasActiveFilter =
    filters.status !== "all" ||
    filters.kind !== "all" ||
    filters.mode !== "all" ||
    Boolean(String(filters.search || "").trim());

  const statusTabs = [
    { id: "all", label: "All" },
    { id: "paid", label: "Paid" },
    { id: "pending", label: "Pending" },
    { id: "partial", label: "Partial" },
    { id: "due", label: "Due" },
    { id: "rejected", label: "Rejected" },
  ];

  return `
    <div class="space-y-6" data-testid="payment-history-view">
      <!-- Header -->
      <div class="kh-card bg-white border border-slate-200/80 overflow-hidden">
        <div class="px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display text-xl font-bold text-slate-900">Payment History</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">
              Rent ledger and downloaded receipt archive for <span class="font-mono font-semibold text-slate-700 whitespace-nowrap">${esc(s.uniqueId || "")}</span>
            </p>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-tab="payment"
              class="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              Pay Rent
            </button>
          </div>
        </div>
      </div>

      <!-- Main Ledger Container -->
      <div class="kh-card bg-white border border-slate-200/80 overflow-hidden">
        <!-- Transactions Filter Toolbar -->
              <div class="px-5 sm:px-6 py-3.5 border-b border-slate-100 bg-[#FAFBFD] space-y-3">
                <div class="flex items-center gap-1 overflow-x-auto pb-0.5" role="group" aria-label="Filter transactions by status">
                  ${statusTabs
                    .map((st) => {
                      const active = filters.status === st.id;
                      return `
                        <button
                          type="button"
                          data-ph-filter-status="${st.id}"
                          aria-pressed="${active ? "true" : "false"}"
                          class="min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition ${
                            active
                              ? "bg-[#0F4C4C] text-white"
                              : "bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
                          }"
                        >
                          ${esc(st.label)}
                        </button>
                      `;
                    })
                    .join("")}
                </div>

                <div class="flex flex-nowrap items-center gap-1.5 sm:gap-2.5">
                  <div class="flex-[1.35] sm:flex-[2] min-w-0">
                    <label for="ph-search" class="sr-only">Search rent transactions</label>
                    <input
                      id="ph-search"
                      type="search"
                      value="${esc(filters.search || "")}"
                      placeholder="Search by billing month, receipt ID, UTR number, or mode..."
                      class="w-full min-w-0 min-h-[38px] sm:min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-sm text-slate-900 focus:border-[#0F4C4C] focus:outline-none"
                    />
                  </div>
                  <div class="flex-1 min-w-0">
                    <label for="ph-filter-kind" class="sr-only">Filter by record type</label>
                    <select
                      id="ph-filter-kind"
                      class="w-full min-w-0 min-h-[38px] sm:min-h-[40px] rounded-xl border border-slate-200 bg-white px-1.5 sm:px-3 py-2 text-[11px] sm:text-sm text-slate-800 focus:border-[#0F4C4C] focus:outline-none truncate"
                    >
                      <option value="all" ${filters.kind === "all" ? "selected" : ""}>All Record Types</option>
                      <option value="statement" ${filters.kind === "statement" ? "selected" : ""}>Monthly Statements</option>
                      <option value="utr" ${filters.kind === "utr" ? "selected" : ""}>UTR Payment Proofs</option>
                    </select>
                  </div>
                  <div class="flex-1 min-w-0">
                    <label for="ph-filter-mode" class="sr-only">Filter by payment mode</label>
                    <select
                      id="ph-filter-mode"
                      class="w-full min-w-0 min-h-[38px] sm:min-h-[40px] rounded-xl border border-slate-200 bg-white px-1.5 sm:px-3 py-2 text-[11px] sm:text-sm text-slate-800 focus:border-[#0F4C4C] focus:outline-none truncate"
                    >
                      <option value="all" ${filters.mode === "all" ? "selected" : ""}>All Payment Modes</option>
                      ${uniqueModes
                        .map(
                          (m) =>
                            `<option value="${esc(m)}" ${filters.mode === m ? "selected" : ""}>${esc(m)}</option>`
                        )
                        .join("")}
                    </select>
                  </div>
                </div>
              </div>

              <!-- Transactions List / Desktop Table -->
              ${
                state.loadingWorkspace && !allEntries.length && !state.hasSyncedWorkspace
                  ? `<div class="p-8 text-center text-sm text-slate-500">Syncing rent payment history...</div>`
                  : !filteredEntries.length
                  ? `
                    <div class="p-8 sm:p-10 text-center space-y-3">
                      <p class="font-display text-base font-bold text-slate-900">
                        ${hasActiveFilter ? "No transactions match your filters" : "No rent transactions recorded yet"}
                      </p>
                      <p class="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                        ${
                          hasActiveFilter
                            ? "Try clearing your search or status filter to view all past rent records."
                            : "Once your monthly rent statements are issued or you submit a UTR payment proof, every transaction will appear here."
                        }
                      </p>
                      ${
                        hasActiveFilter
                          ? `<button type="button" data-ph-clear-filters="1" class="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F4C4C] cursor-pointer">Clear Filters</button>`
                          : `<button type="button" data-tab="payment" class="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F4C4C] text-white text-xs font-semibold cursor-pointer">Go to Pay Rent</button>`
                      }
                    </div>
                  `
                  : `
                    <!-- Horizontally Scrollable Financial Table -->
                    <div class="kh-ph-table-scroll overflow-x-auto overflow-y-hidden pb-1.5" data-testid="ph-table">
                      <table class="w-full text-left border-collapse">
                        <thead>
                          <tr class="border-b border-slate-100 bg-[#FAFBFD] text-xs font-semibold text-slate-500">
                            <th class="py-3 pl-4 pr-2 whitespace-nowrap">Receipt Bill</th>
                            <th class="py-3 px-2 whitespace-nowrap">Month &amp; Year</th>
                            <th class="py-3 px-2 whitespace-nowrap">Billing Period</th>
                            <th class="py-3 px-2 whitespace-nowrap">Mode</th>
                            <th class="py-3 px-2 text-right whitespace-nowrap">Amount</th>
                            <th class="py-3 px-2 whitespace-nowrap">Status</th>
                            <th class="py-3 px-2 whitespace-nowrap">Pay Date</th>
                            <th class="py-3 pl-2 pr-4 text-right whitespace-nowrap">Action</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 text-sm">
                          ${pagination.items
                            .map(
                              (item) => `
                            <tr class="hover:bg-slate-50/80 transition">
                              <td class="py-3.5 pl-4 pr-2 align-top font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                                <div>${esc(item.reference)}</div>
                                ${
                                  item.receiptDownloaded
                                    ? `<div class="mt-1 font-sans text-[11px] text-[#0F4C4C]">Downloaded ${item.downloadCount}&times;</div>`
                                    : ""
                                }
                              </td>
                              <td class="py-3.5 px-2 align-top whitespace-nowrap">
                                <p class="font-display font-bold text-slate-900 tabular-nums">${esc(item.receiptMonthYear || item.billingMonth)}</p>
                              </td>
                              <td class="py-3.5 px-2 align-top whitespace-nowrap">
                                <p class="font-display font-bold text-slate-900 tabular-nums whitespace-nowrap">${esc(item.displayDate || item.billingMonth)}</p>
                                <p class="text-xs text-slate-500 mt-0.5 tabular-nums whitespace-nowrap">
                                  ${item.kind === "utr" ? "UTR Payment" : "Rent Statement"} &middot; ${esc(item.billingMonth)}
                                </p>
                                ${item.rejectionReason ? `<p class="mt-1 text-xs text-red-700 whitespace-nowrap">Note: ${esc(item.rejectionReason)}</p>` : ""}
                              </td>
                              <td class="py-3.5 px-2 align-top text-xs font-medium text-slate-700 whitespace-nowrap">${esc(item.paymentMode)}</td>
                              <td class="py-3.5 px-2 align-top text-right font-mono tabular-nums whitespace-nowrap">
                                <div class="font-bold text-slate-900">${formatINR(item.displayAmount)}</div>
                                ${
                                  item.kind === "statement"
                                    ? `<div class="text-[11px] text-slate-500 mt-0.5 whitespace-nowrap">Billed ${formatINR(item.billedAmount)}${item.balanceDue > 0 ? ` · Due ${formatINR(item.balanceDue)}` : ""}</div>`
                                    : ""
                                }
                              </td>
                              <td class="py-3.5 px-2 align-top text-xs whitespace-nowrap ${statusToneClass(item.status)}">
                                ${esc(item.status)}
                              </td>
                              <td class="py-3.5 px-2 align-top font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                                ${esc(item.payDateLabel || "—")}
                              </td>
                              <td class="py-3.5 pl-2 pr-4 align-top text-right whitespace-nowrap">
                                <div class="inline-flex items-center justify-end gap-2">
                                  ${
                                    item.receiptId
                                      ? `
                                        <button type="button" data-open-receipt="${esc(item.receiptId)}" class="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer transition">View</button>
                                      `
                                      : ""
                                  }
                                  ${
                                    item.proofUrl
                                      ? `<button type="button" data-zoom-src="${esc(normalizeDriveUrl(item.proofUrl))}" data-zoom-title="${esc(item.reference)}" class="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F4C4C] cursor-pointer transition">View Proof</button>`
                                      : ""
                                  }
                                </div>
                              </td>
                            </tr>
                          `
                            )
                            .join("")}
                        </tbody>
                      </table>
                    </div>
                    ${
                      pagination.showPagination
                        ? `
                      <div class="px-5 sm:px-6 py-3 border-t border-slate-100 bg-[#FAFBFD] flex items-center justify-between gap-3" data-testid="ph-pagination">
                        <p class="text-xs text-slate-600 tabular-nums">
                          Showing <span class="font-semibold text-slate-900">${pagination.startNumber}&ndash;${pagination.endNumber}</span> of <span class="font-semibold text-slate-900">${pagination.totalItems}</span>
                        </p>
                        <div class="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            data-ph-page="${pagination.currentPage - 1}"
                            ${pagination.hasPrev ? "" : "disabled"}
                            aria-label="Previous page"
                            title="Previous"
                            class="h-9 w-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center justify-center transition ${
                              pagination.hasPrev ? "cursor-pointer" : "opacity-40 cursor-not-allowed"
                            }"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
                          </button>
                          <span class="font-mono text-xs font-semibold text-slate-700 px-1.5 tabular-nums" data-testid="ph-page-indicator">${pagination.currentPage} / ${pagination.totalPages}</span>
                          <button
                            type="button"
                            data-ph-page="${pagination.currentPage + 1}"
                            ${pagination.hasNext ? "" : "disabled"}
                            aria-label="Next page"
                            title="Next"
                            class="h-9 w-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center justify-center transition ${
                              pagination.hasNext ? "cursor-pointer" : "opacity-40 cursor-not-allowed"
                            }"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
                          </button>
                        </div>
                      </div>
                    `
                        : ""
                    }
                  `
              }
      </div>
    </div>
  `;
}
