// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability MCP-24 Hand the VAT, accounts and Company Tax Return figures to the browser to file
// - **Use when:** an assistant has derived a VAT return, a company's micro-entity or small company accounts or a Company Tax Return, and the user must check and file it on the Submit page.
// - **Does:** prepareVatReturn, prepareMicroEntityAccounts, prepareSmallCompanyAccounts and prepareCompanyTaxReturn in mcp/lib/handoff-tools.js derive the figures again from the loaded book and build the link to the form with them in the URL fragment as "#books=<base64url JSON>", after a query that names the assistant as the campaign source ("?utm_source=<client kind>&utm_medium=mcp"). They file nothing and call no service; the fragment never reaches a server. prepareVatPayment answers what a return leaves to pay, the link to the VAT liabilities page and HMRC's bank details with the 9-digit VAT registration number as the reference; it pays nothing.
// - **Run:** no command; see Does and Entry
// - **Entry:** `mcp/lib/handoff-tools.js:prepareVatReturn`; `mcp/lib/handoff-tools.js:prepareVatPayment`; `mcp/lib/handoff-tools.js:prepareMicroEntityAccounts`; `mcp/lib/handoff-tools.js:prepareSmallCompanyAccounts`; `mcp/lib/handoff-tools.js:prepareCompanyTaxReturn`; `mcp/lib/handoff-tools.js:handoffLink`
// - **Files:** mcp/lib/handoff-tools.js, mcp/test/handoff-tools.test.js, mcp/lib/vat-payment-links.js, mcp/test/vat-payment.test.js, web/public/widgets/handoff-arrival.js, web/public/widgets/books-import.js
// - **Keywords:** prepare_vat_return, prepare_micro_entity_accounts, prepare_small_company_accounts, prepare_company_tax_return, prepare_vat_payment, pay VAT, hand off, books fragment, form link, file in the browser
// - **Related:** MCP-05
// @end-capability

// handoff-tools.js -- prepare_vat_return, prepare_micro_entity_accounts, prepare_small_company_accounts
// and prepare_company_tax_return: the links that open each form with the figures filled in. The page
// decodes the fragment in web/public/lib/auth-url-builder.js, checks the figures in
// web/public/widgets/handoff-arrival.js and fills the form in web/public/widgets/books-import.js; this
// module writes what they read.

import { packageVersion } from "@diy-accounting-uk/diya-gl/dist/app/lib/package-version.js";
import { SAMPLE_FIELD } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-sample-book.js";

import { deriveCompanyTaxReturn, deriveMicroEntityAccounts, deriveSmallCompanyAccounts } from "./accounts-tools.js";
import { businessOf } from "./book-tools.js";
import { bookSourceName, sampleMarkerOf } from "./submit-tools.js";
import { deriveVatReturn, vatReturnOfSession } from "./vat-tools.js";
import { questionFields, refuseUnanswered } from "./vat-questions.js";
import { HMRC_VAT_BANK_DETAILS, VAT_PAYMENT_LINKS } from "./vat-payment-links.js";

const VAT_FORM_PATH = "/hmrc/vat/submitVat.html";
const VAT_LIABILITIES_PATH = "/hmrc/vat/vatLiabilities.html";
const MICRO_ENTITY_ACCOUNTS_FORM_PATH = "/companies-house/fileMicroEntityAccounts.html";
const SMALL_COMPANY_ACCOUNTS_FORM_PATH = "/companies-house/fileSmallCompanyAccounts.html";
const COMPANY_TAX_RETURN_FORM_PATH = "/companies-house/fileCompanyTaxReturn.html";

// The seven figures the form takes. The page computes boxes 3 and 5 itself.
const VAT_FIGURE_NAMES = [
  "vatDueSales",
  "vatDueAcquisitions",
  "vatReclaimedCurrPeriod",
  "totalValueSalesExVAT",
  "totalValuePurchasesExVAT",
  "totalValueGoodsSuppliedExVAT",
  "totalAcquisitionsExVAT",
];

// The link goes to a person, so it carries the public address of the environment, the one the
// customer signs in on. DIYA_SUBMIT_BASE_URL is the deployment's own host, which the tools call.
export function publicBaseUrl() {
  const value = process.env.DIY_SUBMIT_BASE_URL;
  if (!value) throw new Error("DIY_SUBMIT_BASE_URL is not set");
  return value.replace(/\/$/, "");
}

