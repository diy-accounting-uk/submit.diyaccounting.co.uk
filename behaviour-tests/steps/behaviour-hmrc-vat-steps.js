// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/behaviour-hmrc-vat-steps.js

import { expect, test } from "@playwright/test";
import {
  loggedClick,
  loggedFill,
  loggedGoto,
  loggedFocus,
  loggedSelectOption,
  timestamp,
  isSyntheticMode,
  takeScreenshot,
} from "../helpers/behaviour-helpers.js";
import { waitForScenarioError, waitForSuccessOrError } from "../helpers/waitForSuccessOrError.js";

const defaultScreenshotPath = "target/behaviour-test-results/screenshots/behaviour-hmrc-vat-steps";

export async function initSubmitVat(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "Submit VAT (HMRC)";
  await test.step(`The user begins a VAT return and sees the ${activityButtonText} form`, async () => {
    // Click "VAT Return Submission" on activities page
    // Use 60s timeout for post-HMRC-auth-return scenarios where Lambda cold starts can delay page load
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-start-submission.png`, readerView: true });

    // Check if the button is visible; if not, the Test bundle may not have been added or activities didn't refresh
    const submitButton = page.locator(`button:has-text('${activityButtonText}')`);
    let buttonVisible = await submitButton.isVisible({ timeout: 2000 }).catch(() => false);

    if (!buttonVisible) {
      console.log(`[initSubmitVat] "${activityButtonText}" button not visible, attempting page refresh...`);
      await page.reload();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1000);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01b-after-refresh.png`, readerView: true });
      buttonVisible = await submitButton.isVisible({ timeout: 5000 }).catch(() => false);
    }

    if (!buttonVisible) {
      // Log visible buttons to help diagnose the issue
      const visibleButtons = await page.locator("button").allTextContents();
      console.log(`[initSubmitVat] Visible buttons on page: ${JSON.stringify(visibleButtons)}`);
      throw new Error(
        `"${activityButtonText}" button not visible. This usually means the Test bundle was not added. ` +
          `Visible buttons: ${visibleButtons.join(", ")}`,
      );
    }

    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting VAT return submission", {
      screenshotPath,
      timeout: 60000,
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-start-submission.png`, readerView: true });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-start-submission.png`, readerView: true });
    await expect(page.locator("#vatSubmissionForm")).toBeVisible();
  });
}

// Default period dates for Q1 2017 (matches simulator and HMRC sandbox)
const DEFAULT_SUBMIT_PERIOD_START = "2017-01-01";
const DEFAULT_SUBMIT_PERIOD_END = "2017-03-31";

export async function fillInVat(
  page,
  hmrcVatNumber,
  periodDates = { periodStart: DEFAULT_SUBMIT_PERIOD_START, periodEnd: DEFAULT_SUBMIT_PERIOD_END },
  hmrcVatDueAmount,
  testScenario = null,
  runFraudPreventionHeaderValidation = false,
  screenshotPath = defaultScreenshotPath,
  allowSyntheticObligations = false,
) {
  await test.step("The user completes the VAT form with valid values and sees the Submit button", async () => {
    // Check if we're in synthetic mode and can use test data link
    const testDataLink = page.locator("#testDataLink.visible");
    const isTestDataLinkVisible = await testDataLink.isVisible().catch(() => false);

    let testDataUsed = false;
    if (isSyntheticMode() && isTestDataLinkVisible) {
      // Use the "add test data" link in synthetic mode
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-fill-in-vat-click-test-data.png`, readerView: true });
      await loggedClick(page, "#testDataLink a", "Clicking add test data link", { screenshotPath });
      await page.waitForTimeout(200);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-fill-in-vat-test-data-added.png`, readerView: true });

      // Verify fields are populated - check for 9-box form first
      await expect(page.locator("#vatNumber")).not.toHaveValue("");
      // Check if 9-box form is present
      const has9BoxForm = (await page.locator("#vatDueSales").count()) > 0;
      if (has9BoxForm) {
        await expect(page.locator("#vatDueSales")).not.toHaveValue("");
        await expect(page.locator("#declaration")).toBeChecked();
      } else {
        await expect(page.locator("#vatDue")).not.toHaveValue("");
      }
      testDataUsed = true;
    }

    // Fill out the VAT form manually using the correct field IDs from submitVat.html
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-fill-in-vat-submission.png`, readerView: true });
    await page.waitForTimeout(100);
    await loggedFill(page, "#vatNumber", hmrcVatNumber, "Entering VAT number", { screenshotPath });
    await page.waitForTimeout(100);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-fill-in-vat-filled.png`, readerView: true });

    const { periodStart, periodEnd } = periodDates;

    // Set date inputs using evaluate for reliability with type="date" inputs
    await page.evaluate(
      ({ startDate, endDate }) => {
        const startInput = document.getElementById("periodStart");
        const endInput = document.getElementById("periodEnd");
        if (startInput) startInput.value = startDate;
        if (endInput) endInput.value = endDate;
        // Trigger change events so any listeners fire
        startInput?.dispatchEvent(new Event("change", { bubbles: true }));
        endInput?.dispatchEvent(new Event("change", { bubbles: true }));
      },
      { startDate: periodStart, endDate: periodEnd },
    );
    console.log(`Set period dates: ${periodStart} to ${periodEnd}`);
    await page.waitForTimeout(50);

    await page.waitForTimeout(100);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-fill-in-vat-filled.png`, readerView: true });

    // Check if 9-box form is present and fill accordingly
    const has9BoxForm = (await page.locator("#vatDueSales").count()) > 0;
    if (has9BoxForm) {
      // Fill 9-box form with derived values from the single vatDueAmount (for backward compatibility)
      const vatDue = parseFloat(hmrcVatDueAmount) || 1000;
      await loggedFill(page, "#vatDueSales", String(vatDue.toFixed(2)), "Entering VAT due on sales (Box 1)", { screenshotPath });
      await page.waitForTimeout(50);
      await loggedFill(page, "#vatDueAcquisitions", "0.00", "Entering VAT due on acquisitions (Box 2)", { screenshotPath });
      await page.waitForTimeout(50);
      // Box 3 (totalVatDue) auto-calculates
      await loggedFill(page, "#vatReclaimedCurrPeriod", "0.00", "Entering VAT reclaimed (Box 4)", { screenshotPath });
      await page.waitForTimeout(50);
      // Box 5 (netVatDue) auto-calculates
      await loggedFill(page, "#totalValueSalesExVAT", String(Math.round(vatDue * 5)), "Entering total sales ex VAT (Box 6)", {
        screenshotPath,
      });
      await page.waitForTimeout(50);
      await loggedFill(page, "#totalValuePurchasesExVAT", "0", "Entering total purchases ex VAT (Box 7)", { screenshotPath });
      await page.waitForTimeout(50);
      await loggedFill(page, "#totalValueGoodsSuppliedExVAT", "0", "Entering goods supplied to EU (Box 8)", { screenshotPath });
      await page.waitForTimeout(50);
      await loggedFill(page, "#totalAcquisitionsExVAT", "0", "Entering acquisitions from EU (Box 9)", { screenshotPath });
      await page.waitForTimeout(50);

      // Check the declaration checkbox
      const declarationCheckbox = page.locator("#declaration");
      if (!(await declarationCheckbox.isChecked())) {
        await declarationCheckbox.check();
        console.log("Checked declaration checkbox");
      }
    } else {
      // Legacy single-field form
      await loggedFill(page, "#vatDue", hmrcVatDueAmount, "Entering VAT due amount", { screenshotPath });
    }
    await page.waitForTimeout(100);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-fill-in-vat-filled.png`, readerView: true });

    if (testScenario || runFraudPreventionHeaderValidation || allowSyntheticObligations) {
      // Wait for developer-mode.js to detect synthetic bundle and set sessionStorage
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      // Enable developer mode via sessionStorage and trigger UI update
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      console.log("Enabled developer mode for test scenario");

      // Wait for developer section to be visible
      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      console.log("Developer section visible (controlled by global developer mode)");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-fill-in-vat-dev-section-visible.png`, readerView: true });

      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", {
          screenshotPath,
        });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
        console.log("Checked runFraudPreventionHeaderValidation checkbox");
      }
      if (allowSyntheticObligations && isSyntheticMode()) {
        // The syntheticObligationsOption div should be visible in synthetic mode when developer mode is on
        await page.waitForSelector("#allowSyntheticObligations", { state: "attached", timeout: 5000 }).catch(() => {
          console.log("allowSyntheticObligations checkbox not found - may not be in synthetic mode");
        });
        const checkbox = page.locator("#allowSyntheticObligations");
        if (await checkbox.isVisible().catch(() => false)) {
          // Only check if not already checked (test-data-generator may have already checked it)
          if (!(await checkbox.isChecked().catch(() => false))) {
            await checkbox.check();
            console.log("Checked allowSyntheticObligations checkbox");
          } else {
            console.log("allowSyntheticObligations checkbox already checked");
          }
        }
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-08-fill-in-vat-selected-scenario.png`, readerView: true });
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-09-fill-in-vat-options-shown.png`, readerView: true });
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-09-fill-in-vat-submission.png`, readerView: true });

    // Period dates are now set via date inputs, periodKey is resolved server-side
    // No need for synthetic-specific dropdown manipulation

    await expect(page.locator("#submitBtn")).toBeVisible();
    await page.waitForTimeout(200);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-10-fill-in-submission-pagedown.png`, readerView: true });
  });
}

/**
 * Fill in the 9-box VAT form with specific values
 * @param {object} page - Playwright page object
 * @param {string} hmrcVatNumber - VAT registration number
 * @param {{ periodStart: string, periodEnd: string }} periodDates - Period dates
 * @param {object} vatBoxData - Object containing all 9 box values
 * @param {string|null} testScenario - Optional test scenario
 * @param {boolean} runFraudPreventionHeaderValidation - Whether to validate fraud prevention headers
 * @param {string} screenshotPath - Path for screenshots
 */
export async function fillInVat9Box(
  page,
  hmrcVatNumber,
  periodDates = { periodStart: DEFAULT_SUBMIT_PERIOD_START, periodEnd: DEFAULT_SUBMIT_PERIOD_END },
  vatBoxData,
  testScenario = null,
  runFraudPreventionHeaderValidation = false,
  screenshotPath = defaultScreenshotPath,
  allowSyntheticObligations = false,
) {
  await test.step("The user completes the 9-box VAT form with valid values and sees the Submit button", async () => {
    // Fill out the VAT form manually
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-fill-in-vat-9box.png`, readerView: true });
    await page.waitForTimeout(100);
    await loggedFill(page, "#vatNumber", hmrcVatNumber, "Entering VAT number", { screenshotPath });
    await page.waitForTimeout(100);

    const { periodStart, periodEnd } = periodDates;

    // Set date inputs using evaluate for reliability with type="date" inputs
    await page.evaluate(
      ({ startDate, endDate }) => {
        const startInput = document.getElementById("periodStart");
        const endInput = document.getElementById("periodEnd");
        if (startInput) startInput.value = startDate;
        if (endInput) endInput.value = endDate;
        startInput?.dispatchEvent(new Event("change", { bubbles: true }));
        endInput?.dispatchEvent(new Event("change", { bubbles: true }));
      },
      { startDate: periodStart, endDate: periodEnd },
    );
    console.log(`Set period dates: ${periodStart} to ${periodEnd}`);
    await page.waitForTimeout(100);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-fill-in-vat-9box-vrn.png`, readerView: true });

    // Fill all 9 boxes
    await loggedFill(page, "#vatDueSales", String(vatBoxData.vatDueSales), "Entering VAT due on sales (Box 1)", { screenshotPath });
    await page.waitForTimeout(50);
    await loggedFill(page, "#vatDueAcquisitions", String(vatBoxData.vatDueAcquisitions), "Entering VAT due on acquisitions (Box 2)", {
      screenshotPath,
    });
    await page.waitForTimeout(50);
    // Box 3 (totalVatDue) auto-calculates, but we can verify or set it
    if (vatBoxData.totalVatDue !== undefined) {
      const box3Value = await page.locator("#totalVatDue").inputValue();
      console.log(`Box 3 (totalVatDue) auto-calculated to: ${box3Value}, expected: ${vatBoxData.totalVatDue}`);
    }
    await loggedFill(page, "#vatReclaimedCurrPeriod", String(vatBoxData.vatReclaimedCurrPeriod), "Entering VAT reclaimed (Box 4)", {
      screenshotPath,
    });
    await page.waitForTimeout(50);
    // Box 5 (netVatDue) auto-calculates
    if (vatBoxData.netVatDue !== undefined) {
      const box5Value = await page.locator("#netVatDue").inputValue();
      console.log(`Box 5 (netVatDue) auto-calculated to: ${box5Value}, expected: ${vatBoxData.netVatDue}`);
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-fill-in-vat-9box-monetary.png`, readerView: true });

    await loggedFill(page, "#totalValueSalesExVAT", String(vatBoxData.totalValueSalesExVAT), "Entering total sales ex VAT (Box 6)", {
      screenshotPath,
    });
    await page.waitForTimeout(50);
    await loggedFill(
      page,
      "#totalValuePurchasesExVAT",
      String(vatBoxData.totalValuePurchasesExVAT),
      "Entering total purchases ex VAT (Box 7)",
      { screenshotPath },
    );
    await page.waitForTimeout(50);
    await loggedFill(
      page,
      "#totalValueGoodsSuppliedExVAT",
      String(vatBoxData.totalValueGoodsSuppliedExVAT),
      "Entering goods supplied to EU (Box 8)",
      { screenshotPath },
    );
    await page.waitForTimeout(50);
    await loggedFill(page, "#totalAcquisitionsExVAT", String(vatBoxData.totalAcquisitionsExVAT), "Entering acquisitions from EU (Box 9)", {
      screenshotPath,
    });
    await page.waitForTimeout(50);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-fill-in-vat-9box-whole.png`, readerView: true });

    // Check the declaration checkbox
    const declarationCheckbox = page.locator("#declaration");
    if (!(await declarationCheckbox.isChecked())) {
      await declarationCheckbox.check();
      console.log("Checked declaration checkbox");
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-fill-in-vat-9box-declaration.png`, readerView: true });

    if (testScenario || runFraudPreventionHeaderValidation || allowSyntheticObligations) {
      // Wait for developer-mode.js to detect synthetic bundle and set sessionStorage
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      // Enable developer mode via sessionStorage and trigger UI update
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      console.log("Enabled developer mode for test scenario");

      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      console.log("Developer section visible (controlled by global developer mode)");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-fill-in-vat-9box-options.png`, readerView: true });

      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", {
          screenshotPath,
        });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
        console.log("Checked runFraudPreventionHeaderValidation checkbox");
      }
      if (allowSyntheticObligations && isSyntheticMode()) {
        // The syntheticObligationsOption div should be visible in synthetic mode when developer mode is on
        await page.waitForSelector("#allowSyntheticObligations", { state: "attached", timeout: 5000 }).catch(() => {
          console.log("allowSyntheticObligations checkbox not found - may not be in synthetic mode");
        });
        const checkbox = page.locator("#allowSyntheticObligations");
        if (await checkbox.isVisible().catch(() => false)) {
          // Only check if not already checked (test-data-generator may have already checked it)
          if (!(await checkbox.isChecked().catch(() => false))) {
            await checkbox.check();
            console.log("Checked allowSyntheticObligations checkbox");
          } else {
            console.log("allowSyntheticObligations checkbox already checked");
          }
        }
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-fill-in-vat-9box-scenario.png`, readerView: true });
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-08-fill-in-vat-9box-complete.png`, readerView: true });

    // Period dates are now set via date inputs, periodKey is resolved server-side

    await expect(page.locator("#submitBtn")).toBeVisible();
    await page.waitForTimeout(200);
  });
}

export async function submitFormVat(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the VAT form and reviews the HMRC permission page", async () => {
    // Period dates are now set via date inputs and don't need special preservation
    // Focus change before submit
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-submission-submit.png`, readerView: true });
    await loggedFocus(page, "#submitBtn", "the Submit button", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-submission-submit-focused.png`, readerView: true });
    // Clicking submit triggers HMRC OAuth redirect (scope upgrade to write:vat read:vat).
    // Wait for the navigation to complete before screenshotting.
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#submitBtn", "Submitting VAT form", { screenshotPath }),
    ]);
    const applicationName = "DIY Accounting Submit";
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-submission-submit.png`, readerView: true });
    await expect(page.locator("#appNameParagraph")).toContainText(applicationName, { timeout: 10000 });
    await expect(page.getByRole("button", { name: "Continue" })).toContainText("Continue");
  });
}

