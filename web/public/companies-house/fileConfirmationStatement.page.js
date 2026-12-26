// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// page-chrome.js gives window.siteText, the text in the chosen language. Without it (a test that
// stubs the chrome) the English stands.
window.siteText =
  window.siteText ||
  ((id, english, values) => english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole)));

// File confirmation statement: companyView -> authView -> reviewView -> previewView ->
// resultView. No Companies House OAuth token: the filing goes through the XML Gateway with
// the operator's presenter credentials, so only the Cognito id token is needed to reach the
// API. Both the company authentication code and every director's personal code live only in
// this page's own variables - never in localStorage or sessionStorage - and are sent again on
// submit, the same rule the micro-entity accounts page follows for its own authentication code.

// Matches the activity id file-confirmation-statement carries in submit.catalogue.toml.
const CONFIRMATION_STATEMENT_ACTIVITY_ID = "file-confirmation-statement";
// Non-secret: the company number a checkout redirect is resumed for and the statement date its fee
// was paid for, as JSON. The company authentication code and every director's personal code are
// never written here - see the note above - so a return from checkout re-collects them through the
// normal authView step.
const CHECKOUT_RESUME_KEY = "companiesHouseConfirmationStatementResume";

// Companies House shows a personal code in groups for readability but the XML Gateway takes 11
// characters with no separator - a code typed with hyphens, spaces or slashes needs them stripped before
// the length or format check runs. A real code is 5 or 6 uppercase letters followed by 6 or
// 5 digits (e.g. CWMPS832223); the same check runs server side (companiesHouseApi.js's
// isValidCompaniesHousePersonalCode); it exists here too so a wrongly formatted code (e.g.
// letters and digits interleaved) is caught before a submit round trip.
const PERSONAL_CODE_PATTERN = /^(?=[A-Z0-9]{11}$)[A-Z]{5,6}\d{5,6}$/;

// Each field's reference and note, and the panel a failed filing leaves; this script is not a module.
const confirmationStatementFields = import("../lib/confirmation-statement-fields.js");
const filingFailure = import("../lib/filing-failure.js");
// Whether a filing fee may be paid now, and the words for a fee refused or given back.
const feeGate = import("../lib/filing-fee-gate.js");
const accountsFilingFailure = import("../lib/accounts-filing-failure.js");

// The fee of one filing, from the activity's price row in the catalogue.
async function confirmationStatementFee() {
  const { fetchCatalogText, parseCatalogueText, filingFeeText } = await import("../lib/services/catalog-service.js");
  const catalogue = parseCatalogueText(await fetchCatalogText());
  return filingFeeText(catalogue.activities.find((activity) => activity.id === CONFIRMATION_STATEMENT_ACTIVITY_ID));
}

// The two headers the status poll (a GET) carries the own presenter in.
function ownPresenterHeaders() {
  return ownPresenter ? { "X-Presenter-Id": ownPresenter.id, "X-Presenter-Code": ownPresenter.code } : {};
}

function readOwnPresenterInputs() {
  if (!document.getElementById("useOwnPresenter").checked) return { presenter: null };
  const idInput = document.getElementById("ownPresenterId");
  const codeInput = document.getElementById("ownPresenterCode");
  const id = idInput.value.trim();
  const code = codeInput.value.trim();
  const problems = [];
  if (!id)
    problems.push({
      input: idInput,
      message: window.siteText("ch.accounts.enter-presenter-id", "Enter your presenter id"),
      passes: () => idInput.value.trim() !== "",
    });
  if (!code)
    problems.push({
      input: codeInput,
      message: window.siteText("ch.accounts.enter-presenter-code", "Enter your presenter authentication code"),
      passes: () => codeInput.value.trim() !== "",
    });
  return problems.length > 0 ? { problems } : { presenter: { id, code } };
}

// The presenter fields open empty, so a browser's saved sign-in for this site is never sent as the presenter.
function syncOwnPresenterFields() {
  const open = document.getElementById("useOwnPresenter").checked;
  if (open) for (const id of ["ownPresenterId", "ownPresenterCode"]) document.getElementById(id).value = "";
  document.getElementById("ownPresenterFields").hidden = !open;
}

function normalisePersonalCode(rawValue) {
  return (rawValue || "")
    .trim()
    .toUpperCase()
    .replace(/[\s/-]/g, "");
}

function isValidPersonalCode(rawValue) {
  return PERSONAL_CODE_PATTERN.test(normalisePersonalCode(rawValue));
}

let company = null;
let companyAuthCode = "";
// The customer's own Companies House presenter, when they file under it: {id, code} or null.
// Held in this variable only, like the company authentication code: never written to storage.
let ownPresenter = null;
let filingData = null;
let originalSicCodes = [];
let originalStatementOfCapital = null;
let originalShareholdings = [];
// The register's statement of capital and shareholdings as the form reads them once filled from it,
// so a review compares like with like: the form reads numbers where the register sends strings.
let registerStatementOfCapital = null;
let registerShareholdings = [];
let originalRegisteredEmailAddress = "";
let currentDirectors = [];
let currentOfficers = [];
let currentPscs = [];
let shareClassRowCount = 0;
let shareholdingRowCount = 0;

function feeMessageText(feePaid) {
  if (feePaid) return window.siteText("ch.cs.fee-paid", "No fee: this payment period is already paid.");
  return ownPresenter
    ? window.siteText(
        "ch.cs.fee-own-presenter",
        "Companies House charges its fee to the credit account behind your presenter. Submit takes no fee of its own.",
      )
    : window.siteText("ch.cs.fee-applies", "A fee applies for this payment period - the amount is shown before you submit.");
}

function views() {
  return {
    companyView: document.getElementById("companyView"),
    authView: document.getElementById("authView"),
    reviewView: document.getElementById("reviewView"),
    previewView: document.getElementById("previewView"),
    resultView: document.getElementById("resultView"),
  };
}

function showView(name) {
  const all = views();
  Object.keys(all).forEach((key) => {
    all[key].style.display = key === name ? "block" : "none";
  });
}

function element(tag, attributes = {}, ...children) {
  const created = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => created.setAttribute(name, value));
  created.append(...children);
  return created;
}

function textInput(id, value, extraAttributes = {}) {
  return element("input", { type: "text", id, value: value || "", ...extraAttributes });
}

function textOrDash(value) {
  return value === undefined || value === null || value === "" ? "-" : String(value);
}