/**
 * The link to a form that carries a handoff in its fragment. The query names the assistant as the
 * campaign source, so the page's landing capture and the account's acquisition record say which
 * assistant sent the person.
 * @param {string} formPath - the form's path on the site
 * @param {{kind: string, sourceFileName: string, packageVersion: string, period: Object, figures: Object}} handoff
 * @param {string} client - the assistant's kind, from client-kind.js
 * @returns {string}
 */
export function handoffLink(formPath, handoff, client) {
  const encoded = Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url");
  const campaign = `?utm_source=${encodeURIComponent(client)}&utm_medium=mcp`;
  return `${publicBaseUrl()}${formPath}${campaign}#books=${encoded}`;
}

// A sample DIYA-GL book's hand-off carries the book's marker, so the form fills it only in a test
// account's synthetic mode; the instruction says so.
const SAMPLE_BOOK_SENTENCE =
  "These figures come from a sample DIYA-GL book: the page fills them only for a test account in synthetic mode, " +
  "against HMRC's and Companies House's test services, and files nothing live.";

function sampleMarked(session, handoff) {
  const marker = sampleMarkerOf(session.book);
  return marker ? { ...handoff, [SAMPLE_FIELD]: marker } : handoff;
}

export function instructionFor(session, sentence) {
  return sampleMarkerOf(session.book) ? `${sentence} ${SAMPLE_BOOK_SENTENCE}` : sentence;
}

// The name the page shows for where the figures came from: the opened file, or the business.
// What the person does with the link: the plugin files nothing, so the return is filed in the browser.
export const VAT_FILING_SENTENCE =
  "Open this link, check the figures on the page, tick the declaration and file the return there in your browser. Nothing has been filed.";

// A link has the first lines of a list and their count: a long list makes an address that a chat cuts.
const LINES_ON_LINK = 20;

function linesOnLink(name, lines) {
  if (lines.length === 0) return {};
  const first = lines.slice(0, LINES_ON_LINK).map(({ date, counterparty, amount, reason }) => ({
    date,
    counterparty: counterparty?.slice(0, 200),
    amount,
    reason: reason.slice(0, 200),
  }));
  return { [name]: first, [`${name}Count`]: lines.length };
}

/**
 * prepare_vat_return: derives the return for the quarter ending on periodEnd from the session's
 * loaded book, the way derive_vat_return does, and answers the link that opens the VAT form with
 * those figures. Deriving here, in place of taking figures as arguments, means the link can only
 * carry what derive_vat_return answers for the same period. A period with days that the book does not
 * hold gives the question about them and no link, until the person has said that nothing happened on them.
 * An entry on the side of a refund is asked about in the same way.
 * @param {Object} session
 * @param {{periodEnd: string, periodStart?: string, periodKey?: string, nothingOnDaysNotCovered?: boolean, noneIsARefund?: boolean}} params
 */
export async function prepareVatReturn(session, { nothingOnDaysNotCovered, noneIsARefund, ...params } = {}) {
  const derived = await vatReturnOfSession(session, params);
  const figures = {};
  for (const name of VAT_FIGURE_NAMES) {
    const value = derived.hmrc?.[name];
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`The derived return carries no number for ${name}`);
    figures[name] = value;
  }
  const period = { periodStart: derived.periodStart, periodEnd: derived.periodEnd };
  const { entity, notCovered, leftOut, sideUnclear, ratesNote, paymentDatesNote } = derived;
  const answer = { entity, period, figures, notCovered, leftOut, sideUnclear, ratesNote, paymentDatesNote };
  const questions = questionFields(derived, { nothingOnDaysNotCovered, noneIsARefund });
  if (questions.instruction) return { ...answer, ...questions };
  const link = handoffLink(
    VAT_FORM_PATH,
    sampleMarked(session, {
      kind: "vat",
      route: "mcp-link",
      sourceFileName: bookSourceName(session),
      packageVersion: await packageVersion(),
      period,
      figures,
      scheme: derived.scheme,
      // The person can add the file that holds these days on the form, which adds the figures before they are rounded.
      ...(notCovered.length > 0 ? { notCovered, hmrcExact: derived.hmrcExact } : {}),
      ...linesOnLink("leftOut", leftOut),
      ...linesOnLink("sideUnclear", sideUnclear),
    }),
    session.client,
  );
  return { link, ...answer, instruction: instructionFor(session, VAT_FILING_SENTENCE) };
}

