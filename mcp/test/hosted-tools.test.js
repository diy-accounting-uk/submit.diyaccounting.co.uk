// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";

import { createSession, openBook, saveBook } from "../lib/book-tools.js";
import { HOSTED_OVERRIDES, HOSTED_TOOL_NAMES, REVIEWER_GROUP, hostedInstructions, hostedToolNames } from "../lib/hosted-tools.js";
import { ACCOUNTS_FILING_SENTENCE, COMPANY_TAX_RETURN_FILING_SENTENCE, VAT_FILING_SENTENCE } from "../lib/handoff-tools.js";
import { handleMcpRequest } from "../lib/http.js";
import { ITSA_TOOLS } from "../lib/itsa-tools.js";
import { BOOK_READ_TOOLS } from "../lib/book-read-tools.js";
import { HOSTED_WRITE_TOOL_NAMES } from "../lib/hosted-write-tools.js";
import { HOSTED_REGISTER_BOOK_OVERRIDES } from "../lib/hosted-register-book.js";
import { HOSTED_ACCOUNTS_OVERRIDES } from "../lib/accounts-tools.js";
import { HOSTED_SOURCE_TOOL_NAMES } from "../lib/hosted-source-tools.js";
import { HOSTED_DOCUMENT_TOOL_NAMES } from "../lib/hosted-document-tools.js";
import { HOSTED_BANK_LINES_TOOL_NAMES } from "../lib/hosted-bank-lines-tools.js";
import { HOSTED_TUTORIAL_TOOL_NAMES } from "../lib/hosted-tutorial-tools.js";
import { ATTACHED_RECORDS_TOOL_NAMES } from "../lib/hosted-storage-tools.js";
import { createServer, TOOLS } from "../lib/server.js";

const NOT_HOSTED = ["sign_in", "sign_out", "save_book", "write_finance_package"];

