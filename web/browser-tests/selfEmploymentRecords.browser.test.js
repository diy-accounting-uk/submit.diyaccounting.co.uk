// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/selfEmploymentRecords.browser.test.js
// The self-employment forms take their figures from the person's records alone: a DIYA-GL book fills the read-only
// figures of the quarterly update, its amendment, the annual submission and the year-end adjustments, the page names the
// book and links back to it, and a typed figure is refused.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { deflateRawSync } from "node:zlib";
import { deriveItsaQuarterlyUpdate } from "@diy-accounting-uk/diya-gl";
import { loadDiyaGlData, parseDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { savePackageZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, declineConsent, SITE_ORIGIN } from "./serveRealSite.js";
import { fileFromCheckPage } from "./ukPropertyBooks.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const FIXTURE = path.join(process.cwd(), "mcp/test/fixtures/brickwork-pro-se-vat");
const PERIOD_PAGE = "/hmrc/itsa/selfEmploymentPeriod.html";
const AMEND_PAGE = "/hmrc/itsa/selfEmploymentPeriodAmend.html";
const ANNUAL_PAGE = "/hmrc/itsa/annualSubmission.html";
const ADJUSTMENTS_PAGE = "/hmrc/itsa/adjustments.html";
const FILE_NAME = "brickwork.diya-gl.json";
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/self-employment-records";

// The fixture's book, moved back by whole years, with a change to it and with more lines.
function bookFile({ yearsBack = 0, change = () => {}, more = [], keep = () => true } = {}) {
  const moved = (text) => text.replace(/\b(20\d\d)(-\d\d-\d\d)/g, (_, year, rest) => `${Number(year) - yearsBack}${rest}`);
  const { book, lines } = parseDiyaGlData(
    moved(fs.readFileSync(path.join(FIXTURE, "book.toml"), "utf8")),
    moved(fs.readFileSync(path.join(FIXTURE, "lines.jsonl"), "utf8")),
  );
  change(book);
  return { name: FILE_NAME, mimeType: "application/json", buffer: Buffer.from(writeBookJson(book, [...lines.filter(keep), ...more])) };
}

const journal = (reference, legs) =>
  legs.map(([accountMainID, debitCreditCode, amount], index) => ({
    entryNumber: `${reference}-${index}`,
    sourceJournalID: "journal",
    postingDate: "2026-03-31",
    accountMainID,
    debitCreditCode,
    amount,
    documentType: "journal",
    documentReference: reference,
    detailComment: "Year-end adjustment",
  }));

async function serveAccount(page, { answers = {}, language = "en" } = {}) {
  const sent = [];
  await page.addInitScript((siteLanguage) => {
    localStorage.setItem("siteLanguage", siteLanguage);
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("consent.rum", "declined");
    sessionStorage.setItem("hmrcGrantId", "grant-1");
    sessionStorage.setItem(
      "hmrcTokenScope",
      "read:self-assessment write:self-assessment read:self-assessment-assist write:self-assessment-assist",
    );
  }, language);
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url, request) => {
      if (url.pathname === "/api/v1/bundle") {
        return { bundles: [{ bundleId: "resident-pro", allocated: true, tokensGranted: 100, tokensRemaining: 100 }], tokensRemaining: 100 };
      }
      if (!url.pathname.startsWith("/api/v1/hmrc/")) return undefined;
      const method = request.method();
      if (method !== "GET") sent.push({ method, path: url.pathname, body: request.postDataJSON() });
      return answers[`${method} ${url.pathname}`] ?? {};
    },
  });
  return sent;
}

async function identify(page, taxYear) {
  await page.locator("#nino").fill("AA123456A");
  await page.locator("#businessId").fill("XAIS12345678901");
  await page.locator("#taxYear").selectOption(taxYear);
}

const load = (page, file) => page.locator("#booksImportFile").setInputFiles(file);
const status = (page) => page.locator("#booksImportStatus");

// The figures the library derives for a period, in the shape the update sends them.
async function derived(periodEnd, options = {}) {
  const { book, lines } = loadDiyaGlData(FIXTURE);
  const { periods } = await deriveItsaQuarterlyUpdate(book, lines, options);
  return periods.find((period) => period.periodDates.periodEndDate === periodEnd);
}

async function axeViolations(page) {
  await page.addScriptTag({ path: AXE_CORE_PATH });
  const results = await page.evaluate(
    (tags) => window.axe.run({ include: [["#mainContent"]] }, { runOnly: { type: "tag", values: tags } }),
    WCAG_TAGS,
  );
  return results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(", ")}`);
}

// A key pressed in a read-only figure, or text put in it, leaves the figure as it was.
async function expectTypingRefused(page, id) {
  const figure = page.locator(`#${id}`);
  const before = await figure.inputValue();
  await expect(figure).toHaveJSProperty("readOnly", true);
  await expect(figure).not.toBeEditable();
  await figure.focus();
  await page.keyboard.type("999");
  await page.keyboard.press("Backspace");
  await expect(figure).toHaveValue(before);
}

