// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability SITE-22 Source and publish sourced tax facts
// - **Use when:** a page states a tax date, threshold or rate and each figure needs a gov.uk source, or a source has passed 30 days old.
// - **Does:** The tax-sources skill keeps one JSON file per gov.uk source (url, retrieved date, verbatim quote, fact ids) and says how to refresh one or all. verify-tax-sources.mjs fetches each page and fails when a quote is missing. build-mtd-calendar.mjs renders web/public/mtd-calendar.html from those files and throws when a fact has no source. build-rates-page.mjs renders web/public/rates.html (rate tables per tax year and financial year, each cell sourced) and the rates-data.js module, and copies five diya-gl tax modules into web/public/lib/diya-gl/tax/. Both builders run build-rules-data.mjs, which writes mcp/lib/rules-data.json: every rates page and calendar fact with its figure or words and its sources, which the MCP server's look_up_rule answers and each derivation cites. rates-calculator.js and rates-compute.js run the tax, National Insurance, VAT, CIS and corporation tax calculator in the browser over those modules. The unit tests fail on an unsourced fact, a source older than 30 days, a committed page that differs from the render, or an engine figure that differs from its quoted gov.uk figure.
// - **Run:** `node scripts/verify-tax-sources.mjs [name]`; `npm run build:mtd-calendar`; `npm run build:rates-page`; `npx vitest run web/unit-tests/mtdCalendar.test.js web/unit-tests/ratesPage.test.js web/unit-tests/ratesCompute.test.js`
// - **Entry:** `scripts/build-mtd-calendar.mjs:renderMtdCalendar`; `scripts/tax-sources.mjs:quoteAppearsIn`; `scripts/build-rates-page.mjs:renderRatesPage`; `web/public/lib/rates/rates-compute.js:computeSelfEmployed`
// - **Files:** .claude/skills/tax-sources/SKILL.md, .claude/skills/tax-sources/sources/, scripts/build-mtd-calendar.mjs, scripts/verify-tax-sources.mjs, scripts/tax-sources.mjs, scripts/rates-fact-ids.mjs, scripts/build-rates-page.mjs, web/public/mtd-calendar.html, web/public/rates.html, web/public/lib/rates/, web/public/lib/diya-gl/tax/, web/unit-tests/mtdCalendar.test.js, web/unit-tests/ratesPage.test.js, web/unit-tests/ratesCompute.test.js, web/unit-tests/taxSources.test.js, scripts/build-rules-data.mjs, mcp/lib/rules-data.json, mcp/lib/rules-tools.js, mcp/test/rules-tools.test.js
// - **Keywords:** tax sources, gov.uk, mtd calendar, thresholds, deadlines, quote, retrieved, rates, sourced facts, rates and allowances, calculator, corporation tax, national insurance, income tax, mileage, cis
// - **Related:** SITE-10, SITE-12
// @end-capability

// Renders web/public/mtd-calendar.html from the tax-sources source files.
// Usage: node scripts/build-mtd-calendar.mjs   (npm run build:mtd-calendar)
// Every fact below needs at least one source file listing its id; the build throws otherwise.

import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import prettier from "prettier";
import { loadSources, formatIsoDate, escapeHtml, sourcesQuoteHtml } from "./tax-sources.mjs";
import { alternateLinksHtml } from "./build-welsh-pages.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PAGE_PATH = join(ROOT, "web", "public", "mtd-calendar.html");

