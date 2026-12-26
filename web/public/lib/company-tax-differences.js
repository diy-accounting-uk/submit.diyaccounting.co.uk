// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-tax-differences.js
// The figures of a DIYA-GL book's Corporation Tax that are not the Company spreadsheet's own, under the "Fill from your
// records" card of the three company forms: each with the spreadsheet's amount, the amount the form uses and the reason
// the diya-gl package gives. The package answers its reasons in English, so each of its sentences has its text here too.

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const PANEL_ID = "companyTaxDifferences";

const figureNames = () => ({
  lossOnAssetsSold: siteText("ch.tax-difference.loss-on-assets-sold", "Loss or profit on assets sold"),
  qualifyingDonations: siteText("ch.tax-difference.donations", "Donations to charity added back"),
  annualInvestmentAllowance: siteText("ch.tax-difference.annual-investment-allowance", "Annual investment allowance"),
  mainPoolAllowance: siteText("ch.tax-difference.main-pool", "Main pool allowances"),
  specialRatePoolAllowance: siteText("ch.tax-difference.special-rate-pool", "Special rate pool allowances"),
  balancingCharges: siteText("ch.tax-difference.balancing-charges", "Balancing charges"),
  tradingProfit: siteText("ch.tax-difference.trading-profit", "Trading profit"),
  lossesBroughtForwardUsed: siteText("ch.tax-difference.losses-brought-forward", "Losses of earlier years used"),
  lossSetAgainstTotalProfits: siteText("ch.tax-difference.loss-against-profits", "Trading loss set against other profits"),
  taxableTotalProfits: siteText("ch.tax-difference.taxable-profits", "Profit that is taxed"),
  marginalRelief: siteText("ch.tax-difference.marginal-relief", "Marginal relief"),
  corporationTax: siteText("ch.tax-difference.corporation-tax", "Corporation Tax"),
  deferredTaxProvision: siteText("ch.tax-difference.deferred-tax", "Deferred tax provision"),
});

