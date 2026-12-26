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
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { savePackageZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { deriveItsaQuarterlyUpdate, deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { FILLED_BOXES as VAT_BOX_IDS, longDateText, vatBoxText } from "./vatBoxesFromRecords.js";
import {
  PUBLIC_ROOT,
  BOOKS_DIR,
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

const VAT_URL = "http://localhost:3000/hmrc/vat/submitVat.html";

const QUARTERLY_URL = "http://localhost:3000/hmrc/itsa/selfEmploymentPeriod.html";

const ANNUAL_URL = "http://localhost:3000/hmrc/itsa/annualSubmission.html";

const UK_PROPERTY_PERIOD_URL = "http://localhost:3000/hmrc/itsa/ukPropertyPeriod.html";

const UK_PROPERTY_ANNUAL_URL = "http://localhost:3000/hmrc/itsa/ukPropertyAnnualSubmission.html";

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

async function readInTestProcess(fileName, bytes) {
  return readBookSource(new Uint8Array(bytes), fileName, { products: PRODUCTS });
}

async function expectVatBoxesEqualDerivation(page, source, periodEnd) {
  const derived = await deriveVatReturn(source.book, source.lines, { periodEnd });
  for (const id of VAT_BOX_IDS) await expect(page.locator(`#${id}`)).toHaveValue(vatBoxText(id, derived.hmrc[id]));
  await expect(page.locator("#periodStart")).toHaveValue(derived.periodStart);
}

const PACKAGE_VERSION = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "node_modules/@diy-accounting-uk/diya-gl/package.json"), "utf8"),
).version;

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
        await expect(page.locator("#turnover")).toHaveValue("");
      }
      await page.close();
    }
  });
});

