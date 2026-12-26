// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/booksImport.companyForms.browser.test.js
// The "Fill from your records" card on the Company Tax Return and the two accounts forms: DIYA-GL books, iXBRL accounts
// documents, sample books, refused files and the links that an assistant makes.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { readBookSource, writeDiyaGlZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";
import { savePackageZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { longDateText } from "./vatBoxesFromRecords.js";
import {
  SMALL_COMPANY_BANK_LINES_CASE_INPUT,
  SMALL_COMPANY_FORMAT_2_CASE_INPUT,
  SMALL_COMPANY_NOTES_CASE_INPUT,
  SMALL_COMPANY_EVERY_LINE_CASE_INPUT,
} from "@app/test-helpers/accountsDocumentCases.js";
import { buildSmallCompanyAccounts } from "@app/services/smallCompanyAccountsIxbrl.js";
import { buildAccountsIxbrl, extractAndValidateAccountsParameters } from "@app/functions/companies-house/companiesHouseAccountsPost.js";
import { screenshotAtBothWidths } from "./revisedAccountsScreenshots.js";
import { pageScrollsSideways } from "./submissionRecordAssets.js";
import { registerCompany, REGISTER_COMPANY_NUMBERS } from "@app/http-simulator/fixtures/register.js";
import { createSession, openBook } from "../../mcp/lib/book-tools.js";
import { prepareCompanyTaxReturn, prepareMicroEntityAccounts, prepareSmallCompanyAccounts } from "../../mcp/lib/handoff-tools.js";
import {
  BOOKS_DIR,
  CT600_URL,
  MICRO_URL,
  PRECISION,
  SMALL_URL,
  openAccountsPage,
  profileName,
  zippedFixtureBook,
  SAMPLE_MARKER,
  SAMPLE,
  serveRealSite,
  openPage,
  zippedSampleBook,
  sampleRefusalFor,
  chooseFile,
  toFragment,
} from "./booksImportPage.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

// A second company of the register, which a file of PRECISION does not match.
const JOINERY = registerCompany(REGISTER_COMPANY_NUMBERS[0]);

// The next year of a fixture book, as roll_forward starts it: its previous year is the fixture's year.
async function zippedRolledBook(directory) {
  const rolled = await DIYA_GL_TOOLS.roll_forward.handler(
    { book: null, lines: null },
    loadDiyaGlData(path.join(process.cwd(), "fixtures/diya-gl", directory)),
  );
  return Buffer.from(await writeDiyaGlZip({ book: rolled.book, lines: rolled.lines }));
}

const ACCOUNTS_CASES = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "scripts/fixtures/companies-house-test-service-cases.json"), "utf8"),
).filter((testCase) => testCase.type === "accounts");

function builtAccountsDocument(caseName, overrides = {}) {
  const { name, type, govTestScenario, expectedOutcome, ...requestBody } = ACCOUNTS_CASES.find((testCase) => testCase.name === caseName);
  const accounts = extractAndValidateAccountsParameters(
    { body: JSON.stringify({ ...requestBody, companyNumber: PRECISION.number, companyName: PRECISION.name, ...overrides }) },
    [],
  );
  return Buffer.from(buildAccountsIxbrl(accounts), "utf8");
}

const SET_FIXTURES = path.join(process.cwd(), "web/browser-tests/fixtures");

function setFiles(directory) {
  return ["accounts-1.xhtml", "accounts-2.xhtml"].map((name) => ({
    name,
    mimeType: "application/xhtml+xml",
    buffer: fs.readFileSync(path.join(SET_FIXTURES, directory, name)),
  }));
}

const AMEND_RECEIPT_NAME = "2026-10-24T10:15:00.000Z-00001A.json";

async function packageZipOfFixtureBook(directory) {
  const source = await readBookSource(await zippedFixtureBook(directory), `${directory}.diya-gl.zip`);
  const { zip, filename } = await savePackageZip(source.book, source.lines, {});
  return { buffer: Buffer.from(zip), filename };
}

// The hub workbook of a Company book's package: a Company book saves as a package zip of several
// workbooks, so one .xlsx of it is the workbook a customer may pick on its own.
async function hubWorkbookOfFixtureBook(directory) {
  const { buffer } = await packageZipOfFixtureBook(directory);
  const zip = await JSZip.loadAsync(buffer);
  const name = Object.keys(zip.files).find((candidate) => candidate.endsWith("/Financialaccounts.xlsx"));
  return { buffer: Buffer.from(await zip.file(name).async("uint8array")), filename: path.basename(name) };
}

