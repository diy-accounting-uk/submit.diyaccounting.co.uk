// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/accessibilityStatement.test.js
//
// The automated tests the accessibility statement names run over the pages it says they do.

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";

function read(file) {
  return readFileSync(file, "utf8");
}

const statement = read("web/public/accessibility.html")
  .replace(/<[^>]*>/g, " ")
  .replace(/\s+/g, " ");

describe("the accessibility statement", () => {
  test("says Lighthouse runs on every sitemap page, as the compliance run's Lighthouse job does", () => {
    const lighthouseJob = read(".github/workflows/compliance.yml").split("accessibility-lighthouse:")[1].split("\n  penetration-")[0];
    expect(lighthouseJob).toContain("npm run accessibility:lighthouse-multi-");
    expect(read("scripts/lighthouse-multi.js")).toContain("Sitemap to read URLs from (default: web/public/sitemap.xml)");
    expect(statement).toContain("and Lighthouse on every page in the sitemap.");
  });
});