export const DATED_FACTS = [
  {
    id: "hmrc-ct-online-service-closed-2026-03",
    date: "2026-03-31",
    title: "HMRC: free online accounts and Company Tax Return service closed",
    text: "From 1 April 2026 a company uses commercial software to file its annual accounts and its Company Tax Return with HMRC.",
    page: "hmrc-company-tax-return-service-closed.html",
  },
  {
    id: "ch-identity-verification-2025-11",
    date: "2025-11-18",
    title: "Companies House: director and PSC identity verification",
    text: "Identity verification is a legal requirement for directors and for people with significant control (PSCs). A new director gives the Companies House personal code as part of the appointment filing, or when the company is incorporated. A new PSC gives the personal code when first added to the Companies House register, or within 14 days of being added.",
  },
  {
    id: "vat-mtd-all-registered-2022-04",
    date: "2022-04-01",
    title: "VAT: every VAT-registered business",
    text: "All VAT-registered businesses use Making Tax Digital for VAT, whatever their turnover. Your first VAT period starting on or after 1 April 2022 is the first one under the rule.",
    page: "vat-return-due-date-and-penalty-points.html",
    pageLabel: "Work out a VAT return due date and your penalty points",
  },
  {
    id: "itsa-mtd-over-50k-2026-04",
    date: "2026-04-06",
    title: "Income Tax: qualifying income over £50,000",
    text: "Sole traders and landlords with qualifying income over £50,000 in the 2024 to 2025 tax year use Making Tax Digital for Income Tax.",
  },
  {
    id: "itsa-mtd-over-30k-2027-04",
    date: "2027-04-06",
    title: "Income Tax: qualifying income over £30,000",
    text: "The rule reaches qualifying income over £30,000 in the 2025 to 2026 tax year.",
    page: "making-tax-digital-income-tax-over-30000.html",
  },
  {
    id: "itsa-mtd-over-20k-2028-04",
    date: "2028-04-06",
    title: "Income Tax: qualifying income over £20,000",
    text: "The rule reaches qualifying income over £20,000 in the 2026 to 2027 tax year.",
  },
  {
    id: "ch-accounts-software-2028-04",
    date: "2028-04-01",
    title: "Companies House: accounts filed by commercial software only",
    text: "From April 2028 every company files its accounts in iXBRL format using commercial software. The Companies House web and paper services close for accounts. Confirmation statements and other filings stay on the web service.",
    page: "company-accounts-by-software-from-april-2028.html",
  },
];

export const QUARTERLY_FACT = {
  id: "itsa-quarterly-update-deadlines",
  title: "Income Tax quarterly updates",
  text: "Send an update for each quarter by its deadline. These are the standard update periods.",
  rows: [
    ["6 April to 5 July", "7 August"],
    ["6 April to 5 October", "7 November"],
    ["6 April to 5 January", "7 February"],
    ["6 April to 5 April", "7 May, in the following tax year"],
  ],
  page: "mtd-income-tax-checker.html",
  pageLabel: "Check whether you need Making Tax Digital for Income Tax and when you start",
};

export const FINAL_DECLARATION_FACT = {
  id: "itsa-final-declaration-deadline",
  title: "Income Tax final declaration",
  text: "Submit your tax return by 31 January following the end of the tax year. You can submit it earlier.",
};

export const COMPANY_YEARLY_FACTS = [
  {
    id: "ch-confirmation-statement-12-months",
    title: "Companies House confirmation statement",
    text: "File at least one confirmation statement every 12 months, even if nothing has changed.",
    optional: "You can file early. You do not have to wait for the current review period to end.",
  },
  {
    id: "ch-accounts-9-months",
    title: "Companies House annual accounts",
    text: "File the annual accounts with Companies House 9 months after the end of the company's financial year.",
    optional: "You can file the accounts and the Company Tax Return together or separately.",
    page: "company-filing-deadlines.html",
    pageLabel: "Look up when a company's accounts and confirmation statement are due",
  },
  {
    id: "ch-revised-accounts-28-days",
    title: "Revised accounts at Companies House",
    text: "When the directors revise accounts already filed, they must deliver the revised accounts to Companies House within 28 days of the date of revision.",
  },
  {
    id: "ct600-12-months",
    title: "Company Tax Return (CT600)",
    text: "File the Company Tax Return with HMRC 12 months after the end of the accounting period it covers. A period of account longer than 12 months, up to 18 months, files as two returns, both due 12 months after the period of account ends.",
  },
  {
    id: "ct-payment-9-months-1-day",
    title: "Corporation Tax payment",
    text: "Pay Corporation Tax 9 months and 1 day after the end of the accounting period, when taxable profits are up to £1.5 million.",
  },
];

