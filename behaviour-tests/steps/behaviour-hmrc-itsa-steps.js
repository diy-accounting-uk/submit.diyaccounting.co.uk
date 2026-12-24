// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-36 Provide ITSA behaviour-test step helpers
// - **Use when:** an ITSA behaviour-test spec needs a shared init, fill, submit or verify step.
// - **Does:** behaviour-hmrc-itsa-steps.js exports 46 Playwright step helpers spanning business details, obligations, periods, annual summaries, calculation, final declaration and losses and claims. Eight ITSA behaviour test files share these helpers.
// - **Run:** `npm run test:itsaBusinessDetailsBehaviour-proxy`; `npm run test:itsaObligationsBehaviour-proxy`; `npm run test:itsaSelfEmploymentPeriodBehaviour-proxy`; `npm run test:itsaAnnualSubmissionBehaviour-proxy`; `npm run test:itsaUkPropertyPeriodBehaviour-proxy`; `npm run test:itsaUkPropertyAnnualSubmissionBehaviour-proxy`; `npm run test:itsaLossesAndClaimsBehaviour-proxy`; `npm run test:itsaReliefsBehaviour-proxy`; `npm run test:itsaFinalDeclarationBehaviour-proxy`
// - **Entry:** `behaviour-tests/steps/behaviour-hmrc-itsa-steps.js`
// - **Files:** behaviour-tests/steps/behaviour-hmrc-itsa-steps.js
// - **Keywords:** playwright steps, behaviour test helpers, itsa journeys, step definitions, init fill submit verify
// - **Related:** HMRC-09, HMRC-12, HMRC-17, HMRC-21
// @end-capability

// behaviour-tests/steps/behaviour-hmrc-itsa-steps.js

import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  loggedClick,
  loggedFill,
  loggedFocus,
  loggedSelectOption,
  timestamp,
  isSyntheticMode,
  takeScreenshot,
} from "../helpers/behaviour-helpers.js";
import { dropBookOnForm, writeLandlordBookFile, writeSelfEmploymentBookFile } from "./behaviour-books-import-steps.js";
import { waitForFailurePanel, waitForScenarioError, waitForSuccessOrError } from "../helpers/waitForSuccessOrError.js";

const defaultScreenshotPath = "target/behaviour-test-results/screenshots/behaviour-hmrc-itsa-steps";

export async function initItsaBusinessDetails(page, screenshotPath = defaultScreenshotPath) {
  const activityButtonText = "Self Assessment (HMRC, sandbox)";
  await test.step(`The user navigates to ${activityButtonText} and sees the business details form`, async () => {
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-business-details.png`, readerView: true });
    await loggedClick(page, `button:has-text('${activityButtonText}')`, "Starting ITSA Business Details", {
      screenshotPath,
      timeout: 60000,
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-business-details.png`, readerView: true });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-business-details.png`, readerView: true });
    // The activity button opens the ITSA dashboard (the first .html path listed for the
    // self-employed activity - see catalog-service.js), which links out to each ITSA page.
    await loggedClick(page, "a:has-text('Go to Business Details')", "Going to Business Details from the dashboard", {
      screenshotPath,
    });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-business-details.png`, readerView: true });
    await expect(page.locator("#itsaBusinessDetailsForm")).toBeVisible();
  });
}

export async function fillInItsaBusinessDetails(page, businessDetailsQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the Business Details form with a National Insurance number", async () => {
    const { hmrcNino, testScenario, runFraudPreventionHeaderValidation } = businessDetailsQuery || {};
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-business-details-fill-in.png`, readerView: true });

    const testDataLink = page.locator("#testDataLink.visible");
    const isTestDataLinkVisible = await testDataLink.isVisible().catch(() => false);

    if (isSyntheticMode() && isTestDataLinkVisible) {
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-business-details-click-test-data.png`, readerView: true });
      await loggedClick(page, "#testDataLink a", "Clicking add test data link", { screenshotPath });
      await page.waitForTimeout(200);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-business-details-test-data-added.png`, readerView: true });

      await expect(page.locator("#nino")).not.toHaveValue("");
    }

    await page.waitForTimeout(100);
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-business-details-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation) {
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      console.log("Enabled developer mode for test scenario");

      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      await page.keyboard.press("PageDown");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-business-details-fill-in.png`, readerView: true });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", {
          screenshotPath,
        });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
        console.log("Checked runFraudPreventionHeaderValidation checkbox");
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-business-details-filled-in.png`, readerView: true });
    }

    await loggedFocus(page, "#retrieveBtn", "Retrieve button", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-business-details-fill-in-pagedown.png`, readerView: true });
    await expect(page.locator("#retrieveBtn")).toBeVisible();
  });
}

export async function submitItsaBusinessDetailsForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the Business Details form", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-business-details-submit.png`, readerView: true });
    // Clicking retrieve may trigger HMRC OAuth redirect (if no valid token with sufficient scope).
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#retrieveBtn", "Submitting Business Details form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-business-details-submit.png`, readerView: true });
  });
}

export async function verifyItsaBusinessDetailsResults(page, businessDetailsQuery, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees Business Details results displayed", async () => {
    if (arguments.length === 2 && typeof businessDetailsQuery === "string") {
      screenshotPath = businessDetailsQuery;
      businessDetailsQuery = {};
    }
    const { testScenario } = businessDetailsQuery || {};
    const hasScenario = !!testScenario;

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-business-details-results.png`, readerView: true });
    if (hasScenario) {
      switch (testScenario) {
        case "NOT_FOUND":
          await waitForScenarioError(page);
          const businessDetailsResults = page.locator("#businessDetailsResults");
          await expect(businessDetailsResults).toBeHidden();
          break;
        case "SUBMIT_API_HTTP_500":
        case "SUBMIT_HMRC_API_HTTP_500":
          await page.locator("#loadingSpinner").waitFor({ state: "hidden", timeout: 30_000 });
          break;
        default:
          await waitForSuccessOrError(page, {
            successSelector: "#businessDetailsResults",
            description: `Business Details results (${testScenario})`,
            timeout: 450_000,
            screenshotPath,
          });
          await expect(page.locator("#businessDetailsResults")).toBeVisible();
          break;
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-business-details-results-scenario.png`, readerView: true });
      return;
    }
    await waitForSuccessOrError(page, {
      successSelector: "#businessDetailsResults",
      description: "Business Details results",
      timeout: 450_000,
      screenshotPath,
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-business-details-results.png`, readerView: true });
    const resultsContainer = page.locator("#businessDetailsResults");
    await expect(resultsContainer).toBeVisible();

    const businessDetailsTable = page.locator("#businessDetailsTable");
    await expect(businessDetailsTable).toBeVisible();

    const rowLocator = page.locator("#businessDetailsTable table tbody tr");
    const rowCount = await rowLocator.count();
    // Relaxed assertion: real HMRC data varies by test user. Validate shape of any rows
    // returned, but don't require any - a test user with no ITSA businesses is still valid.
    if (rowCount === 0) {
      console.log("[verifyItsaBusinessDetailsResults] No businesses returned - this is acceptable for some test scenarios");
      return;
    }
    console.log(`[verifyItsaBusinessDetailsResults] Found ${rowCount} business(es) - validating shape`);

    for (let i = 0; i < rowCount; i++) {
      const r = rowLocator.nth(i);
      const typeOfBusiness = (await r.locator("td").nth(0).innerText()).trim();
      const businessId = (await r.locator("td").nth(2).innerText()).trim();
      expect(typeOfBusiness.length).toBeGreaterThan(0);
      expect(businessId.length).toBeGreaterThan(0);
    }
  });
}

// Obligations does not have its own home-page activity button - the "Self Assessment (HMRC, sandbox)"
// button opens the ITSA dashboard, which links to this page. This step navigates directly,
// the way behaviour-bundle-steps.js does for usage.html.
export async function initItsaObligations(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user navigates to the ITSA Obligations page and sees the obligations form", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/obligations.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-obligations.png`, readerView: true });
    await expect(page.locator("#itsaObligationsForm")).toBeVisible();
  });
}

