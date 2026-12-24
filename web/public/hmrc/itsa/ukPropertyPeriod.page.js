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
window.ukPropertyPeriodFields.mount({
  incomeContainer: document.getElementById("incomeFields"),
  expenseContainer: document.getElementById("expenseFields"),
  records: { statement: document.getElementById("recordsStatement"), period: window.ukPropertyPeriodFields.formPeriod },
});

// Global variables
let searchCriteriaHidden = false;

// In a cumulative year (2025-26 onwards) furnished holiday lettings no longer exist as a
// separate property type, the money fields hold a running total for the year so far
// rather than one quarter's figures, a business can report annually with no dates, and there
// is a current total to load. Below the boundary every field behaves as it always has.
function updateSubmissionModelUI() {
  const taxYearValue = document.getElementById("taxYear").value.trim();
  const periodDatesHint = document.getElementById("periodDates-hint");
  const cumulativeMoneyNote = document.getElementById("cumulativeMoneyNote");
  const periodAmountHint = document.getElementById("periodAmount-money-hint");
  const loadCurrentTotalGroup = document.getElementById("loadCurrentTotalGroup");
  const propertyTypeGroup = document.getElementById("propertyTypeGroup");

  const isCumulative =
    window.itsaSubmissionModel &&
    window.itsaSubmissionModel.isValidTaxYear(taxYearValue) &&
    window.itsaSubmissionModel.resolveItsaSubmissionModel(taxYearValue) === "cumulative";

  window.ukPropertyPeriodFields.drawPeriod(isCumulative);
  periodDatesHint.textContent = siteText("itsa.uk-period-dates-hint", "HMRC identifies this update by its start and end date.");

  propertyTypeGroup.style.display = isCumulative ? "none" : "block";

  cumulativeMoneyNote.style.display = isCumulative ? "block" : "none";
  window.ukPropertyPeriodFields.MONEY_IDS.forEach((fieldId) => {
    const label = document.querySelector(`label[for="${fieldId}"]`);
    if (!label) return;
    const baseText = label.dataset.baseLabel || label.textContent;
    label.dataset.baseLabel = baseText;
    label.textContent = isCumulative ? siteText("itsa.year-to-date-label", "{label} (year to date)", { label: baseText }) : baseText;
  });
  periodAmountHint.textContent = isCumulative
    ? siteText(
        "itsa.uk-records-income-hint-cumulative",
        "The total for the tax year so far, up to the period end date above, from your records.",
      )
    : siteText("itsa.uk-records-income-hint", "The rent received in this period, from your records.");

  loadCurrentTotalGroup.style.display = isCumulative ? "block" : "none";
}

function hideSearchCriteria() {
  const container = document.getElementById("searchCriteriaContainer");
  const toggleBtn = document.getElementById("toggleSearchCriteriaBtn");
  const cancelBtn = document.getElementById("cancelRequestBtn");
  if (container && toggleBtn) {
    container.style.display = "none";
    toggleBtn.style.display = "inline-block";
    if (cancelBtn) cancelBtn.style.display = "inline-block";
    searchCriteriaHidden = true;
  }
}

function hideRequestForm() {
  document.getElementById("ukPropertyPeriodForm").style.display = "none";
}

function showSearchCriteria() {
  document.getElementById("ukPropertyPeriodForm").style.display = "";
  const container = document.getElementById("searchCriteriaContainer");
  const toggleBtn = document.getElementById("toggleSearchCriteriaBtn");
  const cancelBtn = document.getElementById("cancelRequestBtn");
  if (container && toggleBtn) {
    container.style.display = "block";
    toggleBtn.style.display = "none";
    if (cancelBtn) cancelBtn.style.display = "none";
    searchCriteriaHidden = false;
  }
}

