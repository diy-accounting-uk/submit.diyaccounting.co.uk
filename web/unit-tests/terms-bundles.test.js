// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/terms-bundles.test.js
//
// The bundles table in terms.html describes each paid bundle prod sells with the words of its
// catalogue description, so the terms and the bundles page name the same filings. Resident SE is
// named only once prod lists it.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import TOML from "@iarna/toml";
import { isBundleListedInEnvironment } from "../../app/services/productCatalog.js";

const catalogue = TOML.parse(fs.readFileSync("web/public/submit.catalogue.toml", "utf8"));
const termsHtml = fs.readFileSync("web/public/terms.html", "utf8");

function whatItGives(bundleName) {
  const row = termsHtml.split("<tr>").find((chunk) => chunk.includes(`<th scope="row">${bundleName}</th>`));
  const cells = [...row.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/\s+/g, " ").trim());
  return cells[2];
}

function descriptionWithoutPrice(description) {
  return description.replace(/\s*£.*cancel anytime\.$/, "").trim();
}

describe("terms.html bundles table", () => {
  const subscriptionBundles = catalogue.bundles.filter((b) => b.allocation === "on-subscription" && b.description);
  const paidBundles = subscriptionBundles.filter((b) => isBundleListedInEnvironment(b, "prod"));

  it("covers at least the three paid bundles", () => {
    expect(paidBundles.length).toBeGreaterThanOrEqual(3);
  });

  for (const bundle of paidBundles) {
    it(`${bundle.name} starts with its catalogue description`, () => {
      expect(whatItGives(bundle.name).startsWith(descriptionWithoutPrice(bundle.description))).toBe(true);
    });
  }

  it("names Resident SE only when prod lists it", () => {
    const residentSe = subscriptionBundles.find((b) => b.id === "resident-se");
    expect(termsHtml.includes("Resident SE")).toBe(isBundleListedInEnvironment(residentSe, "prod"));
  });
});
