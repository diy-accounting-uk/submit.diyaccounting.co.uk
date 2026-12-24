// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/refusedCompaniesHouseFiling.browser.test.js
// A Companies House filing on its own page, waiting and refused, as a reader sees it: the real page in English and in
// Welsh, at three widths and in both colour schemes.

import { test, expect } from "@playwright/test";
import { serveRealSite } from "./companyTaxReturnForm.js";

const PENDING = {
  submissionNumber: "00001A",
  kind: "accounts",
  companyNumber: "00000003",
  periodEnd: "2026-03-31",
  activityId: "file-micro-entity-accounts",
  status: "pending",
  submittedAt: "2026-11-25T10:00:00.000Z",
  rejections: [],
  clientId: null,
  askedOnSchedule: true,
};
const REFUSED = {
  ...PENDING,
  status: "rejected",
  rejections: [{ rejectCode: "3", description: "The date of the directors' approval is before the end of the period." }],
};
const ACCEPTED = {
  name: "2026-11-26T09:00:00.000Z-00001B.json",
  timestamp: "2026-11-26T09:00:00.000Z",
  formBundleNumber: "00001B",
  kind: "companies-house-accounts",
  receiptKind: "micro-entity-accounts",
  companyNumber: "00000003",
  periodEnd: "2026-03-31",
};

const WORDS = {
  en: {
    heading: "Your filing",
    waits: "Where this filing is now",
    again: "Correct it and file it again.",
    held: "do not file this one again.",
  },
  cy: {
    heading: "Eich ffeilio",
    waits: "Ble mae’r ffeilio hwn nawr",
    again: "Cywirwch ef a’i ffeilio eto.",
    held: "peidiwch â ffeilio’r un hwn eto.",
  },
};

for (const language of ["en", "cy"])
  for (const colorScheme of ["light", "dark"])
    for (const width of [1440, 390, 320])
      test(`a waiting and a refused filing read whole at ${width} px in ${colorScheme}, ${language}`, async ({ page }) => {
        const words = WORDS[language];
        let listed;
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await serveRealSite(page);
        await page.addInitScript((choice) => localStorage.setItem("siteLanguage", choice), language);
        await page.route("**/api/v1/hmrc/receipt**", (route) =>
          route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(listed) }),
        );
        const open = async (filing, receipts, expected, state) => {
          listed = { receipts, filingsInProgress: [filing], companyTaxReturnsInProgress: [] };
          const site = `http://localhost:3000/${language === "cy" ? "cy/" : ""}`;
          await page.goto(`${site}companies-house/filings.html?filing=00001A&kind=accounts`, { waitUntil: "domcontentloaded" });
          await expect(page.locator("body")).toContainText(expected);
          await expect(page.locator("h1")).toHaveText(words.heading);
          await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
          const violations = await page.evaluate(async () => {
            const results = await window.axe.run(document.querySelector("#mainContent"), {
              runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
            });
            return results.violations.map(({ id }) => id);
          });
          expect(violations).toEqual([]);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
          ).toBeLessThanOrEqual(0);
          await page.screenshot({
            path: `target/screenshots/refused-return/ch-${state}-${language}-${colorScheme}-${width}.png`,
            fullPage: true,
          });
        };
        await open(PENDING, [], words.waits, "waiting");
        await open(REFUSED, [], words.again, "refused");
        await open(REFUSED, [ACCEPTED], words.held, "refused-accepted");
      });