// status is one of production, sandbox, preview or "not offered". A cell is [status, note?].
// videoEntry is the id of the row's entry in web/public/videos/publish.json, which holds its
// YouTube id.
export const CHANNELS = ["Web form", "diya-gl book drop", "Spreadsheets drop", "iXBRL drop", "MCP", "API"];
const NOT_OFFERED = ["not offered"];
export const AVAILABILITY = [
  {
    filing: "HMRC VAT return",
    web: "hmrc/vat/submitVat.html",
    activity: "submit-vat",
    videoEntry: "submit-return",
    cells: [
      ["production", "fills from your records"],
      ["production"],
      ["production"],
      NOT_OFFERED,
      ["production", "works out the figures and links to the web form"],
      NOT_OFFERED,
    ],
  },
  {
    filing: "HMRC Income Tax (MTD)",
    web: "hmrc/itsa/dashboard.html",
    activity: "self-employed",
    videoEntry: "itsa-quarterly-update",
    cells: [["sandbox", "self-employment, UK and foreign property"], ["sandbox"], ["sandbox"], NOT_OFFERED, NOT_OFFERED, NOT_OFFERED],
  },
  {
    filing: "HMRC Company Tax Return (CT600)",
    web: "companies-house/fileCompanyTaxReturn.html",
    activity: "file-company-tax-return",
    videoEntry: "file-company-tax-return-book",
    cells: [
      ["production", "period of account up to 18 months"],
      ["production", "book export file"],
      NOT_OFFERED,
      NOT_OFFERED,
      ["production", "works out the figures and links to the web form"],
      NOT_OFFERED,
    ],
  },
  {
    filing: "HMRC Assist check on a VAT return",
    web: "hmrc/vat/submitVat.html",
    activity: "vat-assist-check",
    videoEntry: "vat-hmrc-assist",
    cells: [["preview"], NOT_OFFERED, NOT_OFFERED, NOT_OFFERED, NOT_OFFERED, NOT_OFFERED],
  },
  {
    filing: "Companies House accounts (micro-entity, small company, dormant)",
    web: "companies-house/fileMicroEntityAccounts.html",
    activity: "file-micro-entity-accounts",
    otherActivities: ["file-small-company-accounts"],
    videoEntry: "file-micro-entity-accounts",
    cells: [
      ["production"],
      ["production"],
      ["production", "package zip"],
      ["production"],
      ["production", "micro-entity and small company; links to the web form"],
      NOT_OFFERED,
    ],
  },
  {
    filing: "Companies House confirmation statement",
    web: "companies-house/fileConfirmationStatement.html",
    activity: "file-confirmation-statement",
    videoEntry: "file-confirmation-statement",
    cells: [["production"], NOT_OFFERED, NOT_OFFERED, NOT_OFFERED, NOT_OFFERED, NOT_OFFERED],
  },
  {
    filing: "Companies House PSC verification statement",
    activity: "file-psc-verification-statement",
    videoEntry: "file-psc-verification-statement",
    cells: [["sandbox"], NOT_OFFERED, NOT_OFFERED, NOT_OFFERED, NOT_OFFERED, NOT_OFFERED],
  },
  {
    filing: "Companies House registered office and registered email",
    web: "companies-house/changeRegisteredOffice.html",
    activity: "change-registered-office",
    videoEntry: "change-registered-office",
    cells: [["production"], NOT_OFFERED, NOT_OFFERED, NOT_OFFERED, NOT_OFFERED, NOT_OFFERED],
  },
  {
    filing: "Accounts at Companies House and CT600 at HMRC together",
    web: "companies-house/fileCompanyTaxReturn.html",
    activity: "file-company-tax-return-with-accounts",
    cells: [["production"], ["production", "book export file"], NOT_OFFERED, NOT_OFFERED, NOT_OFFERED, NOT_OFFERED],
  },
  {
    filing: "Companies House revised accounts (micro-entity, small company, dormant)",
    web: "companies-house/fileMicroEntityAccounts.html",
    activity: "file-revised-accounts",
    videoEntry: "amend-company-accounts",
    cells: [
      ["production", "from an accepted filing"],
      ["production"],
      ["production", "package zip"],
      ["production"],
      NOT_OFFERED,
      NOT_OFFERED,
    ],
  },
];

