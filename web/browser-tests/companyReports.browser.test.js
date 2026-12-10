// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyReports.browser.test.js
//
// The company reports on the lookup's drill-down, over the real page, scripts and catalogue: the
// reports index and a report's view, opened from their addresses in English and in Welsh at desktop
// and phone width, with the read time, the definitions and the source line, and the states when the
// report is not ready, when Companies House is rate limiting and when the answer is partial. The API
// answers come from fixtures.

import { test, expect } from "@playwright/test";
import { bannedWordsIn } from "../../app/lib/companyReports/wording.js";
import fs from "fs";
import path from "path";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SCREENSHOT_DIR = path.join(process.cwd(), "target/cr3");
const BASE = "http://localhost:3000";
const COMPANY = "/companies-house/company/04512345";

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const PROFILE = {
  companyNumber: "04512345",
  companyName: "HARBOUR LANE JOINERY LIMITED",
  companyStatus: "active",
  companyType: "ltd",
  dateOfCreation: "2002-08-14",
  jurisdiction: "england-wales",
  registeredOffice: { addressLine1: "12 Harbour Lane", cityOrTown: "Swansea", postalCode: "SA1 1AA", country: "Wales" },
  sicCodes: ["16230"],
  accountsNextDue: "2026-12-31",
  accountsLastPeriodEnd: "2025-03-31",
  confirmationStatementNextDue: "2027-08-28",
};

// 14:05 London time on 22 November 2026, when London is on GMT.
const READ_AT = "2026-11-22T14:05:00.000Z";

function json(route, status, body, headers = {}) {
  return route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(body) });
}

// The site from web/public with the drill-down rewrite, and the API answered from fixtures.
// reportAnswer is { status, body, headers } for every report request; catalogue rewrites the
// catalogue's text.
async function serveSite(
  page,
  {
    reportAnswer = { status: 200, body: { readAt: READ_AT } },
    catalogue = (text) => text,
    reportRequests = [],
    reportDelays = {},
    bundleAnswer = { status: 200, body: { bundles: [], tokensRemaining: 10 } },
    submitEnv = null,
  } = {},
) {
  await page.addInitScript(() => {
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("cognitoIdToken", "id-token");
    localStorage.setItem("cognitoAccessToken", "access-token");
    localStorage.setItem("userInfo", JSON.stringify({ email: "reader@test.diyaccounting.co.uk", given_name: "Rhian" }));
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    const pathname = decodeURIComponent(url.pathname);
    if (pathname.startsWith("/api/")) {
      if (pathname === "/api/v1/bundle") return json(route, bundleAnswer.status, bundleAnswer.body);
      const report = pathname.match(/^\/api\/v1\/companies-house\/company\/04512345\/reports\/([^/]+)$/);
      if (report) {
        reportRequests.push(report[1]);
        if (reportDelays[report[1]]) await new Promise((resolve) => setTimeout(resolve, reportDelays[report[1]]));
        return json(
          route,
          reportAnswer.status,
          { companyNumber: "04512345", report: report[1], ...reportAnswer.body },
          reportAnswer.headers,
        );
      }
      if (pathname === "/api/v1/companies-house/company/04512345") return json(route, 200, PROFILE);
      return json(route, 200, {});
    }
    if (pathname === "/submit.environment-name.txt") return route.fulfill({ status: 200, contentType: "text/plain", body: "ci" });
    if (pathname === "/submit.env" && submitEnv !== null) return route.fulfill({ status: 200, contentType: "text/plain", body: submitEnv });
    if (pathname === "/submit.catalogue.toml") {
      const text = fs.readFileSync(path.join(PUBLIC_ROOT, "submit.catalogue.toml"), "utf-8");
      return route.fulfill({ status: 200, contentType: "text/x-toml", body: catalogue(text) });
    }
    const drill = pathname.match(/^(\/cy)?\/companies-house\/company\//);
    const filePath = drill
      ? path.join(PUBLIC_ROOT, drill[1] ? "cy" : "", "companies-house/companySearch.html")
      : path.join(PUBLIC_ROOT, pathname === "/" ? "index.html" : pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return route.fulfill({
        status: 200,
        contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
        body: fs.readFileSync(filePath),
      });
    }
    return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
  });
}

async function scrollsSideways(page) {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
}

const LANGUAGES = [
  {
    name: "English",
    prefix: "",
    indexTitle: "Reports on this company",
    firstReport: "Filing record and timeliness",
    nav: "Reports",
    read: "Read from Companies House at 14:05 on 22 November 2026.",
    terms: "What these words mean",
    term: "Made-up date",
    source:
      "Source: the Companies House register, read at 14:05 on 22 November 2026. Companies House does not check the information companies send it. Contains public sector information licensed under the Open Government Licence v3.0.",
  },
  {
    name: "Welsh",
    prefix: "/cy",
    indexTitle: "Adroddiadau ar y cwmni hwn",
    firstReport: "Cofnod ffeilio ac amseroldeb",
    nav: "Adroddiadau",
    read: "Darllenwyd o Dŷ’r Cwmnïau am 14:05 ar 22 Tachwedd 2026.",
    terms: "Beth mae’r geiriau hyn yn ei olygu",
    term: "Dyddiad llunio",
    source: "Ffynhonnell: cofrestr Tŷ’r Cwmnïau, a ddarllenwyd am 14:05 ar 22 Tachwedd 2026.",
  },
];

test.describe("The company reports index", () => {
  for (const language of LANGUAGES) {
    for (const width of [1280, 390]) {
      test(`lists the six reports in ${language.name} at ${width}px, each linking to its own address`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveSite(page);
        await page.goto(`${BASE}${language.prefix}${COMPANY}/reports`, { waitUntil: "networkidle" });
        const view = page.locator("#drillView");
        await expect(view).toBeVisible({ timeout: 15000 });
        await expect(view.locator("h4")).toHaveText(language.indexTitle);
        const links = view.locator(".company-reports-list li a");
        await expect(links).toHaveCount(6);
        await expect(links.first()).toHaveText(language.firstReport);
        const hrefs = await links.evaluateAll((anchors) => anchors.map((anchor) => new URL(anchor.href).pathname));
        expect(hrefs).toEqual(
          ["filings", "people", "capital", "charges", "history", "accounts"].map(
            (report) => `${language.prefix}${COMPANY}/reports/${report}`,
          ),
        );
        await expect(page.locator('#drillNav a[aria-current="page"]')).toHaveText(language.nav);
        await expect(view.locator(".company-reports-access")).toHaveCount(0);
        const [linkBox, summaryBox] = await Promise.all([
          links.first().boundingBox(),
          view.locator(".company-reports-summary").first().boundingBox(),
        ]);
        expect(summaryBox.y).toBeGreaterThanOrEqual(linkBox.y + linkBox.height - 1);
        expect(await scrollsSideways(page)).toBe(false);
        if (width === 1280) {
          fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, `reports-index-${language.name.toLowerCase()}.png`), fullPage: true });
        }
      });
    }
  }

  for (const language of ["en", "cy"]) {
    for (const width of [1280, 390]) {
      test(`the reports state their own status, not the lookup's, at ${width}px (${language})`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveSite(page);
        const prefix = language === "cy" ? "/cy" : "";
        await page.goto(`${BASE}${prefix}${COMPANY}/reports`, { waitUntil: "networkidle" });
        await expect(page.locator("#drillView")).toBeVisible({ timeout: 15000 });
        const line = page.locator("#mainContent > [data-feature-status]");
        const reportsMeaning =
          language === "cy"
            ? "Mae’r adroddiadau yn darllen cofrestr fyw Tŷ’r Cwmnïau."
            : "The reports read the live Companies House register.";
        await expect(line).toHaveAttribute("data-feature-status", "production");
        await expect(line).toContainText(language === "cy" ? "Statws: cynhyrchu" : "Status: production.");
        await expect(line).toContainText(reportsMeaning);

        await page.locator("#drillNav a").first().click();
        await expect(page.locator("#drillOverview")).toBeVisible({ timeout: 15000 });
        await expect(line).toHaveAttribute("data-feature-status", "production");
        await expect(line).not.toContainText(reportsMeaning);
      });
    }
  }

  test("on the simulator the reports and the lookup say they read the simulator", async ({ page }) => {
    await serveSite(page, {
      submitEnv: "COMPANIES_HOUSE_BASE_URI=http://127.0.0.1:9000\nCOMPANIES_HOUSE_FILING_BASE_URI=http://127.0.0.1:9000\n",
    });
    await page.goto(`${BASE}${COMPANY}/reports`, { waitUntil: "networkidle" });
    await expect(page.locator("#drillView")).toBeVisible({ timeout: 15000 });
    const line = page.locator("#mainContent > [data-feature-status]");
    await expect(line).toHaveAttribute("data-feature-status", "simulator");
    await expect(line).toContainText("Status: simulator.");
    await expect(line).toContainText("The reports read a Companies House simulator.");
    await expect(line).not.toContainText("live");

    await page.locator("#drillNav a").first().click();
    await expect(page.locator("#drillOverview")).toBeVisible({ timeout: 15000 });
    await expect(line).toHaveAttribute("data-feature-status", "simulator");
    await expect(line).toContainText("This reads a Companies House simulator.");
    await expect(line).not.toContainText("production");
  });

  test("moves to a report's view without reloading the page", async ({ page }) => {
    const reportRequests = [];
    await serveSite(page, { reportRequests });
    await page.goto(`${BASE}${COMPANY}/reports`, { waitUntil: "networkidle" });
    await page.evaluate(() => (window.__samePage = true));
    await page.locator(".company-reports-list a", { hasText: "People over time" }).click();
    await expect(page.locator("#drillView h4")).toHaveText("People over time");
    expect(new URL(page.url()).pathname).toBe(`${COMPANY}/reports/people`);
    expect(await page.evaluate(() => window.__samePage)).toBe(true);
    expect(reportRequests).toEqual(["people"]);
  });

  test("names the bundle that has the reports for an account without them", async ({ page }) => {
    await serveSite(page, {
      catalogue: (text) => text.replace(/(id = "company-reports"[\s\S]*?bundles = )\["default"\]/, '$1["resident-ltd"]'),
    });
    await page.goto(`${BASE}${COMPANY}/reports`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-reports-access")).toHaveText("These reports come with Resident Ltd.");
  });
});