function cancelRequest() {
  sessionStorage.removeItem("pendingUkPropertyPeriodRequest");
  window.hmrcScopeCheck.clearHmrcToken();
  sessionStorage.removeItem("oauth_state");
  sessionStorage.removeItem("currentActivity");

  showSearchCriteria();
  document.getElementById("ukPropertyPeriodResults").style.display = "none";
  hideStatus();
  console.log("Request cancelled, session data cleared");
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
    if (devSection) {
      devSection.style.display = developerModeEnabled ? "block" : "none";
    }
  }

  updateDeveloperSectionVisibility();
  window.addEventListener("developer-mode-changed", updateDeveloperSectionVisibility);
}

function putFormBack({ form }) {
  if (!form) return;
  window.ukPropertyRecords.restore(form);
  updateSubmissionModelUI();
}

// A person who left HMRC's sign-in without signing in finds the form as it was, to check and send again.
function putFormBackWithoutGrant() {
  const pendingRequest = JSON.parse(sessionStorage.getItem("pendingUkPropertyPeriodRequest") || "null");
  if (!pendingRequest) return;
  sessionStorage.removeItem("pendingUkPropertyPeriodRequest");
  putFormBack(pendingRequest);
}

function handleOAuthCallback() {
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  if (!hmrcGrantId) {
    console.log("OAuth callback handler (no hmrcGrantId found)");
    putFormBackWithoutGrant();
    return;
  }
  if (sessionStorage.getItem("pendingUkPropertyLoadTotalRequest")) {
    console.log("OAuth callback handler (resuming load current total)");
    continueLoadCurrentTotal();
  } else {
    console.log("OAuth callback handler (hmrcGrantId found)");
    continuePeriodSubmission();
  }
}

// Fetches the cumulative model's single running total for the tax year, which HMRC holds until the
// person's records replace it.
async function fetchCurrentTotal(nino, businessId, taxYear, hmrcGrantId) {
  const params = new URLSearchParams({ nino, businessId, taxYear });
  const govClientHeaders = await getGovClientHeaders();

  const requestHeaders = {
    "x-mcp-hmrc-grant": hmrcGrantId,
    "Content-Type": "application/json",
    ...govClientHeaders,
  };
  const hmrcAccount = await window.readHmrcAccount();
  if (hmrcAccount) {
    requestHeaders["hmrcAccount"] = hmrcAccount;
  }

  const response = await window.authorizedFetch(`/api/v1/hmrc/itsa/uk-property/period?${params}`, {
    method: "GET",
    headers: {
      ...requestHeaders,
      "x-wait-time-ms": "0",
    },
    pollPendingMessage: window.hmrcWaitingMessage(),
    pollSuccessMessage: siteText("itsa.current-total-loaded", "Current total loaded."),
    pollErrorMessage: siteText("itsa.current-total-failed", "Failed to load the current total."),
  });

  const result = await response.json();
  if (!response.ok) {
    const error = new Error(hmrcErrorMessage(result, siteText("itsa.current-total-failed-fallback", "Failed to load the current total")));
    error.status = response.status;
    throw error;
  }
  return result;
}

function applyCurrentTotal(periodSummary) {
  const property = periodSummary?.ukProperty || {};
  window.ukPropertyPeriodFields.applyLoaded(property, document.getElementById("taxYear").value.trim(), periodSummary);
  showStatus(
    siteText("itsa.uk-current-total-applied", "Loaded your current year-to-date total from HMRC. Load your records to replace it."),
    "info",
  );
}