function slugLabel(slug) {
  const words = String(slug).replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function slugOrDash(slug) {
  return slug === undefined || slug === null || slug === "" ? "-" : slugLabel(slug);
}

function officerDisplayName(officer) {
  if (officer.type === "corporate") {
    return officer.corporateName || officer.name || "";
  }
  return officer.name || [officer.forename, officer.surname].filter(Boolean).join(" ");
}

function tableRow(...cellTexts) {
  return element("tr", {}, ...cellTexts.map((text) => element("td", {}, text)));
}

function renderPublicOfficers(officers) {
  const body = document.getElementById("publicOfficersBody");
  body.replaceChildren(
    ...(officers || [])
      .filter((officer) => !officer.resignedOn)
      .map((officer) =>
        tableRow(
          officerDisplayName(officer),
          slugOrDash(officer.officerRole),
          textOrDash(window.companiesHouseLabels.formatCompanyDate(officer.appointedOn)),
          officer.identityVerificationDetails
            ? window.siteText("ch.cs.verified", "Verified")
            : window.siteText("ch.cs.not-verified", "Not verified"),
        ),
      ),
  );
}

function renderPublicPscs(pscs) {
  const body = document.getElementById("publicPscsBody");
  body.replaceChildren(
    ...(pscs || [])
      .filter((psc) => !psc.ceasedOn)
      .map((psc) =>
        tableRow(
          textOrDash(psc.name),
          textOrDash((psc.naturesOfControl || []).map(slugLabel).join(", ")),
          textOrDash(window.companiesHouseLabels.formatCompanyDate(psc.notifiedOn)),
        ),
      ),
  );
}

// The statement date a fee was paid for, kept from a checkout return: an early filing is made up to
// the day it is filed, and the fee is keyed by that date, so a filing finished on a later day keeps
// the date that was paid for.
let paidStatement = null;

function isFeePaidFor({ companyNumber, reviewDate }) {
  return paidStatement?.companyNumber === companyNumber && paidStatement.reviewDate === reviewDate;
}

// The date this company's statement is made up to: the date its fee was paid for, while that is not
// after today, or else the register's next date, or today when that is still to come.
function statementDateToFile(profile) {
  const today = window.companiesHouseLabels.todayInTheUnitedKingdom();
  if (paidStatement && paidStatement.companyNumber === profile.companyNumber && paidStatement.reviewDate <= today) {
    return paidStatement.reviewDate;
  }
  return window.companiesHouseLabels.confirmationStatementDateToFile(profile.confirmationStatementNextMadeUpTo);
}

async function handleCompanySubmit(event) {
  event.preventDefault();
  if (!window.formErrors.requireFields(["companyNumber"])) return;
  const companyNumber = window.normaliseCompanyNumber(document.getElementById("companyNumber").value);
  await lookUpCompany(companyNumber);
}

async function lookUpCompany(companyNumber) {
  showLoading();
  hideStatus();
  try {
    const profile = await window.getCompanyProfile(companyNumber);
    if (profile.companyStatus !== "active" || profile.companyType !== "ltd") {
      showStatus(
        window.siteText(
          "ch.cs.only-active-ltd",
          "Only an active private company limited by shares can file a confirmation statement here.",
        ),
        "error",
      );
      return;
    }

    const [officersResult, pscsResult] = await Promise.all([window.getOfficers(companyNumber), window.getPscs(companyNumber)]);

    company = profile;
    // Current officers' identity_verification_details, sent with the statement so the
    // builder can pick ConfirmationAndVerificationStatement-v1-0 or ConfirmationStatement-v1-3.
    currentOfficers = (officersResult.officers || []).filter((officer) => !officer.resignedOn);
    currentPscs = (pscsResult.pscs || []).filter((psc) => !psc.ceasedOn);
    document.getElementById("authCompanyName").textContent = company.companyName;
    document.getElementById("authCompanyNumber").textContent = company.companyNumber;
    document.getElementById("authNextDue").textContent = textOrDash(
      window.companiesHouseLabels.formatCompanyDate(company.confirmationStatementNextDue),
    );
    const dateToFile = statementDateToFile(company);
    document.getElementById("authNextMadeUpTo").textContent = textOrDash(window.companiesHouseLabels.formatCompanyDate(dateToFile));
    const earlyLine = document.getElementById("authFilingEarly");
    earlyLine.hidden = !(
      dateToFile &&
      dateToFile === window.companiesHouseLabels.todayInTheUnitedKingdom() &&
      dateToFile < company.confirmationStatementNextMadeUpTo
    );
    earlyLine.textContent = earlyLine.hidden
      ? ""
      : window.siteText(
          "ch.cs.filing-early",
          "Filed now, the statement is made up to today, and the next confirmation date moves to a year from today.",
        );
    renderPublicOfficers(officersResult.officers);
    renderPublicPscs(pscsResult.pscs);
    showView("authView");
  } catch (error) {
    const { showCompanyLookupFailure } = await import("../lib/company-lookup-failure.js");
    showCompanyLookupFailure(showStatus, error, companyNumber);
  } finally {
    hideLoading();
  }
}

function buildShareClassRow(index, share = {}) {
  return element(
    "fieldset",
    { "class": "form-group", "data-share-class-row": index },
    element("legend", {}, window.siteText("ch.cs.share-class-n", "Share class {n}", { n: index + 1 })),
    element("label", { for: `shareClass-${index}` }, window.siteText("ch.cs.share-class", "Share class")),
    textInput(`shareClass-${index}`, share.shareClass),
    element("label", { for: `prescribedParticulars-${index}` }, window.siteText("ch.cs.prescribed-particulars", "Prescribed particulars")),
    // Prescribed particulars take any text: the schema gives them no character pattern. They run to a
    // sentence or a paragraph, so the box is several lines tall and wraps the whole text.
    element(
      "textarea",
      { "id": `prescribedParticulars-${index}`, "rows": "4", "data-gateway-text": "off" },
      share.prescribedParticulars || "",
    ),
    element("label", { for: `numShares-${index}` }, window.siteText("ch.cs.number-of-shares", "Number of shares")),
    element("input", { type: "number", id: `numShares-${index}`, step: "1", min: "0", value: share.numShares || "" }),
    element(
      "label",
      { for: `aggregateNominalValue-${index}` },
      window.siteText("ch.cs.aggregate-nominal-value", "Aggregate nominal value"),
    ),
    element(
      "p",
      { id: `aggregateNominalValue-${index}-money-hint`, class: "hint" },
      window.siteText("ch.cs.money-example", "For example, 600 or 1,200.50"),
    ),
    element(
      "div",
      { class: "input-prefix" },
      element("span", { "class": "prefix", "data-share-currency-prefix": "", "style": "display: none" }),
      textInput(`aggregateNominalValue-${index}`, share.aggregateNominalValue, {
        "data-gateway-text": "off",
        "aria-describedby": `aggregateNominalValue-${index}-money-hint`,
        "inputmode": "decimal",
        "data-money": "pounds-and-pence",
        "data-money-min": "0",
      }),
    ),
    element("button", { type: "button", class: "btn-small remove-share-class-row" }, window.siteText("ch.cs.remove", "Remove")),
  );
}

function syncShareCurrencyPrefixes() {
  const shareCurrency = document.getElementById("shareCurrency").value.trim();
  document.querySelectorAll("[data-share-currency-prefix]").forEach((prefix) => {
    prefix.textContent = shareCurrency;
    prefix.style.display = shareCurrency ? "" : "none";
  });
}

function addShareClassRow(share = {}) {
  const container = document.getElementById("shareClassesContainer");
  const index = shareClassRowCount++;
  container.append(buildShareClassRow(index, share));
  container.querySelector(`[data-share-class-row="${index}"] .remove-share-class-row`).addEventListener("click", (event) => {
    event.target.closest("[data-share-class-row]").remove();
  });
  syncShareCurrencyPrefixes();
}

const MAX_JOINT_HOLDERS_PER_SHAREHOLDING = 10;
const MAX_TRANSFERS_PER_SHAREHOLDING = 200;

function buildTransferRow(holdingIndex, transferIndex, transfer = {}) {
  const suffix = `${holdingIndex}-${transferIndex}`;
  return element(
    "div",
    { "class": "form-group", "data-transfer-row": suffix },
    element(
      "label",
      { for: `transferDate-${suffix}` },
      window.siteText("ch.cs.transfer-date", "Transfer {n} date", { n: transferIndex + 1 }),
    ),
    element("input", { type: "date", id: `transferDate-${suffix}`, value: transfer.dateOfTransfer || "" }),
    element(
      "label",
      { for: `transferShares-${suffix}` },
      window.siteText("ch.cs.transfer-shares", "Transfer {n} number of shares", { n: transferIndex + 1 }),
    ),
    element("input", {
      type: "number",
      id: `transferShares-${suffix}`,
      step: "any",
      min: "0",
      value: transfer.numberSharesTransferred || "",
    }),
    element(
      "button",
      { "type": "button", "class": "btn-small remove-transfer-row", "data-holding-index": holdingIndex },
      window.siteText("ch.cs.remove-transfer", "Remove transfer"),
    ),
  );
}

function buildJointHolderRow(holdingIndex, shareholderIndex, shareholder = {}) {
  const address = shareholder.address || {};
  const suffix = `${holdingIndex}-${shareholderIndex}`;
  const fieldRows = [
    ["holderSurname", window.siteText("ch.cs.holder-surname", "Shareholder surname"), shareholder.surname],
    ["holderForename", window.siteText("ch.cs.holder-forename", "Shareholder forename"), shareholder.forename],
    [
      "holderAmalgamatedName",
      window.siteText("ch.cs.holder-amalgamated", "Or amalgamated name (used instead of surname/forename)"),
      shareholder.amalgamatedName,
    ],
    ["holderPremise", window.siteText("ch.cs.holder-premise", "Premise"), address.premise],
    ["holderStreet", window.siteText("ch.cs.holder-street", "Street"), address.street],
    ["holderThoroughfare", window.siteText("ch.cs.holder-thoroughfare", "Thoroughfare"), address.thoroughfare],
    ["holderPostTown", window.siteText("ch.cs.holder-post-town", "Post town"), address.postTown],
    ["holderCounty", window.siteText("ch.address.county", "County"), address.county],
    ["holderPostcode", window.siteText("ch.address.postcode", "Postcode"), address.postcode],
    ["holderCountry", window.siteText("ch.address.country", "Country"), address.country],
  ].flatMap(([idPrefix, labelText, value]) => [
    element("label", { for: `${idPrefix}-${suffix}` }, labelText),
    textInput(`${idPrefix}-${suffix}`, value),
  ]);
  return element(
    "fieldset",
    { "class": "form-group", "data-shareholder-row": suffix },
    element("legend", {}, window.siteText("ch.cs.joint-holder-n", "Joint holder {n}", { n: shareholderIndex + 1 })),
    ...fieldRows,
    element(
      "button",
      { "type": "button", "class": "btn-small remove-joint-holder-row", "data-holding-index": holdingIndex },
      window.siteText("ch.cs.remove-joint-holder", "Remove joint holder"),
    ),
  );
}

function buildShareholdingRow(index, holding = {}) {
  const shareholders = holding.shareholders && holding.shareholders.length > 0 ? holding.shareholders : [{}];
  return element(
    "fieldset",
    { "class": "form-group", "data-shareholding-row": index },
    element("legend", {}, window.siteText("ch.cs.shareholding-n", "Shareholding {n}", { n: index + 1 })),
    element("label", { for: `holdingShareClass-${index}` }, window.siteText("ch.cs.share-class", "Share class")),
    textInput(`holdingShareClass-${index}`, holding.shareClass),
    element("label", { for: `holdingNumberHeld-${index}` }, window.siteText("ch.cs.number-held", "Number held")),
    element("input", { type: "number", id: `holdingNumberHeld-${index}`, step: "1", min: "0", value: holding.numberHeld || "" }),
    element(
      "p",
      { class: "hint" },
      window.siteText("ch.cs.joint-hint", "A holding held jointly carries every joint holder below, up to {max}.", {
        max: MAX_JOINT_HOLDERS_PER_SHAREHOLDING,
      }),
    ),
    element("h4", {}, window.siteText("ch.cs.share-transfers", "Share transfers")),
    element(
      "p",
      { class: "hint" },
      window.siteText(
        "ch.cs.transfers-hint",
        "Each transfer of shares since the last statement: its date and the number of shares, up to {max}.",
        {
          max: MAX_TRANSFERS_PER_SHAREHOLDING,
        },
      ),
    ),
    element(
      "div",
      { "class": "transfers-container", "data-holding-index": index },
      ...(holding.transfers || []).map((transfer, transferIndex) => buildTransferRow(index, transferIndex, transfer)),
    ),
    element(
      "button",
      { "type": "button", "class": "btn-small add-transfer-row", "data-holding-index": index },
      window.siteText("ch.cs.add-transfer", "Add transfer"),
    ),
    element(
      "div",
      { "class": "joint-holders-container", "data-holding-index": index },
      ...shareholders.map((shareholder, shareholderIndex) => buildJointHolderRow(index, shareholderIndex, shareholder)),
    ),
    element(
      "button",
      { "type": "button", "class": "btn-small add-joint-holder-row", "data-holding-index": index },
      window.siteText("ch.cs.add-joint-holder", "Add joint holder"),
    ),
    element(
      "button",
      { type: "button", class: "btn-small remove-shareholding-row" },
      window.siteText("ch.cs.remove-shareholding", "Remove shareholding"),
    ),
  );
}

function addShareholdingRow(holding = {}) {
  const container = document.getElementById("shareholdingsContainer");
  const index = shareholdingRowCount++;
  container.append(buildShareholdingRow(index, holding));
  container.querySelector(`[data-shareholding-row="${index}"] .remove-shareholding-row`).addEventListener("click", (event) => {
    event.target.closest("[data-shareholding-row]").remove();
  });
}

// A director's month and year of birth, as the public register shows them: never the day.
function monthOfBirth(dob) {
  const [year, month] = String(dob || "").split("-");
  return year && month ? window.companiesHouseLabels.formatMonthYear(month, year) : "";
}

function buildDirectorRow(index, director) {
  return element(
    "fieldset",
    { "class": "form-group", "data-director-row": index },
    element(
      "legend",
      {},
      `${director.forename || ""} ${director.surname || ""} (${monthOfBirth(director.dob) || window.siteText("ch.cs.no-dob", "no date of birth on record")})`,
    ),
    element("label", { for: `directorOtherForenames-${index}` }, window.siteText("ch.cs.other-forenames", "Other forenames")),
    element(
      "p",
      { class: "hint" },
      window.siteText(
        "ch.cs.other-forenames-hint",
        "Every middle name on the register. Companies House matches the director by the full name - leaving one out rejects the filing.",
      ),
    ),
    textInput(`directorOtherForenames-${index}`, director.otherForenames, { spellcheck: "false" }),
    element("label", { for: `directorPersonalCode-${index}` }, window.siteText("ch.cs.personal-code", "Companies House personal code")),
    textInput(`directorPersonalCode-${index}`, "", {
      "maxlength": "24",
      "spellcheck": "false",
      "data-gateway-text": "off",
    }),
    element("label", { for: `directorNameMismatchReason-${index}` }, window.siteText("ch.cs.mismatch-reason", "Name mismatch reason")),
    element(
      "p",
      { class: "hint" },
      window.siteText("ch.cs.mismatch-hint", "Only when the name this director verified under differs from the register name above."),
    ),
    textInput(`directorNameMismatchReason-${index}`, "", { "spellcheck": "false", "data-gateway-text": "off" }),
  );
}

function renderDirectorRows(directors) {
  currentDirectors = directors;
  const container = document.getElementById("directorRowsContainer");
  container.replaceChildren(...directors.map((director, index) => buildDirectorRow(index, director)));
  confirmationStatementFields.then((fields) =>
    directors.forEach((director, index) =>
      fields.showFieldDetail(document, fields.DIRECTOR_PERSONAL_CODE_FIELD, `directorPersonalCode-${index}`),
    ),
  );
}

function renderShareClasses(shares) {
  document.getElementById("shareClassesContainer").replaceChildren();
  shareClassRowCount = 0;
  (shares || []).forEach((share) => addShareClassRow(share));
}

function renderShareholdings(shareholdings) {
  document.getElementById("shareholdingsContainer").replaceChildren();
  shareholdingRowCount = 0;
  (shareholdings || []).forEach((holding) => addShareholdingRow(holding));
}

// The made-up date comes from the register and shows as text, so its message sits under that line.
function showMadeUpDateError() {
  const dateLine = document.getElementById("authNextMadeUpTo").closest("p");
  document.getElementById("authNextMadeUpTo-error")?.remove();
  const message = document.createElement("p");
  message.id = "authNextMadeUpTo-error";
  message.className = "error-message";
  message.tabIndex = -1;
  const prefix = document.createElement("span");
  prefix.className = "visually-hidden";
  prefix.textContent = window.siteText("widget.error-prefix", "Error: ");
  message.append(
    prefix,
    window.siteText(
      "ch.cs.made-up-date-after-today",
      "This date is after today. Companies House reads the register only up to today, so file this statement on or after the date it is made up to.",
    ),
  );
  dateLine.after(message);
  message.focus();
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const codeInput = document.getElementById("companyAuthCode");
  const enteredCode = codeInput.value.trim();
  if (enteredCode.length < 6 || enteredCode.length > 8) {
    window.formErrors.showFormErrors([
      {
        input: codeInput,
        message: window.siteText("ch.accounts.enter-auth-code", "Enter the 6 to 8 character company authentication code"),
        passes: () => codeInput.value.trim().length >= 6 && codeInput.value.trim().length <= 8,
      },
    ]);
    return;
  }
  const ownPresenterInputs = readOwnPresenterInputs();
  if (ownPresenterInputs.problems) {
    window.formErrors.showFormErrors(ownPresenterInputs.problems);
    return;
  }
  window.formErrors.clearFormErrors();
  const madeUpDate = statementDateToFile(company);
  if (!madeUpDate) {
    showStatus(
      window.siteText("ch.cs.no-next-date", "Companies House has not published a next confirmation statement date for this company."),
      "error",
    );
    return;
  }

  showLoading();
  hideStatus();
  const askedFor = company;
  try {
    const answer = await window.getConfirmationStatementFilingData(company.companyNumber, {
      companyAuthCode: enteredCode,
      madeUpDate,
      ownPresenter: ownPresenterInputs.presenter ?? undefined,
    });
    if (company !== askedFor) return;
    filingData = answer;
    companyAuthCode = enteredCode;
    ownPresenter = ownPresenterInputs.presenter;

    originalSicCodes = filingData.sicCodes || [];
    originalStatementOfCapital = filingData.statementOfCapital || null;
    originalShareholdings = filingData.shareholdings || [];
    originalRegisteredEmailAddress = filingData.registeredEmailAddress || "";

    document.getElementById("reviewDate").value = madeUpDate;
    document.getElementById("reviewDate").max = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
    document.getElementById("sicCodes").value = originalSicCodes.join(", ");
    document.getElementById("registeredEmailAddress").value = originalRegisteredEmailAddress;
    document.getElementById("totalAmountUnpaid").value = originalStatementOfCapital?.totalAmountUnpaid || "";
    document.getElementById("totalNumberOfIssuedShares").value = originalStatementOfCapital?.totalNumberOfIssuedShares || "";
    document.getElementById("shareCurrency").value = originalStatementOfCapital?.shareCurrency || "";
    document.getElementById("totalAggregateNominalValue").value = originalStatementOfCapital?.totalAggregateNominalValue || "";
    renderShareClasses(originalStatementOfCapital?.shares || []);
    syncShareCurrencyPrefixes();
    renderShareholdings(originalShareholdings);
    registerStatementOfCapital = readStatementOfCapital();
    registerShareholdings = readShareholdings();

    const currentDirectorOfficers = (filingData.officers || []).filter(
      (officer) => officer.role === "director" && !officer.resignationDate,
    );
    renderDirectorRows(currentDirectorOfficers);

    const feePaid = filingData.paymentPeriodPaid === true;
    const submitFeePaid = !feePaid && !ownPresenter && isFeePaidFor({ companyNumber: company.companyNumber, reviewDate: madeUpDate });
    const { feePaidText } = await feeGate;
    document.getElementById("feeMessage").textContent = submitFeePaid ? feePaidText() : feeMessageText(feePaid);

    showView("reviewView");
  } catch (error) {
    console.error("Failed to read the confirmation statement filing data:", error);
    if (error.status === 400 && error.body?.reason === "invalid-company-authentication-code") {
      window.formErrors.showFormErrors([{ input: codeInput, message: error.message }]);
      return;
    }
    if (error.status === 400 && error.body?.reason === "made-up-date-after-today") {
      showMadeUpDateError();
      return;
    }
    showStatus(error.message || window.siteText("ch.cs.read-failed", "Failed to read the confirmation statement filing data."), "error");
  } finally {
    hideLoading();
  }
}

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function readShareClasses() {
  return Array.from(document.querySelectorAll("[data-share-class-row]")).map((row) => {
    const index = row.getAttribute("data-share-class-row");
    return {
      shareClass: document.getElementById(`shareClass-${index}`).value.trim(),
      prescribedParticulars: document.getElementById(`prescribedParticulars-${index}`).value.trim(),
      numShares: Number(document.getElementById(`numShares-${index}`).value || 0),
      aggregateNominalValue: window.parseMoneyInput(document.getElementById(`aggregateNominalValue-${index}`).value) ?? 0,
    };
  });
}

function readStatementOfCapital() {
  const totalAmountUnpaid = document.getElementById("totalAmountUnpaid").value;
  const totalNumberOfIssuedShares = document.getElementById("totalNumberOfIssuedShares").value;
  const shareCurrency = document.getElementById("shareCurrency").value.trim();
  const totalAggregateNominalValue = document.getElementById("totalAggregateNominalValue").value;
  const shares = readShareClasses();
  if (!totalNumberOfIssuedShares && !shareCurrency && shares.length === 0) {
    return null;
  }
  return {
    totalAmountUnpaid: window.parseMoneyInput(totalAmountUnpaid) ?? 0,
    totalNumberOfIssuedShares: Number(totalNumberOfIssuedShares || 0),
    shareCurrency,
    totalAggregateNominalValue: window.parseMoneyInput(totalAggregateNominalValue) ?? 0,
    shares,
  };
}

function readJointHolders(holdingIndex) {
  return Array.from(document.querySelectorAll(`.joint-holders-container[data-holding-index="${holdingIndex}"] [data-shareholder-row]`)).map(
    (row) => {
      const suffix = row.getAttribute("data-shareholder-row");
      const amalgamatedName = document.getElementById(`holderAmalgamatedName-${suffix}`).value.trim();
      const surname = document.getElementById(`holderSurname-${suffix}`).value.trim();
      const forename = document.getElementById(`holderForename-${suffix}`).value.trim();
      const address = {
        premise: document.getElementById(`holderPremise-${suffix}`).value.trim(),
        street: document.getElementById(`holderStreet-${suffix}`).value.trim(),
        thoroughfare: document.getElementById(`holderThoroughfare-${suffix}`).value.trim(),
        postTown: document.getElementById(`holderPostTown-${suffix}`).value.trim(),
        county: document.getElementById(`holderCounty-${suffix}`).value.trim(),
        postcode: document.getElementById(`holderPostcode-${suffix}`).value.trim(),
        country: document.getElementById(`holderCountry-${suffix}`).value.trim(),
      };
      return amalgamatedName ? { amalgamatedName, address } : { surname, forename, address };
    },
  );
}

function readTransfers(holdingIndex) {
  return Array.from(document.querySelectorAll(`.transfers-container[data-holding-index="${holdingIndex}"] [data-transfer-row]`)).map(
    (row) => {
      const suffix = row.getAttribute("data-transfer-row");
      return {
        dateOfTransfer: document.getElementById(`transferDate-${suffix}`).value,
        numberSharesTransferred: Number(document.getElementById(`transferShares-${suffix}`).value || 0),
      };
    },
  );
}

function readShareholdings() {
  return Array.from(document.querySelectorAll("[data-shareholding-row]")).map((row) => {
    const index = row.getAttribute("data-shareholding-row");
    const transfers = readTransfers(index);
    return {
      shareClass: document.getElementById(`holdingShareClass-${index}`).value.trim(),
      numberHeld: Number(document.getElementById(`holdingNumberHeld-${index}`).value || 0),
      ...(transfers.length > 0 ? { transfers } : {}),
      shareholders: readJointHolders(index),
    };
  });
}

function readDirectors() {
  return currentDirectors.map((director, index) => ({
    forename: director.forename,
    otherForenames: document.getElementById(`directorOtherForenames-${index}`).value.trim(),
    surname: director.surname,
    dob: director.dob,
    personalCode: normalisePersonalCode(document.getElementById(`directorPersonalCode-${index}`).value),
    nameMismatchReason: document.getElementById(`directorNameMismatchReason-${index}`).value.trim() || undefined,
  }));
}

function buildStatementPayload() {
  const sicCodes = document
    .getElementById("sicCodes")
    .value.split(",")
    .map((code) => code.trim())
    .filter(Boolean);
  const statementOfCapital = readStatementOfCapital();
  const shareholdings = readShareholdings();
  const registeredEmailAddress = document.getElementById("registeredEmailAddress").value.trim();

  const payload = {
    companyNumber: company.companyNumber,
    companyName: company.companyName,
    dateSigned: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date()),
    reviewDate: document.getElementById("reviewDate").value,
    lawfulPurposeStatementAccepted: document.getElementById("lawfulPurposeStatement").checked,
    stateConfirmationAccepted: document.getElementById("stateConfirmation").checked,
    directors: readDirectors(),
    officers: currentOfficers.map((officer) => ({ identityVerificationDetails: officer.identityVerificationDetails })),
    shareholdings,
  };

  if (!deepEqual(sicCodes, originalSicCodes)) {
    payload.sicCodes = sicCodes;
  }
  if (!deepEqual(statementOfCapital, registerStatementOfCapital)) {
    payload.statementOfCapital = statementOfCapital;
  }
  if (registeredEmailAddress && registeredEmailAddress !== originalRegisteredEmailAddress) {
    payload.registeredEmailAddress = registeredEmailAddress;
  }

  return payload;
}

