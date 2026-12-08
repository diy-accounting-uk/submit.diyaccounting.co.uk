// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountsPriorYearFill.browser.test.js
//
// The micro-entity and small company accounts forms over the real pages, scripts and catalogue,
// filling the prior year from the company's last filed accounts once the company is looked up. The
// API answers come from fixtures. Each state is shot at desktop and phone width into
// target/screenshots/accounts-prior-year/.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { addDays, registerCompany, registerDates, REGISTER_COMPANY_NUMBERS } from "@app/http-simulator/fixtures/register.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SCREENSHOT_DIR = path.join(process.cwd(), "target/screenshots/accounts-prior-year");
const BASE = "http://localhost:3000";

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const DATES = registerDates();

const longDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

// accountsNextPeriodStart is the day after the last accounts' made-up date, as the register states it,
// unless a test gives the company a gap.
function profile(companyNumber, accountsNextPeriodStart) {
  const company = registerCompany(companyNumber);
  return {
    companyNumber,
    companyName: company.name,
    ...(accountsNextPeriodStart ? { accountsNextPeriodStart } : {}),
    companyStatus: company.status,
    companyType: "ltd",
    jurisdiction: company.jurisdiction,
    registeredOffice: {
      addressLine1: `${company.address.premises} ${company.address.street}`,
      cityOrTown: company.address.locality,
      postalCode: company.address.postalCode,
      country: company.address.country,
    },
  };
}

const MICRO_ACCOUNTS = {
  regime: "micro",
  period: { start: DATES.filed.start, end: DATES.filed.end },
  approvalDate: DATES.filed.approvedOn,
  balanceSheet: {
    fixedAssets: 10000,
    currentAssets: 5000,
    creditorsWithinOneYear: 3000,
    creditorsAfterOneYear: 2000,
    netAssets: 10000,
    calledUpShareCapital: 100,
    profitAndLossAccount: 9900,
    capitalAndReserves: 10000,
  },
  profitAndLoss: null,
  filleted: false,
  dormant: false,
  averageEmployees: 2,
};

const SMALL_ACCOUNTS = {
  regime: "small",
  period: { start: DATES.filed.start, end: DATES.filed.end },
  approvalDate: addDays(DATES.filed.approvedOn, 14),
  balanceSheet: {
    fixedAssets: 8000,
    stocks: 600,
    debtors: 3400,
    cashAtBank: 9000,
    currentAssets: 13000,
    tradeCreditors: 1200,
    corporationTax: 1400,
    otherCreditors: 400,
    creditorsWithinOneYear: 3000,
    creditorsAfterOneYear: 3000,
    netAssets: 15000,
    calledUpShareCapital: 100,
    profitAndLossAccount: 14900,
    capitalAndReserves: 15000,
  },
  profitAndLoss: {
    format: 1,
    figures: { turnover: 60000, costOfSales: 24000, administrativeExpenses: 31000, interestReceivable: 0, tax: 1000 },
  },
  filleted: false,
  dormant: false,
  averageEmployees: 4,
};

// Another software's accounts that hold a revaluation reserve the micro-entity form has no line for.
const RESERVES_ACCOUNTS = {
  ...MICRO_ACCOUNTS,
  balanceSheet: { ...MICRO_ACCOUNTS.balanceSheet, profitAndLossAccount: 7900 },
};

// The missed year's company filed the accounts of the year before last and nothing since.
const EARLIER_MICRO_ACCOUNTS = { ...MICRO_ACCOUNTS, period: { start: DATES.earlier.start, end: DATES.earlier.end } };

// The company of the precision-code-ltd fixture book, here with last filed accounts that end the day
// before the book's year starts.
const BOOK_COMPANY = REGISTER_COMPANY_NUMBERS[6];
const BOOK_COMPANY_FILED = { ...SMALL_ACCOUNTS, period: { start: "2024-04-01", end: "2025-03-31" }, approvalDate: "2025-09-01" };
const BOOK_COMPANY_LAST_ACCOUNTS = {
  companyNumber: BOOK_COMPANY,
  outcome: "mapped",
  set: { transactionId: `TX${BOOK_COMPANY}`, madeUpDate: "2025-03-31", filedOn: "2025-10-01", paperFiled: false },
  accounts: BOOK_COMPANY_FILED,
};

