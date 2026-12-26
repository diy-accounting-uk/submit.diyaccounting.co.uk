// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatWholeReturn.browser.test.js
// The VAT form asks before it fills from records that are not the whole return: the days of the period outside the book's
// year, and an entry on the side of a refund. Submit is off until the person answers, and the answer goes with the return.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { deflateRawSync } from "node:zlib";
import { readBookSource, writeBookJson, writeDiyaGlZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { stampBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/provenance.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const BOOK_TOML = fs.readFileSync(path.join(process.cwd(), "mcp/test/fixtures/brickwork-pro-ltd-vat-long-codes/book.toml"), "utf8");
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const PASS = [{ bundleId: "day-guest", allocated: true, tokensGranted: 3, tokensRemaining: 3 }];
const FILED = { formBundleNumber: "123456789012", processingDate: "2026-05-20T12:00:01.000Z", paymentIndicator: "BANK" };
const CONTENT_TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json" };

const OVER_THE_YEAR_END = { periodStart: "2026-02-01", periodEnd: "2026-04-30" };
const INSIDE_THE_YEAR = { periodStart: "2026-01-01", periodEnd: "2026-03-31" };
const APRIL = [{ from: "2026-04-01", to: "2026-04-30" }];
const QUESTION_IS_OPEN = "You cannot submit: answer the question about your records first.";

const sale = (entryNumber, postingDate, amount, more = {}) => ({
  entryNumber,
  sourceJournalID: "sales",
  postingDate,
  accountMainID: "sales-product-a",
  amount,
  documentType: "invoice",
  documentReference: `INV-${entryNumber}`,
  detailComment: "Acme Ltd",
  taxCode: "S",
  taxRate: 0.2,
  ...more,
});
const FEBRUARY = sale("TXN-0001", "2026-02-10", 1200);
const IN_APRIL = sale("TXN-0002", "2026-04-10", 600);

const nextYear = (toml) =>
  toml.replace("periodCoveredStart = 2025-04-01", "periodCoveredStart = 2026-04-01").replace("End = 2026-03-31", "End = 2027-03-31");

async function zipOf(toml, lines) {
  const zip = new JSZip();
  zip.file("book.toml", toml);
  zip.file("lines.jsonl", lines.map((line) => JSON.stringify(line)).join("\n") + "\n");
  return zip.generateAsync({ type: "nodebuffer" });
}

const fileOf = async (name, toml, lines) => ({ name, mimeType: "application/zip", buffer: await zipOf(toml, lines) });
const oldYear = (lines = [FEBRUARY]) => fileOf("old-year.zip", BOOK_TOML, lines);
const newYear = (lines = [IN_APRIL], toml = BOOK_TOML) => fileOf("new-year.zip", nextYear(toml), lines);

async function openVatForm(page, address = "", language = "en") {
  const sent = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    if (url.pathname.startsWith("/api/")) {
      let body = url.pathname === "/api/v1/bundle" ? { bundles: PASS } : {};
      if (url.pathname === "/api/v1/hmrc/vat/return" && route.request().method() === "POST") {
        sent.push(JSON.parse(route.request().postData()));
        body = { receipt: FILED };
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    }
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return route.fulfill({ status: 404, body: "Not found" });
    const contentType = CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream";
    return route.fulfill({ status: 200, contentType, body: fs.readFileSync(filePath) });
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

async function enterPeriod(page, { periodStart, periodEnd }) {
  await page.fill("#periodStart", periodStart);
  await page.fill("#periodEnd", periodEnd);
}

const load = async (page, file) => page.locator("#booksImportFile").setInputFiles(await file);

async function answer(page, words) {
  await page.getByRole("radio", { name: words }).check();
  await page.locator("#recordsQuestionContinue").click();
}

async function expectAsked(page) {
  await expect(page.locator("#vatQuestion")).toBeVisible();
  await expect(page.locator("#vatDueSales")).toHaveValue("");
  await expect(page.locator("#submitBtn")).toBeDisabled();
  await expect(page.locator("#submitOffReason")).toHaveText(QUESTION_IS_OPEN);
}

async function submit(page) {
  await page.fill("#vatNumber", "376543219");
  await page.check("#declaration");
  await page.locator("#submitBtn").click();
  await expect(page.locator("#receiptDisplay")).toBeVisible();
}

const linkOf = (handoff) => "#books=" + Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url");
const figuresLink = (more) => ({
  kind: "vat",
  route: "mcp-link",
  sourceFileName: "Harbour",
  packageVersion: "1.2.3",
  period: OVER_THE_YEAR_END,
  figures: {
    vatDueSales: 200,
    vatDueAcquisitions: 0,
    vatReclaimedCurrPeriod: 0,
    totalValueSalesExVAT: 1000,
    totalValuePurchasesExVAT: 0,
    totalValueGoodsSuppliedExVAT: 0,
    totalAcquisitionsExVAT: 0,
  },
  ...more,
});

test.describe("a period that the DIYA-GL book does not hold whole", () => {
  test("is asked about before a box fills, and No fills it and goes with the return", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, OVER_THE_YEAR_END);
    await load(page, oldYear());
    await expect(page.locator("#recordsQuestionIntro")).toHaveText(
      "This VAT period runs to 30 April 2026, and this DIYA-GL book ends on 31 March 2026.",
    );
    await expect(page.locator("#vatQuestion legend")).toHaveText("Did the business sell or buy anything from 1 to 30 April 2026?");
    await expectAsked(page);
    await expect(page.locator("#booksImportStatus")).toHaveText(
      "Answer the question about old-year.zip and the boxes fill. Nothing filled yet.",
    );
    await page.addScriptTag({ path: AXE_CORE_PATH });
    const violations = await page.evaluate(async () => (await window.axe.run("#vatQuestion")).violations.map(({ id }) => id));
    expect(violations).toEqual([]);
    await page.locator("#vatBoxes").screenshot({ path: "target/browser-test-results/vat-whole-return/days.png" });

    await page.locator("#recordsQuestionContinue").click();
    await expect(page.locator("#recordsQuestionProblem")).toHaveText("Choose an answer.");
    await answer(page, /^No\./);
    await expect(page.locator("#vatDueSales")).toHaveValue("200.00");
    await expect(page.locator("#vatQuestion")).toBeHidden();
    await expect(page.locator("#vatLoadedLine")).toBeFocused();
    await expect(page.locator("#vatDaysOutsideLine")).toHaveText(
      "You said that the business sold and bought nothing on these days: 1 April 2026 to 30 April 2026.",
    );
    await submit(page);
    expect(sent[0]).toMatchObject({ ...OVER_THE_YEAR_END, vatDueSales: 200, fillSource: { nothingOn: APRIL } });
    await expect(page.locator("#filedDaysOutside")).toHaveText(
      "You said that the business sold and bought nothing on these days: 1 April 2026 to 30 April 2026.",
    );
    await expect(page.locator("#filedNotRefundsItem")).toBeHidden();
  });

  test("fills from both years' books, and names both", async ({ page }) => {
    const sent = await openVatForm(page);
    await enterPeriod(page, OVER_THE_YEAR_END);
    await load(page, oldYear());
    await expectAsked(page);
    const chooser = page.waitForEvent("filechooser");
    await answer(page, /another DIYA-GL book or spreadsheet/);
    await (await chooser).setFiles(await newYear());
    await expect(page.locator("#vatDueSales")).toHaveValue("300.00");
    await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("1,500");
    await expect(page.locator("#vatFillSourceLine")).toContainText("old-year.zip and new-year.zip");
    await submit(page);
    expect(sent[0].fillSource).toMatchObject({ fileName: "old-year.zip", otherFileName: "new-year.zip" });
    expect(sent[0].fillSource).not.toHaveProperty("nothingOn");
  });

  test("adds the exact pounds of both files before it rounds them, from two files and from a link's figures with a file", async ({
    page,
  }) => {
    // The sales are 100.40 and 200.40 without VAT.
    const [old, next] = [oldYear([sale("TXN-0001", "2026-02-10", 120.48)]), newYear([sale("TXN-0002", "2026-04-10", 240.48)])];
    const addNewYear = async () => {
      const chooser = page.waitForEvent("filechooser");
      await answer(page, /another DIYA-GL book or spreadsheet/);
      await (await chooser).setFiles(await next);
      await expect(page.locator("#vatDueSales")).toHaveValue("60.16");
      await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("301");
    };
    await openVatForm(page);
    await enterPeriod(page, OVER_THE_YEAR_END);
    await load(page, old);
    await expectAsked(page);
    await addNewYear();

    const link = figuresLink({ notCovered: [{ ...APRIL[0], lines: 0 }] });
    const hmrcExact = {
      totalValueSalesExVAT: 100.4,
      totalValuePurchasesExVAT: 0,
      totalValueGoodsSuppliedExVAT: 0,
      totalAcquisitionsExVAT: 0,
    };
    const figures = { ...link.figures, vatDueSales: 20.08, totalValueSalesExVAT: 100 };
    await page.goto("about:blank");
    await openVatForm(page, linkOf({ ...link, figures, hmrcExact }));
    await expectAsked(page);
    await addNewYear();
  });

  test("takes no second file that has the same days, is another business's, or cannot be read, and asks again", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, OVER_THE_YEAR_END);
    await load(page, oldYear());
    await expectAsked(page);
    const otherBusiness = BOOK_TOML.replace('vatNumber" = "376543219"', 'vatNumber" = "239849510"');
    expect(otherBusiness).not.toBe(BOOK_TOML);
    const refused = [
      [await oldYear(), "old-year.zip does not hold 1 April 2026 to 30 April 2026 either."],
      [await newYear([IN_APRIL], otherBusiness), "new-year.zip is for VAT registration number 239849510"],
      [{ name: "notes.zip", mimeType: "application/zip", buffer: Buffer.from("no") }, "Could not import notes.zip"],
    ];
    for (const [file, words] of refused) {
      const chooser = page.waitForEvent("filechooser");
      await answer(page, /another DIYA-GL book or spreadsheet/);
      await (await chooser).setFiles(file);
      await expect(page.locator("#recordsQuestionProblem")).toContainText(words);
      await expectAsked(page);
    }
  });

  test("fills nothing when the days are not recorded yet, and goes when the period changes", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, OVER_THE_YEAR_END);
    await load(page, oldYear());
    await expectAsked(page);
    await answer(page, /not recorded yet/);
    await expect(page.locator("#recordsQuestionProblem")).toHaveText(
      "Record those days first, then load your records again. Nothing filled.",
    );
    await expectAsked(page);
    await enterPeriod(page, INSIDE_THE_YEAR);
    await expect(page.locator("#vatDueSales")).toHaveValue("200.00");
    await expect(page.locator("#vatQuestion")).toBeHidden();
    await expect(page.locator("#submitOffReason")).toHaveText("");
  });

  test("takes the figures of the file before it out while it waits", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, OVER_THE_YEAR_END);
    await load(page, oldYear());
    await expectAsked(page);
    await answer(page, /^No\./);
    await expect(page.locator("#vatDueSales")).toHaveValue("200.00");
    await load(page, newYear());
    await expectAsked(page);
    await expect(page.locator("#recordsQuestionIntro")).toContainText(
      "starts on 1 February 2026, and this DIYA-GL book starts on 1 April 2026.",
    );
  });

  test("with nothing in it is asked about first, and then whether there was nothing to declare", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, OVER_THE_YEAR_END);
    await load(page, oldYear([sale("TXN-0001", "2025-06-10", 1200)]));
    await expectAsked(page);
    await expect(page.locator("#booksImportNil")).toBeHidden();
    await answer(page, /^No\./);
    await expect(page.locator("#vatQuestion")).toBeHidden();
    await expect(page.locator("#submitBtn")).toBeDisabled();
    await expect(page.locator("#submitOffReason")).toContainText("say that you had nothing to declare for this period");
    await page.locator("#booksImportNil").click();
    await expect(page.locator("#vatDueSales")).toHaveValue("0.00");
    await expect(page.locator("#submitBtn")).toBeEnabled();
  });

  test("is asked about in Welsh on the Welsh page", async ({ page }) => {
    await openVatForm(page, "", "cy");
    await enterPeriod(page, OVER_THE_YEAR_END);
    await load(page, oldYear());
    await expect(page.locator("#recordsQuestionIntro")).toContainText("Mae’r cyfnod TAW hwn yn rhedeg hyd at");
    await expect(page.locator("#submitOffReason")).toContainText("Ni allwch gyflwyno");
  });
});

