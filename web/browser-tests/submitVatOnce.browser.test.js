// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/submitVatOnce.browser.test.js
//
// A VAT return goes to HMRC once however many times Submit is pressed while it is being sent, and
// the receipt stands alone: no refusal panel beside it. A return that does not go through says whether
// HMRC has it: a refusal says that it does not, and a fault or a lost answer says that Submit does not know yet.

import { test, expect } from "@playwright/test";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { openVatFormFromFixtureBook } from "../../behaviour-tests/helpers/vat-fixture-book.js";
import fs from "fs";
import path from "path";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const GRANT_ID = "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f";
const FILED = {
  status: 200,
  body: { formBundleNumber: "123456789012", chargeRefNumber: "XM002610011594", processingDate: "2026-11-27T12:00:01.000Z" },
};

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
async function openSubmitVat(page, { bundles = [], obligation, returnAnswer, pollAnswers, session = {} } = {}) {
  const hmrcRequests = [];
  let returnCalls = 0;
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
        answer = pollAnswers ? pollAnswers[Math.min(returnCalls++, pollAnswers.length - 1)] : returnAnswer || answer;
        // HMRC takes a moment to file, which is when a second press lands.
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
      await route.fulfill({
        status: answer.status,
        contentType: "application/json",
        headers: answer.headers,
        body: JSON.stringify(answer.body),
      });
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

test.describe("VAT return sent once", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
  });

  test("a double press of Submit sends one return and shows one receipt with no refusal panel", async ({ page }) => {
    const hmrcRequests = await openSubmitVat(page, { bundles: HELD_DAY_PASS, returnAnswer: FILED, session: grantSession() });
    await fillReturn(page);

    await page.locator("#submitBtn").dblclick();

    await expect(page.locator("#receiptDisplay")).toBeVisible();
    await expect(page.locator("#receiptDisplay")).toContainText("123456789012");
    expect(hmrcRequests.filter((request) => request === "POST /api/v1/hmrc/vat/return")).toEqual(["POST /api/v1/hmrc/vat/return"]);
    await expect(page.locator("#failureDetail")).toHaveCount(0);
  });

  test("the receipt names the period in words and the form bundle number, and links its stored receipt", async ({ page }) => {
    const returnAnswer = { status: 200, body: { receipt: FILED.body, receiptId: "2026-11-27T12:00:01.000Z-123456789012" } };
    await openSubmitVat(page, { bundles: HELD_DAY_PASS, returnAnswer, session: grantSession() });
    await fillReturn(page);

    await page.locator("#submitBtn").click();

    const receipt = page.locator("#receiptDisplay");
    await expect(receipt).toBeVisible();
    await expect(page.locator("#filedPeriod")).toHaveText("1 July 2026 to 30 September 2026");
    await expect(page.locator("#formBundleNumber")).toHaveText("123456789012");
    await expect(receipt).not.toContainText("Keep this receipt");
    const link = receipt.getByRole("link", { name: "See this receipt" });
    await expect(link).toHaveAttribute("href", "../receipt/receipts.html?receipt=2026-11-27T12%3A00%3A01.000Z-123456789012.json");
  });

  for (const width of [390, 320]) {
    test(`at ${width} every receipt value sits at the right edge but a sentence, and each figure on its label's first line`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const returnAnswer = { status: 200, body: { receipt: FILED.body, receiptId: "2026-11-27T12:00:01.000Z-123456789012" } };
      await openSubmitVat(page, { bundles: HELD_DAY_PASS, returnAnswer, session: grantSession() });
      await fillReturn(page);
      await page.locator("#submitBtn").click();
      await expect(page.locator("#filedFigures .receipt-item").first()).toBeVisible();

      const rows = await page.locator("#receiptDisplay .receipt-item:visible").evaluateAll((items) =>
        items.map((item) => {
          const [label, value] = item.children;
          return {
            text: item.textContent,
            isSentence: item.classList.contains("receipt-item--words"),
            atLeftEdge: Math.abs(item.getBoundingClientRect().left - value.getBoundingClientRect().left) <= 1,
            atRightEdge: Math.abs(item.getBoundingClientRect().right - value.getBoundingClientRect().right) <= 1,
            alignedRight: getComputedStyle(value).textAlign === "right",
            figureOnLabelLine:
              !value.classList.contains("receipt-figure") || value.getBoundingClientRect().top < label.getBoundingClientRect().bottom,
          };
        }),
      );
      expect(rows.length).toBeGreaterThan(10);
      for (const row of rows) {
        expect(row.isSentence ? row.atLeftEdge : row.atRightEdge, row.text).toBe(true);
        expect(row.alignedRight, row.text).toBe(!row.isSentence);
        expect(row.figureOnLabelLine, row.text).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }

  test("the row naming the records the figures came from is ruled off from box 9", async ({ page }) => {
    const returnAnswer = { status: 200, body: { receipt: FILED.body, receiptId: "2026-11-27T12:00:01.000Z-123456789012" } };
    await openSubmitVat(page, { bundles: HELD_DAY_PASS, returnAnswer, session: grantSession() });
    await fillReturn(page);
    await page.locator("#submitBtn").click();
    const source = page.locator("#filedFillSourceItem");
    await expect(source).toBeVisible();
    const gap = await source.evaluate((item) => {
      const style = getComputedStyle(item);
      const lastBox = document.querySelector("#filedFigures .receipt-item:last-child");
      return {
        rule: style.borderTopStyle,
        space: item.getBoundingClientRect().top - lastBox.getBoundingClientRect().bottom,
      };
    });
    expect(gap.rule).toBe("solid");
    expect(gap.space).toBeGreaterThanOrEqual(8);
  });

  test("Submit is disabled from the press until the return has been sent", async ({ page }) => {
    await openSubmitVat(page, { bundles: HELD_DAY_PASS, returnAnswer: FILED, session: grantSession() });
    await fillReturn(page);
    await expect(page.locator("#submitBtn")).toBeEnabled();

    const disabledOnPress = await page.evaluate(() => {
      document.getElementById("vatSubmissionForm").requestSubmit();
      return document.getElementById("submitBtn").disabled;
    });

    expect(disabledOnPress).toBe(true);
    await expect(page.locator("#receiptDisplay")).toBeVisible();
  });

  test("two submissions started in the same moment send one return", async ({ page }) => {
    const hmrcRequests = await openSubmitVat(page, { bundles: HELD_DAY_PASS, returnAnswer: FILED, session: grantSession() });
    await fillReturn(page);
    await expect(page.locator("#submitBtn")).toBeEnabled();

    await page.evaluate(() => {
      const form = document.getElementById("vatSubmissionForm");
      form.requestSubmit();
      form.requestSubmit();
    });

    await expect(page.locator("#receiptDisplay")).toBeVisible();
    expect(hmrcRequests.filter((request) => request === "POST /api/v1/hmrc/vat/return")).toHaveLength(1);
  });

  test("a second return on the page that names no stored receipt links all the receipts, not the first return's", async ({ page }) => {
    await openSubmitVat(page, { bundles: HELD_DAY_PASS, session: grantSession() });
    const filed = { vatNumber: "123456789", periodStart: "2026-07-01", periodEnd: "2026-09-30" };
    const link = page.locator("#receiptLink");

    await page.evaluate(
      ({ receipt, filed }) => window.displayReceipt({ receipt, receiptId: "2026-11-27T12:00:01.000Z-123456789012" }, filed),
      {
        receipt: FILED.body,
        filed,
      },
    );
    await expect(link).toHaveText("See this receipt");
    await page.evaluate(({ receipt, filed }) => window.displayReceipt({ receipt }, filed), { receipt: FILED.body, filed });

    await expect(link).toHaveText("See your receipts");
    await expect(link).toHaveAttribute("href", "../receipt/receipts.html");
  });

  for (const [name, receipt, note] of [
    ["names the reference to keep", FILED.body, "HMRC has your return, but Submit could not store the receipt."],
    ["points to HMRC's record when the reference was lost", {}, "HMRC has your return, but its form bundle number did not reach Submit"],
  ]) {
    test(`a filed return with no stored receipt says so, and ${name}`, async ({ page }) => {
      const returnAnswer = { status: 200, body: { receipt, receiptMissing: true } };
      await openSubmitVat(page, { bundles: HELD_DAY_PASS, returnAnswer, session: grantSession() });
      await fillReturn(page);
      await page.locator("#submitBtn").click();

      await expect(page.locator("#receiptDisplay")).toContainText("VAT return submitted successfully");
      await expect(page.locator("#receiptMissingNote")).toContainText(note);
      await expect(page.locator("#receiptLink")).toHaveText("See your receipts");
      await expect(page.locator("#failureDetail")).toHaveCount(0);
      await page.setViewportSize({ width: 390, height: 844 });
      await page
        .locator("#receiptDisplay")
        .screenshot({ path: `target/receipt-missing-${receipt.formBundleNumber ? "stored" : "lost"}.png` });
    });
  }

  test("the receipt takes the place of a refusal panel already on the page", async ({ page }) => {
    await openSubmitVat(page, { bundles: HELD_DAY_PASS, session: grantSession() });
    await page.evaluate((filed) => {
      const panel = document.createElement("div");
      panel.id = "failureDetail";
      panel.textContent = "HMRC refused this return: DUPLICATE_SUBMISSION";
      document.getElementById("receiptDisplay").before(panel);
      window.displayReceipt(filed, { vatNumber: "123456789", periodStart: "2026-07-01", periodEnd: "2026-09-30" });
    }, FILED.body);

    await expect(page.locator("#receiptDisplay")).toBeVisible();
    await expect(page.locator("#failureDetail")).toHaveCount(0);
  });
});

