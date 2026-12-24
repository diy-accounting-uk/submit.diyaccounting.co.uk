// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/next-form.test.js

import { describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parse } from "smol-toml";
import { bundlesOpenForm, formPathFrom, isBookList, namesOfBundlesThatOpen } from "../public/lib/next-form.js";

const catalogue = parse(fs.readFileSync(path.join(process.cwd(), "web/public/submit.catalogue.toml"), "utf8"));
const name = (bundle) => bundle.name;

describe("the bundles that open a form", () => {
  test.each(["fileMicroEntityAccounts", "fileSmallCompanyAccounts"])("%s: the company bundle and the bundles that include it", (page) => {
    expect(namesOfBundlesThatOpen(catalogue, `/companies-house/${page}.html`, name)).toEqual([
      "Resident Ltd",
      "Resident Pro",
      "Resident Tax Agent",
    ]);
    expect(namesOfBundlesThatOpen(catalogue, `/cy/companies-house/${page}.html`, name)).toHaveLength(3);
  });

  test("the VAT form names the day pass, and no bundle that needs an invitation", () => {
    const names = namesOfBundlesThatOpen(catalogue, "/hmrc/vat/submitVat.html", name);
    expect(names).toContain("Day pass");
    expect(names).not.toContain("Operator");
    expect(names).not.toContain("Resident Guest");
  });

  test.each(["/accounting/", "/accounting/index.html", "/cy/accounting/", "/cy/accounting/index.html"])(
    "the list of DIYA-GL books at %s: Resident Pro and what includes it",
    (path) => {
      expect(isBookList(path)).toBe(true);
      expect(formPathFrom(path, catalogue)).toBe(path);
      expect(bundlesOpenForm(catalogue, path, [{ bundleId: "resident-pro" }])).toBe(true);
      expect(bundlesOpenForm(catalogue, path, [{ bundleId: "resident-vat" }])).toBe(false);
    },
  );

  test.each(["//evil.example/accounting/", "https://evil.example/accounting/", "/accounting/se.html", "/accounting/?open=1"])(
    "%s is not the list",
    (path) => {
      expect(isBookList(path)).toBe(false);
      expect(formPathFrom(path, catalogue)).toBe("");
    },
  );

  test("a path that the catalogue does not list names none", () => {
    expect(namesOfBundlesThatOpen(catalogue, "/guide.html", name)).toEqual([]);
    expect(bundlesOpenForm(catalogue, "/guide.html", [{ bundleId: "resident-pro" }])).toBe(false);
  });
});
