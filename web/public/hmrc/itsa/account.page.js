// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// page-chrome.js gives the text in the reader's language; without it (in a unit test) the English stands.
const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

const PENDING_KEY = "pendingItsaAccountRequest";
const HMRC_ONLINE_SERVICES = "https://www.gov.uk/log-in-file-self-assessment-tax-return";
const NOT_FOUND_CODES = new Set(["MATCHING_RESOURCE_NOT_FOUND", "NOT_FOUND"]);

const formatDate = HmrcDisplayFormat.formatDate;
const formatDateRange = HmrcDisplayFormat.formatDateRange;
const formatAmount = HmrcDisplayFormat.formatAmount;
const formatText = HmrcDisplayFormat.formatText;

const codingOutTaxYearSelect = document.getElementById("codingOutTaxYear");
window.CarriedIdentifiers.buildTaxYearSelect(codingOutTaxYearSelect);
window.CarriedIdentifiers.bind("nino", document.getElementById("nino"));
window.CarriedIdentifiers.bind("utr", document.getElementById("utr"));

/** The start of the last tax year and today, as YYYY-MM-DD: the date range the page reads unless changed. */
function defaultDateRange(today = new Date()) {
  const currentStartYear = Number(window.CarriedIdentifiers.currentTaxYear(today).slice(0, 4));
  const pad = (number) => String(number).padStart(2, "0");
  return {
    fromDate: `${currentStartYear - 1}-04-06`,
    toDate: `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`,
  };
}

function previousTaxYear(today = new Date()) {
  const currentStartYear = Number(window.CarriedIdentifiers.currentTaxYear(today).slice(0, 4));
  return `${currentStartYear - 1}-${String(currentStartYear % 100).padStart(2, "0")}`;
}

function setDefaults() {
  const { fromDate, toDate } = defaultDateRange();
  document.getElementById("fromDate").value = fromDate;
  document.getElementById("toDate").value = toDate;
  codingOutTaxYearSelect.value = previousTaxYear();
}

function element(tag, attributes = {}, ...children) {
  const created = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => created.setAttribute(name, value));
  created.append(...children.filter((child) => child !== null && child !== undefined));
  return created;
}

// replaceChildren writes a null child as the text "null", so the optional parts are left out first.
function replaceWithParts(container, ...parts) {
  container.replaceChildren(...parts.filter((part) => part !== null && part !== undefined));
}

function noData(text) {
  return element("p", { class: "no-data" }, text);
}

// A section whose read failed says so; its empty sentence would tell the person HMRC holds nothing.
function readFailed(text) {
  return element("p", { class: "no-data read-failed" }, text);
}

function table(headings, rows) {
  const headerRow = element(
    "tr",
    {},
    ...headings.map(([text, className]) => element("th", className ? { scope: "col", class: className } : { scope: "col" }, text)),
  );
  return HmrcDisplayFormat.scrollable(
    element("table", { class: "results-table" }, element("thead", {}, headerRow), element("tbody", {}, ...rows)),
  );
}

function moneyCell(value) {
  return element("td", { class: "money-column" }, formatAmount(value));
}

function definitionList(entries) {
  return element(
    "dl",
    { class: "account-figures" },
    ...entries.filter(([, value]) => value !== null).flatMap(([term, value]) => [element("dt", {}, term), element("dd", {}, value)]),
  );
}

// HMRC's codes compared without their spaces, hyphens and case: "ITSA- POA 1" and "ITSA - POA 1" are one.
function codeKey(code) {
  return String(code ?? "")
    .replace(/[^0-9A-Za-z]/g, "")
    .toLowerCase();
}

// Called as a row is drawn, so the reader's language has loaded. HMRC's text stands for a code with no words here.
function documentDescriptionText(code) {
  const words = {
    itsapoa1: () => siteText("itsa-account.doc-poa1", "First payment on account"),
    itsapoa2: () => siteText("itsa-account.doc-poa2", "Second payment on account"),
    itsabalcharge: () => siteText("itsa-account.doc-balancing", "Balancing payment"),
    newcharge: () => siteText("itsa-account.doc-new-charge", "New charge"),
    trmnewcharge: () => siteText("itsa-account.doc-return-charge", "Charge from your tax return"),
    trmamendcharge: () => siteText("itsa-account.doc-amended-return-charge", "Charge from your amended tax return"),
    clearingdocument: () => siteText("itsa-account.doc-clearing", "Clearing entry"),
    payment: () => siteText("itsa-account.doc-payment", "Payment"),
    repayment: () => siteText("itsa-account.doc-repayment", "Repayment to you"),
  }[codeKey(code)];
  return words ? words() : formatText(code);
}

// HMRC's paymentMethod is free text of up to 30 characters ("BACS RECEIPTS"); the texts known here
// are named in words and any other is shown as HMRC sent it.
function paymentMethodText(method) {
  const bacs = () => siteText("itsa-account.method-bacs", "Bank transfer (Bacs)");
  const fasterPayments = () => siteText("itsa-account.method-faster-payments", "Bank transfer (Faster Payments)");
  const chaps = () => siteText("itsa-account.method-chaps", "Bank transfer (CHAPS)");
  const card = () => siteText("itsa-account.method-card", "Debit or credit card");
  const directDebit = () => siteText("itsa-account.method-direct-debit", "Direct Debit");
  const cheque = () => siteText("itsa-account.method-cheque", "Cheque");
  const words = {
    bacs,
    bacsreceipts: bacs,
    fasterpayments: fasterPayments,
    fasterpaymentsreceipts: fasterPayments,
    fasterpaymentreceipts: fasterPayments,
    chaps,
    chapsreceipts: chaps,
    paymentbycard: card,
    card,
    debitcard: card,
    creditcard: card,
    debitcardreceipts: card,
    creditcardreceipts: card,
    directdebit: directDebit,
    directdebitreceipts: directDebit,
    cheque,
    cheques: cheque,
    chequereceipts: cheque,
  }[codeKey(method)];
  return words ? words() : formatText(method);
}

