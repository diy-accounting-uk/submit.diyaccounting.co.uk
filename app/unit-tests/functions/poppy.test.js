// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/poppy.test.js
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";

import { isActivityListedInEnvironment, parseCatalog } from "../../services/productCatalog.js";

const SITE = "https://submit.diyaccounting.co.uk";
const publicPath = (relative) => new URL(`../../../web/public/${relative}`, import.meta.url);
const readJson = (relative) => JSON.parse(readFileSync(publicPath(relative), "utf8"));
const urlsIn = (value) => {
  if (typeof value === "string") return /^https?:\/\//.test(value) ? [value] : [];
  if (value && typeof value === "object") return Object.values(value).flatMap(urlsIn);
  return [];
};
const siteFile = (url) => url.slice(`${SITE}/`.length);

// Each activity on prod that files with HMRC or Companies House, with the page where the person files.
const FILING_ACTIVITY_PAGES = {
  "submit-vat": "hmrc/vat/submitVat.html",
  "file-micro-entity-accounts": "companies-house/fileMicroEntityAccounts.html",
  "file-small-company-accounts": "companies-house/fileSmallCompanyAccounts.html",
  "file-company-tax-return": "companies-house/fileCompanyTaxReturn.html",
  "file-confirmation-statement": "companies-house/fileConfirmationStatement.html",
  "change-registered-office": "companies-house/changeRegisteredOffice.html",
  "change-registered-email": "companies-house/changeRegisteredEmail.html",
};

// Each activity on prod that files nothing: it reads, looks up, downloads, or is a choice on a filing page above.
const NON_FILING_ACTIVITIES = [
  "bundle",
  "mcp-harness",
  "vat-obligations",
  "vat-liabilities",
  "vat-payments",
  "vat-penalties",
  "view-vat-return",
  "company-lookup",
  "start-company-books",
  "company-watch-list",
  "due-list",
  "company-reports",
  "file-company-tax-return-with-accounts",
  "file-revised-accounts",
  "my-receipts",
  "account-activity",
  "generate-pass-digital",
  "generate-pass-physical",
  "help",
  "operator-dashboard",
  "operator-campaign-passes",
  "download-spreadsheets",
];

describe("the Poppy file", () => {
  const poppy = readJson(".well-known/poppy.json");

  it("states the version, the organization and the domain that serves it", () => {
    expect(poppy.protocol_version).toBe("1.0");
    expect(poppy.organization.name).toBeTruthy();
    expect(poppy.organization.domain).toBe(new URL(SITE).host);
  });

  it("offers at least one of agent, apis and web", () => {
    expect(["agent", "apis", "web"].filter((key) => poppy[key] !== undefined).length).toBeGreaterThan(0);
  });

  it("uses https for every URL", () => {
    const urls = urlsIn(poppy);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect(url.startsWith("https://"), url).toBe(true);
  });

  it("names a logo and a tasks file that exist under web/public", () => {
    expect(existsSync(publicPath(siteFile(poppy.organization.logo_uri)))).toBe(true);
    expect(poppy.tasks.endpoint).toBe(`${SITE}/.well-known/poppy-tasks.json`);
    expect(existsSync(publicPath(siteFile(poppy.tasks.endpoint)))).toBe(true);
  });

  it("offers no sign-in and leaves the site open to browsing", () => {
    expect(poppy.auth).toEqual({ disabled: true });
    expect(poppy.web.disabled).toBeUndefined();
  });
});

describe("the Poppy excluded tasks", () => {
  const { excluded_tasks: excludedTasks } = readJson(".well-known/poppy-tasks.json");

  it("gives each task a phrase and one web reference to a page that exists", () => {
    expect(excludedTasks.length).toBeGreaterThan(0);
    for (const entry of excludedTasks) {
      expect(entry.task.length).toBeGreaterThan(0);
      expect(entry.alternative.instructions.length).toBeGreaterThan(0);
      expect(entry.alternative.references).toHaveLength(1);
      const [reference] = entry.alternative.references;
      expect(reference.type).toBe("web");
      expect(reference.url.startsWith(`${SITE}/`), reference.url).toBe(true);
      expect(existsSync(publicPath(siteFile(reference.url))), reference.url).toBe(true);
    }
  });

  it("lists each page once", () => {
    const pages = excludedTasks.map((entry) => entry.alternative.references[0].url);
    expect(new Set(pages).size).toBe(pages.length);
  });
});

describe("the excluded tasks and the catalogue", () => {
  const catalog = parseCatalog(readFileSync(publicPath("submit.catalogue.toml"), "utf8"));
  const onProd = catalog.activities.filter((activity) => isActivityListedInEnvironment(activity, "prod"));
  const { excluded_tasks: excludedTasks } = readJson(".well-known/poppy-tasks.json");

  it("classes every activity on prod as one that files or one that files nothing", () => {
    const classed = new Set([...Object.keys(FILING_ACTIVITY_PAGES), ...NON_FILING_ACTIVITIES]);
    const unclassed = onProd.map((activity) => activity.id).filter((id) => !classed.has(id));
    expect(unclassed, "add an excluded task for each of these, or name it in NON_FILING_ACTIVITIES").toEqual([]);
  });

  it("keeps no class entry for an activity that is not on prod", () => {
    const onProdIds = new Set(onProd.map((activity) => activity.id));
    for (const id of [...Object.keys(FILING_ACTIVITY_PAGES), ...NON_FILING_ACTIVITIES]) expect(onProdIds.has(id), id).toBe(true);
  });

  it("names no activity in both classes", () => {
    for (const id of NON_FILING_ACTIVITIES) expect(FILING_ACTIVITY_PAGES[id], id).toBeUndefined();
  });

  it("holds one excluded task for each filing activity, on the page that the activity owns", () => {
    const referencedPages = excludedTasks.map((entry) => siteFile(entry.alternative.references[0].url)).sort();
    expect(referencedPages).toEqual(Object.values(FILING_ACTIVITY_PAGES).sort());
    for (const [id, page] of Object.entries(FILING_ACTIVITY_PAGES)) {
      const activity = onProd.find((candidate) => candidate.id === id);
      expect(activity.paths, id).toContain(page);
    }
  });
});
