
/* ============================================================
   A G U GLOBAL DIGITAL
   CUSTOMER WITHDRAWAL INTERFACE
   SAFE PREVIEW — NO WALLET DEBIT OR WITHDRAWAL SUBMISSION
   ============================================================ */

(() => {
  "use strict";

  const config = window.AGU_CONFIG || {};
  const SUPABASE_URL = config.SUPABASE_URL;
  const SUPABASE_KEY = config.SUPABASE_PUBLISHABLE_KEY;

  if (!window.supabase || !SUPABASE_URL || !SUPABASE_KEY) {
    console.error("AGU withdrawal interface: Supabase unavailable.");
    return;
  }

  const db = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
  );

  const FUNCTION_URL =
    `${SUPABASE_URL}/functions/v1/y-agu-bank-withdrawal`;

  const FIXED_FEE = 50;
  const PERCENTAGE_FEE = 1;

  let overlay;
  let accounts = [];
  let loading = false;

  const money = value =>
    new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: "NGN"
    }).format(Number(value) || 0);

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function addStyles() {
    if (document.getElementById("aguWithdrawalStyles")) return;

    const style = document.createElement("style");
    style.id = "aguWithdrawalStyles";

    style.textContent = `
      .agu-withdraw-overlay {
        position: fixed;
        inset: 0;
        z-index: 99999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(0,0,0,.78);
        overflow-y: auto;
      }

      .agu-withdraw-overlay.hidden {
        display: none;
      }

      .agu-withdraw-dialog {
        position: relative;
        box-sizing: border-box;
        width: 100%;
        max-width: 470px;
        max-height: 90vh;
        overflow-y: auto;
        padding: 24px;
        border: 1px solid #34516d;
        border-radius: 18px;
        background: #0b2540;
        color: #fff;
      }

      .agu-withdraw-dialog h2 {
        margin: 8px 0;
      }

      .agu-withdraw-dialog label {
        display: block;
        margin-top: 16px;
        color: #dce9f5;
        font-size: 13px;
        font-weight: 600;
      }

      .agu-withdraw-dialog input,
      .agu-withdraw-dialog select {
        box-sizing: border-box;
        width: 100%;
        margin-top: 7px;
        padding: 13px;
        border: 1px solid #34516d;
        border-radius: 9px;
        background: #071b32;
        color: #fff;
        font: inherit;
      }

      .agu-withdraw-close {
        position: absolute;
        top: 12px;
        right: 14px;
        border: 0;
        background: transparent;
        color: #fff;
        font-size: 28px;
        cursor: pointer;
      }

      .agu-withdraw-summary {
        margin-top: 18px;
        padding: 15px;
        border: 1px solid #34516d;
        border-radius: 12px;
        background: #071b32;
      }

      .agu-withdraw-line {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        margin: 10px 0;
        font-size: 13px;
      }

      .agu-withdraw-total {
        padding-top: 12px;
        border-top: 1px solid #34516d;
        font-weight: 800;
        font-size: 16px;
      }

      .agu-withdraw-muted {
        color: #a9bfd2;
        font-size: 13px;
        line-height: 1.6;
      }

      .agu-withdraw-warning {
        margin-top: 16px;
        padding: 12px;
        border: 1px solid #80642e;
        border-radius: 9px;
        background: rgba(128,100,46,.15);
        color: #ffdc91;
        font-size: 13px;
        line-height: 1.6;
      }

      .agu-withdraw-submit {
        width: 100%;
        margin-top: 17px;
        padding: 14px;
        border: 0;
        border-radius: 9px;
        background: #168c70;
        color: white;
        font-weight: 700;
        opacity: .5;
        cursor: not-allowed;
      }

      .agu-withdraw-message {
        margin-top: 12px;
        color: #a9bfd2;
        font-size: 13px;
        line-height: 1.6;
      }
    `;

    document.head.appendChild(style);
  }

  function createDialog() {
    if (overlay) return;

    addStyles();

    overlay = document.createElement("div");
    overlay.id = "aguWithdrawOverlay";
    overlay.className = "agu-withdraw-overlay hidden";

    overlay.innerHTML = `
      <section
        class="agu-withdraw-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="aguWithdrawTitle">

        <button
          type="button"
          class="agu-withdraw-close"
          id="aguWithdrawClose"
          aria-label="Close">&times;</button>

        <div class="eyebrow">A G U GLOBAL DIGITAL</div>

        <h2 id="aguWithdrawTitle">Withdraw NGN</h2>

        <p class="agu-withdraw-muted">
          Request a withdrawal to one of your verified Nigerian
          bank accounts.
        </p>

        <label for="aguWithdrawAccount">
          Select verified bank account
        </label>

        <select id="aguWithdrawAccount">
          <option value="">Loading verified accounts...</option>
        </select>

        <label for="aguWithdrawAmount">
          Withdrawal amount
        </label>

        <input
          id="aguWithdrawAmount"
          type="number"
          inputmode="decimal"
          min="1"
          step="0.01"
          placeholder="Enter amount in NGN">

        <div class="agu-withdraw-summary">
          <div class="agu-withdraw-line">
            <span>Withdrawal amount</span>
            <strong id="aguWithdrawReceive">₦0.00</strong>
          </div>

          <div class="agu-withdraw-line">
            <span>Fixed fee</span>
            <strong>₦50.00</strong>
          </div>

          <div class="agu-withdraw-line">
            <span>Percentage fee (1%)</span>
            <strong id="aguWithdrawPercent">₦0.00</strong>
          </div>

          <div class="agu-withdraw-line">
            <span>Total withdrawal fee</span>
            <strong id="aguWithdrawFee">₦50.00</strong>
          </div>

          <div class="agu-withdraw-line agu-withdraw-total">
            <span>Total wallet debit</span>
            <strong id="aguWithdrawTotal">₦0.00</strong>
          </div>
        </div>

        <div class="agu-withdraw-warning">
          <strong>Withdrawal requests are not yet active.</strong>
          This form is currently a preview. No request will be
          submitted and your wallet will not be debited.
        </div>

        <button
          id="aguWithdrawSubmit"
          class="agu-withdraw-submit"
          type="button"
          disabled>
          Withdrawal submission unavailable
        </button>

        <div
          id="aguWithdrawMessage"
          class="agu-withdraw-message"
          role="status"
          aria-live="polite">
          Select a verified bank account and enter an amount.
        </div>
      </section>
    `;

    document.body.appendChild(overlay);

    document.getElementById("aguWithdrawClose")
      .addEventListener("click", closeDialog);

    overlay.addEventListener("click", event => {
      if (event.target === overlay) closeDialog();
    });

    document.getElementById("aguWithdrawAmount")
      .addEventListener("input", calculate);

    document.getElementById("aguWithdrawAccount")
      .addEventListener("change", calculate);
  }

  async function api(path) {
    const { data, error } = await db.auth.getSession();

    if (error || !data?.session?.access_token) {
      throw new Error("Your session has expired. Please sign in again.");
    }

    const response = await fetch(`${FUNCTION_URL}${path}`, {
      method: "GET",
      headers: {
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${data.session.access_token}`
      }
    });

    const result = await response.json().catch(() => null);

    if (!response.ok || !result || result.success === false) {
      throw new Error(
        result?.message ||
        result?.error ||
        "Unable to load your bank accounts."
      );
    }

    return result;
  }

  async function loadVerifiedAccounts() {
    const select = document.getElementById("aguWithdrawAccount");
    const message = document.getElementById("aguWithdrawMessage");

    select.innerHTML = '<option value="">Loading accounts...</option>';

    try {
      const result = await api("?view=accounts");

      accounts = (Array.isArray(result.accounts) ? result.accounts : [])
        .filter(account =>
          account.verification_status === "verified"
        );

      if (!accounts.length) {
        select.innerHTML =
          '<option value="">No verified bank accounts available</option>';

        message.textContent =
          "You need an administrator-verified bank account before you can request a withdrawal.";

        return;
      }

      select.innerHTML =
        '<option value="">Choose a bank account</option>' +
        accounts.map(account => `
          <option value="${escapeHTML(account.id)}">
            ${escapeHTML(account.bank_name)}
            — ${escapeHTML(account.account_name)}
            — •••• ${escapeHTML(account.account_last_four)}
            ${account.is_default ? "(Default)" : ""}
          </option>
        `).join("");

      const defaultAccount = accounts.find(account =>
        account.is_default === true
      );

      if (defaultAccount) {
        select.value = defaultAccount.id;
      }

      calculate();

      message.textContent =
        "Your verified bank accounts have been loaded. Withdrawal submission is not active yet.";

    } catch (error) {
      select.innerHTML =
        '<option value="">Unable to load accounts</option>';

      message.textContent = error.message;
    }
  }

  function calculate() {
    const amountInput = document.getElementById("aguWithdrawAmount");
    if (!amountInput) return;

    const amount = Number(amountInput.value);

    const valid = Number.isFinite(amount) && amount > 0;

    const percentageFee = valid
      ? Math.round(amount * PERCENTAGE_FEE) / 100
      : 0;

    const fee = FIXED_FEE + percentageFee;
    const total = valid ? amount + fee : 0;

    document.getElementById("aguWithdrawReceive").textContent =
      money(valid ? amount : 0);

    document.getElementById("aguWithdrawPercent").textContent =
      money(percentageFee);

    document.getElementById("aguWithdrawFee").textContent =
      money(valid ? fee : 0);

    document.getElementById("aguWithdrawTotal").textContent =
      money(total);

    // Intentionally disabled until live withdrawal security is complete.
    document.getElementById("aguWithdrawSubmit").disabled = true;
  }

  async function openDialog() {
    createDialog();

    overlay.classList.remove("hidden");
    document.body.style.overflow = "hidden";

    document.getElementById("aguWithdrawAmount").value = "";

    calculate();

    if (!loading) {
      loading = true;
      await loadVerifiedAccounts();
      loading = false;
    }
  }

  function closeDialog() {
    if (!overlay) return;

    overlay.classList.add("hidden");
    document.body.style.overflow = "";
  }

  document.addEventListener("click", event => {
    const button = event.target.closest("#withdrawWalletBtn");

    if (!button) return;

    event.preventDefault();
    openDialog();
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeDialog();
  });

})();
