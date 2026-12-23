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

const PENDING_KEY = "pendingReliefsAction";
const LAST_TAX_YEAR_WITH_NON_UK_CHARITIES = "2024-25";

const PENSION_FIELDS = {
  regularPensionContributions: "pensionRegular",
  oneOffPensionContributionsPaid: "pensionOneOff",
  retirementAnnuityPayments: "pensionRetirementAnnuity",
  paymentToEmployersSchemeNoTaxRelief: "pensionEmployersScheme",
  overseasPensionSchemeContributions: "pensionOverseas",
};
const GIFT_PAYMENT_FIELDS = {
  totalAmount: "giftTotal",
  oneOffAmount: "giftOneOff",
  amountTreatedAsPreviousTaxYear: "giftPreviousYear",
  amountTreatedAsSpecifiedTaxYear: "giftSpecifiedYear",
};
const GIFT_FIELDS = { landAndBuildings: "giftLand", sharesOrSecurities: "giftShares" };

const BENEFIT_TYPES = [
  "statePension",
  "statePensionLumpSum",
  "jobSeekersAllowance",
  "employmentSupportAllowance",
  "incapacityBenefit",
  "bereavementAllowance",
  "otherStateBenefits",
];

let loadedNino = "";
let loadedTaxYear = "";

const byId = (id) => document.getElementById(id);

function benefitTypeName(benefitType) {
  const names = {
    statePension: () => siteText("itsa-reliefs.benefit-state-pension", "State Pension"),
    statePensionLumpSum: () => siteText("itsa-reliefs.benefit-state-pension-lump-sum", "State Pension lump sum"),
    jobSeekersAllowance: () => siteText("itsa-reliefs.benefit-jobseekers", "Jobseeker's Allowance"),
    employmentSupportAllowance: () => siteText("itsa-reliefs.benefit-esa", "Employment and Support Allowance"),
    incapacityBenefit: () => siteText("itsa-reliefs.benefit-incapacity", "Incapacity Benefit"),
    bereavementAllowance: () => siteText("itsa-reliefs.benefit-bereavement", "Bereavement Allowance"),
    otherStateBenefits: () => siteText("itsa-reliefs.benefit-other", "Other state benefits"),
  };
  return names[benefitType]();
}

function showSyntheticAndStatus() {
  window.showHmrcStatusForService(
    siteText(
      "itsa.status-sandbox-text",
      "This runs against HMRC's sandbox. Nothing you send reaches your real HMRC record. Production waits on HMRC's recognition of our software after its 2027 update.",
    ),
  );
  window.showSyntheticIndicatorForAccount();
}

function initializePage() {
  showSyntheticAndStatus();
  const devSection = byId("developerSection");

  function updateDeveloperSectionVisibility() {
    const developerModeEnabled = sessionStorage.getItem("showDeveloperOptions") === "true";
    if (devSection) devSection.style.display = developerModeEnabled ? "block" : "none";
  }

  updateDeveloperSectionVisibility();
  window.addEventListener("developer-mode-changed", updateDeveloperSectionVisibility);
}

function hasNonUkCharities(taxYear) {
  return taxYear <= LAST_TAX_YEAR_WITH_NON_UK_CHARITIES;
}

function money(id) {
  return window.parseMoneyInput(byId(id).value) ?? undefined;
}

function moneyIn(root, selector) {
  return window.parseMoneyInput(root.querySelector(selector).value) ?? undefined;
}

function poundsAndPence(amount) {
  return amount === undefined || amount === null ? "" : Number(amount).toFixed(2);
}

function fillMoney(id, amount) {
  byId(id).value = poundsAndPence(amount);
}

function setOutcome(id, message, { error = false } = {}) {
  const outcome = byId(id);
  outcome.textContent = message;
  outcome.setAttribute("role", error ? "alert" : "status");
}

function nothingSavedYet() {
  return siteText("itsa-reliefs.nothing-saved", "Nothing saved yet for this tax year.");
}

function savedMessage(result) {
  return result?.correlationId
    ? siteText("itsa-reliefs.saved-with-reference", "Saved to HMRC. Reference {reference}.", { reference: result.correlationId })
    : siteText("itsa-reliefs.saved", "Saved to HMRC.");
}

