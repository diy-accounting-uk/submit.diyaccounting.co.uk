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

const PENDING_KEY = "pendingForeignPropertyBsasRequest";
// HMRC takes this figure up to 2025-26 and returns 0 for it in the summary, before and after an adjustment.
const RESIDENTIAL_COST_ID = "residentialFinancialCost";

// The figures HMRC lets a person adjust in one entry: the same names as the UK property adjustment,
// with the premium for a lease grant, the other expense lines and one total for all expenses.
const INCOME_FIELDS = [
  { id: "totalRentsReceived", label: siteText("itsa.field-total-rents-received", "Total rents received") },
  { id: "premiumsOfLeaseGrant", label: siteText("itsa.field-premiums-for-the-grant-of-a", "Premiums for the grant of a lease") },
  { id: "otherPropertyIncome", label: siteText("itsa.field-other-property-income", "Other property income") },
];

const ITEMISED_EXPENSE_FIELDS = [
  {
    id: "premisesRunningCosts",
    label: siteText("itsa.field-rent-rates-insurance-and-ground-rents", "Rent, rates, insurance and ground rents"),
  },
  { id: "repairsAndMaintenance", label: siteText("itsa.field-repairs-and-maintenance", "Repairs and maintenance") },
  {
    id: "financialCosts",
    label: siteText("itsa.field-loan-interest-and-other-financial-costs", "Loan interest and other financial costs"),
  },
  {
    id: "professionalFees",
    label: siteText("itsa.field-legal-management-and-other-professional-fees", "Legal, management and other professional fees"),
  },
  {
    id: "costOfServices",
    label: siteText("itsa.field-costs-of-services-provided-including-wages", "Costs of services provided, including wages"),
  },
  { id: "travelCosts", label: siteText("itsa.field-travel-costs", "Travel costs") },
  { id: "other", label: siteText("itsa.field-other-property-expenses", "Other property expenses") },
  {
    id: RESIDENTIAL_COST_ID,
    label: siteText("itsa.field-residential-property-finance-costs", "Residential property finance costs"),
  },
];

const CONSOLIDATED_FIELD = { id: "consolidatedExpenses", label: siteText("itsa-fp-adjustments.one-total", "Expenses as one total") };

const ADJUSTABLE_FIELDS = [
  ...INCOME_FIELDS.map((field) => ({ ...field, group: "income" })),
  ...[...ITEMISED_EXPENSE_FIELDS, CONSOLIDATED_FIELD].map((field) => ({ ...field, group: "expenses" })),
];

// HMRC's service guide: a quarterly update or an annual submission after an adjustment makes it invalid.
const ENDS_WITH_UPDATE = siteText(
  "itsa.adjustment-ends-with-update",
  "A quarterly update or an annual submission that you send after a year-end adjustment cancels the adjustment. Send those first. If you send one later, request the summary and send the adjustment again.",
);

let triggered = { nino: "", taxYear: "", calculationId: "", periodStart: "", periodEnd: "" };
let adjustableEntries = [];
let summaryCalculation = null;
// What HMRC answered, and the names of its properties: the summary as the page draws it.
let summaryShown = null;
// The changes that the records make, by country or property, or null before a fill.
let adjustments = null;

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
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

function readCriteria() {
  return {
    nino: document.getElementById("nino").value.replace(/\s+/g, "").toUpperCase(),
    businessId: document.getElementById("businessId").value.trim(),
    taxYear: document.getElementById("taxYear").value.trim(),
    accountingPeriodStartDate: document.getElementById("accountingPeriodStartDate").value,
    accountingPeriodEndDate: document.getElementById("accountingPeriodEndDate").value,
    testScenario: document.getElementById("testScenario")?.value || null,
    runFraudPreventionHeaderValidation: document.getElementById("runFraudPreventionHeaderValidation")?.checked || false,
  };
}

