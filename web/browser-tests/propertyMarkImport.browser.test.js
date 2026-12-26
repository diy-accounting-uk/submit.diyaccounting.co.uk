// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/propertyMarkImport.browser.test.js
// The UK property forms refuse a DIYA-GL book that has a property mark on a trade account, and say what the person does.

import { test, expect } from "@playwright/test";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const REFUSAL =
  "Account Sales of this DIYA-GL book is a trade account with a property mark, so its lines would count in the trade's " +
  "profit and in the property figures. Put the rents and the property costs on the UK property accounts, in a DIYA-GL book that has them.";

function markedBookFile() {
  const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2026-04-05" });
  book.accounts.sales["sales-product-a"]["diya-gl:ukPropertyField"] = "income.periodAmount";
  const text = JSON.stringify({ format: "diya-gl", version: 1, product: "bst", book, lines: [] });
  return { name: "landlord.json", mimeType: "application/json", buffer: Buffer.from(text) };
}

async function openForm(page, path, { welsh = false } = {}) {
  await serveRealSite(page, { signedIn: true });
  await page.addInitScript(
    (language) => {
      localStorage.setItem("consent.analytics", "declined");
      localStorage.setItem("consent.rum", "declined");
      if (language) localStorage.setItem("siteLanguage", language);
    },
    welsh ? "cy" : null,
  );
  await page.goto(`${SITE_ORIGIN}${welsh ? "/cy" : ""}/hmrc/itsa/${path}`, { waitUntil: "load" });
  await expect(page.locator("#booksImportFile")).toBeAttached();
}

const status = (page) => page.locator("#booksImportStatus");

for (const welsh of [false, true])
  test(`the period form, in ${welsh ? "Welsh" : "English"}`, async ({ page }) => {
    await openForm(page, "ukPropertyPeriod.html", { welsh });
    await page.locator("#fromDate").fill("2025-04-06");
    await page.locator("#toDate").fill("2025-07-05");
    await page.locator("#booksImportFile").setInputFiles(markedBookFile());
    if (welsh) await expect(status(page)).toHaveText(/^Mae cyfrif Gwerthiannau y llyfr DIYA-GL hwn .* Ni lenwyd dim\.$/);
    else await expect(status(page)).toHaveText(`${REFUSAL} Nothing filled.`);
    await expect(page.locator("#periodAmount")).toHaveValue("");
  });

for (const [language, words] of [
  [
    "English",
    /^Account Property repairs and maintenance, foreign property of your DIYA-GL book is a foreign property account, .* Nothing filled\.$/,
  ],
  ["Welsh", /^Mae cyfrif (?!Property|foreign-).* eich llyfr DIYA-GL yn gyfrif eiddo tramor, .* Ni lenwyd dim\.$/],
])
  test(`a foreign property account with a UK figure is named, in ${language}`, async ({ page }) => {
    const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2026-04-05", property: ["uk", "foreign"] });
    book.accounts.purchases["foreign-property-repairs-and-maintenance"]["diya-gl:ukPropertyField"] = "expenses.other";
    const text = JSON.stringify({ format: "diya-gl", version: 1, product: "bst", book, lines: [] });
    await openForm(page, "ukPropertyPeriod.html", { welsh: language === "Welsh" });
    await page.locator("#fromDate").fill("2025-04-06");
    await page.locator("#toDate").fill("2025-07-05");
    await page
      .locator("#booksImportFile")
      .setInputFiles({ name: "landlord.json", mimeType: "application/json", buffer: Buffer.from(text) });
    await expect(status(page)).toHaveText(words);
  });

test("the annual submission form", async ({ page }) => {
  await openForm(page, "ukPropertyAnnualSubmission.html");
  await page.evaluate(() => {
    loadedTaxYear = "2025-26";
    document.getElementById("loadCriteriaForm").style.display = "none";
    document.getElementById("annualEditForm").style.display = "block";
  });
  await page.locator("#booksImportFile").setInputFiles(markedBookFile());
  await expect(status(page)).toHaveText(`${REFUSAL} Nothing imported.`);
});