function amountWithDue(amount, dueDate) {
  if (amount === undefined || amount === null) return null;
  return dueDate
    ? siteText("itsa-account.amount-due-on", "{amount}, due {date}", { amount: formatAmount(amount), date: formatDate(dueDate) })
    : formatAmount(amount);
}

function optionalAmount(value) {
  return value === undefined || value === null ? null : formatAmount(value);
}

// An HMRC refusal as the page shows it: HMRC's own message where it gave one.
class AccountReadError extends Error {
  constructor(status, body) {
    const hmrcBody = body?.responseBody || {};
    super(hmrcBody.message || body?.userMessage || body?.message || `HTTP ${status}`);
    this.status = status;
    this.code = hmrcBody.code || body?.error?.code || body?.code;
    this.reason = body?.reason;
    this.body = body;
  }

  get notFound() {
    return this.status === 404 || NOT_FOUND_CODES.has(this.code);
  }
}

// A practice opens this page for a client from the practice page, which keeps the client in this
// session's storage; the reads then go out under the practice's HMRC grant.
const AGENT_CLIENT_KEY = "itsaAccountClient";
const PRACTICE_GRANT_KEY = "practiceHmrcGrantId";

function readAgentClient() {
  if (new URLSearchParams(location.search).get("as") !== "agent") return null;
  try {
    const client = JSON.parse(sessionStorage.getItem(AGENT_CLIENT_KEY) || "null");
    return client?.nino ? client : null;
  } catch {
    return null;
  }
}

const agentClient = readAgentClient();

// What Submit says when it refuses a practice's read of a client's account before asking HMRC.
function clientRefusalText(code) {
  switch (code) {
    case "client-not-authorised":
      return siteText(
        "itsa-account.client-not-authorised",
        "Your practice is not authorised to act for this client for Income Tax. Check the client's authorisation on the practice page.",
      );
    case "client-without-nino":
      return siteText(
        "itsa-account.client-without-nino",
        "This client has no National Insurance number on record. Add it to the client on the practice page, then open the account again.",
      );
    case "client-nino-mismatch":
      return siteText(
        "itsa-account.client-nino-mismatch",
        "That National Insurance number is not this client's. Open the account again from the practice page.",
      );
    default:
      return null;
  }
}

function errorText(error) {
  if (error instanceof AccountReadError && error.notFound) {
    return siteText("itsa-account.no-account-data", "HMRC holds no account data for this period");
  }
  if (agentClient && error instanceof AccountReadError) {
    const refusal = clientRefusalText(error.code);
    if (refusal) return refusal;
  }
  // A supporting agent has no access to this API.
  if (agentClient && error instanceof AccountReadError && error.code === "CLIENT_OR_AGENT_NOT_AUTHORISED") {
    return siteText("itsa-account.main-agent-only", "Only your client's main agent can see their HMRC account");
  }
  if (error instanceof AccountReadError) {
    const sentence = window.itsaAccountRejections?.sentenceFor(error.code);
    if (sentence) return sentence;
  }
  return error.message;
}

async function requestHeaders(hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const headers = { "x-mcp-hmrc-grant": hmrcGrantId, "Content-Type": "application/json", ...govClientHeaders, "x-wait-time-ms": "0" };
  const hmrcAccount = await window.readHmrcAccount?.();
  if (hmrcAccount) headers.hmrcAccount = hmrcAccount;
  return headers;
}

async function readAccount(route, query, request) {
  const params = new URLSearchParams({ nino: request.nino, ...query });
  if (request.clientId) params.append("clientId", request.clientId);
  if (request.runFraudPreventionHeaderValidation) params.append("runFraudPreventionHeaderValidation", "true");
  const response = await window.authorizedFetch(`/api/v1/hmrc/itsa/account/${route}?${params}`, {
    method: "GET",
    headers: request.headers,
    pollPendingMessage: siteText("widget.still-processing", "Still processing..."),
  });
  const body = await response.json();
  if (!response.ok) throw new AccountReadError(response.status, body);
  return body;
}

function withScenario(query, scenario) {
  return scenario ? { ...query, "Gov-Test-Scenario": scenario } : query;
}

// One sentence for where the person stands: overdue, due soon, due later, in credit, or nothing owed.
function balanceLead(balanceDetails) {
  const number = (value) => Number(value) || 0;
  const overdue = number(balanceDetails.overdueAmount);
  const payable = number(balanceDetails.payableAmount);
  const pending = number(balanceDetails.pendingChargeDueAmount);
  const total = number(balanceDetails.totalBalance);
  const credit = Math.max(number(balanceDetails.availableCredit), total < 0 ? -total : 0);
  if (overdue > 0) {
    return balanceDetails.earliestPaymentDateOverdue
      ? siteText(
          "itsa-account.lead-overdue-since",
          "You have {amount} overdue, since {date}. Pay it as soon as you can: HMRC charges interest.",
          {
            amount: formatAmount(overdue),
            date: formatDate(balanceDetails.earliestPaymentDateOverdue),
          },
        )
      : siteText("itsa-account.lead-overdue", "You have {amount} overdue. Pay it as soon as you can: HMRC charges interest.", {
          amount: formatAmount(overdue),
        });
  }
  if (payable > 0) {
    return balanceDetails.payableDueDate
      ? siteText("itsa-account.lead-payable", "You have {amount} to pay by {date}.", {
          amount: formatAmount(payable),
          date: formatDate(balanceDetails.payableDueDate),
        })
      : siteText("itsa-account.lead-payable-soon", "You have {amount} to pay soon.", { amount: formatAmount(payable) });
  }
  if (pending > 0) {
    return balanceDetails.pendingChargeDueDate
      ? siteText("itsa-account.lead-pending", "Nothing is due yet. {amount} falls due on {date}.", {
          amount: formatAmount(pending),
          date: formatDate(balanceDetails.pendingChargeDueDate),
        })
      : siteText("itsa-account.lead-pending-undated", "Nothing is due yet. {amount} falls due later.", { amount: formatAmount(pending) });
  }
  if (credit > 0) {
    return siteText("itsa-account.lead-credit", "You owe nothing, and you have {amount} in credit with HMRC.", {
      amount: formatAmount(credit),
    });
  }
  return siteText("itsa-account.lead-nothing-owed", "You owe nothing.");
}