async function openAmendPage(page, url, filedDocument, companyNumber) {
  await serveRealSite(page);
  const receipt = {
    kind: "companies-house-accounts",
    statusCode: "ACCEPT",
    submissionNumber: "00001A",
    companyNumber,
    rejections: [],
    filedDocument,
  };
  await page.route("**/api/v1/hmrc/receipt/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(receipt) }),
  );
  await page.route(`**/api/v1/companies-house/company/${companyNumber}`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ companyNumber, companyName: profileName(companyNumber) }),
    }),
  );
  await page.goto(`${url}?amend=${encodeURIComponent(AMEND_RECEIPT_NAME)}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#revisionSection")).toBeVisible({ timeout: 60_000 });
  await page.fill("#revisionNonCompliance", "The original accounts left out a creditor.");
  await page.fill("#revisionAmendments", "The creditor is now shown.");
}

async function expectRevisionKept(page, { originalDate, companyNumber }) {
  await expect(page.locator("#revisionBanner")).toBeVisible();
  await expect(page.locator("#revisionSection")).toBeVisible();
  await expect(page.locator("#revisionOriginalDate")).toHaveValue(originalDate);
  await expect(page.locator("#revisionNonCompliance")).toHaveValue("The original accounts left out a creditor.");
  await expect(page.locator("#revisionAmendments")).toHaveValue("The creditor is now shown.");
  await expect(page.locator("#formCompanyNumber")).toHaveText(companyNumber);
}

const LINKED_BOOK = "precision-code-ltd-full";

// The answer an assistant's prepare tool gives over the Precision Code book, its link aimed at this site.
async function assistantAnswer(prepare) {
  const previous = process.env.DIY_SUBMIT_BASE_URL;
  process.env.DIY_SUBMIT_BASE_URL = "http://localhost:3000";
  try {
    const session = createSession({ client: "claude" });
    await openBook(session, { path: path.join(BOOKS_DIR, LINKED_BOOK) });
    return await prepare(session);
  } finally {
    if (previous === undefined) delete process.env.DIY_SUBMIT_BASE_URL;
    else process.env.DIY_SUBMIT_BASE_URL = previous;
  }
}

// The marker a sample DIYA-GL book's hand-off carries, added to a link's hand-off.
function sampleLink(link) {
  const at = link.indexOf("#books=");
  const handoff = JSON.parse(Buffer.from(link.slice(at + "#books=".length), "base64url").toString("utf8"));
  return link.slice(0, at) + toFragment({ ...handoff, [SAMPLE_MARKER]: SAMPLE });
}

function linkFigures(link) {
  return JSON.parse(Buffer.from(link.slice(link.indexOf("#books=") + "#books=".length), "base64url").toString("utf8")).figures;
}

// Opens a link signed in, with the company lookup answering for companyNumber.
async function arriveWithLink(page, link, companyNumber, { synthetic = false } = {}) {
  await serveRealSite(page, { synthetic });
  // The link's campaign query asks for a cookie choice; this reader has already declined.
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  await page.route(`**/api/v1/companies-house/company/${companyNumber}`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ companyNumber, companyName: profileName(companyNumber) }),
    }),
  );
  await page.goto(link, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#booksImportFile")).toBeAttached();
}

async function lookUpCompany(page, companyNumber) {
  await page.locator("#companyNumber").fill(companyNumber);
  await page.locator("#companyLookupBtn").click();
  await expect(page.locator("#formView")).toBeVisible();
}

test.describe("a sample DIYA-GL book on the company forms", () => {
  test("a sample company book is refused on the micro-entity accounts form outside synthetic mode", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    await chooseFile(page, "marlow.diya-gl.zip", await zippedSampleBook("marlow-joinery", "2027-03-31"));
    await expect(page.locator("#booksImportStatus")).toHaveText(sampleRefusalFor("marlow.diya-gl.zip"));
    await expect(page.locator("#periodEnd")).toHaveValue("");
  });

  for (const [form, url] of [
    ["micro-entity accounts form", MICRO_URL],
    ["Company Tax Return", CT600_URL],
  ]) {
    test(`a sample company book fills the ${form} in synthetic mode`, async ({ page }) => {
      await openAccountsPage(page, url, PRECISION.number, {}, { synthetic: true });
      await chooseFile(page, "marlow.diya-gl.zip", await zippedSampleBook("marlow-joinery", "2027-03-31"));
      await page.locator("#bookCompanyYes").click({ timeout: 60_000 });
      await expect(page.locator("#booksImportStatus")).toContainText(
        "from marlow.diya-gl.zip for the period 1 April 2026 to 31 March 2027.",
        { timeout: 60_000 },
      );
      await expect(page.locator("#periodEnd")).toHaveValue("2027-03-31");
    });
  }

  test("a sample company book is refused on the Company Tax Return outside synthetic mode", async ({ page }) => {
    await openAccountsPage(page, CT600_URL, PRECISION.number);
    await chooseFile(page, "marlow.diya-gl.zip", await zippedSampleBook("marlow-joinery", "2027-03-31"));
    await expect(page.locator("#booksImportStatus")).toHaveText(sampleRefusalFor("marlow.diya-gl.zip"));
    await expect(page.locator("#periodEnd")).toHaveValue("");
  });
});

test.describe("books import on the micro-entity accounts page", () => {
  test("fills the period, both balance sheets, the employees and the director from a dropped zip", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));

    await expect(page.locator("#booksImportStatus")).toContainText(
      "from precision-code.diya-gl.zip for the period 1 April 2025 to 31 March 2026.",
      { timeout: 60_000 },
    );
    await expect(page.locator("#periodStart")).toHaveValue("2025-04-01");
    await expect(page.locator("#periodEnd")).toHaveValue("2026-03-31");
    await expect(page.locator("#currentFixedAssets")).toHaveValue("208990");
    await expect(page.locator("#currentCurrentAssets")).toHaveValue("206175");
    await expect(page.locator("#currentCreditorsWithinOneYear")).toHaveValue("64432");
    await expect(page.locator("#currentCreditorsAfterOneYear")).toHaveValue("46650");
    await expect(page.locator("#currentCalledUpShareCapital")).toHaveValue("100");
    await expect(page.locator("#currentProfitAndLossAccount")).toHaveValue("303983");
    await expect(page.locator("#currentCapitalAndReserves")).toHaveValue("304083");
    await expect(page.locator("#priorFixedAssets")).toHaveValue("182902");
    await expect(page.locator("#priorCapitalAndReserves")).toHaveValue("180802");
    await expect(page.locator("#averageEmployees")).toHaveValue("3");
    await expect(page.locator("#directorName")).toHaveValue("Carol Smith");
    await expect(page.locator("#yearTotals")).toContainText("Matches capital and reserves.");
    await expect(page.locator("#yearTotals")).toContainText("this year, £180,802 last year");
    await expect(page.getByText("Net assets:")).toHaveCount(1);
    await expect(page.locator("#dormant")).not.toBeChecked();
    await expect(page.locator("#directorDateApproved")).toHaveValue("");
  });

  test("a book rolled forward fills the previous period's employee count with last year's, and names the source", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    await chooseFile(page, "precision-code-next.diya-gl.zip", await zippedRolledBook("precision-code-ltd"));
    await expect(page.locator("#booksImportStatus")).toContainText("The book's previous year is last year's, rolled forward.", {
      timeout: 60_000,
    });
    await expect(page.locator("#priorCapitalAndReserves")).toHaveValue("304083");
    await expect(page.locator("#averageEmployeesPriorYear")).toHaveValue("3");
  });

  test("the card ends with what to do next, after what it filled and where last year came from", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    await chooseFile(page, "precision-code-next.diya-gl.zip", await zippedRolledBook("precision-code-ltd"));
    const status = page.locator("#booksImportStatus");
    await expect(status).toContainText("rolled forward.", { timeout: 60_000 });
    expect((await status.innerText()).trim()).toMatch(
      /^Filled .+ for the period 1 April 2026 to 31 March 2027\. The book's previous year is last year's, rolled forward\. Check the figures, add the date approved, the going concern answer and the statements, then preview\.$/,
    );
  });

  test("a book for another company fills nothing", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, JOINERY.number);
    await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));

    await expect(page.locator("#booksImportStatus")).toContainText(
      `precision-code.diya-gl.zip is for company ${PRECISION.number}; this form is for company ${JOINERY.number}. Nothing filled.`,
      { timeout: 60_000 },
    );
    await expect(page.locator("#currentFixedAssets")).toHaveValue("0");
  });

  test("a book with no turnover, no costs and no change in reserves ticks the dormant box", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, "87654321");
    await chooseFile(page, "dormant.diya-gl.zip", await zippedFixtureBook("dormant-ltd"));

    await expect(page.locator("#booksImportStatus")).toContainText("so the dormant box is ticked", { timeout: 60_000 });
    await expect(page.locator("#dormant")).toBeChecked();
    await expect(page.locator("#dormantFields")).toBeVisible();
    await expect(page.locator("#currentCalledUpShareCapital")).toHaveValue("100");
    await expect(page.locator("#currentProfitAndLossAccount")).toHaveValue("0");
    await expect(page.locator("#priorProfitAndLossAccount")).toHaveValue("0");
    await expect(page.locator("#averageEmployees")).toHaveValue("0");
  });
});

test.describe("books import on the small company accounts page", () => {
  test("fills the profit and loss account, the balance sheet, the fixed asset note, the employees and the directors", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, PRECISION.number);
    await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));

    await expect(page.locator("#booksImportStatus")).toContainText(
      "from precision-code.diya-gl.zip for the period 1 April 2025 to 31 March 2026.",
      { timeout: 60_000 },
    );
    await expect(page.locator("#currentTurnover")).toHaveValue("339200");
    await expect(page.locator("#currentOtherOperatingIncome")).toHaveValue("2500");
    await expect(page.locator("#currentCostOfSales")).toHaveValue("18787");
    await expect(page.locator("#currentAdministrativeExpenses")).toHaveValue("153625");
    await expect(page.locator("#currentInterestReceivable")).toHaveValue("275");
    await expect(page.locator("#currentTax")).toHaveValue("31282");
    await expect(page.locator("#currentProfitAndLossTotals")).toContainText("Profit for the year: £138,281.");
    await expect(page.locator("#currentFixedAssets")).toHaveValue("208990");
    await expect(page.locator("#currentCashAtBank")).toHaveValue("192995");
    await expect(page.locator("#currentBankLoansOverdrafts")).toHaveValue("0");
    await expect(page.locator("#currentTaxationSocialSecurity")).toHaveValue("10618");
    await expect(page.locator("#currentAccruals")).toHaveValue("");
    await expect(page.locator("#currentProfitAndLossAccount")).toHaveValue("303983");
    await expect(page.locator("#currentBalanceSheetTotals")).toContainText("Matches share capital plus the profit and loss reserve.");
    await expect(page.locator("#includeFixedAssetNote")).toBeChecked();
    await expect(page.locator("#noteLandBuildingsCostAtStart")).toHaveValue("200000");
    await expect(page.locator("#notePlantMachineryAdditions")).toHaveValue("52500");
    await expect(page.locator("#fixedAssetNoteTotals")).toContainText("Matches fixed assets.");
    await expect(page.locator("#averageEmployees")).toHaveValue("3");
    await expect(page.locator("#directors")).toHaveValue("Carol Smith\nDavid Brown\nEmma Wilson");
    await expect(page.locator("#directorName")).toHaveValue("Carol Smith");
    // The company's profile names no first accounts, so the form shows the prior year for the reader to type.
    await expect(page.locator("#includeComparatives")).toBeChecked();
    await expect(page.locator("#principalActivity")).toHaveValue("");
  });
});

test.describe("books import of the small company prior year", () => {
  const ESTABLISHED = { dateOfCreation: "2019-04-01", accountsLastPeriodStart: "2024-04-01" };
  const SMALL_URL_CY = "http://localhost:3000/cy/companies-house/fileSmallCompanyAccounts.html";

  for (const width of [1280, 390]) {
    test(`an established company's prior year balance sheet fills from the book's opening balances, and the card names the fields to type, at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await openAccountsPage(page, SMALL_URL, PRECISION.number, ESTABLISHED);
      await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));
      const status = page.locator("#booksImportStatus");
      await expect(status).toContainText("The prior year's balance sheet is filled from the book's opening balances.", { timeout: 60_000 });
      await expect(status).toContainText("The book holds no prior-year figure for these, so type them:");
      const toType = (await status.getByRole("listitem").allTextContents()).join("; ");
      expect(toType).toMatch(/^Accruals \(due within one year\); .+, of which bank loans; Debtors, of which prepayments and accrued/);
      expect(toType).toContain("Turnover; Cost of sales;");
      await expect(status).not.toContainText("Of which,");
      await expect(status).toContainText("the going concern answer and the statements, then preview.");
      await expect(page.locator("#includeComparatives")).toBeChecked();
      await expect(page.locator("#priorStocks")).toHaveValue("10000");
      await expect(page.locator("#priorCalledUpShareCapital")).toHaveValue("100");
      await expect(page.locator("#priorTurnover")).toHaveValue("0");
      await status.screenshot({ path: `target/screenshots/first-accounts/books-small-prior-${width}.png` });
    });

    test(`the Welsh card says the prior year balance sheet is filled and names the fields to type, at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openAccountsPage(page, SMALL_URL_CY, PRECISION.number, ESTABLISHED);
      await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));
      const status = page.locator("#booksImportStatus");
      await expect(status).toContainText("Mae mantolen y flwyddyn flaenorol wedi’i llenwi o falansau agoriadol y llyfr.", {
        timeout: 60_000,
      });
      await expect(status).toContainText("Nid oes gan y llyfr ffigur blwyddyn flaenorol ar gyfer y rhain, felly teipiwch nhw:");
      await expect(status).toContainText(", ac o hynny ");
      await expect(status).not.toContainText("O hynny,");
      await expect(page.locator("#priorStocks")).toHaveValue("10000");
      await status.screenshot({ path: `target/screenshots/first-accounts/books-small-prior-cy-${width}.png` });
    });
  }

  test("a figure an earlier fill left in a prior-year field the book gives nothing for is cleared, and the card names it", async ({
    page,
  }) => {
    await openAccountsPage(page, SMALL_URL, "00000007", ESTABLISHED);
    await page.fill("#priorAccruals", "999");
    await page.fill("#priorTurnover", "123456");
    await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));
    const status = page.locator("#booksImportStatus");
    await expect(status).toContainText("The prior year's balance sheet is filled from the book's opening balances.", { timeout: 60_000 });
    await expect(page.locator("#priorAccruals")).toHaveValue("");
    await expect(page.locator("#priorTurnover")).toHaveValue("0");
    await expect(status).toContainText("The prior-year figures these held before are cleared: Turnover; Accruals (due within one year).");
  });

  test("a book rolled forward fills the prior year's profit and loss account and employee count with last year's, and names the source", async ({
    page,
  }) => {
    await openAccountsPage(page, SMALL_URL, PRECISION.number, ESTABLISHED);
    await chooseFile(page, "precision-code-next.diya-gl.zip", await zippedRolledBook("precision-code-ltd"));
    const status = page.locator("#booksImportStatus");
    await expect(status).toContainText("The book's previous year is last year's, rolled forward.", { timeout: 60_000 });
    await expect(page.locator("#priorTurnover")).toHaveValue("339200");
    await expect(page.locator("#priorOtherOperatingIncome")).toHaveValue("2500");
    await expect(page.locator("#priorCostOfSales")).toHaveValue("18787");
    await expect(page.locator("#priorAdministrativeExpenses")).toHaveValue("153625");
    await expect(page.locator("#priorInterestReceivable")).toHaveValue("275");
    await expect(page.locator("#priorTax")).toHaveValue("31282");
    await expect(page.locator("#priorProfitAndLossAccount")).toHaveValue("303983");
    await expect(page.locator("#averageEmployeesPriorYear")).toHaveValue("3");
    await expect(status).not.toContainText("Turnover; Cost of sales;");
  });

  test("a book with no deferred tax charge fills 0 for it in both years", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, PRECISION.number, ESTABLISHED);
    await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));
    await expect(page.locator("#booksImportStatus")).toContainText("The prior year's balance sheet is filled", { timeout: 60_000 });
    await expect(page.locator("#currentDeferredTaxCharge")).toHaveValue("0");
    await expect(page.locator("#priorDeferredTaxCharge")).toHaveValue("0");
  });

  test("a book with no provisions fills 0 for them in both years, beside the deferred tax within them, and asks for none", async ({
    page,
  }) => {
    await openAccountsPage(page, SMALL_URL, PRECISION.number, ESTABLISHED);
    await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));
    const status = page.locator("#booksImportStatus");
    await expect(status).toContainText("The prior year's balance sheet is filled", { timeout: 60_000 });
    for (const year of ["current", "prior"]) {
      await expect(page.locator(`#${year}ProvisionsForLiabilities`)).toHaveValue("0");
      await expect(page.locator(`#${year}DeferredTax`)).toHaveValue("0");
    }
    await expect(status).not.toContainText("Provisions for liabilities");
  });

  test("a company's first accounts fill no prior year, and the card says why", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, PRECISION.number, { dateOfCreation: "2025-04-01" });
    await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));
    const status = page.locator("#booksImportStatus");
    await expect(status).toContainText("These are the company's first accounts, so there is no prior year to fill.", { timeout: 60_000 });
    await expect(page.locator("#includeComparatives")).not.toBeChecked();
    await expect(page.locator("#priorStocks")).toHaveValue("0");
  });
});