test.describe("an entry on the side of a refund", () => {
  const sideUnclear = [{ date: "2026-02-20", counterparty: "Acme Ltd", amount: 240, reason: "it is no credit note." }];

  test("is named and asked about, and the answer goes with the return", async ({ page }) => {
    const sent = await openVatForm(page, linkOf(figuresLink({ sideUnclear, sideUnclearCount: 1 })));
    await expectAsked(page);
    await expect(page.locator("#vatQuestion li")).toHaveText("20 February 2026, Acme Ltd, £240.00");
    await page.locator("#vatBoxes").screenshot({ path: "target/browser-test-results/vat-whole-return/side.png" });
    await answer(page, "Yes");
    await expect(page.locator("#recordsQuestionProblem")).toContainText("Enter each refund in your records as a credit note");
    await expectAsked(page);
    await answer(page, /^No\./);
    await expect(page.locator("#vatDueSales")).toHaveValue("200.00");
    await expect(page.locator("#vatNotRefundsLine")).toHaveText("You said that the 1 entry on the side of a refund is not a refund.");
    await submit(page);
    expect(sent[0].fillSource).toMatchObject({ notRefunds: 1 });
    await expect(page.locator("#filedNotRefunds")).toHaveText("You said that the 1 entry on the side of a refund is not a refund.");
    await expect(page.locator("#filedDaysOutsideItem")).toBeHidden();
  });

  test("is asked about after the days that the book does not hold", async ({ page }) => {
    const notCovered = [{ ...APRIL[0], lines: 0 }];
    await openVatForm(page, linkOf(figuresLink({ notCovered, sideUnclear, sideUnclearCount: 1 })));
    await expect(page.locator("#vatQuestion legend")).toContainText("from 1 to 30 April 2026");
    await answer(page, /^No\./);
    await expect(page.locator("#vatQuestion legend")).toHaveText("Is this entry a refund?");
    await expectAsked(page);
    await answer(page, /^No\./);
    await expect(page.locator("#vatDueSales")).toHaveValue("200.00");
  });
});