function renderBalance(balanceDetails, failed) {
  const container = document.getElementById("balanceContent");
  if (failed) {
    container.replaceChildren(readFailed(siteText("itsa-account.balance-read-failed", "Could not read your balance from HMRC.")));
    return;
  }
  if (!balanceDetails) {
    container.replaceChildren(noData(siteText("itsa-account.no-balance", "HMRC returned no balance for this period.")));
    return;
  }
  const refundRequested = [balanceDetails.firstPendingAmountRequested, balanceDetails.secondPendingAmountRequested].filter(
    (amount) => Number(amount) > 0,
  );
  const refundNote = refundRequested.length
    ? element(
        "p",
        { id: "refundRequested" },
        siteText("itsa-account.refund-in-progress", "HMRC is dealing with the refund you asked for: {amount}. Follow it in", {
          amount: refundRequested.map((amount) => formatAmount(amount)).join(", "),
        }),
        " ",
        element(
          "a",
          { href: HMRC_ONLINE_SERVICES, target: "_blank", rel: "noopener" },
          siteText("itsa-account.hmrc-online-services", "HMRC online services"),
        ),
        ".",
      )
    : null;
  replaceWithParts(
    container,
    element("p", { id: "balanceLead", class: "balance-lead" }, balanceLead(balanceDetails)),
    definitionList([
      [siteText("itsa-account.overdue", "Overdue"), optionalAmount(balanceDetails.overdueAmount)],
      [siteText("itsa-account.payable-now", "Payable now"), amountWithDue(balanceDetails.payableAmount, balanceDetails.payableDueDate)],
      [
        siteText("itsa-account.not-yet-due", "Not yet due"),
        amountWithDue(balanceDetails.pendingChargeDueAmount, balanceDetails.pendingChargeDueDate),
      ],
      [siteText("itsa-account.total", "Total"), optionalAmount(balanceDetails.totalBalance)],
      [siteText("itsa-account.credit-available", "Credit available"), optionalAmount(balanceDetails.availableCredit)],
    ]),
    refundNote,
  );
}

function chargeHistoryRows(chargeHistoryDetails) {
  return (chargeHistoryDetails || []).map((change) =>
    element(
      "tr",
      {},
      element("td", { class: "date-column" }, formatDate(change.changeDate || change.transactionDate)),
      element("td", {}, formatText(change.description)),
      moneyCell(change.totalAmount),
      element("td", {}, formatText(change.changeReason)),
    ),
  );
}

async function showChargeHistory(button, holder, documentId, request) {
  button.disabled = true;
  holder.closest("tr")?.removeAttribute("hidden");
  holder.replaceChildren(element("p", { class: "hint" }, siteText("itsa-account.history-loading", "Reading the charge's history...")));
  try {
    const result = await readAccount("charge-history", withScenario({ transactionId: documentId }, request.testScenario), request);
    const rows = chargeHistoryRows(result?.chargeHistoryDetails);
    holder.replaceChildren(
      rows.length
        ? table(
            [
              [siteText("itsa-account.col-changed", "Changed")],
              [siteText("itsa-account.col-description", "Description")],
              [siteText("itsa-account.col-amount", "Amount"), "money-column"],
              [siteText("itsa-account.col-reason", "Reason")],
            ],
            rows,
          )
        : noData(siteText("itsa-account.no-history", "HMRC holds no changes to this charge.")),
    );
  } catch (error) {
    holder.replaceChildren();
    showStatus(errorText(error), "error");
  } finally {
    button.disabled = false;
  }
}

let historyRowsDrawn = 0;

function chargeRow(charge, request) {
  const historyHolder = element("div", { class: "charge-history" });
  historyRowsDrawn += 1;
  const historyRowId = `chargeHistory${historyRowsDrawn}`;
  const name = charge.documentDescription ? documentDescriptionText(charge.documentDescription) : formatText(charge.documentText);
  const labels = {
    show: siteText("itsa-account.show-history-of", "Show the history of {charge}", { charge: name }),
    hide: siteText("itsa-account.hide-history-of", "Hide the history of {charge}", { charge: name }),
  };
  const historyButton = element(
    "button",
    { "type": "button", "class": "secondary-button charge-history-button", "aria-expanded": "false", "aria-controls": historyRowId },
    labels.show,
  );
  historyButton.addEventListener("click", async () => {
    const row = document.getElementById(historyRowId);
    if (historyButton.getAttribute("aria-expanded") === "true") {
      row?.setAttribute("hidden", "");
      historyButton.setAttribute("aria-expanded", "false");
      historyButton.textContent = labels.show;
      return;
    }
    historyButton.setAttribute("aria-expanded", "true");
    historyButton.textContent = labels.hide;
    await showChargeHistory(historyButton, historyHolder, charge.documentId, request);
  });
  const description = element(
    "td",
    {},
    charge.documentDescription ? documentDescriptionText(charge.documentDescription) : formatText(charge.documentText),
    charge.isCodedOut
      ? element(
          "span",
          { class: "hint coded-out" },
          " ",
          siteText("itsa-account.collected-through-tax-code", "collected through your tax code"),
        )
      : null,
    charge.isChargeEstimate
      ? element(
          "span",
          { class: "hint charge-estimate" },
          " ",
          siteText("itsa-account.charge-estimate", "an estimate, until your tax return"),
        )
      : null,
  );
  return [
    element(
      "tr",
      { "data-document-id": charge.documentId || "" },
      description,
      element("td", { class: "date-column" }, formatDate(charge.documentDueDate)),
      moneyCell(charge.originalAmount),
      moneyCell(charge.outstandingAmount),
      moneyCell(charge.latePaymentInterest?.accruingInterestAmount),
      moneyCell(charge.latePaymentInterest?.interestOutstandingAmount),
      element("td", {}, charge.documentId ? historyButton : ""),
    ),
    element("tr", { id: historyRowId, class: "charge-history-row", hidden: "" }, element("td", { colspan: "7" }, historyHolder)),
  ];
}