async function loadAnnual(page, taxYear = "2025-26") {
  await page.goto(SITE_ORIGIN + ANNUAL_PAGE);
  await identify(page, taxYear);
  await page.locator("#loadBtn").click();
  await expect(page.locator("#annualEditForm")).toBeVisible();
}

const SUMMARY = {
  adjustableSummaryCalculation: {
    totalIncome: 112500,
    income: { turnover: 112500 },
    expenses: { costOfGoods: 27300, professionalFees: 900 },
  },
};

async function requestSummary(page) {
  await page.goto(SITE_ORIGIN + ADJUSTMENTS_PAGE);
  await identify(page, "2025-26");
  await page.locator("#accountingPeriodStartDate").fill("2025-04-06");
  await page.locator("#accountingPeriodEndDate").fill("2026-04-05");
  await page.locator("#triggerBtn").click();
  await expect(page.locator("#summaryContainer")).toBeVisible({ timeout: 30_000 });
}
const TRIGGER = {
  "POST /api/v1/hmrc/itsa/bsas/trigger": { calculationId: "717f3a7a-db8e-11e9-8a34-2a2ae2dbcce4" },
  "GET /api/v1/hmrc/itsa/bsas/self-employment": SUMMARY,
};

test.beforeAll(() => fs.mkdirSync(SCREENSHOT_DIR, { recursive: true }));

