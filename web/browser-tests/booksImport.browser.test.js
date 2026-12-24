// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/booksImport.browser.test.js
// The "Fill from your records" card on the VAT return, the ITSA quarterly update and the ITSA annual
// submission pages: a DIYA-GL book dropped or chosen is read in the browser and fills the form
// from the figures the package's own derivations answer for the period the form names. The books
// are the example books the diya-gl package's tests use, zipped here the way the diya-gl page
// exports them.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { readBookSource, writeDiyaGlZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";
import { loadTaxDataForBook, savePackageZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { sampleBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-sample-book.js";
import { canonicalBookToml, canonicalLinesJsonl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-canonical.js";
import { stampV4 } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-v4.js";
import { deriveItsaQuarterlyUpdate, deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { FILLED_BOXES as VAT_BOX_IDS, longDateText, vatBoxText } from "./vatBoxesFromRecords.js";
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
import { PEOPLE, registerCompany, REGISTER_COMPANY_NUMBERS } from "@app/http-simulator/fixtures/register.js";
import { createSession, openBook } from "../../mcp/lib/book-tools.js";
import { prepareCompanyTaxReturn, prepareMicroEntityAccounts, prepareSmallCompanyAccounts } from "../../mcp/lib/handoff-tools.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

// The book's company, and a second company of the register that a file of the first does not match.
const PRECISION = registerCompany(REGISTER_COMPANY_NUMBERS[6]);
const JOINERY = registerCompany(REGISTER_COMPANY_NUMBERS[0]);

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const BOOKS_DIR = path.join(process.cwd(), "mcp/test/fixtures");
const VAT_URL = "http://localhost:3000/hmrc/vat/submitVat.html";
const SAMPLE_MARKER = "diya-gl:sample";
const SAMPLE = { scenario: "marlow-joinery", asOf: "2026-06-30" };
const QUARTERLY_URL = "http://localhost:3000/hmrc/itsa/selfEmploymentPeriod.html";
const ANNUAL_URL = "http://localhost:3000/hmrc/itsa/annualSubmission.html";
const UK_PROPERTY_PERIOD_URL = "http://localhost:3000/hmrc/itsa/ukPropertyPeriod.html";
const UK_PROPERTY_ANNUAL_URL = "http://localhost:3000/hmrc/itsa/ukPropertyAnnualSubmission.html";

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

async function zippedBook(directory) {
  const zip = new JSZip();
  zip.file("book.toml", fs.readFileSync(path.join(BOOKS_DIR, directory, "book.toml")));
  zip.file("lines.jsonl", fs.readFileSync(path.join(BOOKS_DIR, directory, "lines.jsonl")));
  return zip.generateAsync({ type: "nodebuffer" });
}

// The BrickWork Pro Ltd example as a v3 DIYA-GL book: its format stated, the member's nominal value,
// and the fields v3 adds, an account's class, summary concept and Welsh label and the register of filings.
async function zippedV3Book() {
  const directory = path.join(BOOKS_DIR, "brickwork-pro-ltd-vat");
  const toml =
    fs
      .readFileSync(path.join(directory, "book.toml"), "utf8")
      .replace('defaultCurrency = "GBP"', 'defaultCurrency = "GBP"\n"diya-gl:formatVersion" = "diya-gl/3"')
      .replace("shares = 100\nacquiredDate", "shares = 100\nnominalValue = 1\nacquiredDate")
      .replace(
        '[accounts.sales."4000"]\n',
        '[accounts.sales."4000"]\n"diya-gl:accountClass" = "income"\n"diya-gl:summaryConcept" = "TurnoverRevenue"\n"diya-gl:labels" = { cy = "Gwerthiant" }\n',
      ) + '\n[["diya-gl:filings"]]\nkind = "vat"\nperiodStart = 2025-04-01\nperiodEnd = 2025-06-30\nfiledDate = 2025-08-01\n';
  expect(toml).toContain('"diya-gl:formatVersion" = "diya-gl/3"');
  const zip = new JSZip();
  zip.file("book.toml", toml);
  zip.file("lines.jsonl", fs.readFileSync(path.join(directory, "lines.jsonl")));
  return zip.generateAsync({ type: "nodebuffer" });
}

// A test account's bundles carry the synthetic qualifier, which puts the pages in synthetic mode.
const SYNTHETIC_BUNDLES = [{ bundleId: "test", qualifiers: { synthetic: true } }];

async function serveRealSite(page, { synthetic = false } = {}) {
  await page.addInitScript((email) => {
    try {
      localStorage.setItem("cognitoIdToken", "mock-id-token");
      localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email }));
    } catch {}
  }, PEOPLE.owenPrys.email);

  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname === "/api/v1/bundle") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ bundles: synthetic ? SYNTHETIC_BUNDLES : [], tokensRemaining: 0 }),
      });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      return;
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    const filePath = path.join(PUBLIC_ROOT, pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      await route.fulfill({ status: 200, contentType: CONTENT_TYPES[ext] || "application/octet-stream", body: fs.readFileSync(filePath) });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
}

async function openPage(page, url, { synthetic = false } = {}) {
  await serveRealSite(page, { synthetic });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#booksImportFile")).toBeAttached();
}

// A sample DIYA-GL book as the engine makes it, as on asOf: book.toml carries the "diya-gl:sample" table.
async function zippedSampleBook(scenario, asOf) {
  const rateData = await loadTaxDataForBook(sampleBook(scenario, asOf).book);
  const { book, lines } = sampleBook(scenario, asOf, rateData);
  const zip = new JSZip();
  zip.file("book.toml", canonicalBookToml(stampV4(book)));
  zip.file("lines.jsonl", canonicalLinesJsonl(lines, stampV4(book)));
  return zip.generateAsync({ type: "nodebuffer" });
}

const sampleRefusalFor = (file) =>
  `The figures from ${file} come from a sample DIYA-GL book, so they are not filled: a sample book files only in a test ` +
  "account's synthetic mode. Nothing filled.";

async function dropFile(page, name, buffer) {
  await page.evaluate(
    ({ name, base64 }) => {
      const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], name, { type: "application/zip" }));
      document
        .getElementById("booksImportDrop")
        .dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
    },
    { name, base64: buffer.toString("base64") },
  );
}

async function chooseFile(page, name, buffer, mimeType = "application/zip") {
  await page.locator("#booksImportFile").setInputFiles({ name, mimeType, buffer });
}

