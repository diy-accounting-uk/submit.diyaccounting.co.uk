// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/receiptsFilingStatus.browser.test.js
// The receipts table's rows for filings that are not receipts, as a reader sees them: the real page in English and in
// Welsh, at two widths and in both colour schemes.

import { test, expect } from "@playwright/test";
import { serveRealSite } from "./companyTaxReturnForm.js";
import { recordScreenshotPath, pageScrollsSideways } from "./submissionRecordAssets.js";

const PENDING = {
  submissionNumber: "00001A",
  kind: "accounts",
  status: "pending",
  submittedAt: "2026-11-18T10:00:00.000Z",
  rejections: [],
  periodEnd: "2026-06-30",
};
const REJECTED = {
  submissionNumber: "00001B",
  kind: "accounts",
  status: "rejected",
  submittedAt: "2026-11-17T10:00:00.000Z",
  rejections: [{ rejectCode: "11686", description: "The company authentication code is not correct" }],
  periodEnd: "2026-03-31",
};
const NOT_RECEIVED = {
  submissionNumber: "00001C",
  kind: "confirmation-statement",
  status: "rejected",
  submittedAt: "2026-11-16T10:00:00.000Z",
  rejections: [{ rejectCode: "NOT-RECEIVED", description: "Companies House did not receive this filing." }],
  periodEnd: "2025-09-21",
};
const REFUSED_RETURN = {
  correlationId: "46DCD4CC7E194088B99857931C185829",
  status: "rejected",
  submittedAt: "2026-11-25T10:00:00.000Z",
  periodStart: "2024-04-01",
  periodEnd: "2025-03-31",
  errors: [{ number: "3001", text: "Your submission failed due to business validation errors." }],
  businessErrors: [],
  clientId: null,
};
const UNANSWERED_RETURN = {
  correlationId: "57EDE5DD8F2A5199CAA68A42D2969930",
  status: "no-answer",
  submittedAt: "2026-10-01T10:00:00.000Z",
  periodStart: "2023-04-01",
  periodEnd: "2024-03-31",
  clientId: null,
};
const VAT_RECEIPT = {
  name: "2026-01-20T09:00:00.000Z-256660290587.json",
  timestamp: "2026-01-20T09:00:00.000Z",
  formBundleNumber: "256660290587",
  kind: null,
  receiptKind: "vat-return",
  periodStart: "2025-10-01",
  periodEnd: "2025-12-31",
};
const NAME_CHANGE = {
  name: "2026-12-01T09:00:00.000Z-CN1.json",
  timestamp: "2026-12-01T09:00:00.000Z",
  formBundleNumber: "CN1",
  kind: null,
  receiptKind: "change-of-name",
};

const WORDS = {
  en: {
    periods: [
      "30 June 2026",
      "31 March 2026",
      "1 October 2025 to 31 December 2025",
      "21 September 2025",
      "1 April 2024 to 31 March 2025",
      "1 April 2023 to 31 March 2024",
      "",
    ],
    tags: ["Pending", "Rejected by Companies House", "Not received by Companies House", "Rejected by HMRC", "No answer from HMRC"],
    notReceived: "Companies House did not receive this filing. Nothing was filed. File it again.",
    errorLine: `Error 3001: ${REFUSED_RETURN.errors[0].text}`,
  },
  cy: {
    periods: [
      "30 Mehefin 2026",
      "31 Mawrth 2026",
      "1 Hydref 2025 hyd at 31 Rhagfyr 2025",
      "21 Medi 2025",
      "1 Ebrill 2024 hyd at 31 Mawrth 2025",
      "1 Ebrill 2023 hyd at 31 Mawrth 2024",
      "",
    ],
    tags: ["Yn aros", "Gwrthodwyd gan Dŷ’r Cwmnïau", "Ni chafodd Tŷ’r Cwmnïau ef", "Gwrthodwyd gan CThEF", "Dim ateb gan CThEF"],
    notReceived: null,
    errorLine: `Gwall 3001: ${REFUSED_RETURN.errors[0].text}`,
  },
};

const FILED_ACCOUNTS = {
  name: "2026-09-14T14:20:05.000Z-9C1D4CC7E194088B99857931C185A21F.json",
  timestamp: "2026-09-14T14:20:05.000Z",
  formBundleNumber: null,
  kind: "company-tax-return",
  receiptKind: "company-tax-return",
  periodStart: "2025-04-01",
  periodEnd: "2026-03-31",
  companyName: "EXAMPLE TRADING LIMITED",
  companyNumber: "00000003",
};

async function openReceipts(page, language, receipts = [NAME_CHANGE, VAT_RECEIPT]) {
  await serveRealSite(page);
  await page.addInitScript((choice) => localStorage.setItem("siteLanguage", choice), language);
  await page.route("**/api/v1/hmrc/receipt**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        receipts,
        filingsInProgress: [NOT_RECEIVED, REJECTED, PENDING],
        companyTaxReturnsInProgress: [UNANSWERED_RETURN, REFUSED_RETURN],
      }),
    }),
  );
  await page.goto(`http://localhost:3000/${language === "cy" ? "cy/" : ""}hmrc/receipt/receipts.html`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#receiptsTable tbody tr")).toHaveCount(receipts.length + 5);
}

