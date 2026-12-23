// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/bundlesNextForm.browser.test.js
// The way from the VAT form to a bundle and back: the form's link carries its path, the Bundles page
// offers one button to the form once a bundle that opens it is held, and a path to another site is
// refused. Also the help on the Bundles page for a person who has only the quarter's totals.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite, declineConsent, SITE_ORIGIN } from "./serveRealSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const FORM = "/hmrc/vat/submitVat.html";
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/bundles-next-form";
const HELD = (bundleId, extra = {}) => ({ bundleId, allocated: true, tokensGranted: 3, tokensRemaining: 3, ...extra });

const OTHER_SITES = [
  "//evil.example/x",
  "/\\evil.example",
  "\\\\evil.example",
  "/\t/evil.example",
  "/\n/evil.example",
  "/%2Fevil.example",
  "/%5Cevil.example",
  "https://evil.example/",
  "javascript:alert(1)",
  "evil.example",
];

// The API as an account sees it: a requested bundle is held from then on.
async function serveAccount(page, { signedIn = true, held = [], language = "en" } = {}) {
  const bundles = [...held];
  await page.addInitScript((siteLanguage) => localStorage.setItem("siteLanguage", siteLanguage), language);
  await serveRealSite(page, {
    signedIn,
    apiHandler: (url, request) => {
      if (url.pathname === "/api/v1/bundle" && request.method() === "POST") {
        bundles.push(HELD(request.postDataJSON().bundleId));
        return { status: "granted" };
      }
      if (url.pathname === "/api/v1/bundle") return { bundles, tokensRemaining: 3 };
      if (url.pathname === "/api/v1/pass/my-passes") return { passes: [] };
      if (url.pathname === "/api/v1/billing/checkout") return { checkoutUrl: `${SITE_ORIGIN}/bundles.html?checkout=success` };
      return undefined;
    },
  });
  return bundles;
}

const bundlesUrl = (next, extra = "") => `${SITE_ORIGIN}/bundles.html?next=${encodeURIComponent(next)}${extra}`;
const dayPassButton = (page) => page.locator('#catalogBundles button[data-bundle-id="day-guest"]');
const continueLink = (page) => page.locator("#continueToFormLink");

