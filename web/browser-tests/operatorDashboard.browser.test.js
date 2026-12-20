// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/operatorDashboard.browser.test.js
// Browser tests for the operator dashboard entry point

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { servePageScripts } from "./hmrcFieldTableAssets.js";
import { readSubmitCss } from "./submitCss.js";
import {
  FIXTURE_SNAPSHOT,
  FIXTURE_SNAPSHOT_NO_ACTIVITIES,
  FIXTURE_SNAPSHOT_NO_COMPANY_BOOK,
  chartWithSeries,
  costAndValueChart,
  FIXTURE_SPREADSHEETS_DOWNLOADS,
  FIXTURE_DAILY_CHARTS,
  FIXTURE_REVIEWED_CHARTS,
  FIXTURE_COST_DRIVERS,
  FIXTURE_PAID_SUBSCRIBERS,
  FIXTURE_PAGE_VISITORS,
  FIXTURE_SNAPSHOT_WITH_CHARTS,
  FIXTURE_DATA,
  FIXTURE_AFFILIATE_SECTIONS,
  fullShapeSnapshot,
  PIXEL_PNG,
  FIXTURE_CONSOLE_INDEX,
  FORBIDDEN_BODY,
} from "./operatorDashboardFixtures.js";
import { PEOPLE } from "@app/http-simulator/fixtures/register.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

