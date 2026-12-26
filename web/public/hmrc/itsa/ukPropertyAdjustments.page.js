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

// Each figure of the year-end summary that HMRC lets the person adjust, by HMRC's dotted name. A journal
// in the person's records fills it (lib/uk-property-journals.js).
const ADJUSTMENT_FIELDS = [
  {
    id: "adjustTotalRentsReceived",
    name: "income.totalRentsReceived",
    label: siteText("itsa.field-total-rents-received", "Total rents received"),
  },
  {
    id: "adjustPremiumsOfLeaseGrant",
    name: "income.premiumsOfLeaseGrant",
    label: siteText("itsa.field-premiums-for-the-grant-of-a", "Premiums for the grant of a lease"),
  },
  { id: "adjustReversePremiums", name: "income.reversePremiums", label: siteText("itsa.field-reverse-premiums", "Reverse premiums") },
  {
    id: "adjustOtherPropertyIncome",
    name: "income.otherPropertyIncome",
    label: siteText("itsa.field-other-property-income", "Other property income"),
  },
  {
    id: "adjustConsolidatedExpenses",
    name: "expenses.consolidatedExpenses",
    label: siteText("itsa.field-total-expenses", "Total expenses"),
  },
  {
    id: "adjustPremisesRunningCosts",
    name: "expenses.premisesRunningCosts",
    label: siteText("itsa.field-rent-rates-insurance-and-ground-rents", "Rent, rates, insurance and ground rents"),
  },
  {
    id: "adjustRepairsAndMaintenance",
    name: "expenses.repairsAndMaintenance",
    label: siteText("itsa.field-repairs-and-maintenance", "Repairs and maintenance"),
  },
  {
    id: "adjustFinancialCosts",
    name: "expenses.financialCosts",
    label: siteText("itsa.field-loan-interest-and-other-financial-costs", "Loan interest and other financial costs"),
  },
  {
    id: "adjustProfessionalFees",
    name: "expenses.professionalFees",
    label: siteText("itsa.field-legal-management-and-other-professional-fees", "Legal, management and other professional fees"),
  },
  {
    id: "adjustCostOfServices",
    name: "expenses.costOfServices",
    label: siteText("itsa.field-costs-of-services-provided-including-wages", "Costs of services provided, including wages"),
  },
  {
    id: "adjustResidentialFinancialCost",
    name: "expenses.residentialFinancialCost",
    label: siteText("itsa.field-residential-property-finance-costs", "Residential property finance costs"),
  },
  { id: "adjustOtherExpenses", name: "expenses.other", label: siteText("itsa.field-other-property-expenses", "Other property expenses") },
  { id: "adjustTravelCosts", name: "expenses.travelCosts", label: siteText("itsa.field-travel-costs", "Travel costs") },
];

function changeLabel(label) {
  return siteText("itsa.uk-adjustment-change", "{label}, change", { label });
}

function mountAdjustmentFields() {
  const groups = ADJUSTMENT_FIELDS.map(({ id, label }) => {
    const group = window.selfEmploymentExpenses.moneyGroup({ id, label: changeLabel(label) }, "");
    group.querySelector(".hint").remove();
    group.querySelector("input").removeAttribute("aria-describedby");
    return group;
  });
  document.getElementById("adjustmentFields").replaceChildren(...groups);
  ADJUSTMENT_FIELDS.forEach(({ id, name }) => (document.getElementById(id).dataset.hmrcField = name));
  window.ukPropertyRecords.mount({
    figureIds: ADJUSTMENT_FIELDS.map(({ id }) => id),
    identity: () => ({ nino: triggeredNino }),
    period: () => ({ taxYear: triggeredTaxYear, ...triggeredPeriod }),
    onEmptied: showSums,
    statement: document.getElementById("recordsStatement"),
  });
}
mountAdjustmentFields();

// HMRC's own figures of the year-end summary, which each adjustment changes.
let summaryFigures = {};

