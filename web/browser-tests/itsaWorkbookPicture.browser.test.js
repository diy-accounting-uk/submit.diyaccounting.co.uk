// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaWorkbookPicture.browser.test.js
// The picture of the profit and loss tab under the load button of the three self-employment forms: the switch between the
// three products, the words around it in both languages, the full-size picture a press opens, and its place in a load:
// it goes when the figures fill, comes back when they go, and hides no line that says why nothing filled.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { loadTaxDataForBook, saveWorkbook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, declineConsent, SITE_ORIGIN } from "./serveRealSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PERIOD_PAGE = "selfEmploymentPeriod";
const PAGES = [PERIOD_PAGE, "selfEmploymentPeriodAmend", "annualSubmission"];
const IMAGES = "/images/spreadsheets/diyaccounting-spreadsheets-itsa-";
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/itsa-workbook-picture";
const ALT = "The Profit and Loss tab of your DIY Accounting workbook. Submit reads the quarter's figures from the whole workbook.";
const SHOWS = "The picture shows the row names, the year's total and April to June.";
const PRODUCTS = [
  [
    "Self Employed",
    "se-profit-and-loss-account",
    `${SHOWS} Drop the package zip, or Financialaccounts.xlsx with the other workbooks from the same folder. Financialaccounts.xlsx on its own is not read.`,
  ],
  ["Basic Sole Trader", "bst-profit-and-loss-acc", `${SHOWS} Drop GB_Accounts_Basic_Sole_Trader.xlsx or the package zip.`],
  ["Taxi Driver", "taxi-profit-and-loss-acc", `${SHOWS} Drop GB_Accounts_Taxi_Driver.xlsx or the package zip.`],
];

const picture = (page) => page.locator("#itsaWorkbookPicture");
const image = (page) => page.locator("#itsaWorkbookPictureImage");

async function openForm(page, name, { language = "en", withoutPicture = null } = {}) {
  await declineConsent(page);
  await page.addInitScript((siteLanguage) => localStorage.setItem("siteLanguage", siteLanguage), language);
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url) => {
      if (url.pathname === "/api/v1/bundle") {
        return { bundles: [{ bundleId: "resident-pro", allocated: true, tokensGranted: 100, tokensRemaining: 100 }], tokensRemaining: 100 };
      }
      return url.pathname.startsWith("/api/v1/hmrc/") ? {} : undefined;
    },
  });
  if (withoutPicture) await page.route(withoutPicture, (route) => route.abort());
  await page.addInitScript(() => {
    sessionStorage.setItem("hmrcGrantId", "grant-1");
    sessionStorage.setItem("hmrcTokenScope", "read:self-assessment write:self-assessment");
  });
  await page.goto(`${SITE_ORIGIN}/hmrc/itsa/${name}.html`);
  if (name === "annualSubmission") {
    await page.locator("#nino").fill("AA123456A");
    await page.locator("#businessId").fill("XAIS12345678901");
    await page.locator("#taxYear").selectOption("2025-26");
    await page.locator("#loadBtn").click();
  }
  if (!withoutPicture) await expect(image(page)).toBeVisible();
}

// decode() settles for the image's current source, so a check made just after a switch waits for the new picture.
async function expectLoaded(img) {
  await img.evaluate((node) => {
    node.loading = "eager";
    node.decoding = "sync";
    return node.decode().catch(() => {});
  });
  await expect.poll(() => img.evaluate((node) => node.complete && node.naturalWidth)).toBeGreaterThan(0);
}