function validateReviewForm(payload) {
  if (!payload.reviewDate) {
    showStatus(window.siteText("ch.cs.enter-date", "Enter the confirmation statement date."), "error");
    return false;
  }
  if (!payload.lawfulPurposeStatementAccepted) {
    showStatus(window.siteText("ch.cs.lawful-required", "The lawful purpose statement must be accepted before previewing."), "error");
    return false;
  }
  if (!payload.stateConfirmationAccepted) {
    showStatus(
      window.siteText("ch.cs.confirmation-required", "The statement of confirmation must be accepted before previewing."),
      "error",
    );
    return false;
  }
  if (payload.directors.length === 0) {
    showStatus(window.siteText("ch.cs.director-required", "At least one current director's verification statement is required."), "error");
    return false;
  }
  const blankRow = payload.directors.find((director) => !isValidPersonalCode(director.personalCode) || !director.otherForenames);
  if (blankRow) {
    showStatus(
      window.siteText(
        "ch.cs.director-blank",
        "{name} must verify their identity with Companies House, and this statement needs their other forenames and their 11-character personal code (letters and digits) before it can be submitted.",
        { name: `${blankRow.forename || ""} ${blankRow.surname || ""}`.trim() },
      ),
      "error",
    );
    return false;
  }
  // A director's title, forename and surname come from the register, not from a box the page checks
  // when the form is sent, so they are checked here before the preview.
  for (const [index, director] of currentDirectors.entries()) {
    const nameProblem = directorNameProblem({ ...director, otherForenames: payload.directors[index]?.otherForenames });
    if (nameProblem) {
      showStatus(nameProblem, "error");
      return false;
    }
  }
  return true;
}

