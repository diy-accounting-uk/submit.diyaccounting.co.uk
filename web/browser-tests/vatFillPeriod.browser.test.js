// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatFillPeriod.browser.test.js
// The VAT form's boxes hold the figures of one period, and the form files them for that period only:
// a change of period fills the boxes again from a book the page still holds, or empties them.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const BOOK_DIR = path.join(process.cwd(), "mcp/test/fixtures/brickwork-pro-ltd-vat");
const HELD_DAY_PASS = [{ bundleId: "day-guest", allocated: true, tokensGranted: 3, tokensRemaining: 3 }];
const FILED = { formBundleNumber: "123456789012", processingDate: "2026-04-20T12:00:01.000Z", paymentIndicator: "BANK" };
const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
};

const JANUARY_TO_MARCH = { periodStart: "2026-01-01", periodEnd: "2026-03-31" };
const OCTOBER_TO_DECEMBER = { periodStart: "2025-10-01", periodEnd: "2025-12-31" };
const BOX_1 = { march: "5,760.00", december: "5,550.00" };
const OWN_CSV = "1200.50\n0\n1200.50\n300.25\n900.25\n6002\n1501\n0\n0\n";
const HANDOFF = {
  kind: "vat",
  sourceFileName: "harbour.diya-gl.zip",
  packageVersion: "1.0.0",
  period: JANUARY_TO_MARCH,
  figures: {
    vatDueSales: 700,
    vatDueAcquisitions: 0,
    vatReclaimedCurrPeriod: 100,
    totalValueSalesExVAT: 3500,
    totalValuePurchasesExVAT: 500,
    totalValueGoodsSuppliedExVAT: 0,
    totalAcquisitionsExVAT: 0,
  },
};

async function bookZip() {
  const zip = new JSZip();
  for (const name of ["book.toml", "lines.jsonl"]) zip.file(name, fs.readFileSync(path.join(BOOK_DIR, name)));
  return zip.generateAsync({ type: "nodebuffer" });
}

// The site signed in with an HMRC grant and a pass, the API answered here; answers the bodies of the returns sent.
async function openVatForm(page, { language = "en", address = "", returnAnswer = { status: 200, body: { receipt: FILED } } } = {}) {
  const sent = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    if (url.pathname.startsWith("/api/")) {
      let [status, body] = [200, {}];
      if (url.pathname === "/api/v1/bundle") body = { bundles: HELD_DAY_PASS };
      if (url.pathname === "/api/v1/hmrc/vat/return" && route.request().method() === "POST") {
        sent.push(JSON.parse(route.request().postData()));
        ({ status, body } = returnAnswer);
      }
      return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    }
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return route.fulfill({ status: 404, body: "Not found" });
    return route.fulfill({
      status: 200,
      contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
      body: fs.readFileSync(filePath),
    });
  });
  await page.addInitScript((siteLanguage) => {
    localStorage.setItem("siteLanguage", siteLanguage);
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("cognitoIdToken", "test-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1" }));
    sessionStorage.setItem("hmrcGrantId", "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f");
    sessionStorage.setItem("hmrcTokenScope", "write:vat read:vat");
  }, language);
  await page.goto(`http://localhost:3000/${language === "cy" ? "cy/" : ""}hmrc/vat/submitVat.html${address}`, { waitUntil: "load" });
  await expect(page.locator("#ownSpreadsheet")).toBeAttached();
  await expect.poll(() => page.evaluate(() => typeof window.saveFormDraft)).toBe("function");
  return sent;
}

const handoffAddress = (handoff) => "#books=" + Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url");

async function enterPeriod(page, { periodStart, periodEnd }) {
  await page.fill("#periodStart", periodStart);
  await page.fill("#periodEnd", periodEnd);
}

async function loadBook(page) {
  await page.locator("#booksImportFile").setInputFiles({ name: "brickwork.zip", mimeType: "application/zip", buffer: await bookZip() });
  await expect(page.locator("#vatLoadedLine")).toHaveText("The boxes are filled from brickwork.zip.");
}

async function loadOwnCsv(page) {
  if (!(await page.locator("#ownSpreadsheet").evaluate((details) => details.open))) await page.locator("#ownSpreadsheet summary").click();
  await page.locator("#ownSpreadsheetFile").setInputFiles({ name: "my-vat.csv", mimeType: "text/csv", buffer: Buffer.from(OWN_CSV) });
}

