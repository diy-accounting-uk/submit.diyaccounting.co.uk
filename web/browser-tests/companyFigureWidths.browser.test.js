// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyFigureWidths.browser.test.js
// What a reader of the three company forms sees in a narrow window: each figure field shows its whole value, the name of
// its column stays clear of it, and the spreadsheet cells named under a line keep a readable width.

import { test, expect } from "@playwright/test";
import { openForm, ESTABLISHED_PROFILE } from "./companyTaxReturnForm.js";
import { recordScreenshotPath, pageScrollsSideways } from "./submissionRecordAssets.js";

const WIDEST = "-9999999";
const FORMS = {
  "Company Tax Return, small company accounts": { file: "fileCompanyTaxReturn", choose: ["#regimeSmall", "#includeFixedAssetNote"] },
  "Company Tax Return, micro-entity accounts": { file: "fileCompanyTaxReturn", choose: ["#regimeMicro"] },
  "small company accounts": { file: "fileSmallCompanyAccounts", choose: [] },
  "micro-entity accounts": { file: "fileMicroEntityAccounts", choose: [] },
};

async function openWithEveryPartShown(page, { file, choose }, language) {
  await page.addInitScript((choice) => localStorage.setItem("siteLanguage", choice), language);
  const pageUrl = `http://localhost:3000/${language === "cy" ? "cy/" : ""}companies-house/${file}.html`;
  await openForm(page, [], { requests: [], status: 409, body: {}, profile: ESTABLISHED_PROFILE }, { pageUrl });
  for (const box of choose) await page.locator(box).check();
  await page.evaluate(async () => {
    for (const details of document.querySelectorAll("details")) details.open = true;
    await document.fonts.ready;
  });
}

// The figure fields too narrow for the value, and the column names that run into their field.
const faultsOfTheFigures = (page, value) =>
  page.evaluate((widest) => {
    const pen = document.createElement("canvas").getContext("2d");
    const textWidth = (text, style) => {
      pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      return pen.measureText(text).width;
    };
    const fields = [...document.querySelectorAll(".input-prefix input")].filter(
      (field) => field.checkVisibility() && field.type !== "date",
    );
    const faults = [];
    for (const field of fields) {
      const style = getComputedStyle(field);
      const edges = ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"];
      const room = edges.reduce((width, edge) => width - parseFloat(style[edge]), field.getBoundingClientRect().width);
      if (textWidth(widest, style) > room)
        faults.push(`${field.id} has room for ${Math.floor(room)}px of ${Math.ceil(textWidth(widest, style))}px`);
      const cell = field.closest(".ledger__figure");
      const name = cell && getComputedStyle(cell, "::before");
      if (!name || name.content === "none") continue;
      const longestWord = Math.max(
        ...JSON.parse(name.content)
          .split(" ")
          .map((word) => textWidth(word, name)),
      );
      if (longestWord > parseFloat(name.width)) faults.push(`${field.id} touches its column's name`);
    }
    return { fields: fields.length, faults };
  }, value);

for (const [form, page_] of Object.entries(FORMS)) {
  for (const language of ["en", "cy"]) {
    test(`${form}: every figure field shows a seven-digit loss whole, ${language}`, async ({ page }) => {
      await openWithEveryPartShown(page, page_, language);
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const { fields, faults } = await faultsOfTheFigures(page, WIDEST);
        expect(fields).toBeGreaterThan(20);
        expect(faults, `at ${width}`).toEqual([]);
        expect(await pageScrollsSideways(page)).toBe(false);
      }
    });
  }
}

for (const language of ["en", "cy"]) {
  test(`the spreadsheet cells of each class of asset read across on a phone, ${language}`, async ({ page }) => {
    await openWithEveryPartShown(page, FORMS["Company Tax Return, small company accounts"], language);
    await page.locator("#noteLandBuildingsCostAtStart").fill("200000");
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const tooTall = await page.locator(".field-source__cells dd").evaluateAll((values) =>
        values
          .filter((value) => value.checkVisibility() && /^\S{1,23}$/.test(value.textContent))
          .filter((value) => value.clientHeight > 3 * parseFloat(getComputedStyle(value).lineHeight))
          .map((value) => value.textContent),
      );
      expect(tooTall, `at ${width}`).toEqual([]);
      const broken = await page.locator(".field-source__cells dt").evaluateAll((names) => {
        const pen = document.createElement("canvas").getContext("2d");
        return names
          .filter((name) => {
            const { fontWeight, fontSize, fontFamily } = getComputedStyle(name);
            pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
            return name.checkVisibility() && name.textContent.split(" ").some((word) => pen.measureText(word).width > name.clientWidth + 1);
          })
          .map((name) => name.textContent);
      });
      expect([...new Set(broken)], `at ${width}`).toEqual([]);
    }
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 320, height: 900 });
      const group = page.locator("details", { has: page.locator("#noteLandBuildingsCostAtStart") }).last();
      await group.screenshot({ path: recordScreenshotPath(`asset-class-${language}-${colorScheme}`, 320) });
    }
  });
}

test("a Welsh note marks the spreadsheet's English labels as English, and its own terms and box numbers are Welsh", async ({ page }) => {
  await openWithEveryPartShown(page, FORMS["Company Tax Return, small company accounts"], "cy");
  const note = page.locator(".field-source__note", { hasText: "Sales Turnover" }).first();
  await expect(note).toContainText("“Sales Turnover”");
  await expect(note).toContainText("“Trosiant”");
  await expect(note.locator("[lang=en]")).toHaveText(["Sales Turnover"]);

  await expect(page.locator("label", { hasText: "blychau 275 a 280" }).first()).toBeVisible();
  await expect(page.locator("label", { hasText: "blwch 780 neu 790" }).first()).toBeVisible();
  expect(await page.locator("form").first().innerText()).not.toMatch(/\d (and|or) \d/);
});