// Under each change: HMRC's figure, and what it comes to with the change.
function showSums() {
  ADJUSTMENT_FIELDS.forEach(({ id, name }) => {
    document.getElementById(`${id}-sum`)?.remove();
    const change = window.parseMoneyInput(document.getElementById(id).value);
    if (change === null) return;
    const [group, key] = name.split(".");
    const held = Number(summaryFigures[group]?.[key] ?? 0);
    const line = document.createElement("p");
    line.id = `${id}-sum`;
    line.className = "vat-pay-by";
    line.textContent = siteText("itsa.uk-adjustment-sum", "HMRC's figure {held}, new figure {sum}", {
      held: window.formatGbp(held),
      sum: window.formatGbp(Math.round((held + change) * 100) / 100),
    });
    document.getElementById(id).closest(".form-group").append(line);
  });
}

let triggeredPeriod = {};
let triggeredNino = "";
let triggeredTaxYear = "";
let triggeredCalculationId = "";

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
    typeOfBusiness: "uk-property",
    businessId,
    status: "open",
  });
  const openObligations = (result?.obligations || []).filter((o) => o.status === "open" || o.status === "O");
  return openObligations;
}

async function triggerSummary(triggerDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  return await triggerBsas(triggerDetails, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation, testScenario);
}

// HMRC's BSAS retrieve endpoint is not stateful in the sandbox - it does not read back what
// the trigger endpoint just created, and its documented default (no Gov-Test-Scenario
// header) is "no data found". A synthetic run with no explicit test scenario needs a named
// success scenario; a live account must never carry a sandbox-only header.
async function retrieveSummary(nino, calculationId, taxYear, hmrcGrantId, testScenario) {
  const govClientHeaders = await getGovClientHeaders();
  let hmrcAccount;
  try {
    hmrcAccount = await window.readHmrcAccount();
  } catch (error) {
    console.warn("Failed to read hmrcAccount from sessionStorage:", error.message);
  }
  const retrieveTestScenario = testScenario || (hmrcAccount === "synthetic" ? "UK_PROPERTY_PROFIT" : null);
  return await getBsasUkProperty(nino, calculationId, taxYear, hmrcGrantId, govClientHeaders, false, retrieveTestScenario);
}

async function submitAdjustment(adjustDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  return await adjustBsasUkProperty(adjustDetails, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation, testScenario);
}

// The result states what HMRC accepted: the tax year, the figures adjusted and HMRC's references.
async function displayResult(result, adjustDetails = {}) {
  const { renderItsaFilingResult } = await import("../../lib/itsa-filing-result.js");
  renderItsaFilingResult(document.getElementById("adjustmentResults"), {
    heading: siteText("itsa.result-adjustment-submitted", "Adjustment submitted"),
    filed: adjustDetails.zeroAdjustments
      ? siteText("itsa.result-filed-uk-property-confirmed", "UK property year-end summary, confirmed with no adjustments")
      : siteText("itsa.result-filed-uk-property-adjustment", "UK property year-end summary, adjusted"),
    filing: adjustDetails,
    result,
    partOfTaxReturn: true,
    figures: ADJUSTMENT_FIELDS.map(({ name, label }) => {
      const [group, key] = name.split(".");
      return {
        label: changeLabel(label),
        amount: adjustDetails[group]?.[key],
      };
    }).filter(({ amount }) => amount !== undefined),
    idReference: { label: siteText("itsa.result-calculation-id", "HMRC calculation ID"), value: adjustDetails.calculationId },
  });
}

function displaySummary(bsas) {
  const { income, expenses, deductions } = bsas?.adjustableSummaryCalculation ?? {};
  // HMRC lists a property's expenses under deductions in some answers and under expenses in others.
  summaryFigures = { income, expenses: { ...deductions, ...expenses } };
  HmrcFieldTable.mountFieldTable(
    document.getElementById("summaryDetails"),
    HmrcFieldTable.ukPropertySummaryRows(bsas?.adjustableSummaryCalculation),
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
    return;
  }
  await run(hmrcGrantId);
}

