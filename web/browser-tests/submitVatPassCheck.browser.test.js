// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/submitVatPassCheck.browser.test.js
//
// The VAT return form checks for a pass before it reads HMRC's open periods or sends the return. With
// no pass it sends nothing and offers a day pass; a refusal for want of a pass keeps the HMRC grant.
// A return stored before the HMRC sign-in whose dates match none of HMRC's open periods is not sent.

import { test, expect } from "@playwright/test";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { openVatFormFromFixtureBook } from "../../behaviour-tests/helpers/vat-fixture-book.js";
import fs from "fs";
import path from "path";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const GRANT_ID = "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f";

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

const HELD_DAY_PASS = [{ bundleId: "day-guest", allocated: true, tokensGranted: 3, tokensRemaining: 3 }];
const ENTITLEMENT_REFUSAL = {
  message: "Forbidden - missing or insufficient bundle entitlement",
  error: { code: "BUNDLE_ENTITLEMENT_REQUIRED" },
};

const STORED_RETURN = {
  vatNumber: "123456789",
  periodStart: "2026-07-01",
  periodEnd: "2026-09-30",
  vatDueSales: 100,
  vatDueAcquisitions: 0,
  totalVatDue: 100,
  vatReclaimedCurrPeriod: 20,
  netVatDue: 80,
  totalValueSalesExVAT: 500,
  totalValuePurchasesExVAT: 100,
  totalValueGoodsSuppliedExVAT: 0,
  totalAcquisitionsExVAT: 0,
  finalised: true,
};

