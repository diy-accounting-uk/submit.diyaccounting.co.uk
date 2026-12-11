// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { readFileSync } from "node:fs";

import { describe, expect, test } from "vitest";

import {
  OUTPUT_PATH,
  bookFormat,
  buildHelpIndex,
  guideEntries,
  knowledgeBaseEntries,
  pageEntries,
  specificationEntries,
  summaryOf,
  textOf,
} from "../../../scripts/build-mcp-help-index.mjs";

describe("the hosted connector's help index", () => {
  test("the committed index is what the build makes from the guide, the pages and the diya-gl package today", async () => {
    expect(await buildHelpIndex()).toBe(readFileSync(OUTPUT_PATH, "utf8"));
  });

  test("a guide journey gives its title with its note in brackets, its group, its captions as the summary and its address", () => {
    const html = `
      <section class="guide-group"><h2>VAT</h2>
        <details class="guide-journey" id="vat-from-books">
          <summary>How to fill in a VAT return from a DIYA-GL book<span class="guide-journey-note">sandbox</span></summary>
          <ol><li class="guide-step"><div><h3 class="guide-step-title">Drop your book</h3></div>
            <p class="guide-caption">Drop the DIYA-GL book on the page.</p></li></ol>
        </details>
      </section>`;
    expect(guideEntries(html)).toEqual([
      {
        source: "Submit guide",
        title: "How to fill in a VAT return from a DIYA-GL book (sandbox)",
        section: "VAT",
        summary: "Drop the DIYA-GL book on the page.",
        url: "https://submit.diyaccounting.co.uk/guide.html#vat-from-books",
        text: "VAT Drop your book Drop the DIYA-GL book on the page.",
      },
    ]);
  });

  test("a page gives one entry per heading, addressed by the heading's id when it has one", () => {
    const html = `<title>MTD calendar - DIY Accounting Submit</title><main>
      <h2 id="dates">Dates</h2><p>The dates a return is due.</p><script>ignored()</script>
      <h2>No date yet</h2><p>Some dates are not set.</p></main>`;
    expect(pageEntries(html, "mtd-calendar.html").map(({ title, url, summary }) => ({ title, url, summary }))).toEqual([
      {
        title: "MTD calendar: Dates",
        url: "https://submit.diyaccounting.co.uk/mtd-calendar.html#dates",
        summary: "The dates a return is due.",
      },
      {
        title: "MTD calendar: No date yet",
        url: "https://submit.diyaccounting.co.uk/mtd-calendar.html",
        summary: "Some dates are not set.",
      },
    ]);
  });

  test("a knowledge base article gives its question, description and address on the spreadsheets site", () => {
    const tomlText = `[[article]]
id = "cash-accounting-scheme"
category = "vat"
question = "Cash Accounting Scheme"
description = "How the cash accounting scheme works."
keywords = ["cash accounting"]
priority = 5
`;
    expect(knowledgeBaseEntries(tomlText)).toEqual([
      {
        source: "diya-gl knowledge base",
        title: "Cash Accounting Scheme",
        section: "vat",
        summary: "How the cash accounting scheme works.",
        url: "https://spreadsheets.diyaccounting.co.uk/articles/cash-accounting-scheme.html",
        text: "vat cash accounting",
      },
    ]);
  });

  test("a specification section gives its heading, its first paragraph as the summary and the specification's address", () => {
    const markdown = `## 29. Portable History

A book's saved versions move as one versions file. The \`diya-gl history\` command turns it into a \`.diya-gl-history/\` folder.

| Field | Value |
| --- | --- |
| \`format\` | \`"diya-gl-history"\` |

## 30. The Import Log

\`diya-gl:importLog\` records each statement read into book.toml, one entry per import:

\`\`\`toml
importID = "IMP-0001"
\`\`\`

### 30.1 Source connectors

A source connector reads records from a service.
`;
    expect(specificationEntries(markdown, ["The Import Log", "Source connectors"])).toEqual([
      {
        source: "DIYA-GL book format",
        title: "DIYA-GL book format: The Import Log",
        section: "DIYA-GL book format",
        summary: "diya-gl:importLog records each statement read into book.toml, one entry per import:",
        url: "https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-docs.md",
        text: "diya-gl:importLog records each statement read into book.toml, one entry per import:",
      },
      {
        source: "DIYA-GL book format",
        title: "DIYA-GL book format: Source connectors",
        section: "DIYA-GL book format",
        summary: "A source connector reads records from a service.",
        url: "https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-docs.md",
        text: "A source connector reads records from a service.",
      },
    ]);
    expect(specificationEntries(markdown, ["Portable History"])[0].summary).toBe(
      "A book's saved versions move as one versions file. The diya-gl history command turns it into a .diya-gl-history/ folder.",
    );
    expect(() => specificationEntries(markdown, ["Provisional Lines"])).toThrow(/no section headed "Provisional Lines"/);
  });

  test("a section is found by its heading whatever number a release gives it", () => {
    const markdown = "## 32. Month-End Checks\n\nThe month-end check names each difference.\n\n## 36. Packs\n\nA pack is a zip.\n";
    const renumbered = markdown.replace("## 32.", "## 36.").replace("## 36. Packs", "## 32. Packs");
    for (const text of [markdown, renumbered]) {
      expect(specificationEntries(text, ["Month-End Checks"])[0]).toMatchObject({
        title: "DIYA-GL book format: Month-End Checks",
        summary: "The month-end check names each difference.",
      });
    }
  });

  test("a book format table names its specification section with the number the specification gives it now", () => {
    const tableKeys = { "diya-gl:importLog": {}, "diya-gl:history": {}, "partners": {} };
    const linesKeys = { "diya-gl:provisional": {}, "diya-gl:documents": {} };
    const headings = [
      "The Import Log",
      "Provisional Lines",
      "Source Documents",
      "The Audit History, Period Closes and Approvals",
      "Partnerships and LLPs",
    ];
    const markdown = headings.map((heading, index) => `## ${40 + index}. ${heading}\n\nText.\n`).join("\n");
    const format = bookFormat({ properties: tableKeys }, { properties: linesKeys }, "9.9.9", markdown);
    expect(format.tables.find((table) => table.name === "import log").section).toBe("40. The Import Log");
    expect(format.tables.find((table) => table.name === "partners register").section).toBe("44. Partnerships and LLPs");
    expect(() => bookFormat({ properties: tableKeys }, { properties: linesKeys }, "9.9.9", "## 1. Other\n\nText.\n")).toThrow(
      /no section headed "The Import Log"/,
    );
  });

  test("text loses its tags and reads its entities, and a summary keeps whole sentences up to about two lines", () => {
    expect(textOf("<p>Tax &amp; VAT<br>&pound;90,000</p>")).toBe("Tax & VAT £90,000");
    const long = "One sentence here. ".repeat(30).trim();
    const summary = summaryOf(long);
    expect(summary.length).toBeLessThanOrEqual(240);
    expect(summary.endsWith(".")).toBe(true);
  });
});