async function continueLoadCurrentTotal() {
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    const pendingRequest = JSON.parse(sessionStorage.getItem("pendingUkPropertyLoadTotalRequest") || "null");
    if (!pendingRequest) return;

    if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem("pendingUkPropertyLoadTotalRequest");
      window.EntitlementStatus.showPassNeeded("hmrc");
      return;
    }

    showLoading();
    hideStatus();

    const result = await fetchCurrentTotal(pendingRequest.nino, pendingRequest.businessId, pendingRequest.taxYear, hmrcGrantId);
    applyCurrentTotal(result);

    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("pendingUkPropertyLoadTotalRequest");
    sessionStorage.removeItem("oauth_state");
  } catch (error) {
    if (window.EntitlementStatus?.isBundleRefusal(error)) {
      window.EntitlementStatus.showPassNeeded("hmrc");
    } else if (error.status === 404) {
      showStatus(
        siteText(
          "itsa.uk-current-total-none",
          "HMRC has no total on file yet for this tax year. Fill the figures for the year so far from your records.",
        ),
        "info",
      );
    } else if (error.status === 401) {
      window.hmrcScopeCheck.clearHmrcToken();
      showStatus(siteText("itsa.current-total-token-expired", "Access token expired. Please try loading the total again."), "error");
    } else {
      showStatus(
        window.hmrcOutcomeText(
          error,
          siteText("itsa.current-total-failed-reason", "Failed to load the current total: {reason}", { reason: error.message }),
        ),
        "error",
      );
    }
    sessionStorage.removeItem("pendingUkPropertyLoadTotalRequest");
    sessionStorage.removeItem("oauth_state");
  } finally {
    hideLoading();
  }
}

async function handleLoadCurrentTotal() {
  const nino = document.getElementById("nino").value.replace(/\s+/g, "").toUpperCase();
  const businessId = document.getElementById("businessId").value.trim();
  const taxYear = document.getElementById("taxYear").value.trim();

  if (!window.formErrors.requireFields(["nino", "businessId", "taxYear"])) return;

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
      sessionStorage.setItem("pendingUkPropertyLoadTotalRequest", JSON.stringify({ nino, businessId, taxYear }));
      sessionStorage.setItem("currentActivity", `${location.pathname}`);

      const oauthScope = window.hmrcScopeCheck ? await window.hmrcScopeCheck.getOAuthScopeString() : "read:self-assessment";
      const hmrcAccount = await window.readHmrcAccount();
      const authResponseUrl = await window.authUrlBuilder.buildHmrcAuthUrl(state, oauthScope, hmrcAccount || "live");

      showStatus(
        siteText("widget.hmrc-auth-redirecting", "Redirecting to HMRC for authentication at {url}...", { url: authResponseUrl }),
        "info",
      );
      try {
        window.__correlation?.prepareRedirect?.();
      } catch {}
      window.location.href = authResponseUrl;
    } catch (error) {
      showStatus(siteText("widget.hmrc-auth-failed", "Authentication failed: {reason}", { reason: error.message }), "error");
      hideLoading();
    }
  } else {
    try {
      showLoading();
      hideStatus();
      const result = await fetchCurrentTotal(nino, businessId, taxYear, hmrcGrantId);
      applyCurrentTotal(result);
    } catch (error) {
      if (window.EntitlementStatus?.isBundleRefusal(error)) {
        window.EntitlementStatus.showPassNeeded("hmrc");
      } else if (error.status === 404) {
        showStatus(
          siteText(
            "itsa.uk-current-total-none",
            "HMRC has no total on file yet for this tax year. Fill the figures for the year so far from your records.",
          ),
          "info",
        );
      } else {
        showStatus(
          window.hmrcOutcomeText(
            error,
            siteText("itsa.current-total-failed-reason", "Failed to load the current total: {reason}", { reason: error.message }),
          ),
          "error",
        );
      }
    } finally {
      hideLoading();
    }
  }
}

function readPeriodData(source) {
  const taxYear = (source.taxYear || "").trim();
  const isCumulative =
    window.itsaSubmissionModel &&
    window.itsaSubmissionModel.isValidTaxYear(taxYear) &&
    window.itsaSubmissionModel.resolveItsaSubmissionModel(taxYear) === "cumulative";

  const { income, expenses } = window.ukPropertyPeriodFields.readFigures({ sendZeros: true });

  const periodData = {
    nino: (source.nino || "").replace(/\s+/g, "").toUpperCase(),
    businessId: (source.businessId || "").trim(),
    taxYear,
    ...window.ukPropertyPeriodFields.sentDates(),
  };

  // Furnished holiday lettings ended 5 April 2025, so the cumulative model (2025-26
  // onwards) carries one flat income/expenses pair rather than the dated model's
  // ukFhlProperty/ukNonFhlProperty split by the customer's chosen property type.
  if (isCumulative) {
    periodData.income = income;
    periodData.expenses = expenses;
  } else {
    periodData[source.propertyType] = { income, expenses };
  }
  return periodData;
}

