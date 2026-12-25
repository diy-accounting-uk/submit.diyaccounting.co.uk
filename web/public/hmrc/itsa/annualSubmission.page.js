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

let loadedNino = "";
let loadedBusinessId = "";
let loadedTaxYear = "";

const JOURNEY_LINKS = [
  { href: "dashboard.html", text: siteText("itsa.link-back", "Back to Income Tax") },
  { href: "obligations.html", text: siteText("itsa.link-obligations", "See your obligations") },
];

// The result states what HMRC accepted (the tax year, the business, HMRC's reference and the stored receipt)
// above the copy of the figures sent.
async function showSavedRecord(kind, annualDetails, saved, savedFrom) {
  const { renderItsaFilingResult } = await import("../../lib/itsa-filing-result.js");
  renderItsaFilingResult(document.getElementById("annualSubmissionResults"), {
    heading: siteText("itsa.result-annual-saved", "Annual submission saved"),
    filed: siteText("itsa.result-filed-se-annual", "Self-employment annual submission"),
    filing: annualDetails,
    result: saved,
    partOfTaxReturn: true,
  });
  const { annualCopyHtml, mountCopy } = await import("../../lib/itsa-submission-record.js");
  mountCopy(
    document.getElementById("annualSubmissionCopy"),
    annualCopyHtml({
      kind,
      nino: annualDetails.nino,
      businessId: annualDetails.businessId,
      taxYear: annualDetails.taxYear,
      savedAt: new Date().toISOString(),
      correlationId: saved?.correlationId,
      sent: { adjustments: annualDetails.adjustments, allowances: annualDetails.allowances, nonFinancials: annualDetails.nonFinancials },
      links: JOURNEY_LINKS,
    }),
  );
  document.getElementById("annualEditForm").style.display = "none";
  document.getElementById("annualSubmissionResults").style.display = "block";
  const { showFiledRecords } = await import("../../lib/records-statement.js");
  await showFiledRecords(document.getElementById("annualSubmissionResults"), savedFrom);
}

const structuredBuildingAllowance = window.structuredBuildingAllowanceRows.create(
  document.getElementById("structuredBuildingAllowanceRows"),
  {
    idPrefix: "sba",
    title: siteText("itsa.field-structures-and-buildings-allowance", "Structures and Buildings Allowance"),
    intro: siteText("itsa-annual.sba-intro", "One claim for each building. Cannot be used with the trading income allowance."),
  },
);
const enhancedStructuredBuildingAllowance = window.structuredBuildingAllowanceRows.create(
  document.getElementById("enhancedStructuredBuildingAllowanceRows"),
  {
    idPrefix: "esba",
    title: siteText("itsa.field-freeport-structures-and-buildings-allowance", "Freeport Structures and Buildings Allowance"),
    intro: siteText(
      "itsa-annual.esba-intro",
      "One claim for each building in a freeport or investment zone. Cannot be used with the trading income allowance.",
    ),
  },
);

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

  document.querySelectorAll('input[name="allowanceType"]').forEach((radio) => {
    radio.addEventListener("change", updateAllowanceFieldsEnabled);
  });
  updateAllowanceFieldsEnabled();
}

// The trading and itemised allowance forms are mutually exclusive - only one set of
// fields is enabled at a time, so a customer can never fill in both and have HMRC
// reject the submission with RULE_BOTH_ALLOWANCES_SUPPLIED.
function updateAllowanceFieldsEnabled() {
  const allowanceType = document.querySelector('input[name="allowanceType"]:checked')?.value || "";
  const tradingFields = document.querySelectorAll("#tradingAllowanceFields input");
  const itemisedFields = document.querySelectorAll("#itemisedAllowanceFields input");
  tradingFields.forEach((field) => (field.disabled = allowanceType !== "trading"));
  itemisedFields.forEach((field) => (field.disabled = allowanceType !== "itemised"));
  structuredBuildingAllowance.setDisabled(allowanceType !== "itemised");
  enhancedStructuredBuildingAllowance.setDisabled(allowanceType !== "itemised");
}

function numberOrUndefined(value) {
  if (value === "" || value === null || value === undefined) return undefined;
  const num = window.parseMoneyInput(value);
  return num === 0 ? undefined : num;
}