// The status of an activity in the table's web form column, or undefined when no row shows it.
export function availabilityStatus(activity) {
  const row = AVAILABILITY.find((r) => r.activity === activity || (r.otherActivities ?? []).includes(activity));
  return row?.cells[0][0];
}

const COMPANIES = ["owner-managed-company", "property-company", "small-company"];
export const BUSINESS_TYPES = [
  { id: "sole-trader", group: "Self-employed", label: "Sole trader" },
  { id: "taxi-private-hire-driver", group: "Self-employed", label: "Taxi and private hire driver" },
  { id: "partnership", group: "Self-employed", label: "Partnership" },
  { id: "landlord", group: "Self-employed", label: "Landlord" },
  { id: "sole-trader-employees", group: "Self-employed", label: "Sole trader with employees" },
  { id: "owner-managed-company", group: "Limited company", label: "Owner-managed company with one director" },
  { id: "property-company", group: "Limited company", label: "Property company" },
  { id: "small-company", group: "Limited company", label: "Small company" },
];

// The business types each calendar section applies to; "all" means every type that is VAT registered.
export const RELEVANT_FOR = {
  "vat-mtd-all-registered-2022-04": "all",
  "itsa-mtd-over-50k-2026-04": ["sole-trader", "taxi-private-hire-driver", "landlord", "sole-trader-employees"],
  "itsa-mtd-over-30k-2027-04": ["sole-trader", "taxi-private-hire-driver", "landlord", "sole-trader-employees"],
  "itsa-mtd-over-20k-2028-04": ["sole-trader", "taxi-private-hire-driver", "landlord", "sole-trader-employees"],
  "itsa-quarterly-update-deadlines": ["sole-trader", "taxi-private-hire-driver", "landlord", "sole-trader-employees"],
  "itsa-final-declaration-deadline": ["sole-trader", "taxi-private-hire-driver", "landlord", "sole-trader-employees"],
  "itsa-mtd-partnerships-date-unset": ["partnership"],
  "hmrc-ct-online-service-closed-2026-03": COMPANIES,
  "ch-accounts-software-2028-04": COMPANIES,
  "ch-identity-verification-2025-11": COMPANIES,
  "ch-confirmation-statement-12-months": COMPANIES,
  "ch-accounts-9-months": COMPANIES,
  "ch-revised-accounts-28-days": COMPANIES,
  "ct600-12-months": COMPANIES,
  "ct-payment-9-months-1-day": COMPANIES,
};

const LINK = (href, text) => ({ href, text });
const NO_VAT = [LINK("#vat-mtd-all-registered-2022-04", "No VAT dates")];
const VAT = [LINK("#vat-mtd-all-registered-2022-04", "VAT returns")];
const ITSA_DATES = [
  LINK("#itsa-mtd-over-50k-2026-04", "Dates by income"),
  LINK("#itsa-quarterly-update-deadlines", "Quarterly updates"),
  LINK("#itsa-final-declaration-deadline", "Final declaration"),
];
const NONE = [{ text: "Not applicable" }];
const SELF_EMPLOYED_ROW = [NO_VAT, VAT, ITSA_DATES, NONE, NONE];
const COMPANY_ROW = [
  NO_VAT,
  VAT,
  [{ text: "Not in this rule" }],
  [
    LINK("#ch-confirmation-statement-12-months", "Confirmation statement"),
    LINK("#ch-identity-verification-2025-11", "Identity verification"),
  ],
  [
    LINK("#ch-accounts-9-months", "Annual accounts"),
    LINK("#ct600-12-months", "Company Tax Return"),
    LINK("#ct-payment-9-months-1-day", "Corporation Tax payment"),
  ],
];
export const BUSINESS_COLUMNS = [
  "Not VAT registered",
  "VAT registered",
  "Income Tax (MTD)",
  "Companies House filings",
  "Companies House accounts",
];
export const BUSINESS_CELLS = {
  "sole-trader": SELF_EMPLOYED_ROW,
  "taxi-private-hire-driver": SELF_EMPLOYED_ROW,
  "partnership": [NO_VAT, VAT, [LINK("#itsa-mtd-partnerships-date-unset", "No date yet")], NONE, NONE],
  "landlord": SELF_EMPLOYED_ROW,
  "sole-trader-employees": SELF_EMPLOYED_ROW,
  "owner-managed-company": COMPANY_ROW,
  "property-company": COMPANY_ROW,
  "small-company": COMPANY_ROW,
};