export async function completeVat(page, baseUrl, testScenario = null, screenshotPath = defaultScreenshotPath) {
  if (testScenario && testScenario !== "SUBMIT_HMRC_API_HTTP_SLOW_10S") {
    await test.step("The user sees a submission error message for the HMRC sandbox scenario", async () => {
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-verify-vat-error.png`, readerView: true });
      const statusContainer = page.locator("#statusMessagesContainer");
      // Wait for terminal status (failed or error). Every sandbox scenario exercised here
      // fails within seconds - SLOW_10S is excluded above - so a bounded timeout turns a
      // genuine stall into a fast, attributable failure instead of quietly spending the
      // whole test timeout on it.
      await expect(statusContainer).toContainText(/failed|error|could not/i, { timeout: 90_000 });
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-verify-vat-error.png`, readerView: true });
      await expect(page.locator("#receiptDisplay")).toBeHidden();
    });
  } else {
    await test.step(
      "The user waits for the VAT submission to complete and for the receipt to appear",
      async () => {
        // Wait for the submission process to complete and receipt to be displayed
        console.log("Waiting for VAT submission to complete and receipt to be displayed...");
        await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-complete-vat-waiting.png`, readerView: true });

        // Check current page URL and elements
        console.log(`Current URL: ${page.url()}`);

        // Check if page has loaded correctly
        const pageTitle = await page.title();
        console.log(`Page title: ${pageTitle}`);

        // Wait for the page to be fully loaded
        await page.waitForLoadState("networkidle");

        // Check if basic DOM elements exist
        const bodyExists = await page.locator("body").count();
        console.log(`Body element exists: ${bodyExists > 0}`);

        const mainContentExists = await page.locator("#mainContent").count();
        console.log(`Main content element exists: ${mainContentExists > 0}`);

        const receiptExists = await page.locator("#receiptDisplay").count();
        console.log(`Receipt element exists: ${receiptExists > 0}`);

        if (receiptExists > 0) {
          await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-complete-vat-receipt.png`, readerView: true });
          const receiptStyle = await page.locator("#receiptDisplay").getAttribute("style");
          console.log(`Receipt element style: ${receiptStyle}`);
        }

        const formExists = await page.locator("#vatForm").count();
        console.log(`Form element exists: ${formExists > 0}`);

        if (formExists > 0) {
          await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-complete-vat-form.png`, readerView: true });
          const formStyle = await page.locator("#vatForm").getAttribute("style");
          console.log(`Form element style: ${formStyle}`);
          const receiptVisible = await page.locator("#receiptDisplay").isVisible();
          console.log(`Receipt element visible: ${receiptVisible}`);
        }

        await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-complete-vat-waiting.png`, readerView: true });

        // Scroll, capture a pagedown
        await page.keyboard.press("PageDown");
        await page.waitForTimeout(200);
        await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-complete-vat-pagedown.png`, readerView: true });

        // if (checkServersAreRunning) {
        //  await checkServersAreRunning();
        // }

        // If elements don't exist, try to navigate back to the correct page
        if (receiptExists === 0 && formExists === 0) {
          console.log("DOM elements missing, checking if we need to reload the page...");
          const currentUrl = page.url();
          const maybeSlash = baseUrl.endsWith("/") ? "" : "/";
          if (!currentUrl.includes("submitVat.html") && !currentUrl.includes("chrome-error://")) {
            await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-complete-vat-going-back.png`, readerView: true });
            console.log(`Navigating back to submitVat.html from ${currentUrl}`);
            await loggedGoto(page, `${baseUrl}${maybeSlash}hmrc/vat/submitVat.html`, "back to Submit VAT page", screenshotPath);
            await page.waitForLoadState("networkidle");
          } else if (currentUrl.includes("chrome-error://")) {
            console.log("Chrome error page detected, navigating directly to submitVat.html");
            await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-complete-vat-error.png`, readerView: true });
            await loggedGoto(
              page,
              `${baseUrl}${maybeSlash}hmrc/vat/submitVat.html`,
              "back to Submit VAT page (from error)",
              screenshotPath,
            );
            await page.waitForLoadState("networkidle");
          }
        }

        await waitForSuccessOrError(page, {
          successSelector: "#receiptDisplay",
          description: "VAT submission receipt",
          timeout: 1_000_000,
          screenshotPath,
        });
        await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-08-receipt.png`, readerView: true });
        await page.waitForTimeout(500);
        await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-09-complete-vat-receipt.png`, readerView: true });
        // Scroll, capture a pagedown
        await page.keyboard.press("PageDown");
        await page.waitForTimeout(200);
        await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-10-complete-vat-pagedown.png`, readerView: true });
      },
      { timeout: 1_000_000 },
    );
  }
}

