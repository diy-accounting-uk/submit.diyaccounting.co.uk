// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/changeCompany.browser.test.js
// Two companies in one visit to each filing form that has a company step. After "Change company" the
// second company's form is the form a fresh visit gives it: the same answers and the same words.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { SMALL_COMPANY_CASE_INPUT, microInputFromTestServiceCase, onRegisterCompany } from "@app/test-helpers/accountsDocumentCases.js";
import { buildMicroEntityAccounts } from "@app/services/microEntityAccountsIxbrl.js";
import { buildSmallCompanyAccounts } from "@app/services/smallCompanyAccountsIxbrl.js";
import { PEOPLE, registerCompany } from "@app/http-simulator/fixtures/register.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_DIR = path.join(process.cwd(), "web/public");
const CONTENT_TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".toml": "text/x-toml" };

const JOINERY = registerCompany("00000001");
const BAKERY = registerCompany("00000003");
const CONSULTANCY = registerCompany("00000007");

const microCase = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "scripts/fixtures/companies-house-test-service-cases.json"), "utf8"),
).find((testCase) => testCase.name === "micro-entity-accounts");
const MICRO_DOCUMENT = buildMicroEntityAccounts(
  microInputFromTestServiceCase(onRegisterCompany(microCase, JOINERY, PEOPLE.eleanorBramwell)),
);
const SMALL_DOCUMENT = buildSmallCompanyAccounts({
  ...SMALL_COMPANY_CASE_INPUT,
  companyNumber: JOINERY.number,
  companyName: JOINERY.name,
});

const DAY_MS = 86_400_000;
const isoDay = (time) => new Date(time).toISOString().slice(0, 10);

function profileOf(company) {
  return {
    companyNumber: company.number,
    companyName: company.name,
    companyStatus: "active",
    companyType: "ltd",
    jurisdiction: "england-wales",
    dateOfCreation: "2019-04-01",
    accountsLastPeriodStart: "2024-04-01",
    accountsLastPeriodEnd: "2025-03-31",
    accountsNextPeriodStart: "2025-04-01",
    confirmationStatementNextDue: isoDay(Date.now() + 14 * DAY_MS),
    confirmationStatementNextMadeUpTo: isoDay(Date.now() - DAY_MS),
    registeredOffice: { addressLine1: `${Number(company.number)} Church Street`, cityOrTown: "Whitby", postalCode: "YO22 4DE" },
  };
}

const LAST_ACCOUNTS = {
  outcome: "mapped",
  set: { transactionId: "TX1", madeUpDate: "2025-03-31", filedOn: "2025-10-01", paperFiled: false },
  accounts: {
    regime: "micro",
    approvalDate: "2025-09-01",
    averageEmployees: 4,
    balanceSheet: {
      fixedAssets: 7100,
      currentAssets: 900,
      capitalAndReserves: 8000,
      calledUpShareCapital: 100,
      profitAndLossAccount: 7900,
    },
    profitAndLoss: null,
  },
};

const FILED_RETURN = {
  name: "2025-12-01T10:15:00.000Z-ABC.json",
  kind: "company-tax-return",
  companyNumber: CONSULTANCY.number,
  periodStart: "2024-04-01",
  periodEnd: "2025-03-31",
  timestamp: "2025-12-01T10:15:00.000Z",
};

// The real site from disk, signed in. JOINERY has last accounts the forms fill the prior year from,
// and CONSULTANCY has a return filed last year. A promise in lastAccountsHeld holds back JOINERY's.
async function openPage(page, name, { lastAccountsHeld } = {}) {
  await page.addInitScript((email) => {
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("cognitoIdToken", "mock-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email }));
  }, PEOPLE.eleanorBramwell.email);
  const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    const pathname = decodeURIComponent(url.pathname);
    const [, companyNumber, part] = pathname.match(/^\/api\/v1\/companies-house\/company\/([^/]+)\/?(.*)$/) ?? [];
    if (companyNumber && !part) return json(route, profileOf(registerCompany(companyNumber)));
    if (part === "officers") {
      const officer = { name: `${registerCompany(companyNumber).name} DIRECTOR`, officerRole: "director", appointedOn: "2019-04-01" };
      return json(route, { officers: [officer] });
    }
    if (part === "persons-with-significant-control") return json(route, { pscs: [] });
    if (part === "last-accounts") {
      if (companyNumber !== JOINERY.number) return json(route, { companyNumber, outcome: "none" });
      await lastAccountsHeld;
      return json(route, { companyNumber, ...LAST_ACCOUNTS });
    }
    if (pathname === "/api/v1/hmrc/receipt") return json(route, { receipts: [FILED_RETURN], filingsInProgress: [] });
    if (pathname === "/api/v1/bundle") {
      return json(route, { bundles: [{ bundleId: "resident-ltd", allocated: true }], tokensRemaining: 3 });
    }
    if (pathname.startsWith("/api/")) return json(route, {});
    const filePath = path.join(PUBLIC_DIR, pathname);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
    const contentType = CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream";
    return route.fulfill({ status: 200, contentType, body: fs.readFileSync(filePath) });
  });
  await page.goto(`http://localhost:3000/companies-house/${name}.html`, { waitUntil: "load" });
}

