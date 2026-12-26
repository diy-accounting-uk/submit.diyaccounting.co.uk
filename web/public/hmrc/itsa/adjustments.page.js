// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// page-chrome.js gives the text in the reader's language; without it (in a unit test) the English stands.
const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

window.CarriedIdentifiers.buildTaxYearSelect(document.getElementById("taxYear"));
window.CarriedIdentifiers.bind("nino", document.getElementById("nino"));
window.CarriedIdentifiers.bind("businessId", document.getElementById("businessId"));
window.CarriedIdentifiers.bind("taxYear", document.getElementById("taxYear"));

// The changes to HMRC's summary, read-only: each fills from the year's journals in the person's DIYA-GL book.
const adjustedId = (field) => `adjust${field[0].toUpperCase()}${field.slice(1)}`;
const INCOME_FIELDS = [
  { field: "turnover", label: siteText("itsa.result-turnover", "Turnover") },
  { field: "other", label: siteText("itsa.result-other-income", "Other income") },
];
const EXPENSE_FIELDS = [
  ...window.selfEmploymentExpenses.ITEMISED_FIELDS.map(({ id, label }) => ({ field: id, label })),
  { field: window.selfEmploymentExpenses.CONSOLIDATED_FIELD, label: siteText("itsa.current-total-expenses", "Total expenses") },
];
function figureCell(kind, column) {
  const cell = document.createElement("td");
  cell.className = "ledger__figure ledger__sum";
  cell.dataset.figure = kind;
  cell.dataset.column = column;
  return cell;
}

// One row for each field: what HMRC has, the change that the journals make, which is what HMRC gets, and the two added up.
function adjustmentRow({ field, label }) {
  const row = window.selfEmploymentExpenses.ledgerRow({ id: adjustedId(field), label, fromRecords: true });
  const change = row.querySelector("td");
  change.dataset.column = siteText("itsa.adjustment-change", "Change");
  change.before(figureCell("held", siteText("itsa.adjustment-held", "HMRC has")));
  change.after(figureCell("corrected", siteText("itsa.adjustment-corrected", "Corrected")));
  return row;
}
document.getElementById("adjustmentFields").replaceChildren(...[...INCOME_FIELDS, ...EXPENSE_FIELDS].map(adjustmentRow));

// The figures of HMRC's summary, by group and field. HMRC leaves out a figure that is nil.
let heldFigures = {};
let shownSummary = null;
let accountingPeriod = {};

for (const [group, fields] of [
  ["income", INCOME_FIELDS],
  ["expenses", EXPENSE_FIELDS],
]) {
  for (const { field } of fields) document.getElementById(adjustedId(field)).dataset.hmrcField = `${group}.${field}`;
}

const statement = import("../../lib/records-statement.js").then(({ recordsStatement }) =>
  recordsStatement(document.getElementById("adjustmentRecords"), { dateText: (isoDate) => window.longDate.dayText(isoDate) }),
);
let fillSource = null;
const endsWithUpdate = import("../../lib/self-employment-check.js").then(({ adjustmentEndsText }) => adjustmentEndsText());
endsWithUpdate.then((text) => (document.getElementById("adjustmentEnds").textContent = text));

function emptyAdjustments() {
  fillSource = null;
  for (const { field } of [...INCOME_FIELDS, ...EXPENSE_FIELDS]) document.getElementById(adjustedId(field)).value = "";
  document.getElementById("booksImportStatus")?.replaceChildren();
  statement.then(({ showEmpty }) => showEmpty());
}

// Puts the changes in their fields, and answers how many there are.
function fillAdjustments({ income, expenses }) {
  emptyAdjustments();
  const changes = [
    ...INCOME_FIELDS.map(({ field }) => [field, income[field]]),
    ...EXPENSE_FIELDS.map(({ field }) => [field, expenses[field]]),
  ].filter(([, amount]) => amount !== undefined);
  for (const [field, amount] of changes) {
    const change = document.getElementById(adjustedId(field));
    change.value = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
    const group = field in income ? "income" : "expenses";
    const held = heldFigures[group]?.[field] ?? 0;
    const row = change.closest("tr");
    row.querySelector('[data-figure="held"]').textContent = window.formatGbp(held);
    row.querySelector('[data-figure="corrected"]').textContent = window.formatGbp(Math.round((held + amount) * 100) / 100);
  }
  return changes.length;
}