export async function verifyVatSubmission(page, testScenario = null, screenshotPath = defaultScreenshotPath) {
  if (testScenario && testScenario !== "SUBMIT_HMRC_API_HTTP_SLOW_10S") {
    await test.step("The user sees a submission error message for the HMRC sandbox scenario", async () => {
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-verify-vat-error.png`, readerView: true });
      const statusContainer = page.locator("#statusMessagesContainer");
      // Wait for terminal status (failed or error). Every sandbox scenario exercised here
      // fails within seconds - SLOW_10S is excluded above - so a bounded timeout turns a
      // genuine stall into a fast, attributable failure instead of quietly spending the
      // whole test timeout on it.
      await expect(statusContainer).toContainText(/failed|error|could not/i, { timeout: 90_000 });
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-verify-vat-error.png`, readerView: true });
      await expect(page.locator("#receiptDisplay")).toBeHidden();
    });
  } else {
    await test.step("The user sees a successful VAT submission receipt and the VAT form is hidden", async () => {
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-verify-vat.png`, readerView: true });
      const receiptDisplay = page.locator("#receiptDisplay");
      await expect(receiptDisplay).toBeVisible();

      // The receipt's own heading; the ways-to-pay panel below it carries headings of its own.
      const successHeader = receiptDisplay.locator("h3").filter({ hasText: "VAT return submitted successfully" });
      await expect(successHeader).toBeVisible();
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-verify-vat-submitted.png`, readerView: true });

      // Verify receipt details are populated with correct HMRC formats
      // formBundleNumber: exactly 12 digits per HMRC API spec pattern ^[0-9]{12}$
      const formBundleNumber = await page.locator("#formBundleNumber").innerText();
      if (formBundleNumber.trim()) {
        expect(formBundleNumber, "formBundleNumber should be exactly 12 digits").toMatch(/^\d{12}$/);
        console.log(`formBundleNumber validated: ${formBundleNumber}`);
      } else {
        console.log("formBundleNumber is empty");
      }

      // chargeRefNumber: 1-16 alphanumeric characters (may be empty if netVatDue is credit)
      const chargeRefNumber = await page.locator("#chargeRefNumber").innerText();
      if (chargeRefNumber.trim()) {
        expect(chargeRefNumber, "chargeRefNumber should be 1-16 alphanumeric characters").toMatch(/^[a-zA-Z0-9]{1,16}$/);
        console.log(`chargeRefNumber validated: ${chargeRefNumber}`);
      } else {
        console.log("chargeRefNumber is empty (netVatDue was likely a credit)");
      }

      // processingDate: should be a valid recent date (within last 24 hours)
      const processingDateText = await page.locator("#processingDate").innerText();
      expect(processingDateText, "processingDate should not be empty").toBeTruthy();
      expect(processingDateText, "processingDate should not be Invalid Date").not.toContain("Invalid Date");

      // Parse the displayed date and verify it's recent (within last 24 hours)
      // The date is displayed in en-GB format: "10 January 2026 at 15:52", in the browser's time
      // zone, so the browser parses it back; the runner's zone can differ (a UTC runner, a London
      // recording, a continental laptop) and parsing it here misread the hour.
      const processingDateClean = processingDateText.replace(" at ", " ");
      const parsedDate = new Date(await page.evaluate((text) => new Date(text).getTime(), processingDateClean));
      const now = new Date();
      const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      expect(parsedDate.getTime(), "processingDate should be a valid parseable date").not.toBeNaN();
      expect(parsedDate.getTime(), "processingDate should be within last 24 hours").toBeGreaterThan(twentyFourHoursAgo.getTime());
      expect(parsedDate.getTime(), "processingDate should not be in the future").toBeLessThanOrEqual(now.getTime() + 60000);
      console.log(`processingDate validated: ${processingDateText} (parsed as ${parsedDate.toISOString()})`);

      // Verify the form is hidden after successful submission
      await expect(page.locator("#vatForm")).toBeHidden();
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-verify-vat.png`, readerView: true });

      // Scroll, capture a pagedown
      await page.keyboard.press("PageDown");
      await page.waitForTimeout(200);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-verify-vat-pagedown.png`, readerView: true });

      console.log("VAT submission flow completed successfully with validated receipt fields");
    });
  }
}

/* VAT Obligations Journey Steps */

export async function initVatObligations(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "VAT Obligations (HMRC)";
  await test.step(`The user navigates to ${activityButtonText} and sees the obligations form`, async () => {
    // Use 60s timeout for post-HMRC-auth-return scenarios where Lambda cold starts can delay page load
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-obligations.png`, readerView: true });
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting VAT Obligations", { screenshotPath, timeout: 60000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-obligations.png`, readerView: true });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-obligations.png`, readerView: true });
    await expect(page.locator("#vatObligationsForm")).toBeVisible();
  });
}

export async function fillInVatObligations(page, obligationsQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the VAT obligations form with VAT registration number and date range", async () => {
    const { hmrcVatNumber, hmrcVatPeriodFromDate, hmrcVatPeriodToDate, status, testScenario, runFraudPreventionHeaderValidation } =
      obligationsQuery || {};
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-obligations-fill-in.png`, readerView: true });

    // Compute a wide date range with likely hits if not provided
    const from = hmrcVatPeriodFromDate || "2018-01-01";
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    const to = hmrcVatPeriodToDate || `${yyyy}-${mm}-${dd}`;

    // Check if we're in synthetic mode and can use test data link
    const testDataLink = page.locator("#testDataLink.visible");
    const isTestDataLinkVisible = await testDataLink.isVisible().catch(() => false);

    if (isSyntheticMode() && isTestDataLinkVisible) {
      // Use the "add test data" link in synthetic mode
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-obligations-click-test-data.png`, readerView: true });
      await loggedClick(page, "#testDataLink a", "Clicking add test data link", { screenshotPath });
      await page.waitForTimeout(200);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-obligations-test-data-added.png`, readerView: true });

      // Verify fields are populated
      await expect(page.locator("#vrn")).not.toHaveValue("");
      await expect(page.locator("#fromDate")).not.toHaveValue("");
      await expect(page.locator("#toDate")).not.toHaveValue("");
    }

    // Fill out the form manually
    await page.waitForTimeout(100);
    await loggedFill(page, "#vrn", hmrcVatNumber, "Entering VAT registration number", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-obligations-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);
    // Fill optional filters (map to actual form field IDs)
    await loggedFill(page, "#fromDate", from, "Entering from date", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-obligations-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);
    await loggedFill(page, "#toDate", to, "Entering to date", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-obligations-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);

    await loggedFocus(page, "#status", "the obligations status filter", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-obligations-pre-status-fill-in.png`, readerView: true });
    if (status) {
      console.log(`Filling in status filter ${status}`);
      // Accept both label ("Open"/"Fulfilled") and value ("O"/"F")
      const statusValue = String(status) === "Open" ? "O" : String(status) === "Fulfilled" ? "F" : String(status);
      // Scroll, capture a pagedown
      await page.keyboard.press("PageDown");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-08-obligations-fill-in.png`, readerView: true });
      await loggedSelectOption(page, "#status", statusValue, "obligations status", { screenshotPath });
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-09-obligations-filled-in.png`, readerView: true });
    }
    // The PageUp and PageDown presses below scroll for the screenshots. On a focused select, Chromium
    // on Linux moves the selection instead, so the status filter loses focus first.
    await page.locator("#status").blur();
    if (testScenario || runFraudPreventionHeaderValidation) {
      // Wait for developer-mode.js to detect synthetic bundle and set sessionStorage
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      // Enable developer mode via sessionStorage and trigger UI update
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      console.log("Enabled developer mode for test scenario");

      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      console.log("Developer section visible (controlled by global developer mode)");
      // Scroll, capture a pagedown
      await page.keyboard.press("PageDown");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-10-obligations-fill-in.png`, readerView: true });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", {
          screenshotPath,
        });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
        console.log("Checked runFraudPreventionHeaderValidation checkbox");
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-11-obligations-filled-in.png`, readerView: true });
    }

    await page.waitForTimeout(300);
    // Scroll, capture a pagedown
    await page.keyboard.press("PageUp");
    await page.waitForTimeout(200);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-12-obligations-fill-in.png`, readerView: true });
    // Scroll, capture a pagedown
    await page.keyboard.press("PageDown");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-13-obligations-fill-in-pagedown.png`, readerView: true });
    await expect(page.locator("#retrieveBtn")).toBeVisible();
  });
}

export async function submitVatObligationsForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the VAT obligations form", async () => {
    // Take a focus change screenshot between last cell entry and submit
    await loggedFocus(page, "#retrieveBtn", "Retrieve button", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-obligations-submit.png`, readerView: true });
    // Clicking retrieve may trigger HMRC OAuth redirect (if no valid token with sufficient scope).
    // Use waitForURL to handle both outcomes: same-page results or cross-origin OAuth redirect.
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#retrieveBtn", "Submitting VAT obligations form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-obligations-submit.png`, readerView: true });
  });
}