function longDate(isoDate) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return window.companiesHouseLabels.formatCompanyDate(isoDate);
}

function describeShareholder(shareholder) {
  const name = shareholder.amalgamatedName || [shareholder.forename, shareholder.surname].filter(Boolean).join(" ");
  const address = shareholder.address || {};
  const addressLine = [
    address.premise,
    address.street,
    address.thoroughfare,
    address.postTown,
    address.county,
    address.postcode,
    address.country,
  ]
    .filter(Boolean)
    .join(", ");
  return addressLine ? `${name} (${addressLine})` : name;
}

function renderPreviewSummary(payload) {
  const rows = [
    [window.siteText("ch.search.column-company", "Company"), `${payload.companyName} (${payload.companyNumber})`],
    [window.siteText("ch.cs.summary-date", "Confirmation statement date"), longDate(payload.reviewDate)],
    [window.siteText("ch.cs.summary-lawful", "Lawful purpose statement"), window.siteText("ch.cs.accepted", "Accepted")],
    [window.siteText("ch.cs.summary-confirmation", "Statement of confirmation"), window.siteText("ch.cs.accepted", "Accepted")],
    [
      window.siteText("ch.cs.summary-directors", "Directors verifying their identity"),
      payload.directors.map((d) => window.companiesHouseLabels.personName(d)).join(", "),
    ],
  ];
  if (payload.sicCodes) rows.push([window.siteText("ch.cs.summary-sic", "Nature of business (SIC codes)"), payload.sicCodes.join(", ")]);
  if (payload.registeredEmailAddress)
    rows.push([window.siteText("ch.cs.summary-email", "Registered email address"), payload.registeredEmailAddress]);
  if (payload.statementOfCapital)
    rows.push([
      window.siteText("ch.cs.summary-capital", "Statement of capital"),
      window.siteText("ch.cs.changed", "Changed from the register"),
    ]);
  if (payload.shareholdings) {
    rows.push([
      window.siteText("ch.cs.summary-shareholders", "Shareholders"),
      deepEqual(payload.shareholdings, registerShareholdings)
        ? window.siteText("ch.cs.as-register", "As on the register")
        : window.siteText("ch.cs.changed", "Changed from the register"),
    ]);
    payload.shareholdings.forEach((holding, index) => {
      const holders = (holding.shareholders || []).map(describeShareholder).join("; ");
      const holdersSuffix = holders ? ": " + holders : "";
      rows.push([
        window.siteText("ch.cs.shareholding-n", "Shareholding {n}", { n: index + 1 }),
        window.siteText("ch.cs.holding-summary", "{kind}, {number} held", {
          kind: holding.shareClass,
          number: holding.numberHeld,
        }) + holdersSuffix,
      ]);
      (holding.transfers || []).forEach((transfer, transferIndex) => {
        rows.push([
          window.siteText("ch.cs.transfer-label", "Shareholding {n} transfer {m}", { n: index + 1, m: transferIndex + 1 }),
          window.siteText("ch.cs.transfer-summary", "{number} shares on {date}", {
            number: transfer.numberSharesTransferred,
            date: longDate(transfer.dateOfTransfer),
          }),
        ]);
      });
    });
  }
  const summary = document.getElementById("previewSummary");
  summary.replaceChildren();
  for (const [label, value] of rows) {
    const term = document.createElement("dt");
    term.textContent = label;
    const detail = document.createElement("dd");
    detail.textContent = value;
    summary.append(term, detail);
  }
}

