// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/hmrcFieldTableAssets.js
// Serves the real field-table script, its stylesheet and money-format.js from disk to a page
// whose other scripts are stubbed out. Register it after the "**/*.js" stub: Playwright tries
// the most recently registered route first.

import fs from "fs";
import path from "path";
import { readSubmitCss } from "./submitCss.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/public");

function serveFile(page, pattern, relativePath, contentType) {
  return page.route(pattern, async (route) => {
    await route.fulfill({ status: 200, contentType, body: fs.readFileSync(path.join(PUBLIC_DIR, relativePath), "utf-8") });
  });
}

export async function serveHmrcFieldTableAssets(page) {
  await serveFile(page, "**/lib/money-format.js", "lib/money-format.js", "application/javascript");
  await serveFile(page, "**/lib/hmrc-field-table.js", "lib/hmrc-field-table.js", "application/javascript");
  await serveFile(page, "**/lib/vat-box-labels.js", "lib/vat-box-labels.js", "application/javascript");
  await serveFile(page, "**/lib/hmrc-field-table.css", "lib/hmrc-field-table.css", "text/css");
  await serveFile(page, "**/lib/long-period.js", "lib/long-period.js", "application/javascript");
  await serveFile(page, "**/lib/receipt-kind.js", "lib/receipt-kind.js", "application/javascript");
  await serveFile(page, "**/lib/company-tax-error-line.js", "lib/company-tax-error-line.js", "application/javascript");
}

// The real filing result record and the Companies House lane banner, for a Companies House filing page whose other scripts are stubbed out.
export async function serveFilingResultRecord(page) {
  for (const name of [
    "filing-result-record",
    "filing-record",
    "submission-record",
    "review-links",
    "ct600-fields",
    "company-accounts-fields",
    "company-tax-differences",
    "micro-profit-and-loss",
    "pounds",
    "balance-sheet-headings",
    "company-size",
    "long-period",
    "companies-house-lane",
  ]) {
    await serveFile(page, `**/lib/${name}.js`, `lib/${name}.js`, "application/javascript");
  }
  await serveFile(page, "**/submission-record.css", "submission-record.css", "text/css");
}

// The real field references and failure panel of the registered office and email change pages,
// with the modules they import.
export async function serveRegisteredChange(page) {
  for (const name of [
    "registered-change",
    "field-detail",
    "filing-failure",
    "bundles-href",
    "ct600-fields",
    "company-accounts-fields",
    "company-tax-differences",
    "micro-profit-and-loss",
    "pounds",
    "ct600-source-cells",
    "accounts-page-lines",
    "balance-sheet-headings",
    "company-size",
    "long-period",
    "first-accounts",
  ]) {
    await serveFile(page, `**/lib/${name}.js`, `lib/${name}.js`, "application/javascript");
  }
}

// The real HMRC write helper (window.fileWithHmrc: its stages and its failure panel) and the
// Income Tax year-end field notes, for an Income Tax page whose other scripts are stubbed out.
// submit.js loads hmrc-service.js, then puts back every window function the page's stubs set
// before it, so only what the stubs left out (fileWithHmrc, narrateStage and their kin) is real.
// Register it after the "**/*.js" stub.
export async function serveHmrcWrite(page) {
  for (const name of [
    "services/hmrc-service",
    "services/hmrc-write",
    "services/api-client",
    "services/auth-service",
    "services/viewer-settings",
    "utils/correlation-utils",
    "utils/dom-utils",
    "utils/crypto-utils",
    "utils/jwt-utils",
    "filing-failure",
    "bundles-href",
    "itsa-year-end-fields",
    "field-detail",
    "ct600-fields",
    "company-accounts-fields",
    "company-tax-differences",
    "micro-profit-and-loss",
    "pounds",
    "ct600-source-cells",
    "accounts-page-lines",
    "balance-sheet-headings",
    "company-size",
    "long-period",
    "first-accounts",
  ]) {
    await serveFile(page, `**/lib/${name}.js`, `lib/${name}.js`, "application/javascript");
  }
  await page.route("**/submit.js", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: `const stubbed = Object.fromEntries(
  Object.entries(window).filter(([, value]) => typeof value === "function" && !value.hmrcWriteStandIn),
);
await import("./lib/services/hmrc-service.js");
Object.assign(window, stubbed);`,
    }),
  );
}