async function pressSubmit(page) {
  if (await page.locator("#vatNumber").isEditable()) await page.fill("#vatNumber", "376543219");
  await page.check("#declaration");
  await page.locator("#submitBtn").click();
}

async function expectEmptied(page, ...words) {
  await expect(page.locator("#vatBoxes")).toHaveClass(/vat-boxes--empty/);
  await expect(page.locator("#vatDueSales")).toHaveValue("");
  await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("");
  await expect(page.locator("#vatRoutes")).toBeVisible();
  for (const text of words) await expect(page.locator("#vatLoadedLine")).toContainText(text);
  expect(await page.evaluate(() => window.booksImport.vatFillSource().route)).toBe("typed");
}

async function expectNothingSent(page, sent) {
  await pressSubmit(page);
  await expect(page.locator(".error-summary, #errorSummary").first()).toBeVisible();
  expect(sent).toEqual([]);
}

test.describe("the period the VAT boxes were filled for", () => {
  test("after a reload, another period empties the boxes, names both periods and sends nothing", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);
    await expect(page.locator("#vatDueSales")).toHaveValue(BOX_1.march);
    await page.reload({ waitUntil: "load" });
    await expect(page.locator("#vatDueSales")).toHaveValue(BOX_1.march);

    await enterPeriod(page, OCTOBER_TO_DECEMBER);

    await expectEmptied(page, "1 January 2026 to 31 March 2026", "1 October 2025 to 31 December 2025");
    await expectNothingSent(page, sent);
  });

  test("a period the loaded book does not carry empties the boxes, and a period it carries fills them again", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);

    await page.fill("#periodEnd", "2026-04-29");
    await expect(page.locator("#booksImportStatus")).toContainText("Nothing filled");
    await expectEmptied(page, "1 January 2026 to 31 March 2026", "1 January 2026 to 29 April 2026");
    await expectNothingSent(page, sent);

    await enterPeriod(page, OCTOBER_TO_DECEMBER);
    await expect(page.locator("#vatDueSales")).toHaveValue(BOX_1.december);
    await expect(page.locator("#vatRoutes")).toBeHidden();
    await pressSubmit(page);
    await expect(page.locator("#receiptDisplay")).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ ...OCTOBER_TO_DECEMBER, vatDueSales: 5550, fillSource: OCTOBER_TO_DECEMBER });
  });

  test("a refused second file empties the boxes, names both files and sends nothing", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);
    await page.locator("#booksImportFile").setInputFiles({ name: "notes.zip", mimeType: "application/zip", buffer: Buffer.from("notes") });
    await expect(page.locator("#booksImportStatus")).toContainText("Could not import notes.zip");
    await expect(page.locator("#booksImportStatus")).toBeVisible();

    await expectEmptied(page, "The boxes held the figures from brickwork.zip. notes.zip filled nothing");
    await expectNothingSent(page, sent);

    await enterPeriod(page, OCTOBER_TO_DECEMBER);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await expect(page.locator("#vatDueSales")).toHaveValue("");
    await page.reload({ waitUntil: "load" });
    await expect(page.locator("#periodEnd")).toHaveValue(JANUARY_TO_MARCH.periodEnd);
    await expect(page.locator("#vatDueSales")).toHaveValue("");

    await loadBook(page);
    await expect(page.locator("#vatDueSales")).toHaveValue(BOX_1.march);
  });

  test("a second DIYA-GL book that is not VAT registered empties the boxes and says why", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);
    const toml = fs.readFileSync(path.join(BOOK_DIR, "book.toml"), "utf8");
    const zip = new JSZip();
    zip.file("book.toml", toml.replace('"diya-gl:vatRegistered" = true', '"diya-gl:vatRegistered" = false'));
    zip.file("lines.jsonl", fs.readFileSync(path.join(BOOK_DIR, "lines.jsonl")));
    const buffer = await zip.generateAsync({ type: "nodebuffer" });
    await page.locator("#booksImportFile").setInputFiles({ name: "other.zip", mimeType: "application/zip", buffer });

    await expect(page.locator("#booksImportStatus")).toContainText("carries no VAT return. Nothing filled.");
    await expectEmptied(page, "The boxes held the figures from brickwork.zip. other.zip filled nothing");
    await expectNothingSent(page, sent);
  });

  test("an own spreadsheet that is refused empties the boxes that a book filled", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);
    await page.locator("#vatChangeSourceButton").click();
    await page.locator("#ownSpreadsheet summary").click();
    await page.locator("#ownSpreadsheetFile").setInputFiles({ name: "my-vat.csv", mimeType: "text/csv", buffer: Buffer.from("a\nb\n") });

    await expect(page.locator("#ownSpreadsheetStatus")).toContainText("Nothing filled.");
    await expect(page.locator("#booksImportStatus")).toHaveText("");
    await expectEmptied(page, "The boxes held the figures from brickwork.zip. my-vat.csv filled nothing");
    await expectNothingSent(page, sent);
  });

  test("a DIYA-GL book with nothing in the period fills nothing until the person says so, and then nil", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);
    const zip = new JSZip();
    const lines = fs.readFileSync(path.join(BOOK_DIR, "lines.jsonl"), "utf8").trim().split("\n");
    const isTrade = ({ sourceJournalID }) => ["sales", "purchases"].includes(sourceJournalID);
    const inQuarter = ({ postingDate }) => postingDate >= JANUARY_TO_MARCH.periodStart && postingDate <= JANUARY_TO_MARCH.periodEnd;
    const quiet = lines.filter((line) => !isTrade(JSON.parse(line)) || !inQuarter(JSON.parse(line)));
    expect(quiet.length).toBeLessThan(lines.length);
    zip.file("book.toml", fs.readFileSync(path.join(BOOK_DIR, "book.toml")));
    zip.file("lines.jsonl", quiet.join("\n"));
    const buffer = await zip.generateAsync({ type: "nodebuffer" });
    await page.locator("#booksImportFile").setInputFiles({ name: "quiet.zip", mimeType: "application/zip", buffer });

    await expect(page.locator("#booksImportStatus")).toContainText(
      "quiet.zip has no sales or purchases for the period 1 January 2026 to 31 March 2026. Nothing filled.",
    );
    await expectEmptied(page, "The boxes held the figures from brickwork.zip. quiet.zip filled nothing");
    await expect(page.locator("#submitBtn")).toBeDisabled();
    await expect(page.locator("#submitOffReason")).toHaveText(
      "You cannot submit: say that you had nothing to declare for this period, or load the records that hold it.",
    );
    expect(sent).toEqual([]);

    await enterPeriod(page, OCTOBER_TO_DECEMBER);
    await expect(page.locator("#vatDueSales")).toHaveValue(BOX_1.december);
    await expect(page.locator("#booksImportNil")).toBeHidden();
    await enterPeriod(page, JANUARY_TO_MARCH);
    await page.getByRole("button", { name: "I had nothing to declare for 1 January 2026 to 31 March 2026" }).click();
    await expect(page.locator("#vatDueSales")).toHaveValue("0.00");
    await expect(page.locator("#totalValuePurchasesExVAT")).toHaveValue("0");
    await expect(page.locator("#vatPeriodNote")).toContainText("All nine boxes are nil.");
    await pressSubmit(page);
    await expect(page.locator("#receiptDisplay")).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ ...JANUARY_TO_MARCH, vatDueSales: 0, netVatDue: 0, fillSource: { fileName: "quiet.zip" } });
  });

  test("the form after a filed return holds no figures and no ticked declaration, and sends nothing again", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);
    await pressSubmit(page);
    await expect(page.locator("#receiptDisplay")).toBeVisible();
    await page.locator("#toggleFormBtn").click();

    await expectEmptied(page, "Your return for 1 January 2026 to 31 March 2026 is filed, so the boxes are empty.");
    await expect(page.locator("#declaration")).not.toBeChecked();
    await pressSubmit(page);
    await expect(page.locator(".error-summary, #errorSummary").first()).toBeVisible();
    expect(sent).toHaveLength(1);

    await enterPeriod(page, OCTOBER_TO_DECEMBER);
    await expect(page.locator("#vatDueSales")).toHaveValue("");
    await loadBook(page);
    await expect(page.locator("#vatDueSales")).toHaveValue(BOX_1.december);
  });

  test("the person's own spreadsheet records the form's period, and another period empties the boxes", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadOwnCsv(page);
    await expect(page.locator("#vatDueSales")).toHaveValue("1,200.50");
    expect(await page.evaluate(() => window.booksImport.vatFillSource())).toMatchObject({ route: "own-spreadsheet", ...JANUARY_TO_MARCH });

    await enterPeriod(page, OCTOBER_TO_DECEMBER);
    await expectEmptied(page, "1 January 2026 to 31 March 2026", "1 October 2025 to 31 December 2025");
    await expect(page.locator("#ownSpreadsheetStatus")).toHaveText("");
    await expectNothingSent(page, sent);

    await loadOwnCsv(page);
    await expect(page.locator("#vatDueSales")).toHaveValue("1,200.50");
    await pressSubmit(page);
    await expect(page.locator("#receiptDisplay")).toBeVisible();
    expect(sent[0]).toMatchObject({ ...OCTOBER_TO_DECEMBER, fillSource: { route: "own-spreadsheet", ...OCTOBER_TO_DECEMBER } });
  });

  test("the person's own spreadsheet waits for the period", async ({ page }) => {
    await openVatForm(page);
    await loadOwnCsv(page);
    await expect(page.locator("#ownSpreadsheetStatus")).toHaveText(
      "Choose the VAT period first, then load my-vat.csv again. Nothing filled.",
    );
    await expect(page.locator("#vatDueSales")).toHaveValue("");

    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadOwnCsv(page);
    await expect(page.locator("#vatDueSales")).toHaveValue("1,200.50");
  });

  test("figures sent for another period than the kept draft fill for their own period", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, OCTOBER_TO_DECEMBER);
    await loadBook(page);
    await page.evaluate((text) => {
      sessionStorage.setItem("booksHandoff", JSON.stringify({ text }));
      window.booksImport.applyPendingHandoff();
    }, JSON.stringify(HANDOFF));

    await expect(page.locator("#vatLoadedLine")).toHaveText("The boxes are filled from harbour.diya-gl.zip.");
    await expect(page.locator("#vatDueSales")).toHaveValue("700.00");
    expect(await page.evaluate(() => window.booksImport.vatFillSource())).toMatchObject(JANUARY_TO_MARCH);
    await page.fill("#periodEnd", "2026-04-30");
    await expectEmptied(page, "1 January 2026 to 31 March 2026", "1 January 2026 to 30 April 2026");
  });

  test("a draft kept for one period does not fill a form whose address names another", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);
    await page.goto("http://localhost:3000/hmrc/vat/submitVat.html?periodEnd=2025-12-31", { waitUntil: "load" });
    await expect(page.locator("#periodStart")).toHaveValue("2026-01-01");
    await expectEmptied(page, "1 January 2026 to 31 March 2026", "1 January 2026 to 31 December 2025");
  });

  const LEAVES_OUT = "a book fills it and says what it leaves out";
  const FILLS_WHOLE = "a book fills the whole of it";
  const FILLS_NOTHING = "a book says that it fills nothing";
  for (const [kind, periodStart, periodEnd, ofBook] of [
    ["a month", "2026-03-01", "2026-03-31", LEAVES_OUT],
    ["a year", "2025-04-01", "2026-03-31", FILLS_WHOLE],
    ["a first period of an odd length", "2025-05-14", "2025-07-31", LEAVES_OUT],
    ["a first period of more than three months", "2025-05-14", "2025-09-30", FILLS_WHOLE],
    ["a quarter that does not end on a month end", "2026-01-08", "2026-04-07", FILLS_NOTHING],
  ]) {
    test(`a return for ${kind} goes from sent figures and from an own spreadsheet, and ${ofBook}`, async ({ page }) => {
      const period = { periodStart, periodEnd };
      const sent = await openVatForm(page);
      await enterPeriod(page, period);
      await page.locator("#booksImportFile").setInputFiles({ name: "brickwork.zip", mimeType: "application/zip", buffer: await bookZip() });
      if (ofBook !== FILLS_NOTHING) {
        await expect(page.locator("#booksImportStatus")).toContainText("Filled the nine boxes from brickwork.zip");
        const leftOut = expect(page.locator("#booksImportStatus"));
        await (ofBook === LEAVES_OUT ? leftOut : leftOut.not).toContainText(/\d+ entries dated before .+ are in no box/);
        await expect(page.locator("#vatDueSales")).not.toHaveValue("");
        await page.locator("#vatChangeSourceButton").click();
      } else {
        await expect(page.locator("#booksImportStatus")).toContainText("Nothing filled.");
        await expect(page.locator("#vatDueSales")).toHaveValue("");
      }

      await loadOwnCsv(page);
      await expect(page.locator("#vatLoadedLine")).toHaveText("The boxes are filled from my-vat.csv.");
      await pressSubmit(page);
      await expect(page.locator("#receiptDisplay")).toBeVisible();
      expect(sent[0]).toMatchObject({ ...period, fillSource: { route: "own-spreadsheet", ...period } });

      for (const [index, route] of ["diya-gl-book", "summary-entry", "mcp-link"].entries()) {
        await page.goto("about:blank");
        const link = handoffAddress({ ...HANDOFF, route, period });
        await page.goto(`http://localhost:3000/hmrc/vat/submitVat.html${link}`, { waitUntil: "load" });
        await expect(page.locator("#vatDueSales")).toHaveValue("700.00");
        await expect(page.locator("#periodStart")).toHaveValue(periodStart);
        await pressSubmit(page);
        await expect(page.locator("#receiptDisplay")).toBeVisible();
        expect(sent[index + 1]).toMatchObject({ ...period, fillSource: { route, ...period } });
      }
    });
  }

  test("the submission stops and names both periods when the form's period changed with no event", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);
    await page.evaluate(() => {
      document.getElementById("periodStart").value = "2025-10-01";
      document.getElementById("periodEnd").value = "2025-12-31";
    });
    await pressSubmit(page);
    const summary = page.locator(".error-summary, #errorSummary").first();
    await expect(summary).toContainText("1 January 2026 to 31 March 2026");
    await expect(summary).toContainText("1 October 2025 to 31 December 2025");
    expect(sent).toEqual([]);
  });

  test("a period changed and changed back puts the same figures back, with nothing to load again", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadOwnCsv(page);
    await expect(page.locator("#vatDueSales")).toHaveValue("1,200.50");
    const before = await page.evaluate(() => window.booksImport.vatFillSource());

    for (const otherEnd of ["2026-04-30", ""]) {
      await page.fill("#periodEnd", otherEnd);
      await expect(page.locator("#vatBoxes")).toHaveClass(/vat-boxes--empty/);
      await page.fill("#periodEnd", JANUARY_TO_MARCH.periodEnd);
      await expect(page.locator("#vatDueSales")).toHaveValue("1,200.50");
      await expect(page.locator("#netVatDue")).toHaveValue("900.25");
      await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("6,002");
      await expect(page.locator("#vatLoadedLine")).toHaveText("The boxes are filled from my-vat.csv.");
      await expect(page.locator("#vatRoutes")).toBeHidden();
      expect(await page.evaluate(() => window.booksImport.vatFillSource())).toEqual(before);
    }

    await pressSubmit(page);
    await expect(page.locator("#receiptDisplay")).toBeVisible();
    expect(sent[0]).toMatchObject({ ...JANUARY_TO_MARCH, vatDueSales: 1200.5, netVatDue: 900.25, fillSource: before });
  });

  for (const [kind, near, own] of [
    ["ends on 2 April", ["2026-01-01", "2026-04-02"], JANUARY_TO_MARCH],
    ["starts on 30 March", ["2025-03-30", "2025-06-30"], { periodStart: "2025-04-01", periodEnd: "2025-06-30" }],
  ]) {
    test(`a return that ${kind} fills nothing from a quarter's book or own spreadsheet, and says why`, async ({ page }) => {
      const [periodStart, periodEnd] = near;
      const day = (isoDate) => page.evaluate((date) => window.longDate.dayText(date), isoDate);
      const sent = await openVatForm(page);
      await enterPeriod(page, own);
      await loadBook(page);
      await enterPeriod(page, { periodStart, periodEnd });
      await expect(page.locator("#booksImportStatus")).toContainText("Nothing filled.");
      const periods = [
        `${await day(own.periodStart)} to ${await day(own.periodEnd)}`,
        `${await day(periodStart)} to ${await day(periodEnd)}`,
      ];
      await expectEmptied(page, ...periods);

      await enterPeriod(page, own);
      await expect(page.locator("#vatDueSales")).not.toHaveValue("");
      await page.locator("#vatChangeSourceButton").click();
      await loadOwnCsv(page);
      await expect(page.locator("#vatDueSales")).toHaveValue("1,200.50");
      await enterPeriod(page, { periodStart, periodEnd });
      await expectEmptied(page, ...periods);
      await expectNothingSent(page, sent);
    });
  }

  test("a start changed to 3 January fills again from that day, and says that an entry before it is left out", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);
    await enterPeriod(page, { ...JANUARY_TO_MARCH, periodStart: "2026-01-03" });
    await expect(page.locator("#booksImportStatus")).toContainText("1 entry dated before 3 January 2026 is in no box");
    expect(await page.evaluate(() => window.booksImport.vatFillSource())).toMatchObject({
      periodStart: "2026-01-03",
      periodEnd: "2026-03-31",
    });
    await enterPeriod(page, JANUARY_TO_MARCH);
    await expect(page.locator("#booksImportStatus")).not.toContainText("in no box");
  });

  for (const [language, texts] of [
    ["en", ["1 January 2026 to 31 March 2026", "2 January 2026 to 31 March 2026"]],
    ["cy", ["1 Ionawr 2026 hyd at 31 Mawrth 2026", "2 Ionawr 2026 hyd at 31 Mawrth 2026"]],
  ]) {
    test(`a link's figures for dates near the return's name both periods beside the boxes (${language})`, async ({ page }) => {
      const near = { periodStart: "2026-01-02", periodEnd: "2026-03-31" };
      const sent = await openVatForm(page, { language, address: handoffAddress({ ...HANDOFF, route: "mcp-link" }) });
      await expect(page.locator("#vatDueSales")).toHaveValue("700.00");
      // The live region is in the page before its text, with no room taken, so a screen reader speaks the text.
      const note = page.locator("#vatPeriodNote");
      await expect(note).toHaveText("");
      await expect(note).toHaveAttribute("role", "status");
      expect(await note.evaluate((region) => [getComputedStyle(region).display, region.hidden, region.offsetHeight])).toEqual([
        "block",
        false,
        0,
      ]);
      await enterPeriod(page, near);
      await expect(page.locator("#vatDueSales")).toHaveValue("700.00");
      await expect(page.locator("#vatPeriodNote")).toBeVisible();
      for (const text of texts) await expect(page.locator("#vatPeriodNote")).toContainText(text);

      await page.reload({ waitUntil: "load" });
      await expect(page.locator("#vatPeriodNote")).toContainText(texts[1]);
      await pressSubmit(page);
      await expect(page.locator("#receiptDisplay")).toBeVisible();
      expect(sent[0]).toMatchObject({ ...near, fillSource: { route: "mcp-link", figuresOnly: true, ...JANUARY_TO_MARCH } });
    });
  }

  for (const [language, words] of [
    ["en", "do not say which VAT period they are for. The boxes are empty: load your records again."],
    ["cy", "llwythwch eich cofnodion eto."],
  ]) {
    test(`a draft whose figures name no period opens empty and says why (${language})`, async ({ page }) => {
      await page.addInitScript((draft) => sessionStorage.setItem("vat_form_draft", JSON.stringify(draft)), {
        ...JANUARY_TO_MARCH,
        vatDueSales: "1200.50",
        _fill: { source: { route: "own-spreadsheet", fileName: "my-vat.csv" }, cells: {} },
      });
      await openVatForm(page, { language });
      await expectEmptied(page, words);
      await expect(page.locator("#periodEnd")).toHaveValue(JANUARY_TO_MARCH.periodEnd);
    });
  }

  test("a blank date empties the boxes, and the message follows the period to the end of the typing", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadOwnCsv(page);
    await expect(page.locator("#vatDueSales")).toHaveValue("1,200.50");
    await page.fill("#periodEnd", "");
    await expectEmptied(page, "1 January 2026 to 31 March 2026", "choose the period");
    await page.fill("#periodEnd", "2026-02-28");
    await expect(page.locator("#vatLoadedLine")).toContainText("1 January 2026 to 28 February 2026");
  });

  test("the message is in Welsh on the Welsh page", async ({ page }) => {
    await openVatForm(page, { language: "cy" });
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadOwnCsv(page);
    await expect(page.locator("#vatDueSales")).toHaveValue("1,200.50");
    await enterPeriod(page, OCTOBER_TO_DECEMBER);
    await expect(page.locator("#vatLoadedLine")).toContainText("1 Ionawr 2026 hyd at 31 Mawrth 2026");
    await expect(page.locator("#vatLoadedLine")).toContainText("1 Hydref 2025 hyd at 31 Rhagfyr 2025");
    await expect(page.locator("#vatLoadedLine")).not.toContainText("boxes");
  });

  test("a book's refusals are in Welsh on the Welsh page, with their dates", async ({ page }) => {
    await openVatForm(page, { language: "cy" });
    const status = page.locator("#booksImportStatus");
    await page.locator("#booksImportFile").setInputFiles({ name: "brickwork.zip", mimeType: "application/zip", buffer: await bookZip() });
    await expect(status).toContainText("Mae’r llyfr hwn yn cwmpasu cyfnodau TAW sy’n dod i ben ar ddiwedd mis");
    await expect(status).toContainText("30 Mehefin 2026");
    for (const [periodStart, periodEnd, words] of [
      ["2031-01-01", "2031-03-31", "Nid oes cyfnod TAW yn y llyfr DIYA-GL hwn sy’n dod i ben ar 31 Mawrth 2031"],
      ["", "2026-03-15", "nid yw 15 Mawrth 2026 yn un"],
      [
        "2025-03-08",
        "2025-06-30",
        "Mae misoedd y llyfr DIYA-GL hwn yn dechrau ar 1 Ebrill 2025, felly nid yw’r cyfnod TAW o 8 Mawrth 2025",
      ],
      ["", "2025-02-28", "Mae’r cyfnod sy’n dod i ben ar 28 Chwefror 2025 cyn blwyddyn gyfrifyddu’r llyfr"],
    ]) {
      await enterPeriod(page, { periodStart, periodEnd });
      await expect(status).toContainText(words);
      await expect(status).toContainText("Ni lenwyd dim.");
      await expect(status).not.toContainText(/\d{4}-\d{2}-\d{2}|\bperiod|\bbook\b/);
    }
  });
});