// A delete asks first, below the buttons of its section: "Yes, delete" sends it, "Keep" closes the question and
// returns to the button that opened it. One question shows at a time.
function showDeleteConfirm(opener, { label, text, onYes }) {
  byId("reliefsDeleteConfirm")?.remove();
  const panel = element("div", {
    className: "reliefs-delete-confirm",
    attributes: { "id": "reliefsDeleteConfirm", "role": "group", "aria-label": label },
  });
  panel.append(element("p", { text }));
  const buttons = element("div", { className: "button-group" });
  const yes = element("button", {
    text: siteText("itsa-reliefs.delete-yes", "Yes, delete"),
    className: "secondary-button",
    attributes: { type: "button" },
  });
  yes.addEventListener("click", () => {
    panel.remove();
    onYes();
  });
  const keep = element("button", {
    text: siteText("itsa-reliefs.delete-keep", "Keep"),
    className: "secondary-button",
    attributes: { type: "button" },
  });
  keep.addEventListener("click", () => {
    panel.remove();
    opener.focus();
  });
  buttons.append(yes, keep);
  panel.append(buttons);
  (opener.closest(".button-group") ?? opener).insertAdjacentElement("afterend", panel);
  yes.focus();
}

function confirmDelete(opener, type, { label, text }) {
  showDeleteConfirm(opener, { label, text, onYes: () => runAction(actionFor(type)) });
}

function namesOf(text) {
  return text
    .split(/[,\n]/)
    .map((name) => name.trim())
    .filter(Boolean);
}

// Pension contributions

function readPension() {
  const pensionReliefs = {};
  for (const [field, id] of Object.entries(PENSION_FIELDS)) {
    const amount = money(id);
    if (amount !== undefined) pensionReliefs[field] = amount;
  }
  return { pensionReliefs };
}

function populatePension(held) {
  for (const [field, id] of Object.entries(PENSION_FIELDS)) fillMoney(id, held?.pensionReliefs?.[field]);
}

// Gift Aid

function readNonUkCharities(namesId, totalId) {
  const totalAmount = money(totalId);
  const charityNames = namesOf(byId(namesId).value);
  if (totalAmount === undefined && charityNames.length === 0) return undefined;
  return charityNames.length > 0 ? { charityNames, totalAmount } : { totalAmount };
}

// HMRC's pattern for one charity name.
const CHARITY_NAME_PATTERN = /^[A-Za-z0-9 &'()*,-./@£]{1,75}$/;

// The field errors of the two non-UK charity groups: a total needs a name, and each name must be one HMRC takes.
function nonUkCharityErrors() {
  if (!hasNonUkCharities(loadedTaxYear)) return [];
  const errors = [];
  for (const [namesId, totalId] of [
    ["giftNonUkPaymentNames", "giftNonUkPaymentTotal"],
    ["giftNonUkGiftNames", "giftNonUkGiftTotal"],
  ]) {
    const input = byId(namesId);
    const names = namesOf(input.value);
    if (money(totalId) !== undefined && names.length === 0) {
      errors.push({
        input,
        message: siteText("itsa-reliefs.error-charity-name-missing", "Enter at least one charity name for the total you entered"),
        passes: () => namesOf(input.value).length > 0,
      });
    } else if (names.some((name) => !CHARITY_NAME_PATTERN.test(name))) {
      errors.push({
        input,
        message: siteText(
          "itsa-reliefs.error-charity-name-format",
          "Charity names can use up to 75 letters, numbers, spaces and & ' ( ) * , - . / @ £. Check the names",
        ),
        passes: () => namesOf(input.value).every((name) => CHARITY_NAME_PATTERN.test(name)),
      });
    }
  }
  return errors;
}

function readGiftAid() {
  const giftAidPayments = {};
  const gifts = {};
  for (const [field, id] of Object.entries(GIFT_PAYMENT_FIELDS)) {
    const amount = money(id);
    if (amount !== undefined) giftAidPayments[field] = amount;
  }
  for (const [field, id] of Object.entries(GIFT_FIELDS)) {
    const amount = money(id);
    if (amount !== undefined) gifts[field] = amount;
  }
  if (hasNonUkCharities(loadedTaxYear)) {
    const paymentCharities = readNonUkCharities("giftNonUkPaymentNames", "giftNonUkPaymentTotal");
    const giftCharities = readNonUkCharities("giftNonUkGiftNames", "giftNonUkGiftTotal");
    if (paymentCharities) giftAidPayments.nonUkCharities = paymentCharities;
    if (giftCharities) gifts.nonUkCharities = giftCharities;
  }
  const body = {};
  if (Object.keys(giftAidPayments).length > 0) body.giftAidPayments = giftAidPayments;
  if (Object.keys(gifts).length > 0) body.gifts = gifts;
  return body;
}

function populateGiftAid(held) {
  for (const [field, id] of Object.entries(GIFT_PAYMENT_FIELDS)) fillMoney(id, held?.giftAidPayments?.[field]);
  for (const [field, id] of Object.entries(GIFT_FIELDS)) fillMoney(id, held?.gifts?.[field]);
  const paymentCharities = held?.giftAidPayments?.nonUkCharities;
  const giftCharities = held?.gifts?.nonUkCharities;
  byId("giftNonUkPaymentNames").value = (paymentCharities?.charityNames || []).join(", ");
  fillMoney("giftNonUkPaymentTotal", paymentCharities?.totalAmount);
  byId("giftNonUkGiftNames").value = (giftCharities?.charityNames || []).join(", ");
  fillMoney("giftNonUkGiftTotal", giftCharities?.totalAmount);
}

function showNonUkCharitiesForYear() {
  byId("nonUkCharitiesSection").style.display = hasNonUkCharities(loadedTaxYear) ? "block" : "none";
}

// State benefits

function formatDate(isoDate) {
  if (!isoDate) return "";
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return window.HmrcDisplayFormat.dateText(date, { utc: true });
}

// HMRC's list answers each group as a flat array whose entries name their own benefit type.
function benefitsOf(held) {
  const benefits = [];
  for (const [group, source] of [
    ["stateBenefits", "hmrc"],
    ["customerAddedStateBenefits", "customer"],
  ]) {
    for (const entry of held?.[group] || []) benefits.push({ ...entry, source });
  }
  return benefits;
}

function element(tag, { text, className, attributes } = {}) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  for (const [name, value] of Object.entries(attributes || {})) node.setAttribute(name, value);
  return node;
}

