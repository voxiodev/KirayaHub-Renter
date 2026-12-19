
import { state } from "./state-router.js";
import {
  esc,
  sanitizeChatKey,
  formatINR,
  formatMonthLabel,
  formatBillMonthYear,
  formatDateTimeIST,
  formatTimeIST,
  formatDateDividerIST,
  buildUpiUri,
  getInitials,
} from "./utils.js";
import {
  normalizeDriveUrl,
  getDriveImageFallbackUrls,
} from "./api-drive.js";
import { resolveMediaSlots } from "./firebase-sync.js";
import {
  countUnreadAdminMessages,
  resolveChatBubbleContent,
} from "./chat.js";
import { renderPaymentRoseCardHtml } from "./payment-rose.js";
import {
  computeReceiptSummary,
  computeAdditionalChargeSummary,
  computeDueAndOverpaidSummary,
} from "./receipt-helpers.js";
import { pwaState, shouldHidePwaInstall } from "./pwa.js";
import { renderMaintenanceTab } from "./view-maintenance.js";
import { renderPaymentHistoryTab } from "./view-payment-history.js";
import { resolveBillPaymentDateLabel } from "./payment-history-helpers.js";
import { resolveContactModalData } from "./contact-helpers.js";
import {
  createInitialPasswordDraft,
  evaluateChangePasswordInputs,
  resolvePasswordFieldVisibility,
} from "./password-change-helpers.js";
import {
  buildReadOnlyRecordModel,
  enforceMobilePrefix91,
  isReadOnlyProfileAction,
  resolveRenterPhotoUrl,
  resolvePortalHeaderCopy,
} from "./profile-details-helpers.js";
import { shouldShowDashboardBillingSync } from "./dom-morph.js";

/* ======================================================================
 * BRANDING & LOGIN VIEW
 * ==================================================================== */
export function brandIconHtml(size = "md") {
  const cls =
    size === "lg"
      ? "h-12 w-12 rounded-xl"
      : size === "sm"
      ? "h-8 w-8 rounded-lg"
      : "h-10 w-10 rounded-xl";
  if (state.branding.iconUrl) {
    return `<div class="${cls} shrink-0 overflow-hidden border border-slate-200 bg-white flex items-center justify-center"><img src="${esc(state.branding.iconUrl)}" alt="KirayaHub Logo" class="h-full w-full object-cover" onerror="this.parentElement.innerHTML='🏠'" /></div>`;
  }
  return `<div class="${cls} shrink-0 bg-[#0F766E] text-white flex items-center justify-center shadow-xs"><svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg></div>`;
}

export function renderForgotPasswordPanelHtml() {
  const fp = state.forgotPass;
  if (!fp || !fp.open) return "";

  const isLocked = Boolean(fp.emailLocked);
  const isBusy = Boolean(fp.busy);
  const showOtpBox = fp.step === "otp";
  const showSent = fp.step === "sent";

  return `
    <div id="kh-forgot-pass-panel" class="mt-3 rounded-2xl border border-teal-200/90 bg-teal-50/55 p-3.5 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div>
          <p class="text-[12.5px] font-bold text-slate-900">Reset Password via Email OTP</p>
          <p class="text-[11px] text-slate-600 mt-0.5">${
            showSent
              ? "Reset link emailed to your Gmail (valid for 15 minutes)."
              : showOtpBox
              ? "Enter the 6-digit OTP sent to your Gmail (valid for 5 minutes)."
              : "Enter your registered email to receive a 6-digit OTP."
          }</p>
        </div>
        <button type="button" id="fp-close-btn" aria-label="Close forgot password" class="h-7 w-7 rounded-lg text-slate-500 hover:bg-white/80 hover:text-slate-800 flex items-center justify-center cursor-pointer transition shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>
      </div>

      ${
        fp.error
          ? `<div id="fp-error-alert" role="alert" class="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">${esc(fp.error)}</div>`
          : ""
      }
      ${
        fp.success
          ? `<div id="fp-success-alert" role="status" class="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">${esc(fp.success)}</div>`
          : ""
      }

      <div>
        <div class="flex items-center justify-between mb-1">
          <label for="fp-email" class="block text-[10.5px] font-bold uppercase tracking-[0.06em] text-slate-600">Registered Email</label>
          ${
            isLocked
              ? `<span class="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#0F766E]">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                  Locked
                </span>`
              : ""
          }
        </div>
        <div class="flex gap-2">
          <input
            id="fp-email"
            type="email"
            autocomplete="email"
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
            value="${esc(fp.email || "")}"
            ${isLocked || isBusy ? "disabled" : ""}
            placeholder="name@gmail.com"
            class="flex-1 min-w-0 rounded-xl border px-3 py-2.5 text-xs sm:text-sm focus:outline-none transition ${
              isLocked
                ? "border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed"
                : "border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-[#0F8A75]"
            }"
          />
          ${
            !showOtpBox && !showSent
              ? `<button type="button" id="fp-send-otp-btn" ${isBusy ? "disabled" : ""} class="shrink-0 rounded-xl bg-[#0F766E] hover:bg-[#0B5F59] disabled:opacity-60 text-white font-semibold px-3.5 py-2.5 text-xs cursor-pointer transition whitespace-nowrap">
                  ${isBusy ? "Sending..." : "Send OTP"}
                </button>`
              : ""
          }
        </div>
      </div>

      ${
        showOtpBox
          ? `
            <div id="fp-otp-section" class="space-y-2.5 pt-0.5">
              <div>
                <div class="flex items-center justify-between mb-1">
                  <label for="fp-otp" class="block text-[10.5px] font-bold uppercase tracking-[0.06em] text-slate-600">6-Digit OTP</label>
                  <span class="text-[10.5px] font-medium text-slate-500">Valid for 5 min</span>
                </div>
                <div class="flex gap-2">
                  <input
                    id="fp-otp"
                    type="text"
                    inputmode="numeric"
                    autocomplete="one-time-code"
                    maxlength="6"
                    value="${esc(fp.otp || "")}"
                    ${isBusy ? "disabled" : ""}
                    placeholder="Enter 6-digit OTP"
                    class="flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs sm:text-sm font-mono tracking-[0.22em] text-slate-900 placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-400 focus:border-[#0F8A75] focus:outline-none transition"
                  />
                  <button type="button" id="fp-verify-otp-btn" ${isBusy ? "disabled" : ""} class="shrink-0 rounded-xl bg-[#0F766E] hover:bg-[#0B5F59] disabled:opacity-60 text-white font-semibold px-3.5 py-2.5 text-xs cursor-pointer transition whitespace-nowrap">
                    ${isBusy ? "Verifying..." : "Verify OTP"}
                  </button>
                </div>
              </div>
              <div class="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                <span>${
                  Number(fp.remainingToday || 0) > 0
                    ? `${fp.remainingToday} OTP request${fp.remainingToday === 1 ? "" : "s"} left today`
                    : "Daily limit of 5 OTPs reached for this Gmail. Try again tomorrow."
                }</span>
                ${
                  Number(fp.remainingToday || 0) > 0
                    ? `<button type="button" id="fp-resend-otp-btn" ${isBusy ? "disabled" : ""} class="font-semibold text-[#0F8A75] hover:text-[#0B6B5A] hover:underline disabled:opacity-50 cursor-pointer">Resend OTP</button>`
                    : ""
                }
              </div>
            </div>
          `
          : ""
      }
    </div>
  `;
}

export function renderLogin() {
  const brandKeyHouseSvg = (cls = "h-10 w-10") => `
    <svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="0 0 64 52" fill="none" aria-hidden="true">
      <path d="M8 25L32 7L56 25" stroke="#9E2A2B" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M45 12V8.5H49.5V16" stroke="#9E2A2B" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="28" y="16" width="3.4" height="3.4" rx="0.6" fill="#9E2A2B"/>
      <rect x="32.6" y="16" width="3.4" height="3.4" rx="0.6" fill="#9E2A2B"/>
      <rect x="28" y="20.6" width="3.4" height="3.4" rx="0.6" fill="#9E2A2B"/>
      <rect x="32.6" y="20.6" width="3.4" height="3.4" rx="0.6" fill="#9E2A2B"/>
      <circle cx="19.5" cy="36.5" r="7.5" stroke="#285E6B" stroke-width="4"/>
      <path d="M27 36.5H51.5" stroke="#285E6B" stroke-width="4" stroke-linecap="round"/>
      <path d="M41.5 36.5V43.5M48.5 36.5V42" stroke="#285E6B" stroke-width="4" stroke-linecap="round"/>
    </svg>
  `;
  const cardBadgeMark = state.branding.iconUrl
    ? `<img src="${esc(state.branding.iconUrl)}" alt="KirayaHub Logo" class="h-full w-full object-cover rounded-lg" onerror="this.parentElement.innerHTML='${brandKeyHouseSvg("h-6 w-7").replace(/\s+/g, " ").replace(/'/g, "&#39;").replace(/"/g, "&quot;")}'" />`
    : brandKeyHouseSvg("h-6 w-7");
  const eyeSvg = state.showPass
    ? `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>`;

  return `
    <div id="kh-login-screen" class="relative min-h-screen w-full overflow-x-hidden flex flex-col justify-between px-5 sm:px-8 lg:px-14 py-6 sm:py-8">
      <div class="hidden lg:block h-2" aria-hidden="true"></div>

      <main class="relative z-10 flex-1 flex items-center justify-center w-full max-w-[1120px] mx-auto py-3 sm:py-6">
        <div class="w-full grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-14 items-center">
          <!-- Brand + Hero Column (Centered stacked on Mobile, Left-aligned on Desktop) -->
          <div class="lg:col-span-6 space-y-5 lg:space-y-6 text-center lg:text-left">
            <header class="flex flex-col lg:flex-row items-center lg:items-center justify-center lg:justify-start gap-2.5 lg:gap-3.5">
              <div class="shrink-0 flex items-center justify-center">
                ${brandKeyHouseSvg("h-12 w-14 lg:h-11 lg:w-13")}
              </div>
              <div class="leading-none">
                <div class="font-display text-[28px] lg:text-[31px] font-bold tracking-tight leading-none">
                  <span class="kh-login-brand-dark">Kiraya</span><span class="kh-login-brand-accent">Hub</span>
                </div>
                <div class="kh-login-brand-sub text-[10.5px] lg:text-[11px] font-bold uppercase tracking-[0.22em] mt-1">RENTER PORTAL</div>
              </div>
            </header>

            <h1 class="kh-login-heading font-display text-[22px] sm:text-[30px] lg:text-[40px] xl:text-[42px] font-bold tracking-[-0.025em] leading-[1.22] lg:leading-[1.15] max-w-[330px] sm:max-w-[520px] lg:max-w-[540px] mx-auto lg:mx-0" style="text-wrap: balance;">
              Your tenancy, rent receipts, and meter records in one private space.
            </h1>

            <p class="kh-login-copy hidden lg:block text-[15.5px] leading-[1.65] max-w-[490px]">
              Sign in with active Renter credentials issued by your Property Admin to view bills, pay via UPI, and submit meter readings.
            </p>

            <div class="hidden lg:flex flex-wrap items-center gap-3 pt-1">
              <span class="kh-login-feature inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-medium whitespace-nowrap">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-[#0D9488] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                Instant Receipts
              </span>
              <span class="kh-login-feature inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-medium whitespace-nowrap">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-slate-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>
                UPI Payments
              </span>
              <span class="kh-login-feature inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-medium whitespace-nowrap">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-slate-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>
                Meter Tracking
              </span>
            </div>
          </div>

          <!-- Right Column: Elevated White Renter Sign In Card -->
          <div class="lg:col-span-6 flex justify-center lg:justify-end">
            <div id="kh-login-card" class="rounded-[24px] p-6 sm:p-8 max-w-[440px] w-full">
              <div class="flex items-center gap-3.5">
                <div class="kh-login-card-badge h-11 w-11 rounded-xl flex items-center justify-center shrink-0 overflow-hidden p-1.5">
                  ${cardBadgeMark}
                </div>
                <div>
                  <h2 class="font-display text-[19px] sm:text-[21px] font-bold text-slate-900 leading-tight">Renter Sign In</h2>
                  <p class="kh-login-muted text-[12.5px] mt-0.5">Active Renter accounts only</p>
                  <p class="text-center text-red-600 font-bold text-[11.5px] mt-1 leading-snug">Unique ID can be found on your receipt, and password is your mobile no.</p>
                </div>
              </div>

              ${
                state.kickoutNotice
                  ? `<div role="alert" class="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800 font-medium">${esc(state.kickoutNotice)}</div>`
                  : ""
              }
              ${
                state.loginError
                  ? `<div role="alert" class="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800 font-medium">${esc(state.loginError)}</div>`
                  : ""
              }

              <form id="login-form" class="mt-6 space-y-4">
                <div>
                  <label for="login-user" class="block text-[11px] font-bold uppercase tracking-[0.06em] text-slate-600 mb-1.5">Unique ID or Email ID</label>
                  <div class="relative">
                    <span class="pointer-events-none absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                    </span>
                    <input id="login-user" name="identifier" type="text" required autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(state.loginUser || "")}" placeholder="Enter Unique ID or Email ID" class="w-full rounded-xl border bg-white pl-10 pr-3.5 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none transition" />
                  </div>
                </div>

                <div>
                  <label for="login-pass" class="block text-[11px] font-bold uppercase tracking-[0.06em] text-slate-600 mb-1.5">Password</label>
                  <div class="relative">
                    <input id="login-pass" name="password" type="${state.showPass ? "text" : "password"}" required autocomplete="current-password" placeholder="Enter your password" class="w-full rounded-xl border bg-white px-3.5 pr-11 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none transition" />
                    <button type="button" id="toggle-login-pass" aria-label="${state.showPass ? "Hide password" : "Show password"}" aria-pressed="${state.showPass ? "true" : "false"}" class="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer focus:outline-none">
                      ${eyeSvg}
                    </button>
                  </div>
                  <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <label for="login-remember" class="inline-flex items-center gap-2 text-[12.5px] font-medium text-slate-700 hover:text-slate-900 cursor-pointer select-none">
                      <input id="login-remember" name="rememberMe" type="checkbox" ${state.rememberMe ? "checked" : ""} class="h-4 w-4 rounded border-slate-300 text-[#0F8A75] accent-[#0F8A75] focus:ring-2 focus:ring-[#0F8A75]/25 cursor-pointer" />
                      <span>Remember Me</span>
                    </label>
                    <button type="button" id="forgot-pass-help-btn" aria-expanded="${state.forgotPass?.open ? "true" : "false"}" class="text-[12px] font-medium text-[#0F8A75] hover:text-[#0B6B5A] hover:underline cursor-pointer transition">
                      Forgot Password?
                    </button>
                  </div>
                  <div id="forgot-pass-help-slot">${renderForgotPasswordPanelHtml()}</div>
                </div>

                <button type="submit" ${state.loginBusy ? "disabled" : ""} class="kh-login-cta w-full disabled:opacity-60 text-white font-semibold py-3.5 px-5 rounded-[14px] transition-all flex items-center justify-center gap-2 cursor-pointer text-[14.5px] mt-2">
                  ${
                    state.loginBusy
                      ? "Verifying Account..."
                      : `<span>Sign In to Renter Portal</span><svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`
                  }
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>

      <!-- Bottom Centered Footer -->
      <footer class="kh-login-footer relative z-10 pt-4 pb-1 text-center text-[12px]">
        <span>KirayaHub Tenant Services &bull; Protected by Unique ID Account Isolation</span>
      </footer>
    </div>
  `;
}

/* ======================================================================
 * ACTIVE TAB CONTENT VIEWS
 * ==================================================================== */