export const UNDATED_FACTS = [
  {
    id: "itsa-mtd-partnerships-date-unset",
    title: "Income Tax: partnerships",
    text: "Partnerships will use Making Tax Digital for Income Tax. HMRC has not yet set the date.",
  },
];

export function allFactIds() {
  return [...DATED_FACTS, QUARTERLY_FACT, FINAL_DECLARATION_FACT, ...COMPANY_YEARLY_FACTS, ...UNDATED_FACTS].map((f) => f.id);
}

function relevantHtml(factId) {
  const rule = RELEVANT_FOR[factId];
  if (!rule) return "";
  const names =
    rule === "all"
      ? "every business type in the table, once it is VAT registered"
      : BUSINESS_TYPES.filter((t) => rule.includes(t.id))
          .map((t) => t.label)
          .join(", ");
  return `<p class="relevant-for"><strong>Relevant for:</strong> ${escapeHtml(names)}.</p>`;
}

function businessTypesHtml() {
  const link = (i) => (i.href ? `<a href="${i.href}">${escapeHtml(i.text)}</a>` : escapeHtml(i.text));
  const cell = (items) =>
    items.length > 1 ? `<ul class="cell-links">${items.map((i) => `<li>${link(i)}</li>`).join("")}</ul>` : link(items[0]);
  const groups = [...new Set(BUSINESS_TYPES.map((t) => t.group))];
  const body = groups
    .map(
      (g) =>
        `<tbody><tr><th scope="rowgroup" colspan="${BUSINESS_COLUMNS.length + 1}">${g}</th></tr>` +
        BUSINESS_TYPES.filter((t) => t.group === g)
          .map(
            (t) =>
              `<tr><th scope="row">${escapeHtml(t.label)}</th>${BUSINESS_CELLS[t.id].map((c, i) => `<td data-label="${BUSINESS_COLUMNS[i]}">${cell(c)}</td>`).join("")}</tr>`,
          )
          .join("") +
        `</tbody>`,
    )
    .join("");
  return (
    `<div class="form-container" id="business-types"><h2>Which dates apply to your business</h2>` +
    `<p>Find your business type, then follow the link in each column to its dates. Making Tax Digital for Income Tax covers sole traders and landlords registered for Self Assessment, so a limited company is outside it. Partnerships have no date yet. A taxi or private hire driver, and a sole trader with employees, follow the sole trader rules.</p>` +
    `<div class="table-scroll" role="region" tabindex="0" aria-labelledby="business-types-caption"><table class="deadline-table stacked-table table-words"><caption id="business-types-caption" class="calendar-date">Business type against what applies</caption>` +
    `<thead><tr><th scope="col">Business type</th>${BUSINESS_COLUMNS.map((c) => `<th scope="col">${c}</th>`).join("")}</tr></thead>${body}</table></div></div>`
  );
}

function cellHtml([status, note]) {
  return escapeHtml(status) + (note ? ` <span class="calendar-date">${escapeHtml(note)}</span>` : "");
}

const PUBLISH_JSON = join(ROOT, "web/public/videos/publish.json");

/** The YouTube id of a published video, by its entry id in publish.json. */
export function publishedVideoId(entryId, publish = JSON.parse(readFileSync(PUBLISH_JSON, "utf-8"))) {
  const entry = publish.videos.find((video) => video.id === entryId);
  if (!entry?.publish || !entry.videoId) throw new Error(`publish.json has no published video ${entryId}`);
  return entry.videoId;
}

export function availabilityClass(status) {
  return `avail-${status.replace(" ", "-")}`;
}