test.describe("books import of the going concern answer in an iXBRL accounts document", () => {
  const ANSWERS = [
    ["on the going concern basis", { goingConcernBasis: "going-concern" }, "#goingConcernBasisYes"],
    [
      "with a material uncertainty",
      {
        goingConcernBasis: "material-uncertainty",
        goingConcernStatement: "The main customer's contract ends in June and is not yet renewed.",
      },
      "#goingConcernBasisUncertain",
    ],
    [
      "not on the going concern basis",
      {
        goingConcernBasis: "not-going-concern",
        goingConcernStatement: "The directors intend to wind the company up within the year.",
        goingConcernPreparationBasis: "Assets at what they will realise and liabilities at what will be paid.",
      },
      "#goingConcernBasisNot",
    ],
  ];
  const SMALL_CASE = ACCOUNTS_CASES.find((testCase) => testCase.name === "small-company-accounts-full");
  const FORMS = [
    [
      "micro-entity",
      MICRO_URL,
      (answer) => builtAccountsDocument("micro-entity-accounts", { goingConcernStatement: undefined, ...answer }),
    ],
    [
      "small company",
      SMALL_URL,
      (answer) =>
        builtAccountsDocument("small-company-accounts-full", {
          smallCompany: { ...SMALL_CASE.smallCompany, goingConcernStatement: undefined, ...answer },
        }),
    ],
  ];

  for (const [form, url, documentWith] of FORMS) {
    for (const [name, answer, radio] of ANSWERS) {
      test(`a ${form} document filed ${name} fills the going concern question`, async ({ page }) => {
        await openAccountsPage(page, url, PRECISION.number);
        await chooseFile(page, "accounts.xhtml", documentWith(answer), "application/xhtml+xml");

        await expect(page.locator("#booksImportStatus")).toContainText("from accounts.xhtml", { timeout: 60_000 });
        await expect(page.locator(radio)).toBeChecked();
        await expect(page.locator("#goingConcernStatement")).toHaveValue(answer.goingConcernStatement ?? "");
        await expect(page.locator("#goingConcernPreparationBasis")).toHaveValue(answer.goingConcernPreparationBasis ?? "");
        await expect(page.locator("#booksImportUnplaced li", { hasText: "Going-concern" })).toHaveCount(0);
      });
    }
  }

  test("a document written as another product writes it, the basis a fixed-true fact with its name after the context, fills the question", async ({
    page,
  }) => {
    const answer = ANSWERS[1][1];
    const ours = FORMS[0][2](answer).toString("utf8");
    const theirs = ours
      .replace("<html ", '<html xmlns:ixt4="http://www.xbrl.org/inlineXBRL/transformation/2020-02-12" ')
      .replace(
        /<ix:nonNumeric name="core:FinancialStatementsArePreparedOnGoing-concernBasisTruefalse" contextRef="([^"]+)">true<\/ix:nonNumeric>/,
        '<ix:nonNumeric contextRef="$1" format="ixt4:fixed-true" name="core:FinancialStatementsArePreparedOnGoing-concernBasisTruefalse">Yes</ix:nonNumeric>',
      )
      .replace(
        /<ix:nonNumeric name="(core:DescriptionWhyEntityNotGoing-concernOrUncertaintiesOverGoing-concernStatus)" contextRef="([^"]+)">/,
        '<ix:nonNumeric id="gc1" contextRef="$2" name="$1">',
      );
    expect(theirs).toContain('format="ixt4:fixed-true"');
    expect(theirs).toContain('id="gc1"');
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    await chooseFile(page, "accounts.xhtml", Buffer.from(theirs, "utf8"), "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText("from accounts.xhtml", { timeout: 60_000 });
    await expect(page.locator("#goingConcernBasisUncertain")).toBeChecked();
    await expect(page.locator("#goingConcernStatement")).toHaveValue(answer.goingConcernStatement);
    await expect(page.locator("#booksImportUnplaced li", { hasText: "Going-concern" })).toHaveCount(0);
  });
});