test.describe("VAT return that did not go through", () => {
  const REFUSED = "HMRC did not take the return. Nothing was filed.";
  // The last banner is tall enough to lie over the place where the heading stands with no scroll.
  for (const [width, height, bannerHeight] of [
    [1440, 900, 130],
    [390, 844, 130],
    [320, 568, 130],
    [1440, 900, 560],
  ]) {
    test(`the receipt's heading is on the screen, clear of the cookie banner, of ${bannerHeight} pixels, after a return is filed at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openSubmitVat(page, { bundles: HELD_DAY_PASS, returnAnswer: FILED, session: grantSession() });
      await fillReturn(page);
      await page.evaluate((bannerPixels) => {
        const banner = Object.assign(document.createElement("div"), { id: "consent-banner" });
        banner.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${bannerPixels}px;background:#fff;pointer-events:none;z-index:9`;
        document.body.append(banner);
        document.documentElement.style.setProperty("--consent-banner-height", `${bannerPixels}px`);
      }, bannerHeight);
      await page.locator("#submitBtn").click();
      await expect(page.locator("#formBundleNumber")).toHaveText("123456789012");
      // The ways to pay come in below the receipt after it shows, and must not move it off the screen.
      await expect(page.locator("#receiptWaysToPay")).not.toBeEmpty();
      await page.waitForTimeout(500);
      await expect(page.locator("#receiptDisplay h3").first()).toBeInViewport({ ratio: 0.99 });
      const [heading, banner] = await page.evaluate(() =>
        ["#receiptDisplay h3", "#consent-banner"].map((selector) => document.querySelector(selector).getBoundingClientRect().toJSON()),
      );
      expect(heading.bottom).toBeLessThanOrEqual(banner.top);
      const [links, waysToPay, card, showForm] = await page.evaluate(() =>
        ["#receiptDisplay .next-steps", "#receiptWaysToPay h2", "#receiptDisplay", "#toggleFormBtn"].map((selector) =>
          document.querySelector(selector).getBoundingClientRect().toJSON(),
        ),
      );
      expect(waysToPay.top - links.bottom).toBeGreaterThanOrEqual(16);
      expect(showForm.top - card.bottom).toBeGreaterThanOrEqual(16);
      await expect(page.locator("#receiptDisplay h3").first()).toContainText("VAT return submitted successfully");
    });
  }

  const UNKNOWN =
    "Submit does not know yet whether HMRC has the return. Check your receipts and your VAT obligations before you send it again.";

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
  });

  const TAKEN = { status: 202, headers: { "x-request-id": "request-1" }, body: { message: "Request accepted for processing" } };
  const HMRC_FAULT = "HMRC answered with a fault of its own, so it is not known whether it has the return.";

  async function expectAlreadyFiled({ status, panel }) {
    // A reloaded form reads the pass and HMRC's periods before it sends, which takes about five seconds.
    await expect(status).toContainText("HMRC already has a return for this period", { timeout: 20_000 });
    await expect(status.getByRole("link", { name: "See your VAT obligations" })).toBeVisible();
    await expect(panel.locator('[data-part="sent"]')).toHaveText(
      "HMRC already has a return for this period, and nothing more was filed. Check your receipts and your VAT obligations.",
    );
    await expect(panel.getByRole("link", { name: "See your receipts" })).toBeVisible();
    for (const place of [status, panel]) {
      for (const words of ["Could not submit", "Nothing was filed", "did not take the return", "does not know yet"]) {
        await expect(place).not.toContainText(words);
      }
    }
  }

  async function submitAndRead(page, returnAnswer) {
    await openSubmitVat(page, { bundles: HELD_DAY_PASS, returnAnswer, session: grantSession() });
    await fillReturn(page);
    await page.locator("#submitBtn").click();
    await expect(page.locator("#failureDetail")).toBeVisible();
    await expect(page.locator("#receiptDisplay")).toBeHidden();
    return { status: page.locator("#statusMessagesContainer"), panel: page.locator("#failureDetail") };
  }

  test("a duplicate return says that HMRC already has one, with the receipts and the obligations as the next steps and no bundle to buy", async ({
    page,
  }) => {
    const { status, panel } = await submitAndRead(page, {
      status: 403,
      body: {
        message: "This VAT return has already been submitted",
        hmrcResponseCode: 403,
        responseBody: {
          code: "BUSINESS_ERROR",
          message: "Business validation error",
          errors: [{ code: "DUPLICATE_SUBMISSION", message: "The VAT return was already submitted for the given period." }],
        },
      },
    });

    await expectAlreadyFiled({ status, panel });
    await expect(status).not.toContainText("Connect to HMRC again");
    await expect(page.locator("body")).not.toContainText("Your account has no bundle");
  });

  for (const [name, hmrcResponseCode, code, cause] of [
    ["a VAT number HMRC does not accept", 400, "VRN_INVALID", "HMRC did not accept the VAT registration number."],
    ["a period HMRC does not know", 400, "PERIOD_KEY_INVALID", "HMRC does not know this VAT period."],
    ["a period that has not ended", 403, "TAX_PERIOD_NOT_ENDED", "The VAT period has not ended."],
    ["a request HMRC could not read", 400, "INVALID_REQUEST", "This is a fault in Submit, not in your answers or your sign-in."],
    ["an insolvent trader", 403, "RULE_INSOLVENT_TRADER", "HMRC does not take a return online for a trader it lists as insolvent."],
  ]) {
    test(`${name} says that HMRC did not take the return, and why`, async ({ page }) => {
      const { status, panel } = await submitAndRead(page, {
        status: hmrcResponseCode,
        body: { message: "Refused", hmrcResponseCode, responseBody: { code, message: "HMRC's words" } },
      });

      await expect(status).toContainText("HMRC refused the request.");
      await expect(panel).toContainText(REFUSED);
      await expect(panel).toContainText(cause);
      await expect(panel).not.toContainText(UNKNOWN);
    });
  }

  test("HMRC asking for fewer requests did not take the return either", async ({ page }) => {
    const { panel } = await submitAndRead(page, {
      status: 500,
      body: {
        message: "Upstream rate limited. Please retry later.",
        hmrcResponseCode: 429,
        responseBody: { code: "MESSAGE_THROTTLED_OUT" },
      },
    });

    await expect(panel).toContainText(REFUSED);
    await expect(panel).toContainText("HMRC could not take the request just now. Try again later.");
  });

  for (const [name, body, cause, otherCause] of [
    ["a fault at HMRC", { message: "HMRC request failed", hmrcResponseCode: 500 }, HMRC_FAULT, "This is a fault in Submit"],
    ["an answer that never came", { message: "HMRC did not answer in time" }, "HMRC's answer has not reached Submit.", HMRC_FAULT],
  ]) {
    test(`${name} says that Submit does not know yet whether HMRC has the return`, async ({ page }) => {
      const { status, panel } = await submitAndRead(page, { status: 500, body });

      await expect(status).toContainText("Submit does not know yet whether HMRC has your VAT return");
      await expect(status).not.toContainText("Could not submit");
      await expect(panel).toContainText(UNKNOWN);
      await expect(panel).not.toContainText(REFUSED);
      await expect(status).toContainText(cause);
      for (const place of [status, panel]) await expect(place).not.toContainText(otherCause);
    });
  }

  const PERIOD_FILED = {
    status: 409,
    body: {
      message: "The VAT period 1 July 2026 to 30 September 2026 has already been submitted to HMRC.",
      reason: "obligation_already_fulfilled",
      userMessage: "The VAT period 1 July 2026 to 30 September 2026 has already been submitted to HMRC, so it cannot be submitted again.",
      actionAdvice: "To change a submitted return, contact HMRC.",
    },
  };

  for (const [when, answered] of [
    ["before the first answer", false],
    ["during the wait", true],
  ]) {
    test(`a reload ${when}, after HMRC took the return, says that HMRC already has it`, async ({ page }) => {
      const returnAnswer = { ...TAKEN };
      await openSubmitVat(page, { bundles: HELD_DAY_PASS, returnAnswer, session: grantSession() });
      await fillReturn(page);
      const isReturn = (message) => message.url().endsWith("/api/v1/hmrc/vat/return");
      const sent = answered ? page.waitForResponse(isReturn) : page.waitForRequest(isReturn);
      await page.locator("#submitBtn").click();
      await sent;
      page.once("framenavigated", () => Object.assign(returnAnswer, PERIOD_FILED));
      await page.reload({ waitUntil: "load" });
      await expectAlreadyFiled({ status: page.locator("#statusMessagesContainer"), panel: page.locator("#failureDetail") });
      await expect(page.locator("#receiptDisplay")).toBeHidden();
    });
  }

  test("a second press after an outcome that is not known says that HMRC already has a return", async ({ page }) => {
    const pollAnswers = [{ status: 504, body: { message: "Not known", code: "ANSWER_NOT_RECEIVED" } }, PERIOD_FILED];
    await openSubmitVat(page, { bundles: HELD_DAY_PASS, pollAnswers, session: grantSession() });
    await fillReturn(page);
    await page.locator("#submitBtn").click();
    const panel = page.locator("#failureDetail");
    await expect(panel).toContainText(UNKNOWN);
    // An outcome that is not known drops the HMRC sign-in, so the second press needs one again.
    await page.evaluate((session) => Object.entries(session).forEach(([key, value]) => sessionStorage.setItem(key, value)), grantSession());
    await page.locator("#submitBtn").click();
    await expectAlreadyFiled({ status: page.locator("#statusMessagesContainer"), panel });
  });

  for (const [name, refusedPoll] of [
    ["the HMRC grant is no longer held", { status: 400, body: { message: "Invalid access token provided" } }],
    ["the pass ended", { status: 403, body: { message: "Forbidden: bundle entitlement", code: "BUNDLE_ENTITLEMENT_REQUIRED" } }],
  ]) {
    test(`a poll refused because ${name} says that Submit does not know yet, never that nothing was sent`, async ({ page }) => {
      await openSubmitVat(page, { bundles: HELD_DAY_PASS, pollAnswers: [TAKEN, refusedPoll], session: grantSession() });
      await fillReturn(page);
      await page.locator("#submitBtn").click();
      await expect(page.locator("#failureDetail")).toContainText("Submit does not know yet whether HMRC has the return.");
      const statusMessages = page.locator("#statusMessagesContainer");
      await expect(statusMessages).toContainText("Submit does not know yet whether HMRC has your VAT return");
      for (const words of ["Nothing was filed", "Nothing has been sent", "refused before anything was sent", "You cannot use this yet"]) {
        await expect(page.locator("body")).not.toContainText(words);
      }
      await expect(page.locator("#receiptDisplay")).toBeHidden();
    });
  }

  test("a poll that the gateway answers with 429 is asked again, and the receipt shows", async ({ page }) => {
    const pollAnswers = [TAKEN, { status: 429, body: { message: "Too Many Requests" } }, FILED];
    const hmrcRequests = await openSubmitVat(page, { bundles: HELD_DAY_PASS, pollAnswers, session: grantSession() });
    await fillReturn(page);
    await page.locator("#submitBtn").click();
    await expect(page.locator("#receiptDisplay")).toContainText("123456789012", { timeout: 15000 });
    expect(hmrcRequests.filter((request) => request.startsWith("POST"))).toHaveLength(3);
    await expect(page.locator("#failureDetail")).toHaveCount(0);
  });

  test("a return already on its way says so, and does not say that nothing was filed", async ({ page }) => {
    const { panel } = await submitAndRead(page, {
      status: 409,
      body: { message: "This VAT return is already being sent to HMRC.", reason: "submission_in_progress" },
    });

    await expect(panel).toContainText("This return is already on its way to HMRC.");
    await expect(panel).toContainText(UNKNOWN);
    await expect(panel).not.toContainText(REFUSED);
  });

  // Once the page waits for an answer, its clock goes past the longest wait.
  async function endTheWait(page) {
    await expect(page.locator("#statusMessagesContainer")).toContainText(/Waiting for HMRC's answer|Still processing/);
    await page.clock.setFixedTime(new Date("2026-11-27T13:00:00Z"));
  }

  test("a wait that ends with no answer keeps the form's figures and shows no receipt", async ({ page }) => {
    await openSubmitVat(page, {
      bundles: HELD_DAY_PASS,
      returnAnswer: { status: 202, body: { message: "Request accepted for processing" } },
      session: grantSession(),
    });
    await fillReturn(page);
    await page.locator("#submitBtn").click();
    await endTheWait(page);
    const status = page.locator("#statusMessagesContainer");
    const panel = page.locator("#failureDetail");

    await expect(status).toContainText("Submit does not know yet whether HMRC has your VAT return");
    await expect(panel).toContainText(UNKNOWN);
    await expect(panel).toContainText("HMRC has not answered yet.");
    await expect(page.locator("body")).not.toContainText("VAT return submitted successfully", { useInnerText: true });
    await expect(page.locator("#vatDueSales")).toHaveValue("100.00");
    const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem("vat_form_draft")));
    expect(draft).toMatchObject({ vatNumber: "123456789", periodStart: "2026-07-01", vatDueSales: "100.00" });
  });

  test("a read whose wait ends says that HMRC has not answered, and shows no empty list", async ({ page }) => {
    await openSubmitVat(page, {
      bundles: HELD_DAY_PASS,
      obligation: { status: 202, body: { message: "Request accepted for processing" } },
      session: grantSession(),
    });
    await page.goto("http://localhost:3000/hmrc/vat/vatObligations.html", { waitUntil: "load" });
    await page.fill("#vrn", "123456789");
    await page.locator("#retrieveBtn").click();
    await endTheWait(page);

    const status = page.locator("#statusMessagesContainer");
    await expect(status).toContainText("Could not retrieve VAT obligations");
    await expect(status).toContainText("HMRC has not answered yet.");
    await expect(page.locator("#obligationsResults")).toBeHidden();
  });
});