function entryKeyName(taxYear) {
  return window.itsaSubmissionModel.resolveForeignPropertyEntryKey(taxYear);
}

// The entries of the summary that the adjustment can change: one for each country up to 2025-26, one
// for each property from 2026-27. Each is { key, name, detail } where detail is HMRC's figures.
function adjustableEntriesOf(bsas, taxYear, propertyNames) {
  const countries = bsas?.adjustableSummaryCalculation?.countryLevelDetail || [];
  if (entryKeyName(taxYear) === "countryCode") {
    return countries.map((detail) => ({ key: detail.countryCode, name: window.countryCodes.countryName(detail.countryCode), detail }));
  }
  return countries.flatMap((country) =>
    (country.propertyLevelDetail || []).map((detail) => ({
      key: detail.propertyId,
      name:
        propertyNames.get(detail.propertyId) ??
        siteText("itsa-fp-adjustments.property-in-country", "Property {id} ({country})", {
          id: detail.propertyId,
          country: window.countryCodes.countryName(country.countryCode),
        }),
      detail,
    })),
  );
}

// A trigger is refused while any quarterly obligation for the business is still open: HMRC would
// reject it with RULE_OBLIGATIONS_NOT_MET, so the page checks and explains before it calls.
async function checkOpenObligations(nino, businessId, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const result = await getObligations(nino, hmrcGrantId, govClientHeaders, false, null, {
    typeOfBusiness: "foreign-property",
    businessId,
    status: "open",
  });
  return (result?.obligations || []).filter((o) => o.status === "open" || o.status === "O");
}

// HMRC's retrieve is not stateful in the sandbox: with no Gov-Test-Scenario it answers no data
// found. A synthetic account without a chosen scenario sends a named one; a live account never
// carries a sandbox-only header.
async function retrieveSummary(criteria, calculationId, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const scenario = window.resolveSyntheticTestScenario(criteria.testScenario, await window.readHmrcAccount(), "FOREIGN_PROPERTY_PROFIT");
  return window.getBsasForeignProperty(criteria.nino, calculationId, criteria.taxYear, hmrcGrantId, govClientHeaders, false, scenario);
}

const labelOf = (field) => ADJUSTABLE_FIELDS.find(({ id }) => field.endsWith(`.${id}`))?.label ?? field;

// One change, read from the journals of the records, with what it makes of HMRC's figure. A country's or a property's field ends with its SA106 box.
function adjustmentGroup(prefix, { id, label, group }, { amount }, detail) {
  const fromJournals = siteText(
    "itsa-fp-adjustments.change-from-journals",
    "The change that your journals make: HMRC adds it to its figure.",
  );
  const leftOut = siteText(
    "itsa-fp-adjustments.residential-left-out",
    "HMRC leaves this figure out of the year-end summary, so your totals stay the same.",
  );
  const held = calculatedFigure(detail, group, id) ?? 0;
  const node = window.foreignPropertyRegister.moneyGroup(
    id,
    { id: `${prefix}-${id}`, label, defaultValue: Number.isInteger(amount) ? String(amount) : amount.toFixed(2) },
    id === RESIDENTIAL_COST_ID ? `${fromJournals} ${leftOut}` : fromJournals,
  );
  const input = node.querySelector("input");
  input.readOnly = true;
  input.autocomplete = "off";
  if (id === RESIDENTIAL_COST_ID) return node;
  const sum = el("p", {
    id: `${prefix}-${id}-sum`,
    className: "hint",
    textContent: siteText("itsa-fp-adjustments.sum-after-change", "HMRC has {held}. After your change: {after}.", {
      held: window.formatGbp(held),
      after: window.formatGbp(held + amount),
    }),
  });
  input.setAttribute("aria-describedby", `${input.getAttribute("aria-describedby") ?? ""} ${sum.id}`.trim());
  node.append(sum);
  return node;
}

