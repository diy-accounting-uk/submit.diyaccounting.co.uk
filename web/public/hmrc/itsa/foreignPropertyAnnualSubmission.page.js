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

const PENDING_KEY = "pendingForeignPropertyAnnualRequest";
const FHL_PREFIX = "fhl";
const ENTRY_ID_PREFIX = "fa";
const FHL_NAME = siteText("itsa.fhl-eea", "Furnished holiday lettings in the EEA");
const MONEY_HINT = siteText("itsa.money-example", "For example, £600 or £193.54");

const JOURNEY_LINKS = [
  { href: "dashboard.html", text: siteText("itsa.link-back", "Back to Income Tax") },
  { href: "obligations.html", text: siteText("itsa.link-obligations", "See your obligations") },
];

const TYPED_FIGURES = siteText("itsa-fp-annual.typed-figures", "Not from your records: type these here.");
const TYPED_CLAIMS = siteText(
  "itsa-fp-annual.typed-claims",
  "Claims: type these here. The cost of replacing domestic items fills from your records.",
);
const A_CLAIM = siteText("itsa.uk-a-claim", "A claim: type it here.");
// The one figure of the year that a DIYA-GL book holds.
const RECORDS_ID = "costOfReplacingDomesticItems";

const ADJUSTMENT_FIELDS = [
  {
    id: "balancingCharge",
    label: siteText("itsa.field-balancing-charge", "Balancing charge"),
    hint: MONEY_HINT,
  },
  {
    id: "privateUseAdjustment",
    label: siteText("itsa.field-private-use-adjustment", "Private use adjustment"),
    hint: `${MONEY_HINT}. ${siteText("itsa-fp-annual.private-use-hint", "Cannot be entered with the property income allowance; HMRC rejects the combination.")}`,
  },
];

const PROPERTY_INCOME_ALLOWANCE_FIELD = {
  id: "propertyIncomeAllowance",
  label: siteText("itsa.field-property-income-allowance", "Property income allowance"),
  hint: `${A_CLAIM} ${MONEY_HINT}. ${siteText("itsa-fp-annual.pia-hint", "At most £1,000 for the tax year, across all your properties in the UK and abroad. It takes the place of every expense and every other allowance of those properties, the UK ones included.")}`,
};

const ENTRY_ALLOWANCE_FIELDS = [
  { id: "annualInvestmentAllowance", label: siteText("itsa.field-annual-investment-allowance", "Annual investment allowance") },
  {
    id: "costOfReplacingDomesticItems",
    label: siteText("itsa.field-cost-of-replacing-domestic-items", "Cost of replacing domestic items"),
  },
  { id: "otherCapitalAllowance", label: siteText("itsa.field-other-capital-allowance", "Other capital allowance") },
  { id: "zeroEmissionsCarAllowance", label: siteText("itsa.field-zero-emissions-car-allowance", "Zero emissions car allowance") },
];

// HMRC takes these two allowances for 2024-25 and before only.
const DATED_ENTRY_ALLOWANCE_FIELDS = [
  {
    id: "zeroEmissionsGoodsVehicleAllowance",
    label: siteText("itsa.field-zero-emissions-goods-vehicle-allowance", "Zero emissions goods vehicle allowance"),
  },
  { id: "electricChargePointAllowance", label: siteText("itsa.field-electric-charge-point-allowance", "Electric charge point allowance") },
];

const FHL_ALLOWANCE_FIELDS = [
  { id: "annualInvestmentAllowance", label: siteText("itsa.field-annual-investment-allowance", "Annual investment allowance") },
  { id: "otherCapitalAllowance", label: siteText("itsa.field-other-capital-allowance", "Other capital allowance") },
  { id: "zeroEmissionsCarAllowance", label: siteText("itsa.field-zero-emissions-car-allowance", "Zero emissions car allowance") },
  { id: "electricChargePointAllowance", label: siteText("itsa.field-electric-charge-point-allowance", "Electric charge point allowance") },
];

let loaded = { nino: "", businessId: "", taxYear: "" };
let loadedDated = false;
let loadedMode = "country";
let entries = null;
// HMRC's list of the properties, from 2026-27.
let loadedProperties = [];
// The figures of the records, by country or property: { [key]: { amount, source } }, or null before a fill.
let recordFigures = null;
const claimRows = new Map();

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

function isDated(taxYear) {
  return window.itsaSubmissionModel.resolveItsaSubmissionModel(taxYear) === "dated";
}

