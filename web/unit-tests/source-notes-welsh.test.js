// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/source-notes-welsh.test.js
// With the Welsh choice, every note on how a figure differs from the spreadsheet's reads in Welsh.

import { afterEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

const welshText = {};
new Function("window", fs.readFileSync(path.join(process.cwd(), "web/public/lib/welsh-text.js"), "utf-8"))(welshText);

function notesIn(value, seen = new Set()) {
  if (!value || typeof value !== "object" || seen.has(value)) return [];
  seen.add(value);
  return Object.entries(value).flatMap(([key, inner]) => (key === "differenceNote" ? [inner] : notesIn(inner, seen)));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the notes under a figure's cells in the spreadsheets", () => {
  test.each([
    ["ct600-fields.js", 30],
    ["company-accounts-fields.js", 30],
    ["accounts-page-lines.js", 1],
  ])("%s", async (file, atLeast) => {
    const given = new Set();
    vi.stubGlobal("siteText", (id) => {
      const text = welshText.WELSH_TEXT[id];
      if (text) given.add(text);
      return text ?? `no Welsh for ${id}`;
    });
    vi.resetModules();
    const notes = notesIn({ ...(await import(`../public/lib/${file}`)) });
    expect(notes.length).toBeGreaterThanOrEqual(atLeast);
    expect(notes.filter((note) => !given.has(note))).toEqual([]);
  });
});