async function axeViolations(page) {
  await page.addScriptTag({ path: AXE_CORE_PATH });
  const results = await page.evaluate(
    (tags) => window.axe.run({ include: [["#mainContent"]] }, { runOnly: { type: "tag", values: tags } }),
    WCAG_TAGS,
  );
  return results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target).join(", ")}`);
}

test.describe("from the VAT form to a bundle and back", () => {
  test.beforeAll(() => fs.mkdirSync(SCREENSHOT_DIR, { recursive: true }));

  test("a day pass leads back to the form with the period kept", async ({ page }) => {
    await serveAccount(page);
    await page.addInitScript(() => {
      sessionStorage.setItem("hmrcGrantId", "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f");
      sessionStorage.setItem("hmrcTokenScope", "write:vat read:vat");
    });
    await page.goto(SITE_ORIGIN + FORM, { waitUntil: "load" });
    await declineConsent(page);
    await page.fill("#periodStart", "2026-07-01");
    await page.fill("#periodEnd", "2026-09-30");
    await page.fill("#vatNumber", "123456789");
    await page.locator("#vatNumber").blur();
    await page.locator("#obligationStatus").getByRole("link", { name: "Get a day pass" }).click();

    await expect(page).toHaveURL(bundlesUrl(FORM));
    await expect(dayPassButton(page)).toBeEnabled();
    await expect(page.locator("#continueToForm")).toBeHidden();
    await dayPassButton(page).click();
    await expect(continueLink(page)).toHaveText("Continue to Submit VAT return");
    await expect(continueLink(page)).toBeFocused();
    await expect(page.locator("#continueToForm a")).toHaveCount(1);
    await continueLink(page).click();

    await expect(page).toHaveURL(SITE_ORIGIN + FORM);
    await expect(page.locator("#periodStart")).toHaveValue("2026-07-01");
    await expect(page.locator("#periodEnd")).toHaveValue("2026-09-30");
    await expect(page.locator("#vatNumber")).toHaveValue("123456789");
  });

  test("a bundle that does not open the form offers no way back", async ({ page }) => {
    await serveAccount(page, { held: [HELD("resident-ltd", { stripeSubscriptionId: "sub_1" })] });
    await page.addInitScript((form) => sessionStorage.setItem("bundlesNextForm", form), FORM);
    await page.goto(`${SITE_ORIGIN}/bundles.html?checkout=success`, { waitUntil: "load" });
    await expect(page.locator("#currentBundles")).toContainText("Resident Ltd");
    await page.waitForTimeout(3500);
    await expect(page.locator("#continueToForm")).toBeHidden();
  });

  test("the trip to Stripe keeps the form, and the bundle that arrives offers it", async ({ page }) => {
    const bundles = await serveAccount(page);
    await page.goto(bundlesUrl(FORM), { waitUntil: "load" });
    await declineConsent(page);
    const subscribe = page.locator('button[data-bundle-id="resident-pro"][data-interval="annual"]');
    await expect(subscribe).toBeEnabled();
    bundles.push(HELD("resident-pro", { stripeSubscriptionId: "sub_1" }));
    await subscribe.click();
    await expect(page).toHaveURL(bundlesUrl(FORM));
    await expect(continueLink(page)).toHaveText("Continue to Submit VAT return");
    await expect(continueLink(page)).toHaveAttribute("href", FORM);
  });

  test("a canceled checkout keeps the form for the next choice", async ({ page }) => {
    await serveAccount(page);
    await page.addInitScript((form) => {
      if (window.location.search.includes("checkout=")) sessionStorage.setItem("bundlesNextForm", form);
    }, FORM);
    await page.goto(`${SITE_ORIGIN}/bundles.html?checkout=canceled`, { waitUntil: "load" });
    await expect(dayPassButton(page)).toBeEnabled();
    await dayPassButton(page).click();
    await expect(continueLink(page)).toHaveAttribute("href", FORM);
  });

  test("a signed-out reader signs in and comes back to the Bundles page with the form", async ({ page }) => {
    await serveAccount(page, { signedIn: false });
    await page.goto(bundlesUrl(FORM), { waitUntil: "load" });
    await dayPassButton(page).click();
    await expect(page).toHaveURL(/\/auth\/login\.html\?next=/);
    const target = new URL(page.url()).searchParams.get("next");
    expect(new URL(target, SITE_ORIGIN).href).toBe(bundlesUrl(FORM));
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("postLoginRedirect"))).toBe(target);
  });

  test("the pass form takes the form along to the pass page", async ({ page }) => {
    await serveAccount(page);
    await page.goto(bundlesUrl(FORM), { waitUntil: "load" });
    await expect(page.locator('#passEntryForm input[name="next"]')).toHaveValue(FORM);
  });

  for (const next of OTHER_SITES) {
    test(`a next of ${JSON.stringify(next)} is refused`, async ({ page }) => {
      await serveAccount(page);
      await page.goto(bundlesUrl(next), { waitUntil: "load" });
      await expect(dayPassButton(page)).toBeEnabled();
      await expect(page.locator('#passEntryForm input[name="next"]')).toHaveCount(0);
      await dayPassButton(page).click();
      await expect(dayPassButton(page)).toContainText("Added");
      await expect(page.locator("#continueToForm")).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`^${SITE_ORIGIN}/bundles.html`));
    });
  }

  for (const [form, bundleId, name] of [
    ["/companies-house/fileMicroEntityAccounts.html", "resident-ltd", "Continue to File micro-entity accounts"],
    ["/hmrc/itsa/selfEmploymentPeriod.html", "day-guest", "Continue to File a quarterly update"],
    ["/hmrc/vat/viewVatReturn.html", "day-guest", "Continue to View VAT return"],
  ]) {
    test(`the button to ${form} carries that page's own name`, async ({ page }) => {
      await serveAccount(page, { held: [HELD(bundleId, { stripeSubscriptionId: "sub_1" })] });
      await page.goto(bundlesUrl(form, "&checkout=success"), { waitUntil: "load" });
      await expect(continueLink(page)).toHaveText(name);
      await expect(continueLink(page)).toHaveAttribute("href", form);
    });
  }

  test("a reader of Welsh sent from an English form reads the form's Welsh name", async ({ page }) => {
    await serveAccount(page, { language: "cy" });
    await page.goto(`${SITE_ORIGIN}/cy/bundles.html?next=${encodeURIComponent("/hmrc/vat/vatPayments.html")}`, { waitUntil: "load" });
    await dayPassButton(page).click();
    await expect(continueLink(page)).toHaveText("Parhau i’r dudalen “Taliadau TAW”");
  });

  test("a form with no bundle links to Bundles with its path, and the button leads back", async ({ page }) => {
    await serveAccount(page);
    await page.goto(`${SITE_ORIGIN}/hmrc/vat/vatPayments.html`, { waitUntil: "load" });
    await declineConsent(page);
    await page.evaluate(async () => {
      const { showFailure } = await import("/lib/utils/dom-utils.js");
      showFailure({ status: 403, code: "BUNDLE_ENTITLEMENT_REQUIRED", message: "Forbidden" }, "Could not retrieve VAT payments");
    });
    await page.locator("#statusMessagesContainer").getByRole("link", { name: "Add a bundle" }).click();
    await expect(page).toHaveURL(bundlesUrl("/hmrc/vat/vatPayments.html"));
    await dayPassButton(page).click();
    await expect(continueLink(page)).toHaveText("Continue to VAT payments");
    await continueLink(page).click();
    await expect(page).toHaveURL(`${SITE_ORIGIN}/hmrc/vat/vatPayments.html`);
  });

  test("a page the site does not name gets a plain Continue", async ({ page }) => {
    await serveAccount(page);
    await page.goto(bundlesUrl("/guide.html"), { waitUntil: "load" });
    await dayPassButton(page).click();
    await expect(continueLink(page)).toHaveText("Continue");
  });
});

