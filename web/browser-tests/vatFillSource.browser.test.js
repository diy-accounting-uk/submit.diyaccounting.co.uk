// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatFillSource.browser.test.js
// The record of how a VAT return's boxes were filled: the route a file, a DIYA-GL page's hand-off or an
// assistant's link sets, the return sent with it, and the line the receipt shows in each language.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { savePackageZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { VAT_BOXES, vatBoxPounds } from "../public/lib/vat-box-labels.js";
import { vatBoxText } from "./vatBoxesFromRecords.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const BOOKS_DIR = path.join(process.cwd(), "mcp/test/fixtures");
const VAT_URL = "http://localhost:3000/hmrc/vat/submitVat.html";
const GRANT_ID = "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f";
const HELD_DAY_PASS = [{ bundleId: "day-guest", allocated: true, tokensGranted: 3, tokensRemaining: 3 }];
const FILED = { formBundleNumber: "123456789012", processingDate: "2026-04-20T12:00:01.000Z", paymentIndicator: "BANK" };
const PACKAGE_VERSION = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "node_modules/@diy-accounting-uk/diya-gl/package.json"), "utf8"),
).version;
const VAT_BOX_IDS = [
  "vatDueSales",
  "vatDueAcquisitions",
  "vatReclaimedCurrPeriod",
  "totalValueSalesExVAT",
  "totalValuePurchasesExVAT",
  "totalValueGoodsSuppliedExVAT",
  "totalAcquisitionsExVAT",
];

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

async function sha256Hex(buffer) {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(buffer).digest("hex");
}

async function zippedBook(directory) {
  const zip = new JSZip();
  zip.file("book.toml", fs.readFileSync(path.join(BOOKS_DIR, directory, "book.toml")));
  zip.file("lines.jsonl", fs.readFileSync(path.join(BOOKS_DIR, directory, "lines.jsonl")));
  return zip.generateAsync({ type: "nodebuffer" });
}

async function readInTestProcess(fileName, bytes) {
  return readBookSource(new Uint8Array(bytes), fileName, { products: PRODUCTS });
}

async function chooseFile(page, name, buffer, mimeType = "application/zip") {
  await page.locator("#booksImportFile").setInputFiles({ name, mimeType, buffer });
}

function toFragment(handoff) {
  return "#books=" + Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url");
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

// The real site signed in with an HMRC grant and a pass, the API answered here; answers the bodies of the returns sent.
// A fill takes the boxes out of their empty state, adds the pay-by date to box 5 and names the source under the table.
async function expectStatementFilled(page, sourceText) {
  await expect(page.locator("#vatBoxes")).toHaveClass(/vat-boxes--filled/);
  await expect(page.locator("#vatBoxes .vat-box-pending")).toHaveCount(0);
  await expect(page.locator("#vatPayBy")).toBeVisible();
  await expect(page.locator("#vatFillSourceLine")).toContainText(sourceText);
}

async function serveSite(page) {
  const sent = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      let body = {};
      if (url.pathname === "/api/v1/bundle") body = { bundles: HELD_DAY_PASS };
      if (url.pathname === "/api/v1/hmrc/vat/return" && route.request().method() === "POST") {
        sent.push(JSON.parse(route.request().postData()));
        body = { receipt: FILED, receiptId: `2026-04-20T12:00:01.000Z-${FILED.formBundleNumber}` };
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      return;
    }
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      await route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
        body: fs.readFileSync(filePath),
      });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
  await page.addInitScript((grantId) => {
    localStorage.setItem("siteLanguage", "en");
    localStorage.setItem("cognitoIdToken", "test-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1" }));
    sessionStorage.setItem("hmrcGrantId", grantId);
    sessionStorage.setItem("hmrcTokenScope", "write:vat read:vat");
  }, GRANT_ID);
  return sent;
}

