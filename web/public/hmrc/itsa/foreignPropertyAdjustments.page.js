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
const MONEY_HINT = siteText("itsa-fp-adjustments.change-example", "The change: for example, 50 to add £50 or -50 to take £50 off.");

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

// Furnished holiday lettings in the EEA, adjusted up to 2024-25: rents only, and no residential
// finance costs.
const FHL_PREFIX = "adjust-fhl";
const FHL_NAME = siteText("itsa.fhl-eea", "Furnished holiday lettings in the EEA");
const FHL_INCOME_FIELDS = [INCOME_FIELDS[0]];
const NON_RESIDENTIAL_EXPENSE_FIELDS = ITEMISED_EXPENSE_FIELDS.filter((field) => field.id !== RESIDENTIAL_COST_ID);

let triggered = { nino: "", taxYear: "", calculationId: "" };
let adjustableEntries = [];
let summaryCalculation = null;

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

// A country's or a property's field is led by its SA106 box. The SA106 has no box of its own for
// the furnished holiday lettings in the EEA, so their fields keep their labels.
function moneyGroup(prefix, field) {
  const group = { id: `${prefix}-${field.id}`, label: field.label };
  if (prefix === FHL_PREFIX) return window.selfEmploymentExpenses.moneyGroup(group, MONEY_HINT);
  const hint =
    field.id === RESIDENTIAL_COST_ID
      ? `${MONEY_HINT} ${siteText(
          "itsa-fp-adjustments.residential-left-out",
          "HMRC leaves this figure out of the year-end summary, so your totals stay the same.",
        )}`
      : MONEY_HINT;
  return window.foreignPropertyRegister.moneyGroup(field.id, group, hint);
}

// Says, under a box, the figure HMRC has and what the typed change makes of it, so that a person who typed the right
// figure in place of the change sees the wrong sum before it is sent. HMRC gives no figure for the residential finance costs.
function adjustableGroup(prefix, field, group, detail) {
  const node = moneyGroup(prefix, field);
  if (field.id === RESIDENTIAL_COST_ID) return node;
  const input = node.querySelector("input");
  const held = calculatedFigure(detail, group, field.id) ?? 0;
  const sum = el("p", { className: "hint", id: `${input.id}-sum` });
  sum.setAttribute("aria-live", "polite");
  const say = () => {
    const change = input.value.trim() === "" ? null : window.parseMoneyInput(input.value);
    sum.textContent = Number.isFinite(change)
      ? siteText("itsa-fp-adjustments.sum-after-change", "HMRC has {held}. After your change: {after}.", {
          held: window.formatGbp(held),
          after: window.formatGbp(held + change),
        })
      : siteText("itsa-fp-adjustments.sum-held", "HMRC has {held}.", { held: window.formatGbp(held) });
  };
  input.addEventListener("input", say);
  input.setAttribute("aria-describedby", `${input.getAttribute("aria-describedby") ?? ""} ${sum.id}`.trim());
  say();
  node.append(sum);
  return node;
}

function mountAdjustmentFields(taxYear) {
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
  container.replaceChildren(
    ...adjustableEntries.map((entry, index) => {
      const prefix = `adjust-${index + 1}`;
      return el("fieldset", { className: "form-group foreign-property-entry", id: prefix }, [
        el("legend", { textContent: entry.name }),
        el("h4", { textContent: siteText("itsa.income", "Income") }),
        ...INCOME_FIELDS.map((field) => adjustableGroup(prefix, field, "income", entry.detail)),
        el("details", { className: "field-group", id: `${prefix}-expenses` }, [
          el("summary", { textContent: siteText("itsa.expenses", "Expenses") }),
          el("p", {
            className: "hint",
            textContent: expensesHint(taxYear),
          }),
          ...entryItemisedFields(taxYear).map((field) => adjustableGroup(prefix, field, "expenses", entry.detail)),
          adjustableGroup(prefix, CONSOLIDATED_FIELD, "expenses", entry.detail),
        ]),
      ]);
    }),
  );
}

// From 2026-27, when HMRC keys the entries by property, it takes no adjustment of the residential finance costs.
function takesResidentialCosts(taxYear) {
  return entryKeyName(taxYear) === "countryCode";
}

function entryItemisedFields(taxYear) {
  return takesResidentialCosts(taxYear) ? ITEMISED_EXPENSE_FIELDS : NON_RESIDENTIAL_EXPENSE_FIELDS;
}

function expensesHint(taxYear) {
  return takesResidentialCosts(taxYear)
    ? siteText(
        "itsa-fp-adjustments.itemised-or-total",
        "Adjust the itemised expenses or one total, not both. Residential property finance costs can go with either.",
      )
    : siteText("itsa-fp-adjustments.adjust-itemised-or-total", "Adjust the itemised expenses or one total, not both.");
}