const byId = (prefix, id) => document.getElementById(`${prefix}-${id}`);

// A country's or a property's field is led by its SA106 box. The SA106 has no box of its own for
// the furnished holiday lettings in the EEA, so their fields keep their labels.
function moneyGroup(prefix, field) {
  const group = { id: `${prefix}-${field.id}`, label: field.label, min: 0 };
  const hint = field.hint || MONEY_HINT;
  if (prefix === FHL_PREFIX) return window.selfEmploymentExpenses.moneyGroup(group, hint);
  if (field.id !== RECORDS_ID) return window.foreignPropertyRegister.moneyGroup(field.id, group, hint);
  const held = el("p", { id: `${prefix}-heldByHmrc`, className: "hint" });
  return window.foreignPropertyRegister.recordFigure(field.id, group, [held]);
}

// The error of a mixed allowance stands at one entry's choice, and an answer in any entry can settle it.
document.getElementById("annualEditForm").addEventListener("change", (event) => {
  document.querySelectorAll('input[value="propertyIncome"][aria-invalid="true"]').forEach((input) => {
    if (input !== event.target) input.dispatchEvent(new Event("change"));
  });
});

const records = window.foreignPropertyRecords.create({
  statement: document.getElementById("recordsStatement"),
  form: () => loaded,
  onEmpty: () => {
    recordFigures = null;
    drawRecordFigures();
  },
});

// Shows the records' figure of each entry, or that it waits for them.
function drawRecordFigures() {
  (entries?.entries() ?? []).forEach(({ prefix, key }) => {
    const input = byId(prefix, RECORDS_ID);
    const group = input.closest(".form-group");
    const figure = recordFigures?.[key];
    input.value = figure ? window.formatGbp(figure.amount) : "";
    input.hidden = !figure;
    group.querySelector(".vat-box-pending")?.remove();
    if (figure) return;
    const waiting = recordFigures
      ? siteText("itsa.fp-records-none", "None in your records")
      : siteText("vat.statement-pending", "Fills from your records");
    group.append(el("span", { className: "vat-box-pending", textContent: waiting }));
  });
}

// Puts the records' figures in their entries. A country that is not on the form gets an entry, and an
// entry with such a cost claims the itemised allowances unless the person claims the other one.
function showRecordFigures(result, fillSource) {
  const notes = [];
  const held = new Map(entries.entries().map(({ key, prefix }) => [key, prefix]));
  const waiting = [...held].find(([key]) => !key)?.[1];
  recordFigures = {};
  for (const { key, name, figures } of result.entries) {
    if (!held.has(key) && loadedMode === "property") {
      notes.push(
        siteText(
          "itsa.fp-records-not-held",
          "HMRC's list has no property with the ID of {property}, so its figure does not go. Check the ID in your DIYA-GL book.",
          {
            property: name,
          },
        ),
      );
      continue;
    }
    if (!held.has(key)) held.set(key, entries.addCountry({ countryCode: key }));
    const prefix = held.get(key);
    recordFigures[key] = figures[`allowances.${RECORDS_ID}`];
    if (allowanceType(prefix) === "") byId(prefix, "allowanceTypeItemised").checked = true;
    if (allowanceType(prefix) === "propertyIncome") {
      notes.push(
        siteText(
          "itsa.fp-records-other-allowance",
          "{entry} claims the property income allowance, so its cost of replacing domestic items does not go. Choose the itemised allowances to claim it.",
          { entry: name },
        ),
      );
    }
    updateAllowanceFields(prefix);
  }
  if (waiting && held.size > 1) document.querySelector(`#${waiting} .foreign-property-remove`)?.click();
  drawRecordFigures();
  records.showFill(fillSource);
  return notes;
}

function allowanceChoice(prefix, value, id, text, checked) {
  const radioId = `${prefix}-allowanceType${id}`;
  return el("div", { className: "choice" }, [
    el("input", { type: "radio", id: radioId, name: `${prefix}-allowanceType`, value, checked }),
    el("label", { htmlFor: radioId, textContent: text }),
  ]);
}