test.describe("the line that says to file a link's figures", () => {
  const FILE_IT = "Check it in the form below, then file it.";
  const LINK = handoffAddress({ ...HANDOFF, route: "mcp-link" });

  // The figures' link names no VAT registration number, so the panel asks for it before it says to file.
  async function expectSaysToFile(page) {
    await page.fill("#vatNumber", "376543219");
    await expect(page.locator("#handoffArrival")).toContainText(FILE_IT);
  }

  for (const [outcome, returnAnswer, words] of [
    ["a filed return", { status: 200, body: { receipt: FILED } }, "VAT return submitted successfully"],
    ["an outcome that is not known", { status: 504, body: { message: "m", code: "ANSWER_NOT_RECEIVED" } }, "Submit does not know yet"],
    ["a fault at HMRC", { status: 500, body: { message: "m", hmrcResponseCode: 500 } }, "Submit does not know yet"],
    [
      "a period that HMRC has",
      { status: 409, body: { message: "m", reason: "obligation_already_fulfilled" } },
      "HMRC already has a return",
    ],
  ]) {
    test(`is gone after ${outcome}`, async ({ page }) => {
      await openVatForm(page, { address: LINK, returnAnswer });
      await expectSaysToFile(page);
      await expect(page.locator("#vatDueSales")).toHaveValue("700.00");
      await pressSubmit(page);
      await expect(page.locator("main")).toContainText(words, { timeout: 20_000, useInnerText: true });
      await expect(page.locator("body")).not.toContainText("then file it", { useInnerText: true });
    });
  }

  test("is gone when another period empties the boxes, and stays away when they fill again", async ({ page }) => {
    await openVatForm(page, { address: LINK });
    await expectSaysToFile(page);
    await page.fill("#periodEnd", "2026-04-30");
    await expect(page.locator("#vatBoxes")).toHaveClass(/vat-boxes--empty/);
    await expect(page.locator("#handoffArrival")).toHaveCount(0);
    await page.fill("#periodEnd", JANUARY_TO_MARCH.periodEnd);
    await expect(page.locator("#vatDueSales")).toHaveValue("700.00");
    await expect(page.locator("#handoffArrival")).toHaveCount(0);
  });

  test("is gone when another file fills the boxes, and when that file fills nothing", async ({ page }) => {
    await openVatForm(page, { address: LINK });
    await expect(page.locator("#vatDueSales")).toHaveValue("700.00");
    await page.locator("#booksImportFile").setInputFiles({ name: "notes.zip", mimeType: "application/zip", buffer: Buffer.from("notes") });
    await expect(page.locator("#booksImportStatus")).toContainText("Could not import notes.zip");
    await expect(page.locator("#handoffArrival")).toHaveCount(0);
    await loadBook(page);
    await expect(page.locator("#handoffArrival")).toHaveCount(0);
  });
});