test.describe("The note on the reports for an account without them", () => {
  const withReportBundles = (bundles) => (text) =>
    text.replace(/(id = "company-reports"[\s\S]*?bundles = )\["default"\]/, `$1${JSON.stringify(bundles)}`);

  test("names only a bundle a reader of this deployment can get, never a hidden one", async ({ page }) => {
    await serveSite(page, { catalogue: withReportBundles(["resident-ltd", "resident-ltd-comp"]) });
    await page.goto(`${BASE}${COMPANY}/reports`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-reports-access")).toHaveText("These reports come with Resident Ltd.");
  });

  test("names no bundle that the deployment does not list", async ({ page }) => {
    await serveSite(page, {
      catalogue: (text) =>
        withReportBundles(["resident-ltd", "resident-vat"])(text).replace(
          /(id = "resident-ltd"[\s\S]*?listedInEnvironments = )\[[^\]]*\]/,
          '$1["prod"]',
        ),
    });
    await page.goto(`${BASE}${COMPANY}/reports`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-reports-access")).toHaveText("These reports come with Resident VAT.");
  });

  test("says the reports are not offered when only a hidden bundle has them", async ({ page }) => {
    await serveSite(page, { catalogue: withReportBundles(["resident-ltd-comp"]) });
    await page.goto(`${BASE}${COMPANY}/reports`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-reports-access")).toHaveText("These reports are not offered here yet.");
  });

  test("names no bundle on a deployment that hides the activity, where the page is not open", async ({ page }) => {
    await serveSite(page, {
      reportAnswer: { status: 403, body: { message: "Forbidden" } },
      catalogue: (text) =>
        withReportBundles(["resident-ltd"])(text).replace(/(id = "company-reports"[\s\S]*?environments = )\[[^\]]*\]/, '$1["prod"]'),
    });
    for (const address of [`${COMPANY}/reports`, `${COMPANY}/reports/people`]) {
      await page.goto(`${BASE}${address}`, { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { name: "Not available here yet" })).toBeVisible();
      await expect(page.getByText("Resident Ltd").filter({ visible: true })).toHaveCount(0);
    }
  });
});

test.describe("A failed read of the account's bundles", () => {
  const unreadable = { status: 500, body: { message: "The bundles could not be read" } };

  test("says on a view that Submit could not check access, and not that the reports are not offered", async ({ page }) => {
    await serveSite(page, { bundleAnswer: unreadable, reportAnswer: { status: 403, body: { message: "Forbidden" } } });
    await page.goto(`${BASE}${COMPANY}/reports/people`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toHaveText("Submit could not check your access to these reports. Try again.");
  });

  test("says on the index that Submit could not check access", async ({ page }) => {
    await serveSite(page, { bundleAnswer: unreadable });
    await page.goto(`${BASE}${COMPANY}/reports`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-reports-access")).toHaveText("Submit could not check your access to these reports. Try again.");
    await expect(page.locator(".company-reports-list a")).toHaveCount(6);
  });

  test("says so in Welsh", async ({ page }) => {
    await serveSite(page, { bundleAnswer: unreadable, reportAnswer: { status: 403, body: { message: "Forbidden" } } });
    await page.goto(`${BASE}/cy${COMPANY}/reports/people`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toHaveText(
      "Nid oedd Submit yn gallu gwirio a oes gennych fynediad i’r adroddiadau hyn. Rhowch gynnig arall arni.",
    );
  });
});

test.describe("A deployment that does not show the reports", () => {
  test("asks the report route nothing behind the page's not-available panel", async ({ page }) => {
    const reportRequests = [];
    await serveSite(page, {
      reportRequests,
      reportAnswer: { status: 403, body: { message: "Forbidden" } },
      catalogue: (text) => text.replace(/(id = "company-reports"[\s\S]*?environments = )\[[^\]]*\]/, '$1["prod"]'),
    });
    await page.goto(`${BASE}${COMPANY}/reports/people`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Not available here yet" })).toBeVisible();
    expect(reportRequests).toEqual([]);
  });
});

test.describe("A company report's view", () => {
  for (const language of LANGUAGES) {
    for (const width of [1280, 390]) {
      test(`shows the read time, what the words mean and the source line in ${language.name} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveSite(page);
        await page.goto(`${BASE}${language.prefix}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
        const view = page.locator("#drillView");
        await expect(view).toBeVisible({ timeout: 15000 });
        await expect(view.locator("h4")).toHaveText(language.firstReport);
        await expect(view.locator(".company-report-read")).toHaveText(language.read);
        await expect(view.locator(".company-report-terms-heading")).toHaveText(language.terms);
        await expect(view.locator(".company-report-terms dt")).toHaveCount(3);
        await expect(view.locator(".company-report-terms dt").first()).toHaveText(language.term);
        await expect(view.locator(".company-report-source")).toContainText(language.source);
        await expect(view.locator(".company-report-state")).toHaveCount(0);
        await expect(page.locator('#drillNav a[aria-current="page"]')).toHaveText(language.nav);
        expect(await scrollsSideways(page)).toBe(false);
      });
    }
  }

  test("says the report is not ready when the route has no module for it", async ({ page }) => {
    await serveSite(page, {
      reportAnswer: { status: 404, body: { message: "No company report named filings", reason: "unknown_report" } },
    });
    await page.goto(`${BASE}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toHaveText("This report is not ready yet.");
    await expect(page.locator(".company-report-terms dt")).toHaveCount(3);
    await expect(page.locator(".company-report-source")).toHaveCount(0);
  });

  test("says Companies House is rate limiting when the route answers 429 for Companies House's stop", async ({ page }) => {
    await serveSite(page, {
      reportAnswer: {
        status: 429,
        body: { message: "Too many Companies House lookups just now.", reason: "companies_house" },
        headers: { "Retry-After": "120" },
      },
    });
    await page.goto(`${BASE}${COMPANY}/reports/charges`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toHaveText(
      "Companies House is rate limiting our lookups. Try again in 120 seconds.",
    );
    await expect(page.locator(".company-report-state")).toHaveAttribute("role", "status");
  });

  test("says the person has looked up a lot of records when the route answers 429 for the account's own limit", async ({ page }) => {
    await serveSite(page, {
      reportAnswer: {
        status: 429,
        body: { message: "Too many Companies House lookups just now.", reason: "account_share" },
        headers: { "Retry-After": "48" },
      },
    });
    await page.goto(`${BASE}${COMPANY}/reports/charges`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toHaveText(
      "You have looked up a lot of company records in the last few minutes. Try again in 48 seconds.",
    );
  });

  test("says the person has looked up a lot of records, with no wait time, when the budget of all refuses with none", async ({ page }) => {
    await serveSite(page, {
      reportAnswer: { status: 429, body: { message: "Too many Companies House lookups just now.", reason: "all_accounts" } },
    });
    await page.goto(`${BASE}${COMPANY}/reports/charges`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toHaveText(
      "You have looked up a lot of company records in the last few minutes. Try again in a few minutes.",
    );
  });

  test("says a partial report shows only what was already read, with the time to try again", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { readAt: READ_AT, partial: true, retryAfterSeconds: 90 } } });
    await page.goto(`${BASE}${COMPANY}/reports/people`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toHaveText(
      "Companies House is rate limiting our lookups. Try again in 90 seconds. This report shows only the parts Submit had already read.",
    );
    await expect(page.locator(".company-report-source")).toBeVisible();
  });

  test("says a report cut short at its call limit shows only what was read", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { readAt: READ_AT, callLimitReached: true } } });
    await page.goto(`${BASE}${COMPANY}/reports/accounts`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toHaveText(
      "Submit stopped reading this company's record at its limit of calls to Companies House for one report. This report shows only the parts Submit had already read.",
    );
    await expect(page.locator(".company-report-terms dt")).toHaveCount(8);
    await expect(page.locator(".company-report-source")).toBeVisible();
  });

  test("says a report with a part too large to keep shows only what was read", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { readAt: READ_AT, tooLarge: true } } });
    await page.goto(`${BASE}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toHaveText(
      "This company's record is too large for Submit to show in this report. This report shows only the parts Submit had already read.",
    );
    await expect(page.locator("#drillHeading")).toContainText("HARBOUR LANE JOINERY LIMITED");
  });

  test("names both the call limit and a part too large when a report meets both", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { readAt: READ_AT, callLimitReached: true, tooLarge: true } } });
    await page.goto(`${BASE}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toHaveText(
      "Submit stopped reading this company's record at its limit of calls to Companies House for one report. This company's record is too large for Submit to show in this report. This report shows only the parts Submit had already read.",
    );
  });

  test("gives the call-limit and too-large sentences in Welsh", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { readAt: READ_AT, tooLarge: true } } });
    await page.goto(`${BASE}/cy${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toContainText(
      "Mae cofnod y cwmni hwn yn rhy fawr i Submit ei ddangos yn yr adroddiad hwn.",
    );
    expect(await page.evaluate(() => window.siteText("ch.reports.call-limit", "English"))).toContain("derfyn o alwadau");
  });

  test("names the bundle on a report's view when the route answers 403", async ({ page }) => {
    await serveSite(page, {
      reportAnswer: { status: 403, body: { message: "Forbidden - missing or insufficient bundle entitlement" } },
      catalogue: (text) => text.replace(/(id = "company-reports"[\s\S]*?bundles = )\["default"\]/, '$1["resident-ltd"]'),
    });
    await page.goto(`${BASE}${COMPANY}/reports/people`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toHaveText("These reports come with Resident Ltd.");
  });

  test("shows the read time in London time in summer, on London's date", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { readAt: "2026-10-24T23:30:00.000Z" } } });
    await page.goto(`${BASE}${COMPANY}/reports/history`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-read")).toHaveText("Read from Companies House at 00:30 on 25 October 2026.");
  });

  test("shows the read time in London time in the hour after the clocks go back", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { readAt: "2026-10-25T01:30:00.000Z" } } });
    await page.goto(`${BASE}${COMPANY}/reports/history`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-read")).toHaveText("Read from Companies House at 01:30 on 25 October 2026.");
  });

  test("moves from a view back to the index and on to another view without reloading or losing the company", async ({ page }) => {
    const reportRequests = [];
    await serveSite(page, { reportRequests });
    await page.goto(`${BASE}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    await page.evaluate(() => (window.__samePage = true));
    await page.locator("#drillView a", { hasText: "All reports on this company" }).click();
    await expect(page.locator("#drillView h4")).toHaveText("Reports on this company");
    await page.locator(".company-reports-list a", { hasText: "Share capital" }).click();
    await expect(page.locator("#drillView h4")).toHaveText("Share capital");
    await page.goBack();
    await expect(page.locator("#drillView h4")).toHaveText("Reports on this company");
    expect(new URL(page.url()).pathname).toBe(`${COMPANY}/reports`);
    await expect(page.locator("#drillHeading")).toContainText("04512345");
    expect(await page.evaluate(() => window.__samePage)).toBe(true);
    expect(reportRequests).toEqual(["filings", "capital"]);
  });

  test("drops a report's answer that arrives after the reader moved to another view", async ({ page }) => {
    const reportRequests = [];
    await serveSite(page, {
      reportRequests,
      reportDelays: { filings: 1500 },
      reportAnswer: { status: 404, body: { message: "No module", reason: "unknown_report" } },
    });
    await page.goto(`${BASE}${COMPANY}/reports`, { waitUntil: "networkidle" });
    await page.locator(".company-reports-list a", { hasText: "Filing record and timeliness" }).click();
    await expect.poll(() => reportRequests).toEqual(["filings"]);
    await page.locator("#drillNav a", { hasText: "Officers" }).click();
    await expect(page).toHaveURL(`${BASE}${COMPANY}/officers`);
    await page.waitForTimeout(2000);
    await expect(page.locator("#drillView .company-report-state")).toHaveCount(0);
    await expect(page.locator("#drillView h4", { hasText: "Filing record and timeliness" })).toHaveCount(0);
    await expect(page.locator("#drillView .company-report-terms")).toHaveCount(0);
  });

  test("drops a slow report's answer when the reader opens another report", async ({ page }) => {
    await serveSite(page, { reportDelays: { filings: 1500 } });
    await page.goto(`${BASE}${COMPANY}/reports`, { waitUntil: "networkidle" });
    await page.locator(".company-reports-list a", { hasText: "Filing record and timeliness" }).click();
    await page.goBack();
    await page.locator(".company-reports-list a", { hasText: "Share capital" }).click();
    await expect(page.locator("#drillView h4")).toHaveText("Share capital");
    await page.waitForTimeout(2000);
    await expect(page.locator("#drillView h4")).toHaveText("Share capital");
    await expect(page.locator("#drillView .company-report-read")).toHaveCount(1);
  });

  test("names an address with a report this page does not have as not found", async ({ page }) => {
    await serveSite(page);
    await page.goto(`${BASE}${COMPANY}/reports/forecast`, { waitUntil: "networkidle" });
    await expect(page.locator("#drillNotFound")).toBeVisible();
  });
});

test.describe("The share capital report's view", () => {
  const CAPITAL_ANSWER = {
    readAt: READ_AT,
    filings: [
      {
        transactionId: "TX1",
        category: "capital",
        type: "SH01",
        date: "2022-02-03",
        description: "capital-allotment-shares",
        capital: [{ currency: "GBP", figure: "100" }],
      },
      { transactionId: "TX2", category: "capital", type: "SH01", date: "2023-04-05", description: "capital-allotment-shares", capital: [] },
      {
        transactionId: "TX3",
        category: "confirmation-statement",
        type: "CS01",
        date: "2024-03-10",
        description: "confirmation-statement-with-no-updates",
        capital: [],
        madeUpDate: "2024-03-06",
        documentUrl:
          "https://find-and-update.company-information.service.gov.uk/company/04512345/filing-history/TX3/document?format=pdf&download=0",
      },
    ],
    soleControllingPsc: true,
    shares: { shares: 1000, nominalValue: 1000, shareClass: "OrdinaryShareClass1Member", periodEnd: "2025-03-31", transactionId: "AA1" },
  };

  test("shows each allotment and confirmation statement, the 75% line, the shares and the definitions", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: CAPITAL_ANSWER } });
    await page.goto(`${BASE}${COMPANY}/reports/capital`, { waitUntil: "networkidle" });
    const view = page.locator("#drillView");
    const rows = view.locator(".company-report-filing");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toHaveText("Allotment of shares (SH01), processed 3 February 2022. Statement of capital: £100.");
    await expect(rows.nth(1)).toHaveText("Allotment of shares (SH01), processed 5 April 2023.");
    await expect(rows.nth(2)).toContainText("Confirmation statement (CS01), processed 10 March 2024, made up to 6 March 2024.");
    await expect(rows.nth(2)).toContainText("The shareholder list is in this document.");
    await expect(rows.nth(2).locator("a")).toHaveAttribute("href", /\/company\/04512345\/filing-history\/TX3\/document/);
    await expect(rows.nth(0).locator("a")).toHaveCount(0);
    await expect(view.locator(".company-report-sole-psc")).toHaveText(
      "One person with significant control holds 75% or more of the shares",
    );
    await expect(view.locator(".company-report-shares")).toHaveText(
      "Last filed accounts, year ended 31 March 2025: 1,000 shares. Nominal value: 1,000. Class: ordinary share class 1.",
    );
    await expect(view.locator(".company-report-terms dt")).toHaveText(["Allotment", "Statement of capital", "Nominal value"]);
    await expect(view.locator(".company-report-terms dd").nth(1)).toHaveText(
      "The number, class and value of the company's shares on a date.",
    );
    expect(await scrollsSideways(page)).toBe(false);
  });

  test("says when the register shows no capital filings and no shares were read", async ({ page }) => {
    await serveSite(page, {
      reportAnswer: {
        status: 200,
        body: { readAt: READ_AT, filings: [], soleControllingPsc: false, shares: null, sharesReason: "not-read" },
      },
    });
    await page.goto(`${BASE}${COMPANY}/reports/capital`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-empty")).toHaveText(
      "The register shows no capital filings or confirmation statements for this company.",
    );
    await expect(page.locator(".company-report-sole-psc")).toHaveCount(0);
    await expect(page.locator(".company-report-shares")).toHaveText("Submit has not read the shares from the last filed accounts.");
  });

  test("gives the rows in Welsh", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: CAPITAL_ANSWER } });
    await page.goto(`${BASE}/cy${COMPANY}/reports/capital`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-filing").first()).toHaveText(
      "Dyraniad cyfranddaliadau (SH01), proseswyd ar 3 Chwefror 2022. Datganiad cyfalaf: £100.",
    );
    await expect(page.locator(".company-report-horizon")).toContainText("Mae’r rhestr cyfranddalwyr yn y ddogfen hon.");
    const shares = page.locator(".company-report-shares");
    await expect(shares).toContainText("dosbarth cyfranddaliadau cyffredin 1");
    await expect(shares).not.toContainText("ordinary");
    await expect(shares).not.toContainText("£");
  });
});

test.describe("The words a reader of the reports sees", () => {
  const reports = ["filings", "people", "capital", "charges", "history", "accounts"];
  const answers = [
    { status: 200, body: { readAt: READ_AT, partial: true, retryAfterSeconds: 90, callLimitReached: true, tooLarge: true } },
    { status: 404, body: { message: "No company report named it", reason: "unknown_report" } },
    { status: 403, body: { message: "Forbidden" } },
  ];
  for (const [language, prefix] of [
    ["en", ""],
    ["cy", "/cy"],
  ]) {
    test(`hold no banned word on the index and on every report's view in ${language === "en" ? "English" : "Welsh"}`, async ({ page }) => {
      test.setTimeout(120000);
      const seen = [];
      for (const reportAnswer of answers) {
        await page.unrouteAll({ behavior: "ignoreErrors" });
        await serveSite(page, { reportAnswer });
        await page.goto(`${BASE}${prefix}${COMPANY}/reports`, { waitUntil: "networkidle" });
        seen.push({ report: undefined, text: await page.locator("#drillNav").innerText() });
        seen.push({ report: undefined, text: await page.locator("#drillView").innerText() });
        for (const report of reports) {
          await page.goto(`${BASE}${prefix}${COMPANY}/reports/${report}`, { waitUntil: "networkidle" });
          await expect(page.locator("#drillView h4")).toBeVisible();
          seen.push({ report, text: await page.locator("#drillView").innerText() });
        }
      }
      for (const { report, text } of seen) {
        expect(bannedWordsIn([text], report, language), `${report || "index"}: ${text}`).toEqual([]);
      }
    });
  }
});