const COMPANIES = {
  "00000001": {
    profile: profile("00000001", DATES.next.start),
    lastAccounts: { outcome: "mapped", accounts: MICRO_ACCOUNTS, madeUpDate: DATES.filed.end, filedOn: DATES.filed.filedOn },
  },
  "SC000001": {
    profile: profile("SC000001", DATES.next.start),
    lastAccounts: { outcome: "mapped", accounts: SMALL_ACCOUNTS, madeUpDate: DATES.filed.end, filedOn: DATES.filed.filedOn },
  },
  "00000003": {
    profile: profile("00000003"),
    lastAccounts: { outcome: "paper", madeUpDate: DATES.filed.end, filedOn: DATES.filed.filedOn, paperFiled: true },
  },
  "00000007": { profile: profile("00000007"), lastAccounts: { outcome: "none" } },
  "00000008": {
    profile: profile("00000008", DATES.next.start),
    lastAccounts: { outcome: "mapped", accounts: RESERVES_ACCOUNTS, madeUpDate: DATES.filed.end, filedOn: DATES.filed.filedOn },
  },
  "00000005": {
    profile: profile("00000005", DATES.next.start),
    lastAccounts: { outcome: "mapped", accounts: EARLIER_MICRO_ACCOUNTS, madeUpDate: DATES.earlier.end, filedOn: DATES.earlier.filedOn },
  },
};

function lastAccountsAnswer(companyNumber) {
  const { outcome, accounts, madeUpDate, filedOn, paperFiled = false } = COMPANIES[companyNumber].lastAccounts;
  return {
    companyNumber,
    outcome,
    ...(madeUpDate ? { set: { transactionId: `TX${companyNumber}`, madeUpDate, filedOn, paperFiled } } : {}),
    ...(accounts ? { accounts } : {}),
  };
}

function json(route, status, body) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

async function serveSite(page, { bundles = ["resident-ltd"], apiRequests = [] } = {}) {
  await page.addInitScript(() => {
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("cognitoIdToken", "id-token");
    localStorage.setItem("cognitoAccessToken", "access-token");
    localStorage.setItem("userInfo", JSON.stringify({ email: "resident@test.diyaccounting.co.uk", given_name: "Alex" }));
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    const pathname = decodeURIComponent(url.pathname);
    if (pathname.startsWith("/api/")) {
      apiRequests.push(pathname + url.search);
      if (pathname === "/api/v1/bundle") {
        return json(route, 200, { bundles: bundles.map((bundleId) => ({ bundleId, allocated: true })), tokensRemaining: 10 });
      }
      const company = pathname.match(/^\/api\/v1\/companies-house\/company\/([^/]+)(\/.*)?$/);
      if (company && !COMPANIES[company[1]]) return json(route, 404, { message: "Not found for the specified query" });
      if (company && !company[2]) return json(route, 200, COMPANIES[company[1]].profile);
      if (company && company[2] === "/last-accounts") return json(route, 200, lastAccountsAnswer(company[1]));
      return json(route, 200, {});
    }
    if (pathname === "/submit.environment-name.txt") return route.fulfill({ status: 200, contentType: "text/plain", body: "ci" });
    const filePath = path.join(PUBLIC_ROOT, pathname === "/" ? "index.html" : pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
        body: fs.readFileSync(filePath),
      });
    }
    return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
  });
}