test.describe("books import of an iXBRL accounts document", () => {
  test("a micro-entity document fills the micro-entity form", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    await chooseFile(page, "accounts.xhtml", builtAccountsDocument("micro-entity-accounts"), "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText(
      "from accounts.xhtml (FRS 102 2026 taxonomy) for the period 1 April 2025 to 31 March 2026.",
      { timeout: 60_000 },
    );
    await expect(page.locator("#periodStart")).toHaveValue("2025-04-01");
    await expect(page.locator("#currentFixedAssets")).toHaveValue("800");
    await expect(page.locator("#currentCurrentAssets")).toHaveValue("6000");
    await expect(page.locator("#currentCreditorsWithinOneYear")).toHaveValue("1968");
    await expect(page.locator("#currentProfitAndLossAccount")).toHaveValue("4732");
    await expect(page.locator("#currentCapitalAndReserves")).toHaveValue("4832");
    await expect(page.locator("#priorFixedAssets")).toHaveValue("0");
    await expect(page.locator("#priorCapitalAndReserves")).toHaveValue("134");
    await expect(page.locator("#averageEmployees")).toHaveValue("0");
    await expect(page.locator("#directorName")).toHaveValue("Antony Christopher Cartwright");
    await expect(page.locator("#dormant")).not.toBeChecked();
    await expect(page.locator("#directorDateApproved")).toHaveValue("");
  });

  test("a small company document fills creditors after one year without the provisions, and the provisions", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, SMALL_COMPANY_EVERY_LINE_CASE_INPUT.companyNumber);
    const document = buildSmallCompanyAccounts(SMALL_COMPANY_EVERY_LINE_CASE_INPUT);
    await chooseFile(page, "accounts.xhtml", Buffer.from(document, "utf8"), "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText("from accounts.xhtml", { timeout: 60_000 });
    for (const [year, figures] of Object.entries(SMALL_COMPANY_EVERY_LINE_CASE_INPUT.balanceSheet)) {
      for (const line of [
        "creditorsAfterOneYear",
        "provisionsForLiabilities",
        "amountsOwedToDirectors",
        "amountsOwedToGroupUndertakings",
      ]) {
        await expect(page.locator(`#${year}${line[0].toUpperCase()}${line.slice(1)}`)).toHaveValue(String(figures[line]));
      }
    }
  });

  test("a document that states the provisions in hundreds fills them in pounds", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, SMALL_COMPANY_EVERY_LINE_CASE_INPUT.companyNumber);
    const stated = 'contextRef="e2026" unitRef="GBP" decimals="0" format="ixt2:numdotdecimal">300<';
    const provisions = `<ix:nonFraction name="core:ProvisionsForLiabilitiesBalanceSheetSubtotal" ${stated}`;
    const document = buildSmallCompanyAccounts(SMALL_COMPANY_EVERY_LINE_CASE_INPUT);
    expect(document).toContain(provisions);
    const inHundreds = document.replace(provisions, provisions.replace('decimals="0"', 'decimals="-2" scale="2"').replace(">300<", ">3<"));
    await chooseFile(page, "accounts.xhtml", Buffer.from(inHundreds, "utf8"), "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText("from accounts.xhtml", { timeout: 60_000 });
    await expect(page.locator("#currentProvisionsForLiabilities")).toHaveValue("300");
  });

  test("a micro-entity document fills creditors after one year without the provisions, and the provisions", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    const document = builtAccountsDocument("micro-entity-accounts", {
      balanceSheet: {
        currentYear: {
          fixedAssets: 800,
          currentAssets: 6300,
          creditorsWithinOneYear: 1968,
          creditorsAfterOneYear: 200,
          provisionsForLiabilities: 100,
          calledUpShareCapital: 100,
          profitAndLossAccount: 4732,
          capitalAndReserves: 4832,
        },
        priorYear: {
          fixedAssets: 0,
          currentAssets: 3353,
          creditorsWithinOneYear: 3219,
          creditorsAfterOneYear: 0,
          calledUpShareCapital: 100,
          profitAndLossAccount: 34,
          capitalAndReserves: 134,
        },
      },
    });
    await chooseFile(page, "accounts.xhtml", document, "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText("from accounts.xhtml", { timeout: 60_000 });
    await expect(page.locator("#currentCreditorsAfterOneYear")).toHaveValue("200");
    await expect(page.locator("#currentProvisionsForLiabilities")).toHaveValue("100");
  });

  test("a dormant document ticks the dormant box and fills its trading history and shares", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    await chooseFile(page, "dormant.xhtml", builtAccountsDocument("micro-entity-accounts-dormant"), "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText("so the dormant box is ticked", { timeout: 60_000 });
    await expect(page.locator("#dormant")).toBeChecked();
    await expect(page.locator("#dormantTradingStatus")).toHaveValue("neverTraded");
    await expect(page.locator("#shareClass")).toHaveValue("ordinaryShares");
    await expect(page.locator("#nominalValue")).toHaveValue("1");
    await expect(page.locator("#currentCalledUpShareCapital")).toHaveValue("1");
  });

  for (const [form, url, caseName, advice] of [
    [
      "micro-entity",
      MICRO_URL,
      "micro-entity-accounts",
      "Gwiriwch y ffigurau, ychwanegwch y dyddiad cymeradwyo a’r datganiadau, yna ewch i’r rhagolwg.",
    ],
    [
      "small company",
      SMALL_URL,
      "small-company-accounts-full",
      "Gwiriwch y ffigurau, ychwanegwch y polisïau cyfrifyddu, y dyddiad cymeradwyo a’r datganiadau, yna ewch i’r rhagolwg.",
    ],
  ]) {
    test(`the Welsh ${form} page reports a document's fill in Welsh, with no English sentence`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("siteLanguage", "cy"));
      await openAccountsPage(page, url.replace("/companies-house/", "/cy/companies-house/"), PRECISION.number);
      await chooseFile(page, "accounts.xhtml", builtAccountsDocument(caseName), "application/xhtml+xml");

      const status = page.locator("#booksImportStatus");
      await expect(status).toContainText(
        "o accounts.xhtml (tacsonomeg FRS 102 2026) ar gyfer y cyfnod 1 Ebrill 2025 hyd at 31 Mawrth 2026.",
        { timeout: 60_000 },
      );
      await expect(status).toContainText(/^Llenwyd \d+ maes o accounts\.xhtml/);
      await expect(status).toContainText(advice);
      await expect(status).not.toContainText(/Filled|Check the|Check them|taxonomy\)/);
    });
  }

  test("a small company document fills the profit and loss account, the balance sheets, the note and the directors", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, PRECISION.number);
    await chooseFile(page, "accounts.xhtml", builtAccountsDocument("small-company-accounts-full"), "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText("from accounts.xhtml (FRS 102 2026 taxonomy)", { timeout: 60_000 });
    await expect(page.locator("#copyFull")).toBeChecked();
    await expect(page.locator("#currentTurnover")).toHaveValue("8500");
    await expect(page.locator("#currentCostOfSales")).toHaveValue("0");
    await expect(page.locator("#currentTax")).toHaveValue("1102");
    await expect(page.locator("#currentFixedAssets")).toHaveValue("800");
    await expect(page.locator("#currentOtherCreditors")).toHaveValue("366");
    await expect(page.locator("#includeComparatives")).toBeChecked();
    await expect(page.locator("#priorTurnover")).toHaveValue("7639");
    await expect(page.locator("#priorCreditorsAfterOneYear")).toHaveValue("0");
    await expect(page.locator("#includeFixedAssetNote")).toBeChecked();
    await expect(page.locator("#noteComputerEquipmentAdditions")).toHaveValue("1200");
    await expect(page.locator("#noteComputerEquipmentDepreciationCharge")).toHaveValue("400");
    await expect(page.locator("#averageEmployees")).toHaveValue("0");
    await expect(page.locator("#principalActivity")).toHaveValue("the retail of accounting software");
    await expect(page.locator("#directors")).toHaveValue(
      "Antony Christopher Cartwright\nSamantha Ashley Cartwright\nJane Elizabeth Grundy",
    );
    await expect(page.locator("#directorName")).toHaveValue("Antony Christopher Cartwright");
  });

  test("a Format 2 small company document selects Format 2 and fills every Format 2 line for both years", async ({ page }) => {
    const { profitAndLoss } = SMALL_COMPANY_FORMAT_2_CASE_INPUT;
    const lines = [
      "turnover",
      "changeInStocks",
      "ownWorkCapitalised",
      "otherOperatingIncome",
      "rawMaterialsConsumables",
      "otherExternalCharges",
      "staffCosts",
      "depreciation",
      "otherOperatingExpenses",
      "interestReceivable",
      "interestPayable",
      "tax",
    ];
    await openAccountsPage(page, SMALL_URL, SMALL_COMPANY_FORMAT_2_CASE_INPUT.companyNumber);
    await chooseFile(
      page,
      "format2.xhtml",
      Buffer.from(buildSmallCompanyAccounts(SMALL_COMPANY_FORMAT_2_CASE_INPUT), "utf8"),
      "application/xhtml+xml",
    );

    await expect(page.locator("#booksImportStatus")).toContainText("from format2.xhtml", { timeout: 60_000 });
    await expect(page.locator("#profitAndLossFormat2")).toBeChecked();
    await expect(page.locator("#includeComparatives")).toBeChecked();
    for (const line of lines) {
      const suffix = line[0].toUpperCase() + line.slice(1);
      await expect(page.locator("#current" + suffix), `current ${line}`).toHaveValue(String(profitAndLoss.current[line]));
      await expect(page.locator("#prior" + suffix), `prior ${line}`).toHaveValue(String(profitAndLoss.prior[line]));
    }
  });

  test("a small company document fills the bank, tax and accruals lines for both years", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, SMALL_COMPANY_BANK_LINES_CASE_INPUT.companyNumber);
    await chooseFile(
      page,
      "bank-lines.xhtml",
      Buffer.from(buildSmallCompanyAccounts(SMALL_COMPANY_BANK_LINES_CASE_INPUT), "utf8"),
      "application/xhtml+xml",
    );

    await expect(page.locator("#booksImportStatus")).toContainText("from bank-lines.xhtml", { timeout: 60_000 });
    await expect(page.locator("#includeComparatives")).toBeChecked();
    for (const [line, current, prior] of [
      ["BankLoansOverdrafts", "300", "200"],
      ["TaxationSocialSecurity", "200", "150"],
      ["Accruals", "400", "550"],
      ["BankLoansAfterOneYear", "1200", "700"],
    ]) {
      await expect(page.locator("#current" + line), `current ${line}`).toHaveValue(current);
      await expect(page.locator("#prior" + line), `prior ${line}`).toHaveValue(prior);
    }
  });

  test("a small company document's prepayments and accrued income fill debtors and the prepayments line under them", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, PRECISION.number);
    const document = builtAccountsDocument("small-company-accounts-full")
      .toString("utf8")
      .replace(
        /(<ix:nonFraction name="core:Debtors" contextRef="e2026"[^>]*>800<\/ix:nonFraction>)/,
        '$1<ix:nonFraction name="core:PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal" contextRef="e2026" unitRef="GBP" decimals="0" format="ixt2:numdotdecimal">200</ix:nonFraction>',
      )
      // The 200 moves out of cash, so net current assets and the totals after it stay as filed.
      .replace(/(name="core:CashBankOnHand" contextRef="e2026"[^>]*>)5,200</, "$15,000<")
      .replace(/(name="core:CurrentAssets" contextRef="e2026"[^>]*>)6,000</, "$15,800<");
    expect(document).toContain("PrepaymentsAccruedIncomeNotExpressedWithinCurrentAssetSubtotal");
    await chooseFile(page, "prepayments.xhtml", Buffer.from(document, "utf8"), "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText("from prepayments.xhtml", { timeout: 60_000 });
    await expect(page.locator("#currentDebtors")).toHaveValue("1000");
    await expect(page.locator("#currentPrepayments")).toHaveValue("200");
    await expect(page.locator("#currentCashAtBank")).toHaveValue("5000");
    await expect(page.locator("#priorPrepayments")).toHaveValue("");
  });

  test("a filleted small company document selects the filleted copy and leaves the profit and loss account at 0", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, PRECISION.number);
    await chooseFile(page, "filleted.xhtml", builtAccountsDocument("small-company-accounts-filleted"), "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText("from filleted.xhtml", { timeout: 60_000 });
    await expect(page.locator("#copyFilleted")).toBeChecked();
    await expect(page.locator("#currentTurnover")).toHaveValue("0");
    await expect(page.locator("#currentFixedAssets")).toHaveValue("800");
    await expect(page.locator("#priorFixedAssets")).toHaveValue("0");
  });

  test("a document for another company fills nothing", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, JOINERY.number);
    await chooseFile(page, "accounts.xhtml", builtAccountsDocument("micro-entity-accounts"), "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText(
      `This file is for company ${PRECISION.number}; the company looked up is ${JOINERY.number}. Nothing filled.`,
      { timeout: 60_000 },
    );
    await expect(page.locator("#currentFixedAssets")).toHaveValue("0");
  });

  test("a small company document on the micro-entity page fills nothing", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    await chooseFile(page, "accounts.xhtml", builtAccountsDocument("small-company-accounts-full"), "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText("this page takes a micro-entity's accounts", { timeout: 60_000 });
    await expect(page.locator("#currentFixedAssets")).toHaveValue("0");
  });
});