export async function verifyVatObligationsResults(page, obligationsQuery, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees VAT obligations results displayed", async () => {
    // Back-compat: support verifyVatObligationsResults(page, screenshotPath)
    if (arguments.length === 2 && typeof obligationsQuery === "string") {
      screenshotPath = obligationsQuery;
      obligationsQuery = {};
    }
    const { status, testScenario } = obligationsQuery || {};
    const hasScenario = !!testScenario;

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-obligations-results.png`, readerView: true });
    if (hasScenario) {
      switch (testScenario) {
        case "INSOLVENT_TRADER":
        case "NOT_FOUND":
          await waitForScenarioError(page);
          const obligationsResults = page.locator("#obligationsResults");
          await expect(obligationsResults).toBeHidden();
          break;
        case "SUBMIT_API_HTTP_500":
        case "SUBMIT_HMRC_API_HTTP_500":
          // These force a failure before (or in place of) the outbound HMRC call, so
          // there's nothing on screen to assert (see the TODO in
          // getVatObligations.behaviour.test.js about capturing exception failures in
          // DynamoDB). Still wait for the in-flight request to settle so the next step
          // doesn't navigate away mid-request.
          await page.locator("#loadingSpinner").waitFor({ state: "hidden", timeout: 30_000 });
          break;
        default:
          // Every other scenario (including the SLOW_10S delay) succeeds and shows
          // results. Without this case the switch fell through with no matching branch
          // and returned immediately, so the test moved on - and navigated away - before
          // the request had actually completed, racing the client fetch and losing the
          // odd DynamoDB record under load. Wait for the real response first.
          await waitForSuccessOrError(page, {
            successSelector: "#obligationsResults",
            description: `VAT obligations results (${testScenario})`,
            timeout: 450_000,
            screenshotPath,
          });
          await expect(page.locator("#obligationsResults")).toBeVisible();
          break;
      }
      return;
    }
    await waitForSuccessOrError(page, {
      successSelector: "#obligationsResults",
      description: "VAT obligations results",
      timeout: 450_000,
      screenshotPath,
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-obligations-results.png`, readerView: true });
    const resultsContainer = page.locator("#obligationsResults");
    await expect(resultsContainer).toBeVisible();

    // Verify the table is displayed
    const obligationsTable = page.locator("#obligationsTable");
    await expect(obligationsTable).toBeVisible();

    // Parse table rows into structured data for assertions
    const rowLocator = page.locator("#obligationsTable table tbody tr");
    const rowCount = await rowLocator.count();
    // Relaxed assertion: HMRC may not always return obligations, even after a submission.
    // We validate the shape of any obligations that ARE returned, but don't require any.
    if (rowCount === 0) {
      console.log(
        "[verifyVatObligationsResults] No obligations returned - this is acceptable (HMRC may not return obligations immediately)",
      );
      return;
    }
    console.log(`[verifyVatObligationsResults] Found ${rowCount} obligation(s) - validating shape`);

    const rows = [];
    for (let i = 0; i < rowCount; i++) {
      const r = rowLocator.nth(i);
      // New table structure: VAT Period | Due Date | Status | Received | Actions
      const vatPeriod = (await r.locator("td").nth(0).innerText()).trim();
      const due = (await r.locator("td").nth(1).innerText()).trim();
      const statusText = (await r.locator("td").nth(2).innerText()).trim();
      const statusCode = statusText.includes("Open") ? "O" : statusText.includes("Fulfilled") ? "F" : statusText;
      const received = (await r.locator("td").nth(3).innerText()).trim();
      const actionText = (await r.locator("td").nth(4).innerText()).trim();
      rows.push({ vatPeriod, due, statusText, statusCode, received, actionText });
    }

    // Validate date formats
    const isValidDateString = (dateStr) => {
      if (!dateStr || dateStr === "-" || dateStr === "—") return true; // Allow empty or placeholder
      // Try parsing various formats
      const parsed = new Date(dateStr);
      if (!isNaN(parsed.getTime())) return true;
      // Try DD/MM/YYYY format
      const ddmmyyyy = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (ddmmyyyy) {
        const [, day, month, year] = ddmmyyyy;
        const d = new Date(year, month - 1, day);
        return !isNaN(d.getTime());
      }
      return false;
    };

    // Validate VAT period date range format (e.g., "1 Jan 2024 to 31 Mar 2024")
    const isValidDateRange = (rangeStr) => {
      if (!rangeStr) return false;
      // Expected format: "D Mon YYYY to D Mon YYYY"
      const match = rangeStr.match(/^(\d{1,2}\s+\w+\s+\d{4})\s+to\s+(\d{1,2}\s+\w+\s+\d{4})$/);
      if (!match) return false;
      const [, startStr, endStr] = match;
      const startDate = new Date(startStr);
      const endDate = new Date(endStr);
      return !isNaN(startDate.getTime()) && !isNaN(endDate.getTime());
    };

    // Validate VAT period column shows date ranges (HMRC Q9 compliance - no period keys visible)
    for (const r of rows) {
      expect(r.vatPeriod, `VAT Period should contain date range for row: ${r.vatPeriod}`).toBeTruthy();
      expect(isValidDateRange(r.vatPeriod), `VAT Period should be valid date range format: ${r.vatPeriod}`).toBe(true);
      console.log(`VAT Period validated: ${r.vatPeriod}`);
    }

    for (const r of rows) {
      expect(isValidDateString(r.due), `due date should be valid for period ${r.vatPeriod}: ${r.due}`).toBe(true);
      // received date only required for Fulfilled obligations
      if (r.statusCode === "F") {
        expect(isValidDateString(r.received), `received date should be valid for fulfilled period ${r.vatPeriod}: ${r.received}`).toBe(
          true,
        );
      }
      console.log(`Dates validated for ${r.vatPeriod}: due=${r.due}, received=${r.received}`);
    }

    // - Status should be Open or Fulfilled
    for (const r of rows) {
      expect(["O", "F"], `status should be Open (O) or Fulfilled (F) for ${r.vatPeriod}`).toContain(r.statusCode);
    }

    // - If a status filter was provided, all rows should match it
    if (status) {
      const statusValue = String(status) === "Open" ? "O" : String(status) === "Fulfilled" ? "F" : String(status);
      for (const r of rows) {
        expect(r.statusCode, `Expected all rows to have status ${statusValue} but found ${r.statusCode} for ${r.vatPeriod}`).toBe(
          statusValue,
        );
      }
    }

    // - Action button should reflect status (now at column index 4)
    for (const r of rows) {
      if (r.statusCode === "F") {
        await expect(rowLocator.nth(rows.indexOf(r)).locator("td").nth(4).getByRole("button").first()).toHaveText(/View return/);
        expect(r.actionText).toContain("View return");
      } else if (r.statusCode === "O") {
        await expect(rowLocator.nth(rows.indexOf(r)).locator("td").nth(4).getByRole("button").first()).toHaveText(/Submit return/);
        expect(r.actionText).toContain("Submit return");
      }
    }

    // Scenario-specific expectations based on Gov-Test-Scenario
    const fulfilledCount = rows.filter((r) => r.statusCode === "F").length;
    const openCount = rows.filter((r) => r.statusCode === "O").length;

    if (!hasScenario) {
      console.log(`No test scenario ${fulfilledCount} fulfilled obligations and ${openCount} open obligations`);
      // Only check default scenario shape when no explicit status filter was applied
      if (!status) {
        expect(fulfilledCount + openCount).toBeGreaterThanOrEqual(1);
      }
    } else {
      console.log(`Scenario ${testScenario} expected ${fulfilledCount} fulfilled obligations and ${openCount} open obligations`);
      switch (testScenario) {
        case "QUARTERLY_NONE_MET":
          expect(fulfilledCount).toBe(0);
          break;
        case "QUARTERLY_ONE_MET":
          expect(fulfilledCount).toBe(1);
          break;
        case "QUARTERLY_TWO_MET":
          expect(fulfilledCount).toBe(2);
          break;
        case "QUARTERLY_THREE_MET":
          expect(fulfilledCount).toBe(3);
          break;
        case "QUARTERLY_FOUR_MET":
          expect(fulfilledCount).toBe(4);
          break;
        case "MONTHLY_NONE_MET":
          expect(fulfilledCount).toBe(0);
          break;
        case "MONTHLY_ONE_MET":
          expect(fulfilledCount).toBe(1);
          break;
        case "MONTHLY_TWO_MET":
          expect(fulfilledCount).toBe(2);
          break;
        case "MONTHLY_THREE_MET":
          expect(fulfilledCount).toBe(3);
          break;
        case "MONTHLY_OBS_01_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(0);
          break;
        case "MONTHLY_OBS_02_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(1);
          break;
        case "MONTHLY_OBS_03_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(2);
          break;
        case "MONTHLY_OBS_04_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(3);
          break;
        case "MONTHLY_OBS_05_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(4);
          break;
        case "MONTHLY_OBS_06_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(5);
          break;
        case "MONTHLY_OBS_07_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(6);
          break;
        case "MONTHLY_OBS_08_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(7);
          break;
        case "MONTHLY_OBS_09_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(8);
          break;
        case "MONTHLY_OBS_10_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(9);
          break;
        case "MONTHLY_OBS_11_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(10);
          break;
        case "MONTHLY_OBS_12_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(12);
          break;
        case "MONTHLY_OBS_12_FULFILLED":
          expect(fulfilledCount).toBe(12);
          break;
        case "QUARTERLY_OBS_01_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(0);
          break;
        case "QUARTERLY_OBS_02_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(1);
          break;
        case "QUARTERLY_OBS_03_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(2);
          break;
        case "QUARTERLY_OBS_04_OPEN":
          expect(openCount).toBe(1);
          expect(fulfilledCount).toBe(3);
          break;
        case "QUARTERLY_OBS_04_FULFILLED":
          expect(openCount).toBe(0);
          expect(fulfilledCount).toBe(4);
          break;
        case "MULTIPLE_OPEN_MONTHLY":
          expect(openCount).toBe(2);
          break;
        case "MULTIPLE_OPEN_QUARTERLY":
          expect(openCount).toBe(2);
          break;
        case "OBS_SPANS_MULTIPLE_YEARS":
          expect(openCount).toBeGreaterThanOrEqual(1);
          break;
        case "INSOLVENT_TRADER":
          break;
        case "NOT_FOUND":
          expect(openCount).toBe(0);
          expect(fulfilledCount).toBe(0);
          break;
        default:
          // Unknown scenario: rely on generic checks only
          break;
      }
    }

    console.log("VAT obligations retrieval completed successfully");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-obligations-success.png`, readerView: true });

    // Scroll, capture a pagedown
    await page.keyboard.press("PageDown");
    await page.waitForTimeout(200);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-obligations-results-pagedown.png`, readerView: true });
  });
}