test.describe("books import on the VAT return page", () => {
  test("fills the nine boxes for the period end on the form from a dropped diya-gl zip", async ({ page }) => {
    await openPage(page, VAT_URL);
    await page.locator("#periodEnd").fill("2026-03-31");
    const bytes = [...(await zippedBook("brickwork-pro-ltd-vat"))];

    await page.evaluate(async (zipBytes) => {
      const file = new File([new Uint8Array(zipBytes)], "brickwork.diya-gl.zip", { type: "application/zip" });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      document
        .getElementById("booksImportDrop")
        .dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }, bytes);

    await expect(page.locator("#booksImportStatus")).toContainText(
      "Filled the nine boxes from brickwork.diya-gl.zip for the period 1 January 2026 to 31 March 2026.",
    );
    await expect(page.locator("#vatDueSales")).toHaveValue("5,760.00");
    await expect(page.locator("#vatDueAcquisitions")).toHaveValue("0.00");
    await expect(page.locator("#totalVatDue")).toHaveValue("5,760.00");
    await expect(page.locator("#vatReclaimedCurrPeriod")).toHaveValue("2,679.00");
    await expect(page.locator("#netVatDue")).toHaveValue("3,081.00");
    await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("28,800");
    await expect(page.locator("#totalValuePurchasesExVAT")).toHaveValue("13,395");
    await expect(page.locator("#totalValueGoodsSuppliedExVAT")).toHaveValue("0");
    await expect(page.locator("#totalAcquisitionsExVAT")).toHaveValue("0");
    await expect(page.locator("#periodStart")).toHaveValue("2026-01-01");
  });

  test("fills the nine boxes from a dropped v3 DIYA-GL book as from the same book in v2", async ({ page }) => {
    await openPage(page, VAT_URL);
    await page.locator("#periodEnd").fill("2026-03-31");
    const bytes = [...(await zippedV3Book())];

    await page.evaluate(async (zipBytes) => {
      const file = new File([new Uint8Array(zipBytes)], "brickwork-v3.diya-gl.zip", { type: "application/zip" });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      document
        .getElementById("booksImportDrop")
        .dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }, bytes);

    await expect(page.locator("#booksImportStatus")).toContainText(
      "Filled the nine boxes from brickwork-v3.diya-gl.zip for the period 1 January 2026 to 31 March 2026.",
      { timeout: 60_000 },
    );
    await expect(page.locator("#vatDueSales")).toHaveValue("5,760.00");
    await expect(page.locator("#vatReclaimedCurrPeriod")).toHaveValue("2,679.00");
    await expect(page.locator("#netVatDue")).toHaveValue("3,081.00");
    await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("28,800");
    await expect(page.locator("#totalValuePurchasesExVAT")).toHaveValue("13,395");
  });

  test("a period end the book does not carry names the periods the book covers and fills nothing", async ({ page }) => {
    await openPage(page, VAT_URL);
    await page.locator("#periodEnd").fill("2024-06-30");

    await chooseFile(page, "brickwork.diya-gl.zip", await zippedBook("brickwork-pro-ltd-vat"));

    const status = page.locator("#booksImportStatus");
    await expect(status).toContainText("This DIYA-GL book has no VAT period that ends on 30 June 2024.");
    await expect(status).toContainText("Its VAT periods end on a month end from 30 April 2025 to 30 June 2026. Nothing filled.");
    await expect(page.locator("#vatDueSales")).toHaveValue("");
  });

  test("a book chosen before the period asks for the period, then fills once it is entered", async ({ page }) => {
    await openPage(page, VAT_URL);

    await chooseFile(page, "brickwork.diya-gl.zip", await zippedBook("brickwork-pro-ltd-vat"));
    const status = page.locator("#booksImportStatus");
    await expect(status).toContainText("Choose the VAT period first");
    await expect(status).toContainText("This book covers VAT periods that end on a month end from 30 April 2025 to 30 June 2026.");

    await page.locator("#periodEnd").fill("2025-12-31");
    await page.locator("#periodEnd").dispatchEvent("change");

    await expect(status).toContainText("Filled the nine boxes");
    await expect(page.locator("#vatDueSales")).not.toHaveValue("");
    await expect(page.locator("#periodStart")).toHaveValue("2025-10-01");
  });

  test("a self-employed book fills the nine boxes the derivation answers", async ({ page }) => {
    const bytes = await zippedBook("brickwork-pro-se-vat");
    const source = await readInTestProcess("se.diya-gl.zip", bytes);
    await openPage(page, VAT_URL);
    await page.locator("#periodEnd").fill("2026-03-31");

    await chooseFile(page, "se.diya-gl.zip", bytes);

    await expect(page.locator("#booksImportStatus")).toContainText(
      "Filled the nine boxes from se.diya-gl.zip for the period 1 January 2026 to 31 March 2026.",
    );
    await expectVatBoxesEqualDerivation(page, source, "2026-03-31");
  });

  test("a legacy .xls workbook is refused with the reason", async ({ page }) => {
    await openPage(page, VAT_URL);
    const oleHeader = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);

    await chooseFile(page, "old.xls", oleHeader, "application/vnd.ms-excel");

    await expect(page.locator("#booksImportStatus")).toContainText("Could not import old.xls:");
    await expect(page.locator("#booksImportStatus")).toContainText(".xls");
  });

  test("a package zip missing files from the template is refused naming the files", async ({ page }) => {
    await openPage(page, VAT_URL);
    const zip = new JSZip();
    const exampleDirectory = path.join(BOOKS_DIR, "finance/ltd-example");
    for (const name of fs.readdirSync(exampleDirectory)) zip.file(name, fs.readFileSync(path.join(exampleDirectory, name)));

    await chooseFile(page, "package.zip", await zip.generateAsync({ type: "nodebuffer" }));

    await expect(page.locator("#booksImportStatus")).toContainText("Could not import package.zip:");
    await expect(page.locator("#booksImportStatus")).toContainText("Vatreturns.xlsx");
  });
});

test.describe("a sample DIYA-GL book chosen or dropped on the card", () => {
  test("a chosen sample book is refused on the VAT return of an account outside synthetic mode", async ({ page }) => {
    await openPage(page, VAT_URL);
    await page.locator("#periodEnd").fill("2026-06-30");
    await chooseFile(page, "marlow.diya-gl.zip", await zippedSampleBook("marlow-joinery", "2026-06-30"));

    await expect(page.locator("#booksImportStatus")).toHaveText(sampleRefusalFor("marlow.diya-gl.zip"));
    await expect(page.locator("#vatDueSales")).toHaveValue("");
    await page.locator("#periodEnd").fill("2026-03-31");
    await page.locator("#periodEnd").dispatchEvent("change");
    await expect(page.locator("#vatDueSales")).toHaveValue("");
  });

  test("a chosen sample book fills the VAT return of a test account in synthetic mode", async ({ page }) => {
    await openPage(page, VAT_URL, { synthetic: true });
    await page.locator("#periodEnd").fill("2026-06-30");
    await chooseFile(page, "marlow.diya-gl.zip", await zippedSampleBook("marlow-joinery", "2026-06-30"));

    await expect(page.locator("#booksImportStatus")).toContainText(
      "Filled the nine boxes from marlow.diya-gl.zip for the period 1 April 2026 to 30 June 2026.",
    );
    await expect(page.locator("#vatDueSales")).not.toHaveValue("");
  });

  test("a dropped sample book is refused on the VAT return outside synthetic mode", async ({ page }) => {
    const sample = await zippedSampleBook("marlow-joinery", "2026-06-30");
    await openPage(page, VAT_URL);
    await page.locator("#periodEnd").fill("2026-06-30");
    await dropFile(page, "marlow.diya-gl.zip", sample);
    await expect(page.locator("#booksImportStatus")).toHaveText(sampleRefusalFor("marlow.diya-gl.zip"));
    await expect(page.locator("#vatDueSales")).toHaveValue("");
  });

  test("a dropped sample book fills the VAT return in synthetic mode", async ({ page }) => {
    await openPage(page, VAT_URL, { synthetic: true });
    await page.locator("#periodEnd").fill("2026-06-30");
    await dropFile(page, "marlow.diya-gl.zip", await zippedSampleBook("marlow-joinery", "2026-06-30"));
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes from marlow.diya-gl.zip");
  });

  test("a sample self-employed book is refused on the quarterly update outside synthetic mode and fills in it", async ({ browser }) => {
    const sample = await zippedSampleBook("priya-shah-photography", "2026-07-05");
    for (const synthetic of [false, true]) {
      const page = await browser.newPage();
      await openPage(page, QUARTERLY_URL, { synthetic });
      await page.locator("#taxYear").selectOption("2026-27");
      await page.locator("#periodEndDate").fill("2026-07-05");
      await chooseFile(page, "priya.diya-gl.zip", sample);
      if (synthetic) {
        await expect(page.locator("#booksImportStatus")).toContainText("from priya.diya-gl.zip for the period ending 5 July 2026.");
        await expect(page.locator("#turnover")).not.toHaveValue("0");
      } else {
        await expect(page.locator("#booksImportStatus")).toHaveText(sampleRefusalFor("priya.diya-gl.zip"));
        await expect(page.locator("#turnover")).toHaveValue("0");
      }
      await page.close();
    }
  });
});

