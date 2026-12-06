// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// page-chrome.js gives the text in the reader's language; without it (in a unit test) the English stands.
const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

window.CarriedIdentifiers.bind("nino", document.getElementById("nino"));

// The picked business travels as a businessId/typeOfBusiness pair, stored under this
// sessionStorage key, so every page a numbered step links to can read the same pick
// without the customer re-selecting it. Nothing here is guessed - the type always comes
// from what HMRC's own Business Details answer said for that businessId.
const PICKED_BUSINESS_KEY = "itsaPickedBusiness";

// A quarterly update, its amendment and the final declaration are the only writes that
// spend a token (D6/D8 in the plan). One quarterly update costs 1 token, HMRC issues four
// obligations a year per business, and one final declaration covers the whole return
// regardless of how many businesses it carries.
const TOKENS_PER_BUSINESS_YEAR = 4;
const FINAL_DECLARATION_TOKENS = 1;

function initializePage() {
  window.showHmrcStatusForService(
    siteText(
      "itsa.status-sandbox-text",
      "This runs against HMRC's sandbox. Nothing you send reaches your real HMRC record. Production waits on HMRC's recognition of our software after its 2027 update.",
    ),
  );
  window.showSyntheticIndicatorForAccount();

  // Restore a business picked earlier in this session, so returning to the dashboard
  // does not lose the pick or reset every step link back to self-employment.
  const stored = readPickedBusiness();
  if (stored) {
    applyPickedBusinessToLinks(stored);
  }
}

function readPickedBusiness() {
  try {
    return JSON.parse(sessionStorage.getItem(PICKED_BUSINESS_KEY) || "null");
  } catch {
    return null;
  }
}

// The dated and cumulative self-employment models share one page family; UK property and
// foreign property each have their own. Any other HMRC business type has no page family here,
// so a pick of that type hides the step 3 to 8 links and shows the diversion note instead of
// routing to a family.
const STEP_LINK_IDS = ["step3Link", "step4Link", "step5Link", "step6Link", "step7Link", "step8Link"];

const STEP_PAGES = {
  "self-employment": [
    "selfEmploymentPeriod.html",
    "selfEmploymentPeriods.html",
    "selfEmploymentPeriodView.html",
    "selfEmploymentPeriodAmend.html",
    "annualSubmission.html",
    "adjustments.html",
  ],
  "uk-property": [
    "ukPropertyPeriod.html",
    "ukPropertyPeriods.html",
    "ukPropertyPeriodView.html",
    "ukPropertyPeriodAmend.html",
    "ukPropertyAnnualSubmission.html",
    "ukPropertyAdjustments.html",
  ],
  "foreign-property": [
    "foreignPropertyPeriod.html",
    "foreignPropertyPeriods.html",
    "foreignPropertyPeriodView.html",
    "foreignPropertyPeriodAmend.html",
    "foreignPropertyAnnualSubmission.html",
    "foreignPropertyAdjustments.html",
  ],
};

function listedBusinessNeedsDiversion() {
  return Array.from(document.querySelectorAll('#businessPickerList input[name="pickedBusiness"]')).some(
    (radio) => !STEP_PAGES[radio.dataset.typeOfBusiness],
  );
}

