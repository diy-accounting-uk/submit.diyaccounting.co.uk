// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaAmendResult.browser.test.js
// The self-employment and UK property amend results name the business, the period amended, the figures
// sent, HMRC's references and the stored receipt; a figure or reference HMRC did not give gets no row.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import {
  serveItsaPageScripts,
  serveCarriedIdentifiers,
  serveSelfEmploymentExpenses,
  serveItsaSubmissionModel,
} from "./hmrcFieldTableAssets.js";

async function openPage(page, fileName) {
  const html = fs.readFileSync(path.join(process.cwd(), "web/public/hmrc/itsa", fileName), "utf-8");
  await page.route("**/*.js", async (route) => {
    if (route.request().resourceType() === "script") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    } else {
      await route.continue();
    }
  });
  await serveItsaPageScripts(page);
  await serveCarriedIdentifiers(page);
  await serveSelfEmploymentExpenses(page);
  await serveItsaSubmissionModel(page);

  // Served at its own address, so the page's import() of the result panel resolves.
  await page.route(`**/hmrc/itsa/${fileName}`, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
  await page.route("**/*.css", (route) => route.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.goto(`http://localhost:3000/hmrc/itsa/${fileName}`, { waitUntil: "domcontentloaded" });
  await delay(200);
}

test.describe("ITSA amend results", () => {
  test("the self-employment amendment names the period ID amended, the figures and HMRC's reference", async ({ page }) => {
    await openPage(page, "selfEmploymentPeriodAmend.html");
    await page.evaluate(() =>
      window.displayResult(
        {
          periodIncome: { turnover: 6000 },
          correlationId: "c75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42",
          receiptId: "2024-08-01T09:00:00.000Z-2024-04-06_2024-07-05",
        },
        {
          nino: "AA123456A",
          businessId: "XAIS12345678901",
          taxYear: "2024-25",
          periodId: "2024-04-06_2024-07-05",
          periodIncome: { turnover: 6000, other: 25 },
          periodExpenses: { costOfGoods: 1200, otherExpenses: 300 },
        },
      ),
    );

    const panel = page.locator("#periodAmendResults");
    await expect(panel).toBeVisible();
    await expect(panel.locator("h3")).toHaveText("Period summary amended");
    await expect(panel.locator("h3")).toBeFocused();
    await expect(panel).toContainText("FiledSelf-employment period summary, amended");
    await expect(panel).toContainText("Tax year6 April 2024 to 5 April 2025");
    await expect(panel).toContainText("HMRC period ID2024-04-06_2024-07-05");
    await expect(panel).toContainText("HMRC referencec75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42");
    await expect(panel).toContainText("Turnover£6,000.00");
    await expect(panel).toContainText("Expenses£1,500.00");
    await expect(panel).not.toContainText("HMRC has accepted the amendment");
    await expect(panel.locator("a.filing-result-receipt")).toHaveAttribute(
      "href",
      "../receipt/receipts.html?receipt=2024-08-01T09%3A00%3A00.000Z-2024-04-06_2024-07-05.json",
    );
  });

  test("a cumulative self-employment amendment leaves out the period ID and a reference HMRC did not give", async ({ page }) => {
    await openPage(page, "selfEmploymentPeriodAmend.html");
    await page.evaluate(() =>
      window.displayResult(
        { model: "cumulative", correlationId: null },
        { nino: "AA123456A", businessId: "XAIS12345678901", taxYear: "2025-26", periodIncome: { turnover: 9000 } },
      ),
    );

    const panel = page.locator("#periodAmendResults");
    await expect(panel).toContainText("FiledSelf-employment figures for the tax year so far");
    await expect(panel).toContainText("Tax year6 April 2025 to 5 April 2026");
    await expect(panel).toContainText("Turnover£9,000.00");
    await expect(panel).not.toContainText("HMRC period ID");
    await expect(panel).not.toContainText("HMRC reference");
    await expect(panel).not.toContainText("Expenses");
    await expect(panel.locator("a.filing-result-receipt")).toHaveCount(0);
  });

  test("the UK property amendment names the submission ID amended and only the figures sent", async ({ page }) => {
    await openPage(page, "ukPropertyPeriodAmend.html");
    await page.evaluate(() =>
      window.displayResult(
        { correlationId: "a1b2c3d4-0000-4000-8000-000000000001", receiptId: "2024-08-01T09:00:00.000Z-uk" },
        {
          nino: "AA123456A",
          businessId: "XPIS12345678901",
          taxYear: "2024-25",
          submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c",
          ukNonFhlProperty: { income: { periodAmount: 3900, premiumsOfLeaseGrant: 500 }, expenses: {} },
        },
      ),
    );

    const panel = page.locator("#periodAmendResults");
    await expect(panel.locator("h3")).toHaveText("Period summary amended");
    await expect(panel).toContainText("FiledUK property period summary, amended");
    await expect(panel).toContainText("HMRC submission ID4557ecb5-fd32-48cc-81f5-e6acd1099f3c");
    await expect(panel).toContainText("HMRC referencea1b2c3d4-0000-4000-8000-000000000001");
    await expect(panel).toContainText("Rental income£3,900.00");
    await expect(panel).toContainText("Premiums for the grant of a lease£500.00");
    await expect(panel).not.toContainText("Expenses");
    await expect(panel).not.toContainText("Other property income");
    await expect(panel.locator("a.filing-result-receipt")).toHaveAttribute(
      "href",
      "../receipt/receipts.html?receipt=2024-08-01T09%3A00%3A00.000Z-uk.json",
    );
  });
});