test.describe("the quarterly update", () => {
  test("sends the figures of the book, names the book, and links back to it before and after filing", async ({ page }) => {
    const sent = await serveAccount(page, { answers: { "POST /api/v1/hmrc/itsa/self-employment/period": { model: "cumulative" } } });
    await page.goto(SITE_ORIGIN + PERIOD_PAGE);
    await identify(page, "2025-26");
    await expect(page.locator("#recordsFigures .vat-hmrc-notice")).toContainText("HMRC does not permit figures copied by hand");
    await expect(page.locator("#turnover")).toBeHidden();
    await page.locator("#periodEndDate").fill("2025-10-05");
    await load(page, bookFile());
    await expect(page.locator("#turnover")).toBeVisible({ timeout: 60_000 });
    const figures = await derived("2025-10-05");
    await expect(page.locator("#turnover")).toHaveValue(
      figures.periodIncome.turnover.toLocaleString("en-GB", { minimumFractionDigits: 2 }),
    );
    await expect(page.locator("#maintenanceCostsDisallowable")).toBeHidden();
    await expectTypingRefused(page, "turnover");
    await expectTypingRefused(page, "costOfGoods");
    const source = page.locator("[data-records-source]");
    await expect(source).toContainText(`From your DIYA-GL book ${FILE_NAME}, 6 April 2025 to 5 October 2025.`);
    await expect(source.getByRole("link", { name: "Open it in your DIYA-GL book" })).toHaveAttribute("href", /accounting\/se\.html/);

    await page.locator("#taxTakenOffTradingIncome").fill("125.50");
    await page.locator("#submitBtn").click();
    await fileFromCheckPage(page);
    const result = page.locator("#selfEmploymentPeriodResults");
    await expect(result.getByRole("link", { name: "Open it in your DIYA-GL book" })).toBeVisible({ timeout: 30_000 });
    expect(sent).toHaveLength(1);
    const nonNil = (group) => Object.fromEntries(Object.entries(group ?? {}).filter(([, value]) => value !== 0));
    expect(sent[0].body).toMatchObject({ taxYear: "2025-26", periodStartDate: "2025-04-06", periodEndDate: "2025-10-05" });
    expect(sent[0].body.periodIncome).toEqual({ turnover: figures.periodIncome.turnover, taxTakenOffTradingIncome: 125.5 });
    expect(nonNil(sent[0].body.periodExpenses)).toEqual(nonNil(figures.periodExpenses));
    expect(nonNil(sent[0].body.periodDisallowableExpenses)).toEqual(nonNil(figures.periodDisallowableExpenses));
  });

  test("is not sent with no records, and says to load them", async ({ page }) => {
    const sent = await serveAccount(page);
    await page.goto(SITE_ORIGIN + PERIOD_PAGE);
    await identify(page, "2025-26");
    await page.locator("#submitBtn").click();
    const summary = page.locator(".error-summary");
    await expect(summary).toContainText("Fill the figures from your records: choose your spreadsheet or your DIYA-GL book");
    await summary.getByRole("link").click();
    await expect(page.locator("#booksImportChoose")).toBeFocused();
    await page.locator("#periodEndDate").fill("2025-07-05");
    await load(page, bookFile());
    await expect(summary).toHaveCount(0, { timeout: 60_000 });
    expect(sent).toEqual([]);
  });

  test("a change of period fills again from the book, and figures for another period are never kept", async ({ page }) => {
    await serveAccount(page);
    await page.goto(SITE_ORIGIN + PERIOD_PAGE);
    await identify(page, "2025-26");
    await page.locator("#periodEndDate").fill("2025-07-05");
    await load(page, bookFile());
    const pounds = (amount) => amount.toLocaleString("en-GB", { minimumFractionDigits: 2 });
    const turnoverAt = async (end) => pounds((await derived(end)).periodIncome.turnover);
    await expect(page.locator("#turnover")).toHaveValue(await turnoverAt("2025-07-05"), { timeout: 60_000 });
    await page.locator("#periodEndDate").fill("2026-01-05");
    await expect(page.locator("#turnover")).toHaveValue(await turnoverAt("2026-01-05"));

    await page.locator("#periodEndDate").fill("2026-01-20");
    await expect(status(page)).toContainText(`No period in ${FILE_NAME} ends on 20 January 2026.`);
    await expect(page.locator("#turnover")).toHaveValue("");
    await expect(page.locator("[data-records-line]")).toContainText(
      "The figures were for 6 April 2025 to 5 January 2026, and the form is now for another period, so they are blank.",
    );
    await page.locator("#periodEndDate").fill("2026-01-05");
    await expect(page.locator("#turnover")).toHaveValue(await turnoverAt("2026-01-05"));
  });

  test("a link's figures for one period empty when the form changes, and come back with the period", async ({ page }) => {
    await serveAccount(page);
    const handoff = {
      kind: "itsa-quarterly",
      sourceFileName: FILE_NAME,
      packageVersion: "1.2.122",
      period: { taxYear: "2025-26", periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" },
      figures: { periodIncome: { turnover: 1234.5 }, periodExpenses: { consolidatedExpenses: 400 } },
    };
    await page.goto(`${SITE_ORIGIN}${PERIOD_PAGE}#books=${Buffer.from(JSON.stringify(handoff)).toString("base64url")}`);
    await expect(page.locator("#turnover")).toHaveValue("1,234.50", { timeout: 60_000 });
    await expect(page.locator("#consolidatedExpenses")).toHaveValue("400.00");
    await expectTypingRefused(page, "consolidatedExpenses");
    await expect(page.locator("#itemisedExpenses")).toBeHidden();
    await expect(page.locator("#handoffArrival")).toBeVisible();
    await page.locator("#periodEndDate").fill("2025-10-05");
    await expect(page.locator("#turnover")).toHaveValue("");
    await expect(page.locator("#handoffArrival")).toHaveCount(0);
    await page.locator("#periodEndDate").fill("2025-07-05");
    await expect(page.locator("#turnover")).toHaveValue("1,234.50");
  });

  test("fills a calendar quarter, a whole year with no dates, and a quarter of a year filed by period", async ({ page }) => {
    const sent = await serveAccount(page);
    await page.goto(SITE_ORIGIN + PERIOD_PAGE);
    await identify(page, "2025-26");
    await page.locator("#periodEndDate").fill("2025-06-30");
    await load(page, bookFile());
    const calendar = await derived("2025-06-30", { quarterlyPeriodType: "calendar" });
    const pounds = (amount) => amount.toLocaleString("en-GB", { minimumFractionDigits: 2 });
    await expect(page.locator("#turnover")).toHaveValue(pounds(calendar.periodIncome.turnover), { timeout: 60_000 });
    await expect(page.locator("#periodStartDate")).toHaveValue(calendar.periodDates.periodStartDate);

    await page.locator("#periodStartDate").fill("");
    await page.locator("#periodEndDate").fill("");
    await expect(status(page)).toContainText(`from ${FILE_NAME} for the whole of 2025-26, because the form has no period end date.`);
    await expect(page.locator("#turnover")).toHaveValue(pounds((await derived("2026-04-05")).periodIncome.turnover));
    await page.locator("#submitBtn").click();
    await fileFromCheckPage(page);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].body.periodEndDate).toBeUndefined();
    expect(sent[0].body.periodStartDate).toBeUndefined();

    await page.goto(SITE_ORIGIN + PERIOD_PAGE);
    await identify(page, "2024-25");
    await load(page, bookFile({ yearsBack: 1 }));
    await expect(status(page)).toContainText("Enter the period end date and the figures fill from", { timeout: 60_000 });
    await page.locator("#periodEndDate").fill("2024-10-05");
    await expect(page.locator("#periodStartDate")).toHaveValue("2024-07-06");
    await page.locator("#submitBtn").click();
    await fileFromCheckPage(page);
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1].body).toMatchObject({ taxYear: "2024-25", periodStartDate: "2024-07-06", periodEndDate: "2024-10-05" });
  });

  test("shows the total HMRC holds beside the records, and puts none of it in the figures", async ({ page }) => {
    await serveAccount(page, {
      answers: {
        "GET /api/v1/hmrc/itsa/self-employment/period": {
          periodIncome: { turnover: 7000, taxTakenOffTradingIncome: 125 },
          periodExpenses: { costOfGoods: 300 },
        },
      },
    });
    await page.goto(SITE_ORIGIN + PERIOD_PAGE);
    await identify(page, "2025-26");
    await page.locator("#loadCurrentTotalBtn").click();
    const total = page.locator("#currentTotal");
    await expect(total.locator('[data-hmrc-field="turnover"]')).toContainText("£7,000.00");
    await expect(total.locator('[data-hmrc-field="costOfGoods"]')).toContainText("£300.00");
    await expect(page.locator("#turnover")).toHaveValue("");
    await expect(page.locator("#taxTakenOffTradingIncome")).toHaveValue("125");
  });
});

