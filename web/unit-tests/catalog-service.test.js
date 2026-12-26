// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/catalog-service.test.js

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { parse as parseToml } from "@iarna/toml";

import {
  isActivityListedInEnvironment,
  isActivityShown,
  isJointFilingOffered,
  isRevisedAccountsOffered,
  isBundleShown,
  tokenCostLabel,
  activityPagePath,
  activityArea,
  areaName,
  bundlePassSummary,
  featureStatusSummary,
  filingFeeLabel,
  filingFeeText,
  STATUS_FEATURES,
} from "../public/lib/services/catalog-service.js";

describe("isActivityListedInEnvironment", () => {
  it("lists an activity in a named environment", () => {
    const activity = { id: "vat-liabilities", environments: ["local", "ci"] };
    expect(isActivityListedInEnvironment(activity, "ci")).toBe(true);
  });

  it("hides an activity from an environment not in its list", () => {
    const activity = { id: "vat-liabilities", environments: ["local", "ci"] };
    expect(isActivityListedInEnvironment(activity, "prod")).toBe(false);
  });

  it("lists an activity with no environments field everywhere", () => {
    const activity = { id: "submit-vat" };
    expect(isActivityListedInEnvironment(activity, "prod")).toBe(true);
    expect(isActivityListedInEnvironment(activity, "ci")).toBe(true);
  });

  it("hides a restricted activity when the current environment is unknown", () => {
    const activity = { id: "vat-liabilities", environments: ["local", "ci"] };
    expect(isActivityListedInEnvironment(activity, null)).toBe(false);
  });
});

// Each test loads a fresh copy of the module, because the module keeps the first request for a URL.
async function loadFreshService() {
  vi.resetModules();
  return import("../public/lib/services/catalog-service.js");
}