function readAdjustments() {
  return {
    includedNonTaxableProfits: numberOrUndefined(document.getElementById("includedNonTaxableProfits").value),
    basisAdjustment: numberOrUndefined(document.getElementById("basisAdjustment").value),
    accountingAdjustment: numberOrUndefined(document.getElementById("accountingAdjustment").value),
    outstandingBusinessIncome: numberOrUndefined(document.getElementById("outstandingBusinessIncome").value),
    balancingChargeBpra: numberOrUndefined(document.getElementById("balancingChargeBpra").value),
    balancingChargeOther: numberOrUndefined(document.getElementById("balancingChargeOther").value),
    goodsAndServicesOwnUse: numberOrUndefined(document.getElementById("goodsAndServicesOwnUse").value),
    transitionProfitAmount: numberOrUndefined(document.getElementById("transitionProfitAmount").value),
    transitionProfitAccelerationAmount: numberOrUndefined(document.getElementById("transitionProfitAccelerationAmount").value),
  };
}

function readAllowances() {
  const allowanceType = document.querySelector('input[name="allowanceType"]:checked')?.value || "";
  if (allowanceType === "trading") {
    return { tradingIncomeAllowance: numberOrUndefined(document.getElementById("tradingIncomeAllowance").value) };
  }
  if (allowanceType === "itemised") {
    const sba = structuredBuildingAllowance.read();
    const enhancedSba = enhancedStructuredBuildingAllowance.read();
    return {
      ...(sba.length > 0 && { structuredBuildingAllowance: sba }),
      ...(enhancedSba.length > 0 && { enhancedStructuredBuildingAllowance: enhancedSba }),
      annualInvestmentAllowance: numberOrUndefined(document.getElementById("annualInvestmentAllowance").value),
      capitalAllowanceMainPool: numberOrUndefined(document.getElementById("capitalAllowanceMainPool").value),
      capitalAllowanceSpecialRatePool: numberOrUndefined(document.getElementById("capitalAllowanceSpecialRatePool").value),
      businessPremisesRenovationAllowance: numberOrUndefined(document.getElementById("businessPremisesRenovationAllowance").value),
      enhancedCapitalAllowance: numberOrUndefined(document.getElementById("enhancedCapitalAllowance").value),
      allowanceOnSales: numberOrUndefined(document.getElementById("allowanceOnSales").value),
      capitalAllowanceSingleAssetPool: numberOrUndefined(document.getElementById("capitalAllowanceSingleAssetPool").value),
      zeroEmissionsCarAllowance: numberOrUndefined(document.getElementById("zeroEmissionsCarAllowance").value),
    };
  }
  return {};
}

function readNonFinancials() {
  const class4NicsExemptionReason = document.getElementById("class4NicsExemptionReason").value;
  return class4NicsExemptionReason ? { class4NicsExemptionReason } : {};
}

function definedFigures(group) {
  return Object.fromEntries(Object.entries(group).filter(([, value]) => value !== undefined));
}

// The figures that come from the person's records. HMRC's guidance lets a person type the others, which are claims.
const RECORDS_FIGURES = Array.from(document.querySelectorAll("#annualEditForm input[readonly]"), ({ id }) => id);

function claimsOf(group) {
  return Object.fromEntries(Object.entries(definedFigures(group)).filter(([id]) => !RECORDS_FIGURES.includes(id)));
}

// The figures of the records take the place of every earlier one, also where the records have none, because the person
// cannot type over it. The claims on the form stay. The trading allowance and the itemised allowances exclude each other,
// so the records' allowance of one kind replaces the form's allowances of the other.
function figuresWithImport(imported) {
  const { tradingIncomeAllowance, ...itemisedClaims } = claimsOf(readAllowances());
  let allowances = tradingIncomeAllowance === undefined ? itemisedClaims : { tradingIncomeAllowance };
  if ("tradingIncomeAllowance" in imported.allowances) allowances = imported.allowances;
  else if (Object.keys(imported.allowances).length > 0) allowances = { ...itemisedClaims, ...imported.allowances };
  return {
    adjustments: { ...claimsOf(readAdjustments()), ...imported.adjustments },
    allowances,
    nonFinancials: readNonFinancials(),
  };
}

const statement = import("../../lib/records-statement.js").then(({ recordsStatement }) =>
  recordsStatement(document.getElementById("annualEditForm"), { dateText: (isoDate) => window.longDate.dayText(isoDate) }),
);
let fillSource = null;