function drawAdjustments() {
  const container = document.getElementById("adjustEntries");
  if (adjustableEntries.length === 0) {
    container.replaceChildren(
      el("p", {
        className: "no-data",
        textContent: siteText(
          "itsa-fp-adjustments.nothing-returned",
          "HMRC returned no country or property to adjust. Choose Nothing to adjust to confirm the summary as it stands.",
        ),
      }),
    );
    return;
  }
  if (!adjustments) {
    container.replaceChildren(
      el("p", { className: "vat-box-pending", textContent: siteText("vat.statement-pending", "Fills from your records") }),
    );
    return;
  }
  container.replaceChildren(
    ...adjustments.map((entry, index) => {
      const prefix = `adjust-${index + 1}`;
      const { detail } = adjustableEntries.find(({ key }) => key === entry.key);
      const changed = ADJUSTABLE_FIELDS.filter(({ group, id }) => entry.figures[`${group}.${id}`]);
      return el("fieldset", { className: "form-group foreign-property-entry", id: prefix }, [
        el("legend", { textContent: entry.name }),
        ...changed.map((field) => adjustmentGroup(prefix, field, entry.figures[`${field.group}.${field.id}`], detail)),
      ]);
    }),
  );
}

const records = window.foreignPropertyRecords.create({
  statement: document.getElementById("recordsStatement"),
  form: () => triggered,
  onEmpty: () => {
    adjustments = null;
    drawAdjustments();
  },
});

function showAdjustments(result, fillSource) {
  adjustments = result.entries;
  drawAdjustments();
  records.showFill(fillSource);
  return [];
}

// What the fill needs of HMRC's summary: its accounting period, and which countries or properties it holds, each with
// one total of its expenses or with single ones.
function summaryForFill() {
  const holdsTotal = ({ detail }) => detail.expenses?.consolidatedExpenses !== undefined;
  const held = new Map(adjustableEntries.map((entry) => [entry.key, { name: entry.name, holdsTotal: holdsTotal(entry) }]));
  return { ...triggered, held };
}

function displaySummary(bsas, taxYear, propertyNames = new Map()) {
  const calculation = bsas?.adjustableSummaryCalculation;
  HmrcFieldTable.mountFieldTable(document.getElementById("summaryDetails"), HmrcFieldTable.foreignPropertySummaryRows(calculation), {
    caption: siteText("itsa.year-end-summary", "Year-end summary"),
  });
  summaryCalculation = calculation;
  adjustableEntries = adjustableEntriesOf(bsas, taxYear, propertyNames);
  document.getElementById("summaryEntries").replaceChildren(
    ...adjustableEntries.map((entry, index) => {
      const tableContainer = el("div", { id: `summary-entry-${index + 1}` });
      HmrcFieldTable.mountFieldTable(
        tableContainer,
        HmrcFieldTable.foreignPropertySummaryRows(entry.detail).map((row) => ({ ...row, definition: undefined, source: undefined })),
        {
          caption: siteText("itsa-fp-adjustments.summary-for", "Year-end summary for {name}", { name: entry.name }),
        },
      );
      return el("section", { className: "foreign-summary-entry" }, [el("h4", { textContent: entry.name }), tableContainer]);
    }),
  );
  summaryShown = { bsas, names: [...propertyNames] };
  document.getElementById("adjustmentEnds").textContent = ENDS_WITH_UPDATE;
  drawAdjustments();
}