// The real HMRC Assist check, for a page that mounts or reads it.
export function serveHmrcAssistWidget(page) {
  return serveFile(page, "**/widgets/hmrc-assist-messages.js", "widgets/hmrc-assist-messages.js", "application/javascript");
}

// The real money-input.js, for a page whose forms parse pounds amounts.
export function serveMoneyInput(page) {
  return serveFile(page, "**/lib/money-input.js", "lib/money-input.js", "application/javascript");
}

// The site stylesheet, for a screenshot that looks like the deployed page.
export async function serveSiteStyles(page) {
  await serveFile(page, "**/submission-record.css", "submission-record.css", "text/css");
  return page.route("**/submit.css", async (route) => {
    await route.fulfill({ status: 200, contentType: "text/css", body: readSubmitCss() });
  });
}

export function screenshotPath(name) {
  return path.join(process.cwd(), "target/browser-test-results/field-tables", `${name}-1280.png`);
}

// Fails on any sign of an unformatted or raw API figure in the text of a rendered table.
export function expectCleanFigures(expect, text) {
  expect(text).not.toContain("NaN");
  expect(text).not.toContain("undefined");
  expect(text).not.toMatch(/\b[a-z]+[A-Z][A-Za-z]*\b/);
}

// The real error summary and inline message module.
// The real self-employment-expenses.js, for the self-employment period form.
export function serveSelfEmploymentExpenses(page) {
  return serveFile(page, "**/lib/self-employment-expenses.js", "lib/self-employment-expenses.js", "application/javascript");
}

// The scripts that build the UK property figures that fill from records.
export async function serveUkPropertyRecordsFields(page) {
  for (const name of ["lib/self-employment-expenses.js", "lib/uk-property-records.js", "lib/long-date.js", "widgets/books-import.js"]) {
    await serveFile(page, `**/${name}`, name, "application/javascript");
  }
}

// The real UK property period field module, for the quarterly update and amend pages, with the
// records statement it stands on.
export async function serveUkPropertyPeriodFields(page) {
  await serveFile(page, "**/lib/uk-property-records.js", "lib/uk-property-records.js", "application/javascript");
  await serveFile(page, "**/lib/long-date.js", "lib/long-date.js", "application/javascript");
  return serveFile(page, "**/lib/uk-property-period-fields.js", "lib/uk-property-period-fields.js", "application/javascript");
}

// The real country list, foreign property entry fields, entry list and period form, for the foreign property pages.
// The SA106 register and field-detail.js with the modules it imports.
const FOREIGN_PROPERTY_REGISTER_MODULES = [
  "foreign-property-register.js",
  "field-detail.js",
  "ct600-fields.js",
  "company-accounts-fields.js",
  "long-period.js",
  "first-accounts.js",
  "balance-sheet-headings.js",
  "micro-profit-and-loss.js",
  "company-size.js",
  "company-tax-differences.js",
  "pounds.js",
  "ct600-source-cells.js",
  "accounts-page-lines.js",
];

export async function serveForeignPropertyRegister(page) {
  for (const module of FOREIGN_PROPERTY_REGISTER_MODULES) {
    await serveFile(page, `**/lib/${module}`, `lib/${module}`, "application/javascript");
  }
}

export async function serveForeignPropertyScripts(page) {
  await serveForeignPropertyRegister(page);
  await serveFile(page, "**/lib/country-codes.js", "lib/country-codes.js", "application/javascript");
  await serveFile(page, "**/lib/foreign-property-fields.js", "lib/foreign-property-fields.js", "application/javascript");
  await serveFile(page, "**/widgets/foreign-property-entries.js", "widgets/foreign-property-entries.js", "application/javascript");
  await serveFile(page, "**/lib/foreign-property-period-form.js", "lib/foreign-property-period-form.js", "application/javascript");
  await serveFile(page, "**/lib/records-fill-rules.js", "lib/records-fill-rules.js", "application/javascript");
  await serveFile(page, "**/lib/foreign-property-records.js", "lib/foreign-property-records.js", "application/javascript");
}