async function submitPeriod(periodData, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();

  const requestHeaders = {
    "x-mcp-hmrc-grant": hmrcGrantId,
    "Content-Type": "application/json",
    ...govClientHeaders,
  };
  if (testScenario) requestHeaders["Gov-Test-Scenario"] = testScenario;

  const hmrcAccount = await window.readHmrcAccount();
  if (hmrcAccount) {
    requestHeaders["hmrcAccount"] = hmrcAccount;
  }

  const response = await window.authorizedFetch("/api/v1/hmrc/itsa/uk-property/period", {
    method: "POST",
    headers: {
      ...requestHeaders,
      "x-wait-time-ms": "0",
    },
    body: JSON.stringify({ ...periodData, runFraudPreventionHeaderValidation }),
    ...window.hmrcWritePollOptions(),
    pollSuccessMessage: siteText("itsa.quarterly-filed", "Quarterly update filed."),
    pollErrorMessage: siteText("itsa.quarterly-file-failed", "Failed to file the quarterly update."),
  });

  const result = await response.json();
  if (!response.ok) {
    throw window.hmrcRequestFailure(
      hmrcErrorMessage(result, siteText("itsa.quarterly-file-failed-fallback", "Failed to file the quarterly update")),
      response,
      result,
    );
  }
  return result;
}

// The stage the submission shows while it sends, and the failure panel's first two lines.
function periodFilingWords() {
  return {
    sending: siteText("itsa.uk-narrate-sending-period", "Sending the UK property update to HMRC..."),
    notSent: siteText("itsa.uk-failure-not-sent-period", "HMRC has not got the UK property update."),
    answers: siteText("itsa.uk-failure-answers-form", "Your figures are still in the form."),
  };
}

async function continuePeriodSubmission() {
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    const pendingRequest = JSON.parse(sessionStorage.getItem("pendingUkPropertyPeriodRequest") || "null");

    if (!pendingRequest) {
      console.log("No pending UK property period request found");
      return;
    }

    if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem("pendingUkPropertyPeriodRequest");
      putFormBack(pendingRequest);
      window.EntitlementStatus.showPassNeeded("hmrc");
      return;
    }

    putFormBack(pendingRequest);
    hideSearchCriteria();
    showLoading();
    hideStatus();

    const result = await window.fileWithHmrc(periodFilingWords(), () =>
      submitPeriod(pendingRequest.periodData, pendingRequest.testScenario, pendingRequest.runFraudPreventionHeaderValidation, hmrcGrantId),
    );

    await displayResult(result, pendingRequest.periodData);
    hideRequestForm();
    hideStatus();
    window.dispatchEvent(new CustomEvent("bundle-changed"));

    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("pendingUkPropertyPeriodRequest");
    sessionStorage.removeItem("oauth_state");
    console.log("Quarterly update filed successfully");
  } catch (error) {
    console.error("Error filing quarterly update:", error);
    const refusedForNoPass = window.EntitlementStatus?.isBundleRefusal(error);
    if (refusedForNoPass) {
      hideStatus();
      window.EntitlementStatus.showPassNeeded("hmrc");
    } else if (error.status === 401) {
      window.hmrcScopeCheck.clearHmrcToken();
      showStatus(siteText("itsa.token-expired-reauth", "Access token expired. Please re-authenticate."), "error");
    } else if (error.status === 403 && error.reason === "tokens_exhausted") {
      hideStatus();
      window.SubmissionCost?.refresh();
    } else {
      hideStatus();
    }
    showSearchCriteria();
    sessionStorage.removeItem("pendingUkPropertyPeriodRequest");
    // A refusal by our own entitlement check leaves the HMRC grant good for the retry after a pass.
    if (!refusedForNoPass) window.hmrcScopeCheck.clearHmrcToken();
    sessionStorage.removeItem("oauth_state");
    sessionStorage.removeItem("currentActivity");
  } finally {
    hideLoading();
  }
}