async function runTriggerAndRetrieve(criteria, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const triggerResult = await window.fileWithHmrc(
    {
      sending: siteText("itsa-fp-adjustments.narrate-requesting", "Asking HMRC for the year-end summary..."),
      notSent: siteText("itsa-fp-adjustments.failure-not-requested", "HMRC has not made the year-end summary."),
      answers: siteText("ct.failure-answers-in-form", "Your answers are still in this form."),
      noReceipt: siteText("itsa.no-receipt-request", "This request files nothing, so you can make it again."),
    },
    () =>
      triggerBsas(
        {
          nino: criteria.nino,
          businessId: criteria.businessId,
          accountingPeriodStartDate: criteria.accountingPeriodStartDate,
          accountingPeriodEndDate: criteria.accountingPeriodEndDate,
          typeOfBusiness: "foreign-property",
        },
        hmrcGrantId,
        govClientHeaders,
        criteria.runFraudPreventionHeaderValidation,
        criteria.testScenario,
      ),
  );
  window.booksImport.forgetBook();
  records.empty();
  triggered = {
    nino: criteria.nino,
    taxYear: criteria.taxYear,
    calculationId: triggerResult.calculationId,
    periodStart: criteria.accountingPeriodStartDate,
    periodEnd: criteria.accountingPeriodEndDate,
  };
  showStatus(siteText("itsa.year-end-retrieving", "Retrieving year-end summary..."), "info");
  const bsas = await retrieveSummary(criteria, triggered.calculationId, hmrcGrantId);
  const { foreignPropertyNames } = await import("../../lib/foreign-property-names.js");
  displaySummary(bsas, criteria.taxYear, await foreignPropertyNames(criteria, hmrcGrantId, govClientHeaders));
  document.getElementById("triggerForm").style.display = "none";
  document.getElementById("summaryContainer").style.display = "block";
  hideStatus();
}

const FIELD_LABELS = Object.fromEntries(ADJUSTABLE_FIELDS.map((field) => [field.id, field.label]));

// The figure HMRC calculated for one line. Its one total of the expenses is there for an entry that reported them itemised too.
function calculatedFigure(detail, group, id) {
  return id === CONSOLIDATED_FIELD.id ? (detail?.expenses?.[id] ?? detail?.totalExpenses) : detail?.[group]?.[id];
}

// What an adjustment adds to HMRC's figure.
const changeOf = (id, value) => (id === RESIDENTIAL_COST_ID ? 0 : value);

// One row for each figure the person adjusted: the figure HMRC calculated, the change, and the figure after it.
function adjustedFigureRows(adjustDetails) {
  const rows = [];
  for (const sent of adjustDetails.foreignProperty || []) {
    const key = sent.countryCode ?? sent.propertyId;
    const held = adjustableEntries.find((entry) => entry.key === key);
    for (const group of ["income", "expenses"]) {
      for (const [id, value] of Object.entries(sent[group] || {})) {
        const before = calculatedFigure(held?.detail, group, id) ?? 0;
        rows.push([`${held?.name ?? key}: ${FIELD_LABELS[id]}`, before, value, before + changeOf(id, value)]);
      }
    }
  }
  return rows;
}

// The summary's income, expenses and net profit before the adjustment and after it. HMRC adds each
// adjustment to the figure it calculated.
function totalsAfterAdjustment(calculation, adjustDetails) {
  const changeIn = (group) =>
    (adjustDetails.foreignProperty || [])
      .flatMap((sent) => Object.entries(sent[group] || {}))
      .reduce((sum, [id, value]) => sum + changeOf(id, value), 0);
  const incomeChange = changeIn("income");
  const expensesChange = changeIn("expenses");
  const income = { before: calculation.totalIncome ?? 0, after: (calculation.totalIncome ?? 0) + incomeChange };
  const expenses = { before: calculation.totalExpenses ?? 0, after: (calculation.totalExpenses ?? 0) + expensesChange };
  return [
    [siteText("itsa.field-total-income", "Total income"), income.before, income.after],
    [siteText("itsa.field-total-expenses", "Total expenses"), expenses.before, expenses.after],
    [
      siteText("itsa-fp-adjustments.net-profit-or-loss", "Net profit or loss"),
      income.before - expenses.before,
      income.after - expenses.after,
    ],
  ];
}

// The result states what HMRC accepted (the tax year and HMRC's references) above the figures adjusted.
function filedWords(zeroAdjustments) {
  return zeroAdjustments
    ? siteText("itsa.result-filed-foreign-property-confirmed", "Foreign property year-end summary, confirmed with no adjustments")
    : siteText("itsa.result-filed-foreign-property-adjustment", "Foreign property year-end summary, adjusted");
}