test.describe("a sample DIYA-GL book on the company forms and from Google Drive", () => {
  test("a sample company book is refused on the micro-entity accounts form outside synthetic mode", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    await chooseFile(page, "marlow.diya-gl.zip", await zippedSampleBook("marlow-joinery", "2027-03-31"));
    await expect(page.locator("#booksImportStatus")).toHaveText(sampleRefusalFor("marlow.diya-gl.zip"));
    await expect(page.locator("#periodEnd")).toHaveValue("");
  });

  test("a sample company book fills the micro-entity accounts form in synthetic mode", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number, {}, { synthetic: true });
    await chooseFile(page, "marlow.diya-gl.zip", await zippedSampleBook("marlow-joinery", "2027-03-31"));
    await expect(page.locator("#booksImportStatus")).toContainText(
      "from marlow.diya-gl.zip for the period 1 April 2026 to 31 March 2027.",
      { timeout: 60_000 },
    );
    await expect(page.locator("#periodEnd")).toHaveValue("2027-03-31");
  });

  test("a sample company book is refused on the Company Tax Return outside synthetic mode", async ({ page }) => {
    await openAccountsPage(page, CT600_URL, PRECISION.number);
    await chooseFile(page, "marlow.diya-gl.zip", await zippedSampleBook("marlow-joinery", "2027-03-31"));
    await expect(page.locator("#booksImportStatus")).toHaveText(sampleRefusalFor("marlow.diya-gl.zip"));
    await expect(page.locator("#periodEnd")).toHaveValue("");
  });

  test("a sample company book fills the Company Tax Return in synthetic mode", async ({ page }) => {
    await openAccountsPage(page, CT600_URL, PRECISION.number, {}, { synthetic: true });
    await chooseFile(page, "marlow.diya-gl.zip", await zippedSampleBook("marlow-joinery", "2027-03-31"));
    await expect(page.locator("#booksImportStatus")).toContainText(
      "from marlow.diya-gl.zip for the period 1 April 2026 to 31 March 2027.",
      { timeout: 60_000 },
    );
    await expect(page.locator("#periodEnd")).toHaveValue("2027-03-31");
  });

  test("a sample book picked from Google Drive is refused outside synthetic mode and fills in it", async ({ browser }) => {
    const sample = await zippedSampleBook("marlow-joinery", "2026-06-30");
    for (const synthetic of [false, true]) {
      const page = await browser.newPage();
      await withFakeGoogleIdentity(page);
      await withFakeGooglePicker(page, { id: "picked-1", name: "marlow.diya-gl.zip", mimeType: "application/zip" });
      await openPageWithDriveConfig(page, VAT_URL, DRIVE_ENV, sample, { synthetic });
      await page.locator("#periodEnd").fill("2026-06-30");
      await page.locator("#booksImportDrive").click();
      if (synthetic) {
        await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes from marlow.diya-gl.zip");
      } else {
        await expect(page.locator("#booksImportStatus")).toHaveText(sampleRefusalFor("marlow.diya-gl.zip"));
        await expect(page.locator("#vatDueSales")).toHaveValue("");
      }
      await page.close();
    }
  });
});