// The real page with the API answered here. Returns the requests that would reach HMRC.
async function openSubmitVat(page, { bundles = [], obligation, returnAnswer, session = {} } = {}) {
  const hmrcRequests = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      let answer = { status: 200, body: {} };
      if (url.pathname === "/api/v1/bundle") answer = { status: 200, body: { bundles } };
      if (url.pathname === "/api/v1/hmrc/vat/obligation") {
        hmrcRequests.push(`GET ${url.pathname}`);
        answer = obligation || answer;
      }
      if (url.pathname === "/api/v1/hmrc/vat/return") {
        hmrcRequests.push(`${route.request().method()} ${url.pathname}`);
        answer = returnAnswer || answer;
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
  await page.goto("http://localhost:3000/hmrc/vat/submitVat.html", { waitUntil: "load" });
  return hmrcRequests;
}

const grantSession = (extra = {}) => ({ hmrcGrantId: GRANT_ID, hmrcTokenScope: "write:vat read:vat", ...extra });

// The nine boxes come from a DIYA-GL book through its hand-off link, as a person brings them.
async function fillReturn(page) {
  const { periodStart, periodEnd } = STORED_RETURN;
  await openVatFormFromFixtureBook(page, { periodStart, periodEnd, boxes: STORED_RETURN });
  await page.fill("#vatNumber", STORED_RETURN.vatNumber);
  await expect(page.locator("#periodStart")).toHaveValue(periodStart);
  await expect(page.locator("#periodEnd")).toHaveValue(periodEnd);
  await page.check("#declaration");
}

async function expectPassNeeded(page) {
  const message = page.locator("#statusMessagesContainer .status-message.status-error");
  await expect(message).toContainText("You need a pass to submit a VAT return");
  await expect(message).toContainText("Nothing has been sent to HMRC.");
  await expect(message.getByRole("link", { name: "Get a day pass" })).toHaveAttribute(
    "href",
    "/bundles.html?next=%2Fhmrc%2Fvat%2FsubmitVat.html",
  );
}

test.describe("VAT return period check after the HMRC sign-in", () => {
  const ONE_DAY_PERIOD = { periodKey: "26C3", start: "2026-07-01", end: "2026-07-01", due: "2026-08-07", status: "O" };

  // The page asks HMRC about the 365 days up to today, so today is fixed inside the stored period's year.
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
  });

  test("stored dates that match no open period are not sent and the period list names HMRC's periods", async ({ page }) => {
    const hmrcRequests = await openSubmitVat(page, {
      bundles: HELD_DAY_PASS,
      obligation: { status: 200, body: { obligations: [ONE_DAY_PERIOD] } },
      session: grantSession({
        submission_data: JSON.stringify(STORED_RETURN),
        vat_form_draft: JSON.stringify({
          vatNumber: STORED_RETURN.vatNumber,
          periodStart: STORED_RETURN.periodStart,
          periodEnd: STORED_RETURN.periodEnd,
        }),
      }),
    });

    const message = page.locator("#statusMessagesContainer .status-message.status-error");
    await expect(message).toContainText("Nothing has been sent to HMRC.");
    await expect(message).toContainText("HMRC is not expecting a return for 1 July 2026 to 30 September 2026.");
    await expect(message).toContainText("Its open VAT periods are: 1 July 2026 to 1 July 2026, due 7 August 2026.");
    await expect(page.locator("#vatForm")).toBeVisible();
    await expect(page.locator("#obligationChoiceGroup")).toBeVisible();
    await expect(page.locator("#obligationChoice option")).toHaveText(["1 July 2026 to 1 July 2026, due 7 August 2026", "Another period"]);
    expect(hmrcRequests).toEqual(["GET /api/v1/hmrc/vat/obligation"]);
    expect(await page.evaluate(() => sessionStorage.getItem("submission_data"))).toBeNull();
    expect(await page.evaluate(() => sessionStorage.getItem("hmrcGrantId"))).toBe(GRANT_ID);
  });

  test("stored dates that match an open period are sent", async ({ page }) => {
    const hmrcRequests = await openSubmitVat(page, {
      bundles: HELD_DAY_PASS,
      obligation: { status: 200, body: { obligations: [{ ...ONE_DAY_PERIOD, end: "2026-09-30" }] } },
      returnAnswer: { status: 403, body: ENTITLEMENT_REFUSAL },
      session: grantSession({
        submission_data: JSON.stringify(STORED_RETURN),
        vat_form_draft: JSON.stringify({ vatNumber: STORED_RETURN.vatNumber }),
      }),
    });

    await expect.poll(() => hmrcRequests).toContain("POST /api/v1/hmrc/vat/return");
  });

  test("a synthetic-obligations return whose dates match no open period is sent for the server to file", async ({ page }) => {
    const hmrcRequests = await openSubmitVat(page, {
      bundles: HELD_DAY_PASS,
      obligation: { status: 200, body: { obligations: [ONE_DAY_PERIOD] } },
      returnAnswer: { status: 403, body: ENTITLEMENT_REFUSAL },
      session: grantSession({
        submission_data: JSON.stringify({ ...STORED_RETURN, allowSyntheticObligations: true }),
        vat_form_draft: JSON.stringify({
          vatNumber: STORED_RETURN.vatNumber,
          periodStart: STORED_RETURN.periodStart,
          periodEnd: STORED_RETURN.periodEnd,
        }),
      }),
    });

    await expect.poll(() => hmrcRequests).toContain("POST /api/v1/hmrc/vat/return");
  });

  test("stored dates older than the dates HMRC was asked about are sent for the server to match", async ({ page }) => {
    const olderReturn = { ...STORED_RETURN, periodStart: "2025-04-01", periodEnd: "2025-06-30" };
    const hmrcRequests = await openSubmitVat(page, {
      bundles: HELD_DAY_PASS,
      obligation: { status: 200, body: { obligations: [ONE_DAY_PERIOD] } },
      returnAnswer: { status: 403, body: ENTITLEMENT_REFUSAL },
      session: grantSession({
        submission_data: JSON.stringify(olderReturn),
        vat_form_draft: JSON.stringify({ vatNumber: olderReturn.vatNumber }),
      }),
    });

    await expect.poll(() => hmrcRequests).toContain("POST /api/v1/hmrc/vat/return");
  });
});