export async function fillInItsaObligations(page, obligationsQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the Obligations form with a National Insurance number", async () => {
    const { hmrcNino, typeOfBusiness, businessId, status, testScenario, runFraudPreventionHeaderValidation } = obligationsQuery || {};
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-obligations-fill-in.png`, readerView: true });

    const testDataLink = page.locator("#testDataLink.visible");
    const isTestDataLinkVisible = await testDataLink.isVisible().catch(() => false);

    if (isSyntheticMode() && isTestDataLinkVisible) {
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-obligations-click-test-data.png`, readerView: true });
      await loggedClick(page, "#testDataLink a", "Clicking add test data link", { screenshotPath });
      await page.waitForTimeout(200);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-obligations-test-data-added.png`, readerView: true });

      await expect(page.locator("#nino")).not.toHaveValue("");
    }

    await page.waitForTimeout(100);
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    if (typeOfBusiness)
      await loggedSelectOption(page, "#typeOfBusiness", String(typeOfBusiness), "a business type filter", { screenshotPath });
    if (businessId) await loggedFill(page, "#businessId", businessId, "Entering business ID filter", { screenshotPath });
    if (status) await loggedSelectOption(page, "#status", String(status), "a status filter", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-obligations-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation) {
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      console.log("Enabled developer mode for test scenario");

      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      await page.keyboard.press("PageDown");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-obligations-fill-in.png`, readerView: true });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", {
          screenshotPath,
        });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
        console.log("Checked runFraudPreventionHeaderValidation checkbox");
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-obligations-filled-in.png`, readerView: true });
    }

    await loggedFocus(page, "#retrieveBtn", "Retrieve button", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-obligations-fill-in-pagedown.png`, readerView: true });
    await expect(page.locator("#retrieveBtn")).toBeVisible();
  });
}

export async function submitItsaObligationsForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the Obligations form", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-obligations-submit.png`, readerView: true });
    // Clicking retrieve may trigger HMRC OAuth redirect (if no valid token with sufficient scope).
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#retrieveBtn", "Submitting Obligations form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-obligations-submit.png`, readerView: true });
  });
}

export async function verifyItsaObligationsResults(page, obligationsQuery, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees Obligations results displayed", async () => {
    if (arguments.length === 2 && typeof obligationsQuery === "string") {
      screenshotPath = obligationsQuery;
      obligationsQuery = {};
    }
    const { testScenario } = obligationsQuery || {};
    const hasScenario = !!testScenario;

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-obligations-results.png`, readerView: true });
    if (hasScenario) {
      switch (testScenario) {
        case "NOT_FOUND":
        case "NO_OBLIGATIONS_FOUND":
          await waitForScenarioError(page);
          const obligationsResults = page.locator("#obligationsResults");
          await expect(obligationsResults).toBeHidden();
          break;
        case "SUBMIT_API_HTTP_500":
        case "SUBMIT_HMRC_API_HTTP_500":
          await page.locator("#loadingSpinner").waitFor({ state: "hidden", timeout: 30_000 });
          break;
        default:
          await waitForSuccessOrError(page, {
            successSelector: "#obligationsResults",
            description: `Obligations results (${testScenario})`,
            timeout: 450_000,
            screenshotPath,
          });
          await expect(page.locator("#obligationsResults")).toBeVisible();
          break;
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-obligations-results-scenario.png`, readerView: true });
      return;
    }
    await waitForSuccessOrError(page, {
      successSelector: "#obligationsResults",
      description: "Obligations results",
      timeout: 450_000,
      screenshotPath,
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-obligations-results.png`, readerView: true });
    const resultsContainer = page.locator("#obligationsResults");
    await expect(resultsContainer).toBeVisible();

    const obligationsTable = page.locator("#obligationsTable");
    await expect(obligationsTable).toBeVisible();

    const rowLocator = page.locator("#obligationsTable table tbody tr");
    const rowCount = await rowLocator.count();
    // Relaxed assertion: real HMRC data varies by test user and obligations are unpredictable.
    // Validate the shape of any rows returned, never a specific period or status.
    if (rowCount === 0) {
      console.log("[verifyItsaObligationsResults] No obligations returned - this is acceptable for some test scenarios");
      return;
    }
    console.log(`[verifyItsaObligationsResults] Found ${rowCount} obligation(s) - validating shape`);

    for (let i = 0; i < rowCount; i++) {
      const r = rowLocator.nth(i);
      const status = (await r.locator("td").nth(3).innerText()).trim();
      expect(status.length).toBeGreaterThan(0);
    }
  });
}

// Self-Employment Period, like Obligations, has no home-page activity button of its own -
// only the dashboard links to it - so navigate to it directly, the way
// behaviour-bundle-steps.js does for usage.html.
export async function initItsaSelfEmploymentPeriod(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user navigates to the File a Quarterly Update page and sees the period form", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/selfEmploymentPeriod.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-self-employment-period.png`, readerView: true });
    await expect(page.locator("#itsaSelfEmploymentPeriodForm")).toBeVisible();
  });
}

export async function fillInItsaSelfEmploymentPeriod(page, periodQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the quarterly update form", async () => {
    const { hmrcNino, businessId, taxYear, periodStartDate, periodEndDate, testScenario, runFraudPreventionHeaderValidation } =
      periodQuery || {};
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-self-employment-period-fill-in.png`, readerView: true });

    const testDataLink = page.locator("#testDataLink.visible");
    const isTestDataLinkVisible = await testDataLink.isVisible().catch(() => false);

    if (isSyntheticMode() && isTestDataLinkVisible && !businessId) {
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-02-self-employment-period-click-test-data.png`,
        readerView: true,
      });
      await loggedClick(page, "#testDataLink a", "Clicking add test data link", { screenshotPath });
      await page.waitForTimeout(200);
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-03-self-employment-period-test-data-added.png`,
        readerView: true,
      });

      await expect(page.locator("#nino")).not.toHaveValue("");
      if (taxYear) await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    } else {
      await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
      if (businessId) await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
      if (taxYear) await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
      if (periodStartDate) await loggedFill(page, "#periodStartDate", periodStartDate, "Entering period start date", { screenshotPath });
      if (periodEndDate) await loggedFill(page, "#periodEndDate", periodEndDate, "Entering period end date", { screenshotPath });
    }

    // The figures fill from the person's records alone: the DIYA-GL book of the form's tax year.
    const formTaxYear = await page.locator("#taxYear").inputValue();
    const bookFile = writeSelfEmploymentBookFile(formTaxYear, path.join(process.cwd(), "target/behaviour-test-books"));
    await dropBookOnForm(page, bookFile, `from ${path.basename(bookFile)} for the period ending`, screenshotPath);
    await expect(page.locator("#turnover")).toBeVisible();

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-self-employment-period-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation) {
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      console.log("Enabled developer mode for test scenario");

      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      await page.keyboard.press("PageDown");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-self-employment-period-fill-in.png`, readerView: true });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", {
          screenshotPath,
        });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
        console.log("Checked runFraudPreventionHeaderValidation checkbox");
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-self-employment-period-filled-in.png`, readerView: true });
    }

    await loggedFocus(page, "#submitBtn", "Submit button", { screenshotPath });
    await takeScreenshot(page, {
      path: `${screenshotPath}/${timestamp()}-07-self-employment-period-fill-in-pagedown.png`,
      readerView: true,
    });
    await expect(page.locator("#submitBtn")).toBeVisible();
  });
}

export async function submitItsaSelfEmploymentPeriodForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the quarterly update form", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-self-employment-period-submit.png`, readerView: true });
    // Clicking submit may trigger HMRC OAuth redirect (if no valid token with sufficient scope).
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#submitBtn", "Submitting quarterly update form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-self-employment-period-submit.png`, readerView: true });
  });
}