async function shoot(page, name) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}-${page.viewportSize().width}.png`), fullPage: true });
}

async function lookUp(page, form, companyNumber, { welsh = false } = {}) {
  await page.goto(`${BASE}${welsh ? "/cy" : ""}/companies-house/${form}.html`, { waitUntil: "networkidle" });
  await page.fill("#companyNumber", companyNumber);
  await page.locator("#companyForm button[type=submit]").click();
  await expect(page.locator("#formView")).toBeVisible({ timeout: 15000 });
  await expect(page.locator("#priorYearNote")).toBeVisible({ timeout: 15000 });
}

const scrollsSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

test.describe("Accounts forms' prior year from the last filed accounts", () => {
  for (const width of [1280, 390]) {
    test(`the micro-entity form fills last year's figures into the prior year at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await serveSite(page);
      await lookUp(page, "fileMicroEntityAccounts", "00000001");
      await expect(page.locator("#priorFixedAssets")).toHaveValue("10000");
      await expect(page.locator("#priorCurrentAssets")).toHaveValue("5000");
      await expect(page.locator("#priorCreditorsWithinOneYear")).toHaveValue("3000");
      await expect(page.locator("#priorCreditorsAfterOneYear")).toHaveValue("2000");
      await expect(page.locator("#priorCalledUpShareCapital")).toHaveValue("100");
      await expect(page.locator("#priorProfitAndLossAccount")).toHaveValue("9900");
      await expect(page.locator("#priorCapitalAndReserves")).toHaveValue("10000");
      await expect(page.locator("#currentFixedAssets")).toHaveValue("0");
      await expect(page.locator("#averageEmployeesPriorYear")).toHaveValue("2");
      await expect(page.locator("#priorYearNote")).toContainText(
        `8 prior-year figures are filled in from the company's last accounts, made up to ${longDate(DATES.filed.end)} and approved on ${longDate(DATES.filed.approvedOn)}.`,
      );
      await expect(page.locator("#priorYearNote")).toContainText(
        "Left at 0, with no figure in those accounts: Called up share capital not paid",
      );
      expect(await scrollsSideways(page)).toBe(false);
      await shoot(page, "micro-entity-filled");
    });

    test(`the small company form shows its comparatives and fills the prior year at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await serveSite(page);
      await lookUp(page, "fileSmallCompanyAccounts", "SC000001");
      await expect(page.locator("#includeComparatives")).toBeChecked();
      await expect(page.locator("#priorStocks")).toHaveValue("600");
      await expect(page.locator("#priorCashAtBank")).toHaveValue("9000");
      await expect(page.locator("#priorTurnover")).toHaveValue("60000");
      await expect(page.locator("#priorTax")).toHaveValue("1000");
      await expect(page.locator("#averageEmployeesPriorYear")).toHaveValue("4");
      await expect(page.locator("#priorYearNote")).toContainText(
        `made up to ${longDate(DATES.filed.end)} and approved on ${longDate(SMALL_ACCOUNTS.approvalDate)}`,
      );
      expect(await scrollsSideways(page)).toBe(false);
      await shoot(page, "small-company-filled");
    });

    test(`the micro-entity form names the small company form for a company whose last accounts were small at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await serveSite(page);
      await lookUp(page, "fileMicroEntityAccounts", "SC000001");
      const note = page.locator("#priorYearNote");
      await expect(note).toContainText(
        "The company's last accounts were small company accounts: file this year's on the small company accounts form.",
      );
      await expect(note.locator("a")).toHaveAttribute("href", "/companies-house/fileSmallCompanyAccounts.html?companyNumber=SC000001");
      await expect(page.locator("#priorFixedAssets")).toHaveValue("8000");
      await expect(page.locator("#priorCurrentAssets")).toHaveValue("13000");
      await shoot(page, "other-form-note");
    });

    test(`accounts filed on paper leave the prior year at 0 with a note that says why at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await serveSite(page);
      await lookUp(page, "fileMicroEntityAccounts", "00000003");
      await expect(page.locator("#priorYearNote")).toHaveText(
        `The company's last accounts, made up to ${longDate(DATES.filed.end)}, were filed on paper. Companies House holds them as a scanned document only, so the prior year is left at 0: type it from those accounts.`,
      );
      await expect(page.locator("#priorFixedAssets")).toHaveValue("0");
      await shoot(page, "paper-note");
    });
  }

  test("a book that states no previous year keeps the profit and loss account and employee count from the last filed accounts, and names them", async ({
    page,
  }) => {
    await serveSite(page);
    await page.route(`**/api/v1/companies-house/company/${BOOK_COMPANY}`, (route) => json(route, 200, profile(BOOK_COMPANY, "2025-04-01")));
    await page.route(`**/api/v1/companies-house/company/${BOOK_COMPANY}/last-accounts`, (route) =>
      json(route, 200, BOOK_COMPANY_LAST_ACCOUNTS),
    );
    await lookUp(page, "fileSmallCompanyAccounts", BOOK_COMPANY);
    await expect(page.locator("#priorTurnover")).toHaveValue("60000");
    const zip = new JSZip();
    for (const file of ["book.toml", "lines.jsonl"]) {
      zip.file(file, fs.readFileSync(path.join(process.cwd(), "fixtures/diya-gl/precision-code-ltd", file)));
    }
    await page.locator("#booksImportFile").setInputFiles({
      name: "precision-code.diya-gl.zip",
      mimeType: "application/zip",
      buffer: await zip.generateAsync({ type: "nodebuffer" }),
    });
    const status = page.locator("#booksImportStatus");
    await expect(status).toContainText("The prior year's balance sheet is filled from the book's opening balances.", { timeout: 60_000 });
    await expect(status).toContainText("These keep the figures from the accounts filed at Companies House: Turnover; Cost of sales;");
    await expect(status).toContainText("Average number of employees in the previous period.");
    await expect(page.locator("#priorStocks")).toHaveValue("10000");
    await expect(page.locator("#priorTurnover")).toHaveValue("60000");
    await expect(page.locator("#priorAdministrativeExpenses")).toHaveValue("31000");
    await expect(page.locator("#averageEmployeesPriorYear")).toHaveValue("4");
    await shoot(page, "small-company-book-keeps-filed");
  });

  test("a company with no accounts leaves the prior year at 0 with a note that says why", async ({ page }) => {
    await serveSite(page);
    await lookUp(page, "fileSmallCompanyAccounts", "00000007");
    await expect(page.locator("#priorYearNote")).toHaveText(
      "Companies House holds no accounts for this company, so the prior year is left at 0.",
    );
    await expect(page.locator("#priorFixedAssets")).toHaveValue("0");
  });

  test("a company whose last accounts end a year before this period leaves the prior year at 0, naming both dates and the filing history", async ({
    page,
  }) => {
    await serveSite(page);
    await lookUp(page, "fileMicroEntityAccounts", "00000005");
    await expect(page.locator("#priorYearNote")).toContainText(
      `The last accounts filed were made up to ${longDate(DATES.earlier.end)}, and this period starts on ${longDate(DATES.next.start)}, so the year between is not on the register and the prior year is left at 0. See the company's filing history.`,
    );
    await expect(page.locator("#priorYearNote a")).toHaveAttribute("href", "/companies-house/company/00000005/filing-history");
    await expect(page.locator("#priorFixedAssets")).toHaveValue("0");
  });

  test("a prior year with reserves the micro-entity form lacks names the line to correct, and the balance rule refuses it", async ({
    page,
  }) => {
    await serveSite(page);
    await lookUp(page, "fileMicroEntityAccounts", "00000008");
    await expect(page.locator("#priorYearNote")).toContainText(
      "Those accounts hold capital and reserves of £10,000, but called up share capital and the profit and loss account add up to £8,000: the difference sits in reserves this form has no line for. Correct the prior year's profit and loss account so the two agree before you preview.",
    );
    const message = await page.evaluate(() => capitalAndReservesProblem(readYear("prior"), readYear("prior")));
    expect(message).toBe(
      "Capital and reserves of £10,000 for the current year do not equal called up share capital plus the profit and loss account, which add up to £8,000.",
    );
    const priorOnly = await page.evaluate(() =>
      capitalAndReservesProblem({ calledUpShareCapital: 100, profitAndLossAccount: 900, capitalAndReserves: 1000 }, readYear("prior")),
    );
    expect(priorOnly).toBe(
      "Capital and reserves of £10,000 for the prior year do not equal called up share capital plus the profit and loss account, which add up to £8,000.",
    );
    await page.fill("#priorProfitAndLossAccount", "9900");
    const corrected = await page.evaluate(() =>
      capitalAndReservesProblem({ calledUpShareCapital: 100, profitAndLossAccount: 900, capitalAndReserves: 1000 }, readYear("prior")),
    );
    expect(corrected).toBeNull();
    await shoot(page, "reserves-note");
  });

  test("the Welsh micro-entity form says what it filled in Welsh", async ({ page }) => {
    await serveSite(page);
    await lookUp(page, "fileMicroEntityAccounts", "00000001", { welsh: true });
    await expect(page.locator("#priorYearNote")).toContainText("ffigur ar gyfer y flwyddyn flaenorol");
    await expect(page.locator("#priorFixedAssets")).toHaveValue("10000");
    await shoot(page, "cy-micro-entity-filled");
  });

  test("each form reads the company's profile once, and the fill uses that profile", async ({ page }) => {
    for (const [form, companyNumber] of [
      ["fileMicroEntityAccounts", "00000001"],
      ["fileSmallCompanyAccounts", "SC000001"],
    ]) {
      const apiRequests = [];
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await serveSite(page, { apiRequests });
      await lookUp(page, form, companyNumber);
      await expect(page.locator("#priorYearNote")).toContainText("prior-year figures are filled in");
      expect(apiRequests.filter((request) => request === `/api/v1/companies-house/company/${companyNumber}`)).toHaveLength(1);
    }
  });

  test("an account without either filing activity asks for no last accounts it may not read", async ({ page }) => {
    const apiRequests = [];
    await serveSite(page, { bundles: [], apiRequests });
    await page.goto(`${BASE}/companies-house/fileMicroEntityAccounts.html`, { waitUntil: "networkidle" });
    expect(apiRequests.some((request) => request.endsWith("/last-accounts"))).toBe(false);
  });
});