function availabilityHtml() {
  const rows = AVAILABILITY.map((row) => {
    const links = [
      row.web ? `<a href="${row.web}" data-activity="${row.activity}">Web form</a>` : "",
      `<a href="guide.html">Guide</a>`,
      row.videoEntry ? `<a href="https://www.youtube.com/watch?v=${publishedVideoId(row.videoEntry)}" rel="noopener">Video</a>` : "",
    ]
      .filter(Boolean)
      .join(", ");
    const mcp = row.cells[4][0] === "not offered" ? "" : ` <a href="mcp.html">MCP</a>`;
    return (
      `<tr><th scope="row">${escapeHtml(row.filing)}</th>` +
      row.cells.map((c, i) => `<td class="${availabilityClass(c[0])}" data-label="${CHANNELS[i]}">${cellHtml(c)}</td>`).join("") +
      `<td data-label="Docs and video">${links}${mcp ? "," + mcp : ""}</td></tr>`
    );
  }).join("");
  return (
    `<div class="form-container" id="availability"><h2>What you can file, and how</h2>` +
    `<p>Each filing can be made in the ways listed below: on this website, or through an AI assistant. Production means you can use it for real. Sandbox means it runs against a test service and files nothing real. Preview means you can try the screens, and nothing is sent.</p>` +
    `<!-- A change to what a business can file, or in which way to file, or whether a feature is production, sandbox or preview, updates this table in the same change. -->` +
    `<div class="table-scroll" role="region" tabindex="0" aria-labelledby="availability-caption"><table class="deadline-table stacked-table availability-table table-words"><caption id="availability-caption" class="calendar-date">Availability by filing and way to file</caption>` +
    `<thead><tr><th scope="col">Filing</th>${CHANNELS.map((c) => `<th scope="col">${c}</th>`).join("")}<th scope="col">Docs and video</th></tr></thead>` +
    `<tbody>${rows}</tbody></table></div></div>`
  );
}

function sourcesHtml(factId, sources) {
  const supporting = sources.filter((s) => s.facts.includes(factId));
  if (supporting.length === 0) throw new Error(`Fact ${factId} has no source file`);
  return sourcesQuoteHtml(supporting);
}

function entryHtml(fact, sources, heading, extraHtml = "") {
  return (
    `<li class="calendar-entry" id="${fact.id}">` +
    `<h3>${heading}</h3>` +
    `<p>${escapeHtml(fact.text)}</p>` +
    relevantHtml(fact.id) +
    (fact.optional ? `<p><strong>Optional:</strong> ${escapeHtml(fact.optional)}</p>` : "") +
    extraHtml +
    sourcesHtml(fact.id, sources) +
    `</li>`
  );
}

