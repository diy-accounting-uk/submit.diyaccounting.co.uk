// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/linkedCompanyBook.browser.test.js
// A link that brings a company's DIYA-GL book, and no figures, to an accounts form or the Company Tax form: the form fills as it does from the
// same book as a file, a long book is found by its id, a book of a later format fills nothing, the company's size
// picks the form, and a person with no bundle goes to the Bundles page and comes back to the same form.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { deflateRawSync } from "node:zlib";
import JSZip from "jszip";
import { readBookSource, writeBookJson, writeDiyaGlZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, declineConsent, SITE_ORIGIN } from "./serveRealSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const MICRO = "/companies-house/fileMicroEntityAccounts.html";
const SMALL = "/companies-house/fileSmallCompanyAccounts.html";
const CT600 = "/companies-house/fileCompanyTaxReturn.html";
const KIND_OF_PAGE = { [MICRO]: "micro-entity-accounts", [SMALL]: "small-company-accounts", [CT600]: "ct600" };
const FILE_NAME = "brickwork.diya-gl.zip";
const BOOK_ID = "0b1f3c52-6a0e-4a6e-9d0b-2f1f0f3a7c11";
const COMPANY_NUMBER = "87654321";
const PERIOD = { periodStart: "2025-04-01", periodEnd: "2026-03-31" };
const HELD = (bundleId, extra = {}) => ({ bundleId, allocated: true, tokensGranted: 100, tokensRemaining: 100, ...extra });
const NOT_READ =
  `This form cannot read the DIYA-GL book in ${FILE_NAME}. It may come from a newer version of DIYA-GL. ` +
  "Load this page again, or open the book in DIYA-GL and send it again.";
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/linked-company-book";

let brickwork;
test.beforeAll(async () => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const directory = path.join(process.cwd(), "mcp/test/fixtures/brickwork-pro-ltd-vat");
  const zip = new JSZip();
  for (const name of ["book.toml", "lines.jsonl"]) zip.file(name, fs.readFileSync(path.join(directory, name)));
  const { book, lines } = await readBookSource(await zip.generateAsync({ type: "uint8array" }), FILE_NAME, { products: PRODUCTS });
  brickwork = writeBookJson(book, lines);
});

const bookDocument = (change = () => {}) => {
  const document = JSON.parse(brickwork);
  change(document);
  return document;
};

// One sale of £2,000,000 takes the turnover and the balance sheet total over the micro-entity limits.
const overTheLimits = (document) => {
  const sale = document.lines.find((line) => line.sourceJournalID === "sales");
  document.lines.push({ ...sale, entryNumber: "TXN-9999", documentReference: "INV-9999", amount: 2000000, taxCode: "Z", taxRate: 0 });
};

const saleOf = (amount) => (document) => {
  overTheLimits(document);
  document.lines.at(-1).amount = amount;
};

const noActivity = (document) => {
  document.lines = [];
  for (const part of ["employees", "stock", "debtors", "creditors", "fixedAssets", "openingBalances"]) delete document.book[part];
};

const laterFormat = (document) => {
  document.book.documentInfo["diya-gl:formatVersion"] = "diya-gl/9";
};

function linkTo(page, { document, period = PERIOD, kind = KIND_OF_PAGE[page], bookId = BOOK_ID, ...rest } = {}) {
  const handoff = {
    kind,
    sourceFileName: FILE_NAME,
    packageVersion: "1.2.122",
    period,
    bookId,
    product: "ltd",
    ...(document ? { bookDeflated: deflateRawSync(JSON.stringify(document)).toString("base64url") } : {}),
    ...rest,
  };
  return `${SITE_ORIGIN}${page}#books=${Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url")}`;
}

// The site as an account sees it. `requests` holds every address and body the pages send.
async function serveAccount(page, { signedIn = true, held = [HELD("resident-ltd")], accountBook, language = "en", pagesBooks = [] } = {}) {
  const requests = [];
  const bundles = [...held];
  page.on("request", (request) => requests.push(request.url() + (request.postData() ?? "")));
  await page.addInitScript((siteLanguage) => {
    localStorage.setItem("siteLanguage", siteLanguage);
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("consent.rum", "declined");
  }, language);
  await serveRealSite(page, {
    signedIn,
    apiHandler: (url) => {
      if (url.pathname === "/api/v1/bundle") return { bundles, tokensRemaining: 100 };
      if (url.pathname === "/api/v1/pass/my-passes") return { passes: [] };
      if (url.pathname === "/api/v1/billing/checkout") return { checkoutUrl: `${SITE_ORIGIN}/bundles.html?checkout=success` };
      const company = /^\/api\/v1\/companies-house\/company\/([A-Z0-9]+)$/.exec(url.pathname);
      if (company) return { companyNumber: company[1], companyName: "BRICKWORK PRO LTD", dateOfCreation: "2020-01-01" };
      return undefined;
    },
  });
  await page.route(`**/api/v1/diya-gl/${BOOK_ID}/versions/latest`, (route) => {
    if (!accountBook) return route.fulfill({ status: 404, contentType: "application/json", body: '{"code":"book-not-found"}' });
    if (accountBook.status) return route.fulfill({ status: accountBook.status, contentType: "application/json", body: "{}" });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(accountBook) });
  });
  await page.route("**/accounting/autosave.js", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      // The pages' database gives a book's days back as dates.
      body: `window.DiyaGlAutosave = { loadBook: async (id) => {
        const kept = (${JSON.stringify(pagesBooks)}).find((record) => record.bookId === id) ?? null;
        if (kept) kept.book.documentInfo.periodCoveredEnd = new Date(kept.book.documentInfo.periodCoveredEnd);
        return kept;
      } };`,
    }),
  );
  return { requests, bundles };
}

