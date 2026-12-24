// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// mtd-start-tools.test.js -- mtd_start_date's rules agree with the tax-sources files and the calendar,
// and its answers hold the date, the source and the link, and no claim about sending anything to HMRC.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import { BUSINESS_TYPES, TAX_YEARS, mtdStartDate } from "../lib/mtd-start-tools.js";
import { buildMtdStartData, renderMtdStartData } from "../../scripts/build-mtd-start-data.mjs";
import { formatIsoDate, loadSources } from "../../scripts/tax-sources.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CALENDAR = "https://submit.diyaccounting.co.uk/mtd-calendar.html";
const calendarHtml = readFileSync(join(ROOT, "web", "public", "mtd-calendar.html"), "utf8");

const startOf = (businessType, qualifyingIncome, taxYear) =>
  mtdStartDate({ anonymous: false }, { businessType, qualifyingIncome, taxYear });

const everyAnswer = () => [
  ...["sole-trader", "landlord", "sole-trader-and-landlord"].flatMap((type) =>
    TAX_YEARS.flatMap((taxYear) => [0, 25_000, 90_000].map((income) => startOf(type, income, taxYear))),
  ),
  startOf("partnership"),
  startOf("limited-company"),
];

describe("the rules mtd_start_date answers from", () => {
  it("are committed as the build makes them from the tax-sources files", async () => {
    expect(readFileSync(join(ROOT, "mcp", "lib", "mtd-start-data.json"), "utf8")).toBe(await renderMtdStartData());
  });

  it.each(buildMtdStartData().thresholds.map((threshold) => [threshold.taxYear, threshold]))(
    "for %s are the figure, year and date in the source's words, with an entry on the calendar",
    (_taxYear, { over, taxYear, startDate, calendarAnchor }) => {
      const source = loadSources().find(({ name }) => name === `itsa-mtd-over-${over / 1000}k`);
      const words = `£${over.toLocaleString("en-GB")} for the ${taxYear.slice(0, 4)} to 20${taxYear.slice(5)} tax year, `;
      expect(source.quote).toContain(words);
      expect(source.quote.split(words)[1]).toContain(`from ${formatIsoDate(startDate)}`);
      expect(calendarHtml).toContain(`id="${calendarAnchor}"`);
    },
  );

  it("are refused when a source's words no longer hold the date", () => {
    const changed = loadSources().map((source) =>
      source.name === "itsa-mtd-over-30k" ? { ...source, quote: source.quote.replace("6 April 2027", "6 April 2029") } : source,
    );
    expect(() => buildMtdStartData(changed)).toThrow("itsa-mtd-over-30k: the quote gives no figure that starts on 6 April 2027");
  });
});