test.describe("lines of a DIYA-GL book that no box holds", () => {
  test("stand under the boxes with their amounts and the reason", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, INSIDE_THE_YEAR);
    const toml = BOOK_TOML.replace(
      "[accounts.bank.current-account]",
      '[accounts.purchases."7100"]\naccountMainDescription = "Trade show stands"\n\n[accounts.bank.current-account]',
    );
    const { taxCode, taxRate, ...uncoded } = sale("TXN-0004", "2026-02-11", 100, { sourceJournalID: "purchases", accountMainID: "7100" });
    await load(page, fileOf("stands.zip", toml, [FEBRUARY, uncoded]));
    await expect(page.locator("#vatDueSales")).toHaveValue("200.00");
    await expect(page.locator("#vatLeftOut h4")).toHaveText("1 line of your records is in no box");
    await expect(page.locator("#vatLeftOut li")).toContainText(
      "11 February 2026, Acme Ltd, £100.00: it has no VAT code. Add one, and the return counts it.",
    );
  });
});

test.describe("a link to the VAT form", () => {
  test("asks about the days, also after a reload, and names the lines in no box", async ({ page }) => {
    const leftOut = [{ date: "2026-02-06", counterparty: "Stand Ltd", amount: 100, reason: "it has no VAT code." }];
    const handoff = figuresLink({ notCovered: [{ ...APRIL[0], lines: 0 }], leftOut, leftOutCount: 1 });
    const sent = await openVatForm(page, linkOf(handoff));
    await expectAsked(page);
    await page.reload({ waitUntil: "load" });
    await expectAsked(page);
    await answer(page, /^No\./);
    await expect(page.locator("#vatDueSales")).toHaveValue("200.00");
    await expect(page.locator("#vatLeftOut")).toHaveText(
      "1 line of your records is in no box6 February 2026, Stand Ltd, £100.00: it has no VAT code. Add one, and the return counts it.",
    );
    await page.reload({ waitUntil: "load" });
    await expect(page.locator("#vatDueSales")).toHaveValue("200.00");
    await expect(page.locator("#vatLeftOut li")).toHaveCount(1);
    await submit(page);
    expect(sent[0].fillSource).toMatchObject({ route: "mcp-link", nothingOn: APRIL });
  });

  test("does not ask again what the person answered where the link came from", async ({ page }) => {
    const { book, lines } = await readBookSource(await zipOf(BOOK_TOML, [FEBRUARY]), "book.zip", { products: PRODUCTS });
    const bookDeflated = deflateRawSync(writeBookJson(book, lines)).toString("base64url");
    const handoff = figuresLink({
      route: "diya-gl-book",
      notCovered: [{ ...APRIL[0], lines: 0, confirmed: true }],
      product: "ltd",
      bookDeflated,
    });
    await openVatForm(page, linkOf(handoff));
    await expect(page.locator("#vatDueSales")).toHaveValue("200.00");
    await expect(page.locator("#vatQuestion")).toBeHidden();
    await expect(page.locator("#vatDaysOutsideLine")).toContainText("1 April 2026 to 30 April 2026");
  });
});