test.describe("Operator Dashboard", () => {
  let dashboardHtmlContent;
  let pageChromeJsContent;
  let authStatusJsContent;
  let submitCssContent;

  test.beforeAll(async () => {
    dashboardHtmlContent = fs.readFileSync(path.join(process.cwd(), "web/public/operator/dashboard.html"), "utf-8");
    pageChromeJsContent = fs.readFileSync(path.join(process.cwd(), "web/public/widgets/page-chrome.js"), "utf-8");
    authStatusJsContent = fs.readFileSync(path.join(process.cwd(), "web/public/widgets/auth-status.js"), "utf-8");
    submitCssContent = readSubmitCss();
  });

  let consoleImageRequests;
  let snapshotRequests;

  test.beforeEach(() => {
    consoleImageRequests = [];
    snapshotRequests = [];
  });

  async function setupRoutes(page, { snapshotStatus = 200, snapshotBody = FIXTURE_SNAPSHOT } = {}) {
    await page.route("**/dashboard.html*", async (route) => {
      await route.fulfill({ status: 200, contentType: "text/html", body: dashboardHtmlContent });
    });
    await page.route("**/api/v1/pass/held*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          passes: [
            {
              code: "tiger-happy-mountain-silver",
              issuedBy: "9f2c4e7a1b3d",
              useCount: 1000,
              reviewLimit: 1000,
              heldAt: "2026-10-30T09:15:00.000Z",
            },
          ],
        }),
      });
    });
    await page.route("**/api/v1/operator/snapshot*", async (route) => {
      const headers = route.request().headers();
      snapshotRequests.push({ authorization: headers["authorization"], xAuthorization: headers["x-authorization"] });
      await route.fulfill({
        status: snapshotStatus,
        contentType: "application/json",
        body: JSON.stringify(snapshotBody),
      });
    });
    await page.route("**/auth/login.html*", async (route) => {
      await route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>login stub</body></html>" });
    });
    await page.route("**/api/v1/operator/console-image*", async (route) => {
      const headers = route.request().headers();
      consoleImageRequests.push({
        url: route.request().url(),
        authorization: headers["authorization"],
        xAuthorization: headers["x-authorization"],
      });
      await route.fulfill({ status: 200, contentType: "image/png", body: PIXEL_PNG });
    });
    // Catch-all for every other script (submit.js, developer-mode.js, request-cache.js,
    // toml-parser.js, entitlement-status.js, status-messages.js, view-source-link.js): none of
    // it is exercised by these tests. Registered before the two widgets below so those more
    // specific routes - registered after - take precedence over this one, per Playwright's
    // last-registered-wins routing order.
    await page.route("**/*.js", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    });
    await servePageScripts(page);
    await page.route("**/dashboard.charts.js*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: fs.readFileSync(path.join(process.cwd(), "web/public/operator/dashboard.charts.js"), "utf-8"),
      });
    });
    await page.route("**/dashboard.awslinks.js*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: fs.readFileSync(path.join(process.cwd(), "web/public/operator/dashboard.awslinks.js"), "utf-8"),
      });
    });
    await page.route("**/widgets/page-chrome.js*", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: pageChromeJsContent });
    });
    await page.route("**/submit.css*", async (route) => {
      await route.fulfill({ status: 200, contentType: "text/css", body: submitCssContent });
    });
    await page.route("**/widgets/auth-status.js*", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: authStatusJsContent });
    });
  }

  async function loadDashboard(page, { loggedIn = false } = {}) {
    if (loggedIn) {
      await page.addInitScript((email) => {
        window.localStorage.setItem("userInfo", JSON.stringify({ given_name: "Operator", email, sub: "op-sub" }));
        window.localStorage.setItem("cognitoIdToken", "test-id-token");
        window.localStorage.setItem("cognitoAccessToken", "test-access-token");
        // The submit bundle's authorizedFetch, which these tests serve empty: the access token in X-Authorization.
        window.authorizedFetch = (input, init = {}) =>
          window.fetch(input, {
            ...init,
            headers: { ...(init.headers || {}), "X-Authorization": "Bearer " + window.localStorage.getItem("cognitoAccessToken") },
          });
      }, PEOPLE.priyaHaldane.email);
    }
    await page.goto("http://localhost:3000/operator/dashboard.html", { waitUntil: "domcontentloaded" });
    await delay(200);
  }

  const DASHBOARD_TABS = ["main", "adoption", "behaviour", "integrations", "ops", "affiliates", "aws-prod", "aws-ci"];

  async function openTab(page, tabId) {
    await page.locator(`.dashboard-tab[data-tab-id="${tabId}"]`).click();
  }

  test("lists AWS console links for the figures the page does not chart, naming each account", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    await openTab(page, "aws-prod");
    const links = page.locator("#awsLinksGroups a");
    expect(await links.count()).toBeGreaterThan(20);
    const first = links.first();
    await expect(first).toHaveAttribute(
      "href",
      /^https:\/\/eu-west-2\.console\.aws\.amazon\.com\/cloudwatch\/home\?region=eu-west-2#metricsV2:graph=/,
    );
    await expect(first).toContainText("account submit-prod 972912397388");
    await expect(page.locator("#awsLinksGroups a", { hasText: "account submit-ci 367191799875" }).first()).toBeAttached();
    const bedrock = page.locator("#awsLinksGroups a", { hasText: "Bedrock invocations in Logs Insights" });
    await expect(bedrock).toHaveCount(2);
    await expect(bedrock.first()).toHaveAttribute("href", /#logsV2:logs-insights.*\*2fprod\*2fbedrock\*2finvocations/);
    await expect(page.locator("#awsLinksGroups h3")).toHaveText([
      "Analytics on AWS prod",
      "Analytics on AWS ci",
      "Operations on AWS prod",
      "Operations on AWS ci",
    ]);
    const groupLinks = (title) =>
      page.locator("#awsLinksGroups h3", { hasText: title }).evaluate((heading) => {
        const texts = [];
        for (let sibling = heading.nextElementSibling; sibling && sibling.tagName !== "H3"; sibling = sibling.nextElementSibling) {
          sibling.querySelectorAll("h4 a").forEach((anchor) => texts.push(anchor.textContent));
        }
        return texts;
      });
    for (const title of ["Analytics on AWS prod", "Operations on AWS prod"]) {
      for (const text of await groupLinks(title)) expect(text).toContain("(prod, account ");
    }
    for (const title of ["Analytics on AWS ci", "Operations on AWS ci"]) {
      for (const text of await groupLinks(title)) expect(text).toContain("submit-ci 367191799875");
    }
  });

  test.describe("console captures", () => {
    const withConsole = { ...FIXTURE_SNAPSHOT, console: FIXTURE_CONSOLE_INDEX };

    test("shows a captured graph beside its link with the time it was captured", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: withConsole });
      await loadDashboard(page, { loggedIn: true });

      const section = page.locator("#console-prod-lambda-errors");
      await expect(section.locator("h4 a")).toContainText("Lambda errors by function (prod, account submit-prod 972912397388)");
      await expect(section.locator(".console-capture-time")).toContainText("captured 2 Nov 02:20 UTC");
      const image = section.locator("img.console-capture-image");
      await expect(image).toHaveAttribute("src", /^data:image\/png;base64,/);
      await expect(image).toHaveAttribute("alt", "Lambda errors by function");
      expect(await image.evaluate((element) => element.complete && element.naturalWidth > 0)).toBe(true);
    });

    test("fetches the snapshot and each image with the access token in X-Authorization, as the custom authorizer reads it", async ({
      page,
    }) => {
      await setupRoutes(page, { snapshotBody: withConsole });
      await loadDashboard(page, { loggedIn: true });

      await expect(page.locator("img.console-capture-image")).toHaveCount(1);
      expect(snapshotRequests).toEqual([{ authorization: undefined, xAuthorization: "Bearer test-access-token" }]);
      expect(consoleImageRequests).toHaveLength(1);
      expect(consoleImageRequests[0].url).toContain("/api/v1/operator/console-image?id=prod-lambda-errors");
      expect(consoleImageRequests[0].xAuthorization).toBe("Bearer test-access-token");
      expect(consoleImageRequests[0].authorization).toBeUndefined();
    });

    test("shows the error text of an item that failed to capture", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: withConsole });
      await loadDashboard(page, { loggedIn: true });

      const failed = page.locator("#console-prod-lambda-throttles .console-capture-error");
      await expect(failed).toHaveText("Capture failed: AccessDenied: not authorised");
    });

    test("says Not captured yet for an item the index does not hold", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: withConsole });
      await loadDashboard(page, { loggedIn: true });

      await expect(page.locator("#console-ci-lambda-errors .console-capture-empty")).toHaveText("Not captured yet");
      await expect(page.locator("#console-prod-rum .console-capture-empty")).toHaveCount(3);
    });

    test("says Not captured yet everywhere when the snapshot has no console index", async ({ page }) => {
      await setupRoutes(page);
      await loadDashboard(page, { loggedIn: true });

      const sections = await page.locator(".console-capture").count();
      expect(sections).toBeGreaterThan(30);
      await expect(page.locator("img.console-capture-image")).toHaveCount(0);
      expect(await page.locator(".console-capture-empty", { hasText: "Not captured yet" }).count()).toBeGreaterThanOrEqual(sections);
    });

    test("lists the alarms with the ALARM rows first", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: withConsole });
      await loadDashboard(page, { loggedIn: true });

      const rows = page.locator("#console-prod-alarms tbody tr");
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toContainText("prod-env-hmrc-submission-failure");
      await expect(rows.first()).toContainText("ALARM");
      await expect(rows.first()).toContainText("Threshold crossed");
    });

    test("lists the X-Ray services with their request, error and fault counts", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: withConsole });
      await loadDashboard(page, { loggedIn: true });

      const first = page.locator("#console-prod-xray tbody tr").first();
      await expect(first).toContainText("prod-env-hmrc-vat-return-post");
      await expect(first.locator("td").nth(2)).toHaveText("4");
      await expect(first.locator("td").nth(4)).toHaveText("2");
    });

    test("draws the Bedrock counts as a chart with a line for the model and a switch to tokens", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: withConsole });
      await loadDashboard(page, { loggedIn: true });
      await openTab(page, "aws-prod");

      const card = page.locator("#console-prod-bedrock .chart-card");
      await expect(card).toHaveCount(1);
      await expect(card.locator(".chart-line")).toHaveCount(1);
      await expect(card.locator(".chart-legend-item")).toHaveText(["nova-pro"]);
      await expect(card.locator(".chart-readout")).not.toContainText("undefined");
      await expect(card.locator(".chart-empty")).toBeHidden();
      await card.locator(".chart-mode", { hasText: "Input tokens" }).click();
      await expect(card.locator(".chart-readout")).toContainText("2,100");
    });

    test("gives the Bedrock chart a Table link to a table of the same figures by day and model", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: withConsole });
      await loadDashboard(page, { loggedIn: true });
      await openTab(page, "aws-prod");

      const card = page.locator("#console-prod-bedrock .chart-card");
      const tableLink = card.locator(".chart-table-link");
      await expect(tableLink).toHaveCount(1);
      await expect(tableLink).toHaveText("Table");
      await expect(tableLink).toHaveAttribute("href", "#console-prod-bedrock-table");
      for (const tab of ["Input tokens", "Output tokens", "Invocations"]) {
        await card.locator(".chart-mode", { hasText: tab }).click();
        await expect(tableLink).toBeVisible();
      }

      const table = page.locator("#console-prod-bedrock-table");
      await expect(table).toBeVisible();
      await expect(table.locator("th")).toHaveText(["Day", "Model", "Invocations", "Input tokens", "Output tokens"]);
      await expect(table.locator("tbody tr")).toHaveCount(3);
      await expect(table.locator("tbody tr").first().locator("td")).toHaveText(["2026-10-31", "nova-pro", "4", "4000", "900"]);
      await expect(table.locator("tbody tr").last().locator("td")).toHaveText(["2026-11-02", "nova-pro", "2", "2100", "400"]);

      await tableLink.click();
      await expect(page).toHaveURL(/#console-prod-bedrock-table$/);
    });

    test("names the ci Bedrock chart and table apart from prod's", async ({ page }) => {
      const prodBedrock = FIXTURE_CONSOLE_INDEX.items["prod-bedrock"];
      const withCiBedrock = {
        ...FIXTURE_SNAPSHOT,
        console: {
          ...FIXTURE_CONSOLE_INDEX,
          items: { ...FIXTURE_CONSOLE_INDEX.items, "ci-bedrock": { ...prodBedrock, id: "ci-bedrock", target: "ci", env: "ci" } },
        },
      };
      await setupRoutes(page, { snapshotBody: withCiBedrock });
      await loadDashboard(page, { loggedIn: true });
      await openTab(page, "aws-ci");

      const card = page.locator("#console-ci-bedrock .chart-card");
      await expect(card).toHaveAttribute("id", "chart-ci-bedrock-invocations");
      await expect(card.locator(".chart-table-link")).toHaveAttribute("href", "#console-ci-bedrock-table");
      await expect(page.locator("#console-ci-bedrock-table tbody tr")).toHaveCount(3);
      await expect(page.locator("#chart-prod-bedrock-invocations")).toHaveCount(1);
    });
  });

  test.describe("entitlement", () => {
    test("draws no panel, heading or AWS link for a signed-in caller without the operator bundle", async ({ page }) => {
      await setupRoutes(page, { snapshotStatus: 403, snapshotBody: FORBIDDEN_BODY });
      await page.route("**/api/v1/pass/held*", (route) =>
        route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify(FORBIDDEN_BODY) }),
      );
      await loadDashboard(page, { loggedIn: true });

      await expect(page.locator("main section.objective:visible")).toHaveCount(0);
      await expect(page.locator("#awsLinksPanel")).toBeHidden();
      await expect(page.locator("#awsLinksGroups a")).toHaveCount(0);
      await expect(page.locator("#awsLinksGroups h3")).toHaveCount(0);
      await expect(page.locator("#visitorsPanel")).toBeHidden();
      await expect(page.locator(".chart-card")).toHaveCount(0);
    });

    test("draws no panel, heading or AWS link for a signed-out visitor, and says to sign in", async ({ page }) => {
      await setupRoutes(page, { snapshotStatus: 401, snapshotBody: { message: "Unauthorized" } });
      await page.route("**/api/v1/pass/held*", (route) =>
        route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ message: "Unauthorized" }) }),
      );
      await loadDashboard(page);

      await expect(page.locator("#snapshotError")).toHaveText("Sign in with an operator account to see this page.");
      await expect(page.locator("main section.objective:visible")).toHaveCount(0);
      await expect(page.locator("#awsLinksGroups a")).toHaveCount(0);
      await expect(page.locator("#awsLinksGroups h3")).toHaveCount(0);
    });

    test("draws the panels and the AWS links for an operator", async ({ page }) => {
      await setupRoutes(page);
      await loadDashboard(page, { loggedIn: true });

      await expect(page.locator("#visitorsPanel")).toBeVisible();
      await expect(page.locator("#awsLinksPanel")).toBeHidden();
      await openTab(page, "aws-prod");
      await expect(page.locator("#awsLinksPanel")).toBeVisible();
      await expect(page.locator("#awsLinksGroups h3")).toHaveCount(4);
    });
  });

  test.describe("tabs", () => {
    const SECTIONS_BY_TAB = {
      "main": [
        "chartsPanel",
        "visitorsPanel",
        "table-low-running-cost",
        "table-compliance",
        "table-security",
        "companyAccountsPanel",
        "reservePanel",
      ],
      "adoption": ["table-conversion-to-paid", "table-conversion-to-submission", "table-retention", "monthlyMarketingBudgetPanel"],
      "behaviour": ["activitiesPanel", "pageVisitorsPanel"],
      "integrations": [
        "integrationsSummaryPanel",
        "integrationsHmrcPanel",
        "integrationsHeaderChecksPanel",
        "integrationsCompaniesHousePanel",
        "integrationsStripePanel",
      ],
      "ops": ["table-uptime", "table-operator-effort", "deploymentsPanel"],
      "affiliates": ["heldPassesPanel", "familyAffiliatesPanel", "affiliateGroupsPanel"],
      "aws-prod": ["awsLinksPanel"],
      "aws-ci": ["awsLinksPanel"],
    };
    const ALL_SECTIONS = [...new Set(Object.values(SECTIONS_BY_TAB).flat())];

    async function expectOnlyTabSections(page, tabId) {
      for (const id of ALL_SECTIONS) {
        const section = page.locator("#" + id);
        if (SECTIONS_BY_TAB[tabId].includes(id)) await expect(section, `${id} on ${tabId}`).toBeVisible();
        else await expect(section, `${id} on ${tabId}`).toBeHidden();
      }
    }

    async function loadTabs(page) {
      const snapshotBody = { ...FIXTURE_SNAPSHOT_WITH_CHARTS, ...fullShapeSnapshot(), generatedAt: new Date().toISOString() };
      await setupRoutes(page, { snapshotBody });
      await loadDashboard(page, { loggedIn: true });
    }

    test("opens on Main with the nine tabs and one pressed", async ({ page }) => {
      await loadTabs(page);

      await expect(page.locator(".dashboard-tab")).toHaveText([
        "Main",
        "Adoption",
        "Behaviour",
        "Integrations",
        "Data",
        "Ops",
        "Affiliates",
        "AWS prod",
        "AWS ci",
      ]);
      await expect(page.locator('.dashboard-tab[aria-pressed="true"]')).toHaveText(["Main"]);
      await expect(page.locator(".subtitle", { hasText: "The eight objectives" })).toHaveCount(0);
      await expectOnlyTabSections(page, "main");
    });

    test("shows only its own sections on each tab and moves the pressed state with a click", async ({ page }) => {
      await loadTabs(page);

      for (const tabId of Object.keys(SECTIONS_BY_TAB)) {
        await openTab(page, tabId);
        await expect(page.locator('.dashboard-tab[aria-pressed="true"]')).toHaveAttribute("data-tab-id", tabId);
        await expectOnlyTabSections(page, tabId);
      }
    });

    test("shows the environment's own AWS links on AWS prod and AWS ci", async ({ page }) => {
      await loadTabs(page);

      await openTab(page, "aws-prod");
      await expect(page.locator("#awsLinksGroups h3:visible")).toHaveText(["Analytics on AWS prod", "Operations on AWS prod"]);
      await expect(page.locator("#awsLinksGroups a:visible", { hasText: "account submit-ci" })).toHaveCount(0);
      await openTab(page, "aws-ci");
      await expect(page.locator("#awsLinksGroups h3:visible")).toHaveText(["Analytics on AWS ci", "Operations on AWS ci"]);
      await expect(page.locator("#awsLinksGroups a:visible", { hasText: "account submit-prod" })).toHaveCount(0);
      await expect(page.locator("#table-low-running-cost")).toBeHidden();
    });

    test("draws the Adoption, Behaviour, Ops and Affiliates sections as tables with no graph", async ({ page }) => {
      await loadTabs(page);

      for (const tabId of ["adoption", "behaviour", "integrations", "ops", "affiliates"]) {
        await openTab(page, tabId);
        for (const id of SECTIONS_BY_TAB[tabId]) {
          const section = page.locator("#" + id);
          if (id === "heldPassesPanel") continue;
          expect(await section.locator("table:visible").count(), `${id} holds a table`).toBeGreaterThan(0);
        }
        await expect(page.locator(".chart-card:visible")).toHaveCount(0);
        await expect(page.locator("svg.chart-svg:visible, .chart-line:visible")).toHaveCount(0);
      }
      await openTab(page, "main");
      expect(await page.locator(".chart-card:visible").count()).toBeGreaterThan(0);
    });

    for (const [label, size] of [
      ["desktop", { width: 1280, height: 900 }],
      ["phone", { width: 390, height: 844 }],
    ]) {
      test(`draws every tab without sideways scroll at ${label} width and saves its screenshot`, async ({ page }) => {
        await page.setViewportSize(size);
        await loadTabs(page);

        for (const tabId of Object.keys(SECTIONS_BY_TAB)) {
          await openTab(page, tabId);
          const scrollsSideways = await page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          );
          expect(scrollsSideways, tabId).toBe(false);
          await page.screenshot({ path: `target/dash20-screens/${label}-${tabId}.png`, fullPage: true });
        }
      });
    }

    test("remembers the chosen tab after a reload", async ({ page }) => {
      await loadTabs(page);

      await openTab(page, "ops");
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator('.dashboard-tab[aria-pressed="true"]')).toHaveText(["Ops"]);
      await expectOnlyTabSections(page, "ops");
    });

    test("opens the tab that holds the section a link points to", async ({ page }) => {
      await loadTabs(page);

      await page.locator('.chart-card[data-chart-id="retention"] .chart-table-link').click();
      await expect(page.locator('.dashboard-tab[aria-pressed="true"]')).toHaveText(["Adoption"]);
      await expect(page.locator("#table-retention")).toBeVisible();
    });

    test("falls back to Main when the stored tab is not one of the tabs", async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem("operatorDashboardTab", "elsewhere"));
      await loadTabs(page);

      await expect(page.locator('.dashboard-tab[aria-pressed="true"]')).toHaveText(["Main"]);
    });

    test("draws no tab bar for a caller without the operator bundle", async ({ page }) => {
      await setupRoutes(page, { snapshotStatus: 403, snapshotBody: FORBIDDEN_BODY });
      await loadDashboard(page, { loggedIn: true });

      await expect(page.locator("#dashboardTabs")).toBeHidden();
    });
  });

  test("renders the eight objectives in order", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const sections = page.locator(".objective[data-objective-id]");
    await expect(sections).toHaveCount(8);
    await expect(sections.nth(0)).toHaveAttribute("data-objective-id", "conversion-to-paid");
    await expect(sections.nth(1)).toHaveAttribute("data-objective-id", "conversion-to-submission");
    await expect(sections.nth(2)).toHaveAttribute("data-objective-id", "retention");
    await expect(sections.nth(7)).toHaveAttribute("data-objective-id", "operator-effort");
  });

  test("orders the table sections from conversion to paid down to the monthly marketing budget", async ({ page }) => {
    await setupRoutes(page, { snapshotBody: { ...fullShapeSnapshot(), generatedAt: new Date().toISOString() } });
    await loadDashboard(page);

    await expect(page.locator("#objectivesContainer > .objective, #objectivesContainer > [data-objective-slot] > .objective")).toHaveCount(
      27,
    );
    const ids = await page.evaluate(() => [...document.querySelectorAll("#objectivesContainer .objective")].map((section) => section.id));
    expect(ids).toEqual([
      "table-conversion-to-paid",
      "visitorsPanel",
      "table-conversion-to-submission",
      "table-retention",
      "activitiesPanel",
      "pageVisitorsPanel",
      "integrationsSummaryPanel",
      "integrationsHmrcPanel",
      "integrationsHeaderChecksPanel",
      "integrationsCompaniesHousePanel",
      "integrationsStripePanel",
      "dataTablesPanel",
      "dataSplitPanel",
      "dataBucketsPanel",
      "dataAnalyticsPanel",
      "table-low-running-cost",
      "table-uptime",
      "table-compliance",
      "table-security",
      "table-operator-effort",
      "companyAccountsPanel",
      "reservePanel",
      "monthlyMarketingBudgetPanel",
      "deploymentsPanel",
      "operatorsPanel",
      "familyAffiliatesPanel",
      "affiliateGroupsPanel",
    ]);
    const headings = await page.locator("#objectivesContainer .objective > .section-heading-row > h2").allTextContents();
    expect(headings.slice(0, 3)).toEqual(["Conversion to paid", "Visitors", "Conversion to submission"]);
    const chartsBefore = await page.evaluate(
      () =>
        document.getElementById("chartsPanel").compareDocumentPosition(document.getElementById("objectivesContainer")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(chartsBefore).toBeTruthy();
  });

  test("links every table section heading to its own id and offers auto-refresh", async ({ page }) => {
    await setupRoutes(page, { snapshotBody: { ...fullShapeSnapshot(), generatedAt: new Date().toISOString() } });
    await loadDashboard(page);

    const sections = await page.evaluate(() =>
      [...document.querySelectorAll("#objectivesContainer .objective")].map((section) => ({
        id: section.id,
        anchor: section.querySelector(".anchor-link")?.getAttribute("href"),
        refresh: section.querySelector(".refresh-link")?.getAttribute("href"),
      })),
    );
    expect(sections).toHaveLength(27);
    for (const section of sections) {
      expect(section.anchor).toBe("#" + section.id);
      expect(section.refresh).toBe("?refresh=15#" + section.id);
    }
  });

  test("scrolls to the section named in the hash once the snapshot has rendered", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await setupRoutes(page, { snapshotBody: { ...fullShapeSnapshot(), generatedAt: new Date().toISOString() } });
    await page.addInitScript(() => {
      history.replaceState(null, "", "#table-compliance");
    });
    await loadDashboard(page);

    await expect(page.locator("#table-compliance")).toBeInViewport();
  });

  test.describe("auto-refresh", () => {
    async function recordTimers(page) {
      await page.addInitScript(() => {
        window.__timers = [];
        const original = window.setTimeout;
        window.setTimeout = (fn, delay, ...rest) => {
          window.__timers.push(delay);
          return original(fn, delay, ...rest);
        };
      });
    }

    test("arms a reload every 15 minutes and says so, with a link that turns it off", async ({ page }) => {
      await recordTimers(page);
      await setupRoutes(page);
      await page.addInitScript(() => history.replaceState(null, "", "?refresh=15#table-uptime"));
      await loadDashboard(page);

      await expect(page.locator("#refreshNote")).toBeVisible();
      await expect(page.locator("#refreshNote")).toContainText("Reloads every 15 minutes");
      await expect(page.locator("#refreshNote a")).toHaveAttribute("href", "/operator/dashboard.html#table-uptime");
      expect(await page.evaluate(() => window.__timers)).toContain(15 * 60000);
    });

    test("keeps the chosen period in each section's auto-refresh link", async ({ page }) => {
      await setupRoutes(page);
      await page.addInitScript(() => history.replaceState(null, "", "?refresh=5"));
      await loadDashboard(page);

      await expect(page.locator("#table-uptime .refresh-link")).toHaveAttribute("href", "?refresh=5#table-uptime");
      await expect(page.locator("#refreshNote")).toContainText("Reloads every 5 minutes");
    });

    for (const value of ["0", "1441", "abc", "1.5", "-3", ""]) {
      test(`ignores refresh=${value || "(empty)"}`, async ({ page }) => {
        await recordTimers(page);
        await setupRoutes(page);
        await page.addInitScript((v) => history.replaceState(null, "", "?refresh=" + v), value);
        await loadDashboard(page);

        await expect(page.locator("#refreshNote")).toBeHidden();
        expect(await page.evaluate(() => window.__timers.filter((delay) => delay >= 60000))).toEqual([]);
      });
    }
  });

  test("shows each observation's value, trend and deep link", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const row = page.locator('.observation[data-observation-id="probe-pass-rate"]');
    await expect(row).toContainText("99.9%");
    await expect(row).toContainText("0.1%");
    await expect(row.locator("a.deep-link")).toHaveAttribute(
      "href",
      "https://eu-west-2.console.aws.amazon.com/athena/home?region=eu-west-2#/query-editor/saved-queries?workgroup=prod-env-analytics",
    );
  });

  test("colours a trend by whether the rise is good, and names its base", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const alarms = page.locator('.observation[data-observation-id="alarms-fired"]');
    await expect(alarms.locator("td").nth(5)).toHaveText("↓ 25.0%");
    await expect(alarms.locator("td").nth(5)).toHaveClass(/trend-good/);

    const passRate = page.locator('.observation[data-observation-id="probe-pass-rate"]');
    await expect(passRate.locator("td").nth(5)).toHaveClass(/trend-good/);

    const bot = page.locator('#visitorsPanel tr.visitors-kind[data-kind="bot"]');
    await expect(bot.locator("td").nth(5)).toHaveClass(/trend-flat/);

    await expect(page.locator('.objective[data-objective-id="uptime"] thead th').nth(5)).toHaveText("30 day trend");
  });

  test("states the source and how each window is built under the observation", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const row = page.locator('.observation[data-observation-id="alarms-fired"]');
    await expect(row.locator(".observation-source")).toHaveText("Source: v_alarm_state_changes_daily, total of the days");
  });

  test("names each link by what it opens", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    await expect(page.locator('.observation[data-observation-id="probe-pass-rate"] a.deep-link')).toHaveText(
      "Athena saved queries (v_availability_sli_daily)",
    );
    await expect(page.locator('.observation[data-observation-id="alarms-fired"] a.deep-link')).toHaveText("CloudWatch alarms");
    await expect(page.locator("#visitorsPanel")).toBeVisible();
  });

  test("shows the objective's measure and levers", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const guidance = page.locator('.objective[data-objective-id="uptime"] .objective-guidance');
    await expect(guidance).toContainText("Share of synthetic probe runs that pass.");
    await expect(guidance).toContainText("Fix the failing probe.");
  });

  test("writes the snapshot time in en-GB, and warns when it is over 36 hours old", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    await expect(page.locator("#snapshotMeta")).toHaveText("Generated 8 Sept 2026, 03:15 UTC for prod.");
    await expect(page.locator("#snapshotAge")).toBeVisible();
    await expect(page.locator("#snapshotAge")).toContainText("hours old");
  });

  test("does not warn about a snapshot generated an hour ago", async ({ page }) => {
    const recent = { ...FIXTURE_SNAPSHOT, generatedAt: new Date(Date.now() - 3600000).toISOString() };
    await setupRoutes(page, { snapshotBody: recent });
    await loadDashboard(page);

    await expect(page.locator("#snapshotAge")).toBeHidden();
  });

  test("marks ci figures as test data and prod figures as customer figures", async ({ page }) => {
    await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT, environment: "ci" } });
    await loadDashboard(page);

    await expect(page.locator("#snapshotSource")).toContainText("ci test data");
  });

  test("groups thousands and names the currency in en-GB", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    await expect(page.locator('.company-accounts-row[data-observation-id="company-turnover"]')).toContainText("£120,000.00");
  });

  test("renders the visitors panel as one row per kind with the activity table's windows", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const rows = page.locator("#visitorsPanel tr.visitors-kind");
    await expect(rows).toHaveCount(5);
    await expect(rows.locator("td:first-child")).toHaveText(["Operator", "Authenticated user", "Human", "Synthetic", "Bot"]);

    const human = page.locator('#visitorsPanel tr.visitors-kind[data-kind="human"]');
    await expect(human.locator("td").nth(1)).toHaveText("2");
    await expect(human.locator("td").nth(2)).toHaveText("30");
    await expect(human.locator("td").nth(3)).toHaveText("90");
    await expect(human.locator("td").nth(4)).toHaveText("210");
    await expect(human.locator("td").nth(5)).toHaveText("↑ 5.0%");
    await expect(human.locator("td").nth(6)).toHaveText("600");

    const bot = page.locator('#visitorsPanel tr.visitors-kind[data-kind="bot"]');
    await expect(bot.locator("td").nth(5)).toHaveText("↓ 10.0%");
  });

  test("explains why a visitor figure is missing only on the cells that have none, and which day a latest reading is for", async ({
    page,
  }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const headers = page.locator("#visitorsTable thead tr:not(.last-updated) th");
    await expect(headers).toHaveText(["Kind", "Today", "Previous day", "Last 7 days", "Last 30 days", "30 day trend", "Last 90 days"]);
    await expect(headers.nth(2)).not.toHaveAttribute("title", /.+/);

    const human = page.locator('#visitorsPanel tr.visitors-kind[data-kind="human"]');
    await expect(human.locator("td").nth(1)).not.toHaveAttribute("title", /.+/);

    const synthetic = page.locator('#visitorsPanel tr.visitors-kind[data-kind="synthetic"]');
    await expect(synthetic.locator("td").nth(1)).toHaveText("60");
    await expect(synthetic.locator("td").nth(1)).toHaveAttribute("title", /Latest reading, reported for 2026-10-28/);

    const operator = page.locator('#visitorsPanel tr.visitors-kind[data-kind="operator"]');
    await expect(operator.locator("td").nth(1)).toHaveText("not measured");
    await expect(operator.locator("td").nth(1)).toHaveAttribute("title", /streaming export/);
    await expect(operator.locator("td").nth(4)).not.toHaveAttribute("title", /.+/);
  });

  test("says none for a window with no events and not measured for a figure the source did not report", async ({ page }) => {
    const objectives = FIXTURE_SNAPSHOT.objectives.map((objective) =>
      objective.id === "retention"
        ? {
            ...objective,
            observations: [
              { id: "quiet", label: "Quiet ratio", unit: "ratio", last30: { value: null, noEvents: true }, last90: { value: null } },
            ],
          }
        : objective,
    );
    await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT, objectives } });
    await loadDashboard(page);

    const row = page.locator('tr.observation[data-observation-id="quiet"]');
    await expect(row.locator("td").nth(4)).toHaveText("none");
    await expect(row.locator("td").nth(6)).toHaveText("not measured");
  });

  test("lists the dearest CloudWatch charges under AWS costs, or says none are published", async ({ page }) => {
    await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT, costDrivers: FIXTURE_COST_DRIVERS } });
    await loadDashboard(page);

    const section = page.locator('.objective[data-objective-id="low-running-cost"]');
    await expect(section.locator(".cost-drivers h3")).toHaveText("Top 2 CloudWatch charges, last 30 days");
    const rows = section.locator("tr.cost-driver");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator("td").nth(0)).toHaveText("log-group:/aws/cloudtrail/prod-env-cloud-trail");
    await expect(rows.nth(0).locator("td").nth(0)).toHaveAttribute("title", /arn:aws:logs:eu-west-2:972912397388/);
    await expect(rows.nth(0).locator("td").nth(2)).toHaveText("US$67.86");

    await setupRoutes(page);
    await loadDashboard(page);
    await expect(page.locator('.objective[data-objective-id="low-running-cost"] .cost-drivers')).toContainText(
      "No CloudWatch charges published yet.",
    );
  });

  test("lists each account's deployments on Ops: age, status with the first failure, pointer, self-destruct and slot claim", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setupRoutes(page);
    await loadDashboard(page);
    await openTab(page, "ops");

    const panel = page.locator("#deploymentsPanel");
    await expect(panel).toBeVisible();
    await expect(panel.locator("h3")).toHaveText(["prod", "ci"]);
    await expect(panel.locator(".subtitle").nth(2)).toHaveText("Read 8 Sept 2026, 03:15 UTC. Last-known-good: ci-set1. 2 deployments.");
    const ci = panel.locator('table[data-environment="ci"]');
    await expect(ci.locator("th")).toHaveText(["Deployment", "Age", "Status", "Pointer", "Self-destruct", "Slot claim"]);
    await expect(ci.locator("tbody tr").nth(0).locator("td")).toHaveText([
      "ci-set2",
      "0 h",
      "UPDATE_ROLLBACK_COMPLETE. First failure: HttpApiIntegration in ci-set2-app-ApiStack, UPDATE_FAILED: Invalid Lambda function ARN",
      "",
      "8 Sept 2026, 08:45 UTC",
      "Run 46236570194 for refs/heads/claude/harbour-fixes",
    ]);
    await expect(ci.locator("tbody tr").nth(0)).toHaveClass(/deployment-row--failed/);
    await expect(ci.locator('tr[data-deployment="ci-set1"] td').nth(3)).toHaveText("Last-known-good");
    await expect(panel.locator('table[data-environment="prod"] tbody tr td').nth(1)).toHaveText("2 d");
    await panel.screenshot({ path: "target/screenshots/operator-dashboard-deployments.png" });
  });

  test("shows an account whose deployments could not be read with its error", async ({ page }) => {
    await setupRoutes(page, {
      snapshotBody: {
        ...FIXTURE_SNAPSHOT,
        deployments: { environments: [{ envName: "ci", readAt: "2026-09-08T03:15:00.000Z", error: "AccessDenied: sts:AssumeRole" }] },
      },
    });
    await loadDashboard(page);
    await openTab(page, "ops");

    await expect(page.locator("#deploymentsPanel .deployments-error")).toHaveText(
      "Not read at 8 Sept 2026, 03:15 UTC: AccessDenied: sts:AssumeRole",
    );
    await expect(page.locator("#deploymentsPanel table")).toHaveCount(0);
  });

  test("ends the page with the Operators, Family affiliates, Affiliates by group and AWS links sections", async ({ page }) => {
    const snapshotBody = { ...FIXTURE_SNAPSHOT, ...FIXTURE_AFFILIATE_SECTIONS };
    await setupRoutes(page, { snapshotBody });
    await loadDashboard(page);

    const panelIds = await page.locator("main section.objective[id$='Panel']").evaluateAll((nodes) => nodes.map((node) => node.id));
    expect(panelIds.slice(-4)).toEqual(["operatorsPanel", "familyAffiliatesPanel", "affiliateGroupsPanel", "awsLinksPanel"]);

    await expect(page.locator("#operatorsBody tr")).toHaveCount(2);
    await expect(page.locator("#operatorsBody tr").nth(0)).toHaveText(FIXTURE_AFFILIATE_SECTIONS.operators.emails[0]);

    const firstAffiliate = FIXTURE_AFFILIATE_SECTIONS.familyAffiliates.affiliates[0].email;
    const generated = page.locator(`#familyAffiliatesPassesGeneratedBody tr[data-affiliate-email="${firstAffiliate}"]`);
    await expect(generated.locator("td").nth(1)).toHaveText("3");
    await expect(page.locator("#familyAffiliatesLinkClicksBody tr")).toHaveCount(2);
    await expect(page.locator(`#familyAffiliatesPassesConvertedBody tr[data-affiliate-email="${firstAffiliate}"] td`).nth(1)).toHaveText(
      "1",
    );
    await expect(page.locator("#familyAffiliatesPassesGeneratedTable thead th")).toContainText(["Today", "Previous day", "Last 7 days"]);

    await expect(page.locator("#affiliateFamilyPayableBody td").nth(1)).toHaveText("£12.50");
    await expect(page.locator("#affiliateGroupsBody tr.affiliate-group-row")).toHaveText([
      "Customers with credit (1)",
      "Approved affiliates (0)",
      "Family (1)",
    ]);
    const familyRow = page.locator('#affiliateGroupsBody tr.affiliate-referrer-row[data-group-id="family"]');
    await expect(familyRow.locator("td").nth(0)).toHaveText("bbbbbbbb");
    await expect(familyRow.locator("td").nth(6)).toHaveText("£12.50");
  });

  test("shows n/a for the daily windows of a monthly figure", async ({ page }) => {
    const objectives = FIXTURE_SNAPSHOT.objectives.map((objective) =>
      objective.id === "retention"
        ? {
            ...objective,
            observations: [
              {
                id: "monthly",
                label: "Monthly figure",
                unit: "usd",
                description: "Cost for the month.",
                today: { value: null, notApplicable: true },
                previousDay: { value: null, notApplicable: true },
                last7: { value: 5 },
                last30: { value: 40 },
                last90: { value: 90 },
              },
            ],
          }
        : objective,
    );
    await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT, objectives } });
    await loadDashboard(page);

    const row = page.locator('tr.observation[data-observation-id="monthly"]');
    await expect(row.locator("td").nth(1)).toHaveText("n/a");
    await expect(row.locator("td").nth(2)).toHaveText("n/a");
    await expect(row.locator("td").nth(3)).toHaveText("US$5.00");
    await expect(row.locator("td").nth(0)).toHaveAttribute("title", "Cost for the month.");
  });

  test("hides the rows for test, synthetic, operator and unknown accounts until the reader asks for them", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);
    await openTab(page, "adoption");

    const section = page.locator('.objective[data-objective-id="retention"]');
    await expect(section.locator('tr.observation[data-observation-id="retention-new-accounts"]')).toBeVisible();
    const others = section.locator("tr.observation-not-customer");
    await expect(others).toHaveCount(2);
    await expect(others.first()).toBeHidden();
    const toggle = section.locator("button.observation-class-toggle");
    await expect(toggle).toHaveText("Show the 2 rows for test, synthetic, operator and unknown accounts");
    await toggle.click();
    await expect(others.first()).toBeVisible();
    await expect(section.locator('tr.observation[data-actor-class="unknown"]')).toContainText("New accounts, unknown accounts");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await section.screenshot({ path: "target/screenshots/operator-dashboard-retention-classes.png" });
    await toggle.click();
    await expect(others.first()).toBeHidden();
    await expect(page.locator('.objective[data-objective-id="uptime"] button.observation-class-toggle')).toHaveCount(0);
  });

  test("shows a placeholder for an objective with no observations yet", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const section = page.locator('.objective[data-objective-id="low-running-cost"]');
    await expect(section.locator(".objective-empty")).toHaveText("No observations yet.");
  });

  test("shows the company's turnover, profit and balance sheet lines above the eight objectives", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const panel = page.locator("#companyAccountsPanel");
    await expect(panel).toBeVisible();

    const turnoverRow = panel.locator('.company-accounts-row[data-observation-id="company-turnover"]');
    await expect(turnoverRow.locator("td").nth(1)).toHaveText("£120,000.00");

    const profitRow = panel.locator('.company-accounts-row[data-observation-id="company-profit"]');
    await expect(profitRow.locator("td").nth(1)).toHaveText("£25,000.00");

    const capitalAndReservesRow = panel.locator('.company-accounts-row[data-observation-id="company-capital-and-reserves"]');
    await expect(capitalAndReservesRow.locator("td").nth(1)).toHaveText("£37,000.00");
  });

  test("shows contribution, burn and runway with their tooltips on the company accounts panel", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const panel = page.locator("#companyContributionTable");
    const contribution = panel.locator('.company-accounts-row[data-observation-id="company-contribution-gbp"]');
    await expect(contribution.locator("td").nth(1)).toHaveText("-£42.50");
    await expect(contribution.locator("td").nth(0)).toHaveAttribute("title", /Revenue less the AWS bill/);
    await expect(panel.locator('.company-accounts-row[data-observation-id="company-net-monthly-burn-gbp"] td').nth(1)).toHaveText(
      "£1,250.00",
    );
    await expect(panel.locator('.company-accounts-row[data-observation-id="company-runway-months"] td').nth(1)).toHaveText("14.25 months");
  });

  test("lists paying subscribers by channel and bundle under Conversion to paid, or says none are published", async ({ page }) => {
    await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT, paidSubscribers: FIXTURE_PAID_SUBSCRIBERS } });
    await loadDashboard(page);

    const section = page.locator('.objective[data-objective-id="conversion-to-paid"]');
    await expect(section.locator(".paid-subscribers h3")).toHaveText("Paying subscribers by channel and bundle, 2026-10");
    await expect(section.locator(".paid-subscribers h3")).toHaveAttribute("title", /Customers with a paid subscription charge/);
    const rows = section.locator("tr.paid-subscribers-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator("td")).toHaveText(["google-ads", "resident-vat", "3", "£27.00", "£324.00"]);
    await expect(section.locator("tr.paid-subscribers-total td")).toHaveText(["All channels", "All bundles", "4", "£46.00", "£552.00"]);

    await setupRoutes(page);
    await loadDashboard(page);
    await expect(page.locator('.objective[data-objective-id="conversion-to-paid"] .paid-subscribers')).toContainText(
      "No paying subscribers published yet.",
    );
  });

  test("shows the income, costs, share, budget and what is left to spend", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);
    await openTab(page, "adoption");

    const panel = page.locator("#monthlyMarketingBudgetPanel");
    const figure = (id) => panel.locator(`tr[data-figure-id="${id}"] td`).nth(1);
    await expect(panel).toBeVisible();
    await expect(figure("net-income-last-month")).toHaveText("£600.00");
    await expect(figure("income-used")).toHaveText("£500.00");
    await expect(figure("running-costs-this-month")).toHaveText("£130.00");
    await expect(figure("costs-used")).toHaveText("£130.00");
    await expect(figure("exchange-rate")).toHaveText("0.75");
    await expect(figure("share")).toHaveText("100.0%");
    await expect(figure("active-paid-base")).toHaveText("12");
    await expect(figure("budget-before-cash-guard")).toHaveText("£370.00");
    await expect(figure("budget")).toHaveText("£370.00");
    await expect(figure("spent-this-month")).toHaveText("£70.00");
    await expect(figure("left-to-spend")).toHaveText("£300.00");
    await expect(figure("search-floor")).toHaveText("£31.00");
  });

  test("says over budget in words on the left to spend row when the spend passes the budget", async ({ page }) => {
    const overspent = {
      ...FIXTURE_SNAPSHOT,
      monthlyMarketingBudget: {
        ...FIXTURE_SNAPSHOT.monthlyMarketingBudget,
        budgetGbp: 0,
        spentThisMonthGbp: 16.63,
        leftToSpendGbp: -16.63,
      },
    };
    await setupRoutes(page, { snapshotBody: overspent });
    await loadDashboard(page);
    await openTab(page, "adoption");

    const cell = page.locator('#monthlyMarketingBudgetPanel tr[data-figure-id="left-to-spend"] td').nth(1);
    await expect(cell).toContainText("Over budget by £16.63");
    await expect(cell.locator("[data-state=over-budget]")).toHaveClass(/status-error/);
  });

  test("shows no over budget state while money is left to spend", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);
    await openTab(page, "adoption");

    await expect(page.locator("#monthlyMarketingBudgetPanel [data-state=over-budget]")).toHaveCount(0);
  });

  test("shows a figure that is not measured as not measured", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const panel = page.locator("#monthlyMarketingBudgetPanel");
    const cashGuard = await panel.locator('tr[data-figure-id="cash-above-reserve"] td').nth(1).innerText();
    expect(cashGuard.toLowerCase()).toContain("not measured");
  });

  test("hides the monthly marketing budget panel when the snapshot carries no budget figures", async ({ page }) => {
    const { monthlyMarketingBudget: _omitted, ...snapshotWithoutBudget } = FIXTURE_SNAPSHOT;
    await setupRoutes(page, { snapshotBody: snapshotWithoutBudget });
    await loadDashboard(page);

    await expect(page.locator("#monthlyMarketingBudgetPanel")).toBeHidden();
  });

  test("shows cash at bank against the reserve floor with the headroom", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const panel = page.locator("#reservePanel");
    await expect(panel).toBeVisible();
    await expect(panel.locator('tr[data-figure-id="reserve-cash-at-bank"] td').nth(0)).toHaveText("Cash at bank, book to 2026-09-07");
    await expect(panel.locator('tr[data-figure-id="reserve-cash-at-bank"] td').nth(1)).toHaveText("£3,500.50");
    await expect(panel.locator('tr[data-figure-id="reserve-floor"] td').nth(1)).toHaveText("£2,000.00");
    await expect(panel.locator('tr[data-figure-id="reserve-headroom"] td').nth(1)).toHaveText("£1,500.50");
    await expect(panel.locator("#reserveState")).toHaveAttribute("data-state", "above-floor");
  });

  test("shows no book date when the cash figure carries none", async ({ page }) => {
    const undated = {
      ...FIXTURE_SNAPSHOT,
      objectives: FIXTURE_SNAPSHOT.objectives.map((objective) =>
        objective.id === "company-accounts"
          ? {
              ...objective,
              observations: objective.observations.map((observation) =>
                observation.id === "company-cash-at-bank" ? { ...observation, today: { value: 3500.5 } } : observation,
              ),
            }
          : objective,
      ),
    };
    await setupRoutes(page, { snapshotBody: undated });
    await loadDashboard(page);

    const label = page.locator('#reservePanel tr[data-figure-id="reserve-cash-at-bank"] td').nth(0);
    await expect(label).toHaveText("Cash at bank");
  });

  test("marks the reserve block when cash at bank is below the floor", async ({ page }) => {
    const belowFloor = {
      ...FIXTURE_SNAPSHOT,
      objectives: FIXTURE_SNAPSHOT.objectives.map((objective) =>
        objective.id === "company-accounts"
          ? {
              ...objective,
              observations: objective.observations.map((observation) =>
                observation.id === "company-cash-at-bank" ? { ...observation, last30: { value: 1200, trend: null } } : observation,
              ),
            }
          : objective,
      ),
    };
    await setupRoutes(page, { snapshotBody: belowFloor });
    await loadDashboard(page);

    const panel = page.locator("#reservePanel");
    await expect(panel.locator("#reserveState")).toHaveAttribute("data-state", "below-floor");
    await expect(panel.locator("#reserveState")).toHaveText("Below the reserve floor.");
    await expect(panel.locator('tr[data-figure-id="reserve-headroom"] td').nth(1)).toHaveText("-£800.00");
  });

  test("says no book snapshot exists yet in the reserve block while the book pull job is off", async ({ page }) => {
    await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_NO_COMPANY_BOOK });
    await loadDashboard(page);

    const panel = page.locator("#reservePanel");
    await expect(panel).toBeVisible();
    await expect(panel.locator("#reserveState")).toHaveText("No book snapshot exists yet.");
    await expect(panel.locator("#reserveTable")).toBeHidden();
  });

  test("hides the company accounts panel while the book pull job is off", async ({ page }) => {
    await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_NO_COMPANY_BOOK });
    await loadDashboard(page);

    await expect(page.locator("#companyAccountsPanel")).toBeHidden();
  });

  test("puts a Last updated subtitle under the hourly and the daily columns of every windowed table", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const tables = page.locator("table.observations:has(tr.last-updated)");
    await expect(tables).toHaveCount(6);
    const uptime = page.locator('section[data-objective-id="uptime"] tr.last-updated');
    await expect(uptime.locator('[data-reading="hourly"]')).toHaveText("Last updated 03:15 UTC");
    await expect(uptime.locator('[data-reading="hourly"]')).toHaveAttribute("colspan", "2");
    await expect(uptime.locator('[data-reading="daily"]')).toHaveText("Last updated 8 Sept 2026");
    await expect(uptime.locator('[data-reading="daily"]')).toHaveAttribute("colspan", "4");
    await expect(page.locator("#visitorsTable tr.last-updated")).toHaveCount(1);
    await expect(page.locator("#activitiesStartedTable tr.last-updated")).toHaveCount(1);
    await expect(page.locator("#activitiesCompletedTable tr.last-updated")).toHaveCount(1);
    await expect(page.locator("#reserveTable tr.last-updated")).toHaveCount(0);
  });

  test("names the day a source reports for itself in the daily subtitle", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    await expect(page.locator("#visitorsTable tr.last-updated [data-reading='daily']")).toHaveText("Last updated 28 Oct 2026");
    await expect(page.locator("#visitorsTable tr.last-updated [data-reading='hourly']")).toHaveText("Last updated 03:15 UTC");
  });

  test("shows one row per activity, with the started and completed windows and trend", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    await openTab(page, "behaviour");
    const panel = page.locator("#activitiesPanel");
    await expect(panel).toBeVisible();

    const started = panel.locator('#activitiesStartedBody .activity-row[data-activity-id="submit-vat"]');
    await expect(started.locator("td").nth(0)).toHaveText("Submit VAT (HMRC)");
    await expect(started.locator("td").nth(1)).toHaveText("1"); // today
    await expect(started.locator("td").nth(2)).toHaveText("3"); // previous day
    await expect(started.locator("td").nth(3)).toHaveText("12"); // last 7 days
    await expect(started.locator("td").nth(4)).toHaveText("40"); // last 30
    await expect(started.locator("td").nth(5)).toHaveText("↑ 10.0%"); // trend
    await expect(started.locator("td").nth(6)).toHaveText("110"); // last 90

    const completed = panel.locator('#activitiesCompletedBody .activity-row[data-activity-id="submit-vat"]');
    await expect(completed.locator("td").nth(0)).toHaveText("Submit VAT (HMRC)");
    await expect(completed.locator("td").nth(1)).toHaveText("none");
    await expect(completed.locator("td").nth(2)).toHaveText("2");
    await expect(completed.locator("td").nth(3)).toHaveText("8");
    await expect(completed.locator("td").nth(4)).toHaveText("22");
    await expect(completed.locator("td").nth(5)).toHaveText("↓ 5.0%");
    await expect(completed.locator("td").nth(6)).toHaveText("60");

    const bundleRow = panel.locator('#activitiesStartedBody .activity-row[data-activity-id="bundle"]');
    await expect(bundleRow.locator("td").nth(0)).toHaveText("View and edit your bundles");
  });

  test("labels a non-zero window against an empty prior window as new", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    const bundleRow = page.locator('#activitiesStartedBody .activity-row[data-activity-id="bundle"]');
    await expect(bundleRow.locator("td").nth(5)).toHaveText("new");
  });

  test("says from which day the started and completed counts begin, derived from the snapshot", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    await expect(page.locator("#activitiesDataSince")).toHaveText("Started counts begin 2026-09-28. Completed counts begin 2026-09-03");
  });

  test("explains what the Started and Completed columns count in the header tooltips", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    await expect(page.locator("#activitiesStartedTable caption")).toHaveAttribute("title", /signed-in customer/);
    await expect(page.locator("#activitiesCompletedTable caption")).toHaveAttribute("title", /whether or not the customer clicked/);
  });

  test("lists pages with signed-in and other visitors and the time each spent, or says none are published", async ({ page }) => {
    await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT, pageVisitors: FIXTURE_PAGE_VISITORS } });
    await loadDashboard(page);
    await openTab(page, "behaviour");

    const panel = page.locator("#pageVisitorsPanel");
    await expect(panel.locator(".subtitle")).toContainText("Counts only visitors who accepted analytics");
    const rows = panel.locator("tr.page-visitors-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator("td")).toHaveText(["submit.diyaccounting.co.uk/index.html", "4", "2m 05s", "20", "50s", "6"]);
    await expect(rows.nth(1).locator("td")).toHaveText([
      "submit.diyaccounting.co.uk/pricing.html",
      "none",
      "not measured",
      "3",
      "15s",
      "none",
    ]);
    await expect(panel.locator("#pageVisitorsEmpty")).toBeHidden();

    await setupRoutes(page);
    await loadDashboard(page);
    await openTab(page, "behaviour");
    await expect(page.locator("#pageVisitorsEmpty")).toBeVisible();
    await expect(page.locator("#pageVisitorsTable")).toBeHidden();
  });

  test("draws the Integrations tab: a summary by organisation and status, a table of calls for each organisation and a raw record link", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setupRoutes(page, { snapshotBody: { ...fullShapeSnapshot(), generatedAt: "2026-11-04T11:00:00.000Z" } });
    await loadDashboard(page, { loggedIn: true });
    await openTab(page, "integrations");

    const summary = page.locator("#integrationsSummaryPanel tr.integrations-summary-row");
    await expect(summary).toHaveCount(8);
    await expect(summary.nth(0).locator("td")).toHaveText(["HMRC", "200", "customer", "212", "215", "1,272", "5,512", "↑ 12.0%", "14,840"]);
    await expect(summary.nth(3).locator("td").nth(1)).toHaveText("timeout");
    await expect(summary.nth(7).locator("td").nth(2)).toHaveText("other");
    await expect(summary.nth(7).locator("td").nth(3)).toHaveText("192");
    await expect(page.locator("#integrationsAccountNote")).toContainText("Sign in to submit-prod 972912397388");

    const hmrc = page.locator("#integrationsHmrcPanel tr.integrations-call-row");
    await expect(hmrc).toHaveCount(6);
    await expect(hmrc.nth(0).locator("td").nth(0)).toHaveText("4 Nov 2026, 10:15");
    await expect(hmrc.nth(0).locator("td").nth(1)).toHaveText("POST /organisations/vat/{vrn}/returns");
    await expect(hmrc.nth(0).locator("td").nth(2)).toHaveText("1.41 s");
    await expect(hmrc.nth(1).locator("td").nth(2)).toHaveText("412 ms");
    await expect(hmrc.nth(0).locator("td").nth(4)).toHaveText("Rules: pass");
    await expect(hmrc.nth(2).locator("td").nth(4)).toHaveText("n/a");
    await expect(hmrc.nth(4).locator("td").nth(4)).toHaveText("Rules: fail (2)");
    await expect(hmrc.nth(4).locator("td").nth(4)).toHaveAttribute("title", "Failed: Gov-Client-Device-ID, Gov-Vendor-Version");

    const link = hmrc.nth(0).locator("td a");
    await expect(link).toHaveText("View raw record");
    expect(await link.getAttribute("href")).toBe(
      "https://eu-west-2.console.aws.amazon.com/dynamodbv2/home?region=eu-west-2#edit-item?table=prod-env-integration-calls&itemMode=2" +
        "&pk=call%23hmrc%232026-11-04&sk=2026-11-04T10%3A15%3A30.123Z%23a1b2c3d4" +
        "&ref=%23item-explorer%3Ftable%3Dprod-env-integration-calls&route=ROUTE_ITEM_EXPLORER",
    );
    await expect(hmrc.nth(5).locator("td").nth(5)).toHaveText("expired");
    await expect(hmrc.nth(5).locator("td a")).toHaveCount(0);

    const checks = page.locator("#integrationsHeaderChecksPanel tr.integrations-check-row");
    await expect(checks).toHaveCount(2);
    await expect(checks.nth(0).locator("td")).toHaveText([
      "4 Nov 2026, 09:16",
      "pass",
      "GET /organisations/vat/{vrn}/obligations",
      "WEB_APP_VIA_SERVER",
      "VALID_HEADERS",
      "n/a",
      "n/a",
    ]);
    await expect(checks.nth(1)).toHaveAttribute("data-result", "fail");
    await expect(checks.nth(1).locator("td").nth(1)).toHaveText("fail");
    await expect(checks.nth(1).locator("td").nth(5)).toHaveText("Header is missing or its value does not match the expected format");
    await expect(checks.nth(1).locator("td").nth(6)).toHaveText("Gov-Client-Device-ID, Gov-Vendor-Version");
    await expect(page.locator("#integrationsHeaderChecksPanelEmpty")).toBeHidden();

    await expect(page.locator("#integrationsCompaniesHousePanel tr.integrations-call-row")).toHaveCount(1);
    await expect(page.locator("#integrationsStripePanel tr.integrations-call-row td").nth(3)).toHaveText("402");

    const scrollsSideways = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    expect(scrollsSideways).toBe(false);
    await page.screenshot({ path: "target/int2-screens/integrations-1280.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    const tablesScrollSideways = await page.evaluate(
      () =>
        Array.from(
          document.querySelectorAll(
            "#integrationsSummaryTable, #integrationsHmrcPanelTable, #integrationsHeaderChecksPanelTable, #integrationsCompaniesHousePanelTable, #integrationsStripePanelTable",
          ),
        ).filter((table) => table.scrollWidth > table.clientWidth + 1).length,
    );
    expect(tablesScrollSideways).toBe(0);
    await page.screenshot({ path: "target/int2-screens/integrations-390.png", fullPage: true });
  });

  test("shows the empty notes on the Integrations tab when the snapshot has no integrations section", async ({ page }) => {
    await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT });
    await loadDashboard(page, { loggedIn: true });
    await openTab(page, "integrations");

    await expect(page.locator("#integrationsSummaryEmpty")).toBeVisible();
    await expect(page.locator("#integrationsSummaryTable")).toBeHidden();
    await expect(page.locator("#integrationsHmrcPanelEmpty")).toBeVisible();
    await expect(page.locator("#integrationsHeaderChecksPanelEmpty")).toBeVisible();
    await expect(page.locator("#integrationsHeaderChecksPanelTable")).toBeHidden();
    await expect(page.locator("#integrationsAccountNote")).toBeHidden();
  });

  test("the activity graph's HMRC API calls mode starts with only All APIs on, and the two integration graphs draw on Main", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
    await loadDashboard(page);

    const activity = page.locator('.chart-card[data-chart-id="activity-started-and-completed"]');
    await activity.getByRole("button", { name: "HMRC API calls", exact: true }).click();
    await expect(activity.locator(".chart-legend-item[aria-pressed='true']")).toHaveText(["All APIs"]);
    await expect(activity.locator(".chart-legend-item[aria-pressed='false']")).toHaveCount(6);
    await activity.locator(".chart-legend-item", { hasText: "All APIs (test)" }).click();
    await expect(activity.locator(".chart-legend-item[aria-pressed='true']")).toHaveCount(2);
    await activity.getByRole("button", { name: "Started", exact: true }).click();
    await expect(activity.locator(".chart-legend-item[aria-pressed='false']")).toHaveCount(2);

    const requests = page.locator('.chart-card[data-chart-id="integration-requests"]');
    await expect(requests.locator("h3")).toContainText("API requests by organisation and status");
    await expect(requests.getByRole("button", { name: "HMRC", exact: true })).toBeVisible();
    await expect(requests.locator('.chart-mode[data-mode-id][aria-pressed="true"]')).toHaveText(["All"]);
    const duration = page.locator('.chart-card[data-chart-id="integration-duration"]');
    await expect(duration.locator("h3")).toContainText("Average API request duration");
    await expect(duration.locator(".chart-legend-item")).toHaveText([
      "HMRC, customer",
      "Stripe, customer",
      "Companies House, customer",
      "HMRC, other",
      "Stripe, other",
      "Companies House, other",
    ]);
    await expect(duration.locator(".chart-legend-item[aria-pressed='true']")).toHaveText([
      "HMRC, customer",
      "Stripe, customer",
      "Companies House, customer",
      "HMRC, other",
      "Companies House, other",
    ]);
    await expect(requests.locator(".chart-legend-item[aria-pressed='true']")).toHaveText([
      "All requests, customer",
      "HMRC 2xx, customer",
      "HMRC 4xx, customer",
      "HMRC failed, customer",
      "Stripe 2xx, customer",
      "Stripe 4xx, customer",
      "Companies House 2xx, customer",
      "HMRC 2xx, other",
      "Companies House 2xx, other",
    ]);
    await expect(requests.locator(".chart-legend-item[aria-pressed='false']")).toHaveText([
      "All requests, test",
      "HMRC 2xx, test",
      "All requests, other",
      "HMRC 4xx, other",
      "Stripe 2xx, other",
    ]);
    await requests.getByRole("button", { name: "HMRC", exact: true }).click();
    await expect(requests.locator(".chart-legend-item[aria-pressed='true']")).toHaveText([
      "All requests, customer",
      "200, customer",
      "400, customer",
      "200, other",
      "201, other",
    ]);
    await requests.locator('.chart-mode[data-mode-id="hmrc-groups"]').click();
    await expect(requests.locator(".chart-legend-item[aria-pressed='true']")).toHaveText([
      "All requests, customer",
      "VAT 2xx, customer",
      "Sign-in 2xx, customer",
      "VAT 4xx, customer",
      "Fraud prevention test 2xx, other",
    ]);
    await expect(requests.locator("polyline.chart-line")).not.toHaveCount(0);
    await requests.screenshot({ path: "target/int3-screens/integration-requests-hmrc-groups-1280.png" });
    await requests.locator('.chart-mode[data-mode-id="hmrc-apis"]').click();
    await expect(requests.locator(".chart-legend-item[aria-pressed='true']")).toHaveText([
      "All requests, customer",
      "VAT: POST /organisations/vat/{vrn}/returns 2xx, customer",
      "VAT: GET /organisations/vat/{vrn}/obligations 2xx, customer",
      "Sign-in: POST /oauth/token 2xx, customer",
      "Fraud prevention test: GET /test/fraud-prevention-headers/validate 2xx, other",
    ]);
    await requests.screenshot({ path: "target/int3-screens/integration-requests-hmrc-apis-1280.png" });
    await requests.locator('.chart-mode[data-mode-id="all-sources"]').click();
    await expect(requests.locator(".chart-legend-item")).toHaveText([
      "All requests",
      "Submit 2xx",
      "Spreadsheets 2xx",
      "GitHub pipelines 2xx",
      "Scheduled jobs 2xx",
    ]);
    await expect(requests.locator(".chart-legend-item[aria-pressed='false']")).toHaveCount(0);
    await expect(requests.locator("polyline.chart-line")).toHaveCount(5);
    await requests.screenshot({ path: "target/int3-screens/integration-requests-all-sources-1280.png" });
    await requests.getByRole("button", { name: "All", exact: true }).click();
    await expect(requests.locator('.chart-mode[data-mode-id][aria-pressed="true"]')).toHaveText(["All"]);
    await duration.locator("svg.chart-svg").hover({ position: { x: 300, y: 80 } });
    await expect(duration).toContainText(/\d(\.\d+)? (ms|s)/);
    await page.locator("#chartsPanel").screenshot({ path: "target/int3-screens/main-charts-1280.png" });
    await requests.screenshot({ path: "target/int3-screens/integration-requests-1280.png" });
    await duration.screenshot({ path: "target/int3-screens/integration-duration-1280.png" });
    await activity.screenshot({ path: "target/int3-screens/activity-1280.png" });
  });

  test("hides the activities panel when the snapshot carries no activity observations", async ({ page }) => {
    await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_NO_ACTIVITIES });
    await loadDashboard(page);

    await expect(page.locator("#activitiesPanel")).toBeHidden();
  });

  test("shows the filing fees against the caps, the subscribers nearest their cap, the holds and the open disputes", async ({ page }) => {
    const filingFees = {
      windowDays: 30,
      caps: { perSubscriberPence: 15000, perEnvironmentPence: 15000 },
      totalPence: 12270,
      unseasonedPence: 6135,
      environmentCapShare: 0.409,
      nearestCap: [
        { hashedSub: "a".repeat(64), pence: 6135, share: 0.409 },
        { hashedSub: "b".repeat(64), pence: 6135, share: 0.409 },
      ],
      heldAccounts: [{ hashedSub: "c".repeat(64), holdId: "dp_1", reason: "dispute", heldAt: "2026-11-20T10:00:00.000Z" }],
      openDisputes: [],
    };
    await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT, filingFees } });
    await loadDashboard(page);

    const panel = page.locator("#filingFeesPanel");
    await expect(panel).toBeVisible();
    await expect(panel.locator("h2")).toHaveText("Filing fees");
    await expect(panel.locator(".subtitle")).toHaveText("Fees paid in the last 30 days, against the caps");
    const [totals, nearest, held, disputes] = await panel.locator("table").all();
    await expect(totals.locator("tbody tr").nth(0).locator("td")).toHaveText(["All filing fees", "£122.70", "n/a", "n/a"]);
    await expect(totals.locator("tbody tr").nth(1).locator("td")).toHaveText([
      "Fees paid by unseasoned subscribers",
      "£61.35",
      "£150.00",
      "40.9%",
    ]);
    await expect(nearest.locator("caption")).toHaveText("Nearest the subscriber cap of £150.00");
    await expect(nearest.locator("tbody tr")).toHaveCount(2);
    await expect(nearest.locator("tbody tr").nth(0).locator("td").nth(0)).toHaveText("aaaaaaaa");
    await expect(nearest.locator("tbody tr").nth(0).locator("td").nth(0)).toHaveAttribute("title", "a".repeat(64));
    await expect(held.locator("tbody tr td").nth(1)).toHaveText("dispute");
    await expect(held.locator("tbody tr td").nth(2)).toContainText("UTC");
    await expect(disputes.locator("tbody tr td")).toHaveText("none");

    const panelIds = await page.locator("main section.objective[id$='Panel']").evaluateAll((nodes) => nodes.map((node) => node.id));
    expect(panelIds.indexOf("filingFeesPanel")).toBe(panelIds.indexOf("operatorsPanel") - 1);
  });

  test("has no filing fees panel when the snapshot carries no filing fees block", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    await expect(page.locator("#filingFeesPanel")).toHaveCount(0);
  });

  test("leaves a 403 to the shared status message and draws no second notice", async ({ page }) => {
    await page.addInitScript(() => {
      window.shownFailures = [];
      window.showFailure = (error) => window.shownFailures.push(error);
    });
    await setupRoutes(page, { snapshotStatus: 403, snapshotBody: FORBIDDEN_BODY });
    await loadDashboard(page);

    await expect(page.locator("#snapshotError")).toHaveCount(0);
    await expect(page.locator("#visitorsPanel")).toBeHidden();
    await expect(page.locator(".objective[data-objective-id]")).toHaveCount(0);
  });

  test("shows the no-snapshot message on a 404", async ({ page }) => {
    await setupRoutes(page, { snapshotStatus: 404, snapshotBody: { message: "snapshot-not-found" } });
    await loadDashboard(page);

    await expect(page.locator("#snapshotError")).toHaveText("No snapshot has been published yet.");
  });

  test("has no Experiments panel", async ({ page }) => {
    await setupRoutes(page);
    await loadDashboard(page);

    await expect(page.locator("#experimentsPanel")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Experiments" })).toHaveCount(0);
  });

  test.describe("daily charts", () => {
    test("draws one chart for each of the eight objectives and graphs, with a line for every series", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      await expect(page.locator("#chartsPanel")).toBeVisible();
      await expect(page.locator(".chart-card")).toHaveCount(8);
      await expect(page.locator(".chart-card h3")).toHaveText([
        "Conversion to paid",
        "Visitors",
        "Conversion to submission",
        "Activity started and completed",
        "API requests by organisation and status",
        "Average API request duration",
        "AWS costs",
        "Retention",
      ]);
      const visitors = page.locator('.chart-card[data-chart-id="visitors"]');
      await expect(visitors.locator("polyline.chart-line")).toHaveCount(4);
      const points = await visitors.locator("polyline.chart-line").first().getAttribute("points");
      expect(points.trim().split(" ")).toHaveLength(90);
    });

    test("puts Conversion to paid across the full width of the grid, ahead of the others", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const ids = await page.locator(".chart-card").evaluateAll((cards) => cards.map((card) => card.dataset.chartId));
      expect(ids).toEqual([
        "conversion-to-paid",
        "visitors",
        "conversion-to-submission",
        "activity-started-and-completed",
        "integration-requests",
        "integration-duration",
        "low-running-cost",
        "retention",
      ]);
      const grid = await page.locator("#chartsGrid").boundingBox();
      const first = await page.locator('.chart-card[data-chart-id="conversion-to-paid"]').boundingBox();
      const second = await page.locator('.chart-card[data-chart-id="visitors"]').boundingBox();
      expect(first.width).toBeGreaterThan(grid.width - 2);
      expect(second.width).toBeLessThan(grid.width * 0.6);
      expect(second.y).toBeGreaterThan(first.y);
    });

    test("puts a chart that is not in the list after the listed ones, and sorts HMRC failures before AWS costs", async ({ page }) => {
      const extra = chartWithSeries("hmrc-failures", "uptime", "HMRC submission failures", "count", ["Failures"]);
      const unlisted = chartWithSeries("zzz-extra", "security", "Extra", "count", ["Things"]);
      await setupRoutes(page, {
        snapshotBody: {
          ...FIXTURE_SNAPSHOT,
          dailyCharts: { ...FIXTURE_DAILY_CHARTS, charts: [unlisted, ...FIXTURE_DAILY_CHARTS.charts, extra] },
        },
      });
      await loadDashboard(page);

      const ids = await page.locator(".chart-card").evaluateAll((cards) => cards.map((card) => card.dataset.chartId));
      expect(ids).toEqual([
        "conversion-to-paid",
        "visitors",
        "conversion-to-submission",
        "activity-started-and-completed",
        "hmrc-failures",
        "integration-requests",
        "integration-duration",
        "low-running-cost",
        "retention",
        "zzz-extra",
      ]);
    });

    test("draws the cost and value chart after AWS costs, in pounds, with its five tabs and every bundle in Members by bundle", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setupRoutes(page, {
        snapshotBody: {
          ...FIXTURE_SNAPSHOT_WITH_CHARTS,
          dailyCharts: { ...FIXTURE_DAILY_CHARTS, charts: [...FIXTURE_DAILY_CHARTS.charts, costAndValueChart()] },
        },
      });
      await loadDashboard(page);

      const ids = await page.locator(".chart-card").evaluateAll((cards) => cards.map((card) => card.dataset.chartId));
      expect(ids.indexOf("cost-and-value")).toBe(ids.indexOf("low-running-cost") + 1);
      const card = page.locator('.chart-card[data-chart-id="cost-and-value"]');
      await expect(card.locator(".chart-mode[data-mode-id]")).toHaveText([
        "Cost by activity",
        "Cost per activity by service",
        "Members by bundle",
        "Value against cost",
        "Per active customer",
        "Downloads and donations",
        "Downloads by package",
        "Downloads by year end",
        "Donations per 100 downloads",
      ]);
      await expect(card.locator(".chart-legend-item")).toHaveText(["All activities", "Submit VAT return", "VAT obligations"]);
      await expect(card.locator(".chart-table-link")).toHaveAttribute("href", "#table-low-running-cost");
      await card.locator('.chart-mode[data-mode-id="members-by-bundle"]').click();
      await expect(card.locator(".chart-legend-item")).toHaveText([
        "Resident VAT",
        "Resident Ltd",
        "Resident SE",
        "Resident Pro",
        "Resident Tax Agent",
        "Resident VAT (Complimentary)",
        "Resident Ltd (Complimentary)",
        "Resident SE (Complimentary)",
        "Resident Tax Agent (Complimentary)",
      ]);
      await card.locator('.chart-mode[data-mode-id="value-against-cost"]').click();
      await expect(card.locator(".chart-legend-item")).toHaveText([
        "Resident VAT subscriptions",
        "Stripe donations",
        "AWS cost",
        "Contribution",
      ]);
      await card.locator("svg.chart-svg").hover({ position: { x: 300, y: 80 } });
      await expect(card.locator(".chart-readout")).toContainText("£");
      await card.scrollIntoViewIfNeeded();
      await card.screenshot({ path: "target/screenshots/operator-dashboard-cost-and-value.png" });
    });

    test("draws the downloads tabs of the cost and value chart as counts, the donation line beside each package", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setupRoutes(page, {
        snapshotBody: {
          ...FIXTURE_SNAPSHOT_WITH_CHARTS,
          dailyCharts: { ...FIXTURE_DAILY_CHARTS, charts: [...FIXTURE_DAILY_CHARTS.charts, costAndValueChart()] },
        },
      });
      await loadDashboard(page);

      const card = page.locator('.chart-card[data-chart-id="cost-and-value"]');
      await card.locator('.chart-mode[data-mode-id="downloads-by-package"]').click();
      await expect(card.locator(".chart-legend-item")).toHaveText(["Company", "Basic Sole Trader", "Donations"]);
      await card.locator("svg.chart-svg").hover({ position: { x: 300, y: 80 } });
      await expect(card.locator(".chart-readout")).not.toContainText("£");
      await card.locator('.chart-mode[data-mode-id="donations-per-100-downloads"]').click();
      await expect(card.locator(".chart-legend-item")).toHaveText(["Per 100 downloads", "Per 100 downloads, 7 days"]);
      await card.scrollIntoViewIfNeeded();
      await card.screenshot({ path: "target/screenshots/operator-dashboard-cost-and-value-downloads.png" });
    });

    test("lists the last 90 days of spreadsheet downloads by package and year end under Conversion to paid", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT_WITH_CHARTS, spreadsheetsDownloads: FIXTURE_SPREADSHEETS_DOWNLOADS } });
      await loadDashboard(page);

      const table = page.locator('.objective[data-objective-id="conversion-to-paid"] .spreadsheets-downloads-table');
      await expect(table.locator("th")).toHaveText(["Package", "Year end", "Downloads", "Days", "Donations on those days"]);
      await expect(table.locator("tbody tr").first().locator("td")).toHaveText(["Company", "2026-03-31", "40", "20", "3"]);
      await expect(table.locator("tbody tr")).toHaveCount(2);
    });

    test("says no spreadsheet downloads are published when the snapshot holds none", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      await expect(page.locator('.objective[data-objective-id="conversion-to-paid"] .spreadsheets-downloads-empty')).toHaveText(
        "No spreadsheet downloads published yet.",
      );
    });

    test("links each chart to an existing table section and to its own id", async ({ page }) => {
      const extra = chartWithSeries("hmrc-failures", "uptime", "HMRC submission failures", "count", ["Failures"]);
      await setupRoutes(page, {
        snapshotBody: {
          ...fullShapeSnapshot(),
          generatedAt: new Date().toISOString(),
          dailyCharts: { ...FIXTURE_DAILY_CHARTS, charts: [...FIXTURE_DAILY_CHARTS.charts, extra] },
        },
      });
      await loadDashboard(page);

      const expected = {
        "conversion-to-paid": "table-conversion-to-paid",
        "visitors": "visitorsPanel",
        "conversion-to-submission": "table-conversion-to-submission",
        "activity-started-and-completed": "activitiesPanel",
        "hmrc-failures": "table-uptime",
        "low-running-cost": "table-low-running-cost",
        "retention": "table-retention",
      };
      for (const [chartId, tableId] of Object.entries(expected)) {
        const card = page.locator(`.chart-card[data-chart-id="${chartId}"]`);
        await expect(card).toHaveAttribute("id", "chart-" + chartId);
        await expect(card.locator(".chart-table-link")).toHaveAttribute("href", "#" + tableId);
        await expect(card.locator(".anchor-link")).toHaveAttribute("href", "#chart-" + chartId);
        await expect(card.locator(".refresh-link")).toHaveAttribute("href", "?refresh=15#chart-" + chartId);
        await expect(page.locator("#" + tableId)).toHaveCount(1);
      }
    });

    test("starts the Visitors graph with System, Synthetic and Bot hidden and shows one from its legend button", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const visitors = page.locator('.chart-card[data-chart-id="visitors"]');
      for (const kind of ["system", "synthetic", "bot"]) {
        await expect(visitors.locator(`.chart-legend-item[data-series-id="${kind}"]`)).toBeVisible();
        await expect(visitors.locator(`.chart-legend-item[data-series-id="${kind}"]`)).toHaveAttribute("aria-pressed", "false");
      }
      for (const kind of ["operator", "authenticated", "human"]) {
        await expect(visitors.locator(`.chart-legend-item[data-series-id="${kind}"]`)).toHaveAttribute("aria-pressed", "true");
      }
      await expect(visitors.locator("polyline.chart-line")).toHaveCount(4);

      await visitors.locator('.chart-legend-item[data-series-id="bot"]').click();
      await expect(visitors.locator('.chart-legend-item[data-series-id="bot"]')).toHaveAttribute("aria-pressed", "true");
      await expect(visitors.locator("polyline.chart-line")).toHaveCount(5);
    });

    test("hides and shows a line from its legend button", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const retention = page.locator('.chart-card[data-chart-id="retention"]');
      await retention.locator('.chart-legend-item[data-series-id="active-customers-7d"]').click();
      await expect(retention.locator("polyline.chart-line")).toHaveCount(2);
      await expect(retention.locator('.chart-legend-item[data-series-id="active-customers-7d"]')).toHaveAttribute("aria-pressed", "false");
      await retention.locator('.chart-legend-item[data-series-id="active-customers-7d"]').click();
      await expect(retention.locator("polyline.chart-line")).toHaveCount(3);
    });

    test("switches the activities chart between started and completed", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const activities = page.locator('.chart-card[data-chart-id="activity-started-and-completed"]');
      await expect(activities.locator("polyline.chart-line")).toHaveCount(12);
      await activities.locator('.chart-mode[data-mode-id="completed"]').click();
      await expect(activities.locator("polyline.chart-line")).toHaveCount(1);
    });

    test("starts All activities and View and edit your bundles hidden in both modes and shows one from its legend button", async ({
      page,
    }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const activities = page.locator('.chart-card[data-chart-id="activity-started-and-completed"]');
      const pressed = async (id) => activities.locator(`.chart-legend-item[data-series-id="${id}"]`).getAttribute("aria-pressed");
      for (const mode of ["started", "completed"]) {
        await activities.locator(`.chart-mode[data-mode-id="${mode}"]`).click();
        await expect(activities.locator('.chart-legend-item[data-series-id="total"]')).toBeVisible();
        expect(await pressed("total")).toBe("false");
        expect(await pressed("bundle")).toBe("false");
        expect(await pressed("a0")).toBe("true");
      }
      await activities.locator('.chart-legend-item[data-series-id="bundle"]').click();
      expect(await pressed("bundle")).toBe("true");
      await expect(activities.locator("polyline.chart-line")).toHaveCount(2);
    });

    test("starts the two referral series and Submit sessions from other sources hidden on the funnel and shows one from its legend button", async ({
      page,
    }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const funnel = page.locator('.chart-card[data-chart-id="conversion-to-submission"]');
      for (const id of ["sessions-from-spreadsheets", "sessions-from-www", "sessions-from-elsewhere"]) {
        await expect(funnel.locator(`.chart-legend-item[data-series-id="${id}"]`)).toHaveAttribute("aria-pressed", "false");
      }
      for (const id of ["human-sessions", "active-customers"]) {
        await expect(funnel.locator(`.chart-legend-item[data-series-id="${id}"]`)).toHaveAttribute("aria-pressed", "true");
      }
      await expect(funnel.locator("polyline.chart-line")).toHaveCount(2);
      await funnel.locator('.chart-legend-item[data-series-id="sessions-from-www"]').click();
      await expect(funnel.locator("polyline.chart-line")).toHaveCount(3);
    });

    test("switches a chart with hourly data between 90 days by day and 14 days by hour", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const visitors = page.locator('.chart-card[data-chart-id="visitors"]');
      const daily = visitors.locator('.chart-range-option[data-range="daily"]');
      const hourly = visitors.locator('.chart-range-option[data-range="hourly"]');
      await expect(daily).toHaveText("90 days, by day");
      await expect(hourly).toHaveText("14 days, by hour");
      await expect(daily).toHaveAttribute("aria-pressed", "true");
      await expect(visitors.locator("polyline.chart-line")).toHaveCount(4);

      await hourly.click();
      await expect(hourly).toHaveAttribute("aria-pressed", "true");
      await expect(visitors.locator("polyline.chart-line")).toHaveCount(3);
      const points = await visitors.locator("polyline.chart-line").first().getAttribute("points");
      expect(points.trim().split(" ")).toHaveLength(336);
      await expect(visitors.locator(".chart-readout")).toContainText("8 Sept 03:00");
      await expect(visitors.locator(".chart-legend-item")).toHaveText(["Operator", "Authenticated user", "Human"]);
      await expect(visitors.locator("svg")).toHaveAttribute("aria-label", /hourly over the last 336 hours/);

      await visitors.locator('.chart-legend-control[data-action="hide-all"]').click();
      await expect(visitors.locator("polyline.chart-line")).toHaveCount(0);
      await visitors.locator('.chart-legend-control[data-action="show-all"]').click();
      await expect(visitors.locator("polyline.chart-line")).toHaveCount(3);

      await daily.click();
      await expect(visitors.locator("polyline.chart-line")).toHaveCount(7);
      await expect(visitors.locator(".chart-readout")).toContainText("8 Sept");
    });

    test("a chart that hides idle lines leaves out a campaign with no figure in the 14 days shown", async ({ page }) => {
      const days = FIXTURE_DAILY_CHARTS.days.length;
      const active = { id: "search-mtd-vat", label: "Search: MTD VAT", values: Array.from({ length: days }, () => 4) };
      const idleLately = {
        id: "campaign-1",
        label: "Campaign #1",
        values: Array.from({ length: days }, (_, index) => (index < days - 30 ? 2 : 0)),
      };
      const total = {
        id: "total",
        label: "All campaigns",
        isTotal: true,
        values: active.values.map((value, index) => value + idleLately.values[index]),
      };
      const adsClicks = {
        id: "ads-clicks",
        label: "Ads clicks by campaign",
        unit: "count",
        hidesIdleLines: true,
        series: [total, active, idleLately],
      };
      const charts = FIXTURE_DAILY_CHARTS.charts.map((chart) =>
        chart.id === "conversion-to-paid" ? { ...chart, modes: [...chart.modes, adsClicks] } : chart,
      );
      await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT_WITH_CHARTS, dailyCharts: { ...FIXTURE_DAILY_CHARTS, charts } } });
      await loadDashboard(page);

      const paid = page.locator('.chart-card[data-chart-id="conversion-to-paid"]');
      await paid.locator('.chart-mode[data-mode-id="ads-clicks"]').click();
      await paid.locator('.chart-range-option[data-range="daily"]').click();
      await expect(paid.locator('.chart-legend-item[data-series-id="campaign-1"]')).toBeVisible();
      await expect(paid.locator("polyline.chart-line")).toHaveCount(3);

      await paid.locator('.chart-range-option[data-range="hourly"]').click();
      await expect(paid.locator('.chart-legend-item[data-series-id="campaign-1"]')).toHaveCount(0);
      await expect(paid.locator('.chart-legend-item[data-series-id="search-mtd-vat"]')).toBeVisible();
      await expect(paid.locator('.chart-legend-item[data-series-id="total"]')).toBeVisible();
      await expect(paid.locator("polyline.chart-line")).toHaveCount(2);
    });

    test("a chart without hidesIdleLines keeps a line with no figure in the 14 days shown", async ({ page }) => {
      const days = FIXTURE_DAILY_CHARTS.days.length;
      const active = { id: "search-mtd-vat", label: "Search: MTD VAT", values: Array.from({ length: days }, () => 0.04) };
      const idleLately = {
        id: "campaign-1",
        label: "Campaign #1",
        values: Array.from({ length: days }, (_, index) => (index < days - 30 ? 0.02 : 0)),
      };
      const adsCtr = { id: "ads-ctr-idle", label: "Ads click-through rate by campaign", unit: "ratio", series: [active, idleLately] };
      const charts = FIXTURE_DAILY_CHARTS.charts.map((chart) =>
        chart.id === "conversion-to-paid" ? { ...chart, modes: [...chart.modes, adsCtr] } : chart,
      );
      await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT_WITH_CHARTS, dailyCharts: { ...FIXTURE_DAILY_CHARTS, charts } } });
      await loadDashboard(page);

      const paid = page.locator('.chart-card[data-chart-id="conversion-to-paid"]');
      await paid.locator('.chart-mode[data-mode-id="ads-ctr-idle"]').click();
      await paid.locator('.chart-range-option[data-range="hourly"]').click();
      await expect(paid.locator('.chart-legend-item[data-series-id="campaign-1"]')).toBeVisible();
    });

    test("a chart opens on its defaultMode and defaultRange, and a chart without them opens on its first mode and 90 days", async ({
      page,
    }) => {
      const days = FIXTURE_DAILY_CHARTS.days.length;
      const contribution = {
        id: "contribution",
        label: "Contribution",
        series: [{ id: "contribution", label: "Contribution", values: Array.from({ length: days }, (_, index) => index - 20) }],
      };
      const charts = FIXTURE_DAILY_CHARTS.charts.map((chart) =>
        chart.id === "conversion-to-paid"
          ? { ...chart, defaultMode: "contribution", defaultRange: "hourly", modes: [...chart.modes, contribution] }
          : chart,
      );
      await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT_WITH_CHARTS, dailyCharts: { ...FIXTURE_DAILY_CHARTS, charts } } });
      await loadDashboard(page);

      const paid = page.locator('.chart-card[data-chart-id="conversion-to-paid"]');
      await expect(paid.locator('.chart-mode[data-mode-id="contribution"]')).toHaveAttribute("aria-pressed", "true");
      await expect(paid.locator('.chart-mode[data-mode-id="revenue"]')).toHaveAttribute("aria-pressed", "false");
      const shortRange = paid.locator('.chart-range-option[data-range="hourly"]');
      await expect(shortRange).toHaveAttribute("aria-pressed", "true");
      await expect(shortRange).toHaveText("14 days, by day");
      await expect(paid.locator('.chart-range-option[data-range="daily"]')).toHaveAttribute("aria-pressed", "false");
      await expect(paid.locator("svg")).toHaveAttribute("aria-label", /daily over the last 14 days/);
      const points = await paid.locator("polyline.chart-line").first().getAttribute("points");
      expect(points.trim().split(" ")).toHaveLength(14);

      const costs = page.locator('.chart-card[data-chart-id="low-running-cost"]');
      await expect(costs.locator('.chart-range-option[data-range="daily"]')).toHaveAttribute("aria-pressed", "true");
      await expect(costs.locator("svg")).toHaveAttribute("aria-label", /daily over the last 90 days/);
      const activities = page.locator('.chart-card[data-chart-id="activity-started-and-completed"]');
      await expect(activities.locator(".chart-mode").first()).toHaveAttribute("aria-pressed", "true");
      await expect(activities.locator('.chart-range-option[data-range="daily"]')).toHaveAttribute("aria-pressed", "true");
    });

    test("shows the range switch on every graph and keeps its state when the tab changes", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const activities = page.locator('.chart-card[data-chart-id="activity-started-and-completed"]');
      await expect(activities.locator(".chart-range")).toBeVisible();
      await expect(activities.locator('.chart-range-option[data-range="hourly"]')).toHaveText("14 days, by hour");
      await activities.locator('.chart-range-option[data-range="hourly"]').click();
      await expect(activities.locator("polyline.chart-line")).toHaveCount(1);
      await activities.locator('.chart-mode[data-mode-id="completed"]').click();
      await expect(activities.locator(".chart-range")).toBeVisible();
      await expect(activities.locator('.chart-range-option[data-range="hourly"]')).toHaveAttribute("aria-pressed", "true");
      await expect(activities.locator('.chart-range-option[data-range="hourly"]')).toHaveText("14 days, by day");
      await expect(activities.locator("polyline.chart-line")).toHaveCount(1);
      const points = await activities.locator("polyline.chart-line").first().getAttribute("points");
      expect(points.trim().split(" ")).toHaveLength(14);
      await expect(activities.locator("svg")).toHaveAttribute("aria-label", /daily over the last 14 days/);
      await activities.locator('.chart-range-option[data-range="daily"]').click();
      const dailyPoints = await activities.locator("polyline.chart-line").first().getAttribute("points");
      expect(dailyPoints.trim().split(" ")).toHaveLength(90);

      for (const id of ["retention", "low-running-cost", "conversion-to-paid", "conversion-to-submission"]) {
        await expect(page.locator(`.chart-card[data-chart-id="${id}"] .chart-range`)).toBeVisible();
        await expect(page.locator(`.chart-card[data-chart-id="${id}"] .chart-range-option`)).toHaveCount(2);
      }
      await page.screenshot({ path: "target/screenshots/operator-dashboard-range-switch.png", fullPage: false });
    });

    test("draws the stored-data graph in seven tabs, opening on Transactional, each with an All line, to scale and with the range switch", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT_WITH_CHARTS, data: FIXTURE_DATA } });
      await loadDashboard(page);

      const stored = page.locator("#chart-data-totals");
      await expect(stored.locator("h3")).toHaveText("Stored data");
      await expect(stored.locator(".chart-table-link")).toHaveAttribute("href", "#dataTablesPanel");
      await expect(stored.locator(".anchor-link")).toHaveAttribute("href", "#chart-data-totals");
      await expect(stored.locator(".chart-mode[data-mode-id]")).toHaveText([
        "By platform",
        "By application",
        "Reads and writes",
        "Transactional",
        "Transactional reads and writes",
        "Observability",
        "CI/CD",
      ]);
      await expect(stored.locator('.chart-mode[data-mode-id][aria-pressed="true"]')).toHaveText(["Transactional"]);
      await expect(stored.locator('.chart-legend-item[data-series-id="bundles@customer"]')).toHaveAttribute("aria-pressed", "true");
      await expect(stored.locator('.chart-legend-item[data-series-id="bundles@synthetic"]')).toHaveAttribute("aria-pressed", "false");
      await stored.scrollIntoViewIfNeeded();
      await stored.screenshot({ path: "target/screenshots/operator-dashboard-stored-data-opening.png" });

      await stored.locator('.chart-mode[data-mode-id="platform"]').click();
      await expect(stored.locator(".chart-legend-item")).toHaveText(["All", "DynamoDB items", "S3 objects", "diya-gl objects"]);
      await expect(stored.locator(".chart-readout")).toHaveText(
        "7 Nov: All 80,152, DynamoDB items 22,800, S3 objects 57,330, diya-gl objects 22",
      );
      await expect(stored.locator("svg")).toHaveAttribute("aria-label", /daily over the last 90 days/);
      // A day with no history file breaks the DynamoDB line, so it and the All line draw two runs each.
      await expect(stored.locator("polyline.chart-line")).toHaveCount(6);
      await stored.scrollIntoViewIfNeeded();
      await stored.screenshot({ path: "target/screenshots/operator-dashboard-stored-data-platform.png" });

      const shortRange = stored.locator('.chart-range-option[data-range="hourly"]');
      await expect(shortRange).toHaveText("14 days, by day");
      await shortRange.click();
      await expect(stored.locator("svg")).toHaveAttribute("aria-label", /daily over the last 14 days/);

      await stored.locator('.chart-mode[data-mode-id="reads-and-writes"]').click();
      await expect(shortRange).toHaveText("14 days, by hour");
      await expect(stored.locator("svg")).toHaveAttribute("aria-label", /hourly over the last 336 hours/);
      const hourlyPoints = await stored.locator("polyline.chart-line").first().getAttribute("points");
      expect(hourlyPoints.trim().split(" ")).toHaveLength(336);
      await stored.screenshot({ path: "target/screenshots/operator-dashboard-stored-data-reads-and-writes.png" });
      await stored.locator('.chart-mode[data-mode-id="transactional-reads-and-writes"]').click();
      await expect(shortRange).toHaveText("14 days, by hour");
      await expect(stored.locator(".chart-legend-item")).toHaveText([
        "All",
        "Receipts read units",
        "Receipts write units",
        "Bundles read units",
        "Bundles write units",
      ]);
      await stored.screenshot({ path: "target/screenshots/operator-dashboard-stored-data-transactional-reads-and-writes.png" });
      await stored.locator('.chart-range-option[data-range="daily"]').click();

      await stored.locator('.chart-mode[data-mode-id="transactional"]').click();
      const synthetic = stored.locator('.chart-legend-item[data-series-id$="@synthetic"]');
      await expect(synthetic).toHaveCount(5);
      for (const button of await synthetic.all()) await expect(button).toHaveAttribute("aria-pressed", "false");
      await expect(stored.locator('.chart-legend-item[data-series-id="bundles@customer"]')).toHaveAttribute("aria-pressed", "true");
      for (const button of await stored.locator('.chart-legend-item:not([data-series-id$="@customer"])').all()) {
        await expect(button).toHaveAttribute("aria-pressed", "false");
      }
      await expect(stored.locator('.chart-legend-item[data-series-id="bundles@synthetic"]')).toHaveText("Bundles, test and synthetic");
      await stored.screenshot({ path: "target/screenshots/operator-dashboard-stored-data-transactional.png" });

      await stored.locator('.chart-mode[data-mode-id="observability"]').click();
      await expect(stored.locator(".chart-readout")).toContainText("All 35.17 GB");
      await expect(stored.locator("svg .chart-axis").first()).toHaveText("0 B");

      for (const mode of ["application", "observability", "cicd"]) {
        await stored.locator(`.chart-mode[data-mode-id="${mode}"]`).click();
        await expect(stored.locator(".chart-legend-item").first()).toHaveText("All");
        await stored.screenshot({ path: `target/screenshots/operator-dashboard-stored-data-${mode}.png` });
      }
    });

    test("opens the stored-data graph on its first tab when the tab it names to open on has no lines", async ({ page }) => {
      const chart = { ...FIXTURE_DATA.chart, modes: FIXTURE_DATA.chart.modes.filter((mode) => mode.id !== "transactional") };
      expect(chart.defaultMode).toBe("transactional");
      await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT_WITH_CHARTS, data: { ...FIXTURE_DATA, chart } } });
      await loadDashboard(page);

      const stored = page.locator("#chart-data-totals");
      await expect(stored.locator(".chart-mode[data-mode-id]")).toHaveText([
        "By platform",
        "By application",
        "Reads and writes",
        "Transactional reads and writes",
        "Observability",
        "CI/CD",
      ]);
      await expect(stored.locator('.chart-mode[data-mode-id][aria-pressed="true"]')).toHaveText(["By platform"]);
      await expect(stored.locator(".chart-legend-item")).toHaveText(["All", "DynamoDB items", "S3 objects", "diya-gl objects"]);
      await expect(stored.locator('.chart-legend-item[aria-pressed="false"]')).toHaveCount(0);
    });

    test("draws the Retention graph in five tabs of like-sized lines, other classes hidden, net change below zero and the cohort table", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const retention = page.locator("#chart-retention");
      await expect(retention.locator(".chart-mode[data-mode-id]")).toHaveText([
        "Accounts",
        "Returning",
        "Subscriptions",
        "Daily events",
        "Submitters by kind",
      ]);
      await expect(retention.locator(".chart-range-option")).toHaveText(["90 days, by day", "14 days, by day"]);
      for (const name of ["test", "synthetic", "other", "unknown"]) {
        await expect(retention.locator(`.chart-legend-item[data-series-id="accounts-total-${name}"]`)).toHaveAttribute(
          "aria-pressed",
          "false",
        );
      }
      await expect(retention.locator('.chart-legend-item[data-series-id="accounts-total"]')).toHaveAttribute("aria-pressed", "true");
      await expect(retention.locator(".chart-readout")).toContainText("Accounts in total 41");
      await retention.scrollIntoViewIfNeeded();
      await retention.screenshot({ path: "target/screenshots/operator-dashboard-retention-totals.png" });

      await retention.locator('.chart-mode[data-mode-id="returns"]').click();
      await expect(retention.locator(".chart-legend-item")).toHaveText([
        "Submitters, 90 days to this day",
        "Submitters due, 90 days to this day",
        "Returning submitters, 90 days to this day",
        "Submitters, 7 days to this day",
        "Returning submitters, 7 days to this day",
      ]);
      await expect(retention.locator("svg .chart-axis").nth(4)).toHaveText("20");
      await retention.screenshot({ path: "target/screenshots/operator-dashboard-retention-returns.png" });

      await retention.locator('.chart-mode[data-mode-id="holdings"]').click();
      await expect(retention.locator(".chart-legend-item")).toHaveText(["Active subscriptions", "Active passes"]);
      await expect(retention.locator(".chart-readout")).toContainText("Active subscriptions 8, Active passes 2");
      await retention.screenshot({ path: "target/screenshots/operator-dashboard-retention-holdings.png" });

      await retention.locator('.chart-mode[data-mode-id="events"]').click();
      await expect(retention.locator('.chart-legend-item[data-series-id="new-accounts-test"]')).toHaveText("New accounts, test accounts");
      await expect(retention.locator('.chart-legend-item[data-series-id="new-accounts-test"]')).toHaveAttribute("aria-pressed", "false");
      await expect(retention.locator("svg .chart-axis").first()).toHaveText("-1");
      await retention.screenshot({ path: "target/screenshots/operator-dashboard-retention-events.png" });

      await retention.locator('.chart-mode[data-mode-id="submitters"]').click();
      await expect(retention.locator(".chart-legend-item").first()).toHaveText("All submitters, 90 days to this day");
      await expect(retention.locator(".chart-readout")).toContainText("All submitters, 90 days to this day 13");
      await retention.screenshot({ path: "target/screenshots/operator-dashboard-retention-submitters.png" });

      const cohort = retention.locator(".chart-cohort-table");
      await expect(cohort.locator("thead th")).toHaveText(["Signup month", "Accounts", "Month 0", "Month 1", "Month 2"]);
      await expect(cohort.locator('tr[data-signup-month="2026-10"] td')).toHaveText(["11", "7 (64%)", "0 (0%)", ""]);
      await expect(cohort.locator('tr[data-signup-month="2026-09"] th')).toHaveText("Sept 2026");
      await cohort.screenshot({ path: "target/screenshots/operator-dashboard-retention-cohorts.png" });
    });

    test("starts the AWS costs chart with the All services line shown and the tax hidden", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT, dailyCharts: FIXTURE_REVIEWED_CHARTS } });
      await loadDashboard(page);

      const costs = page.locator("#chart-low-running-cost");
      await expect(costs.locator('.chart-legend-item[data-series-id="total"]')).toHaveText("All services");
      await expect(costs.locator('.chart-legend-item[data-series-id="total"]')).toHaveAttribute("aria-pressed", "true");
      await expect(costs.locator('.chart-legend-item[data-series-id="Tax"]')).toHaveAttribute("aria-pressed", "false");
    });

    test("draws the reviewed graphs: tax and untagged cost hidden, the rate's base, customer sign-ins, unknown calls and dotted sparse lines", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT, dailyCharts: FIXTURE_REVIEWED_CHARTS } });
      await loadDashboard(page);
      const pressed = (card) => card.locator('.chart-legend-item[aria-pressed="true"]');

      const costs = page.locator("#chart-low-running-cost");
      await expect(pressed(costs)).toHaveText([
        "All services",
        "Claude Sonnet 4.5 (Amazon Bedrock Edition)",
        "Amazon Simple Storage Service",
        "AWS Lambda",
      ]);
      await expect(costs.locator('.chart-legend-item[data-series-id="Tax"]')).toHaveAttribute("aria-pressed", "false");
      await costs.scrollIntoViewIfNeeded();
      await costs.screenshot({ path: "target/screenshots/operator-dashboard-reviewed-costs.png" });
      await costs.locator('.chart-mode[data-mode-id="service"]').click();
      await expect(pressed(costs)).toHaveText(["All services", "Amazon Bedrock", "Amazon Simple Storage Service", "AWS Lambda"]);
      await expect(costs.locator(".chart-legend-item", { hasText: "AWS Lambda" })).toHaveAttribute(
        "title",
        "Dollars billed for the AWS service AWS Lambda across all accounts.",
      );
      await costs.screenshot({ path: "target/screenshots/operator-dashboard-reviewed-costs-service.png" });
      await costs.locator('.chart-mode[data-mode-id="deployment"]').click();
      await expect(pressed(costs)).toHaveText(["prod", "ci-set1"]);
      await costs.screenshot({ path: "target/screenshots/operator-dashboard-reviewed-costs-deployment.png" });
      await costs.locator('.chart-mode[data-mode-id="charge"]').click();
      await expect(pressed(costs)).toHaveText(["$0.10 per alarm metric month", "$0.5985 per GB custom log data ingested"]);
      await costs.screenshot({ path: "target/screenshots/operator-dashboard-reviewed-costs-charge.png" });

      const failures = page.locator("#chart-hmrc-failures");
      await expect(failures.locator(".chart-mode[data-mode-id]")).toHaveText([
        "By failure class",
        "Failure rate",
        "Submissions and failures",
      ]);
      // One failure class has a failure on three days in 90: each is a dot on its line, and a day with none has no dot.
      await expect(failures.locator('circle.chart-point[fill="var(--chart-1)"]')).toHaveCount(3);
      await failures.scrollIntoViewIfNeeded();
      await failures.screenshot({ path: "target/screenshots/operator-dashboard-reviewed-failures.png" });
      await failures.locator('.chart-mode[data-mode-id="submissions"]').click();
      await expect(pressed(failures)).toHaveText(["Submissions", "Failures"]);
      await expect(failures.locator(".chart-legend-item", { hasText: "Submissions" })).toHaveAttribute("title", /base of the failure rate/);
      await failures.screenshot({ path: "target/screenshots/operator-dashboard-reviewed-failures-base.png" });

      const visitors = page.locator("#chart-visitors");
      await visitors.locator('.chart-mode[data-mode-id="sign-in-provider"]').click();
      await expect(pressed(visitors)).toHaveText(["All sign-ins, customer", "Google, customer", "Native, customer"]);
      await expect(visitors.locator('.chart-legend-item[data-series-id="Native@test"]')).toHaveAttribute("aria-pressed", "false");
      await visitors.scrollIntoViewIfNeeded();
      await visitors.screenshot({ path: "target/screenshots/operator-dashboard-reviewed-sign-ins.png" });

      const requests = page.locator("#chart-integration-requests");
      await expect(pressed(requests)).toHaveText([
        "All requests, customer",
        "All requests, unknown",
        "HMRC 2xx, unknown",
        "Stripe 2xx, unknown",
      ]);
      await expect(requests.locator(".chart-empty")).toBeHidden();
      await requests.scrollIntoViewIfNeeded();
      await requests.screenshot({ path: "target/screenshots/operator-dashboard-reviewed-requests.png" });
      await requests.locator('.chart-mode[data-mode-id="stripe"]').click();
      await expect(requests.locator(".chart-empty")).toBeVisible();
      await expect(requests.locator(".chart-empty")).toHaveText(
        "The lines shown have no data in the last 90 days. 2 hidden lines have data: press Show all, or a line in the legend.",
      );
      await requests.screenshot({ path: "target/screenshots/operator-dashboard-reviewed-requests-empty.png" });
      await requests.locator('[data-action="show-all"]').click();
      await expect(requests.locator(".chart-empty")).toBeHidden();
    });

    test("reads a ratio mode as a percentage", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const paid = page.locator('.chart-card[data-chart-id="conversion-to-paid"]');
      await paid.locator('.chart-mode[data-mode-id="ads-ctr"]').click();
      await expect(paid.locator('.chart-legend-item[data-series-id="search-mtd-vat"]')).toHaveAttribute(
        "title",
        /clicks over its impressions/,
      );
      await expect(paid.locator(".chart-readout")).toContainText("%");
      await expect(paid.locator(".chart-readout")).not.toContainText("£");
    });

    test("shows all, hides all, isolates one line on a double-click and restores on a second", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const card = page.locator('.chart-card[data-chart-id="retention"]');
      const lines = card.locator("polyline.chart-line");
      await expect(lines).toHaveCount(3);

      await card.locator('[data-action="hide-all"]').click();
      await expect(lines).toHaveCount(0);
      await expect(card.locator(".chart-empty")).toHaveText(
        /^Every line is hidden\. \d+ hidden lines have data: press Show all, or a line in the legend\.$/,
      );
      await card.locator('[data-action="show-all"]').click();
      await expect(lines).toHaveCount(7);

      await card.locator('.chart-legend-item[data-series-id="active-customers-7d"]').click();
      await expect(lines).toHaveCount(6);
      await card.locator('.chart-legend-item[data-series-id="active-customers-7d"]').click();
      await expect(lines).toHaveCount(7);

      await card.locator('.chart-legend-item[data-series-id="active-customers-90d"]').dblclick();
      await expect(lines).toHaveCount(1);
      await expect(card.locator('.chart-legend-item[aria-pressed="true"]')).toHaveCount(1);
      await card.locator('.chart-legend-item[data-series-id="active-customers-90d"]').dblclick();
      await expect(lines).toHaveCount(7);
    });

    test("shows the retention reconciliation line and counts Passes issued without a pound sign", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const retention = page.locator('.chart-card[data-chart-id="retention"]');
      await expect(retention.locator(".chart-reconciliation")).toContainText("12 distinct submitters");
      await retention.locator('.chart-mode[data-mode-id="events"]').click();
      await expect(retention.locator(".chart-legend-item", { hasText: "Passes issued" })).toBeVisible();

      const paid = page.locator('.chart-card[data-chart-id="conversion-to-paid"]');
      await expect(paid.locator(".chart-readout")).toContainText("£");
      await paid.locator('.chart-mode[data-mode-id="passes"]').click();
      await expect(paid.locator(".chart-readout")).toContainText("Passes issued");
      await expect(paid.locator(".chart-readout")).not.toContainText("£");
    });

    test("describes each line in its legend tooltip", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const card = page.locator('.chart-card[data-chart-id="retention"]');
      await card.locator('.chart-mode[data-mode-id="holdings"]').click();
      await expect(card.locator(".chart-legend-item", { hasText: "Active subscriptions" })).toHaveAttribute(
        "title",
        "Customer subscriptions active at the end of the day.",
      );
    });

    test("reads one day under the chart as the pointer moves over it", async ({ page }) => {
      await setupRoutes(page, { snapshotBody: FIXTURE_SNAPSHOT_WITH_CHARTS });
      await loadDashboard(page);

      const card = page.locator('.chart-card[data-chart-id="low-running-cost"]');
      await expect(card.locator(".chart-readout")).toContainText("8 Sept");
      await card.scrollIntoViewIfNeeded();
      const box = await card.locator(".chart-overlay").boundingBox();
      await page.mouse.move(box.x + 1, box.y + box.height / 2);
      await expect(card.locator(".chart-readout")).toContainText("11 Jun");
      await expect(card.locator(".chart-readout")).toContainText("$");
    });

    test("leaves out the charts panel when the snapshot carries no daily charts", async ({ page }) => {
      await setupRoutes(page);
      await loadDashboard(page);

      await expect(page.locator("#chartsPanel")).toBeHidden();
    });

    for (const [width, height] of [
      [390, 844],
      [1280, 900],
    ]) {
      for (const colorScheme of ["light", "dark"]) {
        test(`fits the page at ${width}px wide in ${colorScheme} mode and takes its line colours from the theme`, async ({ page }) => {
          await page.setViewportSize({ width, height });
          await page.emulateMedia({ colorScheme });
          await setupRoutes(page, {
            snapshotBody: { ...fullShapeSnapshot(), generatedAt: new Date().toISOString(), dailyCharts: FIXTURE_DAILY_CHARTS },
          });
          await loadDashboard(page);

          await expect(page.locator(".chart-card")).toHaveCount(9);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(overflow).toBeLessThanOrEqual(0);
          const cardRight = await page.evaluate(() =>
            Math.max(...[...document.querySelectorAll(".chart-card svg")].map((svg) => svg.getBoundingClientRect().right)),
          );
          expect(cardRight).toBeLessThanOrEqual(width);
          const firstColour = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--chart-1").trim());
          expect(firstColour).toBe(colorScheme === "dark" ? "#56b4e9" : "#0072b2");
          await page.evaluate(() => {
            for (const id of ["consent-banner", "consent-dialog"]) document.getElementById(id)?.remove();
          });
          await page.locator("#chartsPanel").screenshot({ path: `target/rook-screenshots/dash/charts-${width}-${colorScheme}.png` });
          await page.screenshot({ path: `target/rook-screenshots/dash/dashboard-${width}-${colorScheme}.png`, fullPage: true });
        });
      }
    }
  });

  test.describe("reserved heights", () => {
    for (const width of [390, 700, 900, 1280]) {
      test(`reserve at least the rendered height of each panel at ${width}px wide`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await setupRoutes(page, { snapshotBody: fullShapeSnapshot() });
        await loadDashboard(page);
        await expect(page.locator(".objective[data-objective-id]")).toHaveCount(8);

        const heights = await page.evaluate(() => {
          const panels = {
            visitorsPanel: document.getElementById("visitorsPanel"),
          };
          const result = {};
          for (const [name, element] of Object.entries(panels)) {
            result[name] = { reserved: parseFloat(getComputedStyle(element).minHeight), rendered: 0 };
          }
          for (const [name, element] of Object.entries(panels)) {
            element.style.minHeight = "0";
            result[name].rendered = element.getBoundingClientRect().height;
          }
          return result;
        });

        for (const [name, { reserved, rendered }] of Object.entries(heights)) {
          expect(reserved, `${name} reserves ${reserved}px for ${rendered}px of content`).toBeGreaterThanOrEqual(rendered);
        }
      });
    }
  });

  test.describe("wide-window layout", () => {
    async function eachObservationsTableFitsItsCard(page) {
      const tableCount = await page.locator("table.observations").count();
      for (let i = 0; i < tableCount; i++) {
        const table = page.locator("table.observations").nth(i);
        if (!(await table.isVisible())) continue;
        const card = table.locator("xpath=ancestor::*[contains(@class, 'objective')][1]");
        const tableBox = await table.boundingBox();
        const cardBox = await card.boundingBox();
        const cardScrolls = await card.evaluate((el) => el.scrollWidth > el.clientWidth);
        expect(tableBox.x + tableBox.width <= cardBox.x + cardBox.width + 1 || cardScrolls).toBe(true);
      }
    }

    test("keeps every activities table header on one line at 1920px wide", async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT, ...FIXTURE_AFFILIATE_SECTIONS } });
      await loadDashboard(page);
      await openTab(page, "behaviour");

      const headerCells = page.locator(".activities-table thead tr:not(.last-updated) th");
      const count = await headerCells.count();
      for (let i = 0; i < count; i++) {
        const cell = headerCells.nth(i);
        await expect(cell).toHaveCSS("white-space", "nowrap");
        const fontSize = await cell.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        const box = await cell.boundingBox();
        // A single nowrap line plus its 0.4em top/bottom padding; two lines would be roughly
        // double this, so the threshold sits well below a two-line height.
        expect(box.height).toBeLessThanOrEqual(fontSize * 2.5);
      }

      for (const tabId of DASHBOARD_TABS) {
        await openTab(page, tabId);
        await eachObservationsTableFitsItsCard(page);
      }
      await openTab(page, "main");
      await page.screenshot({ path: "target/dashboard-1920.png", fullPage: true });
    });

    for (const width of [1280, 1920]) {
      test(`gives each of the eight objective columns its own space with no scroll inside a card at ${width}px wide`, async ({ page }) => {
        await page.setViewportSize({ width, height: 1080 });
        await setupRoutes(page);
        await loadDashboard(page);

        let tableCount = 0;
        for (const tabId of DASHBOARD_TABS) {
          await openTab(page, tabId);
          const tables = page.locator("[data-objective-slot] table.observations:visible");
          const visibleCount = await tables.count();
          tableCount += visibleCount;
          for (let t = 0; t < visibleCount; t++) {
            const headers = tables.nth(t).locator("thead tr:not(.last-updated) th");
            await expect(headers).toHaveCount(8);
            const boxes = [];
            for (let i = 0; i < 8; i++) {
              const header = headers.nth(i);
              const box = await header.boundingBox();
              expect(box.width).toBeGreaterThan(40);
              const textOverflows = await header.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
              expect(textOverflows).toBe(false);
              boxes.push(box);
            }
            for (let i = 1; i < 8; i++) expect(boxes[i].x).toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width - 1);
          }
        }
        expect(tableCount).toBeGreaterThan(0);
        await openTab(page, "main");

        const scrollingCards = await page
          .locator(".objective")
          .evaluateAll((cards) => cards.filter((el) => el.scrollWidth > el.clientWidth + 1).length);
        expect(scrollingCards).toBe(0);
        const bodyWidth = await page.evaluate(() => document.body.getBoundingClientRect().width);
        expect(bodyWidth).toBeGreaterThan(width * 0.9);
        await page.screenshot({ path: `target/dashboard-columns-${width}.png`, fullPage: true });
      });
    }

    test("keeps every table inside its card, scrolling instead of overflowing, at 390px wide", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await setupRoutes(page, { snapshotBody: { ...FIXTURE_SNAPSHOT, ...FIXTURE_AFFILIATE_SECTIONS } });
      await loadDashboard(page);

      for (const tabId of DASHBOARD_TABS) {
        await openTab(page, tabId);
        await eachObservationsTableFitsItsCard(page);
        const tabScrollsSideways = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        );
        expect(tabScrollsSideways, tabId).toBe(false);
      }
      await openTab(page, "main");
      const scrollsSideways = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      expect(scrollsSideways).toBe(false);
      await expect(page.locator("#activitiesStartedBody .activity-row td").nth(1)).toHaveAttribute("data-label", "Today");
      await page.screenshot({ path: "target/dashboard-390.png", fullPage: true });
    });
  });

  test.describe("sign-in navigation", () => {
    test("shows a signed-out header with a login link", async ({ page }) => {
      await setupRoutes(page, { snapshotStatus: 403, snapshotBody: FORBIDDEN_BODY });
      await loadDashboard(page);

      await expect(page.locator(".login-status")).toHaveText("Not signed in");
      await expect(page.locator(".login-link")).toHaveText("Sign in");
      await expect(page.locator(".login-link")).toHaveAttribute("href", "/auth/login.html?next=%2Foperator%2Fdashboard.html");
    });

    test("carries a return-to the dashboard when a signed-out visitor logs in", async ({ page }) => {
      await setupRoutes(page, { snapshotStatus: 403, snapshotBody: FORBIDDEN_BODY });
      await loadDashboard(page);

      await Promise.all([page.waitForURL("**/auth/login.html*"), page.click(".login-link")]);

      const postLoginRedirect = await page.evaluate(() => sessionStorage.getItem("postLoginRedirect"));
      expect(postLoginRedirect).toBe("/operator/dashboard.html");
    });

    test("shows the signed-in header and the snapshot for an operator holding the bundle", async ({ page }) => {
      await setupRoutes(page);
      await loadDashboard(page, { loggedIn: true });

      await expect(page.locator(".login-status")).toHaveText("Operator");
      await expect(page.locator(".login-status")).toHaveAttribute("aria-label", "Signed in as Operator");
      await expect(page.locator(".login-link")).toHaveText("Sign out");
      await expect(page.locator(".objective[data-objective-id]")).toHaveCount(8);
    });
  });
});