function applyPickedBusinessToLinks(business) {
  if (business && business.businessId) window.CarriedIdentifiers.remember("businessId", business.businessId);
  const typeOfBusiness = business && business.typeOfBusiness;
  const pickedNeedsDiversion = !!typeOfBusiness && !STEP_PAGES[typeOfBusiness];

  STEP_LINK_IDS.forEach((id) => {
    document.getElementById(id).closest(".dashboard-step").style.display = pickedNeedsDiversion ? "none" : "";
  });
  document.getElementById("otherBusinessDiversionNote").style.display =
    pickedNeedsDiversion || listedBusinessNeedsDiversion() ? "block" : "none";

  if (pickedNeedsDiversion) return;

  const pages = STEP_PAGES[typeOfBusiness] || STEP_PAGES["self-employment"];
  STEP_LINK_IDS.forEach((id, index) => {
    document.getElementById(id).href = pages[index];
  });
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// The year's token cost is counted from the businesses HMRC listed, before the customer
// spends anything: each business's four quarterly updates, plus one final declaration for
// the whole return. The annual submission, the adjustable summary, losses and claims and
// tax liability adjustments are all free (D1/D8), so they add nothing here.
function displayBusinessPicker(businesses) {
  const list = document.getElementById("businessPickerList");
  const costLine = document.getElementById("yearTokenCost");

  if (!businesses || businesses.length === 0) {
    list.replaceChildren(
      el("p", "no-data", siteText("itsa.no-businesses-found", "No businesses found for the specified National Insurance number.")),
    );
    costLine.textContent = "";
    document.getElementById("businessPickerResults").style.display = "block";
    return;
  }

  const stored = readPickedBusiness();
  list.replaceChildren(
    ...businesses.map((business, index) => {
      const checked = stored && stored.businessId === business.businessId ? true : index === 0 && !stored;
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "pickedBusiness";
      radio.id = `business-${index}`;
      radio.value = business.businessId ?? "";
      radio.dataset.typeOfBusiness = business.typeOfBusiness ?? "";
      if (checked) radio.setAttribute("checked", "");
      const label = el(
        "label",
        "",
        `${business.tradingName || business.typeOfBusiness || ""} (${business.typeOfBusiness ?? ""}, ${business.businessId ?? ""})`,
      );
      label.htmlFor = `business-${index}`;
      const option = el("div", "choice");
      option.append(radio, label);
      return option;
    }),
  );

  const yearTokens = businesses.length * TOKENS_PER_BUSINESS_YEAR + FINAL_DECLARATION_TOKENS;
  const costValues = { tokens: yearTokens, count: businesses.length, each: TOKENS_PER_BUSINESS_YEAR, final: FINAL_DECLARATION_TOKENS };
  costLine.textContent =
    businesses.length === 1
      ? siteText(
          "itsa-dashboard.year-cost-one",
          "This year costs {tokens} tokens for the {count} business HMRC listed: {each} per business for the quarterly updates, plus {final} for the final declaration.",
          costValues,
        )
      : siteText(
          "itsa-dashboard.year-cost-many",
          "This year costs {tokens} tokens for the {count} businesses HMRC listed: {each} per business for the quarterly updates, plus {final} for the final declaration.",
          costValues,
        );

  // usage.html carries the same figures beside the running total it already shows (D6),
  // so they travel together rather than being computed twice.
  sessionStorage.setItem("itsaYearTokenCost", JSON.stringify({ yearTokens, businessCount: businesses.length }));

  list.querySelectorAll('input[name="pickedBusiness"]').forEach((radio) => {
    radio.addEventListener("change", (event) => {
      const picked = { businessId: event.target.value, typeOfBusiness: event.target.dataset.typeOfBusiness };
      sessionStorage.setItem(PICKED_BUSINESS_KEY, JSON.stringify(picked));
      applyPickedBusinessToLinks(picked);
    });
  });

  // Persist the pre-checked default (first business, or the one already stored) so the
  // step links are correct even before the customer touches a radio button.
  const preChecked = list.querySelector('input[name="pickedBusiness"]:checked');
  if (preChecked) {
    const picked = { businessId: preChecked.value, typeOfBusiness: preChecked.dataset.typeOfBusiness };
    sessionStorage.setItem(PICKED_BUSINESS_KEY, JSON.stringify(picked));
    applyPickedBusinessToLinks(picked);
  }

  document.getElementById("businessPickerResults").style.display = "block";
}

const NOTHING_HELD = "\u2013";

function poundsText(amount) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(amount);
}

function figureCell(amount) {
  return el("td", "money-column", typeof amount === "number" ? poundsText(amount) : NOTHING_HELD);
}

function profitOrLossText(summary) {
  const profit = summary?.profit?.net;
  const loss = summary?.loss?.net;
  if (typeof loss === "number" && loss > 0)
    return siteText("itsa-dashboard.year-to-date-loss", "Loss {amount}", { amount: poundsText(loss) });
  if (typeof profit === "number") return siteText("itsa-dashboard.year-to-date-profit", "Profit {amount}", { amount: poundsText(profit) });
  return NOTHING_HELD;
}

// HMRC answers 400 with this code, not 404, for a business that has sent no updates.
const NO_UPDATES_CODE = "RULE_NO_INCOME_SUBMISSIONS_EXIST";

// The code HMRC gave, from the error the client threw.
function hmrcCodeOf(error) {
  return error?.code || error?.body?.error?.responseBody?.code || "";
}

function yearToDateRow(business, summary, failure) {
  const row = el("tr");
  row.append(el("td", "", business.tradingName || business.typeOfBusiness || business.businessId || ""));
  if (failure) {
    const cell = el("td", "", failure.text);
    cell.colSpan = 3;
    row.setAttribute("data-year-to-date-state", failure.none ? "none" : "failed");
    row.append(cell);
    return row;
  }
  row.append(figureCell(summary?.total?.income), figureCell(summary?.total?.expenses), el("td", "money-column", profitOrLossText(summary)));
  return row;
}

