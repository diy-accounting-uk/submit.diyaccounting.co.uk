// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/ukPropertyAnnualFields.browser.test.js
// The UK property annual submission: its adjustments and allowances fill only from HMRC or from the
// person's records, and the claims stay typed.

import { test, expect } from "@playwright/test";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { fileFromCheckPage, fillFromLandlordBook, openSignedInPage } from "./ukPropertyBooks.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const ANNUAL_API = "/api/v1/hmrc/itsa/uk-property/annual";
const FIGURES = {
  "adjustments.balancingCharge": 40,
  "adjustments.privateUseAdjustment": 120,
  "allowances.annualInvestmentAllowance": 1800,
  "allowances.costOfReplacingDomesticItems": 640,
};

async function openForm(page, ukProperty) {
  const sent = await openSignedInPage(page, "ukPropertyAnnualSubmission.html", { answers: { [ANNUAL_API]: { ukProperty } } });
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XPIS12345678901");
  await page.locator("#taxYear").selectOption("2025-26");
  await page.locator("#loadBtn").click();
  await expect(page.locator("#annualEditForm")).toBeVisible({ timeout: 20_000 });
  return sent;
}

test("the figures of the book show read-only, refuse typing and are the ones sent", async ({ page }) => {
  const sent = await openForm(page, {});
  await expect(page.locator("#balancingCharge")).toBeHidden();
  await fillFromLandlordBook(page, { figures: FIGURES, day: "2025-05-01" });

  for (const id of ["balancingCharge", "privateUseAdjustment", "annualInvestmentAllowance", "costOfReplacingDomesticItems"]) {
    await expect(page.locator(`#${id}`), id).not.toBeEditable();
  }
  await page.locator("#balancingCharge").focus();
  await page.keyboard.type("9");
  await expect(page.locator("#balancingCharge")).toHaveValue("40.00");
  await expect(page.locator("#zeroEmissionsCarAllowance")).toBeHidden();
  await page.screenshot({ path: "target/browser-test-results/uk-property-annual-filled.png", fullPage: true });

  await page.locator("#saveBtn").click();
  await fileFromCheckPage(page);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].body.adjustments).toMatchObject({ balancingCharge: 40, privateUseAdjustment: 120 });
  expect(sent[0].body.allowances).toMatchObject({ annualInvestmentAllowance: 1800, costOfReplacingDomesticItems: 640 });
});

test("the book's figures replace the ones HMRC holds", async ({ page }) => {
  await openForm(page, { adjustments: { balancingCharge: 5, businessPremisesRenovationAllowanceBalancingCharges: 7 } });
  await expect(page.locator("#recordsSourceLine")).toContainText("These are the figures HMRC holds");
  await expect(page.locator("#balancingCharge")).toHaveValue("5.00");

  await fillFromLandlordBook(page, { figures: FIGURES, day: "2025-05-01" });
  await expect(page.locator("#balancingCharge")).toHaveValue("40.00");
  await expect(page.locator("#businessPremisesRenovationAllowanceBalancingCharges")).toHaveValue("");
});

test("a claim for the property income allowance is typed, and leaves the private use adjustment out", async ({ page }) => {
  const sent = await openForm(page, {});
  await page.locator("#allowanceTypePropertyIncome").check();
  await page.locator("#propertyIncomeAllowance").fill("1000");
  await fillFromLandlordBook(page, { figures: FIGURES, day: "2025-05-01" });

  await page.locator("#saveBtn").click();
  await fileFromCheckPage(page);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].body.allowances).toEqual({ propertyIncomeAllowance: 1000 });
  expect(sent[0].body.adjustments.balancingCharge).toBe(40);
  expect(sent[0].body.adjustments).not.toHaveProperty("privateUseAdjustment");
});

for (const { held, ukProperty } of [
  { held: "no figure", ukProperty: {} },
  { held: "a figure", ukProperty: { allowances: { costOfReplacingDomesticItems: 640 } } },
]) {
  test(`a typed itemised claim waits for the records when HMRC holds ${held}`, async ({ page }) => {
    const sent = await openForm(page, ukProperty);
    await page.locator("#allowanceTypeItemised").check();
    await page.locator("#sba-add").click();
    await page.locator("#sba-1-amount").fill("90");
    await page.locator("#sba-1-buildingName").fill("Zone block");
    await page.locator("#sba-1-postcode").fill("LS1 1AA");
    await page.locator("#saveBtn").click();
    await expect(page.locator(".error-summary")).toContainText("Fill the figures from your records: choose your DIYA-GL book");
    expect(sent).toEqual([]);

    await fillFromLandlordBook(page, { figures: FIGURES, day: "2025-05-01" });
    await expect(page.locator(".error-summary")).toHaveCount(0);
    await page.locator("#saveBtn").click();
    await fileFromCheckPage(page);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].body.allowances.structuredBuildingAllowance[0].amount).toBe(90);
  });
}