test.describe("the route figures sent in the URL fragment record", () => {
  test("the VAT figures record their route and fill the statement: a DIYA-GL book, an assistant's link and a summary entry", async ({
    page,
  }) => {
    const { handoff } = await vatHandoffFor("brickwork-pro-ltd-vat", "2026-03-31");
    await serveSite(page);
    await page.goto(VAT_URL + toFragment(handoff), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    expect(await page.evaluate(() => window.booksImport.vatFillSource())).toMatchObject({
      route: "diya-gl-book",
      fileName: "brickwork.diya-gl.zip",
      periodEnd: "2026-03-31",
    });
    await expectStatementFilled(page, "brickwork.diya-gl.zip");

    await page.goto("about:blank");
    await page.goto(VAT_URL + toFragment({ ...handoff, route: "mcp-link" }), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    expect(await page.evaluate(() => window.booksImport.vatFillSource().route)).toBe("mcp-link");
    await expectStatementFilled(page, "brickwork.diya-gl.zip");

    await page.goto("about:blank");
    await page.goto(VAT_URL + toFragment({ ...handoff, route: "summary-entry" }), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    expect(await page.evaluate(() => window.booksImport.vatFillSource().route)).toBe("summary-entry");
    await expectStatementFilled(page, "From the quarter's totals you entered");
  });

  test("a fragment naming a route this site does not know is refused and nothing fills", async ({ page }) => {
    const { handoff } = await vatHandoffFor("brickwork-pro-ltd-vat", "2026-03-31");
    await serveSite(page);

    await page.goto(VAT_URL + toFragment({ ...handoff, route: "pasted" }), { waitUntil: "domcontentloaded" });

    await expect(page.locator("#booksImportStatus")).toContainText(
      "holds something that this form does not know. Nothing filled. Make a new link",
    );
    await expect(page.locator("#vatDueSales")).toHaveValue("");
  });
});

test.describe("the source of a VAT return's figures, from the fill to the receipt", () => {
  async function openFilingPage(page) {
    const sent = await serveSite(page);
    await page.goto(VAT_URL, { waitUntil: "load" });
    await expect(page.locator("#booksImportFile")).toBeAttached();
    return sent;
  }

  test("a return filled from a spreadsheet package is sent with its source and shows it on the receipt", async ({ page }) => {
    test.setTimeout(180000);
    const source = await readInTestProcess("brickwork.diya-gl.zip", await zippedBook("brickwork-pro-ltd-vat"));
    const { zip, filename } = await savePackageZip(source.book, source.lines, {});
    const sent = await openFilingPage(page);
    await page.fill("#vatNumber", "376543219");
    await page.fill("#periodEnd", "2026-03-31");

    await chooseFile(page, filename, Buffer.from(zip));
    await expect(page.locator("#booksImportStatus")).toContainText(`Filled the nine boxes from ${filename}`, { timeout: 120000 });
    await expectStatementFilled(page, filename);
    await page.check("#declaration");
    await page.locator("#submitBtn").click();

    await expect(page.locator("#receiptDisplay")).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0].fillSource).toMatchObject({
      route: "spreadsheet",
      fileName: filename,
      fileSha256: await sha256Hex(Buffer.from(zip)),
      periodEnd: "2026-03-31",
    });
    expect(sent[0].fillSource.diyaGlVersion).toMatch(/^\d+\.\d+\.\d+/);
    await expect(page.locator("#filedFillSource")).toContainText(`From your spreadsheet ${filename}`);
    await expect(page.locator("#filedFillSource")).not.toContainText("DIYA-GL");
  });

  test("the boxes refuse typing before and after a fill, and the return goes with the fill's route", async ({ page }) => {
    const sent = await openFilingPage(page);
    await page.fill("#vatNumber", "376543219");
    await page.fill("#periodEnd", "2026-03-31");
    for (const id of ["vatDueSales", "vatReclaimedCurrPeriod", "totalValueSalesExVAT", "totalAcquisitionsExVAT"]) {
      await expect(page.locator(`#${id}`)).not.toBeEditable();
      await expect(page.locator(`#${id}`)).toBeHidden();
    }
    await expect(page.locator("#vatBoxes .vat-box-pending")).toHaveCount(9);
    await expect(page.locator("#vatBoxes .vat-box-pending").first()).toHaveText("Fills from your records");

    await chooseFile(page, "brickwork.diya-gl.zip", await zippedBook("brickwork-pro-ltd-vat"));
    await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes");
    const filled = await page.locator("#vatDueSales").inputValue();
    await expect(page.locator("#vatDueSales")).not.toBeEditable();
    await page.locator("#vatDueSales").click();
    await page.keyboard.type("999");
    await expect(page.locator("#vatDueSales")).toHaveValue(filled);

    await page.locator("#vatNumber").dispatchEvent("input");
    const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem("vat_form_draft")));

    await page.check("#declaration");
    await page.locator("#submitBtn").click();
    await expect(page.locator("#receiptDisplay")).toBeVisible();
    expect(sent[0].fillSource.route).toBe("diya-gl-book");
    const { derived } = await vatHandoffFor("brickwork-pro-ltd-vat", "2026-03-31");
    expect(filled).toBe(vatBoxText("vatDueSales", derived.hmrc.vatDueSales));
    expect(filled).toContain(",");
    for (const { box, field, label } of VAT_BOXES) {
      expect(sent[0][field], `${field} as sent`).toBe(derived.hmrc[field]);
      expect(draft[field] ?? "").not.toContain(",");
      const line = page.locator("#filedFigures .receipt-item").nth(box - 1);
      await expect(line.locator("span").first()).toHaveText(`Box ${box}: ${label}`);
      await expect(line.locator(".receipt-figure")).toHaveText(vatBoxPounds(box, derived.hmrc[field]));
    }
  });

  test("the stored receipt shows where the figures came from, in English and in Welsh", async ({ browser }) => {
    const receipt = {
      ...FILED,
      vrn: "123456789",
      receiptKind: "vat-return",
      fillSource: { route: "spreadsheet", fileName: "Vatreturns.xlsx", fileSha256: "e".repeat(64) },
    };
    for (const [language, words] of [
      ["en", "From your spreadsheet Vatreturns.xlsx."],
      ["cy", "O’ch taenlen Vatreturns.xlsx."],
    ]) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
        if (url.pathname.startsWith("/api/v1/hmrc/receipt/")) {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(receipt) });
        }
        if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
        const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          return route.fulfill({
            status: 200,
            contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
            body: fs.readFileSync(filePath),
          });
        }
        return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
      });
      await page.addInitScript((chosen) => {
        localStorage.setItem("siteLanguage", chosen);
        localStorage.setItem("cognitoIdToken", "test-id-token");
      }, language);
      await page.goto("http://localhost:3000/hmrc/receipt/receipts.html?receipt=2026-04-20T12%3A00%3A01.000Z-123456789012.json", {
        waitUntil: "load",
      });
      await expect(page.locator("#receiptContent"), language).toContainText(words);
      await expect(page.locator("#receiptContent"), language).toContainText("e".repeat(64));
      await context.close();
    }
  });
});