export async function verifyItsaSelfEmploymentPeriodResults(page, periodQuery, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the quarterly update filing result", async () => {
    if (arguments.length === 2 && typeof periodQuery === "string") {
      screenshotPath = periodQuery;
      periodQuery = {};
    }
    const { testScenario } = periodQuery || {};
    const hasScenario = !!testScenario;

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-self-employment-period-results.png`, readerView: true });
    if (hasScenario) {
      switch (testScenario) {
        case "NOT_FOUND":
        case "OVERLAPPING_PERIOD":
        case "MISALIGNED_PERIOD":
        case "NOT_CONTIGUOUS_PERIOD":
        case "DUPLICATE_SUBMISSION":
        case "TAX_YEAR_NOT_SUPPORTED":
          await waitForScenarioError(page);
          const selfEmploymentPeriodResults = page.locator("#selfEmploymentPeriodResults");
          await expect(selfEmploymentPeriodResults).toBeHidden();
          break;
        case "SUBMIT_API_HTTP_500":
        case "SUBMIT_HMRC_API_HTTP_500":
          await page.locator("#loadingSpinner").waitFor({ state: "hidden", timeout: 30_000 });
          break;
        default:
          await waitForSuccessOrError(page, {
            successSelector: "#selfEmploymentPeriodResults",
            description: `Quarterly update result (${testScenario})`,
            timeout: 450_000,
            screenshotPath,
          });
          await expect(page.locator("#selfEmploymentPeriodResults")).toBeVisible();
          break;
      }
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-03-self-employment-period-results-scenario.png`,
        readerView: true,
      });
      return;
    }
    await waitForSuccessOrError(page, {
      successSelector: "#selfEmploymentPeriodResults",
      description: "Quarterly update result",
      timeout: 450_000,
      screenshotPath,
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-self-employment-period-results.png`, readerView: true });
    const resultsContainer = page.locator("#selfEmploymentPeriodResults");
    await expect(resultsContainer).toBeVisible();

    await expect(resultsContainer.locator("h3")).toHaveText("Quarterly update filed");
    await expect(resultsContainer).toContainText(/Period|Tax year/);
    await expect(resultsContainer).toContainText(/HMRC (period ID|reference)/);
  });
}

export async function initItsaUkPropertyPeriod(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user navigates to the File a UK Property Quarterly Update page and sees the period form", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/ukPropertyPeriod.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-uk-property-period.png`, readerView: true });
    await expect(page.locator("#itsaUkPropertyPeriodForm")).toBeVisible();
  });
}

export async function fillInItsaUkPropertyPeriod(page, periodQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the UK property quarterly update form", async () => {
    const { hmrcNino, businessId, taxYear, propertyType, fromDate, toDate, testScenario, runFraudPreventionHeaderValidation } =
      periodQuery || {};
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-uk-property-period-fill-in.png`, readerView: true });

    const testDataLink = page.locator("#testDataLink.visible");
    const isTestDataLinkVisible = await testDataLink.isVisible().catch(() => false);

    if (isSyntheticMode() && isTestDataLinkVisible && !businessId) {
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-uk-property-period-click-test-data.png`, readerView: true });
      await loggedClick(page, "#testDataLink a", "Clicking add test data link", { screenshotPath });
      await page.waitForTimeout(200);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-uk-property-period-test-data-added.png`, readerView: true });

      await expect(page.locator("#nino")).not.toHaveValue("");
    } else {
      await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
      if (businessId) await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
      if (taxYear) await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
      if (propertyType) await loggedSelectOption(page, "#propertyType", propertyType, "the property type", { screenshotPath });
      if (fromDate) await loggedFill(page, "#fromDate", fromDate, "Entering period start date", { screenshotPath });
      if (toDate) await loggedFill(page, "#toDate", toDate, "Entering period end date", { screenshotPath });
    }
    const periodStart = await page.locator("#fromDate").inputValue();
    const bookFile = writeLandlordBookFile(Number(periodStart.slice(0, 4)), "target/behaviour-test-results/books");
    await dropBookOnForm(page, bookFile, "Filled 6 figures", screenshotPath);

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-uk-property-period-fill-in.png`, readerView: true });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation) {
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      console.log("Enabled developer mode for test scenario");

      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      await page.keyboard.press("PageDown");
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-uk-property-period-fill-in.png`, readerView: true });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", {
          screenshotPath,
        });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
        console.log("Checked runFraudPreventionHeaderValidation checkbox");
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-uk-property-period-filled-in.png`, readerView: true });
    }

    await loggedFocus(page, "#submitBtn", "Submit button", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-uk-property-period-fill-in-pagedown.png`, readerView: true });
    await expect(page.locator("#submitBtn")).toBeVisible();
  });
}

// The form's button opens the check page; the person confirms the figures there and files.
async function openAndFileUkPropertyCheckPage(page, openButton, description, screenshotPath) {
  await loggedClick(page, openButton, description, { screenshotPath });
  await expect(page.locator("#itsaCheckHeading")).toBeVisible();
  await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-uk-property-check-page.png`, readerView: true });
  await page.locator("#itsaCheckConfirmation").check();
  await Promise.all([
    page.waitForURL(/.*/, { timeout: 15000 }),
    loggedClick(page, "#itsaCheckFileBtn", "Filing from the check page", { screenshotPath }),
  ]);
}

export async function submitItsaUkPropertyPeriodForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the UK property quarterly update form", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-uk-property-period-submit.png`, readerView: true });
    // Filing may go to HMRC's sign-in, when no token with the scopes is held.
    await openAndFileUkPropertyCheckPage(page, "#submitBtn", "Checking the UK property quarterly update", screenshotPath);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-uk-property-period-submit.png`, readerView: true });
  });
}

export async function verifyItsaUkPropertyPeriodResults(page, periodQuery, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the UK property quarterly update filing result", async () => {
    if (arguments.length === 2 && typeof periodQuery === "string") {
      screenshotPath = periodQuery;
      periodQuery = {};
    }
    const { testScenario } = periodQuery || {};
    const hasScenario = !!testScenario;

    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-uk-property-period-results.png`, readerView: true });
    if (hasScenario) {
      switch (testScenario) {
        case "NOT_FOUND":
        case "OVERLAPPING":
        case "MISALIGNED":
        case "NOT_CONTIGUOUS":
        case "DUPLICATE_SUBMISSION":
        case "TYPE_OF_BUSINESS_INCORRECT":
          await waitForFailurePanel(page);
          const ukPropertyPeriodResults = page.locator("#ukPropertyPeriodResults");
          await expect(ukPropertyPeriodResults).toBeHidden();
          break;
        case "SUBMIT_API_HTTP_500":
        case "SUBMIT_HMRC_API_HTTP_500":
          await page.locator("#loadingSpinner").waitFor({ state: "hidden", timeout: 30_000 });
          break;
        default:
          await waitForSuccessOrError(page, {
            successSelector: "#ukPropertyPeriodResults",
            description: `UK property quarterly update result (${testScenario})`,
            timeout: 450_000,
            screenshotPath,
          });
          await expect(page.locator("#ukPropertyPeriodResults")).toBeVisible();
          break;
      }
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-uk-property-period-results-scenario.png`, readerView: true });
      return;
    }
    await waitForSuccessOrError(page, {
      successSelector: "#ukPropertyPeriodResults",
      description: "UK property quarterly update result",
      timeout: 450_000,
      screenshotPath,
    });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-uk-property-period-results.png`, readerView: true });
    const resultsContainer = page.locator("#ukPropertyPeriodResults");
    await expect(resultsContainer).toBeVisible();

    // HMRC's answers vary by environment, so the result is checked for the rows every filing has.
    await expect(resultsContainer.locator(".filing-result h3")).toHaveText("Quarterly update filed");
    await expect(resultsContainer).toContainText(/Period|Tax year/);
    await expect(resultsContainer).toContainText(/HMRC (submission ID|reference)/);
  });
}

// Annual Submission, like Obligations and Self-Employment Period, has no home-page activity
// button of its own - only the dashboard links to it - so navigate to it directly.
export async function initItsaAnnualSubmission(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user navigates to the Annual Submission page and sees the load form", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/annualSubmission.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-annual-submission.png`, readerView: true });
    await expect(page.locator("#itsaAnnualLoadForm")).toBeVisible();
  });
}

export async function fillInItsaAnnualLoad(page, annualQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the Annual Submission load form", async () => {
    const { hmrcNino, businessId, taxYear, testScenario, runFraudPreventionHeaderValidation } = annualQuery || {};
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    if (businessId) await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
    if (taxYear) await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation) {
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", { screenshotPath });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
      }
    }

    await loggedFocus(page, "#loadBtn", "Load button", { screenshotPath });
    await expect(page.locator("#loadBtn")).toBeVisible();
  });
}

export async function submitItsaAnnualLoadForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the Annual Submission load form", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#loadBtn", "Submitting Annual Submission load form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaAnnualLoadResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the Annual Submission edit form", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#annualEditForm",
      description: "Annual Submission edit form",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#annualEditForm")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-annual-loaded.png`, readerView: true });
  });
}

