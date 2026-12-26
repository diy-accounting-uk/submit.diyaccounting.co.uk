// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/ukPropertyAnnualSent.browser.test.js
// The annual submission: what HMRC must get, worked out by hand, beside what the page sends.

import { test, expect } from "@playwright/test";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { openSignedInPage } from "./ukPropertyBooks.js";
import {
  ANNUAL_API,
  annualBody,
  bookFile,
  cardLine,
  choose,
  cost,
  fill,
  journal,
  press,
  rent,
  vatRegistered,
} from "./ukPropertyHmrcBodies.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const FACTS = { nonResidentLandlord: false, rentARoom: { jointlyLet: false } };

async function openAnnual(page, ukProperty = {}, taxYear = "2025-26") {
  const sent = await openSignedInPage(page, "ukPropertyAnnualSubmission.html", { answers: { [ANNUAL_API]: { ukProperty } } });
  await page.locator("#nino").fill("QQ123456C");
  await page.locator("#businessId").fill("XPIS12345678901");
  await page.locator("#taxYear").selectOption(taxYear);
  await page.locator("#loadBtn").click();
  await expect(page.locator("#annualEditForm")).toBeVisible({ timeout: 20_000 });
  return sent;
}
const save = (page, sent) => press(page, sent, "#saveBtn");
// Private use £120, a balancing charge of £40, domestic items £640, plant £1,800 and an electric car £9,000.
const year = [
  rent("2025-05-01", 1000),
  rent("2026-04-05", 120, { account: "uk-property-private-use-adjustment" }),
  rent("2025-04-06", 40, { account: "uk-property-balancing-charge" }),
  cost("2025-09-12", "uk-property-replacing-domestic-items", 768, { taxCode: "S", taxRate: 0.2 }),
  cost("2025-09-12", "uk-property-plant-and-machinery", 1800),
  cost("2025-09-12", "uk-property-zero-emission-cars", 9000),
  cost("2026-04-06", "uk-property-replacing-domestic-items", 55),
];

test("the year's allowances and adjustments, net of VAT, and nothing of the next year", async ({ page }) => {
  const sent = await openAnnual(page);
  await fill(page, bookFile(year, { set: vatRegistered }));
  expect(annualBody(await save(page, sent)).ukProperty).toEqual({
    adjustments: { balancingCharge: 40, privateUseAdjustment: 120, ...FACTS },
    allowances: { annualInvestmentAllowance: 1800, costOfReplacingDomesticItems: 640, zeroEmissionsCarAllowance: 9000 },
  });
});

test("the property income allowance, chosen after the fill, says that the private use figure on the page is not sent", async ({ page }) => {
  const sent = await openAnnual(page);
  await fill(page, bookFile(year, { set: vatRegistered }));
  await page.locator("#allowanceTypePropertyIncome").check();
  await page.locator("#propertyIncomeAllowance").fill("1000");
  const shown = await page.locator("#privateUseAdjustment").isVisible();
  const body = annualBody(await save(page, sent)).ukProperty;
  expect(body.allowances).toEqual({ propertyIncomeAllowance: 1000 });
  const near = await page.locator(".form-group:has(#privateUseAdjustment)").last().innerText();
  expect(shown && !/it is left out when you claim/i.test(near)).toBe(false);
});

test("itemised allowances chosen after a fill beside the property income allowance send the book's allowances", async ({ page }) => {
  const sent = await openAnnual(page, { allowances: { propertyIncomeAllowance: 1000 } });
  await choose(page, bookFile(year, { set: vatRegistered }));
  expect(await cardLine(page)).toContain("Choose Itemised allowances to send these in its place");
  await expect(page.locator("#recordsSourceLine")).toContainText("marlow.json");
  await page.locator("#allowanceTypeItemised").check();
  const write = await save(page, sent);
  expect(annualBody(write).ukProperty.allowances).toEqual({
    annualInvestmentAllowance: 1800,
    costOfReplacingDomesticItems: 640,
    zeroEmissionsCarAllowance: 9000,
  });
});