async function displayResult(result, adjustDetails = {}) {
  const { renderItsaFilingResult } = await import("../../lib/itsa-filing-result.js");
  renderItsaFilingResult(document.getElementById("adjustmentResults"), {
    heading: siteText("itsa.result-adjustment-submitted", "Adjustment submitted"),
    filed: filedWords(adjustDetails.zeroAdjustments),
    filing: adjustDetails,
    result,
    partOfTaxReturn: true,
    idReference: { label: siteText("itsa.result-calculation-id", "HMRC calculation ID"), value: adjustDetails.calculationId },
  });
}

function showAdjustmentResult(adjustDetails) {
  const container = document.getElementById("adjustmentSummary");
  const columns = [
    { label: siteText("widget.field-item", "Item") },
    { label: siteText("itsa-fp-adjustments.hmrc-calculated", "HMRC calculated"), kind: "money" },
    { label: siteText("itsa-fp-adjustments.your-adjustment", "Your adjustment"), kind: "money" },
    { label: siteText("itsa-fp-adjustments.after-adjustment", "After the adjustment"), kind: "money" },
  ];
  const figures = adjustedFigureRows(adjustDetails);
  const parts = [];
  if (adjustDetails.zeroAdjustments) {
    parts.push(
      el("p", {
        textContent: siteText("itsa-fp-adjustments.confirmed-as-is", "You confirmed the summary as it stands. No figure changed."),
      }),
    );
  } else if (figures.length > 0) {
    const adjusted = el("div", { id: "adjustedFigures" });
    HmrcFieldTable.mountResultsTable(adjusted, columns, figures);
    parts.push(el("h4", { textContent: siteText("itsa-fp-adjustments.what-you-adjusted", "What you adjusted") }), adjusted);
  }
  if (summaryCalculation) {
    const totals = el("div", { id: "adjustedTotals" });
    HmrcFieldTable.mountResultsTable(
      totals,
      [
        { label: siteText("itsa-fp-adjustments.total", "Total") },
        { label: siteText("itsa-fp-adjustments.before", "Before"), kind: "money" },
        { label: siteText("itsa-fp-adjustments.after", "After"), kind: "money" },
      ],
      totalsAfterAdjustment(summaryCalculation, adjustDetails),
    );
    parts.push(el("h4", { textContent: siteText("itsa-fp-adjustments.year-end-totals", "Your year-end totals") }), totals);
  }
  parts.push(el("p", { id: "adjustmentEndsNote", className: "hint", textContent: ENDS_WITH_UPDATE }));
  container.replaceChildren(...parts);
}

async function sendAdjustment(request, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const { adjustDetails, testScenario, runFraudPreventionHeaderValidation } = request;
  const result = await window.adjustBsasForeignProperty(
    adjustDetails,
    hmrcGrantId,
    govClientHeaders,
    runFraudPreventionHeaderValidation,
    testScenario,
  );
  await displayResult(result, adjustDetails);
  showAdjustmentResult(adjustDetails);
  document.getElementById("summaryContainer").style.display = "none";
  document.getElementById("adjustmentResults").style.display = "block";
}