function changesOf(fields) {
  return Object.fromEntries(
    fields
      .map(({ field }) => [field, window.parseMoneyInput(document.getElementById(adjustedId(field)).value)])
      .filter(([, amount]) => amount !== null),
  );
}

let triggeredNino = "";
let triggeredTaxYear = "";
let triggeredBusinessId = "";
let triggeredCalculationId = "";

// HMRC computes the triggered summary asynchronously, the same way it computes a tax
// calculation: retrieving it too soon answers 404 MATCHING_RESOURCE_NOT_FOUND rather than
// the summary. Wait, then retry a bounded number of times, the way
// triggerAndAwaitItsaCalculation does server-side for the final declaration's calculation.
const BSAS_RETRIEVE_MIN_WAIT_MS = 5000;
const BSAS_RETRIEVE_MAX_ATTEMPTS = 5;
const BSAS_RETRIEVE_RETRY_DELAY_MS = 3000;

// HMRC's BSAS sandbox retrieve endpoint does not read back what the trigger endpoint just
// created - unlike trigger and list, retrieve is not stateful, and its documented default
// (no Gov-Test-Scenario header) is "no data found". A synthetic run that picked no explicit
// test scenario for the trigger needs one of the named success scenarios on the retrieve
// call, or every retry answers the same 404 forever.
const BSAS_RETRIEVE_DEFAULT_SYNTHETIC_TEST_SCENARIO = "SELF_EMPLOYMENT_PROFIT";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    const developerModeEnabled = sessionStorage.getItem("showDeveloperOptions") === "true";
    if (devSection) devSection.style.display = developerModeEnabled ? "block" : "none";
  }
  updateDeveloperSectionVisibility();
  window.addEventListener("developer-mode-changed", updateDeveloperSectionVisibility);
}

// The trigger is refused while any quarterly obligation for the business is still open -
// HMRC would reject it with RULE_OBLIGATIONS_NOT_MET, so this is checked and explained
// before the call is made rather than after HMRC says no.
async function checkOpenObligations(nino, businessId, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const result = await getObligations(nino, hmrcGrantId, govClientHeaders, false, null, {
    typeOfBusiness: siteText("itsa.kind-phrase-self-employment", "self-employment"),
    businessId,
    status: "open",
  });
  const openObligations = (result?.obligations || []).filter((o) => o.status === "open" || o.status === "O");
  return openObligations;
}

// What the page says while it asks HMRC for the summary or sends an adjustment, and what a failure leaves behind.
function triggerWords() {
  return {
    isSentOnce: true,
    sending: siteText("itsa.narrate-requesting-summary", "Asking HMRC for the year-end summary..."),
    notSent: siteText("itsa.failure-not-sent-summary", "HMRC has not made the year-end summary."),
    answers: siteText("itsa.failure-answers-choices", "Your choices are still in the form."),
    noReceipt: siteText("itsa.no-receipt-request", "This request files nothing, so you can make it again."),
  };
}

function adjustmentWords() {
  return {
    isSentOnce: true,
    sending: siteText("itsa.narrate-sending-adjustment", "Sending the adjustment to HMRC..."),
    notSent: siteText("itsa.failure-not-sent-adjustment", "HMRC has not got the adjustment."),
    answers: siteText("itsa.failure-answers-form", "Your figures are still in the form."),
    noReceipt: siteText(
      "itsa.no-receipt-adjustment",
      "An adjustment has no receipt. HMRC takes one adjustment to a summary and refuses a second, so you can send it again.",
    ),
  };
}

async function triggerSummary(triggerDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  return window.fileWithHmrc(triggerWords(), () =>
    triggerBsas(triggerDetails, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation, testScenario),
  );
}

