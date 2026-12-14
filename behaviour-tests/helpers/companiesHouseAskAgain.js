// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/helpers/companiesHouseAskAgain.js
// A Companies House page asks for a filing's status once and leaves a pending filing to the
// scheduled presenter poll. The simulator answers a filing's first status poll PENDING, as
// Companies House does before it has checked the filing, so a journey that wants the outcome on
// the page asks once more with the page's own button.

import { expect } from "@playwright/test";

/**
 * Wait for the outcome or the ask-again button; when the button shows, click it once.
 * @param {import("@playwright/test").Page} page
 * @param {import("@playwright/test").Locator} outcome - the settled outcome the journey waits for
 * @param {string} buttonSelector - the page's ask-again button (#checkAgainBtn, #waitForCompaniesHouseBtn)
 * @param {number} timeout - milliseconds to wait for either
 */
export async function askCompaniesHouseAgainWhilePending(page, outcome, buttonSelector, timeout) {
  const askAgain = page.locator(buttonSelector);
  // A poll on visibility: or().first() resolves to the first match in the page, which can be a hidden outcome view.
  await expect.poll(async () => (await outcome.isVisible()) || (await askAgain.isVisible()), { timeout }).toBe(true);
  // The Company Tax Return page shows its wait button before its one poll answers; a click then
  // starts a new wait in place of the poll in flight. The spinner shows until that poll answers.
  const spinner = page.locator("#loadingSpinner");
  if ((await spinner.count()) > 0) await expect(spinner).toBeHidden({ timeout });
  // A send in flight keeps the button disabled until it ends, and may settle the outcome itself.
  await expect
    .poll(async () => (await outcome.isVisible()) || ((await askAgain.isVisible()) && (await askAgain.isEnabled())), { timeout })
    .toBe(true);
  if (await outcome.isVisible()) return;
  await askAgain.click();
}