const yearEndFields = import("../../lib/itsa-year-end-fields.js");

// Tax already paid can be below nothing: a repayment of tax taken off the benefit.
const LOWEST_TAX_PAID = "-99999999999.99";

function benefitAmountField(index, name, labelText, value, { minimum = "0" } = {}) {
  const id = `benefit-${name}-${index}`;
  const group = element("div", { className: "form-group" });
  group.append(element("label", { text: labelText, attributes: { for: id } }));
  const prefixed = element("div", { className: "input-prefix input-prefix--amount" });
  prefixed.append(element("span", { text: "£", className: "prefix" }));
  const input = element("input", {
    attributes: { "type": "text", id, "name": id, "inputmode": "decimal", "data-money": "pounds-and-pence", "data-money-min": minimum },
  });
  input.value = poundsAndPence(value);
  input.dataset.field = name;
  prefixed.append(input);
  group.append(prefixed);
  yearEndFields.then(({ yearEndNote }) => {
    group.querySelector("label").after(yearEndNote("reliefs", `benefit-${name}`, id));
    input.setAttribute("aria-describedby", `${id}-hint`);
  });
  return group;
}

function benefitItem(benefit, index) {
  const item = element("div", { className: "form-container benefit-item", attributes: { role: "group" } });
  item.dataset.benefitId = benefit.benefitId;
  const headingId = `benefit-heading-${index}`;
  item.setAttribute("aria-labelledby", headingId);
  const dates = benefit.endDate
    ? siteText("itsa-reliefs.benefit-dates", "{start} to {end}", { start: formatDate(benefit.startDate), end: formatDate(benefit.endDate) })
    : siteText("itsa-reliefs.benefit-from", "from {start}", { start: formatDate(benefit.startDate) });
  item.append(element("h3", { text: `${benefitTypeName(benefit.benefitType)}, ${dates}`, attributes: { id: headingId } }));
  item.append(
    element("p", {
      className: "hint",
      text:
        benefit.source === "customer"
          ? siteText("itsa-reliefs.benefit-added-by-you", "Added by you.")
          : siteText("itsa-reliefs.benefit-held-by-hmrc", "Held by HMRC. You can change its amounts but not delete it."),
    }),
  );
  item.append(benefitAmountField(index, "amount", siteText("itsa-reliefs.benefit-amount", "Amount received"), benefit.amount));
  item.append(
    benefitAmountField(index, "taxPaid", siteText("itsa-reliefs.benefit-tax-paid", "Tax already paid"), benefit.taxPaid, {
      minimum: LOWEST_TAX_PAID,
    }),
  );
  const buttons = element("div", { className: "button-group" });
  const save = element("button", {
    text: siteText("itsa-reliefs.benefit-save-amounts", "Save amounts"),
    className: "secondary-button",
    attributes: { type: "button" },
  });
  save.dataset.action = "save-amounts";
  buttons.append(save);
  if (benefit.source === "customer") {
    const remove = element("button", {
      text: siteText("itsa-reliefs.benefit-delete", "Delete this benefit"),
      className: "secondary-button",
      attributes: { type: "button" },
    });
    remove.dataset.action = "delete-benefit";
    buttons.append(remove);
  }
  item.append(buttons);
  return item;
}