test.describe("the amendment", () => {
  test("of a running total sends every figure of the corrected book and the period it covers", async ({ page }) => {
    const sent = await serveAccount(page);
    await page.goto(SITE_ORIGIN + AMEND_PAGE);
    await identify(page, "2025-26");
    await page.locator("#periodEndDate").fill("2025-07-05");
    await load(page, bookFile());
    await expect(page.locator("#turnover")).toBeVisible({ timeout: 60_000 });
    await expectTypingRefused(page, "professionalFees");
    await page.locator("#submitBtn").click();
    await fileFromCheckPage(page);
    await expect.poll(() => sent.length).toBe(1);
    const figures = await derived("2025-07-05");
    expect(sent[0]).toMatchObject({ method: "PUT", body: { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" } });
    expect(sent[0].body.periodId).toBeUndefined();
    expect(sent[0].body.periodIncome.turnover).toBe(figures.periodIncome.turnover);
    expect(sent[0].body.periodExpenses.professionalFees).toBe(figures.periodExpenses.professionalFees);
    await expect(page.locator("#periodAmendResults").getByRole("link", { name: "Open it in your DIYA-GL book" })).toBeVisible();
  });

  test("of a period takes the figures of the period that its ID names", async ({ page }) => {
    const sent = await serveAccount(page);
    await page.goto(SITE_ORIGIN + AMEND_PAGE);
    await identify(page, "2024-25");
    await page.locator("#periodId").fill("2024-07-06_2024-10-05");
    await load(page, bookFile({ yearsBack: 1 }));
    await expect(status(page)).toContainText("for the period ending 5 October 2024", { timeout: 60_000 });
    await page.locator("#submitBtn").click();
    await fileFromCheckPage(page);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].body.periodId).toBe("2024-07-06_2024-10-05");
    expect(sent[0].body.periodEndDate).toBeUndefined();
  });
});

// The fixture's turnover is over £90,000, and that of its sales under £4,000 is not.
const keep = (line) => line.accountMainID !== "sales-product-a" || Number(line.amount) < 4000;

test.describe("one total of the expenses", () => {
  const asksForTotal = (book) => (book.tax.selfEmployment = { ...book.tax.selfEmployment, consolidatedExpenses: true });
  const pounds = (amount) => amount.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const amountIn = async (page, id) => Number((await page.locator(`#${id}`).inputValue()).replace(/,/g, ""));

  async function fill(page, file, answers) {
    const sent = await serveAccount(page, { answers });
    await page.goto(SITE_ORIGIN + PERIOD_PAGE);
    await identify(page, "2025-26");
    await page.locator("#periodEndDate").fill("2025-07-05");
    await load(page, file);
    return sent;
  }

  async function sumOfExpenses(page) {
    const ids = await page.evaluate(() => window.selfEmploymentExpenses.ITEMISED_FIELDS.map(({ id }) => id));
    let sum = 0;
    for (const id of ids) sum += await amountIn(page, id);
    return sum;
  }

  test("is the person's choice under £90,000, says what it leaves out, and goes to HMRC alone", async ({ page }) => {
    const sent = await fill(page, bookFile({ keep }), { "POST /api/v1/hmrc/itsa/self-employment/period": { model: "cumulative" } });
    await expect(page.locator("#expenseBasisItemised")).toBeChecked({ timeout: 60_000 });
    await expect(page.locator("#expenseBasis-hint")).toHaveText("You can send one total when your turnover for the year is under £90,000.");
    await expect(page.locator("#consolidatedExpenses")).toBeHidden();
    const sum = await sumOfExpenses(page);
    const depreciation = await amountIn(page, "depreciation");
    expect(depreciation).toBeGreaterThan(0);

    await page.locator("#expenseBasisTotal").check();
    await expect(page.locator("#expenseBasisTotal")).toBeFocused();
    await expect(page.locator("#consolidatedExpenses")).toHaveValue(pounds(sum - depreciation));
    await expect(page.locator("#costOfGoods")).toBeHidden();
    await expect(page.locator("#expenseBasisLeftOut")).toHaveText(
      `The total leaves out £${pounds(depreciation)}, the part of your expenses that is not allowable.`,
    );
    await expectTypingRefused(page, "consolidatedExpenses");

    await page.locator("#expenseBasisItemised").check();
    expect(await sumOfExpenses(page)).toBeCloseTo(sum, 2);
    await expect(page.locator("#consolidatedExpenses")).toBeHidden();

    await page.locator("#expenseBasisTotal").check();
    await page.locator("#periodEndDate").fill("2025-10-05");
    await expect(status(page)).toContainText("for the period ending 5 October 2025", { timeout: 60_000 });
    await expect(page.locator("#expenseBasisTotal")).toBeChecked();
    const total = await amountIn(page, "consolidatedExpenses");
    expect(total).toBeGreaterThan(sum - depreciation);
    await page.locator("#submitBtn").click();
    await expect(page.locator("#checkPage")).toContainText("All the allowable expenses in your records");
    await fileFromCheckPage(page);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].body.periodExpenses).toEqual({ consolidatedExpenses: total });
    expect(sent[0].body.periodDisallowableExpenses).toEqual({});
  });

  test("fills with no choice when the book asks for it", async ({ page }) => {
    await fill(page, bookFile({ keep, change: asksForTotal }));
    await expect(page.locator("#expenseBasis-hint")).toHaveText("Your DIYA-GL book asks for one total of the expenses.", {
      timeout: 60_000,
    });
    await expect(page.locator("#expenseBasisTotal")).toHaveCount(0);
    await expect(page.locator("#consolidatedExpenses")).toBeVisible();
    await expect(page.locator("#expenseBasisLeftOut")).toContainText("the part of your expenses that is not allowable");
    await expect(page.locator("#itemisedExpenses")).toBeHidden();
    await expect(page.locator("#disallowableExpenses")).toBeHidden();
  });

  test("is not offered from £90,000, and a book that asks for it then fills nothing and gives the reason", async ({ page }) => {
    await fill(page, bookFile());
    const reason = "Your records have turnover of £112,500, and HMRC takes one total of expenses only when turnover is under £90,000.";
    await expect(page.locator("#costOfGoods")).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("#expenseBasisTotal")).toHaveCount(0);
    await expect(page.locator("#recordsFigures")).not.toContainText("£90,000");

    await load(page, bookFile({ change: asksForTotal }));
    await expect(status(page)).toHaveText(
      `${reason} Your DIYA-GL book asks for one total: change it to send each expense by itself, then load it again. Nothing filled.`,
      { timeout: 60_000 },
    );
  });

  test("gives way to each expense with the share of it that the book says is not allowable", async ({ page }) => {
    await fill(page, bookFile({ change: (book) => (book.tax.selfEmployment = { carVanTravelExpenses: 0.2 }) }));
    await expect(page.locator("#carVanTravelExpensesDisallowable")).toBeVisible({ timeout: 60_000 });
    const [cost, share] = [await amountIn(page, "carVanTravelExpenses"), await amountIn(page, "carVanTravelExpensesDisallowable")];
    expect(share).toBeCloseTo(cost * 0.2, 2);
  });
});