export async function fillInItsaAnnualEdits(page, annualEdits = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user enters adjustments and allowances", async () => {
    const { basisAdjustment, allowanceType, tradingIncomeAllowance } = annualEdits || {};
    if (basisAdjustment !== undefined) {
      await loggedFill(page, "#basisAdjustment", String(basisAdjustment), "Entering basis period adjustment", { screenshotPath });
    }
    if (allowanceType === "trading") {
      await page.locator("#allowanceTypeTrading").check();
      if (tradingIncomeAllowance !== undefined) {
        await loggedFill(page, "#tradingIncomeAllowance", String(tradingIncomeAllowance), "Entering trading income allowance", {
          screenshotPath,
        });
      }
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-annual-edits-filled.png`, readerView: true });
  });
}

export async function submitItsaAnnualSaveForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user saves the Annual Submission", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#saveBtn", "Saving the Annual Submission", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaAnnualSaveResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the Annual Submission saved", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#annualSubmissionResults",
      description: "Annual Submission saved result",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#annualSubmissionResults")).toBeVisible();
    await expect(page.locator("#annualSubmissionResults .filing-result h3")).toHaveText("Annual submission saved");
    await expect(page.locator("#annualSubmissionResults .filing-result")).toContainText("Tax year");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-annual-saved.png`, readerView: true });
  });
}

// UK Property Annual Submission, like the self-employment one, has no home-page activity
// button of its own - only the dashboard links to it - so navigate to it directly.
export async function initItsaUkPropertyAnnualSubmission(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user navigates to the UK Property Annual Submission page and sees the load form", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/ukPropertyAnnualSubmission.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-uk-property-annual-submission.png`, readerView: true });
    await expect(page.locator("#itsaAnnualLoadForm")).toBeVisible();
  });
}

export async function fillInItsaUkPropertyAnnualLoad(page, annualQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the UK Property Annual Submission load form", async () => {
    const { hmrcNino, businessId, taxYear, testScenario, runFraudPreventionHeaderValidation } = annualQuery || {};
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    if (businessId) await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
    if (taxYear) await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation) {
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", { screenshotPath });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
      }
    }

    await loggedFocus(page, "#loadBtn", "Load button", { screenshotPath });
    await expect(page.locator("#loadBtn")).toBeVisible();
  });
}

export async function submitItsaUkPropertyAnnualLoadForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the UK Property Annual Submission load form", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#loadBtn", "Submitting UK Property Annual Submission load form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaUkPropertyAnnualLoadResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the UK Property Annual Submission edit form", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#annualEditForm",
      description: "UK Property Annual Submission edit form",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#annualEditForm")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-uk-property-annual-loaded.png`, readerView: true });
  });
}

export async function fillInItsaUkPropertyAnnualEdits(page, annualEdits = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills property adjustments and allowances from a book, and types their claims", async () => {
    const { taxYear, allowanceType, propertyIncomeAllowance } = annualEdits || {};
    if (taxYear) {
      const bookFile = writeLandlordBookFile(Number(taxYear.slice(0, 4)), "target/behaviour-test-results/books");
      await dropBookOnForm(page, bookFile, "Imported 4 figures", screenshotPath);
    }
    // The page offers three, and they are not interchangeable: the property income allowance is an
    // alternative to claiming real costs, so HMRC rejects it alongside a private use adjustment.
    const allowanceRadios = {
      propertyIncome: "#allowanceTypePropertyIncome",
      itemised: "#allowanceTypeItemised",
      none: "#allowanceTypeNone",
    };
    if (allowanceType && allowanceRadios[allowanceType]) {
      await page.locator(allowanceRadios[allowanceType]).check();
    }
    if (allowanceType === "propertyIncome" && propertyIncomeAllowance !== undefined) {
      await loggedFill(page, "#propertyIncomeAllowance", String(propertyIncomeAllowance), "Entering property income allowance", {
        screenshotPath,
      });
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-uk-property-annual-edits-filled.png`, readerView: true });
  });
}

export async function submitItsaUkPropertyAnnualSaveForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user saves the UK Property Annual Submission", async () => {
    await openAndFileUkPropertyCheckPage(page, "#saveBtn", "Checking the UK Property Annual Submission", screenshotPath);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaUkPropertyAnnualSaveResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the UK Property Annual Submission saved", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#annualSubmissionResults",
      description: "UK Property Annual Submission saved result",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#annualSubmissionResults")).toBeVisible();
    await expect(page.locator("#annualSubmissionResults .filing-result h3")).toHaveText("Annual submission saved");
    await expect(page.locator("#annualSubmissionResults .filing-result")).toContainText("Tax year");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-uk-property-annual-saved.png`, readerView: true });
  });
}

// Tax Calculation has no home-page activity button of its own - only the dashboard links to
// it - so navigate to it directly.
export async function initItsaTaxCalculation(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user navigates to the Tax Calculation page and sees the trigger form", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/taxCalculation.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-tax-calculation.png`, readerView: true });
    await expect(page.locator("#itsaCalculationTriggerForm")).toBeVisible();
  });
}

export async function fillInItsaCalculationTrigger(page, calculationQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the Tax Calculation trigger form", async () => {
    const { hmrcNino, taxYear, calculationType, testScenario, runFraudPreventionHeaderValidation } = calculationQuery || {};
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    if (taxYear) await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    if (calculationType)
      await loggedSelectOption(page, "#calculationType", String(calculationType), "a calculation type", { screenshotPath });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation) {
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", { screenshotPath });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
      }
    }

    await loggedFocus(page, "#triggerBtn", "Calculate button", { screenshotPath });
    await expect(page.locator("#triggerBtn")).toBeVisible();
  });
}

export async function submitItsaCalculationTriggerForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the Tax Calculation trigger form", async () => {
    // HMRC's own calculation runs asynchronously (a 5 second minimum wait, then retries), so
    // this click's response takes longer than a plain create/retrieve call.
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#triggerBtn", "Triggering the tax calculation", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaCalculationResults(page, calculationQuery, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the tax calculation result", async () => {
    if (arguments.length === 2 && typeof calculationQuery === "string") {
      screenshotPath = calculationQuery;
      calculationQuery = {};
    }
    await waitForSuccessOrError(page, {
      successSelector: "#calculationResults",
      description: "Tax calculation result",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#calculationResults")).toBeVisible();
    await expect(page.locator("#calculationDisclaimer")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-tax-calculation-result.png`, readerView: true });
  });
}

export async function goToFinalDeclarationFromCalculation(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user continues from the calculation to the Final Declaration page", async () => {
    await loggedClick(page, "#continueToFinalDeclarationLink", "Continuing to Final Declaration", { screenshotPath });
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
    await expect(page.locator("#itsaFinalDeclarationRetrieveForm")).toBeVisible();
  });
}

export async function submitItsaFinalDeclarationRetrieveForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user retrieves the calculation for the Final Declaration", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#retrieveBtn", "Retrieving the calculation", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaFinalDeclarationRetrieveResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the calculation and the declaration wording", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#declarationContainer",
      description: "Final Declaration calculation retrieved",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#declarationContainer")).toBeVisible();
    await expect(page.locator("#declarationSection")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-final-declaration-retrieved.png`, readerView: true });
  });
}

export async function tickAndSubmitItsaFinalDeclaration(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user ticks the declaration and submits the Final Declaration", async () => {
    await page.locator("#declarationTick").check();
    await expect(page.locator("#submitDeclarationBtn")).toBeEnabled();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-final-declaration-ticked.png`, readerView: true });
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#submitDeclarationBtn", "Submitting the Final Declaration", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaFinalDeclarationResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the Final Declaration filed", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#finalDeclarationResults",
      description: "Final Declaration filed",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#finalDeclarationResults")).toBeVisible();
    await expect(page.locator("#finalDeclarationResults .filing-result h3")).toHaveText("Final declaration filed");
    await expect(page.locator("#finalDeclarationResults .filing-result")).toContainText("HMRC calculation ID");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-final-declaration-filed.png`, readerView: true });
  });
}

// Losses and Claims, like Annual Submission, has no home-page activity button of its own - only
// the dashboard links to it - so navigate to it directly.
export async function initItsaLossesAndClaims(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user navigates to the Losses and Claims page and sees the load form", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/lossesAndClaims.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-losses-and-claims.png`, readerView: true });
    await expect(page.locator("#itsaLossesLoadForm")).toBeVisible();
  });
}

