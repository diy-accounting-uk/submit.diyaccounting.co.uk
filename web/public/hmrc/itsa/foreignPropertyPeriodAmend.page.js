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

// From 2025-26 there is no submission ID to address, because the amendment replaces the year's
// running total. Up to 2024-25 the FHL section is on the page.
function updateSubmissionModelUI() {
  const taxYear = document.getElementById("taxYear").value.trim();
  const cumulative = isCumulative(taxYear);
  figures.setTaxYear(taxYear);
  document.getElementById("submissionIdGroup").style.display = cumulative ? "none" : "block";
  document.getElementById("submissionId").required = !cumulative;
  document.getElementById("cumulativeMoneyNote").style.display = cumulative ? "block" : "none";
  document.getElementById("loadHint").textContent = cumulative
    ? siteText(
        "itsa-fp-amend.load-hint-cumulative",
        "Load the current total HMRC holds for the year, then load your corrected records to replace it.",
      )
    : siteText(
        "itsa-fp-amend.load-hint",
        "Load the period HMRC holds for this submission ID, then load your corrected records to replace it.",
      );
}

const FORM_FIELDS = ["nino", "businessId", "taxYear", "submissionId"];
// The dates of the period that HMRC holds, once it is loaded: the corrected figures are for that period and no other.
let heldPeriod = null;

function formNow() {
  const { nino, businessId, taxYear, submissionId } = readCriteria();
  const now = { nino, businessId, taxYear, submissionId };
  if (!heldPeriod) {
    return {
      ...now,
      notReady: siteText(
        "itsa.fp-amend-load-first",
        "Load the period from HMRC first, so that your records fill the same dates. Then choose your file again.",
      ),
    };
  }
  return { ...now, ...heldPeriod, yearSoFar: isCumulative(taxYear) };
}

const records = window.foreignPropertyRecords.create({
  statement: document.getElementById("recordsStatement"),
  form: formNow,
  onEmpty: figures.empty,
});

function showFigures(result, fillSource) {
  const notes = records.current()?.route === "hmrc" ? figures.heldByHmrcAlone(result.entries) : [];
  figures.show(result);
  records.showFill(fillSource);
  hideStatus();
  return notes;
}

// What the form holds, for a person who comes back from HMRC's sign-in.
function keptForm() {
  return {
    fields: Object.fromEntries(FORM_FIELDS.map((id) => [id, document.getElementById(id).value])),
    heldPeriod,
    figures: figures.snapshot(),
    fill: records.current(),
  };
}

