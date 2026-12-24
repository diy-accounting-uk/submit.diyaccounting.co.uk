// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyFormRefusedFile.browser.test.js
// A company's form after a file that is refused: it holds none of the figures of the file before it.

import { test, expect } from "@playwright/test";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { CT600_URL, MICRO_URL, PRECISION, SMALL_URL, chooseFile, openAccountsPage, zippedFixtureBook } from "./booksImportPage.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

// What every field of the form that is filed holds, by its id.
function formValues(page) {
  return page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("#accountsForm, #returnForm")]
        .flatMap((form) => [...form.querySelectorAll("input[id], select[id], textarea[id]")])
        .filter(({ type }) => type !== "file")
        .map((field) => [field.id, ["checkbox", "radio"].includes(field.type) ? field.checked : field.value]),
    ),
  );
}

test.describe("a file that is refused after another filled the form", () => {
  const FILLED = "Filled";
  for (const [form, url, typed] of [
    ["micro-entity", MICRO_URL, ["averageEmployees", "7"]],
    ["small company", SMALL_URL, ["principalActivity", "Joinery"]],
    ["Company Tax Return", CT600_URL, ["utr", "8596148860"]],
  ]) {
    test(`leaves no figure of the first on the ${form} form, and names both files and the reason`, async ({ page }) => {
      await openAccountsPage(page, url, PRECISION.number);
      await page.locator(`#${typed[0]}`).fill(typed[1]);
      await page.waitForTimeout(500);
      const before = await formValues(page);
      const status = page.locator("#booksImportStatus");
      await chooseFile(page, "first.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));
      await expect(status).toContainText(FILLED, { timeout: 60_000 });
      expect(await formValues(page)).not.toEqual(before);

      await chooseFile(page, "second.diya-gl.zip", await zippedFixtureBook("dormant-ltd"));
      await expect(status).toContainText(`second.diya-gl.zip is for company 87654321; this form is for company ${PRECISION.number}.`);
      const gone =
        "second.diya-gl.zip filled nothing, so the figures from first.diya-gl.zip are gone too: the form is as it was before that file.";
      await expect(status).toContainText(gone);
      expect(await formValues(page)).toEqual(before);
      await expect(page.locator(".prior-year-source", { hasText: "first.diya-gl.zip" })).toHaveCount(0);

      await chooseFile(page, "notes.zip", Buffer.from("notes"));
      await expect(status).toContainText("Could not import notes.zip");
      await expect(status).not.toContainText("are gone too");
      expect(await formValues(page)).toEqual(before);

      await chooseFile(page, "first.diya-gl.zip", await zippedFixtureBook("precision-code-ltd"));
      await expect(status).toContainText(FILLED, { timeout: 60_000 });
    });
  }
});