// The filing record of a private company: its first accounts processed 30 days after the usual
// time limit, its later accounts and its confirmation statement within theirs, and a change of
// accounting reference date.
const FILINGS = {
  companyNumber: "04512345",
  readAt: READ_AT,
  companyType: "ltd",
  limitsApply: true,
  next: {
    accounts: { madeUpTo: "2026-03-31", dueOn: "2026-12-31", overdue: false },
    confirmationStatement: { madeUpTo: "2027-08-14", dueOn: "2027-08-28", overdue: true },
  },
  referenceDateChanges: [{ transactionId: "MzR1", processedOn: "2024-02-01", newDate: "2024-03-31" }],
  rows: [
    {
      kind: "confirmation-statement",
      type: "CS01",
      transactionId: "MzC1",
      madeUpTo: "2026-08-14",
      processedOn: "2026-08-20",
      daysAfterPeriodEnd: 6,
      rule: "confirmation-statement",
      limitDate: "2026-08-28",
      limitDays: 14,
    },
    {
      kind: "accounts",
      type: "AA",
      transactionId: "MzA2",
      madeUpTo: "2024-03-31",
      processedOn: "2024-12-18",
      daysAfterPeriodEnd: 262,
      rule: "accounts",
      limitDate: "2024-12-31",
      limitDays: 275,
    },
    {
      kind: "accounts",
      type: "AA",
      transactionId: "MzA1",
      madeUpTo: "2003-08-31",
      processedOn: "2004-06-13",
      daysAfterPeriodEnd: 287,
      rule: "first-accounts",
      limitDate: "2004-05-14",
      limitDays: 257,
      daysAfterLimit: 30,
    },
  ],
  counts: { accounts: 2, accountsAfterLimit: 1, confirmationStatements: 1, confirmationStatementsAfterLimit: 0, annualReturns: 0 },
};