async function zipBase64Of(document) {
  const { book, lines } = await readBookSource(Buffer.from(JSON.stringify(document)), "book.json", { products: PRODUCTS });
  return Buffer.from(await writeDiyaGlZip({ book, lines })).toString("base64");
}

const filled = (page) => expect(page.locator("#booksImportStatus")).toContainText(`from ${FILE_NAME} for the period`, { timeout: 60_000 });

// Every answer that the form holds, by its control.
const answers = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      Array.from((document.getElementById("accountsForm") ?? document.getElementById("returnForm")).elements)
        .filter((control) => control.id && control.tagName !== "BUTTON")
        .map((control) => [control.id, /checkbox|radio/.test(control.type) ? control.checked : control.value]),
    ),
  );

async function axeViolations(page) {
  await page.addScriptTag({ path: AXE_CORE_PATH });
  const results = await page.evaluate(
    (tags) => window.axe.run({ include: [["#mainContent"]] }, { runOnly: { type: "tag", values: tags } }),
    WCAG_TAGS,
  );
  return results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(", ")}`);
}

test.describe("a link that holds a company's DIYA-GL book", () => {
  for (const [form, summary, next, figure] of [
    [
      MICRO,
      "Micro-entity accounts for 1 April 2025 to 31 March 2026, company 87654321.",
      "Check them in the form below, then file them.",
      ["currentFixedAssets", "10800"],
    ],
    [
      SMALL,
      "Small company accounts for 1 April 2025 to 31 March 2026, company 87654321.",
      "Check them in the form below, then file them.",
      ["currentFixedAssets", "10800"],
    ],
    [
      CT600,
      "Company Tax Return for 1 April 2025 to 31 March 2026, company 87654321.",
      "Check it in the form below, then file it.",
      ["microCurrentFixedAssets", "10800"],
    ],
  ]) {
    test(`${form} opens filled, with every figure that the same book gives as a file`, async ({ page, context }) => {
      await serveAccount(page);
      await page.goto(linkTo(form, { document: bookDocument() }));
      await expect(page.locator("#formView")).toBeVisible({ timeout: 60_000 });
      await filled(page);
      await expect(page.locator("#formCompanyNumber")).toHaveText(COMPANY_NUMBER);
      await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText(summary);
      await expect(page.locator("#handoffArrival .handoff-arrival-next")).toHaveText(next);
      expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
      const fromLink = await answers(page);
      expect(fromLink[figure[0]]).toBe(figure[1]);
      if (form === CT600) expect(fromLink).toMatchObject({ declarationAccepted: false, statementDirectorsResponsibilities: false });

      const filePage = await context.newPage();
      await serveAccount(filePage);
      await filePage.goto(SITE_ORIGIN + form);
      await filePage.locator("#companyNumber").fill(COMPANY_NUMBER);
      await filePage.locator("#companyLookupBtn").click();
      await expect(filePage.locator("#formView")).toBeVisible();
      await filePage.locator("#booksImportFile").setInputFiles({
        name: FILE_NAME,
        mimeType: "application/json",
        buffer: Buffer.from(brickwork),
      });
      await filled(filePage);
      expect(fromLink).toEqual(await answers(filePage));
    });
  }

  for (const [language, prefix, warning] of [
    ["en", "", "These accounts state last year's turnover, costs and profit as 0. If the company traded last year, go back to the form"],
    ["cy", "/cy", "Mae’r cyfrifon hyn yn nodi trosiant, costau ac elw’r llynedd fel 0."],
  ])
    test(`the preview says that last year's profit and loss is 0, until it is typed (${language})`, async ({ page }) => {
      await serveAccount(page, { language });
      await page.route("**/api/v1/companies-house/accounts/render", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ixbrl: "<html><body>Accounts</body></html>" }),
        }),
      );
      await page.goto(linkTo(SMALL, { document: bookDocument() }).replace(SMALL, prefix + SMALL));
      await expect(page.locator("#priorProfitAndLossAccount")).toHaveValue("30162", { timeout: 60_000 });
      for (const [id, answer] of [
        ["officeAddressLine1", "1 High Street"],
        ["officeCityOrTown", "Leeds"],
        ["officePostalCode", "LS1 1AA"],
        ["principalActivity", "Bricklaying"],
        ["accountingPolicies", "Historical cost basis, under FRS 102 section 1A."],
        ["directorDateApproved", "2026-06-30"],
      ])
        await page.locator(`#${id}`).fill(answer);
      for (const id of [
        "goingConcernBasisYes",
        "statementSection477Exemption",
        "statementMembersNotRequiredAudit",
        "statementDirectorsResponsibilities",
        "statementSmallCompaniesRegime",
      ])
        await page.locator(`#${id}`).check();
      const preview = page.locator("#accountsForm button[type=submit]");
      const status = page.locator("#statusMessagesContainer");
      await preview.click();
      await expect(page.locator("#previewView")).toBeVisible();
      await expect(status).toContainText(warning);

      await page.locator("#backToFormBtn").click();
      await page.locator("#priorTurnover").fill("98000");
      await expect(status).not.toContainText(warning);
      await preview.click();
      await expect(page.locator("#previewView")).toBeVisible();
      await expect(status).not.toContainText(warning);

      await page.locator("#backToFormBtn").click();
      await page.locator("#priorTurnover").fill("0");
      await page.locator("#copyFilleted").check();
      await preview.click();
      await expect(page.locator("#previewView")).toBeVisible();
      await expect(status).not.toContainText(warning);
    });

  for (const form of [MICRO, SMALL, CT600]) {
    test(`${form} refuses a book of a later format in its own words, and fills nothing`, async ({ page }) => {
      await serveAccount(page);
      await page.goto(linkTo(form, { document: bookDocument(laterFormat) }));
      await expect(page.locator("#handoffArrival")).toContainText(NOT_READ, { timeout: 60_000 });
      await expect(page.locator("#companyView")).toBeVisible();
      expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
      await page.locator("#companyNumber").fill(COMPANY_NUMBER);
      await page.locator("#companyLookupBtn").click();
      await expect(page.locator("#formView")).toBeVisible();
      await expect(page.locator("#periodEnd")).toHaveValue("");
    });
  }

  for (const [language, prefix, periodEnd, summary, status] of [
    [
      "en",
      "",
      "2026-03-31",
      "Company Tax Return for 1 April 2025 to 31 March 2026, company 87654321.",
      `from ${FILE_NAME} for the period 1 April 2025 to 31 March 2026. Check them,`,
    ],
    [
      "en",
      "",
      "2026-06-30",
      "Company Tax Return for 1 April 2025 to 30 June 2026, company 87654321. This period of account files as two returns.",
      `from ${FILE_NAME} for the period 1 April 2025 to 30 June 2026. Check them,`,
    ],
    [
      "cy",
      "/cy",
      "2026-06-30",
      "Ffurflen Dreth y Cwmni ar gyfer 1 Ebrill 2025 hyd at 30 Mehefin 2026, cwmni 87654321. Mae’r cyfnod cyfrifon hwn yn ffeilio fel dwy Ffurflen.",
      "1 Ebrill 2025 hyd at 30 Mehefin 2026.",
    ],
  ])
    test(`a Company Tax link names the whole period of a book that ends on ${periodEnd} (${language})`, async ({ page }) => {
      await serveAccount(page, { language });
      const document = bookDocument(({ book }) => {
        book.documentInfo.periodCoveredEnd = periodEnd;
      });
      const link = linkTo(CT600, { document, period: { ...PERIOD, periodEnd } });
      await page.goto(link.replace(CT600, prefix + CT600));
      await expect(page.locator("#booksImportStatus")).toContainText(status, { timeout: 60_000 });
      await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText(summary);
    });

  test("the Company Tax form splits a company's year of 15 months into its two returns, as it does from a file", async ({
    page,
    context,
  }) => {
    const period = { periodStart: "2025-04-01", periodEnd: "2026-06-30" };
    const document = bookDocument(({ book }) => {
      book.documentInfo.periodCoveredEnd = period.periodEnd;
    });
    const splits = async (at) => {
      await filled(at);
      await expect(at.locator("#booksImportStatus")).toContainText(
        `from ${FILE_NAME} for the period 1 April 2025 to 30 June 2026. Check them,`,
      );
      await expect(at.locator("#periodEnd")).toHaveValue(period.periodEnd);
      await expect(at.locator("#longPeriodPanel")).toContainText("This period of account files as two returns");
      await expect(at.locator("#workedTax").getByRole("heading", { name: /Return 1 of 2/ })).toBeVisible();
      await expect(at.locator("#workedTax").getByRole("heading", { name: /Return 2 of 2/ })).toBeVisible();
      return { held: await answers(at), panel: await at.locator("#longPeriodPanel").innerText() };
    };
    await serveAccount(page);
    await page.goto(linkTo(CT600, { document, period }));
    const fromLink = await splits(page);

    const filePage = await context.newPage();
    await serveAccount(filePage);
    await filePage.goto(SITE_ORIGIN + CT600);
    await filePage.locator("#companyNumber").fill(COMPANY_NUMBER);
    await filePage.locator("#companyLookupBtn").click();
    await expect(filePage.locator("#formView")).toBeVisible();
    await filePage.locator("#booksImportFile").setInputFiles({
      name: FILE_NAME,
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(document)),
    });
    expect(fromLink).toEqual(await splits(filePage));
  });

  for (const [language, prefix, form, words, once] of [
    ["en", "", CT600, `${FILE_NAME} is for company ${COMPANY_NUMBER}; this form is for company 11223344.`, "Nothing filled."],
    [
      "cy",
      "/cy",
      CT600,
      `Mae ${FILE_NAME} ar gyfer cwmni ${COMPANY_NUMBER}; mae’r ffurflen hon ar gyfer cwmni 11223344.`,
      "Ni lenwyd dim.",
    ],
    [
      "cy",
      "/cy",
      MICRO,
      `Mae ${FILE_NAME} ar gyfer cwmni ${COMPANY_NUMBER}; mae’r ffurflen hon ar gyfer cwmni 11223344.`,
      "Ni lenwyd dim.",
    ],
  ])
    test(`${prefix}${form} refuses another company's book, as a file and from a link`, async ({ page }) => {
      await serveAccount(page, { language });
      const lookUp = async () => {
        await page.locator("#companyNumber").fill("11223344");
        await page.locator("#companyLookupBtn").click();
        await expect(page.locator("#formView")).toBeVisible();
      };
      const status = page.locator("#booksImportStatus");
      await page.goto(SITE_ORIGIN + prefix + form);
      await lookUp();
      await page
        .locator("#booksImportFile")
        .setInputFiles({ name: FILE_NAME, mimeType: "application/json", buffer: Buffer.from(brickwork) });
      await expect(status).toHaveText(`${words} ${once}`, { timeout: 60_000 });
      await expect(page.locator("#periodEnd")).toHaveValue("");

      // The person types another company before the page has looked up the book's own.
      await page.route("**/lib/book-handoff.js", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        await route.fallback();
      });
      await page.goto("about:blank");
      await page.goto(linkTo(form, { document: bookDocument() }).replace(form, prefix + form));
      await lookUp();
      await expect(status).toHaveText(`${words} ${once}`, { timeout: 60_000 });
      await expect(page.locator("#periodEnd")).toHaveValue("");
      await expect(page.locator("#formCompanyNumber")).toHaveText("11223344");
    });

  test("the Company Tax form fills from a book with no company number once the person says that it is this company's", async ({ page }) => {
    await serveAccount(page);
    await page.goto(SITE_ORIGIN + CT600);
    await page.locator("#companyNumber").fill(COMPANY_NUMBER);
    await page.locator("#companyLookupBtn").click();
    await expect(page.locator("#formView")).toBeVisible();
    const document = bookDocument(({ book }) => delete book.entityInformation["diya-gl:companyNumber"]);
    await page
      .locator("#booksImportFile")
      .setInputFiles({ name: FILE_NAME, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(document)) });
    await expect(page.locator("#booksImportStatus")).toContainText("BrickWork Pro Ltd", { timeout: 60_000 });
    await expect(page.locator("#periodEnd")).toHaveValue("");
    await page.locator("#bookCompanyYes").click();
    await filled(page);
  });

  for (const [language, prefix, words] of [
    [
      "en",
      "",
      `The company in ${FILE_NAME} is over the micro-entity limits this year, or was last year. File small company accounts, unless`,
    ],
    ["cy", "/cy", `Mae’r cwmni yn ${FILE_NAME} dros y terfynau ar gyfer micro-endid eleni, neu roedd drostynt y llynedd.`],
  ])
    test(`the micro-entity form says so when a file's company is over its limits (${language})`, async ({ page }) => {
      await serveAccount(page, { language });
      await page.goto(SITE_ORIGIN + prefix + MICRO);
      await page.locator("#companyNumber").fill(COMPANY_NUMBER);
      await page.locator("#companyLookupBtn").click();
      await expect(page.locator("#formView")).toBeVisible();
      const drop = (change) =>
        page.locator("#booksImportFile").setInputFiles({
          name: FILE_NAME,
          mimeType: "application/json",
          buffer: Buffer.from(JSON.stringify(bookDocument(change))),
        });
      await drop(overTheLimits);
      await expect(page.locator("#booksImportStatus")).toContainText(words, { timeout: 60_000 });
      await expect(page.locator("#periodEnd")).toHaveValue(PERIOD.periodEnd);
      await drop();
      await expect(page.locator("#booksImportStatus")).not.toContainText(words, { timeout: 60_000 });
      await expect(page.locator("#booksImportStatus")).toContainText(FILE_NAME);
    });

  test("a book waits while a Company Tax filing that a reload brought back is under way", async ({ page }) => {
    await serveAccount(page);
    await page.goto(SITE_ORIGIN + CT600);
    await page.evaluate(() =>
      sessionStorage.setItem(
        "jointFiling",
        JSON.stringify({
          company: { companyNumber: "11223344", companyName: "ANOTHER LTD" },
          values: { periodStart: "2024-04-01", periodEnd: "2025-03-31" },
          sending: { mode: "both", companiesHouse: { statusCode: "PENDING", submissionNumber: "000001" } },
        }),
      ),
    );
    await page.goto("about:blank");
    await page.goto(linkTo(CT600, { document: bookDocument() }));
    await expect(page.locator("#booksImportStatus")).toHaveText(`Look up the company and the figures from ${FILE_NAME} fill this form.`, {
      timeout: 60_000,
    });
    await expect(page.locator("#formCompanyNumber")).toHaveText("11223344");
    await expect(page.locator("#periodEnd")).toHaveValue("2025-03-31");
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).not.toBeNull();
  });

  for (const [language, prefix, waiting, ready] of [
    ["en", "", "The figures go in the form once its company is looked up below.", "Check them in the form below, then file them."],
    [
      "cy",
      "/cy",
      "Bydd y ffigurau’n mynd i’r ffurflen ar ôl chwilio am ei chwmni isod.",
      "Gwiriwch nhw yn y ffurflen isod, yna ffeiliwch nhw.",
    ],
  ])
    test(`a book that names no company waits for the lookup, and the panel says so until then (${language})`, async ({ page }) => {
      const noCompany = bookDocument((document) => delete document.book.entityInformation["diya-gl:companyNumber"]);
      await serveAccount(page, { language });
      await page.goto(linkTo(MICRO, { document: noCompany }).replace(MICRO, prefix + MICRO));
      const next = page.locator("#handoffArrival .handoff-arrival-next");
      await expect(next).toHaveText(waiting);
      await page.locator("#companyNumber").fill(COMPANY_NUMBER);
      await page.locator("#companyLookupBtn").click();
      await page.locator("#bookCompanyYes").click({ timeout: 60_000 });
      await expect(page.locator("#currentFixedAssets")).toHaveValue("10800", { timeout: 60_000 });
      await expect(next).toHaveText(ready);
    });

  test("a file of a later version, and a book cut short, are refused in the same words", async ({ page }) => {
    await serveAccount(page);
    const cut = linkTo(MICRO, { bookDeflated: deflateRawSync(brickwork).subarray(0, 900).toString("base64url") });
    for (const link of [linkTo(MICRO, { document: bookDocument((document) => (document.version = 2)) }), cut]) {
      await page.goto("about:blank");
      await page.goto(link);
      await expect(page.locator("#handoffArrival")).toContainText(NOT_READ, { timeout: 60_000 });
    }
  });

  test("a link with no figures and no book is damaged, and a link for another period than its book fills nothing", async ({ page }) => {
    await serveAccount(page);
    await page.goto(linkTo(MICRO, { bookId: "short" }));
    await expect(page.locator("#handoffArrival")).toContainText("is damaged or not complete.");
    await page.goto("about:blank");
    await page.goto(linkTo(MICRO, { document: bookDocument(), period: { periodStart: "2024-04-01", periodEnd: "2025-03-31" } }));
    await expect(page.locator("#handoffArrival")).toContainText("names one period, and its figures are for another.", {
      timeout: 60_000,
    });
  });

  for (const [language, form, prefix] of [
    ["en", MICRO, ""],
    ["en", SMALL, ""],
    ["en", CT600, ""],
    ["cy", MICRO, "/cy"],
  ]) {
    test(`${prefix}${form} refuses a company over the small company limits before the lookup, and as a file (${language})`, async ({
      page,
    }) => {
      const words =
        language === "cy"
          ? `Mae’r cwmni yn ${FILE_NAME} dros y terfynau ar gyfer cwmni bach`
          : `The company in ${FILE_NAME} is over the small company limits, and Submit files the accounts of micro-entities and small companies only.`;
      const where = {
        [MICRO]:
          language === "cy"
            ? "teipiwch ei ffigurau yn y ffurflen cyfrifon cwmni bach."
            : "type its figures in the small company accounts form.",
        [SMALL]: "type its figures in the small company accounts form.",
        [CT600]: "type its figures in the form.",
      }[form];
      await serveAccount(page, { language });
      const document = bookDocument(saleOf(20_000_000));
      await page.goto(linkTo(form, { document }).replace(form, prefix + form));
      await expect(page.locator("#handoffArrival")).toContainText(words, { timeout: 60_000 });
      await expect(page.locator("#handoffArrival")).toContainText(where);
      await expect(page.locator("#handoffArrival")).not.toContainText(/Nothing filled|Ni lenwyd dim/);
      expect(new URL(page.url()).pathname).toBe(prefix + form);
      await expect(page.locator("#companyView")).toBeVisible();

      await page.locator("#companyNumber").fill(COMPANY_NUMBER);
      await page.locator("#companyLookupBtn").click();
      await page.locator("#booksImportFile").setInputFiles({
        name: FILE_NAME,
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(document)),
      });
      await expect(page.locator("#booksImportStatus")).toContainText(words, { timeout: 60_000 });
      await expect(page.locator("#periodEnd")).toHaveValue("");
    });
  }

  test("a company over the micro-entity limits goes on to the small company form with the book", async ({ page }) => {
    await serveAccount(page);
    await page.goto(linkTo(MICRO, { document: bookDocument(overTheLimits) }));
    await expect(page).toHaveURL(SITE_ORIGIN + SMALL, { timeout: 60_000 });
    await expect(page.locator("#formView")).toBeVisible({ timeout: 60_000 });
    await filled(page);
    await expect(page.locator("#booksImportStatus")).toContainText(
      "The company is over the micro-entity limits this year, or was last year, so this is the small company accounts form. If it was a micro-entity last year and this is its first year over the limits, it can still file micro-entity accounts: type its figures in the micro-entity accounts form.",
    );
    await expect(page.locator("#currentTurnover")).toHaveValue("2112500");
  });

  for (const [language, prefix, words] of [
    ["en", "", "The book shows no turnover, no costs and no change in reserves, so the dormant box is ticked"],
    ["cy", "/cy", "felly mae’r blwch segur wedi’i dicio"],
  ]) {
    test(`a book with no activity ticks the dormant box and says what to confirm (${language})`, async ({ page }) => {
      await serveAccount(page, { language });
      await page.goto(linkTo(MICRO, { document: bookDocument(noActivity) }).replace(MICRO, prefix + MICRO));
      await expect(page.locator("#booksImportStatus")).toContainText(words, { timeout: 60_000 });
      await expect(page.locator("#dormant")).toBeChecked();
      await expect(page.locator("#dormantFields")).toBeVisible();
    });
  }
});

