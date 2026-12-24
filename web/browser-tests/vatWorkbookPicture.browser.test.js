// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/vatWorkbookPicture.browser.test.js
// The picture of the VAT workbook's quarter tab under the load button: the product switch, the
// quarter for the form's period, the product of a loaded spreadsheet, and the full size picture a
// press opens.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SITE = "http://localhost:3000";
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/vat-workbook-picture";
const IMAGES = "/images/spreadsheets/";

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
};

async function serveSite(page, { language = "en" } = {}) {
  await page.addInitScript((siteLanguage) => {
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("siteLanguage", siteLanguage);
    localStorage.setItem("cognitoIdToken", "mock-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email: "owen@example.com" }));
  }, language);
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      const body = url.pathname === "/api/v1/bundle" ? { bundles: [], tokensRemaining: 0 } : {};
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      return;
    }
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      await route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "text/plain",
        body: fs.readFileSync(filePath),
      });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
}

async function openVatPage(page, options) {
  await serveSite(page, options);
  await page.goto(SITE + "/hmrc/vat/submitVat.html", { waitUntil: "load" });
  await expect(page.locator("#vatWorkbookPictureImage")).toBeVisible();
}

// decode() settles for the image's current source, so a check made just after a product switch waits
// for the new picture and not the one it replaces.
async function expectPictureLoaded(image) {
  await image.evaluate((img) => {
    img.loading = "eager";
    return img.decode().catch(() => {});
  });
  await expect.poll(() => image.evaluate((img) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
}

async function axeViolations(page, selectors) {
  await page.addScriptTag({ path: AXE_CORE_PATH });
  const results = await page.evaluate(
    async ({ include, tags }) => window.axe.run({ include }, { runOnly: { type: "tag", values: tags } }),
    { include: selectors.map((selector) => [selector]), tags: WCAG_TAGS },
  );
  return results.violations.map(
    (violation) => `${violation.id}: ${violation.help} (${violation.nodes.map((node) => node.target).join(", ")})`,
  );
}

test.describe("the picture beside the VAT load button", () => {
  test.beforeAll(() => fs.mkdirSync(SCREENSHOT_DIR, { recursive: true }));

  test("shows the Self Employed VATQtr1 tab first, and the Company tab when Company is pressed", async ({ page }) => {
    await openVatPage(page);
    const picture = page.locator("#vatWorkbookPictureImage");
    await expect(page.locator(".workbook-picture__frame .workbook-picture__example")).toHaveText("Example");
    await expect(page.locator(".workbook-picture__frame .workbook-picture__example")).toBeVisible();
    // The picture sits in the spreadsheet card, right after the load button's drop zone.
    expect(await page.evaluate(() => document.getElementById("booksImportDrop").nextElementSibling.id)).toBe("vatWorkbookPicture");
    await expect(picture).toHaveAttribute("src", `${IMAGES}diyaccounting-spreadsheets-vat-se-vatqtr1-480.webp`);
    await expect(picture).toHaveAttribute(
      "srcset",
      `${IMAGES}diyaccounting-spreadsheets-vat-se-vatqtr1-480.webp 480w, ${IMAGES}diyaccounting-spreadsheets-vat-se-vatqtr1-980.webp 980w`,
    );
    await expect(picture).toHaveAttribute(
      "alt",
      "The VATQtr1 tab of Vat.xlsx in the DIY Accounting Self Employed package. VAT return boxes 1 to 7 are marked.",
    );
    await expectPictureLoaded(picture);
    await expect(page.locator("#vatWorkbookPictureCaption")).toHaveText(
      "Drop the package zip, or Vat.xlsx with the other workbooks from the same folder. Vat.xlsx on its own is not read.",
    );
    await expect(page.getByRole("button", { name: "Self Employed" })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "Company" }).click();
    await expect(page.getByRole("button", { name: "Company" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Self Employed" })).toHaveAttribute("aria-pressed", "false");
    await expect(picture).toHaveAttribute("src", `${IMAGES}diyaccounting-spreadsheets-vat-ltd-vatqtr1-480.webp`);
    await expect(picture).toHaveAttribute(
      "alt",
      "The VATQtr1 tab of Vatreturns.xlsx in the DIY Accounting Company package. The nine VAT return boxes are marked.",
    );
    await expectPictureLoaded(picture);
    await expect(page.locator("#vatWorkbookPictureCaption")).toContainText("or Vatreturns.xlsx with the other workbooks");
  });

  test("gives each picture the size its file has, and stands Example clear of the first row", async ({ page }) => {
    await openVatPage(page);
    for (const product of ["Self Employed", "Company"]) {
      await page.getByRole("button", { name: product }).click();
      for (const id of ["#vatWorkbookPictureImage", "#vatWorkbookPictureLarge"]) {
        const size = await page.locator(id).evaluate(async (img) => {
          const file = new Image();
          file.src = img.getAttribute("src");
          await file.decode();
          return {
            file: [file.naturalWidth, file.naturalHeight],
            page: [Number(img.getAttribute("width")), Number(img.getAttribute("height"))],
          };
        });
        expect(size.page).toEqual(size.file);
      }
      const gap = await page.evaluate(() => {
        const example = document.querySelector(".workbook-picture__frame .workbook-picture__example").getBoundingClientRect();
        return document.getElementById("vatWorkbookPictureImage").getBoundingClientRect().top - example.bottom;
      });
      expect(gap).toBeGreaterThanOrEqual(0);
    }
  });

  test("shows the quarter tab whose period ends in the month the form's period ends", async ({ page }) => {
    await openVatPage(page);
    await page.fill("#periodStart", "2026-07-01");
    await page.fill("#periodEnd", "2026-09-30");
    await page.locator("#periodEnd").dispatchEvent("change");
    await expect(page.locator("#vatWorkbookPictureImage")).toHaveAttribute(
      "src",
      `${IMAGES}diyaccounting-spreadsheets-vat-se-vatqtr2-480.webp`,
    );
    await expect(page.locator("#vatWorkbookPictureImage")).toHaveAttribute("alt", /^The VATQtr2 tab of Vat\.xlsx/);
  });

  test("switches to the product of a loaded spreadsheet", async ({ page }) => {
    await openVatPage(page);
    await page.evaluate(() =>
      window.booksImport.restoreVatFill(
        { route: "spreadsheet", fileName: "Company.zip", periodEnd: "2027-05-31" },
        {},
        { product: "Company" },
      ),
    );
    await page.locator("#vatChangeSourceButton").click();
    await expect(page.getByRole("button", { name: "Company" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#vatWorkbookPicture")).toHaveAttribute("data-product", "ltd");

    // A DIYA-GL book's fill leaves the picture as it is.
    await page.getByRole("button", { name: "Self Employed" }).click();
    await page.evaluate(() =>
      window.booksImport.restoreVatFill({ route: "diya-gl-book", fileName: "book.diya-gl.zip" }, {}, { product: "Company" }),
    );
    await expect(page.locator("#vatBoxes")).toHaveAttribute("data-fill-route", "diya-gl-book");
    await expect(page.locator("#vatWorkbookPicture")).toHaveAttribute("data-product", "se");
  });

  test("the Welsh page names the tab and the boxes in Welsh", async ({ page }) => {
    await openVatPage(page, { language: "cy" });
    await expect(page.locator("#vatWorkbookPictureImage")).toHaveAttribute(
      "alt",
      "Tab VATQtr1 yn Vat.xlsx ym mhecyn Hunangyflogedig DIY Accounting. Mae blychau 1 i 7 y Ffurflen TAW wedi’u marcio.",
    );
    await expect(page.getByRole("button", { name: "Cwmni" })).toBeVisible();
    await expect(page.locator(".workbook-picture__frame .workbook-picture__example")).toHaveText("Enghraifft");
  });

  for (const width of [390, 320]) {
    test.describe(`on a ${width} px touch screen`, () => {
      test.use({ hasTouch: true, isMobile: true });
      test(`a tap at ${width} px opens the 980 pixel picture and the close button closes it`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openVatPage(page);
        await page.locator("#vatWorkbookPictureOpen").tap();
        const dialog = page.locator("#vatWorkbookPictureDialog");
        await expect(dialog).toBeVisible();
        await expect(dialog.locator(".workbook-picture__example")).toBeVisible();
        const large = page.locator("#vatWorkbookPictureLarge");
        await expect(large).toHaveAttribute("src", `${IMAGES}diyaccounting-spreadsheets-vat-se-vatqtr1-980.webp`);
        await expectPictureLoaded(large);
        expect(await large.evaluate((img) => img.getBoundingClientRect().width)).toBe(980);
        // The page does not scroll sideways; the picture scrolls inside the dialog.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: `${SCREENSHOT_DIR}/open-${width}.png` });
        await page.locator("#vatWorkbookPictureClose").tap();
        await expect(dialog).toBeHidden();
        await expect(page.locator("#vatWorkbookPictureOpen")).toBeFocused();

        await page.locator("#vatWorkbookPictureOpen").tap();
        await expect(dialog).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
      });
    });
  }

  for (const width of [1440, 390, 320]) {
    for (const scheme of ["light", "dark"]) {
      test(`passes axe and fits the page at ${width} px in ${scheme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: scheme });
        await openVatPage(page);
        await expectPictureLoaded(page.locator("#vatWorkbookPictureImage"));
        expect(await axeViolations(page, [".vat-routes"])).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page
          .locator(".vat-route-card")
          .first()
          .screenshot({ path: `${SCREENSHOT_DIR}/card-se-${width}-${scheme}.png` });

        await page.getByRole("button", { name: "Company" }).click();
        await expectPictureLoaded(page.locator("#vatWorkbookPictureImage"));
        await page
          .locator(".vat-route-card")
          .first()
          .screenshot({ path: `${SCREENSHOT_DIR}/card-ltd-${width}-${scheme}.png` });

        await page.locator("#vatWorkbookPictureOpen").click();
        await expectPictureLoaded(page.locator("#vatWorkbookPictureLarge"));
        expect(await axeViolations(page, ["#vatWorkbookPictureDialog"])).toEqual([]);
        await page.screenshot({ path: `${SCREENSHOT_DIR}/open-ltd-${width}-${scheme}.png` });
      });
    }
  }
});
