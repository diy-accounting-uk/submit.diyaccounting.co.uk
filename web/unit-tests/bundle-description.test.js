// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/bundle-description.test.js

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parse } from "smol-toml";
import { bundleDescription } from "../public/lib/bundle-description.js";
import { filingFeeText } from "../public/lib/services/catalog-service.js";

const catalogue = parse(fs.readFileSync(path.join(process.cwd(), "web/public/submit.catalogue.toml"), "utf8"));
const sold = catalogue.bundles.filter(({ allocation }) => allocation === "on-subscription");
const asked = vi.fn();

beforeEach(() => {
  vi.stubGlobal("window", { formatGbp: (pounds) => `£${pounds.toFixed(2)}` });
  vi.stubGlobal("siteText", (id, english, values) => {
    asked(id);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => values[name]);
  });
  asked.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe("what a bundle's card says", () => {
  test.each(sold.map((bundle) => [bundle.id, bundle]))("%s: the catalogue's own words, which have a translation", (id, bundle) => {
    expect(bundleDescription(bundle)).toBe(bundle.description);
    expect(asked).toHaveBeenCalledWith(`bundles.description-${id}`);
  });

  test("Resident Ltd names the confirmation statement's fee, as the catalogue charges it", () => {
    const statement = catalogue.activities.find(({ id }) => id === "file-confirmation-statement");
    const residentLtd = sold.find(({ id }) => id === "resident-ltd");
    expect(bundleDescription(residentLtd)).toContain(`A confirmation statement has its own fee of up to ${filingFeeText(statement)}.`);
  });

  test("the price is the one it sells at, in a description with no translation too", () => {
    const prices = [
      { interval: "year", amount: 5000 },
      { interval: "month", amount: 500 },
    ];
    const description = "Something new. £1.00/yr / £0.10/mo, cancel anytime.";
    expect(bundleDescription({ description, prices })).toBe("Something new. £50.00/yr / £5.00/mo, cancel anytime.");
  });

  test("a bundle with no price or no description keeps what it has", () => {
    expect(bundleDescription({ description: "One day of filing." })).toBe("One day of filing.");
    expect(bundleDescription({})).toBe("");
  });
});
