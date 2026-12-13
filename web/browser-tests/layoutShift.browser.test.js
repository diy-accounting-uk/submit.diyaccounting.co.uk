// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/layoutShift.browser.test.js
//
// Cumulative layout shift guard. Serves the real static site from disk with
// every data response delayed, so content that fills in after first paint
// (activity buttons, bundle cards) shows the shift a phone on a slow link sees.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveRealSite } from "./serveRealSite.js";
import { FIXTURE_CONSOLE_INDEX, FIXTURE_DAILY_CHARTS, PIXEL_PNG, fullShapeSnapshot } from "./operatorDashboardFixtures.js";
import { PEOPLE } from "@app/http-simulator/fixtures/register.js";
const USER_EMAIL = PEOPLE.samPatel.email;

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const DATA_RESPONSE_DELAY_MS = 400;
const CLS_LIMIT = 0.1;

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

async function serveRealSiteWithSlowData(
  page,
  {
    heldBundles = [{ bundleId: "resident-vat", allocated: true, tokensGranted: 100, tokensRemaining: 90 }],
    apiAnswers = {},
    storage = {},
    cpuSlowdown = 1,
  } = {},
) {
  if (cpuSlowdown > 1) {
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: cpuSlowdown });
  }
  await page.addInitScript(
    ({ extraStorage, email }) => {
      try {
        for (const [key, value] of Object.entries(extraStorage)) localStorage.setItem(key, value);
        localStorage.setItem("cognitoIdToken", "mock-id-token");
        localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email }));
      } catch {}
      window.__cumulativeLayoutShift = 0;
      window.__shiftEntries = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__cumulativeLayoutShift += entry.value;
          window.__shiftEntries.push({
            at: Math.round(entry.startTime),
            value: Number(entry.value.toFixed(4)),
            moved: entry.sources.map((source) => ({
              node: source.node
                ? `${source.node.nodeName.toLowerCase()}${source.node.id ? "#" + source.node.id : ""}.${source.node.className}`
                : "removed",
              from: [source.previousRect.x, source.previousRect.y, source.previousRect.width, source.previousRect.height].map(Math.round),
              to: [source.currentRect.x, source.currentRect.y, source.currentRect.width, source.currentRect.height].map(Math.round),
            })),
          });
        }
      }).observe({ type: "layout-shift", buffered: true });
    },
    { extraStorage: storage, email: USER_EMAIL },
  );

  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await delay(DATA_RESPONSE_DELAY_MS);
      if (url.pathname === "/api/v1/operator/console-image") {
        await route.fulfill({ status: 200, contentType: "image/png", body: PIXEL_PNG });
        return;
      }
      if (apiAnswers[url.pathname]) {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(apiAnswers[url.pathname]) });
        return;
      }
      if (url.pathname === "/api/v1/bundle") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ bundles: heldBundles }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      return;
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    if (pathname.endsWith(".toml")) await delay(DATA_RESPONSE_DELAY_MS);
    const filePath = path.join(PUBLIC_ROOT, pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      await route.fulfill({ status: 200, contentType: CONTENT_TYPES[ext] || "application/octet-stream", body: fs.readFileSync(filePath) });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
}

