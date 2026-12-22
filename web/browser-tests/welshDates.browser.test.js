// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/welshDates.browser.test.js
// Chromium's Intl has no Welsh, so a page that asks it for a Welsh date shows an English one. These
// tests read the Welsh copies of the pages that show dates, in a real browser.

import { test, expect } from "@playwright/test";
import { serveRealSite, declineConsent, SITE_ORIGIN } from "./serveRealSite.js";

const ENGLISH_MONTH = /January|February|March|April|May|June|July|August|September|October|November|December/;

async function openWelsh(page, address, apiAnswers = {}) {
  await page.addInitScript(() => sessionStorage.setItem("hmrcGrantId", "grant-1"));
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url) =>
      url.pathname === "/api/v1/bundle"
        ? { bundles: [{ bundleId: "resident-pro", allocated: true }], tokensRemaining: 10 }
        : apiAnswers[url.pathname],
  });
  await page.goto(`${SITE_ORIGIN}/cy/${address}`, { waitUntil: "networkidle" });
  await declineConsent(page);
}

async function loadTaxYear(page, taxYear) {
  await page.evaluate(() => {
    window.hmrcScopeCheck.isTokenSufficient = async () => true;
  });
  await page.locator("#nino").fill("AA123456A");
  await page.locator("#taxYear").selectOption(taxYear);
  await page.locator("#loadBtn").click();
}

test("the filings page gives a waiting filing's times in Welsh, and the time of a check", async ({ page }) => {
  await openWelsh(page, "companies-house/filings.html?filing=00001A&kind=accounts", {
    "/api/v1/hmrc/receipt": {
      receipts: [],
      filingsInProgress: [
        {
          submissionNumber: "00001A",
          kind: "accounts",
          companyNumber: "00000001",
          status: "pending",
          submittedAt: "2026-07-01T23:30:00.000Z",
          lastCheckedAt: "2026-11-25T10:15:00.000Z",
          askedOnSchedule: true,
          rejections: [],
          clientId: null,
        },
      ],
      companyTaxReturnsInProgress: [],
    },
    "/api/v1/companies-house/accounts/00001A": { submissionNumber: "00001A", statusCode: "PENDING", rejections: [] },
  });
  await expect(page.locator("#filingStatusSent")).toHaveText("Dydd Iau 2 Gorffennaf 2026 am 00:30");
  await expect(page.locator("#filingStatusLastAsked")).toHaveText("Dydd Mercher 25 Tachwedd 2026 am 10:15");
  await expect(page.locator("#filingStatusNextAsk")).toHaveText(/^Dydd \S+ \d{1,2} \S+ \d{4} am \d{2}:\d{2}$/);
  await expect(page.locator("#filingStatusNextAsk")).not.toHaveText(ENGLISH_MONTH);
  await page.locator("#filingStatus").getByRole("button").first().click();
  await expect(page.locator("#filingStatusYouAsked")).toHaveText(/^Gofynnoch i Dŷ’r Cwmnïau ar \d{1,2} \S+ \d{4} am \d{2}:\d{2}\.$/);
});

test("the CIS deductions page gives each tax month in Welsh", async ({ page }) => {
  await openWelsh(page, "hmrc/itsa/cisDeductions.html");
  await page.evaluate(() => {
    window.itsaAddOns.getCisDeductions = async () => ({
      totalDeductionAmount: 200,
      totalGrossAmountPaid: 1000,
      cisDeductions: [
        {
          contractorName: "Ashworth Building Services",
          employerRef: "475/BS20391",
          periodData: [
            {
              deductionFromDate: "2025-04-06",
              deductionToDate: "2025-05-05",
              deductionAmount: 200,
              grossAmountPaid: 1000,
              source: "contractor",
            },
          ],
        },
      ],
    });
  });
  await loadTaxYear(page, "2025-26");
  await expect(page.locator(".cis-contractor")).toContainText(/6 Ebr 2025 .* 5 Mai 2025/);
});

test("the reliefs page gives a state benefit's dates in Welsh", async ({ page }) => {
  await openWelsh(page, "hmrc/itsa/reliefs.html");
  await page.evaluate(() => {
    const nothingSaved = async () => {
      throw Object.assign(new Error("Matching resource not found"), { status: 404 });
    };
    Object.assign(window.itsaAddOns, {
      getPensionReliefs: nothingSaved,
      getGiftAid: nothingSaved,
      getChildBenefitCharge: nothingSaved,
      getStateBenefits: async () => ({
        customerAddedStateBenefits: [
          {
            benefitType: "jobSeekersAllowance",
            benefitId: "a1b2c3d4-e5f6-4789-8abc-ba9876543210",
            startDate: "2024-06-01",
            endDate: "2024-09-30",
            amount: 800,
            taxPaid: 40,
          },
        ],
      }),
    });
  });
  await loadTaxYear(page, "2024-25");
  await expect(page.locator(".benefit-item")).toContainText(/1 Mehefin 2024 .* 30 Medi 2024/);
});

test("the pass page gives the time a pass ends in Welsh, in UK time", async ({ page }) => {
  await openWelsh(page, "pass.html?pass=river-cloud-stone-lamp", {
    "/api/v1/pass": { valid: true, redeemed: true, bundleId: "week-guest", expiry: "2026-07-12T23:45:00.000Z" },
  });
  await page.locator("#passRedeemBtn").click();
  await expect(page.locator("#passMessage")).toContainText("13 Gorffennaf 2026 am 00:45 amser y DU");
});

test.describe("in a browser set to German", () => {
  test.use({ locale: "de-DE" });

  test("an amount on a Welsh page keeps the pounds and pence a UK reader writes", async ({ page }) => {
    await openWelsh(page, "hmrc/vat/viewVatReturn.html");
    expect(await page.evaluate(() => [window.formatGbp(1234.5), window.formatGbpWhole(5000)])).toEqual(["£1,234.50", "£5,000"]);
  });
});
