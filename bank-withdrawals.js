
/* ============================================================
   A G U GLOBAL DIGITAL
   CUSTOMER BANK ACCOUNT MANAGEMENT
   PAYSTACK BANK LIST + AUTOMATIC ACCOUNT NAME RESOLUTION
   STRICT SERVER-SIDE PROFILE NAME MATCHING
   ============================================================ */

(() => {
  "use strict";

  const config = window.AGU_CONFIG || {};
  const SUPABASE_URL = config.SUPABASE_URL;
  const SUPABASE_KEY = config.SUPABASE_PUBLISHABLE_KEY;

  if (
    !window.supabase ||
    !SUPABASE_URL ||
    !SUPABASE_KEY
  ) {
    console.error("AGU bank account module: Supabase configuration unavailable.");
    return;
  }

  const db = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
  );

  const FUNCTION_URL =
    `${SUPABASE_URL}/functions/v1/agu-bank-withdrawals`;

  let mounted = false;
  let busy = false;
  let banks = [];
  let resolved = false;
  let resolutionTimer = null;
  let lastResolvedNumber = "";
  let lastResolvedBank = "";

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function message(text, type = "info") {
    const el = document.getElementById("aguBankMessage");
    if (!el) return;

    el.textContent = text;
    el.className = `agu-bank-message ${type}`;
  }

  function styles() {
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

      #aguBankSection h3 {
        margin: 0 0 12px;
      }

      #aguBankSection .agu-bank-muted {
        color: #a9bfd2;
        font-size: 13px;
        line-height: 1.6;
      }

      #aguBankSection .agu-bank-form {
        display: grid;
        grid-template-columns: 1fr;
        gap: 14px;
        margin-top: 18px;
      }

      #aguBankSection label {
        display: block;
        color: #dce9f5;
        font-size: 13px;
        font-weight: 600;
      }

      #aguBankSection input,
      #aguBankSection select {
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

      #aguBankSection select:focus,
      #aguBankSection input:focus {
        border-color: #48b8a0;
      }

      #aguBankSection .agu-bank-button {
        border: 0;
        border-radius: 9px;
        padding: 13px 16px;
        background: #168c70;
        color: #fff;
        font-weight: 700;
        cursor: pointer;
      }

      #aguBankSection .agu-bank-button:disabled {
        opacity: .5;
        cursor: not-allowed;
      }

      #aguBankSection .agu-bank-message {
        margin-top: 13px;
        font-size: 13px;
        line-height: 1.6;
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

      #aguBankSection .agu-name-result {
        display: none;
        padding: 13px;
        border-radius: 10px;
        background: rgba(22,140,112,.12);
        border: 1px solid rgba(72,184,160,.35);
      }

      #aguBankSection .agu-name-result.visible {
        display: block;
      }

      #aguBankSection .agu-name-result strong {
        display: block;
        margin-top: 5px;
        color: #8ee5c6;
      }

      #aguBankSection .agu-bank-list {
        display: grid;
        gap: 11px;
        margin-top: 16px;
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
      }
    `;

    document.head.appendChild(style);
  }

  async function api(path = "", options = {}) {
    const { data, error } = await db.auth.getSession();

    if (error || !data?.session?.access_token) {
      throw new Error("Your session has expired. Please sign in again.");
    }

    const response = await fetch(`${FUNCTION_URL}${path}`, {
      method: options.method || "GET",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${data.session.access_token}`
      },
      ...(options.body
        ? { body: JSON.stringify(options.body) }
        : {})
    });

    const result = await response.json().catch(() => null);

    if (!response.ok || !result || result.success === false) {
      throw new Error(
        result?.message ||
        result?.error ||
        "The bank-account service could not complete the request."
      );
    }

    return result;
  }

  function mount() {
    const dashboard = document.getElementById("dashboardView");
    const summary = dashboard?.querySelector(".summary-grid");

    if (
      !dashboard ||
      !summary ||
      document.getElementById("aguBankSection")
    ) return;

    styles();

    const section = document.createElement("section");
    section.id = "aguBankSection";
    section.className = "section-block";

    section.innerHTML = `
      <div class="eyebrow">SECURE ACCOUNT MANAGEMENT</div>
      <h2>My Bank Accounts</h2>

      <p class="agu-bank-muted">
        Add a Nigerian bank account. AGU automatically checks
        the account name against your registered AGU profile.
        Accounts with mismatched names are rejected.
      </p>

      <form id="aguBankForm" class="agu-bank-form" autocomplete="off">

        <label>
          Select bank
          <select id="aguBankSelect" required>
            <option value="">Loading Nigerian banks…</option>
          </select>
        </label>

        <label>
          Account number
          <input
            id="aguAccountNumber"
            type="text"
            inputmode="numeric"
            maxlength="10"
            minlength="10"
            pattern="[0-9]{10}"
            autocomplete="off"
            required
            placeholder="Enter your 10-digit account number">
        </label>

        <div
          id="aguNameResult"
          class="agu-name-result"
          aria-live="polite">
          <span class="agu-bank-muted">Verified bank account name</span>
          <strong id="aguResolvedName"></strong>
          <small class="agu-bank-muted">
            This name has been checked against your AGU profile.
          </small>
        </div>

        <button
          id="aguSaveBankButton"
          class="agu-bank-button"
          type="submit"
          disabled>
          Verify and Save Bank Account
        </button>
      </form>

      <div
        id="aguBankMessage"
        class="agu-bank-message info"
        role="status"
        aria-live="polite">
        Select your bank and enter your account number.
      </div>

      <div class="agu-bank-divider"></div>

      <h3>Saved bank accounts</h3>
      <div id="aguBankList" class="agu-bank-list">
        <p class="agu-bank-muted">Loading accounts…</p>
      </div>

      <div class="agu-bank-divider"></div>

      <h3>Withdrawal history</h3>
      <p class="agu-bank-muted">
        Withdrawal requests remain disabled. This section
        only displays existing withdrawal records.
      </p>
      <div id="aguWithdrawalList" class="agu-bank-list">
        <p class="agu-bank-muted">Loading history…</p>
      </div>

      <p class="agu-bank-muted" style="margin-top:18px">
        Saving a bank account does not activate withdrawals
        or debit your wallet.
      </p>
    `;

    summary.parentNode.insertBefore(section, summary);

    document.getElementById("aguBankForm")
      .addEventListener("submit", saveAccount);

    document.getElementById("aguBankSelect")
      .addEventListener("change", resetResolution);

    document.getElementById("aguAccountNumber")
      .addEventListener("input", onAccountNumberInput);

    document.getElementById("aguBankList")
      .addEventListener("click", onAccountListClick);

    loadBanks();
    loadAccounts();
    loadWithdrawals();
  }

  async function loadBanks() {
    const select = document.getElementById("aguBankSelect");
    if (!select) return;

    try {
      const result = await api("?view=banks");
      banks = Array.isArray(result.banks) ? result.banks : [];

      if (!banks.length) {
        select.innerHTML =
          '<option value="">No banks currently available</option>';
        message("The bank list could not be loaded.", "error");
        return;
      }

      select.innerHTML =
        '<option value="">Choose your bank</option>' +
        banks.map((bank) => `
          <option
            value="${escapeHTML(bank.code)}"
            data-bank-name="${escapeHTML(bank.name)}">
            ${escapeHTML(bank.name)}
          </option>
        `).join("");

    } catch (error) {
      select.innerHTML =
        '<option value="">Unable to load banks</option>';
      message(error.message, "error");
    }
  }

  function resetResolution() {
    resolved = false;
    lastResolvedNumber = "";
    lastResolvedBank = "";

    const result = document.getElementById("aguNameResult");
    const button = document.getElementById("aguSaveBankButton");

    if (result) result.classList.remove("visible");
    if (button) button.disabled = true;

    if (resolutionTimer) clearTimeout(resolutionTimer);

    message("Enter your 10-digit account number for verification.");
  }

  function onAccountNumberInput() {
    const input = document.getElementById("aguAccountNumber");
    const number = input.value.replace(/\D/g, "").slice(0, 10);

    input.value = number;
    resetResolution();

    if (number.length !== 10) {
      message("Enter all 10 digits of your bank account number.");
      return;
    }

    const bankCode =
      document.getElementById("aguBankSelect").value;

    if (!bankCode) {
      message("Please select your bank first.", "error");
      return;
    }

    message("Checking account details with your bank…");

    resolutionTimer = setTimeout(() => {
      resolveAccount();
    }, 500);
  }

  async function resolveAccount() {
    if (busy) return;

    const bankSelect = document.getElementById("aguBankSelect");
    const numberInput = document.getElementById("aguAccountNumber");

    const bankCode = bankSelect.value;
    const accountNumber = numberInput.value.trim();

    const selected = bankSelect.selectedOptions[0];
    const bankName = selected?.dataset?.bankName || "";

    if (
      !bankCode ||
      !bankName ||
      !/^\d{10}$/.test(accountNumber)
    ) return;

    try {
      busy = true;

      const result = await api("", {
        method: "POST",
        body: {
          action: "resolve_account",
          bank_code: bankCode,
          account_number: accountNumber
        }
      });

      if (
        numberInput.value !== accountNumber ||
        bankSelect.value !== bankCode
      ) return;

      const name = String(result.account_name || "").trim();

      if (!result.verified || !name) {
        throw new Error("The bank account name could not be verified.");
      }

      resolved = true;
      lastResolvedNumber = accountNumber;
      lastResolvedBank = bankCode;

      document.getElementById("aguResolvedName").textContent = name;
      document.getElementById("aguNameResult").classList.add("visible");
      document.getElementById("aguSaveBankButton").disabled = false;

      message(
        "Account name matches your registered AGU profile. You can now save it.",
        "success"
      );

    } catch (error) {
      resolved = false;
      document.getElementById("aguNameResult").classList.remove("visible");
      document.getElementById("aguSaveBankButton").disabled = true;
      message(error.message, "error");
    } finally {
      busy = false;
    }
  }

  async function saveAccount(event) {
    event.preventDefault();

    if (busy) return;

    const bankSelect = document.getElementById("aguBankSelect");
    const numberInput = document.getElementById("aguAccountNumber");
    const button = document.getElementById("aguSaveBankButton");

    const bankCode = bankSelect.value;
    const accountNumber = numberInput.value.trim();
    const selected = bankSelect.selectedOptions[0];
    const bankName = selected?.dataset?.bankName || "";

    if (
      !resolved ||
      lastResolvedNumber !== accountNumber ||
      lastResolvedBank !== bankCode
    ) {
      message("Please complete successful bank account verification first.", "error");
      return;
    }

    if (!bankCode || !bankName || !/^\d{10}$/.test(accountNumber)) {
      message("Select a bank and enter a valid 10-digit account number.", "error");
      return;
    }

    try {
      busy = true;
      button.disabled = true;
      button.textContent = "Rechecking and encrypting…";

      const result = await api("", {
        method: "POST",
        body: {
          action: "save_bank_account",
          bank_code: bankCode,
          bank_name: bankName,
          account_number: accountNumber
        }
      });

      document.getElementById("aguBankForm").reset();
      document.getElementById("aguNameResult").classList.remove("visible");

      resolved = false;
      lastResolvedNumber = "";
      lastResolvedBank = "";

      message(
        result.message ||
        "Your encrypted bank account has been saved and is awaiting administrator verification.",
        "success"
      );

      await loadAccounts();

    } catch (error) {
      message(error.message, "error");
    } finally {
      busy = false;
      button.disabled = true;
      button.textContent = "Verify and Save Bank Account";
    }
  }

  async function loadAccounts() {
    const list = document.getElementById("aguBankList");
    if (!list) return;

    try {
      const result = await api("?view=accounts");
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

  async function onAccountListClick(event) {
    const button = event.target.closest("[data-default-id]");
    if (!button || busy) return;

    const accountId = button.dataset.defaultId;

    if (!accountId) return;

    try {
      busy = true;
      button.disabled = true;

      const result = await api("", {
        method: "POST",
        body: {
          action: "set_default_account",
          account_id: accountId
        }
      });

      message(
        result.message || "Default bank account updated.",
        "success"
      );

      await loadAccounts();

    } catch (error) {
      message(error.message, "error");
    } finally {
      busy = false;
      button.disabled = false;
    }
  }

  async function loadWithdrawals() {
    const list = document.getElementById("aguWithdrawalList");
    if (!list) return;

    try {
      const result = await api("?view=withdrawals");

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
    const { data, error } = await db.auth.getSession();
    if (error) return;

    if (data?.session?.user) {
      mount();
    } else {
      mounted = false;
      document.getElementById("aguBankSection")?.remove();
    }
  }

  db.auth.onAuthStateChange((event, session) => {
    if (session?.user) {
      setTimeout(mount, 0);
    } else {
      mounted = false;
      document.getElementById("aguBankSection")?.remove();
    }
  });

  const observer = new MutationObserver(() => {
    const dashboard = document.getElementById("dashboardView");

    if (
      dashboard &&
      !dashboard.classList.contains("hidden") &&
      !document.getElementById("aguBankSection")
    ) {
      mount();
    }
  });

  document.addEventListener("DOMContentLoaded", () => {
    const dashboard = document.getElementById("dashboardView");

    if (dashboard) {
      observer.observe(dashboard, {
        attributes: true,
        attributeFilter: ["class"]
      });
    }

    checkSession();
  });
})();
