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

const PENDING_KEY = "pendingForeignPropertyPeriodRequest";

const figures = window.foreignPropertyPeriodForm.create({
  fhlContainer: document.getElementById("fhlFields"),
  entriesContainer: document.getElementById("foreignEntries"),
});

function isCumulative(taxYear) {
  return (
    window.itsaSubmissionModel.isValidTaxYear(taxYear) && window.itsaSubmissionModel.resolveItsaSubmissionModel(taxYear) === "cumulative"
  );
}

const FORM_FIELDS = ["nino", "businessId", "taxYear", "fromDate", "toDate"];
const reportsAnnually = document.getElementById("reportsAnnually");

// From 2025-26 the figures are the running total for the year so far, a business that reports annually
// sends no dates, and the total that HMRC holds is worth seeing. Up to 2024-25 every period has dates and
// the FHL section is on the page.
function updateSubmissionModelUI() {
  const taxYear = document.getElementById("taxYear").value.trim();
  const cumulative = isCumulative(taxYear);
  figures.setTaxYear(taxYear);
  document.getElementById("reportsAnnuallyGroup").hidden = !cumulative;
  if (!cumulative) reportsAnnually.checked = false;
  ["fromDate", "toDate"].forEach((id) => {
    const input = document.getElementById(id);
    input.disabled = reportsAnnually.checked;
    input.required = !reportsAnnually.checked;
  });
  document.getElementById("periodDates-hint").textContent = cumulative
    ? siteText("itsa.fp-period-dates-hint-cumulative", "Start on 6 April, because the figures are the total for the year so far.")
    : siteText("itsa.se-period-dates-hint", "HMRC identifies this quarter by its start and end date.");
  document.getElementById("cumulativeMoneyNote").style.display = cumulative ? "block" : "none";
  document.getElementById("loadCurrentTotalGroup").style.display = cumulative ? "block" : "none";
}

// Who and what the form names: a business that reports annually has the whole tax year.
function formNow() {
  const taxYear = document.getElementById("taxYear").value.trim();
  const { nino, businessId } = readCriteria();
  const startYear = Number(taxYear.slice(0, 4));
  const dates = reportsAnnually.checked
    ? { periodStart: `${startYear}-04-06`, periodEnd: `${startYear + 1}-04-05` }
    : { periodStart: document.getElementById("fromDate").value, periodEnd: document.getElementById("toDate").value };
  return { nino, businessId, taxYear, ...dates, yearSoFar: isCumulative(taxYear) };
}

const records = window.foreignPropertyRecords.create({
  statement: document.getElementById("recordsStatement"),
  form: formNow,
  onEmpty: figures.empty,
});

// Shows the figures of a fill, and names the ones that HMRC holds and the records do not.
function showFigures(result, fillSource) {
  const notes = records.current()?.route === "hmrc" ? figures.heldByHmrcAlone(result.entries) : [];
  figures.show(result);
  records.showFill(fillSource);
  return notes;
}

// What the form holds, for a person who comes back from HMRC's sign-in.
function keptForm() {
  return {
    fields: Object.fromEntries(FORM_FIELDS.map((id) => [id, document.getElementById(id).value])),
    annually: reportsAnnually.checked,
    figures: figures.snapshot(),
    fill: records.current(),
  };
}

function restoreForm(kept) {
  if (!kept) return;
  Object.entries(kept.fields).forEach(([id, value]) => {
    document.getElementById(id).value = value;
  });
  reportsAnnually.checked = kept.annually;
  updateSubmissionModelUI();
  figures.restore(kept.figures);
  records.restore(kept.fill);
}

function hideRequestForm() {
  document.getElementById("foreignPropertyPeriodForm").style.display = "none";
}

function showSearchCriteria() {
  document.getElementById("foreignPropertyPeriodForm").style.display = "";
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
    testScenario: document.getElementById("testScenario")?.value || null,
    runFraudPreventionHeaderValidation: document.getElementById("runFraudPreventionHeaderValidation")?.checked || false,
  };
}