test.describe("The filing record view", () => {
  for (const width of [1280, 390]) {
    test(`states each filing's processed date, its days and its usual time limit, with no word that judges, at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await serveSite(page, { reportAnswer: { status: 200, body: FILINGS } });
      await page.goto(`${BASE}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
      const view = page.locator("#drillView");
      await expect(view.locator(".company-report-filing")).toHaveCount(3);

      await expect(view.locator(".company-report-next")).toHaveText([
        "Next accounts: made up to 31 March 2026, due by 31 December 2026.",
        "Next confirmation statement: made up to 14 August 2027, due by 28 August 2027.",
      ]);
      await expect(view.locator(".company-report-overdue")).toHaveText("The register marks this confirmation statement as overdue.");
      await expect(view.locator(".company-report-reference-date")).toHaveText(
        "Change of accounting reference date processed on 1 February 2024. A change of accounting reference date can move the time limit.",
      );
      await expect(view.locator(".company-report-count")).toHaveText(
        "2 accounts filings; 1 processed after the usual time limit. 1 confirmation statement; 0 processed after the usual time limit.",
      );

      const later = view.locator(".company-report-filing").nth(1);
      await expect(later).toContainText("Accounts made up to 31 March 2024");
      await expect(later).toContainText("Processed by Companies House on 18 December 2024, 262 days after the period end.");
      await expect(later).toContainText("The usual time limit is 9 months (275 days).");
      await expect(later.locator("a")).toHaveAttribute("href", "/companies-house/company/04512345/accounts/2024-03-31/MzA2");

      const first = view.locator(".company-report-filing--after-limit");
      await expect(first).toHaveCount(1);
      await expect(first).toContainText(
        "The usual time limit for a company's first accounts is 21 months after incorporation, 14 May 2004 (257 days after the period end).",
      );
      await expect(first.locator(".company-report-after-limit")).toHaveText("Processed 30 days after the usual time limit.");

      const statement = view.locator(".company-report-filing").first();
      await expect(statement).toContainText("Processed by Companies House on 20 August 2026, 6 days after the made-up date.");
      await expect(statement).toContainText("The usual time limit is 14 days after the made-up date.");
      await expect(statement.locator("a")).toHaveAttribute("href", "/companies-house/company/04512345/confirmation-statement/2026-08-14");

      expect(bannedWordsIn([await view.innerText()], "filings")).toEqual([]);
      expect(await scrollsSideways(page)).toBe(false);
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `report-filings-${width}.png`), fullPage: true });
    });
  }

  test("shows a public company's days only, and says why", async ({ page }) => {
    const rows = [{ ...FILINGS.rows[1], rule: null, limitDate: undefined, limitDays: undefined }];
    await serveSite(page, {
      reportAnswer: {
        status: 200,
        body: {
          ...FILINGS,
          companyType: "plc",
          limitsApply: false,
          rows,
          counts: { ...FILINGS.counts, accounts: 1, accountsAfterLimit: 0 },
        },
      },
    });
    await page.goto(`${BASE}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-days-only")).toHaveText(
      "GOV.UK's usual time limits are for a private company, so this report shows the days for each filing only.",
    );
    await expect(page.locator(".company-report-filing")).not.toContainText("usual time limit is");
    await expect(page.locator(".company-report-count")).toContainText("1 accounts filing; 0 processed after the usual time limit.");
  });

  test("says when the register holds no accounts or confirmation statements", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { ...FILINGS, rows: [], referenceDateChanges: [], counts: {} } } });
    await page.goto(`${BASE}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-empty")).toHaveText(
      "The register holds no accounts or confirmation statements for this company.",
    );
  });

  test("states the filing record in Welsh, with Welsh dates and a link to the Welsh drill-down", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: FILINGS } });
    await page.goto(`${BASE}/cy${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    const view = page.locator("#drillView");
    const later = view.locator(".company-report-filing").nth(1);
    await expect(later).toContainText("Cyfrifon wedi’u gwneud hyd at 31 Mawrth 2024");
    await expect(later).toContainText("Proseswyd gan Dŷ’r Cwmnïau ar 18 Rhagfyr 2024, 262 diwrnod ar ôl diwedd y cyfnod.");
    await expect(later.locator("a")).toHaveAttribute("href", "/cy/companies-house/company/04512345/accounts/2024-03-31/MzA2");
    expect(bannedWordsIn([await view.innerText()], "filings", "cy")).toEqual([]);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "report-filings-welsh.png"), fullPage: true });
  });

  test("lists amended accounts as an amendment of their period, with no time limit and outside the count", async ({ page }) => {
    const amended = {
      kind: "amended-accounts",
      type: "AAMD",
      transactionId: "MzM1",
      madeUpTo: "2024-03-31",
      processedOn: "2025-06-02",
      daysAfterPeriodEnd: 428,
      rule: null,
    };
    await serveSite(page, {
      reportAnswer: {
        status: 200,
        body: { ...FILINGS, rows: [amended, ...FILINGS.rows], counts: { ...FILINGS.counts, amendedAccounts: 1 } },
      },
    });
    await page.goto(`${BASE}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    const row = page.locator(".company-report-filing").first();
    await expect(row.locator("a")).toHaveText("Amended accounts made up to 31 March 2024");
    await expect(row.locator("a")).toHaveAttribute("href", "/companies-house/company/04512345/accounts/2024-03-31/MzM1");
    await expect(row).toContainText("Processed by Companies House on 2 June 2025, 428 days after the period end.");
    await expect(row).not.toContainText("usual time limit");
    await expect(page.locator(".company-report-count")).toContainText("2 accounts filings; 1 processed after the usual time limit.");
  });

  test("says Companies House has no company with the number", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { notFound: true, readAt: READ_AT } } });
    await page.goto(`${BASE}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-empty")).toHaveText("Companies House has no company with this number.");
    await expect(page.locator(".company-report-count")).toHaveCount(0);
  });

  test("says the record could not be read, and states nothing about the register, when no read answered", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { partial: true, retryAfterSeconds: 60, rows: [], counts: {} } } });
    await page.goto(`${BASE}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-empty")).toHaveText(
      "Submit could not read this company's record from Companies House. Try again later.",
    );
    await expect(page.locator(".company-report-read")).toHaveCount(0);
    await expect(page.locator(".company-report-count")).toHaveCount(0);
  });

  test("claims no empty register when the filing history was cut short before any row", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { ...FILINGS, rows: [], partial: true, retryAfterSeconds: 60 } } });
    await page.goto(`${BASE}${COMPANY}/reports/filings`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-state")).toContainText("This report shows only the parts Submit had already read.");
    await expect(page.locator(".company-report-empty")).toHaveCount(0);
  });
});