/* VAT Liabilities Journey Steps */

export async function initVatLiabilities(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "VAT Liabilities (HMRC)";
  await test.step(`The user navigates to ${activityButtonText} and sees the liabilities form`, async () => {
    // Use 60s timeout for post-HMRC-auth-return scenarios where Lambda cold starts can delay page load
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-liabilities.png`, readerView: true });
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting VAT Liabilities", { screenshotPath, timeout: 60000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-liabilities.png`, readerView: true });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-liabilities.png`, readerView: true });
    await expect(page.locator("#vatLiabilitiesForm")).toBeVisible();
  });
}

export async function fillInVatLiabilities(page, liabilitiesQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the VAT liabilities form with VAT registration number and date range", async () => {
    const { hmrcVatNumber, hmrcVatPeriodFromDate, hmrcVatPeriodToDate, testScenario, runFraudPreventionHeaderValidation } =
      liabilitiesQuery || {};
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-liabilities-fill-in.png`, readerView: true });

    // Compute a wide date range with likely hits if not provided
    const from = hmrcVatPeriodFromDate || "2018-01-01";
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    const to = hmrcVatPeriodToDate || `${yyyy}-${mm}-${dd}`;

    // Check if we're in synthetic mode and can use test data link
    const testDataLink = page.locator("#testDataLink.visible");
    const isTestDataLinkVisible = await testDataLink.isVisible().catch(() => false);

    if (isSyntheticMode() && isTestDataLinkVisible) {
      // Use the "add test data" link in synthetic mode
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-liabilities-click-test-data.png`, readerView: true });
      await loggedClick(page, "#testDataLink a", "Clicking add test data link", { screenshotPath });
      await page.waitForTimeout(200);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-liabilities-test-data-added.png`, readerView: true });

      // Verify fields are populated
      await expect(page.locator("#vrn")).not.toHaveValue("");
      await expect(page.locator("#fromDate")).not.toHaveValue("");
      await expect(page.locator("#toDate")).not.toHaveValue("");
    }

    // Fill out the form manually
    await page.waitForTimeout(100);
    await loggedFill(page, "#vrn", hmrcVatNumber, "Entering VAT registration number", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-liabilities-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);
    await loggedFill(page, "#fromDate", from, "Entering from date", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-liabilities-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);
    await loggedFill(page, "#toDate", to, "Entering to date", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-liabilities-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation) {
      // Wait for developer-mode.js to detect synthetic bundle and set sessionStorage
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      // Enable developer mode via sessionStorage and trigger UI update
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      console.log("Enabled developer mode for test scenario");

      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      console.log("Developer section visible (controlled by global developer mode)");
      // Scroll, capture a pagedown
      await page.keyboard.press("PageDown");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-liabilities-fill-in.png`, readerView: true });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", {
          screenshotPath,
        });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
        console.log("Checked runFraudPreventionHeaderValidation checkbox");
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-08-liabilities-filled-in.png`, readerView: true });
    }

    await page.waitForTimeout(300);
    // Scroll, capture a pagedown
    await page.keyboard.press("PageUp");
    await page.waitForTimeout(200);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-09-liabilities-fill-in.png`, readerView: true });
    // Scroll, capture a pagedown
    await page.keyboard.press("PageDown");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-10-liabilities-fill-in-pagedown.png`, readerView: true });
    await expect(page.locator("#retrieveBtn")).toBeVisible();
  });
}

export async function submitVatLiabilitiesForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the VAT liabilities form", async () => {
    // Take a focus change screenshot between last cell entry and submit
    await loggedFocus(page, "#retrieveBtn", "Retrieve button", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-liabilities-submit.png`, readerView: true });
    // Clicking retrieve may trigger HMRC OAuth redirect (if no valid token with sufficient scope).
    // Use waitForURL to handle both outcomes: same-page results or cross-origin OAuth redirect.
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#retrieveBtn", "Submitting VAT liabilities form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-liabilities-submit.png`, readerView: true });
  });
}

export async function verifyVatLiabilitiesResults(page, liabilitiesQuery, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees VAT liabilities results displayed", async () => {
    // Back-compat: support verifyVatLiabilitiesResults(page, screenshotPath)
    if (arguments.length === 2 && typeof liabilitiesQuery === "string") {
      screenshotPath = liabilitiesQuery;
      liabilitiesQuery = {};
    }
    const { testScenario } = liabilitiesQuery || {};
    const hasScenario = !!testScenario;

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-liabilities-results.png`, readerView: true });
    if (hasScenario) {
      switch (testScenario) {
        case "INSOLVENT_TRADER":
          await waitForScenarioError(page);
          await expect(page.locator("#liabilitiesResults")).toBeHidden();
          break;
        case "SUBMIT_API_HTTP_500":
        case "SUBMIT_HMRC_API_HTTP_500":
          // These force a failure before (or in place of) the outbound HMRC call, so
          // there's nothing on screen to assert. Still wait for the in-flight request to
          // settle so the next step doesn't navigate away mid-request.
          await page.locator("#loadingSpinner").waitFor({ state: "hidden", timeout: 30_000 });
          break;
        default:
          // Every other scenario (including the SLOW_10S delay) succeeds and shows
          // results. Without this case the switch fell through with no matching branch
          // and returned immediately, so the test moved on - and navigated away - before
          // the request had actually completed, racing the client fetch and risking a
          // lost DynamoDB record under load. Wait for the real response first.
          await waitForSuccessOrError(page, {
            successSelector: "#liabilitiesResults",
            description: `VAT liabilities results (${testScenario})`,
            timeout: 450_000,
            screenshotPath,
          });
          await expect(page.locator("#liabilitiesResults")).toBeVisible();
          break;
      }
      return;
    }
    await waitForSuccessOrError(page, {
      successSelector: "#liabilitiesResults",
      description: "VAT liabilities results",
      timeout: 450_000,
      screenshotPath,
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-liabilities-results.png`, readerView: true });
    const resultsContainer = page.locator("#liabilitiesResults");
    await expect(resultsContainer).toBeVisible();

    // Verify the table (or empty-state message) is displayed
    const liabilitiesTable = page.locator("#liabilitiesTable");
    await expect(liabilitiesTable).toBeVisible();

    // Parse table rows into structured data for assertions. HMRC returns no data for the
    // default scenario, so an empty result set is an acceptable outcome, not a failure.
    const rowLocator = page.locator("#liabilitiesTable table tbody tr");
    const rowCount = await rowLocator.count();
    if (rowCount === 0) {
      console.log("[verifyVatLiabilitiesResults] No liabilities returned - acceptable for the default scenario");
      await expect(page.locator("#liabilitiesTable .no-data")).toBeVisible();
    } else {
      console.log(`[verifyVatLiabilitiesResults] Found ${rowCount} liability row(s) - validating shape`);
      for (let i = 0; i < rowCount; i++) {
        const r = rowLocator.nth(i);
        // Table structure: Period | Type | Original Amount | Outstanding Amount | Due Date
        const period = (await r.locator("td").nth(0).innerText()).trim();
        const type = (await r.locator("td").nth(1).innerText()).trim();
        expect(period, `Period should be populated for row ${i}`).toBeTruthy();
        expect(type, `Type should be populated for row ${i}`).toBeTruthy();
      }
    }

    console.log("VAT liabilities retrieval completed successfully");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-liabilities-success.png`, readerView: true });

    // Scroll, capture a pagedown
    await page.keyboard.press("PageDown");
    await page.waitForTimeout(200);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-liabilities-results-pagedown.png`, readerView: true });
  });
}

/* VAT Payments Journey Steps */

export async function initVatPayments(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "VAT Payments (HMRC)";
  await test.step(`The user navigates to ${activityButtonText} and sees the payments form`, async () => {
    // Use 60s timeout for post-HMRC-auth-return scenarios where Lambda cold starts can delay page load
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-payments.png`, readerView: true });
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting VAT Payments", { screenshotPath, timeout: 60000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-payments.png`, readerView: true });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-payments.png`, readerView: true });
    await expect(page.locator("#vatPaymentsForm")).toBeVisible();
  });
}

export async function fillInVatPayments(page, paymentsQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the VAT payments form with VAT registration number and date range", async () => {
    const { hmrcVatNumber, hmrcVatPeriodFromDate, hmrcVatPeriodToDate, testScenario, runFraudPreventionHeaderValidation } =
      paymentsQuery || {};
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-payments-fill-in.png`, readerView: true });

    // Compute a wide date range with likely hits if not provided
    const from = hmrcVatPeriodFromDate || "2018-01-01";
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    const to = hmrcVatPeriodToDate || `${yyyy}-${mm}-${dd}`;

    // Check if we're in synthetic mode and can use test data link
    const testDataLink = page.locator("#testDataLink.visible");
    const isTestDataLinkVisible = await testDataLink.isVisible().catch(() => false);

    if (isSyntheticMode() && isTestDataLinkVisible) {
      // Use the "add test data" link in synthetic mode
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-payments-click-test-data.png`, readerView: true });
      await loggedClick(page, "#testDataLink a", "Clicking add test data link", { screenshotPath });
      await page.waitForTimeout(200);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-payments-test-data-added.png`, readerView: true });

      // Verify fields are populated
      await expect(page.locator("#vrn")).not.toHaveValue("");
      await expect(page.locator("#fromDate")).not.toHaveValue("");
      await expect(page.locator("#toDate")).not.toHaveValue("");
    }

    // Fill out the form manually
    await page.waitForTimeout(100);
    await loggedFill(page, "#vrn", hmrcVatNumber, "Entering VAT registration number", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-payments-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);
    await loggedFill(page, "#fromDate", from, "Entering from date", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-payments-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);
    await loggedFill(page, "#toDate", to, "Entering to date", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-payments-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation) {
      // Wait for developer-mode.js to detect synthetic bundle and set sessionStorage
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      // Enable developer mode via sessionStorage and trigger UI update
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      console.log("Enabled developer mode for test scenario");

      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      console.log("Developer section visible (controlled by global developer mode)");
      // Scroll, capture a pagedown
      await page.keyboard.press("PageDown");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-payments-fill-in.png`, readerView: true });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", {
          screenshotPath,
        });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
        console.log("Checked runFraudPreventionHeaderValidation checkbox");
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-08-payments-filled-in.png`, readerView: true });
    }

    await page.waitForTimeout(300);
    // Scroll, capture a pagedown
    await page.keyboard.press("PageUp");
    await page.waitForTimeout(200);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-09-payments-fill-in.png`, readerView: true });
    // Scroll, capture a pagedown
    await page.keyboard.press("PageDown");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-10-payments-fill-in-pagedown.png`, readerView: true });
    await expect(page.locator("#retrieveBtn")).toBeVisible();
  });
}