export function renderActiveTab() {
  const s = state.session;
  const latest = state.bills[0] || null;
  const propName = latest?.propertyName || state.property?.name || state.flat?.propertyName || s.assignedProperty || "Assigned Property";
  const flatName = latest?.flatName || state.flat?.flatName || state.flat?.flatNumber || s.assignedFlat || "Assigned Flat";
  const renterName = latest?.renterName || state.flat?.renterName || s.name || "Renter";
  const unreadChat = countUnreadAdminMessages(state.chatMessages, s.uniqueId) || Number(state.chatRoom?.unreadCountByRole?.renter || 0);
  const unreadNotifs = state.notifications.filter((n) => !state.readNotifIds.has(n.id)).length;

  if (
    state.activeTab !== "upload-photo" &&
    state.activeTab !== "payment" &&
    state.activeTab !== "payment-history" &&
    state.activeTab !== "receipt" &&
    state.activeTab !== "profile" &&
    state.activeTab !== "manage-profile" &&
    state.activeTab !== "maintenance"
  ) {
    const settled = latest
      ? Number(latest.closingBalance || 0) <= 0 || ["paid", "settled"].includes(String(latest.status || "").toLowerCase())
      : true;
    const billingTitle = String(formatBillMonthYear(latest)).toUpperCase();
    const dueDateStr = latest?.dueDate || latest?.billingDueDate || latest?.billingDate || "Auto-verified";
    const slots = resolveMediaSlots();
    const statusChip = latest
      ? `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${settled ? "kh-badge-settled" : "kh-badge-due"}">${settled ? "✓ Settled" : "Due Pending"}</span>`
      : `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 text-white">Active Tenant</span>`;

    const billingSummaryInner = !latest
      ? `<div class="p-6 text-center text-sm text-slate-600">No monthly rent bill generated yet for <span class="font-mono font-semibold">${esc(s.uniqueId)}</span>.</div>`
      : `
        <div class="p-5 sm:p-6">
          <div class="flex items-start justify-between gap-4">
            <div>
              <p class="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">${esc(billingTitle)} BILLING</p>
              <p class="mt-1 text-xs font-medium text-slate-500">Balance Due</p>
              <p class="mt-0.5 font-display text-3xl sm:text-4xl font-bold tabular-nums ${settled ? "text-[#137333]" : "text-red-600"}">${formatINR(latest.closingBalance)}</p>
            </div>
            <div class="flex flex-col sm:flex-row items-end sm:items-center gap-2 shrink-0">
              ${!settled ? `<button type="button" data-tab="payment" class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold transition cursor-pointer">Pay Now</button>` : ""}
              <button type="button" data-open-receipt="${esc(latest.id)}" class="px-4 py-2.5 rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] text-white text-xs sm:text-sm font-semibold transition cursor-pointer"><span class="hidden lg:inline">View Latest Receipt</span><span class="lg:hidden">View Receipt</span></button>
            </div>
          </div>
          <div class="mt-5 grid grid-cols-2 gap-3">
            <div class="rounded-xl bg-[#F3F6F8] px-4 py-3 border border-slate-200/70">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total Bill</p>
              <p class="mt-0.5 font-mono text-base sm:text-lg font-bold text-slate-900 tabular-nums">${formatINR(latest.grandTotalBilled)}</p>
            </div>
            <div class="rounded-xl bg-[#F3F6F8] px-4 py-3 border border-slate-200/70">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Paid</p>
              <p class="mt-0.5 font-mono text-base sm:text-lg font-bold text-[#137333] tabular-nums">${formatINR(latest.totalAmountPaid)}</p>
            </div>
          </div>
        </div>`;
    const showBillingSyncPlaceholder = shouldShowDashboardBillingSync({
      loadingWorkspace: state.loadingWorkspace,
      hasLatestBill: Boolean(latest),
      hasSyncedWorkspace: state.hasSyncedWorkspace,
    });
    const billingCardBodyHtml = showBillingSyncPlaceholder
      ? `<div class="p-8 text-center text-sm text-slate-500">Syncing your latest billing statement...</div>`
      : billingSummaryInner;

    const meterBadge = (sl) => {
      if (!sl) return `<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500">N/A</span>`;
      if (sl.uploaded) return `<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold kh-badge-settled">Submitted</span>`;
      if (sl.recapture) return `<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold kh-badge-due">Recapture</span>`;
      if (sl.canUpload) return `<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-teal-50 text-[#0F4C4C] border border-teal-200">Ready</span>`;
      return `<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold kh-badge-pending">Waiting</span>`;
    };
    const elecSlot = slots.find((x) => x.key === "electricity");
    const waterSlot = slots.find((x) => x.key === "water");
    const pngSlot = slots.find((x) => x.key === "png");

    const overviewReceipt = latest ? computeReceiptSummary(latest, state.property, state.flat) : null;
    const addlSummary = latest ? computeAdditionalChargeSummary(latest, overviewReceipt) : null;
    const dueOverpaidSummary = latest ? computeDueAndOverpaidSummary(latest, overviewReceipt) : null;

    const breakdownRows = latest
      ? [
          {
            title: "Base Rent",
            sub: "Monthly rent amount",
            amount: formatINR(latest.baseRent),
            iconBg: "bg-blue-50 text-blue-600",
            icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
          },
          {
            title: "Electricity",
            sub: `${latest.electricity?.prevReading || 0} → ${latest.electricity?.currentReading || 0} units · ${latest.electricity?.units || 0} u consumed`,
            amount: formatINR(latest.electricity?.charge),
            iconBg: "bg-amber-50 text-amber-500",
            icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>`,
          },
          {
            title: "Water",
            sub: "Fixed flat-rate / standard charge",
            amount: formatINR(latest.water?.charge),
            iconBg: "bg-cyan-50 text-cyan-600",
            icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/></svg>`,
          },
          {
            title: "PNG Gas",
            sub: `${latest.pngGas?.prevReading || 0} → ${latest.pngGas?.currentReading || 0} units · ${latest.pngGas?.units || 0} u consumed`,
            amount: formatINR(latest.pngGas?.charge),
            iconBg: "bg-orange-50 text-orange-500",
            icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
          },
          {
            title: addlSummary.title,
            sub: addlSummary.subtext,
            amount: esc(addlSummary.displayAmount),
            amountClass:
              addlSummary.tone === "charge"
                ? "text-rose-600"
                : addlSummary.tone === "credit"
                ? "text-[#137333]"
                : "text-slate-900",
            iconBg: "bg-violet-50 text-violet-600",
            icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
          },
          {
            title: dueOverpaidSummary.title,
            sub: dueOverpaidSummary.subtext,
            amount: esc(dueOverpaidSummary.displayAmount),
            amountClass:
              dueOverpaidSummary.tone === "due"
                ? "text-rose-600"
                : dueOverpaidSummary.tone === "overpaid"
                ? "text-[#137333]"
                : "text-slate-900",
            iconBg:
              dueOverpaidSummary.tone === "overpaid"
                ? "bg-emerald-50 text-emerald-600"
                : "bg-rose-50 text-rose-600",
            icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>`,
          },
        ]
      : [];

    return `
      <div class="space-y-6">
        <!-- MOBILE HOME HERO (Curved #0F4C4C header + Payment Rose Card + Overlapping Billing Card) -->
        <div class="lg:hidden -mx-4 -mt-5">
          <div class="kh-hero-teal text-white px-4 pt-4 pb-20 rounded-b-[28px] shadow-md">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <button type="button" data-action="toggle-mobile-menu" aria-label="Open menu" class="h-10 w-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/></svg>
                </button>
                <span class="font-display text-lg font-bold tracking-tight truncate">KirayaHub</span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" data-action="open-notifs" aria-label="${unreadNotifs ? `Notices (${unreadNotifs} unread)` : "Notices"}" class="group relative h-10 w-10 rounded-xl bg-gradient-to-b from-white/20 to-white/10 hover:from-white/28 hover:to-white/16 active:scale-95 border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_12px_rgba(6,36,36,0.22)] flex items-center justify-center text-white cursor-pointer transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/80">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px] ${unreadNotifs ? "text-amber-200" : "text-white"} transition-transform duration-150 group-hover:scale-105" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" fill="currentColor" fill-opacity="0.16"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
                  ${unreadNotifs ? `<span class="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 font-mono text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-[#0F4C4C] shadow-xs tabular-nums">${unreadNotifs > 9 ? "9+" : unreadNotifs}</span>` : ""}
                </button>
                <button type="button" data-action="open-contact" aria-label="Contact Landlord" class="group relative h-10 w-10 rounded-xl bg-gradient-to-b from-white/20 to-white/10 hover:from-white/28 hover:to-white/16 active:scale-95 border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_12px_rgba(6,36,36,0.22)] flex items-center justify-center text-white cursor-pointer transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/80">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px] text-white transition-transform duration-150 group-hover:scale-105" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" fill="currentColor" fill-opacity="0.16"/></svg>
                </button>
                <button type="button" data-action="open-chat" aria-label="${unreadChat ? `Admin Chat (${unreadChat} unread)` : "Admin Chat"}" class="group relative h-10 w-10 rounded-xl bg-gradient-to-b from-white/20 to-white/10 hover:from-white/28 hover:to-white/16 active:scale-95 border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_12px_rgba(6,36,36,0.22)] flex items-center justify-center text-white cursor-pointer transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/80">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px] ${unreadChat ? "text-amber-200" : "text-white"} transition-transform duration-150 group-hover:scale-105" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" fill="currentColor" fill-opacity="0.16"/></svg>
                  ${unreadChat ? `<span class="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 font-mono text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-[#0F4C4C] shadow-xs tabular-nums">${unreadChat > 9 ? "9+" : unreadChat}</span>` : ""}
                </button>
              </div>
            </div>

            <div class="mt-5 flex items-end justify-between gap-3">
              <div class="min-w-0">
                <p class="text-xs font-medium text-teal-100/80">Welcome back,</p>
                <div class="mt-0.5 flex items-center gap-1.5">
                  <h2 class="font-display text-2xl font-bold text-white truncate">${esc(renterName)}</h2>
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-emerald-300 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm4.3 7.61-4.88 5.2a1 1 0 0 1-1.45.02l-2.28-2.28a1 1 0 1 1 1.42-1.42l1.55 1.56 4.18-4.45a1 1 0 0 1 1.46 1.37Z"/></svg>
                </div>
              </div>
              ${statusChip}
            </div>

            ${renderPaymentRoseCardHtml(latest, "mob_rose")}
          </div>

          <div class="px-4 -mt-14">
            <section class="kh-card bg-white border border-slate-200/80 overflow-hidden">
              ${billingCardBodyHtml}
            </section>
          </div>
        </div>

        <!-- DESKTOP HOME LAYOUT (2/3 Teal Banner + Payment Rose + Billing Card | 1/3 Meter Verification Status) -->
        <div class="hidden lg:grid lg:grid-cols-12 gap-6 items-stretch">
          <div class="lg:col-span-8 flex flex-col">
            <section class="kh-card bg-white border border-slate-200/80 overflow-hidden flex-1 flex flex-col">
              <div class="kh-hero-teal text-white px-6 py-5">
                <div class="flex items-center justify-between gap-4">
                  <div>
                    <p class="text-xs font-medium text-teal-100/80">Tenant Statement</p>
                    <div class="mt-0.5 flex items-center gap-2">
                      <h2 class="font-display text-2xl font-bold">${esc(renterName)}</h2>
                      <span class="font-mono text-xs bg-white/15 px-2.5 py-0.5 rounded-full">${esc(s.uniqueId)}</span>
                    </div>
                    <p class="mt-1 text-xs text-teal-100/85">${esc(propName)} &middot; ${esc(flatName)} &middot; Due Date: ${esc(dueDateStr)}</p>
                  </div>
                  <div class="flex items-center gap-2.5 shrink-0">
                    ${statusChip}
                    <button type="button" data-action="refresh-ws" class="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer transition">Refresh</button>
                  </div>
                </div>
                ${renderPaymentRoseCardHtml(latest, "desk_rose")}
              </div>
              <div class="flex-1 flex flex-col justify-center">
                ${billingCardBodyHtml}
              </div>
            </section>
          </div>

          <div class="lg:col-span-4 flex flex-col">
            <section class="kh-card bg-white border border-slate-200/80 p-5 flex-1 flex flex-col justify-between">
              <div>
                <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Meter Verification</p>
                    <h3 class="font-display text-base font-bold text-slate-900 mt-0.5">${esc(formatMonthLabel(state.monthKey))}</h3>
                  </div>
                  <button type="button" data-tab="upload-photo" class="text-xs font-semibold text-[#0F4C4C] hover:underline cursor-pointer">Open &rarr;</button>
                </div>
                <div class="mt-4 space-y-3">
                  <div class="flex items-center justify-between gap-3 rounded-xl bg-[#F3F6F8] px-3.5 py-2.5">
                    <div class="flex items-center gap-2.5">
                      <span class="h-8 w-8 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center shrink-0">
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>
                      </span>
                      <span class="text-sm font-semibold text-slate-800">Electricity</span>
                    </div>
                    ${meterBadge(elecSlot)}
                  </div>
                  <div class="flex items-center justify-between gap-3 rounded-xl bg-[#F3F6F8] px-3.5 py-2.5">
                    <div class="flex items-center gap-2.5">
                      <span class="h-8 w-8 rounded-full bg-cyan-50 text-cyan-600 flex items-center justify-center shrink-0">
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/></svg>
                      </span>
                      <span class="text-sm font-semibold text-slate-800">Water</span>
                    </div>
                    ${meterBadge(waterSlot)}
                  </div>
                  <div class="flex items-center justify-between gap-3 rounded-xl bg-[#F3F6F8] px-3.5 py-2.5">
                    <div class="flex items-center gap-2.5">
                      <span class="h-8 w-8 rounded-full bg-orange-50 text-orange-500 flex items-center justify-center shrink-0">
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>
                      </span>
                      <span class="text-sm font-semibold text-slate-800">PNG Gas</span>
                    </div>
                    ${meterBadge(pngSlot)}
                  </div>
                </div>
              </div>
              <button type="button" data-tab="upload-photo" class="mt-4 w-full rounded-xl border border-[#0F4C4C]/25 bg-[#F3F6F8] hover:bg-slate-200/70 text-[#0F4C4C] text-xs font-semibold py-2.5 transition cursor-pointer">
                Manage Meter Photos
              </button>
            </section>
          </div>
        </div>

        <!-- MONTHLY BREAKDOWN (Mobile & Desktop) -->
        ${
          latest
            ? `
          <section class="space-y-3">
            <div class="flex items-center justify-between px-1">
              <h3 class="font-display text-base sm:text-lg font-bold text-slate-900">Monthly Breakdown</h3>
              <span class="font-mono text-xs text-slate-500">${esc(latest.billingDate || latest.billingMonth || "")}</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${breakdownRows
                .map(
                  (r) => `
                <div class="kh-card bg-white border border-slate-200/80 px-4 py-3.5 flex items-center justify-between gap-3">
                  <div class="flex items-center gap-3.5 min-w-0">
                    <span class="h-11 w-11 rounded-full ${r.iconBg} flex items-center justify-center shrink-0">${r.icon}</span>
                    <div class="min-w-0">
                      <p class="font-display text-sm font-bold text-slate-900 truncate">${esc(r.title)}</p>
                      <p class="text-xs text-slate-500 truncate mt-0.5">${esc(r.sub)}</p>
                    </div>
                  </div>
                  <span class="font-mono text-sm sm:text-base font-bold ${r.amountClass || "text-slate-900"} tabular-nums shrink-0">${r.amount}</span>
                </div>
              `
                )
                .join("")}
            </div>
          </section>
        `
            : ""
        }
      </div>
    `;
  }

  if (state.activeTab === "upload-photo") {
    const slots = resolveMediaSlots();
    return `
      <div class="space-y-6">
        <section class="kh-card bg-white border border-slate-200/80 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p class="text-[11px] font-bold uppercase tracking-wider text-[#0F4C4C]">Meter Verification Cycle</p>
            <h2 class="font-display text-xl font-bold text-slate-900 mt-0.5">${esc(formatMonthLabel(state.monthKey))} Cycle</h2>
            <p class="mt-1 text-sm text-slate-600">Photos are compressed, stamped with <span class="font-mono font-semibold text-slate-800">${esc(s.uniqueId)}</span> &amp; IST time, saved securely, and locked after submission.</p>
          </div>
          <span class="inline-flex w-fit items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#F3F6F8] text-slate-700 border border-slate-200 shrink-0">${slots.filter((x) => x.uploaded).length}/${slots.length} Submitted</span>
        </section>
        ${
          !slots.length
            ? `<div class="kh-card bg-white border border-slate-200/80 p-8 text-center text-sm text-slate-600">All meter slots are currently marked N/A by your Admin.</div>`
            : `<div class="grid grid-cols-1 md:grid-cols-3 gap-5">
              ${slots
                .map(
                  (sl) => `
                <article class="kh-card bg-white border border-slate-200/80 flex flex-col overflow-hidden">
                  <div class="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-2">
                    <div>
                      <h3 class="font-display text-sm font-bold text-slate-900">${esc(sl.title)}</h3>
                      <p class="text-xs text-slate-500 mt-0.5">${esc(sl.sub)}</p>
                    </div>
                    ${
                      sl.uploaded
                        ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold kh-badge-settled shrink-0">Submitted</span>`
                        : sl.waiting
                        ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold kh-badge-pending shrink-0">Waiting</span>`
                        : sl.recapture
                        ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold kh-badge-due shrink-0">Recapture</span>`
                        : `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold kh-badge-settled shrink-0">Ready to Upload</span>`
                    }
                  </div>
                  <div class="p-5 flex-1 flex flex-col justify-between gap-4">
                    ${
                      sl.uploaded
                        ? `
                      <button type="button" data-zoom-src="${esc(sl.imageUrl)}" data-zoom-title="${esc(sl.title)}" class="aspect-[4/3] w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-900 cursor-pointer"><img src="${esc(sl.imageUrl)}" alt="${esc(sl.title)}" class="h-full w-full object-cover" /></button>
                      <p class="text-xs text-slate-500">Submitted &amp; locked (${esc(sl.uploadedAt)})</p>
                    `
                        : sl.waiting
                        ? `
                      <div class="flex-1 rounded-xl border-2 border-dashed border-slate-200 bg-[#F3F6F8] p-6 flex flex-col items-center justify-center text-center gap-2">
                        <span class="text-xs font-semibold text-slate-700">Waiting for Admin Request</span>
                        <p class="text-xs text-slate-500">Locked until Admin opens meter photo collection for ${esc(s.uniqueId)}.</p>
                      </div>
                    `
                        : `
                      ${sl.reason ? `<p class="text-xs bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-amber-900"><strong>Reason:</strong> ${esc(sl.reason)}</p>` : ""}
                      <div class="flex-1 rounded-xl border-2 border-dashed border-[#0F4C4C]/30 bg-[#F3F6F8] p-5 flex flex-col items-center justify-center text-center gap-3">
                        <input type="file" accept="image/*" capture="environment" data-meter-input="${sl.key}" class="hidden" />
                        <p class="text-xs text-slate-600">Take a clear, well-lit photo of your meter dial.</p>
                        <button type="button" data-trigger-meter="${sl.key}" ${state.uploadingSlot === sl.key ? "disabled" : ""} class="w-full rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] disabled:opacity-60 text-white text-sm font-semibold py-2.5 px-4 cursor-pointer transition">
                          ${state.uploadingSlot === sl.key ? "Uploading..." : sl.recapture ? "Recapture Live Photo" : "Capture Live Meter Photo"}
                        </button>
                      </div>
                    `
                    }
                    ${state.slotFeedback[sl.key] ? `<p class="text-xs text-slate-700 bg-[#F3F6F8] border border-slate-200 rounded-xl p-2.5">${esc(state.slotFeedback[sl.key])}</p>` : ""}
                  </div>
                </article>
              `
                )
                .join("")}
            </div>`
        }
        <div id="kh-meter-trend-chart-root"></div>
      </div>
    `;
  }

  if (state.activeTab === "payment") {
    const upiId = latest?.upiId || state.property?.upiId || "";
    const upiName = latest?.upiDisplayName || state.property?.upiDisplayName || propName;
    const dueAmt = latest && Number(latest.closingBalance || 0) > 0 ? Number(latest.closingBalance) : Number(latest?.grandTotalBilled || state.flat?.rentAmount || 0);
    const upiUri = buildUpiUri(upiId, upiName, dueAmt, `Rent ${latest?.billingMonth || ""} ${s.uniqueId || "Payment"}`);
    return `
      <div class="space-y-6">
        <!-- Top Card: Official Rent UPI -->
        <section class="kh-card bg-white border border-slate-200/80 p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p class="text-[11px] font-bold uppercase tracking-wider text-[#0F4C4C]">Official Rent UPI</p>
              <h2 class="font-display text-lg font-bold text-slate-900 mt-0.5">${esc(upiName)}</h2>
            </div>
            ${
              upiId
                ? `<div class="flex flex-wrap items-center gap-2">
                    <span class="font-mono text-xs sm:text-sm font-semibold bg-[#F3F6F8] border border-slate-200 px-3 py-2 rounded-xl text-slate-800">${esc(upiId)}</span>
                    <button type="button" data-copy-upi="${esc(upiId)}" class="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer transition">Copy</button>
                    <button type="button" data-action="toggle-qr" class="px-3.5 py-2 rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] text-white text-xs font-semibold cursor-pointer transition">${state.qrOpen ? "Hide QR" : "View QR"}</button>
                  </div>`
                : `<p class="text-sm text-slate-500">UPI details not configured yet.</p>`
            }
          </div>
          ${
            upiId && state.qrOpen
              ? `
            <div class="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-5">
              <div class="flex flex-col items-center rounded-2xl border border-slate-200 bg-[#F3F6F8] p-4">
                <canvas id="upi-qr-canvas" data-upi-uri="${esc(upiUri)}"></canvas>
                <p class="mt-2 font-mono text-xs font-semibold tabular-nums text-slate-700">Payable: ${formatINR(dueAmt)}</p>
              </div>
              <div class="flex-1 space-y-3 text-center sm:text-left">
                <p class="text-sm text-slate-600">Scan with Google Pay, PhonePe, Paytm, or BHIM, then submit your 12–22 digit UTR below.</p>
                <a href="${esc(upiUri)}" target="_top" rel="noopener noreferrer" data-action="open-upi-pay" data-upi-id="${esc(upiId)}" class="inline-flex justify-center rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] text-white text-sm font-semibold py-2.5 px-5 cursor-pointer transition">Open UPI App (${formatINR(dueAmt)})</a>
              </div>
            </div>
          `
              : ""
          }
        </section>

        <!-- Middle Card: Submit Payment Proof -->
        <section class="kh-card bg-white border border-slate-200/80 p-5 sm:p-6">
          <h2 class="font-display text-lg font-bold text-slate-900 pb-4 border-b border-slate-100">Submit Payment Proof</h2>
          ${state.utrFeedback.error ? `<div class="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">${esc(state.utrFeedback.error)}</div>` : ""}
          ${state.utrFeedback.success ? `<div class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">${esc(state.utrFeedback.success)}</div>` : ""}
          <form id="utr-form" class="mt-4 space-y-4">
            <div>
              <label for="utr-num" class="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">UTR / Transaction Number (12–22 digits) <span class="text-red-500" aria-hidden="true">*</span></label>
              <input id="utr-num" type="text" maxlength="22" required aria-required="true" placeholder="e.g. 634018294710" class="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-[#0F4C4C] focus:outline-none focus:ring-2 focus:ring-[#0F4C4C]/15" />
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="utr-amt" class="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Amount Paid (₹) <span class="text-red-500" aria-hidden="true">*</span></label>
                <input id="utr-amt" type="number" min="1" step="any" required aria-required="true" value="${dueAmt > 0 ? dueAmt : ""}" class="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-[#0F4C4C] focus:outline-none focus:ring-2 focus:ring-[#0F4C4C]/15" />
              </div>
              <div>
                <label for="utr-mode" class="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Payment Mode <span class="text-red-500" aria-hidden="true">*</span></label>
                <select id="utr-mode" required aria-required="true" class="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white focus:border-[#0F4C4C] focus:outline-none focus:ring-2 focus:ring-[#0F4C4C]/15">
                  <option>UPI</option><option>GPay</option><option>PhonePe</option><option>Paytm</option><option>BHIM</option><option>Bank Transfer</option>
                </select>
              </div>
            </div>
            <div>
              <label for="utr-file" class="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Upload Payment Screenshot <span class="text-red-500" aria-hidden="true">*</span></label>
              <div class="rounded-xl border border-dashed border-slate-300 bg-[#F3F6F8] p-3.5">
                <input id="utr-file" type="file" accept="image/*" required aria-required="true" class="w-full text-sm text-slate-600" />
              </div>
            </div>
            <button type="submit" ${state.utrFeedback.busy ? "disabled" : ""} class="w-full rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] disabled:opacity-60 text-white font-semibold text-sm py-3 px-4 cursor-pointer transition">
              ${state.utrFeedback.busy ? "Uploading & Submitting..." : "Submit Payment & UTR"}
            </button>
          </form>
        </section>

        <!-- Bottom Card: Recent Submissions -->
        <section class="kh-card bg-white border border-slate-200/80 overflow-hidden">
          <div class="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-display font-bold text-slate-900">Recent Submissions</h3>
            <div class="flex items-center gap-3">
              <span class="font-mono text-xs text-slate-500 tabular-nums">${state.myUtrs.length} records</span>
              <button type="button" data-tab="payment-history" class="text-xs font-semibold text-[#0F4C4C] hover:underline cursor-pointer whitespace-nowrap">View Payment History &rarr;</button>
            </div>
          </div>
          <div class="divide-y divide-slate-100">
            ${
              !state.myUtrs.length
                ? `<div class="p-6 text-center text-sm text-slate-500">No UTR submissions yet.</div>`
                : state.myUtrs
                    .map((p) => {
                      const st = String(p.status || "Pending").toLowerCase();
                      const badge =
                        st === "approved"
                          ? "kh-badge-settled"
                          : st === "rejected"
                          ? "kh-badge-due"
                          : "kh-badge-pending";
                      return `
                        <div class="px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div class="flex flex-wrap items-center gap-2">
                              <span class="font-mono font-bold text-slate-900">${formatINR(p.amount)}</span>
                              <span class="font-mono text-xs text-slate-600">UTR: ${esc(p.utrNumber)}</span>
                              <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold ${badge}">${esc(p.status || "Pending")}</span>
                            </div>
                            <p class="text-xs text-slate-500 mt-1">${esc(p.billingMonth || "")} &middot; ${esc(p.paymentMode || "UPI")} &middot; ${esc(p.paymentDate || "")}</p>
                            ${p.rejectionReason ? `<p class="mt-1.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1"><strong>Admin Rejection:</strong> ${esc(p.rejectionReason)}</p>` : ""}
                          </div>
                          ${p.proofUrl ? `<button type="button" data-zoom-src="${esc(normalizeDriveUrl(p.proofUrl))}" data-zoom-title="UTR ${esc(p.utrNumber)}" class="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#0F4C4C] cursor-pointer">View Proof</button>` : ""}
                        </div>
                      `;
                    })
                    .join("")
            }
          </div>
        </section>
      </div>
    `;
  }

  if (state.activeTab === "payment-history") {
    return renderPaymentHistoryTab(s);
  }

  if (state.activeTab === "receipt") {
    return `
      <section class="kh-card bg-white border border-slate-200/80 overflow-hidden">
        <div class="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap justify-between items-center gap-3">
          <div>
            <h2 class="font-display text-lg font-bold text-slate-900">Monthly Rent Receipts</h2>
            <p class="text-xs text-slate-500">Chronological billing history for <span class="font-mono font-semibold">${esc(s.uniqueId)}</span></p>
          </div>
          <div class="flex items-center gap-3">
            <span class="font-mono text-xs text-slate-500 tabular-nums">${state.bills.length} bills</span>
            <button type="button" data-tab="payment-history" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F4C4C] cursor-pointer whitespace-nowrap transition">Payment History &rarr;</button>
          </div>
        </div>
        <div class="divide-y divide-slate-100">
          ${
            !state.bills.length
              ? `<div class="p-8 text-center text-sm text-slate-500">No monthly bills available yet.</div>`
              : state.bills
                  .map((b, i) => {
                    const settled = Number(b.closingBalance || 0) <= 0;
                    const dlEntry = (state.downloadedReceipts || []).find(
                      (d) => String(d.receiptId) === String(b.id)
                    );
                    return `
                      <div class="px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition">
                        <div class="flex items-center gap-3.5">
                          <span class="h-9 w-9 rounded-full bg-[#F3F6F8] text-[#0F4C4C] font-mono text-xs font-bold flex items-center justify-center shrink-0">#${i + 1}</span>
                          <div>
                            <div class="flex flex-wrap items-center gap-2">
                              <span class="font-display font-bold text-slate-900">${esc(formatBillMonthYear(b))}</span>
                              <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold ${settled ? "kh-badge-settled" : "kh-badge-due"}">${settled ? "✓ Settled" : `Due ${formatINR(b.closingBalance)}`}</span>
                            </div>
                            <p class="text-xs font-mono text-slate-500 mt-0.5 tabular-nums">
                              Total ${formatINR(b.grandTotalBilled)} &middot; Paid ${formatINR(b.totalAmountPaid)}${dlEntry ? ` · Downloaded ${Number(dlEntry.downloadCount || 1)}×` : ""}
                            </p>
                          </div>
                        </div>
                        <div class="flex items-center gap-2">
                          <button type="button" data-download-receipt="${esc(b.id)}" class="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer transition whitespace-nowrap">Download</button>
                          <button type="button" data-open-receipt="${esc(b.id)}" class="px-4 py-2 rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] text-white text-xs font-semibold cursor-pointer transition whitespace-nowrap">View Receipt</button>
                        </div>
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </section>
    `;
  }

  if (state.activeTab === "profile" || state.activeTab === "manage-profile") {
    const f = state.flat || {};
    const displayName = s.name || f.renterName || "Renter";
    const displayEmail = s.email || "Not set";
    const displayPhone = s.phone || s.mobile || f.phone || f.renterPhone || "";
    const initials = getInitials(displayName);
    const act = state.profileAction || "";
    const fb = act === "password" ? state.passwordFeedback : state.profileFeedback;
    const themes = [
      {
        key: "light",
        label: "White Mode",
        hint: "Bright & crisp",
        iconTone: "kh-theme-icon-light",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`,
      },
      {
        key: "dark",
        label: "Dark Mode",
        hint: "Low-light comfort",
        iconTone: "kh-theme-icon-dark",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
      },
      {
        key: "system",
        label: "System",
        hint: "Match device",
        iconTone: "kh-theme-icon-system",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>`,
      },
    ];
    const chevronSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`;

    // Screen 2: Inline Read-Only Record (NO popup/modal, identical on desktop & mobile)
    if (isReadOnlyProfileAction(act)) {
      const ro = buildReadOnlyRecordModel({
        session: s,
        flat: state.flat,
        property: state.property,
        renterDocs: state.renterDocs,
        contactInfo: state.contactInfo,
        latestBill: state.bills[0] || null,
      });
      const renterPhotoUrl = normalizeDriveUrl(ro.kyc.renterPhotoUrl);
      const renterPhotoFallbacks = renterPhotoUrl
        ? getDriveImageFallbackUrls(ro.kyc.renterPhotoUrl)
        : [];
      const aadhaarFrontUrl = normalizeDriveUrl(ro.kyc.aadhaarFrontUrl);
      const aadhaarBackUrl = normalizeDriveUrl(ro.kyc.aadhaarBackUrl);
      const photoFallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="h-10 w-10 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6"/></svg>`;
      const docThumbs = [
        { title: "Aadhaar Front", raw: ro.kyc.aadhaarFrontUrl, url: aadhaarFrontUrl },
        { title: "Aadhaar Back", raw: ro.kyc.aadhaarBackUrl, url: aadhaarBackUrl },
      ]
        .filter((d) => Boolean(d.url))
        .map((d) => ({ ...d, fallbacks: getDriveImageFallbackUrls(d.raw) }));

      return `
        <div class="kh-ro-shell space-y-3.5">
          <!-- Top Breadcrumb Bar + Read-Only Badge -->
          <div class="kh-ro-topbar flex flex-wrap items-center justify-between gap-2.5">
            <div class="flex flex-wrap items-center gap-2 min-w-0">
              <button type="button" data-profile-action="" class="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-semibold text-[#1d64d8] hover:underline cursor-pointer whitespace-nowrap">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>
                <span>Back to Profile</span>
              </button>
            </div>
          </div>

          <!-- Section 1: 1. RENTER PROFILE & KYC DOCUMENTS -->
          <section id="kh-ro-kyc" class="kh-ro-card ${act === "record-kyc" ? "kh-ro-card-focus" : ""}">
            <div class="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <h3 class="font-display text-xs sm:text-[13px] font-extrabold uppercase tracking-[0.04em] text-slate-900">1. RENTER PROFILE &amp; KYC DOCUMENTS</h3>
              <span class="kh-ro-id-pill px-2.5 py-0.5 rounded-full font-mono text-[11px] font-semibold shrink-0">ID: ${esc(ro.uniqueId)}</span>
            </div>

            <div class="mt-3.5 grid grid-cols-1 sm:grid-cols-[1fr_184px] gap-4 items-start">
              <div class="space-y-1.5 text-[12.5px] leading-snug text-slate-700">
                <p><span class="text-slate-500">Renter Name:</span> <strong class="font-semibold text-slate-900">${esc(ro.kyc.renterName)}</strong></p>
                <p><span class="text-slate-500">Aadhaar No:</span> <strong class="font-mono font-semibold text-slate-900">${esc(ro.kyc.aadhaarNo)}</strong></p>
                <p><span class="text-slate-500">Mobile:</span> <strong class="font-mono font-semibold text-slate-900">${esc(ro.kyc.mobile)}</strong></p>
                <p><span class="text-slate-500">Alt Mobile:</span> <strong class="font-mono font-semibold text-slate-900">${esc(ro.kyc.altMobile)}</strong></p>
                <p><span class="text-slate-500">Address:</span> <strong class="font-semibold text-slate-900">${esc(ro.kyc.address)}</strong></p>
                <p><span class="text-slate-500">Payment Mode:</span> <strong class="font-semibold text-slate-900">${esc(ro.kyc.paymentMode)}</strong></p>
                <p><span class="text-slate-500">Family Members:</span> <strong class="font-semibold text-slate-900">${esc(ro.kyc.familyMembers)}</strong></p>
                <p class="pt-0.5">
                  <span class="text-slate-500">Join Date:</span> <strong class="font-mono font-semibold text-slate-900">${esc(ro.kyc.joinDate)}</strong>
                </p>
              </div>

              <div class="sm:border-l sm:border-slate-100 sm:pl-4 text-center space-y-2">
                <div class="kh-ro-photo-frame">
                  ${
                    renterPhotoUrl
                      ? `<button type="button" data-zoom-src="${esc(renterPhotoUrl)}" data-zoom-fallbacks="${esc(JSON.stringify(renterPhotoFallbacks))}" data-zoom-title="Renter Photo" class="h-full w-full flex items-center justify-center cursor-pointer"><img src="${esc(renterPhotoUrl)}" alt="Renter Photo" referrerpolicy="no-referrer" decoding="async" data-chat-img="1" data-fallbacks="${esc(JSON.stringify(renterPhotoFallbacks))}" data-fallback-idx="0" class="h-full w-full object-cover block" /><span data-chat-img-fallback="1" class="hidden flex items-center justify-center h-full w-full">${photoFallbackSvg}</span></button>`
                      : photoFallbackSvg
                  }
                </div>
                <p class="text-[11px] font-medium text-slate-500">Renter Photo</p>
                <button type="button" data-action="download-renter-photo" data-photo-url="${esc(renterPhotoUrl)}" ${renterPhotoUrl ? "" : "disabled"} class="inline-flex items-center justify-center px-3 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-[11px] font-semibold text-slate-700 cursor-pointer transition">
                  Download Photo
                </button>
                <div class="pt-0.5">
                  <span class="kh-ro-verified-pill inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
                    <span>Verified ${esc(ro.kyc.statusLabel)} Renter</span>
                  </span>
                </div>
                <div class="pt-0.5 text-[11px] leading-tight">
                  <p class="text-slate-500">Aadhaar Document Status</p>
                  <p class="font-semibold text-slate-800 mt-0.5">${esc(ro.kyc.aadhaarStatusLabel)}</p>
                </div>
              </div>
            </div>

            ${
              docThumbs.length
                ? `
              <div class="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-3">
                ${docThumbs
                  .map(
                    (c) => `
                  <button type="button" data-zoom-src="${esc(c.url)}" data-zoom-fallbacks="${esc(JSON.stringify(c.fallbacks))}" data-zoom-title="${esc(c.title)}" class="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 text-left cursor-pointer hover:border-blue-400 transition">
                    <div class="px-2.5 py-1.5 bg-white border-b border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-800">
                      <span>${esc(c.title)}</span>
                      <span class="text-emerald-700">✓ View</span>
                    </div>
                    <div class="aspect-[16/10] w-full bg-slate-900 flex items-center justify-center">
                      <img src="${esc(c.url)}" alt="${esc(c.title)}" referrerpolicy="no-referrer" decoding="async" data-chat-img="1" data-fallbacks="${esc(JSON.stringify(c.fallbacks))}" data-fallback-idx="0" class="h-full w-full object-cover block" />
                      <span data-chat-img-fallback="1" class="hidden px-2 text-center text-[11px] text-slate-300">Preview unavailable</span>
                    </div>
                  </button>
                `
                  )
                  .join("")}
              </div>
            `
                : ""
            }
          </section>

          <!-- Section 2: 2. RENT & UTILITY DETAILS -->
          <section id="kh-ro-rent" class="kh-ro-card ${act === "record-rent" ? "kh-ro-card-focus" : ""}">
            <div class="pb-2.5 border-b border-slate-100">
              <h3 class="font-display text-xs sm:text-[13px] font-extrabold uppercase tracking-[0.04em] text-slate-900">2. RENT &amp; UTILITY DETAILS</h3>
            </div>
            <div class="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12.5px] leading-snug text-slate-700">
              <p><span class="text-slate-500">Rent Amount:</span> <strong class="font-mono font-semibold text-slate-900 tabular-nums">${esc(ro.rent.rentAmountFormatted)}</strong></p>
              <p><span class="text-slate-500">PNG Number:</span> <strong class="font-mono font-semibold text-slate-900">${esc(ro.rent.pngNumber)}</strong></p>
              <p><span class="text-slate-500">PNG Meter:</span> <strong class="font-mono font-semibold text-slate-900">${esc(ro.rent.pngMeter)}</strong></p>
              <p><span class="text-slate-500">PNG Fixed Rate:</span> <strong class="font-mono font-semibold text-slate-900 tabular-nums">${esc(ro.rent.pngFixedRateFormatted)}</strong></p>
              <p><span class="text-slate-500">Water Number:</span> <strong class="font-mono font-semibold text-slate-900">${esc(ro.rent.waterNumber)}</strong></p>
              <p><span class="text-slate-500">Water Meter:</span> <strong class="font-mono font-semibold text-slate-900">${esc(ro.rent.waterMeter)}</strong></p>
              <p><span class="text-slate-500">Water Fixed Rate:</span> <strong class="font-mono font-semibold text-slate-900 tabular-nums">${esc(ro.rent.waterFixedRateFormatted)}</strong></p>
              <p><span class="text-slate-500">Electricity Meter:</span> <strong class="font-mono font-semibold text-slate-900">${esc(ro.rent.electricityMeter)}</strong></p>
              <p><span class="text-slate-500">Elec. Fixed Rate:</span> <strong class="font-mono font-semibold text-slate-900 tabular-nums">${esc(ro.rent.elecFixedRateFormatted)}</strong></p>
              <p class="col-span-2 pt-0.5"><span class="text-slate-500">Address:</span> <strong class="font-semibold text-slate-900">${esc(ro.rent.address)}</strong></p>
            </div>
          </section>

          <!-- Section 3: 3. FLAT LOCATION & INVENTORY -->
          <section id="kh-ro-flat" class="kh-ro-card ${act === "record-flat" ? "kh-ro-card-focus" : ""}">
            <div class="pb-2.5 border-b border-slate-100">
              <h3 class="font-display text-xs sm:text-[13px] font-extrabold uppercase tracking-[0.04em] text-slate-900">3. FLAT LOCATION &amp; INVENTORY</h3>
            </div>
            <div class="mt-3 space-y-2.5 text-[12.5px] leading-snug text-slate-700">
              <div>
                <span class="kh-ro-subpill inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold">${esc(ro.flatInfo.bhkSummary)}</span>
              </div>
              <div class="space-y-1">
                <p><span class="text-slate-500">Flat Location:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.flatLocation)}</strong></p>
                <div class="flex flex-wrap items-center gap-x-5 gap-y-1">
                  <p><span class="text-slate-500">Rooms:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.rooms)}</strong></p>
                  <p><span class="text-slate-500">Kitchen:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.kitchen)}</strong></p>
                  <p><span class="text-slate-500">Bathroom:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.bathroom)}</strong></p>
                  <p><span class="text-slate-500">Hall:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.hall)}</strong></p>
                </div>
              </div>
              <div class="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-2 border-t border-slate-100">
                <p><span class="text-slate-500">Ceiling Fans:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.ceilingFans)}</strong></p>
                <p><span class="text-slate-500">LED Bulbs:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.ledBulbs)}</strong></p>
                <p><span class="text-slate-500">Geyser/Exhaust:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.geyserExhaust)}</strong></p>
                <p><span class="text-slate-500">Door Keys:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.doorKeys)}</strong></p>
                <p class="col-span-2"><span class="text-slate-500">Sub-Meter Seal:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.subMeterSeal)}</strong></p>
                <p class="col-span-2"><span class="text-slate-500">Wall Paint &amp; Taps:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.wallPaintTaps)}</strong></p>
                ${ro.flatInfo.remarks ? `<p class="col-span-2"><span class="text-slate-500">Remarks:</span> <strong class="font-semibold text-slate-900">${esc(ro.flatInfo.remarks)}</strong></p>` : ""}
              </div>
            </div>
          </section>
        </div>
      `;
    }

    // Dedicated Inline Sub-Pages for Account & Security (NO popup, NO accordion under button)
    if (act === "email" || act === "password" || act === "theme") {
      const pageMeta =
        act === "email"
          ? { title: "Change Personal Details", iconBg: "bg-[#38bdf8]" }
          : act === "password"
          ? { title: "Change Password", iconBg: "bg-[#f5b041]" }
          : { title: "Change Theme", iconBg: "bg-[#2aa69a]" };

      let subPageBodyHtml = "";
      if (act === "email") {
        const resolvedEmail = s.email || f.email || f.renterEmail || "";
        const initialMobilePrefixed = enforceMobilePrefix91(displayPhone);
        const draft = state.profileDetailsDraft || {
          displayName,
          mobile: initialMobilePrefixed,
          email: resolvedEmail,
        };
        const otpState = state.emailChangeOtp || {};
        const isBusy = Boolean(state.profileFeedback.busy || otpState.busy);
        subPageBodyHtml = `
          <form id="mp-email-form" class="space-y-4">
            <div>
              <label for="mp-details-name-input" class="block text-[11px] font-bold uppercase tracking-[0.06em] text-slate-600 mb-1.5">Display Name</label>
              <input id="mp-details-name-input" type="text" required value="${esc(draft.displayName ?? displayName)}" ${isBusy ? "disabled" : ""} placeholder="Enter display name" class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#1d64d8] focus:outline-none" />
            </div>
            <div>
              <label for="mp-details-mobile-input" class="block text-[11px] font-bold uppercase tracking-[0.06em] text-slate-600 mb-1.5">Mobile No.</label>
              <input id="mp-details-mobile-input" type="tel" inputmode="numeric" maxlength="14" value="${esc(enforceMobilePrefix91(draft.mobile ?? initialMobilePrefixed))}" ${isBusy ? "disabled" : ""} placeholder="+91 9876543210" class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#1d64d8] focus:outline-none" />
            </div>
            <div>
              <label for="mp-email-input" class="block text-[11px] font-bold uppercase tracking-[0.06em] text-slate-600 mb-1.5">Email ID <span class="text-red-500" aria-hidden="true">*</span></label>
              <input id="mp-email-input" type="email" required aria-required="true" value="${esc(draft.email ?? resolvedEmail)}" ${isBusy ? "disabled" : ""} placeholder="name@example.com" class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#1d64d8] focus:outline-none" />
            </div>
            <div class="flex flex-wrap items-center gap-2.5 pt-1">
              <button type="submit" id="mp-save-details-btn" ${isBusy ? "disabled" : ""} class="rounded-xl bg-[#1d64d8] hover:bg-[#1e40af] disabled:opacity-60 text-white font-semibold text-xs sm:text-sm py-2.5 px-6 cursor-pointer transition">${isBusy ? "Saving..." : "Save Details"}</button>
            </div>
            ${
              otpState.pending
                ? `
              <div id="mp-email-otp-section" class="mt-2 rounded-xl border border-blue-200 bg-blue-50/75 p-4 space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                  <p class="text-xs font-semibold text-slate-800">Verify New Email ID</p>
                  <span class="text-[11px] text-slate-500">Valid for 5 min</span>
                </div>
                <p class="text-xs text-slate-600">Enter the 6-digit OTP sent to <span class="font-mono font-semibold text-slate-800">${esc(otpState.targetEmail)}</span>.</p>
                <div class="flex gap-2">
                  <input id="mp-email-otp-input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" value="${esc(otpState.otp || "")}" ${isBusy ? "disabled" : ""} placeholder="Enter 6-digit OTP" class="flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-[0.2em] focus:border-[#1d64d8] focus:outline-none" />
                  <button type="button" id="mp-verify-email-otp-btn" ${isBusy ? "disabled" : ""} class="shrink-0 rounded-xl bg-[#1d64d8] hover:bg-[#1e40af] disabled:opacity-60 text-white font-semibold text-xs sm:text-sm py-2.5 px-4 cursor-pointer whitespace-nowrap">${otpState.busy ? "Verifying..." : "Verify OTP"}</button>
                </div>
                <div class="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>${Number(otpState.remainingToday || 0) > 0 ? `${otpState.remainingToday} OTP request${otpState.remainingToday === 1 ? "" : "s"} left today` : "Daily limit of 5 OTPs reached for this Gmail."}</span>
                  <div class="flex items-center gap-3">
                    ${Number(otpState.remainingToday || 0) > 0 ? `<button type="button" id="mp-resend-email-otp-btn" ${isBusy ? "disabled" : ""} class="font-semibold text-[#1d64d8] hover:underline cursor-pointer">Resend OTP</button>` : ""}
                    <button type="button" id="mp-cancel-email-otp-btn" ${isBusy ? "disabled" : ""} class="font-semibold text-slate-500 hover:underline cursor-pointer">Cancel</button>
                  </div>
                </div>
              </div>
            `
                : ""
            }
          </form>
        `;
      } else if (act === "password") {
        const cpDraft = state.passwordDraft || createInitialPasswordDraft();
        const cpEval = evaluateChangePasswordInputs(cpDraft);
        const cpVis = resolvePasswordFieldVisibility(cpDraft);
        const cpCurrentType = cpVis.showCurrent ? "text" : "password";
        const cpNewType = cpVis.showNew ? "text" : "password";
        const cpConfirmType = cpVis.showConfirm ? "text" : "password";
        const eyeShowSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>`;
        const eyeHideSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>`;
        const saveDisabled = Boolean(state.passwordFeedback.busy || !cpEval.canSave);
        subPageBodyHtml = `
          <form id="change-password-form" class="space-y-4">
            <div>
              <label for="cp-current" class="block text-[11px] font-bold uppercase tracking-[0.06em] text-slate-600 mb-1.5">Current Password <span class="text-red-500" aria-hidden="true">*</span></label>
              <div class="relative">
                <input id="cp-current" type="${cpCurrentType}" required aria-required="true" value="${esc(cpDraft.currentPass || "")}" autocomplete="current-password" placeholder="Enter current password" class="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 text-sm focus:border-[#1d64d8] focus:outline-none" />
                <button type="button" id="cp-toggle-current" aria-label="${cpVis.showCurrent ? "Hide current password" : "Show current password"}" aria-pressed="${cpVis.showCurrent ? "true" : "false"}" class="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer focus:outline-none">
                  ${cpVis.showCurrent ? eyeHideSvg : eyeShowSvg}
                </button>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label for="cp-new" class="block text-[11px] font-bold uppercase tracking-[0.06em] text-slate-600 mb-1.5">New Password <span class="text-red-500" aria-hidden="true">*</span></label>
                <div class="relative">
                  <input id="cp-new" type="${cpNewType}" required aria-required="true" minlength="6" maxlength="20" value="${esc(cpDraft.newPass || "")}" autocomplete="new-password" placeholder="6–20 characters" class="w-full rounded-xl border ${cpEval.lengthError ? "border-red-400 focus:border-red-500" : "border-slate-300 focus:border-[#1d64d8]"} bg-white pl-3.5 pr-10 py-2.5 text-sm focus:outline-none" />
                  <button type="button" id="cp-toggle-new" aria-label="${cpVis.showNew ? "Hide new password" : "Show new password"}" aria-pressed="${cpVis.showNew ? "true" : "false"}" class="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer focus:outline-none">
                    ${cpVis.showNew ? eyeHideSvg : eyeShowSvg}
                  </button>
                </div>
              </div>
              <div>
                <label for="cp-confirm" class="block text-[11px] font-bold uppercase tracking-[0.06em] text-slate-600 mb-1.5">Confirm New Password <span class="text-red-500" aria-hidden="true">*</span></label>
                <div class="relative">
                  <input id="cp-confirm" type="${cpConfirmType}" required aria-required="true" minlength="6" maxlength="20" value="${esc(cpDraft.confirmPass || "")}" autocomplete="new-password" placeholder="Re-enter new password" class="w-full rounded-xl border ${cpEval.matchError ? "border-red-400 focus:border-red-500" : "border-slate-300 focus:border-[#1d64d8]"} bg-white pl-3.5 pr-10 py-2.5 text-sm focus:outline-none" />
                  <button type="button" id="cp-toggle-confirm" aria-label="${cpVis.showConfirm ? "Hide confirm password" : "Show confirm password"}" aria-pressed="${cpVis.showConfirm ? "true" : "false"}" class="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer focus:outline-none">
                    ${cpVis.showConfirm ? eyeHideSvg : eyeShowSvg}
                  </button>
                </div>
              </div>
            </div>
            <p id="cp-length-error" role="alert" class="text-xs font-medium text-red-600 ${cpEval.lengthError ? "" : "hidden"}">${esc(cpEval.lengthError)}</p>
            <p id="cp-match-error" role="alert" class="text-xs font-medium text-red-600 ${cpEval.matchError ? "" : "hidden"}">${esc(cpEval.matchError)}</p>
            <div class="flex flex-wrap items-center gap-2.5 pt-1">
              <button type="submit" id="cp-save-btn" ${saveDisabled ? "disabled" : ""} class="rounded-xl bg-[#1d64d8] hover:bg-[#1e40af] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-xs sm:text-sm py-2.5 px-6 cursor-pointer transition">${state.passwordFeedback.busy ? "Saving..." : "Save Password"}</button>
            </div>
          </form>
        `;
      } else if (act === "theme") {
        const checkSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
        subPageBodyHtml = `
          <div class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              ${themes
                .map((t) => {
                  const isSelected = state.theme === t.key;
                  return `
                <button type="button" data-select-theme="${t.key}" aria-pressed="${isSelected ? "true" : "false"}" class="kh-theme-option ${isSelected ? "kh-theme-option-active" : ""}">
                  <div class="flex items-center gap-3 min-w-0">
                    <span class="kh-theme-option-icon ${t.iconTone}">
                      ${t.icon}
                    </span>
                    <div class="min-w-0 text-left">
                      <span class="block text-sm font-bold leading-tight truncate kh-theme-option-title">${esc(t.label)}</span>
                      <span class="block text-[11px] mt-0.5 truncate kh-theme-option-hint">${esc(t.hint)}</span>
                    </div>
                  </div>
                  <span class="kh-theme-option-indicator" aria-hidden="true">
                    ${isSelected ? checkSvg : ""}
                  </span>
                </button>
              `;
                })
                .join("")}
            </div>
          </div>
        `;
      }

      return `
        <div class="kh-ro-shell space-y-3.5">
          <div class="kh-ro-topbar flex flex-wrap items-center justify-between gap-2.5">
            <div class="flex flex-wrap items-center gap-2 min-w-0">
              <button type="button" data-profile-action="" class="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-semibold text-[#1d64d8] hover:underline cursor-pointer whitespace-nowrap">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>
                <span>Back to Profile</span>
              </button>
              <span class="text-slate-300 select-none">|</span>
              <span class="text-xs sm:text-[13px] font-bold text-slate-900 truncate">${esc(pageMeta.title)}</span>
            </div>
          </div>

          <section class="kh-ro-card space-y-4">
            <div class="flex items-center gap-3 pb-3 border-b border-slate-100">
              <span class="kh-profile-icon-tile ${pageMeta.iconBg}">
                ${
                  act === "email"
                    ? `<svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`
                    : act === "password"
                    ? `<svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/></svg>`
                    : `<svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>`
                }
              </span>
              <h3 class="font-display text-base font-bold text-slate-900">${esc(pageMeta.title)}</h3>
            </div>
            ${act !== "theme" && fb.error ? `<div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 font-medium">${esc(fb.error)}</div>` : ""}
            ${act !== "theme" && fb.success ? `<div role="status" class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 font-medium">${esc(fb.success)}</div>` : ""}
            ${subPageBodyHtml}
          </section>
        </div>
      `;
    }

    // Screen 1: Profile & Settings (full-width header + left/right columns on desktop, stacked on mobile)
    const rawProfilePhotoUrl = resolveRenterPhotoUrl({
      session: s,
      flat: f,
      renterDocs: state.renterDocs,
    });
    const profilePhotoUrl = normalizeDriveUrl(rawProfilePhotoUrl);
    const profilePhotoFallbacks = profilePhotoUrl
      ? getDriveImageFallbackUrls(rawProfilePhotoUrl)
      : [];

    return `
      <div class="kh-profile-shell">
        <!-- Section 1: Blue Profile & Settings Header + Avatar Card -->
        <section class="kh-profile-hero-card">
          <div class="kh-profile-blue-banner">
            <h2 class="font-display text-xl sm:text-[22px] font-bold tracking-tight text-white">Profile &amp; Settings</h2>
          </div>
          <div class="px-5 py-4 flex items-center gap-3.5 bg-white">
            <div class="kh-profile-avatar-circle">${
              profilePhotoUrl
                ? `<img src="${esc(profilePhotoUrl)}" alt="${esc(displayName)}" referrerpolicy="no-referrer" decoding="async" data-chat-img="1" data-fallbacks="${esc(JSON.stringify(profilePhotoFallbacks))}" data-fallback-idx="0" class="h-full w-full object-cover block" /><span data-chat-img-fallback="1" class="hidden">${esc(initials)}</span>`
                : esc(initials)
            }</div>
            <div class="min-w-0">
              <p class="font-display text-[15px] font-bold text-slate-900 truncate">${esc(displayName)}</p>
              <p class="text-xs text-slate-500 truncate mt-0.5">${esc(displayEmail)}</p>
            </div>
          </div>
        </section>

        <!-- Section 2: APP & PREFERENCES -->
        <section class="space-y-2.5">
          <p class="kh-profile-group-label">APP &amp; PREFERENCES</p>
          <div class="space-y-2.5">
            <button type="button" data-profile-action="record-kyc" class="kh-profile-menu-row">
              <div class="flex items-center gap-3 min-w-0">
                <span class="kh-profile-icon-tile bg-[#2563eb]">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6"/><path d="M9 16h4"/></svg>
                </span>
                <span class="text-sm font-semibold text-slate-900 truncate">Admin Record</span>
              </div>
              ${chevronSvg}
            </button>

            <button type="button" data-profile-action="record-rent" class="kh-profile-menu-row">
              <div class="flex items-center gap-3 min-w-0">
                <span class="kh-profile-icon-tile bg-[#3b82f6]">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h5"/></svg>
                </span>
                <span class="text-sm font-semibold text-slate-900 truncate">Rent &amp; Utility Details</span>
              </div>
              ${chevronSvg}
            </button>

            <button type="button" data-profile-action="record-flat" class="kh-profile-menu-row">
              <div class="flex items-center gap-3 min-w-0">
                <span class="kh-profile-icon-tile bg-[#4f67d8]">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
                </span>
                <span class="text-sm font-semibold text-slate-900 truncate">Flat &amp; Inventory Info</span>
              </div>
              ${chevronSvg}
            </button>
          </div>
        </section>

        <!-- Section 3: ACCOUNT & SECURITY -->
        <section class="space-y-2.5">
          <p class="kh-profile-group-label">ACCOUNT &amp; SECURITY</p>
          <div class="space-y-2.5">
            <button type="button" data-profile-action="email" class="kh-profile-menu-row">
              <div class="flex items-center gap-3 min-w-0">
                <span class="kh-profile-icon-tile bg-[#38bdf8]">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                </span>
                <span class="text-sm font-semibold text-slate-900 truncate">Change Personal Details</span>
              </div>
              ${chevronSvg}
            </button>

            <button type="button" data-profile-action="password" class="kh-profile-menu-row">
              <div class="flex items-center gap-3 min-w-0">
                <span class="kh-profile-icon-tile bg-[#f5b041]">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/></svg>
                </span>
                <span class="text-sm font-semibold text-slate-900 truncate">Change Password</span>
              </div>
              ${chevronSvg}
            </button>

            <button type="button" data-profile-action="theme" class="kh-profile-menu-row">
              <div class="flex items-center gap-3 min-w-0">
                <span class="kh-profile-icon-tile bg-[#2aa69a]">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>
                </span>
                <span class="text-sm font-semibold text-slate-900 truncate">Change Theme</span>
              </div>
              ${chevronSvg}
            </button>
          </div>

          <div class="pt-3">
            <button type="button" data-action="logout" class="kh-profile-logout-btn">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>
              <span>Log Out This Device</span>
            </button>
          </div>
        </section>
      </div>
    `;
  }

  if (state.activeTab === "maintenance") {
    return renderMaintenanceTab(s);
  }

  return "";
}

/* ======================================================================
 * MODAL & DRAWER OVERLAYS (RECEIPT, CHAT, NOTICES, CONTACT, LIGHTBOX)
 * ==================================================================== */
export function renderManageProfileCard({ isModal = false } = {}) {
  const s = state.session;
  const displayName = s.name || state.flat?.renterName || "Renter";
  const displayEmail = s.email || "Not set";
  const initials = getInitials(displayName);
  const act = state.profileAction;
  const fb = act === "password" ? state.passwordFeedback : state.profileFeedback;
  const themes = [
    {
      key: "dark",
      label: "Dark Mode",
      icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
    },
    {
      key: "light",
      label: "White Mode",
      icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`,
    },
    {
      key: "system",
      label: "System",
      icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>`,
    },
  ];

  let panelHtml = "";
  if (act === "name") {
    panelHtml = `
      <form id="mp-name-form" class="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
        <div class="flex items-center justify-between">
          <h3 class="font-display text-sm font-bold text-slate-900">Change Name</h3>
          <button type="button" data-profile-action="" class="text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer">Close</button>
        </div>
        <div>
          <label for="mp-name-input" class="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Full Name</label>
          <input id="mp-name-input" type="text" required value="${esc(displayName)}" placeholder="Enter your full name" class="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20" />
        </div>
        <button type="submit" ${state.profileFeedback.busy ? "disabled" : ""} class="w-full sm:w-auto rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-semibold text-sm py-2.5 px-5 transition cursor-pointer">
          ${state.profileFeedback.busy ? "Saving..." : "Save Name"}
        </button>
      </form>
    `;
  } else if (act === "password") {
    const cpDraft = state.passwordDraft || createInitialPasswordDraft();
    const cpEval = evaluateChangePasswordInputs(cpDraft);
    const cpVis = resolvePasswordFieldVisibility(cpDraft);
    const cpCurrentType = cpVis.showCurrent ? "text" : "password";
    const cpNewType = cpVis.showNew ? "text" : "password";
    const cpConfirmType = cpVis.showConfirm ? "text" : "password";
    const eyeShowSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>`;
    const eyeHideSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>`;
    const saveDisabled = Boolean(state.passwordFeedback.busy || !cpEval.canSave);
    panelHtml = `
      <form id="change-password-form" class="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
        <div class="flex items-center justify-between">
          <h3 class="font-display text-sm font-bold text-slate-900">Change Password</h3>
          <button type="button" data-profile-action="" class="text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer">Close</button>
        </div>
        <div>
          <label for="cp-current" class="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Current Password</label>
          <input id="cp-current" type="${cpCurrentType}" required value="${esc(cpDraft.currentPass || "")}" autocomplete="current-password" placeholder="Enter your current password" class="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20" />
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label for="cp-new" class="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">New Password</label>
            <div class="relative">
              <input id="cp-new" type="${cpNewType}" required minlength="6" maxlength="20" value="${esc(cpDraft.newPass || "")}" autocomplete="new-password" placeholder="6–20 characters" class="w-full rounded-lg border ${cpEval.lengthError ? "border-red-400 focus:border-red-500" : "border-slate-300 focus:border-[#0F766E]"} bg-white pl-3.5 pr-10 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20" />
              <button type="button" id="cp-toggle-new" aria-label="${cpVis.showNew ? "Hide new password" : "Show new password"}" aria-pressed="${cpVis.showNew ? "true" : "false"}" class="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer focus:outline-none">
                ${cpVis.showNew ? eyeHideSvg : eyeShowSvg}
              </button>
            </div>
          </div>
          <div>
            <label for="cp-confirm" class="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Confirm Password</label>
            <div class="relative">
              <input id="cp-confirm" type="${cpConfirmType}" required minlength="6" maxlength="20" value="${esc(cpDraft.confirmPass || "")}" autocomplete="new-password" placeholder="Re-enter password" class="w-full rounded-lg border ${cpEval.matchError ? "border-red-400 focus:border-red-500" : "border-slate-300 focus:border-[#0F766E]"} bg-white pl-3.5 pr-10 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20" />
              <button type="button" id="cp-toggle-confirm" aria-label="${cpVis.showConfirm ? "Hide confirm password" : "Show confirm password"}" aria-pressed="${cpVis.showConfirm ? "true" : "false"}" class="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer focus:outline-none">
                ${cpVis.showConfirm ? eyeHideSvg : eyeShowSvg}
              </button>
            </div>
          </div>
        </div>
        <p id="cp-length-error" role="alert" class="text-xs font-medium text-red-600 ${cpEval.lengthError ? "" : "hidden"}">${esc(cpEval.lengthError)}</p>
        <p id="cp-match-error" role="alert" class="text-xs font-medium text-red-600 ${cpEval.matchError ? "" : "hidden"}">${esc(cpEval.matchError)}</p>
        <label class="inline-flex items-center gap-2 text-xs text-slate-600 select-none cursor-pointer">
          <input id="cp-toggle-show" type="checkbox" ${cpVis.allVisible ? "checked" : ""} class="rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]" />
          <span>Show passwords</span>
        </label>
        <div>
          <button type="submit" id="cp-save-btn" ${saveDisabled ? "disabled" : ""} class="w-full sm:w-auto rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm py-2.5 px-5 transition cursor-pointer">
            ${state.passwordFeedback.busy ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    `;
  } else if (act === "theme") {
    panelHtml = `
      <div class="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="font-display text-sm font-bold text-slate-900">Change Theme</h3>
          <button type="button" data-profile-action="" class="text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer">Close</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          ${themes
            .map(
              (t) => `
            <button type="button" data-select-theme="${t.key}" class="flex items-center justify-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer ${state.theme === t.key ? "border-[#0F766E] bg-[#0F766E] text-white shadow-xs" : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"}">
              ${t.icon}
              <span>${esc(t.label)}</span>
            </button>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  const closeBtnHtml = isModal
    ? `<button type="button" data-close-overlay="profile-modal" aria-label="Close Renter Profile" class="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white flex items-center justify-center transition cursor-pointer"><svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>`
    : `<button type="button" data-tab="dashboard" aria-label="Back to Dashboard" class="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white flex items-center justify-center transition cursor-pointer"><svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>`;

  return `
    <section class="rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
      <div class="h-1 w-full bg-gradient-to-r from-[#06B6D4] via-[#2563EB] to-[#F59E0B]"></div>
      <div class="profile-banner-grid h-32 sm:h-36 px-6 pt-5 flex items-start justify-between">
        <p class="font-display text-sm font-semibold text-white/95 tracking-wide">Renter Profile</p>
        ${closeBtnHtml}
      </div>

      <div class="px-6 pb-6">
        <div class="flex items-end justify-between gap-4">
          <div class="-mt-12 relative h-24 w-24 rounded-2xl border-4 border-white bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] shadow-md flex items-center justify-center shrink-0">
            <span class="font-display text-3xl font-bold text-white tracking-tight">${esc(initials)}</span>
            <span class="absolute -bottom-1.5 -right-1.5 h-7 w-7 rounded-full bg-[#10B981] border-2 border-white flex items-center justify-center text-white shadow-sm" title="Verified Active">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>
            </span>
          </div>
          <div class="text-right pt-2">
            <p class="text-xs font-medium text-slate-500">Account ID</p>
            <p class="font-mono text-sm font-bold text-slate-900 mt-0.5">${esc(s.uniqueId)}</p>
          </div>
        </div>

        <div class="mt-4">
          <h2 class="font-display text-2xl font-bold text-slate-900">${esc(displayName)}</h2>
          <div class="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <span class="font-mono font-medium text-[#0284C7]">ID: ${esc(s.uniqueId)}</span>
            <span class="text-slate-300">&middot;</span>
            <span class="text-slate-600 font-medium">Renter</span>
            <span class="text-slate-300">&middot;</span>
            <span class="font-medium text-[#059669]">Verified Active</span>
          </div>
          <div class="mt-2.5 flex items-center gap-2 text-sm text-slate-500">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-[#0284C7] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
            <span class="truncate">${esc(displayEmail)}</span>
          </div>
        </div>

        <div class="mt-7">
          <p class="text-xs font-semibold text-slate-500 tracking-wide mb-3">Account &amp; Preferences</p>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button type="button" data-profile-action="name" class="rounded-xl border px-4 py-3.5 flex items-center gap-3 text-sm font-semibold text-slate-800 transition cursor-pointer text-left ${act === "name" ? "border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/15" : "border-slate-200 bg-white hover:bg-slate-50"}">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-[#0284C7] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>
              <span>Change Name</span>
            </button>
            <button type="button" data-profile-action="password" class="rounded-xl border px-4 py-3.5 flex items-center gap-3 text-sm font-semibold text-slate-800 transition cursor-pointer text-left ${act === "password" ? "border-amber-500 bg-amber-50/50 ring-2 ring-amber-500/15" : "border-slate-200 bg-white hover:bg-slate-50"}">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-[#D97706] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/></svg>
              <span>Change Password</span>
            </button>
            <button type="button" data-profile-action="theme" class="rounded-xl border px-4 py-3.5 flex items-center gap-3 text-sm font-semibold text-slate-800 transition cursor-pointer text-left ${act === "theme" ? "border-teal-500 bg-teal-50/50 ring-2 ring-teal-500/15" : "border-slate-200 bg-white hover:bg-slate-50"}">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-[#0D9488] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>
              <span>Change Theme</span>
            </button>
          </div>
        </div>

        ${fb.error ? `<div role="alert" class="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 font-medium">${esc(fb.error)}</div>` : ""}
        ${fb.success ? `<div role="status" class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 font-medium">${esc(fb.success)}</div>` : ""}
        ${panelHtml}
      </div>

      <div class="px-6 py-4 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-slate-600">Signed in with ID <span class="font-mono font-semibold text-slate-800">${esc(s.uniqueId)}</span></p>
        <button type="button" data-action="logout" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-red-200 bg-red-50/70 hover:bg-red-100 text-red-600 text-sm font-semibold transition cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>
          <span>Logout</span>
        </button>
      </div>
    </section>
  `;
}

export function renderOverlays() {
  let html = "";

  // Receipt Modal
  if (state.selectedReceipt) {
    const b = state.selectedReceipt;
    const upiId = b.upiId || state.property?.upiId || "";
    const billMonthYear = formatBillMonthYear(b);
    const rs = computeReceiptSummary(b, state.property, state.flat);
    const upiUri = buildUpiUri(
      upiId,
      b.upiDisplayName || state.property?.upiDisplayName || b.propertyName || "KirayaHub",
      rs.payableAmount > 0 ? rs.payableAmount : rs.grandTotal,
      `Rent ${billMonthYear}`
    );

    const apartmentIllustrationSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 116 96" class="h-20 w-24 sm:h-[86px] sm:w-[104px] shrink-0" aria-hidden="true">
        <!-- Ground line -->
        <rect x="6" y="88" width="104" height="4" rx="2" fill="#4aaea8" opacity="0.55"/>
        <!-- Left tree -->
        <rect x="13" y="76" width="3" height="12" rx="1" fill="#0d2930"/>
        <ellipse cx="14.5" cy="70" rx="6.5" ry="9" fill="#52b788" stroke="#0d2930" stroke-width="2"/>
        <!-- Right tree -->
        <rect x="99" y="76" width="3" height="12" rx="1" fill="#0d2930"/>
        <ellipse cx="100.5" cy="71" rx="5.5" ry="8.5" fill="#52b788" stroke="#0d2930" stroke-width="2"/>
        <!-- Left coral wing -->
        <rect x="20" y="23" width="22" height="65" rx="2" fill="#e9785c" stroke="#0d2930" stroke-width="2.2"/>
        <rect x="20" y="20" width="24" height="5" rx="1.5" fill="#f4b393" stroke="#0d2930" stroke-width="2"/>
        <g fill="#f8fafc" stroke="#0d2930" stroke-width="1.8">
          <rect x="25" y="30" width="12" height="8" rx="1.2"/>
          <rect x="25" y="42" width="12" height="8" rx="1.2"/>
          <rect x="25" y="54" width="12" height="8" rx="1.2"/>
          <rect x="25" y="66" width="12" height="8" rx="1.2"/>
          <rect x="26" y="77" width="10" height="7" rx="1.2"/>
        </g>
        <!-- Main center tower -->
        <rect x="42" y="12" width="36" height="76" rx="2" fill="#f1f8f7" stroke="#0d2930" stroke-width="2.2"/>
        <rect x="39" y="9" width="42" height="5.5" rx="1.5" fill="#7fd3cc" stroke="#0d2930" stroke-width="2"/>
        <!-- Center tower windows -->
        <g fill="#9adbd5" stroke="#0d2930" stroke-width="1.8">
          <rect x="48" y="20" width="9" height="10" rx="1.2"/>
          <rect x="63" y="20" width="9" height="10" rx="1.2"/>
          <rect x="48" y="34" width="9" height="10" rx="1.2"/>
          <rect x="63" y="34" width="9" height="10" rx="1.2"/>
          <rect x="48" y="48" width="9" height="10" rx="1.2"/>
          <rect x="63" y="48" width="9" height="10" rx="1.2"/>
          <rect x="48" y="62" width="9" height="10" rx="1.2"/>
          <rect x="63" y="62" width="9" height="10" rx="1.2"/>
        </g>
        <!-- Ground floor doorway -->
        <rect x="52" y="75" width="16" height="13" rx="1.5" fill="#67bfb8" stroke="#0d2930" stroke-width="2"/>
        <line x1="60" y1="75" x2="60" y2="88" stroke="#0d2930" stroke-width="1.8"/>
        <!-- Right warm tan wing -->
        <rect x="78" y="26" width="17" height="62" rx="2" fill="#f3c58b" stroke="#0d2930" stroke-width="2.2"/>
        <rect x="77" y="23" width="19" height="4.5" rx="1.2" fill="#7fd3cc" stroke="#0d2930" stroke-width="1.8"/>
        <g fill="#e7f5f4" stroke="#0d2930" stroke-width="1.7">
          <rect x="83" y="33" width="7" height="9" rx="1"/>
          <rect x="83" y="46" width="7" height="9" rx="1"/>
          <rect x="83" y="59" width="7" height="9" rx="1"/>
          <rect x="83" y="72" width="7" height="10" rx="1"/>
        </g>
      </svg>
    `;

    const chargeRows = [
      {
        title: "Base Monthly Rent",
        sub: `Fixed flat rent for ${billMonthYear}`,
        amount: formatINR(rs.baseRent),
        amountClass: "kh-receipt-ink",
        bg: "#f28b42",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M11.47 3.841a.75.75 0 0 1 1.06 0l8.69 8.69a.75.75 0 1 0 1.06-1.061l-8.689-8.69a2.25 2.25 0 0 0-3.182 0l-8.69 8.69a.75.75 0 1 0 1.061 1.06l8.69-8.689Z"/><path d="m12 5.432 8.159 8.159c.03.03.06.058.091.086v6.198c0 1.035-.84 1.875-1.875 1.875H15a.75.75 0 0 1-.75-.75v-4.5a.75.75 0 0 0-.75-.75h-3a.75.75 0 0 0-.75.75V21a.75.75 0 0 1-.75.75H5.625a1.875 1.875 0 0 1-1.875-1.875v-6.198a2.29 2.29 0 0 0 .091-.086L12 5.432Z"/></svg>`,
      },
      {
        title: "Electricity",
        sub: rs.elecSubline,
        amount: formatINR(rs.elecCharge),
        amountClass: "kh-receipt-ink",
        bg: "#f7c42d",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5 text-white" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z" clip-rule="evenodd"/></svg>`,
      },
      {
        title: "PNG Gas",
        sub: rs.pngSubline,
        amount: formatINR(rs.pngCharge),
        amountClass: "kh-receipt-ink",
        bg: "#3982f6",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5 text-white" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M12.963 2.286a.75.75 0 0 0-1.071-.136 9.742 9.742 0 0 0-3.539 6.176 7.547 7.547 0 0 1-1.705-1.715.75.75 0 0 0-1.152-.082A9 9 0 1 0 15.68 4.534a7.46 7.46 0 0 1-2.717-2.248ZM15.75 14.25a3.75 3.75 0 1 1-7.313-1.172c.628.465 1.35.81 2.133 1a5.99 5.99 0 0 1 1.925-3.546 3.75 3.75 0 0 1 3.255 3.718Z" clip-rule="evenodd"/></svg>`,
      },
      {
        title: "Water",
        sub: rs.waterSubline,
        amount: formatINR(rs.waterCharge),
        amountClass: "kh-receipt-ink",
        bg: "#21b5ce",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.25c-1.8 2.45-6.75 7.9-6.75 12a6.75 6.75 0 1 0 13.5 0c0-4.1-4.95-9.55-6.75-12Zm-2.62 12.6a.75.75 0 0 1 .93.51 2.63 2.63 0 0 0 2.52 1.89.75.75 0 0 1 0 1.5 4.13 4.13 0 0 1-3.96-2.97.75.75 0 0 1 .51-.93Z"/></svg>`,
      },
      {
        title: "Additional Charge / Late Fee",
        sub: rs.additionalNote,
        amount: formatINR(rs.additionalCharge),
        amountClass: "kh-receipt-ink",
        bg: "#9365ef",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5 text-white" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25ZM12.75 6a.75.75 0 0 0-1.5 0v6c0 .414.336.75.75.75h4.5a.75.75 0 0 0 0-1.5h-3.75V6Z" clip-rule="evenodd"/></svg>`,
      },
      {
        title: "Carry-Forward Balance",
        sub: "Carried forward from prior month",
        amount: rs.carryForward > 0 ? `+${formatINR(rs.carryForward)}` : formatINR(rs.carryForward),
        amountClass: rs.carryForward > 0 ? "text-[#e14d5c]" : "kh-receipt-ink",
        bg: "#ee4e64",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>`,
      },
    ];

    if (rs.paidAmount > 0) {
      const paidDateLabel = resolveBillPaymentDateLabel(b, state.myUtrs);
      chargeRows.push({
        title: "Amount Paid",
        sub: "Verified payments credited",
        amount: `-${formatINR(rs.paidAmount)}`,
        amountSub: paidDateLabel || "",
        amountClass: "text-[#15803d]",
        bg: "#16a34a",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
      });
    }

    const upiLogoSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 94 30" class="h-6 w-auto mx-auto" aria-label="UPI">
        <text x="4" y="23" font-family="DM Sans, Arial, sans-serif" font-style="italic" font-weight="800" font-size="25" letter-spacing="0.5" fill="#6b7280">UPI</text>
        <polygon points="62,4 75,15 62,26 67,15" fill="#f37021"/>
        <polygon points="72,4 85,15 72,26 77,15" fill="#098e46"/>
      </svg>
    `;

    html += `
      <div class="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-3 overflow-y-auto" data-close-overlay="receipt">
        <div class="kh-receipt-modal-shell w-full max-w-[750px] shadow-2xl overflow-hidden my-auto" onclick="event.stopPropagation()">
          <!-- Compact Close Action Bar -->
          <div class="no-print kh-receipt-toolbar px-4 sm:px-5 py-2 flex justify-between items-center gap-3">
            <span class="font-display text-xs sm:text-sm font-semibold tracking-wide text-teal-50 truncate">Rent Receipt &middot; ${esc(billMonthYear)}</span>
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" data-close-overlay="receipt" aria-label="Close receipt" title="Close" class="group h-9 w-9 rounded-full inline-flex items-center justify-center bg-gradient-to-br from-white/20 to-teal-300/10 hover:from-teal-400/35 hover:to-emerald-300/20 border border-white/25 hover:border-teal-200/60 text-teal-50 hover:text-white shadow-[0_2px_10px_rgba(0,0,0,0.28)] hover:shadow-[0_0_16px_rgba(45,212,191,0.35)] backdrop-blur-sm transition-all duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-300/70 cursor-pointer shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 transition-transform duration-200 group-hover:rotate-90" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>
          </div>

          <!-- Printable Statement Sheet -->
          <div id="printable-receipt-sheet" class="kh-receipt-sheet max-h-[90vh] overflow-y-auto">
            <!-- 1. Dark Teal Header Banner -->
            <div class="kh-receipt-header px-5 sm:px-6 py-4 sm:py-[18px]">
              <div class="kh-receipt-header-dots" aria-hidden="true"></div>
              <div class="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                <div class="flex items-center gap-3.5 min-w-0">
                  ${apartmentIllustrationSvg}
                  <div class="min-w-0">
                    <h2 class="font-display text-xl sm:text-[25px] font-extrabold tracking-tight leading-[1.06] text-white uppercase">
                      MONTHLY RENT<br/>STATEMENT
                    </h2>
                    <div class="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg kh-receipt-id-chip text-xs font-semibold">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0 text-teal-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h5"/></svg>
                      <span class="font-mono">Receipt: #${esc(b.id)}</span>
                    </div>
                  </div>
                </div>

                <div class="flex flex-row sm:flex-col items-start sm:items-end justify-between gap-2 shrink-0 sm:text-right">
                  <div>
                    <span class="kh-receipt-month-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-xl font-display text-xs sm:text-[13px] font-extrabold uppercase tracking-wide whitespace-nowrap">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="4" rx="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>
                      <span>${esc(billMonthYear.toUpperCase())}</span>
                    </span>
                    <p class="mt-1 text-xs font-medium text-teal-100/95 tabular-nums">Issued Date: ${esc(rs.issuedDate)}</p>
                  </div>
                </div>
              </div>
            </div>

            <!-- Statement Body -->
            <div class="px-4 sm:px-5 py-3.5 space-y-3">
              <!-- 2. Tenant / Account Status / Payment Mode Strip -->
              <div class="kh-receipt-summary-bar rounded-2xl px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-0 sm:divide-x sm:divide-slate-200/80">
                <div class="flex items-center gap-3 sm:pr-4 min-w-0">
                  <div class="h-9 w-9 rounded-full bg-[#e4f3f2] flex items-center justify-center shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <circle cx="12" cy="8.2" r="3.6" fill="#4b5563"/>
                      <path d="M5.2 19.2c1.1-3.2 3.8-4.7 6.8-4.7s5.7 1.5 6.8 4.7" fill="#0f766e"/>
                    </svg>
                  </div>
                  <div class="min-w-0">
                    <p class="text-[10.5px] font-semibold uppercase tracking-wider kh-receipt-muted">Tenant:</p>
                    <p class="font-display text-sm sm:text-[15px] font-bold kh-receipt-ink truncate">${esc(b.renterName || state.session?.name || "Renter")}</p>
                  </div>
                </div>

                <div class="flex items-center gap-3 sm:px-4 min-w-0">
                  <div class="h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${rs.settled ? "bg-[#e7f7ee]" : "bg-[#fdecec]"}">
                    ${
                      rs.settled
                        ? `<span class="h-5 w-5 rounded-full bg-[#16a34a] text-white inline-flex items-center justify-center"><svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>`
                        : `<span class="h-5 w-5 rounded-full bg-[#eb4d5e] text-white inline-flex items-center justify-center font-bold text-xs">!</span>`
                    }
                  </div>
                  <div class="min-w-0">
                    <p class="text-[11px] font-medium kh-receipt-muted">Account Status:</p>
                    <span class="mt-0.5 inline-block px-2.5 py-0.5 rounded-md text-xs font-bold text-white whitespace-nowrap ${rs.settled ? "bg-[#16a34a]" : "bg-[#eb4d5e]"}">
                      ${rs.settled ? "Settled" : "Balance Due"}
                    </span>
                  </div>
                </div>

                <div class="flex items-center gap-3 sm:pl-4 min-w-0">
                  <div class="h-9 w-9 rounded-xl bg-[#e4f4f2] flex items-center justify-center shrink-0 text-[#127973]">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h12A2.5 2.5 0 0 1 20 7.5V9h-4.5a3 3 0 0 0 0 6H20v1.5a2.5 2.5 0 0 1-2.5 2.5h-12A2.5 2.5 0 0 1 3 16.5v-9Z"/>
                      <path d="M15.5 10.5H21a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1h-5.5a1.5 1.5 0 0 1 0-3Z" opacity="0.72"/>
                    </svg>
                  </div>
                  <div class="min-w-0">
                    <p class="text-[11px] font-medium kh-receipt-muted">Payment Mode:</p>
                    <p class="text-sm font-bold kh-receipt-ink truncate">${esc(rs.paymentMode)}</p>
                  </div>
                </div>
              </div>

              <!-- 3. Signature Amount Payable Ribbon Banner -->
              <div class="kh-receipt-ribbon-wrap">
                <div class="kh-receipt-ribbon-tail-left" aria-hidden="true"></div>
                <div class="kh-receipt-ribbon-tail-right" aria-hidden="true"></div>
                <div class="kh-receipt-ribbon-border">
                  <div class="kh-receipt-ribbon-inner px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div>
                      <p class="font-display text-lg sm:text-[21px] font-extrabold uppercase tracking-tight leading-[1.1] ${rs.settled ? "text-[#137333]" : "text-[#0e5157]"}">
                        ${rs.settled ? "BALANCE<br/>SETTLED" : "AMOUNT<br/>PAYABLE NOW"}
                      </p>
                    </div>
                    <div class="sm:text-right">
                      <p class="kh-receipt-amount-hero font-display text-4xl sm:text-[42px] font-extrabold leading-none tracking-tight tabular-nums">
                        ${formatINR(rs.payableAmount)}
                      </p>
                      <div class="mt-1.5 inline-block px-3 py-0.5 rounded-full kh-receipt-breakdown-pill text-[11px] sm:text-xs font-semibold tabular-nums">
                        ${esc(rs.breakdownText)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 4. Split Ticket: Itemized Charges & UPI QR Scanner -->
              <div class="kh-receipt-ticket overflow-hidden grid grid-cols-1 sm:grid-cols-12">
                <!-- Left Column: Itemized Charges -->
                <div class="sm:col-span-7 p-3.5 sm:p-4">
                  <h3 class="font-display text-xs sm:text-[13px] font-extrabold uppercase tracking-wider kh-receipt-ink mb-2.5">
                    ITEMIZED CHARGES
                  </h3>
                  <div class="space-y-2">
                    ${chargeRows
                      .map(
                        (row) => `
                          <div class="kh-receipt-charge-row px-3 py-2 flex items-center justify-between gap-2.5">
                            <div class="flex items-center gap-2.5 min-w-0">
                              <span class="h-8 w-8 rounded-[9px] flex items-center justify-center shrink-0 shadow-xs" style="background-color: ${row.bg};">
                                ${row.icon}
                              </span>
                              <div class="min-w-0">
                                <p class="text-[13px] font-bold kh-receipt-ink leading-tight">${esc(row.title)}</p>
                                <p class="text-[11px] kh-receipt-muted leading-snug mt-0.5 tabular-nums">${esc(row.sub)}</p>
                              </div>
                            </div>
                            ${
                              row.amountSub
                                ? `
                                  <div class="text-right shrink-0">
                                    <span class="font-display text-sm font-extrabold tabular-nums block ${row.amountClass}">
                                      ${esc(row.amount)}
                                    </span>
                                    <p class="text-[11px] kh-receipt-muted leading-snug mt-0.5 tabular-nums whitespace-nowrap">
                                      ${esc(row.amountSub)}
                                    </p>
                                  </div>
                                `
                                : `
                                  <span class="font-display text-sm font-extrabold tabular-nums shrink-0 ${row.amountClass}">
                                    ${esc(row.amount)}
                                  </span>
                                `
                            }
                          </div>
                        `
                      )
                      .join("")}
                  </div>
                </div>

                <!-- Right Column: Scan to Pay via UPI -->
                <div class="kh-receipt-perforation sm:col-span-5 p-3.5 sm:p-4 flex flex-col items-center justify-between text-center gap-2.5">
                  <div class="w-full">
                    <p class="font-display text-xs sm:text-[13px] font-extrabold uppercase tracking-wide kh-receipt-ink leading-tight">
                      SCAN TO PAY<br/>INSTANTLY VIA
                    </p>
                    <div class="mt-1.5">${upiLogoSvg}</div>
                  </div>

                  ${
                    upiId
                      ? `
                        <div class="flex flex-col items-center gap-1.5">
                          <div class="kh-receipt-qr-frame">
                            <span class="kh-receipt-qr-corner kh-receipt-qr-tl" aria-hidden="true"></span>
                            <span class="kh-receipt-qr-corner kh-receipt-qr-tr" aria-hidden="true"></span>
                            <span class="kh-receipt-qr-corner kh-receipt-qr-bl" aria-hidden="true"></span>
                            <span class="kh-receipt-qr-corner kh-receipt-qr-br" aria-hidden="true"></span>
                            <canvas id="receipt-qr-canvas" data-upi-uri="${esc(upiUri)}" class="block rounded-md"></canvas>
                          </div>
                          <p class="font-mono text-[10.5px] kh-receipt-muted truncate max-w-[200px]" title="${esc(upiId)}">${esc(upiId)}</p>
                        </div>
                      `
                      : `
                        <div class="my-2 px-4 py-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs kh-receipt-muted">
                          UPI QR not configured for this property yet.
                        </div>
                      `
                  }

                  <div class="w-full space-y-2">
                    <div class="kh-receipt-upi-badges px-2 py-1 inline-flex items-center justify-center gap-2 flex-wrap">
                      <span class="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#3c4043]"><span class="text-[#4285F4]">G</span><span>Pay</span></span>
                      <span class="h-4 w-4 rounded-full bg-[#5f259f] text-white text-[9px] font-bold inline-flex items-center justify-center" title="PhonePe">पे</span>
                      <span class="text-[10px] font-extrabold tracking-tight"><span class="text-[#002970]">Pay</span><span class="text-[#00baf2]">tm</span></span>
                      <span class="text-[10px] font-extrabold italic tracking-tight text-[#4b5563]">BHIM<span class="text-[#f37021]">»</span></span>
                    </div>
                    <p class="text-[11px] leading-snug kh-receipt-muted font-medium">
                      Works with GPay, PhonePe,<br/>Paytm &amp; BHIM
                    </p>
                    <div class="pt-0.5 flex items-center justify-center gap-1 text-[10.5px] kh-receipt-muted">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 text-[#f5b324] shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.93 5.94 6.56.95-4.75 4.63 1.12 6.53L12 17.46l-5.86 3.09 1.12-6.53L2.51 9.39l6.56-.95L12 2.5z"/></svg>
                      <span>Receipt Generated by <strong class="kh-receipt-ink">KirayaHub</strong></span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 5. Payment Note & Disclaimer -->
              <div class="kh-receipt-summary-bar rounded-xl px-4 py-2.5 text-[11px] leading-relaxed space-y-1">
                <p class="kh-receipt-muted">
                  <strong class="font-bold kh-receipt-ink">Note:</strong> Payment is required on time to avoid any late fee.
                </p>
                <p class="kh-receipt-muted">
                  <strong class="font-bold kh-receipt-ink">Disclaimer:</strong> This receipt is for personal use only and is not valid for government or official purposes.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // Private Chat Drawer (WhatsApp-style)
  if (state.chatOpen) {
    const rKey = sanitizeChatKey(state.session.uniqueId);
    let lastDiv = "";

    const msgsHtml = !state.chatMessages.length
      ? `<div class="h-full flex items-center justify-center text-xs text-slate-600 text-center px-6"><span class="bg-white/90 px-4 py-2 rounded-full shadow-xs">Private encrypted chat between ${esc(state.session.uniqueId)} and Admin.</span></div>`
      : state.chatMessages
          .map((m) => {
            const mine = m.senderRole === "renter" || m.senderKey === rKey;
            const div = formatDateDividerIST(m.createdAtMs);
            const showDiv = div && div !== lastDiv;
            if (showDiv) lastDiv = div;
            const readByAdmin = mine && Array.isArray(m.readBy) && m.readBy.some((k) => k !== rKey && k !== state.session.uniqueId);
            const { imgSrc, fallbackUrls, cleanText } = resolveChatBubbleContent(m);
            const fallbacksJson = JSON.stringify(fallbackUrls);
            return `
              ${showDiv ? `<div class="text-center my-2"><span class="text-[11px] font-semibold bg-white/90 text-slate-600 px-3 py-0.5 rounded-full shadow-xs">${esc(div)}</span></div>` : ""}
              <div class="flex ${mine ? "justify-end" : "justify-start"}">
                <div class="max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs ${mine ? "bg-[#0F4C4C] text-white rounded-br-xs" : "bg-white border border-slate-200/80 text-slate-900 rounded-bl-xs"}">
                  ${
                    imgSrc
                      ? `<button type="button" data-zoom-src="${esc(imgSrc)}" data-zoom-fallbacks="${esc(fallbacksJson)}" data-zoom-title="Chat Attachment" class="${cleanText ? "mb-2" : "mb-1"} block w-full min-w-[180px] max-w-[260px] rounded-xl overflow-hidden bg-slate-900/10 ring-1 ${mine ? "ring-white/25" : "ring-slate-200"} cursor-pointer"><img src="${esc(imgSrc)}" alt="Chat attachment" referrerpolicy="no-referrer" decoding="async" loading="eager" data-chat-img="1" data-fallbacks="${esc(fallbacksJson)}" data-fallback-idx="0" class="max-h-56 w-full rounded-xl object-cover block" /><span data-chat-img-fallback="1" class="hidden px-3 py-4 text-center text-xs font-medium ${mine ? "text-teal-50 bg-teal-900/40" : "text-slate-600 bg-slate-100"}">Photo preview unavailable · Tap to retry</span></button>`
                      : ""
                  }
                  ${cleanText ? `<p class="whitespace-pre-wrap break-words leading-relaxed">${esc(cleanText)}</p>` : ""}
                  <p class="mt-1 text-[10px] font-mono text-right ${mine ? "text-teal-100/90" : "text-slate-400"}">${esc(formatTimeIST(m.createdAtMs))} ${mine ? (readByAdmin ? `<span class="text-sky-300 font-bold">✓✓</span>` : "✓") : ""}</p>
                </div>
              </div>
            `;
          })
          .join("");

    html += `
      <div data-morph-key="overlay-chat" class="fixed inset-0 z-50 bg-slate-950/50 flex justify-end" data-close-overlay="chat">
        <div class="w-full max-w-md bg-white h-full shadow-2xl flex flex-col" onclick="event.stopPropagation()">
          <div class="px-5 py-4 bg-[#0F4C4C] text-white flex justify-between items-center">
            <div><h2 class="font-display font-bold">Private Admin Chat</h2><p class="font-mono text-xs text-teal-100/80">${esc(state.session.uniqueId)} &middot; Direct Room</p></div>
            <button type="button" data-close-overlay="chat" aria-label="Close chat" title="Close" class="h-9 w-9 rounded-full bg-white/15 hover:bg-white/25 text-white inline-flex items-center justify-center shrink-0 cursor-pointer transition"><svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
          </div>
          <div id="chat-scroll-box" class="flex-1 overflow-y-auto p-4 space-y-2.5 kh-chat-canvas">${msgsHtml}</div>
          ${state.chatError ? `<div role="alert" class="px-4 py-2 bg-red-50 border-t border-red-200 text-xs font-medium text-red-700">${esc(state.chatError)}</div>` : ""}
          <form id="chat-form" class="p-3 bg-white border-t border-slate-200 flex gap-2">
            <input id="chat-file" type="file" accept="image/*" class="hidden" />
            <button type="button" id="chat-attach-btn" ${state.chatSending ? "disabled" : ""} class="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-xs font-semibold text-[#0F4C4C] cursor-pointer whitespace-nowrap">${state.chatSending ? "Uploading..." : "Photo"}</button>
            <input id="chat-input" type="text" placeholder="Message your Admin..." class="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-[#0F4C4C] focus:outline-none" />
            <button type="submit" ${state.chatSending ? "disabled" : ""} class="px-4 py-2 rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer">Send</button>
          </form>
        </div>
      </div>
    `;
  }

  // Notifications Drawer (Structured Alert Cards)
  if (state.notifsOpen) {
    html += `
      <div data-morph-key="overlay-notifs" class="fixed inset-0 z-50 bg-slate-950/50 flex justify-end" data-close-overlay="notifs">
        <div class="w-full max-w-md bg-[#F3F6F8] h-full shadow-2xl flex flex-col" onclick="event.stopPropagation()">
          <div class="px-5 py-4 bg-[#0F4C4C] text-white flex justify-between items-center">
            <h2 class="font-display font-bold">Notices &amp; Reminders</h2>
            <button type="button" data-close-overlay="notifs" aria-label="Close notices" title="Close" class="h-9 w-9 rounded-full bg-white/15 hover:bg-white/25 text-white inline-flex items-center justify-center shrink-0 cursor-pointer transition"><svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
          </div>
          <div class="flex-1 overflow-y-auto p-4 space-y-3">
            ${
              !state.notifications.length
                ? `<div class="kh-card bg-white p-8 text-center text-sm text-slate-500">No notices yet.</div>`
                : state.notifications
                    .map(
                      (n) => `
                    <article class="kh-card bg-white border border-slate-200/80 p-4 space-y-2">
                      <div class="flex justify-between items-center text-[11px]">
                        <span class="px-2.5 py-0.5 rounded-full font-semibold ${n.type === "reminder" ? "kh-badge-pending" : "kh-badge-settled"}">${n.type === "reminder" ? "Monthly Reminder" : "Notice"}</span>
                        <span class="font-mono text-slate-400">${esc(n.createdAtMs ? formatDateTimeIST(n.createdAtMs) : "")}</span>
                      </div>
                      <h3 class="font-display text-sm font-bold text-slate-900">${esc(n.title)}</h3>
                      <p class="text-sm text-slate-600 leading-relaxed">${esc(n.message)}</p>
                    </article>
                  `
                    )
                    .join("")
            }
          </div>
        </div>
      </div>
    `;
  }

  // Contact Modal (Redesigned 5-Field Property & Office Contact Directory)
  if (state.contactOpen) {
    const contact = resolveContactModalData(state.contactInfo, state.property);
    html += `
      <div data-morph-key="overlay-contact" class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4" data-close-overlay="contact">
        <div role="dialog" aria-modal="true" aria-labelledby="kh-contact-modal-title" class="kh-contact-card w-full max-w-[460px] max-h-[90vh] bg-white rounded-3xl border border-slate-200/90 shadow-2xl overflow-hidden flex flex-col" onclick="event.stopPropagation()">
          <!-- Teal Header -->
          <div class="px-6 py-4 kh-hero-teal text-white flex items-center justify-between gap-4 shrink-0">
            <div class="min-w-0">
              <h2 id="kh-contact-modal-title" class="font-display text-lg font-bold tracking-tight text-white flex items-center gap-2.5 min-w-0">
                <span class="h-8 w-8 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0" aria-hidden="true">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/></svg>
                </span>
                <span class="truncate">Help Center</span>
              </h2>
            </div>
            <button type="button" data-close-overlay="contact" aria-label="Close contact dialog" class="h-10 w-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer transition">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            </button>
          </div>

          <!-- Scrollable Contact Body -->
          <div class="overflow-y-auto flex-1">
            ${
              !contact.hasAnyData
                ? `
              <div class="px-6 py-10 text-center space-y-2.5">
                <div class="h-12 w-12 rounded-2xl kh-contact-icon-slate mx-auto flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                </div>
                <p class="font-display text-base font-bold text-slate-900">Contact details not published yet</p>
                <p class="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">Your Property Admin has not shared office phone or address details yet.</p>
              </div>
            `
                : `
              <!-- 1. Contact / Office Name -->
              <div class="px-6 py-4 bg-[#F3F6F8] border-b border-slate-200/80 flex items-center gap-3.5">
                <div class="h-12 w-12 rounded-2xl bg-[#0F4C4C] text-white font-display font-bold text-sm flex items-center justify-center shrink-0 shadow-xs" aria-hidden="true">
                  ${esc(contact.officeInitials)}
                </div>
                <div class="min-w-0 flex-1">
                  <p class="text-xs font-medium text-slate-500">Contact / Office Name</p>
                  <p class="font-display text-base sm:text-[17px] font-bold text-slate-900 leading-snug break-words mt-0.5">${esc(contact.officeName)}</p>
                  ${contact.scopeLabel ? `<p class="text-xs text-slate-500 truncate mt-0.5">${esc(contact.scopeLabel)}</p>` : ""}
                </div>
              </div>

              <!-- 2–5. Contact Details Directory -->
              <div class="px-6 divide-y divide-slate-100">
                <!-- 2. Primary Phone -->
                <div class="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                  <div class="flex items-start gap-3 min-w-0">
                    <span class="h-10 w-10 rounded-xl kh-contact-icon-teal flex items-center justify-center shrink-0" aria-hidden="true">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                    </span>
                    <div class="min-w-0">
                      <p class="text-xs font-medium text-slate-500">Primary Phone</p>
                      ${
                        contact.primaryPhone
                          ? `<p class="font-mono text-sm font-semibold text-slate-900 tabular-nums mt-0.5 break-all">${esc(contact.primaryPhone)}</p>`
                          : `<p class="text-sm text-slate-400 mt-0.5">Not provided</p>`
                      }
                    </div>
                  </div>
                  ${
                    contact.primaryPhone
                      ? `
                    <div class="pl-[52px] sm:pl-0 flex items-center gap-2 shrink-0">
                      <a href="${esc(contact.primaryPhoneHref)}" class="min-h-[40px] px-3.5 rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] text-white text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap shrink-0 transition">Call</a>
                      <button type="button" data-copy-text="${esc(contact.primaryPhone)}" data-copy-label="Primary Phone" aria-label="Copy Primary Phone" class="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition">Copy</button>
                    </div>
                  `
                      : ""
                  }
                </div>

                <!-- 3. Support Email -->
                <div class="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                  <div class="flex items-start gap-3 min-w-0">
                    <span class="h-10 w-10 rounded-xl kh-contact-icon-sky flex items-center justify-center shrink-0" aria-hidden="true">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
                    </span>
                    <div class="min-w-0">
                      <p class="text-xs font-medium text-slate-500">Support Email</p>
                      ${
                        contact.supportEmail
                          ? `<p class="text-sm font-medium text-slate-900 mt-0.5 break-all">${esc(contact.supportEmail)}</p>`
                          : `<p class="text-sm text-slate-400 mt-0.5">Not provided</p>`
                      }
                    </div>
                  </div>
                  ${
                    contact.supportEmail
                      ? `
                    <div class="pl-[52px] sm:pl-0 flex items-center gap-2 shrink-0">
                      <a href="${esc(contact.supportEmailHref)}" class="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap shrink-0 transition">Email</a>
                      <button type="button" data-copy-text="${esc(contact.supportEmail)}" data-copy-label="Support Email" aria-label="Copy Support Email" class="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition">Copy</button>
                    </div>
                  `
                      : ""
                  }
                </div>

                <!-- 4. WhatsApp No. -->
                <div class="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                  <div class="flex items-start gap-3 min-w-0">
                    <span class="h-10 w-10 rounded-xl kh-contact-icon-emerald flex items-center justify-center shrink-0" aria-hidden="true">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>
                    </span>
                    <div class="min-w-0">
                      <p class="text-xs font-medium text-slate-500">WhatsApp No.${contact.whatsappIsFallback ? ` <span class="text-slate-400">&middot; Primary</span>` : ""}</p>
                      ${
                        contact.whatsappNo
                          ? `<p class="font-mono text-sm font-semibold text-slate-900 tabular-nums mt-0.5 break-all">${esc(contact.whatsappNo)}</p>`
                          : `<p class="text-sm text-slate-400 mt-0.5">Not provided</p>`
                      }
                    </div>
                  </div>
                  ${
                    contact.whatsappHref
                      ? `
                    <div class="pl-[52px] sm:pl-0 flex items-center gap-2 shrink-0">
                      <a href="${esc(contact.whatsappHref)}" target="_blank" rel="noreferrer" class="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap shrink-0 transition">Message</a>
                      <button type="button" data-copy-text="${esc(contact.whatsappNo)}" data-copy-label="WhatsApp No." aria-label="Copy WhatsApp Number" class="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition">Copy</button>
                    </div>
                  `
                      : ""
                  }
                </div>

                <!-- 5. Office / Property Address -->
                <div class="py-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 sm:gap-3">
                  <div class="flex items-start gap-3 min-w-0">
                    <span class="h-10 w-10 rounded-xl kh-contact-icon-slate flex items-center justify-center shrink-0" aria-hidden="true">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>
                    </span>
                    <div class="min-w-0">
                      <p class="text-xs font-medium text-slate-500">Office / Property Address</p>
                      ${
                        contact.officeAddress
                          ? `<p class="text-sm text-slate-700 leading-relaxed mt-0.5 break-words">${esc(contact.officeAddress)}</p>`
                          : `<p class="text-sm text-slate-400 mt-0.5">Not provided</p>`
                      }
                    </div>
                  </div>
                  ${
                    contact.officeAddress
                      ? `
                    <div class="pl-[52px] sm:pl-0 flex items-center shrink-0">
                      <button type="button" data-copy-text="${esc(contact.officeAddress)}" data-copy-label="Office Address" aria-label="Copy Office / Property Address" class="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition">Copy</button>
                    </div>
                  `
                      : ""
                  }
                </div>
              </div>
            `
            }
          </div>
        </div>
      </div>
    `;
  }

  // Image Lightbox
  if (state.lightbox) {
    const lbFallbacks = Array.isArray(state.lightbox.fallbacks) && state.lightbox.fallbacks.length
      ? state.lightbox.fallbacks
      : getDriveImageFallbackUrls(state.lightbox.src);
    html += `
      <div data-morph-key="overlay-lightbox" class="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4" data-close-overlay="lightbox">
        <div class="max-w-4xl w-full bg-white rounded-xl overflow-hidden" onclick="event.stopPropagation()">
          <div class="px-5 py-3 border-b border-slate-200 flex justify-between items-center">
            <span class="font-display font-semibold text-sm">${esc(state.lightbox.title)}</span>
            <button type="button" data-close-overlay="lightbox" aria-label="Close image preview" title="Close" class="h-9 w-9 rounded-full border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer transition"><svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
          </div>
          <div class="bg-slate-950 p-4 flex justify-center"><img src="${esc(state.lightbox.src)}" alt="${esc(state.lightbox.title)}" referrerpolicy="no-referrer" decoding="async" data-chat-img="1" data-fallbacks="${esc(JSON.stringify(lbFallbacks))}" data-fallback-idx="0" class="max-h-[75vh] object-contain" /></div>
        </div>
      </div>
    `;
  }

  // Full Renter Profile & Theme Modal
  if (state.profileModalOpen) {
    html += `
      <div data-morph-key="overlay-profile-modal" class="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto" data-close-overlay="profile-modal">
        <div class="w-full max-w-2xl my-auto" onclick="event.stopPropagation()">
          ${renderManageProfileCard({ isModal: true })}
        </div>
      </div>
    `;
  }

  // BHIM / UPI Payment Guide Modal (Works 100% with Personal VPAs without NPCI browser-intent rejection)
  if (state.upiPayOpen) {
    const latest = state.bills[0] || null;
    const upiId = latest?.upiId || state.property?.upiId || "";
    const propName = latest?.propertyName || state.property?.name || state.flat?.propertyName || "KirayaHub";
    const upiName = latest?.upiDisplayName || state.property?.upiDisplayName || propName;
    const dueAmt =
      latest && Number(latest.closingBalance || 0) > 0
        ? Number(latest.closingBalance)
        : Number(latest?.grandTotalBilled || state.flat?.rentAmount || 0);
    const plainAmt = dueAmt > 0 ? String(Math.round(dueAmt * 100) / 100) : "";

    if (upiId) {
      html += `
        <div id="kh-upi-pay-modal" role="dialog" aria-modal="true" aria-labelledby="kh-upi-pay-title" class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4" data-close-overlay="upi-pay">
          <div class="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden" onclick="event.stopPropagation()">
            <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 id="kh-upi-pay-title" class="font-display text-base sm:text-lg font-bold text-slate-900">Pay via BHIM / UPI App</h3>
                <p class="text-xs text-emerald-700 font-medium mt-0.5">✓ UPI ID copied — ready to paste in BHIM, GPay, PhonePe, or Paytm</p>
              </div>
              <button type="button" data-close-overlay="upi-pay" aria-label="Close" class="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center text-xs cursor-pointer shrink-0">✕</button>
            </div>
            <div class="p-5 space-y-4">
              <div class="rounded-xl bg-[#F3F6F8] border border-slate-200/80 p-3.5 space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <p class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Payee UPI ID (${esc(upiName)})</p>
                    <p class="font-mono text-sm font-bold text-slate-900 truncate mt-0.5">${esc(upiId)}</p>
                  </div>
                  <button type="button" data-copy-upi="${esc(upiId)}" class="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer shrink-0 transition">Copy</button>
                </div>
                ${
                  dueAmt > 0
                    ? `
                  <div class="pt-2.5 border-t border-slate-200/70 flex items-center justify-between gap-2">
                    <div>
                      <p class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Payable Amount</p>
                      <p class="font-mono text-base font-bold text-[#0F4C4C] tabular-nums mt-0.5">${formatINR(dueAmt)}</p>
                    </div>
                    <button type="button" data-copy-text="${esc(plainAmt)}" data-copy-label="Amount" class="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer shrink-0 transition">Copy Amount</button>
                  </div>
                `
                    : ""
                }
              </div>

              <ol class="text-xs sm:text-sm text-slate-700 space-y-2">
                <li class="flex items-start gap-2.5">
                  <span class="h-5 w-5 rounded-full bg-[#0F4C4C] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">1</span>
                  <span>Open <strong>BHIM, Google Pay, PhonePe, or Paytm</strong> and tap <strong>Pay to UPI ID</strong>.</span>
                </li>
                <li class="flex items-start gap-2.5">
                  <span class="h-5 w-5 rounded-full bg-[#0F4C4C] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">2</span>
                  <span>Paste <strong class="font-mono">${esc(upiId)}</strong>${dueAmt > 0 ? `, enter <strong>${formatINR(dueAmt)}</strong>,` : ""} and complete your payment.</span>
                </li>
                <li class="flex items-start gap-2.5">
                  <span class="h-5 w-5 rounded-full bg-[#0F4C4C] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">3</span>
                  <span>Return here and submit your 12–22 digit UTR and payment screenshot below.</span>
                </li>
              </ol>

              ${
                dueAmt > 2000
                  ? `
                <div id="kh-qr-limit-warning" role="alert" class="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-amber-600 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
                  <div>
                    <p class="font-semibold text-amber-950">₹2,000 Gallery QR Limit Exceeded</p>
                    <p class="mt-0.5">UPI apps limit scanning saved QR images from gallery to <strong>₹2,000</strong>. Since your payable amount is <strong>${formatINR(dueAmt)}</strong>, use <strong>Pay to UPI ID</strong> (works up to ₹1,00,000) instead of gallery QR.</p>
                  </div>
                </div>
              `
                  : `
                <div id="kh-qr-limit-warning" role="note" class="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-amber-600 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
                  <p><strong>Gallery QR Limit:</strong> Scanning a downloaded QR from gallery is limited to <strong>₹2,000</strong> by UPI apps. For payments above ₹2,000, use <strong>Pay to UPI ID</strong>.</p>
                </div>
              `
              }

              <div class="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button type="button" data-action="download-upi-qr" data-upi-name="${esc(upiName)}" data-upi-id="${esc(upiId)}" data-upi-amt="${esc(dueAmt > 0 ? formatINR(dueAmt) : "")}" data-upi-amt-num="${esc(plainAmt)}" class="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] text-white font-semibold text-sm py-2.5 px-4 cursor-pointer transition">
                  Download QR Code
                </button>
                <button type="button" data-close-overlay="upi-pay" class="sm:w-auto inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm py-2.5 px-4 cursor-pointer transition">
                  Done
                </button>
              </div>
              <p class="text-[11px] text-slate-500 text-center leading-relaxed">
                BHIM &amp; NPCI restrict direct website links to personal UPI IDs. Paying via copied UPI ID works reliably for all amounts up to ₹1,00,000.
              </p>
            </div>
          </div>
        </div>
      `;
    }
  }

  // iOS Safari Add-to-Home-Screen Guide Modal (Shown only on iOS Safari; never on Android)
  if (pwaState.iosGuideOpen && pwaState.isIOS && !pwaState.isInstalled && !pwaState.isStandalone) {
    html += `
      <div id="kh-ios-install-modal" role="dialog" aria-modal="true" aria-labelledby="kh-ios-install-title" class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4" data-close-overlay="ios-install">
        <div class="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden" onclick="event.stopPropagation()">
          <div class="p-6 text-center space-y-4">
            <img src="${esc(pwaState.icon192Url)}" alt="KirayaHub App Logo" width="60" height="60" class="h-15 w-15 rounded-2xl mx-auto shadow-md" />
            <div>
              <h3 id="kh-ios-install-title" class="font-display text-lg font-bold text-slate-900">Install KirayaHub on iOS</h3>
              <p class="text-xs text-slate-500 mt-1">Add to your iPhone or iPad Home Screen for full-screen access.</p>
            </div>
            <ol class="text-left text-sm text-slate-700 bg-[#F3F6F8] rounded-xl p-4 space-y-2.5">
              <li class="flex items-start gap-2.5">
                <span class="h-5 w-5 rounded-full bg-[#0F4C4C] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">1</span>
                <span>Tap the <strong>Share</strong> icon in Safari&rsquo;s toolbar.</span>
              </li>
              <li class="flex items-start gap-2.5">
                <span class="h-5 w-5 rounded-full bg-[#0F4C4C] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">2</span>
                <span>Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</span>
              </li>
            </ol>
            <button type="button" data-close-overlay="ios-install" class="w-full rounded-xl bg-[#0F4C4C] hover:bg-[#0b3939] text-white font-semibold text-sm py-2.5 px-4 cursor-pointer transition">
              Got It
            </button>
          </div>
        </div>
      </div>
    `;
  }

  return html;
}

/* ======================================================================
 * LOGGED-IN PORTAL SHELL (SIDEBAR, HEADERS, BOTTOM NAV & DRAWER)
 * ==================================================================== */
export function renderPortal() {
  const s = state.session;
  const latest = state.bills[0] || null;
  const propName = latest?.propertyName || state.property?.name || state.flat?.propertyName || s.assignedProperty || "KirayaHub";
  const flatName = latest?.flatName || state.flat?.flatName || state.flat?.flatNumber || s.assignedFlat || `Room ${s.uniqueId}`;
  const renterName = latest?.renterName || state.flat?.renterName || s.name || "Renter";
  const initials = getInitials(renterName);

  const unreadChat =
    countUnreadAdminMessages(state.chatMessages, s.uniqueId) ||
    Number(state.chatRoom?.unreadCountByRole?.renter || 0);
  const unreadNotifs = state.notifications.filter((n) => !state.readNotifIds.has(n.id)).length;

  const tabLabels = {
    dashboard: "Home",
    "upload-photo": "Meter Photos",
    payment: "Pay Rent",
    "payment-history": "Payment History",
    receipt: "Receipts",
    profile: "My Profile & Account",
    maintenance: "Maintenance",
    "manage-profile": "My Profile & Account",
  };
  const currentLabel = tabLabels[state.activeTab] || "Home";
  const desktopHeader = resolvePortalHeaderCopy({
    activeTab: state.activeTab,
    currentLabel,
    renterName,
    propName,
    flatName,
  });

  const showInstallNav = !shouldHidePwaInstall();
  const sidebarNav = [
    { type: "tab", id: "dashboard", label: "Home", icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>` },
    { type: "tab", id: "payment", label: "Pay Rent", icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>` },
    { type: "tab", id: "payment-history", label: "Payment History", icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>` },
    { type: "tab", id: "upload-photo", label: "Meter Photos", icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>` },
    { type: "tab", id: "maintenance", label: "Maintenance", icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>` },
    { type: "action", action: "open-chat", label: "Admin Chat", badge: unreadChat, icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>` },
    { type: "action", action: "open-notifs", label: "Notices", badge: unreadNotifs, icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>` },
    ...(showInstallNav
      ? [{ type: "action", action: "install-pwa", label: pwaState.installing ? "Installing..." : "Install App", icon: `<img src="${esc(pwaState.icon192Url)}" alt="" width="20" height="20" class="h-5 w-5 -mx-0.5 rounded-[5px] shrink-0 object-cover ring-1 ring-white/25" />` }]
      : []),
    { type: "tab", id: "profile", label: "My Profile & Account", icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>` },
  ];

  const isTabActive = (id) =>
    id === "profile"
      ? state.activeTab === "profile" || state.activeTab === "manage-profile"
      : state.activeTab === id;

  const isDataLoading = Boolean(
    state.loadingWorkspace ||
      state.uploadingSlot ||
      state.chatSending ||
      state.utrFeedback.busy ||
      state.maintFeedback.busy ||
      state.passwordFeedback.busy ||
      state.profileFeedback.busy
  );

  const mobileTabs = [
    { id: "payment", label: "Pay", ariaLabel: "Pay Rent", icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.05" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>` },
    { id: "payment-history", label: "Payment History", shortLines: ["Payment", "History"], ariaLabel: "Payment History", icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.05" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>` },
    { id: "dashboard", label: "Home", ariaLabel: "Home", isCenter: true, icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-[22px] w-[22px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>` },
    { id: "upload-photo", label: "Meters", ariaLabel: "Meter Photos", icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.05" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>` },
    { id: "profile", label: "Profile", ariaLabel: "My Profile & Account", icon: `<svg xmlns="http://www.w3.org/2000/svg" class="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.05" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>` },
  ];

  const renderNavItem = (item) => {
    const active = item.type === "tab" && isTabActive(item.id);
    const attr = item.type === "tab" ? `data-tab="${item.id}"` : `data-action="${item.action}"`;
    return `
      <button type="button" ${attr} class="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${active ? "bg-white text-[#0F4C4C] font-semibold shadow-xs" : "text-teal-50/85 hover:bg-white/10 hover:text-white"}">
        <span class="flex items-center gap-3 min-w-0">
          ${item.icon}
          <span class="truncate">${esc(item.label)}</span>
        </span>
        ${item.badge ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${active ? "bg-[#0F4C4C] text-white" : "bg-amber-400 text-slate-950"}">${item.badge}</span>` : ""}
      </button>
    `;
  };

  return `
    <div data-morph-key="portal-shell" class="relative min-h-screen flex bg-[#F3F6F8]">
      <!-- DESKTOP FIXED LEFT SIDEBAR (#0F4C4C) -->
      <aside class="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 kh-sidebar text-white z-30 shadow-xl">
        <div class="h-16 px-5 border-b border-white/10 flex items-center gap-3">
          ${brandIconHtml("sm")}
          <div>
            <p class="font-display font-bold text-base text-white tracking-tight">KirayaHub</p>
            <p class="text-[10px] uppercase tracking-[0.14em] text-teal-200/80 font-semibold">Renter Portal</p>
          </div>
        </div>

        <nav aria-label="Primary navigation" class="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          ${sidebarNav.map(renderNavItem).join("")}
        </nav>

        <!-- Compact Pinned User Pill at Bottom -->
        <div class="p-3 border-t border-white/10 space-y-2">
          <button type="button" data-tab="profile" class="w-full rounded-xl bg-white/10 hover:bg-white/15 px-3 py-2.5 flex items-center gap-3 text-left transition cursor-pointer">
            <span class="h-9 w-9 rounded-full bg-white text-[#0F4C4C] font-display font-bold text-xs flex items-center justify-center shrink-0">${esc(initials)}</span>
            <div class="min-w-0 flex-1">
              <p class="text-xs font-bold text-white truncate">${esc(renterName)}</p>
              <p class="text-[11px] text-teal-100/80 truncate">${esc(flatName)} &middot; ${esc(propName)}</p>
            </div>
          </button>
          <button type="button" data-action="logout" class="w-full px-3 py-2 rounded-xl text-xs font-semibold text-teal-100/85 hover:bg-white/10 hover:text-white flex items-center justify-center gap-2 transition cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div class="relative z-10 flex-1 lg:pl-64 flex flex-col min-w-0">
        <!-- DESKTOP FLOATING GLASS TOP HEADER BAR -->
        <header class="no-print hidden lg:flex kh-floating-desktop-header sticky z-30 h-16 px-5 items-center justify-between gap-4">
          <div data-morph-key="desktop-header-loader" class="absolute inset-0 rounded-[22px] overflow-hidden pointer-events-none ${isDataLoading ? "" : "hidden"}"><div class="kh-header-loader" role="progressbar" aria-label="Loading data" aria-busy="${isDataLoading ? "true" : "false"}"><div class="kh-header-loader-bar"></div></div></div>
          <div class="flex items-center gap-3.5 min-w-0">
            <div class="h-10 w-10 rounded-[14px] bg-gradient-to-br from-[#0b3a3a] to-[#14b8a6] text-white font-display font-bold text-xs flex items-center justify-center shrink-0 shadow-sm">${esc(initials)}</div>
            <div class="min-w-0">
              <p class="font-display text-[14.5px] font-bold text-slate-900 leading-tight truncate">
                ${esc(desktopHeader.primaryTitle)}
              </p>
              ${
                desktopHeader.isHome && desktopHeader.secondaryLabel
                  ? `
              <p class="flex items-center gap-1.5 text-[11px] font-semibold text-teal-700/85 mt-0.5 truncate">
                <span class="h-1.5 w-1.5 rounded-full bg-teal-500 shrink-0" aria-hidden="true"></span>
                <span class="truncate">${esc(desktopHeader.secondaryLabel)}</span>
              </p>`
                  : ""
              }
            </div>
          </div>

          <div class="relative flex items-center gap-2 shrink-0">
            <button type="button" data-action="open-notifs" aria-label="Notices" class="kh-desktop-header-btn relative h-10 w-10 rounded-full flex items-center justify-center cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-[17px] w-[17px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
              ${unreadNotifs ? `<span class="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white"></span>` : ""}
            </button>
            <button type="button" data-action="open-contact" aria-label="Contact Landlord" class="kh-desktop-header-btn h-10 w-10 rounded-full flex items-center justify-center cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-[17px] w-[17px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
            </button>

            ${
              state.profileMenuOpen
                ? `
              <div class="fixed inset-0 z-40" data-close-overlay="profile-menu"></div>
              <div class="absolute right-0 top-[calc(100%+10px)] w-72 rounded-2xl bg-white border border-slate-200 shadow-xl p-3 z-50 text-slate-900" onclick="event.stopPropagation()">
                <div class="rounded-xl bg-[#F3F6F8] p-3 flex items-center gap-3">
                  <div class="h-11 w-11 rounded-full bg-[#0F4C4C] text-white font-display font-bold text-sm flex items-center justify-center shrink-0">${esc(initials)}</div>
                  <div class="min-w-0">
                    <p class="font-display text-sm font-bold text-slate-900 truncate">${esc(renterName)}</p>
                    <p class="font-mono text-xs text-slate-500 truncate">ID: ${esc(s.uniqueId)}${s.email ? ` &middot; ${esc(s.email)}` : ""}</p>
                  </div>
                </div>
                <button type="button" data-action="open-full-profile" class="w-full mt-2 px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-center justify-between text-xs font-semibold text-slate-800 cursor-pointer">
                  <span>My Profile &amp; Account</span>
                  <span>&rarr;</span>
                </button>
                <button type="button" data-action="logout" class="w-full mt-1 px-3 py-2.5 rounded-xl hover:bg-red-50 flex items-center justify-between text-xs font-semibold text-red-600 cursor-pointer">
                  <span>Sign Out</span>
                </button>
              </div>
            `
                : ""
            }
          </div>
        </header>

        <!-- MOBILE SUB-PAGE TOP HEADER (Shown on mobile sub-pages when not on Home Hero) -->
        ${
          state.activeTab !== "dashboard"
            ? `
          <header data-morph-key="mobile-sub-header" class="no-print lg:hidden kh-floating-mobile-header sticky z-30 text-white flex items-center justify-between gap-2.5">
            <div data-morph-key="mobile-header-loader" class="kh-header-loader ${isDataLoading ? "" : "hidden"}" role="progressbar" aria-label="Loading data" aria-busy="${isDataLoading ? "true" : "false"}"><div class="kh-header-loader-bar"></div></div>
            <div class="flex items-center gap-2.5 min-w-0">
              <button type="button" data-action="toggle-mobile-menu" aria-label="Open menu" class="kh-floating-header-btn h-9 w-9 rounded-[14px] flex items-center justify-center shrink-0 cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/></svg>
              </button>
              <div class="min-w-0">
                <p class="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-teal-100/75 leading-none mb-0.5 truncate">KirayaHub</p>
                <h1 class="font-display text-[15px] font-bold tracking-[-0.01em] leading-tight truncate">${esc(currentLabel)}</h1>
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-action="open-notifs" aria-label="Notices" class="kh-floating-header-btn relative h-9 w-9 rounded-full flex items-center justify-center cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
                ${unreadNotifs ? `<span class="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-[#0f4c4c]"></span>` : ""}
              </button>
              <button type="button" data-action="open-chat" aria-label="Admin Chat" class="kh-floating-header-btn relative h-9 w-9 rounded-full flex items-center justify-center cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>
                ${unreadChat ? `<span class="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-400 ring-2 ring-[#0f4c4c]"></span>` : ""}
              </button>
            </div>
          </header>
        `
            : ""
        }

        <main class="flex-1 px-4 sm:px-6 lg:px-8 pt-5 pb-28 lg:pb-12 max-w-6xl w-full mx-auto">
          ${renderActiveTab()}
        </main>

        <!-- MOBILE FLOATING 5-TAB GLASS DOCK NAVIGATION BAR -->
        <nav aria-label="Bottom navigation" class="no-print lg:hidden fixed z-30 kh-floating-bottom-nav grid grid-cols-5 items-stretch">
          ${mobileTabs
            .map((t) => {
              const active = isTabActive(t.id);
              if (t.isCenter) {
                return `
                  <button type="button" data-tab="${t.id}" aria-label="${esc(t.ariaLabel)}" aria-current="${active ? "page" : "false"}" class="kh-bottom-tab kh-bottom-tab-center ${active ? "kh-bottom-tab-center-active" : ""} cursor-pointer">
                    <span class="kh-center-fab">${t.icon}</span>
                    <span class="kh-bottom-tab-label">${esc(t.label)}</span>
                  </button>
                `;
              }
              const labelHtml = t.shortLines
                ? t.shortLines.map((line) => `<span class="block">${esc(line)}</span>`).join("")
                : esc(t.label);
              return `
                <button type="button" data-tab="${t.id}" aria-label="${esc(t.ariaLabel)}" aria-current="${active ? "page" : "false"}" class="kh-bottom-tab ${active ? "kh-bottom-tab-active" : "kh-bottom-tab-inactive"} cursor-pointer">
                  <span class="kh-bottom-tab-icon">${t.icon}</span>
                  <span class="kh-bottom-tab-label">${labelHtml}</span>
                  <span class="kh-bottom-tab-dot" aria-hidden="true"></span>
                </button>
              `;
            })
            .join("")}
        </nav>
      </div>

      <!-- MOBILE HAMBURGER NAVIGATION DRAWER -->
      ${
        state.mobileMenuOpen
          ? `
        <div data-morph-key="mobile-menu-drawer" class="fixed inset-0 z-50 lg:hidden bg-slate-950/50 flex" data-action="close-mobile-menu">
          <div class="w-72 kh-sidebar text-white h-full p-4 flex flex-col justify-between shadow-2xl" onclick="event.stopPropagation()"><div class="space-y-4 overflow-y-auto">
              <div class="flex items-center justify-between pb-3 border-b border-white/10">
                <div class="flex items-center gap-2.5">
                  ${brandIconHtml("sm")}
                  <div><p class="font-display font-bold text-base">KirayaHub</p><p class="text-[10px] text-teal-100/80">${esc(propName)} &middot; ${esc(flatName)}</p></div>
                </div>
                <button type="button" data-action="close-mobile-menu" class="h-8 w-8 rounded-lg bg-white/10 text-white flex items-center justify-center text-xs cursor-pointer">✕</button>
              </div>
              <nav class="space-y-1">
                ${sidebarNav.map(renderNavItem).join("")}
              </nav>
            </div>
            <div class="pt-3 border-t border-white/10">
              <button type="button" data-action="logout" class="w-full px-3 py-2.5 rounded-xl text-sm font-semibold text-white bg-white/10 hover:bg-white/20 cursor-pointer">Sign Out</button>
            </div>
          </div>
        </div>
      `
          : ""
      }
    </div>
    ${renderOverlays()}
  `;
}