// Adjustments and allowances for one section: an entry (a country or a property) or the EEA
// furnished holiday lettings. HMRC takes the property income allowance or the itemised allowances,
// never both, so only the chosen set of fields is on the page.
function mountSection(container, prefix, { fhl, dated }) {
  const adjustments = ADJUSTMENT_FIELDS.map((field) => moneyGroup(prefix, field));
  if (fhl) {
    adjustments.push(
      el("div", { className: "choice" }, [
        el("input", { type: "checkbox", id: `${prefix}-periodOfGraceAdjustment`, name: `${prefix}-periodOfGraceAdjustment` }),
        el("label", {
          htmlFor: `${prefix}-periodOfGraceAdjustment`,
          textContent: siteText("itsa.field-period-of-grace-adjustment", "Period of grace adjustment"),
        }),
      ]),
    );
  }
  const itemisedFields = fhl ? FHL_ALLOWANCE_FIELDS : [...ENTRY_ALLOWANCE_FIELDS, ...(dated ? DATED_ENTRY_ALLOWANCE_FIELDS : [])];
  const choices = el("fieldset", { className: "form-group" }, [
    el("legend", { textContent: siteText("itsa.allowances-which", "Which allowances do you claim?") }),
    allowanceChoice(prefix, "", "None", siteText("itsa.allowances-neither", "Neither"), true),
    allowanceChoice(
      prefix,
      "propertyIncome",
      "PropertyIncome",
      siteText("itsa.field-property-income-allowance", "Property income allowance"),
      false,
    ),
    allowanceChoice(prefix, "itemised", "Itemised", siteText("itsa.allowances-itemised", "Itemised allowances"), false),
  ]);
  const incomeBlock = el("div", { id: `${prefix}-propertyIncomeAllowanceFields` }, [moneyGroup(prefix, PROPERTY_INCOME_ALLOWANCE_FIELD)]);
  const itemisedBlock = el("div", { id: `${prefix}-itemisedAllowanceFields` }, [
    el("p", { className: "hint", textContent: fhl ? TYPED_FIGURES : TYPED_CLAIMS }),
    ...itemisedFields.map((field) => moneyGroup(prefix, field)),
  ]);
  if (!fhl) {
    const rowsContainer = el("div", { id: `${prefix}-sbaRows` });
    itemisedBlock.append(rowsContainer);
    claimRows.set(
      prefix,
      window.structuredBuildingAllowanceRows.create(rowsContainer, {
        idPrefix: `${prefix}-sba`,
        title: window.foreignPropertyRegister.labelOf("structuredBuildingAllowance", {
          id: `${prefix}-sba`,
          label: siteText("itsa.field-structures-and-buildings-allowance", "Structures and Buildings Allowance"),
        }),
        intro: siteText("itsa-uk-annual.sba-intro", "One claim for each building. Cannot be used with the property income allowance."),
      }),
    );
  }
  container.replaceChildren(
    el("h3", { textContent: siteText("itsa.adjustments", "Adjustments") }),
    el("p", { className: "hint", textContent: TYPED_FIGURES }),
    ...adjustments,
    el("h3", { textContent: siteText("itsa.allowances", "Allowances") }),
    choices,
    incomeBlock,
    itemisedBlock,
  );
  choices.addEventListener("change", () => updateAllowanceFields(prefix));
  updateAllowanceFields(prefix);
}

function allowanceType(prefix) {
  return document.querySelector(`input[name="${prefix}-allowanceType"]:checked`)?.value || "";
}

function updateAllowanceFields(prefix) {
  const type = allowanceType(prefix);
  byId(prefix, "propertyIncomeAllowanceFields").hidden = type !== "propertyIncome";
  byId(prefix, "itemisedAllowanceFields").hidden = type !== "itemised";
  document.querySelectorAll(`#${prefix}-propertyIncomeAllowanceFields input`).forEach((field) => {
    field.disabled = type !== "propertyIncome";
  });
  document.querySelectorAll(`#${prefix}-itemisedAllowanceFields input`).forEach((field) => {
    field.disabled = type !== "itemised";
  });
  claimRows.get(prefix)?.setDisabled(type !== "itemised");
}

function numberOrUndefined(text) {
  if (String(text ?? "").trim() === "") return undefined;
  const value = window.parseMoneyInput(text);
  return value === 0 || value === null ? undefined : value;
}

function readFigure(prefix, id) {
  return numberOrUndefined(byId(prefix, id).value);
}

