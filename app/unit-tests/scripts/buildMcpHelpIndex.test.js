// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { readFileSync } from "node:fs";

import { describe, expect, test } from "vitest";

import {
  COURSE_INDEX_URL,
  KNOWLEDGE_BASE_URL,
  MANUAL_INDEX_URLS,
  OUTPUT_PATH,
  REFERENCES_URL,
  bookFormat,
  buildHelpIndex,
  courseEntries,
  guideEntries,
  knowledgeBaseEntries,
  manualEntries,
  pageEntries,
  publishedEntries,
  referenceSources,
  specificationEntries,
  summaryOf,
  textOf,
} from "../../../scripts/build-mcp-help-index.mjs";

const REFERENCES_TOML = `
[[reference]]
id = "REF199"
claim = "Approved mileage allowance payment for cars and vans is 55 pence per mile"
category = "mileage-allowances"

[[reference.source]]
id = "SRC-GOVUK-MILEAGE-RATES"
url = "https://www.gov.uk/government/publications/rates-and-allowances-travel-mileage-and-fuel-allowances"
title = "Travel -- mileage and fuel rates and allowances"
publisher = "GOV.UK / HM Revenue & Customs"
`;

const STOCK_SECTION = {
  anchor: "bst-stock",
  url: "https://spreadsheets.diyaccounting.co.uk/guides/bst.html#bst-stock",
  title: "Stock",
  level: 2,
  text: "Enter the value of the stock held on the last day in PurchasesStock!D30. Value stock at what it cost you.",
  sheets: ["PurchasesStock"],
  cells: ["PurchasesStock!D5", "PurchasesStock!D30"],
  references: [],
  videos: ["dQw4w9WgXcQ"],
};

const MILEAGE_SECTION = {
  anchor: "bst-mileage",
  url: "https://spreadsheets.diyaccounting.co.uk/guides/bst.html#bst-mileage",
  title: "Mileage",
  level: 2,
  text: "Claim business miles at the approved rate.",
  sheets: [],
  cells: [],
  references: ["REF199"],
  videos: [],
};

const BST_SIDECAR = {
  product: "bst",
  title: "DIY Accounting Basic Sole Trader User Guide",
  url: "https://spreadsheets.diyaccounting.co.uk/guides/bst.html",
  sections: [STOCK_SECTION, MILEAGE_SECTION],
};