async function handleReviewFormSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!window.formErrors.requireFormFields(form)) return;
  if (window.formErrors.reportMoneyProblems(form)) return;
  const confirmed = window.formErrors.requireChecked({
    lawfulPurposeStatement: window.siteText("ch.cs.confirm-lawful", "Confirm the lawful purpose statement"),
    stateConfirmation: window.siteText("ch.cs.confirm-confirmation", "Confirm the statement of confirmation"),
  });
  if (!confirmed) return;
  const payload = buildStatementPayload();
  if (!validateReviewForm(payload)) {
    return;
  }

  showLoading();
  hideStatus();
  try {
    const preview = await window.renderConfirmationStatement(payload);
    document.getElementById("previewXml").textContent = preview.confirmationStatementXml;
    renderPreviewSummary(payload);

    // filingData.paymentPeriodPaid only reflects Companies House's own PaymentPeriodsRequest
    // answer at the time the register data was read - the 402 handled in handleSubmitFiling
    // is the actual gate, re-checked fresh at submit time.
    const feeDue = filingData?.paymentPeriodPaid !== true;
    const submitFeePaid = feeDue && !ownPresenter && isFeePaidFor(payload);
    const submitFee = feeDue && !ownPresenter && !submitFeePaid;
    const fee = submitFee ? await confirmationStatementFee() : "";
    const previewFeeMessage = document.getElementById("previewFeeMessage");
    previewFeeMessage.style.display = "block";
    const { feePaidText } = await feeGate;
    if (submitFeePaid) previewFeeMessage.textContent = feePaidText();
    else {
      previewFeeMessage.textContent = submitFee
        ? window.siteText("ch.cs.fee-charged", "{fee} will be charged before this is submitted to Companies House.", { fee })
        : feeMessageText(!feeDue);
    }
    document.getElementById("submitFilingBtn").textContent = submitFee
      ? window.siteText("ch.cs.pay-and-submit", "Pay and submit")
      : window.siteText("ch.cs.submit", "Submit to Companies House");
    for (const id of ["previewIntro", "submitFilingBtn"]) document.getElementById(id).style.display = "";
    delete previewFeeMessage.dataset.fee;
    if (submitFee) await offerFeeIfAllowed(payload, fee);

    document.getElementById("heldFiling").hidden = true;
    showView("previewView");
  } catch (error) {
    console.error("Failed to render the confirmation statement preview:", error);
    showStatus(error.message || window.siteText("ch.cs.preview-failed", "Failed to render the confirmation statement preview."), "error");
    await showFilingFailure(
      error,
      window.siteText("ch.cs.failure-sent-preview", "Nothing was sent to Companies House. The preview is built before anything is sent."),
    );
  } finally {
    hideLoading();
  }
}

// The pay button is offered only when the gate allows the fee now. Otherwise the reason stands in its
// place, with a sign-in link after a 401 or a Try again button after a failed check.
async function offerFeeIfAllowed(payload, fee) {
  const previewFeeMessage = document.getElementById("previewFeeMessage");
  const submitButton = document.getElementById("submitFilingBtn");
  submitButton.style.display = "none";
  const { checkFeeAllowed, feeNotOfferedNodes, feePaidText } = await feeGate;
  const allowed = await checkFeeAllowed({
    activityId: CONFIRMATION_STATEMENT_ACTIVITY_ID,
    subjectKey: `${payload.companyNumber}:${payload.reviewDate}`,
  });
  if (allowed.alreadyPaid) {
    paidStatement = { companyNumber: payload.companyNumber, reviewDate: payload.reviewDate };
    previewFeeMessage.textContent = feePaidText();
    delete previewFeeMessage.dataset.fee;
    submitButton.textContent = window.siteText("ch.cs.submit", "Submit to Companies House");
    submitButton.style.display = "";
    return;
  }
  if (allowed.allowed) {
    previewFeeMessage.textContent = window.siteText(
      "ch.cs.fee-charged",
      "{fee} will be charged before this is submitted to Companies House.",
      { fee },
    );
    delete previewFeeMessage.dataset.fee;
    submitButton.style.display = "";
    return;
  }
  previewFeeMessage.replaceChildren(...feeNotOfferedNodes(allowed, () => offerFeeIfAllowed(payload, fee)));
  previewFeeMessage.dataset.fee = "refused";
}

// --- What a failure left behind ----------------------------------------------------------------

// The codes live only in this page's variables, so the answers are in the form and nowhere else.
function answersWhereText() {
  return window.siteText(
    "ch.cs.failure-answers",
    "Your answers are still in this form. The authentication code and the personal codes are kept only in this page, so a new page asks for them again.",
  );
}

// The panel under the status messages: what was sent and what was not, where the answers are, and
// the kind of failure with its next step.
async function showFilingFailure(error, sent) {
  const { classifyFilingFailure, showFailureDetail } = await filingFailure;
  showFailureDetail(document, { sent, answers: answersWhereText(), failure: classifyFilingFailure(error, { service: "companiesHouse" }) });
}

// A GovTalkErrors block (error.body.errors) means the gateway never accepted the envelope,
// so it carries plain words a customer can read, not the gateway's own technical Text - the
// caught error's own message is the fallback when there is no GovTalkErrors block to read.
// A refusal for no token left takes the page's own sentence; any other error is described as below.
async function submissionErrorText(error, fallback) {
  const reason = error?.reason ?? error?.body?.reason;
  if (reason === "tokens_exhausted") return (await accountsFilingFailure).noTokensText();
  return describeSubmissionError(error, fallback);
}

function describeSubmissionError(error, fallback) {
  const govTalkErrors = error?.body?.errors;
  if (Array.isArray(govTalkErrors) && govTalkErrors.length > 0) {
    return window.describeGovTalkErrors(govTalkErrors).join(" ");
  }
  return error?.message || fallback;
}

function renderRejections(rejections) {
  const container = document.getElementById("rejections");
  if (!rejections || rejections.length === 0) {
    container.style.display = "none";
    return;
  }
  container.style.display = "block";
  container.className = "outcome outcome--error";
  container.replaceChildren(...rejections.map((entry) => element("p", {}, window.companiesHouseRejections.rejectionText(entry))));
}