test.describe("records that leave something open", () => {
  const entry = (entryNumber, sourceJournalID, accountMainID, amount, more = {}) => ({
    entryNumber,
    sourceJournalID,
    postingDate: "2025-06-12",
    accountMainID,
    amount,
    documentType: "invoice",
    documentReference: `REF-${entryNumber}`,
    detailComment: "HomeStyle Renovations",
    ...more,
  });
  const LIKE_A_REFUND = entry("X-1", "sales", "sales-product-a", 240, { debitCreditCode: "D" });
  const declare = (book) => {
    book.accounts.sales["investment-grants-received"] = { accountMainDescription: "Grants" };
    book.accounts.purchases["7100"] = { accountMainDescription: "Trade show stands" };
  };
  const LEFT_OUT = [
    entry("X-2", "sales", "investment-grants-received", 500, { detailComment: "Sheffield City Council" }),
    entry("X-3", "purchases", "7100", 80, { detailComment: "Northern Trade Shows" }),
    entry("X-4", "sales", "sales-product-a", 300, { postingDate: "2025-03-02" }),
  ];
  const notes = ["#recordsQuestion", "#recordsLeftOut", "#recordsDifferences"];

  async function openForm(page, path = PERIOD_PAGE, options = {}) {
    const sent = await serveAccount(page, options);
    await page.goto(SITE_ORIGIN + (options.language === "cy" ? "/cy" : "") + path);
    await identify(page, "2025-26");
    await page.locator("#periodEndDate").fill("2025-07-05");
    return sent;
  }

  async function answer(page, value) {
    await page.locator(`#recordsQuestion input[value="${value}"]`).check();
    await page.locator("#recordsQuestionContinue").click();
  }

  for (const [name, path, results] of [
    ["the update", PERIOD_PAGE, "#selfEmploymentPeriodResults"],
    ["the amendment", AMEND_PAGE, "#periodAmendResults"],
  ]) {
    test(`${name} asks about an entry on the side of a refund, and the answer goes with the filing`, async ({ page }) => {
      const sent = await openForm(page, path);
      await load(page, bookFile({ more: [LIKE_A_REFUND] }));
      const question = page.locator("#recordsQuestion");
      await expect(question.locator("li")).toHaveText("12 June 2025, HomeStyle Renovations, £240.00", { timeout: 60_000 });
      await expect(question.locator("legend")).toHaveText("Is this entry a refund?");
      await expect(status(page)).toHaveText(`Answer the question about ${FILE_NAME} and the figures fill. Nothing filled yet.`);
      await expect(page.locator("#turnover")).toBeHidden();
      expect(await axeViolations(page)).toEqual([]);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/question-${name.replace(/ /g, "-")}.png`, fullPage: true });

      await page.locator("#submitBtn").click();
      await expect(page.getByText("Answer the question about your records first").first()).toBeVisible();
      await answer(page, "refund");
      await expect(question.locator("[role=alert]")).toContainText("Enter each refund in your records as a credit note");
      expect(sent).toEqual([]);

      await answer(page, "none");
      await expect(page.locator("#turnover")).toBeVisible();
      await expect(question).toBeHidden();
      const words = "You said that the 1 entry on the side of a refund is not a refund.";
      await expect(page.locator("[data-records-source]")).toContainText(words);
      await page.locator("#submitBtn").click();
      await fileFromCheckPage(page);
      await expect.poll(() => sent.length).toBe(1);
      expect(sent[0].body.notRefunds).toBe(1);
      await expect(page.locator(results)).toContainText(words);
    });
  }

  test("lists each line that no figure holds, with the reason, and lists them again when the period comes back", async ({ page }) => {
    const sent = await openForm(page);
    await load(page, bookFile({ change: declare, more: LEFT_OUT }));
    const leftOut = page.locator("#recordsLeftOut");
    await expect(leftOut.locator("h4")).toHaveText("3 lines of your records are not in these figures", { timeout: 60_000 });
    await expect(leftOut.locator("li")).toHaveText([
      "2 March 2025, HomeStyle Renovations, £300.00: its date is outside the year of your records.",
      "12 June 2025, Northern Trade Shows, £80.00: no figure of the update takes its account.",
      "12 June 2025, Sheffield City Council, £500.00: it goes to HMRC once a year, in the annual submission, as “Outstanding business income”.",
    ]);
    await expect(page.locator("#recordsQuestion")).toBeHidden();
    await expect(page.locator("#recordsDifferences")).toBeHidden();
    expect(await axeViolations(page)).toEqual([]);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/left-out.png`, fullPage: true });
    await page.locator("#taxYear").selectOption("2024-25");
    await expect(leftOut).toBeHidden();
    await page.locator("#taxYear").selectOption("2025-26");
    await expect(leftOut.locator("li")).toHaveCount(3);
    await page.locator("#submitBtn").click();
    await fileFromCheckPage(page);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].body).not.toHaveProperty("notRefunds");
  });

  test("gives the reasons in Welsh on the Welsh form", async ({ page }) => {
    await openForm(page, PERIOD_PAGE, { language: "cy" });
    await load(page, bookFile({ change: declare, more: LEFT_OUT }));
    const leftOut = page.locator("#recordsLeftOut");
    await expect(leftOut.locator("li")).toHaveCount(3, { timeout: 60_000 });
    await expect(leftOut).toContainText("mae ei dyddiad y tu allan i flwyddyn eich cofnodion.");
    await expect(leftOut).not.toContainText("figure");
  });

  const LOAN = entry("X-5", "purchases", "interest-payable", 120, { detailComment: "High Street Bank" });
  const declareLoan = (book) => {
    book.accounts.purchases["interest-payable"] = { accountMainDescription: "Loan interest" };
  };

  test("names the figures that are not the spreadsheet's, for a spreadsheet alone", async ({ page }) => {
    await openForm(page);
    await load(page, bookFile({ change: declareLoan, more: [LOAN] }));
    await expect(page.locator("#turnover")).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("#recordsDifferences")).toBeHidden();

    const { book, lines } = loadDiyaGlData(FIXTURE);
    declareLoan(book);
    const { zip } = await savePackageZip(book, [...lines, LOAN], {});
    await load(page, { name: "Self Employed.zip", mimeType: "application/zip", buffer: Buffer.from(zip) });
    const differences = page.locator("#recordsDifferences");
    await expect(differences.locator("h4")).toHaveText("2 figures are not your spreadsheet's", { timeout: 60_000 });
    await expect(differences.locator("li").first()).toHaveText(
      "Interest on bank and other loans: £100.00 here, £0.00 in your spreadsheet: it counts loan interest with professional fees.",
    );
    await page.screenshot({ path: `${SCREENSHOT_DIR}/differences.png`, fullPage: true });
  });

  test("asks first, then offers the choice of one total, whose own differences show with it", async ({ page }) => {
    await openForm(page);
    const { book, lines } = loadDiyaGlData(FIXTURE);
    declareLoan(book);
    const { zip } = await savePackageZip(book, [...lines.filter(keep), LOAN], {});
    await load(page, { name: "Self Employed.zip", mimeType: "application/zip", buffer: Buffer.from(zip) });
    const differences = page.locator("#recordsDifferences");
    await expect(differences).toContainText("Interest on bank and other loans", { timeout: 60_000 });
    await page.locator("#expenseBasisTotal").check();
    // The interest is in the total under either name, so the total is the spreadsheet's.
    await expect(differences).toBeHidden();
    await page.locator("#expenseBasisItemised").check();
    await expect(differences).toContainText("Interest on bank and other loans");

    await load(page, bookFile({ keep, more: [LIKE_A_REFUND] }));
    await expect(page.locator("#recordsQuestion li")).toHaveCount(1, { timeout: 60_000 });
    await expect(page.locator("#expenseBasisTotal")).toHaveCount(0);
    await answer(page, "none");
    await expect(page.locator("#expenseBasisItemised")).toBeChecked();
    await page.locator("#expenseBasisTotal").check();
    await expect(page.locator("[data-records-source]")).toContainText("is not a refund");
  });

  test("shows nothing of this for a plain update", async ({ page }) => {
    await openForm(page);
    await load(page, bookFile());
    await expect(page.locator("#turnover")).toBeVisible({ timeout: 60_000 });
    for (const note of notes) await expect(page.locator(note)).toBeHidden();
  });

  test("asks about the DIYA-GL book that a link carries, also after a reload", async ({ page }) => {
    const { book, lines } = loadDiyaGlData(FIXTURE);
    const all = [...lines, LIKE_A_REFUND];
    const period = (await deriveItsaQuarterlyUpdate(book, all, {})).periods[0];
    const handoff = {
      kind: "itsa-quarterly",
      sourceFileName: "BrickWork Pro",
      packageVersion: "1.2.123",
      product: "se",
      bookDeflated: deflateRawSync(writeBookJson(book, all)).toString("base64url"),
      period: { taxYear: "2025-26", ...period.periodDates },
      figures: { periodIncome: period.periodIncome, periodExpenses: period.periodExpenses },
    };
    await serveAccount(page);
    await page.goto(`${SITE_ORIGIN}${PERIOD_PAGE}#books=${Buffer.from(JSON.stringify(handoff)).toString("base64url")}`);
    await expect(page.locator("#recordsQuestion li")).toHaveCount(1, { timeout: 60_000 });
    await page.reload();
    await expect(page.locator("#recordsQuestion li")).toHaveCount(1, { timeout: 60_000 });
    await expect(page.locator("#turnover")).toBeHidden();
    await answer(page, "none");
    await expect(page.locator("#turnover")).toBeVisible();
    await expect(page.locator("[data-records-source]")).toContainText("is not a refund");
  });
});