async function retrieveSummary(
  nino,
  calculationId,
  taxYear,
  hmrcGrantId,
  testScenario,
  minWaitMs = BSAS_RETRIEVE_MIN_WAIT_MS,
  retryDelayMs = BSAS_RETRIEVE_RETRY_DELAY_MS,
) {
  const govClientHeaders = await getGovClientHeaders();
  let hmrcAccount;
  try {
    hmrcAccount = await window.readHmrcAccount();
  } catch (error) {
    console.warn("Failed to read hmrcAccount from sessionStorage:", error.message);
  }
  const retrieveTestScenario = testScenario || (hmrcAccount === "synthetic" ? BSAS_RETRIEVE_DEFAULT_SYNTHETIC_TEST_SCENARIO : null);
  await sleep(minWaitMs);
  for (let attempt = 1; attempt <= BSAS_RETRIEVE_MAX_ATTEMPTS; attempt += 1) {
    try {
      return await getBsasSelfEmployment(nino, calculationId, taxYear, hmrcGrantId, govClientHeaders, false, retrieveTestScenario);
    } catch (error) {
      const notReadyYet = error.status === 404 && attempt < BSAS_RETRIEVE_MAX_ATTEMPTS;
      if (!notReadyYet) throw error;
      await sleep(retryDelayMs);
    }
  }
}

async function submitAdjustment(adjustDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  return window.fileWithHmrc(adjustmentWords(), () =>
    adjustBsasSelfEmployment(adjustDetails, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation, testScenario),
  );
}

function filedWords(zeroAdjustments) {
  return zeroAdjustments
    ? siteText("itsa.result-filed-se-confirmed", "Self-employment year-end summary, confirmed with no adjustments")
    : siteText("itsa.result-filed-se-adjustment", "Self-employment year-end summary, adjusted");
}

// The result states what HMRC accepted: the tax year, the figures adjusted and HMRC's references.
async function displayResult(result, adjustDetails = {}, adjustedFrom = null) {
  const { renderItsaFilingResult } = await import("../../lib/itsa-filing-result.js");
  renderItsaFilingResult(document.getElementById("adjustmentResults"), {
    heading: siteText("itsa.result-adjustment-submitted", "Adjustment submitted"),
    filed: filedWords(adjustDetails.zeroAdjustments),
    filing: adjustDetails,
    result,
    partOfTaxReturn: true,
    figures: [
      ...INCOME_FIELDS.map(({ field, label }) => ({ label, amount: adjustDetails.income?.[field] })),
      ...EXPENSE_FIELDS.map(({ field, label }) => ({ label, amount: adjustDetails.expenses?.[field] })),
    ]
      .filter(({ amount }) => amount !== undefined)
      .map(({ label, amount }) => ({ label: siteText("itsa.uk-adjustment-change", "{label}, change", { label }), amount })),
    idReference: { label: siteText("itsa.result-calculation-id", "HMRC calculation ID"), value: adjustDetails.calculationId },
  });
  const ends = document.createElement("p");
  ends.className = "hint";
  ends.textContent = await endsWithUpdate;
  document.querySelector("#adjustmentResults .filing-result").append(ends);
  const { showFiledRecords } = await import("../../lib/records-statement.js");
  await showFiledRecords(document.getElementById("adjustmentResults"), adjustDetails.zeroAdjustments ? null : adjustedFrom);
}

function displaySummary(bsas) {
  shownSummary = bsas;
  heldFigures = bsas?.adjustableSummaryCalculation ?? {};
  HmrcFieldTable.mountFieldTable(
    document.getElementById("summaryDetails"),
    HmrcFieldTable.selfEmploymentSummaryRows(bsas?.adjustableSummaryCalculation),
    { caption: siteText("itsa.year-end-summary", "Year-end summary") },
  );
}

async function ensureAuthorizedThen(pendingKey, pendingValue, run) {
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  const scopeSufficient = hmrcGrantId && window.hmrcScopeCheck ? await window.hmrcScopeCheck.isTokenSufficient() : !!hmrcGrantId;

  if (!scopeSufficient) {
    if (hmrcGrantId && window.hmrcScopeCheck) window.hmrcScopeCheck.clearHmrcToken();
    showLoading();
    showStatus(siteText("widget.hmrc-auth-starting", "Initiating HMRC authentication..."), "info");
    const state = generateRandomState();
    const hmrcAccount = await window.readHmrcAccount();
    sessionStorage.setItem("oauth_state", state);
    sessionStorage.setItem(pendingKey, JSON.stringify(pendingValue));
    sessionStorage.setItem("currentActivity", `${location.pathname}`);
    const oauthScope = window.hmrcScopeCheck ? await window.hmrcScopeCheck.getOAuthScopeString() : "write:self-assessment";
    const authResponseUrl = await window.authUrlBuilder.buildHmrcAuthUrl(state, oauthScope, hmrcAccount || "live");
    try {
      window.__correlation?.prepareRedirect?.();
    } catch {}
    window.location.href = authResponseUrl;
    return "leaving";
  }
  return run(hmrcGrantId);
}

