// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/widgets/vat-ways-to-pay.js
// The ways to pay a VAT or a Self Assessment bill, in one panel: pay now on HMRC's own pages (Submit
// starts HMRC's payment journey with the VAT registration number or the UTR and the amount filled
// in), bank transfer with a copy button for each detail, Direct Debit, and the due date with GOV.UK's
// guidance. Submit never takes the payment. The panel renders only where the catalogue lists the
// regime's payment activity. A page that is a payment's back page calls readBackPayment on load to
// show how the payment stands.

import { DIRECT_DEBIT_SETUP_WORKING_DAYS, HMRC_VAT_BANK_DETAILS, VAT_PAYMENT_LINKS } from "../lib/vat-payment-links.js";
import {
  FIRST_DIRECT_DEBIT_WORKING_DAYS,
  HMRC_SELF_ASSESSMENT_BANK_ACCOUNTS,
  SELF_ASSESSMENT_PAYMENT_LINKS,
  selfAssessmentPaymentReference,
} from "../lib/self-assessment-payment-links.js";
import { fetchCatalogText, fetchCurrentEnvironmentName, isActivityListedInEnvironment } from "../lib/services/catalog-service.js";

export const VAT_PAYMENT_ACTIVITY = "vat-payment";
export const ITSA_PAYMENT_ACTIVITY = "itsa-payment";

// Each regime's journey the customer last started, kept so the back page can read how it stands.
export const VAT_PAYMENT_JOURNEY_KEY = "vatPaymentJourney";
export const ITSA_PAYMENT_JOURNEY_KEY = "itsaPaymentJourney";

// The outcomes HMRC's sandbox and the simulator set from a Gov-Test-Scenario header.
const TEST_SCENARIOS = ["COMPLETED", "FAILED", "IN_PROGRESS"];

const WELSH_MONTHS = [
  "Ionawr",
  "Chwefror",
  "Mawrth",
  "Ebrill",
  "Mai",
  "Mehefin",
  "Gorffennaf",
  "Awst",
  "Medi",
  "Hydref",
  "Tachwedd",
  "Rhagfyr",
];