// HMRC's retrieve is not stateful in the sandbox: with no Gov-Test-Scenario it answers not-found.
// A synthetic account without a chosen scenario sends the named one for the tax year's model.
async function loadCurrentTotal(criteria, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const scenario = window.resolveSyntheticTestScenario(
    criteria.testScenario,
    await window.readHmrcAccount(),
    "FOREIGN_PROPERTY_FULL_EXPENSES",
  );
  const summary = await window.getForeignPropertyPeriod(
    criteria,
    hmrcGrantId,
    govClientHeaders,
    criteria.runFraudPreventionHeaderValidation,
    scenario,
  );
  const { foreignPropertyNames } = await import("../../lib/foreign-property-names.js");
  figures.showHmrc(summary, await foreignPropertyNames(criteria, hmrcGrantId, govClientHeaders));
  records.showHmrc();
}

async function sendPeriod(request, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const { criteria, period } = request;
  const send = isCumulative(criteria.taxYear) ? window.putForeignPropertyPeriod : window.postForeignPropertyPeriod;
  return (await send(period, hmrcGrantId, govClientHeaders, criteria.runFraudPreventionHeaderValidation, criteria.testScenario)) || {};
}

// The result states what HMRC accepted: the period, the business, the figures sent, HMRC's references and
// the stored receipt. HMRC's cumulative model (2025-26 onwards) answers no submission ID.
function filedWords(cumulative) {
  return cumulative
    ? siteText("itsa.result-filed-foreign-property-year-so-far", "Foreign property figures for the tax year so far")
    : siteText("itsa.result-filed-foreign-property-quarterly", "Foreign property quarterly update");
}

async function displayResult(result, period = {}) {
  const { renderItsaFilingResult, propertyFigures } = await import("../../lib/itsa-filing-result.js");
  renderItsaFilingResult(document.getElementById("foreignPropertyPeriodResults"), {
    heading: siteText("itsa.result-quarterly-filed", "Quarterly update filed"),
    filed: filedWords(Boolean(period.foreignProperty)),
    filing: { ...period, periodStart: period.fromDate, periodEnd: period.toDate },
    result,
    figures: propertyFigures([period.foreignFhlEea, ...(period.foreignNonFhlProperty || []), ...(period.foreignProperty || [])]),
    idReference: { label: siteText("itsa.result-submission-id", "HMRC submission ID"), value: result?.submissionId },
  });
}

async function runRequest(request, hmrcGrantId) {
  try {
    showLoading();
    hideStatus();
    if (request.action === "loadTotal") {
      showStatus(siteText("itsa.fp-loading-total", "Loading the current total..."), "info");
      await loadCurrentTotal(request.criteria, hmrcGrantId);
      hideStatus();
      showStatus(
        siteText("itsa.uk-current-total-applied", "Loaded your current year-to-date total from HMRC. Load your records to replace it."),
        "info",
      );
    } else {
      const result = await window.fileWithHmrc(
        {
          sending: siteText("itsa-fp-period.narrate-sending", "Sending the foreign property update to HMRC..."),
          notSent: siteText("itsa-fp-period.failure-not-sent", "HMRC has not got the foreign property update."),
          answers: siteText("ct.failure-answers-in-form", "Your answers are still in this form."),
        },
        () => sendPeriod(request, hmrcGrantId),
      );
      await displayResult(result, request.period);
      hideRequestForm();
      hideStatus();
      window.dispatchEvent(new CustomEvent("bundle-changed"));
      return "filed";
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
    } else if (error.status === 404 && request.action === "loadTotal") {
      showStatus(
        siteText(
          "itsa.uk-current-total-none",
          "HMRC has no total on file yet for this tax year. Fill the figures for the year so far from your records.",
        ),
        "info",
      );
    } else if (error.status === 403 && error.reason === "tokens_exhausted") {
      hideStatus();
      window.SubmissionCost?.refresh();
    } else if (!told) {
      showStatus(window.hmrcOutcomeText(error, siteText("itsa.failed", "Failed: {reason}", { reason: error.message })), "error");
    }
    return "not-filed";
  } finally {
    hideLoading();
  }
}

// Answers what became of the request: "filed", "leaving" for HMRC's sign-in, or "not-filed".
async function ensureAuthorizedThen(request) {
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return "not-filed";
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
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ ...request, kept: keptForm() }));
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
  restoreForm(pending.kept);
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  await runRequest(pending, hmrcGrantId);
}

