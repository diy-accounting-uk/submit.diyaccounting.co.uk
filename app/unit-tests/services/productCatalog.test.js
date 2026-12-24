// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  parseCatalog,
  loadCatalogFromRoot,
  bundlesForActivity,
  isActivityAvailable,
  isActivityListedInEnvironment,
  isBundleListedInEnvironment,
  getCatalogBundleById,
  getStripeSubscriptionBundles,
  getBundlePrices,
  getBundlePriceForInterval,
  getActivityPrices,
  isUnlimitedTokenGrant,
} from "../../services/productCatalog.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

// The bundles that grant the Income Tax activities: Resident SE, Resident Pro, and the bundles that include them.
const RESIDENT_SE_BUNDLES = ["resident-se", "resident-pro", "resident-tax-agent", "resident-pro-comp", "resident-se-comp"];

describe("productCatalogHelper", () => {
  const tomlPath = path.join(process.cwd(), "web/public/submit.catalogue.toml");
  const tomlText = fs.readFileSync(tomlPath, "utf-8");

  it("parseCatalog should parse TOML into object", () => {
    const catalog = parseCatalog(tomlText);
    expect(catalog).toBeTruthy();
    expect(catalog.version).toBeTypeOf("string");
    expect(Array.isArray(catalog.bundles)).toBe(true);
    expect(Array.isArray(catalog.activities)).toBe(true);
  });

  it("loadCatalogFromRoot should load and parse file from root", () => {
    const catalog = loadCatalogFromRoot();
    expect(catalog.version).toBe("1.1.0");
  });

  it("bundlesForActivity should return expected bundles", () => {
    const catalog = parseCatalog(tomlText);
    expect(bundlesForActivity(catalog, "submit-vat")).toEqual([
      "day-guest",
      "week-guest",
      "invited-guest",
      "resident-vat",
      "resident-guest",
      "resident-pro",
      "resident-tax-agent",
      "resident-pro-comp",
      "resident-vat-comp",
    ]);
    // expect(bundlesForActivity(catalog, "vat-obligations")).toEqual(["default"]);
  });

  // it("activitiesForBundle should return expected activity ids", () => {
  //  const catalog = parseCatalog(tomlText);
  //  const legacyActivities = activitiesForBundle(catalog, "legacy");
  //  expect(legacyActivities).toContain("submit-vat");
  //  expect(legacyActivities).toContain("diy-limited-company-upload");
  // });

  it("isActivityAvailable should work for positive and negative cases", () => {
    const catalog = parseCatalog(tomlText);
    expect(isActivityAvailable(catalog, "submit-vat", "day-guest")).toBe(true);
    expect(isActivityAvailable(catalog, "submit-vat", "default")).toBe(false);
  });

  it("self-employed activity should be granted by the day pass, resident-se and the bundles that include it", () => {
    const catalog = parseCatalog(tomlText);
    expect(bundlesForActivity(catalog, "self-employed")).toEqual(["day-guest", ...RESIDENT_SE_BUNDLES]);
    expect(isActivityAvailable(catalog, "self-employed", "day-guest")).toBe(true);
    expect(isActivityAvailable(catalog, "self-employed", "resident-se")).toBe(true);
    expect(isActivityAvailable(catalog, "self-employed", "resident-pro")).toBe(true);
    expect(isActivityAvailable(catalog, "self-employed", "resident-se-comp")).toBe(true);
    expect(isActivityAvailable(catalog, "self-employed", "resident-vat")).toBe(false);
    expect(isActivityAvailable(catalog, "self-employed", "resident-ltd")).toBe(false);
  });

  it("every other Income Tax activity is granted by resident-se and the bundles that include it, and not by the day pass", () => {
    const catalog = parseCatalog(tomlText);
    for (const id of [
      "self-employed-read",
      "self-employed-property-details",
      "self-employed-calculation",
      "self-employed-year-end",
      "self-employed-year-end-delete",
      "self-employed-final-declaration",
    ]) {
      expect(bundlesForActivity(catalog, id), id).toEqual(RESIDENT_SE_BUNDLES);
      expect(isActivityAvailable(catalog, id, "day-guest"), id).toBe(false);
    }
  });

  it("itsa-payment starts a Self Assessment payment for the account page's bundles, unmetered, with no HMRC scope and off prod", () => {
    const catalog = parseCatalog(tomlText);
    const payment = catalog.activities.find((a) => a.id === "itsa-payment");
    const account = catalog.activities.find((a) => a.id === "self-employed-account");
    expect(payment.bundles).toEqual(account.bundles);
    expect(payment.tokenCost).toBe(0);
    expect(payment.metered).toBe(false);
    expect(payment.hmrcScopesRequired).toBeUndefined();
    expect(payment.paths).toEqual(["^/api/v1/hmrc/itsa/payment.*"]);
    expect(payment.nameCy).toBe("Talu Treth Incwm ar dudalennau CThEF (amgylchedd prawf)");
    expect(payment.environments).toContain("ci");
    expect(payment.environments).not.toContain("prod");
  });

  it("self-employed-account reads the Income Tax account for Resident Pro at no token cost with the read scope only", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "self-employed-account");
    expect(activity.paths).toEqual(["hmrc/itsa/account.html"]);
    expect(activity.tokenCost).toBe(0);
    expect(activity.metered).toBe(true);
    expect(activity.hmrcScopesRequired).toEqual(["read:self-assessment"]);
    expect(activity.nameCy).toBe("Cyfrif Hunanasesiad (CThEF, amgylchedd prawf)");
    expect(bundlesForActivity(catalog, "self-employed-account")).toEqual(["resident-pro", "resident-tax-agent", "resident-pro-comp"]);
    expect(isActivityAvailable(catalog, "self-employed-account", "resident-se")).toBe(false);
    expect(isActivityAvailable(catalog, "self-employed-account", "day-guest")).toBe(false);
    const gate = catalog.activities.find((a) => a.id === "self-employed-read");
    expect(gate.paths.some((pattern) => new RegExp(pattern).test("/api/v1/hmrc/itsa/account/balance"))).toBe(true);
  });

  it("self-employed carries the foreign property quarterly update and its amendment, and not the list or the view", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "self-employed");
    expect(activity.paths).toEqual(
      expect.arrayContaining(["hmrc/itsa/foreignPropertyPeriod.html", "hmrc/itsa/foreignPropertyPeriodAmend.html"]),
    );
    expect(activity.paths).not.toContain("hmrc/itsa/foreignPropertyPeriods.html");
    expect(activity.paths).not.toContain("hmrc/itsa/foreignPropertyPeriodView.html");
  });

  it("self-employed costs a token and does not carry the read-only pages, the annual submission or the adjustable summary", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "self-employed");
    expect(activity.tokenCost).toBe(1);
    expect(activity.paths).not.toContain("hmrc/itsa/annualSubmission.html");
    expect(activity.paths).not.toContain("hmrc/itsa/adjustments.html");
    expect(activity.paths).not.toContain("hmrc/itsa/businessDetails.html");
    expect(activity.paths).not.toContain("hmrc/itsa/obligations.html");
    expect(activity.paths).not.toContain("hmrc/itsa/taxCalculation.html");
  });

  it("self-employed-read carries business details, obligations and the period lists/views at no token cost", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "self-employed-read");
    expect(activity).toBeTruthy();
    expect(activity.tokenCost).toBe(0);
    expect(activity.metered).toBe(true);
    expect(activity.paths).toEqual([
      "hmrc/itsa/businessDetails.html",
      "hmrc/itsa/obligations.html",
      "hmrc/itsa/selfEmploymentPeriods.html",
      "hmrc/itsa/selfEmploymentPeriodView.html",
      "hmrc/itsa/ukPropertyPeriods.html",
      "hmrc/itsa/ukPropertyPeriodView.html",
      "hmrc/itsa/foreignPropertyPeriods.html",
      "hmrc/itsa/foreignPropertyPeriodView.html",
      "^/api/v1/hmrc/itsa.*",
    ]);
    // Same entitlement rules as self-employed - a read is still gated on an ITSA bundle, it
    // just spends nothing from it.
    expect(bundlesForActivity(catalog, "self-employed-read")).toEqual(RESIDENT_SE_BUNDLES);
    expect(activity.hmrcScopesRequired).toEqual(["read:self-assessment"]);
  });

  it("self-employed-property-details carries the foreign property details page at no token cost with write scope, outside prod", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "self-employed-property-details");
    expect(activity).toBeTruthy();
    expect(activity.tokenCost).toBe(0);
    expect(activity.metered).toBe(true);
    expect(activity.paths).toEqual(["hmrc/itsa/foreignPropertyDetails.html"]);
    expect(bundlesForActivity(catalog, "self-employed-property-details")).toEqual(RESIDENT_SE_BUNDLES);
    expect(activity.hmrcScopesRequired).toEqual(["write:self-assessment", "read:self-assessment"]);
    const selfEmployed = catalog.activities.find((a) => a.id === "self-employed");
    expect(activity.environments).toEqual(selfEmployed.environments);
    expect(activity.environments).not.toContain("prod");
  });

  it("self-employed-year-end carries the annual submission, the adjustable summary, losses and claims, and tax liability adjustments at a token each", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "self-employed-year-end");
    expect(activity).toBeTruthy();
    expect(activity.tokenCost).toBe(1);
    expect(activity.metered).toBe(true);
    expect(activity.paths).toEqual([
      "hmrc/itsa/annualSubmission.html",
      "hmrc/itsa/adjustments.html",
      "hmrc/itsa/ukPropertyAnnualSubmission.html",
      "hmrc/itsa/ukPropertyAdjustments.html",
      "hmrc/itsa/foreignPropertyAnnualSubmission.html",
      "hmrc/itsa/foreignPropertyAdjustments.html",
      "hmrc/itsa/lossesAndClaims.html",
      "hmrc/itsa/taxLiabilityAdjustments.html",
    ]);
    // Same entitlement and access rules as self-employed.
    expect(bundlesForActivity(catalog, "self-employed-year-end")).toEqual(RESIDENT_SE_BUNDLES);
    const selfEmployed = catalog.activities.find((a) => a.id === "self-employed");
    expect(activity.environments).toEqual(selfEmployed.environments);
    expect(activity.hmrcScopesRequired).toEqual(["write:self-assessment", "read:self-assessment"]);
  });

  it("self-employed-calculation carries the tax calculation page at no token cost with write scope, since triggering a calculation writes at HMRC", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "self-employed-calculation");
    expect(activity.tokenCost).toBe(0);
    expect(activity.paths).toEqual(["hmrc/itsa/taxCalculation.html"]);
    expect(bundlesForActivity(catalog, "self-employed-calculation")).toEqual(RESIDENT_SE_BUNDLES);
    expect(activity.hmrcScopesRequired).toEqual([
      "write:self-assessment",
      "read:self-assessment",
      "read:self-assessment-assist",
      "write:self-assessment-assist",
    ]);
  });

  it("the final declaration has its own activity, not granted by the day pass, which requests the Self Assessment Assist scopes and costs a token", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "self-employed-final-declaration");
    expect(activity.paths).toEqual(["hmrc/itsa/finalDeclaration.html", "^/api/v1/hmrc/itsa/final-declaration$"]);
    expect(activity.tokenCost).toBe(1);
    expect(bundlesForActivity(catalog, "self-employed-final-declaration")).toEqual(RESIDENT_SE_BUNDLES);
    expect(catalog.activities.find((a) => a.id === "self-employed").paths).not.toContain("hmrc/itsa/finalDeclaration.html");
    expect(activity.hmrcScopesRequired).toEqual([
      "write:self-assessment",
      "read:self-assessment",
      "read:self-assessment-assist",
      "write:self-assessment-assist",
    ]);
  });

  it("itsa-cis carries the CIS deductions page at no token cost with write scope, outside prod", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "itsa-cis");
    expect(activity).toBeTruthy();
    expect(activity.tokenCost).toBe(0);
    expect(activity.metered).toBe(true);
    expect(activity.paths).toEqual(["hmrc/itsa/cisDeductions.html"]);
    expect(bundlesForActivity(catalog, "itsa-cis")).toEqual(bundlesForActivity(catalog, "self-employed-year-end"));
    expect(activity.hmrcScopesRequired).toEqual(["write:self-assessment", "read:self-assessment"]);
    expect(activity.environments).not.toContain("prod");
  });

  it("itsa-income carries the other income page at no token cost with write scope, outside prod", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "itsa-income");
    expect(activity.tokenCost).toBe(0);
    expect(activity.paths).toEqual(["hmrc/itsa/income.html"]);
    expect(bundlesForActivity(catalog, "itsa-income")).toEqual(bundlesForActivity(catalog, "itsa-cis"));
    expect(activity.hmrcScopesRequired).toEqual(["write:self-assessment", "read:self-assessment"]);
    expect(activity.environments).not.toContain("prod");
  });

  it("self-employed-year-end-delete removes a loss claim or a tax liability adjustment at no token cost", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "self-employed-year-end-delete");
    const yearEnd = catalog.activities.find((a) => a.id === "self-employed-year-end");
    expect(activity).toBeTruthy();
    expect(activity.tokenCost).toBe(0);
    expect(activity.metered).toBe(true);
    // Same entitlement and scope rules as the year-end writes it undoes - a DELETE still needs
    // write:self-assessment, which self-employed-read doesn't carry.
    expect(bundlesForActivity(catalog, "self-employed-year-end-delete")).toEqual(bundlesForActivity(catalog, "self-employed-year-end"));
    expect(activity.hmrcScopesRequired).toEqual(yearEnd.hmrcScopesRequired);
    expect(activity.environments).toEqual(yearEnd.environments);
  });

  it("file-micro-entity-accounts activity should be granted by resident-ltd and the bundles that include it", () => {
    const catalog = parseCatalog(tomlText);
    expect(bundlesForActivity(catalog, "file-micro-entity-accounts")).toEqual([
      "resident-ltd",
      "resident-pro",
      "resident-tax-agent",
      "resident-pro-comp",
      "resident-ltd-comp",
    ]);
    expect(isActivityAvailable(catalog, "file-micro-entity-accounts", "resident-ltd")).toBe(true);
    expect(isActivityAvailable(catalog, "file-micro-entity-accounts", "resident-vat")).toBe(false);
    expect(isActivityAvailable(catalog, "file-micro-entity-accounts", "default")).toBe(false);
  });

  it("file-small-company-accounts is granted like file-micro-entity-accounts, costs one token, and shares the accounts API routes", () => {
    const catalog = parseCatalog(tomlText);
    const small = catalog.activities.find((a) => a.id === "file-small-company-accounts");
    const micro = catalog.activities.find((a) => a.id === "file-micro-entity-accounts");
    expect(bundlesForActivity(catalog, "file-small-company-accounts")).toEqual(bundlesForActivity(catalog, "file-micro-entity-accounts"));
    expect(small.tokenCost).toBe(micro.tokenCost);
    expect(small.metered).toBe(true);
    expect(small.environments).toEqual(micro.environments);
    expect(small.paths).toContain("companies-house/fileSmallCompanyAccounts.html");
    expect(small.paths).toContain("^/api/v1/companies-house/accounts.*");
    expect(micro.paths).not.toContain("companies-house/fileSmallCompanyAccounts.html");
  });

  it("file-company-tax-return is granted like the accounts filings, costs one token and is listed on prod", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "file-company-tax-return");
    expect(bundlesForActivity(catalog, "file-company-tax-return")).toEqual(bundlesForActivity(catalog, "file-micro-entity-accounts"));
    expect(activity.tokenCost).toBe(1);
    expect(activity.metered).toBe(true);
    expect(activity.environments).toEqual(["local", "test", "simulator", "proxy", "ci", "prod"]);
    expect(activity.paths).toContain("companies-house/fileCompanyTaxReturn.html");
    expect(activity.paths).toContain("^/api/v1/hmrc/ct/return.*");
  });

  it("file-company-tax-return-with-accounts has no page or route, is granted like the return and is listed where the return is", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "file-company-tax-return-with-accounts");
    expect(bundlesForActivity(catalog, "file-company-tax-return-with-accounts")).toEqual(
      bundlesForActivity(catalog, "file-company-tax-return"),
    );
    expect(activity.paths).toBeUndefined();
    expect(activity.display).toBe("never");
    expect(activity.metered).toBe(false);
    expect(activity.environments).toEqual(catalog.activities.find((a) => a.id === "file-company-tax-return").environments);
    expect(activity.environments).toContain("prod");
  });

  it("file-revised-accounts has no page, holds the two filed-accounts routes, is granted like the joint filing and is listed on prod", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "file-revised-accounts");
    expect(bundlesForActivity(catalog, "file-revised-accounts")).toEqual(
      bundlesForActivity(catalog, "file-company-tax-return-with-accounts"),
    );
    expect(activity.paths).toEqual([
      "^/api/v1/companies-house/company/[^/]+/filed-accounts$",
      "^/api/v1/companies-house/company/[^/]+/filed-accounts/[^/]+/document$",
    ]);
    expect(activity.display).toBe("never");
    expect(activity.tokenCost).toBe(0);
    expect(activity.metered).toBe(false);
    expect(activity.environments).toEqual(["local", "test", "simulator", "proxy", "ci", "prod"]);
  });

  it("file-confirmation-statement activity should be granted by resident-ltd and the bundles that include it, listed in ci and prod", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "file-confirmation-statement");
    expect(bundlesForActivity(catalog, "file-confirmation-statement")).toEqual([
      "resident-ltd",
      "resident-pro",
      "resident-tax-agent",
      "resident-pro-comp",
      "resident-ltd-comp",
    ]);
    expect(isActivityAvailable(catalog, "file-confirmation-statement", "resident-ltd")).toBe(true);
    expect(isActivityAvailable(catalog, "file-confirmation-statement", "default")).toBe(false);
    expect(activity.environments).toEqual(["local", "test", "simulator", "proxy", "ci", "prod"]);
  });

  it("file-confirmation-statement carries a one-off per-submission price", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "file-confirmation-statement");
    expect(getActivityPrices(activity)).toEqual([{ interval: "submission", amount: 6135, currency: "gbp", default: true }]);
  });

  it("getActivityPrices returns nothing for an activity with no price fields", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "file-micro-entity-accounts");
    expect(getActivityPrices(activity)).toEqual([]);
    expect(getActivityPrices(null)).toEqual([]);
  });

  it("resident-vat carries the annual and monthly Stripe prices, annual default", () => {
    const catalog = parseCatalog(tomlText);
    const residentVat = getCatalogBundleById(catalog, "resident-vat");
    expect(getBundlePrices(residentVat)).toEqual([
      { interval: "year", amount: 999, currency: "gbp", default: true },
      { interval: "month", amount: 99, currency: "gbp", default: false },
    ]);
    expect(getBundlePriceForInterval(residentVat)).toMatchObject({ interval: "year", amount: 999 });
  });

  it("resident-ltd is always visible, on-subscription, 100 tokens monthly, annual default", () => {
    const catalog = parseCatalog(tomlText);
    const residentLtd = getCatalogBundleById(catalog, "resident-ltd");
    expect(residentLtd.listedInEnvironments).toEqual(["local", "test", "simulator", "proxy", "ci", "prod"]);
    expect(residentLtd).toMatchObject({
      name: "Resident Ltd",
      enable: "always",
      hidden: false,
      allocation: "on-subscription",
      tokensGranted: 100,
      tokenRefreshInterval: "P1M",
    });
    expect(getBundlePrices(residentLtd)).toEqual([
      { interval: "year", amount: 999, currency: "gbp", default: true },
      { interval: "month", amount: 99, currency: "gbp", default: false },
    ]);
  });

  it("resident-pro includes resident-vat and resident-ltd, carries 100 tokens monthly and the annual and monthly prices, annual default", () => {
    const catalog = parseCatalog(tomlText);
    const residentPro = getCatalogBundleById(catalog, "resident-pro");
    expect(residentPro).toMatchObject({
      levelName: "Pro",
      enable: "always",
      hidden: false,
      allocation: "on-subscription",
      includes: ["resident-vat", "resident-ltd"],
      tokensGranted: 100,
      tokenRefreshInterval: "P1M",
      description:
        "Submit VAT returns to HMRC and Accounts to Companies House, save your DIYA-GL books to your account, and download spreadsheets with no donation step, kept in a list. £39.99/yr / £3.99/mo, cancel anytime.",
    });
    expect(residentPro.listedInEnvironments).toEqual(["local", "test", "simulator", "proxy", "ci", "prod"]);
    expect(getBundlePrices(residentPro)).toEqual([
      { interval: "year", amount: 3999, currency: "gbp", default: true },
      { interval: "month", amount: 399, currency: "gbp", default: false },
    ]);
    expect(getBundlePriceForInterval(residentPro)).toMatchObject({ interval: "year", amount: 3999 });
    expect(getBundlePriceForInterval(residentPro, "month")).toMatchObject({ interval: "month", amount: 399 });
  });

  it("resident-tax-agent includes resident-pro, carries an unlimited token grant and no refresh interval, and is not listed in prod", () => {
    const catalog = parseCatalog(tomlText);
    const taxAgent = getCatalogBundleById(catalog, "resident-tax-agent");
    expect(taxAgent.includes).toEqual(["resident-pro"]);
    expect(taxAgent.tokensGranted).toBe("unlimited");
    expect(taxAgent.tokenRefreshInterval).toBeUndefined();
    expect(isUnlimitedTokenGrant(taxAgent.tokensGranted)).toBe(true);
    expect(taxAgent.listedInEnvironments).toEqual(["local", "test", "simulator", "proxy", "ci"]);
    expect(getBundlePrices(taxAgent)).toEqual([
      { interval: "year", amount: 19999, currency: "gbp", default: true },
      { interval: "month", amount: 1999, currency: "gbp", default: false },
    ]);
  });

  it("resident-pro-comp includes resident-tax-agent and carries an unlimited grant", () => {
    const comp = getCatalogBundleById(parseCatalog(tomlText), "resident-pro-comp");
    expect(comp.includes).toEqual(["resident-tax-agent"]);
    expect(comp.tokensGranted).toBe("unlimited");
  });

  it("resident-ltd-comp includes resident-ltd, is hidden, and is granted only by a pass for a year", () => {
    const comp = getCatalogBundleById(parseCatalog(tomlText), "resident-ltd-comp");
    expect(comp.includes).toEqual(["resident-ltd"]);
    expect(comp.hidden).toBe(true);
    expect(comp.enable).toBe("on-pass");
    expect(comp.allocation).toBe("on-pass");
    expect(comp.timeout).toBe("P1Y");
    expect(comp.prices).toBeUndefined();
    expect(isActivityAvailable(parseCatalog(tomlText), "file-small-company-accounts", "resident-ltd-comp")).toBe(true);
    expect(isActivityAvailable(parseCatalog(tomlText), "submit-vat", "resident-ltd-comp")).toBe(false);
  });

  it("the resident bundle is folded away", () => {
    expect(getCatalogBundleById(parseCatalog(tomlText), "resident")).toBeNull();
  });

  it("isUnlimitedTokenGrant is true only for the unlimited sentinel", () => {
    expect(isUnlimitedTokenGrant("unlimited")).toBe(true);
    expect(isUnlimitedTokenGrant(100)).toBe(false);
    expect(isUnlimitedTokenGrant(undefined)).toBe(false);
    expect(isUnlimitedTokenGrant("Unlimited")).toBe(false);
  });

  it("getStripeSubscriptionBundles should return exactly the five Stripe-priced bundles", () => {
    const catalog = parseCatalog(tomlText);
    const bundleIds = getStripeSubscriptionBundles(catalog)
      .map((b) => b.id)
      .sort();
    expect(bundleIds).toEqual(["resident-ltd", "resident-pro", "resident-se", "resident-tax-agent", "resident-vat"]);
  });

  it("resident-se is sold by subscription at Resident Ltd's prices, carries 100 tokens monthly, and is not listed on prod", () => {
    const catalog = parseCatalog(tomlText);
    const residentSe = getCatalogBundleById(catalog, "resident-se");
    expect(residentSe).toMatchObject({
      enable: "always",
      hidden: false,
      allocation: "on-subscription",
      tokensGranted: 100,
      tokenRefreshInterval: "P1M",
    });
    expect(getBundlePrices(residentSe)).toEqual(getBundlePrices(getCatalogBundleById(catalog, "resident-ltd")));
    expect(residentSe.listedInEnvironments).not.toContain("prod");
  });

  it("resident-se-comp is a hidden pass-only Resident SE for a year, built as resident-ltd-comp, and not listed on prod", () => {
    const catalog = parseCatalog(tomlText);
    const comp = getCatalogBundleById(catalog, "resident-se-comp");
    const ltdComp = getCatalogBundleById(catalog, "resident-ltd-comp");
    expect(comp).toMatchObject({ includes: ["resident-se"], enable: "on-pass", allocation: "on-pass", hidden: true, timeout: "P1Y" });
    expect(comp.tokensGranted).toBe(ltdComp.tokensGranted);
    expect(comp.tokenRefreshInterval).toBe(ltdComp.tokenRefreshInterval);
    expect(comp.nameCy).toBeTruthy();
    expect(comp.passSummaryCy).toBeTruthy();
    expect(comp.listedInEnvironments).not.toContain("prod");
    expect(getBundlePrices(comp)).toEqual([]);
  });

  it("getBundlePrices returns nothing for a bundle with no price fields", () => {
    expect(getBundlePrices(getCatalogBundleById(parseCatalog(tomlText), "default"))).toEqual([]);
    expect(getBundlePrices(null)).toEqual([]);
  });

  it("getBundlePriceForInterval returns null for a multi-price bundle's unlisted interval", () => {
    const catalog = parseCatalog(tomlText);
    const residentPro = getCatalogBundleById(catalog, "resident-pro");
    expect(getBundlePriceForInterval(residentPro, "week")).toBeNull();
  });

  describe("isActivityListedInEnvironment", () => {
    it("lists an activity in a named environment", () => {
      const activity = { environments: ["local", "ci"] };
      expect(isActivityListedInEnvironment(activity, "ci")).toBe(true);
    });

    it("hides an activity from an environment not in its list", () => {
      const activity = { environments: ["local", "ci"] };
      expect(isActivityListedInEnvironment(activity, "prod")).toBe(false);
    });

    it("lists an activity with no environments field everywhere", () => {
      expect(isActivityListedInEnvironment({}, "prod")).toBe(true);
    });

    it("hides a restricted activity when the current environment is unknown", () => {
      const activity = { environments: ["local", "ci"] };
      expect(isActivityListedInEnvironment(activity, undefined)).toBe(false);
    });
  });

  describe("isBundleListedInEnvironment", () => {
    it("lists a bundle in a named environment", () => {
      const bundle = { listedInEnvironments: ["local", "ci"] };
      expect(isBundleListedInEnvironment(bundle, "ci")).toBe(true);
    });

    it("hides a bundle from an environment not in its list", () => {
      const bundle = { listedInEnvironments: ["local", "ci"] };
      expect(isBundleListedInEnvironment(bundle, "prod")).toBe(false);
    });

    it("lists a bundle with no listedInEnvironments field everywhere", () => {
      expect(isBundleListedInEnvironment({}, "prod")).toBe(true);
    });
  });

  it("vat-liabilities, vat-payments and vat-penalties are available on prod", () => {
    const catalog = parseCatalog(tomlText);
    const vatReadActivities = ["vat-liabilities", "vat-payments", "vat-penalties"];
    for (const activityId of vatReadActivities) {
      const activity = catalog.activities.find((a) => a.id === activityId);
      expect(activity.environments).toContain("prod");
    }
  });

  it("vat-payment takes vat-obligations' bundles, costs no token, needs no HMRC scope and stays off prod", () => {
    const catalog = parseCatalog(tomlText);
    const payment = catalog.activities.find((a) => a.id === "vat-payment");
    const obligations = catalog.activities.find((a) => a.id === "vat-obligations");
    expect(payment.bundles).toEqual(obligations.bundles);
    expect(payment.tokenCost).toBe(0);
    expect(payment.metered).toBe(false);
    expect(payment.hmrcScopesRequired).toBeUndefined();
    expect(payment.paths).toEqual(["^/api/v1/hmrc/vat/payment.*"]);
    expect(payment.environments).toContain("ci");
    expect(payment.environments).not.toContain("prod");
  });

  it("self-employed stays out of prod until examined on ci", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "self-employed");
    expect(activity.environments).toContain("ci");
    expect(activity.environments).not.toContain("prod");
  });

  it("company-reports is a default-bundle activity whose paths are the report route and the reports page", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "company-reports");
    expect(activity).toMatchObject({ bundles: ["default"], display: "on-entitlement", metered: false });
    expect(activity.environments).toContain("prod");
    const matches = (path) => activity.paths.some((pattern) => new RegExp(pattern).test(path));
    expect(matches("/api/v1/companies-house/company/00000001/reports/filings")).toBe(true);
    expect(matches("/companies-house/company/00000001/reports")).toBe(true);
    expect(matches("/companies-house/company/00000001/reports/people")).toBe(true);
    expect(matches("/api/v1/companies-house/company/00000001/officers")).toBe(false);
  });

  it("due-list is a default-bundle activity whose paths are the due list API and not its page", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "due-list");
    expect(activity).toMatchObject({ bundles: ["default"], display: "on-entitlement", metered: false });
    expect(activity.environments).toEqual(["local", "test", "simulator", "proxy", "ci", "prod"]);
    expect(activity.paths).toEqual(["^/api/v1/due-list.*", "^/api/v1/public/due-calendar/[^/]+$"]);
    const matches = (path) => activity.paths.some((pattern) => new RegExp(pattern).test(path));
    expect(matches("/api/v1/due-list")).toBe(true);
    expect(matches("/api/v1/due-list/businesses/b1")).toBe(true);
    expect(matches("/api/v1/due-list/rows")).toBe(true);
    expect(matches("/api/v1/due-list/calendar-feed")).toBe(true);
    expect(matches("/due.html")).toBe(false);
  });

  it("company-lookup should be available in prod alongside the register filings", () => {
    const catalog = parseCatalog(tomlText);
    const activity = catalog.activities.find((a) => a.id === "company-lookup");
    expect(activity.environments).toContain("prod");
  });
});