export async function fillInItsaLossesLoad(page, lossesQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the Losses and Claims load form", async () => {
    const { hmrcNino, businessId, typeOfBusiness, taxYear, testScenario, runFraudPreventionHeaderValidation, suspendTemporalValidations } =
      lossesQuery || {};
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    if (businessId) await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
    if (typeOfBusiness) await loggedSelectOption(page, "#typeOfBusiness", typeOfBusiness, "the business type", { screenshotPath });
    if (taxYear) await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation || suspendTemporalValidations) {
      if (isSyntheticMode()) {
        await page.waitForFunction(() => sessionStorage.getItem("hmrcAccount") === "synthetic", { timeout: 10000 });
      }
      await page.evaluate(() => {
        sessionStorage.setItem("showDeveloperOptions", "true");
        document.body.classList.add("developer-mode");
        window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: true } }));
      });
      const devSection = page.locator("#developerSection");
      await expect(devSection).toBeVisible({ timeout: 5000 });
      if (testScenario) {
        await loggedSelectOption(page, "#testScenario", String(testScenario), "a developer test scenario", { screenshotPath });
      }
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
      }
      if (suspendTemporalValidations) {
        await page.locator("#suspendTemporalValidations").check();
      }
    }

    await loggedFocus(page, "#loadBtn", "Load button", { screenshotPath });
    await expect(page.locator("#loadBtn")).toBeVisible();
  });
}

export async function submitItsaLossesLoadForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the Losses and Claims load form", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#loadBtn", "Submitting Losses and Claims load form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaLossesLoadResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the Losses and Claims edit form", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#lossesEditForm",
      description: "Losses and Claims edit form",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#lossesEditForm")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-losses-loaded.png`, readerView: true });
  });
}

export async function fillInItsaLossesEdits(page, lossesEdits = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user enters a loss to carry forward", async () => {
    const { currentYearLosses } = lossesEdits || {};
    if (currentYearLosses !== undefined) {
      await loggedFill(page, "#currentYearLosses", String(currentYearLosses), "Entering this year's loss to carry forward", {
        screenshotPath,
      });
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-losses-edits-filled.png`, readerView: true });
  });
}

export async function submitItsaLossesSaveForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user saves the Losses and Claims", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#saveBtn", "Saving the Losses and Claims", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaLossesSaveResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the Losses and Claims saved", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#lossesResults",
      description: "Losses and Claims saved result",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#lossesResults")).toBeVisible();
    await expect(page.locator("#lossesResults .filing-result h3")).toHaveText("Losses and claims saved");
    await expect(page.locator("#lossesResults .filing-result")).toContainText("Tax year");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-losses-saved.png`, readerView: true });
  });
}

// Foreign property: the quarterly update and the annual submission. A foreign property page holds
// one fieldset for each country (2025-26 and before) or each property (2026-27 on), so the fill
// steps take a list of entries.

async function enableForeignPropertyDeveloperOptions(page, { testScenario, runFraudPreventionHeaderValidation }, screenshotPath) {
  if (!testScenario && !runFraudPreventionHeaderValidation) return;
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
  if (runFraudPreventionHeaderValidation) {
    await page.locator("#runFraudPreventionHeaderValidation").check();
  }
}

// Adds a country fieldset through the "Add a country" button and returns its id prefix.
async function addForeignPropertyCountry(page, addButtonSelector, countryCode) {
  await page.locator(addButtonSelector).click();
  const prefix = await page.locator(".foreign-property-entry-list > fieldset").last().getAttribute("id");
  await page.locator(`#${prefix}-country`).selectOption(countryCode);
  return prefix;
}

export async function initItsaForeignPropertyPeriod(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user navigates to the File a foreign property quarterly update page and sees the period form", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/foreignPropertyPeriod.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-foreign-property-period.png`, readerView: true });
    await expect(page.locator("#itsaForeignPropertyPeriodForm")).toBeVisible();
  });
}

/**
 * Fills the foreign property quarterly update form.
 * entries: [{ countryCode, rentAmount, premisesRunningCosts, consolidatedExpenses, residentialFinancialCost }] -
 * a consolidatedExpenses figure switches that entry to "One total for all expenses", and a
 * residentialFinancialCost goes beside either kind.
 * fhl: { rentAmount, premisesRunningCosts } for the 2024-25 furnished holiday lettings section.
 */
export async function fillInItsaForeignPropertyPeriod(page, periodQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the foreign property quarterly update form", async () => {
    const {
      hmrcNino,
      businessId,
      taxYear,
      fromDate,
      toDate,
      entries = [],
      fhl,
      testScenario,
      runFraudPreventionHeaderValidation,
    } = periodQuery || {};
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
    await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    if (fromDate) await loggedFill(page, "#fromDate", fromDate, "Entering period start date", { screenshotPath });
    if (toDate) await loggedFill(page, "#toDate", toDate, "Entering period end date", { screenshotPath });

    if (fhl) {
      if (fhl.rentAmount !== undefined)
        await loggedFill(page, "#fhl-rentAmount", String(fhl.rentAmount), "Entering FHL rental income", { screenshotPath });
      if (fhl.premisesRunningCosts !== undefined) {
        await loggedFill(page, "#fhl-premisesRunningCosts", String(fhl.premisesRunningCosts), "Entering FHL running costs", {
          screenshotPath,
        });
      }
    }

    for (const entry of entries) {
      const prefix = await addForeignPropertyCountry(page, "#fp-add", entry.countryCode);
      if (entry.rentAmount !== undefined) {
        await loggedFill(page, `#${prefix}-rentAmount`, String(entry.rentAmount), `Entering rental income for ${entry.countryCode}`, {
          screenshotPath,
        });
      }
      if (entry.consolidatedExpenses !== undefined) {
        await page.locator(`#${prefix}-expenseBasisTotal`).check();
        await loggedFill(
          page,
          `#${prefix}-consolidatedExpenses`,
          String(entry.consolidatedExpenses),
          `Entering total expenses for ${entry.countryCode}`,
          { screenshotPath },
        );
      } else if (entry.premisesRunningCosts !== undefined) {
        await loggedFill(
          page,
          `#${prefix}-premisesRunningCosts`,
          String(entry.premisesRunningCosts),
          `Entering running costs for ${entry.countryCode}`,
          { screenshotPath },
        );
      }
      if (entry.residentialFinancialCost !== undefined) {
        await page.locator(`#${prefix}-residentialCosts summary`).click();
        await loggedFill(
          page,
          `#${prefix}-residentialFinancialCost`,
          String(entry.residentialFinancialCost),
          `Entering residential finance costs for ${entry.countryCode}`,
          { screenshotPath },
        );
      }
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-foreign-property-period-fill-in.png`, readerView: true });

    await enableForeignPropertyDeveloperOptions(page, { testScenario, runFraudPreventionHeaderValidation }, screenshotPath);
    await loggedFocus(page, "#submitBtn", "Submit button", { screenshotPath });
    await expect(page.locator("#submitBtn")).toBeVisible();
  });
}

export async function submitItsaForeignPropertyPeriodForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the foreign property quarterly update form", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-foreign-property-period-submit.png`, readerView: true });
    // Clicking submit may trigger the HMRC OAuth redirect when the token lacks the scope.
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#submitBtn", "Submitting foreign property quarterly update form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaForeignPropertyPeriodResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the foreign property quarterly update filing result", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#foreignPropertyPeriodResults",
      description: "Foreign property quarterly update result",
      timeout: 450_000,
      screenshotPath,
    });
    const resultsContainer = page.locator("#foreignPropertyPeriodResults");
    await expect(resultsContainer).toBeVisible();
    await expect(resultsContainer.locator(".filing-result h3")).toHaveText("Quarterly update filed");
    await expect(resultsContainer).toContainText(/Period|Tax year/);
    await expect(resultsContainer).toContainText(/HMRC (submission ID|reference)/);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-foreign-property-period-results.png`, readerView: true });
  });
}

// Presses "Load current total from HMRC" on the filled-in identifiers and waits for the entries.
export async function loadItsaForeignPropertyCurrentTotal(page, screenshotPath = defaultScreenshotPath) {
  return await test.step("The user loads the current total from HMRC", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#loadCurrentTotalBtn", "Loading the current total", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    // The load is asynchronous: the entries appear when HMRC has answered. A total HMRC does not
    // hold yet leaves the list empty, so a timeout here is an answer, not a failure.
    const entries = page.locator(".foreign-property-entry-list > fieldset");
    await entries
      .first()
      .waitFor({ state: "visible", timeout: 60_000 })
      .catch(() => {});
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-05-foreign-property-period-loaded.png`, readerView: true });
    return await entries.count();
  });
}