// Each text below takes the function that says it: the page's siteText, or one that gives the English for its pattern.
// The words the package puts together into a sentence: what a figure follows, and the length of the period.
const CAUSES = [
  (siteText, values) => siteText("ch.tax-difference.cause-assets", "the assets you sold", values),
  (siteText, values) => siteText("ch.tax-difference.cause-donations", "your donations to charity", values),
  (siteText, values) => siteText("ch.tax-difference.cause-allowances", "your capital allowances", values),
  (siteText, values) => siteText("ch.tax-difference.cause-earlier-losses", "your losses of earlier years", values),
  (siteText, values) => siteText("ch.tax-difference.cause-trading-loss", "the use of your trading loss", values),
  (siteText, values) => siteText("ch.tax-difference.cause-taxed-profit", "the profit that is taxed", values),
  (siteText, values) => siteText("ch.tax-difference.cause-period-length", "the length of your accounting period", values),
];
const PERIODS = [
  (siteText, values) =>
    siteText(
      "ch.tax-difference.period-long",
      "your accounts cover more than twelve months, so they make more than one accounting period",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.period-short",
      "your accounting period is {days} days, and a period under twelve months takes only its part of a year's figures",
      values,
    ),
];
const REASONS = [
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-loss-on-sale",
      "The workbook leaves the loss of {amount} on assets you sold in the profit it taxes, but an asset's cost is relieved by capital allowances alone, so the loss is added back.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-gain-on-sale",
      "The workbook leaves the gain of {amount} on assets you sold in the profit it taxes, but the sale already comes off your capital allowances, so the gain is taken out.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-donations",
      "The workbook takes donations to charity off your trading profit, and the tax return takes them off your total profits, in a box of their own.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-allowance-limit",
      "The workbook gives the annual investment allowance on everything you bought, but it stops at £1,000,000 for a year.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-allowance-limit-part-year",
      "The workbook gives the annual investment allowance on everything you bought, but it stops at £1,000,000 for a year, or the part of a year that a shorter period covers.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-pool-sale",
      "The workbook closes an asset's allowances in the year you sell it, but the law puts your assets in one pool and takes the sale off the pool, and what is left writes down while you go on trading.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-pool-period-part",
      "The workbook works out a full year's allowance, but {period}, which is {amount} of the difference.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-long-funding-lease",
      "The workbook gives no annual investment allowance on an asset that you lease, but a long funding lease gives your company the allowances as its owner, on {amount}.",
      values,
    ),
  (siteText, values) =>
    siteText("ch.tax-difference.reason-pool-period", "The workbook works out a full year's allowance, but {period}.", values),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-pool-special",
      "The workbook writes every asset down at the main rate, and your records put an asset in the special rate pool, which has a lower rate.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-pool-over-limit",
      "What you spent above the annual investment allowance goes in the pool and writes down there.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-special-pool",
      "The workbook has no special rate pool, and your records put an asset in it, where it writes down at the lower rate.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-balancing-charge",
      "The workbook charges a sale against that one asset, but the law charges it only when your sales come to more than the whole pool, and never on more than the asset cost.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-sold-above-cost",
      "The workbook takes all that a sale brought off your pool, but the law takes off no more than the asset cost, and what a sale brings above that can be a chargeable gain.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-pool-before-sale",
      "What is left in a pool to take a sale off is not the same here as in the workbook, for the reasons its allowance gives.",
      values,
    ),
  (siteText, values) => siteText("ch.tax-difference.reason-trading-profit", "The trading profit follows {causes}.", values),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-earlier-losses",
      "The workbook has no place for losses of earlier years, and you say that you have some to set against this year's trading profit.",
      values,
    ),
  (siteText, values) =>
    siteText("ch.tax-difference.reason-loss-follows", "The loss set against your other profits follows {causes}.", values),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-no-loss-claim",
      "The workbook sets this year's trading loss against your interest, but that is a choice your company makes by a claim, and no claim is made here.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-part-loss-claim",
      "You claim a part of your trading loss against your other profits, and the workbook sets as much of it as they can take.",
      values,
    ),
  (siteText, values) => siteText("ch.tax-difference.reason-taxed-profit", "The profit that is taxed follows {causes}.", values),
  (siteText, values) =>
    siteText("ch.tax-difference.reason-tax-period", "The workbook charges one period with a full year's allowances, but {period}.", values),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-associated-companies",
      "The limits for the lower rate are shared with associated companies, and you give another number of them than your records do.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-limits-began",
      "The limits for the lower rate began on 1 April 2023, inside your year. HMRC takes your days from then as a part of the 366 days to 31 March 2024, and the workbook takes them as a part of 365.",
      values,
    ),
  (siteText, values) => siteText("ch.tax-difference.reason-tax-follows", "The tax follows the profit that is taxed.", values),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.reason-deferred-tax",
      "Deferred tax is worked out from what is left in the pools for tax and from the year's rate of tax, and those differ here.",
      values,
    ),
];

// What the company can perhaps claim and a book does not say: the figures claim none of it.
const CLAIMS = [
  (siteText, values) =>
    siteText(
      "ch.tax-difference.claim-new-plant",
      "If what you bought was new and not second-hand, your company can claim more: full expensing gives 100% of new plant, and 50% of new plant in the special rate pool. Your records do not say what was new, so neither is claimed here.",
      values,
    ),
  (siteText, values) =>
    siteText(
      "ch.tax-difference.claim-new-car",
      "If a car you bought was new and gives off no emissions, your company can claim 100% of what it cost. Your records do not say so, so that is not claimed here.",
      values,
    ),
];

// The English of a text as a pattern for the start of a sentence, with a group for each value that it takes.
function englishPattern(textOf) {
  const literal = textOf((id, english) => english).replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  return new RegExp(`^${literal.replace(/\{([a-z]+)\}/g, "(?<$1>.+?)")}(?= |$)`);
}

let patterns = null;
function patternOf(textOf) {
  patterns ??= new Map([...REASONS, ...CLAIMS, ...CAUSES, ...PERIODS].map((known) => [known, englishPattern(known)]));
  return patterns.get(textOf);
}

function textFor(list, sentence) {
  for (const textOf of list) {
    const match = patternOf(textOf).exec(sentence);
    if (match?.[0] === sentence) return textOf(siteText, valuesInWords({ ...match.groups }));
  }
  return null;
}

// The texts of one reason after another, or null when a part of them has no text here.
function textsFor(list, sentences) {
  if (sentences === "") return [];
  for (const textOf of list) {
    const match = patternOf(textOf).exec(sentences);
    if (!match) continue;
    const rest = textsFor(list, sentences.slice(match[0].length).trimStart());
    if (rest) return [textOf(siteText, valuesInWords({ ...match.groups })), ...rest];
  }
  return null;
}