async function runTriggerAndRetrieve(triggerDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  showLoading();
  hideStatus();
  const triggerResult = await triggerSummary(triggerDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId);
  triggeredNino = triggerDetails.nino;
  triggeredTaxYear = document.getElementById("taxYear").value.trim();
  triggeredCalculationId = triggerResult.calculationId;
  accountingPeriod = { periodStart: triggerDetails.accountingPeriodStartDate, periodEnd: triggerDetails.accountingPeriodEndDate };
  triggeredBusinessId = triggerDetails.businessId;

  showStatus(siteText("itsa.year-end-retrieving", "Retrieving year-end summary..."), "info");
  const bsas = await retrieveSummary(triggeredNino, triggeredCalculationId, triggeredTaxYear, hmrcGrantId, testScenario);
  displaySummary(bsas);
  emptyAdjustments();
  document.getElementById("triggerForm").style.display = "none";
  document.getElementById("summaryContainer").style.display = "block";
  hideStatus();
}

async function requestYearEndSummary(event) {
  event.preventDefault();
  const nino = document.getElementById("nino").value.replace(/\s+/g, "").toUpperCase();
  const businessId = document.getElementById("businessId").value.trim();
  const taxYear = document.getElementById("taxYear").value.trim();
  const accountingPeriodStartDate = document.getElementById("accountingPeriodStartDate").value;
  const accountingPeriodEndDate = document.getElementById("accountingPeriodEndDate").value;
  const testScenario = document.getElementById("testScenario")?.value;
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;

  if (!window.formErrors.requireFields(["nino", "businessId", "taxYear", "accountingPeriodStartDate", "accountingPeriodEndDate"])) return;

  const triggerDetails = {
    nino,
    businessId,
    accountingPeriodStartDate,
    accountingPeriodEndDate,
    typeOfBusiness: siteText("itsa.kind-phrase-self-employment", "self-employment"),
  };

  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }

  try {
    const hmrcGrantIdForCheck = window.hmrcScopeCheck.storedGrantId();
    if (hmrcGrantIdForCheck) {
      const openObligations = await checkOpenObligations(nino, businessId, hmrcGrantIdForCheck);
      const warning = document.getElementById("obligationsWarning");
      if (openObligations.length > 0) {
        warning.textContent = siteText(
          "itsa.open-obligations-warning",
          "{count} quarterly obligation(s) for this business are still open. File every quarterly update for the year before requesting the year-end summary.",
          { count: openObligations.length },
        );
        warning.style.display = "block";
        return;
      }
      warning.style.display = "none";
    }
  } catch (error) {
    console.warn("Could not check obligations before requesting the year-end summary:", error.message);
  }

  await ensureAuthorizedThen(
    "pendingBsasTriggerRequest",
    { triggerDetails, taxYear, testScenario, runFraudPreventionHeaderValidation },
    async (hmrcGrantId) => {
      try {
        await runTriggerAndRetrieve(triggerDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId);
      } catch (error) {
        if (window.EntitlementStatus?.isBundleRefusal(error)) window.EntitlementStatus.showPassNeeded("hmrc");
        else
          showStatus(
            window.hmrcOutcomeText(
              error,
              siteText("itsa.year-end-request-failed", "Failed to request the year-end summary: {reason}", { reason: error.message }),
            ),
            "error",
          );
      } finally {
        hideLoading();
      }
    },
  );
}

// One filing at a time: a second press while one is in flight does nothing, and the button is disabled until it settles.
const handleTriggerFormSubmission = window.guardOnce(requestYearEndSummary, "triggerBtn");

function showFill(source) {
  fillSource = source;
  statement.then(({ showFilled }) => showFilled(source));
  document.getElementById("booksImportChoose")?.dispatchEvent(new Event("change"));
}