test.describe("the help for a person who has only the quarter's totals", () => {
  test("is open under the first VAT bundle and names the four rows of the quick entry", async ({ page }) => {
    await serveAccount(page);
    await page.goto(`${SITE_ORIGIN}/bundles.html`, { waitUntil: "load" });
    await expect(dayPassButton(page)).toBeEnabled();
    const help = page.locator("#totalsHelp");
    await expect(help).toHaveAttribute("open", "");
    await expect(help.locator("dt")).toHaveText(["All UK sales", "All EU sales", "All UK costs", "All EU costs"]);
    expect(
      await help.evaluate((details) => details.previousElementSibling.querySelector("[data-bundle-id]").getAttribute("data-bundle-id")),
    ).toBe("resident-vat");
  });

  for (const language of ["en", "cy"]) {
    for (const width of [1440, 390, 320]) {
      for (const scheme of ["light", "dark"]) {
        test(`the page with the button and the help passes axe and fits at ${width} px in ${scheme}, ${language}`, async ({ page }) => {
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({ colorScheme: scheme });
          await serveAccount(page, { language });
          const prefix = language === "cy" ? "/cy" : "";
          await page.goto(`${SITE_ORIGIN}${prefix}/bundles.html?next=${encodeURIComponent(prefix + FORM)}`, { waitUntil: "load" });
          await declineConsent(page);
          await expect(dayPassButton(page)).toBeEnabled();
          await dayPassButton(page).click();
          await expect(continueLink(page)).toHaveText(
            language === "cy" ? "Parhau i’r dudalen “Cyflwyno Ffurflen TAW”" : "Continue to Submit VAT return",
          );
          await expect(continueLink(page)).toHaveAttribute("href", prefix + FORM);
          expect(await axeViolations(page)).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          await page.screenshot({ path: `${SCREENSHOT_DIR}/bundles-${language}-${width}-${scheme}.png`, fullPage: true });
        });
      }
    }
  }
});