function populateBenefits(held) {
  const list = byId("benefitList");
  list.replaceChildren();
  const benefits = benefitsOf(held);
  if (benefits.length === 0) {
    list.append(element("p", { className: "hint", text: siteText("itsa-reliefs.no-benefits", "No state benefits for this tax year.") }));
    return;
  }
  benefits.forEach((benefit, index) => list.append(benefitItem(benefit, index)));
}

// Child Benefit charge

function readChildBenefit() {
  const details = {};
  const amount = money("childBenefitAmount");
  if (amount !== undefined) details.amountOfChildBenefitReceived = amount;
  const children = byId("childBenefitChildren").value.trim();
  if (children !== "") details.numberOfChildren = Number(children);
  const dateCeased = byId("childBenefitDateCeased").value.trim();
  if (dateCeased !== "") details.dateCeased = dateCeased;
  return details;
}

function populateChildBenefit(held) {
  fillMoney("childBenefitAmount", held?.amountOfChildBenefitReceived);
  byId("childBenefitChildren").value = held?.numberOfChildren ?? "";
  byId("childBenefitDateCeased").value = held?.dateCeased ?? "";
}

// Reading

async function govClientHeaders() {
  return await getGovClientHeaders();
}

// The sandbox options chosen on the load form, kept once the parts are showing: HMRC's sign-in reloads the page and
// clears the form's checkbox, but the load it resumes still carries them.
let chosenSandboxOptions = null;

function sandboxOptions() {
  return (
    chosenSandboxOptions || {
      testScenario: byId("testScenario")?.value || null,
      runFraudPreventionHeaderValidation: byId("runFraudPreventionHeaderValidation")?.checked || false,
    }
  );
}

function isNothingSaved(error) {
  return error.status === 404 || /not.?found/i.test(error.message);
}

const SECTIONS = {
  pension: {
    outcome: "pensionOutcome",
    read: "getPensionReliefs",
    populate: populatePension,
    failed: (reason) => siteText("itsa-reliefs.load-failed-pension", "Failed to load pension contributions: {reason}", { reason }),
  },
  giftAid: {
    outcome: "giftAidOutcome",
    read: "getGiftAid",
    populate: populateGiftAid,
    failed: (reason) => siteText("itsa-reliefs.load-failed-gift-aid", "Failed to load Gift Aid: {reason}", { reason }),
  },
  stateBenefits: {
    outcome: "stateBenefitsOutcome",
    read: "getStateBenefits",
    populate: populateBenefits,
    failed: (reason) => siteText("itsa-reliefs.load-failed-state-benefits", "Failed to load state benefits: {reason}", { reason }),
  },
  childBenefit: {
    outcome: "childBenefitOutcome",
    read: "getChildBenefitCharge",
    populate: populateChildBenefit,
    failed: (reason) =>
      siteText("itsa-reliefs.load-failed-child-benefit", "Failed to load the High Income Child Benefit Charge: {reason}", { reason }),
  },
};

// A part whose read failed keeps its Save and Delete off: a save sends only what is typed, so it could replace
// what HMRC holds with less.
const blockedSections = new Set();

function readFailedMessage() {
  return siteText(
    "itsa-reliefs.read-failed-blocked",
    "Could not read what HMRC holds, so saving now could replace it. Load the year again.",
  );
}

function writeControlsOf(name) {
  if (name === "stateBenefits") return Array.from(byId("benefitList").querySelectorAll("button"));
  const ids = {
    pension: ["savePensionBtn", "deletePensionBtn"],
    giftAid: ["saveGiftAidBtn", "deleteGiftAidBtn"],
    childBenefit: ["saveChildBenefitBtn", "deleteChildBenefitBtn"],
  };
  return ids[name].map(byId);
}