export async function initItsaForeignPropertyAnnualSubmission(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user navigates to the Foreign Property Annual Submission page and sees the load form", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/foreignPropertyAnnualSubmission.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-foreign-property-annual-submission.png`, readerView: true });
    await expect(page.locator("#itsaForeignAnnualLoadForm")).toBeVisible();
  });
}

export async function fillInItsaForeignPropertyAnnualLoad(page, annualQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the Foreign Property Annual Submission load form", async () => {
    const { hmrcNino, businessId, taxYear, testScenario, runFraudPreventionHeaderValidation } = annualQuery || {};
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
    await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    await enableForeignPropertyDeveloperOptions(page, { testScenario, runFraudPreventionHeaderValidation }, screenshotPath);
    await loggedFocus(page, "#loadBtn", "Load button", { screenshotPath });
    await expect(page.locator("#loadBtn")).toBeVisible();
  });
}

export async function submitItsaForeignPropertyAnnualLoadForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the Foreign Property Annual Submission load form", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#loadBtn", "Submitting Foreign Property Annual Submission load form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaForeignPropertyAnnualLoadResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the Foreign Property Annual Submission edit form", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#annualEditForm",
      description: "Foreign Property Annual Submission edit form",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#annualEditForm")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-foreign-property-annual-loaded.png`, readerView: true });
  });
}

/**
 * Adds one country to the annual submission and fills its adjustments and allowances.
 * annualEdit: { countryCode, balancingCharge, allowanceType: "itemised" | "propertyIncome" | "none",
 * annualInvestmentAllowance, propertyIncomeAllowance, sbaClaim: { amount, qualifyingDate,
 * qualifyingAmountExpenditure, buildingName, buildingNumber, postcode } }
 */
export async function fillInItsaForeignPropertyAnnualEdits(page, annualEdit = {}, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user enters adjustments and allowances for ${annualEdit.countryCode}`, async () => {
    const { countryCode, balancingCharge, allowanceType, annualInvestmentAllowance, propertyIncomeAllowance, sbaClaim } = annualEdit;
    const prefix = await addForeignPropertyCountry(page, "#fa-add", countryCode);
    if (balancingCharge !== undefined) {
      await loggedFill(page, `#${prefix}-balancingCharge`, String(balancingCharge), "Entering balancing charge", { screenshotPath });
    }
    if (allowanceType === "itemised") {
      await page.locator(`#${prefix}-allowanceTypeItemised`).check();
      if (annualInvestmentAllowance !== undefined) {
        await loggedFill(
          page,
          `#${prefix}-annualInvestmentAllowance`,
          String(annualInvestmentAllowance),
          "Entering annual investment allowance",
          {
            screenshotPath,
          },
        );
      }
      if (sbaClaim) {
        await page.locator(`#${prefix}-sba-add`).click();
        for (const [field, value] of Object.entries(sbaClaim)) {
          await loggedFill(page, `#${prefix}-sba-1-${field}`, String(value), `Entering building claim ${field}`, { screenshotPath });
        }
      }
    } else if (allowanceType === "propertyIncome") {
      await page.locator(`#${prefix}-allowanceTypePropertyIncome`).check();
      await loggedFill(page, `#${prefix}-propertyIncomeAllowance`, String(propertyIncomeAllowance), "Entering property income allowance", {
        screenshotPath,
      });
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-foreign-property-annual-edits-filled.png`, readerView: true });
  });
}

export async function submitItsaForeignPropertyAnnualSaveForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user saves the Foreign Property Annual Submission", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#saveBtn", "Saving the Foreign Property Annual Submission", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaForeignPropertyAnnualSaveResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the Foreign Property Annual Submission saved", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#annualSubmissionResults",
      description: "Foreign Property Annual Submission saved result",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#annualSubmissionResults")).toBeVisible();
    await expect(page.locator("#annualSubmissionResults .filing-result h3")).toHaveText("Annual submission saved");
    await expect(page.locator("#annualSubmissionResults .filing-result")).toContainText("Tax year");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-foreign-property-annual-saved.png`, readerView: true });
  });
}

// Amend: the foreign property period amend page. A 2025-26 or later amendment replaces the year's
// running total, so it loads the current total first and sends every entry again.
export async function initItsaForeignPropertyPeriodAmend(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user navigates to the amend a foreign property period page", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/foreignPropertyPeriodAmend.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-foreign-property-period-amend.png`, readerView: true });
    await expect(page.locator("#itsaForeignPropertyPeriodAmendForm")).toBeVisible();
  });
}

/**
 * Fills the amend form's identifiers and presses "Load from HMRC". Returns the number of entries loaded.
 * query: { hmrcNino, businessId, taxYear, submissionId, testScenario, runFraudPreventionHeaderValidation }
 */
export async function loadItsaForeignPropertyPeriodForAmend(page, query = {}, screenshotPath = defaultScreenshotPath) {
  return await test.step("The user loads the period HMRC holds to amend it", async () => {
    const { hmrcNino, businessId, taxYear, submissionId, testScenario, runFraudPreventionHeaderValidation } = query;
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
    await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    if (submissionId) await loggedFill(page, "#submissionId", submissionId, "Entering submission ID", { screenshotPath });
    await enableForeignPropertyDeveloperOptions(page, { testScenario, runFraudPreventionHeaderValidation }, screenshotPath);
    await Promise.all([page.waitForURL(/.*/, { timeout: 15000 }), loggedClick(page, "#loadBtn", "Loading the period", { screenshotPath })]);
    await page.waitForLoadState("domcontentloaded");
    const entries = page.locator(".foreign-property-entry-list > fieldset");
    await entries
      .first()
      .waitFor({ state: "visible", timeout: 60_000 })
      .catch(() => {});
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-foreign-property-period-amend-loaded.png`, readerView: true });
    return await entries.count();
  });
}

// Changes the rental income of the entry at the given position (0 is the first fieldset).
export async function changeItsaForeignPropertyAmendRent(page, position, rentAmount, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user changes the rental income of entry ${position + 1}`, async () => {
    const prefix = await page.locator(".foreign-property-entry-list > fieldset").nth(position).getAttribute("id");
    await loggedFill(page, `#${prefix}-rentAmount`, String(rentAmount), "Entering the corrected rental income", { screenshotPath });
  });
}

export async function submitItsaForeignPropertyPeriodAmendForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the foreign property period amendment", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-foreign-property-period-amend-submit.png`, readerView: true });
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#submitBtn", "Submitting the foreign property period amendment", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaForeignPropertyPeriodAmendResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the foreign property period amended", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#periodAmendResults",
      description: "Foreign property period amend result",
      timeout: 450_000,
      screenshotPath,
    });
    const resultsContainer = page.locator("#periodAmendResults");
    await expect(resultsContainer).toBeVisible();
    await expect(resultsContainer.locator(".filing-result h3")).toHaveText("Period summary amended");
    await expect(resultsContainer).toContainText("Tax year");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-foreign-property-period-amended.png`, readerView: true });
  });
}

// The periods list page. A 2025-26 or later year shows the running total in a table; an earlier
// year lists the filed submissions, and "Use this period" remembers one for the view and amend pages.
export async function listItsaForeignPropertyPeriods(page, query = {}, screenshotPath = defaultScreenshotPath) {
  return await test.step("The user lists the foreign property period summaries", async () => {
    const { hmrcNino, businessId, taxYear, testScenario, runFraudPreventionHeaderValidation } = query;
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/foreignPropertyPeriods.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
    await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    await enableForeignPropertyDeveloperOptions(page, { testScenario, runFraudPreventionHeaderValidation }, screenshotPath);
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#retrieveBtn", "Listing the periods", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await waitForSuccessOrError(page, {
      successSelector: "#periodsResults",
      description: "Foreign property period summaries",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#periodsResults")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-06-foreign-property-periods.png`, readerView: true });
    return await page.locator("#periodsTable tbody tr").count();
  });
}