describe("the hosted tool set", () => {
  it("names only registered tools and the hosted-only write tools, and leaves out exactly the tools that cannot run hosted", () => {
    const all = Object.keys({ ...TOOLS, ...ITSA_TOOLS, ...BOOK_READ_TOOLS });
    for (const name of HOSTED_TOOL_NAMES)
      expect([
        ...all,
        ...HOSTED_WRITE_TOOL_NAMES,
        ...Object.keys(HOSTED_REGISTER_BOOK_OVERRIDES),
        ...HOSTED_SOURCE_TOOL_NAMES,
        ...HOSTED_DOCUMENT_TOOL_NAMES,
        ...HOSTED_BANK_LINES_TOOL_NAMES,
        ...HOSTED_TUTORIAL_TOOL_NAMES,
        "open_book_link",
        "month_end_status",
        "pack",
      ]).toContain(name);
    expect(all.filter((name) => !HOSTED_TOOL_NAMES.includes(name)).sort()).toEqual([...NOT_HOSTED].sort());
  });

  it("overrides open_book, run_for_clients, the two derivations that write a file locally only and the four tools that take attached records, and adds the write tools", () => {
    expect(Object.keys(HOSTED_OVERRIDES).sort()).toEqual(
      [
        "derive_company_tax_return",
        "derive_itsa_annual_submission",
        "open_book",
        "open_book_link",
        "month_end_status",
        "pack",
        "run_for_clients",
        ...HOSTED_WRITE_TOOL_NAMES,
        ...Object.keys(HOSTED_REGISTER_BOOK_OVERRIDES),
        ...Object.keys(HOSTED_ACCOUNTS_OVERRIDES),
        ...HOSTED_SOURCE_TOOL_NAMES,
        ...HOSTED_DOCUMENT_TOOL_NAMES,
        ...HOSTED_BANK_LINES_TOOL_NAMES,
        ...HOSTED_TUTORIAL_TOOL_NAMES,
        ...ATTACHED_RECORDS_TOOL_NAMES,
      ].sort(),
    );
    expect(Object.keys(HOSTED_OVERRIDES.derive_company_tax_return.inputSchema)).toEqual([]);
    expect(Object.keys(HOSTED_OVERRIDES.open_book.inputSchema)).toEqual(["bookId", "clientId"]);
    expect(Object.keys(HOSTED_OVERRIDES.open_book_link.inputSchema)).toEqual(["bookId", "version", "clientId"]);
    expect(Object.keys(HOSTED_OVERRIDES.derive_itsa_annual_submission.inputSchema)).toEqual(["taxYear"]);
  });

  it("offers the filed accounts and the new company DIYA-GL book in every tool set, as reads of Companies House with no save_book", () => {
    for (const name of ["get_filed_accounts", "new_book_from_companies_house"]) {
      expect(HOSTED_TOOL_NAMES).toContain(name);
      expect(hostedToolNames("prod")).toContain(name);
      expect(hostedToolNames("ci", [REVIEWER_GROUP])).toContain(name);
      for (const tool of [TOOLS[name], HOSTED_OVERRIDES[name]]) {
        expect(tool.annotations, name).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: true });
      }
      expect(TOOLS[name].description, name).toContain("save_book");
      expect(HOSTED_OVERRIDES[name].description, name).not.toContain("save_book");
      expect(HOSTED_OVERRIDES[name].description, name).toContain("link that opens");
      expect(Object.keys(HOSTED_OVERRIDES[name].inputSchema), name).toEqual(Object.keys(TOOLS[name].inputSchema));
    }
  });

  it("gives every registered tool a title and all three hints, with the filing tools destructive and open-world", () => {
    const tables = { ...TOOLS, ...ITSA_TOOLS, ...BOOK_READ_TOOLS, ...HOSTED_OVERRIDES };
    for (const [name, tool] of Object.entries(tables)) {
      expect(tool.title, name).toMatch(/\S/);
      expect(Object.keys(tool.annotations ?? {}).sort(), name).toEqual(["destructiveHint", "openWorldHint", "readOnlyHint"]);
      for (const hint of Object.values(tool.annotations)) expect(typeof hint, name).toBe("boolean");
      expect(tool.annotations.readOnlyHint && tool.annotations.destructiveHint, name).toBe(false);
    }
    for (const name of Object.keys(tables).filter(
      (n) => /^submit_/.test(n) || ["invite_client", "run_for_clients", "sign_out", "save_book"].includes(n),
    )) {
      expect(tables[name].annotations.destructiveHint, name).toBe(true);
    }
    for (const name of Object.keys(tables).filter((n) =>
      /^(submit_|list_vat_(obligations|liabilities|payments|penalties)|get_vat_return|poll_submission)/.test(n),
    )) {
      expect(tables[name].annotations.openWorldHint, name).toBe(true);
    }
    for (const name of Object.keys(tables).filter((n) => /^(derive_|list_books|open_book)/.test(n))) {
      expect(tables[name].annotations.readOnlyHint, name).toBe(true);
    }
  });

  it("gives the four accounts tools an optional revision with its three texts and an optional receipt name on the hosted server", async () => {
    const listed = await handleMcpRequest(
      new Request("https://submit.diyaccounting.co.uk/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", "accept": "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
      { session: createSession(), toolNames: hostedToolNames("ci") },
    ).then((response) => response.json());
    const { tools } = listed.result;
    for (const name of [
      "render_micro_entity_accounts_sandbox",
      "submit_micro_entity_accounts_sandbox",
      "render_small_company_accounts_sandbox",
      "submit_small_company_accounts_sandbox",
    ]) {
      const schema = tools.find((tool) => tool.name === name).inputSchema;
      expect(Object.keys(schema.properties.revision.properties).sort(), name).toEqual([
        "amendments",
        "nonCompliance",
        "originalDateOfApproval",
        "revisesReceipt",
      ]);
      expect(schema.properties.revision.required.sort(), name).toEqual(["amendments", "nonCompliance", "originalDateOfApproval"]);
      expect(schema.required ?? [], name).not.toContain("revision");
    }
  });

  it("refuses the company tax return with no book loaded", async () => {
    await expect(HOSTED_OVERRIDES.derive_company_tax_return.handler(createSession(), {})).rejects.toThrow(/No book is loaded/);
  });

  it("refuses open_book without a bookId", async () => {
    await expect(HOSTED_OVERRIDES.open_book.handler(createSession(), {})).rejects.toThrow(/requires bookId/);
  });

  it("refuses the annual submission with no book loaded", async () => {
    await expect(HOSTED_OVERRIDES.derive_itsa_annual_submission.handler(createSession(), {})).rejects.toThrow(/No book is loaded/);
  });

  it("refuses to run the filesystem book tools for every client", async () => {
    for (const tool of ["open_book", "save_book"]) {
      await expect(HOSTED_OVERRIDES.run_for_clients.handler(createSession(), { tool, args: { path: "/etc" } })).rejects.toThrow(
        /does not support tool/,
      );
    }
    expect(HOSTED_OVERRIDES.run_for_clients.inputSchema.tool.options).not.toContain("open_book");
  });

  it("registers only the named tools on a server", () => {
    const server = createServer(createSession(), { toolNames: HOSTED_TOOL_NAMES, overrides: HOSTED_OVERRIDES });
    expect(Object.keys(server._registeredTools).sort()).toEqual([...HOSTED_TOOL_NAMES].sort());
  });

  it("refuses a tool name it does not know", () => {
    expect(() => createServer(createSession(), { toolNames: ["no_such_tool"] })).toThrow(/Unknown tool/);
  });

  it("offers the accounts and Company Tax Return links in prod, with the sentence the person is told for each", () => {
    for (const name of ["prepare_micro_entity_accounts", "prepare_small_company_accounts", "prepare_company_tax_return"]) {
      expect(hostedToolNames("prod")).toContain(name);
      expect(hostedInstructions("prod")).toContain(name);
    }
    expect(hostedInstructions("prod")).toContain(ACCOUNTS_FILING_SENTENCE);
    expect(hostedInstructions("prod")).toContain(COMPANY_TAX_RETURN_FILING_SENTENCE);
  });

  it("offers every hosted tool outside prod", () => {
    for (const environmentName of ["ci", "simulator", "proxy", undefined]) {
      expect(hostedToolNames(environmentName)).toEqual(HOSTED_TOOL_NAMES);
    }
  });

  it("offers only the DIYA-GL book, derivation, hand-off link, deadline and receipt tools in prod, none of which files or reaches HMRC", () => {
    const prodNames = hostedToolNames("prod");
    expect(prodNames).toContain("prepare_vat_return");
    for (const hmrcTool of ["submit_vat_return", "list_vat_obligations", "get_vat_return", "request_hmrc_authorisation"]) {
      expect(prodNames).not.toContain(hmrcTool);
    }
    expect(prodNames).toEqual(
      expect.arrayContaining([
        "list_books",
        "open_book",
        "company_filing_deadlines",
        "derive_micro_entity_accounts",
        "derive_small_company_accounts",
        "derive_company_tax_return",
        "list_accounts_receipts",
      ]),
    );
    expect(
      prodNames.filter((name) => /sandbox|itsa|uk_property|client|confirmation|submit|render|request|poll_submission|move_book/.test(name)),
    ).toEqual([]);
    const server = createServer(createSession(), { toolNames: prodNames, overrides: HOSTED_OVERRIDES });
    expect(Object.keys(server._registeredTools).sort()).toEqual([...prodNames].sort());
  });

  it("keeps prod's tool set to the tools prod serves: the DIYA-GL book tools, the derivations and links, the rules, help, deadlines, receipts and tutorials", () => {
    expect([...hostedToolNames("prod")].sort()).toEqual([
      "add_bank_line",
      "add_bank_lines",
      "add_journal_entry",
      "add_payroll_line",
      "add_purchase_line",
      "add_sale_line",
      "attach_document",
      "book",
      "book_format",
      "book_inbox_address",
      "change_line",
      "change_payroll_line",
      "chart",
      "check_tutorial_step",
      "checks",
      "company_filing_deadlines",
      "connect_source",
      "derive_company_tax_return",
      "derive_micro_entity_accounts",
      "derive_small_company_accounts",
      "derive_vat_return",
      "directors_loan",
      "dividend_reserves",
      "download_book_link",
      "find_help",
      "get_filed_accounts",
      "get_vat_receipt",
      "import_statement",
      "ledger",
      "lines",
      "list_accounts_receipts",
      "list_books",
      "list_vat_receipts",
      "look_up_rule",
      "month_end_status",
      "new_book",
      "new_book_from_companies_house",
      "new_book_from_register",
      "open_book",
      "open_book_link",
      "pack",
      "prepare_company_tax_return",
      "prepare_micro_entity_accounts",
      "prepare_small_company_accounts",
      "prepare_vat_return",
      "pull_source",
      "remove_line",
      "report",
      "reverse_entry",
      "roll_forward",
      "set_charges",
      "set_dividend",
      "set_members",
      "set_partners",
      "set_statement_balance",
      "start_tutorial",
      "trial_balance",
      "tutorial_step",
      "undo_book_change",
      "upload_book_link",
    ]);
  });

  it("lists the three tutorial tools in prod's set and tells the assistant when to use them and what they save", () => {
    expect(hostedToolNames("prod")).toEqual(expect.arrayContaining(HOSTED_TUTORIAL_TOOL_NAMES));
    expect(HOSTED_TUTORIAL_TOOL_NAMES).toEqual(["start_tutorial", "tutorial_step", "check_tutorial_step"]);
    const instructions = hostedInstructions("prod");
    expect(instructions).toMatch(/learn or practise bookkeeping/);
    for (const name of HOSTED_TUTORIAL_TOOL_NAMES) expect(instructions, name).toMatch(new RegExp(`\\b${name}\\b`));
    expect(instructions).toMatch(/made-up business's records and files nothing live/);
    expect(instructions).toMatch(/Without Resident Pro, start_tutorial saves nothing and answers the records as bookToml and linesJsonl/);
  });

  it("gives each DIYA-GL book, rule, help and form-link tool a sentence of its own in prod's instructions", () => {
    for (const name of [
      "report",
      "trial_balance",
      "checks",
      "lines",
      "chart",
      "book",
      "ledger",
      "directors_loan",
      "dividend_reserves",
      "month_end_status",
      "pack",
      "add_sale_line",
      "add_purchase_line",
      "add_bank_line",
      "add_payroll_line",
      "add_journal_entry",
      "change_line",
      "change_payroll_line",
      "remove_line",
      "reverse_entry",
      "set_statement_balance",
      "set_dividend",
      "set_members",
      "set_charges",
      "set_partners",
      "undo_book_change",
      "import_statement",
      "new_book",
      "roll_forward",
      "new_book_from_register",
      "get_filed_accounts",
      "new_book_from_companies_house",
      "upload_book_link",
      "download_book_link",
      "open_book_link",
      "look_up_rule",
      "find_help",
      "book_format",
      "connect_source",
      "pull_source",
      "book_inbox_address",
      "attach_document",
      "add_bank_lines",
      "prepare_micro_entity_accounts",
      "prepare_small_company_accounts",
      "prepare_company_tax_return",
    ]) {
      expect(hostedInstructions("prod"), name).toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  it("gives a caller in the reviewer group prod's tool set in every environment", () => {
    for (const environmentName of ["ci", "simulator", undefined]) {
      expect(hostedToolNames(environmentName, [REVIEWER_GROUP])).toEqual(hostedToolNames("prod"));
      expect(hostedToolNames(environmentName, ["another-group"])).toEqual(HOSTED_TOOL_NAMES);
    }
  });

  it("lists prod's tools for the reviewer and answers every other tool as not found", async () => {
    const credentials = { accessToken: async () => "bearer", idToken: async () => null };
    const toolNames = hostedToolNames("ci", [REVIEWER_GROUP]);
    const call = (body) =>
      handleMcpRequest(
        new Request("https://submit.diyaccounting.co.uk/mcp", {
          method: "POST",
          headers: { "content-type": "application/json", "accept": "application/json, text/event-stream" },
          body: JSON.stringify(body),
        }),
        { session: createSession({ credentials }), toolNames },
      ).then((response) => response.json());

    const listed = await call({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(listed.result.tools.map((tool) => tool.name).sort()).toEqual([...hostedToolNames("prod")].sort());

    for (const name of HOSTED_TOOL_NAMES.filter((tool) => !toolNames.includes(tool))) {
      const answer = await call({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: {} } });
      const text = JSON.stringify(answer);
      expect(text, name).toMatch(/not found/i);
    }
  });

  it("gives every tool in prod's list a title of its own", async () => {
    const listed = await handleMcpRequest(
      new Request("https://submit.diyaccounting.co.uk/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", "accept": "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
      { session: createSession(), toolNames: hostedToolNames("prod") },
    ).then((response) => response.json());
    const titles = listed.result.tools.map((tool) => tool.title ?? tool.annotations?.title);
    expect(titles).toHaveLength(hostedToolNames("prod").length);
    expect(titles.filter((title) => !title)).toEqual([]);
    const repeated = titles.filter((title, index) => titles.indexOf(title) !== index);
    expect(repeated).toEqual([]);
  });

  it("sends a person who asks to open or see a DIYA-GL book to openUrl, from open_book_link or from open_book", () => {
    expect(HOSTED_OVERRIDES.open_book_link.description).toMatch(/when the person asks to open, see or show a DIYA-GL book/);
    expect(HOSTED_OVERRIDES.open_book_link.description).toMatch(/give them openUrl/);
    expect(HOSTED_OVERRIDES.open_book.description).toMatch(/Answers openUrl, the link that opens the book in the DIYA-GL app/);
    expect(HOSTED_OVERRIDES.open_book.description).toMatch(/Give the person openUrl first/);
    expect(hostedInstructions("prod")).toMatch(/to open, see or show a DIYA-GL book, call open_book_link and give them its openUrl/);
    expect(hostedInstructions("prod")).toMatch(/open_book loads a book for this conversation's tools and answers the same openUrl/);
  });

  describe("server instructions", () => {
    const initialize = (instructions) =>
      handleMcpRequest(
        new Request("https://submit.diyaccounting.co.uk/mcp", {
          method: "POST",
          headers: { "content-type": "application/json", "accept": "application/json, text/event-stream" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } },
          }),
        }),
        { session: createSession(), toolNames: hostedToolNames("prod"), instructions },
      ).then((response) => response.json());

    it("the initialize result for prod's tool set says what the tools do and that none files or pays", async () => {
      const { result } = await initialize(hostedInstructions("prod"));

      expect(result.instructions).toMatch(/keeps and reads the person's records and works out figures/);
      expect(result.instructions).toMatch(/filing deadlines on the Companies House register/);
      expect(result.instructions).toMatch(/No tool files a return or accounts, or pays HMRC or anyone else/);
    });

    it("the initialize result says what a DIYA-GL book is and the words to use for it", async () => {
      const { result } = await initialize(hostedInstructions("prod"));

      expect(result.instructions).toContain("A book is one DIYA-GL file: one business's sales, purchases and bank lines for a year.");
      expect(result.instructions).toContain('Say "your DIYA-GL book" or "your records" to the person, never "your books".');
    });

    it("the initialize result says how a return is filed and what to show from a derived return", async () => {
      const { result } = await initialize(hostedInstructions("prod"));

      expect(result.instructions).toContain("call prepare_vat_return");
      expect(result.instructions).toContain(VAT_FILING_SENTENCE);
      expect(result.instructions).toMatch(/After derive_vat_return, show the nine boxes and the largest lines behind boxes 1 and 4/);
    });

    it("names no tool that prod's tool list leaves out", () => {
      const listed = new Set(hostedToolNames("prod"));
      const named = hostedInstructions("prod").match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [];
      expect(named.length).toBeGreaterThan(30);
      for (const name of new Set(named)) expect(listed.has(name), name).toBe(true);
      for (const name of ["history", "reconciliation"]) expect(hostedInstructions("prod"), name).not.toMatch(new RegExp(`\\b${name}\\b`));
    });

    it("the reviewer gets prod's instructions in every environment, and the wider tool set gets none", () => {
      for (const environmentName of ["ci", "simulator", undefined]) {
        expect(hostedInstructions(environmentName, [REVIEWER_GROUP])).toBe(hostedInstructions("prod"));
        expect(hostedInstructions(environmentName)).toBeUndefined();
      }
    });

    it("a server built with no instructions sends none", async () => {
      const { result } = await initialize(undefined);

      expect(result.instructions).toBeUndefined();
    });
  });
});

describe("every tool's title and description", () => {
  it("names a saved file a DIYA-GL book and the place it is saved the DIY Accounting Submit account", () => {
    for (const [name, tool] of [...Object.entries(TOOLS), ...Object.entries(BOOK_READ_TOOLS), ...Object.entries(HOSTED_OVERRIDES)]) {
      const text = `${tool.title} ${tool.description}`;
      expect(text, name).not.toMatch(/DIYA cloud/);
      expect(text, name).not.toMatch(/diya-gl book/);
      expect(text, name).not.toMatch(/\b(your|their|the company's|from) books\b/i);
      if (/\bbooks?\b/i.test(text)) expect(text, name).toMatch(/DIYA-GL book/);
    }
  });
});

describe("open_book_link", () => {
  const SUBMIT_BASE = "https://ci.submit.diyaccounting.co.uk/";
  const LINK = {
    url: "https://ci.submit.diyaccounting.co.uk/api/v1/book-links/v1.a.b.c",
    openUrl: "https://ci.diya-gl.co.uk/ltd.html?book=https%3A%2F%2Fci.submit.diyaccounting.co.uk%2Fapi%2Fv1%2Fbook-links%2Fv1.a.b.c",
    expiresAt: "2026-12-09T10:15:00.000Z",
    version: 3,
    product: "ltd",
  };

  function signedInSession() {
    return createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
  }

  function linkRoute() {
    const calls = [];
    const fetch = vi.fn(async (url, init = {}) => {
      calls.push({ url: new URL(url), method: init.method, authorization: init.headers?.Authorization });
      return { ok: true, status: 200, json: async () => LINK };
    });
    return { fetch, calls };
  }

  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = SUBMIT_BASE;
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("asks Submit to seal a link to the latest version of the open DIYA-GL book and answers the link that opens it", async () => {
    const route = linkRoute();
    vi.stubGlobal("fetch", route.fetch);
    const session = signedInSession();
    session.cloud = { bookId: "book-1", clientId: null, etag: "e" };

    const answer = await HOSTED_OVERRIDES.open_book_link.handler(session, {});

    expect(route.calls).toHaveLength(1);
    expect(route.calls[0].method).toBe("POST");
    expect(route.calls[0].authorization).toBe("Bearer bearer");
    expect(route.calls[0].url.pathname).toBe("/api/v1/books/book-1/versions/latest/link");
    expect(route.calls[0].url.search).toBe("");
    expect(answer).toMatchObject(LINK);
    expect(answer.instruction).toMatch(/openUrl/);
  });

  it("links a named book's version for a practice client", async () => {
    const route = linkRoute();
    vi.stubGlobal("fetch", route.fetch);

    await HOSTED_OVERRIDES.open_book_link.handler(signedInSession(), { bookId: "book 2", version: 3, clientId: "client-9" });

    expect(route.calls[0].url.pathname).toBe("/api/v1/books/book%202/versions/3/link");
    expect(route.calls[0].url.searchParams.get("clientId")).toBe("client-9");
  });

  it("refuses a clientId with no bookId, which would otherwise link the open DIYA-GL book in its place", async () => {
    const route = linkRoute();
    vi.stubGlobal("fetch", route.fetch);
    const session = signedInSession();
    session.cloud = { bookId: "book-1", clientId: null, etag: "e" };

    await expect(HOSTED_OVERRIDES.open_book_link.handler(session, { clientId: "client-9" })).rejects.toThrow(/clientId only with bookId/);
    expect(route.calls).toHaveLength(0);
  });

  it("answers Submit's refusal of a book the account does not hold, and no link", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ message: "book-not-found", code: "book-not-found" }) })),
    );

    await expect(HOSTED_OVERRIDES.open_book_link.handler(signedInSession(), { bookId: "someone-elses-book" })).rejects.toThrow(
      /book-not-found/,
    );
  });

  it("refuses with no bookId and no DIYA-GL book open", async () => {
    await expect(HOSTED_OVERRIDES.open_book_link.handler(signedInSession(), {})).rejects.toThrow(/requires bookId/);
  });

  it("gives every input property a name the hosted clients accept", () => {
    for (const key of Object.keys(HOSTED_OVERRIDES.open_book_link.inputSchema)) expect(key).toMatch(/^[a-zA-Z0-9_.-]{1,64}$/);
  });
});