async function axeViolations(page, selector) {
  await page.addScriptTag({ path: AXE_CORE_PATH });
  const results = await page.evaluate(
    ({ include, tags }) => window.axe.run({ include: [[include]] }, { runOnly: { type: "tag", values: tags } }),
    { include: selector, tags: WCAG_TAGS },
  );
  return results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(", ")}`);
}

// A new Basic Sole Trader's workbook, with one sale, as the DIYA-GL pages save it.
async function basicSoleTraderWorkbook() {
  const start = { product: "bst", businessName: "Marsh Joinery", yearEnd: "2027-04-05" };
  const book = buildNewBook(start, await loadTaxDataForBook(buildNewBook(start)));
  const [accountMainID] = Object.keys(book.accounts.sales);
  const lines = [
    {
      entryNumber: "S-1",
      sourceJournalID: "sales",
      postingDate: "2026-05-04",
      accountMainID,
      amount: 1200,
      documentType: "invoice",
      documentReference: "INV-1",
      detailComment: "Shelves",
    },
  ];
  const { workbook } = await saveWorkbook(book, lines);
  return {
    name: "GB_Accounts_Basic_Sole_Trader.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(workbook),
  };
}

test.describe("the picture beside the load button of the self-employment forms", () => {
  test.beforeAll(() => fs.mkdirSync(SCREENSHOT_DIR, { recursive: true }));

  for (const name of PAGES) {
    test(`${name}: each button shows its product's picture, at its file's size, with the file to drop`, async ({ page }) => {
      await openForm(page, name);
      expect(await page.evaluate(() => document.getElementById("booksImportDrop").nextElementSibling.id)).toBe("itsaWorkbookPicture");
      await expect(page.locator(".workbook-picture__frame .workbook-picture__example")).toHaveText("Example");
      for (const [label, file, caption] of PRODUCTS) {
        const button = picture(page).getByRole("button", { name: label, exact: true });
        if (label !== PRODUCTS[0][0]) await button.click();
        await expect(button).toHaveAttribute("aria-pressed", "true");
        await expect(picture(page).locator('[aria-pressed="true"]')).toHaveCount(1);
        await expect(image(page)).toHaveAttribute("src", `${IMAGES}${file}-480.webp`);
        await expect(image(page)).toHaveAttribute("alt", name === "annualSubmission" ? ALT.replace("quarter's", "year's") : ALT);
        await expect(page.locator("#itsaWorkbookPictureCaption")).toHaveText(caption);
        for (const id of ["#itsaWorkbookPictureImage", "#itsaWorkbookPictureLarge"]) {
          const size = await page.locator(id).evaluate(async (img) => {
            const stored = new Image();
            stored.src = img.getAttribute("src");
            await stored.decode();
            return {
              file: [stored.naturalWidth, stored.naturalHeight],
              page: [img.getAttribute("width"), img.getAttribute("height")].map(Number),
            };
          });
          expect(size.page).toEqual(size.file);
        }
      }
    });
  }

  test("a loaded workbook switches the picture to its product and puts it away, and a change of period brings it back", async ({
    page,
  }) => {
    await openForm(page, PERIOD_PAGE);
    await page.locator("#taxYear").selectOption("2026-27");
    await page.locator("#periodEndDate").fill("2026-07-05");
    await page.locator("#booksImportChoose").scrollIntoViewIfNeeded();
    await page.locator("#booksImportFile").setInputFiles(await basicSoleTraderWorkbook());
    await expect(page.locator("#turnover")).toHaveValue("1,200.00");
    await expect(picture(page)).toBeHidden();
    await expect(page.locator("#booksImportStatus")).toBeInViewport();

    await page.locator("#taxYear").selectOption("2025-26");
    await expect(picture(page)).toBeVisible();
    await expect(picture(page)).toHaveAttribute("data-product", "bst");
  });

  for (const name of [PERIOD_PAGE, "annualSubmission"]) {
    test(`${name}: a file that fills nothing leaves the picture, and the line that says why is on the screen`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 700 });
      await openForm(page, name);
      await page
        .locator("#booksImportFile")
        .setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("no records") });
      await expect(page.locator("#booksImportStatus")).toContainText("notes.txt");
      await expect(page.locator("#booksImportStatus")).toBeInViewport();
      await expect(picture(page)).toBeVisible();
    });
  }

  for (const file of ["itsa-taxi.json", "itsa-workbook-picture.js"])
    test(`a form that does not get ${file} works without its picture`, async ({ page }) => {
      await openForm(page, PERIOD_PAGE, { withoutPicture: `**/${file}` });
      await page.locator("#taxYear").selectOption("2026-27");
      await page.locator("#periodEndDate").fill("2026-07-05");
      await page.locator("#booksImportFile").setInputFiles(await basicSoleTraderWorkbook());
      await expect(page.locator("#turnover")).toHaveValue("1,200.00");
      await expect(picture(page)).toHaveCount(0);
    });

  test("the Welsh form names the picture, the rows and the file in Welsh", async ({ page }) => {
    await openForm(page, PERIOD_PAGE, { language: "cy" });
    await expect(image(page)).toHaveAttribute(
      "alt",
      "Tab Elw a Cholled eich llyfr gwaith DIY Accounting. Mae Submit yn darllen ffigurau’r chwarter o’r llyfr gwaith cyfan.",
    );
    await expect(picture(page).getByRole("button", { name: "Hunangyflogedig" })).toBeVisible();
    await expect(page.locator(".workbook-picture__frame .workbook-picture__example")).toHaveText("Enghraifft");
    await picture(page).getByRole("button", { name: "Taxi Driver" }).click();
    await expect(page.locator("#itsaWorkbookPictureCaption")).toHaveText(
      "Mae’r llun yn dangos enwau’r rhesi, cyfanswm y flwyddyn ac Ebrill i Fehefin. Gollyngwch GB_Accounts_Taxi_Driver.xlsx neu’r zip pecyn.",
    );
  });

  for (const language of ["en", "cy"]) {
    for (const width of [1440, 390, 320]) {
      for (const name of PAGES) {
        test(`${name} passes axe and fits the page at ${width} px in ${language}, with the picture closed and open`, async ({ page }) => {
          await page.setViewportSize({ width, height: 900 });
          await openForm(page, name, { language });
          await expectLoaded(image(page));
          expect(await axeViolations(page, "#mainContent")).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          await page.locator("section.books-import").screenshot({ path: `${SCREENSHOT_DIR}/${name}-${language}-${width}.png` });

          await page.locator("#itsaWorkbookPictureOpen").click();
          await expectLoaded(page.locator("#itsaWorkbookPictureLarge"));
          await expect(page.locator("#itsaWorkbookPictureDialogHeading")).toBeInViewport({ ratio: 1 });
          await expect(page.locator("#itsaWorkbookPictureClose")).toBeInViewport({ ratio: 1 });
          expect(await axeViolations(page, "#itsaWorkbookPictureDialog")).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          await page.screenshot({ path: `${SCREENSHOT_DIR}/${name}-${language}-${width}-open.png` });
          await page.locator("#itsaWorkbookPictureClose").click();
          await expect(page.locator("#itsaWorkbookPictureOpen")).toBeFocused();
        });
      }
    }
  }
});