describe("mtd_start_date", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["2024-25", 50_000.01, "2026-04-06", "itsa-mtd-over-50k-2026-04"],
    ["2025-26", 30_001, "2027-04-06", "itsa-mtd-over-30k-2027-04"],
    ["2026-27", 20_001, "2028-04-06", "itsa-mtd-over-20k-2028-04"],
  ])("answers the date for income over the figure of %s", (taxYear, income, startDate, anchor) => {
    const answer = startOf("sole-trader", income, taxYear);
    expect(answer.startDate).toBe(startDate);
    expect(answer.answer).toContain(`from ${formatIsoDate(startDate)}`);
    expect(answer.calendar).toBe(`${CALENDAR}#${anchor}`);
    expect(answer.source).toEqual({
      title: "Find out if and when you need to use Making Tax Digital for Income Tax",
      url: "https://www.gov.uk/guidance/find-out-if-and-when-you-need-to-use-making-tax-digital-for-income-tax",
      retrieved: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it("answers no date for income at the figure, and names the next year's figure and date", () => {
    const answer = startOf("landlord", 50_000, "2024-25");
    expect(answer.startDate).toBeNull();
    expect(answer.answer).toBe(
      "Qualifying income at or under £50,000 in the 2024 to 2025 tax year sets no start date. " +
        "The next figure is qualifying income over £30,000 in the 2025 to 2026 tax year, which starts on 6 April 2027.",
    );
    expect(answer.calendar).toBe(`${CALENDAR}#itsa-mtd-over-30k-2027-04`);
  });

  it("answers no next figure after the last year's", () => {
    const answer = startOf("landlord", 20_000, "2026-27");
    expect(answer.startDate).toBeNull();
    expect(answer.answer).toMatch(/HMRC's guidance gives no lower figure\.$/);
  });

  it("says that an earlier year's income over its own figure starts earlier", () => {
    expect(startOf("sole-trader", 60_000, "2024-25")).not.toHaveProperty("earlierYears");
    expect(startOf("sole-trader", 60_000, "2025-26").earlierYears).toBe(
      "Qualifying income over £50,000 in the 2024 to 2025 tax year starts earlier, on 6 April 2026.",
    );
    expect(startOf("sole-trader", 60_000, "2026-27").earlierYears).toMatch(/£50,000.*6 April 2026\. .*£30,000.*6 April 2027\./);
  });

  it("says that both kinds of income are added together to a sole trader who is a landlord", () => {
    expect(startOf("sole-trader-and-landlord", 52_000, "2024-25").combinedIncome.text).toMatch(/added together/);
    expect(startOf("landlord", 52_000, "2024-25")).not.toHaveProperty("combinedIncome");
  });

  it("answers a partnership and a limited company with no income", () => {
    expect(startOf("partnership")).toMatchObject({
      startDate: null,
      answer: "Partnerships will use Making Tax Digital for Income Tax. HMRC has not set the date.",
      calendar: `${CALENDAR}#itsa-mtd-partnerships-date-unset`,
    });
    expect(calendarHtml).toContain('id="itsa-mtd-partnerships-date-unset"');
    expect(startOf("limited-company")).toMatchObject({ startDate: null, calendar: CALENDAR });
    expect(startOf("limited-company").answer).toContain("is for sole traders and landlords");
  });

  it("links HMRC's exemptions with every answer to a sole trader or landlord", () => {
    expect(startOf("sole-trader", 1, "2024-25").exemptions.source.url).toBe(
      "https://www.gov.uk/guidance/find-out-if-you-can-get-an-exemption-from-making-tax-digital-for-income-tax",
    );
  });

  it("ends with the calendar for a caller with no sign-in, and with nothing more for one who has signed in", () => {
    const params = { businessType: "partnership" };
    const answer = mtdStartDate({ anonymous: true }, params);
    expect(Object.keys(answer).at(-1)).toBe("next");
    expect(answer.next).toEqual({ text: "See every Making Tax Digital date on the calendar.", url: CALENDAR });
    expect(mtdStartDate({ anonymous: false }, params)).not.toHaveProperty("next");
  });

  it("asks for what it needs", () => {
    expect(() => startOf("charity")).toThrow(`businessType must be one of ${BUSINESS_TYPES.join(", ")}`);
    expect(() => startOf("landlord", 1000)).toThrow("taxYear must be one of 2024-25, 2025-26, 2026-27");
    expect(() => startOf("landlord", undefined, "2025-26")).toThrow(/^qualifyingIncome must be/);
    expect(() => startOf("landlord", -1, "2025-26")).toThrow(/^qualifyingIncome must be/);
  });

  it("claims no Income Tax filing, repeats no income and calls nothing", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const answer of everyAnswer()) {
      const text = JSON.stringify(answer);
      expect(text).not.toMatch(/\b(we|you can|DIY Accounting Submit)\b[^."]*\b(file|files|send|sends|submit)\b/i);
      expect(text).not.toMatch(/quarterly update/i);
    }
    expect(JSON.stringify(startOf("sole-trader", 43_210, "2025-26"))).not.toMatch(/43,?210/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