test.describe("books import on the ITSA quarterly update page", () => {
  test("fills the period summary, itemised expenses included, for the period end on the form", async ({ page }) => {
    await openPage(page, QUARTERLY_URL);
    await page.locator("#taxYear").selectOption("2025-26");
    await page.locator("#periodEndDate").fill("2025-07-05");

    await chooseFile(page, "brickwork-se.diya-gl.zip", await zippedBook("brickwork-pro-se-vat"));

    await expect(page.locator("#booksImportStatus")).toContainText(
      "Filled 11 figures from brickwork-se.diya-gl.zip for the period ending 5 July 2025.",
    );
    await expect(page.locator("#booksImportStatus")).not.toContainText("The form has no field");
    await expect(page.locator("#booksImportStatus")).not.toContainText("Disallowable");
    await expect(page.locator("#booksImportStatus")).not.toContainText("adminCosts");
    await expect(page.locator("#depreciationDisallowable")).toHaveValue("300");
    await expect(page.locator("#adminCostsDisallowable")).toHaveValue("");
    await expect(page.locator("#depreciation")).toHaveValue("300");
    await expect(page.locator("#adminCosts")).toHaveValue("360");
    await expect(page.locator("#consolidatedExpenses")).toHaveValue("");
    await expect(page.locator("#turnover")).toHaveValue("28050");
    await expect(page.locator("#otherIncome")).toHaveValue("0");
    await expect(page.locator("#costOfGoods")).toHaveValue("6825");
    await expect(page.locator("#otherExpenses")).toHaveValue("1800");
    await expect(page.locator("#periodStartDate")).toHaveValue("2025-04-06");
  });

  test("shows every expense box the book has no figure for as blank, counts only figures above nil and hides an empty disallowable section", async ({
    page,
  }) => {
    const workbook = fs.readFileSync(path.join(process.cwd(), "videos/fixtures/diya-gl-taxi-driver.xlsx"));
    const source = await readInTestProcess("taxi-driver.xlsx", workbook);
    const derived = await deriveItsaQuarterlyUpdate(source.book, source.lines, {});
    const period = derived.periods.find((candidate) => candidate.periodIncome.turnover > 0);
    expect(Object.values(period.periodDisallowableExpenses ?? {}).filter((figure) => figure !== 0)).toEqual([]);
    const expected = [period.periodIncome.turnover, period.periodIncome.other ?? 0, ...Object.values(period.periodExpenses)].filter(
      (figure) => figure !== 0,
    ).length;
    await openPage(page, QUARTERLY_URL);
    await page.locator("#taxYear").selectOption(derived.taxYear);
    await page.locator("#periodEndDate").fill(period.periodDates.periodEndDate);

    await chooseFile(page, "taxi-driver.xlsx", workbook, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    await expect(page.locator("#booksImportStatus")).toContainText(`Filled ${expected} figure`);
    for (const { id } of await page.evaluate(() => window.selfEmploymentExpenses.ITEMISED_FIELDS)) {
      const figure = period.periodExpenses[id];
      await expect(page.locator(`#${id}`), id).toHaveValue(typeof figure === "number" && figure !== 0 ? String(figure) : "");
    }
    await expect(page.locator("#disallowableExpenses")).toBeHidden();

    await page.locator("#adminCosts").fill("12");
    await expect(page.locator("#disallowableExpenses")).toBeVisible();
  });

  test("the period body carries the itemised expenses, or the total alone, never both", async ({ page }) => {
    await openPage(page, QUARTERLY_URL);
    await page.locator("#taxYear").selectOption("2025-26");
    await page.locator("#periodEndDate").fill("2025-07-05");
    await chooseFile(page, "brickwork-se.diya-gl.zip", await zippedBook("brickwork-pro-se-vat"));
    await expect(page.locator("#adminCosts")).toHaveValue("360");

    const itemised = await page.evaluate(() =>
      readPeriodData(Object.fromEntries([...document.querySelectorAll("input")].map((i) => [i.id, i.value]))),
    );
    expect(itemised.periodExpenses).toMatchObject({ costOfGoods: 6825, adminCosts: 360, depreciation: 300, otherExpenses: 1800 });
    expect(itemised.periodExpenses).not.toHaveProperty("consolidatedExpenses");
    expect(itemised.periodDisallowableExpenses).toEqual({ depreciationDisallowable: 300 });

    const problem = await page.evaluate(() => {
      document.getElementById("consolidatedExpenses").value = "9000";
      try {
        readPeriodData(Object.fromEntries([...document.querySelectorAll("input")].map((i) => [i.id, i.value])));
        return null;
      } catch (error) {
        return error.message;
      }
    });
    expect(problem).toContain("not both");

    await page.evaluate(() => {
      window.selfEmploymentExpenses.ITEMISED_FIELDS.forEach(({ id }) => (document.getElementById(id).value = "0"));
    });
    const disallowableProblem = await page.evaluate(() => {
      try {
        readPeriodData(Object.fromEntries([...document.querySelectorAll("input")].map((i) => [i.id, i.value])));
        return null;
      } catch (error) {
        return error.message;
      }
    });
    expect(disallowableProblem).toContain("disallowable expenses go with the itemised expenses");

    await page.evaluate(() => {
      window.selfEmploymentExpenses.DISALLOWABLE_IDS.forEach((id) => (document.getElementById(id).value = ""));
    });
    const total = await page.evaluate(() =>
      readPeriodData(Object.fromEntries([...document.querySelectorAll("input")].map((i) => [i.id, i.value]))),
    );
    expect(total.periodExpenses).toEqual({ consolidatedExpenses: 9000 });
    expect(total.periodDisallowableExpenses).toEqual({});
  });

  test("a period end the book does not carry names the period ends the book covers and fills nothing", async ({ page }) => {
    await openPage(page, QUARTERLY_URL);
    await page.locator("#taxYear").selectOption("2025-26");
    await page.locator("#periodEndDate").fill("2025-08-31");

    await chooseFile(page, "brickwork-se.diya-gl.zip", await zippedBook("brickwork-pro-se-vat"));

    await expect(page.locator("#booksImportStatus")).toContainText("No period in brickwork-se.diya-gl.zip ends on 31 August 2025.");
    await expect(page.locator("#booksImportStatus")).toContainText("5 July 2025, 5 October 2025, 5 January 2026");
    await expect(page.locator("#turnover")).toHaveValue("0");
  });

  test("a book for another tax year than the form is refused", async ({ page }) => {
    await openPage(page, QUARTERLY_URL);
    await page.locator("#taxYear").selectOption("2024-25");
    await page.locator("#periodEndDate").fill("2025-07-05");

    await chooseFile(page, "brickwork-se.diya-gl.zip", await zippedBook("brickwork-pro-se-vat"));

    await expect(page.locator("#booksImportStatus")).toHaveText(
      "brickwork-se.diya-gl.zip is for 2025-26; this form is for 2024-25. Nothing filled.",
    );
    await expect(page.locator("#turnover")).toHaveValue("0");
  });
});

test.describe("books import on the ITSA annual submission page", () => {
  async function openEditForm(page, taxYear) {
    await openPage(page, ANNUAL_URL);
    await page.evaluate((year) => {
      loadedTaxYear = year;
      document.getElementById("loadCriteriaForm").style.display = "none";
      document.getElementById("annualEditForm").style.display = "block";
    }, taxYear);
  }

  test("fills the allowances from a book for the loaded tax year", async ({ page }) => {
    await openEditForm(page, "2025-26");

    await chooseFile(page, "brickwork-se.diya-gl.zip", await zippedBook("brickwork-pro-se-vat"));

    await expect(page.locator("#booksImportStatus")).toContainText("from brickwork-se.diya-gl.zip for 2025-26.");
    await expect(page.locator("#allowanceTypeItemised")).toBeChecked();
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("12000");
    await expect(page.locator("#annualInvestmentAllowance")).toBeEnabled();
  });

  test("a book for another tax year than the loaded one fills nothing", async ({ page }) => {
    await openEditForm(page, "2024-25");

    await chooseFile(page, "brickwork-se.diya-gl.zip", await zippedBook("brickwork-pro-se-vat"));

    await expect(page.locator("#booksImportStatus")).toHaveText(
      "brickwork-se.diya-gl.zip is for 2025-26; this form is for 2024-25. Nothing imported.",
    );
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("0");
  });

  test("a company book is named as the wrong kind of book", async ({ page }) => {
    await openEditForm(page, "2025-26");

    await chooseFile(page, "company.diya-gl.zip", await zippedBook("brickwork-pro-ltd-vat"));

    await expect(page.locator("#booksImportStatus")).toContainText("Could not import company.diya-gl.zip:");
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("0");
  });
});

test.describe("books import on the UK property period page", () => {
  test("fills the rental income and expense fields for the period dates", async ({ page }) => {
    await openPage(page, UK_PROPERTY_PERIOD_URL);
    await page.locator("#fromDate").fill("2025-04-06");
    await page.locator("#toDate").fill("2025-07-05");

    await chooseFile(page, "landlord.diya-gl.zip", await zippedBook("landlord-uk-property"));

    await expect(page.locator("#booksImportStatus")).toHaveText(
      "Filled 6 figures from landlord.diya-gl.zip for the period 6 April 2025 to 5 July 2025. Check them, then submit.",
    );
    await expect(page.locator("#premiumsOfLeaseGrant")).toHaveValue("500");
    await expect(page.locator("#professionalFees")).toHaveValue("120");
    await expect(page.locator("#periodAmount")).toHaveValue("2000");
    await expect(page.locator("#otherIncome")).toHaveValue("75.50");
    await expect(page.locator("#repairsAndMaintenance")).toHaveValue("450.25");
    await expect(page.locator("#otherExpenses")).toHaveValue("15");
  });

  test("fills all thirteen income and expense fields a book can supply", async ({ page }) => {
    await openPage(page, UK_PROPERTY_PERIOD_URL);
    await page.locator("#fromDate").fill("2025-04-06");
    await page.locator("#toDate").fill("2025-07-05");

    await chooseFile(page, "landlord.diya-gl.zip", await zippedBook("landlord-uk-property-period-all-fields"));

    await expect(page.locator("#booksImportStatus")).toHaveText(
      "Filled 13 figures from landlord.diya-gl.zip for the period 6 April 2025 to 5 July 2025. Check them, then submit.",
    );
    const expected = {
      periodAmount: "100",
      premiumsOfLeaseGrant: "200",
      reversePremiums: "300",
      otherIncome: "400",
      taxDeducted: "500",
      repairsAndMaintenance: "10",
      otherExpenses: "20",
      premisesRunningCosts: "30",
      financialCosts: "40",
      professionalFees: "50",
      costOfServices: "60",
      residentialFinancialCost: "70",
      travelCosts: "80",
    };
    for (const [id, value] of Object.entries(expected)) await expect(page.locator(`#${id}`), id).toHaveValue(value);
    await expect(page.locator("#expenseBasisItemised")).toBeChecked();
    await expect(page.locator("#consolidatedExpenses")).toHaveValue("");
  });

  test("a book with one total of expenses chooses the total", async ({ page }) => {
    await openPage(page, UK_PROPERTY_PERIOD_URL);
    await page.locator("#fromDate").fill("2025-04-06");
    await page.locator("#toDate").fill("2025-07-05");

    await chooseFile(page, "landlord.diya-gl.zip", await zippedBook("landlord-uk-property-period-total-expenses"));

    await expect(page.locator("#expenseBasisTotal")).toBeChecked();
    await expect(page.locator("#consolidatedExpenses")).toHaveValue("10");
    await expect(page.locator("#repairsAndMaintenance")).toBeDisabled();
  });

  test("a book chosen before the dates asks for them, then fills once they are entered", async ({ page }) => {
    await openPage(page, UK_PROPERTY_PERIOD_URL);

    await chooseFile(page, "landlord.diya-gl.zip", await zippedBook("landlord-uk-property"));
    await expect(page.locator("#booksImportStatus")).toHaveText(
      "Enter the period start and end dates and the figures fill from landlord.diya-gl.zip.",
    );

    await page.locator("#fromDate").fill("2025-04-06");
    await page.locator("#toDate").fill("2025-07-05");
    await expect(page.locator("#periodAmount")).toHaveValue("2000");
  });

  test("a company book is refused and nothing fills", async ({ page }) => {
    await openPage(page, UK_PROPERTY_PERIOD_URL);
    await page.locator("#fromDate").fill("2025-04-06");
    await page.locator("#toDate").fill("2025-07-05");

    await chooseFile(page, "company.diya-gl.zip", await zippedBook("brickwork-pro-ltd-vat"));

    await expect(page.locator("#booksImportStatus")).toContainText("Nothing filled.");
    await expect(page.locator("#periodAmount")).toHaveValue("");
  });
});

test.describe("books import on the UK property annual submission page", () => {
  async function openEditForm(page, taxYear) {
    await openPage(page, UK_PROPERTY_ANNUAL_URL);
    await page.evaluate((year) => {
      loadedTaxYear = year;
      document.getElementById("loadCriteriaForm").style.display = "none";
      document.getElementById("annualEditForm").style.display = "block";
    }, taxYear);
  }

  test("fills the adjustments and itemised allowances and leaves the elections alone", async ({ page }) => {
    await openEditForm(page, "2025-26");
    await page.locator("#nonResidentLandlord").check();

    await chooseFile(page, "landlord.diya-gl.zip", await zippedBook("landlord-uk-property"));

    await expect(page.locator("#booksImportStatus")).toHaveText("Imported 4 figures from landlord.diya-gl.zip for 2025-26.");
    await expect(page.locator("#balancingCharge")).toHaveValue("40");
    await expect(page.locator("#privateUseAdjustment")).toHaveValue("120");
    await expect(page.locator("#allowanceTypeItemised")).toBeChecked();
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("1800");
    await expect(page.locator("#annualInvestmentAllowance")).toBeEnabled();
    await expect(page.locator("#costOfReplacingDomesticItems")).toHaveValue("640");
    await expect(page.locator("#nonResidentLandlord")).toBeChecked();
    await expect(page.locator("#rentARoomJointlyLet")).not.toBeChecked();
  });

  test("the allowances of a book wait while the property income allowance is claimed", async ({ page }) => {
    await openEditForm(page, "2025-26");
    await page.locator("#allowanceTypePropertyIncome").check();

    await chooseFile(page, "landlord.diya-gl.zip", await zippedBook("landlord-uk-property"));

    await expect(page.locator("#booksImportStatus")).toHaveText(
      /^Imported 4 figures .* Choose Itemised allowances to send these in its place: New appliances, Boiler\.$/,
    );
    await expect(page.locator("#allowanceTypePropertyIncome")).toBeChecked();
    await expect(page.locator("#annualInvestmentAllowance")).toBeHidden();
  });

  test("a company book is refused and nothing fills", async ({ page }) => {
    await openEditForm(page, "2025-26");

    await chooseFile(page, "company.diya-gl.zip", await zippedBook("brickwork-pro-ltd-vat"));

    await expect(page.locator("#booksImportStatus")).toContainText("Nothing imported.");
    await expect(page.locator("#balancingCharge")).toHaveValue("");
  });
});

async function readInTestProcess(fileName, bytes) {
  return readBookSource(new Uint8Array(bytes), fileName, { products: PRODUCTS });
}

async function expectVatBoxesEqualDerivation(page, source, periodEnd) {
  const derived = await deriveVatReturn(source.book, source.lines, { periodEnd });
  for (const id of VAT_BOX_IDS) await expect(page.locator(`#${id}`)).toHaveValue(vatBoxText(id, derived.hmrc[id]));
  await expect(page.locator("#periodStart")).toHaveValue(derived.periodStart);
}

test.describe("books import fills equal the derivations run on the same book", () => {
  test("a diya-gl zip fills the VAT boxes the derivation answers", async ({ page }) => {
    const bytes = await zippedBook("brickwork-pro-ltd-vat");
    const source = await readInTestProcess("brickwork.diya-gl.zip", bytes);
    await openPage(page, VAT_URL);
    await page.locator("#periodEnd").fill("2026-03-31");

    await chooseFile(page, "brickwork.diya-gl.zip", bytes);

    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    await expectVatBoxesEqualDerivation(page, source, "2026-03-31");
  });

  test("a complete package zip fills the VAT boxes the derivation answers", async ({ page }) => {
    test.setTimeout(180000);
    const source = await readInTestProcess("brickwork.diya-gl.zip", await zippedBook("brickwork-pro-ltd-vat"));
    const { zip, filename } = await savePackageZip(source.book, source.lines, {});
    const packageSource = await readInTestProcess(filename, Buffer.from(zip));
    expect(packageSource.kind).toBe("package-set");
    await openPage(page, VAT_URL);
    await page.locator("#periodEnd").fill("2026-03-31");

    await chooseFile(page, filename, Buffer.from(zip));

    await expect(page.locator("#booksImportStatus")).toContainText(`Filled the nine boxes from ${filename}`, { timeout: 120000 });
    await expectVatBoxesEqualDerivation(page, packageSource, "2026-03-31");
  });

  test("a complete self-employed package zip fills the quarterly period summary the derivation answers", async ({ page }) => {
    test.setTimeout(180000);
    const source = await readInTestProcess("brickwork-se.diya-gl.zip", await zippedBook("brickwork-pro-se-vat"));
    const { zip, filename } = await savePackageZip(source.book, source.lines, {});
    const packageSource = await readInTestProcess(filename, Buffer.from(zip));
    expect(packageSource.kind).toBe("package-set");
    const derived = await deriveItsaQuarterlyUpdate(packageSource.book, packageSource.lines, {});
    const period = derived.periods.find((candidate) => candidate.periodDates.periodEndDate === "2025-07-05");
    await openPage(page, QUARTERLY_URL);
    await page.locator("#taxYear").selectOption(derived.taxYear);
    await page.locator("#periodEndDate").fill("2025-07-05");

    await chooseFile(page, filename, Buffer.from(zip));

    await expect(page.locator("#booksImportStatus")).toContainText("Filled", { timeout: 120000 });
    await expect(page.locator("#turnover")).toHaveValue(String(period.periodIncome.turnover));
    await expect(page.locator("#otherIncome")).toHaveValue(String(period.periodIncome.other ?? 0));
    for (const [name, figure] of Object.entries(period.periodExpenses)) {
      await expect(page.locator(`#${name}`)).toHaveValue(figure === 0 ? "" : String(figure));
    }
    await expect(page.locator("#periodStartDate")).toHaveValue(period.periodDates.periodStartDate);
  });

  test("a diya-gl zip fills the quarterly period summary the derivation answers", async ({ page }) => {
    const bytes = await zippedBook("brickwork-pro-se-vat");
    const source = await readInTestProcess("brickwork-se.diya-gl.zip", bytes);
    const derived = await deriveItsaQuarterlyUpdate(source.book, source.lines, {});
    const period = derived.periods.find((candidate) => candidate.periodDates.periodEndDate === "2025-07-05");
    await openPage(page, QUARTERLY_URL);
    await page.locator("#taxYear").selectOption(derived.taxYear);
    await page.locator("#periodEndDate").fill("2025-07-05");

    await chooseFile(page, "brickwork-se.diya-gl.zip", bytes);

    await expect(page.locator("#booksImportStatus")).toContainText("Filled");
    await expect(page.locator("#turnover")).toHaveValue(String(period.periodIncome.turnover));
    await expect(page.locator("#otherIncome")).toHaveValue(String(period.periodIncome.other ?? 0));
    for (const [name, figure] of Object.entries(period.periodExpenses)) {
      await expect(page.locator(`#${name}`)).toHaveValue(figure === 0 ? "" : String(figure));
    }
    await expect(page.locator("#periodStartDate")).toHaveValue(period.periodDates.periodStartDate);
  });

  test("an .xlsx workbook of a taxi book fills the quarterly period summary the derivation answers", async ({ page }) => {
    const workbook = fs.readFileSync(path.join(process.cwd(), "videos/fixtures/diya-gl-taxi-driver.xlsx"));
    const source = await readInTestProcess("taxi-driver.xlsx", workbook);
    expect(source.product).toBe("taxi");
    const derived = await deriveItsaQuarterlyUpdate(source.book, source.lines, {});
    expect(derived.taxYear).toBe("2026-27");
    const period = derived.periods.find((candidate) => candidate.periodIncome.turnover > 0);
    await openPage(page, QUARTERLY_URL);
    await page.locator("#taxYear").selectOption(derived.taxYear);
    await page.locator("#periodEndDate").fill(period.periodDates.periodEndDate);

    await chooseFile(page, "taxi-driver.xlsx", workbook, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    await expect(page.locator("#booksImportStatus")).toContainText("Filled");
    await expect(page.locator("#turnover")).toHaveValue(String(period.periodIncome.turnover));
    await expect(page.locator("#otherIncome")).toHaveValue(String(period.periodIncome.other ?? 0));
    for (const [name, figure] of Object.entries(period.periodExpenses)) {
      await expect(page.locator(`#${name}`)).toHaveValue(figure === 0 ? "" : String(figure));
    }
    await expect(page.locator("#periodStartDate")).toHaveValue(period.periodDates.periodStartDate);
  });

  test("an .xlsx workbook of a taxi book for 2026-27 fills nothing on a 2025-26 form and says the years differ", async ({ page }) => {
    const workbook = fs.readFileSync(path.join(process.cwd(), "videos/fixtures/diya-gl-taxi-driver.xlsx"));
    await openPage(page, QUARTERLY_URL);
    await page.locator("#taxYear").selectOption("2025-26");
    await page.locator("#periodEndDate").fill("2025-07-05");

    await chooseFile(page, "taxi-driver.xlsx", workbook, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    await expect(page.locator("#booksImportStatus")).toHaveText(
      "taxi-driver.xlsx is for 2026-27; this form is for 2025-26. Nothing filled.",
    );
    await expect(page.locator("#turnover")).toHaveValue("0");
  });
});

const PACKAGE_VERSION = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "node_modules/@diy-accounting-uk/diya-gl/package.json"), "utf8"),
).version;