// HMRC's documentDetails holds the person's payments and repayments beside the charges: a credit
// is a Payment or Repayment document, or one whose original amount is below nothing.
function isCredit(document) {
  return ["payment", "repayment"].includes(codeKey(document.documentDescription)) || Number(document.originalAmount) < 0;
}

function creditsTable(credits) {
  return table(
    [
      [siteText("itsa-account.col-credit", "Credit")],
      [siteText("itsa-account.col-date", "Date")],
      [siteText("itsa-account.col-amount", "Amount"), "money-column"],
      [siteText("itsa-account.col-not-yet-used", "Not yet used"), "money-column"],
    ],
    credits.map((credit) =>
      element(
        "tr",
        {},
        element("td", {}, documentDescriptionText(credit.documentDescription)),
        element("td", { class: "date-column" }, formatDate(credit.effectiveDateOfPayment || credit.documentDate)),
        moneyCell(Math.abs(Number(credit.originalAmount)) || credit.originalAmount),
        moneyCell(credit.outstandingAmount === undefined ? undefined : Math.abs(Number(credit.outstandingAmount))),
      ),
    ),
  );
}

function renderCharges(documentDetails, request, failed) {
  const container = document.getElementById("chargesContent");
  if (failed) {
    container.replaceChildren(readFailed(siteText("itsa-account.charges-read-failed", "Could not read your charges from HMRC.")));
    return;
  }
  const documents = documentDetails || [];
  const charges = documents.filter((document) => !isCredit(document));
  const credits = documents.filter(isCredit);
  const creditParts = credits.length
    ? [
        element("h3", { id: "creditsHeading" }, siteText("itsa-account.credits", "Payments and repayments on your account")),
        creditsTable(credits),
      ]
    : [];
  if (charges.length === 0) {
    container.replaceChildren(noData(siteText("itsa-account.no-charges", "HMRC holds no charges for this period.")), ...creditParts);
    return;
  }
  const byTaxYear = new Map();
  for (const charge of charges) {
    const year = charge.taxYear || "";
    if (!byTaxYear.has(year)) byTaxYear.set(year, []);
    byTaxYear.get(year).push(charge);
  }
  const years = [...byTaxYear.keys()].sort().reverse();
  container.replaceChildren(
    ...years.flatMap((year) => [
      element("h3", {}, siteText("itsa-account.tax-year", "Tax year {year}", { year })),
      table(
        [
          [siteText("itsa-account.col-charge", "Charge")],
          [siteText("itsa-account.col-due", "Due")],
          [siteText("itsa-account.col-original", "Original amount"), "money-column"],
          [siteText("itsa-account.col-outstanding", "Outstanding"), "money-column"],
          [siteText("itsa-account.col-interest", "Interest accruing"), "money-column"],
          [siteText("itsa-account.col-interest-owed", "Interest owed"), "money-column"],
          [siteText("itsa-account.col-history", "History")],
        ],
        byTaxYear.get(year).flatMap((charge) => chargeRow(charge, request)),
      ),
    ]),
    ...creditParts,
  );
}

function renderPayments(payments, failed) {
  const container = document.getElementById("paymentsContent");
  if (failed) {
    container.replaceChildren(readFailed(siteText("itsa-account.payments-read-failed", "Could not read your payments from HMRC.")));
    return;
  }
  const list = payments || [];
  if (list.length === 0) {
    container.replaceChildren(noData(siteText("itsa-account.no-payments", "HMRC holds no payments for this period.")));
    return;
  }
  container.replaceChildren(
    ...list.map((payment) =>
      element(
        "div",
        { class: "account-payment" },
        element(
          "h3",
          {},
          siteText("itsa-account.payment-heading", "{amount} paid on {date}", {
            amount: formatAmount(payment.paymentAmount),
            date: formatDate(payment.transactionDate),
          }),
        ),
        element(
          "p",
          { class: "payment-method" },
          siteText("itsa-account.payment-method", "Method: {method}", { method: paymentMethodText(payment.paymentMethod) }),
          payment.paymentReference
            ? element(
                "span",
                { class: "hint" },
                " ",
                siteText("itsa-account.payment-reference", "Reference {reference}", { reference: payment.paymentReference }),
              )
            : null,
        ),
        (payment.allocations || []).length
          ? table(
              [
                [siteText("itsa-account.col-charge", "Charge")],
                [siteText("itsa-account.col-period", "Period")],
                [siteText("itsa-account.col-allocated", "Allocated"), "money-column"],
              ],
              payment.allocations.map((allocation) =>
                element(
                  "tr",
                  {},
                  element(
                    "td",
                    {},
                    formatText(allocation.chargeDetail?.chargeTypeDescription || allocation.chargeReference),
                    allocation.chargeReference ? element("span", { class: "hint" }, ` ${allocation.chargeReference}`) : null,
                  ),
                  element("td", {}, formatDateRange(allocation.startDate, allocation.endDate)),
                  moneyCell(allocation.amount),
                ),
              ),
            )
          : noData(siteText("itsa-account.not-allocated", "HMRC has not allocated this payment yet.")),
      ),
    ),
  );
}

// Called when the table is drawn, so the reader's language has loaded.
function codingOutComponents() {
  return [
    ["selfAssessmentUnderpayment", siteText("itsa-account.coding-out-sa-underpayment", "Self Assessment underpayment")],
    ["payeUnderpayment", siteText("itsa-account.coding-out-paye-underpayment", "PAYE underpayment")],
    ["debt", siteText("itsa-account.coding-out-debt", "Debt")],
    ["inYearAdjustment", siteText("itsa-account.coding-out-in-year-adjustment", "In-year adjustment")],
  ];
}