async function lookUp(page, company, view) {
  await page.locator("#companyNumber").fill(company.number);
  await page.locator("#companyLookupBtn").click();
  await expect(page.locator(view)).toBeVisible();
  await expect(page.locator(view)).toContainText(company.name);
}

const clearedLine = (company) => `The figures and details of ${company.name} are cleared from this page.`;

// Every answer the page holds, shown or not, and every word the reader sees in the view.
function formState(page, view) {
  return page.evaluate((viewSelector) => {
    const answers = {};
    for (const box of document.querySelectorAll("main input, main select, main textarea")) {
      if (box.type === "file" || box.id === "companyNumber") continue;
      answers[box.id || `${box.name} ${box.value}`] = ["checkbox", "radio"].includes(box.type) ? box.checked : box.value;
    }
    return { answers, words: document.querySelector(viewSelector).innerText };
  }, view);
}

// The second company's form after the change is the one a fresh visit gives.
async function expectAsOnAFreshVisit(page, name, view, settled) {
  const fresh = await page.context().newPage();
  await openPage(fresh, name);
  await lookUp(fresh, BAKERY, view);
  await settled(fresh);
  await settled(page);
  const expected = await formState(fresh, view);
  await expect.poll(() => formState(page, view)).toEqual(expected);
  await fresh.close();
}

const priorYearAnswered = (page) => expect(page.locator("#priorYearNote")).toContainText("holds no accounts for this company");

for (const { name, document, figure } of [
  { name: "fileMicroEntityAccounts", document: MICRO_DOCUMENT, figure: "#currentFixedAssets" },
  { name: "fileSmallCompanyAccounts", document: SMALL_DOCUMENT, figure: "#currentTurnover" },
]) {
  test.describe(`${name}: two companies in one visit`, () => {
    test("Change company says the first company is cleared, and the second gets none of its figures, rows or files", async ({ page }) => {
      await openPage(page, name);
      await lookUp(page, JOINERY, "#formView");
      await expect(page.locator("#priorYearNote")).toContainText("prior-year figures are filled in");
      await page.locator("#booksImportFile").setInputFiles({
        name: "accounts-of-the-first.xhtml",
        mimeType: "application/xhtml+xml",
        buffer: Buffer.from(document),
      });
      await expect(page.locator("#booksImportStatus")).toContainText("accounts-of-the-first.xhtml", { timeout: 60_000 });
      await expect(page.locator(figure)).not.toHaveValue("0");
      await page.evaluate(() => {
        document.querySelectorAll("#accountsForm details").forEach((fold) => {
          fold.open = true;
        });
        for (const add of document.querySelectorAll(".commitment-add, .directors-guarantee-add, [data-add-row-to], #addDirectorsAdvance")) {
          add.click();
        }
        document.querySelectorAll("#accountsForm details").forEach((fold) => {
          fold.open = false;
        });
        document.getElementById("companyAuthCode").value = "SIMCS01";
      });
      await page.locator("#directorName").fill("Eleanor Bramwell");

      await page.locator("#changeCompanyLink").click();

      await expect(page.locator("#companyView")).toBeVisible();
      await expect(page.locator("#formView")).toBeHidden();
      await expect(page.locator("#statusMessagesContainer .status-message-content")).toHaveText(clearedLine(JOINERY));
      await expect(page.locator("#companyNumber")).toHaveValue("");

      await lookUp(page, BAKERY, "#formView");
      await expect(page.locator("#statusMessagesContainer .status-message-content")).toHaveCount(0);
      await expect(page.locator("#revisionSection")).toBeHidden();
      await expect(page.locator("#revisionBanner")).toBeHidden();
      await expect(page.locator("#booksImportStatus")).toHaveText("");
      await expect(page.locator(figure)).toHaveValue("0");
      await expectAsOnAFreshVisit(page, name, "#formView", priorYearAnswered);
    });

    test("the first company's last accounts that arrive after the change fill nothing", async ({ page }) => {
      let release;
      await openPage(page, name, { lastAccountsHeld: new Promise((resolve) => (release = resolve)) });
      await lookUp(page, JOINERY, "#formView");
      await page.locator("#changeCompanyLink").click();
      await lookUp(page, BAKERY, "#formView");
      const late = page.waitForResponse((response) => response.url().includes(`${JOINERY.number}/last-accounts`));
      release();
      await (await late).finished();
      await expectAsOnAFreshVisit(page, name, "#formView", priorYearAnswered);
    });
  });
}

