// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companiesHouseSimulatorBanner.browser.test.js
//
// Every Companies House page's status line says what the running environment reads. Where
// submit.env points Companies House at an address that is not a Companies House host, the page runs
// against the simulator and says so; the register pages keep their production line against the live
// register, and the filing pages say sandbox or production from the filing address.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const LANE_SCRIPT = fs.readFileSync(path.join(process.cwd(), "web/public/lib/companies-house-lane.js"), "utf-8");
const REGISTER_PAGES = ["companySearch.html", "watchList.html"];
const SIMULATOR = "http://127.0.0.1:9000";
const LIVE = "https://api.company-information.service.gov.uk";
const SANDBOX = "https://api-sandbox.company-information.service.gov.uk";

function bannerOf(pageName) {
  const html = fs.readFileSync(path.join(process.cwd(), "web/public/companies-house", pageName), "utf-8");
  const match = html.match(/<p class="hint" data-feature-status="[a-z]+"[^>]*>[\s\S]*?<\/p>/);
  if (!match) throw new Error(`${pageName}: no status line`);
  return match[0].replace(/ hidden>/, ">");
}

async function openBanner(page, pageName, env) {
  await page.setContent(`<!doctype html><html lang="en-GB"><body><main>${bannerOf(pageName)}</main></body></html>`);
  await page.evaluate((value) => {
    window.envReady = Promise.resolve(value);
  }, env);
  await page.addScriptTag({ content: LANE_SCRIPT });
  await page.evaluate(() => document.dispatchEvent(new Event("DOMContentLoaded")));
  await page.evaluate(() => window.companiesHouseLaneBannerReady);
  return page.locator("p.hint[data-feature-status]");
}

test.describe("Companies House status line on the simulator", () => {
  for (const pageName of REGISTER_PAGES) {
    test(`${pageName} says it reads the simulator on the simulator lane`, async ({ page }) => {
      const banner = await openBanner(page, pageName, {
        COMPANIES_HOUSE_BASE_URI: SIMULATOR,
        COMPANIES_HOUSE_FILING_BASE_URI: SIMULATOR,
      });
      await expect(banner).toHaveAttribute("data-feature-status", "simulator");
      await expect(banner).toContainText("Status: simulator.");
      await expect(banner).toContainText("This reads a Companies House simulator.");
      await expect(banner).not.toContainText("production");
    });

    test(`${pageName} keeps its production line against the live register`, async ({ page }) => {
      const banner = await openBanner(page, pageName, { COMPANIES_HOUSE_BASE_URI: LIVE, COMPANIES_HOUSE_FILING_BASE_URI: SANDBOX });
      await expect(banner).toHaveAttribute("data-feature-status", "production");
      await expect(banner).toContainText("This reads the live Companies House register.");
    });

    test(`${pageName} keeps its production line where submit.env names only the filing address`, async ({ page }) => {
      const banner = await openBanner(page, pageName, { COMPANIES_HOUSE_FILING_BASE_URI: LIVE });
      await expect(banner).toHaveAttribute("data-feature-status", "production");
      await expect(banner).toContainText("This reads the live Companies House register.");
    });
  }

  test("a filing page says nothing reaches Companies House on the simulator lane", async ({ page }) => {
    const banner = await openBanner(page, "changeRegisteredOffice.html", {
      COMPANIES_HOUSE_BASE_URI: SIMULATOR,
      COMPANIES_HOUSE_FILING_BASE_URI: SIMULATOR,
    });
    await expect(banner).toHaveAttribute("data-feature-status", "simulator");
    await expect(banner).toContainText("Status: simulator.");
    await expect(banner).toContainText("Nothing you file here reaches Companies House.");
  });

  test("a filing page says simulator against a host that only ends in the Companies House name", async ({ page }) => {
    const banner = await openBanner(page, "changeRegisteredOffice.html", {
      COMPANIES_HOUSE_BASE_URI: "https://api.evilcompany-information.service.gov.uk",
      COMPANIES_HOUSE_FILING_BASE_URI: "https://evilcompany-information.service.gov.uk",
    });
    await expect(banner).toHaveAttribute("data-feature-status", "simulator");
    await expect(banner).toContainText("Status: simulator.");
  });

  test("a filing page says sandbox against the Companies House test service", async ({ page }) => {
    const banner = await openBanner(page, "changeRegisteredOffice.html", {
      COMPANIES_HOUSE_BASE_URI: LIVE,
      COMPANIES_HOUSE_FILING_BASE_URI: SANDBOX,
    });
    await expect(banner).toHaveAttribute("data-feature-status", "sandbox");
    await expect(banner).toContainText("Companies House's test service");
  });

  test("an XML gateway page says simulator on the simulator lane", async ({ page }) => {
    const banner = await openBanner(page, "fileConfirmationStatement.html", {
      COMPANIES_HOUSE_BASE_URI: SIMULATOR,
      COMPANIES_HOUSE_FILING_BASE_URI: SIMULATOR,
      COMPANIES_HOUSE_GATEWAY_TEST: "true",
    });
    await expect(banner).toHaveAttribute("data-feature-status", "simulator");
    await expect(banner).toContainText("Nothing you file here reaches Companies House.");
  });

  test("the register pages load the lane script and mark their line as the register's", () => {
    for (const pageName of REGISTER_PAGES) {
      for (const dir of ["web/public/companies-house", "web/public/cy/companies-house"]) {
        const html = fs.readFileSync(path.join(process.cwd(), dir, pageName), "utf-8");
        expect(html, `${dir}/${pageName}`).toContain("lib/companies-house-lane.js");
        expect(html, `${dir}/${pageName}`).toContain('data-companies-house-service="register"');
      }
    }
  });
});
