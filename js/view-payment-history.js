import { state } from "./state-router.js";
import { esc, formatINR } from "./utils.js";
import { normalizeDriveUrl } from "./api-drive.js";
import {
  buildPaymentHistoryLedger,
  filterPaymentHistory,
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
  const view = state.paymentHistoryView === "downloads" ? "downloads" : "transactions";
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

      <!-- Main Ledger / Downloaded Receipts Container -->
      <div class="kh-card bg-white border border-slate-200/80 overflow-hidden">
        <!-- View Switcher Bar -->
        <div class="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div class="flex w-full sm:w-auto sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[#F3F6F8] border border-slate-200/70" role="tablist" aria-label="Payment history views">
            <button
              type="button"
              role="tab"
              aria-selected="${view === "transactions" ? "true" : "false"}"
              data-ph-view="transactions"
              class="flex-1 sm:flex-initial min-h-[38px] px-2.5 sm:px-4 py-1.5 rounded-lg text-[11px] sm:text-sm font-semibold text-center whitespace-nowrap transition cursor-pointer tabular-nums ${
                view === "transactions"
                  ? "bg-white text-[#0F4C4C] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }"
            >
              Rent Transactions (${allEntries.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="${view === "downloads" ? "true" : "false"}"
              data-ph-view="downloads"
              class="flex-1 sm:flex-initial min-h-[38px] px-2.5 sm:px-4 py-1.5 rounded-lg text-[11px] sm:text-sm font-semibold text-center whitespace-nowrap transition cursor-pointer tabular-nums ${
                view === "downloads"
                  ? "bg-white text-[#0F4C4C] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }"
            >
              Downloaded Receipts (${downloads.length})
            </button>
          </div>

          ${
            view === "downloads" && downloads.length
              ? `<button type="button" data-action="clear-download-log" class="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-xs font-semibold text-slate-600 cursor-pointer transition">Clear Download Log</button>`
              : `<button type="button" data-action="refresh-ws" class="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F4C4C] cursor-pointer transition">Refresh Ledger</button>`
          }
        </div>

        ${
          view === "transactions"
            ? `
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

                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                  <div class="lg:col-span-6">
                    <label for="ph-search" class="sr-only">Search rent transactions</label>
                    <input
                      id="ph-search"
                      type="search"
                      value="${esc(filters.search || "")}"
                      placeholder="Search by billing month, receipt ID, UTR number, or mode..."
                      class="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm text-slate-900 focus:border-[#0F4C4C] focus:outline-none"
                    />
                  </div>
                  <div class="lg:col-span-3">
                    <label for="ph-filter-kind" class="sr-only">Filter by record type</label>
                    <select
                      id="ph-filter-kind"
                      class="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800 focus:border-[#0F4C4C] focus:outline-none"
                    >
                      <option value="all" ${filters.kind === "all" ? "selected" : ""}>All Record Types</option>
                      <option value="statement" ${filters.kind === "statement" ? "selected" : ""}>Monthly Statements</option>
                      <option value="utr" ${filters.kind === "utr" ? "selected" : ""}>UTR Payment Proofs</option>
                    </select>
                  </div>
                  <div class="lg:col-span-3">
                    <label for="ph-filter-mode" class="sr-only">Filter by payment mode</label>
                    <select
                      id="ph-filter-mode"
                      class="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800 focus:border-[#0F4C4C] focus:outline-none"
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
                state.loadingWorkspace && !allEntries.length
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
                    <!-- Desktop Dense Financial Table -->
                    <div class="hidden md:block overflow-x-auto" data-testid="ph-table">
                      <table class="w-full text-left border-collapse">
                        <thead>
                          <tr class="border-b border-slate-100 bg-[#FAFBFD] text-xs font-semibold text-slate-500">
                            <th class="py-3 pl-6 pr-3 whitespace-nowrap">Receipt Month &amp; Year</th>
                            <th class="py-3 px-3">Billing Period</th>
                            <th class="py-3 px-3">Reference</th>
                            <th class="py-3 px-3">Mode</th>
                            <th class="py-3 px-3 text-right">Amount</th>
                            <th class="py-3 px-3">Status</th>
                            <th class="py-3 pl-3 pr-6 text-right">Receipt / Actions</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 text-sm">
                          ${filteredEntries
                            .map(
                              (item) => `
                            <tr class="hover:bg-slate-50/80 transition">
                              <td class="py-3.5 pl-6 pr-3 align-top whitespace-nowrap">
                                <p class="font-display font-bold text-slate-900 tabular-nums">${esc(item.receiptMonthYear || item.billingMonth)}</p>
                              </td>
                              <td class="py-3.5 px-3 align-top">
                                <p class="font-display font-bold text-slate-900 tabular-nums">${esc(item.displayDate || item.billingMonth)}</p>
                                <p class="text-xs text-slate-500 mt-0.5 tabular-nums">
                                  ${item.kind === "utr" ? "UTR Payment" : "Rent Statement"} &middot; ${esc(item.billingMonth)}
                                </p>
                                ${item.rejectionReason ? `<p class="mt-1 text-xs text-red-700">Note: ${esc(item.rejectionReason)}</p>` : ""}
                              </td>
                              <td class="py-3.5 px-3 align-top font-mono text-xs text-slate-700 tabular-nums">
                                <div>${esc(item.reference)}</div>
                                ${
                                  item.receiptDownloaded
                                    ? `<div class="mt-1 font-sans text-[11px] text-[#0F4C4C]">Downloaded ${item.downloadCount}&times;</div>`
                                    : ""
                                }
                              </td>
                              <td class="py-3.5 px-3 align-top text-xs font-medium text-slate-700">${esc(item.paymentMode)}</td>
                              <td class="py-3.5 px-3 align-top text-right font-mono tabular-nums">
                                <div class="font-bold text-slate-900">${formatINR(item.displayAmount)}</div>
                                ${
                                  item.kind === "statement"
                                    ? `<div class="text-[11px] text-slate-500 mt-0.5">Billed ${formatINR(item.billedAmount)}${item.balanceDue > 0 ? ` · Due ${formatINR(item.balanceDue)}` : ""}</div>`
                                    : ""
                                }
                              </td>
                              <td class="py-3.5 px-3 align-top text-xs whitespace-nowrap ${statusToneClass(item.status)}">
                                ${esc(item.status)}
                              </td>
                              <td class="py-3.5 pl-3 pr-6 align-top text-right whitespace-nowrap">
                                <div class="inline-flex items-center justify-end gap-2">
                                  ${
                                    item.receiptId
                                      ? `
                                        <button type="button" data-open-receipt="${esc(item.receiptId)}" class="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer transition">View</button>
                                        <button type="button" data-download-receipt="${esc(item.receiptId)}" class="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#0F4C4C] hover:bg-[#0b3939] text-white text-xs font-semibold cursor-pointer transition">Download Receipt</button>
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

                    <!-- Mobile Stacked Rows -->
                    <div class="md:hidden divide-y divide-slate-100">
                      ${filteredEntries
                        .map(
                          (item) => `
                        <article class="px-4 py-4 space-y-2.5">
                          <div class="flex items-start justify-between gap-3">
                            <div class="min-w-0">
                              <p class="font-display text-sm font-bold text-slate-900 truncate">${esc(item.billingMonth)}</p>
                              <p class="text-xs text-slate-500 mt-0.5 tabular-nums">
                                ${item.kind === "utr" ? "UTR Payment" : "Rent Statement"} &middot; ${esc(item.dateLabel)} &middot; ${esc(item.paymentMode)}
                              </p>
                            </div>
                            <div class="text-right shrink-0">
                              <p class="font-mono text-sm font-bold text-slate-900 tabular-nums">${formatINR(item.displayAmount)}</p>
                              <p class="text-xs ${statusToneClass(item.status)}">${esc(item.status)}</p>
                            </div>
                          </div>
                          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                            <span class="font-mono">${esc(item.reference)}</span>
                            ${
                              item.receiptDownloaded
                                ? `<span class="text-[#0F4C4C] font-medium">Downloaded ${item.downloadCount}&times;</span>`
                                : ""
                            }
                          </div>
                          ${item.rejectionReason ? `<p class="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">Note: ${esc(item.rejectionReason)}</p>` : ""}
                          <div class="flex flex-wrap items-center gap-2 pt-1">
                            ${
                              item.receiptId
                                ? `
                                  <button type="button" data-open-receipt="${esc(item.receiptId)}" class="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 cursor-pointer">View Receipt</button>
                                  <button type="button" data-download-receipt="${esc(item.receiptId)}" class="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F4C4C] text-white text-xs font-semibold cursor-pointer">Download Receipt</button>
                                `
                                : ""
                            }
                            ${
                              item.proofUrl
                                ? `<button type="button" data-zoom-src="${esc(normalizeDriveUrl(item.proofUrl))}" data-zoom-title="${esc(item.reference)}" class="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0F4C4C] cursor-pointer">View Proof</button>`
                                : ""
                            }
                          </div>
                        </article>
                      `
                        )
                        .join("")}
                    </div>
                  `
              }
            `
            : `
              <!-- Downloaded Receipts Tracker -->
              <div class="divide-y divide-slate-100" data-testid="ph-downloads-list">
                ${
                  !downloads.length
                    ? `
                      <div class="p-8 sm:p-10 text-center space-y-3">
                        <p class="font-display text-base font-bold text-slate-900">No downloaded receipts yet</p>
                        <p class="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                          Whenever you click Download Receipt or Print / Save PDF on a rent statement, it is logged here with the timestamp for quick re-access.
                        </p>
                        <button type="button" data-ph-view="transactions" class="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] text-white text-xs font-semibold cursor-pointer transition">
                          Browse Rent Transactions
                        </button>
                      </div>
                    `
                    : downloads
                        .map((dl) => {
                          const billStillExists = state.bills.some(
                            (b) => String(b.id) === String(dl.receiptId)
                          );
                          return `
                            <article class="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition" data-downloaded-receipt-id="${esc(dl.receiptId)}">
                              <div class="min-w-0 space-y-1">
                                <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                                  <span class="font-mono font-semibold text-slate-700">#${esc(dl.receiptId)}</span>
                                  <span aria-hidden="true">&middot;</span>
                                  <span>${esc(dl.format || "HTML Receipt")}</span>
                                  <span aria-hidden="true">&middot;</span>
                                  <span>Downloaded ${Number(dl.downloadCount || 1)}&times;</span>
                                  <span aria-hidden="true">&middot;</span>
                                  <span>Last saved ${esc(dl.downloadedAtLabel || "")}</span>
                                </div>
                                <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                                  <h4 class="font-display text-sm sm:text-base font-bold text-slate-900">${esc(dl.billingMonth)}</h4>
                                  <span class="font-mono text-xs sm:text-sm font-bold text-slate-800 tabular-nums">
                                    Billed ${formatINR(dl.billedAmount)} · Paid ${formatINR(dl.paidAmount)}
                                  </span>
                                  <span class="text-xs ${statusToneClass(dl.status)}">${esc(dl.status || "Paid")}</span>
                                </div>
                              </div>

                              <div class="flex flex-wrap items-center gap-2 shrink-0">
                                ${
                                  billStillExists
                                    ? `
                                      <button type="button" data-open-receipt="${esc(dl.receiptId)}" class="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer transition">View Receipt</button>
                                      <button type="button" data-download-receipt="${esc(dl.receiptId)}" class="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#0F4C4C] hover:bg-[#0b3939] text-white text-xs font-semibold cursor-pointer transition">Download Again</button>
                                    `
                                    : `<span class="text-xs text-slate-500">Archived locally</span>`
                                }
                                <button type="button" data-remove-download-log="${esc(dl.receiptId)}" aria-label="Remove receipt ${esc(dl.receiptId)} from download log" class="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-transparent hover:border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer transition">Remove</button>
                              </div>
                            </article>
                          `;
                        })
                        .join("")
                }
              </div>
            `
        }
      </div>
    </div>
  `;
}
