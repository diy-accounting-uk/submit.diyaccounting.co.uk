// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaCheckPageSite.js
// A page of the real site with an Income Tax form and the check page beside it: a quarterly update,
// an amendment and an annual submission, for self-employment, UK property and foreign property.

import { serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";

const PAGE_PATH = "/hmrc/itsa/check-page-test.html";

const BUSINESS = { businessName: "Priya Shah Photography", nino: "QQ123456C", businessId: "XAIS12345678910" };
const QUARTER = { ...BUSINESS, taxYear: "2026-27", periodStart: "2026-04-06", periodEnd: "2026-07-05" };
const YEAR = { ...BUSINESS, taxYear: "2026-27" };
const WORKBOOK = { name: "GB_Accounts_Basic_Sole_Trader_2026-27_Priya_Shah_Photography.xlsx" };
const BOOK = { name: "Priya Shah Photography, 2026-27", href: "../../records.html" };

// label is { id, english }: the site's own text id, so the label reads in the page's language.
const label = (id, english) => ({ id, english });
const turnover = label("itsa.result-turnover", "Turnover");
const rentalIncome = label("itsa.field-rental-income", "Rental income");
const repairs = label("itsa.field-repairs-and-maintenance", "Repairs and maintenance");
const financeCosts = label("itsa.field-residential-property-finance-costs", "Residential property finance costs");

const cell = (name) => `Profit & Loss Acc, column Q1, cell ${name}`;

export const CASES = [
  {
    name: "self-employment quarterly update",
    kind: "quarterly",
    filed: "Self-employment figures for the tax year so far",
    filing: QUARTER,
    yearSoFar: true,
    records: WORKBOOK,
    sections: [
      {
        figures: [
          { label: turnover, reference: "SA103F box 15", amount: 15035, source: cell("T8") },
          { label: label("itsa.result-expenses", "Expenses"), amount: 3327.97, source: cell("T31") },
          { label: "Tax taken off trading income", reference: "SA103F box 82", amount: 120.5, typed: "other", fieldId: "field2" },
          { label: "Other income", reference: "SA103F box 16", amount: "" },
        ],
        totals: [{ label: "Profit for the year so far", amount: 11707.03 }],
      },
    ],
  },
  {
    name: "UK property quarterly update",
    kind: "quarterly",
    filed: "UK property quarterly update",
    filing: QUARTER,
    yearSoFar: true,
    records: BOOK,
    sections: [
      {
        figures: [
          { label: rentalIncome, reference: "SA105 box 20", amount: 4200, source: "Rents received" },
          { label: repairs, reference: "SA105 box 25", amount: 380.4, source: "Repairs" },
          { label: financeCosts, reference: "SA105 box 44", amount: 1150, source: "Mortgage interest" },
        ],
      },
    ],
  },
  {
    name: "foreign property quarterly update",
    kind: "quarterly",
    filed: "Foreign property quarterly update",
    filing: QUARTER,
    yearSoFar: true,
    records: BOOK,
    sections: [
      {
        title: "France",
        figures: [
          { label: rentalIncome, reference: "SA106 box 14", amount: 6100, source: "Rents received, Annecy" },
          { label: repairs, reference: "SA106 box 17", amount: 410, source: "Repairs, Annecy" },
        ],
      },
      { title: "Spain", figures: [{ label: rentalIncome, reference: "SA106 box 14", amount: 0, source: "Rents received, Cádiz" }] },
    ],
  },
  {
    name: "self-employment amendment",
    kind: "amend",
    filed: "Self-employment quarterly update",
    filing: QUARTER,
    yearSoFar: true,
    records: BOOK,
    sections: [{ figures: [{ label: turnover, reference: "SA103F box 15", amount: 15235, source: "Sales" }] }],
  },
  {
    name: "UK property amendment",
    kind: "amend",
    filed: "UK property quarterly update",
    filing: QUARTER,
    yearSoFar: true,
    records: BOOK,
    sections: [{ figures: [{ label: repairs, reference: "SA105 box 25", amount: 512.75, source: "Repairs" }] }],
  },
  {
    name: "foreign property amendment",
    kind: "amend",
    filed: "Foreign property quarterly update",
    filing: QUARTER,
    yearSoFar: true,
    records: BOOK,
    sections: [{ title: "France", figures: [{ label: repairs, reference: "SA106 box 17", amount: 460, source: "Repairs, Annecy" }] }],
  },
  {
    name: "self-employment annual submission",
    kind: "annual",
    filed: "Self-employment annual submission",
    filing: YEAR,
    records: BOOK,
    sections: [
      {
        title: "Adjustments",
        figures: [
          { label: "Goods and services for own use", reference: "SA103F box 60", amount: 240, source: "Journal, goods for own use" },
          { label: "Basis period adjustment", amount: -1310.5, typed: "claim", fieldId: "field1" },
        ],
      },
      {
        title: "Allowances",
        figures: [
          { label: "Annual investment allowance", reference: "SA103F box 49", amount: 1899, source: "Equipment lines" },
          { label: "Class 4 National Insurance exemption reason", text: "Trustee", typed: "claim", fieldId: "field3" },
        ],
      },
    ],
  },
  {
    name: "UK property annual submission",
    kind: "annual",
    filed: "UK property annual submission",
    filing: YEAR,
    records: BOOK,
    sections: [
      {
        figures: [
          { label: "Private use adjustment", reference: "SA105 box 30", amount: 75, source: "Journal, private use" },
          { label: "Property income allowance", reference: "SA105 box 20.1", amount: 1000, typed: "claim", fieldId: "field1" },
        ],
      },
    ],
  },
  {
    name: "foreign property annual submission",
    kind: "annual",
    filed: "Foreign property annual submission",
    filing: YEAR,
    records: BOOK,
    sections: [
      {
        title: "France",
        figures: [
          { label: "Cost of replacing domestic items", reference: "SA106 box 21", amount: 310, source: "Equipment lines, Annecy" },
          { label: "Property income allowance", reference: "SA106 box 14.1", amount: 1000, typed: "claim", fieldId: "field1" },
        ],
      },
    ],
  },
];

const typedValue = (figure) => figure.text ?? String(figure.amount);

export function figuresOf(check) {
  return check.sections.flatMap(({ figures }) => figures);
}

export function formValuesOf(check) {
  return figuresOf(check).map(typedValue);
}

// The form is long, as the real ones are, and its last field sits in a closed section.
function pageHtml(check, language) {
  const fields = figuresOf(check).map(
    (figure, index) =>
      `<div class="form-group"><label for="field${index}">Field ${index}</label><input type="text" id="field${index}" value="${typedValue(figure)}" /></div>`,
  );
  return `<!doctype html><html lang="${language === "cy" ? "cy" : "en-GB"}"><head><meta charset="utf-8" /><title>Check page test</title>
<meta name="viewport" content="width=device-width, initial-scale=1.0" /><link rel="stylesheet" href="../../submit.css" /></head>
<body><header><h1>Income Tax</h1></header>
<main id="mainContent"><div id="theForm" class="form-container"><form novalidate>${fields.slice(0, -1).join("")}
<details id="lastSection"><summary>More figures</summary>${fields.at(-1)}</details>
<div style="height: 1500px"></div><button type="button" id="checkBtn" class="btn">Check</button></form></div>
<div id="checkPage" class="results-container" style="display: none"></div></main>
<footer></footer><script src="../../widgets/page-chrome.js"></script></body></html>`;
}

/**
 * Opens the page with the form shown. window.sent counts the filings, and window.answer(value)
 * settles the one in flight: a value of onFile, or an Error to throw.
 */
export async function openCheckPageSite(page, check, { language = "en" } = {}) {
  await serveRealSite(page);
  await page.route(`${SITE_ORIGIN}${PAGE_PATH}`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: pageHtml(check, language) }),
  );
  await page.addInitScript((chosen) => {
    localStorage.setItem("siteLanguage", chosen);
    localStorage.setItem("consent.rum", "declined");
    localStorage.setItem("consent.analytics", "declined");
  }, language);
  await page.goto(`${SITE_ORIGIN}${PAGE_PATH}`, { waitUntil: "load" });
  await page.evaluate(async (given) => {
    const { showItsaCheckPage } = await import("../../lib/itsa-check-page.js");
    const words = (value) => (typeof value === "string" ? value : window.siteText(value.id, value.english));
    window.sent = 0;
    const sections = given.sections.map((section) => ({
      ...section,
      figures: section.figures.map((figure) => ({ ...figure, label: words(figure.label) })),
    }));
    document.getElementById("checkBtn").addEventListener("click", () =>
      showItsaCheckPage(document.getElementById("checkPage"), {
        ...given,
        sections,
        form: document.getElementById("theForm"),
        onFile: () => {
          window.sent += 1;
          return new Promise((resolve, reject) => {
            window.answer = (value) => (value === "error" ? reject(new Error("no connection")) : resolve(value));
          });
        },
      }),
    );
  }, check);
}