test.describe("a book too long for an address, named by its id", () => {
  const at = (day) => `2026-12-${day}T10:00:00.000Z`;
  const withTurnoverOf = (amount) => (document) => {
    const sale = document.lines.find((line) => line.sourceJournalID === "sales");
    document.lines.push({ ...sale, entryNumber: "TXN-9998", documentReference: "INV-9998", amount, taxCode: "Z", taxRate: 0 });
  };
  const pagesRecord = (document, savedAt) => ({
    bookId: BOOK_ID,
    source: { product: "ltd" },
    book: document.book,
    lines: document.lines,
    savedAt,
  });

  async function keepInSubmitStore(page, document, receivedAt) {
    await page.goto(`${SITE_ORIGIN}/about.html`);
    await page.evaluate(
      async ({ bookId, book, receivedAt }) => {
        const store = await import("/lib/book-store.js");
        const now = Date.prototype.toISOString;
        Date.prototype.toISOString = () => receivedAt;
        await store.saveBook({ bookId, product: "ltd", book, source: "handoff" });
        Date.prototype.toISOString = now;
      },
      { bookId: BOOK_ID, book: document, receivedAt },
    );
  }

  test("comes from the account when the page's own services load last", async ({ page }) => {
    const document = bookDocument();
    await serveAccount(page, { accountBook: { zipBase64: await zipBase64Of(document), metadata: { updatedAt: at(20) } } });
    await page.route("**/lib/services/api-client.js", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await route.fallback();
    });
    await page.goto(linkTo(MICRO));
    await filled(page);
    await expect(page.locator("#currentFixedAssets")).toHaveValue("10800");
  });

  test("comes from the account", async ({ page }) => {
    const document = bookDocument();
    await serveAccount(page, { accountBook: { zipBase64: await zipBase64Of(document), metadata: { updatedAt: at(20) } } });
    await page.goto(linkTo(MICRO));
    await filled(page);
    await expect(page.locator("#currentFixedAssets")).toHaveValue("10800");
  });

  for (const [newest, days] of [
    ["the DIYA-GL pages' store", { pages: 22, submit: 20, account: 21 }],
    ["Submit's own store", { pages: 20, submit: 22, account: 21 }],
    ["the account", { pages: 20, submit: 21, account: 22 }],
  ]) {
    test(`takes the newest copy, here from ${newest}`, async ({ page }) => {
      const copies = { pages: bookDocument(withTurnoverOf(1000)), submit: bookDocument(withTurnoverOf(2000)) };
      const account = bookDocument(withTurnoverOf(3000));
      await serveAccount(page, {
        pagesBooks: [pagesRecord(copies.pages, at(days.pages))],
        accountBook: { zipBase64: await zipBase64Of(account), metadata: { updatedAt: at(days.account) } },
      });
      await keepInSubmitStore(page, copies.submit, at(days.submit));
      await page.goto(linkTo(SMALL));
      await filled(page);
      const turnover = { "the DIYA-GL pages' store": "113500", "Submit's own store": "114500", "the account": "115500" }[newest];
      await expect(page.locator("#currentTurnover")).toHaveValue(turnover);
    });
  }

  for (const place of ["the DIYA-GL pages' store", "Submit's own store", "the account"]) {
    test(`a later format is refused from ${place}`, async ({ page }) => {
      const document = bookDocument(laterFormat);
      const zip = new JSZip();
      const directory = path.join(process.cwd(), "mcp/test/fixtures/brickwork-pro-ltd-vat");
      const toml = fs.readFileSync(path.join(directory, "book.toml"), "utf8");
      zip.file("book.toml", toml.replace('defaultCurrency = "GBP"', 'defaultCurrency = "GBP"\n"diya-gl:formatVersion" = "diya-gl/9"'));
      zip.file("lines.jsonl", fs.readFileSync(path.join(directory, "lines.jsonl")));
      const zipBase64 = await zip.generateAsync({ type: "base64" });
      await serveAccount(page, {
        pagesBooks: place.includes("pages") ? [pagesRecord(document, at(22))] : [],
        accountBook: place === "the account" ? { zipBase64, metadata: { updatedAt: at(22) } } : undefined,
      });
      if (place.startsWith("Submit")) await keepInSubmitStore(page, document, at(22));
      await page.goto(linkTo(MICRO));
      await expect(page.locator("#handoffArrival")).toContainText(NOT_READ, { timeout: 60_000 });
    });
  }

  test("a book that is in no place says so, and an account that does not answer keeps the link for the next load", async ({ page }) => {
    await serveAccount(page);
    await page.goto(linkTo(MICRO));
    await expect(page.locator("#handoffArrival")).toContainText("is not in this browser and not in your account.", {
      timeout: 60_000,
    });

    await page.route(`**/api/v1/diya-gl/${BOOK_ID}/versions/latest`, (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
    );
    await page.goto("about:blank");
    await page.goto(linkTo(MICRO));
    await expect(page.locator("#handoffArrival")).toContainText("Load the page again to put them in.", { timeout: 60_000 });
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toContain(BOOK_ID);
  });
});