test.describe("a sample DIYA-GL book from Google Drive", () => {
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

const penceText = (amount) => amount.toLocaleString("en-GB", { minimumFractionDigits: 2 });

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
    await expect(page.locator("#depreciationDisallowable")).toHaveValue("300.00");
    await expect(page.locator("#adminCostsDisallowable")).toHaveValue("");
    await expect(page.locator("#depreciation")).toHaveValue("300.00");
    await expect(page.locator("#adminCosts")).toHaveValue("360.00");
    await expect(page.locator("#consolidatedExpenses")).toHaveValue("");
    await expect(page.locator("#turnover")).toHaveValue("28,050.00");
    await expect(page.locator("#otherIncome")).toHaveValue("");
    await expect(page.locator("#costOfGoods")).toHaveValue("6,825.00");
    await expect(page.locator("#otherExpenses")).toHaveValue("1,800.00");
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
      await expect(page.locator(`#${id}`), id).toHaveValue(typeof figure === "number" && figure !== 0 ? penceText(figure) : "");
    }
    await expect(page.locator("#disallowableExpenses")).toBeHidden();
  });

  test("the period body carries the itemised expenses, or the total alone, never both", async ({ page }) => {
    await openPage(page, QUARTERLY_URL);
    await page.locator("#taxYear").selectOption("2025-26");
    await page.locator("#periodEndDate").fill("2025-07-05");
    await chooseFile(page, "brickwork-se.diya-gl.zip", await zippedBook("brickwork-pro-se-vat"));
    await expect(page.locator("#adminCosts")).toHaveValue("360.00");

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
    await expect(page.locator("#turnover")).toHaveValue("");
  });

  test("a book for another tax year than the form is refused", async ({ page }) => {
    await openPage(page, QUARTERLY_URL);
    await page.locator("#taxYear").selectOption("2024-25");
    await page.locator("#periodEndDate").fill("2025-07-05");

    await chooseFile(page, "brickwork-se.diya-gl.zip", await zippedBook("brickwork-pro-se-vat"));

    await expect(page.locator("#booksImportStatus")).toHaveText(
      "brickwork-se.diya-gl.zip is for 2025-26; this form is for 2024-25. Nothing filled.",
    );
    await expect(page.locator("#turnover")).toHaveValue("");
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
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("12,000.00");
    await expect(page.locator("#annualInvestmentAllowance")).toBeEnabled();
  });

  test("a book for another tax year than the loaded one fills nothing", async ({ page }) => {
    await openEditForm(page, "2024-25");

    await chooseFile(page, "brickwork-se.diya-gl.zip", await zippedBook("brickwork-pro-se-vat"));

    await expect(page.locator("#booksImportStatus")).toHaveText(
      "brickwork-se.diya-gl.zip is for 2025-26; this form is for 2024-25. Nothing filled.",
    );
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("");
  });

  test("a company book is named as the wrong kind of book", async ({ page }) => {
    await openEditForm(page, "2025-26");

    await chooseFile(page, "company.diya-gl.zip", await zippedBook("brickwork-pro-ltd-vat"));

    await expect(page.locator("#booksImportStatus")).toContainText("Could not import company.diya-gl.zip:");
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("");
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
    await expect(page.locator("#premiumsOfLeaseGrant")).toHaveValue("500.00");
    await expect(page.locator("#professionalFees")).toHaveValue("120.00");
    await expect(page.locator("#periodAmount")).toHaveValue("2,000.00");
    await expect(page.locator("#otherIncome")).toHaveValue("75.50");
    await expect(page.locator("#repairsAndMaintenance")).toHaveValue("450.25");
    await expect(page.locator("#otherExpenses")).toHaveValue("15.00");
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
      periodAmount: "100.00",
      premiumsOfLeaseGrant: "200.00",
      reversePremiums: "300.00",
      otherIncome: "400.00",
      taxDeducted: "500.00",
      repairsAndMaintenance: "10.00",
      otherExpenses: "20.00",
      premisesRunningCosts: "30.00",
      financialCosts: "40.00",
      professionalFees: "50.00",
      costOfServices: "60.00",
      residentialFinancialCost: "70.00",
      travelCosts: "80.00",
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
    await expect(page.locator("#consolidatedExpenses")).toHaveValue("10.00");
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
    await expect(page.locator("#periodAmount")).toHaveValue("2,000.00");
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
    await expect(page.locator("#balancingCharge")).toHaveValue("40.00");
    await expect(page.locator("#privateUseAdjustment")).toHaveValue("120.00");
    await expect(page.locator("#allowanceTypeItemised")).toBeChecked();
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("1,800.00");
    await expect(page.locator("#annualInvestmentAllowance")).toBeEnabled();
    await expect(page.locator("#costOfReplacingDomesticItems")).toHaveValue("640.00");
    await expect(page.locator("#nonResidentLandlord")).toBeChecked();
    await expect(page.locator("#rentARoomJointlyLet")).not.toBeChecked();
  });

  test("the allowances of a book wait while the property income allowance is claimed", async ({ page }) => {
    await openEditForm(page, "2025-26");
    await page.locator("#allowanceTypePropertyIncome").check();

    await chooseFile(page, "landlord.diya-gl.zip", await zippedBook("landlord-uk-property"));

    await expect(page.locator("#booksImportStatus")).toHaveText(
      /^Imported 4 figures .* Choose Itemised allowances to send these in its place: New appliances, Shop boiler\.$/,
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
    await expect(page.locator("#turnover")).toHaveValue(penceText(period.periodIncome.turnover));
    await expect(page.locator("#otherIncome")).toHaveValue(period.periodIncome.other ? penceText(period.periodIncome.other) : "");
    for (const [name, figure] of Object.entries(period.periodExpenses)) {
      await expect(page.locator(`#${name}`)).toHaveValue(figure === 0 ? "" : penceText(figure));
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
    await expect(page.locator("#turnover")).toHaveValue(penceText(period.periodIncome.turnover));
    await expect(page.locator("#otherIncome")).toHaveValue(period.periodIncome.other ? penceText(period.periodIncome.other) : "");
    for (const [name, figure] of Object.entries(period.periodExpenses)) {
      await expect(page.locator(`#${name}`)).toHaveValue(figure === 0 ? "" : penceText(figure));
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
    await expect(page.locator("#turnover")).toHaveValue(penceText(period.periodIncome.turnover));
    await expect(page.locator("#otherIncome")).toHaveValue(period.periodIncome.other ? penceText(period.periodIncome.other) : "");
    for (const [name, figure] of Object.entries(period.periodExpenses)) {
      await expect(page.locator(`#${name}`)).toHaveValue(figure === 0 ? "" : penceText(figure));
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
    await expect(page.locator("#turnover")).toHaveValue("");
  });
});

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
    await expect(page.locator("#turnover")).toHaveValue(penceText(period.periodIncome.turnover));
    for (const [name, figure] of Object.entries(period.periodExpenses)) {
      await expect(page.locator(`#${name}`)).toHaveValue(figure === 0 ? "" : penceText(figure));
    }
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
    expect(await page.evaluate(() => location.hash)).toBe("");

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toHaveText("");
    await expect(page.locator("#turnover")).toHaveValue("");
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

    await expect(page.locator("#booksImportStatus")).toContainText("Filled 1 figure from brickwork-se.diya-gl.zip for 2025-26.");
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("12,000.00");
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
  });
});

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
