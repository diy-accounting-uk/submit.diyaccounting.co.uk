// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/finalDeclaration.browser.test.js
// Browser tests for the ITSA final declaration page

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  serveHmrcAssistWidget,
  serveHmrcFieldTableAssets,
  serveFormErrors,
  serveCarriedIdentifiers,
  serveSiteStyles,
  screenshotPath,
  expectCleanFigures,
  serveItsaPageScripts,
  serveHmrcWrite,
} from "./hmrcFieldTableAssets.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

test.describe("ITSA Final Declaration - Form", () => {
  let htmlContent;

  test.beforeAll(async () => {
    htmlContent = fs.readFileSync(path.join(process.cwd(), "web/public/hmrc/itsa/finalDeclaration.html"), "utf-8");
  });

  async function loadPage(page, url = "http://localhost:3000/hmrc/itsa/finalDeclaration.html") {
    await page.route("**/*.js", async (route) => {
      const request = route.request();
      if (request.resourceType() === "script") {
        await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      } else {
        await route.continue();
      }
    });
    await serveItsaPageScripts(page);
    await serveHmrcFieldTableAssets(page);
    await serveHmrcAssistWidget(page);
    await serveFormErrors(page);
    await serveCarriedIdentifiers(page);
    await serveHmrcWrite(page);

    const modifiedHtml = htmlContent.replace("<head>", '<head><base href="http://localhost:3000/hmrc/itsa/">').replace(
      "<body>",
      `<body><script>
window.showStatus = window.showStatus || function(){};
window.hideStatus = window.hideStatus || function(){};
window.showLoading = window.showLoading || function(){};
window.hideLoading = window.hideLoading || function(){};
window.generateRandomState = window.generateRandomState || function(){ return "test-state"; };
window.getGovClientHeaders = window.getGovClientHeaders || function(){ return Promise.resolve({}); };
</script>`,
    );

    // page.setContent's `url` option only resolves relative asset paths - it never becomes
    // window.location (the page stays "about:blank"), so a test reading the query string needs
    // a real navigation. Route the exact URL to the modified HTML and goto it instead.
    await page.route(url, async (route) => {
      await route.fulfill({ status: 200, contentType: "text/html", body: modifiedHtml });
    });
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await delay(200);
  }

  test("displays the retrieve form and the retrieve button", async ({ page }) => {
    await loadPage(page);

    const form = page.locator("#itsaFinalDeclarationRetrieveForm");
    await expect(form).toBeVisible();

    const retrieveBtn = page.locator("#retrieveBtn");
    await expect(retrieveBtn).toBeVisible();
    await expect(retrieveBtn).toHaveText(/Retrieve calculation/);

    const declarationContainer = page.locator("#declarationContainer");
    await expect(declarationContainer).toBeHidden();
  });

  test("prefills nino, taxYear and calculationId from the query string", async ({ page }) => {
    await loadPage(
      page,
      "http://localhost:3000/hmrc/itsa/finalDeclaration.html?nino=AB123456C&taxYear=2023-24&calculationId=f2fb30e5-4ab6-4a29-b3c1-c7efc90fc66a",
    );

    await expect(page.locator("#nino")).toHaveValue("AB123456C");
    await expect(page.locator("#taxYear")).toHaveValue("2023-24");
    await expect(page.locator("#calculationId")).toHaveValue("f2fb30e5-4ab6-4a29-b3c1-c7efc90fc66a");
  });

  test("keeps the submit button disabled until the declaration is ticked", async ({ page }) => {
    await loadPage(page);

    // The declaration lives in a container hidden until a calculation has been retrieved -
    // show it directly, the way handleRetrieveFormSubmission does after a successful retrieve.
    await page.evaluate(() => {
      document.getElementById("declarationContainer").style.display = "block";
    });

    await page.evaluate(() => {
      window.displayCalculation({
        metadata: { calculationId: "calc-1", calculationType: "intent-to-finalise" },
        calculation: {
          taxCalculation: { totalIncomeTaxAndNicsDue: 1900, incomeTax: {}, nics: {}, totalTaxDeducted: 0 },
          allowancesAndDeductions: {},
        },
      });
    });

    const submitBtn = page.locator("#submitDeclarationBtn");
    await expect(submitBtn).toBeDisabled();

    await page.locator("#declarationTick").check();
    await expect(submitBtn).toBeEnabled();

    await page.locator("#declarationTick").uncheck();
    await expect(submitBtn).toBeDisabled();
  });

  test("refuses to enable the declaration for a calculation that is not intent-to-finalise", async ({ page }) => {
    await loadPage(page);

    // The declaration lives in a container hidden until a calculation has been retrieved -
    // show it directly, the way handleRetrieveFormSubmission does after a successful retrieve.
    await page.evaluate(() => {
      document.getElementById("declarationContainer").style.display = "block";
    });

    await page.evaluate(() => {
      window.displayCalculation({
        metadata: { calculationId: "calc-2", calculationType: "in-year" },
        calculation: {
          taxCalculation: { totalIncomeTaxAndNicsDue: 1900, incomeTax: {}, nics: {}, totalTaxDeducted: 0 },
          allowancesAndDeductions: {},
        },
      });
    });

    await expect(page.locator("#notReadyForDeclaration")).toBeVisible();
    await expect(page.locator("#declarationSection")).toBeHidden();
  });

  test("trusts the calculationType carried from the Tax Calculation page over HMRC's own retrieved metadata", async ({ page }) => {
    // HMRC's sandbox default retrieve response is a fixed example that always echoes a
    // different calculationType - the link from Tax Calculation carries the confirmed type so
    // this page doesn't refuse a calculation it already knows is intent-to-finalise.
    await loadPage(
      page,
      "http://localhost:3000/hmrc/itsa/finalDeclaration.html?nino=AB123456C&taxYear=2023-24&calculationId=calc-5&calculationType=intent-to-finalise",
    );
    await page.evaluate(() => {
      document.getElementById("declarationContainer").style.display = "block";
    });

    await page.evaluate(() => {
      window.displayCalculation({
        metadata: { calculationId: "calc-5", calculationType: "intent-to-amend" },
        calculation: {
          taxCalculation: { totalIncomeTaxAndNicsDue: 1900, incomeTax: {}, nics: {}, totalTaxDeducted: 0 },
          allowancesAndDeductions: {},
        },
      });
    });

    await expect(page.locator("#notReadyForDeclaration")).toBeHidden();
    await expect(page.locator("#declarationSection")).toBeVisible();

    await page.locator("#declarationTick").check();
    await expect(page.locator("#submitDeclarationBtn")).toBeEnabled();
  });

  test("shows the calculationId it is about to confirm", async ({ page }) => {
    await loadPage(page);

    // The declaration lives in a container hidden until a calculation has been retrieved -
    // show it directly, the way handleRetrieveFormSubmission does after a successful retrieve.
    await page.evaluate(() => {
      document.getElementById("declarationContainer").style.display = "block";
    });

    await page.evaluate(() => {
      window.displayCalculation({
        metadata: { calculationId: "shown-calc-id", calculationType: "intent-to-finalise" },
        calculation: {
          taxCalculation: { totalIncomeTaxAndNicsDue: 1900, incomeTax: {}, nics: {}, totalTaxDeducted: 0 },
          allowancesAndDeductions: {},
        },
      });
    });

    await expect(page.locator(".customer-copy-header")).toContainText("shown-calc-id");
  });

  // The gap this page exists to catch is a business the customer has that HMRC did not count,
  // so the business list must come from HMRC's own inputs.incomeSources.businessIncomeSources -
  // never from a page the customer visited earlier - and a business showing a loss with no
  // claim recorded must say so above the tick, not after.
  const twoBusinessCalculation = {
    metadata: { calculationId: "calc-3", calculationType: "intent-to-finalise" },
    calculation: {
      taxCalculation: { totalIncomeTaxAndNicsDue: 1900, incomeTax: {}, nics: {}, totalTaxDeducted: 0 },
      allowancesAndDeductions: {},
      businessProfitAndLoss: [
        { incomeSourceId: "XAIS12345678901", incomeSourceType: "self-employment", netLoss: 500 },
        { incomeSourceId: "XAIS12345678902", incomeSourceType: "uk-property", netProfit: 1000 },
      ],
    },
    inputs: {
      incomeSources: {
        businessIncomeSources: [
          { incomeSourceId: "XAIS12345678901", incomeSourceType: "self-employment", latestPeriodEndDate: "2024-04-05" },
          { incomeSourceId: "XAIS12345678902", incomeSourceType: "uk-property", latestPeriodEndDate: "2024-04-05" },
        ],
      },
    },
  };

  async function showBusinessesAndLossPositions(page, calculation, lossesByBusiness = {}, taxLiabilityAdjustments = null) {
    await page.evaluate(
      ({ calculation, lossesByBusiness, taxLiabilityAdjustments }) => {
        window.getLossesAndClaims = (nino, businessId) => {
          const claims = lossesByBusiness[businessId];
          return claims ? Promise.resolve({ claims }) : Promise.reject(new Error("Not found"));
        };
        window.getTaxLiabilityAdjustments = () => Promise.resolve(taxLiabilityAdjustments || {});
        document.getElementById("declarationContainer").style.display = "block";
        return window.displayBusinessesAndLossPositions(calculation, "AB123456C", "2023-24", "test-token");
      },
      { calculation, lossesByBusiness, taxLiabilityAdjustments },
    );
    await delay(100);
  }

  test("lists every business HMRC counted, with its latest period end date", async ({ page }) => {
    await loadPage(page);

    await showBusinessesAndLossPositions(page, twoBusinessCalculation, {
      XAIS12345678901: { carryForward: { currentYearLosses: 500 } },
    });

    const businessesList = page.locator("#businessesList");
    await expect(businessesList).toContainText("Self-employment (XAIS12345678901)");
    await expect(businessesList).toContainText("UK property (XAIS12345678902)");
    await expect(businessesList).toContainText("5 April 2024");
    await expect(businessesList).not.toContainText("2024-04-05");
  });

  test("shows a dash for a business end date HMRC leaves out or gives as no date, and never an empty bracket pair", async ({ page }) => {
    await loadPage(page);
    await showBusinessesAndLossPositions(
      page,
      {
        metadata: { calculationId: "calc-8", calculationType: "intent-to-finalise" },
        calculation: { taxCalculation: { totalIncomeTaxAndNicsDue: 10 } },
        inputs: {
          incomeSources: {
            businessIncomeSources: [
              null,
              { incomeSourceType: "self-employment" },
              { incomeSourceId: "XAIS1", latestPeriodEndDate: "soon" },
            ],
          },
        },
      },
      {},
    );
    const text = await page.locator("#businessesList").innerText();
    expect(text).not.toMatch(/undefined|null|NaN|\(\)/);
    await expect(page.locator("#businessesList tbody tr")).toHaveCount(2);
    await expect(page.locator("#businessesList")).toContainText("Not checked: HMRC gave no business ID");
    await expect(page.locator("#businessesList tbody tr").nth(1).locator("td").nth(1)).toHaveText("—");
  });

  test("keeps the declaration closed when HMRC's calculation carries no total", async ({ page }) => {
    await loadPage(page);
    await page.evaluate(() => {
      document.getElementById("declarationContainer").style.display = "block";
      window.displayCalculation({ metadata: { calculationId: "calc-0", calculationType: "intent-to-finalise" }, calculation: {} });
    });
    await expect(page.locator("#notReadyForDeclaration")).toContainText("no total");
    await expect(page.locator("#declarationSection")).toBeHidden();
    await expect(page.locator("#totalIncomeTaxAndNicsDue")).toHaveText("—");
  });

  test("shows the declaration as made, with the figures, the calculation id and the receipt time", async ({ page }) => {
    await serveSiteStyles(page);
    await loadPage(page);
    const calculation = {
      metadata: { calculationId: "calc-done", calculationType: "intent-to-finalise", calculationTimestamp: "2026-10-24T13:03:44.000Z" },
      calculation: {
        taxCalculation: {
          totalIncomeTaxAndNicsDue: 7654.32,
          incomeTax: { totalIncomeTaxDue: 6200.12 },
          nics: { totalNic: 1454.2 },
          totalTaxDeducted: 0,
        },
      },
    };
    for (const [width, height] of [
      [1280, 1100],
      [390, 900],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async (figures) => {
        document.getElementById("retrieveForm").style.display = "none";
        document.getElementById("finalDeclarationResults").style.display = "block";
        await window.showDeclarationCopy(
          { nino: "AB123456C", taxYear: "2025-26", calculationId: "calc-done", totalIncomeTaxAndNicsDue: 7654.32 },
          { receiptId: "2026-10-24T13:20:05.123Z-calc-done", correlationId: "corr-final-1" },
        );
        return figures;
      }, calculation);
      const panel = page.locator("#finalDeclarationResults .filing-result");
      await expect(panel.locator("h3")).toHaveText("Final declaration filed");
      await expect(panel).toContainText("FiledSelf Assessment return for the tax year");
      await expect(panel).toContainText("Tax year6 April 2025 to 5 April 2026");
      await expect(panel).toContainText("HMRC calculation IDcalc-done");
      await expect(panel).toContainText("HMRC referencecorr-final-1");
      await expect(panel).toContainText("Income Tax and National Insurance due£7,654.32");
      await expect(panel.locator("a.filing-result-receipt")).toHaveAttribute(
        "href",
        "../receipt/receipts.html?receipt=2026-10-24T13%3A20%3A05.123Z-calc-done.json",
      );
      const copy = page.locator("#declarationCopy");
      await expect(copy.locator(".customer-copy-status")).toHaveText("Accepted by HMRC");
      await expect(copy.locator(".customer-copy-submission")).toContainText("24 October 2026 at 14:20");
      await expect(copy.locator(".customer-copy-submission")).toContainText("calc-done");
      await expect(copy.locator("#declaredTotalDue")).toHaveText("7,654.32");
      await expect(copy).toContainText(
        "I declare that the information and tax return I have submitted are (taken together) correct and complete",
      );
      expectCleanFigures(expect, await copy.innerText());
      const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(pageOverflow).toBeLessThanOrEqual(0);
      await page.screenshot({ path: screenshotPath(`finalDeclaration-made-${width}`).replace("-1280.png", ".png"), fullPage: true });
    }
  });

  test("shows a loss with no claim recorded, and warns above the tick", async ({ page }) => {
    await loadPage(page);

    // Neither business has a claim recorded - the self-employment business shows a loss.
    await showBusinessesAndLossPositions(page, twoBusinessCalculation, {});

    await expect(page.locator("#businessesList")).toContainText("Loss shown, no claim recorded");
    await expect(page.locator("#unclaimedLossWarning")).toBeVisible();
  });

  test("does not warn when the business showing a loss has a claim recorded", async ({ page }) => {
    await loadPage(page);

    await showBusinessesAndLossPositions(page, twoBusinessCalculation, {
      XAIS12345678901: { carryForward: { currentYearLosses: 500 } },
    });

    await expect(page.locator("#businessesList")).toContainText("Claimed: carry forward");
    await expect(page.locator("#unclaimedLossWarning")).toBeHidden();
  });

  test("says when no tax liability adjustment is recorded for the year", async ({ page }) => {
    await loadPage(page);

    await showBusinessesAndLossPositions(page, twoBusinessCalculation, {
      XAIS12345678901: { carryForward: { currentYearLosses: 500 } },
    });

    await expect(page.locator("#taxLiabilityAdjustmentLine")).toContainText("No tax liability adjustment is recorded");
  });

  test("shows the calculation as named, defined rows with formatted amounts and no raw keys", async ({ page }) => {
    await serveSiteStyles(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await loadPage(page);
    await page.evaluate(() => {
      document.getElementById("retrieveForm").style.display = "none";
      document.getElementById("declarationContainer").style.display = "block";
    });

    await page.evaluate(() => {
      window.displayCalculation({
        metadata: { calculationId: "calc-9", calculationType: "intent-to-finalise" },
        calculation: {
          taxCalculation: {
            totalIncomeTaxAndNicsDue: 7654.32,
            incomeTax: { totalIncomeTaxDue: 6200.12 },
            nics: { totalNic: 1454.2 },
            totalTaxDeducted: -99999999999.99,
          },
          allowancesAndDeductions: {
            personalAllowance: 12570,
            marriageAllowanceTransferOut: { personalAllowanceBeforeTransferOut: 12570, transferredOutAmount: 1260 },
            reducedPersonalAllowance: 10000,
            giftOfInvestmentsAndPropertyToCharity: 1000,
            blindPersonsAllowance: 3130,
            lossesAppliedToGeneralIncome: 250,
            qualifyingLoanInterestFromInvestments: 120.5,
            pensionContributions: 5000.99,
            pensionContributionsDetail: { retirementAnnuityPayments: 5000.99 },
            annuityPayments: { reliefClaimed: 300, rate: 20 },
          },
        },
      });
    });

    const allowances = page.locator('section[aria-label="Allowances and deductions"]');
    await expect(page.locator("#totalIncomeTaxAndNicsDue")).toHaveText("7,654.32");
    await expect(page.locator("#incomeTaxAmount")).toHaveText("6,200.12");
    await expect(page.locator("#totalTaxDeductedAmount")).toHaveText("(99,999,999,999.99)");

    const table = allowances.locator("table.statement");
    const row = (label) => table.locator("tbody tr", { has: page.locator("td.label", { hasText: new RegExp(`^${label}$`) }) });
    await expect(row("Pension contributions").locator("td.figure")).toHaveText("5,000.99");
    await expect(row("Marriage Allowance transferred out").locator("td.figure")).toHaveText("1,260.00");
    await expect(row("Annual payments tax rate").locator("td.figure")).toHaveText("20%");
    await expect(table.locator("tbody tr")).toHaveCount(12);

    expectCleanFigures(expect, await page.locator("#declarationContainer").innerText());
    await expect(page.locator("#fieldKey .field-table-source a").first()).toHaveAttribute("href", /individual-calculations-api\/8\.0/);

    await page.locator("#declarationContainer").screenshot({ path: screenshotPath("finalDeclaration") });
  });

  test("sends the calculation test scenario to the retrieve and the declaration test scenario to the submit", async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem("showDeveloperOptions", "true");
      sessionStorage.setItem("hmrcGrantId", "test-token");
      window.hmrcScopeCheck = {
        isTokenSufficient: async () => true,
        storedGrantId: () => sessionStorage.getItem("hmrcGrantId"),
        clearHmrcToken: () => sessionStorage.removeItem("hmrcGrantId"),
      };
    });
    await loadPage(page);

    const calculationSelect = page.locator("#calculationTestScenario");
    await expect(calculationSelect).toBeVisible();
    await expect(calculationSelect.locator("option")).toHaveText([
      "Default (a UK self-employment example)",
      "UK self-employment with Gift Aid",
      "Scottish self-employment with dividends",
    ]);

    await page.evaluate(() => {
      window.sentScenarios = {};
      window.getCalculation = async (nino, taxYear, calculationId, token, headers, validate, testScenario) => {
        window.sentScenarios.retrieve = testScenario;
        return {
          metadata: { calculationId, calculationType: "intent-to-finalise" },
          calculation: { taxCalculation: { totalIncomeTaxAndNicsDue: 1700 }, allowancesAndDeductions: { personalAllowance: 12570 } },
          inputs: { incomeSources: { businessIncomeSources: [] } },
        };
      };
      window.postFinalDeclaration = async (details, token, headers, validate, testScenario) => {
        window.sentScenarios.submit = testScenario;
        return {};
      };
    });

    await page.locator("#nino").fill("AB123456C");
    await page.locator("#taxYear").selectOption("2024-25");
    await page.locator("#calculationId").fill("calc-7");
    await calculationSelect.selectOption("UK_SE_GIFTAID_EXAMPLE");
    await page.locator("#testScenario").selectOption("FINAL_DECLARATION_RECEIVED");
    await page.locator("#retrieveBtn").click();

    await expect(page.locator("#totalIncomeTaxAndNicsDue")).toHaveText("1,700.00");
    await page.locator("#declarationTick").check();
    await page.locator("#submitDeclarationBtn").click();
    await expect(page.locator("#finalDeclarationResults")).toBeVisible();

    const sent = await page.evaluate(() => window.sentScenarios);
    expect(sent).toEqual({ retrieve: "UK_SE_GIFTAID_EXAMPLE", submit: "FINAL_DECLARATION_RECEIVED" });
  });

  test("a fault in Submit while sending the declaration shows the panel: Submit does not know if HMRC has it, and the calculation stays on the page", async ({
    page,
  }) => {
    await serveSiteStyles(page);
    await page.addInitScript(() => {
      sessionStorage.setItem("hmrcGrantId", "test-token");
      window.hmrcScopeCheck = {
        isTokenSufficient: async () => true,
        storedGrantId: () => sessionStorage.getItem("hmrcGrantId"),
        clearHmrcToken: () => sessionStorage.removeItem("hmrcGrantId"),
      };
    });
    await loadPage(page);
    await page.evaluate(() => {
      window.getCalculation = async (nino, taxYear, calculationId) => ({
        metadata: { calculationId, calculationType: "intent-to-finalise" },
        calculation: { taxCalculation: { totalIncomeTaxAndNicsDue: 1700 } },
        inputs: { incomeSources: { businessIncomeSources: [] } },
      });
      window.postFinalDeclaration = () =>
        new Promise((resolve, reject) => {
          window.answerHmrc = () =>
            reject(Object.assign(new Error("Request failed with status 500"), { status: 500, body: {}, requestId: "req-final-1" }));
        });
    });

    await page.locator("#nino").fill("AB123456C");
    await page.locator("#taxYear").selectOption("2024-25");
    await page.locator("#calculationId").fill("calc-7");
    await page.locator("#retrieveBtn").click();
    await page.locator("#declarationTick").check();
    await page.locator("#submitDeclarationBtn").click();
    await expect(page.locator("#statusMessagesContainer")).toContainText("Sending the final declaration to HMRC...");
    await page.evaluate(() => window.answerHmrc());

    const panel = page.locator("#failureDetail");
    await expect(panel).toHaveAttribute("data-kind", "submit-fault");
    await expect(panel.locator('[data-part="sent"]')).toContainText("Submit does not know yet whether HMRC has this.");
    await expect(panel.locator('[data-part="answers"]')).toHaveText("The calculation and your declaration are still on this page.");
    await expect(panel.locator('[data-part="next"]')).toContainText("Quote the reference req-final-1 when you ask for help.");
    await expect(page.locator("#declarationContainer")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 900 });
    await panel.screenshot({ path: screenshotPath("finalDeclaration-failure-panel").replace("-1280.png", "-390.png") });
  });
});