test.describe("Layout shift while data loads on a phone", () => {
  for (const [width, height] of [
    [375, 800],
    [375, 1000],
  ]) {
    for (const pagePath of ["index.html", "bundles.html"]) {
      test(`${pagePath} stays under the CLS limit at ${width}x${height} with bundles held`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await serveRealSiteWithSlowData(page);
        await page.goto(`http://localhost:3000/${pagePath}`, { waitUntil: "load" });
        await delay(2000);

        const cls = await page.evaluate(() => window.__cumulativeLayoutShift);
        const shifts = await page.evaluate(() => window.__shiftEntries);
        expect(cls, `layout shifts (at ms, value, moved node from to as x y width height): ${JSON.stringify(shifts)}`).toBeLessThan(
          CLS_LIMIT,
        );
      });
    }
  }

  for (const [heldBundles, label] of [
    [[{ bundleId: "resident-vat", allocated: true, tokensGranted: 100, tokensRemaining: 90 }], "with bundles held"],
    [[], "with no bundles held"],
  ]) {
    for (const [width, height] of [
      [375, 1000],
      [1280, 900],
    ]) {
      test(`bundles.html stays under the CLS limit at ${width}x${height} ${label} on a slow processor`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await serveRealSiteWithSlowData(page, { heldBundles, cpuSlowdown: 6 });
        await page.goto("http://localhost:3000/bundles.html", { waitUntil: "load" });
        await expect(page.locator(".bundles-block.bundles-settled")).toBeAttached();
        await delay(1000);

        const cls = await page.evaluate(() => window.__cumulativeLayoutShift);
        const shifts = await page.evaluate(() => window.__shiftEntries);
        expect(cls, `layout shifts (at ms, value, moved node from to as x y width height): ${JSON.stringify(shifts)}`).toBeLessThan(
          CLS_LIMIT,
        );
      });
    }
  }

  for (const [width, height] of [
    [375, 1000],
    [1280, 900],
  ]) {
    test(`index.html keeps its header still when the page script runs at ${width}x${height} on a slow processor`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await serveRealSiteWithSlowData(page, { cpuSlowdown: 6 });
      await page.goto("http://localhost:3000/index.html", { waitUntil: "load" });
      await expect(page.locator("#homeIntro")).toContainText("Companies House");
      await delay(1000);

      const cls = await page.evaluate(() => window.__cumulativeLayoutShift);
      const shifts = await page.evaluate(() => window.__shiftEntries);
      expect(cls, `layout shifts (at ms, value, moved node from to as x y width height): ${JSON.stringify(shifts)}`).toBeLessThan(0.01);
    });
  }

  for (const { pagePath, storage, label } of [
    { pagePath: "index.html", storage: {}, label: "" },
    { pagePath: "cy/index.html", storage: {}, label: " in Welsh" },
    { pagePath: "index.html", storage: { siteLanguage: "cy" }, label: " with the Welsh choice" },
  ])
    for (const width of [320, 375, 390, 600, 601, 700, 760, 761, 1280]) {
      test(`${pagePath} reserves the height the built navigation takes at ${width}px wide${label}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await serveRealSiteWithSlowData(page, { storage });
        await page.goto(`http://localhost:3000/${pagePath}`, { waitUntil: "load" });
        await expect(page.locator("#homeIntro")).toContainText(/Companies House|Thŷ’r Cwmnïau/);
        await expect(page.locator(".main-nav a:visible").first()).toBeVisible();

        const sizes = await page.evaluate(() => {
          const header = document.querySelector("header");
          const nav = document.querySelector(".main-nav");
          const fallback = document.createElement("p");
          fallback.className = "chrome-fallback";
          header.prepend(fallback);
          const reserved = parseFloat(getComputedStyle(header).paddingTop);
          const bandHeight = fallback.getBoundingClientRect().height;
          fallback.remove();
          const navBox = nav.getBoundingClientRect();
          return { reserved, bandHeight, navHeight: navBox.height + parseFloat(getComputedStyle(nav).marginTop) };
        });
        expect(Math.abs(sizes.reserved - sizes.navHeight), JSON.stringify(sizes)).toBeLessThan(1.5);
      });
    }

  for (const [width, height] of [
    [375, 800],
    [1280, 900],
  ]) {
    for (const pagePath of ["pass.html?pass=river-cloud-stone-lamp", "bundles.html?pass=river-cloud-stone-lamp"]) {
      test(`${pagePath.split("?")[0]} with a pass in the link stays under the CLS limit at ${width}x${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await serveRealSiteWithSlowData(page, {
          apiAnswers: { "/api/v1/pass": { valid: true, bundleId: "resident-pro" } },
        });
        await page.goto(`http://localhost:3000/${pagePath}`, { waitUntil: "load" });
        await expect(page.locator("#passHeading")).toHaveText("You have a pass for Resident Pro");
        await delay(1000);

        const cls = await page.evaluate(() => window.__cumulativeLayoutShift);
        const shifts = await page.evaluate(() => window.__shiftEntries);
        expect(cls, `layout shifts (at ms, value, moved node from to as x y width height): ${JSON.stringify(shifts)}`).toBeLessThan(
          CLS_LIMIT,
        );
      });
    }
  }

  test("bundles.html starts the card with Your current bundles, with no empty band above it", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await serveRealSiteWithSlowData(page, {
      heldBundles: [
        { bundleId: "operator", allocated: true, configDriven: true },
        { bundleId: "resident-pro", allocated: true, tokensGranted: 100, tokensRemaining: 80 },
      ],
    });
    await page.goto("http://localhost:3000/bundles.html", { waitUntil: "load" });
    await expect(page.locator("#currentBundles .service-item").first()).toBeVisible();

    const band = await page.evaluate(() => {
      const card = document.querySelector(".form-container").getBoundingClientRect();
      const heading = document.querySelector("#currentBundlesSection h2").getBoundingClientRect();
      return heading.top - card.top;
    });
    expect(band).toBeLessThan(40);
    await page.screenshot({ path: "target/screenshots/bundles-current-bundles-375.png" });
  });

  test("bundles.html leaves no gap above Redeem a pass when no bundles are held", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await serveRealSiteWithSlowData(page, { heldBundles: [] });
    await page.goto("http://localhost:3000/bundles.html", { waitUntil: "load" });
    await expect(page.locator("#catalogBundles .service-item").first()).toBeVisible();
    await delay(500);

    const gap = await page.evaluate(() => {
      const list = document.getElementById("catalogBundles").getBoundingClientRect();
      const pass = [...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Have a pass?").getBoundingClientRect();
      return pass.top - list.bottom;
    });
    expect(gap).toBeLessThan(80);

    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({ path: `target/screenshots/bundles-no-bundles-${width}.png`, fullPage: true });
    }
  });

  test("bundles.html leaves no gap above Have a pass once a held bundle has loaded", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await serveRealSiteWithSlowData(page);
    await page.goto("http://localhost:3000/bundles.html", { waitUntil: "load" });
    await expect(page.locator("#currentBundles .service-item").first()).toBeVisible();
    await expect(page.locator(".bundles-block.bundles-settled")).toBeAttached();

    const gap = await page.evaluate(() => {
      const list = document.getElementById("catalogBundles").getBoundingClientRect();
      const pass = [...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Have a pass?").getBoundingClientRect();
      return pass.top - list.bottom;
    });
    expect(gap).toBeLessThan(80);
  });

  const CAPTURED_IMAGE_SLUGS = [
    "cognito-sign-ins",
    "cognito-sign-ins-rest",
    "hmrc-authentications",
    "bundle-operations",
    "bundle-grants",
    "purchases",
    "deploy-lead-time",
    "analytics-all",
    "analytics-all-middle",
    "analytics-all-rest",
    "lambda-errors",
    "lambda-throttles",
    "bundle-allocations",
    "lambda-duration-slowest",
    "lambda-duration-rest",
    "lambda-duration-tail",
    "rum-vitals",
    "rum-vitals-score",
    "rum-errors",
  ];

  function operatorAnswers() {
    const items = { ...FIXTURE_CONSOLE_INDEX.items };
    for (const slug of CAPTURED_IMAGE_SLUGS) {
      items[`prod-${slug}`] = {
        id: `prod-${slug}`,
        target: "prod",
        env: "prod",
        group: "operations",
        title: slug,
        kind: "image",
        capturedAt: FIXTURE_CONSOLE_INDEX.generatedAt,
        imageKey: `snapshots/prod/console/prod/prod-${slug}.png`,
      };
    }
    return {
      "/api/v1/operator/snapshot": {
        ...fullShapeSnapshot(),
        generatedAt: new Date().toISOString(),
        dailyCharts: FIXTURE_DAILY_CHARTS,
        console: { ...FIXTURE_CONSOLE_INDEX, items },
      },
      "/api/v1/pass/held": { passes: [] },
    };
  }

  for (const [width, height] of [
    [1440, 900],
    [375, 800],
    [375, 1000],
  ]) {
    for (const tab of ["main", "data", "aws-prod"]) {
      test(`operator/dashboard.html stays under the CLS limit on the ${tab} tab at ${width}x${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await serveRealSiteWithSlowData(page, { apiAnswers: operatorAnswers(), storage: { operatorDashboardTab: tab } });
        await page.goto("http://localhost:3000/operator/dashboard.html", { waitUntil: "load" });
        await expect(page.locator("#dashboardTabs:not(.dashboard-tabs-pending)")).toBeVisible();
        if (tab === "aws-prod") await expect(page.locator("img.console-capture-image").first()).toHaveAttribute("src", /^data:image\/png/);
        if (tab === "data") await expect(page.locator("#dataTablesBody .data-table-row").first()).toBeVisible();
        await delay(1500);

        const cls = await page.evaluate(() => window.__cumulativeLayoutShift);
        const shifts = await page.evaluate(() => window.__shiftEntries);
        expect(cls, `layout shifts (at ms, value, moved node from to as x y width height): ${JSON.stringify(shifts)}`).toBeLessThan(
          CLS_LIMIT,
        );
        await page.screenshot({ path: `target/screenshots/operator-dashboard-${tab}-${width}x${height}.png`, fullPage: true });
      });
    }
  }

  test("operator/dashboard.html Data tab shows no figure for an absent day and never 0", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await serveRealSiteWithSlowData(page, { apiAnswers: operatorAnswers(), storage: { operatorDashboardTab: "data" } });
    await page.goto("http://localhost:3000/operator/dashboard.html", { waitUntil: "load" });
    const bundles = page.locator('#dataTablesBody tr[data-table="bundles"] td');
    await expect(bundles).toHaveText(["bundles", "1,296", "410", "1,290", "1,250", "900", "no figure", "On, ttl"]);
    await expect(page.locator('#dataTablesBody tr[data-table="security-state"] td').nth(2)).toHaveText("n/a");
    await expect(page.locator('#dataSplitBody tr[data-table="bundles"] td')).toHaveText(["bundles", "410", "724", "96", "6", "60", "0"]);
    await expect(page.locator('#dataSplitBody tr[data-table="integration-calls"] td')).toHaveText([
      "integration-calls",
      "6,100",
      "11,900",
      "300",
      "20",
      "0",
      "100",
    ]);
    await expect(page.locator('#dataSplitBody tr[data-table="security-state"]')).toHaveCount(0);
    await expect(page.locator("#dataBucketsBody .data-bucket-row")).toHaveCount(3);
    await expect(page.locator("#dataAnalyticsBody .data-bucket-row")).toHaveCount(2);
    await expect(page.locator('#dataBucketsSplitBody tr[data-name="diya-gl books"] td')).toHaveText([
      "diya-gl books",
      "2",
      "7",
      "1",
      "0",
      "1",
    ]);
    await expect(page.locator('#dataBucketsSplitBody tr[data-name="diya-gl"] td')).toHaveText(["diya-gl", "4", "14", "2", "0", "2"]);
    for (const table of ["dataBucketsTable", "dataBucketsSplitTable", "dataAnalyticsTable"]) {
      await expect(page.locator(`#${table} tbody tr:first-child td:nth-child(2)`)).toHaveCSS("text-align", "right");
    }
    const tablesGap = await page.evaluate(() => {
      const first = document.getElementById("dataBucketsTable").getBoundingClientRect();
      const second = document.getElementById("dataBucketsSplitTable").getBoundingClientRect();
      return second.top - first.bottom;
    });
    expect(tablesGap).toBeGreaterThanOrEqual(8);
    await page.locator("#dataTablesPanel").screenshot({ path: "target/screenshots/operator-dashboard-data-tables.png" });
    await page.locator("#dataSplitPanel").screenshot({ path: "target/screenshots/operator-dashboard-data-split.png" });
    await page.locator("#dataBucketsPanel").screenshot({ path: "target/screenshots/operator-dashboard-data-buckets.png" });
    await page.locator("#dataAnalyticsPanel").screenshot({ path: "target/screenshots/operator-dashboard-data-analytics.png" });
    await expect(page.locator("#chart-data-totals")).toBeHidden();
    await page.locator('.dashboard-tab[data-tab-id="main"]').click();
    await expect(page.locator('#chart-data-totals .chart-mode[data-mode-id][aria-pressed="true"]')).toHaveText("Transactional");
    await page.locator('#chart-data-totals .chart-mode[data-mode-id="platform"]').click();
    await expect(page.locator("#chart-data-totals .chart-legend-item")).toHaveText([
      "All",
      "DynamoDB items",
      "S3 objects",
      "diya-gl objects",
    ]);
  });

  test("operator/dashboard.html draws no block over the line above it at 375 wide", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await serveRealSiteWithSlowData(page, { apiAnswers: operatorAnswers(), storage: { operatorDashboardTab: "aws-prod" } });
    await page.goto("http://localhost:3000/operator/dashboard.html", { waitUntil: "load" });
    await expect(page.locator("#dashboardTabs:not(.dashboard-tabs-pending)")).toBeVisible();
    await expect(page.locator("#awsLinksPanel")).toBeVisible();

    const overlaps = await page.evaluate(() => {
      const blocks = [...document.querySelectorAll("#mainContent > *")].filter((el) => el.getBoundingClientRect().height > 0);
      const found = [];
      for (let i = 1; i < blocks.length; i++) {
        const above = blocks[i - 1].getBoundingClientRect();
        const below = blocks[i].getBoundingClientRect();
        if (below.top < above.bottom - 1) found.push({ above: blocks[i - 1].id, below: blocks[i].id, by: above.bottom - below.top });
      }
      return found;
    });
    expect(overlaps).toEqual([]);

    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll("#mainContent > *")]
        .filter((el) => el.getBoundingClientRect().height > 0 && el.scrollHeight - el.clientHeight > 1)
        .map((el) => ({ id: el.id, shown: el.clientHeight, content: el.scrollHeight })),
    );
    expect(clipped, "blocks whose content is taller than the block").toEqual([]);
  });
});