test.describe("the VAT schemes beside the boxes", () => {
  test("a DIYA-GL book on the Flat Rate Scheme fills the scheme's boxes under words that say so", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, INSIDE_THE_YEAR);
    const { book, lines } = await readBookSource(await zipOf(BOOK_TOML, [FEBRUARY]), "book.zip", { products: PRODUCTS });
    Object.assign(book.entityInformation, { "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePercent": 10 });
    const buffer = Buffer.from(await writeDiyaGlZip({ book: stampBook(book), lines, documents: {} }));
    await load(page, { name: "flat.zip", mimeType: "application/zip", buffer });
    await expect(page.locator("#vatDueSales")).toHaveValue("120.00");
    await expect(page.locator("#vatRatesNote")).toContainText("These boxes follow the VAT Flat Rate Scheme");
    await expect(page.locator("#vatRatesNote")).toBeVisible();
    await expect(page.locator("#vatRatesNote")).not.toContainText("do not send");
  });

  test("any other book keeps the words for the scheme, and each says which date the boxes count by", async ({ page }) => {
    await openVatForm(page);
    await enterPeriod(page, INSIDE_THE_YEAR);
    await load(page, oldYear());
    await expect(page.locator("#vatDueSales")).toHaveValue("200.00");
    await expect(page.locator("#vatNoTypingNote")).toBeHidden();
    await expect(page.locator("#vatPaymentDatesNote")).toBeHidden();
    await page.getByText("On the VAT Flat Rate or Cash Accounting Scheme?").click();
    await expect(page.locator("#vatPaymentDatesNote")).toBeVisible();
    await expect(page.locator("#vatRatesNote")).toContainText("If your business is on the VAT Flat Rate Scheme, do not send them");
    await expect(page.locator("#vatPaymentDatesNote")).toContainText(
      "On the VAT Cash Accounting Scheme, that must be the day it was paid.",
    );
  });
});