describe("the hosted open_book", () => {
  const SUBMIT_BASE = "https://ci.submit.diyaccounting.co.uk/";
  const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures", "brickwork-pro-ltd-vat");
  const OPEN_URL = "https://ci.diya-gl.co.uk/ltd.html?book=https%3A%2F%2Fci.submit.diyaccounting.co.uk%2Fapi%2Fv1%2Fbook-links%2Fv1.a.b.c";

  function signedInSession() {
    return createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
  }

  async function savedZipBase64() {
    const local = signedInSession();
    await openBook(local, { path: FIXTURE });
    let zipBase64;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        zipBase64 = JSON.parse(init.body).zipBase64;
        return { ok: true, status: 200, json: async () => ({ metadata: { latestETag: "etag-1" } }) };
      }),
    );
    await saveBook(local, { cloud: true, bookId: "book-1" });
    return zipBase64;
  }

  function cloudRoute(zipBase64) {
    const calls = [];
    const fetch = vi.fn(async (url, init = {}) => {
      const parsed = new URL(url);
      calls.push({ url: parsed, method: init.method ?? "GET" });
      if (parsed.pathname.endsWith("/link")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ url: "u", openUrl: OPEN_URL, expiresAt: "2026-12-14T10:15:00.000Z", version: 1, product: "ltd" }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ zipBase64, metadata: { latestETag: "etag-1" } }) };
    });
    return { fetch, calls };
  }

  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = SUBMIT_BASE;
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("answers openUrl first, with the instruction to give it to the person, then the book's summary", async () => {
    const route = cloudRoute(await savedZipBase64());
    vi.stubGlobal("fetch", route.fetch);
    const session = signedInSession();

    const answer = await HOSTED_OVERRIDES.open_book.handler(session, { bookId: "book-1" });

    expect(Object.keys(answer)[0]).toBe("openUrl");
    expect(answer.openUrl).toBe(OPEN_URL);
    expect(answer.expiresAt).toBe("2026-12-14T10:15:00.000Z");
    expect(answer.instruction).toMatch(/Give the person openUrl first/);
    expect(answer.lineCount).toBeGreaterThan(0);
    expect(session.cloud).toEqual({ bookId: "book-1", clientId: null, etag: "etag-1" });
    expect(route.calls.map((call) => `${call.method} ${call.url.pathname}`)).toEqual([
      "GET /api/v1/books/book-1/versions/latest",
      "POST /api/v1/books/book-1/versions/latest/link",
    ]);
  });

  it("links a practice client's book with the client's id", async () => {
    const route = cloudRoute(await savedZipBase64());
    vi.stubGlobal("fetch", route.fetch);

    const answer = await HOSTED_OVERRIDES.open_book.handler(signedInSession(), { bookId: "book-1", clientId: "client-9" });

    expect(answer.openUrl).toBe(OPEN_URL);
    for (const call of route.calls) expect(call.url.searchParams.get("clientId")).toBe("client-9");
  });
});