const COURSE_SIDECAR = {
  product: "bookkeeping",
  title: "Bookkeeping, mapped to AAT learning outcomes",
  url: "https://spreadsheets.diyaccounting.co.uk/courses/h-618-3583.html",
  pages: [],
  sections: [
    {
      anchor: "introduction-to-bookkeeping-1",
      url: "https://spreadsheets.diyaccounting.co.uk/courses/h-618-3583.html#introduction-to-bookkeeping-1",
      title: "Introduction to Bookkeeping, learning outcome 1: Set up bookkeeping systems",
      level: 2,
      text: "A bookkeeping system starts with the business's details and a chart of accounts.",
      manual: ["https://spreadsheets.diyaccounting.co.uk/guides/bst.html#bst-business-details"],
      sheets: [],
      cells: [],
      references: [],
      videos: [],
    },
  ],
};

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
    expect(format.specification).toBe("https://diy-accounting-uk.github.io/spreadsheets.diyaccounting.co.uk/spec.html");
    expect(format.tables.find((table) => table.name === "import log").section).toBe("40. The Import Log");
    expect(format.tables.find((table) => table.name === "partners register").section).toBe("44. Partnerships and LLPs");
    expect(() => bookFormat({ properties: tableKeys }, { properties: linesKeys }, "9.9.9", "## 1. Other\n\nText.\n")).toThrow(
      /no section headed "The Import Log"/,
    );
  });

  test("a manual section gives the manual's name, its anchor address, its sheets and cells, and its videos' addresses", () => {
    expect(manualEntries(BST_SIDECAR, referenceSources(REFERENCES_TOML))[0]).toEqual({
      source: "DIY Accounting manual",
      title: "Basic Sole Trader User Guide: Stock",
      section: "Basic Sole Trader User Guide",
      summary: "Enter the value of the stock held on the last day in PurchasesStock!D30. Value stock at what it cost you.",
      url: "https://spreadsheets.diyaccounting.co.uk/guides/bst.html#bst-stock",
      text: STOCK_SECTION.text,
      sheets: ["PurchasesStock"],
      cells: ["PurchasesStock!D5", "PurchasesStock!D30"],
      videos: ["https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    });
  });

  test("a manual section's cited reference becomes its claim and the title and address of each source", () => {
    expect(manualEntries(BST_SIDECAR, referenceSources(REFERENCES_TOML))[1].rules).toEqual([
      {
        id: "REF199",
        claim: "Approved mileage allowance payment for cars and vans is 55 pence per mile",
        sources: [
          {
            title: "Travel -- mileage and fuel rates and allowances",
            url: "https://www.gov.uk/government/publications/rates-and-allowances-travel-mileage-and-fuel-allowances",
          },
        ],
      },
    ]);
  });

  test("a manual section citing a reference the references file does not hold stops the build", () => {
    expect(() => manualEntries(BST_SIDECAR, referenceSources(""))).toThrow(/cites REF199/);
  });

  test("a course lesson gives its title, its anchor address and the manual sections it cites", () => {
    expect(courseEntries(COURSE_SIDECAR, referenceSources(REFERENCES_TOML))).toEqual([
      {
        source: "Bookkeeping course",
        title: "Introduction to Bookkeeping, learning outcome 1: Set up bookkeeping systems",
        section: "Bookkeeping, mapped to AAT learning outcomes",
        summary: "A bookkeeping system starts with the business's details and a chart of accounts.",
        url: "https://spreadsheets.diyaccounting.co.uk/courses/h-618-3583.html#introduction-to-bookkeeping-1",
        text: COURSE_SIDECAR.sections[0].text,
        manual: ["https://spreadsheets.diyaccounting.co.uk/guides/bst.html#bst-business-details"],
      },
    ]);
  });

  test("the published entries read the knowledge base, each manual's and the course's sidecar and the references", async () => {
    const read = [];
    const fetchText = async (url) => {
      read.push(url);
      if (url === REFERENCES_URL) return REFERENCES_TOML;
      if (url === KNOWLEDGE_BASE_URL) return "";
      if (url === COURSE_INDEX_URL) return JSON.stringify(COURSE_SIDECAR);
      return JSON.stringify({ ...BST_SIDECAR, sections: [STOCK_SECTION] });
    };
    const entries = await publishedEntries(fetchText);
    expect(new Set(read)).toEqual(new Set([REFERENCES_URL, KNOWLEDGE_BASE_URL, COURSE_INDEX_URL, ...MANUAL_INDEX_URLS]));
    expect(MANUAL_INDEX_URLS).toContain("https://spreadsheets.diyaccounting.co.uk/guides/bst.index.json");
    expect(COURSE_INDEX_URL).toBe("https://spreadsheets.diyaccounting.co.uk/courses/bookkeeping.index.json");
    expect(entries.filter((entry) => entry.source === "DIY Accounting manual")).toHaveLength(MANUAL_INDEX_URLS.length);
    expect(entries.filter((entry) => entry.source === "Bookkeeping course")).toHaveLength(1);
  });

  test("text loses its tags and reads its entities, and a summary keeps whole sentences up to about two lines", () => {
    expect(textOf("<p>Tax &amp; VAT<br>&pound;90,000</p>")).toBe("Tax & VAT £90,000");
    const long = "One sentence here. ".repeat(30).trim();
    const summary = summaryOf(long);
    expect(summary.length).toBeLessThanOrEqual(240);
    expect(summary.endsWith(".")).toBe(true);
  });
});
