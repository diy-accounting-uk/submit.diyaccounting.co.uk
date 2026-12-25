// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaQuarterlyReceipts.browser.test.js
// The receipts page draws a quarterly update as the person's copy, with every amount on a phone, and says so when an
// earlier receipt kept no figures.

import fs from "fs";
import path from "path";
import { expect, test } from "@playwright/test";
import { openForeignPage } from "./foreignPropertyBooks.js";

const SCREENSHOT_DIR = path.join(process.cwd(), "target/browser-test-results/itsa-quarterly-receipts");
const NAME = "2025-07-20T10:00:00.000Z-2025-26.json";
const COMMON = {
  businessId: "XAIS12345678910",
  taxYear: "2025-26",
  model: "cumulative",
  correlationId: "c75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42",
  receiptPeriod: { start: "2025-04-06", end: "2025-07-05" },
};
const SELF_EMPLOYMENT = {
  ...COMMON,
  receiptKind: "itsa-period-self-employment",
  periodDates: { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" },
  periodIncome: { turnover: 14850, other: 120 },
  periodExpenses: { costOfGoods: 3912.4, carVanTravelExpenses: 688.15 },
  periodDisallowableExpenses: { carVanTravelExpensesDisallowable: 137.63 },
  notRefunds: 2,
};
const UK_PROPERTY = {
  ...COMMON,
  receiptKind: "itsa-period-uk-property",
  fromDate: "2025-04-06",
  toDate: "2025-07-05",
  ukProperty: {
    income: { periodAmount: 4350, rentARoom: { rentsReceived: 900 } },
    expenses: { repairsAndMaintenance: 412.5, residentialFinancialCost: 640, rentARoom: { amountClaimed: 900 } },
  },
};

async function openReceipt(page, receipt, { welsh = false, width = 390 } = {}) {
  await page.setViewportSize({ width, height: 900 });
  await openForeignPage(page, `../receipt/receipts.html?receipt=${encodeURIComponent(NAME)}`, {
    welsh,
    answers: { [`/api/v1/hmrc/receipt/${encodeURIComponent(NAME)}`]: receipt },
  });
  await expect(page.locator("#receiptDisplay")).toBeVisible();
}

async function shoot(page, name) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}.png`), fullPage: true });
}

const copy = (page) => page.locator("#receiptContent");

async function expectAmountInView(page, id, text) {
  const amount = page.locator(`#${id}`);
  await expect(amount).toHaveText(text);
  const { x, width } = await amount.boundingBox();
  expect(x + width).toBeLessThanOrEqual(page.viewportSize().width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

test("a self-employment receipt shows the figures sent and the answer about refunds", async ({ page }) => {
  await openReceipt(page, SELF_EMPLOYMENT);
  await expect(copy(page)).toContainText("Accepted by HMRC");
  await expectAmountInView(page, "period-income-turnover", "14,850.00");
  await expectAmountInView(page, "period-disallowable-carVanTravelExpenses", "137.63");
  await expect(copy(page)).toContainText("Entries you checked");
  await expect(copy(page)).not.toContainText("cumulative");
  await shoot(page, "self-employment-en-390");
});

test("a UK property receipt shows the figures sent", async ({ page }) => {
  await openReceipt(page, UK_PROPERTY);
  await expectAmountInView(page, "period-income-periodAmount", "4,350.00");
  await expectAmountInView(page, "period-expenses-repairsAndMaintenance", "412.50");
  await expect(copy(page)).toContainText("Rent a room: rents received");
  expect(await copy(page).innerText()).not.toMatch(/undefined|NaN|\[object/);
  await shoot(page, "uk-property-en-390");
});

test("both receipts read in Welsh at the narrowest width", async ({ page }) => {
  await openReceipt(page, SELF_EMPLOYMENT, { welsh: true, width: 320 });
  await expect(copy(page)).toContainText("Dyma’r ffigurau a anfonwyd gennych");
  await expectAmountInView(page, "period-income-turnover", "14,850.00");
  await shoot(page, "self-employment-cy-320");
  await openReceipt(page, UK_PROPERTY, { welsh: true, width: 320 });
  await expectAmountInView(page, "period-income-periodAmount", "4,350.00");
  await shoot(page, "uk-property-cy-320");
});

test("an earlier receipt says that it kept no figures, and links what HMRC holds", async ({ page }) => {
  await openReceipt(page, { model: "cumulative", receiptKind: "itsa-period-uk-property" });
  const note = page.locator("#receiptKeptNoFigures");
  await expect(note).toContainText("HMRC accepted this update. This receipt kept no figures.");
  await expect(note.getByRole("link")).toHaveAttribute("href", "../itsa/ukPropertyPeriodView.html");
  await expect(copy(page)).not.toContainText("cumulative");
  const name = await copy(page).locator('[data-hmrc-field="receiptName"] td').boundingBox();
  expect(name.x + name.width).toBeLessThanOrEqual(390);
  await shoot(page, "kept-no-figures-en-390");
});