test.describe("The charges and insolvency report", () => {
  const CHARGES_ANSWER = {
    status: 200,
    body: {
      readAt: READ_AT,
      hasCharges: true,
      hasInsolvencyHistory: true,
      charges: {
        counts: { outstanding: 1, partSatisfied: 0, satisfied: 1 },
        truncated: false,
        items: [
          {
            chargeCode: "000000020002",
            createdOn: "2018-03-12",
            deliveredOn: "2018-03-20",
            status: "outstanding",
            personsEntitled: ["Example Bank PLC"],
            classification: "A registered charge",
            containsFixedCharge: true,
            containsFloatingCharge: true,
          },
          {
            chargeCode: "000000020001",
            createdOn: "2009-06-01",
            deliveredOn: "2009-06-10",
            status: "satisfied",
            satisfiedOn: "2017-11-30",
            personsEntitled: ["Example Finance Limited"],
            classification: "Debenture",
            containsFixedCharge: false,
            containsFloatingCharge: true,
          },
        ],
      },
      insolvency: {
        cases: [
          {
            type: "creditors-voluntary-liquidation",
            number: "1",
            dates: [
              { type: "wound-up-on", date: "2024-02-05" },
              { type: "dissolved-on", date: "2025-09-12" },
            ],
            practitioners: [{ name: "Jane Example", role: "final-liquidator", appointedOn: "2024-02-05" }],
          },
        ],
      },
    },
  };

  const EXPECTED = {
    English: {
      counts: "Outstanding: 1. Part satisfied: 0. Satisfied: 1.",
      charge:
        "Charge created 12 March 2018, delivered 20 March 2018. Persons entitled: Example Bank PLC. Status: outstanding. It contains a fixed charge and a floating charge.",
      satisfied: "Status: satisfied on 30 November 2017. It contains a floating charge.",
      caseTitle: "Case 1: Creditors’ voluntary liquidation",
      woundUp: "Wound up on 5 February 2024.",
      practitioner: "Jane Example, liquidator, appointed 5 February 2024.",
    },
    Welsh: {
      counts: "Heb eu bodloni: 1. Wedi’u bodloni’n rhannol: 0. Wedi’u bodloni: 1.",
      charge: "Personau â hawl: Example Bank PLC. Statws: heb ei fodloni. Mae’n cynnwys arwystl sefydlog ac arwystl arnawf.",
      satisfied: "Statws: wedi’i fodloni ar 30 Tachwedd 2017. Mae’n cynnwys arwystl arnawf.",
      caseTitle: "Achos 1: Datodiad gwirfoddol gan gredydwyr",
      woundUp: "Dirwynwyd i ben ar 5 Chwefror 2024.",
      practitioner: "Jane Example, datodwr, a benodwyd 5 Chwefror 2024.",
    },
  };

  for (const language of LANGUAGES) {
    for (const width of [1280, 390]) {
      test(`shows each charge, the counts and the insolvency case in ${language.name} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveSite(page, { reportAnswer: CHARGES_ANSWER });
        await page.goto(`${BASE}${language.prefix}${COMPANY}/reports/charges`, { waitUntil: "networkidle" });
        const rows = page.locator("#drillView .company-report-rows");
        const expected = EXPECTED[language.name];
        await expect(rows.locator(".company-report-counts")).toHaveText(expected.counts);
        await expect(rows).toContainText("000000020002: A registered charge");
        await expect(rows).toContainText(expected.charge);
        await expect(rows).toContainText(expected.satisfied);
        await expect(rows).toContainText(expected.caseTitle);
        await expect(rows).toContainText(expected.woundUp);
        await expect(rows).toContainText(expected.practitioner);
        await expect(page.locator("#drillView .company-report-source")).toContainText(language.source);
        expect(await scrollsSideways(page)).toBe(false);
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, `charges-${language.name.toLowerCase()}-${width}.png`), fullPage: true });
      });
    }
  }

  test("says the register shows no charges and no insolvency case for a company with neither", async ({ page }) => {
    await serveSite(page, {
      reportAnswer: {
        status: 200,
        body: { readAt: READ_AT, hasCharges: false, hasInsolvencyHistory: false, charges: null, insolvency: null },
      },
    });
    await page.goto(`${BASE}${COMPANY}/reports/charges`, { waitUntil: "networkidle" });
    const rows = page.locator("#drillView .company-report-rows");
    await expect(rows).toContainText("The register shows no charges for this company.");
    await expect(rows).toContainText("The register shows no insolvency case for this company.");
  });
});

const PEOPLE_ANSWER = {
  readAt: READ_AT,
  counts: {
    currentDirectors: 2,
    currentPersonsWithSignificantControl: 1,
    directorsByYear: [
      { year: 2026, appointed: 0, resigned: 0 },
      { year: 2025, appointed: 1, resigned: 0 },
      { year: 2024, appointed: 0, resigned: 0 },
      { year: 2023, appointed: 0, resigned: 1 },
      { year: 2022, appointed: 0, resigned: 0 },
    ],
  },
  personsWithSignificantControl: [
    {
      name: "Mrs Eleanor Bramwell",
      kind: "individual-person-with-significant-control",
      notifiedOn: "2019-05-04",
      naturesOfControl: ["ownership-of-shares-75-to-100-percent", "voting-rights-75-to-100-percent-as-trust"],
    },
    {
      name: "Mr Marcus Tennant",
      kind: "individual-person-with-significant-control",
      notifiedOn: "2019-05-04",
      ceasedOn: "2023-06-30",
      naturesOfControl: ["ownership-of-shares-25-to-50-percent"],
    },
  ],
  statements: [{ statement: "psc-details-not-confirmed", notifiedOn: "2023-07-14", ceasedOn: "2023-09-01" }],
  events: [
    { date: "2025-03-10", event: "appointed", name: "HALDANE, Priya", role: "director" },
    { date: "2023-09-01", event: "statement-ceased", statement: "psc-details-not-confirmed" },
    { date: "2023-07-14", event: "statement-notified", statement: "psc-details-not-confirmed" },
    { date: "2023-06-30", event: "resigned", name: "TENNANT, Marcus", role: "director" },
    { date: "2023-06-30", event: "psc-ceased", name: "Mr Marcus Tennant" },
    { date: "2021-02-01", event: "appointed", name: "PRYS, Owen", role: "secretary" },
    { date: "2019-05-04", event: "appointed", name: "BRAMWELL, Eleanor", role: "director" },
    { date: "2019-05-04", event: "psc-notified", name: "Mrs Eleanor Bramwell" },
  ],
};

const PEOPLE_LANGUAGES = [
  {
    name: "English",
    language: "en",
    prefix: "",
    counts: ["Current directors: 2", "Current persons with significant control: 1"],
    firstEvent: "HALDANE, Priya appointed director on 10 March 2025.",
    resigned: "TENNANT, Marcus resigned as director on 30 June 2023.",
    ceased: "Mr Marcus Tennant ceased to be a person with significant control on 30 June 2023.",
    nature: "75% or more of the shares",
    trust: "75% or more of the voting rights, with control over the trustees of a trust",
    statement:
      "The company has identified a person with significant control but has not confirmed all their details. Notified on 14 July 2023. Ceased on 1 September 2023.",
    none: "The register lists no officers or persons with significant control.",
  },
  {
    name: "Welsh",
    language: "cy",
    prefix: "/cy",
    counts: ["Cyfarwyddwyr presennol: 2", "Personau presennol â rheolaeth arwyddocaol: 1"],
    firstEvent: "Penodwyd HALDANE, Priya yn gyfarwyddwr ar 10 Mawrth 2025.",
    resigned: "Ymddiswyddodd TENNANT, Marcus o fod yn gyfarwyddwr ar 30 Mehefin 2023.",
    ceased: "Peidiodd Mr Marcus Tennant â bod yn berson â rheolaeth arwyddocaol ar 30 Mehefin 2023.",
    nature: "75% neu fwy o’r cyfranddaliadau",
    trust: "75% neu fwy o’r hawliau pleidleisio, gyda rheolaeth dros ymddiriedolwyr ymddiriedolaeth",
    statement:
      "Mae’r cwmni wedi nodi person â rheolaeth arwyddocaol ond nid yw wedi cadarnhau eu holl fanylion. Hysbyswyd ar 14 Gorffennaf 2023. Daeth i ben ar 1 Medi 2023.",
    none: "Nid yw’r gofrestr yn rhestru unrhyw swyddogion na phersonau â rheolaeth arwyddocaol.",
  },
];

test.describe("The people report's view", () => {
  for (const language of PEOPLE_LANGUAGES) {
    for (const width of [1280, 390]) {
      test(`shows the counts, the years, the timeline, the persons with significant control and the statements in ${language.name} at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveSite(page, { reportAnswer: { status: 200, body: PEOPLE_ANSWER } });
        await page.goto(`${BASE}${language.prefix}${COMPANY}/reports/people`, { waitUntil: "networkidle" });
        const rows = page.locator("#drillView .company-report-rows");
        await expect(rows.locator(".company-report-counts li")).toHaveText(language.counts);
        await expect(rows.locator(".company-report-people-years tbody tr")).toHaveCount(5);
        await expect(rows.locator(".company-report-people-years tbody tr").nth(1)).toHaveText(/2025\s*1\s*0/);
        const timeline = rows.locator(".company-report-timeline li");
        await expect(timeline).toHaveCount(8);
        await expect(timeline.first()).toHaveText(language.firstEvent);
        await expect(timeline.nth(3)).toHaveText(language.resigned);
        await expect(timeline.nth(4)).toHaveText(language.ceased);
        await expect(rows.locator(".company-report-pscs > li")).toHaveCount(2);
        await expect(rows.locator(".company-report-natures li").first()).toHaveText(language.nature);
        await expect(rows.locator(".company-report-natures li").nth(1)).toHaveText(language.trust);
        await expect(rows.locator(".company-report-statements li")).toHaveText([language.statement]);
        expect(bannedWordsIn([await rows.innerText()], "people", language.language)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        fs.mkdirSync(path.join(process.cwd(), "target/cr5"), { recursive: true });
        await page.screenshot({ path: path.join(process.cwd(), `target/cr5/people-${language.language}-${width}.png`), fullPage: true });
      });
    }
  }

  test("says the register lists no one for a company with no officers or persons with significant control", async ({ page }) => {
    const empty = {
      readAt: READ_AT,
      counts: { currentDirectors: 0, currentPersonsWithSignificantControl: 0, directorsByYear: [] },
      events: [],
    };
    await serveSite(page, { reportAnswer: { status: 200, body: empty } });
    await page.goto(`${BASE}${COMPANY}/reports/people`, { waitUntil: "networkidle" });
    const rows = page.locator("#drillView .company-report-rows");
    await expect(rows).toContainText(PEOPLE_LANGUAGES[0].none);
    await expect(rows.locator(".company-report-pscs")).toHaveCount(0);
    await expect(rows.locator(".company-report-statements")).toHaveCount(0);
  });

  test("gives a role and a nature of control the page has no words for as the register's own words", async ({ page }) => {
    const answer = {
      ...PEOPLE_ANSWER,
      events: [{ date: "2024-01-02", event: "appointed", name: "QUAY STREET LLP", role: "judicial-factor" }],
      personsWithSignificantControl: [
        {
          name: "Quay Holdings Limited",
          notifiedOn: "2024-01-02",
          naturesOfControl: ["right-to-name-the-ship"],
        },
      ],
      statements: [],
    };
    await serveSite(page, { reportAnswer: { status: 200, body: answer } });
    await page.goto(`${BASE}${COMPANY}/reports/people`, { waitUntil: "networkidle" });
    const rows = page.locator("#drillView .company-report-rows");
    await expect(rows.locator(".company-report-timeline li")).toHaveText(["QUAY STREET LLP appointed judicial factor on 2 January 2024."]);
    await expect(rows.locator(".company-report-natures li")).toHaveText(["right to name the ship"]);
  });
});