async function runRequest(request, hmrcGrantId) {
  try {
    showLoading();
    hideStatus();
    if (request.action === "trigger") {
      await runTriggerAndRetrieve(request.criteria, hmrcGrantId);
    } else {
      await window.fileWithHmrc(
        {
          sending: siteText("itsa-fp-adjustments.narrate-sending", "Sending the adjustment to HMRC..."),
          notSent: siteText("itsa-fp-adjustments.failure-not-sent", "HMRC has not got the adjustment."),
          answers: siteText("ct.failure-answers-in-form", "Your answers are still in this form."),
          noReceipt: siteText(
            "itsa.no-receipt-adjustment",
            "An adjustment has no receipt. HMRC takes one adjustment to a summary and refuses a second, so you can send it again.",
          ),
        },
        () => sendAdjustment(request, hmrcGrantId),
      );
      return "filed";
    }
  } catch (error) {
    // A failure fileWithHmrc has shown in the panel gets no message of the page's own.
    const told = Boolean(document.getElementById("failureDetail"));
    if (window.EntitlementStatus?.isBundleRefusal(error)) {
      window.EntitlementStatus.showPassNeeded("hmrc");
    } else if (error.status === 401) {
      window.hmrcScopeCheck.clearHmrcToken();
      sessionStorage.removeItem("hmrcTokenScope");
      if (!told) showStatus(siteText("itsa.token-expired-retry", "Access token expired. Please try again."), "error");
    } else if (!told) {
      showStatus(
        request.action === "trigger"
          ? siteText("itsa.year-end-request-failed", "Failed to request the year-end summary: {reason}", { reason: error.message })
          : siteText("itsa.adjustment-failed", "Failed to submit the adjustment: {reason}", { reason: error.message }),
        "error",
      );
    }
    return "not-filed";
  } finally {
    hideLoading();
  }
}

// Answers what became of the request: "filed", "leaving" for HMRC's sign-in, or "not-filed".
async function ensureAuthorizedThen(request) {
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  const scopeSufficient = hmrcGrantId && window.hmrcScopeCheck ? await window.hmrcScopeCheck.isTokenSufficient() : !!hmrcGrantId;

  if (!scopeSufficient) {
    if (hmrcGrantId && window.hmrcScopeCheck) window.hmrcScopeCheck.clearHmrcToken();
    try {
      showLoading();
      showStatus(siteText("widget.hmrc-auth-starting", "Initiating HMRC authentication..."), "info");
      const state = generateRandomState();
      sessionStorage.setItem("oauth_state", state);
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(request));
      sessionStorage.setItem("currentActivity", `${location.pathname}`);
      const oauthScope = window.hmrcScopeCheck ? await window.hmrcScopeCheck.getOAuthScopeString() : "write:self-assessment";
      const authResponseUrl = await window.authUrlBuilder.buildHmrcAuthUrl(state, oauthScope, (await window.readHmrcAccount()) || "live");
      try {
        window.__correlation?.prepareRedirect?.();
      } catch {}
      window.location.href = authResponseUrl;
      return "leaving";
    } catch (error) {
      showStatus(siteText("widget.hmrc-auth-failed", "Authentication failed: {reason}", { reason: error.message }), "error");
      hideLoading();
      return "not-filed";
    }
  }
  return runRequest(request, hmrcGrantId);
}

async function continueAfterOAuth() {
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || "null");
  if (!hmrcGrantId || !pending) return;
  sessionStorage.removeItem(PENDING_KEY);
  sessionStorage.removeItem("currentActivity");
  sessionStorage.removeItem("oauth_state");
  if (pending.action === "adjust") restoreSummary(pending.kept);
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  if (pending.action === "trigger") document.getElementById("taxYear").value = pending.criteria.taxYear;
  await runRequest(pending, hmrcGrantId);
}

// Draws the summary and the changes again for a person who comes back from HMRC's sign-in with an adjustment.
function restoreSummary(kept) {
  if (!kept) return;
  ({ triggered, adjustments } = kept);
  displaySummary(kept.summaryShown.bsas, triggered.taxYear, new Map(kept.summaryShown.names));
  records.restore(kept.fill);
  document.getElementById("triggerForm").style.display = "none";
  document.getElementById("summaryContainer").style.display = "block";
}