// One write to HMRC through the HMRC write helper, marking a failure the helper's panel already shows.
async function writeWithStages(words, send) {
  try {
    return await window.fileWithHmrc(words, send);
  } catch (error) {
    error.shownInPanel = true;
    throw error;
  }
}

function triggerFilingWords() {
  return {
    isSentOnce: true,
    sending: siteText("itsa.uk-narrate-sending-trigger", "Asking HMRC for the UK property year-end summary..."),
    notSent: siteText("itsa.uk-failure-not-sent-trigger", "HMRC has not made the UK property year-end summary."),
    answers: siteText("itsa.uk-failure-answers-trigger", "Your answers are still in the form."),
    noReceipt: siteText("itsa.no-receipt-request", "This request files nothing, so you can make it again."),
  };
}

function adjustmentFilingWords() {
  return {
    isSentOnce: true,
    sending: siteText("itsa.uk-narrate-sending-adjustment", "Sending the UK property adjustment to HMRC..."),
    notSent: siteText("itsa.uk-failure-not-sent-adjustment", "HMRC has not got the UK property adjustment."),
    answers: siteText("itsa.uk-failure-answers-form", "Your figures are still in the form."),
    noReceipt: siteText(
      "itsa.no-receipt-adjustment",
      "An adjustment has no receipt. HMRC takes one adjustment to a summary and refuses a second, so you can send it again.",
    ),
  };
}

async function runTriggerAndRetrieve(triggerDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  showLoading();
  hideStatus();
  const triggerResult = await writeWithStages(triggerFilingWords(), () =>
    triggerSummary(triggerDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId),
  );
  triggeredNino = triggerDetails.nino;
  triggeredPeriod = { periodStart: triggerDetails.accountingPeriodStartDate, periodEnd: triggerDetails.accountingPeriodEndDate };
  // The figures of an earlier summary are not this one's.
  window.ukPropertyRecords.empty();
  triggeredTaxYear = document.getElementById("taxYear").value.trim();
  triggeredCalculationId = triggerResult.calculationId;

  window.narrateStage?.(siteText("itsa.year-end-retrieving", "Retrieving year-end summary..."));
  let bsas;
  try {
    bsas = await retrieveSummary(triggeredNino, triggeredCalculationId, triggeredTaxYear, hmrcGrantId, testScenario);
  } finally {
    window.endStage?.();
  }
  displaySummary(bsas);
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
    typeOfBusiness: "uk-property",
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
    "pendingUkPropertyBsasTriggerRequest",
    { triggerDetails, taxYear, testScenario, runFraudPreventionHeaderValidation },
    async (hmrcGrantId) => {
      try {
        await runTriggerAndRetrieve(triggerDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId);
      } catch (error) {
        if (window.EntitlementStatus?.isBundleRefusal(error)) window.EntitlementStatus.showPassNeeded("hmrc");
        else if (error.shownInPanel) hideStatus();
        else {
          showStatus(
            window.hmrcOutcomeText(
              error,
              siteText("itsa.year-end-request-failed", "Failed to request the year-end summary: {reason}", { reason: error.message }),
            ),
            "error",
          );
        }
      } finally {
        hideLoading();
      }
    },
  );
}

// One filing at a time: a second press while one is in flight does nothing, and the button is disabled until it settles.
const handleTriggerFormSubmission = window.guardOnce(requestYearEndSummary, "triggerBtn");