// Presses "Use this period" on the first listed submission and returns to nothing else.
export async function useFirstListedForeignPropertyPeriod(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user chooses the first listed period", async () => {
    await page.locator("#periodsTable tbody tr").first().getByRole("button").click();
    await expect(page.locator("#periodNextSteps")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-07-foreign-property-period-chosen.png`, readerView: true });
  });
}

// The period view page, reached from the list through its link so the submission ID is carried.
export async function viewItsaForeignPropertyPeriodFromList(page, query = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user views the chosen foreign property period", async () => {
    await page.locator('#periodNextSteps a[href="foreignPropertyPeriodView.html"]').click();
    await page.waitForLoadState("domcontentloaded");
    await enableForeignPropertyDeveloperOptions(page, query, screenshotPath);
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#retrieveBtn", "Retrieving the period", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await waitForSuccessOrError(page, {
      successSelector: "#periodViewResults",
      description: "Foreign property period view",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#periodViewResults")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-08-foreign-property-period-view.png`, readerView: true });
  });
}

// The period view page for a tax year that reports one running total (no submission ID).
export async function viewItsaForeignPropertyCurrentTotal(page, query = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user views the foreign property current total", async () => {
    const { hmrcNino, businessId, taxYear, testScenario, runFraudPreventionHeaderValidation } = query;
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/foreignPropertyPeriodView.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
    await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    await enableForeignPropertyDeveloperOptions(page, { testScenario, runFraudPreventionHeaderValidation }, screenshotPath);
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#retrieveBtn", "Retrieving the total", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await waitForSuccessOrError(page, {
      successSelector: "#periodViewResults",
      description: "Foreign property current total view",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#periodViewResults")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-08-foreign-property-total-view.png`, readerView: true });
  });
}

// Property details (2026-27 on): load the list for the tax year.
export async function loadItsaForeignPropertyDetails(page, query = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user opens the foreign property details page", async () => {
    const { hmrcNino, businessId, taxYear, testScenario, runFraudPreventionHeaderValidation } = query;
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/foreignPropertyDetails.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
    await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    await enableForeignPropertyDeveloperOptions(page, { testScenario, runFraudPreventionHeaderValidation }, screenshotPath);
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#loadBtn", "Showing the properties", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await expect(page.locator("#propertiesPanel")).toBeVisible({ timeout: 60_000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-foreign-property-details.png`, readerView: true });
  });
}

// Adds one property through the details page: { propertyName, countryCode }. Waits for the saved list.
export async function addItsaForeignProperty(page, property, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user adds the property ${property.propertyName}`, async () => {
    await loggedClick(page, "#addPropertyBtn", "Add a property", { screenshotPath });
    await loggedFill(page, "#propertyName", property.propertyName, "Entering the property name", { screenshotPath });
    await loggedSelectOption(page, "#propertyCountry", property.countryCode, "the country", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-foreign-property-details-add.png`, readerView: true });
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#savePropertyBtn", "Save property", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await expect(page.locator("#propertiesTable tbody tr", { hasText: property.propertyName })).toBeVisible({ timeout: 60_000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-foreign-property-details-added.png`, readerView: true });
  });
}

// Ends the property at the given name through the details page's Change form.
export async function endItsaForeignProperty(page, { propertyName, endDate, endReason }, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user ends the property ${propertyName}`, async () => {
    await page
      .locator("#propertiesTable tbody tr", { hasText: propertyName })
      .getByRole("button", { name: /Change/ })
      .click();
    await page.locator("#propertyEnded").check();
    await loggedFill(page, "#propertyEndDate", endDate, "Entering the end date", { screenshotPath });
    await loggedSelectOption(page, "#propertyEndReason", endReason, "the end reason", { screenshotPath });
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#savePropertyBtn", "Save property", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await expect(page.locator("#propertiesTable tbody tr", { hasText: propertyName })).toContainText("Ended on", { timeout: 60_000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-foreign-property-details-ended.png`, readerView: true });
  });
}

// Loads the properties on the period page (2026-27 on) and fills a rent for each by property name.
// rents: { [propertyName]: rentAmount }
export async function loadAndFillItsaForeignPropertyPropertyRents(page, rents, screenshotPath = defaultScreenshotPath) {
  await test.step("The user loads the properties and enters the rental income for each", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#loadPropertiesBtn", "Loading the properties", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    const entries = page.locator(".foreign-property-entry-list > fieldset");
    await entries.first().waitFor({ state: "visible", timeout: 60_000 });
    for (const [propertyName, rentAmount] of Object.entries(rents)) {
      const prefix = await entries.filter({ hasText: propertyName }).first().getAttribute("id");
      await loggedFill(page, `#${prefix}-rentAmount`, String(rentAmount), `Entering rental income for ${propertyName}`, { screenshotPath });
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-foreign-property-period-properties.png`, readerView: true });
  });
}

// Foreign property year-end summary (BSAS) and adjustments page.
export async function initItsaForeignPropertyAdjustments(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user navigates to the foreign property adjustments page", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/foreignPropertyAdjustments.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-foreign-property-adjustments.png`, readerView: true });
    await expect(page.locator("#itsaForeignBsasTriggerForm")).toBeVisible();
  });
}

export async function requestItsaForeignPropertyYearEndSummary(page, query = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user requests the foreign property year-end summary", async () => {
    const {
      hmrcNino,
      businessId,
      taxYear,
      accountingPeriodStartDate,
      accountingPeriodEndDate,
      testScenario,
      runFraudPreventionHeaderValidation,
    } = query;
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    await loggedFill(page, "#businessId", businessId, "Entering business ID", { screenshotPath });
    await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    await loggedFill(page, "#accountingPeriodStartDate", accountingPeriodStartDate, "Entering the accounting period start", {
      screenshotPath,
    });
    await loggedFill(page, "#accountingPeriodEndDate", accountingPeriodEndDate, "Entering the accounting period end", { screenshotPath });
    await enableForeignPropertyDeveloperOptions(page, { testScenario, runFraudPreventionHeaderValidation }, screenshotPath);
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#triggerBtn", "Request year-end summary", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaForeignPropertyYearEndSummary(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the foreign property year-end summary", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#summaryContainer",
      description: "Foreign property year-end summary",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#summaryContainer")).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-foreign-property-year-end-summary.png`, readerView: true });
  });
}

// Fills the adjustment fields of the entry at the given position: { totalRentsReceived, premisesRunningCosts, ... }.
export async function fillInItsaForeignPropertyAdjustment(page, position, figures, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user enters an adjustment for entry ${position + 1}`, async () => {
    const prefix = `adjust-${position + 1}`;
    const expenseFields = Object.keys(figures).filter(
      (field) => !["totalRentsReceived", "premiumsOfLeaseGrant", "otherPropertyIncome"].includes(field),
    );
    if (expenseFields.length > 0) await page.locator(`#${prefix}-expenses > summary`).click();
    for (const [field, value] of Object.entries(figures)) {
      await loggedFill(page, `#${prefix}-${field}`, String(value), `Entering ${field}`, { screenshotPath });
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-foreign-property-adjustment-filled.png`, readerView: true });
  });
}

export async function submitItsaForeignPropertyAdjustment(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the foreign property adjustment", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#submitAdjustmentBtn", "Submit adjustment", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

export async function verifyItsaForeignPropertyAdjustmentResults(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the foreign property adjustment submitted", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#adjustmentResults",
      description: "Foreign property adjustment result",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#adjustmentResults")).toBeVisible();
    await expect(page.locator("#adjustmentResults .filing-result h3")).toHaveText("Adjustment submitted");
    await expect(page.locator("#adjustmentResults .filing-result")).toContainText(/HMRC (calculation ID|reference)/);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-foreign-property-adjustment-submitted.png`, readerView: true });
  });
}

// Income Tax reliefs and benefits: pension contributions, Gift Aid, state benefits and the High
// Income Child Benefit Charge. The dashboard links to the page, so the journey starts there.

const RELIEFS_OUTCOMES = ["#pensionOutcome", "#giftAidOutcome", "#stateBenefitsOutcome", "#childBenefitOutcome"];