async function fileQuarterlyUpdate(event) {
  event.preventDefault();

  if (window.formErrors.reportMoneyProblems()) return;

  const formData = new FormData(event.target);
  const periodData = readPeriodData({
    nino: formData.get("nino").replace(/\s+/g, "").toUpperCase(),
    businessId: formData.get("businessId"),
    taxYear: formData.get("taxYear"),
    propertyType: formData.get("propertyType"),
  });
  const testScenario = formData.get("testScenario");
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;

  if (!window.ukPropertyPeriodFields.requireFilled(["nino", "businessId", "taxYear"])) return;

  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }

  const { figureOf, openCheckPage } = await import("../../lib/uk-property-check.js");
  const { periodStart, periodEnd } = window.ukPropertyPeriodFields.formPeriod();
  const { nino, businessId, taxYear } = periodData;
  openCheckPage(
    {
      kind: "quarterly",
      form: document.getElementById("ukPropertyPeriodForm"),
      filed: filedWords(periodData),
      filing: { nino, businessId, taxYear, periodStart, periodEnd },
      yearSoFar: isYearSoFar(periodData),
      sections: [{ figures: window.ukPropertyPeriodFields.sentFigures({ sendZeros: true }).map(figureOf) }],
      onFile: () => sendPeriod(periodData, testScenario, runFraudPreventionHeaderValidation),
    },
    "submitBtn",
  );
}

// Sends the figures the person checked, or goes to HMRC's sign-in with them and with the form as it stands.
async function sendPeriod(periodData, testScenario, runFraudPreventionHeaderValidation) {
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  const scopeSufficient = hmrcGrantId && window.hmrcScopeCheck ? await window.hmrcScopeCheck.isTokenSufficient() : !!hmrcGrantId;

  if (!scopeSufficient) {
    if (hmrcGrantId) {
      console.log("HMRC access token exists but scope insufficient, clearing and re-authorizing");
      if (window.hmrcScopeCheck) window.hmrcScopeCheck.clearHmrcToken();
    }
    try {
      showLoading();
      showStatus(siteText("widget.hmrc-auth-starting", "Initiating HMRC authentication..."), "info");

      const state = generateRandomState();
      const requestData = { periodData, testScenario, runFraudPreventionHeaderValidation, form: window.ukPropertyRecords.snapshot() };

      const hmrcAccount = await window.readHmrcAccount();
      const currentActivity = `${location.pathname}`;

      sessionStorage.setItem("oauth_state", state);
      sessionStorage.setItem("pendingUkPropertyPeriodRequest", JSON.stringify(requestData));
      sessionStorage.setItem("currentActivity", currentActivity);

      const oauthScope = window.hmrcScopeCheck ? await window.hmrcScopeCheck.getOAuthScopeString() : "write:self-assessment";

      const authResponseUrl = await window.authUrlBuilder.buildHmrcAuthUrl(state, oauthScope, hmrcAccount || "live");

      showStatus(
        siteText("widget.hmrc-auth-redirecting", "Redirecting to HMRC for authentication at {url}...", { url: authResponseUrl }),
        "info",
      );

      try {
        window.__correlation?.prepareRedirect?.();
      } catch {}
      window.location.href = authResponseUrl;
      return "leaving";
    } catch (error) {
      console.error("Authentication error:", error);
      showStatus(siteText("widget.hmrc-auth-failed", "Authentication failed: {reason}", { reason: error.message }), "error");
      hideLoading();
      return "not-filed";
    }
  } else {
    try {
      showLoading();
      hideStatus();

      const result = await window.fileWithHmrc(periodFilingWords(), () =>
        submitPeriod(periodData, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId),
      );

      await displayResult(result, periodData);
      hideRequestForm();
      hideStatus();
      window.dispatchEvent(new CustomEvent("bundle-changed"));
      return "filed";
    } catch (error) {
      console.error("Error filing quarterly update:", error);
      if (window.EntitlementStatus?.isBundleRefusal(error)) {
        hideStatus();
        window.EntitlementStatus.showPassNeeded("hmrc");
      } else if (error.status === 401) {
        window.hmrcScopeCheck.clearHmrcToken();
        showStatus(siteText("itsa.token-expired-retry", "Access token expired. Please try again."), "error");
      } else if (error.status === 403 && error.reason === "tokens_exhausted") {
        hideStatus();
        window.SubmissionCost?.refresh();
      } else {
        hideStatus();
      }
      return "not-filed";
    } finally {
      hideLoading();
    }
  }
}