async function requestYearEndSummary(event) {
  event.preventDefault();
  const required = ["nino", "businessId", "taxYear", "accountingPeriodStartDate", "accountingPeriodEndDate"];
  if (!window.formErrors.requireFields(required)) return;
  const criteria = readCriteria();

  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }

  try {
    const hmrcGrantIdForCheck = window.hmrcScopeCheck.storedGrantId();
    if (hmrcGrantIdForCheck) {
      const openObligations = await checkOpenObligations(criteria.nino, criteria.businessId, hmrcGrantIdForCheck);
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

  await ensureAuthorizedThen({ action: "trigger", criteria });
}

// One filing at a time: a second press while one is in flight does nothing, and the button is disabled until it settles.
const handleTriggerFormSubmission = window.guardOnce(requestYearEndSummary, "triggerBtn");

// The changes as HMRC takes them: one entry for each country or property.
function foreignPropertyOf(entries) {
  const keyName = entryKeyName(triggered.taxYear);
  return entries.map(({ key, figures }) => {
    const entry = { [keyName]: key };
    ADJUSTABLE_FIELDS.forEach(({ group, id }) => {
      const figure = figures[`${group}.${id}`];
      if (figure) entry[group] = { ...entry[group], [id]: figure.amount };
    });
    return entry;
  });
}

function checkSections() {
  return adjustments.map(({ name, figures }) => ({
    title: name,
    figures: ADJUSTABLE_FIELDS.filter(({ group, id }) => figures[`${group}.${id}`]).map(({ group, id, label }) => ({
      label,
      reference: window.foreignPropertyRegister.registeredField(id, { id, label }).reference,
      ...figures[`${group}.${id}`],
    })),
  }));
}

// The person checks the changes, or that there are none, before anything goes to HMRC.
async function openCheckPage(zeroAdjustments) {
  const { nino, calculationId, taxYear, periodStart, periodEnd } = triggered;
  const adjustDetails = { nino, calculationId, taxYear, zeroAdjustments };
  if (!zeroAdjustments) {
    const problems = records.problems();
    if (problems.length > 0) {
      window.formErrors.showFormErrors(problems);
      return;
    }
    adjustDetails.foreignProperty = foreignPropertyOf(adjustments);
  }
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  const criteria = readCriteria();
  const { showItsaCheckPage } = await import("../../lib/itsa-check-page.js");
  const fromRecords = zeroAdjustments ? {} : records.forCheck();
  showItsaCheckPage(document.getElementById("checkPage"), {
    kind: "adjustment",
    nothingToAdjust: zeroAdjustments,
    form: document.getElementById("summaryContainer"),
    filed: filedWords(zeroAdjustments),
    filing: { nino, businessId: criteria.businessId, taxYear, periodStart, periodEnd, businessName: fromRecords.businessName },
    note: ENDS_WITH_UPDATE,
    records: fromRecords.records,
    sections: zeroAdjustments ? [] : checkSections(),
    onFile: () =>
      ensureAuthorizedThen({
        action: "adjust",
        adjustDetails,
        testScenario: criteria.testScenario,
        runFraudPreventionHeaderValidation: criteria.runFraudPreventionHeaderValidation,
        kept: { triggered, adjustments, summaryShown, fill: records.current() },
      }),
  });
}

document.getElementById("itsaForeignBsasTriggerForm").addEventListener("submit", handleTriggerFormSubmission);
document.getElementById("submitAdjustmentBtn").addEventListener("click", () => openCheckPage(false));
document.getElementById("zeroAdjustmentsBtn").addEventListener("click", () => openCheckPage(true));

document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  document.getElementById("adjustmentResults").style.display = "none";
  document.getElementById("triggerForm").style.display = "block";
  document.getElementById("itsaForeignBsasTriggerForm").reset();
  records.empty();
  window.booksImport.forgetBook();
  hideStatus();
});

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  continueAfterOAuth();
});

window.booksImport.mount(document.getElementById("booksImport"), {
  kind: "foreign-property-adjustments",
  form: summaryForFill,
  labelOf,
  show: showAdjustments,
  onRefused: records.emptyRefused,
});