// A person who comes back from HMRC's sign-in finds the summary and their changes as they were.
function putFormBack({ adjustDetails, fillSource: adjustedFrom, summary, period, businessId }) {
  if (!period) return;
  triggeredNino = adjustDetails.nino;
  triggeredTaxYear = adjustDetails.taxYear;
  triggeredCalculationId = adjustDetails.calculationId;
  triggeredBusinessId = businessId;
  accountingPeriod = period;
  displaySummary(summary);
  emptyAdjustments();
  if (adjustedFrom) {
    fillAdjustments({ income: adjustDetails.income ?? {}, expenses: adjustDetails.expenses ?? {} });
    showFill(adjustedFrom);
  }
  document.getElementById("triggerForm").style.display = "none";
  document.getElementById("summaryContainer").style.display = "block";
}

function putFormBackWithoutGrant() {
  const pendingAdjust = JSON.parse(sessionStorage.getItem("pendingBsasAdjustRequest") || "null");
  if (!pendingAdjust) return;
  sessionStorage.removeItem("pendingBsasAdjustRequest");
  putFormBack(pendingAdjust);
}

async function continueAfterOAuth() {
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    const pendingTrigger = JSON.parse(sessionStorage.getItem("pendingBsasTriggerRequest") || "null");
    const pendingAdjust = JSON.parse(sessionStorage.getItem("pendingBsasAdjustRequest") || "null");

    if (pendingAdjust && !pendingTrigger) putFormBack(pendingAdjust);
    if ((pendingTrigger || pendingAdjust) && (await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem("pendingBsasTriggerRequest");
      sessionStorage.removeItem("pendingBsasAdjustRequest");
      window.EntitlementStatus.showPassNeeded("hmrc");
      return;
    }

    if (pendingTrigger) {
      document.getElementById("taxYear").value = pendingTrigger.taxYear;
      // Sent once: a reload from here on says that HMRC may have it, and does not send it again.
      sessionStorage.removeItem("pendingBsasTriggerRequest");
      await runTriggerAndRetrieve(
        pendingTrigger.triggerDetails,
        pendingTrigger.testScenario,
        pendingTrigger.runFraudPreventionHeaderValidation,
        hmrcGrantId,
      );
    } else if (pendingAdjust) {
      showLoading();
      // Sent once: a reload from here on says that HMRC may have it, and does not send it again.
      sessionStorage.removeItem("pendingBsasAdjustRequest");
      const result = await submitAdjustment(
        pendingAdjust.adjustDetails,
        pendingAdjust.testScenario,
        pendingAdjust.runFraudPreventionHeaderValidation,
        hmrcGrantId,
      );
      document.getElementById("summaryContainer").style.display = "none";
      await displayResult(result, pendingAdjust.adjustDetails, pendingAdjust.fillSource);
      hideStatus();
    } else {
      return;
    }
    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("oauth_state");
  } catch (error) {
    const refusedForNoPass = window.EntitlementStatus?.isBundleRefusal(error);
    if (refusedForNoPass) window.EntitlementStatus.showPassNeeded("hmrc");
    else showStatus(window.hmrcOutcomeText(error, siteText("itsa.failed", "Failed: {reason}", { reason: error.message })), "error");
    sessionStorage.removeItem("pendingBsasTriggerRequest");
    sessionStorage.removeItem("pendingBsasAdjustRequest");
    if (!refusedForNoPass) window.hmrcScopeCheck.clearHmrcToken();
    sessionStorage.removeItem("oauth_state");
    sessionStorage.removeItem("currentActivity");
  } finally {
    hideLoading();
  }
}

function handleOAuthCallback() {
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  if (hmrcGrantId) continueAfterOAuth();
  else putFormBackWithoutGrant();
}