function setSectionBlocked(name, blocked) {
  if (blocked) blockedSections.add(name);
  else blockedSections.delete(name);
  for (const control of writeControlsOf(name)) control.disabled = blocked;
}

// The words under a part: what it says, and why saving is off when its read failed.
function outcomeText(name, message) {
  return blockedSections.has(name) && message ? `${message} ${readFailedMessage()}` : message;
}

// Shows what HMRC holds for one part. HMRC answering "nothing there" is an empty form, not an error.
async function readSection(name, hmrcGrantId) {
  const section = SECTIONS[name];
  try {
    const held = await window.itsaAddOns[section.read](loadedNino, loadedTaxYear, {
      hmrcGrantId,
      govClientHeaders: await govClientHeaders(),
      runFraudPreventionHeaderValidation: sandboxOptions().runFraudPreventionHeaderValidation,
      testScenario: sandboxOptions().testScenario,
    });
    section.populate(held);
    setSectionBlocked(name, false);
    setOutcome(section.outcome, name === "stateBenefits" && benefitsOf(held).length === 0 ? nothingSavedYet() : "");
  } catch (error) {
    if (window.EntitlementStatus?.isBundleRefusal(error)) {
      setSectionBlocked(name, true);
      window.EntitlementStatus.showPassNeeded("hmrc");
    } else if (isNothingSaved(error)) {
      section.populate(null);
      setSectionBlocked(name, false);
      setOutcome(section.outcome, nothingSavedYet());
    } else {
      setSectionBlocked(name, true);
      setOutcome(section.outcome, `${section.failed(error.message)} ${readFailedMessage()}`, { error: true });
    }
  }
}

async function readAllSections(hmrcGrantId) {
  await Promise.all(Object.keys(SECTIONS).map((name) => readSection(name, hmrcGrantId)));
}

function showSections({ nino, taxYear, testScenario, runFraudPreventionHeaderValidation }) {
  loadedNino = nino;
  loadedTaxYear = taxYear;
  chosenSandboxOptions = { testScenario: testScenario || null, runFraudPreventionHeaderValidation: !!runFraudPreventionHeaderValidation };
  byId("reliefsContext").textContent = siteText("itsa-reliefs.context", "Tax year {year}, National Insurance number {nino}.", {
    year: taxYear,
    nino,
  });
  showNonUkCharitiesForYear();
  byId("loadCriteriaForm").style.display = "none";
  byId("reliefsSections").style.display = "block";
}

// Writing

