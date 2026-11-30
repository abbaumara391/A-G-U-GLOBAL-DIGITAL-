
/* ============================================================
   A G U GLOBAL DIGITAL
   ADMIN BANK MANAGEMENT CENTRE
   Server-authorized account review and audit history
   ============================================================ */

(() => {
  "use strict";

  const config = window.AGU_CONFIG || {};
  const SUPABASE_URL = config.SUPABASE_URL;
  const SUPABASE_KEY = config.SUPABASE_PUBLISHABLE_KEY;

  if (!window.supabase || !SUPABASE_URL || !SUPABASE_KEY) {
    console.error("AGU Admin Bank: Supabase configuration unavailable.");
    return;
  }

  const db = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
  );

  const FUNCTION_URL =
    `${SUPABASE_URL}/functions/v1/agu-admin-withdrawals`;

  let busy = false;
  let activeFilter = "pending";

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function styles() {
    if (document.getElementById("aguAdminBankStyles")) return;

    const style = document.createElement("style");
    style.id = "aguAdminBankStyles";

    style.textContent = `
      #aguAdminBank {
        margin: 24px 0;
        padding: 20px;
        border: 1px solid rgba(100,160,210,.2);
        border-radius: 16px;
        background: linear-gradient(145deg,#0b2540,#071b32);
        color: #fff;
      }

      #aguAdminBank h2 {
        margin: 5px 0 8px;
      }

      #aguAdminBank h3 {
        margin: 0 0 12px;
      }

      #aguAdminBank .admin-bank-muted {
        color: #a9bfd2;
        font-size: 13px;
        line-height: 1.6;
      }

      #aguAdminBank .admin-bank-stats {
        display: grid;
        grid-template-columns: repeat(3,minmax(0,1fr));
        gap: 10px;
        margin: 18px 0;
      }

      #aguAdminBank .admin-bank-stat {
        padding: 14px;
        border: 1px solid #294661;
        border-radius: 11px;
        background: rgba(255,255,255,.035);
      }

      #aguAdminBank .admin-bank-stat strong {
        display: block;
        font-size: 25px;
      }

      #aguAdminBank .admin-bank-stat small {
        color: #a9bfd2;
      }

      #aguAdminBank .admin-bank-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin: 15px 0;
      }

      #aguAdminBank button {
        padding: 10px 13px;
        border: 1px solid #45627c;
        border-radius: 8px;
        background: transparent;
        color: #fff;
        font-weight: 600;
        cursor: pointer;
      }

      #aguAdminBank button:disabled {
        opacity: .5;
        cursor: not-allowed;
      }

      #aguAdminBank .admin-bank-primary {
        border-color: #168c70;
        background: #168c70;
      }

      #aguAdminBank .admin-bank-approve {
        border-color: #168c70;
        background: #126c58;
      }

      #aguAdminBank .admin-bank-reject {
        border-color: #a34d58;
        background: #803844;
      }

      #aguAdminBank .admin-bank-tab.active {
        border-color: #48b8a0;
        background: #153e37;
        color: #a4f0d4;
      }

      #aguAdminBank .admin-bank-list {
        display: grid;
        gap: 12px;
        margin-top: 14px;
      }

      #aguAdminBank .admin-bank-card {
        padding: 15px;
        border: 1px solid #294661;
        border-radius: 12px;
        background: rgba(255,255,255,.035);
      }

      #aguAdminBank .admin-bank-card strong {
        display: block;
        margin-bottom: 6px;
      }

      #aguAdminBank .admin-bank-card small {
        display: block;
        margin-top: 5px;
        color: #a9bfd2;
        overflow-wrap: anywhere;
      }

      #aguAdminBank .admin-bank-status {
        display: inline-block;
        margin-top: 10px;
        padding: 5px 9px;
        border-radius: 20px;
        background: #493b20;
        color: #ffd98a;
        font-size: 11px;
      }

      #aguAdminBank .admin-bank-status.verified {
        background: #153e37;
        color: #8ee5c6;
      }

      #aguAdminBank .admin-bank-status.rejected,
      #aguAdminBank .admin-bank-status.failed {
        background: #542d36;
        color: #ffb1ba;
      }

      #aguAdminBank .admin-bank-divider {
        height: 1px;
        margin: 22px 0;
        background: #294661;
      }

      #aguAdminBank .admin-bank-message {
        margin: 12px 0;
        font-size: 13px;
        line-height: 1.5;
        color: #a9bfd2;
      }

      #aguAdminBank .admin-bank-message.error {
        color: #ff9999;
      }

      #aguAdminBank .admin-bank-message.success {
        color: #77e0b7;
      }

      #aguAdminBank .admin-bank-warning {
        padding: 12px;
        border: 1px solid #725d32;
        border-radius: 9px;
        background: rgba(130,95,30,.15);
        color: #ffdc9b;
        font-size: 13px;
        line-height: 1.5;
      }

      @media(max-width:600px) {
        #aguAdminBank {
          padding: 15px;
        }

        #aguAdminBank .admin-bank-stats {
          grid-template-columns: 1fr;
        }
      }
    `;

    document.head.appendChild(style);
  }

  function setMessage(text, type = "") {
    const el = document.getElementById("aguAdminBankMessage");
    if (!el) return;

    el.textContent = text;
    el.className = `admin-bank-message ${type}`;
  }

  async function api(action, extra = {}) {
    const { data, error } = await db.auth.getSession();

    if (error || !data?.session?.access_token) {
      throw new Error("Please sign in again.");
    }

    const response = await fetch(FUNCTION_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${data.session.access_token}`
      },
      body: JSON.stringify({
        action,
        ...extra
      })
    });

    const result = await response.json().catch(() => null);

    if (!response.ok || !result || result.success === false) {
      throw new Error(
        result?.message ||
        result?.error ||
        "Administrator request failed."
      );
    }

    return result;
  }

  function mount() {
    const panel = document.getElementById("adminPanel");

    if (
      !panel ||
      panel.classList.contains("hidden") ||
      document.getElementById("aguAdminBank")
    ) return;

    styles();

    const section = document.createElement("section");
    section.id = "aguAdminBank";

    section.innerHTML = `
      <div class="eyebrow">SECURE FINANCIAL ADMINISTRATION</div>
      <h2>Bank Management Centre</h2>

      <p class="admin-bank-muted">
        Review customer bank accounts, approve or reject account
        verification, inspect withdrawal records and review the
        administrator audit history.
      </p>

      <div class="admin-bank-warning">
        Withdrawals remain disabled. Account verification does not
        authorize a withdrawal or move customer funds.
      </div>

      <div class="admin-bank-stats">
        <div class="admin-bank-stat">
          <strong id="aguAdminPendingCount">—</strong>
          <small>Pending accounts</small>
        </div>
        <div class="admin-bank-stat">
          <strong id="aguAdminVerifiedCount">—</strong>
          <small>Verified accounts</small>
        </div>
        <div class="admin-bank-stat">
          <strong id="aguAdminRejectedCount">—</strong>
          <small>Rejected accounts</small>
        </div>
      </div>

      <div id="aguAdminBankMessage"
           class="admin-bank-message"
           role="status"
           aria-live="polite">
        Loading administrator records…
      </div>

      <div class="admin-bank-actions">
        <button type="button" class="admin-bank-tab active"
          data-filter="pending">Pending</button>
        <button type="button" class="admin-bank-tab"
          data-filter="verified">Verified</button>
        <button type="button" class="admin-bank-tab"
          data-filter="rejected">Rejected</button>
        <button type="button" id="aguAdminRefresh"
          class="admin-bank-primary">Refresh records</button>
      </div>

      <div id="aguAdminAccountList" class="admin-bank-list">
        <p class="admin-bank-muted">Loading accounts…</p>
      </div>

      <div class="admin-bank-divider"></div>

      <h3>Withdrawal records</h3>
      <p class="admin-bank-muted">
        Read-only review. No withdrawal can be initiated from this panel.
      </p>

      <div id="aguAdminWithdrawalList" class="admin-bank-list">
        <p class="admin-bank-muted">Loading withdrawals…</p>
      </div>

      <div class="admin-bank-divider"></div>

      <h3>Administrator audit history</h3>
      <p class="admin-bank-muted">
        Records of bank-account decisions and withdrawal administration.
      </p>

      <div id="aguAdminAuditList" class="admin-bank-list">
        <p class="admin-bank-muted">Loading audit records…</p>
      </div>
    `;

    panel.appendChild(section);

    section.addEventListener("click", handleClick);

    loadAll();
  }

  async function loadAccounts() {
    const result = await api("list_bank_accounts");
    const accounts = Array.isArray(result.accounts)
      ? result.accounts
      : [];

    const counts = {
      pending: 0,
      verified: 0,
      rejected: 0
    };

    accounts.forEach((account) => {
      if (Object.hasOwn(counts, account.verification_status)) {
        counts[account.verification_status]++;
      }
    });

    document.getElementById("aguAdminPendingCount").textContent =
      counts.pending;

    document.getElementById("aguAdminVerifiedCount").textContent =
      counts.verified;

    document.getElementById("aguAdminRejectedCount").textContent =
      counts.rejected;

    renderAccounts(accounts);
  }

  async function loadWithdrawals() {
    const result = await api("list_withdrawals");
    const list = document.getElementById("aguAdminWithdrawalList");

    const withdrawals = Array.isArray(result.withdrawals)
      ? result.withdrawals
      : [];

    if (!withdrawals.length) {
      list.innerHTML =
        '<p class="admin-bank-muted">No withdrawal records found.</p>';
      return;
    }

    list.innerHTML = withdrawals.map((item) => `
      <article class="admin-bank-card">
        <strong>₦${escapeHTML(item.amount)} · ${escapeHTML(item.status)}</strong>
        <small>Reference: ${escapeHTML(item.reference)}</small>
        <small>Bank: ${escapeHTML(item.bank_name)}</small>
        <small>Account: •••• ${escapeHTML(item.account_last_four)}</small>
        <small>Customer ID: ${escapeHTML(item.user_id)}</small>
        <small>Fee: ₦${escapeHTML(item.fee_amount ?? "0")}</small>
        <small>Total debit: ₦${escapeHTML(item.total_debit ?? "0")}</small>
        <small>Created: ${escapeHTML(item.created_at || "")}</small>
      </article>
    `).join("");
  }

  async function loadAudit() {
    const result = await api("list_audit_logs");
    const list = document.getElementById("aguAdminAuditList");

    const logs = Array.isArray(result.audit_logs)
      ? result.audit_logs
      : [];

    if (!logs.length) {
      list.innerHTML =
        '<p class="admin-bank-muted">No administrator audit records yet.</p>';
      return;
    }

    list.innerHTML = logs.map((item) => `
      <article class="admin-bank-card">
        <strong>${escapeHTML(item.action)}</strong>
        <small>Admin ID: ${escapeHTML(item.admin_user_id)}</small>
        <small>Target: ${escapeHTML(item.target_type)}</small>
        <small>Target ID: ${escapeHTML(item.target_id)}</small>
        <small>Date: ${escapeHTML(item.created_at || "")}</small>
      </article>
    `).join("");
  }

  function renderAccounts(accounts) {
    const list = document.getElementById("aguAdminAccountList");
    if (!list) return;

    const filtered = accounts.filter(
      (account) => account.verification_status === activeFilter
    );

    if (!filtered.length) {
      list.innerHTML =
        `<p class="admin-bank-muted">No ${escapeHTML(activeFilter)} bank accounts found.</p>`;
      return;
    }

    list.innerHTML = filtered.map((account) => {
      const id = escapeHTML(account.id);
      const status = escapeHTML(account.verification_status);

      return `
        <article class="admin-bank-card">
          <strong>${escapeHTML(account.bank_name)}</strong>
          <small>Customer: ${escapeHTML(account.user_id)}</small>
          <small>Account holder: ${escapeHTML(account.account_name)}</small>
          <small>Account ending: •••• ${escapeHTML(account.account_last_four)}</small>
          <small>Bank code: ${escapeHTML(account.bank_code)}</small>
          <small>Added: ${escapeHTML(account.created_at || "")}</small>
          <span class="admin-bank-status ${status}">
            ${status.toUpperCase()}
          </span>

          ${status === "pending" ? `
            <div class="admin-bank-actions">
              <button
                type="button"
                class="admin-bank-approve"
                data-review-id="${id}"
                data-review-status="verified">
                Verify account
              </button>
              <button
                type="button"
                class="admin-bank-reject"
                data-review-id="${id}"
                data-review-status="rejected">
                Reject account
              </button>
            </div>
          ` : ""}
        </article>
      `;
    }).join("");
  }

  async function refreshAccountList() {
    const result = await api("list_bank_accounts");
    const accounts = Array.isArray(result.accounts)
      ? result.accounts
      : [];

    const counts = {
      pending: 0,
      verified: 0,
      rejected: 0
    };

    accounts.forEach((account) => {
      if (Object.hasOwn(counts, account.verification_status)) {
        counts[account.verification_status]++;
      }
    });

    document.getElementById("aguAdminPendingCount").textContent =
      counts.pending;
    document.getElementById("aguAdminVerifiedCount").textContent =
      counts.verified;
    document.getElementById("aguAdminRejectedCount").textContent =
      counts.rejected;

    renderAccounts(accounts);
  }

  async function reviewAccount(accountId, status, button) {
    if (busy) return;

    const verb = status === "verified" ? "verify" : "reject";

    if (!confirm(`Are you sure you want to ${verb} this bank account?`)) {
      return;
    }

    try {
      busy = true;
      button.disabled = true;

      setMessage(`Submitting ${verb} decision…`);

      const result = await api("verify_bank_account", {
        account_id: accountId,
        verification_status: status
      });

      setMessage(
        result.message ||
        `Bank account ${status} successfully.`,
        "success"
      );

      await loadAll();

    } catch (error) {
      setMessage(error.message, "error");
    } finally {
      busy = false;
      button.disabled = false;
    }
  }

  async function loadAll() {
    if (busy) return;

    try {
      setMessage("Loading administrator records…");

      await loadAccounts();
      await loadWithdrawals();
      await loadAudit();

      setMessage("Administrator records loaded.", "success");

    } catch (error) {
      setMessage(error.message, "error");
    }
  }

  async function handleClick(event) {
    const filterButton = event.target.closest("[data-filter]");

    if (filterButton) {
      activeFilter = filterButton.dataset.filter;

      document.querySelectorAll(
        "#aguAdminBank .admin-bank-tab"
      ).forEach((button) => {
        button.classList.toggle(
          "active",
          button.dataset.filter === activeFilter
        );
      });

      try {
        await refreshAccountList();
      } catch (error) {
        setMessage(error.message, "error");
      }

      return;
    }

    const reviewButton = event.target.closest("[data-review-id]");

    if (reviewButton) {
      await reviewAccount(
        reviewButton.dataset.reviewId,
        reviewButton.dataset.reviewStatus,
        reviewButton
      );
      return;
    }

    if (event.target.closest("#aguAdminRefresh")) {
      await loadAll();
    }
  }

  const observer = new MutationObserver(() => {
    const panel = document.getElementById("adminPanel");

    if (
      panel &&
      !panel.classList.contains("hidden") &&
      !document.getElementById("aguAdminBank")
    ) {
      mount();
    }
  });

  document.addEventListener("DOMContentLoaded", () => {
    const panel = document.getElementById("adminPanel");

    if (panel) {
      observer.observe(panel, {
        attributes: true,
        attributeFilter: ["class"]
      });
    }

    mount();
  });

  db.auth.onAuthStateChange(() => {
    setTimeout(() => {
      const panel = document.getElementById("adminPanel");

      if (
        panel &&
        !panel.classList.contains("hidden") &&
        !document.getElementById("aguAdminBank")
      ) {
        mount();
      }
    }, 0);
  });

})();
