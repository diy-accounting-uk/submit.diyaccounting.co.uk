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
window.CarriedIdentifiers.bind("submissionId", document.getElementById("submissionId"));

const PENDING_KEY = "pendingForeignPropertyPeriodAmendRequest";

const figures = window.foreignPropertyPeriodForm.create({
  fhlContainer: document.getElementById("fhlFields"),
  entriesContainer: document.getElementById("foreignEntries"),
});

function isCumulative(taxYear) {
  return (
    window.itsaSubmissionModel.isValidTaxYear(taxYear) && window.itsaSubmissionModel.resolveItsaSubmissionModel(taxYear) === "cumulative"
  );
}

function isPropertyYear(taxYear) {
  return (
    window.itsaSubmissionModel.isValidTaxYear(taxYear) &&
    window.itsaSubmissionModel.resolveForeignPropertyEntryKey(taxYear) === "propertyId"
  );
}

// From 2025-26 there is no submission ID to address, because the amendment replaces the year's
// running total. From 2026-27 the entries are the properties HMRC holds. Up to 2024-25 the FHL
// section is on the page.
function updateSubmissionModelUI() {
  const taxYear = document.getElementById("taxYear").value.trim();
  const cumulative = isCumulative(taxYear);
  figures.setTaxYear(taxYear);
  document.getElementById("submissionIdGroup").style.display = cumulative ? "none" : "block";
  document.getElementById("submissionId").required = !cumulative;
  document.getElementById("cumulativeMoneyNote").style.display = cumulative ? "block" : "none";
  document.getElementById("loadHint").textContent = cumulative
    ? siteText("itsa-fp-amend.load-hint-cumulative", "Load the current total HMRC holds for the year, then change the figures below.")
    : siteText("itsa-fp-amend.load-hint", "Load the period HMRC holds for this submission ID, then change the figures below.");
}

function hideSearchCriteria() {
  document.getElementById("searchCriteriaContainer").style.display = "none";
  document.getElementById("toggleSearchCriteriaBtn").style.display = "inline-block";
  document.getElementById("cancelRequestBtn").style.display = "inline-block";
}

function hideRequestForm() {
  document.getElementById("periodAmendForm").style.display = "none";
}

function showSearchCriteria() {
  document.getElementById("periodAmendForm").style.display = "";
  document.getElementById("searchCriteriaContainer").style.display = "block";
  document.getElementById("toggleSearchCriteriaBtn").style.display = "none";
  document.getElementById("cancelRequestBtn").style.display = "none";
}

function clearHeldRequest() {
  sessionStorage.removeItem(PENDING_KEY);
  window.hmrcScopeCheck.clearHmrcToken();
  sessionStorage.removeItem("hmrcTokenScope");
  sessionStorage.removeItem("oauth_state");
  sessionStorage.removeItem("currentActivity");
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
    submissionId: document.getElementById("submissionId").value.trim() || undefined,
    testScenario: document.getElementById("testScenario")?.value || null,
    runFraudPreventionHeaderValidation: document.getElementById("runFraudPreventionHeaderValidation")?.checked || false,
  };
}

async function loadProperties(criteria, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const result = await window.getForeignPropertyDetails(
    criteria.nino,
    criteria.businessId,
    criteria.taxYear,
    hmrcGrantId,
    govClientHeaders,
    criteria.runFraudPreventionHeaderValidation,
    criteria.testScenario,
  );
  figures.setProperties(result?.foreignPropertyDetails || []);
}

// HMRC's retrieve is not stateful in the sandbox: with no Gov-Test-Scenario it answers not-found.
// A synthetic account without a chosen scenario sends the named one for the tax year's model.
// In a property year the property list comes first, because the entries are the properties.
async function loadFromHmrc(criteria, hmrcGrantId) {
  if (isPropertyYear(criteria.taxYear) && !figures.hasEntries()) await loadProperties(criteria, hmrcGrantId);
  const govClientHeaders = await getGovClientHeaders();
  const scenario = window.resolveSyntheticTestScenario(
    criteria.testScenario,
    await window.readHmrcAccount(),
    isCumulative(criteria.taxYear) ? "FOREIGN_PROPERTY_FULL_EXPENSES" : "FOREIGN_PROPERTY",
  );
  const summary = await window.getForeignPropertyPeriod(
    criteria,
    hmrcGrantId,
    govClientHeaders,
    criteria.runFraudPreventionHeaderValidation,
    scenario,
  );
  return figures.apply(summary);
}

async function sendPeriod(request, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const { criteria, period } = request;
  return window.putForeignPropertyPeriod(
    period,
    hmrcGrantId,
    govClientHeaders,
    criteria.runFraudPreventionHeaderValidation,
    criteria.testScenario,
  );
}

