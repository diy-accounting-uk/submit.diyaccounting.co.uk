// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaReload.browser.test.js
// An Income Tax page that is reloaded while its request is on its way to HMRC: the page that comes
// back says that HMRC may have it, and does not send it again.

import path from "path";
import { test, expect } from "@playwright/test";
import { serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";

const SCREENSHOT_DIR = path.join(process.cwd(), "target/screenshots/filing-reload");
const BUSINESS = { nino: "QQ123456C", businessId: "XAIS12345678901", taxYear: "2024-25" };
const SUBMISSION_ID = "4557ecb5-fd32-48cc-81f5-e6acd1099f3c";
const PROPERTY = { ukNonFhlProperty: { income: { periodAmount: 1000 }, expenses: {} } };
const TRIGGER = {
  taxYear: BUSINESS.taxYear,
  triggerDetails: { ...BUSINESS, accountingPeriodStartDate: "2024-04-06", accountingPeriodEndDate: "2025-04-05" },
};
const ADJUST = { adjustDetails: { ...BUSINESS, calculationId: SUBMISSION_ID, zeroAdjustments: true } };
const SUMMARY_FILES_NOTHING = "This request files nothing, so you can make it again.";
const ONE_ADJUSTMENT = "HMRC takes one adjustment to a summary and refuses a second, so you can send it again.";
const SHOWN_IN_RECEIPTS = "If HMRC takes it after this page stops waiting, your receipts show it.";

// Each request that a page holds while the person signs in to HMRC, and sends when they come back.
const REQUESTS = [
  {
    pageName: "selfEmploymentPeriod",
    pendingKey: "pendingSelfEmploymentPeriodRequest",
    pending: {
      periodData: {
        ...BUSINESS,
        periodStartDate: "2024-04-06",
        periodEndDate: "2024-07-05",
        periodIncome: { turnover: 1000, other: 0 },
        periodExpenses: {},
        periodDisallowableExpenses: {},
      },
    },
  },
  {
    pageName: "selfEmploymentPeriodAmend",
    pendingKey: "pendingSelfEmploymentPeriodAmendRequest",
    pending: {
      amendData: { ...BUSINESS, periodId: "2024-04-06_2024-07-05", periodIncome: { turnover: 1000, other: 0 }, periodExpenses: {} },
    },
  },
  {
    pageName: "ukPropertyPeriod",
    pendingKey: "pendingUkPropertyPeriodRequest",
    pending: { periodData: { ...BUSINESS, fromDate: "2024-04-06", toDate: "2024-07-05", ...PROPERTY } },
  },
  {
    pageName: "ukPropertyPeriodAmend",
    pendingKey: "pendingUkPropertyPeriodAmendRequest",
    pending: { amendData: { ...BUSINESS, submissionId: SUBMISSION_ID, ...PROPERTY } },
  },
  { pageName: "adjustments", step: "summary", pendingKey: "pendingBsasTriggerRequest", pending: TRIGGER, shownIn: SUMMARY_FILES_NOTHING },
  { pageName: "adjustments", step: "adjustment", pendingKey: "pendingBsasAdjustRequest", pending: ADJUST, shownIn: ONE_ADJUSTMENT },
  {
    pageName: "ukPropertyAdjustments",
    step: "summary",
    pendingKey: "pendingUkPropertyBsasTriggerRequest",
    pending: TRIGGER,
    shownIn: SUMMARY_FILES_NOTHING,
  },
  {
    pageName: "ukPropertyAdjustments",
    step: "adjustment",
    pendingKey: "pendingUkPropertyBsasAdjustRequest",
    pending: ADJUST,
    shownIn: ONE_ADJUSTMENT,
  },
  {
    pageName: "foreignPropertyDetails",
    pendingKey: "pendingForeignPropertyDetailsRequest",
    pending: { action: "save", criteria: BUSINESS, property: { propertyName: "Casa Verde", countryCode: "ESP" } },
    shownIn: "A property has no receipt. Load your properties again: the list shows it when HMRC has it.",
  },
];

for (const { pageName, step, pendingKey, pending, shownIn = SHOWN_IN_RECEIPTS } of REQUESTS) {
  for (const moment of ["before the first answer", "during the wait"]) {
    test(`${pageName}${step ? `, the ${step}` : ""}: a reload ${moment} says that HMRC may have it and sends nothing more`, async ({
      page,
    }) => {
      await serveRealSite(page, {
        signedIn: true,
        apiHandler: (url) =>
          url.pathname === "/api/v1/bundle"
            ? { bundles: [{ bundleId: "resident-pro", allocated: true, tokensGranted: 3, tokensRemaining: 3 }] }
            : undefined,
      });
      let writes = 0;
      let arrive;
      const arrived = new Promise((resolve) => (arrive = resolve));
      await page.route(
        (url) => url.pathname.startsWith("/api/v1/hmrc/itsa/"),
        async (route) => {
          if (route.request().method() === "GET") return route.fallback();
          if (route.request().headers()["x-initial-request"] === "true") writes += 1;
          if (moment === "during the wait") {
            await route.fulfill({ status: 202, headers: { "x-request-id": "request-1" }, contentType: "application/json", body: "{}" });
          }
          return arrive();
        },
      );
      await page.goto(`${SITE_ORIGIN}/submit.version.txt`);
      await page.evaluate(
        ([key, request]) => {
          localStorage.setItem("consent.analytics", "declined");
          sessionStorage.setItem("hmrcGrantId", "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f");
          sessionStorage.setItem(
            "hmrcTokenScope",
            "write:self-assessment read:self-assessment read:self-assessment-assist write:self-assessment-assist",
          );
          sessionStorage.setItem(key, JSON.stringify(request));
        },
        [pendingKey, { testScenario: "", runFraudPreventionHeaderValidation: false, ...pending }],
      );
      await page.goto(`${SITE_ORIGIN}/hmrc/itsa/${pageName}.html`, { waitUntil: "load" });
      await arrived;
      if (moment === "during the wait") {
        await expect(page.locator("#statusMessagesContainer")).toContainText("Waiting for HMRC's answer...");
      }
      await page.reload({ waitUntil: "networkidle" });

      const status = page.locator("#statusMessagesContainer");
      await expect(status).toContainText("Submit does not know yet whether HMRC has this.");
      await expect(status).toContainText(shownIn);
      await expect(page.locator("main")).not.toContainText(/HMRC has not got|Failed to file/);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${pageName}-${step ?? "send"}-${moment.replaceAll(" ", "-")}.png`) });
      expect(writes).toBe(1);

      // The note is read once: the page opened again says nothing of it.
      await page.reload({ waitUntil: "networkidle" });
      await expect(status).not.toContainText("Submit does not know yet");
    });
  }
}