describe("productCatalog aggregation", () => {
  const fixture = `
[[bundles]]
id = "part"

[[bundles]]
id = "whole"
includes = ["part"]

[[activities]]
id = "uses-part"
bundles = ["part"]

[[activities]]
id = "uses-whole"
bundles = ["whole"]
`;

  it("parseCatalog gives an aggregate the activities of its parts", () => {
    const catalog = parseCatalog(fixture);
    expect(bundlesForActivity(catalog, "uses-part")).toEqual(["part", "whole"]);
    expect(bundlesForActivity(catalog, "uses-whole")).toEqual(["whole"]);
    expect(isActivityAvailable(catalog, "uses-part", "whole")).toBe(true);
  });
});

describe("sumTokensRemaining with a lapsed bundle", () => {
  it("counts the tokens of bundles still running and none of a bundle whose expiry has passed", async () => {
    const { sumTokensRemaining, isLapsedBundle } = await import("@app/services/productCatalog.js");
    const lapsed = { bundleId: "day-guest", tokensGranted: 3, tokensConsumed: 2, expiry: "2020-01-01T00:00:00.000Z" };
    const running = { bundleId: "resident-pro", tokensGranted: 100, tokensConsumed: 12 };
    const later = { bundleId: "invited-guest", tokensGranted: 3, tokensConsumed: 0, expiry: "2999-01-01T00:00:00.000Z" };

    expect(sumTokensRemaining([lapsed, running, later])).toBe(91);
    expect(isLapsedBundle(lapsed)).toBe(true);
    expect(isLapsedBundle(running)).toBe(false);
    expect(isLapsedBundle(later)).toBe(false);
  });
});