function componentTotal(components, key) {
  const entry = components?.[key];
  if (entry === undefined || entry === null) return null;
  const entries = Array.isArray(entry) ? entry : [entry];
  if (entries.length === 0) return null;
  return entries.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
}

// A coding-out source HMRC holds nothing for answers 404, which is the empty state; any other
// refusal is a read that failed.
function codingOutReadFailed(result) {
  return result.status === "rejected" && !(result.reason instanceof AccountReadError && result.reason.notFound);
}

function codingOutAmountsTable(hmrcHeld, user) {
  const rows = codingOutComponents()
    .filter(([key]) => componentTotal(hmrcHeld?.taxCodeComponents, key) !== null || componentTotal(user?.taxCodeComponents, key) !== null)
    .map(([key, label]) =>
      element(
        "tr",
        {},
        element("td", {}, label),
        moneyCell(componentTotal(hmrcHeld?.taxCodeComponents, key)),
        moneyCell(componentTotal(user?.taxCodeComponents, key)),
      ),
    );
  return rows.length
    ? table(
        [
          [siteText("itsa-account.col-component", "Amount")],
          [siteText("itsa-account.col-hmrc-held", "HMRC's figure"), "money-column"],
          [siteText("itsa-account.col-yours", "Your figure"), "money-column"],
        ],
        rows,
      )
    : noData(siteText("itsa-account.no-coding-out-amounts", "HMRC holds no coding-out amounts for that year."));
}

// The figures the person sent that HMRC has not matched to a coding-out amount, from either read.
function unmatchedSubmissionsTable(...results) {
  const seen = new Set();
  const rows = [];
  for (const result of results) {
    const unmatched = result?.unmatchedCustomerSubmissions || {};
    for (const [key, label] of codingOutComponents()) {
      const entries = Array.isArray(unmatched[key]) ? unmatched[key] : unmatched[key] ? [unmatched[key]] : [];
      for (const entry of entries) {
        const identity = `${key}:${entry.id}:${entry.submittedOn}:${entry.amount}`;
        if (seen.has(identity)) continue;
        seen.add(identity);
        rows.push(
          element(
            "tr",
            {},
            element("td", {}, label),
            element("td", { class: "date-column" }, formatDate(entry.submittedOn)),
            moneyCell(entry.amount),
          ),
        );
      }
    }
  }
  if (rows.length === 0) return null;
  return element(
    "div",
    { id: "unmatchedSubmissions" },
    element(
      "p",
      {},
      siteText(
        "itsa-account.unmatched-submissions",
        "You sent these figures, and HMRC has not matched them to an amount it collects through your tax code:",
      ),
    ),
    table(
      [
        [siteText("itsa-account.col-component", "Amount")],
        [siteText("itsa-account.col-sent-on", "Sent on")],
        [siteText("itsa-account.col-figure", "Figure"), "money-column"],
      ],
      rows,
    ),
  );
}

function settledValue(result) {
  return result.status === "fulfilled" ? result.value : null;
}

function renderCodingOut(amountCodedOut, taxYear, hmrcHeldResult, userResult, statusResult) {
  const container = document.getElementById("codingOutContent");
  const status = settledValue(statusResult);
  let optOut;
  if (statusResult.status === "rejected") {
    optOut = siteText("itsa-account.opt-out-read-failed", "Could not read from HMRC whether you have opted out.");
  } else if (status && typeof status.optOutIndicator === "boolean") {
    optOut = status.optOutIndicator
      ? siteText("itsa-account.opted-out", "You have opted out of paying through your tax code.")
      : siteText("itsa-account.not-opted-out", "You have not opted out of paying through your tax code.");
  } else {
    optOut = siteText("itsa-account.opt-out-unknown", "HMRC did not say whether you have opted out.");
  }
  const amountsFailed = codingOutReadFailed(hmrcHeldResult) || codingOutReadFailed(userResult);
  replaceWithParts(
    container,
    definitionList([[siteText("itsa-account.amount-coded-out", "Collected through your tax code"), optionalAmount(amountCodedOut)]]),
    element("h3", {}, siteText("itsa-account.coding-out-year", "Coding out for {year}", { year: taxYear })),
    amountsFailed
      ? readFailed(siteText("itsa-account.coding-out-read-failed", "Could not read the coding-out amounts from HMRC."))
      : codingOutAmountsTable(settledValue(hmrcHeldResult), settledValue(userResult)),
    unmatchedSubmissionsTable(settledValue(hmrcHeldResult), settledValue(userResult)),
    element("p", { id: "codingOutOptOut" }, optOut),
  );
}

// Words for HMRC's penalty enums, called as a row is drawn; HMRC's text stands for a value with none.
function penaltyWords(value, words) {
  const entry = words[String(value ?? "")];
  return entry ? entry() : HmrcDisplayFormat.sentenceCase(value);
}

function lateSubmissionTypeText(category) {
  return penaltyWords(category, {
    point: () => siteText("itsa-account.lsp-point", "Penalty point"),
    threshold: () => siteText("itsa-account.lsp-threshold", "Penalty point at the threshold"),
    charge: () => siteText("itsa-account.lsp-charge", "Penalty charge"),
  });
}

function lateSubmissionStatusText(status) {
  return penaltyWords(status, {
    active: () => siteText("itsa-account.lsp-active", "Counts towards a penalty"),
    inactive: () => siteText("itsa-account.lsp-inactive", "No longer counts"),
  });
}

function latePaymentTypeText(category) {
  return penaltyWords(category, {
    lpp1: () => siteText("itsa-account.lpp1", "First late payment penalty"),
    lpp2: () => siteText("itsa-account.lpp2", "Second late payment penalty"),
  });
}

function latePaymentStatusText(status) {
  return penaltyWords(status, {
    accruing: () => siteText("itsa-account.lpp-accruing", "Still growing"),
    posted: () => siteText("itsa-account.lpp-posted", "Charged"),
  });
}