test.describe("the reason a file or a link filled nothing", () => {
  test("a link that cannot be used empties a kept draft and keeps the cards open, and a later fill closes them", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);
    await page.goto("about:blank");
    await page.goto("http://localhost:3000/hmrc/vat/submitVat.html#books=!!!", { waitUntil: "load" });
    await expect(page.locator("#vatLoadedLine")).toHaveText(
      "The boxes held the figures from brickwork.zip. They are empty now, because you opened a link for other figures.",
    );
    await expect(page.locator("#vatDueSales")).toHaveValue("");
    await expect(page.locator("#booksImportStatus")).toBeVisible();
    await expect(page.locator("#booksImportStatus")).toContainText("Open the whole link again");
    await expect(page.locator("#vatRoutes")).toBeVisible();
    await expect(page.locator("#handoffArrival")).toContainText("The figures sent to this form filled nothing.");

    await loadOwnCsv(page);
    await expect(page.locator("#handoffArrival")).toHaveCount(0);
    await expect(page.locator("#vatDueSales")).toHaveValue("1,200.50");
    await expect(page.locator("#vatRoutes")).toBeHidden();
    await expect(page.locator("#booksImportStatus")).toHaveText("");
  });

  test("the status line shows before its text arrives", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, JANUARY_TO_MARCH);
    await loadBook(page);
    await expect(page.locator("#vatRoutes")).toBeHidden();
    await page.evaluate(() => {
      const status = document.getElementById("booksImportStatus");
      window.writes = [];
      let shownAt = null;
      const watch = () => {
        if (shownAt === null && status.checkVisibility()) shownAt = performance.now();
        requestAnimationFrame(watch);
      };
      watch();
      new MutationObserver(() => {
        if (status.textContent.includes("Nothing filled")) window.writes.push(shownAt !== null && performance.now() > shownAt);
      }).observe(status, { childList: true, characterData: true, subtree: true });
    });
    await page.fill("#periodEnd", "2026-04-29");
    await expect(page.locator("#booksImportStatus")).toContainText("Nothing filled");
    expect(await page.evaluate(() => window.writes)).toEqual([true]);
  });
});