// A director and a PSC are separate Companies House registers with no shared identifier, so
// a director's own name is matched against each PSC's name: the surname and at least one
// other name word (a forename or one of the other forenames) must both appear in the PSC's
// name text. Good enough to flag the common case (the same natural person holds both roles)
// without claiming certainty a human filer should still check.
function namesLikelyMatchPsc(pscName, director) {
  const pscTokens = String(pscName || "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const surname = String(director.surname || "").toLowerCase();
  if (!surname || !pscTokens.includes(surname)) {
    return false;
  }
  const otherNameTokens = [director.forename, director.otherForenames].filter(Boolean).join(" ").toLowerCase().split(/\s+/).filter(Boolean);
  return otherNameTokens.some((token) => pscTokens.includes(token));
}

function directorPscMatches() {
  return currentDirectors
    .map((director, index) => ({
      director,
      index,
      psc: currentPscs.find((psc) => psc.kind === "individual-person-with-significant-control" && namesLikelyMatchPsc(psc.name, director)),
    }))
    .filter((entry) => entry.psc);
}

function renderPscFollowUp() {
  const container = document.getElementById("pscFollowUp");
  const matches = directorPscMatches();
  if (matches.length === 0) {
    container.style.display = "none";
    container.replaceChildren();
    return;
  }
  container.style.display = "block";
  const heading = document.createElement("h3");
  heading.textContent = window.siteText("ch.cs.psc-heading", "PSC verification");
  const explanation = document.createElement("p");
  explanation.textContent = window.siteText(
    "ch.cs.psc-explanation",
    "Companies House verifies a person with significant control separately from the confirmation statement, through a PSC verification statement filed after this one, inside the window starting the day after the review date. Enter each person's own PSC personal code below to file theirs now.",
  );
  container.replaceChildren(heading, explanation, ...matches.map((match) => buildPscFollowUpRow(match, matches)));
  confirmationStatementFields.then((fields) =>
    matches.forEach(({ index }) => fields.showFieldDetail(document, fields.PSC_PERSONAL_CODE_FIELD, `pscPersonalCode-${index}`)),
  );
}

function buildPscFollowUpRow({ director, index, psc }, matches) {
  const fieldset = document.createElement("fieldset");
  fieldset.className = "form-group";
  fieldset.dataset.pscFollowUpRow = String(index);
  const legend = document.createElement("legend");
  legend.textContent = [director.forename, director.surname].filter(Boolean).join(" ") || psc.name;
  const label = document.createElement("label");
  label.htmlFor = `pscPersonalCode-${index}`;
  label.textContent = window.siteText("ch.cs.psc-code", "PSC personal code");
  const input = document.createElement("input");
  input.type = "text";
  input.id = `pscPersonalCode-${index}`;
  input.dataset.gatewayText = "off";
  input.maxLength = 24;
  input.spellcheck = false;
  const buttonGroup = document.createElement("div");
  buttonGroup.className = "button-group";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary-button";
  button.dataset.pscVerifyIndex = String(index);
  button.textContent = window.siteText("ch.cs.psc-submit", "Submit PSC verification statement");
  button.addEventListener("click", () => handlePscVerificationSubmit(index, matches));
  buttonGroup.append(button);
  const result = document.createElement("div");
  result.id = `pscVerifyResult-${index}`;
  result.className = "psc-verify-result";
  fieldset.append(legend, label, input, buttonGroup, result);
  return fieldset;
}

// The parts of a text with {name} places, for buildParagraph: each place holds its value in bold.
function valueParts(text, values) {
  return text
    .split(/\{([a-z]+)\}/)
    .map((part, index) => (index % 2 === 1 ? { strong: values[part] } : part))
    .filter((part) => part !== "");
}

// Each part is plain text or { strong: text }; built with text nodes so nothing is parsed as HTML.
function buildParagraph(parts, className) {
  const paragraph = document.createElement("p");
  if (className) {
    paragraph.className = className;
  }
  for (const part of parts) {
    if (typeof part === "string") {
      paragraph.append(part);
    } else {
      const strong = document.createElement("strong");
      strong.textContent = String(part.strong ?? "");
      paragraph.append(strong);
    }
  }
  return paragraph;
}

function pollPscVerificationUntilSettled(submission) {
  window.narrateStage(window.siteText("ct.narrate-waiting-ch", "Waiting for Companies House's answer..."));
  return window.companiesHouseGatewayPoll.pollGatewayUntilSettled({
    submissionNumber: submission.submissionNumber,
    pollIntervalSeconds: submission.pollInterval,
    poll: () => window.pollPscVerificationStatement(submission.submissionNumber, ownPresenterHeaders()),
  });
}

// The reason a director's name cannot go to Companies House in the confirmation statement or a PSC
// verification statement, in the page's language, or null.
function directorNameProblem(director) {
  const check = window.companiesHouseTextCheck;
  if (!check) return null;
  const who = [director.forename, director.surname].filter(Boolean).join(" ");
  const parts = [
    [window.siteText("ch.cs.psc-name-title", "title"), director.title],
    [window.siteText("ch.cs.psc-name-forename", "forename"), director.forename],
    [window.siteText("ch.cs.psc-name-other-forenames", "other forenames"), director.otherForenames],
    [window.siteText("ch.cs.psc-name-surname", "surname"), director.surname],
  ];
  for (const [part, value] of parts) {
    const problem = check.valueProblem(`${who}: ${part}`, value);
    if (problem) return problem;
  }
  return null;
}

// The row's Submit PSC verification statement button. Once Companies House gives the row a submission
// number it stays disabled, so a second press cannot file a second statement; only a rejection, or a
// send that never reached the gateway, lets the person correct the code and file again.
function pscSubmitButtonOf(resultContainer) {
  return resultContainer.closest("[data-psc-follow-up-row]").querySelector("[data-psc-verify-index]");
}

// A settled row shows Companies House's answer and carries its status code. A pending row says so and,
// unless the gateway asked for no more polls, offers its own Check again, which polls once per press.
function showPscOutcome(resultContainer, submission, outcome) {
  const poll = window.companiesHouseGatewayPoll;
  if (!poll.isSettled(outcome)) {
    showPscPending(resultContainer, submission, buildParagraph([poll.pendingNote(submission)]));
    return;
  }
  pscSubmitButtonOf(resultContainer).disabled = outcome.statusCode !== "REJECT";
  resultContainer.dataset.statusCode = outcome.statusCode;
  resultContainer.replaceChildren(
    buildParagraph(
      valueParts(
        ...poll.statusSentence(
          window.siteText("ch.small.outcome", "Submission {number} was {status}."),
          outcome.submissionNumber,
          outcome.statusCode,
        ),
      ),
    ),
    ...(outcome.rejections || []).map((rejection) => buildParagraph([window.companiesHouseRejections.rejectionText(rejection)])),
  );
}

function showPscPending(resultContainer, submission, note) {
  if (!window.companiesHouseGatewayPoll.mayCheckAgain(submission)) {
    resultContainer.replaceChildren(note);
    return;
  }
  const buttonGroup = document.createElement("div");
  buttonGroup.className = "button-group";
  const checkAgain = document.createElement("button");
  checkAgain.type = "button";
  checkAgain.className = "secondary-button";
  checkAgain.dataset.pscCheckAgain = resultContainer.id;
  checkAgain.textContent = window.siteText("ch.cs.psc-check-again", "Check again");
  checkAgain.addEventListener("click", () => checkPscOutcomeAgain(resultContainer, submission));
  buttonGroup.append(checkAgain);
  resultContainer.replaceChildren(note, buttonGroup);
}

async function checkPscOutcomeAgain(resultContainer, submission) {
  showLoading();
  try {
    const outcome = await window.pollPscVerificationStatement(submission.submissionNumber, ownPresenterHeaders());
    showPscOutcome(resultContainer, submission, outcome);
  } catch (error) {
    // The gateway took the statement, so a failed status check leaves its outcome unknown, not failed.
    console.error("Companies House PSC verification statement status check failed:", error);
    showPscPending(
      resultContainer,
      submission,
      buildParagraph([window.companiesHouseGatewayPoll.checkFailedNote(submission.submissionNumber, error.message)]),
    );
  } finally {
    hideLoading();
  }
}

async function handlePscVerificationSubmit(index, matches) {
  const entry = matches.find((candidate) => candidate.index === index);
  if (!entry) {
    return;
  }
  const resultContainer = document.getElementById(`pscVerifyResult-${index}`);
  // The settled status code marks the row, so a reader of the page (or a recording) can wait for it.
  delete resultContainer.dataset.statusCode;
  const personalCode = normalisePersonalCode(document.getElementById(`pscPersonalCode-${index}`).value);
  if (!isValidPersonalCode(personalCode)) {
    resultContainer.replaceChildren(
      buildParagraph(
        [
          window.siteText(
            "ch.cs.psc-code-invalid",
            "The PSC personal code must be the 11-character Companies House personal code, letters and digits.",
          ),
        ],
        "error",
      ),
    );
    return;
  }
  // The names come from the register, not from a box the page checks when a form is sent, so they are
  // checked here against the characters the gateway takes before anything is sent.
  const nameProblem = directorNameProblem(entry.director);
  if (nameProblem) {
    resultContainer.replaceChildren(buildParagraph([nameProblem], "error"));
    return;
  }
  const submitButton = pscSubmitButtonOf(resultContainer);
  submitButton.disabled = true;
  let submission = null;
  showLoading();
  try {
    const { director, psc } = entry;
    const payload = {
      companyNumber: company.companyNumber,
      companyName: company.companyName,
      companyAuthCode,
      dateSigned: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date()),
      title: director.title,
      forename: director.forename,
      otherForenames: director.otherForenames,
      surname: director.surname,
      dobMonth: psc.dateOfBirth?.month,
      dobYear: psc.dateOfBirth?.year,
      personalCode,
    };
    window.narrateStage(window.siteText("ch.narrate-sending-verification", "Sending the verification statement to Companies House..."));
    submission = await window.submitPscVerificationStatement(ownPresenter ? { ...payload, ownPresenter } : payload);
    resultContainer.replaceChildren(
      buildParagraph(
        valueParts(
          window.siteText("ch.cs.psc-gateway-accepted", "Submission {number} accepted by the gateway. Waiting for Companies House..."),
          {
            number: submission.submissionNumber,
          },
        ),
      ),
    );
    const outcome = await pollPscVerificationUntilSettled(submission);
    showPscOutcome(resultContainer, submission, outcome);
  } catch (error) {
    if (submission) {
      // The gateway took the statement, so a failed status check leaves its outcome unknown, not failed.
      console.error("Companies House PSC verification statement status check failed:", error);
      showPscPending(
        resultContainer,
        submission,
        buildParagraph([window.companiesHouseGatewayPoll.checkFailedNote(submission.submissionNumber, error.message)]),
      );
      return;
    }
    const heldFiling = await import("../lib/companies-house-held-filing.js");
    if (heldFiling.isFilingInProgress(error)) {
      const held = await heldFiling.askAboutHeldFiling(error, (submissionNumber) =>
        window.pollPscVerificationStatement(submissionNumber, ownPresenterHeaders()),
      );
      window.endStage();
      // The box is its own element: the row keeps its class and its space, and the next answer has no colour of this one.
      const box = document.createElement("div");
      resultContainer.replaceChildren(box);
      heldFiling.showHeldFiling(box, held, error, () => handlePscVerificationSubmit(index, matches));
      // A press while the earlier statement is pending asks for its result again; once it is accepted there is nothing to send.
      submitButton.disabled = heldFiling.isHeldFilingAccepted(held);
      return;
    }
    submitButton.disabled = false;
    console.error("PSC verification statement filing failed:", error);
    resultContainer.replaceChildren(
      buildParagraph(
        [await submissionErrorText(error, window.siteText("ch.cs.psc-failed", "Failed to file the PSC verification statement."))],
        "error",
      ),
    );
    const name = [entry.director.forename, entry.director.surname].filter(Boolean).join(" ") || entry.psc.name;
    await showFilingFailure(
      error,
      (await filingFailure).isKnownNotFiled(error)
        ? window.siteText(
            "ch.cs.failure-sent-psc-none",
            "Companies House did not take the verification statement for {name}. Nothing was filed.",
            { name },
          )
        : window.siteText(
            "ch.cs.psc-outcome-not-known",
            "Submit does not know yet whether Companies House has the verification statement for {name}. Check your filings before you send it again.",
            { name },
          ),
    );
  } finally {
    hideLoading();
  }
}