function appealText(appealInformation) {
  const latest = (appealInformation || [])[0];
  if (!latest) return formatText(undefined);
  return penaltyWords(latest.status, {
    "under-appeal": () => siteText("itsa-account.appeal-under", "Under appeal"),
    "appeal-upheld": () => siteText("itsa-account.appeal-upheld", "Appeal upheld"),
    "appeal-rejected": () => siteText("itsa-account.appeal-rejected", "Appeal rejected"),
    "cannot-be-appealed": () => siteText("itsa-account.appeal-not-possible", "Cannot be appealed"),
  });
}

function penaltyPointsText(summary) {
  const points = summary.activePenaltyPoints ?? 0;
  const threshold = summary.regimeThreshold;
  if (threshold === undefined || threshold === null) {
    return points === 1
      ? siteText("itsa-account.penalty-points-only-one", "1 active penalty point.")
      : siteText("itsa-account.penalty-points-only", "{points} active penalty points.", { points });
  }
  return points === 1
    ? siteText("itsa-account.penalty-points-one", "1 active penalty point of {threshold} before a penalty is charged.", { threshold })
    : siteText("itsa-account.penalty-points", "{points} active penalty points of {threshold} before a penalty is charged.", {
        points,
        threshold,
      });
}

function renderPenalties(penalties, failed) {
  const container = document.getElementById("penaltiesContent");
  if (failed) {
    container.replaceChildren(readFailed(siteText("itsa-account.penalties-read-failed", "Could not read your penalties from HMRC.")));
    return;
  }
  const lateSubmissions = penalties?.lateSubmissionPenalty?.details || [];
  const latePayments = penalties?.latePaymentPenalty?.details || [];
  const summary = penalties?.lateSubmissionPenalty?.summary;
  const parts = [];
  parts.push(element("h3", {}, siteText("itsa-account.late-submission", "Late submission")));
  if (summary) parts.push(element("p", { id: "penaltyPoints" }, penaltyPointsText(summary)));
  parts.push(
    lateSubmissions.length
      ? table(
          [
            [siteText("itsa-account.col-type", "Type")],
            [siteText("itsa-account.col-periods", "Late updates")],
            [siteText("itsa-account.col-status", "Status")],
            [siteText("itsa-account.col-expires", "Expires")],
            [siteText("itsa-account.col-penalty", "Penalty"), "money-column"],
            [siteText("itsa-account.col-appeal", "Appeal")],
          ],
          lateSubmissions.map((penalty) =>
            element(
              "tr",
              {},
              element("td", {}, lateSubmissionTypeText(penalty.penaltyCategory)),
              element(
                "td",
                {},
                (penalty.lateSubmissions || []).length
                  ? penalty.lateSubmissions
                      .map((submission) => formatDateRange(submission.taxPeriodStartDate, submission.taxPeriodEndDate))
                      .join("; ")
                  : formatText(undefined),
              ),
              element("td", {}, lateSubmissionStatusText(penalty.penaltyStatus)),
              element("td", { class: "date-column" }, formatDate(penalty.penaltyExpiryDate)),
              moneyCell(penalty.chargeAmount),
              element("td", {}, appealText(penalty.appealInformation)),
            ),
          ),
        )
      : noData(siteText("itsa-account.no-late-submission", "No late submission penalties.")),
  );
  parts.push(element("h3", {}, siteText("itsa-account.late-payment", "Late payment")));
  parts.push(
    latePayments.length
      ? table(
          [
            [siteText("itsa-account.col-charge", "Charge")],
            [siteText("itsa-account.col-type", "Type")],
            [siteText("itsa-account.col-status", "Status")],
            [siteText("itsa-account.col-due", "Due")],
            [siteText("itsa-account.col-penalty-amount", "Amount"), "money-column"],
            [siteText("itsa-account.col-appeal", "Appeal")],
          ],
          latePayments.map((penalty) =>
            element(
              "tr",
              {},
              element(
                "td",
                {},
                penalty.principalChargeBillingFrom || penalty.principalChargeBillingTo
                  ? siteText("itsa-account.lpp-charge-for", "Tax for {period}", {
                      period: formatDateRange(penalty.principalChargeBillingFrom, penalty.principalChargeBillingTo),
                    })
                  : formatText(undefined),
                penalty.principalChargeReference ? element("span", { class: "hint" }, ` ${penalty.principalChargeReference}`) : null,
              ),
              element("td", {}, latePaymentTypeText(penalty.penaltyCategory)),
              element("td", {}, latePaymentStatusText(penalty.penaltyStatus)),
              element("td", { class: "date-column" }, formatDate(penalty.penaltyChargeDueDate)),
              moneyCell(penalty.penaltyStatus === "accruing" ? penalty.penaltyAmountAccruing : penalty.penaltyAmountOutstanding),
              element("td", {}, appealText(penalty.appealInformation)),
            ),
          ),
        )
      : noData(siteText("itsa-account.no-late-payment", "No late payment penalties.")),
  );
  container.replaceChildren(...parts);
}

// What the customer pays now, from balanceDetails. HMRC's payableAmount is the charges due within
// 30 days and its overdueAmount the charges already past their due date, so a charge is in one or
// the other and the amount to pay now is their sum.
function amountToPayNow(balanceDetails) {
  const overdue = Number(balanceDetails?.overdueAmount);
  const payable = Number(balanceDetails?.payableAmount);
  const parts = [];
  if (overdue > 0) parts.push({ overdue: true, amount: overdue, dueDate: balanceDetails.earliestPaymentDateOverdue });
  if (payable > 0) parts.push({ overdue: false, amount: payable, dueDate: balanceDetails.payableDueDate });
  return { amount: parts.reduce((sum, part) => sum + part.amount, 0), parts };
}

function partText({ overdue, amount, dueDate }) {
  const values = { amount: formatAmount(amount), date: dueDate ? formatDate(dueDate) : "" };
  if (overdue) {
    return dueDate
      ? siteText("itsa-account.pay-part-overdue-since", "{amount} overdue since {date}", values)
      : siteText("itsa-account.pay-part-overdue", "{amount} overdue", values);
  }
  return dueDate
    ? siteText("itsa-account.pay-part-due-by", "{amount} due by {date}", values)
    : siteText("itsa-account.pay-part-due", "{amount} due soon", values);
}