describe("the hosted month_end_status tool", () => {
  const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");

  it("takes the engine function's inputs, less the book and lines a hosted call never passes", () => {
    const engineInputs = Object.keys(DIYA_GL_TOOLS.month_end_status.inputSchema.properties).filter(
      (name) => name !== "book" && name !== "lines",
    );
    expect(Object.keys(HOSTED_OVERRIDES.month_end_status.inputSchema)).toEqual(engineInputs);
    for (const key of engineInputs) expect(key).toMatch(/^[a-zA-Z0-9_.-]{1,64}$/);
    expect(HOSTED_OVERRIDES.month_end_status.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
  });

  it("refuses when no DIYA-GL book is open, naming open_book", () => {
    expect(() => HOSTED_OVERRIDES.month_end_status.handler(createSession(), {})).toThrow(/Call open_book first/);
  });

  it("answers the open book's month-end status for the month asked", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, "precision-code-ltd-full") });
    const answer = await HOSTED_OVERRIDES.month_end_status.handler(session, { month: "2025-03", today: "2025-04-10" });
    expect(answer.month).toBe("2025-03");
    expect(answer.monthEnd).toBe("2025-03-31");
    expect(typeof answer.ready).toBe("boolean");
    expect(answer.ready).toBe(answer.items.length === 0);
    for (const item of answer.items)
      expect(["statement-missing", "reconciliation-difference", "provisional-stale", "provisional-refresh"]).toContain(item.kind);
  });
});

