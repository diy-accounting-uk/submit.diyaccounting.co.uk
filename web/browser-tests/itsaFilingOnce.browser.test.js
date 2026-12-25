// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaFilingOnce.browser.test.js
//
// A filing on an Income Tax (MTD) page goes to HMRC once however many times its button is pressed
// while the first press is being sent.

import { fillFromForeignBook, posting } from "./foreignPropertyBooks.js";
import { fileFromCheckPage, fillFromLandlordBook } from "./ukPropertyBooks.js";
import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { putRecordsFigures } from "./hmrcFieldTableAssets.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const GRANT_ID = "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f";
const NINO = "AB123456C";
const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const HELD_PASSES = ["day-guest", "resident-se", "resident-pro"].map((bundleId) => ({
  bundleId,
  allocated: true,
  tokensGranted: 3,
  tokensRemaining: 3,
}));

// The real page with the API answered here. Returns the filings that reach the API: every write to
// an ITSA route, as "METHOD /path". Each write takes a moment to answer, which is when a second press lands.
async function openPage(page, pagePath, { answers = {}, session = {} } = {}) {
  const writes = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      const method = route.request().method();
      let answer = answers[`${method} ${url.pathname}`] || { status: 200, body: {} };
      if (Array.isArray(answer)) answer = answer.length > 1 ? answer.shift() : answer[0];
      if (url.pathname === "/api/v1/bundle") answer = { status: 200, body: { bundles: HELD_PASSES } };
      if (method !== "GET" && url.pathname.startsWith("/api/v1/hmrc/itsa/")) {
        writes.push(`${method} ${url.pathname}`);
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
      await route.fulfill({ status: answer.status, contentType: "application/json", body: JSON.stringify(answer.body) });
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
  await page.addInitScript((stored) => {
    localStorage.setItem("siteLanguage", "en");
    localStorage.setItem("cognitoIdToken", "test-id-token");
    for (const [key, value] of Object.entries(stored)) sessionStorage.setItem(key, value);
  }, session);
  await page.goto(`http://localhost:3000${pagePath}`, { waitUntil: "load" });
  return writes;
}

const grantSession = (extra = {}) => ({
  hmrcGrantId: GRANT_ID,
  hmrcTokenScope: "write:self-assessment read:self-assessment read:self-assessment-assist write:self-assessment-assist",
  ...extra,
});

async function fillIdentity(page, taxYear = "2025-26") {
  await page.fill("#nino", NINO);
  await page.fill("#businessId", "XAIS12345678901");
  await page.selectOption("#taxYear", taxYear);
}

const UK_PROPERTY_BOOK = "a DIYA-GL book";

// Two presses of the button that files, after the check page that the form's button opened.
async function fileTwiceFromCheckPage(page) {
  await page.locator("#itsaCheckConfirmation").check();
  await page.locator("#itsaCheckFileBtn").dblclick();
}

// The UK property pages take their figures from a book, for the dates on the form; the others take a typed one.
async function fillFigure(page, figure) {
  if (figure === "#turnover") return putRecordsFigures(page, { turnover: "1000" });
  if (figure !== UK_PROPERTY_BOOK) return page.fill(figure, "1000");
  await page.fill("#fromDate", "2025-04-06");
  await page.fill("#toDate", "2025-07-05");
  return fillFromLandlordBook(page, { figures: { "income.periodAmount": 1000 }, day: "2025-05-01" });
}

// The writes that have reached the API once the first filing has had time to be repeated.
async function writesAfterSettling(page, writes) {
  await expect.poll(() => writes.length).toBeGreaterThan(0);
  await page.waitForTimeout(1200);
  return writes;
}

test.describe("Income Tax filings sent once", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
  });

  test("a double press on the quarterly update pages sends one filing each", async ({ page }) => {
    const pages = [
      ["/hmrc/itsa/selfEmploymentPeriod.html", "#turnover", "POST /api/v1/hmrc/itsa/self-employment/period"],
      ["/hmrc/itsa/ukPropertyPeriod.html", UK_PROPERTY_BOOK, "POST /api/v1/hmrc/itsa/uk-property/period"],
    ];
    for (const [pagePath, figure, filing] of pages) {
      const writes = await openPage(page, pagePath, { session: grantSession() });
      await fillIdentity(page);
      await fillFigure(page, figure);
      await page.locator("#submitBtn").dblclick();
      await fileTwiceFromCheckPage(page);
      expect(await writesAfterSettling(page, writes), pagePath).toEqual([filing]);
    }
  });

  test("a double press on the foreign property quarterly update sends one filing", async ({ page }) => {
    const writes = await openPage(page, "/hmrc/itsa/foreignPropertyPeriod.html", { session: grantSession() });
    await fillIdentity(page);
    await page.fill("#fromDate", "2025-04-06");
    await page.fill("#toDate", "2025-07-05");
    await fillFromForeignBook(page, { lines: [posting("foreign-property-rents-and-other-receipts", 1000, "NICE")] });

    await page.locator("#submitBtn").click();
    await fileTwiceFromCheckPage(page);

    expect(await writesAfterSettling(page, writes)).toEqual(["PUT /api/v1/hmrc/itsa/foreign-property/period"]);
  });

  test("a double press on the amend pages sends one filing each", async ({ page }) => {
    const pages = [
      ["/hmrc/itsa/selfEmploymentPeriodAmend.html", "#turnover"],
      ["/hmrc/itsa/ukPropertyPeriodAmend.html", UK_PROPERTY_BOOK],
    ];
    for (const [pagePath, figure] of pages) {
      const writes = await openPage(page, pagePath, { session: grantSession() });
      await fillIdentity(page);
      await fillFigure(page, figure);
      await page.locator("#submitBtn").dblclick();
      await fileTwiceFromCheckPage(page);
      const sent = await writesAfterSettling(page, writes);
      expect(sent, pagePath).toHaveLength(1);
      expect(sent[0], pagePath).toMatch(/^(PUT|POST) \/api\/v1\/hmrc\/itsa\//);
    }
  });

  test("a double press on the foreign property amendment sends one filing", async ({ page }) => {
    const held = { fromDate: "2025-04-06", toDate: "2025-07-05", foreignProperty: [] };
    const writes = await openPage(page, "/hmrc/itsa/foreignPropertyPeriodAmend.html", {
      session: grantSession(),
      answers: { "GET /api/v1/hmrc/itsa/foreign-property/period": { status: 200, body: held } },
    });
    await fillIdentity(page);
    await page.locator("#loadBtn").click();
    await expect(page.locator("#recordsSourceLine")).toBeVisible();
    await fillFromForeignBook(page, { lines: [posting("foreign-property-rents-and-other-receipts", 1000, "NICE")] });
    await page.locator("#submitBtn").click();
    await fileTwiceFromCheckPage(page);

    expect(await writesAfterSettling(page, writes)).toEqual(["PUT /api/v1/hmrc/itsa/foreign-property/period"]);
  });

  test("a double press on Submit final declaration sends one declaration", async ({ page }) => {
    const calculation = {
      metadata: { calculationType: "intent-to-finalise" },
      calculation: { taxCalculation: { totalIncomeTaxAndNicsDue: 1234.5 } },
    };
    const writes = await openPage(page, "/hmrc/itsa/finalDeclaration.html", {
      session: grantSession(),
      answers: { "GET /api/v1/hmrc/itsa/calculation": { status: 200, body: calculation } },
    });
    await page.fill("#nino", NINO);
    await page.selectOption("#taxYear", "2025-26");
    await page.fill("#calculationId", "f2e1d0c9-b8a7-4655-9433-221100ffeedd");
    await page.locator("#retrieveBtn").click();
    await expect(page.locator("#declarationContainer")).toBeVisible();
    await page.check("#declarationTick");

    await page.locator("#submitDeclarationBtn").dblclick();

    expect(await writesAfterSettling(page, writes)).toEqual(["POST /api/v1/hmrc/itsa/final-declaration"]);
  });

  for (const [name, pagePath, kind] of [
    ["self-employment", "/hmrc/itsa/adjustments.html", "self-employment"],
    ["UK property", "/hmrc/itsa/ukPropertyAdjustments.html", "uk-property"],
    ["foreign property", "/hmrc/itsa/foreignPropertyAdjustments.html", "foreign-property"],
  ]) {
    test(`a double press on the ${name} year-end summary request and a press of both adjustment buttons send one request each`, async ({
      page,
    }) => {
      const writes = await openPage(page, pagePath, {
        session: grantSession(),
        answers: {
          "POST /api/v1/hmrc/itsa/bsas/trigger": { status: 200, body: { calculationId: "c1a2b3d4-0000-4000-8000-000000000001" } },
        },
      });
      await fillIdentity(page);
      await page.fill("#accountingPeriodStartDate", "2025-04-06");
      await page.fill("#accountingPeriodEndDate", "2026-04-05");

      await page.locator("#triggerBtn").dblclick();

      expect(await writesAfterSettling(page, writes)).toEqual(["POST /api/v1/hmrc/itsa/bsas/trigger"]);
      await expect(page.locator("#summaryContainer")).toBeVisible({ timeout: 30000 });

      writes.length = 0;
      await page.evaluate(() => {
        document.getElementById("zeroAdjustmentsBtn").click();
        document.getElementById("submitAdjustmentBtn").click();
        document.getElementById("zeroAdjustmentsBtn").click();
      });
      if (await page.locator("#checkPage").count()) await fileTwiceFromCheckPage(page);

      expect(await writesAfterSettling(page, writes)).toEqual([`POST /api/v1/hmrc/itsa/bsas/${kind}/adjust`]);
    });
  }

  test("a double press on the foreign property annual submission sends one save", async ({ page }) => {
    const writes = await openPage(page, "/hmrc/itsa/foreignPropertyAnnualSubmission.html", { session: grantSession() });
    await fillIdentity(page);
    await page.locator("#loadBtn").click();
    await page.locator("#fa-add").click();
    await page.selectOption("#fa-1-country", "FRA");
    await page.fill("#fa-1-balancingCharge", "300");

    await page.locator("#saveBtn").click();
    await fileTwiceFromCheckPage(page);

    expect(await writesAfterSettling(page, writes)).toEqual(["PUT /api/v1/hmrc/itsa/foreign-property/annual"]);
  });

  test("a double press on Save property sends one property", async ({ page }) => {
    const writes = await openPage(page, "/hmrc/itsa/foreignPropertyDetails.html", { session: grantSession() });
    await fillIdentity(page, "2026-27");
    await page.locator("#loadBtn").click();
    await page.locator("#addPropertyBtn").click();
    await page.fill("#propertyName", "Flat in Lyon");
    await page.selectOption("#propertyCountry", "FRA");

    await page.locator("#savePropertyBtn").dblclick();

    expect(await writesAfterSettling(page, writes)).toEqual(["POST /api/v1/hmrc/itsa/foreign-property/details"]);
  });
});

