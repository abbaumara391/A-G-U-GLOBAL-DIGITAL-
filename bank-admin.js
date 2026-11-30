
/* ============================================================
   A G U GLOBAL DIGITAL
   ADMIN BANK MANAGEMENT CENTRE
   CUSTOMER IDENTITY + SEARCH + CUSTOMER ACCOUNT HISTORY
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
  let allAccounts = [];
  let customerFilter = null;

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function formatDate(value) {
    if (!value) return "Not recorded";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Not recorded";
    return date.toLocaleString();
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

      #aguAdminBank h2 { margin: 5px 0 8px; }
      #aguAdminBank h3 { margin: 0 0 12px; }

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

      #aguAdminBank .admin-bank-status.rejected {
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

      #aguAdminBank .admin-bank-search {
        box-sizing: border-box;
        width: 100%;
        margin: 12px 0;
        padding: 13px;
        border: 1px solid #45627c;
        border-radius: 9px;
        background: #071b32;
        color: #fff;
        font: inherit;
      }

      #aguAdminBank .admin-bank-customer {
        color: #8ee5c6;
        font-weight: 700;
      }

      @media(max-width:600px) {
        #aguAdminBank { padding: 15px; }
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
      body: JSON.stringify({ action, ...extra })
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
        Review customer identity, bank accounts, verification
        decisions, withdrawal records and administrator audit history.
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

      <h3>Find a customer or bank account</h3>
      <input
        id="aguAdminSearch"
        class="admin-bank-search"
        type="search"
        placeholder="Search name, email, bank or last four digits"
        autocomplete="off">

      <div class="admin-bank-actions">
        <button type="button" class="admin-bank-tab active"
          data-filter="pending">Pending</button>
        <button type="button" class="admin-bank-tab"
          data-filter="verified">Verified</button>
        <button type="button" class="admin-bank-tab"
          data-filter="rejected">Rejected</button>
        <button type="button" id="aguAdminAll"
          class="admin-bank-tab">All accounts</button>
        <button type="button" id="aguAdminRefresh"
          class="admin-bank-primary">Refresh</button>
      </div>

      <div id="aguAdminCustomerHistory" class="admin-bank-list"></div>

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
        Records of administrator verification and withdrawal decisions.
      </p>
      <div id="aguAdminAuditList" class="admin-bank-list">
        <p class="admin-bank-muted">Loading audit records…</p>
      </div>
    `;

    panel.appendChild(section);
    section.addEventListener("click", handleClick);

    document.getElementById("aguAdminSearch")
      .addEventListener("input", renderAccounts);

    loadAll();
  }

  async function loadAccounts() {
    const result = await api("list_bank_accounts");
    allAccounts = Array.isArray(result.accounts)
      ? result.accounts
      : [];

    const counts = {
      pending: 0,
      verified: 0,
      rejected: 0
    };

    allAccounts.forEach((account) => {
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

    renderAccounts();
  }

  function renderAccounts() {
    const list = document.getElementById("aguAdminAccountList");
    if (!list) return;

    const search = (
      document.getElementById("aguAdminSearch")?.value || ""
    ).trim().toLowerCase();

    let filtered = allAccounts.filter((account) => {
      const matchesStatus =
        activeFilter === "all" ||
        account.verification_status === activeFilter;

      const searchable = [
        account.customer_name,
        account.customer_email,
        account.customer_phone,
        account.bank_name,
        account.account_name,
        account.account_last_four,
        account.user_id
      ].join(" ").toLowerCase();

      return matchesStatus && searchable.includes(search);
    });

    if (customerFilter) {
      filtered = filtered.filter(
        (account) => account.user_id === customerFilter
      );
    }

    if (!filtered.length) {
      list.innerHTML =
        '<p class="admin-bank-muted">No matching bank accounts found.</p>';
      return;
    }

    list.innerHTML = filtered.map((account) => {
      const id = escapeHTML(account.id);
      const status = escapeHTML(account.verification_status);
      const customerName =
        account.customer_name || "Name not available";
      const customerEmail =
        account.customer_email || "Email not available";

      const customerAccountCount = allAccounts.filter(
        (item) => item.user_id === account.user_id
      ).length;

      return `
        <article class="admin-bank-card">
          <strong>${escapeHTML(account.bank_name)}</strong>

          <small class="admin-bank-customer">
            Customer: ${escapeHTML(customerName)}
          </small>

          <small>Email: ${escapeHTML(customerEmail)}</small>
          <small>Phone: ${escapeHTML(account.customer_phone || "Not available")}</small>

          <small>Account holder: ${escapeHTML(account.account_name)}</small>
          <small>Account ending: •••• ${escapeHTML(account.account_last_four)}</small>
          <small>Bank code: ${escapeHTML(account.bank_code)}</small>

          <small>Customer ID: ${escapeHTML(account.user_id)}</small>
          <small>Accounts belonging to customer: ${customerAccountCount}</small>
          <small>Added: ${escapeHTML(formatDate(account.created_at))}</small>
          <small>Verification decision: ${escapeHTML(formatDate(account.verification_date))}</small>

          <span class="admin-bank-status ${status}">
            ${status.toUpperCase()}
          </span>

          <div class="admin-bank-actions">
            <button
              type="button"
              data-customer-id="${escapeHTML(account.user_id)}">
              View customer history
            </button>

            ${status === "pending" ? `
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
            ` : ""}
          </div>
        </article>
      `;
    }).join("");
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
        <small>Created: ${escapeHTML(formatDate(item.created_at))}</small>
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
        <small>Date: ${escapeHTML(formatDate(item.created_at))}</small>
      </article>
    `).join("");
  }

  async function showCustomerHistory(userId) {
    const box = document.getElementById("aguAdminCustomerHistory");

    try {
      const result = await api("list_bank_accounts", {
        user_id: userId
      });

      const accounts = Array.isArray(result.accounts)
        ? result.accounts
        : [];

      if (!accounts.length) {
        box.innerHTML =
          '<p class="admin-bank-muted">No bank-account history found for this customer.</p>';
        return;
      }

      const first = accounts[0];

      box.innerHTML = `
        <article class="admin-bank-card">
          <strong>Customer account history</strong>
          <small>Name: ${escapeHTML(first.customer_name || "Not available")}</small>
          <small>Email: ${escapeHTML(first.customer_email || "Not available")}</small>
          <small>Customer ID: ${escapeHTML(userId)}</small>
          <small>Total saved bank accounts: ${accounts.length}</small>
          <div class="admin-bank-actions">
            <button type="button" id="aguClearCustomerHistory">
              Close customer history
            </button>
          </div>
          ${accounts.map((account) => `
            <div class="admin-bank-divider"></div>
            <strong>${escapeHTML(account.bank_name)}</strong>
            <small>Account holder: ${escapeHTML(account.account_name)}</small>
            <small>Ending: •••• ${escapeHTML(account.account_last_four)}</small>
            <small>Status: ${escapeHTML(account.verification_status)}</small>
            <small>Added: ${escapeHTML(formatDate(account.created_at))}</small>
            <small>Decision: ${escapeHTML(formatDate(account.verification_date))}</small>
          `).join("")}
        </article>
      `;

    } catch (error) {
      setMessage(error.message, "error");
    }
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
        result.message || `Bank account ${status} successfully.`,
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
      customerFilter = null;

      document.querySelectorAll(
        "#aguAdminBank .admin-bank-tab[data-filter]"
      ).forEach((button) => {
        button.classList.toggle(
          "active",
          button.dataset.filter === activeFilter
        );
      });

      renderAccounts();
      document.getElementById("aguAdminCustomerHistory").innerHTML = "";
      return;
    }

    if (event.target.closest("#aguAdminAll")) {
      activeFilter = "all";
      customerFilter = null;

      document.querySelectorAll(
        "#aguAdminBank .admin-bank-tab[data-filter]"
      ).forEach((button) => button.classList.remove("active"));

      renderAccounts();
      document.getElementById("aguAdminCustomerHistory").innerHTML = "";
      return;
    }

    const customerButton = event.target.closest("[data-customer-id]");

    if (customerButton) {
      await showCustomerHistory(customerButton.dataset.customerId);
      return;
    }

    if (event.target.closest("#aguClearCustomerHistory")) {
      document.getElementById("aguAdminCustomerHistory").innerHTML = "";
      customerFilter = null;
      renderAccounts();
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
      customerFilter = null;
      document.getElementById("aguAdminCustomerHistory").innerHTML = "";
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
