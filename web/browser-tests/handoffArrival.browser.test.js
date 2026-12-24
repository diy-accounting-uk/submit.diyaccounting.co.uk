// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/handoffArrival.browser.test.js
// A page that receives figures from a DIYA-GL page or an assistant's link names them in one line at
// the top: above the sign-in for a visitor who is not signed in, and above the form after sign-in.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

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
    signedIn: "Check it in the form below, then file it.",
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

function fragmentOf(handoff) {
  return "#books=" + Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url");
}

// The environment of a site whose HMRC calls go to HMRC's test service, so the status line reads sandbox.
const SANDBOX_ENV = "HMRC_BASE_URI=https://test-api.service.hmrc.gov.uk\nHMRC_SANDBOX_BASE_URI=https://test-api.service.hmrc.gov.uk\n";

// The site from web/public, with every API call answered empty; a stored token marks a signed-in visitor.
async function serveSite(page, { env } = {}) {
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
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