export function serveFormErrors(page) {
  return serveFile(page, "**/lib/form-errors.js", "lib/form-errors.js", "application/javascript");
}

export function serveCarriedIdentifiers(page) {
  return serveFile(page, "**/lib/carried-identifiers.js", "lib/carried-identifiers.js", "application/javascript");
}

// The real page script of any page under web/public, for a test that serves the page HTML from disk.
export async function servePageScripts(page) {
  await serveFile(page, "**/lib/guard-once.js", "lib/guard-once.js", "application/javascript");
  await serveFile(page, "**/lib/hmrc-display-format.js", "lib/hmrc-display-format.js", "application/javascript");
  await serveFile(page, "**/lib/hmrc-sandbox-status.js", "lib/hmrc-sandbox-status.js", "application/javascript");
  await serveFile(page, "**/lib/pending-request.js", "lib/pending-request.js", "application/javascript");
  await serveFile(page, "**/lib/companies-house-rejections.js", "lib/companies-house-rejections.js", "application/javascript");
  await serveFile(page, "**/lib/companies-house-gateway-poll.js", "lib/companies-house-gateway-poll.js", "application/javascript");
  await serveFile(page, "**/lib/change-company.js", "lib/change-company.js", "application/javascript");
  await serveFile(page, "**/lib/accounts-form-sections.js", "lib/accounts-form-sections.js", "application/javascript");
  await serveFile(page, "**/lib/balance-sheet-check.js", "lib/balance-sheet-check.js", "application/javascript");
  await serveFile(page, "**/lib/accounts-notes-check.js", "lib/accounts-notes-check.js", "application/javascript");
  await serveFile(page, "**/lib/first-accounts.js", "lib/first-accounts.js", "application/javascript");
  await serveFile(page, "**/lib/advance-terms.js", "lib/advance-terms.js", "application/javascript");
  await serveFile(page, "**/lib/standard-wording.js", "lib/standard-wording.js", "application/javascript");
  await serveFile(page, "**/lib/balance-sheet-headings.js", "lib/balance-sheet-headings.js", "application/javascript");
  await serveFile(page, "**/lib/long-period.js", "lib/long-period.js", "application/javascript");
  await serveFile(page, "**/lib/receipt-kind.js", "lib/receipt-kind.js", "application/javascript");
  await serveFile(page, "**/lib/company-tax-error-line.js", "lib/company-tax-error-line.js", "application/javascript");
  await serveFile(page, "**/lib/accounts-revision-register.js", "lib/accounts-revision-register.js", "application/javascript");
  await serveFile(page, "**/lib/accounts-filing-failure.js", "lib/accounts-filing-failure.js", "application/javascript");
  await serveFile(page, "**/lib/accounts-filing-result.js", "lib/accounts-filing-result.js", "application/javascript");
  await serveFile(page, "**/lib/filing-result-panel.js", "lib/filing-result-panel.js", "application/javascript");
  await serveFile(page, "**/lib/filing-failure.js", "lib/filing-failure.js", "application/javascript");
  await serveFile(page, "**/lib/bundles-href.js", "lib/bundles-href.js", "application/javascript");
  await serveFile(page, "**/lib/company-lookup-failure.js", "lib/company-lookup-failure.js", "application/javascript");
  await serveFile(page, "**/lib/companies-house-labels.js", "lib/companies-house-labels.js", "application/javascript");
  await serveFile(page, "**/lib/company-drill-paths.js", "lib/company-drill-paths.js", "application/javascript");
  await serveFile(page, "**/lib/watch-list-button.js", "lib/watch-list-button.js", "application/javascript");
  await serveFile(page, "**/lib/services/watch-list-service.js", "lib/services/watch-list-service.js", "application/javascript");
  await serveFile(page, "**/lib/stacked-table.js", "lib/stacked-table.js", "application/javascript");
  await serveFile(page, "**/lib/services/viewer-settings.js", "lib/services/viewer-settings.js", "application/javascript");
  await serveFile(page, "**/lib/services/catalog-service.js", "lib/services/catalog-service.js", "application/javascript");
  await serveFile(page, "**/lib/services/catalogue-aggregates.js", "lib/services/catalogue-aggregates.js", "application/javascript");
  await serveFile(page, "**/lib/bundle-listing.js", "lib/bundle-listing.js", "application/javascript");
  await serveFile(page, "**/lib/bundle-description.js", "lib/bundle-description.js", "application/javascript");
  await serveFile(page, "**/lib/bundle-change-notes.js", "lib/bundle-change-notes.js", "application/javascript");
  await serveFile(page, "**/lib/ct600-agent.js", "lib/ct600-agent.js", "application/javascript");
  await serveFile(page, "**/lib/stripe-checkout.js", "lib/stripe-checkout.js", "application/javascript");
  await serveFile(page, "**/lib/filing-failure.js", "lib/filing-failure.js", "application/javascript");
  await serveFile(page, "**/lib/bundles-href.js", "lib/bundles-href.js", "application/javascript");
  await serveFormErrors(page);
  return page.route("**/*.page.js", async (route) => {
    const pathname = decodeURIComponent(new URL(route.request().url()).pathname);
    const exactPath = path.join(PUBLIC_DIR, pathname);
    const filePath = fs.existsSync(exactPath) ? exactPath : path.join(PUBLIC_DIR, path.basename(pathname));
    await route.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(filePath, "utf-8") });
  });
}

