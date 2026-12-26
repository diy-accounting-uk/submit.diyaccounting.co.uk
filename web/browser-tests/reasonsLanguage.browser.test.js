// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/reasonsLanguage.browser.test.js
// The reasons of Companies House and HMRC are in English on every page, so they are marked as English, and Submit's own
// sentences are not: the filing's own page and the errors of a Company Tax Return, in English and in Welsh.

import { test, expect } from "@playwright/test";
import { serveRealSite } from "./companyTaxReturnForm.js";

const REJECTED = {
  submissionNumber: "00001B",
  kind: "accounts",
  companyNumber: "00000001",
  status: "rejected",
  submittedAt: "2026-11-17T10:00:00.000Z",
  clientId: null,
  rejections: [{ rejectCode: "11686", description: "The company authentication code is not correct" }],
};
const NOT_RECEIVED = {
  ...REJECTED,
  rejections: [{ rejectCode: "NOT-RECEIVED", description: "Companies House did not receive this filing." }],
};
const HMRC_ERRORS = {
  errors: [{ number: "3001", text: "Your submission failed due to business validation errors." }],
  businessErrors: [{ number: "9043", text: "Check that Box 435 agrees with the computation of marginal relief." }],
};

const WORDS = {
  en: { site: "", error: "Error", ownSentence: "Companies House did not receive this filing. Nothing was filed." },
  cy: { site: "cy/", error: "Gwall", ownSentence: "Ni chafodd Tŷ’r Cwmnïau y ffeilio hwn. Ni ffeiliwyd dim." },
};

async function openFiling(page, language, filing) {
  await serveRealSite(page);
  await page.addInitScript((choice) => localStorage.setItem("siteLanguage", choice), language);
  await page.route("**/api/v1/hmrc/receipt**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ receipts: [], filingsInProgress: [filing], companyTaxReturnsInProgress: [] }),
    }),
  );
  await page.goto(`http://localhost:3000/${WORDS[language].site}companies-house/filings.html?filing=00001B&kind=accounts`, {
    waitUntil: "domcontentloaded",
  });
  await expect(page.locator("#filingStatusAnswer")).not.toBeEmpty();
}

for (const language of ["en", "cy"]) {
  const words = WORDS[language];

  for (const colorScheme of ["light", "dark"])
    test(`a filing's own page marks the reason of Companies House as English, ${language}, ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await openFiling(page, language, REJECTED);
      const reason = page.locator("#filingStatusReasons li");
      await expect(reason).toHaveText(REJECTED.rejections[0].description);
      await expect(reason).toHaveAttribute("lang", "en");

      await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
      const violations = await page.evaluate(async () => {
        const results = await window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
        });
        return results.violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`);
      });
      expect(violations).toEqual([]);
    });

  test(`a filing's own page says in the reader's language that it never arrived, ${language}`, async ({ page }) => {
    await openFiling(page, language, NOT_RECEIVED);
    const answer = page.locator("#filingStatusAnswer");
    await expect(answer).toHaveText(words.ownSentence);
    await expect(answer).not.toHaveAttribute("lang", /.*/);
    await expect(page.locator("#filingStatusReasons")).toHaveCount(0);
  });

  test(`the errors of a Company Tax Return mark HMRC's own words alone as English, ${language}`, async ({ page }) => {
    await openFiling(page, language, REJECTED);
    await page.evaluate(async (outcome) => {
      const { companyTaxFailure } = await import("/lib/company-tax-failure.js");
      const container = document.createElement("div");
      container.id = "returnErrors";
      document.querySelector("#mainContent").append(container);
      const create = (tag, attributes, ...children) => {
        const node = document.createElement(tag);
        for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
        node.append(...children);
        return node;
      };
      companyTaxFailure({ create, element: (id) => document.getElementById(id) }).renderErrors(outcome);
    }, HMRC_ERRORS);
    const entries = [...HMRC_ERRORS.errors, ...HMRC_ERRORS.businessErrors];
    const lines = page.locator("#returnErrors li");
    await expect(lines).toHaveText(entries.map(({ number, text }) => `${words.error} ${number}: ${text}`));
    await expect(lines.locator('[lang="en"]')).toHaveText(entries.map(({ text }) => text));
    await expect(page.locator("#returnErrors li[lang]")).toHaveCount(0);
  });
}