// The ways to pay: one panel for the amount to pay now, with its overdue and due-soon parts named
// beside it, when the customer gave a UTR. This page is the payment's back page.
async function renderWaysToPay(balanceDetails, utr) {
  const holder = document.getElementById("accountWaysToPay");
  holder.replaceChildren();
  const { amount, parts } = amountToPayNow(balanceDetails);
  if (parts.length === 0) return;
  if (!/^\d{10}$/.test(utr || "")) {
    holder.appendChild(
      element(
        "p",
        { id: "utrNeededToPay", class: "hint" },
        siteText("itsa-account.utr-to-pay", "Give your Unique Taxpayer Reference above and read the account again to pay from here."),
      ),
    );
    return;
  }
  try {
    const { renderWaysToPay: renderPanel } = await import("../../widgets/vat-ways-to-pay.js");
    const panel = element("div", { class: "account-ways-to-pay" });
    holder.appendChild(panel);
    const shown = await renderPanel(panel, {
      taxRegime: "SelfAssessment",
      reference: utr,
      amountInPence: Math.round(amount * 100),
      // An overdue part has no date still to come, so only a bill with nothing overdue names one.
      dueDate: parts.some((part) => part.overdue) ? undefined : parts[0].dueDate,
      backPath: "hmrc/itsa/account.html",
    });
    if (!shown) {
      panel.remove();
      return;
    }
    const joined = parts.map(partText).join(siteText("itsa-account.pay-parts-join", " and "));
    panel.prepend(
      element(
        "p",
        { id: "amountToPayParts", class: "amount-to-pay-parts" },
        siteText("itsa-account.amount-to-pay-now", "To pay now: {amount}. That is {parts}.", {
          amount: formatAmount(amount),
          parts: joined,
        }),
      ),
    );
  } catch (error) {
    console.error("The ways to pay could not be shown", error);
  }
}

// How the payment the customer last started from this page stands, at the top of the page.
async function showPaymentReadback() {
  const holder = element("div", { id: "itsaPaymentReadback" });
  document.getElementById("mainContent")?.prepend(holder);
  try {
    const { readBackPayment } = await import("../../widgets/vat-ways-to-pay.js");
    await readBackPayment(holder, { taxRegime: "SelfAssessment" });
  } catch (error) {
    console.error("The payment's status could not be shown", error);
  }
}

function failedReads(results) {
  return results.filter((result) => result.status === "rejected").map((result) => result.reason);
}

async function readWholeAccount(pending, hmrcGrantId) {
  const request = { ...pending, clientId: agentClient?.clientId, headers: await requestHeaders(hmrcGrantId) };
  const range = { fromDate: pending.fromDate, toDate: pending.toDate };
  const yearQuery = { taxYear: pending.codingOutTaxYear };
  const [balance, payments, penalties, hmrcHeld, user, codingOutStatus] = await window.callsInFlight.settled([
    () => readAccount("balance", withScenario(range, pending.testScenario), request),
    () => readAccount("payments", withScenario(range, pending.testScenario), request),
    () => readAccount("penalties", withScenario({}, pending.penaltiesTestScenario), request),
    () => readAccount("coding-out", withScenario({ ...yearQuery, source: "hmrcHeld" }, pending.testScenario), request),
    () => readAccount("coding-out", withScenario({ ...yearQuery, source: "user" }, pending.testScenario), request),
    () => readAccount("coding-out-status", withScenario(yearQuery, pending.testScenario), request),
  ]);

  const balanceAndTransactions = settledValue(balance);
  const balanceFailed = balance.status === "rejected";
  renderBalance(balanceAndTransactions?.balanceDetails, balanceFailed);
  await renderWaysToPay(balanceAndTransactions?.balanceDetails, pending.utr);
  renderCharges(balanceAndTransactions?.documentDetails, request, balanceFailed);
  renderPayments(settledValue(payments)?.payments, payments.status === "rejected");
  renderCodingOut(balanceAndTransactions?.balanceDetails?.amountCodedOut, pending.codingOutTaxYear, hmrcHeld, user, codingOutStatus);
  renderPenalties(settledValue(penalties), penalties.status === "rejected");

  document.getElementById("accountResults").style.display = "block";
  hideStatus();
  // The coding-out amounts a source does not hold (404) are the section's empty state, not an error.
  const codingOutFailures = [hmrcHeld, user].filter(codingOutReadFailed);
  const errors = failedReads([balance, payments, penalties, codingOutStatus, ...codingOutFailures]);
  const isBundleRefusal = (error) => Boolean(window.EntitlementStatus?.isBundleRefusal?.(error));
  const messages = [...new Set(errors.filter((error) => !isBundleRefusal(error)).map(errorText))];
  messages.forEach((message) => showStatus(message, "error"));
  if (errors.some(isBundleRefusal)) window.EntitlementStatus.showPassNeeded("hmrc");
  if (errors.some((error) => error.status === 401)) window.hmrcScopeCheck?.clearHmrcToken();
}

function readForm() {
  return {
    nino: document.getElementById("nino").value.replace(/\s+/g, "").toUpperCase(),
    utr: document.getElementById("utr").value.replace(/\s+/g, ""),
    fromDate: document.getElementById("fromDate").value,
    toDate: document.getElementById("toDate").value,
    codingOutTaxYear: codingOutTaxYearSelect.value || previousTaxYear(),
    testScenario: document.getElementById("testScenario")?.value || "",
    penaltiesTestScenario: document.getElementById("penaltiesTestScenario")?.value || "",
    runFraudPreventionHeaderValidation: document.getElementById("runFraudPreventionHeaderValidation")?.checked || false,
  };
}