function toFragment(handoff) {
  return "#books=" + Buffer.from(typeof handoff === "string" ? handoff : JSON.stringify(handoff), "utf8").toString("base64url");
}

async function vatHandoffFor(directory, periodEnd) {
  const source = await readInTestProcess("book.diya-gl.zip", await zippedBook(directory));
  const derived = await deriveVatReturn(source.book, source.lines, { periodEnd });
  const figures = Object.fromEntries(VAT_BOX_IDS.map((id) => [id, derived.hmrc[id]]));
  return {
    derived,
    handoff: {
      kind: "vat",
      sourceFileName: "brickwork.diya-gl.zip",
      packageVersion: PACKAGE_VERSION,
      period: { periodStart: derived.periodStart, periodEnd: derived.periodEnd },
      figures,
    },
  };
}

async function quarterlyHandoffFor(directory, periodEnd) {
  const source = await readInTestProcess("book.diya-gl.zip", await zippedBook(directory));
  const derived = await deriveItsaQuarterlyUpdate(source.book, source.lines, {});
  const period = derived.periods.find((candidate) => candidate.periodDates.periodEndDate === periodEnd);
  return {
    period,
    handoff: {
      kind: "itsa-quarterly",
      sourceFileName: "brickwork-se.diya-gl.zip",
      packageVersion: PACKAGE_VERSION,
      period: { taxYear: derived.taxYear, ...period.periodDates },
      figures: {
        periodIncome: period.periodIncome,
        periodExpenses: period.periodExpenses,
        periodDisallowableExpenses: period.periodDisallowableExpenses,
      },
    },
  };
}