async function fileAdjustment(zeroAdjustments) {
  if (!zeroAdjustments) {
    if (window.formErrors.reportMoneyProblems()) return;
  }
  const testScenario = document.getElementById("testScenario")?.value;
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;

  const adjustDetails = {
    nino: triggeredNino,
    calculationId: triggeredCalculationId,
    taxYear: triggeredTaxYear,
    zeroAdjustments,
  };
  if (!zeroAdjustments) {
    const income = changesOf(INCOME_FIELDS);
    const expenses = changesOf(EXPENSE_FIELDS);
    if (Object.keys(income).length + Object.keys(expenses).length === 0) {
      window.formErrors.showFormErrors([
        {
          input: document.getElementById("booksImportChoose") ?? document.getElementById("submitAdjustmentBtn"),
          message: siteText(
            "itsa.records-adjust-first",
            "Load the DIYA-GL book that holds the change, or press “Nothing to adjust” if HMRC's figures are right",
          ),
          passes: () => fillSource !== null,
        },
      ]);
      return;
    }
    if (Object.keys(income).length > 0) adjustDetails.income = income;
    if (Object.keys(expenses).length > 0) adjustDetails.expenses = expenses;
  }

  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }

  const { adjustmentSections, openSelfEmploymentCheck } = await import("../../lib/self-employment-check.js");
  openSelfEmploymentCheck(
    {
      kind: "adjustment",
      nothingToAdjust: zeroAdjustments,
      form: document.getElementById("summaryContainer"),
      filed: filedWords(zeroAdjustments),
      filing: { nino: triggeredNino, businessId: triggeredBusinessId, taxYear: triggeredTaxYear, ...accountingPeriod },
      sections: zeroAdjustments ? [] : adjustmentSections(adjustDetails, adjustedId),
      onFile: () => sendCheckedAdjustment(adjustDetails, testScenario, runFraudPreventionHeaderValidation),
    },
    zeroAdjustments ? "zeroAdjustmentsBtn" : "submitAdjustmentBtn",
    zeroAdjustments ? null : fillSource,
  );
}

// Sends what the person checked, or goes to HMRC's sign-in with it and with the summary as it stands.
function sendCheckedAdjustment(adjustDetails, testScenario, runFraudPreventionHeaderValidation) {
  return ensureAuthorizedThen(
    "pendingBsasAdjustRequest",
    {
      adjustDetails,
      testScenario,
      runFraudPreventionHeaderValidation,
      fillSource,
      summary: shownSummary,
      period: accountingPeriod,
      businessId: triggeredBusinessId,
    },
    async (hmrcGrantId) => {
      try {
        showLoading();
        hideStatus();
        const result = await submitAdjustment(adjustDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId);
        document.getElementById("summaryContainer").style.display = "none";
        await displayResult(result, adjustDetails, fillSource);
        hideStatus();
        return "filed";
      } catch (error) {
        if (window.EntitlementStatus?.isBundleRefusal(error)) window.EntitlementStatus.showPassNeeded("hmrc");
        else
          showStatus(
            window.hmrcOutcomeText(
              error,
              siteText("itsa.adjustment-failed", "Failed to submit the adjustment: {reason}", { reason: error.message }),
            ),
            "error",
          );
        return "not-filed";
      } finally {
        hideLoading();
      }
    },
  );
}

// One adjustment at a time: a press of either button while one is in flight does nothing, and both buttons are disabled until it settles.
const adjustmentButtons = {
  get disabled() {
    return document.getElementById("submitAdjustmentBtn").disabled;
  },
  set disabled(value) {
    document.getElementById("submitAdjustmentBtn").disabled = value;
    document.getElementById("zeroAdjustmentsBtn").disabled = value;
  },
};
const fileAdjustmentOnce = window.guardOnce((zeroAdjustments) => fileAdjustment(zeroAdjustments), adjustmentButtons);

document.getElementById("itsaBsasTriggerForm").addEventListener("submit", handleTriggerFormSubmission);
document.getElementById("submitAdjustmentBtn").addEventListener("click", () => fileAdjustmentOnce(false));
document.getElementById("zeroAdjustmentsBtn").addEventListener("click", () => fileAdjustmentOnce(true));

document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  document.getElementById("adjustmentResults").style.display = "none";
  document.getElementById("triggerForm").style.display = "block";
  document.getElementById("itsaBsasTriggerForm").reset();
  hideStatus();
});

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  handleOAuthCallback();
});

window.booksImport.mount(document.getElementById("booksImport"), {
  kind: "itsa-adjustments",
  taxYear: () => triggeredTaxYear,
  fill: fillAdjustments,
  onRecordsFill: showFill,
});
