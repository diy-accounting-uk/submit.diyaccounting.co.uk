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

window.selfEmploymentExpenses.mountFields(document.getElementById("expenseFields"));

// The figures come from the person's records: the card, the read-only fields and where the figures came from.
const records = import("../../lib/self-employment-records.js").then(({ mountPeriodRecords }) =>
  mountPeriodRecords({ periodEnd: () => document.getElementById("periodEndDate").value }),
);

// Global variables
let searchCriteriaHidden = false;

// In a cumulative year (2025-26 onwards) the money fields hold a running total for the
// year so far rather than one quarter's figures, the period dates are optional, and
// there is a current total worth loading before the customer edits it. Below the
// boundary every field behaves as it always has.
function updateSubmissionModelUI() {
  const taxYearValue = document.getElementById("taxYear").value.trim();
  const periodStartDateInput = document.getElementById("periodStartDate");
  const periodEndDateInput = document.getElementById("periodEndDate");
  const periodDatesHint = document.getElementById("periodDates-hint");
  const cumulativeMoneyNote = document.getElementById("cumulativeMoneyNote");
  const loadCurrentTotalGroup = document.getElementById("loadCurrentTotalGroup");

  const isCumulative =
    window.itsaSubmissionModel &&
    window.itsaSubmissionModel.isValidTaxYear(taxYearValue) &&
    window.itsaSubmissionModel.resolveItsaSubmissionModel(taxYearValue) === "cumulative";

  periodStartDateInput.required = !isCumulative;
  periodEndDateInput.required = !isCumulative;
  periodDatesHint.textContent = isCumulative
    ? siteText(
        "itsa.se-period-dates-hint-year",
        "Leave both dates blank if this business reports annually, and the figures are for the whole year. Fill them in only if you are reporting a quarter.",
      )
    : siteText("itsa.se-period-dates-hint", "HMRC identifies this quarter by its start and end date.");

  cumulativeMoneyNote.style.display = isCumulative ? "block" : "none";
  // The note over the figures says that they are the year's so far, so only the figure that the person types says it too.
  const typedLabel = document.querySelector('label[for="taxTakenOffTradingIncome"]');
  typedLabel.dataset.baseLabel ??= typedLabel.textContent;
  const { baseLabel } = typedLabel.dataset;
  typedLabel.textContent = isCumulative ? siteText("itsa.year-to-date-label", "{label} (year to date)", { label: baseLabel }) : baseLabel;

  loadCurrentTotalGroup.style.display = isCumulative ? "block" : "none";
}

// The period end names its tax year, so a person who gives the date does not choose the year as well. A year that the
// person chose stays; one that an earlier period end gave follows the date.
let taxYearOfPeriodEnd = "";
function fillTaxYearFromPeriodEnd() {
  const taxYear = document.getElementById("taxYear");
  const periodEnd = document.getElementById("periodEndDate").value;
  if (!periodEnd || (taxYear.value && taxYear.value !== taxYearOfPeriodEnd)) return;
  const { currentTaxYear, taxYearOptions, remember } = window.CarriedIdentifiers;
  const yearOfPeriodEnd = currentTaxYear(new Date(`${periodEnd}T12:00:00`));
  // A date that is still being typed can hold a year such as 0202.
  if (!taxYearOptions().includes(yearOfPeriodEnd)) return;
  taxYear.value = yearOfPeriodEnd;
  taxYearOfPeriodEnd = yearOfPeriodEnd;
  remember("taxYear", yearOfPeriodEnd);
  updateSubmissionModelUI();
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
  document.getElementById("selfEmploymentPeriodForm").style.display = "none";
}

