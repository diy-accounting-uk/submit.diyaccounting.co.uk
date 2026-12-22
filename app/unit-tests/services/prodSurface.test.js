// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { loadCatalogFromRoot, isActivityListedInEnvironment, isBundleListedInEnvironment } from "../../services/productCatalog.js";

const catalog = loadCatalogFromRoot();
const activity = (id) => catalog.activities.find((candidate) => candidate.id === id);
const bundle = (id) => catalog.bundles.find((candidate) => candidate.id === id);

describe("what the catalogue lists in each environment", () => {
  test.each([
    "practice",
    "diya-gl-storage",
    "self-employed",
    "file-psc-verification-statement",
    "vat-payment",
    "self-employed-account",
    "itsa-payment",
  ])("%s is listed in ci and not in prod", (id) => {
    expect(isActivityListedInEnvironment(activity(id), "ci")).toBe(true);
    expect(isActivityListedInEnvironment(activity(id), "prod")).toBe(false);
  });

  test.each([
    "file-company-tax-return",
    "file-company-tax-return-with-accounts",
    "file-revised-accounts",
    "due-list",
    "company-reports",
    "download-spreadsheets",
  ])("%s is listed in ci and in prod", (id) => {
    expect(isActivityListedInEnvironment(activity(id), "ci")).toBe(true);
    expect(isActivityListedInEnvironment(activity(id), "prod")).toBe(true);
  });

  test("the HMRC Assist check on a VAT return is listed in the simulator and in no environment that calls HMRC", () => {
    const assist = activity("vat-assist-check");
    expect(isActivityListedInEnvironment(assist, "simulator")).toBe(true);
    for (const environmentName of ["proxy", "ci", "prod"]) {
      expect(isActivityListedInEnvironment(assist, environmentName), environmentName).toBe(false);
      expect(assist.previewEnvironments).not.toContain(environmentName);
    }
  });

  test("no activity names an environment outside its environments list", () => {
    for (const entry of catalog.activities) expect(entry).not.toHaveProperty("operatorPreviewEnvironments");
  });

  test("the MCP harness is listed in prod for the operator bundle only, and shown in no menu", () => {
    const harness = activity("mcp-harness");
    expect(isActivityListedInEnvironment(harness, "prod")).toBe(true);
    expect(harness.bundles).toEqual(["operator"]);
    expect(harness.display).toBe("never");
  });

  test.each(["practice", "diya-gl-storage"])("%s is listed in the simulator", (id) => {
    expect(isActivityListedInEnvironment(activity(id), "simulator")).toBe(true);
  });

  test.each([
    "submit-vat",
    "vat-obligations",
    "vat-liabilities",
    "company-lookup",
    "generate-pass-digital",
    "file-micro-entity-accounts",
    "file-small-company-accounts",
    "file-confirmation-statement",
  ])("%s stays listed in prod", (id) => {
    expect(isActivityListedInEnvironment(activity(id), "prod")).toBe(true);
  });

  test("the resident-tax-agent bundle is listed in ci and not in prod", () => {
    expect(isBundleListedInEnvironment(bundle("resident-tax-agent"), "ci")).toBe(true);
    expect(isBundleListedInEnvironment(bundle("resident-tax-agent"), "prod")).toBe(false);
  });

  test("the other subscription bundles are listed in prod", () => {
    for (const id of ["resident-vat", "resident-ltd", "resident-pro"]) {
      expect(isBundleListedInEnvironment(bundle(id), "prod")).toBe(true);
    }
    expect(isBundleListedInEnvironment(bundle("day-guest"), "prod")).toBe(true);
  });
});
