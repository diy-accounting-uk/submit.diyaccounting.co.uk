// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/steps/behaviour-hmrc-itsa-account-steps.js
//
// The Income Tax account page's steps: open it, fill the National Insurance number and the
// developer scenarios, read the account, and check each section a reader sees. HMRC's figures
// differ between test users and environments, so the checks are of what the page shows, never of a
// particular amount, charge or date.

import { expect, test } from "@playwright/test";
import { loggedClick, loggedFill, loggedSelectOption, timestamp, isSyntheticMode, takeScreenshot } from "../helpers/behaviour-helpers.js";
import { waitForScenarioError, waitForSuccessOrError } from "../helpers/waitForSuccessOrError.js";

const defaultScreenshotPath = "target/behaviour-test-results/screenshots/behaviour-hmrc-itsa-account-steps";

// The account page has no home-page button of its own: the Income Tax dashboard links to it.
export async function initItsaAccount(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user opens the Income Tax account page and sees its form", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/account.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-account.png`, readerView: true });
    await expect(page.locator("#itsaAccountForm")).toBeVisible();
    await expect(page.locator("#fromDate")).not.toHaveValue("");
    await expect(page.locator("#toDate")).not.toHaveValue("");
  });
}

export async function fillInItsaAccount(page, accountQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user enters a National Insurance number, and any developer scenario", async () => {
    const { hmrcNino, utr, testScenario, penaltiesTestScenario, runFraudPreventionHeaderValidation } = accountQuery;
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    if (utr) await loggedFill(page, "#utr", utr, "Entering Unique Taxpayer Reference", { screenshotPath });
    if (testScenario || penaltiesTestScenario || runFraudPreventionHeaderValidation) {
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      await expect(page.locator("#developerSection")).toBeVisible({ timeout: 5000 });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", { screenshotPath });
      }
      if (penaltiesTestScenario) {
        await loggedSelectOption(page, "#penaltiesTestScenario", String(penaltiesTestScenario), "a penalties test scenario", {
          screenshotPath,
        });
      }
      if (runFraudPreventionHeaderValidation) await page.locator("#runFraudPreventionHeaderValidation").check();
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-account-filled-in.png`, readerView: true });
  });
}

export async function submitItsaAccountForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user asks to read their account", async () => {
    // The first read with no HMRC grant goes to HMRC's sign-in, so the page may change.
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#readAccountBtn", "Reading the Income Tax account", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-account-submit.png`, readerView: true });
  });
}

/** The five sections of the account, each holding something a reader can read. */
export async function verifyItsaAccountSections(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the balance, charges, payments, coding out and penalties", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#accountResults",
      description: "Income Tax account",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#accountResults")).toBeVisible();
    for (const section of ["#balanceContent", "#chargesContent", "#paymentsContent", "#codingOutContent", "#penaltiesContent"]) {
      await expect(page.locator(section), section).not.toBeEmpty();
      const text = (await page.locator(section).innerText()).trim();
      expect(text, `${section} shows no undefined or NaN`).not.toMatch(/undefined|NaN|\[object Object\]/);
    }
    await expect(page.locator("#codingOutContent")).toContainText("Coding out for");
    await expect(page.locator("#penaltiesContent")).toContainText("Late submission");
    await expect(page.locator("#penaltiesContent")).toContainText("Late payment");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-account-results.png`, readerView: true });
  });
}

/** Opens the first charge's history: a table of its changes, or HMRC's word that it holds none. */
export async function verifyItsaChargeHistory(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user opens a charge's history", async () => {
    const historyButton = page.locator("#chargesContent .charge-history-button").first();
    if ((await historyButton.count()) === 0) {
      await expect(page.locator("#chargesContent")).toContainText("HMRC holds no charges for this period.");
      return;
    }
    await loggedClick(page, "#chargesContent .charge-history-button >> nth=0", "Showing a charge's history", { screenshotPath });
    const history = page.locator("#chargesContent .charge-history").first();
    await expect(history.locator("table, .no-data, p").first()).toBeVisible({ timeout: 60_000 });
    await expect(history).not.toContainText("Reading the charge's history...", { timeout: 60_000 });
    const text = (await history.innerText()).trim();
    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toMatch(/undefined|NaN/);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-account-charge-history.png`, readerView: true });
  });
}