test.describe("a link that arrives over a return that the form kept", () => {
  const keepAReturn = async (page) => {
    await enterPeriod(page, INSIDE_THE_YEAR);
    await load(page, oldYear());
    await expect(page.locator("#vatDueSales")).toHaveValue("200.00");
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("vat_form_draft"))).toContain("old-year.zip");
  };
  const open = async (page, address) => {
    await page.goto("about:blank");
    await page.goto(`http://localhost:3000/hmrc/vat/submitVat.html${address}`, { waitUntil: "load" });
    await expect.poll(() => page.evaluate(() => typeof window.saveFormDraft)).toBe("function");
  };

  test("and is damaged leaves none of the kept figures, and names their file", async ({ page }) => {
    const sent = await openVatForm(page);
    await keepAReturn(page);
    const damaged = [linkOf("{"), linkOf(figuresLink({ figures: { vatDueSales: "200" } })), "#books=%%%"];
    for (const [index, address] of damaged.entries()) {
      if (index > 0) {
        await open(page, "");
        await keepAReturn(page);
      }
      await open(page, address);
      await expect(page.locator("#handoffArrival")).toContainText("filled nothing");
      await expect(page.locator("#vatLoadedLine")).toHaveText(
        "The boxes held the figures from old-year.zip. They are empty now, because you opened a link for other figures.",
      );
      await expect(page.locator("#vatDueSales")).toHaveValue("");
      expect(await page.evaluate(() => window.booksImport.vatFillSource().route)).toBe("typed");
    }
    await page.fill("#vatNumber", "376543219");
    await page.check("#declaration");
    await page.locator("#submitBtn").click();
    await expect(page.locator(".error-summary, #errorSummary").first()).toBeVisible();
    expect(sent).toEqual([]);
  });

  test("and has no VAT registration number asks the person to check the one that the form has", async ({ page }) => {
    await openVatForm(page);
    await keepAReturn(page);
    await expect(page.locator("#vatNumber")).toHaveValue("376543219");
    await open(page, linkOf(figuresLink({ period: INSIDE_THE_YEAR })));
    const words = (number) =>
      `These figures came from Harbour, which gives no VAT registration number. Check that ${number} is the number of that business.`;
    await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("1,000");
    await expect(page.locator("#vatNumberNote")).toHaveText(words("376543219"));
    await page.reload({ waitUntil: "load" });
    await expect(page.locator("#vatNumberNote")).toHaveText(words("376543219"));
    await page.fill("#vatNumber", "239849510");
    await expect(page.locator("#vatNumberNote")).toHaveText("");
  });
});