describe("the hosted pack tool", () => {
  const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
  const PACKS = ["accountant", "compliance", "lender", "insurer", "dueDiligence"];

  it("takes the engine function's inputs, less the book and lines a hosted call never passes", () => {
    const engineInputs = Object.keys(DIYA_GL_TOOLS.pack.inputSchema.properties).filter((name) => name !== "book" && name !== "lines");
    expect(Object.keys(HOSTED_OVERRIDES.pack.inputSchema)).toEqual(engineInputs);
    expect(DIYA_GL_TOOLS.pack.inputSchema.properties.name.enum).toEqual(PACKS);
    for (const key of engineInputs) expect(key).toMatch(/^[a-zA-Z0-9_.-]{1,64}$/);
    expect(HOSTED_OVERRIDES.pack.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
  });

  it("refuses when no DIYA-GL book is open, naming open_book", () => {
    expect(() => HOSTED_OVERRIDES.pack.handler(createSession(), { name: "insurer" })).toThrow(/Call open_book first/);
  });

  it.each(PACKS)("builds the %s pack from the open book", async (name) => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, "precision-code-ltd-full") });
    const answer = await HOSTED_OVERRIDES.pack.handler(session, { name });
    expect(answer.pack).toBe(name);
    expect(answer.business).toBeTruthy();
    expect(answer.period).toBeTruthy();
  });
});