for (const width of [390, 320]) {
  test(`at ${width} pixels the button that takes the focus after an own spreadsheet fills is on the screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await openVatForm(page);
    // Safari has no scroll anchoring, which would bring the button into view by itself here.
    await page.addStyleTag({ content: "* { overflow-anchor: none !important; }" });
    await enterPeriod(page, JANUARY_TO_MARCH);
    await page.locator("#ownSpreadsheet summary").click();
    await page.locator("#ownSpreadsheetFile").focus();
    await page.locator("#ownSpreadsheetFile").evaluate((input) => input.scrollIntoView({ block: "start", behavior: "instant" }));
    await expect(page.locator("#vatLoadedLine")).not.toBeInViewport();
    await loadOwnCsv(page);
    await expect(page.locator("#vatChangeSourceButton")).toBeFocused();
    await expect(page.locator("#vatChangeSourceButton")).toBeInViewport({ ratio: 1 });

    // The cookie banner lies over the foot of the screen, and the button is under it until the page scrolls.
    await page.evaluate(() => {
      const banner = Object.assign(document.createElement("div"), { id: "consent-banner" });
      banner.style.cssText = "position:fixed;left:0;right:0;bottom:0;height:220px;background:#fff;z-index:9";
      document.body.append(banner);
      document.documentElement.style.setProperty("--consent-banner-height", "220px");
      document.getElementById("vatChangeSourceButton").click();
      document.getElementById("booksImportChoose").focus({ preventScroll: true });
      const button = document.getElementById("vatChangeSourceButton");
      window.scrollBy({ top: button.getBoundingClientRect().bottom - (window.innerHeight - 10), behavior: "instant" });
      const fill = window.booksImport.vatFillSource();
      window.booksImport.restoreVatFill(fill, {});
    });
    await expect(page.locator("#vatChangeSourceButton")).toBeFocused();
    const places = () =>
      page.evaluate(() => ["vatChangeSourceButton", "consent-banner"].map((id) => document.getElementById(id).getBoundingClientRect()));
    await expect.poll(async () => places().then(([button, banner]) => button.bottom <= banner.top && button.top >= 0)).toBe(true);
  });
}