test.describe("books import of an iXBRL document set", () => {
  test("the two files of a set, chosen together, fill the small company form", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, "03176906");
    await page.locator("#booksImportFile").setInputFiles(setFiles("ixds-two-file"));

    await expect(page.locator("#booksImportStatus")).toContainText("from accounts-1.xhtml, accounts-2.xhtml (FRS 102 2026 taxonomy)", {
      timeout: 60_000,
    });
    await expect(page.locator("#currentTurnover")).toHaveValue("50000");
    await expect(page.locator("#currentCostOfSales")).toHaveValue("20000");
    await expect(page.locator("#currentFixedAssets")).not.toHaveValue(/^0?$/);
  });

  test("a set whose files state one fact with two values is refused with a title, a cause and a next step", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, "03176906");
    await page.locator("#booksImportFile").setInputFiles(setFiles("ixds-two-file-disagree"));

    await expect(page.locator(".status-message-title")).toHaveText("Could not read the accounts files", { timeout: 60_000 });
    await expect(page.locator(".status-message-cause")).toContainText("TurnoverRevenue");
    await expect(page.locator(".status-message-next")).toHaveText("Choose the files again");
    await expect(page.locator("#booksImportStatus")).toContainText("Nothing filled.");
    await expect(page.locator("#currentTurnover")).toHaveValue("0");
  });
});

