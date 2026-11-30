
/* ============================================================
   A G U GLOBAL DIGITAL
   CUSTOMER BANK ACCOUNTS
   Secure bank-account management — withdrawals remain disabled
   ============================================================ */

(() => {
  "use strict";

  const CONFIG = window.AGU_CONFIG || {};
  const SUPABASE_URL = CONFIG.SUPABASE_URL;
  const SUPABASE_KEY = CONFIG.SUPABASE_PUBLISHABLE_KEY;

  const FUNCTION_URL =
    `${SUPABASE_URL}/functions/v1/agu-bank-withdrawals`;

  let client = null;
  let currentUser = null;
  let mounted = false;
  let loading = false;

  if (
    !window.supabase ||
    !SUPABASE_URL ||
    !SUPABASE_KEY
  ) {
    console.error("AGU bank accounts: Supabase configuration unavailable.");
    return;
  }

  client = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
  );

  const escapeHTML = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);

  function showMessage(message, type = "info") {
    const element = document.getElementById("aguBankMessage");
    if (!element) return;

    element.textContent = message;
    element.className = `agu-bank-message ${type}`;
  }

  function getStyles() {
    if (document.getElementById("aguBankStyles")) return;

    const style = document.createElement("style");
    style.id = "aguBankStyles";

    style.textContent = `
      #aguBankSection {
        margin: 26px 0;
        padding: 22px;
        border: 1px solid rgba(100,160,210,.18);
        border-radius: 18px;
        background: linear-gradient(145deg,#0b2540,#071b32);
        color: #fff;
      }

      #aguBankSection h2 {
        margin: 5px 0 8px;
      }

      #aguBankSection .agu-bank-muted {
        color: #a9bfd2;
        font-size: 13px;
        line-height: 1.6;
      }

      #aguBankSection .agu-bank-form {
        display: grid;
        grid-template-columns: repeat(2,minmax(0,1fr));
        gap: 13px;
        margin-top: 18px;
      }

      #aguBankSection label {
        display: block;
        color: #dce9f5;
        font-size: 13px;
        font-weight: 600;
      }

      #aguBankSection input {
        box-sizing: border-box;
        width: 100%;
        margin-top: 7px;
        padding: 13px;
        border: 1px solid #34516d;
        border-radius: 9px;
        background: #071b32;
        color: #fff;
        font: inherit;
        outline: none;
      }

      #aguBankSection input:focus {
        border-color: #48b8a0;
      }

      #aguBankSection .agu-bank-full {
        grid-column: 1 / -1;
      }

      #aguBankSection .agu-bank-button {
        border: 0;
        border-radius: 9px;
        padding: 12px 16px;
        background: #168c70;
        color: #fff;
        font-weight: 700;
        cursor: pointer;
      }

      #aguBankSection .agu-bank-button:disabled {
        opacity: .55;
        cursor: not-allowed;
      }

      #aguBankSection .agu-bank-message {
        margin-top: 13px;
        font-size: 13px;
        line-height: 1.5;
      }

      #aguBankSection .agu-bank-message.error {
        color: #ff9999;
      }

      #aguBankSection .agu-bank-message.success {
        color: #77e0b7;
      }

      #aguBankSection .agu-bank-message.info {
        color: #a9bfd2;
      }

      #aguBankSection .agu-bank-list {
        display: grid;
        gap: 11px;
        margin-top: 18px;
      }

      #aguBankSection .agu-bank-item {
        padding: 15px;
        border: 1px solid #294661;
        border-radius: 12px;
        background: rgba(255,255,255,.035);
      }

      #aguBankSection .agu-bank-item strong {
        display: block;
        margin-bottom: 5px;
      }

      #aguBankSection .agu-bank-item small {
        display: block;
        margin-top: 5px;
        color: #a9bfd2;
      }

      #aguBankSection .agu-bank-status {
        display: inline-block;
        margin-top: 9px;
        padding: 5px 9px;
        border-radius: 20px;
        background: #493b20;
        color: #ffd98a;
        font-size: 11px;
      }

      #aguBankSection .agu-bank-default {
        background: #153e37;
        color: #8ee5c6;
      }

      #aguBankSection .agu-bank-item button {
        margin-top: 10px;
        padding: 8px 12px;
        border: 1px solid #52718c;
        border-radius: 7px;
        background: transparent;
        color: #fff;
        cursor: pointer;
      }

      #aguBankSection .agu-bank-divider {
        height: 1px;
        margin: 22px 0;
        background: #294661;
      }

      @media(max-width:600px) {
        #aguBankSection {
          padding: 16px;
        }

        #aguBankSection .agu-bank-form {
          grid-template-columns: 1fr;
        }

        #aguBankSection .agu-bank-full {
          grid-column: auto;
        }
      }
    `;

    document.head.appendChild(style);
  }

  function mountSection() {
    const dashboard = document.getElementById("dashboardView");
    const summary = dashboard?.querySelector(".summary-grid");

    if (!dashboard || !summary || document.getElementById("aguBankSection")) {
      return;
    }

    getStyles();

    const section = document.createElement("section");
    section.id = "aguBankSection";
    section.className = "section-block";

    section.innerHTML = `
      <div class="eyebrow">SECURE ACCOUNT MANAGEMENT</div>
      <h2>My Bank Accounts</h2>

      <p class="agu-bank-muted">
        Add a Nigerian bank account for future withdrawals.
        Account details are encrypted before storage.
        Every new account requires administrator verification.
      </p>

      <form id="aguBankForm" class="agu-bank-form" autocomplete="off">
        <label>
          Bank name
          <input
            id="aguBankName"
            type="text"
            maxlength="100"
            required
            placeholder="e.g. Access Bank">
        </label>

        <label>
          Bank code
          <input
            id="aguBankCode"
            type="text"
            maxlength="20"
            required
            placeholder="Bank code">
        </label>

        <label class="agu-bank-full">
          Account holder name
          <input
            id="aguAccountName"
            type="text"
            maxlength="100"
            required
            placeholder="Name registered with the bank">
        </label>

        <label class="agu-bank-full">
          Account number
          <input
            id="aguAccountNumber"
            type="text"
            inputmode="numeric"
            maxlength="10"
            minlength="10"
            pattern="[0-9]{10}"
            required
            placeholder="Enter your 10-digit account number">
        </label>

        <button
          id="aguSaveBankButton"
          class="agu-bank-button agu-bank-full"
          type="submit">
          Save Bank Account Securely
        </button>
      </form>

      <div
        id="aguBankMessage"
        class="agu-bank-message info"
        role="status"
        aria-live="polite">
        Your account will be pending verification after saving.
      </div>

      <div class="agu-bank-divider"></div>

      <h3>Saved bank accounts</h3>
      <div id="aguBankList" class="agu-bank-list">
        <p class="agu-bank-muted">Loading your accounts…</p>
      </div>

      <div class="agu-bank-divider"></div>

      <h3>Withdrawal history</h3>
      <p class="agu-bank-muted">
        Withdrawal requests are not available yet.
        This section only displays existing records.
      </p>
      <div id="aguWithdrawalList" class="agu-bank-list">
        <p class="agu-bank-muted">Loading history…</p>
      </div>

      <p class="agu-bank-muted" style="margin-top:18px">
        Security notice: Saving a bank account does not activate
        withdrawals or move money from your wallet.
      </p>
    `;

    summary.parentNode.insertBefore(section, summary);
    mounted = true;

    document
      .getElementById("aguBankForm")
      .addEventListener("submit", saveBankAccount);

    document
      .getElementById("aguBankList")
      .addEventListener("click", handleAccountAction);

    loadAccounts();
    loadWithdrawals();
  }

  async function request(path, options = {}) {
    const { data: sessionData, error: sessionError } =
      await client.auth.getSession();

    if (sessionError || !sessionData?.session?.access_token) {
      throw new Error("Please sign in again to manage bank accounts.");
    }

    const token = sessionData.session.access_token;

    const response = await fetch(`${FUNCTION_URL}${path}`, {
      method: options.method || "GET",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${token}`
      },
      ...(options.body
        ? { body: JSON.stringify(options.body) }
        : {})
    });

    let result;

    try {
      result = await response.json();
    } catch {
      throw new Error("The bank-account service returned an invalid response.");
    }

    if (!response.ok || result.success === false) {
      throw new Error(
        result.message ||
        result.error ||
        "The bank-account request could not be completed."
      );
    }

    return result;
  }

  async function saveBankAccount(event) {
    event.preventDefault();

    if (loading) return;

    const bankName =
      document.getElementById("aguBankName").value.trim();

    const bankCode =
      document.getElementById("aguBankCode").value.trim();

    const accountName =
      document.getElementById("aguAccountName").value.trim();

    const accountNumber =
      document.getElementById("aguAccountNumber").value.trim();

    if (!/^\d{10}$/.test(accountNumber)) {
      showMessage("Enter a valid 10-digit Nigerian account number.", "error");
      return;
    }

    if (!bankName || !bankCode || !accountName) {
      showMessage("Please complete all bank-account fields.", "error");
      return;
    }

    const button = document.getElementById("aguSaveBankButton");

    try {
      loading = true;
      button.disabled = true;
      button.textContent = "Encrypting and saving…";

      const result = await request("", {
        method: "POST",
        body: {
          action: "save_bank_account",
          bank_name: bankName,
          bank_code: bankCode,
          account_name: accountName,
          account_number: accountNumber
        }
      });

      document.getElementById("aguBankForm").reset();

      showMessage(
        result.message ||
        "Bank account saved. It is awaiting administrator verification.",
        "success"
      );

      await loadAccounts();
    } catch (error) {
      showMessage(error.message, "error");
    } finally {
      loading = false;
      button.disabled = false;
      button.textContent = "Save Bank Account Securely";
    }
  }

  async function loadAccounts() {
    const list = document.getElementById("aguBankList");
    if (!list) return;

    try {
      const result = await request("?view=accounts");
      const accounts = Array.isArray(result.accounts)
        ? result.accounts
        : [];

      if (!accounts.length) {
        list.innerHTML =
          '<p class="agu-bank-muted">You have not saved a bank account yet.</p>';
        return;
      }

      list.innerHTML = accounts.map((account) => {
        const id = escapeHTML(account.id);
        const bank = escapeHTML(account.bank_name);
        const name = escapeHTML(account.account_name);
        const lastFour = escapeHTML(account.account_last_four);
        const status = escapeHTML(
          account.verification_status || "pending"
        );
        const isDefault = account.is_default === true;

        return `
          <article class="agu-bank-item">
            <strong>${bank}</strong>
            <span>${name}</span>
            <small>Account ending in •••• ${lastFour}</small>
            <span class="agu-bank-status">${status.toUpperCase()}</span>
            ${isDefault
              ? '<span class="agu-bank-status agu-bank-default">DEFAULT ACCOUNT</span>'
              : ""}
            ${!isDefault && status === "verified"
              ? `<button type="button" data-default-id="${id}">
                   Set as default
                 </button>`
              : ""}
          </article>
        `;
      }).join("");
    } catch (error) {
      list.textContent = error.message;
    }
  }

  async function handleAccountAction(event) {
    const button = event.target.closest("[data-default-id]");
    if (!button) return;

    const accountId = button.dataset.defaultId;

    if (!accountId) return;

    button.disabled = true;

    try {
      const result = await request("", {
        method: "POST",
        body: {
          action: "set_default_account",
          account_id: accountId
        }
      });

      showMessage(
        result.message || "Default bank account updated.",
        "success"
      );

      await loadAccounts();
    } catch (error) {
      showMessage(error.message, "error");
    } finally {
      button.disabled = false;
    }
  }

  async function loadWithdrawals() {
    const list = document.getElementById("aguWithdrawalList");
    if (!list) return;

    try {
      const result = await request("?view=withdrawals");
      const withdrawals = Array.isArray(result.withdrawals)
        ? result.withdrawals
        : [];

      if (!withdrawals.length) {
        list.innerHTML =
          '<p class="agu-bank-muted">No withdrawal records found.</p>';
        return;
      }

      list.innerHTML = withdrawals.map((item) => `
        <article class="agu-bank-item">
          <strong>₦${escapeHTML(item.amount)}</strong>
          <small>Reference: ${escapeHTML(item.reference)}</small>
          <small>Status: ${escapeHTML(item.status)}</small>
          <small>${escapeHTML(item.created_at || "")}</small>
        </article>
      `).join("");
    } catch (error) {
      list.textContent = error.message;
    }
  }

  async function checkSession() {
    const { data, error } = await client.auth.getSession();

    if (error) return;

    currentUser = data?.session?.user || null;

    if (currentUser) {
      mountSection();
    } else {
      mounted = false;
      document.getElementById("aguBankSection")?.remove();
    }
  }

  client.auth.onAuthStateChange((event, session) => {
    currentUser = session?.user || null;

    if (currentUser) {
      setTimeout(mountSection, 0);
    } else {
      mounted = false;
      document.getElementById("aguBankSection")?.remove();
    }
  });

  const dashboardObserver = new MutationObserver(() => {
    const dashboard = document.getElementById("dashboardView");

    if (
      dashboard &&
      !dashboard.classList.contains("hidden") &&
      !mounted
    ) {
      mountSection();
    }
  });

  document.addEventListener("DOMContentLoaded", () => {
    const dashboard = document.getElementById("dashboardView");

    if (dashboard) {
      dashboardObserver.observe(dashboard, {
        attributes: true,
        attributeFilter: ["class"]
      });
    }

    checkSession();
  });
})();