function compact(values) {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

// One section as { adjustments, allowances }, leaving out a figure that is blank or 0.
function readSection(prefix, { fhl, dated }) {
  const adjustments = compact(Object.fromEntries(ADJUSTMENT_FIELDS.map((field) => [field.id, readFigure(prefix, field.id)])));
  if (fhl && byId(prefix, "periodOfGraceAdjustment").checked) adjustments.periodOfGraceAdjustment = true;
  const type = allowanceType(prefix);
  let allowances = {};
  if (type === "propertyIncome") {
    allowances = compact({ propertyIncomeAllowance: readFigure(prefix, "propertyIncomeAllowance") });
  } else if (type === "itemised") {
    const fields = fhl ? FHL_ALLOWANCE_FIELDS : [...ENTRY_ALLOWANCE_FIELDS, ...(dated ? DATED_ENTRY_ALLOWANCE_FIELDS : [])];
    allowances = compact(Object.fromEntries(fields.map((field) => [field.id, readFigure(prefix, field.id)])));
    const claims = claimRows.get(prefix)?.read() || [];
    if (claims.length > 0) allowances.structuredBuildingAllowance = claims;
  }
  return { adjustments, allowances };
}

function hasFigures(section) {
  return Object.keys(section.adjustments).length > 0 || Object.keys(section.allowances).length > 0;
}

// Fills one section from HMRC's loaded section.
function applySection(prefix, section, { fhl }) {
  const adjustments = section?.adjustments || {};
  const allowances = section?.allowances || {};
  ADJUSTMENT_FIELDS.forEach((field) => {
    if (adjustments[field.id] !== undefined) byId(prefix, field.id).value = adjustments[field.id];
  });
  if (fhl) byId(prefix, "periodOfGraceAdjustment").checked = adjustments.periodOfGraceAdjustment === true;
  if (allowances.propertyIncomeAllowance !== undefined) {
    byId(prefix, "allowanceTypePropertyIncome").checked = true;
    byId(prefix, "propertyIncomeAllowance").value = allowances.propertyIncomeAllowance;
  } else if (Object.keys(allowances).length > 0) {
    byId(prefix, "allowanceTypeItemised").checked = true;
    Object.entries(allowances).forEach(([key, value]) => {
      const field = byId(prefix, key);
      if (field && (fhl || key !== RECORDS_ID)) field.value = value;
    });
    if (!fhl && allowances[RECORDS_ID] !== undefined) {
      byId(prefix, "heldByHmrc").textContent = siteText("itsa.fp-hmrc-holds", "HMRC holds {amount} now.", {
        amount: window.formatGbp(allowances[RECORDS_ID]),
      });
    }
    claimRows.get(prefix)?.set(allowances.structuredBuildingAllowance);
  }
  updateAllowanceFields(prefix);
}

// Starts the page's entries again for a tax year: the FHL section up to 2024-25, then one
// fieldset for each country (up to 2025-26) or each property (2026-27 on).
function mountEntries(taxYear) {
  claimRows.clear();
  recordFigures = null;
  loadedDated = isDated(taxYear);
  const fhlContainer = document.getElementById("fhlAnnual");
  if (loadedDated) {
    const section = el("div");
    fhlContainer.replaceChildren(
      el("fieldset", { className: "form-group foreign-property-entry", id: "fhlEea" }, [
        el("legend", { textContent: siteText("itsa.fhl-eea-long", "Furnished holiday lettings in the European Economic Area") }),
        el("p", {
          className: "hint",
          textContent: siteText(
            "itsa-fp-annual.fhl-hint",
            "Furnished holiday lettings ended on 5 April 2025. Fill this in only for a year before then, with every such letting in the EEA added together.",
          ),
        }),
        section,
      ]),
    );
    mountSection(section, FHL_PREFIX, { fhl: true, dated: true });
  } else {
    fhlContainer.replaceChildren();
  }
  const mode = window.itsaSubmissionModel.resolveForeignPropertyEntryKey(taxYear) === "propertyId" ? "property" : "country";
  loadedMode = mode;
  document.getElementById("annualBoxes").replaceChildren(window.foreignPropertyRegister.boxesLine());
  entries = window.foreignPropertyEntries.create(document.getElementById("annualEntries"), {
    idPrefix: ENTRY_ID_PREFIX,
    mode,
    renderBody: (body, prefix) => {
      mountSection(body, prefix, { fhl: false, dated: loadedDated });
      // The entry is on the page once this returns.
      queueMicrotask(drawRecordFigures);
    },
  });
  document.getElementById("annualEntries").addEventListener("change", drawRecordFigures);
  return mode;
}

// The notes under the load: a tax year with no property or no submission yet, and figures HMRC
// holds for a property that is not in the list. They stay on the form until the next load.
function showLoadNotes(notes) {
  const container = document.getElementById("loadNotes");
  container.replaceChildren(
    ...notes.map(({ text, linkText }) =>
      el("p", { className: "hint" }, [
        text,
        ...(linkText ? [" ", el("a", { href: "foreignPropertyDetails.html", textContent: linkText }), "."] : []),
      ]),
    ),
  );
}

// Fills the page from HMRC's annual submission. Returns the property ids HMRC holds figures for
// that are not in the list of properties.
function applySubmission(submission, mode) {
  if (loadedDated) applySection(FHL_PREFIX, submission?.foreignFhlEea, { fhl: true });
  const unknown = [];
  const list = Array.isArray(submission?.foreignProperty) ? submission.foreignProperty : [];
  if (mode === "country") {
    list.forEach((entry) => {
      const prefix = entries.addCountry({ countryCode: entry.countryCode });
      applySection(prefix, entry, { fhl: false });
    });
  } else {
    const held = new Map(entries.entries().map((item) => [item.key, item.prefix]));
    list.forEach((entry) => {
      if (held.has(entry.propertyId)) applySection(held.get(entry.propertyId), entry, { fhl: false });
      else unknown.push(entry.propertyId);
    });
  }
  return unknown;
}

async function loadAnnual(criteria, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const mode = mountEntries(criteria.taxYear);
  loaded = { nino: criteria.nino, businessId: criteria.businessId, taxYear: criteria.taxYear };
  window.booksImport.forgetBook();
  records.empty();
  const notes = [];
  if (mode === "property") {
    const result = await window.getForeignPropertyDetails(
      criteria.nino,
      criteria.businessId,
      criteria.taxYear,
      hmrcGrantId,
      govClientHeaders,
      criteria.runFraudPreventionHeaderValidation,
      null,
    );
    loadedProperties = result?.foreignPropertyDetails || [];
    entries.setProperties(loadedProperties);
    if (loadedProperties.length === 0) {
      notes.push({
        text: siteText("itsa-fp-annual.no-properties", "HMRC holds no foreign properties for this tax year. Add one on"),
        linkText: siteText("itsa-fp-annual.no-properties-link", "the foreign property details page first"),
      });
    }
  }
  // HMRC's retrieve answers not-found when it is sent no Gov-Test-Scenario, and refuses one named
  // NOT_FOUND. So that choice sends none, and a synthetic account with no choice sends the named one.
  // A live account never carries a sandbox header.
  const scenario =
    criteria.testScenario === "NOT_FOUND"
      ? null
      : window.resolveSyntheticTestScenario(criteria.testScenario, await window.readHmrcAccount(), "FOREIGN_PROPERTY");
  const { heldAnnual, nothingHeldText } = await import("../../lib/itsa-held-annual.js");
  const { submission, nothingHeld } = await heldAnnual(() =>
    window.getForeignPropertyAnnual(
      criteria.nino,
      criteria.businessId,
      criteria.taxYear,
      hmrcGrantId,
      govClientHeaders,
      criteria.runFraudPreventionHeaderValidation,
      scenario,
    ),
  );
  if (nothingHeld) notes.push({ text: nothingHeldText() });
  const unknown = applySubmission(submission, mode);
  if (unknown.length > 0) {
    notes.push({
      text: siteText(
        "itsa-fp-annual.unknown-property",
        "HMRC holds figures for a property that is not in your list. Check the foreign property details page before you save, or those figures are lost.",
      ),
    });
  }
  showLoadNotes(notes);
  document.getElementById("loadCriteriaForm").style.display = "none";
  document.getElementById("annualEditForm").style.display = "block";
}

function receiptEntries(annualDetails, names) {
  const withFigures = (name, id, section) => ({ id, name, adjustments: section.adjustments, allowances: section.allowances });
  const result = [];
  if (annualDetails.foreignFhlEea) result.push(withFigures(FHL_NAME, "fhl", annualDetails.foreignFhlEea));
  annualDetails.foreignProperty.forEach((entry, index) => {
    result.push(withFigures(names[entry.countryCode ?? entry.propertyId], String(index + 1), entry));
  });
  return result;
}

// The result states what HMRC accepted (the tax year, the business, HMRC's reference and the stored receipt)
// above the copy of the figures sent.
async function showSavedRecord(annualDetails, names, saved) {
  const { renderItsaFilingResult } = await import("../../lib/itsa-filing-result.js");
  renderItsaFilingResult(document.getElementById("annualSubmissionResults"), {
    heading: siteText("itsa.result-annual-saved", "Annual submission saved"),
    filed: siteText("itsa.result-filed-foreign-property-annual", "Foreign property annual submission"),
    filing: annualDetails,
    result: saved,
    partOfTaxReturn: true,
  });
  const { annualCopyHtml, mountCopy } = await import("../../lib/itsa-submission-record.js");
  mountCopy(
    document.getElementById("annualSubmissionCopy"),
    annualCopyHtml({
      kind: "foreign-property",
      nino: annualDetails.nino,
      businessId: annualDetails.businessId,
      taxYear: annualDetails.taxYear,
      savedAt: new Date().toISOString(),
      correlationId: saved?.correlationId,
      sent: { entries: receiptEntries(annualDetails, names) },
      links: JOURNEY_LINKS,
    }),
  );
  document.getElementById("annualEditForm").style.display = "none";
  document.getElementById("annualSubmissionResults").style.display = "block";
}

async function saveAnnual(request, hmrcGrantId) {
  const govClientHeaders = await getGovClientHeaders();
  const { annualDetails, names, runFraudPreventionHeaderValidation } = request;
  // The scenario on the load form exists for the retrieve, whose sandbox default is not-found.
  // Create and amend does not accept those values, so a save never forwards it.
  const saved = await window.putForeignPropertyAnnual(annualDetails, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation);
  await showSavedRecord(annualDetails, names, saved);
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

async function runRequest(request, hmrcGrantId) {
  try {
    showLoading();
    hideStatus();
    if (request.action === "load") {
      showStatus(siteText("itsa.annual-loading", "Loading annual submission..."), "info");
      await loadAnnual(request.criteria, hmrcGrantId);
      hideStatus();
    } else {
      await window.fileWithHmrc(
        {
          sending: siteText("itsa-fp-annual.narrate-sending", "Sending the foreign property annual submission to HMRC..."),
          notSent: siteText("itsa-fp-annual.failure-not-sent", "HMRC has not got the annual submission."),
          answers: siteText("ct.failure-answers-in-form", "Your answers are still in this form."),
        },
        () => saveAnnual(request, hmrcGrantId),
      );
      return "filed";
    }
  } catch (error) {
    // A failed save is told in the failure panel, so the page adds no message of its own.
    const told = request.action !== "load";
    if (window.EntitlementStatus?.isBundleRefusal(error)) {
      window.EntitlementStatus.showPassNeeded("hmrc");
    } else if (error.status === 401) {
      window.hmrcScopeCheck.clearHmrcToken();
      sessionStorage.removeItem("hmrcTokenScope");
      if (!told) showStatus(siteText("itsa.token-expired-retry", "Access token expired. Please try again."), "error");
    } else if (error.status === 403 && error.reason === "tokens_exhausted") {
      hideStatus();
      window.SubmissionCost?.refresh();
    } else if (!told) {
      showStatus(siteText("itsa.annual-load-failed", "Failed to load the annual submission: {reason}", { reason: error.message }), "error");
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
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(request));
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
  if (pending.action === "save") restoreForm(pending);
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  if (pending.action === "load") document.getElementById("taxYear").value = pending.criteria.taxYear;
  await runRequest(pending, hmrcGrantId);
}

// Draws the form again as it was for a person who comes back from HMRC's sign-in with a save.
function restoreForm({ annualDetails, kept }) {
  if (!kept) return;
  const mode = mountEntries(annualDetails.taxYear);
  ({ loaded, loadedProperties } = kept);
  if (mode === "property") entries.setProperties(loadedProperties);
  applySubmission(annualDetails, mode);
  recordFigures = kept.recordFigures;
  drawRecordFigures();
  records.restore(kept.fill);
  document.querySelectorAll("#annualEntries [id$=-heldByHmrc]").forEach((line) => (line.textContent = ""));
  document.getElementById("loadCriteriaForm").style.display = "none";
  document.getElementById("annualEditForm").style.display = "block";
}

async function handleLoadSubmission(event) {
  event.preventDefault();
  if (!window.formErrors.requireFields(["nino", "businessId", "taxYear"])) return;
  await ensureAuthorizedThen({ action: "load", criteria: readCriteria() });
}

// The problems that stop a save: money fields HMRC would refuse, a country not chosen, a
// Structures and Buildings Allowance claim that is not complete, and nothing to send.
const PROPERTY_INCOME_ALLOWANCE_LIMIT = 1000;

// One person has one allowance for all their properties, so the entries together claim no more than the limit.
function propertyIncomeAllowanceProblems() {
  const claims = [...(loadedDated ? [FHL_PREFIX] : []), ...entries.entries().map(({ prefix }) => prefix)]
    .filter((prefix) => allowanceType(prefix) === "propertyIncome")
    .map((prefix) => ({ input: byId(prefix, "propertyIncomeAllowance"), amount: readFigure(prefix, "propertyIncomeAllowance") ?? 0 }));
  const pence = claims.reduce((sum, { amount }) => sum + Math.round(amount * 100), 0);
  if (pence <= PROPERTY_INCOME_ALLOWANCE_LIMIT * 100) return [];
  return [
    {
      input: claims.findLast(({ amount }) => amount > 0).input,
      message: siteText(
        "itsa-fp-annual.pia-over-limit",
        "The property income allowance is at most £1,000 for the tax year across all your properties, and you have entered {total}",
        { total: window.formatGbp(pence / 100) },
      ),
    },
  ];
}

// The property income allowance is for all of a person's properties or for none: with it, no property has another
// allowance or an expense. HMRC checks one entry at a time and takes the mix.
function mixedAllowanceProblems() {
  const sections = [
    ...(loadedDated ? [{ prefix: FHL_PREFIX, name: FHL_NAME, fhl: true }] : []),
    ...entries
      .entries()
      .filter(({ key }) => key)
      .map(({ prefix, key }) => ({ prefix, name: entryName(prefix, key), fhl: false })),
  ].map((section) => ({ ...section, ...readSection(section.prefix, { fhl: section.fhl, dated: loadedDated }) }));
  const claiming = sections.filter(({ allowances }) => allowances.propertyIncomeAllowance !== undefined);
  const others = sections.filter(
    (section) =>
      !claiming.includes(section) && (Object.keys(section.allowances).length > 0 || section.adjustments.privateUseAdjustment !== undefined),
  );
  if (claiming.length === 0 || others.length === 0) return [];
  const named = (list) => list.map(({ name }) => name).join("; ");
  return [
    {
      input: byId(claiming[0].prefix, "allowanceTypePropertyIncome"),
      message: siteText(
        "itsa-fp-annual.pia-mixed",
        "The property income allowance is for all your properties or for none, and there are other claims for {others}. Choose Neither for {others} and clear its private use adjustment, or choose another answer for {claimed}.",
        { claimed: named(claiming), others: named(others) },
      ),
      passes: () => mixedAllowanceProblems().length === 0,
    },
  ];
}

function saveProblems() {
  const problems = [...entries.validate(), ...propertyIncomeAllowanceProblems(), ...mixedAllowanceProblems()];
  const itemised = entries.entries().filter(({ prefix }) => allowanceType(prefix) === "itemised");
  itemised.forEach(({ prefix }) => problems.push(...(claimRows.get(prefix)?.validate() || [])));
  // The itemised allowances hold a figure of the records, and a save takes the place of what HMRC holds.
  if (itemised.length > 0) problems.push(...records.problems());
  return problems;
}

// The name an entry carries on the saved record: the country, or "<name> (<country>)" for a property.
function entryName(prefix, key) {
  if (loadedMode === "country") return window.countryCodes.countryName(key);
  return document.querySelector(`#${prefix} > legend`).textContent;
}

function readAnnualDetails() {
  const keyName = loadedMode === "country" ? "countryCode" : "propertyId";
  const foreignProperty = [];
  const names = {};
  entries.entries().forEach(({ prefix, key }) => {
    if (!key) return;
    const section = readSection(prefix, { fhl: false, dated: loadedDated });
    if (!hasFigures(section)) return;
    foreignProperty.push({ [keyName]: key, ...section });
    names[key] = entryName(prefix, key);
  });
  const fhlSection = loadedDated ? readSection(FHL_PREFIX, { fhl: true, dated: true }) : null;
  const annualDetails = { ...loaded, foreignProperty };
  if (fhlSection && hasFigures(fhlSection)) annualDetails.foreignFhlEea = fhlSection;
  return { annualDetails, names };
}

// The figures of one section for the check page, each with the record it came from or marked as typed.
function checkFigures(prefix, key, { adjustments, allowances }) {
  const isFhl = prefix === FHL_PREFIX;
  const known = [...ADJUSTMENT_FIELDS, PROPERTY_INCOME_ALLOWANCE_FIELD, ...ENTRY_ALLOWANCE_FIELDS, ...DATED_ENTRY_ALLOWANCE_FIELDS];
  const labelled = (id) => {
    const { label } = [...known, ...FHL_ALLOWANCE_FIELDS].find((field) => field.id === id);
    return { label, ...(isFhl ? {} : { reference: window.foreignPropertyRegister.registeredField(id, { id, label }).reference }) };
  };
  const figure =
    (typed) =>
    ([id, amount]) => {
      if (!isFhl && id === RECORDS_ID) return { ...labelled(id), amount, source: recordFigures[key].source };
      return { ...labelled(id), amount, typed: isFhl ? "other" : typed, fieldId: `${prefix}-${id}` };
    };
  const { periodOfGraceAdjustment, ...typedAdjustments } = adjustments;
  const { structuredBuildingAllowance: claims = [], ...claimed } = allowances;
  const rows = [...Object.entries(typedAdjustments).map(figure("other")), ...Object.entries(claimed).map(figure("claim"))];
  if (periodOfGraceAdjustment) {
    rows.push({
      label: siteText("itsa.field-period-of-grace-adjustment", "Period of grace adjustment"),
      text: siteText("widget.yes", "Yes"),
      typed: "other",
      fieldId: `${prefix}-periodOfGraceAdjustment`,
    });
  }
  const buildings = siteText("itsa.field-structures-and-buildings-allowance", "Structures and Buildings Allowance");
  claims.forEach((claim) =>
    rows.push({
      label: `${buildings}: ${claim.building.name ?? claim.building.number ?? claim.building.postcode}`,
      amount: claim.amount,
      typed: "claim",
    }),
  );
  return rows;
}

function checkSections({ foreignProperty, foreignFhlEea }, names) {
  const prefixes = new Map(entries.entries().map(({ key, prefix }) => [key, prefix]));
  const sections = foreignProperty.map((entry) => {
    const key = entry.countryCode ?? entry.propertyId;
    return { title: names[key], figures: checkFigures(prefixes.get(key), key, entry) };
  });
  if (foreignFhlEea) sections.push({ title: FHL_NAME, figures: checkFigures(FHL_PREFIX, null, foreignFhlEea) });
  return sections;
}

// The person checks the adjustments and claims before anything goes to HMRC.
async function openCheckPage() {
  if (window.formErrors.reportMoneyProblems()) return;
  const problems = saveProblems();
  if (problems.length > 0) {
    window.formErrors.showFormErrors(problems);
    return;
  }
  const { annualDetails, names } = readAnnualDetails();
  if (annualDetails.foreignProperty.length === 0 && !annualDetails.foreignFhlEea) {
    const target =
      document.getElementById(`${ENTRY_ID_PREFIX}-add`) || document.querySelector("#annualEntries input, #annualEntries select");
    window.formErrors.showFormErrors([
      {
        input: target || document.getElementById("annualEntries"),
        message: siteText(
          "itsa-fp-annual.nothing-to-save",
          "There is no adjustment and no allowance to send. Load your records, or type a claim.",
        ),
      },
    ]);
    return;
  }
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  const { showItsaCheckPage } = await import("../../lib/itsa-check-page.js");
  const fromRecords = records.forCheck();
  showItsaCheckPage(document.getElementById("checkPage"), {
    kind: "annual",
    form: document.getElementById("annualEditForm"),
    filed: siteText("itsa.result-filed-foreign-property-annual", "Foreign property annual submission"),
    filing: { ...loaded, businessName: fromRecords.businessName },
    records: fromRecords.records,
    sections: checkSections(annualDetails, names),
    onFile: () =>
      ensureAuthorizedThen({
        action: "save",
        annualDetails,
        names,
        runFraudPreventionHeaderValidation: readCriteria().runFraudPreventionHeaderValidation,
        kept: { loaded, loadedProperties, recordFigures, fill: records.current() },
      }),
  });
}

document.getElementById("itsaForeignAnnualLoadForm").addEventListener("submit", handleLoadSubmission);
document.getElementById("saveBtn").addEventListener("click", openCheckPage);

document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  document.getElementById("annualSubmissionResults").style.display = "none";
  document.getElementById("loadCriteriaForm").style.display = "block";
  document.getElementById("annualEditForm").style.display = "none";
  document.getElementById("itsaForeignAnnualLoadForm").reset();
  records.empty();
  window.booksImport.forgetBook();
  hideStatus();
});

document.getElementById("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  continueAfterOAuth();
});

window.booksImport.mount(document.getElementById("booksImport"), {
  kind: "foreign-property-annual",
  form: () => loaded,
  labelOf: (field) => ENTRY_ALLOWANCE_FIELDS.find(({ id }) => field.endsWith(`.${id}`)).label,
  show: showRecordFigures,
  onRefused: records.emptyRefused,
});