test.describe("Home page activities card after the list renders", () => {
  for (const [width, height] of [
    [1920, 1080],
    [390, 844],
  ]) {
    test(`signed-out card ends within 64px of its last button at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await serveRealSiteWithSlowData(page);
      await page.addInitScript(() => {
        try {
          localStorage.removeItem("cognitoIdToken");
          localStorage.removeItem("userInfo");
        } catch {}
      });
      await page.goto("http://localhost:3000/index.html", { waitUntil: "domcontentloaded" });
      const container = page.locator("#dynamicActivities");
      const reservedBeforeFill = await container.evaluate((element) => ({
        hasClass: element.classList.contains("reserve-viewport-height"),
        height: element.getBoundingClientRect().height,
      }));
      expect(reservedBeforeFill.hasClass).toBe(true);
      expect(reservedBeforeFill.height).toBeGreaterThan(height / 2);

      await expect(container.locator("button.btn").first()).toBeVisible();
      await expect(container).not.toHaveClass(/reserve-viewport-height/);

      const gap = await container.evaluate((element) => {
        const buttons = [...element.querySelectorAll("button")];
        const lastBottom = Math.max(...buttons.map((button) => button.getBoundingClientRect().bottom));
        return element.closest(".form-container").getBoundingClientRect().bottom - lastBottom;
      });
      expect(gap).toBeLessThan(64);

      if (process.env.HOME_SCREENSHOT_DIR) {
        await page.screenshot({ path: path.join(process.env.HOME_SCREENSHOT_DIR, `home-signed-out-${width}.png`), fullPage: true });
      }
    });
  }
});

test.describe("Home page with the page script off", () => {
  test.use({ javaScriptEnabled: false });

  for (const pagePath of ["index.html", "cy/index.html"]) {
    test(`${pagePath} reserves no height for a list that the script would fill, at 390x844`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await serveRealSite(page);
      await page.goto(`http://localhost:3000/${pagePath}`, { waitUntil: "load" });
      const container = page.locator("#dynamicActivities");
      await expect(container).toHaveClass(/reserve-viewport-height/);
      expect(await container.evaluate((element) => getComputedStyle(element).minHeight)).toBe("0px");
    });
  }
});
