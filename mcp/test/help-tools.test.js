// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createSession } from "../lib/book-tools.js";
import { bookFormat, findHelp, MAX_MATCHES, queryTerms } from "../lib/help-tools.js";
import { HOSTED_OVERRIDES, hostedToolNames } from "../lib/hosted-tools.js";
import { handleMcpRequest } from "../lib/http.js";
import { lookUpRule } from "../lib/rules-tools.js";
import { TOOLS } from "../lib/server.js";

const index = JSON.parse(readFileSync(new URL("../lib/help-index.json", import.meta.url), "utf8"));

describe("find_help", () => {
  it("finds a Submit guide journey for a question about a filing, with its summary and address", () => {
    const { matches } = findHelp(createSession(), { query: "How do I submit a VAT return?" });
    expect(matches[0]).toEqual({
      source: "Submit guide",
      title: "Submit a VAT return online, Making Tax Digital, HMRC",
      summary: expect.stringMatching(/\S/),
      url: "https://submit.diyaccounting.co.uk/guide.html#submit-return",
    });
  });

  it("finds a diya-gl knowledge base article, with its address on the spreadsheets site", () => {
    const { matches } = findHelp(createSession(), { query: "accounting period over 12 months", source: "knowledge-base" });
    expect(matches[0]).toMatchObject({
      source: "diya-gl knowledge base",
      title: "Accounting Period Over 12 Months",
      url: "https://spreadsheets.diyaccounting.co.uk/articles/accounting-period-over12-months.html",
    });
    expect(matches.every((match) => match.source === "diya-gl knowledge base")).toBe(true);
  });

  it("finds a section of the MCP page by the heading's own address", () => {
    const { matches } = findHelp(createSession(), { query: "what do I need first", source: "guide" });
    expect(matches.map((match) => match.url)).toContain("https://submit.diyaccounting.co.uk/mcp.html#what-you-need");
  });

  it("answers five matches unless asked for another number, and never more than ten", () => {
    expect(findHelp(createSession(), { query: "VAT" }).matches).toHaveLength(5);
    expect(findHelp(createSession(), { query: "VAT", limit: 2 }).matches).toHaveLength(2);
    expect(findHelp(createSession(), { query: "VAT", limit: 50 }).matches).toHaveLength(MAX_MATCHES);
  });

  it("answers where to enter closing stock with the Basic Sole Trader manual's anchor and its cells", () => {
    const { matches } = findHelp(createSession(), { query: "where do I enter closing stock" });
    expect(matches[0]).toMatchObject({
      source: "DIY Accounting manual",
      url: "https://spreadsheets.diyaccounting.co.uk/guides/bst-getting-started.html#bst-start-closing-stock",
      cells: expect.arrayContaining([expect.stringMatching(/!/)]),
    });
    expect(matches.find((match) => match.url === "https://spreadsheets.diyaccounting.co.uk/guides/bst.html#bst-stock")).toMatchObject({
      title: "Basic Sole Trader User Guide: Stock",
      sheets: expect.arrayContaining(["PurchasesStock"]),
      cells: expect.arrayContaining(["PurchasesStock!D30"]),
    });
  });

  it("answers a manual section's rules with the title and address of each source", () => {
    const manuals = index.entries.filter((entry) => entry.source === "DIY Accounting manual");
    const cited = manuals.find((entry) => entry.rules);
    const { matches } = findHelp(createSession(), { query: cited.title, source: "manual" });
    const match = matches.find((candidate) => candidate.url === cited.url);
    expect(match.rules[0].sources[0]).toEqual({ title: expect.stringMatching(/\S/), url: expect.stringMatching(/^https:\/\//) });
    expect(matches.every((candidate) => candidate.source === "DIY Accounting manual")).toBe(true);
  });

  it("finds a bookkeeping course lesson, with its anchor and the manual sections it cites", () => {
    const { matches } = findHelp(createSession(), { query: "produce trial balances", source: "course" });
    expect(matches[0]).toMatchObject({
      source: "Bookkeeping course",
      url: expect.stringMatching(/^https:\/\/spreadsheets\.diyaccounting\.co\.uk\/courses\/.+\.html#/),
    });
    expect(matches[0].manual.every((url) => url.startsWith("https://spreadsheets.diyaccounting.co.uk/guides/"))).toBe(true);
  });

  it.each([
    ["l1", "Is there a worked example of a sole trader's first year with stock and a van?"],
    ["l2", "worked example of a self employed shop with a till and monthly invoices"],
    ["l3", "worked example of a business that registers for VAT when its turnover passes the threshold"],
    ["l4", "worked example of a self employed business with an employee's wages"],
    ["l5", "worked example of a sole trader who incorporates as a company with ordinary shares"],
    ["l6", "worked example of a company with VAT"],
    ["l7", "worked example of a company with employees, directors, plant and machinery"],
    ["l8", "worked example of a delivery driver's records"],
  ])("answers a question about step %s of the worked examples with its page", (step, query) => {
    const { matches } = findHelp(createSession(), { query });
    expect(matches[0]).toMatchObject({
      source: "DIY Accounting manual",
      title: expect.stringMatching(new RegExp(`^Worked example ${step.toUpperCase()}: `)),
      url: `https://spreadsheets.diyaccounting.co.uk/guides/ladder/${step}.html`,
    });
  });

  it("answers a worked example's month with the sheets it fills and the manual sections it cites", () => {
    const { matches } = findHelp(createSession(), { query: "worked example L1: April 2026, entry by entry", source: "manual" });
    expect(matches[0]).toMatchObject({
      url: "https://spreadsheets.diyaccounting.co.uk/guides/ladder/l1.html#first-month",
      sheets: expect.arrayContaining(["SalesApr", "PurchasesApr"]),
      manual: expect.arrayContaining(["https://spreadsheets.diyaccounting.co.uk/guides/bst.html#bst-sales-entry"]),
    });
  });

  it("indexes the five manuals, the eight worked examples and the twenty-three course lessons", () => {
    const manuals = new Set(
      index.entries.filter((entry) => entry.source === "DIY Accounting manual").map((entry) => new URL(entry.url).pathname),
    );
    expect(manuals).toEqual(
      new Set(
        ["bst", "bst-getting-started", "se", "ltd", "taxi", "payslip", ...[1, 2, 3, 4, 5, 6, 7, 8].map((step) => `ladder/l${step}`)].map(
          (page) => `/guides/${page}.html`,
        ),
      ),
    );
    expect(index.entries.filter((entry) => entry.source === "Bookkeeping course")).toHaveLength(23);
  });

  it("says where the guide and the knowledge base are when nothing matches", () => {
    const answer = findHelp(createSession(), { query: "zzqxv" });
    expect(answer.matches).toEqual([]);
    expect(answer.note).toContain("https://submit.diyaccounting.co.uk/guide.html");
    expect(answer.note).toContain("https://spreadsheets.diyaccounting.co.uk/knowledge-base.html");
    expect(answer.note).toContain("https://spreadsheets.diyaccounting.co.uk/guides/");
  });

  it("finds the DIYA-GL book format's section on each part of the records an assistant works in", () => {
    for (const [query, title] of [
      ["import log", "DIYA-GL book format: The Import Log"],
      ["provisional lines", "DIYA-GL book format: Provisional Lines"],
      ["source documents", "DIYA-GL book format: Source Documents"],
      ["audit history", "DIYA-GL book format: The Audit History, Period Closes and Approvals"],
      ["portable history", "DIYA-GL book format: Portable History"],
      ["partnerships", "DIYA-GL book format: Partnerships and LLPs"],
      ["reconciliations", "DIYA-GL book format: Reconciliations"],
      ["month-end checks", "DIYA-GL book format: Month-End Checks"],
      ["packs", "DIYA-GL book format: Packs"],
      ["management reports", "DIYA-GL book format: Management Reports"],
      ["source connectors", "DIYA-GL book format: Source connectors"],
      ["who owes you", "DIYA-GL book format: Who Owes You and What You Owe"],
    ]) {
      const { matches } = findHelp(createSession(), { query, source: "book-format" });
      expect(matches[0], query).toMatchObject({ title, url: "https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-docs.md" });
    }
  });

  it("names the licence once when a section it answers holds a GOV.UK quotation, and not otherwise", () => {
    const attribution = lookUpRule({}, { query: "accounts due 9 months" }).attribution;
    expect(attribution).toContain("Open Government Licence v3.0");
    const quoting = findHelp({}, { query: "MTD calendar: No date yet", limit: 1 });
    expect(quoting.matches[0].summary).toContain("Partnerships will also need to use Making Tax Digital");
    expect(quoting.attribution).toBe(attribution);
    const several = findHelp({}, { query: "MTD calendar dates every year sources", limit: 10 });
    expect(several.matches.length).toBeGreaterThan(1);
    expect(JSON.stringify(several).split("Open Government Licence")).toHaveLength(2);
    expect(findHelp({}, { query: "How do I submit a VAT return?", limit: 1 })).not.toHaveProperty("attribution");
    expect(findHelp({}, { query: "zzqx" })).not.toHaveProperty("attribution");
  });

  it("refuses a question with no words to search for, and a source it does not know", () => {
    expect(() => findHelp(createSession(), { query: "how do I" })).toThrow(/needs a question/);
    expect(() => findHelp(createSession(), { query: "VAT", source: "elsewhere" })).toThrow(/guide, knowledge-base/);
  });

  it("drops the words that carry no meaning from a question", () => {
    expect(queryTerms("How do I file my Company Tax Return?")).toEqual(["file", "company", "tax", "return"]);
  });
});

describe("book_format", () => {
  it("answers the DIYA-GL book's files, their fields and the published schemas", () => {
    const format = bookFormat(createSession(), {});
    expect(format.files.map((file) => file.name)).toEqual(["book.toml", "lines.jsonl", "documents/", ".diya-gl-history/"]);
    expect(format.bookSections.map((section) => section.name)).toEqual(expect.arrayContaining(["documentInfo", "entityInformation"]));
    expect(format.lineFields.map((field) => field.name)).toEqual(expect.arrayContaining(["entryNumber", "accountMainID", "amount"]));
    expect(format.schemas).toEqual([
      "https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-book-v5.schema.json",
      "https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-lines-v5.schema.json",
    ]);
  });

  it("answers one whole small book that derive_vat_return takes as it is", async () => {
    const { bookToml, linesJsonl } = bookFormat(createSession(), {}).example;
    const { boxes } = await HOSTED_OVERRIDES.derive_vat_return.handler(createSession(), {
      bookToml,
      linesJsonl,
      periodStart: "2026-07-01",
      periodEnd: "2026-09-30",
    });
    expect(boxes).toEqual({ box1: 100, box2: 0, box3: 100, box4: 40, box5: 60, box6: 500, box7: 200, box8: 0, box9: 0 });
  });

  it("stays short enough for an assistant to read whole", () => {
    expect(JSON.stringify(bookFormat(createSession(), {}), null, 2).length).toBeLessThan(55_000);
  });

  it("answers the fields of the import log, provisional lines, documents, the history and the partners register", () => {
    const tables = Object.fromEntries(bookFormat(createSession(), {}).tables.map((table) => [table.name, table]));
    expect(Object.keys(tables)).toEqual(["import log", "provisional line", "documents", "history", "partners register"]);
    const fieldNames = (name) => tables[name].fields.map((field) => field.name);
    expect(tables["import log"]).toMatchObject({ file: "book.toml", key: "diya-gl:importLog" });
    expect(fieldNames("import log")).toEqual(expect.arrayContaining(["importID", "hash", "rowCount", "newRowCount", "balanceCheck"]));
    expect(tables["provisional line"]).toMatchObject({ file: "lines.jsonl", key: "diya-gl:provisional" });
    expect(fieldNames("provisional line")).toEqual(["kind", "basis", "fromEntries"]);
    expect(fieldNames("documents")).toEqual(expect.arrayContaining(["file", "sha256", "mediaType", "name", "kind"]));
    expect(fieldNames("history")).toEqual(expect.arrayContaining(["seq", "at", "by", "via", "op", "reason"]));
    expect(fieldNames("partners register")).toEqual(expect.arrayContaining(["partnerID", "name", "profitShare"]));
    for (const table of Object.values(tables)) {
      expect(table.description, table.name).toMatch(/\S/);
      expect(table.section, table.name).toMatch(/^\d+\. /);
    }
  });

  it("answers the CT600 box map with its sections, and one section's boxes when asked", () => {
    const all = bookFormat(createSession(), { part: "ct600" });
    expect(all.version).toMatch(/CT600/);
    expect(all.boxes[0]).toMatchObject({ number: 1, label: "Company name", section: "Company information" });
    const narrowed = bookFormat(createSession(), { part: "ct600", section: "company information" });
    expect(narrowed.boxes.length).toBeGreaterThan(0);
    expect(narrowed.boxes.length).toBeLessThan(all.boxes.length);
    expect(narrowed.boxes.every((box) => box.section === "Company information")).toBe(true);
  });

  it("refuses a part or a CT600 section it does not know, naming the sections there are", () => {
    expect(() => bookFormat(createSession(), { part: "vat" })).toThrow(/"book" or "ct600"/);
    expect(() => bookFormat(createSession(), { part: "ct600", section: "nowhere" })).toThrow(/Company information/);
  });
});

describe("the help index", () => {
  it("holds the guide's journeys, the three pages' sections, the knowledge base's articles, the book format's sections, the manuals' sections and the course's lessons, each with a public address", () => {
    const sources = new Set(index.entries.map((entry) => entry.source));
    expect([...sources].sort()).toEqual([
      "Bookkeeping course",
      "DIY Accounting manual",
      "DIYA-GL book format",
      "Submit guide",
      "diya-gl knowledge base",
    ]);
    for (const page of ["guide.html#", "mcp.html", "rates.html", "mtd-calendar.html"]) {
      expect(
        index.entries.some((entry) => entry.url.includes(page)),
        page,
      ).toBe(true);
    }
    expect(index.entries.filter((entry) => entry.source === "diya-gl knowledge base").length).toBeGreaterThan(100);
    for (const entry of index.entries) {
      expect(entry.url, entry.title).toMatch(/^https:\/\/(submit|spreadsheets)\.diyaccounting\.co\.uk\//);
      expect(entry.title, entry.url).toMatch(/\S/);
    }
  });

  it("never calls the person's records their books in a summary or title", () => {
    for (const entry of index.entries) expect(`${entry.title} ${entry.summary}`, entry.url).not.toMatch(/\byour books\b/i);
  });
});

describe("the two tools on the hosted connector", () => {
  it("lists and answers find_help and book_format on prod, read-only", async () => {
    const toolNames = hostedToolNames("prod");
    const call = (body) =>
      handleMcpRequest(
        new Request("https://submit.diyaccounting.co.uk/mcp", {
          method: "POST",
          headers: { "content-type": "application/json", "accept": "application/json, text/event-stream" },
          body: JSON.stringify(body),
        }),
        { session: createSession(), toolNames, overrides: HOSTED_OVERRIDES },
      ).then((response) => response.json());

    const listed = await call({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const tools = Object.fromEntries(listed.result.tools.map((tool) => [tool.name, tool]));
    for (const name of ["find_help", "book_format"]) {
      expect(tools[name].annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
      expect(tools[name].description).toBe(TOOLS[name].description);
    }

    const help = await call({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "find_help", arguments: { query: "submit a VAT return" } },
    });
    expect(help.result.structuredContent.matches[0].url).toBe("https://submit.diyaccounting.co.uk/guide.html#submit-return");

    const format = await call({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "book_format", arguments: {} } });
    expect(format.result.structuredContent.files.map((file) => file.name)).toEqual([
      "book.toml",
      "lines.jsonl",
      "documents/",
      ".diya-gl-history/",
    ]);
  });
});