function showFill(source) {
  fillSource = source;
  workbookPicture.then((picture) => picture?.figuresFilled(source));
  statement.then(({ showFilled }) => showFilled(source));
}
// The card's drop zone is there once this script has mounted the card. The form works with no picture.
const workbookPicture = import("../../lib/itsa-workbook-picture.js")
  .then(({ mountItsaWorkbookPicture }) => mountItsaWorkbookPicture(document.getElementById("booksImportDrop"), { wholeYear: true }))
  .catch((error) => {
    console.error("The workbook picture did not load", error);
    return null;
  });

// Whether HMRC holds no annual submission for the year that the form is open for.
let nothingHeld = false;

function showNoFill() {
  fillSource = null;
  workbookPicture.then((picture) => picture?.figuresGone());
  statement.then(({ showEmpty }) =>
    showEmpty(
      nothingHeld
        ? siteText(
            "itsa.records-annual-first",
            "HMRC holds no annual submission yet for this tax year. Your records fill the business figures when you load them.",
          )
        : siteText(
            "itsa.records-annual-pending",
            "The figures below are the ones HMRC has for the year. Your records replace the business figures when you load them.",
          ),
    ),
  );
}

function populateEditForm(annualSubmission) {
  // A figure the last load filled in must not stay behind when this load has none, or the
  // customer would save another business's figure.
  document.querySelectorAll("#annualEditForm input:not([type=radio]):not([type=checkbox]), #annualEditForm select").forEach((field) => {
    field.value = "";
  });
  const adjustments = annualSubmission?.adjustments || {};
  const allowances = annualSubmission?.allowances || {};
  const nonFinancials = annualSubmission?.nonFinancials || {};

  Object.keys(adjustments).forEach((key) => {
    const field = document.getElementById(key);
    if (field) field.value = adjustments[key];
  });

  if (allowances.tradingIncomeAllowance !== undefined) {
    document.getElementById("allowanceTypeTrading").checked = true;
    document.getElementById("tradingIncomeAllowance").value = allowances.tradingIncomeAllowance;
  } else if (Object.keys(allowances).length > 0) {
    document.getElementById("allowanceTypeItemised").checked = true;
    Object.keys(allowances).forEach((key) => {
      const field = document.getElementById(key);
      if (field) field.value = allowances[key];
    });
    structuredBuildingAllowance.set(allowances.structuredBuildingAllowance);
    enhancedStructuredBuildingAllowance.set(allowances.enhancedStructuredBuildingAllowance);
  } else {
    structuredBuildingAllowance.set([]);
    enhancedStructuredBuildingAllowance.set([]);
    document.getElementById("allowanceTypeNone").checked = true;
  }
  updateAllowanceFieldsEnabled();

  document.getElementById("class4NicsExemptionReason").value = nonFinancials.class4NicsExemptionReason || "";
}

async function loadAnnualSubmission(nino, businessId, taxYear, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  const [govClientHeaders, { heldAnnual }] = await Promise.all([getGovClientHeaders(), import("../../lib/itsa-held-annual.js")]);
  return heldAnnual(() =>
    getSelfEmploymentAnnual(nino, businessId, taxYear, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation, testScenario),
  );
}

// What the page says while it sends the annual submission, and what a failure leaves behind.
function annualWords() {
  return {
    sending: siteText("itsa.narrate-sending-annual", "Sending the annual submission to HMRC..."),
    notSent: siteText("itsa.failure-not-sent-annual", "HMRC has not got the annual submission."),
    answers: siteText("itsa.failure-answers-form", "Your figures are still in the form."),
  };
}

// The scenario on the load form is one of the retrieve, and HMRC refuses it on a save.
async function saveAnnualSubmission(annualDetails, runFraudPreventionHeaderValidation, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  return window.fileWithHmrc(annualWords(), () =>
    putSelfEmploymentAnnual(annualDetails, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation),
  );
}

// A person who comes back from HMRC's sign-in finds the form as it was.
async function putFormBack({ annualDetails, fillSource: savedFrom, form, nothingHeld: heldNothing = false }) {
  if (!form) return;
  nothingHeld = heldNothing;
  const { putFormValues } = await import("../../lib/self-employment-check.js");
  loadedNino = annualDetails.nino;
  loadedBusinessId = annualDetails.businessId;
  loadedTaxYear = annualDetails.taxYear;
  // The rows of the building claims stand before their values go in.
  populateEditForm(annualDetails);
  putFormValues(form);
  updateAllowanceFieldsEnabled();
  if (savedFrom) showFill(savedFrom);
  else showNoFill();
  document.getElementById("loadCriteriaForm").style.display = "none";
  document.getElementById("annualEditForm").style.display = "block";
}

