// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/ukPropertyPeriodResult.browser.test.js
// The UK property quarterly update result names the period, the business, the figures sent, HMRC's
// references and the stored receipt; a figure or reference HMRC did not give gets no row.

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

test.describe("ITSA UK property period - result", () => {
  let periodHtmlContent;

  test.beforeAll(async () => {
    periodHtmlContent = fs.readFileSync(path.join(process.cwd(), "web/public/hmrc/itsa/ukPropertyPeriod.html"), "utf-8");
  });

  async function openPage(page) {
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
    await page.route("**/hmrc/itsa/ukPropertyPeriod.html", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: periodHtmlContent }),
    );
    await page.route("**/*.css", (route) => route.fulfill({ status: 200, contentType: "text/css", body: "" }));
    await page.goto("http://localhost:3000/hmrc/itsa/ukPropertyPeriod.html", { waitUntil: "domcontentloaded" });
    await delay(200);
  }

  const SENT = {
    nino: "AA123456A",
    businessId: "XPIS12345678901",
    taxYear: "2024-25",
    fromDate: "2024-04-06",
    toDate: "2024-07-05",
    ukNonFhlProperty: {
      income: { periodAmount: 3600, otherIncome: 0, premiumsOfLeaseGrant: 500, rentARoom: { rentsReceived: 100 } },
      expenses: { repairsAndMaintenance: 400, other: 125.5, residentialFinancialCostsCarriedForward: 900 },
    },
  };

  test("names the period, the business, the figures, HMRC's references and the receipt", async ({ page }) => {
    await openPage(page);
    await page.evaluate(
      (sent) =>
        window.displayResult(
          {
            model: "dated",
            submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c",
            correlationId: "c75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42",
            receiptId: "2024-07-20T10:00:00.000Z-XPIS12345678901-2024-25",
          },
          sent,
        ),
      SENT,
    );

    const panel = page.locator("#ukPropertyPeriodResults");
    await expect(panel).toBeVisible();
    await expect(panel.locator("h3")).toHaveText("Quarterly update filed");
    await expect(panel.locator("h3")).toBeFocused();
    await expect(panel).toContainText("FiledUK property quarterly update");
    await expect(panel).toContainText("Period6 April 2024 to 5 July 2024");
    await expect(panel).toContainText("Business IDXPIS12345678901");
    await expect(panel).toContainText("HMRC submission ID4557ecb5-fd32-48cc-81f5-e6acd1099f3c");
    await expect(panel).toContainText("HMRC referencec75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42");
    await expect(panel).toContainText("Rental income£3,600.00");
    await expect(panel).toContainText("Other property income£0.00");
    await expect(panel).toContainText("Premiums for the grant of a lease£500.00");
    await expect(panel).toContainText("Rent a room: rents received£100.00");
    await expect(panel).toContainText("Expenses£525.50");
    await expect(panel.locator("a.filing-result-receipt")).toHaveAttribute(
      "href",
      "../receipt/receipts.html?receipt=2024-07-20T10%3A00%3A00.000Z-XPIS12345678901-2024-25.json",
    );
  });

  test("a cumulative result with no submission ID and no reference leaves those rows out, never blank", async ({ page }) => {
    await openPage(page);
    await page.evaluate(() =>
      window.displayResult(
        { model: "cumulative", correlationId: null },
        {
          nino: "AA123456A",
          businessId: "XPIS12345678901",
          taxYear: "2025-26",
          toDate: "2025-10-05",
          income: { periodAmount: 7200 },
          expenses: { consolidatedExpenses: 1000 },
        },
      ),
    );

    const panel = page.locator("#ukPropertyPeriodResults");
    await expect(panel).toContainText("FiledUK property figures for the tax year so far");
    await expect(panel).toContainText("PeriodUp to 5 October 2025");
    await expect(panel).toContainText("Tax year6 April 2025 to 5 April 2026");
    await expect(panel).toContainText("Expenses£1,000.00");
    await expect(panel).not.toContainText("Other property income");
    await expect(panel).not.toContainText("HMRC submission ID");
    await expect(panel).not.toContainText("HMRC reference");
    await expect(panel.locator("a.filing-result-receipt")).toHaveCount(0);
  });
});