// The address bar keeps no fragment after the first load, so a fragment on arrival marks the
// load that happens before sign-in: that load has no sign-in token.
async function arriveSignedOutWhenFragmentPresent(page) {
  await page.addInitScript(() => {
    if (location.hash.startsWith("#books=")) localStorage.removeItem("cognitoIdToken");
  });
}

test.describe("figures sent from a DIYA-GL page in the URL fragment", () => {
  test("the VAT figures wait through sign-in, fill after it, and leave neither fragment nor stored copy", async ({ page }) => {
    const { derived, handoff } = await vatHandoffFor("brickwork-pro-ltd-vat", "2026-03-31");
    await serveRealSite(page);
    await arriveSignedOutWhenFragmentPresent(page);

    await page.goto(VAT_URL + toFragment(handoff), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Sign in and the figures from brickwork.diya-gl.zip fill this form.");
    expect(await page.evaluate(() => location.hash)).toBe("");
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).not.toBeNull();
    expect(await page.evaluate(() => sessionStorage.getItem("postLoginRedirect"))).toBe("/hmrc/vat/submitVat.html");
    await expect(page.locator("#vatDueSales")).toHaveValue("");

    await page.goto(VAT_URL, { waitUntil: "domcontentloaded" });

    await expect(page.locator("#booksImportStatus")).toContainText(
      `Filled the nine boxes from brickwork.diya-gl.zip for the period ${longDateText(derived.periodStart)} to ${longDateText(derived.periodEnd)}.`,
    );
    for (const id of VAT_BOX_IDS) await expect(page.locator(`#${id}`)).toHaveValue(vatBoxText(id, derived.hmrc[id]));
    await expect(page.locator("#periodStart")).toHaveValue(derived.periodStart);
    await expect(page.locator("#periodEnd")).toHaveValue(derived.periodEnd);
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
    expect(await page.evaluate(() => location.hash)).toBe("");
  });

  test("a link that names its assistant in the query keeps the query through sign-in and still fills", async ({ page }) => {
    const { derived, handoff } = await vatHandoffFor("brickwork-pro-ltd-vat", "2026-03-31");
    await serveRealSite(page);
    await arriveSignedOutWhenFragmentPresent(page);
    const campaign = "?utm_source=claude&utm_medium=mcp";

    await page.goto(VAT_URL + campaign + toFragment(handoff), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Sign in and the figures from brickwork.diya-gl.zip fill this form.");
    expect(await page.evaluate(() => location.hash)).toBe("");
    expect(await page.evaluate(() => location.search)).toBe(campaign);
    expect(await page.evaluate(() => sessionStorage.getItem("postLoginRedirect"))).toBe(`/hmrc/vat/submitVat.html${campaign}`);

    await page.goto(VAT_URL + campaign, { waitUntil: "domcontentloaded" });

    await expect(page.locator("#booksImportStatus")).toContainText(
      `Filled the nine boxes from brickwork.diya-gl.zip for the period ${longDateText(derived.periodStart)} to ${longDateText(derived.periodEnd)}.`,
    );
    for (const id of VAT_BOX_IDS) await expect(page.locator(`#${id}`)).toHaveValue(vatBoxText(id, derived.hmrc[id]));
  });

  test("a signed-in customer has the quarterly figures filled on arrival and a reload does not fill again", async ({ page }) => {
    const { period, handoff } = await quarterlyHandoffFor("brickwork-pro-se-vat", "2025-07-05");
    await serveRealSite(page);

    await page.goto(QUARTERLY_URL + toFragment(handoff), { waitUntil: "domcontentloaded" });

    await expect(page.locator("#booksImportStatus")).toContainText("from brickwork-se.diya-gl.zip for the period ending 5 July 2025.");
    await expect(page.locator("#taxYear")).toHaveValue(handoff.period.taxYear);
    await expect(page.locator("#periodStartDate")).toHaveValue(period.periodDates.periodStartDate);
    await expect(page.locator("#periodEndDate")).toHaveValue("2025-07-05");
    await expect(page.locator("#turnover")).toHaveValue(String(period.periodIncome.turnover));
    for (const [name, figure] of Object.entries(period.periodExpenses)) {
      await expect(page.locator(`#${name}`)).toHaveValue(figure === 0 ? "" : String(figure));
    }
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
    expect(await page.evaluate(() => location.hash)).toBe("");

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toHaveText("");
    await expect(page.locator("#turnover")).toHaveValue("0");
  });

  test("a fragment carrying a figure that is not a number is refused and nothing fills", async ({ page }) => {
    const { handoff } = await vatHandoffFor("brickwork-pro-ltd-vat", "2026-03-31");
    handoff.figures.vatDueSales = "5760; drop table";
    await serveRealSite(page);

    await page.goto(VAT_URL + toFragment(handoff), { waitUntil: "domcontentloaded" });

    await expect(page.locator("#booksImportStatus")).toContainText(
      "The link that opened this form is damaged or not complete. Nothing filled. Open the whole link again, or make a new one",
    );
    await expect(page.locator("#vatDueSales")).toHaveValue("");
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
  });

  test("figures from a sample DIYA-GL book are refused on an account outside synthetic mode and nothing fills", async ({ page }) => {
    const { handoff } = await vatHandoffFor("brickwork-pro-ltd-vat", "2026-03-31");
    await serveRealSite(page);

    await page.goto(VAT_URL + toFragment({ ...handoff, [SAMPLE_MARKER]: SAMPLE }), { waitUntil: "domcontentloaded" });

    await expect(page.locator("#booksImportStatus")).toContainText(
      "The figures from brickwork.diya-gl.zip come from a sample DIYA-GL book, so they are not filled: a sample book files only " +
        "in a test account's synthetic mode. Nothing filled.",
    );
    await expect(page.locator("#vatDueSales")).toHaveValue("");
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
    expect(await page.evaluate(() => location.hash)).toBe("");
  });

  test("figures from a sample DIYA-GL book fill the VAT form of a test account in synthetic mode", async ({ page }) => {
    const { derived, handoff } = await vatHandoffFor("brickwork-pro-ltd-vat", "2026-03-31");
    await serveRealSite(page, { synthetic: true });

    await page.goto(VAT_URL + toFragment({ ...handoff, [SAMPLE_MARKER]: SAMPLE }), { waitUntil: "domcontentloaded" });

    await expect(page.locator("#handoffArrival .handoff-arrival-next")).toContainText("You need a pass to submit it.");
    await expect(page.locator("#booksImportStatus")).toContainText(
      `Filled the nine boxes from brickwork.diya-gl.zip for the period ${longDateText(derived.periodStart)} to ${longDateText(derived.periodEnd)}.`,
    );
    for (const id of VAT_BOX_IDS) await expect(page.locator(`#${id}`)).toHaveValue(vatBoxText(id, derived.hmrc[id]));
  });

  test("a fragment that is not valid base64url is refused and cleared", async ({ page }) => {
    await serveRealSite(page);

    await page.goto(VAT_URL + "#books=not%20encoded!", { waitUntil: "domcontentloaded" });

    await expect(page.locator("#booksImportStatus")).toContainText("The link that opened this form is damaged or not complete.");
    expect(await page.evaluate(() => location.hash)).toBe("");
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
  });

  test("annual figures wait for the loaded tax year, then fill", async ({ page }) => {
    const handoff = {
      kind: "itsa-annual",
      sourceFileName: "brickwork-se.diya-gl.zip",
      packageVersion: PACKAGE_VERSION,
      period: { taxYear: "2025-26" },
      figures: { allowances: { annualInvestmentAllowance: 12000 }, adjustments: {} },
    };
    await serveRealSite(page);

    await page.goto(ANNUAL_URL + toFragment(handoff), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Load the annual submission for 2025-26");
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).not.toBeNull();

    await page.evaluate(() => {
      loadedTaxYear = "2025-26";
      document.getElementById("loadCriteriaForm").style.display = "none";
      document.getElementById("annualEditForm").style.display = "block";
      window.booksImport.applyPendingHandoff();
    });

    await expect(page.locator("#booksImportStatus")).toContainText("Imported 1 figure from brickwork-se.diya-gl.zip for 2025-26.");
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("12000");
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
  });
});

const GOOGLE_SHEET_MIME_TYPE = "application/vnd.google-apps.spreadsheet";
const DRIVE_CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization",
};