test.describe("Income Tax filings whose outcome is not known", () => {
  const NOT_KNOWN = "Submit does not know yet whether HMRC has this.";
  const WAITING = { status: 202, body: { message: "Request accepted for processing" } };
  const FAULT = { status: 500, body: { message: "Internal server error" } };
  const ALREADY_FILED = (code) => ({
    status: 400,
    body: { message: "HMRC request failed", hmrcResponseCode: 400, responseBody: { code, message: "Already submitted" } },
  });
  const FILED_WITHOUT_RECEIPT = { status: 200, body: { correlationId: "hmrc-reference-1", receiptMissing: true } };

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
  });

  async function sendDeclaration(page, answer) {
    const calculation = {
      metadata: { calculationType: "intent-to-finalise" },
      calculation: { taxCalculation: { totalIncomeTaxAndNicsDue: 1234.5 } },
    };
    await openPage(page, "/hmrc/itsa/finalDeclaration.html", {
      session: grantSession(),
      answers: {
        "GET /api/v1/hmrc/itsa/calculation": { status: 200, body: calculation },
        "POST /api/v1/hmrc/itsa/final-declaration": answer,
      },
    });
    await page.fill("#nino", NINO);
    await page.selectOption("#taxYear", "2025-26");
    await page.fill("#calculationId", "f2e1d0c9-b8a7-4655-9433-221100ffeedd");
    await page.locator("#retrieveBtn").click();
    await page.check("#declarationTick");
    await page.locator("#submitDeclarationBtn").click();
  }

  async function sendPeriod(page, answer) {
    await openPage(page, "/hmrc/itsa/selfEmploymentPeriod.html", {
      session: grantSession(),
      answers: { "POST /api/v1/hmrc/itsa/self-employment/period": answer },
    });
    await fillIdentity(page);
    await putRecordsFigures(page, { turnover: "1000" });
    await page.locator("#submitBtn").click();
    await fileFromCheckPage(page);
  }

  const NOT_ANSWERED = { status: 504, body: { message: "Not known", code: "ANSWER_NOT_RECEIVED" } };

  test("an adjustment and a property, which keep no receipt, never send the person to the receipts", async ({ page }) => {
    const session = grantSession();
    await openPage(page, "/hmrc/itsa/adjustments.html", {
      session,
      answers: {
        "POST /api/v1/hmrc/itsa/bsas/trigger": { status: 200, body: { calculationId: "c1a2b3d4-0000-4000-8000-000000000001" } },
        "POST /api/v1/hmrc/itsa/bsas/self-employment/adjust": NOT_ANSWERED,
      },
    });
    await fillIdentity(page);
    await page.fill("#accountingPeriodStartDate", "2025-04-06");
    await page.fill("#accountingPeriodEndDate", "2026-04-05");
    await page.locator("#triggerBtn").click();
    await page.locator("#zeroAdjustmentsBtn").click({ timeout: 30000 });
    await fileFromCheckPage(page);
    const panel = page.locator("#failureDetail");
    await expect(panel).toContainText("An adjustment has no receipt. HMRC takes one adjustment to a summary and refuses a second");
    await expect(panel).not.toContainText("your receipts");

    await page.unrouteAll({ behavior: "ignoreErrors" });
    await openPage(page, "/hmrc/itsa/foreignPropertyDetails.html", {
      session,
      answers: { "POST /api/v1/hmrc/itsa/foreign-property/details": NOT_ANSWERED },
    });
    await fillIdentity(page, "2026-27");
    await page.locator("#loadBtn").click();
    await page.locator("#addPropertyBtn").click();
    await page.fill("#propertyName", "Flat in Lyon");
    await page.selectOption("#propertyCountry", "FRA");
    await page.locator("#savePropertyBtn").click();
    await expect(panel).toContainText("A property has no receipt. Load your properties again");
    await expect(panel).not.toContainText("your receipts");
  });

  for (const [name, send, filed, alreadyFiledCode] of [
    ["final declaration", sendDeclaration, "Final declaration filed", "RULE_FINAL_DECLARATION_RECEIVED"],
    ["quarterly update", sendPeriod, "Quarterly update filed", "RULE_DUPLICATE_SUBMISSION"],
  ]) {
    test(`a ${name} that HMRC already has is not shown as one that it has not got`, async ({ page }) => {
      await send(page, ALREADY_FILED(alreadyFiledCode));
      for (const place of ["#failureDetail", "#statusMessagesContainer"]) {
        await expect(page.locator(place)).toContainText("HMRC already has this for the period, and nothing more was sent.");
        await expect(page.locator(place)).not.toContainText("HMRC has not got");
      }
      await expect(page.locator("#statusMessagesContainer")).not.toContainText("Failed to");
    });

    for (const [refusal, body] of [
      ["pass", { message: "Forbidden: bundle entitlement", code: "BUNDLE_ENTITLEMENT_REQUIRED" }],
      ["sign-in", { message: "Unauthorized" }],
    ]) {
      test(`a ${name} whose poll is refused for its ${refusal} says that Submit does not know yet`, async ({ page }) => {
        await send(page, [WAITING, { status: 403, body }]);
        await expect(page.locator("#failureDetail")).toContainText(NOT_KNOWN, { timeout: 15000 });
        await expect(page.locator("#failureDetail")).toContainText("HMRC has not answered yet.");
        await expect(page.locator("main")).not.toContainText("HMRC has not got", { useInnerText: true });
        for (const wrong of ["Nothing has been sent", "You cannot use this yet"]) {
          await expect(page.locator("main")).not.toContainText(wrong, { useInnerText: true });
        }
      });
    }

    test(`a ${name} with no answer when the wait ends is not shown as filed`, async ({ page }) => {
      await send(page, WAITING);
      await expect(page.locator("#statusMessagesContainer")).toContainText("Waiting for HMRC's answer");
      await page.clock.setFixedTime(new Date("2026-11-27T13:00:00Z"));

      await expect(page.locator("#failureDetail")).toContainText(NOT_KNOWN);
      await expect(page.locator("#failureDetail")).toContainText("HMRC has not answered yet.");
      await expect(page.locator("#failureDetail")).toContainText(
        "If HMRC takes it after this page stops waiting, your receipts show it. Check your receipts and HMRC's own record",
      );
      await expect(page.locator("#statusMessagesContainer")).toContainText(NOT_KNOWN);
      await expect(page.locator("main")).not.toContainText(filed, { useInnerText: true });
      await expect(page.locator("main")).not.toContainText("Accepted by HMRC", { useInnerText: true });
    });

    test(`a ${name} that Submit failed on does not say that HMRC has not got it`, async ({ page }) => {
      await send(page, FAULT);
      await expect(page.locator("#failureDetail")).toContainText(NOT_KNOWN);
      await expect(page.locator("#failureDetail")).not.toContainText("HMRC has not got");
      await expect(page.locator("#statusMessagesContainer")).not.toContainText("Failed to");
    });

    test(`a filed ${name} with no stored receipt gives HMRC's reference and says so`, async ({ page }) => {
      await send(page, FILED_WITHOUT_RECEIPT);
      const result = page.locator(".filing-result");
      await expect(result).toContainText(filed);
      await expect(result).toContainText("hmrc-reference-1");
      await expect(result).toContainText("HMRC has this filing, but Submit could not store the receipt.");
    });
  }
});