export async function initItsaReliefs(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user opens the Income Tax reliefs and benefits page from the dashboard and sees the load form", async () => {
    const origin = new URL(page.url()).origin;
    await page.goto(`${origin}/hmrc/itsa/dashboard.html`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForLoadState("networkidle");
    await loggedClick(page, "a:has-text('Go to reliefs and benefits')", "Going to reliefs and benefits from the dashboard", {
      screenshotPath,
    });
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-reliefs.png`, readerView: true });
    await expect(page.locator("#itsaReliefsLoadForm")).toBeVisible();
  });
}

export async function fillInItsaReliefsLoad(page, reliefsQuery = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user fills in the reliefs and benefits load form", async () => {
    const { hmrcNino, taxYear, testScenario, runFraudPreventionHeaderValidation } = reliefsQuery || {};
    await loggedFill(page, "#nino", hmrcNino, "Entering National Insurance number", { screenshotPath });
    if (taxYear) await loggedSelectOption(page, "#taxYear", taxYear, "the tax year", { screenshotPath });
    await page.waitForTimeout(50);

    if (testScenario || runFraudPreventionHeaderValidation) {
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
      if (runFraudPreventionHeaderValidation) {
        await page.locator("#runFraudPreventionHeaderValidation").check();
      }
    }

    await loggedFocus(page, "#loadBtn", "Load button", { screenshotPath });
    await expect(page.locator("#loadBtn")).toBeVisible();
  });
}

export async function submitItsaReliefsLoadForm(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the reliefs and benefits load form", async () => {
    await Promise.all([
      page.waitForURL(/.*/, { timeout: 15000 }),
      loggedClick(page, "#loadBtn", "Submitting reliefs and benefits load form", { screenshotPath }),
    ]);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(500);
  });
}

// What HMRC holds is not predictable, so this checks the four parts are shown and none reports a failed read.
export async function verifyItsaReliefsLoaded(page, { taxYear } = {}, screenshotPath = defaultScreenshotPath) {
  await test.step("The user sees the four parts of the reliefs and benefits page, read from HMRC", async () => {
    await waitForSuccessOrError(page, {
      successSelector: "#reliefsSections",
      description: "Reliefs and benefits sections",
      timeout: 450_000,
      screenshotPath,
    });
    await expect(page.locator("#reliefsSections")).toBeVisible();
    if (taxYear) await expect(page.locator("#reliefsContext")).toContainText(taxYear);
    for (const heading of ["Pension contributions", "Gift Aid", "State benefits", "High Income Child Benefit Charge"]) {
      await expect(page.getByRole("heading", { name: heading, level: 2 })).toBeVisible();
    }
    // The parts show before HMRC's four reads answer; each read fills its part's boxes when it does.
    await expect(page.locator("#loadingSpinner")).toBeHidden({ timeout: 450_000 });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);
    for (const outcome of RELIEFS_OUTCOMES) {
      await expect(page.locator(`${outcome}[role="alert"]`), `${outcome} reports a failed read`).toHaveCount(0);
    }
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-reliefs-loaded.png`, readerView: true });
  });
}

async function expectReliefsOutcome(page, outcomeSelector, text, description, screenshotPath) {
  await expect(page.locator(outcomeSelector), description).toContainText(text, { timeout: 120_000 });
  await expect(page.locator("#failureDetail")).toHaveCount(0);
  await takeScreenshot(page, {
    path: `${screenshotPath}/${timestamp()}-${description.replace(/\W+/g, "-").toLowerCase()}.png`,
    readerView: true,
  });
}

export async function saveItsaReliefsPension(page, { regularPensionContributions }, screenshotPath = defaultScreenshotPath) {
  await test.step("The user saves pension contributions", async () => {
    await loggedFill(page, "#pensionRegular", String(regularPensionContributions), "Entering regular pension contributions", {
      screenshotPath,
    });
    await loggedClick(page, "#savePensionBtn", "Saving pension contributions", { screenshotPath });
    await expectReliefsOutcome(page, "#pensionOutcome", "Saved to HMRC", "pension contributions saved", screenshotPath);
    await expect(page.locator("#pensionRegular")).toHaveValue(Number(regularPensionContributions).toFixed(2));
  });
}

export async function deleteItsaReliefsPension(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user deletes pension contributions", async () => {
    await loggedClick(page, "#deletePensionBtn", "Deleting pension contributions", { screenshotPath });
    await loggedClick(page, "#reliefsDeleteConfirm button:has-text('Yes, delete')", "Confirming the delete", { screenshotPath });
    await expectReliefsOutcome(
      page,
      "#pensionOutcome",
      "Deleted all pension contributions",
      "pension contributions deleted",
      screenshotPath,
    );
    await expect(page.locator("#pensionRegular")).toHaveValue("");
  });
}

export async function saveItsaReliefsGiftAid(page, { totalAmount }, screenshotPath = defaultScreenshotPath) {
  await test.step("The user saves Gift Aid", async () => {
    await loggedFill(page, "#giftTotal", String(totalAmount), "Entering total Gift Aid payments", { screenshotPath });
    await loggedClick(page, "#saveGiftAidBtn", "Saving Gift Aid", { screenshotPath });
    await expectReliefsOutcome(page, "#giftAidOutcome", "Saved to HMRC", "gift aid saved", screenshotPath);
    await expect(page.locator("#giftTotal")).toHaveValue(Number(totalAmount).toFixed(2));
  });
}

/**
 * Adds a state benefit, sets its amounts, then deletes it. Returns the new benefit's id.
 */
export async function addSetAmountsAndDeleteItsaReliefsStateBenefit(
  page,
  { benefitType, startDate, amount },
  screenshotPath = defaultScreenshotPath,
) {
  let benefitId;
  await test.step("The user adds a state benefit", async () => {
    await loggedSelectOption(page, "#benefitType", benefitType, "the benefit", { screenshotPath });
    await loggedFill(page, "#benefitStartDate", startDate, "Entering the benefit start date", { screenshotPath });
    await loggedClick(page, "#addBenefitBtn", "Adding the state benefit", { screenshotPath });
    await expectReliefsOutcome(page, "#stateBenefitsOutcome", "State benefit added", "state benefit added", screenshotPath);
  });

  await test.step("The user sets the amounts of the benefit they added", async () => {
    const added = page.locator(".benefit-item", { hasText: "Added by you" }).last();
    await expect(added).toBeVisible();
    benefitId = await added.getAttribute("data-benefit-id");
    expect(benefitId, "the added benefit has an id").toBeTruthy();
    await added.locator('input[data-field="amount"]').fill(String(amount));
    await added.getByRole("button", { name: "Save amounts" }).click();
    await expectReliefsOutcome(page, "#stateBenefitsOutcome", "Saved to HMRC", "state benefit amounts saved", screenshotPath);
    await expect(page.locator(`.benefit-item[data-benefit-id="${benefitId}"] input[data-field="amount"]`)).toHaveValue(
      Number(amount).toFixed(2),
    );
  });

  await test.step("The user deletes the benefit they added", async () => {
    await page.locator(`.benefit-item[data-benefit-id="${benefitId}"]`).getByRole("button", { name: "Delete this benefit" }).click();
    await loggedClick(page, "#reliefsDeleteConfirm button:has-text('Yes, delete')", "Confirming the delete", { screenshotPath });
    await expectReliefsOutcome(page, "#stateBenefitsOutcome", "and its amounts", "state benefit deleted", screenshotPath);
    await expect(page.locator(`.benefit-item[data-benefit-id="${benefitId}"]`)).toHaveCount(0);
  });
  return benefitId;
}

export async function saveItsaReliefsChildBenefitCharge(
  page,
  { amountOfChildBenefitReceived, numberOfChildren },
  screenshotPath = defaultScreenshotPath,
) {
  await test.step("The user saves the High Income Child Benefit Charge", async () => {
    await loggedFill(page, "#childBenefitAmount", String(amountOfChildBenefitReceived), "Entering the Child Benefit received", {
      screenshotPath,
    });
    await loggedFill(page, "#childBenefitChildren", String(numberOfChildren), "Entering the number of children", { screenshotPath });
    await loggedClick(page, "#saveChildBenefitBtn", "Saving the High Income Child Benefit Charge", { screenshotPath });
    await expectReliefsOutcome(page, "#childBenefitOutcome", "Saved to HMRC", "child benefit charge saved", screenshotPath);
    await expect(page.locator("#childBenefitChildren")).toHaveValue(String(numberOfChildren));
  });
}