const tagLook = (row) =>
  row.locator(".filing-status").evaluate((tag) => ({
    sign: getComputedStyle(tag, "::before").content.split(" / ")[0],
    edge: getComputedStyle(tag).borderTopStyle,
    ink: getComputedStyle(tag).color,
  }));

for (const language of ["en", "cy"]) {
  const words = WORDS[language];

  test(`a filing that is not a receipt sorts among the receipts by its period, ${language}`, async ({ page }) => {
    await openReceipts(page, language);
    await expect(page.locator("#receiptsTable tbody td:first-child")).toHaveText(words.periods);
    await expect(page.locator("#receiptsTable .filing-status")).toHaveText(words.tags);
  });

  test(`the reasons of Companies House and HMRC are marked as English, and Submit's own words are not, ${language}`, async ({ page }) => {
    await openReceipts(page, language);
    const row = (reference) => page.locator("#receiptsTable tbody tr", { hasText: reference });
    const companiesHouseReason = row(REJECTED.submissionNumber).locator("li");
    await expect(companiesHouseReason).toHaveText(REJECTED.rejections[0].description);
    await expect(companiesHouseReason).toHaveAttribute("lang", "en");

    const hmrcReason = row(REFUSED_RETURN.correlationId).locator("li");
    await expect(hmrcReason).toHaveText(words.errorLine);
    await expect(hmrcReason).not.toHaveAttribute("lang", /.*/);
    await expect(hmrcReason.locator('[lang="en"]')).toHaveText(REFUSED_RETURN.errors[0].text);

    const ownWords = row(NOT_RECEIVED.submissionNumber).locator("li");
    if (words.notReceived) await expect(ownWords).toHaveText(words.notReceived);
    else await expect(ownWords).not.toContainText("did not receive");
    await expect(ownWords).not.toHaveAttribute("lang", /.*/);
  });

  test(`a receipt with a long file name leaves its date whole and its company clear of the download arrow, ${language}`, async ({
    page,
  }) => {
    await openReceipts(page, language, [FILED_ACCOUNTS]);
    const row = page.locator("#receiptsTable tbody tr", { hasText: FILED_ACCOUNTS.companyNumber });
    await expect(row.locator(".date-column")).toHaveText(language === "cy" ? "14 Medi 2026 am 15:20" : "14 September 2026 at 15:20");
    for (const width of [1440, 880, 860, 700, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const cut = await page
        .locator(".table-scroll", { has: page.locator("#receiptsTable") })
        .evaluate((box) => box.scrollWidth - box.clientWidth);
      expect(cut, `at ${width}`).toBe(0);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const correlationId = page.locator("#receiptsTable .filing-in-progress a", { hasText: UNANSWERED_RETURN.correlationId });
    const lines = await correlationId.evaluate((link, id) => {
      const range = document.createRange();
      const start = link.firstChild.data.indexOf(id);
      range.setStart(link.firstChild, start);
      range.setEnd(link.firstChild, start + id.length);
      return range.getClientRects().length;
    }, UNANSWERED_RETURN.correlationId);
    expect(lines, "the correlation ID stands on one line").toBe(1);
    expect(await row.locator(".receipt-entry").innerText()).toMatch(/⬇ EXAMPLE TRADING LIMITED/);
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({ path: recordScreenshotPath(`receipts-long-name-${language}-${colorScheme}`, width), fullPage: true });
      }
    }
  });

  for (const colorScheme of ["light", "dark"])
    for (const width of [1280, 390])
      test(`a refused row does not look like a pending one at ${width} px in ${colorScheme}, ${language}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await openReceipts(page, language);
        const looks = {};
        for (const status of ["pending", "rejected", "no-answer"])
          looks[status] = await tagLook(page.locator(`#receiptsTable tbody tr[data-status="${status}"]`).first());
        expect(looks.pending).toMatchObject({ sign: '"…"', edge: "dashed" });
        expect(looks["no-answer"]).toMatchObject({ sign: '"?"', edge: "dotted" });
        expect(looks.rejected).toMatchObject({ sign: '"✕"', edge: "solid" });
        expect(looks.rejected.ink).not.toBe(looks.pending.ink);

        await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
        const violations = await page.evaluate(async () => {
          const results = await window.axe.run(document, {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
          });
          return results.violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`);
        });
        expect(violations).toEqual([]);
        expect(await pageScrollsSideways(page)).toBe(false);
        await page.screenshot({ path: recordScreenshotPath(`receipts-filing-status-${language}-${colorScheme}`, width), fullPage: true });
      });
}
