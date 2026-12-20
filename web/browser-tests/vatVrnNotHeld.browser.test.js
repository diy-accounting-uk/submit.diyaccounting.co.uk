// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatVrnNotHeld.browser.test.js
//
// When HMRC answers CLIENT_OR_AGENT_NOT_AUTHORISED, the page names the VAT number the HMRC
// sign-in does not hold and says how to put it right, where the customer reads the failure.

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
async function openVatPage(page, pagePath, { bundles = [], obligation, returnAnswer, session = {} } = {}) {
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
  await page.goto(`http://localhost:3000${pagePath}`, { waitUntil: "load" });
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

// The body app/services/hmrcApi.js http403VrnNotHeldFromHmrcResponse sends.
const VRN_NOT_HELD = {
  status: 403,
  body: {
    message: "The HMRC sign-in you used does not hold VAT number 123456789.",
    hmrcResponseCode: 403,
    responseBody: { code: "CLIENT_OR_AGENT_NOT_AUTHORISED", message: "The client and/or agent is not authorised" },
    userMessage: "The HMRC sign-in you used does not hold VAT number 123456789.",
    actionAdvice:
      "Check the VAT number, or sign in to HMRC with the Government Gateway user ID that the business uses for VAT: " +
      "the one that shows the VAT account in its HMRC business tax account. " +
      "An agent needs the client's authorisation for Making Tax Digital for VAT first.",
    vatNumber: "123456789",
  },
};

test.describe("an HMRC sign-in that does not hold the VAT number", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
  });

  test("the submit page names the VAT number and says how to put it right", async ({ page }) => {
    await openVatPage(page, "/hmrc/vat/submitVat.html", { bundles: HELD_DAY_PASS, returnAnswer: VRN_NOT_HELD, session: grantSession() });
    await fillReturn(page);

    await page.locator("#submitBtn").click();

    const failure = page.locator("#failureDetail");
    await expect(failure).toBeVisible({ timeout: 10_000 });
    await expect(failure).toContainText("The HMRC sign-in you used does not hold VAT number 123456789.");
    await expect(failure).toContainText("Check the VAT number");
    await expect(failure).toContainText("Government Gateway user ID that the business uses for VAT");
    await expect(failure).toContainText("An agent needs the client's authorisation for Making Tax Digital for VAT first.");
    await expect(page.locator("#statusMessagesContainer .status-message-cause")).toContainText(
      "The HMRC sign-in you used does not hold VAT number 123456789.",
    );
    await page.screenshot({ path: "target/browser-test-results/submitVat-vrn-not-held.png", fullPage: true });
  });

  test("the obligations page names the VAT number and says how to put it right", async ({ page }) => {
    await openVatPage(page, "/hmrc/vat/vatObligations.html", { bundles: HELD_DAY_PASS, obligation: VRN_NOT_HELD, session: grantSession() });

    await page.locator("#vrn").fill("123456789");
    await page.locator("#retrieveBtn").click();

    const errorBanner = page.locator("#statusMessagesContainer .status-message.status-error");
    await expect(errorBanner).toBeVisible({ timeout: 10_000 });
    const cause = errorBanner.locator(".status-message-cause");
    await expect(cause).toContainText("The HMRC sign-in you used does not hold VAT number 123456789.");
    await expect(cause).toContainText("An agent needs the client's authorisation for Making Tax Digital for VAT first.");
    await expect(errorBanner).not.toContainText("HMRC did not allow access to these records.");
    await page.screenshot({ path: "target/browser-test-results/vatObligations-vrn-not-held.png", fullPage: true });
  });
});