function restoreForm(pending) {
  document.getElementById("nino").value = pending.nino || "";
  document.getElementById("utr").value = pending.utr || "";
  document.getElementById("fromDate").value = pending.fromDate || "";
  document.getElementById("toDate").value = pending.toDate || "";
  if (pending.codingOutTaxYear) codingOutTaxYearSelect.value = pending.codingOutTaxYear;
  if (pending.testScenario) document.getElementById("testScenario").value = pending.testScenario;
  if (pending.penaltiesTestScenario) document.getElementById("penaltiesTestScenario").value = pending.penaltiesTestScenario;
}

async function runRead(pending, hmrcGrantId) {
  try {
    showLoading();
    hideStatus();
    showStatus(siteText("itsa-account.reading", "Reading your Income Tax account from HMRC..."), "info");
    await readWholeAccount(pending, hmrcGrantId);
  } catch (error) {
    console.error("The Income Tax account could not be read", error);
    showStatus(errorText(error), "error");
  } finally {
    hideLoading();
  }
}

// Signs in to HMRC when no grant with the page's scope is held, keeping the request for the return.
async function ensureAuthorizedThen(pending, run) {
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  const scopeSufficient = hmrcGrantId ? await window.hmrcScopeCheck.isTokenSufficient() : false;
  if (!scopeSufficient) {
    if (hmrcGrantId) window.hmrcScopeCheck.clearHmrcToken();
    showLoading();
    showStatus(siteText("widget.hmrc-auth-starting", "Initiating HMRC authentication..."), "info");
    const state = generateRandomState();
    const hmrcAccount = await window.readHmrcAccount();
    sessionStorage.setItem("oauth_state", state);
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    sessionStorage.setItem("currentActivity", `${location.pathname}`);
    const oauthScope = await window.hmrcScopeCheck.getOAuthScopeString();
    const authResponseUrl = await window.authUrlBuilder.buildHmrcAuthUrl(state, oauthScope, hmrcAccount || "live");
    try {
      window.__correlation?.prepareRedirect?.();
    } catch {}
    window.location.href = authResponseUrl;
    return;
  }
  await run(hmrcGrantId);
}

// HMRC reads at most 732 days of balance and payments at a time.
const MAX_RANGE_DAYS = 732;

// The date range's problems, the way HMRC would refuse them, before anything is sent.
function dateRangeErrors(fromDate, toDate) {
  const fromBox = document.getElementById("fromDate");
  const toBox = document.getElementById("toDate");
  if (!fromDate) return [{ input: fromBox, message: siteText("itsa-account.error-from-date", "Enter the from date") }];
  if (!toDate) return [{ input: toBox, message: siteText("itsa-account.error-to-date", "Enter the to date") }];
  const days = (Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86400000;
  if (days < 0) {
    return [
      { input: toBox, message: siteText("itsa-account.error-range-reversed", "The to date must be the same as or after the from date") },
    ];
  }
  if (days > MAX_RANGE_DAYS) {
    return [
      {
        input: toBox,
        message: siteText("itsa-account.error-range-too-long", "HMRC reads at most 732 days at a time. Bring the dates closer together"),
      },
    ];
  }
  return [];
}

async function handleFormSubmission(event) {
  event.preventDefault();
  if (!window.formErrors.requireFields(["nino"])) return;
  const pending = readForm();
  const rangeErrors = dateRangeErrors(pending.fromDate, pending.toDate);
  if (rangeErrors.length) {
    window.formErrors.showFormErrors(rangeErrors);
    return;
  }
  if (agentClient) {
    const practiceGrantId = sessionStorage.getItem(PRACTICE_GRANT_KEY);
    if (!practiceGrantId) {
      showStatus(
        siteText("itsa-account.connect-on-practice-page", "Connect to HMRC on the practice page, then open the account again."),
        "error",
      );
      return;
    }
    await runRead(pending, practiceGrantId);
    return;
  }
  await ensureAuthorizedThen(pending, (hmrcGrantId) => runRead(pending, hmrcGrantId));
}

// The client's NINO, fixed, and whose account this is.
function showAgentClient() {
  if (!agentClient) return;
  const nino = document.getElementById("nino");
  nino.value = agentClient.nino;
  nino.readOnly = true;
  const line = element(
    "p",
    { id: "agentClientLine", class: "hint" },
    agentClient.displayName
      ? siteText("itsa-account.agent-client", "You are viewing {client}'s account as their agent, with your practice's HMRC connection.", {
          client: agentClient.displayName,
        })
      : siteText(
          "itsa-account.agent-client-unnamed",
          "You are viewing your client's account as their agent, with your practice's HMRC connection.",
        ),
  );
  document.getElementById("mtdYearsOnly").after(line);
}

async function continueAfterOAuth() {
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || "null");
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  if (!pending || !hmrcGrantId) return;
  sessionStorage.removeItem(PENDING_KEY);
  sessionStorage.removeItem("currentActivity");
  sessionStorage.removeItem("oauth_state");
  restoreForm(pending);
  await runRead(pending, hmrcGrantId);
}

function initializePage() {
  window.showHmrcStatusForService(
    siteText(
      "itsa.status-sandbox-text",
      "This runs against HMRC's sandbox. Nothing you send reaches your real HMRC record. Production waits on HMRC's recognition of our software after its 2027 update.",
    ),
  );
  window.showSyntheticIndicatorForAccount();
  const devSection = document.getElementById("developerSection");
  function updateDeveloperSectionVisibility() {
    if (devSection) devSection.style.display = sessionStorage.getItem("showDeveloperOptions") === "true" ? "block" : "none";
  }
  updateDeveloperSectionVisibility();
  window.addEventListener("developer-mode-changed", updateDeveloperSectionVisibility);
}

document.getElementById("itsaAccountForm").addEventListener("submit", handleFormSubmission);
showAgentClient();
document.getElementById("newSearchBtn").addEventListener("click", () => {
  document.getElementById("accountResults").style.display = "none";
  hideStatus();
});
document.getElementById("nino").addEventListener("input", (event) => {
  event.target.value = event.target.value.toUpperCase();
});

setDefaults();

document.addEventListener("DOMContentLoaded", () => {
  initializePage();
  showPaymentReadback();
  continueAfterOAuth();
});