test("a file still being read when the company changes fills nothing on the second company's form", async ({ page }) => {
  const name = "fileMicroEntityAccounts";
  let release;
  const bundleHeld = new Promise((resolve) => (release = resolve));
  await openPage(page, name);
  await page.route("**/lib/books-bundle.js", async (route) => {
    await bundleHeld;
    await route.fallback();
  });
  await lookUp(page, JOINERY, "#formView");
  await page.locator("#booksImportFile").setInputFiles({
    name: "accounts-of-the-first.xhtml",
    mimeType: "application/xhtml+xml",
    buffer: Buffer.from(MICRO_DOCUMENT),
  });
  await expect(page.locator("#booksImportStatus")).toContainText("Reading accounts-of-the-first.xhtml");
  await page.locator("#changeCompanyLink").click();
  release();
  await page.evaluate(() => window.booksImport.loadBundle());
  await lookUp(page, BAKERY, "#formView");
  await expectAsOnAFreshVisit(page, name, "#formView", priorYearAnswered);
});

test.describe("fileConfirmationStatement: two companies in one visit", () => {
  test("Change company says the first company is cleared, and the second gets none of its details", async ({ page }) => {
    const name = "fileConfirmationStatement";
    await openPage(page, name);
    await lookUp(page, JOINERY, "#authView");
    await page.locator("#companyAuthCode").fill("SIMCS01");
    await page.locator("#useOwnPresenter").check();
    await page.locator("#ownPresenterId").fill("PRESENTER1");
    await page.locator("#ownPresenterCode").fill("PRESENTERCODE1");

    await page.locator("#changeCompanyLink").click();

    await expect(page.locator("#companyView")).toBeVisible();
    await expect(page.locator("#statusMessagesContainer .status-message-content")).toHaveText(clearedLine(JOINERY));
    await expect(page.locator("#companyNumber")).toHaveValue("");

    await lookUp(page, BAKERY, "#authView");
    await expect(page.locator("#authView")).not.toContainText(JOINERY.name);
    await expect(page.locator("#companyAuthCode")).toHaveValue("");
    await expectAsOnAFreshVisit(page, name, "#authView", (opened) =>
      expect(opened.locator("#publicOfficersBody")).toContainText(`${BAKERY.name} DIRECTOR`),
    );
  });
});

test.describe("fileCompanyTaxReturn: two companies in one visit", () => {
  const name = "fileCompanyTaxReturn";
  const settled = (page) => expect(page.locator("#draftKeep")).toBeVisible();

  async function fillFirstReturn(page) {
    await openPage(page, name);
    await lookUp(page, CONSULTANCY, "#formView");
    await expect(page.locator("#lastYearPanel")).toBeVisible();
    const zip = new JSZip();
    for (const file of ["book.toml", "lines.jsonl"]) {
      zip.file(file, fs.readFileSync(path.join(process.cwd(), "fixtures/diya-gl/precision-code-ltd", file)));
    }
    await page.locator("#booksImportFile").setInputFiles({
      name: "book-of-the-first.zip",
      mimeType: "application/zip",
      buffer: await zip.generateAsync({ type: "nodebuffer" }),
    });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled", { timeout: 60_000 });
    await page.locator("#regimeSmall").check();
    await page.locator("#currentTurnover").fill("123456");
  }

  test("Change company says the first company is cleared, the second gets none of its answers, and the first's saved draft stays", async ({
    page,
  }) => {
    await fillFirstReturn(page);

    await page.locator("#changeCompanyLink").click();

    await expect(page.locator("#companyView")).toBeVisible();
    await expect(page.locator("#statusMessagesContainer .status-message-content")).toHaveText(clearedLine(CONSULTANCY));
    await lookUp(page, BAKERY, "#formView");
    await expect(page.locator("#currentTurnover")).toHaveValue("0");
    await expect(page.locator("#booksImportStatus")).toHaveText("");
    await expect(page.locator("#lastYearPanel")).toBeHidden();
    await expect(page.locator("#draftRestore")).toHaveCount(0);
    await expectAsOnAFreshVisit(page, name, "#formView", settled);

    await page.locator("#changeCompanyLink").click();
    await lookUp(page, CONSULTANCY, "#formView");
    await page.getByRole("button", { name: "Restore my answers" }).click();
    await expect(page.locator("#currentTurnover")).toHaveValue("123456");
  });

  test("a second company looked up after the browser's Back button gets none of the first's answers", async ({ page }) => {
    await fillFirstReturn(page);
    await page.goBack();
    await expect(page.locator("#companyView")).toBeVisible();
    await lookUp(page, CONSULTANCY, "#formView");
    await expect(page.locator("#currentTurnover")).toHaveValue("123456");

    await page.goBack();
    await lookUp(page, BAKERY, "#formView");
    await expect(page.locator("#statusMessagesContainer .status-message-content")).toHaveText(clearedLine(CONSULTANCY));
    await expect(page.locator("#currentTurnover")).toHaveValue("0");
    await expectAsOnAFreshVisit(page, name, "#formView", settled);
  });
});
