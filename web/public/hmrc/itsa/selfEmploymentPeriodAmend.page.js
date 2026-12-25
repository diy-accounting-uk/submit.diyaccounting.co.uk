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
window.CarriedIdentifiers.bind("periodId", document.getElementById("periodId"));

window.selfEmploymentExpenses.mountFields(document.getElementById("expenseFields"));

function isCumulativeYear() {
  const model = window.itsaSubmissionModel;
  const taxYear = document.getElementById("taxYear").value.trim();
  return Boolean(model?.isValidTaxYear(taxYear)) && model.resolveItsaSubmissionModel(taxYear) === "cumulative";
}

// HMRC names a period by its first and last day, as in 2023-04-06_2023-07-05.
function periodEnd() {
  if (isCumulativeYear()) return document.getElementById("periodEndDate").value;
  return document.getElementById("periodId").value.trim().split("_")[1] ?? "";
}

// The figures come from the person's records: the card, the read-only fields and where the figures came from.
const records = import("../../lib/self-employment-records.js").then(({ mountPeriodRecords }) => mountPeriodRecords({ periodEnd }));

// In a cumulative year (2025-26 onwards) there is no periodId to address - the PUT
// amends the year's one running total - so the field is hidden and not required, the
// money labels read as totals, the last day the total covers is asked for, and there is
// a current total to compare the records with. Below the boundary every field behaves as it always has.
function updateSubmissionModelUI() {
  const periodIdGroup = document.getElementById("periodIdGroup");
  const periodIdInput = document.getElementById("periodId");
  const cumulativeMoneyNote = document.getElementById("cumulativeMoneyNote");
  const turnoverHint = document.getElementById("turnover-hint");
  const loadCurrentTotalGroup = document.getElementById("loadCurrentTotalGroup");

  const isCumulative = isCumulativeYear();

  document.getElementById("periodEndGroup").style.display = isCumulative ? "block" : "none";
  periodIdGroup.style.display = isCumulative ? "none" : "block";
  periodIdInput.required = !isCumulative;

  cumulativeMoneyNote.style.display = isCumulative ? "block" : "none";
  const { EXPENSE_IDS, DISALLOWABLE_IDS } = window.selfEmploymentExpenses;
  ["turnover", "otherIncome", "taxTakenOffTradingIncome", ...EXPENSE_IDS, ...DISALLOWABLE_IDS].forEach((fieldId) => {
    const label = document.querySelector(`label[for="${fieldId}"]`);
    if (!label) return;
    const baseText = label.dataset.baseLabel || label.textContent;
    label.dataset.baseLabel = baseText;
    label.textContent = isCumulative ? siteText("itsa.year-to-date-label", "{label} (year to date)", { label: baseText }) : baseText;
  });
  turnoverHint.textContent = isCumulative
    ? siteText("itsa-se-amend.turnover-hint-cumulative", "The corrected total turnover for the tax year so far.")
    : siteText("itsa-se-amend.turnover-hint", "The corrected takings, fees, sales or money earned by the business for this period.");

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
  }
}

function showSearchCriteria() {
  document.getElementById("periodAmendForm").style.display = "";
  const container = document.getElementById("searchCriteriaContainer");
  const toggleBtn = document.getElementById("toggleSearchCriteriaBtn");
  const cancelBtn = document.getElementById("cancelRequestBtn");
  if (container && toggleBtn) {
    container.style.display = "block";
    toggleBtn.style.display = "none";
    if (cancelBtn) cancelBtn.style.display = "none";
  }
}

function cancelRequest() {
  sessionStorage.removeItem("pendingSelfEmploymentPeriodAmendRequest");
  window.hmrcScopeCheck.clearHmrcToken();
  sessionStorage.removeItem("oauth_state");
  sessionStorage.removeItem("currentActivity");

  showSearchCriteria();
  document.getElementById("periodAmendResults").style.display = "none";
  hideStatus();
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
  const pendingRequest = JSON.parse(sessionStorage.getItem("pendingSelfEmploymentPeriodAmendRequest") || "null");
  if (!pendingRequest) return;
  sessionStorage.removeItem("pendingSelfEmploymentPeriodAmendRequest");
  await putFormBack(pendingRequest);
}