// Every nature of control and every PSC statement code in Companies House's published enumeration
// (psc_descriptions.yml in companieshouse/api-enumerations).
const PSC_NATURE_CODES = [
  "ownership-of-shares-25-to-50-percent",
  "ownership-of-shares-50-to-75-percent",
  "ownership-of-shares-75-to-100-percent",
  "ownership-of-shares-25-to-50-percent-as-trust",
  "ownership-of-shares-50-to-75-percent-as-trust",
  "ownership-of-shares-75-to-100-percent-as-trust",
  "ownership-of-shares-25-to-50-percent-as-firm",
  "ownership-of-shares-50-to-75-percent-as-firm",
  "ownership-of-shares-75-to-100-percent-as-firm",
  "ownership-of-shares-more-than-25-percent-registered-overseas-entity",
  "ownership-of-shares-more-than-25-percent-as-trust-registered-overseas-entity",
  "ownership-of-shares-more-than-25-percent-as-firm-registered-overseas-entity",
  "ownership-of-shares-more-than-25-percent-as-control-over-trust-registered-overseas-entity",
  "ownership-of-shares-more-than-25-percent-as-control-over-firm-registered-overseas-entity",
  "voting-rights-25-to-50-percent",
  "voting-rights-50-to-75-percent",
  "voting-rights-75-to-100-percent",
  "voting-rights-25-to-50-percent-as-trust",
  "voting-rights-50-to-75-percent-as-trust",
  "voting-rights-75-to-100-percent-as-trust",
  "voting-rights-25-to-50-percent-as-firm",
  "voting-rights-50-to-75-percent-as-firm",
  "voting-rights-75-to-100-percent-as-firm",
  "voting-rights-more-than-25-percent-registered-overseas-entity",
  "voting-rights-more-than-25-percent-as-trust-registered-overseas-entity",
  "voting-rights-more-than-25-percent-as-firm-registered-overseas-entity",
  "voting-rights-more-than-25-percent-as-control-over-trust-registered-overseas-entity",
  "voting-rights-more-than-25-percent-as-control-over-firm-registered-overseas-entity",
  "right-to-appoint-and-remove-directors",
  "right-to-appoint-and-remove-directors-as-trust",
  "right-to-appoint-and-remove-directors-as-firm",
  "right-to-appoint-and-remove-directors-as-control-over-trust-registered-overseas-entity",
  "right-to-appoint-and-remove-directors-as-control-over-firm-registered-overseas-entity",
  "significant-influence-or-control",
  "significant-influence-or-control-as-trust",
  "significant-influence-or-control-as-firm",
  "significant-influence-or-control-as-control-over-trust-registered-overseas-entity",
  "significant-influence-or-control-as-control-over-firm-registered-overseas-entity",
  "right-to-share-surplus-assets-25-to-50-percent-limited-liability-partnership",
  "right-to-share-surplus-assets-50-to-75-percent-limited-liability-partnership",
  "right-to-share-surplus-assets-75-to-100-percent-limited-liability-partnership",
  "right-to-share-surplus-assets-25-to-50-percent-as-trust-limited-liability-partnership",
  "right-to-share-surplus-assets-50-to-75-percent-as-trust-limited-liability-partnership",
  "right-to-share-surplus-assets-75-to-100-percent-as-trust-limited-liability-partnership",
  "right-to-share-surplus-assets-25-to-50-percent-as-firm-limited-liability-partnership",
  "right-to-share-surplus-assets-50-to-75-percent-as-firm-limited-liability-partnership",
  "right-to-share-surplus-assets-75-to-100-percent-as-firm-limited-liability-partnership",
  "voting-rights-25-to-50-percent-limited-liability-partnership",
  "voting-rights-50-to-75-percent-limited-liability-partnership",
  "voting-rights-75-to-100-percent-limited-liability-partnership",
  "voting-rights-25-to-50-percent-as-trust-limited-liability-partnership",
  "voting-rights-50-to-75-percent-as-trust-limited-liability-partnership",
  "voting-rights-75-to-100-percent-as-trust-limited-liability-partnership",
  "voting-rights-25-to-50-percent-as-firm-limited-liability-partnership",
  "voting-rights-50-to-75-percent-as-firm-limited-liability-partnership",
  "voting-rights-75-to-100-percent-as-firm-limited-liability-partnership",
  "right-to-appoint-and-remove-members-limited-liability-partnership",
  "right-to-appoint-and-remove-members-as-trust-limited-liability-partnership",
  "right-to-appoint-and-remove-members-as-firm-limited-liability-partnership",
  "significant-influence-or-control-limited-liability-partnership",
  "significant-influence-or-control-as-trust-limited-liability-partnership",
  "significant-influence-or-control-as-firm-limited-liability-partnership",
  "significant-influence-or-control-registered-overseas-entity",
  "significant-influence-or-control-as-trust-registered-overseas-entity",
  "significant-influence-or-control-as-firm-registered-overseas-entity",
  "part-right-to-share-surplus-assets-25-to-50-percent",
  "part-right-to-share-surplus-assets-50-to-75-percent",
  "part-right-to-share-surplus-assets-75-to-100-percent",
  "part-right-to-share-surplus-assets-25-to-50-percent-as-trust",
  "part-right-to-share-surplus-assets-50-to-75-percent-as-trust",
  "part-right-to-share-surplus-assets-75-to-100-percent-as-trust",
  "part-right-to-share-surplus-assets-25-to-50-percent-as-firm",
  "part-right-to-share-surplus-assets-50-to-75-percent-as-firm",
  "part-right-to-share-surplus-assets-75-to-100-percent-as-firm",
  "right-to-appoint-and-remove-person",
  "right-to-appoint-and-remove-person-as-firm",
  "right-to-appoint-and-remove-person-as-trust",
  "right-to-appoint-and-remove-directors-registered-overseas-entity",
  "right-to-appoint-and-remove-directors-as-trust-registered-overseas-entity",
  "right-to-appoint-and-remove-directors-as-firm-registered-overseas-entity",
  "registered-owner-as-nominee-person-england-wales-registered-overseas-entity",
  "registered-owner-as-nominee-person-scotland-registered-overseas-entity",
  "registered-owner-as-nominee-person-northern-ireland-registered-overseas-entity",
  "registered-owner-as-nominee-another-entity-england-wales-registered-overseas-entity",
  "registered-owner-as-nominee-another-entity-scotland-registered-overseas-entity",
  "registered-owner-as-nominee-another-entity-northern-ireland-registered-overseas-entity",
];
const PSC_STATEMENT_CODES = [
  "no-individual-or-entity-with-signficant-control",
  "psc-exists-but-not-identified",
  "psc-details-not-confirmed",
  "steps-to-find-psc-not-yet-completed",
  "psc-contacted-but-no-response",
  "psc-has-failed-to-confirm-changed-details",
  "restrictions-notice-issued-to-psc",
  "no-individual-or-entity-with-signficant-control-partnership",
  "psc-exists-but-not-identified-partnership",
  "psc-details-not-confirmed-partnership",
  "steps-to-find-psc-not-yet-completed-partnership",
  "psc-contacted-but-no-response-partnership",
  "psc-has-failed-to-confirm-changed-details-partnership",
  "restrictions-notice-issued-to-psc-partnership",
  "all-beneficial-owners-identified",
  "no-beneficial-owner-identified",
  "at-least-one-beneficial-owner-unidentified",
  "information-not-provided-for-at-least-one-beneficial-owner",
  "at-least-one-beneficial-owner-unidentified-and-information-not-provided-for-at-least-one-beneficial-owner",
  "nobody-has-become-or-ceased-to-be-a-beneficial-owner",
  "somebody-has-become-or-ceased-to-be-a-beneficial-owner",
  "no-change-beneficial-owner-relevant-period",
  "change-beneficial-owner-relevant-period",
  "no-trust-involved-relevant-period",
  "trust-involved-relevant-period",
  "no-change-beneficiary-relevant-period",
  "change-beneficiary-relevant-period",
  "awaiting-confirmation-from-psc",
];

test.describe("The people report's words for the register's codes", () => {
  const answer = {
    readAt: READ_AT,
    counts: { currentDirectors: 0, currentPersonsWithSignificantControl: 1, directorsByYear: [] },
    events: [],
    personsWithSignificantControl: [{ name: "Quay Holdings LLP", notifiedOn: "2024-01-02", naturesOfControl: PSC_NATURE_CODES }],
    statements: PSC_STATEMENT_CODES.map((statement) => ({ statement, linkedPscName: "Mr Marcus Tennant", notifiedOn: "2024-01-02" })),
  };

  async function wordsFor(page, prefix) {
    await serveSite(page, { reportAnswer: { status: 200, body: answer } });
    await page.goto(`${BASE}${prefix}${COMPANY}/reports/people`, { waitUntil: "networkidle" });
    const rows = page.locator("#drillView .company-report-rows");
    await expect(rows.locator(".company-report-natures li")).toHaveCount(PSC_NATURE_CODES.length);
    return {
      natures: await rows.locator(".company-report-natures li").allInnerTexts(),
      statements: await rows.locator(".company-report-statements li").allInnerTexts(),
    };
  }

  test("gives every nature of control and every statement its words, in English and in Welsh", async ({ page }) => {
    const english = await wordsFor(page, "");
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const welsh = await wordsFor(page, "/cy");

    const codeLike = /[a-z0-9]+(-[a-z0-9]+){2,}/;
    PSC_NATURE_CODES.forEach((code, index) => {
      expect(english.natures[index], code).not.toMatch(codeLike);
      expect(english.natures[index], code).not.toBe(code.replace(/-/g, " "));
      expect(welsh.natures[index], code).not.toMatch(codeLike);
      expect(welsh.natures[index], code).not.toBe(english.natures[index]);
    });
    expect(welsh.statements).toHaveLength(PSC_STATEMENT_CODES.length);
    PSC_STATEMENT_CODES.forEach((code, index) => {
      expect(english.statements[index], code).not.toMatch(codeLike);
      expect(english.statements[index], code).not.toContain(code.replace(/-/g, " "));
      expect(welsh.statements[index], code).not.toMatch(codeLike);
      expect(welsh.statements[index], code).not.toBe(english.statements[index]);
    });
    const failed = PSC_STATEMENT_CODES.indexOf("psc-has-failed-to-confirm-changed-details");
    expect(english.statements[failed]).toContain("Mr Marcus Tennant has not complied with a notice");
    expect(welsh.statements[failed]).toContain("Nid yw Mr Marcus Tennant wedi cydymffurfio");
    expect(bannedWordsIn([...english.natures, ...english.statements], "people", "en")).toEqual([]);
    expect(bannedWordsIn([...welsh.natures, ...welsh.statements], "people", "cy")).toEqual([]);
  });
});

