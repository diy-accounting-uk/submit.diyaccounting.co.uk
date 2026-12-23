// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseAggregateReport, REPORT_MAX_MARKUP } from "@app/lib/dmarcReport.js";
import { openReportParser } from "@app/lib/dmarcReportProcess.js";

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "dmarc-aggregate");
const xml = readFileSync(path.join(fixturesDir, "google-2026-12-03-all-pass.xml"), "utf8");
// As much markup as a report may hold, with text beside each element.
const largest = `<feedback>${"x<a/>".repeat(REPORT_MAX_MARKUP - 2)}</feedback>`;

describe("dmarcReportProcess", () => {
  let parser;
  afterEach(() => parser.close());

  it("answers what parseAggregateReport answers, for one report after another", async () => {
    parser = openReportParser();
    expect(await parser.parse(xml)).toEqual(await parseAggregateReport(xml));
    const reason = await parseAggregateReport("not xml").catch((error) => error.message);
    await expect(parser.parse("not xml")).rejects.toThrow(reason);
    expect((await parser.parse(xml)).reportId).toBe("8597073967254743723");
  });

  it("holds a report with the most markup inside its memory limit", async () => {
    parser = openReportParser();
    await expect(parser.parse(largest)).rejects.toThrow(/not a DMARC aggregate report/);
  });

  it("refuses a report that reaches the memory limit, and reads the next one", async () => {
    parser = openReportParser({ heapLimitMb: 40 });
    await expect(parser.parse(largest)).rejects.toThrow(/The parser stopped/);
    expect((await parser.parse(xml)).reportId).toBe("8597073967254743723");
  });

  it("refuses a report that reaches the time limit", async () => {
    parser = openReportParser({ timeLimitMs: 1 });
    await expect(parser.parse(xml)).rejects.toThrow(/longer than 1 ms/);
  });
});