// The real page script of an ITSA page whose other scripts are stubbed out.
// A page whose hmrc-service.js these tests serve empty still sends its writes: the HMRC write helper
// stands in as a pass-through, and a refused write throws an error carrying the status and reason.
// Each stand-in is marked, so serveHmrcWrite, which serves the real helper, does not put it back.
async function standInForHmrcWriteHelper(page) {
  await page.addInitScript(() => {
    const standIn = (fn) => Object.assign(fn, { hmrcWriteStandIn: true });
    window.fileWithHmrc = window.fileWithHmrc || standIn((words, send) => send());
    window.hmrcWritePollOptions = window.hmrcWritePollOptions || standIn(() => ({}));
    window.hmrcWaitingMessage = window.hmrcWaitingMessage || standIn(() => "Waiting for HMRC's answer...");
    window.hmrcRequestFailure =
      window.hmrcRequestFailure ||
      standIn((message, response, body) => Object.assign(new Error(message), { status: response.status, reason: body?.reason, body }));
  });
}

// The result panel a filing page draws once a filing is accepted, and the dates it writes in words.
export async function serveFilingResultPanel(page) {
  await serveFile(page, "**/lib/filing-result-panel.js", "lib/filing-result-panel.js", "application/javascript");
  await serveFile(page, "**/lib/long-period.js", "lib/long-period.js", "application/javascript");
  await serveFile(page, "**/lib/itsa-filing-result.js", "lib/itsa-filing-result.js", "application/javascript");
}

// The figures from the person's records on a self-employment form, with a card that reads no file. A test that serves the
// real widgets/books-import.js after this gets the real card.
async function serveRecordsStatement(page) {
  for (const name of [
    "records-statement",
    "self-employment-records",
    "self-employment-check",
    "self-employment-expense-basis",
    "itsa-check-page",
    "review-change",
    "field-detail",
    "ct600-fields",
    "company-accounts-fields",
    "company-tax-differences",
    "micro-profit-and-loss",
    "pounds",
    "first-accounts",
    "balance-sheet-headings",
    "company-size",
    "ct600-source-cells",
    "accounts-page-lines",
    "vat-statement",
    "records-questions",
    "vat-return-record",
    "vat-box-labels",
    "book-store",
    "diya-gl-link",
    "diya-gl-site",
    "diya-gl-book-name",
    "long-date",
  ]) {
    await serveFile(page, `**/lib/${name}.js`, `lib/${name}.js`, "application/javascript");
  }
  await page.route("**/widgets/books-import.js", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      // An element with the id booksImport is window.booksImport until a script sets it.
      body: `if (typeof window.booksImport?.mount !== "function") {
        window.booksImport = { mount: () => {}, applyPendingHandoff: () => {} };
      }`,
    }),
  );
}