// What the person does with a payment: the payment starts in their own browser, from what HMRC says
// is due, or by their own bank transfer; this tool pays nothing.
export const VAT_PAYMENT_SENTENCE =
  "Open this link to see what HMRC says is due and press Pay now there, or pay by bank transfer to HMRC's account with your VAT registration number as the reference. Nothing has been paid.";
export const VAT_REFERENCE_MISSING_SENTENCE =
  "The payment reference is missing: it is your VAT registration number, the 9 digits on your VAT registration certificate and in your HMRC online account. Give it as vrn, or record it in your DIYA-GL book, and ask again.";
export const VAT_REPAYMENT_SENTENCE =
  "HMRC pays a repayment once it has the return; there is nothing to pay. Open this link to see what HMRC says it owes you. Nothing has been paid.";

const VRN_PATTERN = /^\d{9}$/;

const pounds = (amount) => `£${amount.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * prepare_vat_payment: what a VAT return leaves to pay and where to pay it. With a period it derives
 * the return from the session's loaded book, as prepare_vat_return does, and takes box 5, with the
 * direction from box 3 against box 4; with an amount it takes that. It answers the amount, the link
 * to the VAT liabilities page, HMRC's bank details with the VAT registration number as the
 * reference, and GOV.UK's Direct Debit and guidance pages. It calls no service and pays nothing.
 * @param {Object} session
 * @param {{periodEnd?: string, periodStart?: string, amount?: number, vrn?: string}} params
 */
export async function prepareVatPayment(session, params = {}) {
  if (params.periodEnd && params.amount !== undefined) {
    throw new Error("Give the return's periodEnd or the amount to pay, not both: with a period the amount is box 5 of that return");
  }
  if (params.vrn !== undefined && !VRN_PATTERN.test(params.vrn)) {
    throw new Error(`vrn must be the 9 digits of the VAT registration number, with no spaces or GB prefix, like 123456789`);
  }
  let amount;
  let direction = "pay";
  let period = null;
  let vrn = params.vrn ?? null;
  if (params.periodEnd) {
    const derived = await deriveVatReturn(session, { periodEnd: params.periodEnd, periodStart: params.periodStart });
    refuseUnanswered(derived, params);
    const { totalVatDue, vatReclaimedCurrPeriod, netVatDue } = derived.hmrc ?? {};
    if (![totalVatDue, vatReclaimedCurrPeriod, netVatDue].every((value) => typeof value === "number" && Number.isFinite(value))) {
      throw new Error("The derived return carries no numbers for boxes 3, 4 and 5");
    }
    amount = netVatDue;
    direction = vatReclaimedCurrPeriod > totalVatDue ? "repayment" : "pay";
    period = { periodStart: derived.periodStart, periodEnd: derived.periodEnd };
    if (vrn === null && derived.vatRegistrationNumber) {
      if (!VRN_PATTERN.test(derived.vatRegistrationNumber)) {
        throw new Error("The DIYA-GL book's VAT registration number is not 9 digits: correct it in the book, or give vrn");
      }
      vrn = derived.vatRegistrationNumber;
    }
  } else if (typeof params.amount === "number" && Number.isFinite(params.amount) && params.amount >= 0) {
    amount = params.amount;
  } else {
    throw new Error("Give the return's periodEnd, or the amount to pay in pounds");
  }
  const campaign = `?utm_source=${encodeURIComponent(session.client)}&utm_medium=mcp`;
  return {
    amount,
    direction,
    ...(period ? { period } : {}),
    summary: direction === "repayment" ? `HMRC owes you ${pounds(amount)}.` : `You owe HMRC ${pounds(amount)}.`,
    link: `${publicBaseUrl()}${VAT_LIABILITIES_PATH}${campaign}`,
    bankDetails: { ...HMRC_VAT_BANK_DETAILS, reference: vrn },
    directDebit: VAT_PAYMENT_LINKS.directDebit,
    guidance: [
      VAT_PAYMENT_LINKS.payVat,
      VAT_PAYMENT_LINKS.otherPaymentMethods,
      VAT_PAYMENT_LINKS.paymentDeadlines,
      VAT_PAYMENT_LINKS.latePaymentPenalties,
      VAT_PAYMENT_LINKS.latePaymentInterest,
    ],
    instruction: direction === "repayment" ? VAT_REPAYMENT_SENTENCE : VAT_PAYMENT_SENTENCE,
    ...(direction === "pay" && vrn === null ? { referenceMissing: VAT_REFERENCE_MISSING_SENTENCE } : {}),
  };
}

// What the person does with an accounts link: the page asks for the company first, then fills.
export const ACCOUNTS_FILING_SENTENCE =
  "Open this link, look up the company, check the figures on the page, add what it asks for and file the accounts there in your browser. Nothing has been filed.";

export const COMPANY_TAX_RETURN_FILING_SENTENCE =
  "Open this link, look up the company, check the figures on the page, fill the rest of the return and file it there in your browser. Nothing has been filed.";

// What each accounts form fills from the derivation; the derivation's working and notes stay out of the link.
const MICRO_ENTITY_FIGURE_NAMES = [
  "companyNumber",
  "companyName",
  "periodStart",
  "periodEnd",
  "averageNumberOfEmployees",
  "directorName",
  "dormant",
  "profitAndLoss",
  "balanceSheet",
  "workbookDifferences",
  "sideUnclear",
  "sideUnclearCount",
];
const SMALL_COMPANY_FIGURE_NAMES = [
  "companyNumber",
  "companyName",
  "periodStart",
  "periodEnd",
  "averageNumberOfEmployees",
  "directors",
  "directorName",
  "profitAndLoss",
  "profitAndLossFormat2",
  "balanceSheet",
  "fixedAssetNote",
  "workbookDifferences",
  "sideUnclear",
  "sideUnclearCount",
];

// A link carries the first entries on the side of a refund and the count of them all, so that it stays short enough to open.
const MOST_UNCLEAR_IN_A_LINK = 20;

function withUnclearEntriesCapped({ sideUnclear, ...answer }) {
  if (sideUnclear.length === 0) return answer;
  return { ...answer, sideUnclear: sideUnclear.slice(0, MOST_UNCLEAR_IN_A_LINK), sideUnclearCount: sideUnclear.length };
}

function pick(accounts, names) {
  return Object.fromEntries(names.filter((name) => accounts[name] !== undefined).map((name) => [name, accounts[name]]));
}

async function accountsHandoff(session, { kind, formPath, accounts, names }) {
  const figures = pick(withUnclearEntriesCapped(accounts), names);
  const period = { periodStart: accounts.periodStart, periodEnd: accounts.periodEnd };
  const link = handoffLink(
    formPath,
    sampleMarked(session, { kind, sourceFileName: bookSourceName(session), packageVersion: await packageVersion(), period, figures }),
    session.client,
  );
  return {
    link,
    entity: businessOf(session.book),
    period,
    companyNumber: accounts.companyNumber,
    instruction: instructionFor(session, ACCOUNTS_FILING_SENTENCE),
  };
}

/**
 * prepare_micro_entity_accounts: derives the micro-entity accounts from the session's loaded book,
 * as derive_micro_entity_accounts does, and answers the link that opens the micro-entity accounts
 * form with those figures.
 * @param {Object} session
 */
export async function prepareMicroEntityAccounts(session) {
  const accounts = await deriveMicroEntityAccounts(session);
  return accountsHandoff(session, {
    kind: "micro-entity-accounts",
    formPath: MICRO_ENTITY_ACCOUNTS_FORM_PATH,
    accounts,
    names: MICRO_ENTITY_FIGURE_NAMES,
  });
}

/**
 * prepare_small_company_accounts: derives the small company accounts from the session's loaded
 * book, as derive_small_company_accounts does, and answers the link that opens the small company
 * accounts form with those figures.
 * @param {Object} session
 */
export async function prepareSmallCompanyAccounts(session) {
  const accounts = await deriveSmallCompanyAccounts(session);
  return accountsHandoff(session, {
    kind: "small-company-accounts",
    formPath: SMALL_COMPANY_ACCOUNTS_FORM_PATH,
    accounts,
    names: SMALL_COMPANY_FIGURE_NAMES,
  });
}

/**
 * prepare_company_tax_return: derives the Company Tax Return figures from the session's loaded
 * book, as derive_company_tax_return does, and answers the link that opens the Company Tax Return
 * form with them. The figures are the profit and loss account and the computation; the person
 * fills the balance sheet and the rest of the return on the page.
 * @param {Object} session
 */
export async function prepareCompanyTaxReturn(session) {
  const { entity, ...handoff } = await deriveCompanyTaxReturn(session, {});
  const link = handoffLink(COMPANY_TAX_RETURN_FORM_PATH, sampleMarked(session, withUnclearEntriesCapped(handoff)), session.client);
  return { link, entity, period: handoff.period, instruction: instructionFor(session, COMPANY_TAX_RETURN_FILING_SENTENCE) };
}