test.describe("books import of a Company book's package on the accounts forms", () => {
  test("a package zip fills the micro-entity form", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    const { buffer, filename } = await packageZipOfFixtureBook("precision-code-ltd");
    await chooseFile(page, filename, buffer);

    await expect(page.locator("#booksImportStatus")).toContainText("for the period 1 April 2025 to 31 March 2026.", { timeout: 120_000 });
    await expect(page.locator("#currentFixedAssets")).toHaveValue("208990");
    await expect(page.locator("#currentCapitalAndReserves")).toHaveValue("304083");
  });

  test("a package zip fills the small company form", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, PRECISION.number);
    const { buffer, filename } = await packageZipOfFixtureBook("precision-code-ltd");
    await chooseFile(page, filename, buffer);

    await expect(page.locator("#booksImportStatus")).toContainText("for the period 1 April 2025 to 31 March 2026.", { timeout: 120_000 });
    await expect(page.locator("#currentTurnover")).toHaveValue("339200");
    await expect(page.locator("#currentOtherOperatingIncome")).toHaveValue("2500");
    await expect(page.locator("#currentFixedAssets")).toHaveValue("208990");
  });

  for (const [form, url] of [
    ["micro-entity", MICRO_URL],
    ["small company", SMALL_URL],
  ]) {
    test(`one workbook of a Company book's package asks for the package zip on the ${form} form and fills nothing`, async ({ page }) => {
      await openAccountsPage(page, url, PRECISION.number);
      const { buffer, filename } = await hubWorkbookOfFixtureBook("precision-code-ltd");
      await chooseFile(page, filename, buffer, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

      await expect(page.locator("#booksImportStatus")).toContainText("Put all the workbooks of the package in one .zip file", {
        timeout: 120_000,
      });
      await expect(page.locator("#currentFixedAssets")).toHaveValue("0");
    });
  }
});

