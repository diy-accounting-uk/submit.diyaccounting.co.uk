// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaCheckPage.browser.test.js
// The check page before an Income Tax filing: what it shows, what a press of File sends, and the way
// back to the form.

import { test, expect } from "@playwright/test";
import path from "path";
import { CASES, figuresOf, formValuesOf, openCheckPageSite } from "./itsaCheckPageSite.js";

const AXE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const WIDTHS = [1440, 390, 320];

const WORDS = {
  quarterly: {
    en: {
      heading: "Check your quarterly update",
      file: "File quarterly update",
      confirmHeading: "Confirm the figures",
      confirm: "These figures match my records for this period, and I want to send them to HMRC.",
      confirmYearSoFar: "These figures match my records for the tax year so far, and I want to send them to HMRC.",
    },
    cy: {
      heading: "Gwiriwch eich diweddariad chwarterol",
      file: "Cyflwyno’r diweddariad chwarterol",
      confirmHeading: "Cadarnhau’r ffigurau",
    },
  },
  amend: {
    en: {
      heading: "Check your amendment",
      file: "File amendment",
      confirmHeading: "Confirm the change",
      confirm: "The corrected figures match my records, and I want HMRC to have them in place of the ones I sent before.",
      confirmYearSoFar:
        "The corrected totals for the tax year so far match my records, and I want HMRC to have them in place of the ones I sent before.",
    },
    cy: { heading: "Gwiriwch eich diwygiad", file: "Cyflwyno’r diwygiad", confirmHeading: "Cadarnhau’r newid" },
  },
  annual: {
    en: {
      heading: "Check your annual submission",
      file: "File annual submission",
      confirmHeading: "Confirm your adjustments and claims",
      confirm: "These are the adjustments and claims I want to make for this tax year, and I want to send them to HMRC.",
    },
    cy: {
      heading: "Gwiriwch eich cyflwyniad blynyddol",
      file: "Cyflwyno’r cyflwyniad blynyddol",
      confirmHeading: "Cadarnhau eich addasiadau a’ch hawliadau",
    },
  },
};

const caseNamed = (name) => CASES.find((candidate) => candidate.name === name);
const checkPage = (page) => page.locator("#checkPage");
const fileButton = (page) => page.locator("#itsaCheckFileBtn");
const sent = (page) => page.evaluate(() => window.sent);
const formValues = (page) => page.locator("#theForm input").evaluateAll((inputs) => inputs.map((input) => input.value));
const rows = (page) =>
  checkPage(page)
    .locator("tbody tr")
    .evaluateAll((items) => items.map((item) => [...item.children].map((cell) => cell.textContent.trim())));
// A new width or colour scheme reaches each element through the site's transitions, one level of the
// page after another, so the page is settled when five frames in a row run none.
const settleStyles = (page) =>
  page.evaluate(async () => {
    for (let still = 0; still < 5;) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      still = document.getAnimations().length === 0 ? still + 1 : 0;
    }
  });

// The parts of the check page that leave the window or do not hold their own content.
const tooWide = (page) =>
  checkPage(page)
    .locator("*")
    .evaluateAll((nodes) =>
      nodes
        .filter((node) => !node.closest(".visually-hidden, thead"))
        .filter(
          (node) =>
            node.getBoundingClientRect().right > window.innerWidth || (node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1),
        )
        .map((node) => node.outerHTML.slice(0, 80)),
    );