function hasFhlSection(taxYear) {
  return window.itsaSubmissionModel.resolveItsaSubmissionModel(taxYear) === "dated";
}

function mountFhlFields(taxYear) {
  const container = document.getElementById("adjustFhl");
  if (!hasFhlSection(taxYear)) {
    container.replaceChildren();
    return;
  }
  container.replaceChildren(
    el("fieldset", { className: "form-group foreign-property-entry", id: FHL_PREFIX }, [
      el("legend", { textContent: FHL_NAME }),
      el("p", {
        className: "hint",
        textContent: siteText("itsa-fp-adjustments.fhl-hint", "Only for tax years up to 2024-25. Leave blank if you had none."),
      }),
      el("h4", { textContent: siteText("itsa.income", "Income") }),
      ...FHL_INCOME_FIELDS.map((field) => moneyGroup(FHL_PREFIX, field)),
      el("details", { className: "field-group", id: `${FHL_PREFIX}-expenses` }, [
        el("summary", { textContent: siteText("itsa.expenses", "Expenses") }),
        el("p", {
          className: "hint",
          textContent: siteText("itsa-fp-adjustments.adjust-itemised-or-total", "Adjust the itemised expenses or one total, not both."),
        }),
        ...NON_RESIDENTIAL_EXPENSE_FIELDS.map((field) => moneyGroup(FHL_PREFIX, field)),
        moneyGroup(FHL_PREFIX, CONSOLIDATED_FIELD),
      ]),
    ]),
  );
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
  mountAdjustmentFields(taxYear);
  mountFhlFields(taxYear);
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
  triggered = { nino: criteria.nino, taxYear: criteria.taxYear, calculationId: triggerResult.calculationId };
  showStatus(siteText("itsa.year-end-retrieving", "Retrieving year-end summary..."), "info");
  const bsas = await retrieveSummary(criteria, triggered.calculationId, hmrcGrantId);
  const { foreignPropertyNames } = await import("../../lib/foreign-property-names.js");
  displaySummary(bsas, criteria.taxYear, await foreignPropertyNames(criteria, hmrcGrantId, govClientHeaders));
  document.getElementById("triggerForm").style.display = "none";
  document.getElementById("summaryContainer").style.display = "block";
  hideStatus();
}

const FIELD_LABELS = Object.fromEntries(
  [...INCOME_FIELDS, ...ITEMISED_EXPENSE_FIELDS, CONSOLIDATED_FIELD].map((field) => [field.id, field.label]),
);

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
  for (const group of ["income", "expenses"]) {
    for (const [id, value] of Object.entries(adjustDetails.foreignFhlEea?.[group] || {})) {
      rows.push([`${FHL_NAME}: ${FIELD_LABELS[id]}`, undefined, value, undefined]);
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
async function displayResult(result, adjustDetails = {}) {
  const { renderItsaFilingResult } = await import("../../lib/itsa-filing-result.js");
  renderItsaFilingResult(document.getElementById("adjustmentResults"), {
    heading: siteText("itsa.result-adjustment-submitted", "Adjustment submitted"),
    filed: adjustDetails.zeroAdjustments
      ? siteText("itsa.result-filed-foreign-property-confirmed", "Foreign property year-end summary, confirmed with no adjustments")
      : siteText("itsa.result-filed-foreign-property-adjustment", "Foreign property year-end summary, adjusted"),
    filing: adjustDetails,
    result,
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
  } finally {
    hideLoading();
  }
}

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
    } catch (error) {
      showStatus(siteText("widget.hmrc-auth-failed", "Authentication failed: {reason}", { reason: error.message }), "error");
      hideLoading();
    }
    return;
  }
  await runRequest(request, hmrcGrantId);
}

async function continueAfterOAuth() {
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || "null");
  if (!hmrcGrantId || !pending) return;
  sessionStorage.removeItem(PENDING_KEY);
  sessionStorage.removeItem("currentActivity");
  sessionStorage.removeItem("oauth_state");
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  if (pending.action === "trigger") document.getElementById("taxYear").value = pending.criteria.taxYear;
  await runRequest(pending, hmrcGrantId);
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

// One entry's figures as { income, expenses }, leaving out a field that is blank.
function readEntryFigures(prefix, incomeFields, itemisedExpenseFields) {
  const read = (field) => {
    const text = document.getElementById(`${prefix}-${field.id}`).value;
    return String(text).trim() === "" ? undefined : window.parseMoneyInput(text);
  };
  const collect = (fields) =>
    Object.fromEntries(fields.map((field) => [field.id, read(field)]).filter(([, value]) => value !== undefined && value !== null));
  return { income: collect(incomeFields), expenses: collect([...itemisedExpenseFields, CONSOLIDATED_FIELD]) };
}

