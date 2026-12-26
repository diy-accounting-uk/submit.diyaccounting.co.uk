// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyFormAllowances.browser.test.js
// The capital allowances in the Company Tax Return from a DIYA-GL book's asset lines and register, worked by hand.

import { test, expect } from "@playwright/test";
import { bookFile, cost, fill, journal, open, returnSent, sale, sold } from "./companyBook.js";

const VAN = { assetID: "A-1", class: "motorVehicles", description: "Vehicle" };
const register = (asset) => (book) => {
  book.fixedAssets = [{ ...VAN, ...asset }];
  book.accounts.assets = { "motor-vehicles": { "accountMainDescription": "Motor vehicles", "diya-gl:accountClass": "asset" } };
  book.accounts.sales["fixed-asset-sales"] ??= { "accountMainDescription": "Fixed asset disposals", "diya-gl:accountClass": "income" };
};
const bought = (amount) => cost("2025-06-01", "fixed-asset-purchases", amount, { "diya-gl:assetID": "A-1" });
// A van bought for £5,000, £1,000 of it written off, with £3,000 left for tax.
const held = { cost: 5000, accumulatedDepreciation: 1000, taxWrittenDownValue: 3000 };
const OB = { documentReference: "OB-001" };
const heldLines = [
  journal("2025-04-01", "motor-vehicles", "D", 5000, OB),
  journal("2025-04-01", "motor-vehicles", "C", 1000, OB),
  journal("2025-04-01", "retained-earnings", "C", 4000, OB),
];
const turnover = sale("2025-05-01", 100000);

async function boxesOf(page, lines, asset) {
  const previews = await open(page, "tax");
  await fill(page, bookFile(lines, { set: register(asset) }));
  const { boxes, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  return boxes;
}

test("equipment of £20,000 goes in boxes 690 and 705", async ({ page }) => {
  const boxes = await boxesOf(page, [turnover, bought(20000)], { class: "plantMachinery", cost: 20000, acquiredDate: "2025-06-01" });
  expect([boxes[690], boxes[705], boxes[155]]).toEqual([20000, 20000, 80000]);
});

test("a car of £20,000 gets 18%", async ({ page }) => {
  const boxes = await boxesOf(page, [turnover, bought(20000)], { cost: 20000, car: true, acquiredDate: "2025-06-01" });
  expect([boxes[690], boxes[705], boxes[155]]).toEqual([undefined, 3600, 96400]);
});

test("a car in the special rate pool gets 6%, in box 695", async ({ page }) => {
  const asset = { cost: 20000, car: true, capitalAllowancePool: "special", acquiredDate: "2025-06-01" };
  const boxes = await boxesOf(page, [turnover, bought(20000)], asset);
  expect([boxes[695], boxes[705], boxes[155]]).toEqual([1200, undefined, 98800]);
});

test("a van held from last year gets 18% of what is left", async ({ page }) => {
  const boxes = await boxesOf(page, [turnover, ...heldLines], held);
  expect([boxes[705], boxes[155]]).toEqual([540, 99460]);
});

test("a van sold at a loss: the loss in the accounts is not deducted as well as the allowance", async ({ page }) => {
  // The pool of £3,000 less £1,000 gives 18% of £2,000. Trading profit £100,000 - £360.
  const asset = { ...held, disposedDate: "2025-09-01", disposalProceeds: 1000 };
  const boxes = await boxesOf(
    page,
    [turnover, ...heldLines, sold("2025-09-01", "fixed-asset-sales", 1000, { "diya-gl:assetID": "A-1" })],
    asset,
  );
  // With no other asset in the pool and the trade going on, there is no balancing allowance.
  expect(boxes[155]).toBe(99640);
});

test("a van sold at a gain: the gain in the accounts is not taxed as well as the balancing charge", async ({ page }) => {
  // The pool of £3,000 less £3,500 gives a charge of £500. Trading profit £100,000 + £500.
  const asset = { ...held, disposedDate: "2025-09-01", disposalProceeds: 3500 };
  const boxes = await boxesOf(
    page,
    [turnover, ...heldLines, sold("2025-09-01", "fixed-asset-sales", 3500, { "diya-gl:assetID": "A-1" })],
    asset,
  );
  expect([boxes[710], boxes[155]]).toEqual([500, 100500]);
});

test("a year across 1 April 2026 takes the blended rate of 17.01%", async ({ page }) => {
  // 274 of 365 days at 18% and 91 at 14%.
  const previews = await open(page, "tax");
  const lines = [turnover, ...heldLines].map((entry) => ({ ...entry, postingDate: "2025-07-01" }));
  await fill(page, bookFile(lines, { yearEnd: "2026-06-30", set: register(held) }));
  const { boxes, problems } = await returnSent(page, previews, { regime: "small" });
  expect(problems).toBeUndefined();
  expect(boxes[705]).toBe(510);
});