// What one write needs: the call, the words of its sending stage and its failure, and the part to read again afterwards.
function writeFor(action) {
  const writes = {
    "save-pension": {
      section: "pension",
      call: (context) => window.itsaAddOns.putPensionReliefs(action.nino, action.taxYear, action.pensionReliefs, context),
      sending: siteText("itsa-reliefs.narrate-saving-pension", "Sending the pension contributions to HMRC..."),
      notSent: siteText("itsa-reliefs.failure-not-sent-pension", "HMRC has not got the pension contributions."),
      done: savedMessage,
    },
    "delete-pension": {
      section: "pension",
      call: (context) => window.itsaAddOns.deletePensionReliefs(action.nino, action.taxYear, context),
      sending: siteText("itsa-reliefs.narrate-deleting-pension", "Asking HMRC to delete the pension contributions..."),
      notSent: siteText("itsa-reliefs.failure-not-deleted-pension", "HMRC has not deleted the pension contributions."),
      done: () =>
        siteText("itsa-reliefs.deleted-pension", "Deleted all pension contributions for {year} from HMRC.", { year: action.taxYear }),
    },
    "save-gift-aid": {
      section: "giftAid",
      call: (context) =>
        window.itsaAddOns.putGiftAid(
          action.nino,
          action.taxYear,
          { giftAidPayments: action.giftAidPayments, gifts: action.gifts },
          context,
        ),
      sending: siteText("itsa-reliefs.narrate-saving-gift-aid", "Sending Gift Aid to HMRC..."),
      notSent: siteText("itsa-reliefs.failure-not-sent-gift-aid", "HMRC has not got the Gift Aid."),
      done: savedMessage,
    },
    "delete-gift-aid": {
      section: "giftAid",
      call: (context) => window.itsaAddOns.deleteGiftAid(action.nino, action.taxYear, context),
      sending: siteText("itsa-reliefs.narrate-deleting-gift-aid", "Asking HMRC to delete Gift Aid..."),
      notSent: siteText("itsa-reliefs.failure-not-deleted-gift-aid", "HMRC has not deleted the Gift Aid."),
      done: () => siteText("itsa-reliefs.deleted-gift-aid", "Deleted all Gift Aid for {year} from HMRC.", { year: action.taxYear }),
    },
    "add-benefit": {
      section: "stateBenefits",
      call: (context) =>
        window.itsaAddOns.postStateBenefit(
          action.nino,
          action.taxYear,
          { benefitType: action.benefitType, startDate: action.startDate, endDate: action.endDate },
          context,
        ),
      sending: siteText("itsa-reliefs.narrate-adding-benefit", "Sending the state benefit to HMRC..."),
      notSent: siteText("itsa-reliefs.failure-not-sent-benefit", "HMRC has not got the state benefit."),
      done: () => siteText("itsa-reliefs.benefit-added", "State benefit added. Enter its amount below."),
    },
    "save-benefit-amounts": {
      section: "stateBenefits",
      call: (context) =>
        window.itsaAddOns.putStateBenefitAmounts(
          action.nino,
          action.taxYear,
          action.benefitId,
          { amount: action.amount, taxPaid: action.taxPaid },
          context,
        ),
      sending: siteText("itsa-reliefs.narrate-saving-amounts", "Sending the amounts to HMRC..."),
      notSent: siteText("itsa-reliefs.failure-not-sent-amounts", "HMRC has not got the amounts."),
      done: savedMessage,
    },
    "delete-benefit": {
      section: "stateBenefits",
      call: (context) => window.itsaAddOns.deleteStateBenefit(action.nino, action.taxYear, action.benefitId, context),
      sending: siteText("itsa-reliefs.narrate-deleting-benefit", "Asking HMRC to delete the state benefit..."),
      notSent: siteText("itsa-reliefs.failure-not-deleted-benefit", "HMRC has not deleted the state benefit."),
      done: () =>
        siteText("itsa-reliefs.deleted-benefit", "Deleted {benefit} and its amounts for {year} from HMRC.", {
          benefit: action.benefitName,
          year: action.taxYear,
        }),
    },
    "save-child-benefit": {
      section: "childBenefit",
      call: (context) => window.itsaAddOns.putChildBenefitCharge(action.nino, action.taxYear, action.charge, context),
      sending: siteText("itsa-reliefs.narrate-saving-child-benefit", "Sending the Child Benefit charge to HMRC..."),
      notSent: siteText("itsa-reliefs.failure-not-sent-child-benefit", "HMRC has not got the Child Benefit charge."),
      done: savedMessage,
    },
    "delete-child-benefit": {
      section: "childBenefit",
      call: (context) => window.itsaAddOns.deleteChildBenefitCharge(action.nino, action.taxYear, context),
      sending: siteText("itsa-reliefs.narrate-deleting-child-benefit", "Asking HMRC to delete the Child Benefit charge..."),
      notSent: siteText("itsa-reliefs.failure-not-deleted-child-benefit", "HMRC has not deleted the Child Benefit charge."),
      done: () =>
        siteText("itsa-reliefs.deleted-child-benefit", "Deleted the High Income Child Benefit Charge record for {year} from HMRC.", {
          year: action.taxYear,
        }),
    },
  };
  return writes[action.type];
}

// The write's call takes the request context: the grant, the headers and the sandbox options.
async function performWrite(action, hmrcGrantId, answers) {
  const write = writeFor(action);
  const headers = await govClientHeaders();
  const noReceipt = action.type.startsWith("delete-")
    ? siteText("itsa-reliefs.no-receipt", "A deletion has no receipt. Load the tax year again: what HMRC has deleted is no longer there.")
    : undefined;
  const result = await window.fileWithHmrc({ sending: write.sending, notSent: write.notSent, answers, noReceipt }, () =>
    write.call({
      hmrcGrantId,
      govClientHeaders: headers,
      runFraudPreventionHeaderValidation: action.runFraudPreventionHeaderValidation,
      testScenario: action.testScenario,
    }),
  );
  await readSection(write.section, hmrcGrantId);
  setOutcome(SECTIONS[write.section].outcome, outcomeText(write.section, write.done(result)));
}