// HMRC takes an adjustment of the residential finance costs beside one of the total.
const hasItemisedExpenses = (expenses) => NON_RESIDENTIAL_EXPENSE_FIELDS.some((field) => expenses[field.id] !== undefined);

// The problems that stop an adjustment: an entry with one total and itemised expenses together.
function adjustmentProblems(figuresByEntry, fhlFigures) {
  const sections = figuresByEntry.map((figures, index) => ({
    figures,
    name: adjustableEntries[index].name,
    prefix: `adjust-${index + 1}`,
  }));
  if (fhlFigures) sections.push({ figures: fhlFigures, name: FHL_NAME, prefix: FHL_PREFIX });
  return sections
    .filter(({ figures }) => figures.expenses.consolidatedExpenses !== undefined && hasItemisedExpenses(figures.expenses))
    .map(({ name, prefix }) => ({
      input: document.getElementById(`${prefix}-${CONSOLIDATED_FIELD.id}`),
      message: siteText(
        "itsa-fp-adjustments.total-or-itemised",
        "{name}: enter either the total expenses or the itemised expenses, not both",
        {
          name,
        },
      ),
    }));
}

function buildForeignFhlEea(fhlFigures) {
  if (!fhlFigures) return undefined;
  const section = {};
  if (Object.keys(fhlFigures.income).length > 0) section.income = fhlFigures.income;
  if (Object.keys(fhlFigures.expenses).length > 0) section.expenses = fhlFigures.expenses;
  return Object.keys(section).length > 0 ? section : undefined;
}

function buildForeignProperty(figuresByEntry) {
  const keyName = entryKeyName(triggered.taxYear);
  return figuresByEntry
    .map((figures, index) => {
      const entry = { [keyName]: adjustableEntries[index].key };
      if (Object.keys(figures.income).length > 0) entry.income = figures.income;
      if (Object.keys(figures.expenses).length > 0) entry.expenses = figures.expenses;
      return entry;
    })
    .filter((entry) => entry.income || entry.expenses);
}

async function fileAdjustment(zeroAdjustments) {
  const adjustDetails = { nino: triggered.nino, calculationId: triggered.calculationId, taxYear: triggered.taxYear, zeroAdjustments };
  if (!zeroAdjustments) {
    if (window.formErrors.reportMoneyProblems()) return;
    const figuresByEntry = adjustableEntries.map((_, index) =>
      readEntryFigures(`adjust-${index + 1}`, INCOME_FIELDS, entryItemisedFields(triggered.taxYear)),
    );
    const fhlFigures = hasFhlSection(triggered.taxYear)
      ? readEntryFigures(FHL_PREFIX, FHL_INCOME_FIELDS, NON_RESIDENTIAL_EXPENSE_FIELDS)
      : null;
    const problems = adjustmentProblems(figuresByEntry, fhlFigures);
    if (problems.length > 0) {
      window.formErrors.showFormErrors(problems);
      return;
    }
    const foreignProperty = buildForeignProperty(figuresByEntry);
    const foreignFhlEea = buildForeignFhlEea(fhlFigures);
    if (foreignProperty.length === 0 && !foreignFhlEea) {
      window.formErrors.showFormErrors([
        {
          input: document.querySelector("#adjustEntries input") || document.getElementById("adjustEntries"),
          message: siteText("itsa-fp-adjustments.enter-one", "Enter at least one adjustment, or choose Nothing to adjust"),
        },
      ]);
      return;
    }
    if (foreignProperty.length > 0) adjustDetails.foreignProperty = foreignProperty;
    if (foreignFhlEea) adjustDetails.foreignFhlEea = foreignFhlEea;
  }
  const criteria = readCriteria();
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  await ensureAuthorizedThen({
    action: "adjust",
    adjustDetails,
    testScenario: criteria.testScenario,
    runFraudPreventionHeaderValidation: criteria.runFraudPreventionHeaderValidation,
  });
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

document.getElementById("itsaForeignBsasTriggerForm").addEventListener("submit", handleTriggerFormSubmission);
document.getElementById("submitAdjustmentBtn").addEventListener("click", () => fileAdjustmentOnce(false));
document.getElementById("zeroAdjustmentsBtn").addEventListener("click", () => fileAdjustmentOnce(true));

document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  document.getElementById("adjustmentResults").style.display = "none";
  document.getElementById("triggerForm").style.display = "block";
  document.getElementById("itsaForeignBsasTriggerForm").reset();
  hideStatus();
});

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  continueAfterOAuth();
});