test.describe("VAT return checks before the declaration, for figures that no link brought", () => {
  const QUARTER = { periodKey: "26C3", start: "2026-07-01", end: "2026-09-30", due: "2026-11-07", status: "O" };
  const LATER = { ...QUARTER, periodKey: "26C4", start: "2026-08-01", end: "2026-10-31", due: "2026-12-07" };
  const DRAFT = { vatNumber: STORED_RETURN.vatNumber, periodStart: STORED_RETURN.periodStart, periodEnd: STORED_RETURN.periodEnd };

  const openWithPeriods = (page, answer) =>
    openSubmitVat(page, {
      bundles: HELD_DAY_PASS,
      obligation: answer,
      session: grantSession({ vat_form_draft: JSON.stringify(DRAFT) }),
    });

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
  });

  test("a period HMRC does not expect is named beside the period, and choosing an open one turns the button on", async ({ page }) => {
    await openWithPeriods(page, { status: 200, body: { obligations: [LATER] } });
    const status = page.locator("#obligationStatus");
    await expect(status).toContainText("HMRC is not expecting a return for 1 July to 30 September 2026.");
    await expect(status.locator("li")).toHaveText(["1 August to 31 October 2026"]);
    await expect(page.locator("#submitBtn")).toBeDisabled();
    await expect(page.locator("#submitOffReason")).toContainText("HMRC is not expecting a return for this period.");
    await page.selectOption("#obligationChoice", "0");
    await expect(page.locator("#submitBtn")).toBeEnabled();
    await expect(status).toHaveText("");
    await expect(page.locator("#submitOffReason")).toHaveText("");
  });

  test("a period HMRC expects says nothing more, and the button is on", async ({ page }) => {
    await openWithPeriods(page, { status: 200, body: { obligations: [QUARTER] } });
    await expect(page.locator("#obligationChoice")).toBeVisible();
    await expect(page.locator("#obligationStatus")).toHaveText("");
    await expect(page.locator("#submitBtn")).toBeEnabled();
  });

  test("a number that HMRC's sign-in does not hold is named beside the period, with the way to connect again", async ({ page }) => {
    await openWithPeriods(page, {
      status: 403,
      body: { message: "m", hmrcResponseCode: 403, responseBody: { code: "CLIENT_OR_AGENT_NOT_AUTHORISED" } },
    });
    await expect(page.locator("#obligationStatus")).toContainText("does not hold VAT number 123456789");
    await expect(page.locator("#connectHmrcBtn")).toBeVisible();
  });
});

test.describe("VAT return pass check", () => {
  test("with no pass, the submit sends nothing, leaves for no HMRC sign-in and offers a day pass", async ({ page }) => {
    const hmrcRequests = await openSubmitVat(page);
    await fillReturn(page);
    await page.locator("#submitBtn").click();

    await expectPassNeeded(page);
    const { origin, pathname } = new URL(page.url());
    expect(`${origin}${pathname}`).toBe("http://localhost:3000/hmrc/vat/submitVat.html");
    expect(hmrcRequests).toEqual([]);
    expect(await page.evaluate(() => sessionStorage.getItem("submission_data"))).toBeNull();
  });

  test("with no pass, the return stored before the HMRC sign-in is not sent and the grant stays", async ({ page }) => {
    const hmrcRequests = await openSubmitVat(page, {
      session: grantSession({ submission_data: JSON.stringify(STORED_RETURN) }),
    });

    await expectPassNeeded(page);
    await expect(page.locator("#vatForm")).toBeVisible();
    expect(hmrcRequests).toEqual([]);
    expect(await page.evaluate(() => sessionStorage.getItem("hmrcGrantId"))).toBe(GRANT_ID);
    expect(await page.evaluate(() => sessionStorage.getItem("submission_data"))).toBeNull();
  });

  test("with no pass, the open periods are not read and the period line offers a day pass", async ({ page }) => {
    const hmrcRequests = await openSubmitVat(page, { session: grantSession() });
    await page.fill("#vatNumber", STORED_RETURN.vatNumber);

    const status = page.locator("#obligationStatus");
    await expect(status).toContainText("You need a pass to read your open VAT periods from HMRC");
    await expect(status.getByRole("link", { name: "Get a day pass" })).toHaveAttribute(
      "href",
      "/bundles.html?next=%2Fhmrc%2Fvat%2FsubmitVat.html",
    );
    expect(hmrcRequests).toEqual([]);
  });

  test("an open periods read refused for want of a pass offers a day pass", async ({ page }) => {
    await openSubmitVat(page, {
      bundles: HELD_DAY_PASS,
      session: grantSession(),
      obligation: { status: 403, body: ENTITLEMENT_REFUSAL },
    });
    await page.fill("#vatNumber", STORED_RETURN.vatNumber);

    const status = page.locator("#obligationStatus");
    await expect(status).toContainText("You need a pass to read your open VAT periods from HMRC");
    await expect(status).not.toContainText("could not be read");
  });

  test("a submit refused for want of a pass offers a day pass and keeps the HMRC grant", async ({ page }) => {
    const hmrcRequests = await openSubmitVat(page, {
      bundles: HELD_DAY_PASS,
      session: grantSession({ submission_data: JSON.stringify(STORED_RETURN) }),
      returnAnswer: { status: 403, body: ENTITLEMENT_REFUSAL },
    });

    await expectPassNeeded(page);
    expect(hmrcRequests).toContain("POST /api/v1/hmrc/vat/return");
    expect(await page.evaluate(() => sessionStorage.getItem("hmrcGrantId"))).toBe(GRANT_ID);
  });
});