async function putFormBackWithoutGrant() {
  const pendingSave = JSON.parse(sessionStorage.getItem("pendingAnnualSaveRequest") || "null");
  if (!pendingSave) return;
  sessionStorage.removeItem("pendingAnnualSaveRequest");
  await putFormBack(pendingSave);
}

async function continueAfterOAuth() {
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    const pendingLoad = JSON.parse(sessionStorage.getItem("pendingAnnualLoadRequest") || "null");
    const pendingSave = JSON.parse(sessionStorage.getItem("pendingAnnualSaveRequest") || "null");

    if (pendingSave && !pendingLoad) await putFormBack(pendingSave);
    if ((pendingLoad || pendingSave) && (await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem("pendingAnnualLoadRequest");
      sessionStorage.removeItem("pendingAnnualSaveRequest");
      window.EntitlementStatus.showPassNeeded("hmrc");
      return;
    }

    if (pendingLoad) {
      showLoading();
      showStatus(siteText("itsa.annual-loading", "Loading annual submission..."), "info");
      const held = await loadAnnualSubmission(
        pendingLoad.nino,
        pendingLoad.businessId,
        pendingLoad.taxYear,
        pendingLoad.testScenario,
        pendingLoad.runFraudPreventionHeaderValidation,
        hmrcGrantId,
      );
      loadedNino = pendingLoad.nino;
      loadedBusinessId = pendingLoad.businessId;
      loadedTaxYear = pendingLoad.taxYear;
      populateEditForm(held.submission);
      nothingHeld = held.nothingHeld;
      showNoFill();
      document.getElementById("loadCriteriaForm").style.display = "none";
      document.getElementById("annualEditForm").style.display = "block";
      window.booksImport.applyPendingHandoff();
      hideStatus();
      sessionStorage.removeItem("pendingAnnualLoadRequest");
    } else if (pendingSave) {
      showLoading();
      const saved = await saveAnnualSubmission(pendingSave.annualDetails, pendingSave.runFraudPreventionHeaderValidation, hmrcGrantId);
      await showSavedRecord("self-employment", pendingSave.annualDetails, saved, pendingSave.fillSource);
      hideStatus();
      sessionStorage.removeItem("pendingAnnualSaveRequest");
    } else {
      return;
    }
    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("oauth_state");
  } catch (error) {
    const refusedForNoPass = window.EntitlementStatus?.isBundleRefusal(error);
    if (refusedForNoPass) window.EntitlementStatus.showPassNeeded("hmrc");
    else showStatus(window.hmrcOutcomeText(error, siteText("itsa.failed", "Failed: {reason}", { reason: error.message })), "error");
    sessionStorage.removeItem("pendingAnnualLoadRequest");
    sessionStorage.removeItem("pendingAnnualSaveRequest");
    if (!refusedForNoPass) {
      window.hmrcScopeCheck.clearHmrcToken();
      sessionStorage.removeItem("hmrcTokenScope");
    }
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

async function ensureAuthorizedThen(pendingKey, pendingValue, run) {
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return "not-filed";
  }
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

async function handleLoadFormSubmission(event) {
  event.preventDefault();
  const nino = document.getElementById("nino").value.replace(/\s+/g, "").toUpperCase();
  const businessId = document.getElementById("businessId").value.trim();
  const taxYear = document.getElementById("taxYear").value.trim();
  const testScenario = document.getElementById("testScenario")?.value;
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;

  if (!window.formErrors.requireFields(["nino", "businessId", "taxYear"])) return;

  await ensureAuthorizedThen(
    "pendingAnnualLoadRequest",
    { nino, businessId, taxYear, testScenario, runFraudPreventionHeaderValidation },
    async (hmrcGrantId) => {
      try {
        showLoading();
        hideStatus();
        showStatus(siteText("itsa.annual-loading", "Loading annual submission..."), "info");
        const held = await loadAnnualSubmission(nino, businessId, taxYear, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId);
        loadedNino = nino;
        loadedBusinessId = businessId;
        loadedTaxYear = taxYear;
        populateEditForm(held.submission);
        nothingHeld = held.nothingHeld;
        showNoFill();
        document.getElementById("loadCriteriaForm").style.display = "none";
        document.getElementById("annualEditForm").style.display = "block";
        window.booksImport.applyPendingHandoff();
        hideStatus();
      } catch (error) {
        if (window.EntitlementStatus?.isBundleRefusal(error)) window.EntitlementStatus.showPassNeeded("hmrc");
        else
          showStatus(
            siteText("itsa.annual-load-failed", "Failed to load the annual submission: {reason}", { reason: error.message }),
            "error",
          );
      } finally {
        hideLoading();
      }
    },
  );
}

async function handleSaveClick() {
  if (window.formErrors.reportMoneyProblems()) return;
  const claimErrors = [...structuredBuildingAllowance.validate(), ...enhancedStructuredBuildingAllowance.validate()];
  if (claimErrors.length > 0 && document.querySelector('input[name="allowanceType"]:checked')?.value === "itemised") {
    window.formErrors.showFormErrors(claimErrors);
    return;
  }
  const annualDetails = {
    nino: loadedNino,
    businessId: loadedBusinessId,
    taxYear: loadedTaxYear,
    adjustments: readAdjustments(),
    allowances: readAllowances(),
    nonFinancials: readNonFinancials(),
  };
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;

  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  const { annualSections, openSelfEmploymentCheck } = await import("../../lib/self-employment-check.js");
  openSelfEmploymentCheck(
    {
      kind: "annual",
      form: document.getElementById("annualEditForm"),
      filed: siteText("itsa.result-filed-se-annual", "Self-employment annual submission"),
      filing: { nino: loadedNino, businessId: loadedBusinessId, taxYear: loadedTaxYear },
      sections: annualSections(annualDetails, fillSource),
      onFile: () => sendCheckedAnnual(annualDetails, runFraudPreventionHeaderValidation),
    },
    "saveBtn",
    fillSource,
  );
}

// Sends what the person checked, or goes to HMRC's sign-in with it and with the form as it stands.
async function sendCheckedAnnual(annualDetails, runFraudPreventionHeaderValidation) {
  const { formValues } = await import("../../lib/self-employment-check.js");
  const form = formValues(document.getElementById("annualEditForm"));
  return ensureAuthorizedThen(
    "pendingAnnualSaveRequest",
    { annualDetails, runFraudPreventionHeaderValidation, fillSource, form, nothingHeld },
    async (hmrcGrantId) => {
      try {
        showLoading();
        hideStatus();
        const saved = await saveAnnualSubmission(annualDetails, runFraudPreventionHeaderValidation, hmrcGrantId);
        await showSavedRecord("self-employment", annualDetails, saved, fillSource);
        hideStatus();
        return "filed";
      } catch (error) {
        if (window.EntitlementStatus?.isBundleRefusal(error)) window.EntitlementStatus.showPassNeeded("hmrc");
        else
          showStatus(
            window.hmrcOutcomeText(
              error,
              siteText("itsa.annual-save-failed", "Failed to save the annual submission: {reason}", { reason: error.message }),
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

document.getElementById("itsaAnnualLoadForm").addEventListener("submit", handleLoadFormSubmission);
document.getElementById("saveBtn").addEventListener("click", window.guardOnce(handleSaveClick, "saveBtn"));

document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  document.getElementById("annualSubmissionResults").style.display = "none";
  document.getElementById("loadCriteriaForm").style.display = "block";
  document.getElementById("annualEditForm").style.display = "none";
  document.getElementById("itsaAnnualLoadForm").reset();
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
  kind: "itsa-annual",
  taxYear: () => loadedTaxYear,
  holdsRecordsFigures: () => RECORDS_FIGURES.some((id) => numberOrUndefined(document.getElementById(id).value) !== undefined),
  onRecordsFill: showFill,
  // Brings the line that says why onto the screen: it stands under the picture.
  onNothingFilled: () => workbookPicture,
  fill: (figures) => {
    const unmapped = [];
    let imported = 0;
    Object.entries({ allowances: figures.allowances, adjustments: figures.adjustments }).forEach(([group, values]) => {
      Object.keys(values).forEach((key) => {
        if (Array.isArray(values[key]) && document.getElementById(`${key}Rows`)) imported += values[key].length;
        else if (typeof values[key] === "number" && document.getElementById(key)) imported += 1;
        else unmapped.push(`${group}.${key}`);
      });
    });
    populateEditForm(figuresWithImport(figures));
    return { imported, unmapped };
  },
});