test.describe("books import on an accounts form that revises filed accounts", () => {
  const microFiled = () => builtAccountsDocument("micro-entity-accounts", { companyNumber: PRECISION.number }).toString("utf8");
  const smallFiled = () => builtAccountsDocument("small-company-accounts-full", { companyNumber: PRECISION.number }).toString("utf8");

  for (const [form, url, filed] of [
    ["micro-entity", MICRO_URL, microFiled],
    ["small company", SMALL_URL, smallFiled],
  ]) {
    test(`a corrected book replaces the figures and keeps the revision on the ${form} form`, async ({ page }) => {
      await openAmendPage(page, url, filed(), PRECISION.number);
      const originalDate = await page.locator("#revisionOriginalDate").inputValue();
      await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));

      await expect(page.locator("#booksImportStatus")).toContainText("from precision-code.diya-gl.zip", { timeout: 60_000 });
      await expect(page.locator("#currentFixedAssets")).toHaveValue("208990");
      await expectRevisionKept(page, { originalDate, companyNumber: PRECISION.number });
      await screenshotAtBothWidths(page, `books-amend-book-dropped-${form.replace(" ", "-")}`);
    });

    test(`a corrected package zip replaces the figures and keeps the revision on the ${form} form`, async ({ page }) => {
      await openAmendPage(page, url, filed(), PRECISION.number);
      const originalDate = await page.locator("#revisionOriginalDate").inputValue();
      const { buffer, filename } = await packageZipOfFixtureBook("precision-code-ltd");
      await chooseFile(page, filename, buffer);

      await expect(page.locator("#booksImportStatus")).toContainText("for the period 1 April 2025 to 31 March 2026.", { timeout: 120_000 });
      await expect(page.locator("#currentFixedAssets")).toHaveValue("208990");
      await expectRevisionKept(page, { originalDate, companyNumber: PRECISION.number });
      await screenshotAtBothWidths(page, `books-amend-package-zip-${form.replace(" ", "-")}`);
    });

    test(`one workbook of a Company book's package fills nothing and keeps the revision on the ${form} form`, async ({ page }) => {
      await openAmendPage(page, url, filed(), PRECISION.number);
      const originalDate = await page.locator("#revisionOriginalDate").inputValue();
      const filedFixedAssets = await page.locator("#currentFixedAssets").inputValue();
      const { buffer, filename } = await hubWorkbookOfFixtureBook("precision-code-ltd");
      await chooseFile(page, filename, buffer, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

      await expect(page.locator("#booksImportStatus")).toContainText("Put all the workbooks of the package in one .zip file", {
        timeout: 120_000,
      });
      await expect(page.locator("#currentFixedAssets")).toHaveValue(filedFixedAssets);
      await expectRevisionKept(page, { originalDate, companyNumber: PRECISION.number });
      await screenshotAtBothWidths(page, `books-amend-one-workbook-${form.replace(" ", "-")}`);
    });
  }

  for (const [form, url, caseName] of [
    ["micro-entity", MICRO_URL, "micro-entity-accounts"],
    ["small company", SMALL_URL, "small-company-accounts-full"],
  ]) {
    const earlierYear = { companyNumber: PRECISION.number, periodStart: "2024-04-01", periodEnd: "2025-03-31" };

    test(`keeps the period of the accounts being revised on the ${form} form`, async ({ page }) => {
      await openAmendPage(
        page,
        url,
        builtAccountsDocument(caseName, { companyNumber: PRECISION.number }).toString("utf8"),
        PRECISION.number,
      );
      await expect(page.locator("#periodStart")).toHaveJSProperty("readOnly", true);
      await expect(page.locator("#periodEnd")).toHaveJSProperty("readOnly", true);
    });

    test(`a book for another year fills nothing and keeps the revision on the ${form} form`, async ({ page }) => {
      await openAmendPage(page, url, builtAccountsDocument(caseName, earlierYear).toString("utf8"), PRECISION.number);
      const originalDate = await page.locator("#revisionOriginalDate").inputValue();
      const filedFixedAssets = await page.locator("#currentFixedAssets").inputValue();
      await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));

      await expect(page.locator("#booksImportStatus")).toContainText(
        "precision-code.diya-gl.zip is for the period 1 April 2025 to 31 March 2026; the accounts being revised are for 1 April 2024 to 31 March 2025. Nothing filled.",
        { timeout: 60_000 },
      );
      await expect(page.locator("#currentFixedAssets")).toHaveValue(filedFixedAssets);
      await expect(page.locator("#periodEnd")).toHaveValue("2025-03-31");
      await expectRevisionKept(page, { originalDate, companyNumber: PRECISION.number });
      await screenshotAtBothWidths(page, `books-amend-another-period-${form.replace(" ", "-")}`);
    });

    test(`the Welsh ${form} form says in Welsh that an iXBRL document for another year fills nothing`, async ({ page }) => {
      await openAmendPage(
        page,
        url.replace("/companies-house/", "/cy/companies-house/"),
        builtAccountsDocument(caseName, { companyNumber: PRECISION.number }).toString("utf8"),
        PRECISION.number,
      );
      await chooseFile(page, "earlier.xhtml", builtAccountsDocument(caseName, earlierYear), "application/xhtml+xml");

      await expect(page.locator("#booksImportStatus")).toContainText(
        "Mae earlier.xhtml ar gyfer y cyfnod 1 Ebrill 2024 i 31 Mawrth 2025; mae’r cyfrifon sy’n cael eu diwygio ar gyfer 1 Ebrill 2025 i 31 Mawrth 2026.",
        { timeout: 60_000 },
      );
    });

    test(`an iXBRL document for another year fills nothing on the ${form} form`, async ({ page }) => {
      await openAmendPage(
        page,
        url,
        builtAccountsDocument(caseName, { companyNumber: PRECISION.number }).toString("utf8"),
        PRECISION.number,
      );
      const filedFixedAssets = await page.locator("#currentFixedAssets").inputValue();
      await chooseFile(page, "earlier.xhtml", builtAccountsDocument(caseName, earlierYear), "application/xhtml+xml");

      await expect(page.locator("#booksImportStatus")).toContainText(
        "earlier.xhtml is for the period 1 April 2024 to 31 March 2025; the accounts being revised are for 1 April 2025 to 31 March 2026. Nothing filled.",
        { timeout: 60_000 },
      );
      await expect(page.locator("#currentFixedAssets")).toHaveValue(filedFixedAssets);
    });
  }

  test("a corrected iXBRL document replaces the figures and keeps the revision on the micro-entity form", async ({ page }) => {
    await openAmendPage(page, MICRO_URL, microFiled(), PRECISION.number);
    const originalDate = await page.locator("#revisionOriginalDate").inputValue();
    await expect(page.locator("#currentProfitAndLossAccount")).toHaveValue("4732");
    const corrected = builtAccountsDocument("micro-entity-accounts-revised", { companyNumber: PRECISION.number, revision: undefined });
    await chooseFile(page, "corrected.xhtml", corrected, "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText("from corrected.xhtml", { timeout: 60_000 });
    await expect(page.locator("#currentProfitAndLossAccount")).toHaveValue("4538");
    await expectRevisionKept(page, { originalDate, companyNumber: PRECISION.number });
    await screenshotAtBothWidths(page, "books-amend-ixbrl-micro-entity");
  });

  test("a corrected iXBRL document replaces the figures and keeps the revision on the small company form", async ({ page }) => {
    await openAmendPage(page, SMALL_URL, smallFiled(), PRECISION.number);
    const originalDate = await page.locator("#revisionOriginalDate").inputValue();
    const corrected = builtAccountsDocument("small-company-accounts-full-revised", {
      companyNumber: PRECISION.number,
      revision: undefined,
    });
    await chooseFile(page, "corrected.xhtml", corrected, "application/xhtml+xml");

    await expect(page.locator("#booksImportStatus")).toContainText("from corrected.xhtml", { timeout: 60_000 });
    await expect(page.locator("#currentProfitAndLossAccount")).toHaveValue("4538");
    await expectRevisionKept(page, { originalDate, companyNumber: PRECISION.number });
    await screenshotAtBothWidths(page, "books-amend-ixbrl-small-company");
  });

  for (const [form, url, filed, correctedCase] of [
    ["micro-entity", MICRO_URL, microFiled, "micro-entity-accounts-revised"],
    ["small company", SMALL_URL, smallFiled, "small-company-accounts-full-revised"],
  ]) {
    test(`the status of a corrected iXBRL document stays within a phone screen on the ${form} form`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 900 });
      await openAmendPage(page, url, filed(), PRECISION.number);
      const corrected = builtAccountsDocument(correctedCase, { companyNumber: PRECISION.number, revision: undefined });
      await chooseFile(page, "corrected.xhtml", corrected, "application/xhtml+xml");
      await expect(page.locator("#booksImportStatus")).toContainText("from corrected.xhtml", { timeout: 60_000 });
      expect(await pageScrollsSideways(page)).toBe(false);
    });
  }

  test("a dropped iXBRL document leaves out the statements the form makes and counts the other facts in a closed list", async ({
    page,
  }) => {
    await openAmendPage(page, SMALL_URL, smallFiled(), PRECISION.number);
    const document = buildSmallCompanyAccounts({ ...SMALL_COMPANY_NOTES_CASE_INPUT, companyNumber: PRECISION.number });
    await chooseFile(page, "notes.xhtml", Buffer.from(document, "utf8"), "application/xhtml+xml");

    const status = page.locator("#booksImportStatus");
    await expect(status).toContainText("from notes.xhtml", { timeout: 60_000 });
    await expect(status).toContainText(/The document also holds \d+ facts this form has no field for\./);
    await expect(status).not.toContainText("Truefalse");
    await expect(status).not.toContainText("StatementComplianceWithApplicableReportingFramework");
    const unplaced = page.locator("#booksImportUnplaced");
    await expect(unplaced).toBeVisible();
    await expect(unplaced).not.toHaveAttribute("open", "");
    await expect(unplaced.locator("li", { hasText: "DividendPolicy" })).toHaveCount(1);
    await expect(unplaced.locator("li", { hasText: "ReportAnAmendedRevisedVersionPreviouslyFiledReportTruefalse" })).toHaveCount(0);
    await screenshotAtBothWidths(page, "books-amend-ixbrl-unplaced-facts");
  });

  test("a dropped iXBRL document whose other facts the form all places shows no list", async ({ page }) => {
    await openAmendPage(page, MICRO_URL, microFiled(), PRECISION.number);
    const corrected = builtAccountsDocument("micro-entity-accounts-revised", { companyNumber: PRECISION.number, revision: undefined });
    await chooseFile(page, "corrected.xhtml", corrected, "application/xhtml+xml");
    await expect(page.locator("#booksImportStatus")).toContainText("from corrected.xhtml", { timeout: 60_000 });
    await expect(page.locator("#booksImportStatus")).not.toContainText("has no field for");
    await expect(page.locator("#booksImportUnplaced")).toBeHidden();
  });

  test("a book for another company fills nothing and keeps the revision", async ({ page }) => {
    await openAmendPage(page, MICRO_URL, microFiled(), PRECISION.number);
    const originalDate = await page.locator("#revisionOriginalDate").inputValue();
    const filedFixedAssets = await page.locator("#currentFixedAssets").inputValue();
    await chooseFile(page, "dormant.diya-gl.zip", await zippedFixtureBook("dormant-ltd"));

    await expect(page.locator("#booksImportStatus")).toContainText(`this form is for company ${PRECISION.number}. Nothing filled.`, {
      timeout: 60_000,
    });
    await expect(page.locator("#currentFixedAssets")).toHaveValue(filedFixedAssets);
    await expectRevisionKept(page, { originalDate, companyNumber: PRECISION.number });
    await screenshotAtBothWidths(page, "books-amend-another-company-micro-entity");
  });

  test("a summary book read from the filed document fills the filed figures", async ({ page }) => {
    const filed = builtAccountsDocument("micro-entity-accounts-dormant", { companyNumber: PRECISION.number }).toString("utf8");
    const summary = await readBookSource(Buffer.from(filed, "utf8"), "accounts.xhtml");
    const summaryZip = await writeDiyaGlZip({ book: summary.book, lines: summary.lines });
    await openAmendPage(page, MICRO_URL, filed, PRECISION.number);
    const filedFigures = await page.evaluate(() =>
      ["currentCurrentAssets", "currentCalledUpShareCapital", "currentProfitAndLossAccount", "currentCapitalAndReserves"].map(
        (id) => document.getElementById(id).value,
      ),
    );
    await page.evaluate(() => {
      for (const id of [
        "currentCurrentAssets",
        "currentCalledUpShareCapital",
        "currentProfitAndLossAccount",
        "currentCapitalAndReserves",
      ]) {
        document.getElementById(id).value = "";
      }
    });
    await chooseFile(page, "summary.diya-gl.zip", Buffer.from(summaryZip));

    await expect(page.locator("#booksImportStatus")).toContainText("from summary.diya-gl.zip", { timeout: 60_000 });
    expect(
      await page.evaluate(() =>
        ["currentCurrentAssets", "currentCalledUpShareCapital", "currentProfitAndLossAccount", "currentCapitalAndReserves"].map(
          (id) => document.getElementById(id).value,
        ),
      ),
    ).toEqual(filedFigures);
  });

  test("a summary book read from a filed small company document fills the filed balance sheet", async ({ page }) => {
    const filed = smallFiled();
    const summary = await readBookSource(Buffer.from(filed, "utf8"), "accounts.xhtml");
    const summaryZip = await writeDiyaGlZip({ book: summary.book, lines: summary.lines });
    await openAmendPage(page, SMALL_URL, filed, PRECISION.number);
    // The summary book holds the creditors within one year other than Corporation Tax as one trade
    // creditor, so the lines that make up that total are compared as the total.
    const balanceSheet = () =>
      page.evaluate(() => {
        const value = (id) => Number(document.getElementById(id).value || 0);
        const within = ["BankLoansOverdrafts", "TradeCreditors", "CorporationTax", "TaxationSocialSecurity", "Accruals", "OtherCreditors"];
        return {
          fixedAssets: value("currentFixedAssets"),
          stocks: value("currentStocks"),
          debtors: value("currentDebtors"),
          cashAtBank: value("currentCashAtBank"),
          corporationTax: value("currentCorporationTax"),
          creditorsWithinOneYear: within.reduce((total, line) => total + value("current" + line), 0),
          creditorsAfterOneYear: value("currentCreditorsAfterOneYear"),
          calledUpShareCapital: value("currentCalledUpShareCapital"),
          profitAndLossAccount: value("currentProfitAndLossAccount"),
        };
      });
    const filedFigures = await balanceSheet();
    expect(filedFigures.creditorsWithinOneYear).toBe(1968);
    await page.evaluate(() => {
      for (const input of document.querySelectorAll("input[id^='current']")) if (input.type !== "checkbox") input.value = "";
    });
    await chooseFile(page, "summary.diya-gl.zip", Buffer.from(summaryZip));

    await expect(page.locator("#booksImportStatus")).toContainText("from summary.diya-gl.zip", { timeout: 60_000 });
    expect(await balanceSheet()).toEqual(filedFigures);
  });

  for (const width of [1280, 390]) {
    test(`shows the Fill from your records card above the revision section (${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openAmendPage(page, MICRO_URL, microFiled(), PRECISION.number);
      await chooseFile(page, "precision-code.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));
      await expect(page.locator("#booksImportStatus")).toContainText("from precision-code.diya-gl.zip", { timeout: 60_000 });
      const directory = path.join(process.cwd(), "target/browser-test-results/revised-accounts");
      fs.mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: path.join(directory, `books-card-amend-mode-${width}.png`), fullPage: true });
    });
  }
});

test.describe("figures an assistant's link sends to a company's form", () => {
  test("the micro-entity link waits for the company lookup, offers the company number, then fills both balance sheets", async ({
    page,
  }) => {
    const answer = await assistantAnswer(prepareMicroEntityAccounts);
    const figures = linkFigures(answer.link);
    await arriveWithLink(page, answer.link, answer.companyNumber);

    await expect(page.locator("#booksImportStatus")).toHaveText(`Look up the company and the figures from ${LINKED_BOOK} fill this form.`);
    await expect(page.locator("#companyNumber")).toHaveValue(answer.companyNumber);
    expect(await page.evaluate(() => location.hash)).toBe("");

    await page.locator("#companyLookupBtn").click();
    await expect(page.locator("#formView")).toBeVisible();

    await expect(page.locator("#booksImportStatus")).toContainText(
      `from ${LINKED_BOOK} for the period ${longDateText(figures.periodStart)} to ${longDateText(figures.periodEnd)}.`,
      { timeout: 60_000 },
    );
    await expect(page.locator("#periodStart")).toHaveValue(figures.periodStart);
    await expect(page.locator("#periodEnd")).toHaveValue(figures.periodEnd);
    await expect(page.locator("#currentFixedAssets")).toHaveValue(String(figures.balanceSheet.currentYear.fixedAssets));
    await expect(page.locator("#currentCalledUpShareCapital")).toHaveValue(String(figures.balanceSheet.currentYear.calledUpShareCapital));
    await expect(page.locator("#priorFixedAssets")).toHaveValue(String(figures.balanceSheet.priorYear.fixedAssets));
    await expect(page.locator("#averageEmployees")).toHaveValue(String(figures.averageNumberOfEmployees));
    await expect(page.locator("#directorName")).toHaveValue(figures.directorName);
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
  });

  test("the small company link fills the profit and loss account, the balance sheet and the directors after the lookup", async ({
    page,
  }) => {
    const answer = await assistantAnswer(prepareSmallCompanyAccounts);
    const figures = linkFigures(answer.link);
    await arriveWithLink(page, answer.link, answer.companyNumber);
    await expect(page.locator("#booksImportStatus")).toHaveText(`Look up the company and the figures from ${LINKED_BOOK} fill this form.`);

    await lookUpCompany(page, answer.companyNumber);

    await expect(page.locator("#booksImportStatus")).toContainText(
      `from ${LINKED_BOOK} for the period ${longDateText(figures.periodStart)} to ${longDateText(figures.periodEnd)}.`,
      { timeout: 60_000 },
    );
    await expect(page.locator("#currentTurnover")).toHaveValue(String(figures.profitAndLoss.currentYear.turnover));
    await expect(page.locator("#currentCashAtBank")).toHaveValue(String(figures.balanceSheet.currentYear.cashAtBank));
    await expect(page.locator("#directors")).toHaveValue(figures.directors.join("\n"));
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
  });

  test("the Company Tax Return link fills the period and the profit and loss account after the lookup", async ({ page }) => {
    const answer = await assistantAnswer(prepareCompanyTaxReturn);
    const figures = linkFigures(answer.link);
    await arriveWithLink(page, answer.link, PRECISION.number);
    await expect(page.locator("#booksImportStatus")).toHaveText(`Look up the company and the figures from ${LINKED_BOOK} fill this form.`);

    await lookUpCompany(page, PRECISION.number);

    await expect(page.locator("#booksImportStatus")).toContainText(
      `from ${LINKED_BOOK} for the period ${longDateText(figures.periodStart)} to ${longDateText(figures.periodEnd)}.`,
      { timeout: 60_000 },
    );
    await expect(page.locator("#periodStart")).toHaveValue(figures.periodStart);
    await expect(page.locator("#periodEnd")).toHaveValue(figures.periodEnd);
    await expect(page.locator("#currentTurnover")).toHaveValue(String(figures.profitAndLoss.current.turnover));
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
  });

  test("a micro-entity link from a sample DIYA-GL book is refused outside synthetic mode and nothing waits for the lookup", async ({
    page,
  }) => {
    const answer = await assistantAnswer(prepareMicroEntityAccounts);
    await arriveWithLink(page, sampleLink(answer.link), answer.companyNumber);

    await expect(page.locator("#booksImportStatus")).toHaveText(
      `The figures from ${LINKED_BOOK} come from a sample DIYA-GL book, so they are not filled: a sample book files only in a ` +
        "test account's synthetic mode. Nothing filled.",
    );
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
  });

  test("a micro-entity link from a sample DIYA-GL book waits for the company lookup in synthetic mode", async ({ page }) => {
    const answer = await assistantAnswer(prepareMicroEntityAccounts);
    await arriveWithLink(page, sampleLink(answer.link), answer.companyNumber, { synthetic: true });

    await expect(page.locator("#booksImportStatus")).toHaveText(`Look up the company and the figures from ${LINKED_BOOK} fill this form.`);
  });

  test("a link for another company fills nothing when a different company is looked up", async ({ page }) => {
    const answer = await assistantAnswer(prepareMicroEntityAccounts);
    await arriveWithLink(page, answer.link, JOINERY.number);

    await lookUpCompany(page, JOINERY.number);

    await expect(page.locator("#booksImportStatus")).toContainText(
      `${LINKED_BOOK} is for company ${answer.companyNumber}; this form is for company ${JOINERY.number}. Nothing filled.`,
      { timeout: 60_000 },
    );
    await expect(page.locator("#currentFixedAssets")).toHaveValue("0");
  });

  test("the Welsh micro-entity page asks for the lookup in Welsh and fills after it", async ({ page }) => {
    const answer = await assistantAnswer(prepareMicroEntityAccounts);
    const figures = linkFigures(answer.link);
    const welshLink = answer.link.replace("/companies-house/", "/cy/companies-house/");
    await arriveWithLink(page, welshLink, answer.companyNumber);

    await expect(page.locator("#booksImportStatus")).toHaveText(
      `Chwiliwch am y cwmni a bydd y ffigurau o ${LINKED_BOOK} yn llenwi’r ffurflen hon.`,
    );

    await lookUpCompany(page, answer.companyNumber);
    await expect(page.locator("#currentFixedAssets")).toHaveValue(String(figures.balanceSheet.currentYear.fixedAssets), {
      timeout: 60_000,
    });
    await expect(page.locator("#periodEnd")).toHaveValue(figures.periodEnd);
  });

  test("a link whose figures name another period than the link fills nothing", async ({ page }) => {
    const answer = await assistantAnswer(prepareMicroEntityAccounts);
    const fragment = JSON.parse(Buffer.from(answer.link.slice(answer.link.indexOf("#books=") + 7), "base64url").toString("utf8"));
    fragment.period.periodEnd = "2030-03-31";
    await arriveWithLink(page, MICRO_URL + toFragment(fragment), answer.companyNumber);

    await expect(page.locator("#booksImportStatus")).toHaveText(
      "The link that opened this form names one period, and its figures are for another. Nothing filled. Make a new link for the period that you want to file.",
    );
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
  });
});