export async function submitVatPaymentsForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the VAT payments form", async () => {
    // Take a focus change screenshot between last cell entry and submit
    await loggedFocus(page, "#retrieveBtn", "Retrieve button", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-payments-submit.png`, readerView: true });
    // Clicking retrieve may trigger HMRC OAuth redirect (if no valid token with sufficient scope).
    // Use waitForURL to handle both outcomes: same-page results or cross-origin OAuth redirect.
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#retrieveBtn", "Submitting VAT payments form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-payments-submit.png`, readerView: true });
  });
}

export async function verifyVatPaymentsResults(page, paymentsQuery, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees VAT payments results displayed", async () => {
    // Back-compat: support verifyVatPaymentsResults(page, screenshotPath)
    if (arguments.length === 2 && typeof paymentsQuery === "string") {
      screenshotPath = paymentsQuery;
      paymentsQuery = {};
    }
    const { testScenario } = paymentsQuery || {};
    const hasScenario = !!testScenario;

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-payments-results.png`, readerView: true });
    if (hasScenario) {
      switch (testScenario) {
        case "INSOLVENT_TRADER":
          await waitForScenarioError(page);
          await expect(page.locator("#paymentsResults")).toBeHidden();
          break;
        case "SUBMIT_API_HTTP_500":
        case "SUBMIT_HMRC_API_HTTP_500":
          // These force a failure before (or in place of) the outbound HMRC call, so
          // there's nothing on screen to assert. Still wait for the in-flight request to
          // settle so the next step doesn't navigate away mid-request.
          await page.locator("#loadingSpinner").waitFor({ state: "hidden", timeout: 30_000 });
          break;
        default:
          // Every other scenario (including the SLOW_10S delay) succeeds and shows
          // results. Without this case the switch fell through with no matching branch
          // and returned immediately, so the test moved on - and navigated away - before
          // the request had actually completed, racing the client fetch and risking a
          // lost DynamoDB record under load. Wait for the real response first.
          await waitForSuccessOrError(page, {
            successSelector: "#paymentsResults",
            description: `VAT payments results (${testScenario})`,
            timeout: 450_000,
            screenshotPath,
          });
          await expect(page.locator("#paymentsResults")).toBeVisible();
          break;
      }
      return;
    }
    await waitForSuccessOrError(page, {
      successSelector: "#paymentsResults",
      description: "VAT payments results",
      timeout: 450_000,
      screenshotPath,
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-payments-results.png`, readerView: true });
    const resultsContainer = page.locator("#paymentsResults");
    await expect(resultsContainer).toBeVisible();

    // Verify the table (or empty-state message) is displayed
    const paymentsTable = page.locator("#paymentsTable");
    await expect(paymentsTable).toBeVisible();

    // Parse table rows into structured data for assertions. HMRC returns no data for the
    // default scenario, so an empty result set is an acceptable outcome, not a failure.
    const rowLocator = page.locator("#paymentsTable table tbody tr");
    const rowCount = await rowLocator.count();
    if (rowCount === 0) {
      console.log("[verifyVatPaymentsResults] No payments returned - acceptable for the default scenario");
      await expect(page.locator("#paymentsTable .no-data")).toBeVisible();
    } else {
      console.log(`[verifyVatPaymentsResults] Found ${rowCount} payment row(s) - validating shape`);
      for (let i = 0; i < rowCount; i++) {
        const r = rowLocator.nth(i);
        // Table structure: Amount | Received
        const amount = (await r.locator("td").nth(0).innerText()).trim();
        const received = (await r.locator("td").nth(1).innerText()).trim();
        expect(amount, `Amount should be populated for row ${i}`).toBeTruthy();
        expect(received, `Received should be populated (a date or "Pending") for row ${i}`).toBeTruthy();
      }
    }

    console.log("VAT payments retrieval completed successfully");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-payments-success.png`, readerView: true });

    // Scroll, capture a pagedown
    await page.keyboard.press("PageDown");
    await page.waitForTimeout(200);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-payments-results-pagedown.png`, readerView: true });
  });
}

/* VAT Penalties Journey Steps */

export async function initVatPenalties(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "VAT Penalties (HMRC)";
  await test.step(`The user navigates to ${activityButtonText} and sees the penalties form`, async () => {
    // Use 60s timeout for post-HMRC-auth-return scenarios where Lambda cold starts can delay page load
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-penalties.png`, readerView: true });
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting VAT Penalties", { screenshotPath, timeout: 60000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-penalties.png`, readerView: true });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-penalties.png`, readerView: true });
    await expect(page.locator("#vatPenaltiesForm")).toBeVisible();
  });
}

export async function fillInVatPenalties(page, penaltiesQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the VAT penalties form with VAT registration number", async () => {
    const { hmrcVatNumber, testScenario, runFraudPreventionHeaderValidation } = penaltiesQuery || {};
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-penalties-fill-in.png`, readerView: true });

    // Check if we're in synthetic mode and can use test data link
    const testDataLink = page.locator("#testDataLink.visible");
    const isTestDataLinkVisible = await testDataLink.isVisible().catch(() => false);

    if (isSyntheticMode() && isTestDataLinkVisible) {
      // Use the "add test data" link in synthetic mode
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-penalties-click-test-data.png`, readerView: true });
      await loggedClick(page, "#testDataLink a", "Clicking add test data link", { screenshotPath });
      await page.waitForTimeout(200);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-penalties-test-data-added.png`, readerView: true });

      // Verify fields are populated
      await expect(page.locator("#vrn")).not.toHaveValue("");
    }

    // Fill out the form manually - no date fields on this endpoint
    await page.waitForTimeout(100);
    await loggedFill(page, "#vrn", hmrcVatNumber, "Entering VAT registration number", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-penalties-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation) {
      // Wait for developer-mode.js to detect synthetic bundle and set sessionStorage
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      // Enable developer mode via sessionStorage and trigger UI update
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      console.log("Enabled developer mode for test scenario");

      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      console.log("Developer section visible (controlled by global developer mode)");
      // Scroll, capture a pagedown
      await page.keyboard.press("PageDown");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-penalties-fill-in.png`, readerView: true });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", {
          screenshotPath,
        });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
        console.log("Checked runFraudPreventionHeaderValidation checkbox");
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-penalties-filled-in.png`, readerView: true });
    }

    await page.waitForTimeout(300);
    // Scroll, capture a pagedown
    await page.keyboard.press("PageUp");
    await page.waitForTimeout(200);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-penalties-fill-in.png`, readerView: true });
    // Scroll, capture a pagedown
    await page.keyboard.press("PageDown");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-08-penalties-fill-in-pagedown.png`, readerView: true });
    await expect(page.locator("#retrieveBtn")).toBeVisible();
  });
}

export async function submitVatPenaltiesForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the VAT penalties form", async () => {
    // Take a focus change screenshot between last cell entry and submit
    await loggedFocus(page, "#retrieveBtn", "Retrieve button", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-penalties-submit.png`, readerView: true });
    // Clicking retrieve may trigger HMRC OAuth redirect (if no valid token with sufficient scope).
    // Use waitForURL to handle both outcomes: same-page results or cross-origin OAuth redirect.
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#retrieveBtn", "Submitting VAT penalties form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-penalties-submit.png`, readerView: true });
  });
}

export async function verifyVatPenaltiesResults(page, penaltiesQuery, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees VAT penalties results displayed", async () => {
    // Back-compat: support verifyVatPenaltiesResults(page, screenshotPath)
    if (arguments.length === 2 && typeof penaltiesQuery === "string") {
      screenshotPath = penaltiesQuery;
      penaltiesQuery = {};
    }
    const { testScenario } = penaltiesQuery || {};
    const hasScenario = !!testScenario;

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-penalties-results.png`, readerView: true });
    if (hasScenario) {
      switch (testScenario) {
        case "SUBMIT_API_HTTP_500":
        case "SUBMIT_HMRC_API_HTTP_500":
          // These force a failure before (or in place of) the outbound HMRC call, so
          // there's nothing on screen to assert. Still wait for the in-flight request to
          // settle so the next step doesn't navigate away mid-request.
          await page.locator("#loadingSpinner").waitFor({ state: "hidden", timeout: 30_000 });
          break;
        default:
          // Every other scenario (including the SLOW_10S delay) succeeds and shows
          // results. Without this case the switch fell through with no matching branch
          // and returned immediately, so the test moved on - and navigated away - before
          // the request had actually completed, racing the client fetch and risking a
          // lost DynamoDB record under load. Wait for the real response first.
          await waitForSuccessOrError(page, {
            successSelector: "#penaltiesResults",
            description: `VAT penalties results (${testScenario})`,
            timeout: 450_000,
            screenshotPath,
          });
          await expect(page.locator("#penaltiesResults")).toBeVisible();
          break;
      }
      return;
    }
    await waitForSuccessOrError(page, {
      successSelector: "#penaltiesResults",
      description: "VAT penalties results",
      timeout: 450_000,
      screenshotPath,
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-penalties-results.png`, readerView: true });
    const resultsContainer = page.locator("#penaltiesResults");
    await expect(resultsContainer).toBeVisible();

    // Either the overall empty-state message, or the summary block plus the two sub-tables,
    // is displayed - never assert both shapes at once.
    const lateSubmissionContainer = page.locator("#lateSubmissionPenaltiesTable");
    await expect(lateSubmissionContainer).toBeVisible();
    const noDataMessage = page.locator("#penaltiesResults .no-data");
    const hasNoData = await noDataMessage.isVisible().catch(() => false);

    if (hasNoData) {
      console.log("[verifyVatPenaltiesResults] No penalties returned - acceptable for the default scenario");
    } else {
      console.log("[verifyVatPenaltiesResults] Penalties returned - validating summary and sub-table shape");
      const summaryTable = page.locator("#penaltiesSummary table");
      await expect(summaryTable).toBeVisible();
    }

    console.log("VAT penalties retrieval completed successfully");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-penalties-success.png`, readerView: true });

    // Scroll, capture a pagedown
    await page.keyboard.press("PageDown");
    await page.waitForTimeout(200);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-penalties-results-pagedown.png`, readerView: true });
  });
}