function statementOutcomeNotKnownText() {
  return window.siteText(
    "ch.cs.outcome-not-known",
    "Submit does not know yet whether Companies House has the confirmation statement. Check your filings before you send it again.",
  );
}

// The result line from a text with {name} places: each place holds its value in bold.
function showSubmissionProgress(text, values) {
  const parts = text.split(/\{([a-z]+)\}/).map((part, index) => (index % 2 === 1 ? element("strong", {}, String(values[part])) : part));
  document.getElementById("filingResult").replaceChildren(element("p", {}, ...parts.filter((part) => part !== "")));
}

function pollUntilSettled(submission, extraHeaders) {
  window.narrateStage(window.siteText("ct.narrate-waiting-ch", "Waiting for Companies House's answer..."));
  const { submissionNumber } = submission;
  return window.companiesHouseGatewayPoll.pollGatewayUntilSettled({
    submissionNumber,
    pollIntervalSeconds: submission.pollInterval,
    poll: () => window.pollConfirmationStatement(submissionNumber, extraHeaders),
    onPending: (result) =>
      showSubmissionProgress(
        ...window.companiesHouseGatewayPoll.pendingProgressSentence(
          window.siteText("ch.accounts.checking", "Submission {number} is {status}. Checking again..."),
          submissionNumber,
          result,
        ),
      ),
  });
}

// For a submission whose outcome is not known yet: Check again, or, when the gateway asked for no
// more polls of it, Start a new filing. Never both, so a second filing cannot start while the first
// may still be pending.
function offerNextStep(submission, checkOutcomeAgain) {
  if (window.companiesHouseGatewayPoll.mayCheckAgain(submission)) {
    const checkAgain = document.getElementById("checkAgainBtn");
    checkAgain.onclick = checkOutcomeAgain;
    checkAgain.style.display = "inline-block";
  } else {
    document.getElementById("startAgainBtn").style.display = "inline-block";
  }
}

// Polls for the outcome and shows it with the filing record. Pending after the last poll, the page
// says so and offers Check again; it offers Start a new filing only once the outcome is known.
async function checkOutcome(submission, headers, payload) {
  const checkAgain = document.getElementById("checkAgainBtn");
  const startAgainButton = document.getElementById("startAgainBtn");
  checkAgain.style.display = "none";
  checkAgain.onclick = null;
  startAgainButton.style.display = "none";
  const result = document.getElementById("filingResult");
  let outcome;
  try {
    outcome = await pollUntilSettled(submission, headers).finally(() => window.endStage());
  } catch (error) {
    // The gateway took the submission, so a failed status check leaves its outcome unknown, not failed.
    console.error("Companies House confirmation statement status check failed:", error);
    result.replaceChildren(element("p", {}, window.companiesHouseGatewayPoll.checkFailedNote(submission.submissionNumber, error.message)));
    result.className = "outcome";
    offerNextStep(submission, () => checkOutcome(submission, headers, payload));
    return;
  }
  if (!window.companiesHouseGatewayPoll.isSettled(outcome)) {
    result.replaceChildren(element("p", {}, window.companiesHouseGatewayPoll.pendingNote(submission)));
    result.className = "outcome";
    offerNextStep(submission, () => checkOutcome(submission, headers, payload));
    return;
  }
  const notReceived = window.companiesHouseRejections.notReceivedHeadline(outcome);
  if (notReceived) {
    showSubmissionProgress(`${notReceived.title} ${notReceived.detail}`, {});
  } else if (outcome.statusCode === "ACCEPT") {
    showSubmissionProgress(window.siteText("ch.cs.accepted-outcome", "Companies House accepted the confirmation statement."), {});
  } else {
    showSubmissionProgress(
      ...window.companiesHouseGatewayPoll.statusSentence(
        window.siteText("ch.small.outcome", "Submission {number} was {status}."),
        outcome.submissionNumber,
        outcome.statusCode,
      ),
    );
  }
  result.className = outcome.statusCode === "ACCEPT" ? "outcome outcome--ok" : "outcome outcome--error";
  renderRejections(outcome.rejections);
  await renderFilingRecord(payload, outcome);
  if (outcome.statusCode === "ACCEPT") {
    renderPscFollowUp();
  }
  startAgainButton.style.display = "inline-block";
}

function confirmedOfficers() {
  return currentOfficers.map((officer) => ({
    name: textOrDash(officerDisplayName(officer)),
    role: slugOrDash(officer.officerRole),
    verification: officer.identityVerificationDetails
      ? window.siteText("ch.cs.identity-verified", "Identity verified")
      : window.siteText("ch.cs.identity-not-verified", "Identity not verified"),
  }));
}

function confirmedPscs() {
  return currentPscs.map((psc) => ({
    name: textOrDash(psc.name),
    control: textOrDash((psc.naturesOfControl || []).map(slugLabel).join(", ")),
    notifiedOn: textOrDash(window.companiesHouseLabels.formatCompanyDate(psc.notifiedOn)),
  }));
}

async function renderFilingRecord(payload, outcome) {
  const { confirmationStatementCopyHtml, todayText } = await import("../lib/filing-result-record.js");
  const html = confirmationStatementCopyHtml({
    company,
    payload,
    shareholdingsChanged: !deepEqual(payload.shareholdings, registerShareholdings),
    officers: confirmedOfficers(),
    pscs: confirmedPscs(),
    outcome,
    dateText: todayText(),
  });
  const parsed = new DOMParser().parseFromString(html, "text/html");
  document.getElementById("filingRecord").replaceChildren(...parsed.body.childNodes);
}

// The reader's language choice goes with a filing, so the receipt email of an accepted filing is in it.
function languageHeaders() {
  return window.siteLanguage && window.siteLanguage.current() === "cy" ? { "X-Site-Language": "cy" } : {};
}

async function handleSubmitFiling() {
  // Without a pass the route refuses the filing, so send nothing.
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("companiesHouse");
    return;
  }

  showLoading();
  hideStatus();
  const heldFiling = await import("../lib/companies-house-held-filing.js");
  document.getElementById("heldFiling").hidden = true;
  const govTestScenario = document.getElementById("govTestScenario").value.trim();
  const govTestScenarioHeaders = govTestScenario ? { "Gov-Test-Scenario": govTestScenario } : {};
  let payload;
  let submission;
  try {
    payload = { ...buildStatementPayload(), companyAuthCode };
    // The own presenter rides in the submit request alone. The record rendered afterwards is built from payload,
    // so it is kept off payload and sent separately.
    window.narrateStage(window.siteText("ch.narrate-sending-statement", "Sending the confirmation statement to Companies House..."));
    submission = await window.submitConfirmationStatement(ownPresenter ? { ...payload, ownPresenter } : payload, {
      ...govTestScenarioHeaders,
      ...languageHeaders(),
    });
    // The paid fee is used once Companies House takes the statement.
    paidStatement = null;
    showSubmissionProgress(...window.companiesHouseGatewayPoll.acknowledgedSentence(submission));
    showView("resultView");

    await checkOutcome(submission, { ...govTestScenarioHeaders, ...ownPresenterHeaders() }, payload);
  } catch (error) {
    // A fresh 402 from the submit route (the payment period is unpaid and no activity
    // charge has been paid for this company/reviewDate) sends the customer to Stripe
    // Checkout instead of showing an error - this is the live gate, independent of
    // filingData.paymentPeriodPaid, which can be stale by the time the customer submits.
    // A payment that came back (a 402 naming why it was refunded, or the 403 of a held account)
    // says so, and offers no new checkout. Nor does a payment that the page knows of and Submit has
    // not recorded: a new checkout would take the fee twice.
    const { isFeeRefusal, refundedText, paymentNotRecordedText } = await feeGate;
    if ((error.status === 402 || error.status === 403) && isFeeRefusal(error.body?.code)) {
      paidStatement = null;
      showStatus(refundedText(error.body), "error");
      return;
    }
    if (error.status === 402 && payload && isFeePaidFor(payload)) {
      showStatus(paymentNotRecordedText(), "error");
      return;
    }
    if (error.status === 402 && payload) {
      await startActivityCheckout(payload.companyNumber, payload.reviewDate);
      return;
    }
    if (window.EntitlementStatus?.isBundleRefusal(error)) {
      window.EntitlementStatus.showPassNeeded("companiesHouse");
      return;
    }
    if (heldFiling.isFilingInProgress(error)) {
      const held = await heldFiling.askAboutHeldFiling(error, (submissionNumber) =>
        window.pollConfirmationStatement(submissionNumber, { ...govTestScenarioHeaders, ...ownPresenterHeaders() }),
      );
      hideStatus();
      heldFiling.showHeldFiling(document.getElementById("heldFiling"), held, error, () =>
        document.getElementById("submitFilingBtn").click(),
      );
      if (heldFiling.isHeldFilingAccepted(held)) {
        for (const id of ["previewIntro", "submitFilingBtn", "previewFeeMessage"]) document.getElementById(id).style.display = "none";
      }
      return;
    }
    console.error("Companies House confirmation statement filing failed:", error);
    showStatus(
      await submissionErrorText(
        error,
        submission || (await filingFailure).isKnownNotFiled(error)
          ? window.siteText("ch.cs.file-failed", "Failed to file the confirmation statement with Companies House.")
          : statementOutcomeNotKnownText(),
      ),
      "error",
    );
    await showFilingFailure(
      error,
      submission
        ? window.siteText("ch.cs.failure-sent-held", "Companies House has the statement (submission {number}).", {
            number: submission.submissionNumber,
          })
        : (await filingFailure).isKnownNotFiled(error)
          ? window.siteText("ch.cs.failure-sent-none", "Companies House did not take the confirmation statement. Nothing was filed.")
          : statementOutcomeNotKnownText(),
    );
  } finally {
    hideLoading();
  }
}