function handleOAuthCallback() {
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  if (!hmrcGrantId) {
    putFormBackWithoutGrant();
    return;
  }
  if (sessionStorage.getItem("pendingSelfEmploymentLoadTotalRequest")) {
    continueLoadCurrentTotal();
  } else {
    continuePeriodAmend();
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
      showStatus(siteText("itsa-se-amend.current-total-none", "HMRC has no total on file yet for this tax year."), "info");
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
        showStatus(siteText("itsa-se-amend.current-total-none", "HMRC has no total on file yet for this tax year."), "info");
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

function readAmendData(source, fillSource) {
  const expenses = window.selfEmploymentExpenses.buildPeriodExpenses((id) => source[id], window.parseMoneyInput);
  if (expenses.problem) throw new Error(expenses.problem);
  const taxTakenOffTradingIncome = window.parseMoneyInput(source.taxTakenOffTradingIncome);
  return {
    nino: (source.nino || "").replace(/\s+/g, "").toUpperCase(),
    businessId: (source.businessId || "").trim(),
    taxYear: (source.taxYear || "").trim(),
    periodId: (source.periodId || "").trim() || undefined,
    // The corrected running total of a quarter names the period it covers; that of a whole year names none.
    ...(source.periodEndDate ? { periodStartDate: fillSource?.periodStart, periodEndDate: source.periodEndDate } : {}),
    periodIncome: {
      turnover: window.parseMoneyInput(source.turnover) ?? 0,
      other: window.parseMoneyInput(source.otherIncome) ?? 0,
      ...(taxTakenOffTradingIncome === null ? {} : { taxTakenOffTradingIncome }),
    },
    periodExpenses: expenses.periodExpenses,
    periodDisallowableExpenses: expenses.periodDisallowableExpenses,
    ...(fillSource?.notRefunds ? { notRefunds: fillSource.notRefunds } : {}),
  };
}

// What the page says while it sends the amendment, and what a failure leaves behind.
function amendWords() {
  return {
    sending: siteText("itsa.narrate-sending-amendment", "Sending the amended period summary to HMRC..."),
    notSent: siteText("itsa.failure-not-sent-amendment", "HMRC has not got the amendment; the period summary it holds is unchanged."),
    answers: siteText("itsa.failure-answers-form", "Your figures are still in the form."),
  };
}

async function amendPeriod(amendData, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
  return window.fileWithHmrc(amendWords(), () => sendAmendment(amendData, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId));
}

async function sendAmendment(amendData, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId) {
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

  const response = await window.authorizedFetch("/api/v1/hmrc/itsa/self-employment/period", {
    method: "PUT",
    headers: {
      ...requestHeaders,
      "x-wait-time-ms": "0",
    },
    body: JSON.stringify({ ...amendData, runFraudPreventionHeaderValidation }),
    pollPendingMessage: siteText("widget.still-processing", "Still processing..."),
    pollSuccessMessage: siteText("itsa.period-amended", "Period summary amended."),
    pollErrorMessage: siteText("itsa.period-amend-failed", "Failed to amend the period summary."),
    ...window.hmrcWritePollOptions(),
  });

  const result = await response.json();
  if (!response.ok) {
    throw window.hmrcRequestFailure(
      hmrcErrorMessage(result, siteText("itsa.period-amend-failed-fallback", "Failed to amend the period summary")),
      response,
      result,
    );
  }
  return result;
}

async function continuePeriodAmend() {
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    const pendingRequest = JSON.parse(sessionStorage.getItem("pendingSelfEmploymentPeriodAmendRequest") || "null");

    if (!pendingRequest) return;

    await putFormBack(pendingRequest);
    if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem("pendingSelfEmploymentPeriodAmendRequest");
      window.EntitlementStatus.showPassNeeded("hmrc");
      return;
    }

    hideSearchCriteria();
    showLoading();
    hideStatus();

    const result = await amendPeriod(
      pendingRequest.amendData,
      pendingRequest.testScenario,
      pendingRequest.runFraudPreventionHeaderValidation,
      hmrcGrantId,
    );

    await displayResult(result, pendingRequest.amendData, pendingRequest.fillSource);
    hideStatus();
    window.dispatchEvent(new CustomEvent("bundle-changed"));

    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("pendingSelfEmploymentPeriodAmendRequest");
    sessionStorage.removeItem("oauth_state");
  } catch (error) {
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
          siteText("itsa.period-amend-failed-reason", "Failed to amend the period summary: {reason}", { reason: error.message }),
        ),
        "error",
      );
    }
    showSearchCriteria();
    sessionStorage.removeItem("pendingSelfEmploymentPeriodAmendRequest");
    // A refusal by our own entitlement check leaves the HMRC grant good for the retry after a pass.
    if (!refusedForNoPass) window.hmrcScopeCheck.clearHmrcToken();
    sessionStorage.removeItem("oauth_state");
    sessionStorage.removeItem("currentActivity");
  } finally {
    hideLoading();
  }
}

async function fileAmendment(event) {
  event.preventDefault();

  if (window.formErrors.reportMoneyProblems()) return;

  const formData = new FormData(event.target);
  const testScenario = formData.get("testScenario");
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;

  if (!window.formErrors.requireFields(["nino", "businessId", "taxYear"])) return;
  if (!isCumulativeYear() && !window.formErrors.requireFields(["periodId"])) return;
  const { requireFill, fillSource: currentFill } = await records;
  if (!requireFill()) return;
  const fillSource = currentFill();
  let amendData;
  try {
    // The field of the other model is out of sight and can hold a value from an earlier choice of year.
    const { periodId, periodEndDate, ...figures } = Object.fromEntries(formData);
    amendData = readAmendData({ ...figures, ...(isCumulativeYear() ? { periodEndDate } : { periodId }) }, fillSource);
  } catch (error) {
    showStatus(error.message, "error");
    return;
  }

  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }

  const { openSelfEmploymentCheck, quarterlySections } = await import("../../lib/self-employment-check.js");
  openSelfEmploymentCheck(
    {
      kind: "amend",
      form: document.getElementById("periodAmendForm"),
      filed: isCumulativeYear()
        ? siteText("itsa.result-filed-year-so-far", "Self-employment figures for the tax year so far")
        : siteText("itsa.result-filed-se-amendment", "Self-employment period summary, amended"),
      filing: { ...amendData, periodStart: fillSource?.periodStart, periodEnd: fillSource?.periodEnd },
      yearSoFar: isCumulativeYear(),
      sections: quarterlySections(amendData, fillSource),
      onFile: () => sendCheckedAmendment({ amendData, testScenario, runFraudPreventionHeaderValidation, fillSource }),
    },
    "submitBtn",
    fillSource,
  );
}