// Two years read from filed accounts and the earlier year of the older filing, and a set filed on
// paper, as the route answers them.
const ACCOUNTS_ANSWER = {
  readAt: READ_AT,
  columns: [
    {
      transactionId: "TX2025",
      periodStart: "2024-04-01",
      periodEnd: "2025-03-31",
      accountsType: "micro-entity",
      fromPriorYear: false,
      state: "figures",
      regime: "micro",
      dormant: false,
      profitAndLossNotStated: "micro-entity",
      figures: {
        netAssets: 12400,
        cashAtBank: null,
        debtors: null,
        creditorsWithinOneYear: 3000,
        creditorsAfterOneYear: 2000,
        turnover: null,
        profit: null,
        averageEmployees: 2,
      },
    },
    {
      transactionId: "TX2024",
      periodStart: "2023-04-01",
      periodEnd: "2024-03-31",
      accountsType: "total-exemption-full",
      fromPriorYear: false,
      state: "figures",
      regime: "small",
      dormant: false,
      profitAndLossNotStated: null,
      figures: {
        netAssets: 9100,
        cashAtBank: 4000,
        debtors: 1000,
        creditorsWithinOneYear: 2500,
        creditorsAfterOneYear: 1500,
        turnover: 52000,
        profit: -2400,
        averageEmployees: 2,
      },
    },
    {
      transactionId: "TX2024",
      periodStart: "2022-04-01",
      periodEnd: "2023-03-31",
      accountsType: "total-exemption-full",
      fromPriorYear: true,
      state: "figures",
      regime: "small",
      dormant: false,
      profitAndLossNotStated: null,
      figures: {
        netAssets: 11500,
        cashAtBank: 3000,
        debtors: 900,
        creditorsWithinOneYear: 2000,
        creditorsAfterOneYear: 1000,
        turnover: 48000,
        profit: 1200,
        averageEmployees: null,
      },
    },
    { transactionId: "TX2022", periodEnd: "2022-03-31", accountsType: "total-exemption-full", fromPriorYear: false, state: "paper" },
  ],
  changes: {
    netAssets: { amount: 3300, percent: 36 },
    creditorsWithinOneYear: { amount: 500, percent: 20 },
    creditorsAfterOneYear: { amount: 500, percent: 33 },
    averageEmployees: { amount: 0, percent: 0 },
  },
};

test.describe("The accounts figures report", () => {
  for (const width of [1280, 390]) {
    test(`shows each year's figures with the filing they come from, and the change between the two latest, at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await serveSite(page, { reportAnswer: { status: 200, body: ACCOUNTS_ANSWER } });
      await page.goto(`${BASE}${COMPANY}/reports/accounts`, { waitUntil: "networkidle" });
      const table = page.locator("table.company-report-accounts");
      await expect(table).toBeVisible({ timeout: 15000 });

      await expect(page.locator(".company-report-accounts-types li")).toHaveText([
        "Year ended 31 March 2025: Micro-entity accounts.",
        "Year ended 31 March 2024: Small company accounts.",
        "Year ended 31 March 2022: Small company accounts.",
      ]);
      await expect(table.locator("thead th")).toHaveText([
        "Figure",
        "31 March 2025",
        "31 March 2024",
        "31 March 2023 (the earlier year in the next filing)",
        "31 March 2022",
        "Change",
      ]);
      const netAssets = table.locator('tr[data-figure="netAssets"]');
      await expect(netAssets.locator("td")).toHaveText([
        "£12,400",
        "£9,100",
        "£11,500",
        "Filed on paper; the figures are in the document.",
        "+£3,300 (+36%)",
      ]);
      await expect(netAssets.locator("td a").first()).toHaveAttribute(
        "href",
        "https://find-and-update.company-information.service.gov.uk/company/04512345/filing-history/TX2025/document?format=pdf&download=0",
      );
      await expect(table.locator('tr[data-figure="profit"] td').nth(1)).toHaveText("−£2,400");
      await expect(table.locator('tr[data-figure="turnover"] td').first()).toHaveText("See the note");
      await expect(page.locator(".company-report-accounts-note")).toHaveText(
        "Not stated: this company filed micro-entity accounts, which do not include a profit and loss account.",
      );
      await expect(table.locator('tr[data-figure="cashAtBank"] td').first()).toHaveText("Not stated");
      const paper = table.locator(".company-report-accounts-state");
      await expect(paper).toHaveText("Filed on paper; the figures are in the document.");
      await expect(paper.locator("a")).toHaveAttribute("href", /\/filing-history\/TX2022\/document/);
      await expect(table.locator('tr[data-figure="averageEmployees"] td').last()).toHaveText("+0 (+0%)");

      expect(bannedWordsIn([await table.innerText()], "accounts")).toEqual([]);
      expect(await scrollsSideways(page)).toBe(false);
      const region = page.getByRole("region", { name: "Figures from each filed set of accounts, by year end" });
      await expect(region).toHaveAttribute("tabindex", "0");
      await region.focus();
      await expect(region).toBeFocused();
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `accounts-report-${width}.png`), fullPage: true });
    });
  }

  for (const language of ["en", "cy"]) {
    for (const width of [1280, 390]) {
      test(`a year with no profit and loss account shows a short mark and one note under the table at ${width}px (${language})`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveSite(page, { reportAnswer: { status: 200, body: ACCOUNTS_ANSWER } });
        await page.goto(`${BASE}${language === "cy" ? "/cy" : ""}${COMPANY}/reports/accounts`, { waitUntil: "networkidle" });
        const table = page.locator("table.company-report-accounts");
        await expect(table).toBeVisible({ timeout: 15000 });
        const marks = table.locator(".company-report-accounts-not-stated");
        await expect(marks).toHaveCount(2);
        for (const text of await marks.allInnerTexts()) expect(text.trim().length).toBeLessThanOrEqual(20);
        const notes = page.locator(".company-report-accounts-note");
        await expect(notes).toHaveCount(1);
        await expect(notes).toContainText(
          language === "cy" ? "micro-endid" : "micro-entity accounts, which do not include a profit and loss account",
        );
        const noteId = await notes.getAttribute("id");
        await expect(marks.first()).toHaveAttribute("aria-describedby", noteId);
      });

      test(`the table's caption stays above its scrolling region, outside it, at ${width}px (${language})`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveSite(page, { reportAnswer: { status: 200, body: ACCOUNTS_ANSWER } });
        await page.goto(`${BASE}${language === "cy" ? "/cy" : ""}${COMPANY}/reports/accounts`, { waitUntil: "networkidle" });
        await expect(page.locator("table.company-report-accounts")).toBeVisible({ timeout: 15000 });
        const placement = await page.evaluate(() => {
          const caption = document.getElementById("accountsReportCaption");
          const region = document.querySelector(".company-report-table-wrap");
          return {
            inside: region.contains(caption),
            above: caption.getBoundingClientRect().bottom <= region.getBoundingClientRect().top + 1,
            labels: region.getAttribute("aria-labelledby") === caption.id,
          };
        });
        expect(placement).toEqual({ inside: false, above: true, labels: true });
      });
    }
  }

  test("shows the figures, the change and a paper filing in Welsh", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: ACCOUNTS_ANSWER } });
    await page.goto(`${BASE}/cy${COMPANY}/reports/accounts`, { waitUntil: "networkidle" });
    const table = page.locator("table.company-report-accounts");
    await expect(table).toBeVisible({ timeout: 15000 });
    await expect(table.locator("thead th").last()).toHaveText("Newid");
    await expect(table.locator(".company-report-accounts-state")).toHaveText("Ffeiliwyd ar bapur; mae’r ffigurau yn y ddogfen.");
    await expect(table.locator('tr[data-figure="turnover"] td').first()).toHaveText("Gweler y nodyn");
    await expect(page.locator(".company-report-accounts-note")).toContainText("micro-endid");
    await expect(page.locator(".company-report-accounts-types li").first()).toHaveText(
      "Blwyddyn a ddaeth i ben ar 31 Mawrth 2025: Cyfrifon micro-endid.",
    );
    expect(bannedWordsIn([await table.innerText()], "accounts", "cy")).toEqual([]);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "accounts-report-cy-1280.png"), fullPage: true });
  });

  test("says a company with no accounts on the register has none", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: { readAt: READ_AT, columns: [], changes: {} } } });
    await page.goto(`${BASE}${COMPANY}/reports/accounts`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-rows")).toHaveText("No accounts are on the register for this company.");
  });

  test("names the reader's reason for a filing whose figures were not read", async ({ page }) => {
    const answer = {
      readAt: READ_AT,
      columns: [
        {
          transactionId: "TX2025",
          periodEnd: "2025-03-31",
          accountsType: "micro-entity",
          fromPriorYear: false,
          state: "unreadable",
          reason: "Current year: the balance sheet does not balance.",
        },
      ],
      changes: {},
    };
    await serveSite(page, { reportAnswer: { status: 200, body: answer } });
    await page.goto(`${BASE}${COMPANY}/reports/accounts`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-accounts-state")).toHaveText(
      "Figures not read from this filing. The reader's reason, in English: Current year: the balance sheet does not balance.",
    );
    await expect(page.locator("table.company-report-accounts thead th")).toHaveText(["Figure", "31 March 2025"]);
  });

  test("gives the reader's reason a Welsh sentence on the Welsh page, with the reason itself marked as English", async ({ page }) => {
    const answer = {
      readAt: READ_AT,
      columns: [
        {
          transactionId: "TX2025",
          periodEnd: "2025-03-31",
          accountsType: "total-exemption-small",
          fromPriorYear: false,
          state: "unreadable",
          reason: "Current year: the balance sheet does not balance.",
        },
      ],
      changes: {},
    };
    await serveSite(page, { reportAnswer: { status: 200, body: answer } });
    await page.goto(`${BASE}/cy${COMPANY}/reports/accounts`, { waitUntil: "networkidle" });
    const state = page.locator(".company-report-accounts-state");
    await expect(state).toContainText("Ni ddarllenwyd ffigurau o’r ffeilio hwn. Rheswm y darllenydd, yn Saesneg:");
    await expect(state.locator(".company-report-accounts-reason")).toHaveAttribute("lang", "en");
    await expect(page.locator(".company-report-accounts-types li")).toHaveText(
      "Blwyddyn a ddaeth i ben ar 31 Mawrth 2025: Cyfrifon cwmni bach wedi’u talfyrru.",
    );
  });

  test("names abbreviated accounts as abbreviated", async ({ page }) => {
    const answer = {
      readAt: READ_AT,
      columns: [
        { transactionId: "TX2015", periodEnd: "2015-03-31", accountsType: "total-exemption-small", fromPriorYear: false, state: "paper" },
      ],
      changes: {},
    };
    await serveSite(page, { reportAnswer: { status: 200, body: answer } });
    await page.goto(`${BASE}${COMPANY}/reports/accounts`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-accounts-types li")).toHaveText(
      "Year ended 31 March 2015: Small company abbreviated accounts.",
    );
  });

  test("says why each set was not read: Companies House's failure, its rate limit, or Submit's call limit", async ({ page }) => {
    const column = (transactionId, periodEnd, state) => ({
      transactionId,
      periodEnd,
      accountsType: "micro-entity",
      fromPriorYear: false,
      state,
    });
    const answer = {
      readAt: READ_AT,
      partial: true,
      retryAfterSeconds: 90,
      columns: [
        column("TX2025", "2025-03-31", "not-read-failed"),
        column("TX2024", "2024-03-31", "not-read-rate-limited"),
        column("TX2023", "2023-03-31", "not-read-call-limit"),
      ],
      changes: {},
    };
    await serveSite(page, { reportAnswer: { status: 200, body: answer } });
    await page.goto(`${BASE}${COMPANY}/reports/accounts`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-accounts-state")).toHaveText([
      "Not read: Companies House did not give this filing's document.",
      "Not read: Companies House is rate limiting our lookups.",
      "Not read: Submit stopped at its limit of calls to Companies House for one report.",
    ]);
  });

  test("a history Companies House did not give says so, and not that Companies House is rate limiting", async ({ page }) => {
    const answer = {
      readAt: READ_AT,
      historyReadFailed: true,
      columns: [{ transactionId: "TX2025", periodEnd: "2025-03-31", accountsType: "micro-entity", fromPriorYear: false, state: "paper" }],
      changes: {},
    };
    await serveSite(page, { reportAnswer: { status: 200, body: answer } });
    await page.goto(`${BASE}${COMPANY}/reports/accounts`, { waitUntil: "networkidle" });
    const states = page.locator(".company-report-state");
    await expect(states).toHaveText([
      "Companies House did not give this company's whole filing history; the report shows the filings Submit read.",
    ]);
    await expect(page.locator("#drillView")).not.toContainText("rate limiting");
  });
});