function loadProblems() {
  return window.formErrors.requireFields(["nino", "businessId", "taxYear"]);
}

async function handleLoadCurrentTotal() {
  if (!loadProblems()) return;
  await ensureAuthorizedThen({ action: "loadTotal", criteria: readCriteria() });
}

// The person checks the figures against their records before anything goes to HMRC.
async function openCheckPage(event) {
  event.preventDefault();
  const dates = reportsAnnually.checked ? [] : ["fromDate", "toDate"];
  if (!window.formErrors.requireFields(["nino", "businessId", "taxYear", ...dates])) return;
  if (window.formErrors.reportMoneyProblems()) return;
  const { foreignFhlEea, entries } = figures.read();
  // The holiday lettings of 2024-25 and before are typed, so a landlord with no other property abroad has no book to load.
  const holidayLetsAlone = Boolean(foreignFhlEea) && entries.length === 0;
  const problems = holidayLetsAlone ? [] : records.problems();
  if (problems.length > 0) {
    window.formErrors.showFormErrors(problems);
    return;
  }
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  const criteria = readCriteria();
  const cumulative = isCumulative(criteria.taxYear);
  const period = { nino: criteria.nino, businessId: criteria.businessId, taxYear: criteria.taxYear };
  if (!reportsAnnually.checked) {
    period.fromDate = document.getElementById("fromDate").value;
    period.toDate = document.getElementById("toDate").value;
  }
  if (cumulative) period.foreignProperty = entries;
  else {
    if (foreignFhlEea) period.foreignFhlEea = foreignFhlEea;
    if (entries.length > 0) period.foreignNonFhlProperty = entries;
  }
  const { showItsaCheckPage } = await import("../../lib/itsa-check-page.js");
  const { records: file, businessName } = records.forCheck();
  showItsaCheckPage(document.getElementById("checkPage"), {
    kind: "quarterly",
    form: document.getElementById("foreignPropertyPeriodForm"),
    filed: filedWords(cumulative),
    filing: { ...period, businessName, periodStart: period.fromDate, periodEnd: period.toDate },
    yearSoFar: cumulative,
    records: file,
    sections: figures.checkSections(),
    onFile: () => ensureAuthorizedThen({ action: "submit", criteria, period }),
  });
}

document.getElementById("toggleSearchCriteriaBtn")?.addEventListener("click", showSearchCriteria);

document.getElementById("cancelRequestBtn")?.addEventListener("click", () => {
  clearHeldRequest();
  showSearchCriteria();
  document.getElementById("foreignPropertyPeriodResults").style.display = "none";
  hideStatus();
});

document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  document.getElementById("itsaForeignPropertyPeriodForm").reset();
  figures.reset();
  records.empty();
  window.booksImport.forgetBook();
  document.getElementById("foreignPropertyPeriodResults").querySelector(".filing-result")?.remove();
  document.getElementById("foreignPropertyPeriodResults").style.display = "none";
  updateSubmissionModelUI();
  showSearchCriteria();
  hideStatus();
});

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

records.watch([...FORM_FIELDS, "reportsAnnually"], updateSubmissionModelUI);
document.getElementById("loadCurrentTotalBtn").addEventListener("click", handleLoadCurrentTotal);
document.getElementById("itsaForeignPropertyPeriodForm").addEventListener("submit", openCheckPage);

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  updateSubmissionModelUI();
  continueAfterOAuth();
});

window.booksImport.mount(document.getElementById("booksImport"), {
  kind: "foreign-property",
  form: formNow,
  labelOf: window.foreignPropertyFields.labelOf,
  show: showFigures,
  offerNil: (nil, fillSource) => records.offerNil(() => showFigures(nil, fillSource)),
  onRefused: records.emptyRefused,
  setPeriod: ({ taxYear, periodStart, periodEnd }) => {
    document.getElementById("taxYear").value = taxYear;
    document.getElementById("fromDate").value = periodStart;
    document.getElementById("toDate").value = periodEnd;
    reportsAnnually.checked = false;
    updateSubmissionModelUI();
  },
});

document.getElementById("addTestDataLink").addEventListener("click", (event) => {
  event.preventDefault();
  window.testDataGenerator.populateForeignPropertyPeriodForm();
  updateSubmissionModelUI();
});
