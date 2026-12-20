// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/operatorDashboardPage.js
// Serves the operator dashboard to a browser test with its snapshot, console images and widgets
// stubbed, loads it, and opens its tabs.

import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import { servePageScripts } from "./hmrcFieldTableAssets.js";
import { readSubmitCss } from "./submitCss.js";
import { FIXTURE_SNAPSHOT, PIXEL_PNG } from "./operatorDashboardFixtures.js";
import { PEOPLE } from "@app/http-simulator/fixtures/register.js";

export function readDashboardAssets() {
  return {
    dashboardHtml: fs.readFileSync(path.join(process.cwd(), "web/public/operator/dashboard.html"), "utf-8"),
    pageChromeJs: fs.readFileSync(path.join(process.cwd(), "web/public/widgets/page-chrome.js"), "utf-8"),
    authStatusJs: fs.readFileSync(path.join(process.cwd(), "web/public/widgets/auth-status.js"), "utf-8"),
    submitCss: readSubmitCss(),
  };
}

export async function routeDashboard(
  page,
  { assets, snapshotRequests = [], consoleImageRequests = [], snapshotStatus = 200, snapshotBody = FIXTURE_SNAPSHOT } = {},
) {
  await page.route("**/dashboard.html*", async (route) => {
    await route.fulfill({ status: 200, contentType: "text/html", body: assets.dashboardHtml });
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
    await route.fulfill({ status: 200, contentType: "application/javascript", body: assets.pageChromeJs });
  });
  await page.route("**/submit.css*", async (route) => {
    await route.fulfill({ status: 200, contentType: "text/css", body: assets.submitCss });
  });
  await page.route("**/widgets/auth-status.js*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/javascript", body: assets.authStatusJs });
  });
}

export async function loadDashboard(page, { loggedIn = false } = {}) {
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

export const DASHBOARD_TABS = ["main", "adoption", "behaviour", "integrations", "ops", "affiliates", "aws-prod", "aws-ci"];

export async function openTab(page, tabId) {
  await page.locator(`.dashboard-tab[data-tab-id="${tabId}"]`).click();
}
