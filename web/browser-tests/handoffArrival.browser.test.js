// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/handoffArrival.browser.test.js
// A page that receives figures from a DIYA-GL page or an assistant's link names them in one line at
// the top: above the sign-in for a visitor who is not signed in, and above the form after sign-in.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { deflateRawSync } from "node:zlib";
import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { readBookSource, writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import JSZip from "jszip";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { foreignBook, posting } from "./foreignPropertyBooks.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SITE = "http://localhost:3000";
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/handoff-arrival";

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const VAT_FIGURES = {
  vatDueSales: 2304.5,
  vatDueAcquisitions: 0,
  vatReclaimedCurrPeriod: 483.5,
  totalValueSalesExVAT: 11522,
  totalValuePurchasesExVAT: 2417,
  totalValueGoodsSuppliedExVAT: 0,
  totalAcquisitionsExVAT: 0,
};

const COMPANY_PERIOD = { periodStart: "2025-04-01", periodEnd: "2026-03-31" };

function handoffOf(kind, period, figures) {
  return { kind, sourceFileName: "harbour.diya-gl.zip", packageVersion: "1.0.0", period, figures };
}

const KINDS = [
  {
    name: "VAT return",
    page: "/hmrc/vat/submitVat.html",
    handoff: handoffOf("vat", { periodStart: "2025-04-01", periodEnd: "2025-06-30" }, VAT_FIGURES),
    summary: "VAT return for 1 April to 30 June 2025, £1,821.00 to pay.",
    signedOut: "Sign in to check and file it.",
    signedIn: "You need a pass to submit it. Get a day pass or a bundle, and this page comes back with your figures.",
  },
  {
    name: "Income Tax quarterly update",
    page: "/hmrc/itsa/selfEmploymentPeriod.html",
    handoff: handoffOf(
      "itsa-quarterly",
      { taxYear: "2025-26", periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" },
      {
        periodIncome: { turnover: 9200, other: 300 },
        periodExpenses: { costOfGoods: 1200.5, carVanTravelExpenses: 400 },
        periodDisallowableExpenses: {},
      },
    ),
    summary: "Income Tax quarterly update for 6 April to 5 July 2025: income £9,500.00, expenses £1,600.50.",
    signedOut: "Sign in to check and file it.",
    signedIn: "Check it in the form below, then file it.",
  },
  {
    name: "Income Tax annual figures",
    page: "/hmrc/itsa/annualSubmission.html",
    handoff: handoffOf("itsa-annual", { taxYear: "2025-26" }, { allowances: { annualInvestmentAllowance: 1500 }, adjustments: {} }),
    summary: "Income Tax annual figures for the 2025\u201126 tax year.",
    signedOut: "Sign in to check and file it.",
    signedIn: "Check it in the form below, then file it.",
  },
  {
    name: "foreign property quarterly update",
    page: "/hmrc/itsa/foreignPropertyPeriod.html",
    handoff: {
      kind: "foreign-property",
      sourceFileName: "marlow.json",
      packageVersion: "1.0.0",
      period: { taxYear: "2025-26", periodStart: "2025-04-06", periodEnd: "2025-07-05" },
      product: "bst",
      bookDeflated: deflateRawSync(foreignBook({ lines: [posting("foreign-property-rents-and-other-receipts", 1000, "NICE")] })).toString(
        "base64url",
      ),
    },
    summary: "Foreign property quarterly update for 6 April to 5 July 2025.",
    signedOut: "Sign in to check and file it.",
    signedIn: "Check it in the form below, then file it.",
  },
  {
    name: "Company Tax Return",
    page: "/companies-house/fileCompanyTaxReturn.html",
    handoff: handoffOf("ct600", COMPANY_PERIOD, { ...COMPANY_PERIOD, companyNumber: "00000007", profitAndLoss: { turnover: 120000 } }),
    summary: "Company Tax Return for 1 April 2025 to 31 March 2026, company 00000007.",
    signedOut: "Sign in to check and file it.",
    signedIn: "The figures go in the form once its company is looked up below.",
  },
  {
    name: "micro-entity accounts",
    page: "/companies-house/fileMicroEntityAccounts.html",
    handoff: handoffOf("micro-entity-accounts", COMPANY_PERIOD, {
      ...COMPANY_PERIOD,
      companyNumber: "00000007",
      profitAndLoss: { turnover: 120000 },
      balanceSheet: { currentYear: { fixedAssets: 4000 }, priorYear: { fixedAssets: 3000 } },
    }),
    summary: "Micro-entity accounts for 1 April 2025 to 31 March 2026, company 00000007.",
    signedOut: "Sign in to check and file them.",
    signedIn: "The figures go in the form once its company is looked up below.",
  },
  {
    name: "small company accounts",
    page: "/companies-house/fileSmallCompanyAccounts.html",
    handoff: handoffOf("small-company-accounts", COMPANY_PERIOD, {
      ...COMPANY_PERIOD,
      companyNumber: "00000007",
      profitAndLoss: { currentYear: { turnover: 120000 } },
      profitAndLossFormat2: { currentYear: { turnover: 120000 } },
      balanceSheet: { currentYear: { fixedAssets: 4000 } },
    }),
    summary: "Small company accounts for 1 April 2025 to 31 March 2026, company 00000007.",
    signedOut: "Sign in to check and file them.",
    signedIn: "The figures go in the form once its company is looked up below.",
  },
];

const FILED = { formBundleNumber: "123456789012", processingDate: "2025-10-14T10:00:01.000Z", paymentIndicator: "BANK" };

function fragmentOf(handoff) {
  return "#books=" + Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url");
}

// The environment of a site whose HMRC calls go to HMRC's test service, so the status line reads sandbox.
const SANDBOX_ENV = "HMRC_BASE_URI=https://test-api.service.hmrc.gov.uk\nHMRC_SANDBOX_BASE_URI=https://test-api.service.hmrc.gov.uk\n";

// The site from web/public, with every API call answered empty; a stored token marks a signed-in visitor.
async function serveSite(page, { env, bundles = () => [], obligation = () => ({ body: {} }) } = {}) {
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      let answer = { body: {} };
      if (url.pathname === "/api/v1/bundle") {
        const held = bundles();
        answer = { body: { bundles: held, tokensRemaining: held.reduce((sum, bundle) => sum + bundle.tokensRemaining, 0) } };
      }
      if (url.pathname === "/api/v1/hmrc/vat/obligation") answer = await obligation(url);
      if (url.pathname === "/api/v1/hmrc/vat/return") answer = { body: { receipt: FILED } };
      await route.fulfill({ status: answer.status ?? 200, contentType: "application/json", body: JSON.stringify(answer.body) });
      return;
    }
    if (env && url.pathname === "/submit.env") {
      await route.fulfill({ status: 200, contentType: "text/plain", body: env });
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

async function signIn(page) {
  await page.evaluate(() => {
    localStorage.setItem("cognitoIdToken", "mock-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email: "owen@example.com" }));
  });
}

// The element that follows the panel: the sign-in panel before sign-in, the form after it.
function followingId(page) {
  return page.evaluate(() => {
    const next = document.getElementById("handoffArrival").nextElementSibling;
    return next.hasAttribute("data-requires-sign-in") ? "data-requires-sign-in" : next.id;
  });
}

async function axeViolationsOfPanel(page) {
  await page.addScriptTag({ path: AXE_CORE_PATH });
  const results = await page.evaluate(
    async (tags) => window.axe.run("#handoffArrival", { runOnly: { type: "tag", values: tags } }),
    WCAG_TAGS,
  );
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

test.describe("the figures a page received, named at the top", () => {
  for (const kind of KINDS) {
    test(`the ${kind.name} figures show above the sign-in, and above the form after sign-in`, async ({ page }) => {
      await serveSite(page);
      await page.goto(SITE + kind.page + fragmentOf(kind.handoff), { waitUntil: "domcontentloaded" });

      const panel = page.locator("#handoffArrival");
      await expect(panel.locator(".handoff-arrival-summary")).toHaveText(kind.summary);
      await expect(panel.locator(".handoff-arrival-next")).toHaveText(kind.signedOut);
      await expect(panel).toBeVisible();
      await expect(page.locator("#signedOutPanel")).toBeVisible();
      expect(await followingId(page)).toBe("signedOutPanel");
      const [panelBox, signInBox] = [await panel.boundingBox(), await page.locator("#signedOutPanel").boundingBox()];
      expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(signInBox.y);

      await signIn(page);
      await page.goto(SITE + kind.page, { waitUntil: "domcontentloaded" });

      await expect(panel.locator(".handoff-arrival-summary")).toHaveText(kind.summary);
      await expect(panel.locator(".handoff-arrival-next")).toHaveText(kind.signedIn);
      await expect(page.locator("#signedOutPanel")).toHaveCount(0);
      expect(await followingId(page)).toBe("data-requires-sign-in");
    });
  }

  test("a sample DIYA-GL book's figures say they cannot be filed, before sign-in and after it, and fill nothing", async ({ page }) => {
    const vat = KINDS[0];
    const sample = { ...vat.handoff, "diya-gl:sample": { scenario: "marlow-joinery", asOf: "2026-06-30" } };
    await serveSite(page);
    await page.goto(SITE + vat.page + fragmentOf(sample), { waitUntil: "domcontentloaded" });

    const panel = page.locator("#handoffArrival");
    await expect(panel.locator(".handoff-arrival-summary")).toHaveText(vat.summary);
    await expect(panel.locator(".handoff-arrival-next")).toHaveText("This is a sample, so it cannot be filed.");
    await expect(panel).toHaveClass(/handoff-arrival--sample/);
    expect(await axeViolationsOfPanel(page)).toEqual([]);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/vat-sample-signed-out.png`, fullPage: false });

    await signIn(page);
    await page.goto(SITE + vat.page, { waitUntil: "domcontentloaded" });

    await expect(panel.locator(".handoff-arrival-next")).toHaveText("This is a sample, so it cannot be filed.");
    await expect(page.locator("#booksImportStatus")).toContainText("come from a sample DIYA-GL book, so they are not filled");
    await expect(page.locator("#vatDueSales")).toHaveValue("");
    await page.screenshot({ path: `${SCREENSHOT_DIR}/vat-sample-signed-in.png`, fullPage: false });
  });

  test("after sign-in the VAT boxes fill from the same figures the panel names", async ({ page }) => {
    const vat = KINDS[0];
    await serveSite(page);
    await page.goto(SITE + vat.page + fragmentOf(vat.handoff), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#handoffArrival")).toBeVisible();

    await signIn(page);
    await page.goto(SITE + vat.page, { waitUntil: "domcontentloaded" });

    await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText(vat.summary);
    await expect(page.locator("#vatDueSales")).toHaveValue("2,304.50");
    await expect(page.locator("#vatReclaimedCurrPeriod")).toHaveValue("483.50");
    await expect(page.locator("#netVatDue")).toHaveValue("1,821.00");
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
  });

  test("a VAT return with more to reclaim than to pay says to reclaim, and one that nets to nothing says so", async ({ page }) => {
    await serveSite(page);
    const reclaim = handoffOf(
      "vat",
      { periodStart: "2024-12-01", periodEnd: "2025-02-28" },
      { ...VAT_FIGURES, vatReclaimedCurrPeriod: 2500 },
    );
    await page.goto(SITE + "/hmrc/vat/submitVat.html" + fragmentOf(reclaim), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText(
      "VAT return for 1 December 2024 to 28 February 2025, £195.50 to reclaim.",
    );

    await page.goto("about:blank");
    const nil = handoffOf(
      "vat",
      { periodStart: "2025-04-01", periodEnd: "2025-06-30" },
      { ...VAT_FIGURES, vatReclaimedCurrPeriod: 2304.5 },
    );
    await page.goto(SITE + "/hmrc/vat/submitVat.html" + fragmentOf(nil), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText(
      "VAT return for 1 April to 30 June 2025, nothing to pay or reclaim.",
    );
  });

  test("the Welsh VAT page names the figures in Welsh", async ({ page }) => {
    const vat = KINDS[0];
    await serveSite(page);
    await page.goto(SITE + "/cy" + vat.page + fragmentOf(vat.handoff), { waitUntil: "domcontentloaded" });

    await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText(
      "Ffurflen TAW ar gyfer 1 Ebrill hyd at 30 Mehefin 2025, £1,821.00 i’w dalu.",
    );
    await expect(page.locator("#handoffArrival .handoff-arrival-next")).toHaveText("Mewngofnodwch i’w gwirio a’i ffeilio.");
  });

  for (const { name, page: pagePath, handoff } of KINDS) {
    const waits = ["ct600", "micro-entity-accounts", "small-company-accounts", "itsa-annual"].includes(handoff.kind);
    test(`a damaged link to the ${name} page ${waits ? "says why in the panel, because the form waits" : "leads to the reason in the form"}`, async ({
      page,
    }) => {
      await serveSite(page);
      await page.addInitScript(() => localStorage.setItem("cognitoIdToken", "mock-id-token"));
      await page.goto(`${SITE}${pagePath}#books=not%20encoded!`, { waitUntil: "load" });
      const panel = page.locator("#handoffArrival");
      await expect(panel).toContainText("The figures sent to this form filled nothing.");
      if (waits) {
        await expect(page.locator("#booksImportStatus")).toBeHidden();
        await expect(panel).toContainText("Open the whole link again");
        await expect(panel.getByRole("link")).toHaveCount(0);
      } else {
        await panel.getByRole("link", { name: "See why, and what to do next" }).click();
        await expect(page.locator("#booksImportStatus")).toBeInViewport({ ratio: 0.99 });
        await expect(page.locator("#booksImportStatus")).toContainText("Open the whole link again");
        await expect(page.locator("#booksImportStatus")).toBeFocused();
        expect(new URL(page.url()).hash).toBe("");
      }
    });
  }

  test("when the script that fills the form does not load, the panel says to load the page again, which puts the figures in", async ({
    page,
  }) => {
    await serveSite(page);
    await page.addInitScript(() => localStorage.setItem("cognitoIdToken", "mock-id-token"));
    await page.route("**/lib/vat-fill.js", (route) => route.abort());
    await page.goto(SITE + KINDS[0].page + fragmentOf(KINDS[0].handoff), { waitUntil: "load" });
    const panel = page.locator("#handoffArrival");
    await expect(panel).toContainText("The figures could not be put in this form.");
    await expect(panel).toContainText("Load the page again to put them in.");
    await expect(panel).not.toContainText("file it");
    await expect(page.locator("#vatDueSales")).toHaveValue("");

    await page.unroute("**/lib/vat-fill.js");
    await page.reload({ waitUntil: "load" });
    await expect(page.locator("#vatDueSales")).toHaveValue("2,304.50");
    await expect(panel).toContainText(KINDS[0].signedIn);
    expect(await page.evaluate(() => sessionStorage.getItem("booksHandoff"))).toBeNull();
  });

  test("on the Company Tax form the link to the reason keeps the form on the screen and the address as it is", async ({ page }) => {
    await serveSite(page);
    await page.addInitScript(() => localStorage.setItem("cognitoIdToken", "mock-id-token"));
    await page.goto(`${SITE}/companies-house/fileCompanyTaxReturn.html`, { waitUntil: "load" });
    await expect(page.locator("#booksImportStatus")).toBeAttached();
    // The form as it stands once the company is looked up, with a line that says why the figures filled nothing.
    await page.evaluate(() => {
      document.getElementById("companyView").style.display = "none";
      document.getElementById("formView").style.display = "block";
      const line = document.getElementById("booksImportStatus");
      line.textContent = "The figures are for another period. Nothing filled.";
      window.handoffArrival.showNothingFilled(line);
    });
    const address = page.url();
    await page.locator("#handoffArrival").getByRole("link", { name: "See why, and what to do next" }).click();
    await expect(page.locator("#booksImportStatus")).toBeFocused();
    await expect(page.locator("#booksImportStatus")).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#companyView")).toBeHidden();
    expect(page.url()).toBe(address);
  });

  test("figures for another kind of filing show no panel", async ({ page }) => {
    await serveSite(page);
    await page.goto(SITE + "/hmrc/itsa/selfEmploymentPeriod.html" + fragmentOf(KINDS[0].handoff), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#signedOutPanel")).toBeVisible();
    await expect(page.locator("#handoffArrival")).toHaveCount(0);
  });

  for (const [language, prefix, words] of [
    ["en", "", ["The figures sent to this form filled nothing.", "Open the whole link again, or make a new one"]],
    ["cy", "/cy", ["Ni lenwodd y ffigurau a anfonwyd i’r ffurflen hon ddim.", "Agorwch y ddolen gyfan eto, neu gwnewch un newydd"]],
  ]) {
    test(`a visitor who is not signed in reads why a damaged link filled nothing, above the sign-in (${language})`, async ({ page }) => {
      await serveSite(page);
      await page.addInitScript((siteLanguage) => localStorage.setItem("siteLanguage", siteLanguage), language);
      await page.goto(`${SITE}${prefix}/hmrc/vat/submitVat.html#books=not%20encoded!`, { waitUntil: "load" });
      await expect(page.locator("#signedOutPanel")).toBeVisible();
      const panel = page.locator("#handoffArrival");
      for (const text of words) await expect(panel).toContainText(text);
      if (language === "cy") await expect(panel).not.toContainText(/\b(the|link|figures)\b/);
      await expect(panel.getByRole("link")).toHaveCount(0);
      expect(await panel.evaluate((node) => node === document.getElementById("mainContent").firstElementChild)).toBe(true);
    });
  }

  for (const signedIn of [true, false]) {
    test(`at 320 pixels the first screen has the line that a link filled nothing (${signedIn ? "signed in" : "not signed in"})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await serveSite(page);
      if (signedIn) await page.addInitScript(() => localStorage.setItem("cognitoIdToken", "mock-id-token"));
      await page.goto(`${SITE}/hmrc/vat/submitVat.html#books=not%20encoded!`, { waitUntil: "load" });
      const line = page.locator("#handoffArrival .handoff-arrival-next");
      await expect(line).toHaveText("The figures sent to this form filled nothing.");
      await expect(line).toBeInViewport({ ratio: 0.99 });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });
  }

  for (const width of [1440, 390, 320]) {
    for (const scheme of ["light", "dark"]) {
      test(`the panel passes axe and fits the page at ${width} px in ${scheme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: scheme });
        await serveSite(page);
        await page.goto(SITE + KINDS[0].page + fragmentOf(KINDS[0].handoff), { waitUntil: "domcontentloaded" });
        const panel = page.locator("#handoffArrival");
        await expect(panel).toBeVisible();

        expect(await axeViolationsOfPanel(page)).toEqual([]);
        const box = await panel.boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: `${SCREENSHOT_DIR}/vat-signed-out-${width}-${scheme}.png`, fullPage: false });

        await signIn(page);
        await page.goto(SITE + KINDS[0].page, { waitUntil: "domcontentloaded" });
        await expect(panel).toBeVisible();
        expect(await axeViolationsOfPanel(page)).toEqual([]);
        await page.screenshot({ path: `${SCREENSHOT_DIR}/vat-signed-in-${width}-${scheme}.png`, fullPage: false });
      });
    }
  }

  // The sample panel and the sandbox status line above it must read as two things: the line is
  // amber, so the panel keeps the records colour and carries an amber warning triangle.
  const SAMPLE_MARK = { "diya-gl:sample": { scenario: "marlow-joinery", asOf: "2026-06-30" } };
  const SANDBOX_SAMPLE_KINDS = [
    { label: "vat", kind: KINDS[0] },
    { label: "itsa", kind: KINDS[1] },
  ];

  async function panelAgainstStatusLine(page) {
    return page.evaluate(() => {
      const panel = document.getElementById("handoffArrival");
      const line = document.querySelector("p.hint[data-feature-status]");
      const style = getComputedStyle(panel);
      const icon = getComputedStyle(panel.querySelector(".handoff-arrival-next"), "::before");
      const probe = (token) => {
        const element = document.createElement("span");
        element.style.color = `var(${token})`;
        document.body.append(element);
        const colour = getComputedStyle(element).color;
        element.remove();
        return colour;
      };
      return {
        status: line?.getAttribute("data-feature-status"),
        lineShown: Boolean(line && !line.hidden),
        lineRule: line ? getComputedStyle(line).borderLeftColor : null,
        panelRule: style.borderLeftColor,
        panelTop: style.borderTopColor,
        records: probe("--c-records"),
        warn: probe("--c-warn"),
        iconColour: icon.backgroundColor,
        iconWidth: icon.width,
      };
    });
  }

  for (const { label, kind } of SANDBOX_SAMPLE_KINDS) {
    for (const width of [1440, 390, 320]) {
      for (const scheme of ["light", "dark"]) {
        test(`a sample ${kind.name} on a sandbox page is told apart from the sandbox line at ${width} px in ${scheme}`, async ({
          page,
        }) => {
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({ colorScheme: scheme });
          await serveSite(page, { env: SANDBOX_ENV });
          await page.goto(SITE + kind.page + fragmentOf({ ...kind.handoff, ...SAMPLE_MARK }), { waitUntil: "domcontentloaded" });

          for (const signedIn of [false, true]) {
            if (signedIn) {
              await signIn(page);
              await page.goto(SITE + kind.page, { waitUntil: "domcontentloaded" });
            }
            const panel = page.locator("#handoffArrival");
            await expect(panel).toHaveClass(/handoff-arrival--sample/);
            await expect(panel.locator(".handoff-arrival-next")).toHaveText("This is a sample, so it cannot be filed.");
            await expect(page.locator('p.hint[data-feature-status="sandbox"]')).toBeVisible();

            const seen = await panelAgainstStatusLine(page);
            expect(seen.panelRule).toBe(seen.records);
            expect(seen.panelTop).toBe(seen.records);
            expect(seen.panelRule).not.toBe(seen.lineRule);
            expect(seen.lineRule).toBe(seen.warn);
            expect(seen.iconColour).toBe(seen.warn);
            expect(seen.iconWidth).toBe("20px");

            expect(await axeViolationsOfPanel(page)).toEqual([]);
            const box = await panel.boundingBox();
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(width);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
            const state = signedIn ? "signed-in" : "signed-out";
            await page.screenshot({ path: `${SCREENSHOT_DIR}/${label}-sample-sandbox-${state}-${width}-${scheme}.png`, fullPage: false });
          }
        });
      }
    }
  }
});

// The one next step of a VAT return whose figures arrived: the sign-in, a pass, HMRC's grant, then the check against
// HMRC's open periods, each named at the top of the page.
test.describe("the next step for a VAT return that arrived with its DIYA-GL book", () => {
  const FORM = "/hmrc/vat/submitVat.html";
  const BOOK_DIR = path.join(process.cwd(), "mcp/test/fixtures/brickwork-pro-ltd-vat");
  const FILE_NAME = "BrickWork Pro Ltd.diya-gl.zip";
  const BOOK_NUMBER = "376543219";
  const OTHER_NUMBER = "239849510";
  const DAY_PASS = { bundleId: "day-guest", allocated: true, tokensGranted: 3, tokensRemaining: 3 };
  const QUARTER = { periodKey: "25C3", start: "2025-07-01", end: "2025-09-30", due: "2025-11-07", status: "O" };
  const OTHER_QUARTER = { periodKey: "25D1", start: "2025-08-01", end: "2025-10-31", due: "2025-12-07", status: "O" };
  const SUMMARY = "VAT return for 1 July to 30 September 2025,";
  const EXPECTED = "HMRC expects this return. Check it in the form below, then file it.";
  const NEXT = "#handoffArrival .handoff-arrival-next";

  let arrived;
  test.beforeAll(async () => {
    const zip = new JSZip();
    for (const name of ["book.toml", "lines.jsonl"]) zip.file(name, fs.readFileSync(path.join(BOOK_DIR, name)));
    const source = await readBookSource(await zip.generateAsync({ type: "uint8array" }), FILE_NAME, { products: PRODUCTS });
    const derived = await deriveVatReturn(source.book, source.lines, { periodEnd: QUARTER.end });
    const figures = Object.fromEntries(Object.keys(VAT_FIGURES).map((name) => [name, derived.hmrc[name]]));
    const document = JSON.parse(writeBookJson(source.book, source.lines));
    arrived = {
      ...handoffOf("vat", { periodStart: derived.periodStart, periodEnd: derived.periodEnd }, figures),
      sourceFileName: FILE_NAME,
      bookId: "0b8f7f0e-6f1e-4b7c-9d2a-5a4c3b2a1908",
      product: "ltd",
      document,
    };
  });

  function linkFor({ withBook = true, vatNumber, ...rest } = {}) {
    const { document, bookId, product, ...figures } = arrived;
    if (!withBook) return fragmentOf({ ...figures, ...rest });
    const carried = structuredClone(document);
    if (vatNumber === null) delete carried.book.entityInformation["diya-gl:vatNumber"];
    else if (vatNumber) carried.book.entityInformation["diya-gl:vatNumber"] = vatNumber;
    const bookDeflated = deflateRawSync(JSON.stringify(carried)).toString("base64url");
    return fragmentOf({ ...figures, bookId, product, bookDeflated, ...rest });
  }

  const listed = (...obligations) => ({ body: { obligations } });

  // The day on the page's clock. Playwright's own clock replaces the Date class, which the reader of DIYA-GL books extends.
  function setToday(page, today) {
    return page.addInitScript((time) => {
      Date.now = () => time;
    }, Date.parse(today));
  }

  // The account and HMRC as the person meets them. Nobody is connected to HMRC until connected is given.
  async function arrive(
    page,
    { bundles = () => [DAY_PASS], obligation = () => listed(QUARTER), connected = true, language = "en", catalogueWaits, ...link } = {},
  ) {
    const read = [];
    await setToday(page, "2025-10-14T10:00:00Z");
    await serveSite(page, {
      bundles,
      obligation: (url) => {
        read.push(url.searchParams.get("vrn"));
        return obligation();
      },
    });
    if (catalogueWaits) {
      await page.route("**/submit.catalogue.toml", async (route) => {
        await catalogueWaits;
        await route.fallback();
      });
    }
    await page.addInitScript(
      ({ siteLanguage, grant }) => {
        localStorage.setItem("siteLanguage", siteLanguage);
        localStorage.setItem("cognitoIdToken", "mock-id-token");
        localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email: "owen@example.com" }));
        if (grant) {
          sessionStorage.setItem("hmrcGrantId", "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f");
          sessionStorage.setItem("hmrcTokenScope", "write:vat read:vat");
        }
      },
      { siteLanguage: language, grant: connected },
    );
    await page.goto(`${SITE}${language === "cy" ? "/cy" : ""}${FORM}${linkFor(link)}`, { waitUntil: "load" });
    await expect(page.locator("#vatDueSales")).not.toHaveValue("");
    return read;
  }

  test("a signed-out reader learns that the figures wait in the tab", async ({ page }) => {
    await serveSite(page);
    await page.goto(SITE + FORM + linkFor(), { waitUntil: "load" });
    const panel = page.locator("#handoffArrival");
    await expect(panel).toContainText(SUMMARY);
    await expect(panel).toContainText("Your figures wait in this tab while you sign in.");
    await expect(panel).not.toContainText("diya-gl.co.uk");
  });

  test("with no bundle and no HMRC grant the pass comes first, and a pass from another tab moves the page on", async ({ page }) => {
    const held = [];
    const read = await arrive(page, { bundles: () => held, connected: false });
    const next = page.locator(NEXT);
    await expect(next).toHaveText(KINDS[0].signedIn);
    await expect(page.locator("#handoffArrivalPass")).toHaveText("Get a pass");
    await expect(page.locator("#handoffArrivalPass")).toHaveAttribute("href", "/bundles.html?next=%2Fhmrc%2Fvat%2FsubmitVat.html");
    await expect(page.locator("#handoffArrivalConnect")).toHaveCount(0);
    await expect(page.locator("#obligationStatus")).toHaveText("");
    await expect(page.locator("#connectHmrcBtn")).toBeHidden();

    held.push(DAY_PASS);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(next).toHaveText("Next, connect to HMRC to check that it expects this return. You come back to this page.");
    await expect(page.locator("#handoffArrivalConnect")).toBeVisible();
    await expect(page.locator("#connectHmrcBtn")).toBeHidden();
    expect(read).toEqual([]);
  });

  test("while HMRC answers, the panel does not ask for a number that the form has", async ({ page }) => {
    await page.addInitScript(() => {
      window.__steps = [];
      new MutationObserver(() => {
        const next = document.querySelector("#handoffArrival .handoff-arrival-next")?.textContent;
        if (next && window.__steps.at(-1) !== next) window.__steps.push(next);
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await arrive(page);
    await expect(page.locator(NEXT)).toHaveText(EXPECTED);
    expect(await page.evaluate(() => window.__steps)).toEqual(["Checking what this return needs next.", EXPECTED]);
  });

  test("the VAT registration number comes from the DIYA-GL book, and HMRC is asked about it", async ({ page }) => {
    const read = await arrive(page);
    await expect(page.locator("#vatNumber")).toHaveValue(BOOK_NUMBER);
    await expect(page.locator("#vatNumberNote")).toHaveText("From your DIYA-GL book.");
    await expect(page.locator(NEXT)).toHaveText(EXPECTED);
    await expect(page.locator("#submitBtn")).toBeEnabled();
    expect(read).toEqual([BOOK_NUMBER]);
  });

  test("a number written with GB and spaces fills as its 9 digits", async ({ page }) => {
    await arrive(page, { vatNumber: "GB 376 5432 19" });
    await expect(page.locator("#vatNumber")).toHaveValue(BOOK_NUMBER);
  });

  test("a DIYA-GL book with no number leaves the field to the person, and the page then asks HMRC", async ({ page }) => {
    const read = await arrive(page, { vatNumber: null });
    await expect(page.locator("#vatNumber")).toHaveValue("");
    await expect(page.locator(NEXT)).toHaveText(
      "Enter your VAT registration number in the form below. This page then checks that HMRC expects this return.",
    );
    expect(read).toEqual([]);
    await page.locator("#vatNumber").pressSequentially(BOOK_NUMBER);
    await expect(page.locator(NEXT)).toHaveText(EXPECTED);
    await expect(page.locator("#vatNumberNote")).toHaveText("");
    expect(read).toEqual([BOOK_NUMBER]);
  });

  test("a form that already has another business's number says so beside the number", async ({ page }) => {
    await page.addInitScript((number) => sessionStorage.setItem("vat_form_draft", JSON.stringify({ vatNumber: number })), OTHER_NUMBER);
    await arrive(page);
    await page.fill("#vatNumber", OTHER_NUMBER);
    await expect(page.locator("#vatNumberNote")).toHaveText(
      "Your DIYA-GL book has VAT registration number 376543219, and this form has 239849510. Check which business this return is for.",
    );
    await expect(page.locator(NEXT)).toContainText("Check which business this return is for.");
    await expect(page.locator("#submitBtn")).toBeDisabled();
    await expect(page.locator("#submitOffReason")).toHaveText(
      "You cannot submit: these figures are from the DIYA-GL book of VAT registration number 376543219, and this form has 239849510. Enter 376543219, or open the DIYA-GL book of 239849510.",
    );
    await expect(page.locator("#vatPayBy")).toHaveCount(0);

    await page.getByRole("button", { name: "Use 376543219" }).click();
    await expect(page.locator("#vatNumber")).toHaveValue(BOOK_NUMBER);
    await expect(page.locator("#vatNumber")).toBeFocused();
    await expect(page.locator("#useBookVatNumber")).toBeHidden();
    await expect(page.locator("#vatNumberNote")).toHaveText("From your DIYA-GL book.");
    await expect(page.locator(NEXT)).toHaveText(EXPECTED);
    await expect(page.locator("#submitBtn")).toBeEnabled();
    await expect(page.locator("#submitOffReason")).toHaveText("");
    await expect(page.locator("#vatPayBy")).toHaveText("Pay HMRC by 7 November 2025");
  });

  test("the reason that Submit is off for two VAT numbers is in Welsh on the Welsh page", async ({ page }) => {
    await arrive(page, { language: "cy" });
    await page.fill("#vatNumber", OTHER_NUMBER);
    await expect(page.locator("#submitOffReason")).toHaveText(
      "Ni allwch gyflwyno: daw’r ffigurau hyn o lyfr DIYA-GL y rhif cofrestru TAW 376543219, ac mae gan y ffurflen hon 239849510. Rhowch 376543219, neu agorwch lyfr DIYA-GL 239849510.",
    );
  });

  test("another business's DIYA-GL book replaces the number that the book before it filled, also after a reload", async ({ page }) => {
    await arrive(page);
    await expect(page.locator("#vatNumber")).toHaveValue(BOOK_NUMBER);
    for (const number of [OTHER_NUMBER, BOOK_NUMBER]) {
      await page.goto("about:blank");
      await page.goto(SITE + FORM + linkFor({ vatNumber: number }), { waitUntil: "load" });
      await expect(page.locator("#vatNumber")).toHaveValue(number);
      await expect(page.locator("#vatNumberNote")).toHaveText("From your DIYA-GL book.");
      await expect(page.locator("#submitBtn")).toBeEnabled();
    }
  });

  test("figures that are not those of the link's DIYA-GL book give way to the book's, and the form says which, also after a reload", async ({
    page,
  }) => {
    const figures = { ...arrived.figures, vatDueSales: 55.8, totalValueSalesExVAT: 279 };
    await arrive(page, { figures });
    const note = page.locator("#vatPeriodNote");
    const words =
      "The link's figures were not those of the DIYA-GL book that came with it, so the boxes hold the book's: " +
      "box 1 is £5,580.00 in the book and was £55.80 in the link; box 6 is £27,900 in the book and was £279 in the link.";
    for (const again of [false, true]) {
      if (again) await page.goto(SITE + FORM, { waitUntil: "load" });
      await expect(page.locator("#vatDueSales")).toHaveValue("5,580.00");
      await expect(page.locator("#totalValueSalesExVAT")).toHaveValue("27,900");
      await expect(page.locator("#netVatDue")).toHaveValue("216.00");
      await expect(note).toHaveText(words);
      await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText(`${SUMMARY} £216.00 to pay.`);
      await expect(page.locator(NEXT)).toHaveText(EXPECTED);
    }
  });

  test("figures that are the book's are filled with no note, and ones that the book cannot give are said to be the link's", async ({
    page,
  }) => {
    await arrive(page);
    await expect(page.locator(NEXT)).toHaveText(EXPECTED);
    await expect(page.locator("#vatPeriodNote")).toHaveText("");
    const { figures, document: whole, product, bookId, ...rest } = arrived;
    const unregistered = structuredClone(whole);
    unregistered.book.entityInformation["diya-gl:vatRegistered"] = false;
    const bookDeflated = deflateRawSync(JSON.stringify(unregistered)).toString("base64url");
    await page.goto("about:blank");
    await page.goto(SITE + FORM + fragmentOf({ ...rest, figures, product, bookId, bookDeflated }), { waitUntil: "load" });
    await expect(page.locator("#vatPeriodNote")).toContainText("The figures are the link's. They could not be worked out");
    await expect(page.locator("#vatDueSales")).toHaveValue("5,580.00");
  });

  test("a period changed and changed back keeps the book's number, so another number still turns Submit off", async ({ page }) => {
    await arrive(page);
    await expect(page.locator(NEXT)).toHaveText(EXPECTED);
    await page.selectOption("#obligationChoice", "another");
    await page.fill("#periodEnd", "2025-10-31");
    await expect(page.locator("#vatDueSales")).toHaveValue("");
    await page.fill("#periodEnd", QUARTER.end);
    await expect(page.locator("#vatDueSales")).toHaveValue("5,580.00");
    await expect(page.locator("#vatNumberNote")).toHaveText("From your DIYA-GL book.");
    await page.fill("#vatNumber", OTHER_NUMBER);
    await expect(page.locator("#submitBtn")).toBeDisabled();
    await expect(page.locator("#submitOffReason")).toContainText("Enter 376543219");
  });

  test("Submit waits for HMRC's list of periods, and an answer of 500 is named in the panel", async ({ page }) => {
    let answer;
    const waits = new Promise((resolve) => (answer = resolve));
    await arrive(page, { obligation: () => waits });
    await expect(page.locator("#submitBtn")).toBeDisabled();
    await expect(page.locator("#submitOffReason")).toHaveText("Checking what this return needs next.");
    answer({ status: 500, body: {} });
    await expect(page.locator(NEXT)).toContainText("HMRC gave no answer about this period.");
    await expect(page.locator("#submitBtn")).toBeEnabled();
    await expect(page.locator("#submitOffReason")).toHaveText("");
  });

  test("a period HMRC does not expect turns the button off and lists the open ones as links to the DIYA-GL book", async ({ page }) => {
    await arrive(page, { obligation: () => listed(OTHER_QUARTER) });
    await expect(page.locator(NEXT)).toHaveText(
      "HMRC is not expecting a return for 1 July to 30 September 2025. It expects these. Choose one to see its figures from your DIYA-GL book:",
    );
    const link = page.locator("#handoffArrival li a");
    await expect(link).toHaveText(["1 August to 31 October 2025"]);
    const address = new URL(await link.getAttribute("href"), SITE);
    expect(address.pathname).toBe("/accounting/ltd.html");
    expect(Object.fromEntries(address.searchParams)).toEqual({ return: "vat", from: "2025-08-01", to: "2025-10-31" });
    expect(address.hash).toMatch(/^#book=./);
    await expect(page.locator("#submitBtn")).toBeDisabled();
    await expect(page.locator("#submitOffReason")).toHaveText("You cannot submit: HMRC is not expecting a return for this period.");
    await expect(page.locator("#vatPayBy")).toHaveCount(0);
  });

  test("figures that came with no DIYA-GL book list the open periods as text", async ({ page }) => {
    await arrive(page, { withBook: false, route: "mcp-link", obligation: () => listed(OTHER_QUARTER) });
    const panel = page.locator("#handoffArrival");
    await expect(panel).toContainText(
      "To see the lines behind these figures, open your DIYA-GL book or your spreadsheet on diya-gl.co.uk.",
    );
    await page.fill("#vatNumber", BOOK_NUMBER);
    await expect(page.locator(NEXT)).toContainText("It expects these. Load your records for one of them:");
    await expect(panel.locator("li")).toHaveText(["1 August to 31 October 2025"]);
    await expect(panel.locator("li a")).toHaveCount(0);
    await expect(page.locator("#submitBtn")).toBeDisabled();
  });

  test("a number with no open periods cannot be filed for now, and the way on is the VAT returns", async ({ page }) => {
    await arrive(page, { obligation: () => listed() });
    await expect(page.locator(NEXT)).toHaveText(
      "HMRC lists no open VAT periods for this number, so this return cannot be filed now. It may be filed already.",
    );
    await expect(page.getByRole("link", { name: "See your VAT returns" })).toHaveAttribute("href", "vatObligations.html");
    await expect(page.locator("#submitBtn")).toBeDisabled();
  });

  test("a period older than the dates HMRC was asked about keeps the button on", async ({ page }) => {
    await arrive(page, { obligation: () => listed() });
    await setToday(page, "2027-01-10T10:00:00Z");
    await page.reload({ waitUntil: "load" });
    await expect(page.locator("#obligationStatus")).toHaveText("HMRC lists no open VAT periods for this number. Enter the dates below.");
    await expect(page.locator("#submitBtn")).toBeEnabled();
  });

  test("a number that HMRC's sign-in does not hold is named before the declaration", async ({ page }) => {
    await arrive(page, {
      obligation: () => ({
        status: 403,
        body: { message: "m", hmrcResponseCode: 403, responseBody: { code: "CLIENT_OR_AGENT_NOT_AUTHORISED" }, vatNumber: BOOK_NUMBER },
      }),
    });
    await expect(page.locator(NEXT)).toContainText("The HMRC sign-in you used does not hold VAT number 376543219.");
    await expect(page.locator("#handoffArrivalConnect")).toBeVisible();
    await expect(page.locator("#obligationStatus")).toHaveText("");
  });

  test("figures that fill the boxes before the page has started are kept for the way back too", async ({ page }) => {
    let letCatalogueAnswer;
    const catalogueWaits = new Promise((resolve) => (letCatalogueAnswer = resolve));
    await arrive(page, { connected: false, catalogueWaits });
    letCatalogueAnswer();
    await expect(page.locator("#handoffArrivalConnect")).toBeVisible();
    await page.goto(SITE + FORM, { waitUntil: "load" });
    await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toContainText(SUMMARY);
    await expect(page.locator("#vatDueSales")).toHaveValue("5,580.00");
  });

  test("the page that comes back keeps the return's line, the boxes and the next step", async ({ page }) => {
    await arrive(page, { connected: false });
    await expect(page.locator("#handoffArrivalConnect")).toBeVisible();
    const sales = await page.locator("#vatDueSales").inputValue();
    await page.evaluate(() => {
      sessionStorage.setItem("hmrcGrantId", "0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f");
      sessionStorage.setItem("hmrcTokenScope", "write:vat read:vat");
    });
    await page.goto(SITE + FORM, { waitUntil: "load" });
    await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toContainText(SUMMARY);
    await expect(page.locator(NEXT)).toHaveText(EXPECTED);
    await expect(page.locator("#vatDueSales")).toHaveValue(sales);
    await expect(page.locator("#vatNumberNote")).toHaveText("From your DIYA-GL book.");
    await expect(page.locator("#vatOpenFilledBookLink")).toBeVisible();
  });

  for (const [language, whole] of [
    ["en", "1 July 2025 to 30 September 2025, due 7 November 2025"],
    ["cy", "7 Tachwedd 2025"],
  ]) {
    for (const width of [1280, 390, 320]) {
      test(`the chosen period and its whole due date can be read at ${width} px, ${language}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await arrive(page, { language, obligation: () => listed(QUARTER, OTHER_QUARTER) });
        const select = page.locator("#obligationChoice");
        const line = page.locator(".period-chosen");
        await expect(line).toContainText(whole);
        const fits = (element) => element.evaluate((box) => box.scrollWidth <= box.clientWidth);
        if (width === 1280) {
          await expect(line).toBeHidden();
          return;
        }
        await expect(line).toBeVisible();
        expect(await fits(line)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await select.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENSHOT_DIR}/steps/period-${language}-${width}.png` });

        await select.selectOption("1");
        await expect(line).toContainText(language === "en" ? "due 7 December 2025" : "7 Rhagfyr 2025");
        await select.selectOption("another");
        await expect(line).toBeHidden();
      });
    }
  }

  const STATES = {
    "v5-no-pass": { setUp: { bundles: () => [], connected: false }, shows: "#handoffArrivalPass" },
    "v7-connect": { setUp: { connected: false }, shows: "#handoffArrivalConnect" },
    "v9-ready": { setUp: {}, shows: "#vatOpenFilledBookLink", expected: true },
    "v9-not-expected": {
      setUp: { obligation: () => listed(OTHER_QUARTER, { ...OTHER_QUARTER, start: "2025-05-01", end: "2025-07-31" }) },
      shows: "#handoffArrival li",
    },
    "v9-none-open": { setUp: { obligation: () => listed() }, shows: "#handoffArrival li" },
    "v9-other-number": { setUp: {}, shows: "#vatNumberNote.vat-note", number: OTHER_NUMBER },
  };

  for (const language of ["en", "cy"]) {
    for (const width of [1280, 390, 320]) {
      test(`the signed-out page and the receipt fit at ${width} px, ${language}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveSite(page);
        await page.addInitScript((siteLanguage) => localStorage.setItem("siteLanguage", siteLanguage), language);
        await page.goto(`${SITE}${language === "cy" ? "/cy" : ""}${FORM}${linkFor()}`, { waitUntil: "load" });
        await expect(page.locator(".handoff-arrival-wait")).toBeVisible();
        expect(await axeViolationsOfPanel(page)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: `${SCREENSHOT_DIR}/steps/v3-signed-out-${language}-${width}.png`, fullPage: true });

        await page.goto("about:blank");
        await arrive(page, { language });
        await expect(page.locator("#submitBtn")).toBeEnabled();
        await page.locator("#declaration").check();
        await page.locator("#submitBtn").click();
        await expect(page.locator("#receiptDisplay")).toBeVisible();
        await expect(page.locator("#filedOpenBookLink")).toBeVisible();
        await expect(page.locator("#handoffArrival")).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: `${SCREENSHOT_DIR}/steps/v10-receipt-${language}-${width}.png`, fullPage: true });
      });

      for (const [name, { setUp, shows, number, expected }] of Object.entries(STATES)) {
        test(`${name} passes axe and fits at ${width} px, ${language}`, async ({ page }) => {
          await page.setViewportSize({ width, height: 900 });
          await arrive(page, { ...setUp, language });
          if (number) await page.fill("#vatNumber", number);
          await expect(page.locator(shows).first()).toBeVisible();
          await expect(page.locator(NEXT)).not.toHaveText(/Checking what|Yn gwirio beth/);
          if (number) await expect(page.locator(NEXT)).toContainText(number);
          if (expected) await expect(page.locator(NEXT)).toHaveText(/^(HMRC expects this return|Mae CThEF yn disgwyl)/);
          if (language === "cy") await expect(page.locator("#handoffArrival")).not.toContainText(/\b(the|return|HMRC|period|pass)\b/);
          expect(await axeViolationsOfPanel(page)).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          await page.screenshot({ path: `${SCREENSHOT_DIR}/steps/${name}-${language}-${width}.png`, fullPage: true });
        });
      }
    }
  }
});