// Puts figures in the read-only fields of a self-employment form, as a fill from the person's records does.
export async function putRecordsFigures(page, figures) {
  await page.evaluate((values) => {
    for (const [id, value] of Object.entries(values)) {
      const field = document.getElementById(id);
      if (!field.readOnly) throw new Error(`${id} does not fill from records`);
      field.value = value;
    }
  }, figures);
}

export async function serveItsaPageScripts(page) {
  await page.route("**/lib/hmrc-scope-check.js", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: `window.hmrcScopeCheck = window.hmrcScopeCheck || {
        isTokenSufficient: () => Promise.resolve(!!sessionStorage.getItem("hmrcGrantId")),
        getOAuthScopeString: () => Promise.resolve("read:self-assessment"),
        clearHmrcToken: () => {},
      };
      window.hmrcScopeCheck.storedGrantId = window.hmrcScopeCheck.storedGrantId || (() => sessionStorage.getItem("hmrcGrantId"));
      window.hmrcScopeCheck.grantHeaders = window.hmrcScopeCheck.grantHeaders || (() => ({ "x-mcp-hmrc-grant": sessionStorage.getItem("hmrcGrantId") }));`,
    });
  });
  // The HMRC account the test stored stands for the one the bundle read decides.
  await page.route("**/developer-mode.js", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: `window.readHmrcAccount = () => Promise.resolve(sessionStorage.getItem("hmrcAccount"));`,
    });
  });
  await serveFile(page, "**/lib/hmrc-sandbox-status.js", "lib/hmrc-sandbox-status.js", "application/javascript");
  await serveFile(page, "**/lib/hmrc-display-format.js", "lib/hmrc-display-format.js", "application/javascript");
  await serveFile(page, "**/lib/guard-once.js", "lib/guard-once.js", "application/javascript");
  await serveFile(page, "**/lib/calls-in-flight.js", "lib/calls-in-flight.js", "application/javascript");
  await serveFile(page, "**/lib/pending-request.js", "lib/pending-request.js", "application/javascript");
  await serveFile(page, "**/lib/itsa-add-on-rejections.js", "lib/itsa-add-on-rejections.js", "application/javascript");
  await serveFile(page, "**/lib/submission-record.js", "lib/submission-record.js", "application/javascript");
  await serveFile(page, "**/lib/review-links.js", "lib/review-links.js", "application/javascript");
  await serveFile(page, "**/lib/itsa-calculation-record.js", "lib/itsa-calculation-record.js", "application/javascript");
  await serveFile(page, "**/lib/foreign-property-names.js", "lib/foreign-property-names.js", "application/javascript");
  await serveFile(page, "**/lib/itsa-submission-record.js", "lib/itsa-submission-record.js", "application/javascript");
  await serveFilingResultPanel(page);
  await serveRecordsStatement(page);
  await serveSelfEmploymentExpenses(page);
  await serveUkPropertyPeriodFields(page);
  await serveItsaSubmissionModel(page);
  await serveForeignPropertyScripts(page);
  await serveFile(
    page,
    "**/lib/structured-building-allowance-rows.js",
    "lib/structured-building-allowance-rows.js",
    "application/javascript",
  );
  await serveFile(page, "**/submission-record.css", "submission-record.css", "text/css");
  await standInForHmrcWriteHelper(page);
  return page.route("**/hmrc/itsa/*.page.js", async (route) => {
    const fileName = path.basename(new URL(route.request().url()).pathname);
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: fs.readFileSync(path.join(PUBLIC_DIR, "hmrc/itsa", fileName), "utf-8"),
    });
  });
}

// The real dated/cumulative model helper, for an ITSA period page.
export function serveItsaSubmissionModel(page) {
  return serveFile(page, "**/lib/itsaSubmissionModel.js", "lib/itsaSubmissionModel.js", "application/javascript");
}