async function withFakeGoogleIdentity(page) {
  await page.addInitScript(() => {
    window.__tokenRequests = [];
    window.google = {
      accounts: {
        oauth2: {
          initTokenClient(config) {
            return {
              requestAccessToken(options) {
                window.__tokenRequests.push({ clientId: config.client_id, scope: config.scope, prompt: options.prompt });
                setTimeout(() => config.callback({ access_token: "fake-drive-token", expires_in: 3600 }), 0);
              },
            };
          },
          hasGrantedAllScopes: () => true,
        },
      },
    };
  });
}

async function withFakeGooglePicker(page, pickedFile) {
  await page.addInitScript((file) => {
    window.__pickerBuilds = [];
    window.google.picker = {
      ViewId: { DOCS: "docs" },
      Response: { ACTION: "action", DOCUMENTS: "docs" },
      Action: { PICKED: "picked", CANCEL: "cancel" },
      Document: { ID: "id", NAME: "name", MIME_TYPE: "mimeType" },
      DocsView: function () {
        this.setMimeTypes = (mimeTypes) => {
          this.mimeTypes = mimeTypes;
          return this;
        };
      },
      PickerBuilder: function () {
        const record = {};
        window.__pickerBuilds.push(record);
        const builder = this;
        builder.addView = (view) => ((record.mimeTypes = view.mimeTypes), builder);
        builder.setOAuthToken = (token) => ((record.token = token), builder);
        builder.setDeveloperKey = (key) => ((record.developerKey = key), builder);
        builder.setAppId = (appId) => ((record.appId = appId), builder);
        builder.setCallback = (callback) => ((record.callback = callback), builder);
        builder.build = () => ({
          setVisible() {
            setTimeout(() => record.callback({ action: "picked", docs: [file] }), 0);
          },
        });
      },
    };
  }, pickedFile);
}

async function openPageWithDriveConfig(page, url, driveEnv, download, { synthetic = false } = {}) {
  await serveRealSite(page, { synthetic });
  await page.route("**/submit.env", async (route) => {
    const placeholder = fs.readFileSync(path.join(PUBLIC_ROOT, "submit.env"), "utf-8");
    await route.fulfill({ status: 200, contentType: "text/plain", body: `${placeholder}\n${driveEnv}\n` });
  });
  const downloads = [];
  await page.route("https://www.googleapis.com/drive/v3/files/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: DRIVE_CORS_HEADERS });
      return;
    }
    downloads.push({ url: request.url(), authorization: request.headers().authorization });
    await route.fulfill({ status: 200, headers: DRIVE_CORS_HEADERS, contentType: "application/zip", body: download });
  });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#booksImportFile")).toBeAttached();
  return downloads;
}

const DRIVE_ENV = [
  "GOOGLE_DRIVE_CLIENT_ID=670010122633-56q89d0h9c4skb9cpj4h9j2gr3kq06vd.apps.googleusercontent.com",
  "GOOGLE_DRIVE_PICKER_API_KEY=test-picker-key",
].join("\n");

test.describe("books import from Google Drive", () => {
  test("the Drive button is absent when the page has no Drive client id", async ({ page }) => {
    await openPageWithDriveConfig(page, VAT_URL, "GOOGLE_DRIVE_CLIENT_ID=\nGOOGLE_DRIVE_PICKER_API_KEY=", Buffer.from(""));
    await page.waitForFunction(() => window.envReady.then(() => true));

    await expect(page.locator("#booksImportChoose")).toBeVisible();
    await expect(page.locator("#booksImportDrive")).toHaveCount(0);
  });

  test("the Drive button is absent when the page has a client id and no Picker key", async ({ page }) => {
    await openPageWithDriveConfig(
      page,
      VAT_URL,
      "GOOGLE_DRIVE_CLIENT_ID=670010122633-56q89d0h9c4skb9cpj4h9j2gr3kq06vd.apps.googleusercontent.com\nGOOGLE_DRIVE_PICKER_API_KEY=",
      Buffer.from(""),
    );
    await page.waitForFunction(() => window.envReady.then(() => true));

    await expect(page.locator("#booksImportDrive")).toHaveCount(0);
  });

  test("the Drive button sits beside the file dialog when the page has a client id and a Picker key", async ({ page }) => {
    await openPageWithDriveConfig(page, VAT_URL, DRIVE_ENV, Buffer.from(""));

    await expect(page.locator("#booksImportDrop #booksImportChoose")).toBeVisible();
    await expect(page.locator("#booksImportDrop #booksImportDrive")).toBeVisible();
  });

  test("a diya-gl zip picked from Drive is downloaded with the token and fills the form", async ({ page }) => {
    await withFakeGoogleIdentity(page);
    await withFakeGooglePicker(page, { id: "picked-1", name: "brickwork.diya-gl.zip", mimeType: "application/zip" });
    const downloads = await openPageWithDriveConfig(page, VAT_URL, DRIVE_ENV, await zippedBook("brickwork-pro-ltd-vat"));
    await page.locator("#periodEnd").fill("2026-03-31");

    await page.locator("#booksImportDrive").click();

    await expect(page.locator("#booksImportStatus")).toContainText(
      "Filled the nine boxes from brickwork.diya-gl.zip for the period 1 January 2026 to 31 March 2026.",
    );
    await expect(page.locator("#vatDueSales")).toHaveValue("5,760.00");
    expect(downloads).toEqual([
      { url: "https://www.googleapis.com/drive/v3/files/picked-1?alt=media", authorization: "Bearer fake-drive-token" },
    ]);
    const tokenRequests = await page.evaluate(() => window.__tokenRequests);
    expect(tokenRequests).toEqual([
      {
        clientId: "670010122633-56q89d0h9c4skb9cpj4h9j2gr3kq06vd.apps.googleusercontent.com",
        scope: "https://www.googleapis.com/auth/drive.file",
        prompt: "consent",
      },
    ]);
    const pickerBuild = await page.evaluate(() => window.__pickerBuilds[0]);
    expect(pickerBuild).toMatchObject({ token: "fake-drive-token", developerKey: "test-picker-key", appId: "670010122633" });
    expect(pickerBuild.mimeTypes).toContain("application/zip");
  });

  test("a native Google Sheet picked from Drive is refused and nothing is downloaded or filled", async ({ page }) => {
    await withFakeGoogleIdentity(page);
    await withFakeGooglePicker(page, { id: "sheet-1", name: "My books", mimeType: GOOGLE_SHEET_MIME_TYPE });
    const downloads = await openPageWithDriveConfig(page, VAT_URL, DRIVE_ENV, await zippedBook("brickwork-pro-ltd-vat"));
    await page.locator("#periodEnd").fill("2026-03-31");

    await page.locator("#booksImportDrive").click();

    await expect(page.locator("#booksImportStatus")).toContainText("Could not import My books: it is a Google Sheet.");
    await expect(page.locator("#vatDueSales")).toHaveValue("");
    expect(downloads).toEqual([]);
  });
});

const MICRO_URL = "http://localhost:3000/companies-house/fileMicroEntityAccounts.html";
const SMALL_URL = "http://localhost:3000/companies-house/fileSmallCompanyAccounts.html";
const CT600_URL = "http://localhost:3000/companies-house/fileCompanyTaxReturn.html";