// One filing at a time: a second press while one is in flight does nothing, and the button is disabled until it settles.
const handleFormSubmission = window.guardOnce(fileQuarterlyUpdate, "submitBtn");

const isYearSoFar = (periodData) => !periodData.ukFhlProperty && !periodData.ukNonFhlProperty;

function filedWords(periodData) {
  return isYearSoFar(periodData)
    ? siteText("itsa.result-filed-uk-property-year-so-far", "UK property figures for the tax year so far")
    : siteText("itsa.result-filed-uk-property-quarterly", "UK property quarterly update");
}

// The result states what HMRC accepted: the period, the business, the figures sent, HMRC's references and
// the stored receipt. HMRC's cumulative model (2025-26 onwards) answers no submission ID.
async function displayResult(result, periodData = {}) {
  const { renderItsaFilingResult, propertyFigures } = await import("../../lib/itsa-filing-result.js");
  const cumulative = isYearSoFar(periodData);
  renderItsaFilingResult(document.getElementById("ukPropertyPeriodResults"), {
    heading: siteText("itsa.result-quarterly-filed", "Quarterly update filed"),
    filed: filedWords(periodData),
    filing: { ...periodData, periodStart: periodData.fromDate, periodEnd: periodData.toDate },
    result,
    figures: propertyFigures(
      cumulative ? [{ income: periodData.income, expenses: periodData.expenses }] : [periodData.ukFhlProperty, periodData.ukNonFhlProperty],
    ),
    idReference: { label: siteText("itsa.result-submission-id", "HMRC submission ID"), value: result?.submissionId },
  });
}

document.getElementById("toggleSearchCriteriaBtn")?.addEventListener("click", () => {
  showSearchCriteria();
});

document.getElementById("cancelRequestBtn")?.addEventListener("click", () => {
  cancelRequest();
});

document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  const form = document.getElementById("itsaUkPropertyPeriodForm");
  const resultsContainer = document.getElementById("ukPropertyPeriodResults");
  form.reset();
  window.booksImport.forgetBook();
  resultsContainer.querySelector(".filing-result")?.remove();
  resultsContainer.style.display = "none";
  showSearchCriteria();
  hideStatus();
});

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

window.ukPropertyPeriodFields.watchPeriod(updateSubmissionModelUI);

document.getElementById("loadCurrentTotalBtn")?.addEventListener("click", handleLoadCurrentTotal);

document.getElementById("itsaUkPropertyPeriodForm").addEventListener("submit", handleFormSubmission);

document.addEventListener("DOMContentLoaded", function () {
  console.log("JS block started loading: DOMContentLoaded event handler");
  initializePage();
  updateSubmissionModelUI();
  handleOAuthCallback();
  console.log("JS block finished loading: DOMContentLoaded event handler");
});

console.log("JS block finished loading.");

window.booksImport.mount(document.getElementById("booksImport"), {
  kind: "uk-property-period",
  period: window.ukPropertyPeriodFields.formPeriod,
  periodProblem: window.ukPropertyPeriodFields.periodProblem,
  onRefused: window.ukPropertyRecords.emptyAfterRefusal,
});

document.getElementById("addTestDataLink").addEventListener("click", (event) => {
  event.preventDefault();
  window.testDataGenerator.populateUkPropertyPeriodForm();
});