// Opens a Stripe Checkout Session for this one filing's fee. Checkout is a full top-level
// redirect, so it clears every in-memory variable this page holds - the company
// authentication code and the directors' personal codes are never written to storage to
// survive that round trip, so the return (see resumeAfterActivityCheckout below) re-collects
// them through the normal authView step rather than resuming mid-form.
async function startActivityCheckout(companyNumber, reviewDate) {
  showLoading();
  try {
    const stripeCheckout = await import("/lib/stripe-checkout.js");
    await stripeCheckout.startActivityCheckout({
      activityId: CONFIRMATION_STATEMENT_ACTIVITY_ID,
      subjectKey: `${companyNumber}:${reviewDate}`,
      beforeRedirect: () => sessionStorage.setItem(CHECKOUT_RESUME_KEY, JSON.stringify({ companyNumber, reviewDate })),
    });
  } finally {
    hideLoading();
  }
}

async function resumeAfterActivityCheckout({ companyNumber, reviewDate }) {
  paidStatement = { companyNumber, reviewDate };
  await lookUpCompany(companyNumber);
  if (company) {
    showStatus(
      window.siteText("ch.cs.payment-received", "Payment received for this filing. Enter the company authentication code to finish it."),
      "success",
    );
  }
}

function updateGovTestScenarioVisibility() {
  const developerModeEnabled = sessionStorage.getItem("showDeveloperOptions") === "true";
  document.getElementById("govTestScenarioGroup").style.display = developerModeEnabled ? "block" : "none";
}
updateGovTestScenarioVisibility();
window.addEventListener("developer-mode-changed", updateGovTestScenarioVisibility);

function startAgain() {
  company = null;
  paidStatement = null;
  companyAuthCode = "";
  ownPresenter = null;
  filingData = null;
  currentDirectors = [];
  currentOfficers = [];
  currentPscs = [];
  document.getElementById("companyForm").reset();
  document.getElementById("authForm").reset();
  syncOwnPresenterFields();
  document.getElementById("reviewForm").reset();
  document.getElementById("directorRowsContainer").replaceChildren();
  document.getElementById("shareClassesContainer").replaceChildren();
  document.getElementById("shareholdingsContainer").replaceChildren();
  document.getElementById("rejections").style.display = "none";
  document.getElementById("filingRecord").replaceChildren();
  document.getElementById("pscFollowUp").style.display = "none";
  document.getElementById("startAgainBtn").style.display = "none";
  document.getElementById("checkAgainBtn").style.display = "none";
  document.getElementById("previewFeeMessage").style.display = "none";
  document.getElementById("submitFilingBtn").textContent = window.siteText("ch.cs.submit", "Submit to Companies House");
  document.getElementById("submitFilingBtn").style.display = "";
  hideStatus();
  showView("companyView");
}

// A Stripe Checkout redirect is a full top-level navigation, so it lands back here as a
// fresh page load - resume the journey from the checkout query params rather than any
// in-memory state, which this reload has already lost. Waits for submit.js (the module
// script that defines window.getCompanyProfile and friends) the same way
// changeRegisteredEmail.html's resumePendingFilingIfReady does, since a plain script runs
// before a type="module" script has finished.
function resumeAfterCheckoutIfReady() {
  const params = new URLSearchParams(window.location.search);
  const checkoutResult = params.get("checkout");
  if (!checkoutResult) return;

  const url = new URL(window.location);
  url.searchParams.delete("checkout");
  url.searchParams.delete("session_id");
  window.history.replaceState({}, "", url);

  if (checkoutResult !== "success") {
    showStatus(
      window.siteText("ch.cs.payment-not-completed", "Payment was not completed. Choose Pay and submit again when ready."),
      "warning",
    );
    return;
  }

  const pending = JSON.parse(sessionStorage.getItem(CHECKOUT_RESUME_KEY) ?? "null");
  sessionStorage.removeItem(CHECKOUT_RESUME_KEY);
  if (pending?.companyNumber) {
    resumeAfterActivityCheckout(pending);
  }
}

if (window.__submitReady__) {
  resumeAfterCheckoutIfReady();
} else {
  document.addEventListener("submit-ready", resumeAfterCheckoutIfReady, { once: true });
}

confirmationStatementFields.then((fields) => fields.showConfirmationStatementFields(document));

document.getElementById("companyForm").addEventListener("submit", handleCompanySubmit);
document.getElementById("authForm").addEventListener("submit", handleAuthSubmit);
document.getElementById("useOwnPresenter").addEventListener("change", syncOwnPresenterFields);
document.getElementById("reviewForm").addEventListener("submit", handleReviewFormSubmit);
document.getElementById("addShareClassBtn").addEventListener("click", () => addShareClassRow());
document.getElementById("addShareholdingBtn").addEventListener("click", () => addShareholdingRow());
document.getElementById("shareholdingsContainer").addEventListener("click", (event) => {
  if (event.target.classList.contains("add-transfer-row")) {
    const holdingIndex = event.target.getAttribute("data-holding-index");
    const transfersContainer = document.querySelector(`.transfers-container[data-holding-index="${holdingIndex}"]`);
    const nextTransferIndex = transfersContainer.querySelectorAll("[data-transfer-row]").length;
    if (nextTransferIndex >= MAX_TRANSFERS_PER_SHAREHOLDING) {
      showStatus(
        window.siteText("ch.cs.max-transfers", "A shareholding may carry at most {max} transfers.", {
          max: MAX_TRANSFERS_PER_SHAREHOLDING,
        }),
        "error",
      );
      return;
    }
    transfersContainer.append(buildTransferRow(holdingIndex, nextTransferIndex));
  }
  if (event.target.classList.contains("remove-transfer-row")) {
    event.target.closest("[data-transfer-row]").remove();
  }
  if (event.target.classList.contains("add-joint-holder-row")) {
    const holdingIndex = Number.parseInt(event.target.getAttribute("data-holding-index"), 10);
    if (!Number.isInteger(holdingIndex)) return;
    const jointHoldersContainer = document.querySelector(`.joint-holders-container[data-holding-index="${holdingIndex}"]`);
    const nextShareholderIndex = jointHoldersContainer.querySelectorAll("[data-shareholder-row]").length;
    if (nextShareholderIndex >= MAX_JOINT_HOLDERS_PER_SHAREHOLDING) {
      showStatus(
        window.siteText("ch.cs.max-joint-holders", "A shareholding may carry at most {max} joint holders.", {
          max: MAX_JOINT_HOLDERS_PER_SHAREHOLDING,
        }),
        "error",
      );
      return;
    }
    jointHoldersContainer.append(buildJointHolderRow(holdingIndex, nextShareholderIndex));
  }
  if (event.target.classList.contains("remove-joint-holder-row")) {
    event.target.closest("[data-shareholder-row]").remove();
  }
});
document.getElementById("shareCurrency").addEventListener("input", syncShareCurrencyPrefixes);
document.getElementById("backToReviewBtn").addEventListener("click", () => showView("reviewView"));
// One filing at a time: a second press while it is on its way does nothing.
document.getElementById("submitFilingBtn").addEventListener("click", window.guardOnce(handleSubmitFiling, "submitFilingBtn"));
document.getElementById("startAgainBtn").addEventListener("click", startAgain);
window.changeCompany.followLink(() => company, startAgain);