function valuesInWords({ causes, period, ...values }) {
  return {
    ...values,
    ...(period ? { period: textFor(PERIODS, period) ?? period } : {}),
    ...(causes ? { causes: listInWords(causes.split(/, | and /).map((cause) => textFor(CAUSES, cause) ?? cause)) } : {}),
  };
}

function listInWords(words) {
  if (words.length < 2) return words[0];
  return siteText("ch.tax-difference.list", "{first} and {last}", { first: words.slice(0, -1).join(", "), last: words.at(-1) });
}

/**
 * A reason of the diya-gl package in the reader's language, or null for one with a sentence that has no text here.
 * @param {string} reason
 */
export function reasonInWords(reason) {
  return textsFor([...REASONS, ...CLAIMS], reason)?.join(" ") ?? null;
}

/**
 * What the package says that the company could claim, in the reader's language.
 * @param {string} claim
 */
export function claimInWords(claim) {
  return textFor(CLAIMS, claim) ?? claim;
}

function create(tag, attributes, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

const poundsAndPence = (amount) =>
  `${amount < 0 ? "-" : ""}£${Math.abs(amount).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Two figures can name the same claim, and the Company Tax Return says it once more beside the allowances it is about. The
// table says each claim one time, or leaves it to that line.
function reasonsWithEachClaimOnce(differences) {
  const said = new Set(document.getElementById("allowancesBookNote") ? CLAIMS : []);
  return differences.map(({ reason }) => {
    let left = reason;
    for (const claim of CLAIMS) {
      const sentence = claim((id, english) => english);
      if (!reason.includes(sentence)) continue;
      if (said.has(claim)) left = left.replace(sentence, "").trim();
      said.add(claim);
    }
    return left;
  });
}

function differenceRow({ figure, workbook, amount }, reason, names, columns) {
  const inWords = reasonInWords(reason);
  return create(
    "tr",
    {},
    create("th", { scope: "row" }, names[figure] ?? figure),
    create("td", { "class": "amount", "data-column": columns[1] }, poundsAndPence(workbook)),
    create("td", { "class": "amount", "data-column": columns[2] }, poundsAndPence(amount)),
    create("td", inWords ? {} : { lang: "en" }, inWords ?? reason),
  );
}

/** Takes the differences of the last book off the page. */
export function clearTaxDifferences() {
  document.getElementById(PANEL_ID)?.remove();
}

/**
 * Shows the differences under the card, or nothing when the book's tax is the spreadsheet's.
 * @param {Array<{figure: string, workbook: number, amount: number, reason: string}>} [differences]
 */
export function showTaxDifferences(differences = []) {
  clearTaxDifferences();
  if (differences.length === 0) return;
  const names = figureNames();
  const reasons = reasonsWithEachClaimOnce(differences);
  const columns = [
    siteText("ch.tax-difference.column-figure", "Figure"),
    siteText("ch.tax-difference.column-spreadsheet", "Spreadsheet"),
    siteText("ch.tax-difference.column-form", "This form"),
    siteText("ch.tax-difference.column-reason", "Why"),
  ];
  const headings = columns.map((column, index) =>
    create("th", { scope: "col", ...(index === 1 || index === 2 ? { class: "amount" } : {}) }, column),
  );
  const panel = create(
    "section",
    { "id": PANEL_ID, "class": "tax-differences", "aria-labelledby": `${PANEL_ID}Heading` },
    create("h4", { id: `${PANEL_ID}Heading` }, siteText("ch.tax-difference.heading", "Where the Corporation Tax is not the spreadsheet's")),
    create(
      "p",
      { class: "hint" },
      siteText(
        "ch.tax-difference.intro",
        "The form uses Submit's working of the tax. The Company spreadsheet gives another amount for each figure below. A figure for HMRC or Companies House is then rounded to whole pounds where they ask for it.",
      ),
    ),
    create(
      "div",
      { "class": "table-scroll", "tabindex": "0", "role": "region", "aria-labelledby": `${PANEL_ID}Heading` },
      create(
        "table",
        { class: "tax-differences__table" },
        create("thead", {}, create("tr", {}, ...headings)),
        create("tbody", {}, ...differences.map((difference, index) => differenceRow(difference, reasons[index], names, columns))),
      ),
    ),
  );
  document.querySelector("#booksImport .books-import")?.append(panel);
}