async function continueAfterOAuth() {
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    const pendingTrigger = JSON.parse(sessionStorage.getItem("pendingUkPropertyBsasTriggerRequest") || "null");
    const pendingAdjust = JSON.parse(sessionStorage.getItem("pendingUkPropertyBsasAdjustRequest") || "null");

    if ((pendingTrigger || pendingAdjust) && (await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem("pendingUkPropertyBsasTriggerRequest");
      sessionStorage.removeItem("pendingUkPropertyBsasAdjustRequest");
      window.EntitlementStatus.showPassNeeded("hmrc");
      return;
    }

    if (pendingTrigger) {
      document.getElementById("taxYear").value = pendingTrigger.taxYear;
      // Sent once: a reload from here on says that HMRC may have it, and does not send it again.
      sessionStorage.removeItem("pendingUkPropertyBsasTriggerRequest");
      await runTriggerAndRetrieve(
        pendingTrigger.triggerDetails,
        pendingTrigger.testScenario,
        pendingTrigger.runFraudPreventionHeaderValidation,
        hmrcGrantId,
      );
    } else if (pendingAdjust) {
      showLoading();
      // Sent once: a reload from here on says that HMRC may have it, and does not send it again.
      sessionStorage.removeItem("pendingUkPropertyBsasAdjustRequest");
      const result = await writeWithStages(adjustmentFilingWords(), () =>
        submitAdjustment(
          pendingAdjust.adjustDetails,
          pendingAdjust.testScenario,
          pendingAdjust.runFraudPreventionHeaderValidation,
          hmrcGrantId,
        ),
      );
      document.getElementById("summaryContainer").style.display = "none";
      await displayResult(result, pendingAdjust.adjustDetails);
      hideStatus();
    } else {
      return;
    }
    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("oauth_state");
  } catch (error) {
    const refusedForNoPass = window.EntitlementStatus?.isBundleRefusal(error);
    if (refusedForNoPass) window.EntitlementStatus.showPassNeeded("hmrc");
    else if (error.shownInPanel) hideStatus();
    else showStatus(window.hmrcOutcomeText(error, siteText("itsa.failed", "Failed: {reason}", { reason: error.message })), "error");
    sessionStorage.removeItem("pendingUkPropertyBsasTriggerRequest");
    sessionStorage.removeItem("pendingUkPropertyBsasAdjustRequest");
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
}

async function fileAdjustment(zeroAdjustments) {
  if (!zeroAdjustments) {
    if (window.formErrors.reportMoneyProblems()) return;
    const problems = window.ukPropertyRecords.problems();
    window.formErrors.showFormErrors(problems);
    if (problems.length > 0) return;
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
    ADJUSTMENT_FIELDS.forEach(({ id, name }) => {
      const amount = window.parseMoneyInput(document.getElementById(id).value);
      if (amount === null) return;
      const [group, key] = name.split(".");
      adjustDetails[group] = { ...adjustDetails[group], [key]: amount };
    });
  }

  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }

  await ensureAuthorizedThen(
    "pendingUkPropertyBsasAdjustRequest",
    { adjustDetails, testScenario, runFraudPreventionHeaderValidation },
    async (hmrcGrantId) => {
      try {
        showLoading();
        hideStatus();
        const result = await writeWithStages(adjustmentFilingWords(), () =>
          submitAdjustment(adjustDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId),
        );
        document.getElementById("summaryContainer").style.display = "none";
        await displayResult(result, adjustDetails);
        hideStatus();
      } catch (error) {
        if (window.EntitlementStatus?.isBundleRefusal(error)) window.EntitlementStatus.showPassNeeded("hmrc");
        else if (error.shownInPanel) hideStatus();
        else
          showStatus(
            window.hmrcOutcomeText(
              error,
              siteText("itsa.adjustment-failed", "Failed to submit the adjustment: {reason}", { reason: error.message }),
            ),
            "error",
          );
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
  window.booksImport.forgetBook();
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
  kind: "uk-property-adjustments",
  period: () => ({ ...triggeredPeriod, taxYear: triggeredTaxYear }),
  holdsOneTotal: () => (summaryFigures.expenses?.consolidatedExpenses ?? null) !== null,
  onRefused: window.ukPropertyRecords.emptyAfterRefusal,
  fill: (figures) => {
    ADJUSTMENT_FIELDS.forEach(({ id, name }) => (document.getElementById(id).value = figures[name] ?? ""));
    showSums();
  },
});
