// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// page-chrome.js gives the text in the reader's language; without it (in a unit test) the English stands.
const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

window.CarriedIdentifiers.buildTaxYearSelect(document.getElementById("taxYear"));
window.CarriedIdentifiers.bind("nino", document.getElementById("nino"));
window.CarriedIdentifiers.bind("taxYear", document.getElementById("taxYear"));

let loadedNino = "";
let loadedTaxYear = "";

const JOURNEY_LINKS = [
  { href: "dashboard.html", text: siteText("itsa.link-back", "Back to Income Tax") },
  { href: "obligations.html", text: siteText("itsa.link-obligations", "See your obligations") },
];

// The result states what HMRC accepted (the tax year, HMRC's reference and the stored receipt) above the copy
// of the adjustment sent.
async function showSavedRecord(adjustmentsDetails, saved) {
  const { renderItsaFilingResult } = await import("../../lib/itsa-filing-result.js");
  renderItsaFilingResult(document.getElementById("adjustmentsResults"), {
    heading: siteText("itsa.result-tax-liability-saved", "Tax liability adjustment saved"),
    filed: siteText("itsa.result-filed-carry-back", "Carry-back of losses to an earlier year"),
    filing: adjustmentsDetails,
    result: saved,
  });
  const { adjustmentsCopyHtml, mountCopy } = await import("../../lib/itsa-submission-record.js");
  mountCopy(
    document.getElementById("adjustmentsCopy"),
    adjustmentsCopyHtml({
      nino: adjustmentsDetails.nino,
      taxYear: adjustmentsDetails.taxYear,
      savedAt: new Date().toISOString(),
      correlationId: saved?.correlationId,
      carryBackLossesDecrease: adjustmentsDetails.carryBackLossesDecrease,
      links: JOURNEY_LINKS,
    }),
  );
  document.getElementById("adjustmentsEditForm").style.display = "none";
  document.getElementById("adjustmentsResults").style.display = "block";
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

function readCarryBackLossesDecrease() {
  const incomeTax = window.parseMoneyInput(document.getElementById("incomeTax").value) ?? 0;
  const class4 = window.parseMoneyInput(document.getElementById("class4").value) ?? 0;
  const capitalGainsTax = window.parseMoneyInput(document.getElementById("capitalGainsTax").value) ?? 0;
  const carryBackLossesDecrease = {};
  if (incomeTax !== 0) carryBackLossesDecrease.incomeTax = incomeTax;
  if (class4 !== 0) carryBackLossesDecrease.class4 = class4;
  if (capitalGainsTax !== 0) carryBackLossesDecrease.capitalGainsTax = capitalGainsTax;
  return carryBackLossesDecrease;
}

function populateEditForm(taxLiabilityAdjustments) {
  const carryBackLossesDecrease = taxLiabilityAdjustments?.carryBackLossesDecrease || {};
  document.getElementById("incomeTax").value = carryBackLossesDecrease.incomeTax ?? 0;
  document.getElementById("class4").value = carryBackLossesDecrease.class4 ?? 0;
  document.getElementById("capitalGainsTax").value = carryBackLossesDecrease.capitalGainsTax ?? 0;
}

async function loadAdjustments(nino, taxYear, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  return await getTaxLiabilityAdjustments(nino, taxYear, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation, testScenario);
}

// answers says where the figures are if the save fails: still in the form, or to be entered again.
async function saveAdjustments(adjustmentsDetails, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId, answers) {
  const govClientHeaders = await getGovClientHeaders();
  return await window.fileWithHmrc(
    {
      sending: siteText("itsa-tla.narrate-sending", "Sending the tax liability adjustments to HMRC..."),
      notSent: siteText("itsa-tla.failure-not-sent", "HMRC has not got the tax liability adjustments."),
      answers,
    },
    () => putTaxLiabilityAdjustments(adjustmentsDetails, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation, testScenario),
  );
}

function answersInForm() {
  return siteText("itsa-tla.failure-answers-form", "Your figures are still in the form.");
}

function answersToEnterAgain() {
  return siteText("itsa-tla.failure-answers-again", "Your figures were not kept. Load the adjustments and enter them again.");
}

// Retrieves HMRC's own calculation for the year the claim decreases, so the customer has
// HMRC's figure in front of them while they enter the decrease. Nothing here is
// subtracted or computed - the page shows the figure and the customer enters their own.
async function showEarlierYearFigure() {
  const nino = loadedNino;
  const taxYear = loadedTaxYear;
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  const calculationTestScenario = document.getElementById("calculationTestScenario").value || null;
  const button = document.getElementById("showEarlierYearBtn");
  const figureEl = document.getElementById("earlierYearFigure");

  try {
    button.disabled = true;
    figureEl.textContent = siteText("itsa-tla.retrieving-figure", "Retrieving from HMRC...");
    const govClientHeaders = await getGovClientHeaders();
    const result = await window.fileWithHmrc(
      {
        sending: siteText("itsa-tla.narrate-asking-figure", "Asking HMRC for that year's calculation..."),
        notSent: siteText("itsa-tla.failure-figure-not-calculated", "HMRC has not calculated that year's figure."),
        answers: answersInForm(),
        noReceipt: siteText("itsa.no-receipt-request", "This request files nothing, so you can make it again."),
      },
      () =>
        triggerCalculation({ nino, taxYear, calculationType: "in-year" }, hmrcGrantId, govClientHeaders, false, calculationTestScenario),
    );
    const totalIncomeTaxAndNicsDue = result?.calculation?.taxCalculation?.totalIncomeTaxAndNicsDue;
    figureEl.textContent = HmrcFieldTable.formatMoney(totalIncomeTaxAndNicsDue);
  } catch (error) {
    figureEl.textContent = siteText("itsa-tla.figure-failed", "Could not retrieve HMRC's calculation for that year.");
    console.error(error);
  } finally {
    button.disabled = false;
  }
}

async function continueAfterOAuth() {
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    const pendingLoad = JSON.parse(sessionStorage.getItem("pendingAdjustmentsLoadRequest") || "null");
    const pendingSave = JSON.parse(sessionStorage.getItem("pendingAdjustmentsSaveRequest") || "null");

    if ((pendingLoad || pendingSave) && (await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem("pendingAdjustmentsLoadRequest");
      sessionStorage.removeItem("pendingAdjustmentsSaveRequest");
      window.EntitlementStatus.showPassNeeded("hmrc");
      return;
    }

    if (pendingLoad) {
      showLoading();
      showStatus(siteText("itsa-tla.loading", "Loading tax liability adjustments..."), "info");
      const result = await loadAdjustments(
        pendingLoad.nino,
        pendingLoad.taxYear,
        pendingLoad.testScenario,
        pendingLoad.runFraudPreventionHeaderValidation,
        hmrcGrantId,
      );
      loadedNino = pendingLoad.nino;
      loadedTaxYear = pendingLoad.taxYear;
      populateEditForm(result);
      document.getElementById("loadCriteriaForm").style.display = "none";
      document.getElementById("adjustmentsEditForm").style.display = "block";
      hideStatus();
      sessionStorage.removeItem("pendingAdjustmentsLoadRequest");
    } else if (pendingSave) {
      showLoading();
      const saved = await saveAdjustments(
        pendingSave.adjustmentsDetails,
        pendingSave.testScenario,
        pendingSave.runFraudPreventionHeaderValidation,
        hmrcGrantId,
        answersToEnterAgain(),
      );
      await showSavedRecord(pendingSave.adjustmentsDetails, saved);
      hideStatus();
      sessionStorage.removeItem("pendingAdjustmentsSaveRequest");
    } else {
      return;
    }
    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("oauth_state");
  } catch (error) {
    const refusedForNoPass = window.EntitlementStatus?.isBundleRefusal(error);
    if (refusedForNoPass) window.EntitlementStatus.showPassNeeded("hmrc");
    else showStatus(window.hmrcOutcomeText(error, siteText("itsa.failed", "Failed: {reason}", { reason: error.message })), "error");
    sessionStorage.removeItem("pendingAdjustmentsLoadRequest");
    sessionStorage.removeItem("pendingAdjustmentsSaveRequest");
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
    return;
  }
  await run(hmrcGrantId);
}

async function handleLoadFormSubmission(event) {
  event.preventDefault();
  const nino = document.getElementById("nino").value.replace(/\s+/g, "").toUpperCase();
  const taxYear = document.getElementById("taxYear").value.trim();
  const testScenario = document.getElementById("testScenario")?.value;
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;

  if (!window.formErrors.requireFields(["nino", "taxYear"])) return;

  await ensureAuthorizedThen(
    "pendingAdjustmentsLoadRequest",
    { nino, taxYear, testScenario, runFraudPreventionHeaderValidation },
    async (hmrcGrantId) => {
      try {
        showLoading();
        hideStatus();
        showStatus(siteText("itsa-tla.loading", "Loading tax liability adjustments..."), "info");
        const result = await loadAdjustments(nino, taxYear, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId);
        loadedNino = nino;
        loadedTaxYear = taxYear;
        populateEditForm(result);
        document.getElementById("loadCriteriaForm").style.display = "none";
        document.getElementById("adjustmentsEditForm").style.display = "block";
        hideStatus();
      } catch (error) {
        if (window.EntitlementStatus?.isBundleRefusal(error)) {
          window.EntitlementStatus.showPassNeeded("hmrc");
        } else if (error.status === 404 || /not.?found/i.test(error.message)) {
          loadedNino = nino;
          loadedTaxYear = taxYear;
          populateEditForm(null);
          document.getElementById("loadCriteriaForm").style.display = "none";
          document.getElementById("adjustmentsEditForm").style.display = "block";
          showStatus("HMRC has no tax liability adjustments on file yet for this tax year.", "info");
        } else {
          showStatus(
            siteText("itsa-tla.load-failed", "Failed to load tax liability adjustments: {reason}", { reason: error.message }),
            "error",
          );
        }
      } finally {
        hideLoading();
      }
    },
  );
}

async function handleSaveClick() {
  if (window.formErrors.reportMoneyProblems()) return;
  const adjustmentsDetails = {
    nino: loadedNino,
    taxYear: loadedTaxYear,
    carryBackLossesDecrease: readCarryBackLossesDecrease(),
    suspendTemporalValidations: document.getElementById("suspendTemporalValidations")?.checked || false,
  };
  const testScenario = document.getElementById("testScenario")?.value;
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;

  await ensureAuthorizedThen(
    "pendingAdjustmentsSaveRequest",
    { adjustmentsDetails, testScenario, runFraudPreventionHeaderValidation },
    async (hmrcGrantId) => {
      try {
        showLoading();
        hideStatus();
        const saved = await saveAdjustments(
          adjustmentsDetails,
          testScenario,
          runFraudPreventionHeaderValidation,
          hmrcGrantId,
          answersInForm(),
        );
        await showSavedRecord(adjustmentsDetails, saved);
        hideStatus();
      } catch (error) {
        if (window.EntitlementStatus?.isBundleRefusal(error)) window.EntitlementStatus.showPassNeeded("hmrc");
        else
          showStatus(
            window.hmrcOutcomeText(
              error,
              siteText("itsa-tla.save-failed", "Failed to save tax liability adjustments: {reason}", { reason: error.message }),
            ),
            "error",
          );
      } finally {
        hideLoading();
      }
    },
  );
}

import("../../lib/itsa-year-end-fields.js").then(({ showYearEndFields }) => showYearEndFields(document, "taxLiabilityAdjustments"));

document.getElementById("itsaAdjustmentsLoadForm").addEventListener("submit", handleLoadFormSubmission);
document.getElementById("saveBtn").addEventListener("click", window.guardOnce(handleSaveClick, "saveBtn"));
document.getElementById("showEarlierYearBtn").addEventListener("click", showEarlierYearFigure);

document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  document.getElementById("adjustmentsResults").style.display = "none";
  document.getElementById("loadCriteriaForm").style.display = "block";
  document.getElementById("adjustmentsEditForm").style.display = "none";
  document.getElementById("itsaAdjustmentsLoadForm").reset();
  document.getElementById("earlierYearFigure").textContent = "Not yet retrieved";
  hideStatus();
});

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  handleOAuthCallback();
});