describe("fetchCurrentEnvironmentName", () => {
  beforeEach(() => {
    global.fetch = vi.fn();
    vi.stubGlobal("fetch", global.fetch);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns the trimmed body of submit.environment-name.txt", async () => {
    const { fetchCurrentEnvironmentName } = await loadFreshService();
    global.fetch.mockResolvedValue({ ok: true, text: () => Promise.resolve("ci\n") });

    const name = await fetchCurrentEnvironmentName();

    expect(global.fetch).toHaveBeenCalledWith("/submit.environment-name.txt", { cache: "no-store" });
    expect(name).toBe("ci");
  });

  it("returns null when the file cannot be fetched", async () => {
    const { fetchCurrentEnvironmentName } = await loadFreshService();
    global.fetch.mockResolvedValue({ ok: false });

    expect(await fetchCurrentEnvironmentName()).toBeNull();
  });

  it("returns null when fetch throws", async () => {
    const { fetchCurrentEnvironmentName } = await loadFreshService();
    global.fetch.mockRejectedValue(new Error("network error"));

    expect(await fetchCurrentEnvironmentName()).toBeNull();
  });

  it("requests the file once however many callers ask", async () => {
    const { fetchCurrentEnvironmentName } = await loadFreshService();
    global.fetch.mockResolvedValue({ ok: true, text: () => Promise.resolve("prod") });

    const names = await Promise.all([fetchCurrentEnvironmentName(), fetchCurrentEnvironmentName(), fetchCurrentEnvironmentName()]);

    expect(names).toEqual(["prod", "prod", "prod"]);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("fetchCatalogText", () => {
  beforeEach(() => {
    global.fetch = vi.fn();
    vi.stubGlobal("fetch", global.fetch);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("requests the catalogue once however many callers ask", async () => {
    const { fetchCatalogText } = await loadFreshService();
    global.fetch.mockResolvedValue({ ok: true, text: () => Promise.resolve("[[bundles]]") });

    const texts = await Promise.all([fetchCatalogText(), fetchCatalogText(), fetchCatalogText()]);

    expect(texts).toEqual(["[[bundles]]", "[[bundles]]", "[[bundles]]"]);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("rejects when the catalogue cannot be fetched and asks again on the next call", async () => {
    const { fetchCatalogText } = await loadFreshService();
    global.fetch.mockResolvedValueOnce({ ok: false, status: 500, statusText: "Server Error" });
    global.fetch.mockResolvedValueOnce({ ok: true, text: () => Promise.resolve("x = 1") });

    await expect(fetchCatalogText()).rejects.toThrow("Failed to fetch catalog: 500");
    expect(await fetchCatalogText()).toBe("x = 1");
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});

describe("home page activity buttons", () => {
  it("opens the first page in the activity's paths", () => {
    expect(activityPagePath({ paths: ["hmrc/vat/submitVat.html", "^/api/v1/hmrc/vat.*"] })).toBe("hmrc/vat/submitVat.html");
  });

  it("gives an activity with no page no button path", () => {
    expect(
      activityPagePath({ id: "file-psc-verification-statement", paths: ["^/api/v1/companies-house/psc-verification-statement.*"] }),
    ).toBeNull();
    expect(activityPagePath({ id: "no-paths" })).toBeNull();
  });

  it("files a page under the group of its directory", () => {
    const onPage = (id, page) => ({ id, paths: [page] });
    expect(activityArea(onPage("vat-obligations", "hmrc/vat/vatObligations.html"))).toBe("VAT");
    expect(activityArea(onPage("itsa-obligations", "hmrc/itsa/itsaObligations.html"))).toBe("Income Tax");
    expect(activityArea(onPage("file-psc-verification-statement", "companies-house/filePscVerification.html"))).toBe("Companies House");
    expect(activityArea(onPage("redeem-pass", "passes/redeem.html"))).toBe("Passes");
    expect(activityArea(onPage("mcp-harness", "mcp-harness.html"))).toBe("More");
  });

  it("files the Company Tax Return and the joint filing under Corporation Tax, though their page is under companies-house", () => {
    const page = "companies-house/fileCompanyTaxReturn.html";
    expect(activityArea({ id: "file-company-tax-return", paths: [page] })).toBe("Corporation Tax");
    expect(activityArea({ id: "file-company-tax-return-with-accounts", paths: [page] })).toBe("Corporation Tax");
    expect(activityArea({ id: "file-micro-entity-accounts", paths: ["companies-house/fileMicroEntityAccounts.html"] })).toBe(
      "Companies House",
    );
  });

  it("names Corporation Tax in Welsh as Treth Gorfforaeth", () => {
    expect(areaName("Corporation Tax", "cy")).toBe("Treth Gorfforaeth");
    expect(areaName("Corporation Tax", "en")).toBe("Corporation Tax");
  });
});

describe("featureStatusSummary", () => {
  const catalog = {
    activities: [
      { id: "submit-vat", name: "Submit VAT (HMRC)" },
      { id: "vat-assist-check", name: "HMRC Assist check (VAT, preview)", environments: ["simulator"] },
      { id: "self-employed", name: "Self Assessment (HMRC, sandbox)", environments: ["ci", "simulator"] },
      { id: "company-lookup", name: "Company Lookup (Companies House)", environments: ["ci", "simulator", "prod"] },
    ],
  };

  it("lists only the features the catalogue lists for the environment, under their status", () => {
    expect(featureStatusSummary(catalog, "prod")).toEqual({
      groups: [{ status: "production", labels: ["HMRC VAT", "company lookup"] }],
    });
  });

  it("adds sandbox and preview features where the catalogue lists them", () => {
    expect(featureStatusSummary(catalog, "ci")).toEqual({
      groups: [
        { status: "production", labels: ["HMRC VAT", "company lookup"] },
        { status: "sandbox", labels: ["HMRC Income Tax (MTD)"] },
      ],
    });
    expect(featureStatusSummary(catalog, "simulator")).toEqual({
      groups: [
        { status: "production", labels: ["HMRC VAT", "company lookup"] },
        { status: "sandbox", labels: ["HMRC Income Tax (MTD)"] },
        { status: "preview", labels: ["HMRC Assist for VAT"] },
      ],
    });
  });

  it("names every feature activity that the real catalogue holds", () => {
    const real = parseToml(readFileSync("web/public/submit.catalogue.toml", "utf8"));
    const ids = new Set(real.activities.map((activity) => activity.id));
    for (const feature of STATUS_FEATURES) expect(ids.has(feature.activity)).toBe(true);
    const prod = featureStatusSummary(real, "prod");
    expect(prod.groups.map((group) => group.status)).toEqual(["production"]);
    expect(prod.groups[0].labels).not.toContain("HMRC Assist for VAT");
    expect(prod.groups[0].labels).toContain("HMRC Company Tax Return (CT600)");
  });
});

describe("isActivityShown", () => {
  const hidden = { id: "practice", bundles: ["default"], environments: ["ci"] };
  const viewer = { preview: false, operatorFeatures: true, account: { passGeneration: true } };

  it("shows an activity the environment lists", () => {
    expect(isActivityShown(hidden, "ci", viewer)).toBe(true);
  });

  it("hides an unlisted activity until preview features are on", () => {
    expect(isActivityShown(hidden, "prod", viewer)).toBe(false);
    expect(isActivityShown(hidden, "prod", { ...viewer, preview: true })).toBe(true);
  });

  it("limits preview features to the environments an activity names in previewEnvironments", () => {
    const assist = { id: "vat-assist-check", bundles: ["default"], environments: ["simulator"], previewEnvironments: ["simulator"] };
    expect(isActivityShown(assist, "prod", { ...viewer, preview: true })).toBe(false);
    expect(isActivityShown(assist, "prod", viewer)).toBe(false);
    expect(isActivityShown(assist, "simulator", { ...viewer, preview: true })).toBe(true);
    expect(isActivityShown(assist, "simulator", viewer)).toBe(true);
  });

  it("hides an activity that names an account setting the person turned off", () => {
    const pass = { id: "generate-pass-digital", bundles: ["resident"], accountSetting: "passGeneration" };
    expect(isActivityShown(pass, "prod", viewer)).toBe(true);
    expect(isActivityShown(pass, "prod", { ...viewer, account: { passGeneration: false } })).toBe(false);
  });

  it("hides an account-setting activity under preview features too", () => {
    const pass = { id: "generate-pass-digital", bundles: ["resident"], accountSetting: "passGeneration" };
    expect(isActivityShown(pass, "prod", { ...viewer, preview: true, account: { passGeneration: false } })).toBe(false);
  });

  it("hides an operator-only activity for an operator who turned operator features off", () => {
    const operatorOnly = { id: "operator-dashboard", bundles: ["operator"] };
    expect(isActivityShown(operatorOnly, "prod", viewer)).toBe(true);
    expect(isActivityShown(operatorOnly, "prod", { ...viewer, operatorFeatures: false })).toBe(false);
  });

  it("keeps an activity that other bundles serve when operator features are off", () => {
    const shared = { id: "shared", bundles: ["operator", "resident"] };
    expect(isActivityShown(shared, "prod", { ...viewer, operatorFeatures: false })).toBe(true);
  });
});

describe("isBundleShown", () => {
  const viewer = { preview: false, operatorFeatures: true };

  it("shows a bundle the environment lists and hides one it does not", () => {
    const resident = { id: "resident", listedInEnvironments: ["ci"] };
    expect(isBundleShown(resident, "ci", viewer)).toBe(true);
    expect(isBundleShown(resident, "prod", viewer)).toBe(false);
  });

  it("shows an unlisted bundle under preview features", () => {
    expect(isBundleShown({ id: "resident", listedInEnvironments: ["ci"] }, "prod", { ...viewer, preview: true })).toBe(true);
  });

  it("hides the operator bundle when operator features are off", () => {
    expect(isBundleShown({ id: "operator" }, "prod", viewer)).toBe(true);
    expect(isBundleShown({ id: "operator" }, "prod", { ...viewer, operatorFeatures: false })).toBe(false);
  });
});

describe("the Company Tax Return and the joint filing on prod", () => {
  const catalogue = parseToml(readFileSync(new URL("../public/submit.catalogue.toml", import.meta.url), "utf8"));
  const taxReturn = catalogue.activities.find((entry) => entry.id === "file-company-tax-return");
  const customer = { preview: false, operatorFeatures: true, operator: false, account: { passGeneration: true } };

  it.each(["prod", "ci"])("shows the Company Tax Return on %s by its listing, to a customer as to an operator", (environmentName) => {
    expect(isActivityShown(taxReturn, environmentName, customer)).toBe(true);
    expect(isActivityShown(taxReturn, environmentName, { ...customer, operator: true })).toBe(true);
  });

  it("offers the joint filing to a customer on prod", () => {
    expect(isJointFilingOffered(catalogue, "prod", customer)).toBe(true);
  });
});

describe("isJointFilingOffered", () => {
  const viewer = { preview: false, operatorFeatures: true, account: { passGeneration: true } };
  const catalog = { activities: [{ id: "file-company-tax-return-with-accounts", bundles: ["resident-ltd"], environments: ["ci"] }] };

  it("offers the joint filing where its activity is listed", () => {
    expect(isJointFilingOffered(catalog, "ci", viewer)).toBe(true);
  });

  it("withholds it where the activity is not listed, until preview features are on", () => {
    expect(isJointFilingOffered(catalog, "prod", viewer)).toBe(false);
    expect(isJointFilingOffered(catalog, "prod", { ...viewer, preview: true })).toBe(true);
  });

  it("withholds it when the environment name is unknown", () => {
    expect(isJointFilingOffered(catalog, null, viewer)).toBe(false);
  });

  it("withholds it when the catalogue has no joint filing activity", () => {
    expect(isJointFilingOffered({ activities: [] }, "ci", viewer)).toBe(false);
  });

  it("is offered in ci, the simulator and prod by the real catalogue", () => {
    const real = parseToml(readFileSync("web/public/submit.catalogue.toml", "utf8"));
    expect(isJointFilingOffered(real, "ci", viewer)).toBe(true);
    expect(isJointFilingOffered(real, "simulator", viewer)).toBe(true);
    expect(isJointFilingOffered(real, "prod", viewer)).toBe(true);
  });
});

describe("isRevisedAccountsOffered", () => {
  const viewer = { preview: false, operatorFeatures: true, account: { passGeneration: true } };
  const catalog = { activities: [{ id: "file-revised-accounts", bundles: ["resident-ltd"], environments: ["ci"] }] };

  it("offers a revision where its activity is listed", () => {
    expect(isRevisedAccountsOffered(catalog, "ci", viewer)).toBe(true);
  });

  it("withholds it where the activity is not listed, until preview features are on", () => {
    expect(isRevisedAccountsOffered(catalog, "prod", viewer)).toBe(false);
    expect(isRevisedAccountsOffered(catalog, "prod", { ...viewer, preview: true })).toBe(true);
  });

  it("withholds it when the catalogue has no revised accounts activity", () => {
    expect(isRevisedAccountsOffered({ activities: [] }, "ci", viewer)).toBe(false);
  });

  it("is offered in ci, the simulator and prod by the real catalogue", () => {
    const real = parseToml(readFileSync("web/public/submit.catalogue.toml", "utf8"));
    expect(isRevisedAccountsOffered(real, "ci", viewer)).toBe(true);
    expect(isRevisedAccountsOffered(real, "simulator", viewer)).toBe(true);
    expect(isRevisedAccountsOffered(real, "prod", viewer)).toBe(true);
  });
});

describe("bundlePassSummary", () => {
  const bundle = { id: "resident-vat", passSummary: "submit VAT returns to HMRC", passSummaryCy: "cyflwyno Ffurflenni TAW i CThEF" };

  it("gives a Welsh reader the Welsh phrase and anyone else the English one", () => {
    expect(bundlePassSummary(bundle, "cy")).toBe("cyflwyno Ffurflenni TAW i CThEF");
    expect(bundlePassSummary(bundle, "en")).toBe("submit VAT returns to HMRC");
  });

  it("keeps the English phrase for a bundle with no Welsh one", () => {
    expect(bundlePassSummary({ passSummary: "open the operator dashboard" }, "cy")).toBe("open the operator dashboard");
  });

  it("every catalogue bundle's Welsh name is the one the Welsh pages show", () => {
    const catalogue = parseToml(readFileSync("web/public/submit.catalogue.toml", "utf-8"));
    const welsh = parseToml(readFileSync("i18n/cy.toml", "utf-8")).strings;
    const pageNames = Object.fromEntries(
      Object.entries(welsh)
        .filter(([id]) => id.startsWith("chrome.bundle-"))
        .map(([id, entry]) => [id.slice("chrome.bundle-".length), entry.cy]),
    );
    const catalogueNames = Object.fromEntries(catalogue.bundles.filter((entry) => entry.nameCy).map((entry) => [entry.id, entry.nameCy]));
    expect(catalogueNames).toEqual(pageNames);
  });

  it("every catalogue bundle that says what it lets you do says it in Welsh too", () => {
    const catalogue = parseToml(readFileSync("web/public/submit.catalogue.toml", "utf-8"));
    const missing = catalogue.bundles.filter((entry) => entry.passSummary && !entry.passSummaryCy).map((entry) => entry.id);
    expect(missing).toEqual([]);
  });
});

describe("the fee beside an activity's name", () => {
  const catalogue = parseToml(readFileSync("web/public/submit.catalogue.toml", "utf-8"));
  const activity = (id) => catalogue.activities.find((entry) => entry.id === id);

  it("is the catalogue's price for one filing, in English and Welsh", () => {
    const filing = activity("file-confirmation-statement");
    const pounds = `£${(filing.prices[0].amount / 100).toFixed(2)}`;
    expect(filingFeeText(filing)).toBe(pounds);
    expect(filingFeeLabel(filing, "en")).toBe(` (up to ${pounds})`);
    expect(filingFeeLabel(filing, "cy")).toBe(` (hyd at ${pounds})`);
  });

  it("follows the row when the price changes", () => {
    expect(filingFeeLabel({ prices: [{ interval: "submission", amount: 7000, currency: "gbp" }] })).toBe(" (up to £70.00)");
  });

  it("is the dearest service of an activity with two prices", () => {
    const dearest = Math.max(...activity("change-company-name").prices.map((price) => price.amount));
    expect(filingFeeText(activity("change-company-name"))).toBe(`£${(dearest / 100).toFixed(2)}`);
  });

  it("is empty for an activity that charges no fee", () => {
    expect(filingFeeText(activity("submit-vat"))).toBe("");
    expect(filingFeeLabel(activity("submit-vat"), "cy")).toBe("");
  });
});

describe("tokenCostLabel", () => {
  it("names one cost, in English and Welsh", () => {
    expect(tokenCostLabel({ tokenCost: 1 })).toBe(" (1 token)");
    expect(tokenCostLabel({ tokenCost: 2 })).toBe(" (2 tokens)");
    expect(tokenCostLabel({ tokenCost: 1 }, "cy")).toBe(" (credyd: 1)");
  });

  it("names both costs of the Company Tax Return, which can take the accounts with it", () => {
    const catalogue = parseToml(readFileSync("web/public/submit.catalogue.toml", "utf-8"));
    const cost = (id) => catalogue.activities.find((entry) => entry.id === id);
    const taxReturn = cost("file-company-tax-return");
    expect(taxReturn.maxTokenCost).toBe(taxReturn.tokenCost + cost("file-micro-entity-accounts").tokenCost);
    expect(tokenCostLabel(taxReturn, "en")).toBe(" (1 token, or 2 with the accounts to Companies House)");
    expect(tokenCostLabel(taxReturn, "cy")).toBe(" (credyd: 1, neu 2 gyda'r cyfrifon i Dŷ'r Cwmnïau)");
  });
});