/* View VAT Return Journey Steps */

const sideBySideDatesReaderView = { ignoreSelectors: [".period-date-inputs"] };

export async function initViewVatReturn(page, screenshotPath = defaultScreenshotPath, hmrcAccount = null) {
  const activityButtonText = "View VAT Return (HMRC)";
  await test.step(`The user navigates to ${activityButtonText} and sees the return form`, async () => {
    // Use 60s timeout for post-HMRC-auth-return scenarios where Lambda cold starts can delay page load
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-view-vat-init.png`, readerView: sideBySideDatesReaderView });
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting View VAT Return", { screenshotPath, timeout: 60000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-view-vat-init.png`, readerView: sideBySideDatesReaderView });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-view-vat-init.png`, readerView: sideBySideDatesReaderView });
    await expect(page.locator("#vatReturnForm")).toBeVisible();
  });
}

export async function fillInViewVatReturn(
  page,
  hmrcTestVatNumber,
  periodDates = { periodStart: DEFAULT_SUBMIT_PERIOD_START, periodEnd: DEFAULT_SUBMIT_PERIOD_END },
  testScenario = null,
  runFraudPreventionHeaderValidation = false,
  screenshotPath = defaultScreenshotPath,
) {
  await test.step("The user fills in the view VAT return form with VAT registration number and period dates", async () => {
    // Check if we're in synthetic mode and can use test data link
    const testDataLink = page.locator("#testDataLink.visible");
    const isTestDataLinkVisible = await testDataLink.isVisible().catch(() => false);

    if (isSyntheticMode() && isTestDataLinkVisible) {
      // Use the "add test data" link in synthetic mode
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-01-view-vat-click-test-data.png`,
        readerView: sideBySideDatesReaderView,
      });
      await loggedClick(page, "#testDataLink a", "Clicking add test data link", { screenshotPath });
      await page.waitForTimeout(200);
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-02-view-vat-test-data-added.png`,
        readerView: sideBySideDatesReaderView,
      });

      // Verify fields are populated - check that period dates are set
      await expect(page.locator("#vrn")).not.toHaveValue("");
      await expect(page.locator("#periodStart")).not.toHaveValue("");
      await expect(page.locator("#periodEnd")).not.toHaveValue("");
    }

    const { periodStart, periodEnd } = periodDates;

    // Fill out the form manually
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-view-vat-fill-in.png`, readerView: sideBySideDatesReaderView });
    await page.waitForTimeout(100);
    await loggedFill(page, "#vrn", hmrcTestVatNumber, "Entering VAT registration number", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-view-vat-fill-in.png`, readerView: sideBySideDatesReaderView });
    await page.waitForTimeout(100);

    // Set date inputs using evaluate for reliability with type="date" inputs
    await page.evaluate(
      ({ startDate, endDate }) => {
        const startInput = document.getElementById("periodStart");
        const endInput = document.getElementById("periodEnd");
        if (startInput) startInput.value = startDate;
        if (endInput) endInput.value = endDate;
        // Trigger change events so any listeners fire
        startInput?.dispatchEvent(new Event("change", { bubbles: true }));
        endInput?.dispatchEvent(new Event("change", { bubbles: true }));
      },
      { startDate: periodStart, endDate: periodEnd },
    );
    console.log(`Set period dates: ${periodStart} to ${periodEnd}`);
    await page.waitForTimeout(100);

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-view-vat-fill-in.png`, readerView: sideBySideDatesReaderView });

    if (testScenario || runFraudPreventionHeaderValidation) {
      // Wait for developer-mode.js to detect synthetic bundle and set sessionStorage
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      // Enable developer mode via sessionStorage and trigger UI update
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      console.log("Enabled developer mode for test scenario");

      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      console.log("Developer section visible (controlled by global developer mode)");
      // Scroll, capture a pagedown
      await page.keyboard.press("PageDown");
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-06-view-vat-fill-in.png`,
        readerView: sideBySideDatesReaderView,
      });
      // Prefer selecting by value; if the caller provided a label, fall back to selecting by label
      if (testScenario) {
        try {
          await page.selectOption("#testScenario", String(testScenario));
        } catch (error) {
          console.log(`Failed to select test scenario ${testScenario} error: ${JSON.stringify(error)}`);
          await page.selectOption("#testScenario", { label: String(testScenario) });
        }
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
        console.log("Checked runFraudPreventionHeaderValidation checkbox");
      }
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-07-view-vat-filled-in.png`,
        readerView: sideBySideDatesReaderView,
      });
    }
    await page.waitForTimeout(500);
    await takeScreenshot(page, {
      path: `${screenshotPath}/${timestamp()}-08-view-vat-fill-in-filled.png`,
      readerView: sideBySideDatesReaderView,
    });
    await expect(page.locator("#retrieveBtn")).toBeVisible();
  });
}

export async function submitViewVatReturnForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the view VAT return form", async () => {
    // Focus change before submit
    await loggedFocus(page, "#retrieveBtn", "Retrieve button", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-view-vat-submit.png`, readerView: sideBySideDatesReaderView });

    // Wait for any blur-triggered network requests to settle
    await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {
      console.log("Network idle timeout after focus - continuing");
    });

    await loggedClick(page, "#retrieveBtn", "Submitting view VAT return form", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-view-vat-submit.png`, readerView: sideBySideDatesReaderView });
    await page.waitForTimeout(1000);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-view-vat-submit.png`, readerView: sideBySideDatesReaderView });
  });
}

export async function verifyViewVatReturnResults(page, testScenario = null, screenshotPath = defaultScreenshotPath) {
  if (testScenario && testScenario !== "SUBMIT_HMRC_API_HTTP_SLOW_10S") {
    await test.step("The user sees a retrieval error message for the HMRC sandbox scenario", async () => {
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-01-results-waiting.png`,
        readerView: sideBySideDatesReaderView,
      });
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(500);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-results-error.png`, readerView: sideBySideDatesReaderView });
      // The request goes out only after the fraud prevention headers are gathered, and the public IP
      // lookup there can take several seconds, so the error is waited for rather than read at once.
      const statusContainer = page.locator("#statusMessagesContainer");
      await expect(statusContainer).toBeVisible();
      await expect
        .poll(async () => (await statusContainer.innerText()).toLowerCase(), { timeout: 60_000, intervals: [500] })
        .toMatch(/failed|error|not found|could not/i);
      console.log("View VAT return expected error for the HMRC sandbox scenario successfully");
    });
  } else {
    await test.step("The user sees VAT return details displayed", async () => {
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-01-view-vat-return-results-waiting.png`,
        readerView: sideBySideDatesReaderView,
      });
      try {
        await waitForSuccessOrError(page, {
          successSelector: "#returnResults",
          description: "VAT return results",
          timeout: 450_000,
          screenshotPath,
        });
      } catch (error) {
        // The GET return handler resolves periodKey from obligations when none is supplied
        // directly (see hmrcVatReturnGet.js). In synthetic mode HMRC's sandbox sometimes has
        // no canned return for the period it resolves, even though the obligations lookup
        // itself succeeded (the handler already tries every other fulfilled obligation first -
        // see its allowSyntheticObligations fallback). That known HMRC sandbox data gap is a
        // valid outcome here, not a test failure - assert the not-found message is displayed,
        // log the period that was tried, and skip the results-table assertions below.
        if (isSyntheticMode() && /not found/i.test(error.message)) {
          const periodStart = await page
            .locator("#periodStart")
            .inputValue()
            .catch(() => null);
          const periodEnd = await page
            .locator("#periodEnd")
            .inputValue()
            .catch(() => null);
          console.log(
            `[verifyViewVatReturnResults] HMRC sandbox has no canned return for the period it resolved ` +
              `(${periodStart} to ${periodEnd}) - obligations lookup succeeded, the return retrieval itself ` +
              `came back not found. Treating this as a valid outcome rather than a test failure.`,
          );
          const statusContainer = page.locator("#statusMessagesContainer");
          await expect(statusContainer).toBeVisible();
          await expect(statusContainer).toContainText(/not found/i);
          return;
        }
        throw error;
      }
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-02-view-vat-return-results.png`,
        readerView: sideBySideDatesReaderView,
      });
      const resultsContainer = page.locator("#returnResults");
      await expect(resultsContainer).toBeVisible();

      // Verify the details are displayed
      const returnDetails = page.locator("#returnDetails");
      await expect(returnDetails).toBeVisible();

      // Validate VAT return fields per HMRC API spec
      const detailsHtml = await returnDetails.innerHTML();

      // Period: shows date range (HMRC Q9 compliance - period key not visible to users)
      // e.g., "1 Jan 2024 to 31 Mar 2024"
      const periodMatch = detailsHtml.match(/Period:.*?<strong>([^<]+)<\/strong>/);
      if (periodMatch) {
        const periodDisplay = periodMatch[1].trim();
        // Should be a date range like "1 Jan 2024 to 31 Mar 2024"
        expect(periodDisplay, "Period should be a date range").toMatch(/\d{1,2}\s+\w+\s+\d{4}\s+to\s+\d{1,2}\s+\w+\s+\d{4}/);
        console.log(`Period validated: ${periodDisplay}`);
      }

      // Validate monetary values are properly formatted: the record prints the pound sign once,
      // under the column heading, and each figure with thousands separators (X,XXX.XX)
      for (let box = 1; box <= 9; box += 1) {
        const field = `Box ${box}`;
        const amountText = (await page.locator(`#vatReturnBox${box} td.figure`).first().innerText()).trim();
        const match = amountText.match(/^([0-9,]+(?:\.[0-9]{2})?)$/);
        expect(match, `${field} should show a figure, not a bracket or a dash: ${amountText}`).not.toBeNull();
        const numValue = parseFloat(match[1].replace(/,/g, ""));
        expect(numValue, `${field} should be a valid number`).not.toBeNaN();
        expect(numValue, `${field} should not be negative`).toBeGreaterThanOrEqual(0);
        console.log(`${field} validated: £${numValue}`);
      }

      // Validate Finalised status (Yes/No)
      const finalisedMatch = detailsHtml.match(/Finalised:.*?(Yes|No)/);
      if (finalisedMatch) {
        expect(["Yes", "No"], "Finalised should be Yes or No").toContain(finalisedMatch[1]);
        console.log(`Finalised validated: ${finalisedMatch[1]}`);
      }

      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-03-view-vat-return-results.png`,
        readerView: sideBySideDatesReaderView,
      });
      await page.keyboard.press("PageDown");
      await page.waitForTimeout(200);
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-04-view-vat-return-results.png`,
        readerView: sideBySideDatesReaderView,
      });

      console.log("View VAT return completed successfully with validated fields");
    });
  }
}