for (const check of CASES) {
  test.describe(check.name, () => {
    test("shows each figure with its record or its claim, and moves focus to the heading", async ({ page }) => {
      await openCheckPageSite(page, check);
      await page.locator("#checkBtn").click();

      await expect(checkPage(page).getByRole("heading", { level: 2, name: WORDS[check.kind].en.heading })).toBeFocused();
      await expect(checkPage(page).getByRole("heading", { level: 2 })).toBeInViewport();
      await expect(page.locator("#theForm")).toBeHidden();
      await expect(checkPage(page)).toContainText(check.filed);
      await expect(checkPage(page)).toContainText(check.kind === "annual" ? "6 April 2026 to 5 April 2027" : "6 April 2026 to 5 July 2026");
      await expect(checkPage(page).locator(".vat-source")).toHaveText(`Filled from your records: ${check.records.name}`);

      const shown = await rows(page);
      const expected = figuresOf(check).filter((figure) => figure.amount !== "");
      expected.forEach((figure, index) => {
        const [label, source, value] = shown[index];
        expect(label).toContain(typeof figure.label === "string" ? figure.label : figure.label.english);
        if (figure.reference) expect(label).toMatch(new RegExp(`\\(.*${figure.reference.replace(/^SA\w+ /, "")}\\)$`));
        expect(source).toContain(figure.source ?? { claim: "A claim", other: "Not from your records" }[figure.typed]);
        expect(value).toBe(
          figure.text ?? new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(Number(figure.amount)),
        );
      });
      const totals = check.sections.flatMap((section) => section.totals ?? []);
      expect(shown).toHaveLength(expected.length + totals.length);
    });

    test("sends one filing for two presses, and only after the confirmation", async ({ page }) => {
      await openCheckPageSite(page, check);
      await page.locator("#checkBtn").click();

      const words = WORDS[check.kind].en;
      await expect(checkPage(page).getByRole("region", { name: words.confirmHeading })).toBeVisible();
      await expect(checkPage(page)).not.toContainText(/declare|declaration|complete|final/i);
      await fileButton(page).click();
      await expect(checkPage(page).getByRole("alert")).toContainText("Tick the box to confirm before you file");
      expect(await sent(page)).toBe(0);

      await page.getByLabel(check.yearSoFar ? words.confirmYearSoFar : words.confirm, { exact: true }).check();
      await fileButton(page).evaluate((button) => {
        button.click();
        button.click();
      });
      await fileButton(page).dblclick({ force: true });
      expect(await sent(page)).toBe(1);
      await expect(fileButton(page)).toBeDisabled();
      await expect(page.locator("#itsaCheckBackBtn")).toBeDisabled();

      await page.evaluate(() => window.answer("filed"));
      await expect(checkPage(page)).toBeHidden();
      await expect(page.locator("#theForm")).toBeHidden();
      expect(await sent(page)).toBe(1);
    });

    test("keeps every figure on the way back", async ({ page }) => {
      await openCheckPageSite(page, check);
      const typed = formValuesOf(check).map((value, index) => (index === 0 ? "123.45" : value));
      await page.locator("#field0").evaluate((input) => (input.value = "123.45"));
      await page.locator("#checkBtn").click();
      await page.getByRole("button", { name: "Back to the form" }).click();

      await expect(checkPage(page)).toBeHidden();
      await expect(page.locator("#theForm")).toBeVisible();
      await expect(page.locator("#checkBtn")).toBeFocused();
      expect(await formValues(page)).toEqual(typed);

      await page.locator("#checkBtn").click();
      await expect(page.locator("#itsaCheckConfirmation")).not.toBeChecked();
    });

    test("reads at every width, in both languages and both colour schemes, and passes axe", async ({ page }, testInfo) => {
      testInfo.setTimeout(120_000);
      for (const language of ["en", "cy"]) {
        await openCheckPageSite(page, check, { language });
        await page.locator("#checkBtn").click();
        const words = WORDS[check.kind][language];
        await expect(checkPage(page).getByRole("heading", { level: 2 })).toHaveText(words.heading);
        await expect(fileButton(page)).toHaveText(words.file);
        await expect(checkPage(page).getByRole("heading", { level: 3 })).toHaveText(words.confirmHeading);
        await page.addScriptTag({ path: AXE_PATH });
        for (const colorScheme of ["light", "dark"]) {
          await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
          for (const width of WIDTHS) {
            await page.setViewportSize({ width, height: 900 });
            const where = `${language} ${colorScheme} ${width}`;
            await settleStyles(page);
            expect(await tooWide(page), where).toEqual([]);
            const violations = await page.evaluate(
              async (tags) =>
                (await window.axe.run("#checkPage", { runOnly: tags })).violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`),
              WCAG_TAGS,
            );
            expect(violations, where).toEqual([]);
            await checkPage(page).screenshot({
              path: path.join("target/itsa-check-page", `${check.name.replaceAll(" ", "-")}-${where.replaceAll(" ", "-")}.png`),
            });
          }
        }
      }
    });
  });
}

const annual = caseNamed("self-employment annual submission");

test("a Change link opens the closed section that holds the claim and puts focus on its field", async ({ page }) => {
  await openCheckPageSite(page, annual);
  await page.locator("#checkBtn").click();
  await checkPage(page).getByRole("link", { name: "Change Class 4 National Insurance exemption reason" }).click();
  await expect(page.locator("#lastSection")).toHaveAttribute("open", "");
  await expect(page.locator("#field3")).toBeFocused();
  expect(await formValues(page)).toEqual(formValuesOf(annual));
});

test("only a typed figure has a Change link", async ({ page }) => {
  await openCheckPageSite(page, annual);
  await page.locator("#checkBtn").click();
  await expect(checkPage(page).getByRole("link", { name: /^Change / })).toHaveCount(2);
});

for (const answer of ["not-filed", "error"]) {
  test(`a filing that ends ${answer} can be pressed again, with the confirmation kept`, async ({ page }) => {
    await openCheckPageSite(page, annual);
    await page.locator("#checkBtn").click();
    await page.locator("#itsaCheckConfirmation").check();
    await fileButton(page).click();
    await checkPage(page).getByRole("link", { name: "Change Basis period adjustment" }).click();
    await expect(checkPage(page)).toBeVisible();
    await page.evaluate((value) => window.answer(value), answer);
    await expect(fileButton(page)).toBeEnabled();
    await expect(page.locator("#itsaCheckConfirmation")).toBeChecked();
    await fileButton(page).click();
    expect(await sent(page)).toBe(2);
  });
}

test("no second press sends while the browser leaves for HMRC's sign-in", async ({ page }) => {
  await openCheckPageSite(page, annual);
  await page.locator("#checkBtn").click();
  await page.locator("#itsaCheckConfirmation").check();
  await fileButton(page).click();
  await page.evaluate(() => window.answer("leaving"));
  await expect(checkPage(page)).toBeVisible();
  await fileButton(page).evaluate((button) => button.click());
  await expect(fileButton(page)).toBeDisabled();
  expect(await sent(page)).toBe(1);
});

test("a figure that names neither its record nor how it was typed is refused", async ({ page }) => {
  await openCheckPageSite(page, { ...annual, sections: [{ figures: [{ label: "Turnover", amount: 1 }] }] });
  const refusals = [];
  page.on("pageerror", (error) => refusals.push(error.message));
  await page.locator("#checkBtn").click();
  await expect.poll(() => refusals).toEqual(['The figure "Turnover" names neither its record nor how it was typed']);
  await expect(page.locator("#theForm")).toBeVisible();
});
