// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function htmlFilesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return htmlFilesUnder(path);
    return entry.name.endsWith(".html") ? [path] : [];
  });
}

describe("test reports and developer docs", () => {
  const pages = [...htmlFilesUnder("web/public/docs"), ...htmlFilesUnder("web/public/tests")];

  it("finds the pages under /docs/ and /tests/", () => {
    expect(pages.length).toBeGreaterThan(0);
  });

  for (const page of pages) {
    it(`${page} asks search engines not to index it`, () => {
      expect(readFileSync(page, "utf8")).toMatch(/<meta name="robots" content="noindex"\s*\/?>/);
    });
  }
});
