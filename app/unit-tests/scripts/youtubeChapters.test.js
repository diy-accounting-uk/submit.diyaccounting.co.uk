// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/youtubeChapters.test.js

import { describe, test, expect } from "vitest";
import { parseChaptersArgs, CHAPTERS_USAGE } from "../../../scripts/youtube-chapters.mjs";

describe("parseChaptersArgs", () => {
  test("defaults to a run that writes", () => {
    expect(parseChaptersArgs([])).toEqual({ check: false, help: false });
  });
  test("reads --check", () => {
    expect(parseChaptersArgs(["--check"]).check).toBe(true);
  });
  test("reads --help", () => {
    expect(parseChaptersArgs(["--help"]).help).toBe(true);
  });
  test("refuses an option it does not know, naming it, with the usage", () => {
    expect(() => parseChaptersArgs(["--dry-run"])).toThrow(/^Unknown option: --dry-run\n/);
    expect(() => parseChaptersArgs(["--dry-run"])).toThrow(CHAPTERS_USAGE);
  });
});