/* Obligation Action Button Steps */

/**
 * Click the first "Submit return" button in the obligations results table.
 * Navigates to submitVat.html with pre-populated URL params from the obligation.
 * @returns {{ navigated: boolean, vrn?: string, periodStart?: string, periodEnd?: string }}
 */
export async function clickObligationSubmitReturn(page, screenshotPath = defaultScreenshotPath) {
  return await test.step("The user clicks 'Submit return' on an open obligation", async () => {
    const submitReturnBtn = page.locator('#obligationsTable button:has-text("Submit return")').first();
    const isVisible = await submitReturnBtn.isVisible({ timeout: 3000 }).catch(() => false);

    if (!isVisible) {
      console.log("[clickObligationSubmitReturn] No 'Submit return' button found in obligations table");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-no-submit-return-btn.png`, readerView: true });
      return { navigated: false };
    }

    console.log("[clickObligationSubmitReturn] Found 'Submit return' button, clicking...");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-submit-return-btn-found.png`, readerView: true });

    await Promise.all([page.waitForURL(/submitVat\.html/, { timeout: 15000 }), submitReturnBtn.click()]);

    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-submit-return-navigated.png`, readerView: true });

    // Extract URL params
    const url = new URL(page.url());
    const vrn = url.searchParams.get("vrn");
    const periodStart = url.searchParams.get("periodStart");
    const periodEnd = url.searchParams.get("periodEnd");

    console.log(
      `[clickObligationSubmitReturn] Navigated to submitVat.html: vrn=${vrn}, periodStart=${periodStart}, periodEnd=${periodEnd}`,
    );

    // Verify the form is visible
    await expect(page.locator("#vatSubmissionForm")).toBeVisible({ timeout: 10000 });

    // The period choice lists HMRC's open obligations. HMRC's sandbox can answer this page's
    // obligations call with a different open period from the one the obligations page listed, so the
    // deep-linked period is either the selected option or "Another period" with its dates filled in.
    const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    const expectedPeriod = `${longDate.format(new Date(periodStart))} to ${longDate.format(new Date(periodEnd))}`;
    await expect(page.locator("#obligationChoice")).toBeVisible({ timeout: 10000 });
    const deepLinkedListed = await page
      .locator("#obligationChoice option", { hasText: expectedPeriod })
      .count()
      .then((n) => n > 0);
    if (deepLinkedListed) {
      await expect(page.locator("#obligationChoice option:checked")).toContainText(expectedPeriod);
    } else {
      console.log(
        `[clickObligationSubmitReturn] HMRC did not list ${expectedPeriod} on this page; expecting "Another period" with the dates`,
      );
      await expect(page.locator("#obligationChoice")).toHaveValue("another");
      await expect(page.getByRole("textbox", { name: "Period start" })).toHaveValue(periodStart);
      await expect(page.getByRole("textbox", { name: "Period end" })).toHaveValue(periodEnd);
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-period-choice-shown.png`, readerView: true });

    return { navigated: true, vrn, periodStart, periodEnd };
  });
}

/**
 * Click the first "View return" button in the obligations results table.
 * Navigates to viewVatReturn.html with pre-populated URL params from the obligation.
 * @returns {{ navigated: boolean, vrn?: string, periodStart?: string, periodEnd?: string }}
 */
export async function clickObligationViewReturn(page, screenshotPath = defaultScreenshotPath) {
  return await test.step("The user clicks 'View return' on a fulfilled obligation", async () => {
    const viewReturnBtn = page.locator('#obligationsTable button:has-text("View return")').first();
    const isVisible = await viewReturnBtn.isVisible({ timeout: 3000 }).catch(() => false);

    if (!isVisible) {
      console.log("[clickObligationViewReturn] No 'View return' button found in obligations table");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-no-view-return-btn.png`, readerView: true });
      return { navigated: false };
    }

    console.log("[clickObligationViewReturn] Found 'View return' button, clicking...");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-view-return-btn-found.png`, readerView: true });

    await Promise.all([page.waitForURL(/viewVatReturn\.html/, { timeout: 15000 }), viewReturnBtn.click()]);

    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);

    // The page auto-submits on DOMContentLoaded when URL params and an HMRC token exist.
    // DOMContentLoaded may fire AFTER our networkidle resolved (scripts loaded but not yet executed),
    // so we must wait for the auto-submit API call to complete before checking page state.
    // Strategy: if the loading spinner appears, an auto-submit is in flight — wait for it.
    // Also wait for a second networkidle to catch the auto-submit API call.
    const spinnerVisible = await page.locator("#loadingSpinner").isVisible();
    if (spinnerVisible) {
      console.log("[clickObligationViewReturn] Loading spinner detected — auto-submit in progress, waiting...");
      await page.locator("#loadingSpinner").waitFor({ state: "hidden", timeout: 30000 });
      await page.waitForTimeout(200);
    } else {
      // Spinner not yet visible — DOMContentLoaded may not have fired yet.
      // Give it a moment, then re-check.
      await page.waitForTimeout(500);
      const spinnerVisibleRetry = await page.locator("#loadingSpinner").isVisible();
      if (spinnerVisibleRetry) {
        console.log("[clickObligationViewReturn] Loading spinner appeared after delay — auto-submit in progress, waiting...");
        await page.locator("#loadingSpinner").waitFor({ state: "hidden", timeout: 30000 });
        await page.waitForTimeout(200);
      }
    }

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-view-return-navigated.png`, readerView: true });

    // Extract URL params
    const url = new URL(page.url());
    const vrn = url.searchParams.get("vrn");
    const periodStart = url.searchParams.get("periodStart");
    const periodEnd = url.searchParams.get("periodEnd");

    console.log(
      `[clickObligationViewReturn] Navigated to viewVatReturn.html: vrn=${vrn}, periodStart=${periodStart}, periodEnd=${periodEnd}`,
    );

    // Check if results are already visible (auto-submitted) or form is visible (needs manual submit).
    const formVisible = await page.locator("#searchForm").isVisible();
    const resultsVisible = await page.locator("#returnResults").isVisible();

    if (resultsVisible && !formVisible) {
      console.log("[clickObligationViewReturn] Page auto-submitted (token with sufficient scope existed). Results already visible.");
      return { navigated: true, autoSubmitted: true, vrn, periodStart, periodEnd };
    }

    await expect(page.locator("#vatReturnForm")).toBeVisible({ timeout: 10000 });
    return { navigated: true, autoSubmitted: false, vrn, periodStart, periodEnd };
  });
}

/**
 * Fetch and log HMRC fraud prevention header validation feedback for synthetic tests.
 * The page asks the grant route, which opens the grant on the server and calls HMRC's test API
 * for all requests made to the vat-mtd API. The token stays on the server.
 *
 * @param {import("@playwright/test").Page} page - the signed-in page
 * @param {string} hmrcGrantId - the grant id the page holds
 * @param {string} screenshotPath - Path for screenshots
 * @param {string|null} requestId - Optional request ID for correlation and the audit row
 * @param {string|null} traceparent - Optional traceparent for correlation
 * @param {string|null} correlationId - Optional correlation ID
 */
export async function fetchFraudPreventionHeadersFeedback(
  page,
  hmrcGrantId,
  screenshotPath = defaultScreenshotPath,
  requestId = undefined,
  traceparent = undefined,
  correlationId = undefined,
) {
  let capturedResult = null;

  await test.step("Fetch fraud prevention headers validation feedback from HMRC", async () => {
    console.log("Fetching fraud prevention headers validation feedback...");
    const result = await page.evaluate(
      async ({ grantId, requestId, traceparent, correlationId }) => {
        const headers = {
          "Authorization": `Bearer ${localStorage.getItem("cognitoAccessToken")}`,
          "X-Id-Token": localStorage.getItem("cognitoIdToken") || "",
        };
        if (requestId) headers["x-request-id"] = requestId;
        if (traceparent) headers["traceparent"] = traceparent;
        if (correlationId) headers["x-correlationid"] = correlationId;
        const response = await fetch(`/api/v1/mcp/hmrc-grants/${grantId}?validationFeedback=vat-mtd`, { headers });
        return response.json();
      },
      { grantId: hmrcGrantId, requestId, traceparent, correlationId },
    );

    // Capture the result for return
    capturedResult = result;

    if (result.ok) {
      console.log("Fraud prevention headers validation feedback received:");
      console.log(JSON.stringify(result.feedback, null, 2));

      // Log any errors or warnings
      if (result.feedback.errors && result.feedback.errors.length > 0) {
        console.warn("Validation errors:", result.feedback.errors);
      }
      if (result.feedback.warnings && result.feedback.warnings.length > 0) {
        console.warn("Validation warnings:", result.feedback.warnings);
      }
    } else {
      console.warn("Failed to fetch fraud prevention headers validation feedback:", result.error || result.status);
    }
  });

  return capturedResult;
}