async function perform(action, hmrcGrantId, answers) {
  showSections(action);
  if (action.type === "load") {
    await readAllSections(hmrcGrantId);
    return;
  }
  await performWrite(action, hmrcGrantId, answers);
}

// Authorisation

async function ensureAuthorizedThen(action, run) {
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
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(action));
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

function answersInForm() {
  return siteText("itsa-reliefs.failure-answers-form", "Your figures are still in the form.");
}

function answersToEnterAgain() {
  return siteText("itsa-reliefs.failure-answers-again", "Your figures were not kept. Enter them again.");
}

function showActionFailure(error, failedText) {
  if (window.EntitlementStatus?.isBundleRefusal(error)) window.EntitlementStatus.showPassNeeded("hmrc");
  else showStatus(failedText(error.message), "error");
}

async function continueAfterOAuth() {
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || "null");
  if (!pending) return;
  try {
    const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
    if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem(PENDING_KEY);
      window.EntitlementStatus.showPassNeeded("hmrc");
      return;
    }
    showLoading();
    await perform(pending, hmrcGrantId, answersToEnterAgain());
    hideStatus();
    sessionStorage.removeItem(PENDING_KEY);
    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("oauth_state");
  } catch (error) {
    const refusedForNoPass = window.EntitlementStatus?.isBundleRefusal(error);
    if (refusedForNoPass) window.EntitlementStatus.showPassNeeded("hmrc");
    else showStatus(window.hmrcOutcomeText(error, siteText("itsa.failed", "Failed: {reason}", { reason: error.message })), "error");
    sessionStorage.removeItem(PENDING_KEY);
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

// Running an action

async function runAction(action) {
  await ensureAuthorizedThen(action, async (hmrcGrantId) => {
    try {
      showLoading();
      hideStatus();
      await perform(action, hmrcGrantId, answersInForm());
      hideStatus();
    } catch (error) {
      showActionFailure(error, (reason) => siteText("itsa-reliefs.action-failed", "Failed: {reason}", { reason }));
    } finally {
      hideLoading();
    }
  });
}

function actionFor(type, details = {}) {
  return { type, nino: loadedNino, taxYear: loadedTaxYear, ...sandboxOptions(), ...details };
}

async function handleLoadFormSubmission(event) {
  event.preventDefault();
  const nino = byId("nino").value.replace(/\s+/g, "").toUpperCase();
  const taxYear = byId("taxYear").value.trim();
  if (!window.formErrors.requireFields(["nino", "taxYear"])) return;
  await runAction({ type: "load", nino, taxYear, ...sandboxOptions() });
}

function refuse(outcomeId, message) {
  setOutcome(outcomeId, message, { error: true });
}

function sectionHasProblems(sectionId) {
  return window.formErrors.reportMoneyProblems(byId(sectionId));
}

async function handleSavePension() {
  if (sectionHasProblems("pensionSection")) return;
  const { pensionReliefs } = readPension();
  if (Object.keys(pensionReliefs).length === 0) {
    refuse("pensionOutcome", siteText("itsa-reliefs.enter-pension", "Enter at least one pension contribution."));
    return;
  }
  await runAction(actionFor("save-pension", { pensionReliefs }));
}

async function handleSaveGiftAid() {
  if (sectionHasProblems("giftAidSection")) return;
  const charityErrors = nonUkCharityErrors();
  if (charityErrors.length > 0) {
    window.formErrors.showFormErrors(charityErrors);
    return;
  }
  const body = readGiftAid();
  if (Object.keys(body).length === 0) {
    refuse("giftAidOutcome", siteText("itsa-reliefs.enter-gift-aid", "Enter at least one Gift Aid payment or gift."));
    return;
  }
  await runAction(actionFor("save-gift-aid", body));
}

async function handleAddBenefit() {
  const startDate = byId("benefitStartDate").value.trim();
  const endDate = byId("benefitEndDate").value.trim();
  if (!window.formErrors.requireFields(["benefitStartDate"])) return;
  const details = { benefitType: byId("benefitType").value, startDate };
  if (endDate !== "") details.endDate = endDate;
  await runAction(actionFor("add-benefit", details));
  byId("benefitStartDate").value = "";
  byId("benefitEndDate").value = "";
}

async function handleBenefitClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const item = button.closest(".benefit-item");
  const benefitId = item.dataset.benefitId;
  if (button.dataset.action === "delete-benefit") {
    const benefitName = item.querySelector("h3").textContent;
    showDeleteConfirm(button, {
      label: siteText("itsa-reliefs.delete-benefit-confirm-label", "Confirm deleting {benefit}", { benefit: benefitName }),
      text: siteText(
        "itsa-reliefs.delete-benefit-confirm",
        "Delete {benefit} for {year}? HMRC will no longer hold this benefit or its amounts.",
        { benefit: benefitName, year: loadedTaxYear },
      ),
      onYes: () => runAction(actionFor("delete-benefit", { benefitId, benefitName })),
    });
    return;
  }
  if (window.formErrors.reportMoneyProblems(item)) return;
  const amount = moneyIn(item, 'input[data-field="amount"]');
  if (amount === undefined) {
    refuse("stateBenefitsOutcome", siteText("itsa-reliefs.enter-amount", "Enter the amount received."));
    return;
  }
  const details = { benefitId, amount };
  const taxPaid = moneyIn(item, 'input[data-field="taxPaid"]');
  if (taxPaid !== undefined) details.taxPaid = taxPaid;
  await runAction(actionFor("save-benefit-amounts", details));
}