test.describe("the annual submission", () => {
  const HELD = {
    adjustments: { accountingAdjustment: 77, basisAdjustment: 250 },
    allowances: { annualInvestmentAllowance: 5, businessPremisesRenovationAllowance: 40, allowanceOnSales: 9 },
  };

  test("takes the business figures from the book in place of HMRC's, and keeps the typed claims", async ({ page }) => {
    const sent = await serveAccount(page, { answers: { "GET /api/v1/hmrc/itsa/self-employment/annual": HELD } });
    await loadAnnual(page);
    await expect(page.locator("#accountingAdjustment")).toHaveValue("77.00");
    await expect(page.locator("#goodsAndServicesOwnUse").locator("xpath=../..")).toContainText("Fills from your records");
    await expect(page.locator("[data-records-line]")).toContainText("The figures below are the ones HMRC has for the year.");
    const claim = page.locator(".not-from-records").first();
    await expect(claim).toHaveText("A claim. HMRC lets you type it.");
    await expect(claim.getByRole("link")).toHaveAttribute("href", /adjust-your-self-employment-and-property-income$/);

    await load(page, bookFile());
    await expect(status(page)).toContainText(`from ${FILE_NAME} for 2025-26.`, { timeout: 60_000 });
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("12,000.00");
    await expect(page.locator("#accountingAdjustment")).toHaveValue("");
    await expect(page.locator('label[for="accountingAdjustment"]')).toBeHidden();
    await expect(page.locator('label[for="basisAdjustment"]')).toBeVisible();
    await expect(page.locator("[data-records-line]")).toHaveText("Only the figures with an amount show.");
    await expect(page.locator("#basisAdjustment")).toHaveValue("250");
    await expectTypingRefused(page, "annualInvestmentAllowance");
    await page.locator("#businessPremisesRenovationAllowance").fill("45");
    await page.locator("#saveBtn").click();
    await fileFromCheckPage(page);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].body.adjustments).toEqual({ basisAdjustment: 250 });
    expect(sent[0].body.allowances).toEqual({ annualInvestmentAllowance: 12000, businessPremisesRenovationAllowance: 45 });
    await expect(page.locator("#annualSubmissionResults").getByRole("link", { name: "Open it in your DIYA-GL book" })).toBeVisible();
  });
});

