// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaDoubleSubmit.browser.test.js
// A second press while the first request to HMRC is in flight sends nothing: the Income Tax pages
// that save the same figures with a PUT, and the tax calculation, each send one request.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  serveCarriedIdentifiers,
  serveFormErrors,
  serveHmrcFieldTableAssets,
  serveHmrcWrite,
  serveItsaPageScripts,
  serveMoneyInput,
  serveSiteStyles,
} from "./hmrcFieldTableAssets.js";
import { openForeignPage, writesOf } from "./foreignPropertyBooks.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

// The request to HMRC stays in flight until the test calls window.answerHmrc().
const HELD_REQUEST = `function heldRequest(details) {
  window.__sent.push(details);
  return new Promise((resolve) => { window.answerHmrc = () => resolve({}); });
}`;

async function openPage(page, fileName, stubs, { scripts = [] } = {}) {
  const url = `http://localhost:3000/hmrc/itsa/${fileName}`;
  await page.addInitScript(() => {
    sessionStorage.setItem("hmrcGrantId", "grant-1");
    window.__sent = [];
  });
  await page.route("**/*.js", async (route) => {
    if (route.request().resourceType() === "script") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    } else {
      await route.continue();
    }
  });
  await serveCarriedIdentifiers(page);
  await serveItsaPageScripts(page);
  await serveMoneyInput(page);
  await serveFormErrors(page);
  await serveSiteStyles(page);
  for (const serve of scripts) await serve(page);
  const html = fs
    .readFileSync(path.join(process.cwd(), "web/public/hmrc/itsa", fileName), "utf-8")
    .replace("<head>", `<head><base href="${new URL(".", url)}">`)
    .replace(
      "<body>",
      `<body><script>
window.showStatus = function(){}; window.hideStatus = function(){}; window.showLoading = function(){}; window.hideLoading = function(){};
window.generateRandomState = function(){ return "s"; };
window.getGovClientHeaders = function(){ return Promise.resolve({}); };
${HELD_REQUEST}
${stubs}
</script>`,
    );
  await page.route(url, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
  await page.goto(url, { waitUntil: "load" });
}

// Two presses in one go: a click on the button and, because a disabled button takes no click, a
// second submission of the same handler through the button's own click event.
async function pressTwice(page, buttonId) {
  await page.evaluate((id) => {
    const button = document.getElementById(id);
    button.click();
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  }, buttonId);
}

async function expectOneRequestThenTheButtonBack(page, buttonId) {
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  await expect(page.locator(`#${buttonId}`)).toBeDisabled();
  await page.evaluate(() => window.answerHmrc());
  await expect(page.locator(`#${buttonId}`)).toBeEnabled();
  expect(await page.evaluate(() => window.__sent.length)).toBe(1);
}

test.describe("a second press of Save on the Income Tax pages that save the same figures", () => {
  test("the self-employment annual submission sends one PUT from its check page", async ({ page }) => {
    const calls = await openForeignPage(page, "annualSubmission.html", { answers: { "/api/v1/hmrc/itsa/self-employment/annual": {} } });
    await page.locator("#nino").fill("QQ123456C");
    await page.locator("#businessId").fill("XAIS12345678910");
    await page.locator("#taxYear").selectOption("2025-26");
    await page.locator("#loadBtn").click();
    await expect(page.locator("#annualEditForm")).toBeVisible();
    await page.locator("#allowanceTypeItemised").check();
    await page.locator("#sba-add").click();
    await page.locator("#sba-1-amount").fill("50");
    await page.locator("#sba-1-buildingNumber").fill("12");
    await page.locator("#sba-1-postcode").fill("EC1A 1BB");

    await page.locator("#saveBtn").click();
    await expect(page.locator("#itsaCheckHeading")).toBeFocused();
    expect(writesOf(calls)).toEqual([]);
    await page.locator("#itsaCheckConfirmation").check();
    await pressTwice(page, "itsaCheckFileBtn");

    await expect(page.locator("#annualSubmissionResults")).toBeVisible();
    expect(writesOf(calls).map(({ method }) => method)).toEqual(["PUT"]);
  });

  test("the losses and claims page sends one PUT", async ({ page }) => {
    await openPage(page, "lossesAndClaims.html", "window.putLossesAndClaims = heldRequest;", { scripts: [serveHmrcWrite] });
    await page.evaluate(() => {
      document.getElementById("loadCriteriaForm").style.display = "none";
      document.getElementById("lossesEditForm").style.display = "block";
    });
    await page.locator("#currentYearLosses").fill("1500");

    await pressTwice(page, "saveBtn");

    await expectOneRequestThenTheButtonBack(page, "saveBtn");
  });

  test("the tax liability adjustments page sends one PUT", async ({ page }) => {
    await openPage(page, "taxLiabilityAdjustments.html", "window.putTaxLiabilityAdjustments = heldRequest;", {
      scripts: [serveHmrcWrite],
    });
    await page.evaluate(() => {
      document.getElementById("loadCriteriaForm").style.display = "none";
      document.getElementById("adjustmentsEditForm").style.display = "block";
    });
    await page.locator("#incomeTax").fill("420");

    await pressTwice(page, "saveBtn");

    await expectOneRequestThenTheButtonBack(page, "saveBtn");
  });
});

test.describe("a second press of Calculate on the tax calculation page", () => {
  test("asks HMRC for one calculation", async ({ page }) => {
    await openPage(page, "taxCalculation.html", "", { scripts: [serveHmrcFieldTableAssets, serveHmrcWrite] });
    await page.evaluate(() => {
      window.formErrors = { requireFields: () => true };
      window.triggerCalculation = heldRequest;
    });
    await page.locator("#nino").fill("AB123456C");
    await page.locator("#calculationType").selectOption("in-year");

    // The second press goes through the form, which a disabled button does not stop.
    await page.evaluate(() => {
      const form = document.getElementById("itsaCalculationTriggerForm");
      document.getElementById("triggerBtn").click();
      form.requestSubmit();
    });

    await expectOneRequestThenTheButtonBack(page, "triggerBtn");
  });
});