// Sends what the person checked, or goes to HMRC's sign-in with it and with the form as it stands.
async function sendCheckedAmendment({ amendData, testScenario, runFraudPreventionHeaderValidation, fillSource }) {
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  const scopeSufficient = hmrcGrantId && window.hmrcScopeCheck ? await window.hmrcScopeCheck.isTokenSufficient() : !!hmrcGrantId;

  if (!scopeSufficient) {
    if (hmrcGrantId) {
      if (window.hmrcScopeCheck) window.hmrcScopeCheck.clearHmrcToken();
    }
    try {
      showLoading();
      showStatus(siteText("widget.hmrc-auth-starting", "Initiating HMRC authentication..."), "info");

      const state = generateRandomState();
      const { formValues } = await import("../../lib/self-employment-check.js");
      const requestData = {
        amendData,
        testScenario,
        runFraudPreventionHeaderValidation,
        fillSource,
        form: formValues(document.getElementById("periodAmendForm")),
      };

      const hmrcAccount = await window.readHmrcAccount();
      const currentActivity = `${location.pathname}`;

      sessionStorage.setItem("oauth_state", state);
      sessionStorage.setItem("pendingSelfEmploymentPeriodAmendRequest", JSON.stringify(requestData));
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
      showStatus(siteText("widget.hmrc-auth-failed", "Authentication failed: {reason}", { reason: error.message }), "error");
      hideLoading();
      return "not-filed";
    }
  } else {
    try {
      showLoading();
      hideStatus();

      const result = await amendPeriod(amendData, testScenario, runFraudPreventionHeaderValidation, hmrcGrantId);

      await displayResult(result, amendData, fillSource);
      hideStatus();
      window.dispatchEvent(new CustomEvent("bundle-changed"));
      return "filed";
    } catch (error) {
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
            siteText("itsa.period-amend-failed-reason", "Failed to amend the period summary: {reason}", { reason: error.message }),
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
const handleFormSubmission = window.guardOnce(fileAmendment, "submitBtn");

// The result states what HMRC accepted: the business, the period amended, the figures sent, HMRC's references
// and the stored receipt. HMRC's cumulative model (2025-26 onwards) amends the year's running total.
async function displayResult(result, amendData = {}, fillSource = null) {
  const { renderItsaFilingResult, sumOf } = await import("../../lib/itsa-filing-result.js");
  const disallowable = sumOf(amendData.periodDisallowableExpenses);
  renderItsaFilingResult(document.getElementById("periodAmendResults"), {
    heading: siteText("itsa.result-period-amended", "Period summary amended"),
    filed: amendData.periodId
      ? siteText("itsa.result-filed-se-amendment", "Self-employment period summary, amended")
      : siteText("itsa.result-filed-year-so-far", "Self-employment figures for the tax year so far"),
    filing: { ...amendData, periodStart: amendData.periodStartDate, periodEnd: amendData.periodEndDate },
    result,
    figures: [
      { label: siteText("itsa.result-turnover", "Turnover"), amount: amendData.periodIncome?.turnover },
      { label: siteText("itsa.result-other-income", "Other income"), amount: amendData.periodIncome?.other },
      ...(amendData.periodExpenses
        ? [{ label: siteText("itsa.result-expenses", "Expenses"), amount: sumOf(amendData.periodExpenses) }]
        : []),
      ...(disallowable ? [{ label: siteText("itsa.result-disallowable", "Disallowable expenses"), amount: disallowable }] : []),
    ],
    idReference: { label: siteText("itsa.result-period-id", "HMRC period ID"), value: amendData.periodId },
  });
  const { showFiledRecords } = await import("../../lib/records-statement.js");
  await showFiledRecords(document.getElementById("periodAmendResults"), fillSource);
  document.getElementById("periodAmendForm").style.display = "none";
}

document.getElementById("toggleSearchCriteriaBtn")?.addEventListener("click", () => {
  showSearchCriteria();
});

document.getElementById("cancelRequestBtn")?.addEventListener("click", () => {
  cancelRequest();
});

document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  const form = document.getElementById("itsaSelfEmploymentPeriodAmendForm");
  const resultsContainer = document.getElementById("periodAmendResults");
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

document.getElementById("loadCurrentTotalBtn")?.addEventListener("click", handleLoadCurrentTotal);

document.getElementById("itsaSelfEmploymentPeriodAmendForm").addEventListener("submit", handleFormSubmission);

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  updateSubmissionModelUI();
  handleOAuthCallback();
});