test.describe("the year-end adjustments", () => {
  const withJournals = () =>
    bookFile({
      more: [
        ...journal("JNL-1", [
          ["legal-and-professional", "D", 450.5],
          ["current-account", "C", 450.5],
        ]),
        ...journal("JNL-2", [
          ["sales-product-a", "D", 300],
          ["current-account", "C", 300],
        ]),
      ],
    });

  test("show what HMRC has, the change and the sum for each kind of line, and send the change alone", async ({ page }) => {
    const sent = await serveAccount(page, { answers: TRIGGER });
    await requestSummary(page);
    const legs = [
      ["sales-product-a", "C", 1000],
      ["stock-and-materials", "C", 300],
      ["legal-and-professional", "D", 100],
      ["advertising", "D", 60.25],
      ["current-account", "D", 1139.75],
    ];
    await load(page, bookFile({ more: journal("JNL-1", legs) }));
    await expect(page.locator("[data-records-figures]")).toContainText("HMRC gets the change, not the corrected figure.", {
      timeout: 60_000,
    });
    for (const [id, held, change, corrected] of [
      ["adjustTurnover", "£112,500.00", "1,000.00", "£113,500.00"],
      ["adjustCostOfGoods", "£27,300.00", "-300.00", "£27,000.00"],
      ["adjustProfessionalFees", "£900.00", "100.00", "£1,000.00"],
      ["adjustAdvertisingCosts", "£0.00", "60.25", "£60.25"],
    ]) {
      const row = page.locator(`tr:has(#${id})`);
      await expect(row.locator('[data-figure="held"]'), id).toHaveText(held);
      await expect(page.locator(`#${id}`), id).toHaveValue(change);
      await expect(row.locator('[data-figure="corrected"]'), id).toHaveText(corrected);
    }
    await page.locator("#submitAdjustmentBtn").click();
    await fileFromCheckPage(page);
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1].body.income).toEqual({ turnover: 1000 });
    expect(sent[1].body.expenses).toEqual({ costOfGoods: -300, professionalFees: 100, advertisingCosts: 60.25 });
  });

  test("are the journals of the year, with the sign HMRC takes", async ({ page }) => {
    const sent = await serveAccount(page, { answers: TRIGGER });
    await requestSummary(page);
    await expect(page.locator("#adjustProfessionalFees")).toBeHidden();
    await page.locator("#submitAdjustmentBtn").click();
    await expect(page.locator(".error-summary")).toContainText("Load the DIYA-GL book that holds the change, or press “Nothing to adjust”");
    await load(page, withJournals());
    await expect(status(page)).toHaveText(`Filled 2 figures from the journals of 2025-26 in ${FILE_NAME}. Check them, then submit.`, {
      timeout: 60_000,
    });
    await expect(page.locator(".error-summary")).toHaveCount(0);
    await expect(page.locator("#adjustProfessionalFees")).toHaveValue("450.50");
    await expect(page.locator("#adjustTurnover")).toHaveValue("-300.00");
    await expect(page.locator("#adjustCostOfGoods")).toBeHidden();
    await expectTypingRefused(page, "adjustTurnover");

    await page.setViewportSize({ width: 390, height: 844 });
    const row = page.locator("tr", { has: page.locator("#adjustProfessionalFees") });
    const orders = await row
      .locator("td.ledger__sum")
      .evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell, "::before").order));
    expect(orders).toEqual(["-1", "-1"]);
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.locator("#submitAdjustmentBtn").click();
    await fileFromCheckPage(page);
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1].body).toMatchObject({ income: { turnover: -300 }, expenses: { professionalFees: 450.5 }, zeroAdjustments: false });
  });

  test("a book with no journal fills nothing and says what to do, and a book of another year is refused", async ({ page }) => {
    await serveAccount(page, { answers: TRIGGER });
    await requestSummary(page);
    await load(page, withJournals());
    await expect(page.locator("#adjustTurnover")).toHaveValue("-300.00", { timeout: 60_000 });
    await load(page, bookFile());
    await expect(status(page)).toContainText(`${FILE_NAME} has no journal that changes the income or the expenses of 2025-26`);
    await expect(page.locator("#adjustTurnover")).toHaveValue("");
    await load(page, bookFile({ yearsBack: 1 }));
    await expect(status(page)).toHaveText(`${FILE_NAME} is for 2024-25; this form is for 2025-26. Nothing filled.`);
  });
});