test.describe("a link whose figures hold two files", () => {
  // The book of the link ends on 31 March; the figures hold its February sale and what another file has for April.
  const linkOfTwoFiles = async (bookLines, days, figures) => {
    const { book, lines } = await readBookSource(await zipOf(BOOK_TOML, bookLines), "book.zip", { products: PRODUCTS });
    const bookDeflated = deflateRawSync(writeBookJson(book, lines)).toString("base64url");
    const notCovered = [{ ...APRIL[0], confirmed: true, ...days }];
    const link = figuresLink({ route: "diya-gl-book", notCovered, product: "ltd", bookDeflated });
    return linkOf({ ...link, figures: { ...link.figures, ...figures } });
  };
  const OF_BOTH = { vatDueSales: 1400, vatReclaimedCurrPeriod: 50, totalValueSalesExVAT: 7000, totalValuePurchasesExVAT: 250 };
  const HELD_IN_APRIL = sale("TXN-0009", "2026-03-31", 120, { "diya-gl:vatPeriodEnd": "2026-04-30" });

  for (const [name, bookLines, lines] of [
    ["none", [FEBRUARY], 0],
    ["one", [FEBRUARY, HELD_IN_APRIL], 1],
  ]) {
    test(`keeps the figures of both through arrival, a reload and the return, with ${name} of the days' lines in the book`, async ({
      page,
    }) => {
      const sent = await openVatForm(page, await linkOfTwoFiles(bookLines, { lines, linesFromAnotherBook: 12 }, OF_BOTH));
      for (const again of [false, true]) {
        if (again) await page.reload({ waitUntil: "load" });
        await expect(page.locator("#vatDueSales")).toHaveValue("1,400.00");
        await expect(page.locator("#vatReclaimedCurrPeriod")).toHaveValue("50.00");
        await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("7,000");
        await expect(page.locator("#totalValuePurchasesExVAT")).toHaveValue("250");
        await expect(page.locator("#vatDaysOutsideLine")).toHaveText(
          "These figures hold 12 lines of another file for these days: 1 April 2026 to 30 April 2026.",
        );
        await expect(page.locator("#vatPeriodNote")).toHaveText("");
        await expect(page.locator("#vatQuestion")).toBeHidden();
      }
      // Another period and back puts the same figures in, not the ones of the book alone.
      await page.fill("#periodEnd", "2026-05-31");
      await expect(page.locator("#vatDueSales")).toHaveValue("");
      await page.fill("#periodEnd", OVER_THE_YEAR_END.periodEnd);
      await expect(page.locator("#vatDueSales")).toHaveValue("1,400.00");
      await submit(page);
      expect(sent[0]).toMatchObject({ ...OVER_THE_YEAR_END, ...OF_BOTH, netVatDue: 1350 });
      expect(sent[0].fillSource).toMatchObject({ otherFileOn: [{ ...APRIL[0], lines: 12 }] });
      expect(sent[0].fillSource).not.toHaveProperty("nothingOn");
      expect(sent[0].fillSource).not.toHaveProperty("allHeldOn");
    });
  }

  test("is told apart from a book whose own lines for the days are all", async ({ page }) => {
    const sent = await openVatForm(
      page,
      await linkOfTwoFiles([FEBRUARY, HELD_IN_APRIL], { lines: 1 }, { vatDueSales: 220, totalValueSalesExVAT: 1100 }),
    );
    await expect(page.locator("#vatDueSales")).toHaveValue("220.00");
    await expect(page.locator("#vatDaysOutsideLine")).toContainText("the 1 line in your records is all that the business sold or bought");
    await submit(page);
    expect(sent[0].fillSource).toMatchObject({ allHeldOn: [{ ...APRIL[0], lines: 1 }] });
    expect(sent[0].fillSource).not.toHaveProperty("nothingOn");
  });
});