async function zippedFixtureBook(directory) {
  const zip = new JSZip();
  zip.file("book.toml", fs.readFileSync(path.join(process.cwd(), "fixtures/diya-gl", directory, "book.toml")));
  zip.file("lines.jsonl", fs.readFileSync(path.join(process.cwd(), "fixtures/diya-gl", directory, "lines.jsonl")));
  return zip.generateAsync({ type: "nodebuffer" });
}

// The next year of a fixture book, as roll_forward starts it: its previous year is the fixture's year.
async function zippedRolledBook(directory) {
  const rolled = await DIYA_GL_TOOLS.roll_forward.handler(
    { book: null, lines: null },
    loadDiyaGlData(path.join(process.cwd(), "fixtures/diya-gl", directory)),
  );
  return Buffer.from(await writeDiyaGlZip({ book: rolled.book, lines: rolled.lines }));
}

// The name the company lookup answers: the register's name for a register company, and the book's
// company name for a number the register does not hold, such as one a fixture book or document carries.
function profileName(companyNumber) {
  return (registerCompany(companyNumber) ?? PRECISION).name;
}

async function openAccountsPage(page, url, companyNumber, profile = {}, { synthetic = false } = {}) {
  await openPage(page, url, { synthetic });
  await page.route(`**/api/v1/companies-house/company/${companyNumber}`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ companyNumber, companyName: profileName(companyNumber), ...profile }),
    }),
  );
  await page.locator("#companyNumber").fill(companyNumber);
  await page.locator("#companyLookupBtn").click();
  await expect(page.locator("#formView")).toBeVisible();
}

// What every field of the form that is filed holds, by its id.
function formValues(page) {
  return page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("#accountsForm, #returnForm")]
        .flatMap((form) => [...form.querySelectorAll("input[id], select[id], textarea[id]")])
        .filter(({ type }) => type !== "file")
        .map((field) => [field.id, ["checkbox", "radio"].includes(field.type) ? field.checked : field.value]),
    ),
  );
}

test.describe("a file that is refused after another filled the form", () => {
  const FILLED = "Filled";
  for (const [form, url, typed] of [
    ["micro-entity", MICRO_URL, ["averageEmployees", "7"]],
    ["small company", SMALL_URL, ["principalActivity", "Joinery"]],
    ["Company Tax Return", CT600_URL, ["utr", "8596148860"]],
  ]) {
    test(`leaves no figure of the first on the ${form} form, and names both files and the reason`, async ({ page }) => {
      await openAccountsPage(page, url, PRECISION.number);
      await page.locator(`#${typed[0]}`).fill(typed[1]);
      await page.waitForTimeout(500);
      const before = await formValues(page);
      const status = page.locator("#booksImportStatus");
      await chooseFile(page, "first.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));
      await expect(status).toContainText(FILLED, { timeout: 60_000 });
      expect(await formValues(page)).not.toEqual(before);

      await chooseFile(page, "second.diya-gl.zip", await zippedFixtureBook("dormant-ltd"));
      await expect(status).toContainText(`second.diya-gl.zip is for company 87654321; this form is for company ${PRECISION.number}.`);
      const gone =
        "second.diya-gl.zip filled nothing, so the figures from first.diya-gl.zip are gone too: the form is as it was before that file.";
      await expect(status).toContainText(gone);
      expect(await formValues(page)).toEqual(before);
      await expect(page.locator(".prior-year-source", { hasText: "first.diya-gl.zip" })).toHaveCount(0);

      await chooseFile(page, "notes.zip", Buffer.from("notes"));
      await expect(status).toContainText("Could not import notes.zip");
      await expect(status).not.toContainText("are gone too");
      expect(await formValues(page)).toEqual(before);

      await chooseFile(page, "first.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));
      await expect(status).toContainText(FILLED, { timeout: 60_000 });
    });
  }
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
    await expect(page.locator("#currentCreditorsWithinOneYear")).toHaveValue("60755");
    await expect(page.locator("#currentCreditorsAfterOneYear")).toHaveValue("46650");
    await expect(page.locator("#currentCalledUpShareCapital")).toHaveValue("100");
    await expect(page.locator("#currentProfitAndLossAccount")).toHaveValue("307660");
    await expect(page.locator("#currentCapitalAndReserves")).toHaveValue("307760");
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
    await expect(page.locator("#priorCapitalAndReserves")).toHaveValue("307760");
    await expect(page.locator("#averageEmployeesPriorYear")).toHaveValue("3");
  });

  test("the card ends with what to do next, after what it filled and where last year came from", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    await chooseFile(page, "precision-code-next.diya-gl.zip", await zippedRolledBook("precision-code-ltd"));
    const status = page.locator("#booksImportStatus");
    await expect(status).toContainText("rolled forward.", { timeout: 60_000 });
    expect((await status.innerText()).trim()).toMatch(
      /^Filled .+ for the period 1 April 2026 to 31 March 2027\. The book's previous year is last year's, rolled forward\. Check them, add the date approved, the going concern answer and the statements, then preview\.$/,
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
    await expect(page.locator("#currentOtherOperatingIncome")).toHaveValue("2083");
    await expect(page.locator("#currentCostOfSales")).toHaveValue("18787");
    await expect(page.locator("#currentAdministrativeExpenses")).toHaveValue("151848");
    await expect(page.locator("#currentInterestReceivable")).toHaveValue("276");
    await expect(page.locator("#currentTax")).toHaveValue("28966");
    await expect(page.locator("#currentProfitAndLossTotals")).toContainText("Profit for the year: 141958.");
    await expect(page.locator("#currentFixedAssets")).toHaveValue("208990");
    await expect(page.locator("#currentCashAtBank")).toHaveValue("192995");
    await expect(page.locator("#currentBankLoansOverdrafts")).toHaveValue("0");
    await expect(page.locator("#currentTaxationSocialSecurity")).toHaveValue("9257");
    await expect(page.locator("#currentAccruals")).toHaveValue("");
    await expect(page.locator("#currentProfitAndLossAccount")).toHaveValue("307660");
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
    await expect(page.locator("#priorOtherOperatingIncome")).toHaveValue("2083");
    await expect(page.locator("#priorCostOfSales")).toHaveValue("18787");
    await expect(page.locator("#priorAdministrativeExpenses")).toHaveValue("151848");
    await expect(page.locator("#priorInterestReceivable")).toHaveValue("276");
    await expect(page.locator("#priorTax")).toHaveValue("28966");
    await expect(page.locator("#priorProfitAndLossAccount")).toHaveValue("307660");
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
      "Gwiriwch nhw, ychwanegwch y dyddiad cymeradwyo a’r datganiadau, yna ewch i’r rhagolwg.",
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

const SET_FIXTURES = path.join(process.cwd(), "web/browser-tests/fixtures");

function setFiles(directory) {
  return ["accounts-1.xhtml", "accounts-2.xhtml"].map((name) => ({
    name,
    mimeType: "application/xhtml+xml",
    buffer: fs.readFileSync(path.join(SET_FIXTURES, directory, name)),
  }));
}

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

test.describe("books import of a Company book's package on the accounts forms", () => {
  test("a package zip fills the micro-entity form", async ({ page }) => {
    await openAccountsPage(page, MICRO_URL, PRECISION.number);
    const { buffer, filename } = await packageZipOfFixtureBook("precision-code-ltd");
    await chooseFile(page, filename, buffer);

    await expect(page.locator("#booksImportStatus")).toContainText("for the period 1 April 2025 to 31 March 2026.", { timeout: 120_000 });
    await expect(page.locator("#currentFixedAssets")).toHaveValue("208990");
    await expect(page.locator("#currentCapitalAndReserves")).toHaveValue("307760");
  });

  test("a package zip fills the small company form", async ({ page }) => {
    await openAccountsPage(page, SMALL_URL, PRECISION.number);
    const { buffer, filename } = await packageZipOfFixtureBook("precision-code-ltd");
    await chooseFile(page, filename, buffer);

    await expect(page.locator("#booksImportStatus")).toContainText("for the period 1 April 2025 to 31 March 2026.", { timeout: 120_000 });
    await expect(page.locator("#currentTurnover")).toHaveValue("339200");
    await expect(page.locator("#currentOtherOperatingIncome")).toHaveValue("2083");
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