// One read per business HMRC listed, for the current tax year. A business HMRC holds no updates
// for answers 404, or 400 with RULE_NO_INCOME_SUBMISSIONS_EXIST, and shows as that, not as a failure.
async function displayYearToDate(businesses, nino, hmrcGrantId) {
  const panel = document.getElementById("yearToDate");
  if (!businesses || businesses.length === 0) {
    panel.style.display = "none";
    return;
  }
  const taxYear = window.CarriedIdentifiers.currentTaxYear();
  document.getElementById("yearToDateTaxYear").textContent = siteText("itsa-dashboard.year-to-date-tax-year", "Tax year {year}.", {
    year: taxYear,
  });
  const govClientHeaders = await getGovClientHeaders();
  const rows = await Promise.all(
    businesses.map(async (business) => {
      try {
        const summary = await window.itsaAddOns.getItsaIncomeSummary(nino, taxYear, business.typeOfBusiness, business.businessId, {
          hmrcGrantId,
          govClientHeaders,
        });
        return yearToDateRow(business, summary);
      } catch (error) {
        const code = hmrcCodeOf(error);
        const none = error.status === 404 || code === NO_UPDATES_CODE;
        const sentence = none ? null : window.itsaAddOnRejections?.sentenceFor(code);
        const failedText = siteText("itsa-dashboard.year-to-date-failed", "Could not read the year to date figures");
        const text = none
          ? siteText("itsa-dashboard.year-to-date-none", "No updates for this year yet")
          : sentence
            ? `${failedText}. ${sentence}`
            : failedText;
        return yearToDateRow(business, null, { none, text });
      }
    }),
  );
  document.getElementById("yearToDateRows").replaceChildren(...rows);
  panel.style.display = "block";
}

async function runFindBusinesses(nino, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  return await getBusinessDetails(nino, hmrcGrantId, govClientHeaders, false, null);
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
    const oauthScope = window.hmrcScopeCheck ? await window.hmrcScopeCheck.getOAuthScopeString() : "read:self-assessment";
    const authResponseUrl = await window.authUrlBuilder.buildHmrcAuthUrl(state, oauthScope, hmrcAccount || "live");
    try {
      window.__correlation?.prepareRedirect?.();
    } catch {}
    window.location.href = authResponseUrl;
    return;
  }
  await run(hmrcGrantId);
}

async function handleFindBusinessesSubmission(event) {
  event.preventDefault();
  const nino = document.getElementById("nino").value.replace(/\s+/g, "").toUpperCase();

  if (!window.formErrors.requireFields(["nino"])) return;

  await ensureAuthorizedThen("pendingDashboardBusinessPickerRequest", { nino }, async (hmrcGrantId) => {
    try {
      showLoading();
      hideStatus();
      showStatus(siteText("itsa-dashboard.finding", "Finding your businesses..."), "info");
      const result = await runFindBusinesses(nino, hmrcGrantId);
      displayBusinessPicker(result.listOfBusinesses || []);
      hideStatus();
      await displayYearToDate(result.listOfBusinesses || [], nino, hmrcGrantId);
    } catch (error) {
      showStatus(siteText("itsa-dashboard.find-failed", "Failed to find your businesses: {reason}", { reason: error.message }), "error");
    } finally {
      hideLoading();
    }
  });
}

async function continueAfterOAuth() {
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    const pending = JSON.parse(sessionStorage.getItem("pendingDashboardBusinessPickerRequest") || "null");
    if (!pending) return;

    document.getElementById("nino").value = pending.nino;
    showLoading();
    showStatus(siteText("itsa-dashboard.finding", "Finding your businesses..."), "info");
    const result = await runFindBusinesses(pending.nino, hmrcGrantId);
    displayBusinessPicker(result.listOfBusinesses || []);
    hideStatus();
    await displayYearToDate(result.listOfBusinesses || [], pending.nino, hmrcGrantId);
    sessionStorage.removeItem("pendingDashboardBusinessPickerRequest");
    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("oauth_state");
  } catch (error) {
    showStatus(siteText("itsa.failed", "Failed: {reason}", { reason: error.message }), "error");
    sessionStorage.removeItem("pendingDashboardBusinessPickerRequest");
    window.hmrcScopeCheck.clearHmrcToken();
    sessionStorage.removeItem("hmrcTokenScope");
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

document.getElementById("businessPickerForm").addEventListener("submit", handleFindBusinessesSubmission);

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  handleOAuthCallback();
});