/** An account read answered with HMRC's error shows it as a status message. */
export async function verifyItsaAccountError(page, expectedText, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sees HMRC's answer as a message${expectedText ? `: ${expectedText}` : ""}`, async () => {
    await waitForScenarioError(page, { timeout: 450_000 });
    const messages = page.locator("#statusMessagesContainer .status-message.status-error");
    if (expectedText) await expect(messages.filter({ hasText: expectedText }).first()).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-account-error.png`, readerView: true });
  });
}

/** The penalties section for a penalties scenario. */
export async function verifyItsaAccountPenalties(page, { expectNone } = {}, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user sees ${expectNone ? "no penalties" : "the penalties HMRC holds"}`, async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#accountResults",
      description: "Income Tax account penalties",
      timeout: 450_000,
      screenshotPath,
    });
    const penalties = page.locator("#penaltiesContent");
    await expect(penalties).toContainText("Late submission");
    await expect(penalties).toContainText("Late payment");
    if (expectNone) {
      await expect(penalties).toContainText("No late submission penalties.");
      await expect(penalties).toContainText("No late payment penalties.");
    } else {
      const text = await penalties.innerText();
      expect(text.includes("No late submission penalties.") && text.includes("No late payment penalties.")).toBe(false);
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-account-penalties.png`, readerView: true });
  });
}

/**
 * The ways to pay for the amount owed now. HMRC's figures differ between test users, so a read with
 * nothing owed shows no panel and passes; when a panel shows, it names the amount, its parts and the
 * UTR, offers both of HMRC's bank accounts, and starts a payment that leaves for HMRC's page or the
 * simulator's stand-in for it.
 */
export async function verifyItsaAccountWaysToPay(page, { utr }, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees how to pay what is owed, and starts a payment", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#accountResults",
      description: "Income Tax account ways to pay",
      timeout: 450_000,
      screenshotPath,
    });
    const holder = page.locator("#accountWaysToPay");
    const payNow = holder.locator(".vat-ways-to-pay-button");
    await page.waitForTimeout(2000);
    if ((await payNow.count()) === 0) {
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-08-account-nothing-to-pay.png`, readerView: true });
      return;
    }
    await expect(holder.locator(".account-ways-to-pay")).toHaveCount(1);
    await expect(holder.locator("#amountToPayParts")).toHaveText(/^To pay now: £[\d,]+\.\d{2}\. That is .*(overdue|due)/);
    await expect(holder.locator(".vat-ways-to-pay-payee")).toContainText(utr);
    await expect(holder.locator(".vat-ways-to-pay-bank")).toContainText("HMRC Cumbernauld");
    await expect(holder.locator(".vat-ways-to-pay-bank")).toContainText("HMRC Shipley");
    await expect(holder.locator(".vat-ways-to-pay-bank")).toContainText(`${utr}K`);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-09-account-ways-to-pay.png`, readerView: true });

    // The start answers a redirect to HMRC's own page, or to the simulator's page standing for it. An
    // off-site page is held on a stand-in so the browser does not need HMRC's sandbox to load.
    const ourHost = new URL(page.url()).hostname;
    const holdOffSite = async (route) => {
      const request = route.request();
      if (request.isNavigationRequest() && new URL(request.url()).hostname !== ourHost) {
        await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>HMRC payment journey</title>" });
        return;
      }
      await route.continue();
    };
    await page.route("**/*", holdOffSite);
    try {
      await Promise.all([
        page.waitForURL((url) => url.hostname !== ourHost || /\/payments\/make-payment\/journey\//.test(url.pathname), { timeout: 30_000 }),
        payNow.first().click(),
      ]);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-10-account-payment-started.png`, readerView: true });
    } finally {
      await page.unroute("**/*", holdOffSite);
    }
    // HMRC's payment page is not ours: come back to the account page, as HMRC's back link does.
    await page.goBack({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#itsaAccountForm")).toBeVisible({ timeout: 15000 });
  });
}
