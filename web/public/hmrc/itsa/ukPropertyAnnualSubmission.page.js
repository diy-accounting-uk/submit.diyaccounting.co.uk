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
async function showSavedRecord(kind, annualDetails, saved) {
  const { renderItsaFilingResult } = await import("../../lib/itsa-filing-result.js");
  renderItsaFilingResult(document.getElementById("annualSubmissionResults"), {
    heading: siteText("itsa.result-annual-saved", "Annual submission saved"),
    filed: siteText("itsa.result-filed-uk-property-annual", "UK property annual submission"),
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
}

const structuredBuildingAllowance = window.structuredBuildingAllowanceRows.create(
  document.getElementById("structuredBuildingAllowanceRows"),
  {
    idPrefix: "sba",
    title: siteText("itsa.field-structures-and-buildings-allowance", "Structures and Buildings Allowance"),
    intro: siteText("itsa-uk-annual.sba-intro", "One claim for each building. Cannot be used with the property income allowance."),
  },
);
const enhancedStructuredBuildingAllowance = window.structuredBuildingAllowanceRows.create(
  document.getElementById("enhancedStructuredBuildingAllowanceRows"),
  {
    idPrefix: "esba",
    title: siteText("itsa.field-freeport-structures-and-buildings-allowance", "Freeport Structures and Buildings Allowance"),
    intro: siteText(
      "itsa-uk-annual.esba-intro",
      "One claim for each building in a freeport or investment zone. Cannot be used with the property income allowance.",
    ),
  },
);

// The figures of the annual submission that fill from records. The property income allowance, the
// building claims and the two facts about the landlord are typed.
const RECORDS_ADJUSTMENT_IDS = ["balancingCharge", "privateUseAdjustment", "businessPremisesRenovationAllowanceBalancingCharges"];
const RECORDS_ALLOWANCE_IDS = [
  "annualInvestmentAllowance",
  "businessPremisesRenovationAllowance",
  "otherCapitalAllowance",
  "costOfReplacingDomesticItems",
  "zeroEmissionsCarAllowance",
];
window.ukPropertyRecords.mount({
  figureIds: [...RECORDS_ADJUSTMENT_IDS, ...RECORDS_ALLOWANCE_IDS],
  statement: document.getElementById("recordsStatement"),
  identity: () => ({ nino: loadedNino, businessId: loadedBusinessId }),
  period: () => ({
    taxYear: loadedTaxYear,
    periodStart: `${loadedTaxYear.slice(0, 4)}-04-06`,
    periodEnd: `${Number(loadedTaxYear.slice(0, 4)) + 1}-04-05`,
  }),
  isShown: (id) => !RECORDS_ALLOWANCE_IDS.includes(id) || document.getElementById("allowanceTypeItemised").checked,
});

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

// The property income and itemised allowance forms are mutually exclusive - only one set
// of fields is enabled at a time, so a customer can never fill in both and have HMRC
// reject the submission with RULE_BOTH_ALLOWANCES_SUPPLIED.
function updateAllowanceFieldsEnabled() {
  const allowanceType = document.querySelector('input[name="allowanceType"]:checked')?.value || "";
  const propertyIncomeFields = document.querySelectorAll("#propertyIncomeAllowanceFields input");
  const itemisedFields = document.querySelectorAll("#itemisedAllowanceFields input");
  // Only the claim that the person chose shows: a box that takes no typing beside one that does reads as live.
  document.getElementById("propertyIncomeAllowanceFields").hidden = allowanceType !== "propertyIncome";
  document.getElementById("itemisedAllowanceFields").hidden = allowanceType !== "itemised";
  propertyIncomeFields.forEach((field) => (field.disabled = allowanceType !== "propertyIncome"));
  itemisedFields.forEach((field) => (field.disabled = allowanceType !== "itemised"));
  structuredBuildingAllowance.setDisabled(allowanceType !== "itemised");
  enhancedStructuredBuildingAllowance.setDisabled(allowanceType !== "itemised");
  window.ukPropertyRecords.redraw();
}

function numberOrUndefined(value) {
  if (value === "" || value === null || value === undefined) return undefined;
  const num = window.parseMoneyInput(value);
  return num === 0 ? undefined : num;
}

// HMRC refuses a private use adjustment beside the property income allowance, and the records' figure takes no
// typing, so a claim for that allowance leaves the adjustment out.
function readAdjustments() {
  const claimsIncomeAllowance = document.getElementById("allowanceTypePropertyIncome").checked;
  return {
    balancingCharge: numberOrUndefined(document.getElementById("balancingCharge").value),
    privateUseAdjustment: claimsIncomeAllowance ? undefined : numberOrUndefined(document.getElementById("privateUseAdjustment").value),
    businessPremisesRenovationAllowanceBalancingCharges: numberOrUndefined(
      document.getElementById("businessPremisesRenovationAllowanceBalancingCharges").value,
    ),
    nonResidentLandlord: document.getElementById("nonResidentLandlord").checked,
    rentARoom: { jointlyLet: document.getElementById("rentARoomJointlyLet").checked },
  };
}

function readAllowances() {
  const allowanceType = document.querySelector('input[name="allowanceType"]:checked')?.value || "";
  if (allowanceType === "propertyIncome") {
    return { propertyIncomeAllowance: numberOrUndefined(document.getElementById("propertyIncomeAllowance").value) };
  }
  if (allowanceType === "itemised") {
    const sba = structuredBuildingAllowance.read();
    const enhancedSba = enhancedStructuredBuildingAllowance.read();
    return {
      ...(sba.length > 0 && { structuredBuildingAllowance: sba }),
      ...(enhancedSba.length > 0 && { enhancedStructuredBuildingAllowance: enhancedSba }),
      annualInvestmentAllowance: numberOrUndefined(document.getElementById("annualInvestmentAllowance").value),
      businessPremisesRenovationAllowance: numberOrUndefined(document.getElementById("businessPremisesRenovationAllowance").value),
      otherCapitalAllowance: numberOrUndefined(document.getElementById("otherCapitalAllowance").value),
      costOfReplacingDomesticItems: numberOrUndefined(document.getElementById("costOfReplacingDomesticItems").value),
      zeroEmissionsCarAllowance: numberOrUndefined(document.getElementById("zeroEmissionsCarAllowance").value),
    };
  }
  return {};
}

function populateEditForm(annualSubmission) {
  // A figure the last load filled in must not stay behind when this load has none, or the
  // customer would save another business's figure.
  document.querySelectorAll("#annualEditForm input:not([type=radio]):not([type=checkbox]), #annualEditForm select").forEach((field) => {
    field.value = "";
  });
  const ukProperty = annualSubmission?.ukProperty || {};
  const adjustments = ukProperty.adjustments || {};
  const allowances = ukProperty.allowances || {};

  RECORDS_ADJUSTMENT_IDS.forEach((key) => {
    const field = document.getElementById(key);
    if (field && adjustments[key] !== undefined) field.value = adjustments[key];
  });
  document.getElementById("nonResidentLandlord").checked = adjustments.nonResidentLandlord === true;
  document.getElementById("rentARoomJointlyLet").checked = adjustments.rentARoom?.jointlyLet === true;

  if (allowances.propertyIncomeAllowance !== undefined) {
    document.getElementById("allowanceTypePropertyIncome").checked = true;
    document.getElementById("propertyIncomeAllowance").value = allowances.propertyIncomeAllowance;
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
  const hmrcHoldsFigures = [...RECORDS_ADJUSTMENT_IDS, ...RECORDS_ALLOWANCE_IDS].some((id) => document.getElementById(id).value !== "");
  window.ukPropertyRecords.showFill(hmrcHoldsFigures ? { route: window.ukPropertyRecords.HMRC_ROUTE } : null);
}

async function loadAnnualSubmission(nino, businessId, taxYear, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  const [govClientHeaders, { heldAnnual }] = await Promise.all([getGovClientHeaders(), import("../../lib/itsa-held-annual.js")]);
  return heldAnnual(() =>
    getUkPropertyAnnual(nino, businessId, taxYear, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation, testScenario),
  );
}

async function saveAnnualSubmission(annualDetails, runFraudPreventionHeaderValidation, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  // The scenario above exists for the retrieve, whose sandbox default is not-found. Create
  // and amend does not accept those values and answers "The supplied Gov-Test-Scenario is
  // not valid", so a save that forwarded it could never succeed.
  return await putUkPropertyAnnual(annualDetails, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation);
}

async function showWhatHmrcHolds({ nothingHeld }) {
  const { nothingHeldText } = await import("../../lib/itsa-held-annual.js");
  document.getElementById("loadNote").textContent = nothingHeld ? nothingHeldText() : "";
}

// The stage the save shows while it sends, and the failure panel's first two lines.
function annualFilingWords() {
  return {
    sending: siteText("itsa.uk-narrate-sending-annual", "Sending the UK property annual submission to HMRC..."),
    notSent: siteText("itsa.uk-failure-not-sent-annual", "HMRC has not got the UK property annual submission."),
    answers: siteText("itsa.uk-failure-answers-form", "Your figures are still in the form."),
  };
}

// Saves through the HMRC write helper, marking a failure the helper's panel already shows.
async function saveWithStages(annualDetails, runFraudPreventionHeaderValidation, hmrcGrantId) {
  try {
    return await window.fileWithHmrc(annualFilingWords(), () =>
      saveAnnualSubmission(annualDetails, runFraudPreventionHeaderValidation, hmrcGrantId),
    );
  } catch (error) {
    error.shownInPanel = true;
    throw error;
  }
}

async function continueAfterOAuth() {
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    const pendingLoad = JSON.parse(sessionStorage.getItem("pendingUkPropertyAnnualLoadRequest") || "null");
    const pendingSave = JSON.parse(sessionStorage.getItem("pendingUkPropertyAnnualSaveRequest") || "null");

    if ((pendingLoad || pendingSave) && (await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem("pendingUkPropertyAnnualLoadRequest");
      sessionStorage.removeItem("pendingUkPropertyAnnualSaveRequest");
      if (pendingSave) putFormBack(pendingSave);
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
      await showWhatHmrcHolds(held);
      document.getElementById("loadCriteriaForm").style.display = "none";
      document.getElementById("annualEditForm").style.display = "block";
      hideStatus();
      sessionStorage.removeItem("pendingUkPropertyAnnualLoadRequest");
    } else if (pendingSave) {
      putFormBack(pendingSave);
      showLoading();
      const saved = await saveWithStages(pendingSave.annualDetails, pendingSave.runFraudPreventionHeaderValidation, hmrcGrantId);
      await showSavedRecord("uk-property", pendingSave.annualDetails, saved);
      hideStatus();
      sessionStorage.removeItem("pendingUkPropertyAnnualSaveRequest");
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
    sessionStorage.removeItem("pendingUkPropertyAnnualLoadRequest");
    sessionStorage.removeItem("pendingUkPropertyAnnualSaveRequest");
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

// The edit form as it was when the person went to HMRC's sign-in: the claims' rows, then every field.
function putFormBack({ annualDetails, form }) {
  if (!form) return;
  ({ nino: loadedNino, businessId: loadedBusinessId, taxYear: loadedTaxYear } = annualDetails);
  structuredBuildingAllowance.set(annualDetails.allowances.structuredBuildingAllowance);
  enhancedStructuredBuildingAllowance.set(annualDetails.allowances.enhancedStructuredBuildingAllowance);
  window.ukPropertyRecords.restore(form);
  updateAllowanceFieldsEnabled();
  document.getElementById("loadCriteriaForm").style.display = "none";
  document.getElementById("annualEditForm").style.display = "block";
}

function handleOAuthCallback() {
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  if (hmrcGrantId) {
    continueAfterOAuth();
    return;
  }
  const pendingSave = JSON.parse(sessionStorage.getItem("pendingUkPropertyAnnualSaveRequest") || "null");
  if (!pendingSave) return;
  sessionStorage.removeItem("pendingUkPropertyAnnualSaveRequest");
  putFormBack(pendingSave);
}

async function ensureAuthorizedThen(pendingKey, pendingValue, run) {
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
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
    "pendingUkPropertyAnnualLoadRequest",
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
        await showWhatHmrcHolds(held);
        document.getElementById("loadCriteriaForm").style.display = "none";
        document.getElementById("annualEditForm").style.display = "block";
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

function checkSections({ adjustments, allowances }, { buildingClaims, figureOf, labelOf }) {
  const figuresIn = (ids, figures) => ids.filter((id) => figures[id] !== undefined).map((id) => figureOf({ id, amount: figures[id] }));
  const answer = (id, value) => ({
    label: labelOf(id),
    text: value ? siteText("widget.yes", "Yes") : siteText("widget.no", "No"),
    typed: "other",
    fieldId: id,
  });
  return [
    {
      title: siteText("itsa.uk-check-adjustments", "Adjustments"),
      figures: [
        ...figuresIn(RECORDS_ADJUSTMENT_IDS, adjustments),
        answer("nonResidentLandlord", adjustments.nonResidentLandlord),
        answer("rentARoomJointlyLet", adjustments.rentARoom.jointlyLet),
      ],
    },
    {
      title: siteText("itsa.uk-check-allowances", "Allowances"),
      figures: [
        ...figuresIn(["propertyIncomeAllowance", ...RECORDS_ALLOWANCE_IDS], allowances),
        ...buildingClaims(
          allowances.structuredBuildingAllowance,
          "structuredBuildingAllowanceRows",
          siteText("itsa.field-structures-and-buildings-allowance", "Structures and Buildings Allowance"),
        ),
        ...buildingClaims(
          allowances.enhancedStructuredBuildingAllowance,
          "enhancedStructuredBuildingAllowanceRows",
          siteText("itsa.field-freeport-structures-and-buildings-allowance", "Freeport Structures and Buildings Allowance"),
        ),
      ],
    },
  ];
}

async function handleSaveClick() {
  // The itemised allowances hold figures of the records, and a save takes the place of what HMRC holds.
  const isItemised = document.getElementById("allowanceTypeItemised").checked;
  const problems = isItemised ? window.ukPropertyRecords.problemsWithoutRecords() : window.ukPropertyRecords.problemsAfterRefusal();
  if (problems.length > 0) {
    window.formErrors.showFormErrors(problems);
    return;
  }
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
  };
  const testScenario = document.getElementById("testScenario")?.value;
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;

  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  const check = await import("../../lib/uk-property-check.js");
  check.openCheckPage(
    {
      kind: "annual",
      form: document.getElementById("annualEditForm"),
      filed: siteText("itsa.result-filed-uk-property-annual", "UK property annual submission"),
      filing: { nino: loadedNino, businessId: loadedBusinessId, taxYear: loadedTaxYear },
      sections: checkSections(annualDetails, check),
      onFile: () => sendAnnualSubmission(annualDetails, testScenario, runFraudPreventionHeaderValidation),
    },
    "saveBtn",
  );
}

// Sends what the person checked, or goes to HMRC's sign-in with it and with the form as it stands.
function sendAnnualSubmission(annualDetails, testScenario, runFraudPreventionHeaderValidation) {
  return ensureAuthorizedThen(
    "pendingUkPropertyAnnualSaveRequest",
    { annualDetails, testScenario, runFraudPreventionHeaderValidation, form: window.ukPropertyRecords.snapshot() },
    async (hmrcGrantId) => {
      try {
        showLoading();
        hideStatus();
        const saved = await saveWithStages(annualDetails, runFraudPreventionHeaderValidation, hmrcGrantId);
        await showSavedRecord("uk-property", annualDetails, saved);
        hideStatus();
        return "filed";
      } catch (error) {
        if (window.EntitlementStatus?.isBundleRefusal(error)) window.EntitlementStatus.showPassNeeded("hmrc");
        else if (error.shownInPanel) hideStatus();
        else {
          showStatus(
            window.hmrcOutcomeText(
              error,
              siteText("itsa.annual-save-failed", "Failed to save the annual submission: {reason}", { reason: error.message }),
            ),
            "error",
          );
        }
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
  window.booksImport.forgetBook();
  window.ukPropertyRecords.empty();
  hideStatus();
});

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  handleOAuthCallback();
});

function setBookFigure(id, value) {
  const field = document.getElementById(id);
  field.value = typeof value === "number" ? String(value) : "";
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

// Puts the records' figures in place of the ones the form holds, so a figure that the records no longer
// have goes. The property income allowance election and the two facts about the landlord stay as the
// person set them; while that allowance is claimed the book's allowances wait, out of sight, for the choice.
function fillFromBooks({ adjustments, allowances }) {
  RECORDS_ADJUSTMENT_IDS.forEach((id) => setBookFigure(id, adjustments[id]));
  RECORDS_ALLOWANCE_IDS.forEach((id) => setBookFigure(id, allowances[id]));
  const claimsIncomeAllowance = document.getElementById("allowanceTypePropertyIncome").checked;
  if (!claimsIncomeAllowance && Object.keys(allowances).length > 0) document.getElementById("allowanceTypeItemised").checked = true;
  updateAllowanceFieldsEnabled();
}

window.booksImport.mount(document.getElementById("booksImport"), {
  kind: "uk-property-annual",
  taxYear: () => loadedTaxYear,
  fill: fillFromBooks,
  keepsAllowancesBack: () => document.getElementById("allowanceTypePropertyIncome").checked,
  onRefused: window.ukPropertyRecords.emptyAfterRefusal,
});