async function runRequest(request, hmrcGrantId) {
  try {
    showLoading();
    hideStatus();
    if (request.action === "load") {
      showStatus(siteText("itsa-fp-amend.loading-period", "Loading the period summary..."), "info");
      const unknown = await loadFromHmrc(request.criteria, hmrcGrantId);
      hideStatus();
      showStatus(
        unknown.length > 0
          ? siteText(
              "itsa-fp-amend.period-unknown-property",
              "Loaded the period. HMRC holds figures for a property that is not in your list; check the foreign property details page.",
            )
          : siteText("itsa-fp-amend.period-loaded", "Loaded the period HMRC holds. Edit the figures below."),
        "info",
      );
    } else {
      hideSearchCriteria();
      hideStatus();
      const result = await window.fileWithHmrc(
        {
          sending: siteText("itsa-fp-amend.narrate-sending", "Sending the amended foreign property figures to HMRC..."),
          notSent: siteText("itsa-fp-amend.failure-not-sent", "HMRC has not got the amended figures."),
          answers: siteText("ct.failure-answers-in-form", "Your answers are still in this form."),
        },
        () => sendPeriod(request, hmrcGrantId),
      );
      await displayResult(result, request.period);
      hideRequestForm();
      hideStatus();
      window.dispatchEvent(new CustomEvent("bundle-changed"));
    }
  } catch (error) {
    // A failed send is told in the failure panel, so the page adds no message of its own.
    const told = request.action === "submit";
    if (window.EntitlementStatus?.isBundleRefusal(error)) {
      hideStatus();
      window.EntitlementStatus.showPassNeeded("hmrc");
    } else if (error.status === 401) {
      window.hmrcScopeCheck.clearHmrcToken();
      sessionStorage.removeItem("hmrcTokenScope");
      if (!told) showStatus(siteText("itsa.token-expired-retry", "Access token expired. Please try again."), "error");
    } else if (error.status === 404 && request.action === "load") {
      showStatus(siteText("itsa-fp-amend.no-period", "HMRC holds no period summary for these details."), "info");
    } else if (error.status === 403 && error.reason === "tokens_exhausted") {
      hideStatus();
      window.SubmissionCost?.refresh();
    } else if (!told) {
      showStatus(window.hmrcOutcomeText(error, siteText("itsa.failed", "Failed: {reason}", { reason: error.message })), "error");
    }
    if (request.action === "submit") showSearchCriteria();
  } finally {
    hideLoading();
  }
}

async function ensureAuthorizedThen(request) {
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }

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
  await runRequest(pending, hmrcGrantId);
}

function requiredFields() {
  const cumulative = isCumulative(document.getElementById("taxYear").value.trim());
  return ["nino", "businessId", "taxYear"].concat(cumulative ? [] : ["submissionId"]);
}

async function handleLoad() {
  if (!window.formErrors.requireFields(requiredFields())) return;
  await ensureAuthorizedThen({ action: "load", criteria: readCriteria() });
}

async function fileAmendment(event) {
  event.preventDefault();
  if (!window.formErrors.requireFields(requiredFields())) return;
  if (window.formErrors.reportMoneyProblems()) return;

  const criteria = readCriteria();
  const { problems, foreignFhlEea, entries } = figures.read(criteria.taxYear);
  if (problems.length > 0) {
    window.formErrors.showFormErrors(problems);
    return;
  }
  const period = { nino: criteria.nino, businessId: criteria.businessId, taxYear: criteria.taxYear };
  if (isCumulative(criteria.taxYear)) period.foreignProperty = entries;
  else {
    period.submissionId = criteria.submissionId;
    if (foreignFhlEea) period.foreignFhlEea = foreignFhlEea;
    if (entries.length > 0) period.foreignNonFhlProperty = entries;
  }
  await ensureAuthorizedThen({ action: "submit", criteria, period });
}

// One filing at a time: a second press while one is in flight does nothing, and the button is disabled until it settles.
const handleFormSubmission = window.guardOnce(fileAmendment, "submitBtn");

// The result states what HMRC accepted: the business, the submission amended, the figures sent, HMRC's
// references and the stored receipt. HMRC's cumulative model (2025-26 onwards) amends the year's running total.
async function displayResult(result, period = {}) {
  const { renderItsaFilingResult, propertyFigures } = await import("../../lib/itsa-filing-result.js");
  const cumulative = Boolean(period.foreignProperty);
  renderItsaFilingResult(document.getElementById("periodAmendResults"), {
    heading: siteText("itsa.result-period-amended", "Period summary amended"),
    filed: cumulative
      ? siteText("itsa.result-filed-foreign-property-year-so-far", "Foreign property figures for the tax year so far")
      : siteText("itsa.result-filed-foreign-property-amendment", "Foreign property period summary, amended"),
    filing: period,
    result,
    figures: propertyFigures([period.foreignFhlEea, ...(period.foreignNonFhlProperty || []), ...(period.foreignProperty || [])]),
    idReference: { label: siteText("itsa.result-submission-id", "HMRC submission ID"), value: period.submissionId },
  });
}

document.getElementById("toggleSearchCriteriaBtn")?.addEventListener("click", showSearchCriteria);

document.getElementById("cancelRequestBtn")?.addEventListener("click", () => {
  clearHeldRequest();
  showSearchCriteria();
  document.getElementById("periodAmendResults").style.display = "none";
  hideStatus();
});

document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  document.getElementById("itsaForeignPropertyPeriodAmendForm").reset();
  figures.reset();
  document.getElementById("periodAmendResults").querySelector(".filing-result")?.remove();
  document.getElementById("periodAmendResults").style.display = "none";
  updateSubmissionModelUI();
  showSearchCriteria();
  hideStatus();
});

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

document.getElementById("taxYear").addEventListener("input", updateSubmissionModelUI);
document.getElementById("loadBtn").addEventListener("click", handleLoad);
document.getElementById("itsaForeignPropertyPeriodAmendForm").addEventListener("submit", handleFormSubmission);

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  updateSubmissionModelUI();
  continueAfterOAuth();
});