function siteText(id, english, values) {
  if (window.siteText) return window.siteText(id, english, values);
  return english.replace(/\{([a-zA-Z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

// Each test scenario select needs an id of its own for its label, when a page shows several panels.
let panelCount = 0;

const isWelsh = () => window.siteLanguage?.chrome?.() === "cy";

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function poundsText(amountInPence) {
  const pounds = amountInPence / 100;
  if (window.formatGbp) return window.formatGbp(pounds);
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(pounds);
}

// An ISO date as "7 February 2027", with HMRC's Welsh month names on a Welsh page.
function dateText(isoDate) {
  const [year, month, day] = String(isoDate).split("-").map(Number);
  if (!year || !month || !day) return String(isoDate);
  if (isWelsh()) return `${day} ${WELSH_MONTHS[month - 1]} ${year}`;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

function govUkLink(link, text) {
  const anchor = element("a", null, text);
  anchor.href = link.href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  return anchor;
}

/** Whether the catalogue lists a payment activity where this page runs. */
export async function isPaymentListed(activityId) {
  try {
    const [catalogText, environmentName] = await Promise.all([fetchCatalogText(), fetchCurrentEnvironmentName()]);
    const activity = (window.TOML.parse(catalogText).activities ?? []).find((candidate) => candidate.id === activityId);
    return activity !== undefined && isActivityListedInEnvironment(activity, environmentName);
  } catch (error) {
    console.warn("vat-ways-to-pay: could not read the catalogue", error);
    return false;
  }
}

function vatDirectDebitSection() {
  const section = element("section", "vat-ways-to-pay-direct-debit");
  section.appendChild(element("h3", null, siteText("vat-pay.direct-debit-heading", "Pay by Direct Debit")));
  section.appendChild(
    element(
      "p",
      null,
      siteText(
        "vat-pay.direct-debit-lead",
        "Set up the Direct Debit in your VAT online account at least {days} working days before you send your VAT return, or HMRC will not take that return's payment by Direct Debit.",
        { days: DIRECT_DEBIT_SETUP_WORKING_DAYS },
      ),
    ),
  );
  const link = element("p");
  link.appendChild(
    govUkLink(VAT_PAYMENT_LINKS.directDebit, siteText("vat-pay.direct-debit-link", "Set up a Direct Debit for VAT on GOV.UK")),
  );
  section.appendChild(link);
  return section;
}

function selfAssessmentDirectDebitSection() {
  const section = element("section", "vat-ways-to-pay-direct-debit");
  section.appendChild(element("h3", null, siteText("vat-pay.direct-debit-heading", "Pay by Direct Debit")));
  section.appendChild(
    element(
      "p",
      null,
      siteText(
        "sa-pay.direct-debit-lead",
        "Set up the Direct Debit in your HMRC online account. Allow {days} working days the first time you set one up. You can also pay weekly or monthly towards your next bill.",
        { days: FIRST_DIRECT_DEBIT_WORKING_DAYS },
      ),
    ),
  );
  const links = element("ul", "vat-ways-to-pay-links");
  [
    [
      SELF_ASSESSMENT_PAYMENT_LINKS.directDebit,
      siteText("sa-pay.direct-debit-link", "Set up a Direct Debit for Self Assessment on GOV.UK"),
    ],
    [SELF_ASSESSMENT_PAYMENT_LINKS.budgetPaymentPlan, siteText("sa-pay.budget-link", "Pay weekly or monthly")],
  ].forEach(([link, text]) => {
    const item = element("li");
    item.appendChild(govUkLink(link, text));
    links.appendChild(item);
  });
  section.appendChild(links);
  return section;
}

// What differs between the regimes: the activity and routes, the journey kept for the back page, the
// reference and HMRC's bank details, the Direct Debit and the GOV.UK pages. Each is a function, so
// its words are read in the reader's language when the panel draws.
const REGIMES = {
  Vat: {
    activityId: VAT_PAYMENT_ACTIVITY,
    route: "/api/v1/hmrc/vat/payment",
    journeyKey: VAT_PAYMENT_JOURNEY_KEY,
    startBody: (reference) => ({ vrn: reference }),
    collectedByDirectDebit: () =>
      siteText("vat-pay.collected-by-direct-debit", "HMRC collects this VAT by Direct Debit, so you do not need to pay it again here."),
    bankIntro: () =>
      siteText(
        "vat-pay.bank-intro",
        "Pay HMRC from a UK bank account by Faster Payments, CHAPS or Bacs. Use your VAT registration number as the reference.",
      ),
    payNowNote: () => null,
    bankAccounts: [HMRC_VAT_BANK_DETAILS],
    bankNotes: () => ({ before: null, after: null }),
    paymentReference: (reference) => reference,
    bankSource: () => [VAT_PAYMENT_LINKS.otherPaymentMethods, siteText("vat-pay.bank-source", "HMRC's bank details on GOV.UK")],
    directDebitSection: vatDirectDebitSection,
    helpLinks: () => [
      [VAT_PAYMENT_LINKS.payVat, siteText("vat-pay.link-pay-vat", "Pay your VAT bill")],
      [VAT_PAYMENT_LINKS.paymentDeadlines, siteText("vat-pay.link-deadlines", "VAT payment deadline calculator")],
      [VAT_PAYMENT_LINKS.latePaymentPenalties, siteText("vat-pay.link-penalties", "How late payment penalties work")],
      [VAT_PAYMENT_LINKS.latePaymentInterest, siteText("vat-pay.link-interest", "Late payment interest")],
    ],
  },
  SelfAssessment: {
    activityId: ITSA_PAYMENT_ACTIVITY,
    route: "/api/v1/hmrc/itsa/payment",
    journeyKey: ITSA_PAYMENT_JOURNEY_KEY,
    startBody: (reference) => ({ utr: reference }),
    collectedByDirectDebit: () =>
      siteText(
        "sa-pay.collected-by-direct-debit",
        "HMRC collects this Self Assessment by Direct Debit, so you do not need to pay it again here.",
      ),
    bankIntro: () =>
      siteText(
        "sa-pay.bank-intro",
        "Pay HMRC from a UK bank account by Faster Payments, CHAPS or Bacs. Use your Unique Taxpayer Reference followed by the letter K as the reference.",
      ),
    payNowNote: (reference) =>
      siteText(
        "sa-pay.now-for-utr",
        "This pays the Self Assessment bill of Unique Taxpayer Reference {utr}. Check that it is the reference of the person the bill is for.",
        { utr: reference },
      ),
    bankAccounts: HMRC_SELF_ASSESSMENT_BANK_ACCOUNTS,
    bankNotes: () => ({
      before: siteText(
        "sa-pay.which-account",
        "Your bill will tell you which bank account to pay into. If you do not have a bill, or you\u2019re not sure, you can pay into either account.",
      ),
      after: siteText(
        "sa-pay.wrong-reference",
        "If you use the wrong reference number your payment may be delayed or used to pay a different tax bill that you owe.",
      ),
    }),
    paymentReference: selfAssessmentPaymentReference,
    bankSource: () => [SELF_ASSESSMENT_PAYMENT_LINKS.bankDetails, siteText("vat-pay.bank-source", "HMRC's bank details on GOV.UK")],
    directDebitSection: selfAssessmentDirectDebitSection,
    helpLinks: () => [
      [SELF_ASSESSMENT_PAYMENT_LINKS.payBill, siteText("sa-pay.link-pay-bill", "Pay your Self Assessment tax bill")],
      [SELF_ASSESSMENT_PAYMENT_LINKS.throughTaxCode, siteText("sa-pay.link-tax-code", "Through your tax code")],
    ],
  },
};

function regimeOf(taxRegime) {
  const regime = REGIMES[taxRegime];
  if (!regime) throw new Error(`The ways-to-pay panel has no ways to pay for ${taxRegime}`);
  return regime;
}

async function requestHeaders(testScenario) {
  const headers = { "Content-Type": "application/json", ...(await window.getGovClientHeaders()) };
  const hmrcAccount = await window.readHmrcAccount();
  if (hmrcAccount) headers.hmrcAccount = hmrcAccount;
  if (testScenario) headers["Gov-Test-Scenario"] = testScenario;
  return headers;
}

// The page's back path as the start route takes it, with cy/ on a Welsh page.
function backPathFor(backPath) {
  return isWelsh() ? `cy/${backPath}` : backPath;
}

function payNowSection(regime, { reference, amountInPence, backPath, directDebit }) {
  const section = element("section", "vat-ways-to-pay-now");
  section.appendChild(element("h3", null, siteText("vat-pay.now-heading", "Pay now through HMRC")));
  if (directDebit) {
    section.appendChild(element("p", "vat-ways-to-pay-direct-debit-note", regime.collectedByDirectDebit()));
    return section;
  }
  section.appendChild(
    element(
      "p",
      null,
      amountInPence > 0
        ? siteText("vat-pay.now-amount", "Pay {amount} on HMRC's own pages, by bank account or debit card.", {
            amount: poundsText(amountInPence),
          })
        : siteText("vat-pay.now-no-amount", "Pay on HMRC's own pages, by bank account or debit card. You type the amount there."),
    ),
  );

  let scenario = null;
  if (sessionStorage.getItem("showDeveloperOptions") === "true") {
    const label = element("label", null, siteText("vat-pay.test-scenario", "Test scenario"));
    scenario = element("select", "vat-ways-to-pay-scenario");
    panelCount += 1;
    scenario.id = `vatPayScenario-${panelCount}`;
    label.htmlFor = scenario.id;
    scenario.appendChild(element("option", null, siteText("vat-pay.test-scenario-none", "None")));
    scenario.options[0].value = "";
    TEST_SCENARIOS.forEach((name) => {
      const option = element("option", null, name);
      option.value = name;
      scenario.appendChild(option);
    });
    section.appendChild(label);
    section.appendChild(scenario);
  }

  const payeeNote = regime.payNowNote(reference);
  if (payeeNote) section.appendChild(element("p", "vat-ways-to-pay-payee", payeeNote));

  const button = element("button", "btn vat-ways-to-pay-button", siteText("vat-pay.now-button", "Pay now through HMRC"));
  button.type = "button";
  const problem = element("p", "vat-ways-to-pay-problem");
  problem.setAttribute("role", "alert");
  problem.hidden = true;
  button.addEventListener("click", async () => {
    button.disabled = true;
    problem.hidden = true;
    try {
      const response = await window.fetchWithIdToken(regime.route, {
        method: "POST",
        headers: await requestHeaders(scenario?.value),
        body: JSON.stringify({ ...regime.startBody(reference), amountInPence, backPath: backPathFor(backPath) }),
      });
      const answer = await response.json();
      if (!response.ok || !answer.redirectURL) throw new Error(answer.message || `HTTP ${response.status}`);
      const testScenario = scenario?.value || undefined;
      sessionStorage.setItem(regime.journeyKey, JSON.stringify({ clientJourneyId: answer.clientJourneyId, testScenario }));
      window.location.assign(answer.redirectURL);
    } catch (error) {
      console.error("vat-ways-to-pay: the payment could not start", error);
      problem.textContent = siteText(
        "vat-pay.start-failed",
        "HMRC could not start the payment. Try again, or pay by bank transfer with the details below.",
      );
      problem.hidden = false;
      button.disabled = false;
    }
  });
  section.appendChild(button);
  section.appendChild(problem);
  return section;
}

// A detail as it reads, with a button that copies it as a bank's form takes it: a payee name keeps
// its spaces for Confirmation of Payee, and a number is copied without them.
function copyRow(label, value, copied) {
  const row = element("div", "vat-ways-to-pay-detail");
  row.appendChild(element("dt", null, label));
  const cell = element("dd");
  cell.appendChild(element("span", "vat-ways-to-pay-value", value));
  const button = element("button", "btn-secondary btn-compact vat-ways-to-pay-copy", siteText("vat-pay.copy", "Copy"));
  button.type = "button";
  button.setAttribute("aria-label", siteText("vat-pay.copy-label", "Copy {label}", { label }));
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(copied);
      button.textContent = siteText("vat-pay.copied", "Copied");
    } catch (error) {
      console.warn("vat-ways-to-pay: the clipboard refused the copy", error);
      button.textContent = siteText("vat-pay.copy-failed", "Select and copy it");
    }
  });
  cell.appendChild(button);
  row.appendChild(cell);
  return row;
}

function bankTransferSection(regime, { reference }) {
  const section = element("section", "vat-ways-to-pay-bank");
  section.appendChild(element("h3", null, siteText("vat-pay.bank-heading", "Pay by bank transfer")));
  section.appendChild(element("p", null, regime.bankIntro()));
  const notes = regime.bankNotes();
  if (notes.before) section.appendChild(element("p", "vat-ways-to-pay-bank-note", notes.before));
  const digits = (text) => text.replace(/\s/g, "");
  const paymentReference = regime.paymentReference(reference);
  const accountRows = ({ accountName, sortCode, accountNumber }) => [
    copyRow(siteText("vat-pay.account-name", "Account name"), accountName, accountName),
    copyRow(siteText("vat-pay.sort-code", "Sort code"), sortCode, digits(sortCode)),
    copyRow(siteText("vat-pay.account-number", "Account number"), accountNumber, digits(accountNumber)),
  ];
  const referenceRow = copyRow(siteText("vat-pay.reference", "Payment reference"), paymentReference, digits(paymentReference));
  // One account shares its list with the reference; several accounts each have a list, then the reference follows.
  const lists = regime.bankAccounts.map((account) => {
    const details = element("dl", "vat-ways-to-pay-details");
    details.append(...accountRows(account));
    return details;
  });
  if (lists.length === 1) {
    lists[0].appendChild(referenceRow);
  } else {
    const referenceList = element("dl", "vat-ways-to-pay-details");
    referenceList.appendChild(referenceRow);
    lists.push(referenceList);
  }
  section.append(...lists);
  if (notes.after) section.appendChild(element("p", "vat-ways-to-pay-bank-note", notes.after));
  const source = element("p", "hint");
  source.appendChild(govUkLink(...regime.bankSource()));
  section.appendChild(source);
  return section;
}

function helpSection(regime, { dueDate }) {
  const section = element("section", "vat-ways-to-pay-help");
  section.appendChild(element("h3", null, siteText("vat-pay.help-heading", "Due date and help")));
  if (dueDate) {
    section.appendChild(
      element(
        "p",
        "vat-ways-to-pay-due",
        siteText("vat-pay.due-date", "HMRC must receive this payment by {date}.", { date: dateText(dueDate) }),
      ),
    );
  }
  const list = element("ul", "vat-ways-to-pay-links");
  regime.helpLinks().forEach(([link, text]) => {
    const item = element("li");
    item.appendChild(govUkLink(link, text));
    list.appendChild(item);
  });
  section.appendChild(list);
  return section;
}

/**
 * Render the ways to pay into a container, where the catalogue lists the regime's payment activity.
 * @param {HTMLElement} container
 * @param {{taxRegime: "Vat"|"SelfAssessment", reference: string, amountInPence: number, dueDate?: string,
 *   backPath: string, directDebit?: boolean}} options - reference is the VAT registration number or the
 *   UTR; amountInPence 0 when the amount is not known, so the customer types it on HMRC's page;
 *   backPath the page HMRC returns to; directDebit true when HMRC collects this bill by Direct Debit
 * @returns {Promise<boolean>} whether the panel rendered
 */
export async function renderWaysToPay(container, { taxRegime, reference, amountInPence, dueDate, backPath, directDebit = false }) {
  const regime = regimeOf(taxRegime);
  if (!(await isPaymentListed(regime.activityId))) return false;
  const panel = element("div", "vat-ways-to-pay");
  panel.appendChild(element("h2", null, siteText("vat-pay.heading", "Ways to pay")));
  panel.appendChild(payNowSection(regime, { reference, amountInPence, backPath, directDebit }));
  panel.appendChild(bankTransferSection(regime, { reference }));
  panel.appendChild(regime.directDebitSection());
  panel.appendChild(helpSection(regime, { dueDate }));
  container.replaceChildren(panel);
  return true;
}

/**
 * Show how the payment the customer last started stands, when this page is its back page: "Paid",
 * "Payment failed" or "Payment in progress". A finished payment, or one HMRC has no record of, is
 * forgotten so a later visit does not show it again.
 * @param {HTMLElement} container
 * @param {{taxRegime: "Vat"|"SelfAssessment"}} options - the regime of the payments this page is the back page of
 * @returns {Promise<string|null>} HMRC's paymentStatus, or null when there is none to show
 */
export async function readBackPayment(container, { taxRegime }) {
  const regime = regimeOf(taxRegime);
  let journey;
  try {
    journey = JSON.parse(sessionStorage.getItem(regime.journeyKey) || "null");
  } catch {
    journey = null;
  }
  if (!journey?.clientJourneyId) return null;
  if (!(await isPaymentListed(regime.activityId))) return null;

  const status = element("p", "vat-ways-to-pay-status");
  status.setAttribute("role", "status");
  let answer;
  try {
    const response = await window.fetchWithIdToken(`${regime.route}/${encodeURIComponent(journey.clientJourneyId)}`, {
      method: "GET",
      // HMRC's sandbox keeps no journey: the status answers from the scenario the start chose.
      headers: await requestHeaders(journey.testScenario),
    });
    if (response.status === 404) {
      sessionStorage.removeItem(regime.journeyKey);
      return null;
    }
    answer = await response.json();
    if (!response.ok) throw new Error(answer.message || `HTTP ${response.status}`);
  } catch (error) {
    console.error("vat-ways-to-pay: the payment's status could not be read", error);
    status.textContent = siteText("vat-pay.status-unknown", "Submit could not read how your payment stands from HMRC. Try again later.");
    container.replaceChildren(status);
    return null;
  }

  if (answer.paymentStatus === "Completed") {
    status.textContent = Number.isFinite(answer.amountInPence)
      ? siteText("vat-pay.status-paid", "Paid {amount}.", { amount: poundsText(answer.amountInPence) })
      : siteText("vat-pay.status-paid-no-amount", "Paid.");
  } else if (answer.paymentStatus === "Failed") {
    status.textContent = siteText("vat-pay.status-failed", "Payment failed. You can pay again.");
  } else {
    status.textContent = siteText("vat-pay.status-in-progress", "Payment in progress. HMRC has not finished taking it yet.");
  }
  if (answer.paymentStatus !== "InProgress") sessionStorage.removeItem(regime.journeyKey);
  container.replaceChildren(status);
  return answer.paymentStatus;
}