test.describe("the way to a bundle and back", () => {
  const seeBundles = (page) => page.getByRole("link", { name: "See the bundle that files this" });

  for (const [form, heading] of [
    [MICRO, "File micro-entity accounts"],
    [SMALL, "File small company accounts"],
  ]) {
    test(`${form}: a purchase through Stripe leads back to the same filled form, and no address holds the book`, async ({ page }) => {
      const { requests, bundles } = await serveAccount(page, { held: [] });
      const link = linkTo(form, { document: bookDocument() });
      await page.goto(link);
      await filled(page);
      await expect(page.locator("#handoffArrival")).toContainText("Your account has no bundle that files this.");
      await page.locator("#directorDateApproved").fill("2026-06-30");
      await page.locator("#goingConcernBasisYes").check();
      await page.locator("#currentFixedAssets").fill("10,801");
      const addCommitment = page.locator('[data-commitment-kind="capitalCommitments"] .commitment-add');
      await addCommitment.evaluate((button) => button.click());
      await page
        .locator('[data-commitment-kind="capitalCommitments"] [data-commitment-field="description"]')
        .nth(1)
        .evaluate((box) => {
          box.value = "A new lathe";
        });
      await page.locator("#statementMembersNotRequiredAudit").check();
      const left = { ...(await answers(page)), statementMembersNotRequiredAudit: false };

      await seeBundles(page).click();
      await expect(page).toHaveURL(`${SITE_ORIGIN}/bundles.html?next=${encodeURIComponent(form)}`);
      await expect(page.locator("#nextFormNeeds")).toHaveText(
        `“${heading}” needs one of these bundles: Resident Ltd, Resident Pro, Resident Tax Agent. Get one below, and the way back to your form shows here.`,
      );
      const subscribe = page.locator('button[data-bundle-id="resident-ltd"][data-interval="annual"]');
      await expect(subscribe).toBeEnabled();
      bundles.push(HELD("resident-ltd", { stripeSubscriptionId: "sub_1" }));
      await subscribe.click();
      await expect(page.locator("#continueToFormLink")).toHaveText(`Continue to ${heading}`);
      await expect(page.locator("#nextFormNeeds")).toHaveCount(0);
      await page.locator("#continueToFormLink").click();

      await expect(page.locator("#formView")).toBeVisible({ timeout: 60_000 });
      await expect(page.locator("#statusMessagesContainer")).toContainText(
        "Your answers are back in the form. Check them and tick the statements again, then file.",
      );
      const back = await answers(page);
      expect(Object.values(back)).toEqual(Object.values(left));
      expect(back.currentFixedAssets).toBe("10,801");
      const again = "Tick each statement again. You make them for this filing, so they do not come back with your other answers.";
      await expect(page.locator("#statementsAgain")).toHaveText(again);
      await expect(page.locator("#statementMembersNotRequiredAudit")).toHaveAccessibleDescription(again);
      await page.evaluate(() => document.getElementById("changeCompanyLink").click());
      await expect(page.locator("#statementsAgain")).toHaveCount(0);
      expect(await page.evaluate(() => sessionStorage.getItem("bundleTripForm"))).toBeNull();
      const carried = new URL(link).hash.slice(0, 200);
      expect(requests.filter((request) => request.includes("bookDeflated") || request.includes(carried.slice(7)))).toEqual([]);
    });
  }

  test("the Company Tax form comes back from Bundles as it was, with the statements and the declaration to tick again", async ({
    page,
  }) => {
    const { requests, bundles } = await serveAccount(page, { held: [] });
    const link = linkTo(CT600, { document: bookDocument() });
    await page.goto(link);
    await filled(page);
    await expect(page.locator("#handoffArrival")).toContainText("Your account has no bundle that files this.");
    await page.locator("#utr").fill("8596148860");
    await page.locator("#microCurrentFixedAssets").fill("10801");
    await page.locator("#loansMadeYes").check();
    await page.locator("#loanName1").fill("Mike Brown");
    await page.locator("#loanAmount1").fill("15000");
    await page.locator("#statementDirectorsResponsibilities").check();
    await page.locator("#declarationAccepted").check();
    const worked = await page.locator("#workedTax").innerText();
    const left = { ...(await answers(page)), statementDirectorsResponsibilities: false, declarationAccepted: false };

    await seeBundles(page).click();
    await expect(page).toHaveURL(`${SITE_ORIGIN}/bundles.html?next=${encodeURIComponent(CT600)}`);
    await expect(page.locator("#nextFormNeeds")).toBeVisible();
    const subscribe = page.locator('button[data-bundle-id="resident-ltd"][data-interval="annual"]');
    await expect(subscribe).toBeEnabled();
    bundles.push(HELD("resident-ltd", { stripeSubscriptionId: "sub_1" }));
    await subscribe.click();
    await page.locator("#continueToFormLink").click();

    await expect(page.locator("#statusMessagesContainer")).toContainText(
      "Your answers are back. Check them, tick the statements and the declaration, then preview.",
      { timeout: 60_000 },
    );
    expect(await answers(page)).toEqual(left);
    expect(await page.locator("#workedTax").innerText()).toBe(worked);
    await expect(page.locator("#statementsAgain")).toBeVisible();
    await expect(page.locator("#draftRestore")).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem("bundleTripForm"))).toBeNull();
    const carried = new URL(link).hash.slice(7, 200);
    expect(requests.filter((request) => request.includes("bookDeflated") || request.includes(carried))).toEqual([]);
  });

  test("a person who is not signed in signs in, and the form then fills", async ({ page }) => {
    await serveAccount(page, { signedIn: false });
    await page.goto(linkTo(MICRO, { document: bookDocument() }));
    await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText("Accounts for 1 April 2025 to 31 March 2026.");
    await expect(page.locator("#handoffArrival .handoff-arrival-next")).toHaveText("Sign in to check and file them.");
    expect(await page.evaluate(() => sessionStorage.getItem("postLoginRedirect"))).toBe(MICRO);
    await page.evaluate(() => {
      localStorage.setItem("cognitoIdToken", "mock-id-token");
      localStorage.setItem("userInfo", JSON.stringify({ sub: "user1" }));
    });
    await page.goto(SITE_ORIGIN + MICRO);
    await filled(page);
  });

  test("another person who signs in in the same tab does not get the form", async ({ page }) => {
    await serveAccount(page, { held: [] });
    await page.goto(linkTo(MICRO, { document: bookDocument() }));
    await filled(page);
    await seeBundles(page).click();
    await expect(page).toHaveURL(/bundles\.html/);
    await page.addInitScript(() => localStorage.setItem("userInfo", JSON.stringify({ sub: "user2" })));
    await page.goto(SITE_ORIGIN + MICRO);
    await expect(page.locator("#companyView")).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(page.locator("#companyNumber")).toHaveValue("");
  });

  for (const language of ["en", "cy"]) {
    for (const width of [1440, 390, 320]) {
      for (const scheme of ["light", "dark"]) {
        test(`the form and the Bundles page pass axe and fit at ${width} px in ${scheme} (${language})`, async ({ page }) => {
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
          await serveAccount(page, { held: [], language });
          const prefix = language === "cy" ? "/cy" : "";
          const look = async (name, at) => {
            await declineConsent(page);
            expect(await axeViolations(page)).toEqual([]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
            await page.evaluate((id) => (id ? document.getElementById(id).scrollIntoView({ block: "center" }) : window.scrollTo(0, 0)), at);
            await page.screenshot({ path: `${SCREENSHOT_DIR}/${name}-${language}-${width}-${scheme}.png` });
          };
          await page.goto(linkTo(MICRO, { document: bookDocument() }).replace(MICRO, prefix + MICRO));
          await expect(page.locator("#handoffArrivalBundles")).toBeVisible({ timeout: 60_000 });
          await look("form");
          await page.locator("#handoffArrivalBundles").click();
          await expect(page.locator("#nextFormNeeds")).toBeVisible();
          await look("bundles");
          await page.goto(SITE_ORIGIN + prefix + MICRO);
          await expect(page.locator("#statementsAgain")).toBeVisible({ timeout: 60_000 });
          await look("statements", "statementsAgain");
          await page.goto("about:blank");
          await page.goto(linkTo(MICRO, { document: bookDocument(saleOf(20_000_000)) }).replace(MICRO, prefix + MICRO));
          await expect(page.locator("#handoffArrival")).toBeVisible({ timeout: 60_000 });
          await expect(page.locator("#handoffArrival .handoff-arrival-next")).toBeVisible();
          await look("larger");
          await page.goto("about:blank");
          await page.goto(linkTo(CT600, { document: bookDocument() }).replace(CT600, prefix + CT600));
          await expect(page.locator("#handoffArrivalBundles")).toBeVisible({ timeout: 60_000 });
          await look("tax");
          await page.locator("#handoffArrivalBundles").click();
          await expect(page.locator("#nextFormNeeds")).toBeVisible();
          await page.goto(SITE_ORIGIN + prefix + CT600);
          await expect(page.locator("#statementsAgain")).toBeVisible({ timeout: 60_000 });
          await look("tax-back");
          await look("tax-statements", "statementsAgain");
        });
      }
    }
  }
});