test("a figure taken out of the book since the last save is not sent again from HMRC's copy", async ({ page }) => {
  const sent = await openAnnual(page, { allowances: { costOfReplacingDomesticItems: 640 } });
  await choose(page, bookFile([rent("2025-05-01", 1000)]));
  expect(await cardLine(page)).toContain("has no allowance and no adjustment for 2025-26, so the form holds none");
  await expect(page.locator("#recordsHeldByHmrc")).toContainText("Cost of replacing domestic items (UK property box 36): £640.00");
  const write = await save(page, sent);
  expect(annualBody(write).ukProperty.allowances?.costOfReplacingDomesticItems).toBeUndefined();
});

test("claims that HMRC holds and no book can give stay when the book fills", async ({ page }) => {
  const claim = {
    amount: 3000.3,
    firstYear: { qualifyingDate: "2025-04-12", qualifyingAmountExpenditure: 5000 },
    building: { name: "Mill", postcode: "GF49JH" },
  };
  const sent = await openAnnual(page, {
    adjustments: { nonResidentLandlord: true, rentARoom: { jointlyLet: true } },
    allowances: { structuredBuildingAllowance: [claim], annualInvestmentAllowance: 5 },
  });
  await fill(page, bookFile(year, { set: vatRegistered }));
  const body = annualBody(await save(page, sent)).ukProperty;
  expect(body.adjustments).toMatchObject({ nonResidentLandlord: true, rentARoom: { jointlyLet: true } });
  expect(body.allowances).toMatchObject({ annualInvestmentAllowance: 1800, structuredBuildingAllowance: [claim] });
});

test("no allowance chosen after the fill: the allowances on the page are not sent, and the page says so", async ({ page }) => {
  const sent = await openAnnual(page);
  await fill(page, bookFile(year, { set: vatRegistered }));
  await page.locator("#allowanceTypeNone").check();
  const shown = await page.locator("#annualInvestmentAllowance").isVisible();
  const body = annualBody(await save(page, sent)).ukProperty;
  expect(shown).toBe(false);
  expect(body.allowances).toBeUndefined();
});

test("a private use adjustment made as a year-end journal reaches the annual submission", async ({ page }) => {
  const sent = await openAnnual(page);
  await fill(
    page,
    bookFile([
      rent("2025-05-01", 1000),
      cost("2025-09-12", "uk-property-replacing-domestic-items", 640),
      journal("2026-04-05", "uk-property-private-use-adjustment", "C", 120),
      journal("2026-04-05", "uk-property-rent-rates-insurance-and-ground-rents", "C", 120),
    ]),
  );
  const body = annualBody(await save(page, sent)).ukProperty;
  expect(body.adjustments.privateUseAdjustment).toBe(120);
});

test("a credit note over the cost gives no allowance under nil, and the entry is named", async ({ page }) => {
  const sent = await openAnnual(page, { allowances: { costOfReplacingDomesticItems: 640 } });
  const creditNote = cost("2025-09-12", "uk-property-replacing-domestic-items", 100, {
    documentType: "credit-note",
    documentReference: "CN-7",
  });
  await choose(page, bookFile([rent("2025-09-12", 40, { account: "uk-property-balancing-charge" }), creditNote]));
  const line = await cardLine(page);
  expect(line).toContain("Cost of replacing domestic items comes to -£100.00");
  expect(line).toContain("for CN-7 of 12 September 2025");
  expect(await save(page, sent)).toBeNull();
});

test("a book of another year fills nothing on the annual page", async ({ page }) => {
  await openAnnual(page);
  await choose(page, bookFile([cost("2024-09-12", "uk-property-replacing-domestic-items", 640)], { yearEnd: "2025-04-05" }));
  expect(await cardLine(page)).toContain("carries no allowances and no adjustments for 2025-26. Nothing imported.");
  await expect(page.locator("#recordsSourceLine")).toHaveCount(0);
});

test("a proposed or cancelled purchase is in no allowance", async ({ page }) => {
  const sent = await openAnnual(page);
  await fill(
    page,
    bookFile([
      cost("2025-09-12", "uk-property-replacing-domestic-items", 640),
      cost("2025-09-12", "uk-property-replacing-domestic-items", 1000, { postingStatus: "proposed" }),
      cost("2025-09-12", "uk-property-plant-and-machinery", 700, { postingStatus: "cancelled" }),
    ]),
  );
  expect(annualBody(await save(page, sent)).ukProperty.allowances).toEqual({ costOfReplacingDomesticItems: 640 });
});