function restoreForm(kept) {
  if (!kept) return;
  Object.entries(kept.fields).forEach(([id, value]) => {
    document.getElementById(id).value = value;
  });
  heldPeriod = kept.heldPeriod;
  updateSubmissionModelUI();
  figures.restore(kept.figures);
  records.restore(kept.fill);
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

// HMRC's retrieve is not stateful in the sandbox: with no Gov-Test-Scenario it answers not-found.
// A synthetic account without a chosen scenario sends the named one for the tax year's model.
async function loadFromHmrc(criteria, hmrcGrantId) {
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
  const { foreignPropertyNames } = await import("../../lib/foreign-property-names.js");
  const names = await foreignPropertyNames(criteria, hmrcGrantId, govClientHeaders);
  // A business that reports annually sent no dates, so its period is the whole tax year.
  const startYear = Number(criteria.taxYear.slice(0, 4));
  heldPeriod = {
    periodStart: summary.fromDate ?? `${startYear}-04-06`,
    periodEnd: summary.toDate ?? `${startYear + 1}-04-05`,
    sentDates: summary.fromDate && summary.toDate ? { fromDate: summary.fromDate, toDate: summary.toDate } : {},
  };
  figures.showHmrc(summary, names);
  records.showHmrc();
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
      await loadFromHmrc(request.criteria, hmrcGrantId);
      hideStatus();
      showStatus(siteText("itsa.fp-amend-period-loaded", "Loaded the period that HMRC holds."), "info");
    } else {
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
    } else if (error.status === 404 && request.action === "load") {
      showStatus(siteText("itsa-fp-amend.no-period", "HMRC holds no period summary for these details."), "info");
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

function requiredFields() {
  const cumulative = isCumulative(document.getElementById("taxYear").value.trim());
  return ["nino", "businessId", "taxYear"].concat(cumulative ? [] : ["submissionId"]);
}

async function handleLoad() {
  if (!window.formErrors.requireFields(requiredFields())) return;
  await ensureAuthorizedThen({ action: "load", criteria: readCriteria() });
}

// The person checks the corrected figures against their records before anything goes to HMRC.
async function openCheckPage(event) {
  event.preventDefault();
  if (!window.formErrors.requireFields(requiredFields())) return;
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
  if (cumulative) Object.assign(period, heldPeriod.sentDates, { foreignProperty: entries });
  else {
    period.submissionId = criteria.submissionId;
    if (foreignFhlEea) period.foreignFhlEea = foreignFhlEea;
    if (entries.length > 0) period.foreignNonFhlProperty = entries;
  }
  const { showItsaCheckPage } = await import("../../lib/itsa-check-page.js");
  const { records: file, businessName } = records.forCheck();
  showItsaCheckPage(document.getElementById("checkPage"), {
    kind: "amend",
    form: document.getElementById("periodAmendForm"),
    filed: filedWords(cumulative),
    filing: { ...period, businessName, periodStart: heldPeriod?.periodStart, periodEnd: heldPeriod?.periodEnd },
    yearSoFar: cumulative,
    records: file,
    sections: figures.checkSections(),
    onFile: () => ensureAuthorizedThen({ action: "submit", criteria, period }),
  });
}

// The result states what HMRC accepted: the business, the submission amended, the figures sent, HMRC's
// references and the stored receipt. HMRC's cumulative model (2025-26 onwards) amends the year's running total.
function filedWords(cumulative) {
  return cumulative
    ? siteText("itsa.result-filed-foreign-property-year-so-far", "Foreign property figures for the tax year so far")
    : siteText("itsa.result-filed-foreign-property-amendment", "Foreign property period summary, amended");
}

async function displayResult(result, period = {}) {
  const { renderItsaFilingResult, propertyFigures } = await import("../../lib/itsa-filing-result.js");
  renderItsaFilingResult(document.getElementById("periodAmendResults"), {
    heading: siteText("itsa.result-period-amended", "Period summary amended"),
    filed: filedWords(Boolean(period.foreignProperty)),
    filing: { ...period, periodStart: heldPeriod?.periodStart, periodEnd: heldPeriod?.periodEnd },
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
  heldPeriod = null;
  figures.reset();
  records.empty();
  window.booksImport.forgetBook();
  document.getElementById("periodAmendResults").querySelector(".filing-result")?.remove();
  document.getElementById("periodAmendResults").style.display = "none";
  updateSubmissionModelUI();
  showSearchCriteria();
  hideStatus();
});

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

FORM_FIELDS.forEach((id) =>
  document.getElementById(id).addEventListener("change", () => {
    heldPeriod = null;
  }),
);
records.watch(FORM_FIELDS, updateSubmissionModelUI);
document.getElementById("loadBtn").addEventListener("click", handleLoad);
document.getElementById("itsaForeignPropertyPeriodAmendForm").addEventListener("submit", openCheckPage);

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  updateSubmissionModelUI();
  continueAfterOAuth();
});

window.booksImport.mount(document.getElementById("booksImport"), {
  kind: "foreign-property-amend",
  form: formNow,
  labelOf: window.foreignPropertyFields.labelOf,
  show: showFigures,
  offerNil: (nil, fillSource) => records.offerNil(() => showFigures(nil, fillSource)),
  onRefused: records.emptyRefused,
});