// A previous name, two changes of registered office (one whose filing states no old address), and
// both flags Companies House sets on a registered office.
const HISTORY_ANSWER = {
  readAt: READ_AT,
  names: [{ name: "ACME WIDGETS LTD", from: "2015-03-01", to: "2021-06-05", transactionId: "NM1" }],
  officeChanges: [
    {
      transactionId: "AD2",
      changedOn: "2023-01-09",
      processedOn: "2023-01-12",
      oldAddress: "1 Old Road, Swansea, SA1 1AB",
      newAddress: "12 Harbour Lane, Swansea, SA1 1AA",
    },
    { transactionId: "AD1", changedOn: "2016-04-01", processedOn: "2016-04-04", oldAddress: null, newAddress: null },
  ],
  inDispute: true,
  undeliverable: true,
};

test.describe("The registered office and name history report", () => {
  for (const width of [1280, 390]) {
    test(`lists previous names and changes of registered office with their filings, and the flags, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await serveSite(page, { reportAnswer: { status: 200, body: HISTORY_ANSWER } });
      await page.goto(`${BASE}${COMPANY}/reports/history`, { waitUntil: "networkidle" });
      const rows = page.locator(".company-report-rows");
      await expect(rows.locator(".company-report-history-flags li")).toHaveText([
        "Companies House marks the registered office as in dispute.",
        "Companies House records that post cannot be delivered to the registered office.",
      ]);
      await expect(rows.locator(".company-report-history-names li")).toHaveText(
        "Name changed from ACME WIDGETS LTD on 5 June 2021. In use from 1 March 2015. See the filing",
      );
      const offices = rows.locator(".company-report-history-office li");
      await expect(offices).toHaveText([
        "Registered office changed on 9 January 2023. From 1 Old Road, Swansea, SA1 1AB to 12 Harbour Lane, Swansea, SA1 1AA. See the filing",
        "Registered office changed on 1 April 2016. The filing states the address",
      ]);
      await expect(offices.nth(1).locator("a")).toHaveAttribute("href", /\/filing-history\/AD1\/document/);
      expect(bannedWordsIn([await rows.innerText()], "history")).toEqual([]);
      expect(await scrollsSideways(page)).toBe(false);
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `history-report-${width}.png`), fullPage: true });
    });
  }

  for (const language of ["en", "cy"]) {
    for (const width of [1280, 390]) {
      test(`each part of the history starts under a subheading with clear space above it at ${width}px (${language})`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveSite(page, { reportAnswer: { status: 200, body: HISTORY_ANSWER } });
        await page.goto(`${BASE}${language === "cy" ? "/cy" : ""}${COMPANY}/reports/history`, { waitUntil: "networkidle" });
        const subheadings = page.locator("#drillView h5.drill-subheading");
        await expect(subheadings).toHaveCount(3, { timeout: 15000 });
        await expect(subheadings.last()).toHaveClass(/company-report-terms-heading/);
        const gaps = await subheadings.evaluateAll((headings) =>
          headings.map((heading) => heading.getBoundingClientRect().top - heading.previousElementSibling.getBoundingClientRect().bottom),
        );
        for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(20);
      });
    }
  }

  test("says so in Welsh", async ({ page }) => {
    await serveSite(page, { reportAnswer: { status: 200, body: HISTORY_ANSWER } });
    await page.goto(`${BASE}/cy${COMPANY}/reports/history`, { waitUntil: "networkidle" });
    const rows = page.locator(".company-report-rows");
    await expect(rows.locator(".company-report-history-names li")).toContainText("Newidiwyd yr enw o ACME WIDGETS LTD ar 5 Mehefin 2021.");
    await expect(rows.locator(".company-report-history-office li").first()).toContainText(
      "Newidiwyd y swyddfa gofrestredig ar 9 Ionawr 2023.",
    );
    expect(bannedWordsIn([await rows.innerText()], "history", "cy")).toEqual([]);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "history-report-cy-1280.png"), fullPage: true });
  });

  test("says Submit did not read the names and the history when those reads failed, and not that there are none", async ({ page }) => {
    await serveSite(page, {
      reportAnswer: {
        status: 200,
        body: {
          readAt: READ_AT,
          names: [],
          officeChanges: [],
          namesRead: false,
          officeChangesRead: false,
          inDispute: false,
          undeliverable: false,
        },
      },
    });
    await page.goto(`${BASE}${COMPANY}/reports/history`, { waitUntil: "networkidle" });
    const rows = page.locator(".company-report-rows");
    await expect(rows.locator("p")).toHaveText([
      "Submit did not read this company's previous names.",
      "Submit did not read this company's filing history.",
    ]);
    await expect(rows).not.toContainText("No previous names");
    await expect(rows).not.toContainText("No changes of registered office");
  });

  test("a history cut at the read limit with no change found says the oldest filings are not listed", async ({ page }) => {
    await serveSite(page, {
      reportAnswer: {
        status: 200,
        body: { readAt: READ_AT, names: [], officeChanges: [], truncated: true, inDispute: false, undeliverable: false },
      },
    });
    await page.goto(`${BASE}${COMPANY}/reports/history`, { waitUntil: "networkidle" });
    await expect(page.locator(".company-report-rows p.hint")).toHaveText(
      "This company has more filings than Submit reads for one report; the oldest are not listed.",
    );
  });

  test("says a company with no previous names and no changes of registered office has none", async ({ page }) => {
    await serveSite(page, {
      reportAnswer: { status: 200, body: { readAt: READ_AT, names: [], officeChanges: [], inDispute: false, undeliverable: false } },
    });
    await page.goto(`${BASE}${COMPANY}/reports/history`, { waitUntil: "networkidle" });
    const rows = page.locator(".company-report-rows");
    await expect(rows.locator("p")).toHaveText(["No previous names on the register.", "No changes of registered office on the register."]);
    await expect(rows.locator(".company-report-history-flags")).toHaveCount(0);
  });
});