function showSearchCriteria() {
  document.getElementById("selfEmploymentPeriodForm").style.display = "";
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
  sessionStorage.removeItem("pendingSelfEmploymentPeriodRequest");
  window.hmrcScopeCheck.clearHmrcToken();
  sessionStorage.removeItem("oauth_state");
  sessionStorage.removeItem("currentActivity");

  showSearchCriteria();
  document.getElementById("selfEmploymentPeriodResults").style.display = "none";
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

// A person who comes back from HMRC's sign-in finds the form as it was.
async function putFormBack({ form, fillSource }) {
  if (!form) return;
  const { putFormValues } = await import("../../lib/self-employment-check.js");
  const { restore } = await records;
  putFormValues(form);
  updateSubmissionModelUI();
  if (fillSource) restore(fillSource);
}

async function putFormBackWithoutGrant() {
  const pendingRequest = JSON.parse(sessionStorage.getItem("pendingSelfEmploymentPeriodRequest") || "null");
  if (!pendingRequest) return;
  sessionStorage.removeItem("pendingSelfEmploymentPeriodRequest");
  await putFormBack(pendingRequest);
}

function handleOAuthCallback() {
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  if (!hmrcGrantId) {
    putFormBackWithoutGrant();
    return;
  }
  if (sessionStorage.getItem("pendingSelfEmploymentLoadTotalRequest")) {
    console.log("OAuth callback handler (resuming load current total)");
    continueLoadCurrentTotal();
  } else {
    console.log("OAuth callback handler (hmrcGrantId found)");
    continuePeriodSubmission();
  }
}

// Fetches the cumulative model's single running total for the tax year, which
// a customer compares with their records.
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

  const response = await window.authorizedFetch(`/api/v1/hmrc/itsa/self-employment/period?${params}`, {
    method: "GET",
    headers: {
      ...requestHeaders,
      "x-wait-time-ms": "0",
    },
    pollPendingMessage: siteText("widget.still-processing", "Still processing..."),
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

async function applyCurrentTotal(periodSummary) {
  const { showCurrentTotal } = await import("../../lib/self-employment-records.js");
  showCurrentTotal(document.getElementById("currentTotal"), periodSummary ?? {});
  showStatus(
    siteText(
      "itsa.current-total-shown",
      "This is the total HMRC has for the year so far. Your records replace it when you file the update.",
    ),
    "info",
  );
}

async function continueLoadCurrentTotal() {
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    const pendingRequest = JSON.parse(sessionStorage.getItem("pendingSelfEmploymentLoadTotalRequest") || "null");
    if (!pendingRequest) return;

    if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem("pendingSelfEmploymentLoadTotalRequest");
      window.EntitlementStatus.showPassNeeded("hmrc");
      return;
    }

    showLoading();
    hideStatus();

    const result = await fetchCurrentTotal(pendingRequest.nino, pendingRequest.businessId, pendingRequest.taxYear, hmrcGrantId);
    await applyCurrentTotal(result);

    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("pendingSelfEmploymentLoadTotalRequest");
    sessionStorage.removeItem("oauth_state");
  } catch (error) {
    if (window.EntitlementStatus?.isBundleRefusal(error)) {
      window.EntitlementStatus.showPassNeeded("hmrc");
    } else if (error.status === 404) {
      showStatus(
        siteText("itsa.current-total-none-yet", "HMRC has no total on file yet for this tax year. Load your records for the year so far."),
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
    sessionStorage.removeItem("pendingSelfEmploymentLoadTotalRequest");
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
      sessionStorage.setItem("pendingSelfEmploymentLoadTotalRequest", JSON.stringify({ nino, businessId, taxYear }));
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
      await applyCurrentTotal(result);
    } catch (error) {
      if (window.EntitlementStatus?.isBundleRefusal(error)) {
        window.EntitlementStatus.showPassNeeded("hmrc");
      } else if (error.status === 404) {
        showStatus(
          siteText(
            "itsa.current-total-none-yet",
            "HMRC has no total on file yet for this tax year. Load your records for the year so far.",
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
  const expenses = window.selfEmploymentExpenses.buildPeriodExpenses((id) => source[id], window.parseMoneyInput);
  if (expenses.problem) throw new Error(expenses.problem);
  const other = window.parseMoneyInput(source.otherIncome);
  const taxTakenOffTradingIncome = window.parseMoneyInput(source.taxTakenOffTradingIncome);
  return {
    nino: (source.nino || "").replace(/\s+/g, "").toUpperCase(),
    businessId: (source.businessId || "").trim(),
    taxYear: (source.taxYear || "").trim(),
    periodStartDate: source.periodStartDate || undefined,
    periodEndDate: source.periodEndDate || undefined,
    periodIncome: {
      turnover: window.parseMoneyInput(source.turnover) ?? 0,
      ...(other === null ? {} : { other }),
      ...(taxTakenOffTradingIncome === null ? {} : { taxTakenOffTradingIncome }),
    },
    periodExpenses: expenses.periodExpenses,
    periodDisallowableExpenses: expenses.periodDisallowableExpenses,
  };
}

// What the page says while it sends the update, and what a failure leaves behind.
function quarterlyWords() {
  return {
    isSentOnce: true,
    sending: siteText("itsa.narrate-sending-quarterly", "Sending the quarterly update to HMRC..."),
    notSent: siteText("itsa.failure-not-sent-quarterly", "HMRC has not got the quarterly update."),
    answers: siteText("itsa.failure-answers-form", "Your figures are still in the form."),
  };
}

async function submitPeriod(periodData, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  return window.fileWithHmrc(quarterlyWords(), () => sendPeriod(periodData, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId));
}

async function sendPeriod(periodData, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();

  const requestHeaders = {
    "x-mcp-hmrc-grant": hmrcGrantId,
    "Content-Type": "application/json",
    ...govClientHeaders,
  };
  // Gov-Test-Scenario is a real HTTP header on every write endpoint (see submitVat's
  // shape), never a query parameter - it becomes the header HMRC itself reads.
  if (testScenario) requestHeaders["Gov-Test-Scenario"] = testScenario;

  const hmrcAccount = await window.readHmrcAccount();
  if (hmrcAccount) {
    requestHeaders["hmrcAccount"] = hmrcAccount;
  }

  const response = await window.authorizedFetch("/api/v1/hmrc/itsa/self-employment/period", {
    method: "POST",
    headers: {
      ...requestHeaders,
      "x-wait-time-ms": "0",
    },
    body: JSON.stringify({ ...periodData, runFraudPreventionHeaderValidation }),
    pollPendingMessage: siteText("widget.still-processing", "Still processing..."),
    pollSuccessMessage: siteText("itsa.quarterly-filed", "Quarterly update filed."),
    pollErrorMessage: siteText("itsa.quarterly-file-failed", "Failed to file the quarterly update."),
    ...window.hmrcWritePollOptions(),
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

async function continuePeriodSubmission() {
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    const pendingRequest = JSON.parse(sessionStorage.getItem("pendingSelfEmploymentPeriodRequest") || "null");

    if (!pendingRequest) {
      console.log("No pending self-employment period request found");
      return;
    }

    await putFormBack(pendingRequest);
    if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem("pendingSelfEmploymentPeriodRequest");
      window.EntitlementStatus.showPassNeeded("hmrc");
      return;
    }

    hideSearchCriteria();
    showLoading();
    hideStatus();

    // Sent once: a reload from here on says that HMRC may have it, and does not send it again.
    sessionStorage.removeItem("pendingSelfEmploymentPeriodRequest");
    const result = await submitPeriod(
      pendingRequest.periodData,
      pendingRequest.testScenario,
      pendingRequest.runFraudPreventionHeaderValidation,
      hmrcGrantId,
    );

    await displayResult(result, pendingRequest.periodData, pendingRequest.fillSource);
    hideRequestForm();
    hideStatus();
    window.dispatchEvent(new CustomEvent("bundle-changed"));

    sessionStorage.removeItem("currentActivity");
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
      showStatus(
        window.hmrcOutcomeText(
          error,
          siteText("itsa.quarterly-file-failed-reason", "Failed to file the quarterly update: {reason}", { reason: error.message }),
        ),
        "error",
      );
    }
    showSearchCriteria();
    sessionStorage.removeItem("pendingSelfEmploymentPeriodRequest");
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
  let periodData;
  try {
    periodData = readPeriodData({
      nino: formData.get("nino").replace(/\s+/g, "").toUpperCase(),
      businessId: formData.get("businessId"),
      taxYear: formData.get("taxYear"),
      periodStartDate: formData.get("periodStartDate"),
      periodEndDate: formData.get("periodEndDate"),
      turnover: formData.get("turnover"),
      otherIncome: formData.get("otherIncome"),
      taxTakenOffTradingIncome: formData.get("taxTakenOffTradingIncome"),
      ...Object.fromEntries(
        [...window.selfEmploymentExpenses.EXPENSE_IDS, ...window.selfEmploymentExpenses.DISALLOWABLE_IDS].map((id) => [
          id,
          formData.get(id),
        ]),
      ),
    });
  } catch (error) {
    showStatus(error.message, "error");
    return;
  }
  const testScenario = formData.get("testScenario");
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;

  if (!window.formErrors.requireFields(["nino", "businessId", "taxYear"])) return;

  const isCumulative =
    window.itsaSubmissionModel &&
    window.itsaSubmissionModel.isValidTaxYear(periodData.taxYear) &&
    window.itsaSubmissionModel.resolveItsaSubmissionModel(periodData.taxYear) === "cumulative";

  if (!isCumulative && !window.formErrors.requireFields(["periodStartDate", "periodEndDate"])) return;
  const { requireFill, fillSource: currentFill } = await records;
  if (!requireFill()) return;
  const fillSource = currentFill();
  if (fillSource?.notRefunds) periodData.notRefunds = fillSource.notRefunds;

  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }

  const { openSelfEmploymentCheck, quarterlySections } = await import("../../lib/self-employment-check.js");
  openSelfEmploymentCheck(
    {
      kind: "quarterly",
      form: document.getElementById("selfEmploymentPeriodForm"),
      filed: isCumulative
        ? siteText("itsa.result-filed-year-so-far", "Self-employment figures for the tax year so far")
        : siteText("itsa.result-filed-quarterly", "Self-employment quarterly update"),
      filing: { ...periodData, periodStart: periodData.periodStartDate, periodEnd: periodData.periodEndDate },
      yearSoFar: isCumulative,
      sections: quarterlySections(periodData, fillSource),
      onFile: () => sendCheckedUpdate({ periodData, testScenario, runFraudPreventionHeaderValidation, fillSource }),
    },
    "submitBtn",
    fillSource,
  );
}

// Sends what the person checked, or goes to HMRC's sign-in with it and with the form as it stands.
async function sendCheckedUpdate({ periodData, testScenario, runFraudPreventionHeaderValidation, fillSource }) {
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
      const { formValues } = await import("../../lib/self-employment-check.js");
      const requestData = {
        periodData,
        testScenario,
        runFraudPreventionHeaderValidation,
        fillSource,
        form: formValues(document.getElementById("selfEmploymentPeriodForm")),
      };

      const hmrcAccount = await window.readHmrcAccount();
      const currentActivity = `${location.pathname}`;

      sessionStorage.setItem("oauth_state", state);
      sessionStorage.setItem("pendingSelfEmploymentPeriodRequest", JSON.stringify(requestData));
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

      const result = await submitPeriod(periodData, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId);

      await displayResult(result, periodData, fillSource);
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
        showStatus(
          window.hmrcOutcomeText(
            error,
            siteText("itsa.quarterly-file-failed-reason", "Failed to file the quarterly update: {reason}", { reason: error.message }),
          ),
          "error",
        );
      }
      return "not-filed";
    } finally {
      hideLoading();
    }
  }
}

// One filing at a time: a second press while one is in flight does nothing, and the button is disabled until it settles.
const handleFormSubmission = window.guardOnce(fileQuarterlyUpdate, "submitBtn");

// The result states what HMRC accepted: the period, the business, the figures sent, HMRC's references and
// the stored receipt. HMRC's cumulative model (2025-26 onwards) answers no period ID.
async function displayResult(result, periodData = {}, fillSource = null) {
  const { renderItsaFilingResult, sumOf } = await import("../../lib/itsa-filing-result.js");
  const disallowable = sumOf(periodData.periodDisallowableExpenses);
  renderItsaFilingResult(document.getElementById("selfEmploymentPeriodResults"), {
    heading: siteText("itsa.result-quarterly-filed", "Quarterly update filed"),
    filed:
      result?.model === "cumulative"
        ? siteText("itsa.result-filed-year-so-far", "Self-employment figures for the tax year so far")
        : siteText("itsa.result-filed-quarterly", "Self-employment quarterly update"),
    filing: { ...periodData, periodStart: periodData.periodStartDate, periodEnd: periodData.periodEndDate },
    result,
    figures: [
      { label: siteText("itsa.result-turnover", "Turnover"), amount: periodData.periodIncome?.turnover },
      { label: siteText("itsa.result-other-income", "Other income"), amount: periodData.periodIncome?.other },
      ...(periodData.periodExpenses
        ? [{ label: siteText("itsa.result-expenses", "Expenses"), amount: sumOf(periodData.periodExpenses) }]
        : []),
      ...(disallowable ? [{ label: siteText("itsa.result-disallowable", "Disallowable expenses"), amount: disallowable }] : []),
    ],
    idReference: { label: siteText("itsa.result-period-id", "HMRC period ID"), value: result?.periodId },
  });
  const { showFiledRecords } = await import("../../lib/records-statement.js");
  await showFiledRecords(document.getElementById("selfEmploymentPeriodResults"), fillSource);
}

document.getElementById("toggleSearchCriteriaBtn")?.addEventListener("click", () => {
  showSearchCriteria();
});

document.getElementById("cancelRequestBtn")?.addEventListener("click", () => {
  cancelRequest();
});

document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  const form = document.getElementById("itsaSelfEmploymentPeriodForm");
  const resultsContainer = document.getElementById("selfEmploymentPeriodResults");
  form.reset();
  records.then(({ reset }) => reset());
  document.getElementById("currentTotal").replaceChildren();
  resultsContainer.querySelector(".filing-result")?.remove();
  resultsContainer.style.display = "none";
  showSearchCriteria();
  hideStatus();
});

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

document.getElementById("taxYear").addEventListener("input", updateSubmissionModelUI);
document.getElementById("periodEndDate").addEventListener("input", fillTaxYearFromPeriodEnd);

document.getElementById("loadCurrentTotalBtn")?.addEventListener("click", handleLoadCurrentTotal);

document.getElementById("itsaSelfEmploymentPeriodForm").addEventListener("submit", handleFormSubmission);

document.addEventListener("DOMContentLoaded", function () {
  console.log("JS block started loading: DOMContentLoaded event handler");
  initializePage();
  updateSubmissionModelUI();
  handleOAuthCallback();
  console.log("JS block finished loading: DOMContentLoaded event handler");
});

console.log("JS block finished loading.");

document.getElementById("addTestDataLink").addEventListener("click", (event) => {
  event.preventDefault();
  window.testDataGenerator.populateSelfEmploymentPeriodForm();
});