async function handleSaveChildBenefit() {
  if (sectionHasProblems("childBenefitSection")) return;
  const charge = readChildBenefit();
  const children = charge.numberOfChildren;
  if (charge.amountOfChildBenefitReceived === undefined || children === undefined) {
    refuse(
      "childBenefitOutcome",
      siteText("itsa-reliefs.enter-child-benefit", "Enter the Child Benefit received and the number of children."),
    );
    return;
  }
  if (!Number.isInteger(children) || children < 1 || children > 99) {
    refuse("childBenefitOutcome", siteText("itsa-reliefs.children-range", "The number of children must be a whole number from 1 to 99."));
    return;
  }
  await runAction(actionFor("save-child-benefit", { charge }));
}

byId("itsaReliefsLoadForm").addEventListener("submit", handleLoadFormSubmission);
byId("savePensionBtn").addEventListener("click", handleSavePension);
byId("deletePensionBtn").addEventListener("click", (event) =>
  confirmDelete(event.currentTarget, "delete-pension", {
    label: siteText("itsa-reliefs.delete-pension-confirm-label", "Confirm deleting the pension contributions"),
    text: siteText(
      "itsa-reliefs.delete-pension-confirm",
      "Delete all your pension contributions for {year}? HMRC will no longer hold them.",
      { year: loadedTaxYear },
    ),
  }),
);
byId("saveGiftAidBtn").addEventListener("click", handleSaveGiftAid);
byId("deleteGiftAidBtn").addEventListener("click", (event) =>
  confirmDelete(event.currentTarget, "delete-gift-aid", {
    label: siteText("itsa-reliefs.delete-gift-aid-confirm-label", "Confirm deleting Gift Aid"),
    text: siteText("itsa-reliefs.delete-gift-aid-confirm", "Delete all your Gift Aid for {year}? HMRC will no longer hold it.", {
      year: loadedTaxYear,
    }),
  }),
);
byId("addBenefitBtn").addEventListener("click", handleAddBenefit);
byId("benefitList").addEventListener("click", handleBenefitClick);
byId("saveChildBenefitBtn").addEventListener("click", handleSaveChildBenefit);
byId("deleteChildBenefitBtn").addEventListener("click", (event) =>
  confirmDelete(event.currentTarget, "delete-child-benefit", {
    label: siteText("itsa-reliefs.delete-child-benefit-confirm-label", "Confirm deleting the Child Benefit charge"),
    text: siteText(
      "itsa-reliefs.delete-child-benefit-confirm",
      "Delete the High Income Child Benefit Charge record for {year}? HMRC will no longer hold it.",
      { year: loadedTaxYear },
    ),
  }),
);

byId("newSearchBtn")?.addEventListener("click", () => {
  byId("reliefsDeleteConfirm")?.remove();
  chosenSandboxOptions = null;
  byId("reliefsSections").style.display = "none";
  byId("loadCriteriaForm").style.display = "block";
  byId("itsaReliefsLoadForm").reset();
  hideStatus();
});

byId("nino").addEventListener("input", function (e) {
  e.target.value = e.target.value.toUpperCase();
});

yearEndFields.then(({ showYearEndFields }) => showYearEndFields(document, "reliefs"));

document.addEventListener("DOMContentLoaded", function () {
  initializePage();
  handleOAuthCallback();
});