export function renderCalendarHtml(sources) {
  const dated = [...DATED_FACTS]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((f) =>
      entryHtml(
        f,
        sources,
        `<span class="calendar-date">${formatIsoDate(f.date)}</span>${escapeHtml(f.title)}`,
        f.page ? `<p><a href="${f.page}">${f.pageLabel ?? "Read the page for this date"}</a></p>` : "",
      ),
    )
    .join("");
  const deadlineTable =
    `<div class="table-scroll" role="region" tabindex="0" aria-labelledby="update-periods-caption"><table class="deadline-table"><caption id="update-periods-caption" class="calendar-date">Standard update periods and deadlines</caption>` +
    `<thead><tr><th scope="col">Update period</th><th scope="col">Deadline</th></tr></thead><tbody>` +
    QUARTERLY_FACT.rows.map(([period, deadline]) => `<tr><td>${period}</td><td>${deadline}</td></tr>`).join("") +
    `</tbody></table></div>`;
  const yearly =
    entryHtml(
      QUARTERLY_FACT,
      sources,
      escapeHtml(QUARTERLY_FACT.title),
      `${deadlineTable}<p><a href="${QUARTERLY_FACT.page}">${QUARTERLY_FACT.pageLabel}</a></p>`,
    ) +
    entryHtml(FINAL_DECLARATION_FACT, sources, escapeHtml(FINAL_DECLARATION_FACT.title)) +
    COMPANY_YEARLY_FACTS.map((f) =>
      entryHtml(f, sources, escapeHtml(f.title), f.page ? `<p><a href="${f.page}">${f.pageLabel}</a></p>` : ""),
    ).join("");
  const undated = UNDATED_FACTS.map((f) => entryHtml(f, sources, escapeHtml(f.title))).join("");

  return `<!doctype html>
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
<!-- Generated by scripts/build-mtd-calendar.mjs from .claude/skills/tax-sources/sources; edit those, not this file. -->
<html lang="en-GB">
  <head>
    <meta charset="UTF-8" />
    <title>MTD calendar - DIY Accounting Submit</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta
      name="description"
      content="What you can file and how, and when Making Tax Digital applies: VAT, Income Tax by income level, quarterly updates and Companies House dates, with sources."
    />
    <link rel="canonical" href="https://submit.diyaccounting.co.uk/mtd-calendar.html" />${alternateLinksHtml("mtd-calendar.html")}
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="DIY Accounting" />
    <meta property="og:url" content="https://submit.diyaccounting.co.uk/mtd-calendar.html" />
    <meta property="og:title" content="MTD calendar - DIY Accounting Submit" />
    <meta property="og:description" content="What you can file and how, and when Making Tax Digital applies: VAT, Income Tax by income level, quarterly updates and Companies House dates, with sources." />
    <meta property="og:image" content="https://submit.diyaccounting.co.uk/images/social/og-submit.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <script type="application/ld+json">
{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "DIY Accounting Submit", "item": "https://submit.diyaccounting.co.uk/"}, {"@type": "ListItem", "position": 2, "name": "Making Tax Digital calendar", "item": "https://submit.diyaccounting.co.uk/mtd-calendar.html"}]}
    </script>
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <link rel="stylesheet" href="submit.css" />
    <!-- CloudWatch RUM configuration placeholders; replace values during deployment -->
    <meta name="rum:appMonitorId" content="\${RUM_APP_MONITOR_ID}" />
    <meta name="rum:region" content="\${AWS_REGION}" />
    <script src="./lib/analytics.js"></script>
    <script src="./lib/session-beacon.js"></script>
  </head>
  <body>
    <a href="#mainContent" class="skip-link">Skip to main content</a>
    <header>
      <p class="chrome-fallback"><a href="./">DIY Accounting Submit</a></p>
      <h1>MTD calendar</h1>
      <p class="subtitle">When Making Tax Digital applies to you</p>
    </header>

    <main id="mainContent">
      <div id="statusMessagesContainer" role="status" aria-live="polite"></div>

      ${businessTypesHtml()}

      ${availabilityHtml()}

      <div class="form-container">
        <h2>Dates</h2>
        <p>Each entry shows the words from the gov.uk page it comes from and the day we read that page.</p>
        <ol class="calendar">${dated}</ol>
      </div>

      <div class="form-container">
        <h2>Every year</h2>
        <ol class="calendar">${yearly}</ol>
      </div>

      <div class="form-container">
        <h2>No date yet</h2>
        <ol class="calendar">${undated}</ol>
      </div>
      <p class="tools-link">More free tools are on the <a href="tools.html">Tools</a> page.</p>
    </main>

    <footer></footer>

    <script src="widgets/page-chrome.js"></script>
    <script src="lib/env-loader.js"></script>
    <script type="module" src="./submit.js"></script>
    <script src="./developer-mode.js"></script>
    <script src="./lib/request-cache.js"></script>
    <script src="./lib/toml-parser.js"></script>
    <script src="widgets/entitlement-status.js"></script>
    <script src="widgets/auth-status.js"></script>
    <script type="module" src="widgets/view-source-link.js"></script>
    <script src="mtd-calendar.page.js"></script>
  </body>
</html>
`;
}

export async function renderMtdCalendar(sources = loadSources()) {
  const config = (await prettier.resolveConfig(PAGE_PATH)) ?? {};
  return prettier.format(renderCalendarHtml(sources), { ...config, filepath: PAGE_PATH });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(PAGE_PATH, await renderMtdCalendar());
  // The rules data reads this module and the other page builder, so it runs as its own process.
  execFileSync(process.execPath, [join(ROOT, "scripts", "build-rules-data.mjs")], { stdio: "inherit" });
  console.log(`wrote ${PAGE_PATH}`);
}