// A workbook made by hand, not from a DIY Accounting template: a notes sheet, then a sheet whose
// column C holds the nine boxes from C4 down, with their labels in column B.
async function ownWorkbook(boxes) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
  );
  zip.file(
    "xl/workbook.xml",
    '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Notes" sheetId="1" r:id="rId1"/><sheet name="My VAT" sheetId="2" r:id="rId2"/></sheets></workbook>',
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Quarter to March</t></is></c></row></sheetData></worksheet>',
  );
  const rows = boxes
    .map(
      (value, index) =>
        `<row r="${index + 4}"><c r="B${index + 4}" t="inlineStr"><is><t>Box ${index + 1}</t></is></c>` +
        (typeof value === "number"
          ? `<c r="C${index + 4}"><v>${value}</v></c>`
          : `<c r="C${index + 4}" t="inlineStr"><is><t>${value}</t></is></c>`) +
        "</row>",
    )
    .join("");
  zip.file("xl/worksheets/sheet2.xml", `<worksheet><sheetData>${rows}</sheetData></worksheet>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

const OWN_BOXES = [1200.5, 0, 1200.5, 300.25, 900.25, 6000, 1500, 0, 0];
const FILLED_IDS = {
  vatDueSales: "1,200.50",
  vatDueAcquisitions: "0.00",
  vatReclaimedCurrPeriod: "300.25",
  totalValueSalesExVAT: "6,000",
  totalValuePurchasesExVAT: "1,500",
  totalValueGoodsSuppliedExVAT: "0",
  totalAcquisitionsExVAT: "0",
};

test.describe("the person's own spreadsheet on the VAT card", () => {
  async function openCard(page) {
    const sent = await serveSite(page);
    await page.goto(VAT_URL, { waitUntil: "load" });
    await expect(page.locator("#ownSpreadsheet")).toBeAttached();
    await page.fill("#periodStart", "2026-01-01");
    await page.fill("#periodEnd", "2026-03-31");
    await page.locator("#ownSpreadsheet summary").click();
    return sent;
  }

  test("a workbook that is not a DIY Accounting one fills the boxes from the chosen sheet and cell, and the return carries its source", async ({
    page,
  }) => {
    const sent = await openCard(page);
    const bytes = await ownWorkbook(OWN_BOXES);
    await page.locator("#ownSpreadsheetFile").setInputFiles({ name: "my-vat.xlsx", mimeType: "application/octet-stream", buffer: bytes });
    await expect(page.locator("#ownSpreadsheetSheet option")).toHaveText(["Notes", "My VAT"]);
    await page.locator("#ownSpreadsheetSheet").selectOption("My VAT");
    await page.locator("#ownSpreadsheetCell").fill("C4");
    await page.locator("#ownSpreadsheetFill").click();

    await expect(page.locator("#ownSpreadsheetStatus")).toHaveText(
      "Filled the nine boxes from my-vat.xlsx. Check each one against its cell, then submit.",
    );
    for (const [id, value] of Object.entries(FILLED_IDS)) await expect(page.locator(`#${id}`)).toHaveValue(value);
    await expect(page.locator("#totalVatDue")).toHaveValue("1,200.50");
    await expect(page.locator("#netVatDue")).toHaveValue("900.25");
    await expect(page.locator("#ownSpreadsheetCells li").first()).toHaveText("Box 1 from My VAT!C4: £1,200.50");
    await expect(page.locator("#ownSpreadsheetCells li").last()).toHaveText("Box 9 from My VAT!C12: £0");
    await expectStatementFilled(page, "my-vat.xlsx");

    await page.fill("#vatNumber", "376543219");
    await page.check("#declaration");
    await page.locator("#submitBtn").click();
    await expect(page.locator("#receiptDisplay")).toBeVisible();
    expect(sent[0].fillSource).toEqual({
      route: "own-spreadsheet",
      fileName: "my-vat.xlsx",
      fileSha256: await sha256Hex(bytes),
      periodStart: "2026-01-01",
      periodEnd: "2026-03-31",
    });
    await expect(page.locator("#filedFillSource")).toHaveText("From your own spreadsheet my-vat.xlsx, 1 January 2026 to 31 March 2026.");
  });

  test("a cell that is not a number fills nothing and names the cell", async ({ page }) => {
    await openCard(page);
    const boxes = [...OWN_BOXES];
    boxes[3] = "see notes";
    await page
      .locator("#ownSpreadsheetFile")
      .setInputFiles({ name: "my-vat.xlsx", mimeType: "application/octet-stream", buffer: await ownWorkbook(boxes) });
    await page.locator("#ownSpreadsheetSheet").selectOption("My VAT");
    await page.locator("#ownSpreadsheetCell").fill("C4");
    await page.locator("#ownSpreadsheetFill").click();

    await expect(page.locator("#ownSpreadsheetStatus")).toHaveText("Cell My VAT!C7 holds “see notes”, not a number. Nothing filled.");
    await expect(page.locator("#vatDueSales")).toHaveValue("");
    expect(await page.evaluate(() => window.booksImport.vatFillSource())).toEqual({ route: "typed" });
  });

  test("a nine-box CSV fills the boxes, one box a line or a header row and a row of values", async ({ page }) => {
    await openCard(page);
    const oneALine = OWN_BOXES.map((value, index) => `Box ${index + 1},${value}`).join("\n");
    await page.locator("#ownSpreadsheetFile").setInputFiles({ name: "boxes.csv", mimeType: "text/csv", buffer: Buffer.from(oneALine) });
    await expect(page.locator("#ownSpreadsheetStatus")).toHaveText(
      "Filled the nine boxes from boxes.csv. Check each one against its cell, then submit.",
    );
    for (const [id, value] of Object.entries(FILLED_IDS)) await expect(page.locator(`#${id}`)).toHaveValue(value);
    await expect(page.locator("#ownSpreadsheetCells li").nth(3)).toHaveText("Box 4 from B4: £300.25");
    expect(await page.evaluate(() => window.booksImport.vatFillSource().route)).toBe("own-spreadsheet");

    const headed = `Box 1,Box 2,Box 3,Box 4,Box 5,Box 6,Box 7,Box 8,Box 9\n${[500, 0, 500, 100, 400, 2500, 500, 0, 0].join(",")}\n`;
    await page.locator("#ownSpreadsheetFile").setInputFiles({ name: "row.csv", mimeType: "text/csv", buffer: Buffer.from(headed) });
    await expect(page.locator("#ownSpreadsheetStatus")).toHaveText(
      "Filled the nine boxes from row.csv. Check each one against its cell, then submit.",
    );
    await expect(page.locator("#vatDueSales")).toHaveValue("500.00");
    await expect(page.locator("#ownSpreadsheetCells li").first()).toHaveText("Box 1 from A2: £500.00");
  });
});