for (const language of ["en", "cy"]) {
  for (const width of [1440, 390, 320]) {
    for (const scheme of ["light", "dark"]) {
      test(`the forms pass axe and fit at ${width} px in ${scheme} (${language})`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await serveAccount(page, { language, answers: TRIGGER });
        const prefix = language === "cy" ? "/cy" : "";
        const look = async (name) => {
          await declineConsent(page);
          expect(await axeViolations(page)).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
          await page.screenshot({ path: `${SCREENSHOT_DIR}/${name}-${language}-${width}-${scheme}.png`, fullPage: true });
        };
        await page.goto(SITE_ORIGIN + prefix + PERIOD_PAGE);
        await identify(page, "2025-26");
        await look("period-empty");
        await page.locator("#periodEndDate").fill("2025-07-05");
        await load(page, bookFile());
        await expect(page.locator("#turnover")).toBeVisible({ timeout: 60_000 });
        await expect(page.locator("[data-records-source] a").first()).toBeVisible();
        await look("period-filled");
        await page.goto(SITE_ORIGIN + prefix + ANNUAL_PAGE);
        await identify(page, "2025-26");
        await page.locator("#loadBtn").click();
        await expect(page.locator("#annualEditForm")).toBeVisible();
        await load(page, bookFile());
        await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("12,000.00", { timeout: 60_000 });
        await look("annual-filled");
        await page.goto(SITE_ORIGIN + prefix + ADJUSTMENTS_PAGE);
        await identify(page, "2025-26");
        await page.locator("#accountingPeriodStartDate").fill("2025-04-06");
        await page.locator("#accountingPeriodEndDate").fill("2026-04-05");
        await page.locator("#triggerBtn").click();
        await expect(page.locator("#summaryContainer")).toBeVisible({ timeout: 30_000 });
        const change = journal("JNL-1", [
          ["legal-and-professional", "D", 450.5],
          ["stock-and-materials", "C", 450.5],
        ]);
        await load(page, bookFile({ more: change }));
        await expect(page.locator("#adjustProfessionalFees")).toBeVisible({ timeout: 60_000 });
        await look("adjustments-filled");
      });
    }
  }
}
