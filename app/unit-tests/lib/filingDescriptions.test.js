// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { registerDescription, DESCRIPTIONS_SCRIPT } from "@app/lib/filingDescriptions.js";

// The browser's map and renderer, as the company drill-down runs them.
function browserWords() {
  const context = vm.createContext({ window: {} });
  for (const script of [DESCRIPTIONS_SCRIPT, "web/public/lib/company/filing-description.js"]) {
    vm.runInContext(readFileSync(script, "utf8"), context);
  }
  return context.window;
}

describe("lib/filingDescriptions", () => {
  test("names a filing in the register's words, its dates in the caller's form", () => {
    const filing = { description: "accounts-with-accounts-type-micro-entity", descriptionValues: { made_up_date: "2026-03-31" } };

    expect(registerDescription(filing, (date) => `on ${date}`)).toBe("Micro company accounts made up to on 2026-03-31");
  });

  test("answers null for a filing with no description, or one the enumeration does not hold", () => {
    expect(registerDescription({}, String)).toBeNull();
    expect(registerDescription({ description: "not-a-description-key" }, String)).toBeNull();
  });

  test("gives the words the company drill-down gives for every description the register holds", () => {
    const { filingHistoryDescriptions, companiesHouseWords } = browserWords();
    const formatDate = (date) => `[${date}]`;
    const descriptionValues = { made_up_date: "2026-03-31", officer_name: "A Person", date: "2026-01-02", form_attached: "LIQ01" };
    const keys = Object.keys(filingHistoryDescriptions);

    expect(keys.length).toBeGreaterThan(1000);
    for (const description of keys) {
      const filing = { description, descriptionValues };
      expect(registerDescription(filing, formatDate)).toBe(companiesHouseWords.registerDescription(filing, formatDate));
    }
  });

  test("the Lambda image holds the map it reads", () => {
    expect(readFileSync("Dockerfile", "utf8")).toContain(`COPY ${DESCRIPTIONS_SCRIPT} ${DESCRIPTIONS_SCRIPT}`);
  });
});
