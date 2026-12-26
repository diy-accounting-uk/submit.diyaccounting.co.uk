// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { ACCOUNT_CODES } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";

import { declaresFlatRateScheme, withFlatRateScheme } from "../../app/services/vatFlatRate.js";
import { createSession, openBook, saveBook } from "../lib/book-tools.js";
import { BOOK_READ_TOOLS } from "../lib/book-read-tools.js";
import { HOSTED_OVERRIDES, HOSTED_TOOL_NAMES, hostedToolNames, REVIEWER_GROUP } from "../lib/hosted-tools.js";
import { z } from "zod";

import {
  HOSTED_STATEMENT_FORMATS,
  HOSTED_WRITE_OVERRIDES,
  HOSTED_WRITE_TOOL_NAMES,
  LINE_EDIT_TOOL_NAMES,
  LINE_SCHEMA,
  STALE_BOOK_MESSAGE,
  nextEntryNumber,
} from "../lib/hosted-write-tools.js";
import { handleMcpRequest } from "../lib/http.js";
import { createServer } from "../lib/server.js";
import JSZip from "jszip";
import { fakeBookStore } from "./helpers/fake-book-store.js";

const HISTORY_TOOL = DIYA_GL_TOOLS.history;

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const BASE = "https://ci.submit.diyaccounting.co.uk";
const V4_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function openSavedBook(store, bookId = "11111111-2222-4333-8444-555555555555") {
  const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
  await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
  await saveBook(session, { cloud: true, bookId, newBook: true });
  store.calls.length = 0;
  store.fetch.mockClear();
  return session;
}

const SALE = {
  entryNumber: "TXN-9001",
  postingDate: "2025-06-15",
  accountMainID: "sales-product-a",
  amount: 1200,
  documentType: "invoice",
  documentReference: "INV-9001",
  detailComment: "Acme Ltd",
  lineItemComment: "Brickwork",
  taxCode: "S",
  taxRate: 0.2,
};

const addSale = (session, fields = SALE) => HOSTED_WRITE_OVERRIDES.add_sale_line.handler(session, fields);
const inputOf = (name) => z.object(HOSTED_WRITE_OVERRIDES[name].inputSchema);

describe("the hosted write tools", () => {
  let store;

  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = BASE;
    process.env.DIY_SUBMIT_BASE_URL = BASE;
    store = fakeBookStore();
    vi.stubGlobal("fetch", store.fetch);
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    delete process.env.DIY_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("are offered by the hosted connector in every environment, prod included", () => {
    for (const name of HOSTED_WRITE_TOOL_NAMES) {
      expect(HOSTED_TOOL_NAMES, name).toContain(name);
      expect(hostedToolNames("prod"), name).toContain(name);
      expect(hostedToolNames("ci", [REVIEWER_GROUP]), name).toContain(name);
      expect(HOSTED_OVERRIDES[name].description, name).toBe(HOSTED_WRITE_OVERRIDES[name].description);
      expect(HOSTED_OVERRIDES[name].inputSchema, name).toBe(HOSTED_WRITE_OVERRIDES[name].inputSchema);
    }
    const server = createServer(createSession(), { toolNames: hostedToolNames("ci"), overrides: HOSTED_OVERRIDES });
    for (const name of HOSTED_WRITE_TOOL_NAMES) expect(Object.keys(server._registeredTools), name).toContain(name);
  });

  it("annotate removing a line destructive, every other line edit an undoable change, a new book additive, and a link read-only", () => {
    const hints = (name) => HOSTED_WRITE_OVERRIDES[name].annotations;
    expect(hints("remove_line")).toEqual({ readOnlyHint: false, destructiveHint: true, openWorldHint: true });
    for (const name of LINE_EDIT_TOOL_NAMES.filter((tool) => tool !== "remove_line")) {
      expect(hints(name), name).toEqual({ readOnlyHint: false, destructiveHint: false, openWorldHint: true });
    }
    expect(hints("undo_book_change")).toEqual({ readOnlyHint: false, destructiveHint: true, openWorldHint: true });
    for (const name of ["new_book", "roll_forward"]) {
      expect(hints(name), name).toEqual({ readOnlyHint: false, destructiveHint: false, openWorldHint: true });
    }
    for (const name of ["upload_book_link", "download_book_link"]) {
      expect(hints(name), name).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    }
  });

  it("offer one tool per edit and no tool that takes a list of named edits", () => {
    expect(LINE_EDIT_TOOL_NAMES).toEqual([
      "add_sale_line",
      "add_purchase_line",
      "add_bank_line",
      "add_payroll_line",
      "add_journal_entry",
      "reverse_entry",
      "change_line",
      "remove_line",
      "change_payroll_line",
      "set_dividend",
      "set_members",
      "set_charges",
      "set_partners",
      "set_statement_balance",
    ]);
    expect(HOSTED_TOOL_NAMES).not.toContain("edit_lines");
    expect(hostedToolNames("prod")).not.toContain("edit_lines");
    for (const name of HOSTED_WRITE_TOOL_NAMES) expect(Object.keys(HOSTED_WRITE_OVERRIDES[name].inputSchema), name).not.toContain("edits");
  });

  it("type each add-line tool's fields from the line format, with the journal set by the tool", () => {
    const sale = HOSTED_WRITE_OVERRIDES.add_sale_line.inputSchema;
    expect(Object.keys(sale)).not.toContain("sourceJournalID");
    expect(Object.keys(sale)).not.toContain("diya-gl:grossPay");
    expect(sale.amount.description).toBe(LINE_SCHEMA.properties.amount.description);
    expect(inputOf("add_sale_line").safeParse(SALE).success).toBe(true);
    expect(inputOf("add_sale_line").safeParse({ ...SALE, taxCode: "X" }).success).toBe(false);
    expect(inputOf("add_sale_line").safeParse({ ...SALE, amount: "1200" }).success).toBe(false);
    expect(inputOf("add_sale_line").safeParse({ postingDate: "2025-06-15", amount: 1 }).success).toBe(false);
    expect(inputOf("add_bank_line").safeParse({ postingDate: "2025-06-15", accountMainID: "sales-product-a", amount: 5 }).success).toBe(
      false,
    );
    expect(Object.keys(HOSTED_WRITE_OVERRIDES.add_payroll_line.inputSchema)).not.toContain("amount");
    expect(inputOf("change_line").safeParse({ entryNumber: "TXN-1", amount: -1 }).success).toBe(false);
    expect(inputOf("set_dividend").safeParse({ boardMeetingDate: "2025-06-30" }).success).toBe(false);
  });

  it("list each line edit with its typed input schema", async () => {
    const server = createServer(createSession(), { toolNames: hostedToolNames("prod"), overrides: HOSTED_OVERRIDES });
    const listed = Object.fromEntries(
      Object.entries(server._registeredTools).map(([name, tool]) => [name, z.toJSONSchema(tool.inputSchema)]),
    );
    expect(listed.add_sale_line.properties.amount.type).toBe("number");
    expect(listed.add_sale_line.properties.taxCode.enum).toEqual(LINE_SCHEMA.properties.taxCode.enum);
    expect(listed.add_sale_line.required.sort()).toEqual(["accountMainID", "amount", "postingDate"]);
    expect(listed.add_bank_line.required).toEqual(expect.arrayContaining(["debitCreditCode", "bankAccountID", "bankCode"]));
    expect(listed.add_bank_line.properties.bankCode.enum).toEqual(LINE_SCHEMA.properties["diya-gl:bankCode"].enum);
    expect(listed.add_payroll_line.required.sort()).toEqual(
      ["accountMainID", "employeeID", "employeeNI", "grossPay", "incomeTax", "postingDate"].sort(),
    );
    expect(Object.keys(listed.add_payroll_line.properties)).not.toContain("netPay");
    expect(listed.remove_line.required).toEqual(["entryNumber", "reason"]);
    expect(listed.set_members.properties.members.items.required.sort()).toEqual(["memberID", "name", "shares"]);
    expect(listed.import_statement.required).toEqual(["bankAccountID"]);
    for (const [name, schema] of Object.entries(listed)) {
      for (const key of Object.keys(schema.properties ?? {})) expect(key, name).toMatch(/^[a-zA-Z0-9_.-]{1,64}$/);
    }
  });

  it("add_sale_line saves once with the open version's etag under its own name and answers the moved figures, never the lines", async () => {
    const session = await openSavedBook(store);
    const before = session.lines.length;

    const answer = await addSale(session);

    const puts = store.calls.filter((call) => call.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].headers["if-match"]).toBe("etag-1111-1");
    expect(puts[0].body.change).toEqual({ tool: "add_sale_line", editCount: 1 });
    expect(answer.version).toBe(2);
    expect(answer.previousVersion).toBe(1);
    expect(answer.lineCount).toBe(before + 1);
    expect(answer.movedFigures.length).toBeGreaterThan(0);
    expect(answer).not.toHaveProperty("lines");
    expect(answer).not.toHaveProperty("book");
    expect(session.cloud.etag).toBe("etag-1111-2");
  });

  it("add_bank_line takes the bank code and account without the format's prefix and stores them under the format's names", async () => {
    const session = await openSavedBook(store);

    await HOSTED_WRITE_OVERRIDES.add_bank_line.handler(session, {
      entryNumber: "TXN-9002",
      postingDate: "2025-06-20",
      accountMainID: "current-account",
      amount: 300,
      debitCreditCode: "D",
      bankAccountID: "current-account",
      bankCode: "DR",
      detailComment: "Acme Ltd",
    });

    const added = session.lines.find((line) => line.entryNumber === "TXN-9002");
    expect(added).toMatchObject({ "sourceJournalID": "bank", "diya-gl:bankCode": "DR", "diya-gl:bankAccountID": "current-account" });
    expect(added).not.toHaveProperty("bankCode");
    expect(added).not.toHaveProperty("bankAccountID");
  });

  it("a save past the account's 20 books names the Accounting page, where the person can delete one", async () => {
    const session = await openSavedBook(store);
    store.fetch.mockImplementation(async () =>
      Response.json({ message: "book-limit-reached", error: { code: "book-limit-reached" } }, { status: 403 }),
    );

    await expect(addSale(session)).rejects.toThrow(`Open one from ${BASE}/accounting/ and delete it there`);
  });

  it("a line edit leaves the session as it was when the book changed in the account meanwhile", async () => {
    const session = await openSavedBook(store);
    store.books.get(session.cloud.bookId).metadata.latestETag = "changed-elsewhere";
    const { book, lines, cloud } = session;

    await expect(addSale(session)).rejects.toThrow(STALE_BOOK_MESSAGE);

    expect(session.book).toBe(book);
    expect(session.lines).toBe(lines);
    expect(session.cloud).toEqual(cloud);
  });

  it("a line edit refuses with no saved DIYA-GL book open, and makes no call", async () => {
    await expect(addSale(createSession())).rejects.toThrow(/open_book/);
    expect(store.fetch).not.toHaveBeenCalled();
  });

  it("the next free entry number follows the highest TXN- number at its width, and starts at TXN-0001", () => {
    expect(nextEntryNumber([])).toBe("TXN-0001");
    expect(nextEntryNumber([{ entryNumber: "TXN-0009" }, { entryNumber: "STRIPE-ch_1" }, { entryNumber: "TXN-0012" }])).toBe("TXN-0013");
    expect(nextEntryNumber([{ entryNumber: "TXN-99999" }])).toBe("TXN-100000");
  });

  for (const [tool, fields] of [
    ["add_sale_line", { ...SALE, entryNumber: undefined }],
    [
      "add_purchase_line",
      {
        postingDate: "2025-06-16",
        accountMainID: "stock-and-materials",
        amount: 240,
        documentType: "invoice",
        detailComment: "Supplier Ltd",
        taxCode: "S",
        taxRate: 0.2,
      },
    ],
    [
      "add_bank_line",
      {
        postingDate: "2025-06-20",
        accountMainID: "current-account",
        amount: 300,
        debitCreditCode: "D",
        bankAccountID: "current-account",
        bankCode: "DR",
      },
    ],
  ]) {
    it(`${tool} gives a line with no entry number the next free one and names it in the answer`, async () => {
      const session = await openSavedBook(store);
      const expected = nextEntryNumber(session.lines);

      const answer = await HOSTED_WRITE_OVERRIDES[tool].handler(
        session,
        Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)),
      );

      expect(answer.entryNumber).toBe(expected);
      expect(session.lines.filter((line) => line.entryNumber === expected)).toHaveLength(1);
      await HOSTED_WRITE_OVERRIDES.change_line.handler(session, { entryNumber: expected, amount: 7 });
      expect(session.lines.find((line) => line.entryNumber === expected).amount).toBe(7);
    });
  }

  it("add_sale_line keeps the entry number the caller gives", async () => {
    const session = await openSavedBook(store);
    expect((await addSale(session)).entryNumber).toBe("TXN-9001");
  });

  it("add_sale_line sets the sales journal on the line, whatever the caller sends", async () => {
    const session = await openSavedBook(store);

    await addSale(session, { ...SALE, sourceJournalID: "purchases" });

    expect(session.lines.find((line) => line.entryNumber === "TXN-9001").sourceJournalID).toBe("sales");
  });

  it("a sale on D or a purchase on C that is no credit note is refused with what to do, and saves nothing", async () => {
    const session = await openSavedBook(store);
    for (const [tool, debitCreditCode, words] of [
      ["add_sale_line", "D", "This sale is on D"],
      ["add_purchase_line", "C", "This purchase is on C"],
    ]) {
      const adding = HOSTED_WRITE_OVERRIDES[tool].handler(session, { ...SALE, debitCreditCode });
      await expect(adding).rejects.toThrow(words);
      await expect(adding).rejects.toThrow("A refund is a credit note: give documentType credit-note and leave debitCreditCode out.");
      expect(store.calls).toHaveLength(0);
    }
  });

  it("a sale that states its journal's own side is kept without it, and a credit note keeps the other side", async () => {
    const session = await openSavedBook(store);
    await addSale(session, { ...SALE, debitCreditCode: "C" });
    expect(session.lines.at(-1)).not.toHaveProperty("debitCreditCode");
    await addSale(session, { ...SALE, entryNumber: "TXN-9002", documentType: "credit-note", debitCreditCode: "D" });
    expect(session.lines.at(-1)).toMatchObject({ documentType: "credit-note", debitCreditCode: "D" });
  });

  it("change_line applies each named field to the line as one saved change, in order", async () => {
    const session = await openSavedBook(store);
    await addSale(session);
    store.calls.length = 0;

    const answer = await HOSTED_WRITE_OVERRIDES.change_line.handler(session, {
      entryNumber: "TXN-9001",
      amount: 1250,
      postingDate: "2025-06-14",
      detailComment: "Acme Holdings Ltd",
      documentReference: "INV-9001A",
    });

    const puts = store.calls.filter((call) => call.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].body.change).toEqual({ tool: "change_line", editCount: 4 });
    expect(answer.version).toBe(3);
    expect(session.lines.find((line) => line.entryNumber === "TXN-9001")).toMatchObject({
      amount: 1250,
      postingDate: "2025-06-14",
      detailComment: "Acme Holdings Ltd",
      documentReference: "INV-9001A",
    });
  });

  it("change_line makes a sale entered as a debit a credit note, or an ordinary sale, as the person says", async () => {
    const { change_line: tool } = HOSTED_WRITE_OVERRIDES;
    const lineOf = (session, entryNumber) => session.lines.find((line) => line.entryNumber === entryNumber);
    const session = await openSavedBook(store);
    await addSale(session, { ...SALE, entryNumber: "TXN-9001" });
    await addSale(session, { ...SALE, entryNumber: "TXN-9002" });
    session.lines = session.lines.map((line) => (/^TXN-900[12]$/.test(line.entryNumber) ? { ...line, debitCreditCode: "D" } : line));

    const refund = await tool.handler(session, { entryNumber: "TXN-9001", isRefund: true });
    expect(lineOf(session, "TXN-9001")).toMatchObject({ documentType: "credit-note" });
    expect(lineOf(session, "TXN-9001")).not.toHaveProperty("debitCreditCode");
    expect(refund.movedFigures.length).toBeGreaterThan(0);
    expect(session.book["diya-gl:history"].at(-1)).toMatchObject({ op: "settleLineSide", tool: "change_line" });

    const sale = await tool.handler(session, { entryNumber: "TXN-9002", isRefund: false });
    expect(lineOf(session, "TXN-9002").documentType).toBe(SALE.documentType);
    expect(lineOf(session, "TXN-9002")).not.toHaveProperty("debitCreditCode");
    expect(sale.movedFigures).toEqual([]);
    await expect(tool.handler(session, { entryNumber: "TXN-9002", isRefund: true })).rejects.toThrow("no sale entered as a debit");
  });

  it("change_line refuses with no field to change, and makes no call", async () => {
    const session = await openSavedBook(store);

    await expect(HOSTED_WRITE_OVERRIDES.change_line.handler(session, { entryNumber: "TXN-9001" })).rejects.toThrow(/at least one field/);
    expect(store.fetch).not.toHaveBeenCalled();
  });

  it("remove_line reverses a posted line with the reason and saves the book under its own name", async () => {
    const session = await openSavedBook(store);
    await addSale(session);
    const before = session.lines.length;
    store.calls.length = 0;

    await HOSTED_WRITE_OVERRIDES.remove_line.handler(session, { entryNumber: "TXN-9001", reason: "Sale entered twice" });

    expect(session.lines).toHaveLength(before + 1);
    expect(session.lines.find((line) => line.entryNumber === "TXN-9001")).toBeDefined();
    expect(JSON.stringify(session.book)).toContain("Sale entered twice");
    expect(store.calls.find((call) => call.method === "PUT").body.change).toEqual({ tool: "remove_line", editCount: 1 });
  });

  it("remove_line without a reason is refused with the engine's message and saves nothing", async () => {
    const session = await openSavedBook(store);
    await addSale(session);
    store.calls.length = 0;

    await expect(HOSTED_WRITE_OVERRIDES.remove_line.handler(session, { entryNumber: "TXN-9001" })).rejects.toThrow(
      /removeLine needs a reason for removing the line/,
    );
    expect(store.calls.find((call) => call.method === "PUT")).toBeUndefined();
  });

  const ACCRUAL = {
    documentReference: "JNL-101",
    reason: "March rent, invoiced in April",
    entryType: "adjusting",
    postingDate: "2026-03-31",
    lines: [
      { entryNumber: "TXN-9101", accountMainID: "insurance", debitCreditCode: "D", amount: 600 },
      { entryNumber: "TXN-9102", accountMainID: "accruals-and-deferred-income", debitCreditCode: "C", amount: 600 },
    ],
  };

  async function openSavedBookWithAccrualsAccount() {
    const session = await openSavedBook(store);
    session.book.accounts.liabilities["accruals-and-deferred-income"] = { accountMainDescription: "Accruals and deferred income" };
    return session;
  }

  it("add_journal_entry marked as an accrual reverses every line on the day after the period end, saved under its own name", async () => {
    const session = await openSavedBookWithAccrualsAccount();

    const answer = await HOSTED_WRITE_OVERRIDES.add_journal_entry.handler(session, { ...ACCRUAL, accrual: true });

    const entry = session.lines.filter((line) => line.documentReference === "JNL-101");
    expect(entry.map((line) => line["diya-gl:reverseOn"])).toEqual(["2026-04-01", "2026-04-01"]);
    expect(entry.map((line) => [line.sourceJournalID, line.entryType, line.detailComment])).toEqual([
      ["journal", "adjusting", "March rent, invoiced in April"],
      ["journal", "adjusting", "March rent, invoiced in April"],
    ]);
    const puts = store.calls.filter((call) => call.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].body.change).toEqual({ tool: "add_journal_entry", editCount: 1 });
    expect(answer.movedFigures.length).toBeGreaterThan(0);
  });

  it("add_journal_entry not marked as an accrual writes no reversal date", async () => {
    const session = await openSavedBookWithAccrualsAccount();

    await HOSTED_WRITE_OVERRIDES.add_journal_entry.handler(session, ACCRUAL);

    const entry = session.lines.filter((line) => line.documentReference === "JNL-101");
    expect(entry).toHaveLength(2);
    expect(entry.some((line) => "diya-gl:reverseOn" in line)).toBe(false);
  });

  it("add_journal_entry refuses an entry on an account a register gives its figure, and saves nothing", async () => {
    const session = await openSavedBookWithAccrualsAccount();
    const lines = session.lines;

    await expect(
      HOSTED_WRITE_OVERRIDES.add_journal_entry.handler(session, {
        ...ACCRUAL,
        lines: [ACCRUAL.lines[0], { ...ACCRUAL.lines[1], accountMainID: "current-account" }],
      }),
    ).rejects.toThrow(/the bank workbook gives that account its figure/);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
    expect(session.lines).toBe(lines);
  });

  it("add_journal_entry takes two or more lines", () => {
    expect(inputOf("add_journal_entry").safeParse({ ...ACCRUAL, accrual: true }).success).toBe(true);
    expect(inputOf("add_journal_entry").safeParse({ ...ACCRUAL, lines: [ACCRUAL.lines[0]] }).success).toBe(false);
    expect(inputOf("add_journal_entry").safeParse({ ...ACCRUAL, entryType: "accrual" }).success).toBe(false);
  });

  it("set_dividend sets the company's dividend and saves the book under its own name", async () => {
    const session = await openSavedBook(store);

    await HOSTED_WRITE_OVERRIDES.set_dividend.handler(session, { boardMeetingDate: "2025-06-30", amount: 5000 });

    expect(session.book.dividends).toEqual([{ boardMeetingDate: "2025-06-30", amount: 5000 }]);
    expect(store.calls.find((call) => call.method === "PUT").body.change).toEqual({ tool: "set_dividend", editCount: 1 });
  });

  async function openSavedPartnershipBook() {
    const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-se-vat") });
    session.book.entityInformation["diya-gl:businessStructure"] = "partnership";
    await saveBook(session, { cloud: true, bookId: "11111111-2222-4333-8444-555555555555", newBook: true });
    store.calls.length = 0;
    store.fetch.mockClear();
    return session;
  }

  const PARTNERS = [
    { partnerID: "P1", name: "Alex Mason", profitShare: 60, salary: 10000, capitalOpening: 5000 },
    { partnerID: "P2", name: "Sam Mason", profitShare: 40, interestOnCapitalRate: 5, currentOpening: -250 },
  ];

  it("set_partners replaces a partnership's partners register and saves the book under its own name", async () => {
    const session = await openSavedPartnershipBook();

    await HOSTED_WRITE_OVERRIDES.set_partners.handler(session, { partners: PARTNERS });

    expect(session.book.partners).toEqual(PARTNERS);
    const put = store.calls.find((call) => call.method === "PUT");
    expect(put.body.change).toEqual({ tool: "set_partners", editCount: 1 });
  });

  it("set_partners refuses a sole trader's book with the engine's message, and saves nothing", async () => {
    const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-se-vat") });
    await saveBook(session, { cloud: true, bookId: "11111111-2222-4333-8444-555555555555", newBook: true });
    store.calls.length = 0;

    await expect(HOSTED_WRITE_OVERRIDES.set_partners.handler(session, { partners: PARTNERS })).rejects.toThrow(
      /refuses a sole trader's book/,
    );
    expect(session.book.partners).toBeUndefined();
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("set_partners takes the register's fields, each partner's id, name and profit share required", () => {
    expect(inputOf("set_partners").safeParse({ partners: PARTNERS }).success).toBe(true);
    expect(inputOf("set_partners").safeParse({ partners: [{ partnerID: "P1", name: "Alex Mason" }] }).success).toBe(false);
    expect(inputOf("set_partners").safeParse({ partners: [{ ...PARTNERS[0], capitalClass: "loan" }] }).success).toBe(false);
  });

  describe("set_partners and the partners' personal tax details", () => {
    const STORED = [
      { partnerID: "P1", name: "Alex Mason", profitShare: 50, utr: "1234567890", nino: "AB123456C" },
      { partnerID: "P2", name: "Sam Mason", profitShare: 30, utr: "2345678901" },
      { partnerID: "P3", name: "Kit Mason", profitShare: 20, nino: "CE234567A" },
    ];

    async function openWithStoredPartners() {
      const session = await openSavedPartnershipBook();
      session.book.partners = structuredClone(STORED);
      return session;
    }

    const byId = (session, id) => session.book.partners.find((partner) => partner.partnerID === id);

    it("lists no utr or nino input", () => {
      const partner = HOSTED_WRITE_OVERRIDES.set_partners.inputSchema.partners.element.shape;
      expect(Object.keys(partner)).not.toContain("utr");
      expect(Object.keys(partner)).not.toContain("nino");
      expect(HOSTED_WRITE_OVERRIDES.set_partners.description).not.toMatch(/utr|nino|national insurance|taxpayer reference/i);
    });

    it("keeps a kept partner's stored values", async () => {
      const session = await openWithStoredPartners();
      await HOSTED_WRITE_OVERRIDES.set_partners.handler(session, {
        partners: [
          { partnerID: "P1", name: "Alex Mason", profitShare: 70 },
          { partnerID: "P2", name: "Sam Mason", profitShare: 30 },
        ],
      });
      expect(byId(session, "P1")).toMatchObject({ profitShare: 70, utr: "1234567890", nino: "AB123456C" });
      expect(byId(session, "P2")).toMatchObject({ utr: "2345678901" });
      expect(byId(session, "P2").nino).toBeUndefined();
    });

    it("keeps the stored values of a partner renamed under the same id", async () => {
      const session = await openWithStoredPartners();
      await HOSTED_WRITE_OVERRIDES.set_partners.handler(session, {
        partners: [
          { partnerID: "P1", name: "Alexandra Mason", profitShare: 50 },
          { partnerID: "P2", name: "Sam Mason", profitShare: 30 },
          { partnerID: "P3", name: "Kit Mason", profitShare: 20 },
        ],
      });
      expect(byId(session, "P1")).toMatchObject({ name: "Alexandra Mason", utr: "1234567890", nino: "AB123456C" });
      expect(byId(session, "P3")).toMatchObject({ nino: "CE234567A" });
    });

    it("gives an added partner no utr or nino, and drops a removed partner's values", async () => {
      const session = await openWithStoredPartners();
      await HOSTED_WRITE_OVERRIDES.set_partners.handler(session, {
        partners: [
          { partnerID: "P1", name: "Alex Mason", profitShare: 60 },
          { partnerID: "P4", name: "Robin Mason", profitShare: 40 },
        ],
      });
      expect(session.book.partners.map((partner) => partner.partnerID)).toEqual(["P1", "P4"]);
      expect(byId(session, "P4").utr).toBeUndefined();
      expect(byId(session, "P4").nino).toBeUndefined();
      expect(JSON.stringify(session.book.partners)).not.toMatch(/2345678901|CE234567A/);
    });

    it("ignores a utr or nino that the caller sends: the stored value stays, and an added partner gets none", async () => {
      const session = await openWithStoredPartners();
      await HOSTED_WRITE_OVERRIDES.set_partners.handler(session, {
        partners: [
          { partnerID: "P1", name: "Alex Mason", profitShare: 60, utr: "9999999999", nino: "ZZ999999Z" },
          { partnerID: "P4", name: "Robin Mason", profitShare: 40, utr: "8888888888", nino: "YY888888Y" },
        ],
      });
      expect(byId(session, "P1")).toMatchObject({ utr: "1234567890", nino: "AB123456C" });
      expect(byId(session, "P4").utr).toBeUndefined();
      expect(byId(session, "P4").nino).toBeUndefined();
      expect(JSON.stringify(session.book.partners)).not.toMatch(/9999999999|ZZ999999Z|8888888888|YY888888Y/);
    });

    it("strips a utr or nino that the caller sends before the handler runs", () => {
      const parsed = inputOf("set_partners").parse({
        partners: [{ partnerID: "P1", name: "Alex Mason", profitShare: 100, utr: "9999999999", nino: "ZZ999999Z" }],
      });
      expect(parsed.partners[0]).not.toHaveProperty("utr");
      expect(parsed.partners[0]).not.toHaveProperty("nino");
    });

    it("answers without printing a utr or nino, also when a partner with both is removed", async () => {
      const session = await openWithStoredPartners();
      const answer = await HOSTED_WRITE_OVERRIDES.set_partners.handler(session, {
        partners: [{ partnerID: "P2", name: "Sam Mason", profitShare: 100 }],
      });
      expect(answer.movedFigures.length).toBeGreaterThan(0);
      expect(JSON.stringify(answer)).not.toMatch(/1234567890|2345678901|AB123456C|CE234567A|utr|nino/i);
    });
  });

  it("reverse_entry reverses every line of a journal entry with the other debit or credit, keeps the entry, and saves under its own name", async () => {
    const session = await openSavedBookWithAccrualsAccount();
    await HOSTED_WRITE_OVERRIDES.add_journal_entry.handler(session, ACCRUAL);
    store.calls.length = 0;

    const answer = await HOSTED_WRITE_OVERRIDES.reverse_entry.handler(session, {
      entryNumber: "TXN-9101",
      reason: "Posted to the wrong year",
    });

    const entry = session.lines.filter((line) => line.documentReference === "JNL-101");
    expect(entry.map((line) => [line.entryNumber, line.debitCreditCode, line["diya-gl:reversesEntry"] ?? null])).toEqual([
      ["TXN-9101", "D", null],
      ["TXN-9102", "C", null],
      ["TXN-9101-R1", "C", "TXN-9101"],
      ["TXN-9102-R1", "D", "TXN-9102"],
    ]);
    expect(entry.slice(2).map((line) => [line.postingDate, line.detailComment])).toEqual([
      ["2026-03-31", "Posted to the wrong year"],
      ["2026-03-31", "Posted to the wrong year"],
    ]);
    const puts = store.calls.filter((call) => call.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].body.change).toEqual({ tool: "reverse_entry", editCount: 1 });
    expect(answer.movedFigures.length).toBeGreaterThan(0);
  });

  it("reverse_entry reverses a sale as a credit note dated postingDate", async () => {
    const session = await openSavedBook(store);
    await addSale(session);

    await HOSTED_WRITE_OVERRIDES.reverse_entry.handler(session, {
      entryNumber: "TXN-9001",
      reason: "Invoice raised twice",
      postingDate: "2025-07-01",
    });

    const mirror = session.lines.find((line) => line["diya-gl:reversesEntry"] === "TXN-9001");
    expect([mirror.entryNumber, mirror.sourceJournalID, mirror.documentType, mirror.amount, mirror.postingDate]).toEqual([
      "TXN-9001-R1",
      "sales",
      "credit-note",
      1200,
      "2025-07-01",
    ]);
  });

  it("reverse_entry refuses an entry already reversed, and saves nothing", async () => {
    const session = await openSavedBook(store);
    await addSale(session);
    await HOSTED_WRITE_OVERRIDES.reverse_entry.handler(session, { entryNumber: "TXN-9001", reason: "Invoice raised twice" });
    const lines = session.lines;
    store.calls.length = 0;

    await expect(
      HOSTED_WRITE_OVERRIDES.reverse_entry.handler(session, { entryNumber: "TXN-9001", reason: "Invoice raised twice" }),
    ).rejects.toThrow(/already reversed/);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
    expect(session.lines).toBe(lines);
  });

  it("reverse_entry takes an entryNumber and a reason", () => {
    expect(inputOf("reverse_entry").safeParse({ entryNumber: "TXN-1", reason: "Duplicate" }).success).toBe(true);
    expect(inputOf("reverse_entry").safeParse({ entryNumber: "TXN-1" }).success).toBe(false);
  });

  it.each([
    ["add_sale_line", { ...SALE, accountMainID: "4000" }],
    ["add_purchase_line", { ...SALE, accountMainID: "5000" }],
    ["add_journal_entry", { ...ACCRUAL, lines: [ACCRUAL.lines[0], { ...ACCRUAL.lines[1], accountMainID: "2350" }] }],
    ["import_statement", { bankAccountID: "1200", base64: "x" }],
    ["set_statement_balance", { account: "1200", date: "2025-06-30", balance: 10 }],
  ])("%s refuses an account that the book does not have, names the chart tool, and saves nothing", async (tool, params) => {
    const session = await openSavedBook(store);
    await expect(HOSTED_WRITE_OVERRIDES[tool].handler(session, params)).rejects.toThrow(
      /^The open DIYA-GL book has no account "\d{4}"\. .* call the chart tool/,
    );
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("the hosted tools name each account by an id that a chart has, and by no number", () => {
    const names = new Set(Object.values(ACCOUNT_CODES).flatMap((accounts) => accounts.map(({ longCode }) => longCode)));
    const said = hostedToolNames("ci").flatMap((name) => {
      const { description, inputSchema } = HOSTED_OVERRIDES[name] ?? BOOK_READ_TOOLS[name] ?? {};
      return description ? [`${description} ${JSON.stringify(z.toJSONSchema(z.object(inputSchema)))}`] : [];
    });
    expect(said.length).toBeGreaterThan(20);
    for (const id of [
      "current-account",
      "trade-debtors",
      "rent-and-rates",
      "accruals-and-deferred-income",
      "prepayments-and-accrued-income",
    ]) {
      expect([...names], id).toContain(id);
      expect(said.join(" "), id).toContain(id);
    }
    for (const words of said) {
      expect(words).not.toMatch(/\(\d{4}\)|\d{4} to \d{4}|\d{4}=|(?:account|such as|for example) \(?[1-6]\d{3}\b/);
    }
  });

  it("set_statement_balance records a bank account's statement balance, replacing the same day's, and changes no line", async () => {
    const session = await openSavedBook(store);
    const lines = session.lines;

    await HOSTED_WRITE_OVERRIDES.set_statement_balance.handler(session, { account: "current-account", date: "2025-06-30", balance: 1000 });
    await HOSTED_WRITE_OVERRIDES.set_statement_balance.handler(session, {
      account: "current-account",
      date: "2025-05-31",
      balance: -250.5,
    });
    await HOSTED_WRITE_OVERRIDES.set_statement_balance.handler(session, {
      account: "current-account",
      date: "2025-06-30",
      balance: 3412.5,
    });

    expect(session.book["diya-gl:statementBalances"]).toEqual({
      "current-account": [
        { date: "2025-05-31", balance: -250.5 },
        { date: "2025-06-30", balance: 3412.5 },
      ],
    });
    expect(session.lines).toEqual(lines);
    const puts = store.calls.filter((call) => call.method === "PUT");
    expect(puts).toHaveLength(3);
    expect(puts[2].body.change).toEqual({ tool: "set_statement_balance", editCount: 1 });
  });

  it("set_statement_balance says every book stores the balance and only a company's book checks the bank lines against it", () => {
    const { description } = HOSTED_WRITE_OVERRIDES.set_statement_balance;
    expect(description).toContain("Every DIYA-GL book stores the balance");
    expect(description).toContain("a company's book also checks its bank lines against it");
  });

  it("set_statement_balance refuses an account the chart does not declare as a bank account, and saves nothing", async () => {
    const session = await openSavedBook(store);
    const book = session.book;

    await expect(
      HOSTED_WRITE_OVERRIDES.set_statement_balance.handler(session, { account: "sales-product-a", date: "2025-06-30", balance: 10 }),
    ).rejects.toThrow(/bank account declared in the book's own chart/);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
    expect(session.book).toBe(book);
  });

  it("new_book saves a new version 4 bookId with no if-match and opens it", async () => {
    const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });

    const answer = await HOSTED_WRITE_OVERRIDES.new_book.handler(session, {
      product: "se",
      businessName: "New Trade",
      yearEnd: "2027-04-05",
    });

    const puts = store.calls.filter((call) => call.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].headers).not.toHaveProperty("if-match");
    expect(puts[0].body.change).toEqual({ tool: "new_book" });
    expect(answer.bookId).toMatch(V4_UUID);
    expect(answer.version).toBe(1);
    expect(answer.lineCount).toBe(0);
    expect(session.cloud.bookId).toBe(answer.bookId);
  });

  it("roll_forward saves the next year as a new bookId and never writes the open book", async () => {
    const session = await openSavedBook(store);
    const priorBookId = session.cloud.bookId;

    const answer = await HOSTED_WRITE_OVERRIDES.roll_forward.handler(session, {});

    const puts = store.calls.filter((call) => call.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].pathname).not.toContain(priorBookId);
    expect(puts[0].headers).not.toHaveProperty("if-match");
    expect(answer.priorBookId).toBe(priorBookId);
    expect(answer.bookId).toMatch(V4_UUID);
    expect(answer.bookId).not.toBe(priorBookId);
    expect(store.books.get(priorBookId).metadata.latestVersion).toBe(1);
    expect(Array.isArray(answer.failedRollChecks)).toBe(true);
  });

  it.each([true, false])(
    "roll_forward gives the next year's book the VAT Flat Rate Scheme that the open book declares: %s",
    async (onScheme) => {
      const session = await openSavedBook(store);
      if (onScheme) session.book = withFlatRateScheme(session.book);
      await HOSTED_WRITE_OVERRIDES.roll_forward.handler(session, {});
      const put = store.calls.find((call) => call.method === "PUT");
      const { book } = await readBookSource(Buffer.from(put.body.zipBase64, "base64"), "next.zip", { products: PRODUCTS });
      expect(declaresFlatRateScheme(book)).toBe(onScheme);
    },
  );

  it("roll_forward keeps the flat rate percentage of the open book's VAT table, so the next year gives the scheme's return too", async () => {
    const session = await openSavedBook(store);
    const { book: open } = session;
    session.book = { ...open, tax: { ...open.tax, vat: { ...open.tax?.vat, flatRateScheme: true, flatRatePercentage: 0.125 } } };
    await HOSTED_WRITE_OVERRIDES.roll_forward.handler(session, {});
    const put = store.calls.find((call) => call.method === "PUT");
    const { book } = await readBookSource(Buffer.from(put.body.zipBase64, "base64"), "next.zip", { products: PRODUCTS });
    expect(book.tax.vat).toMatchObject({ flatRateScheme: true, flatRatePercentage: 0.125 });
  });

  it("undo_book_change saves the version before the latest as the next version, with the latest etag", async () => {
    const session = await openSavedBook(store);
    const original = session.lines.length;
    await addSale(session);
    store.calls.length = 0;

    const answer = await HOSTED_WRITE_OVERRIDES.undo_book_change.handler(session, {});

    expect(store.calls.map((call) => `${call.method} ${call.pathname}`)).toEqual([
      "GET /api/v1/books",
      `GET /api/v1/books/${session.cloud.bookId}/versions/1`,
      `PUT /api/v1/books/${session.cloud.bookId}`,
    ]);
    const put = store.calls[2];
    expect(put.headers["if-match"]).toBe("etag-1111-2");
    expect(put.body.change).toEqual({ tool: "undo_book_change", restoredVersion: 1 });
    expect(put.body.zipBase64).toBe(store.books.get(session.cloud.bookId).zips.get(1));
    expect(answer).toMatchObject({ version: 3, restoredVersion: 1, previousVersion: 2, lineCount: original });
    expect(answer.movedFigures.length).toBeGreaterThan(0);
    const restored = await readBookSource(Buffer.from(put.body.zipBase64, "base64"), "b.zip", { products: PRODUCTS });
    expect(restored.lines).toHaveLength(original);
  });

  // A sale of £1,330 and the receipt that a confirmed match settles it with.
  async function openBookWithASettledSale() {
    const session = await openSavedBook(store);
    await addSale(session, { ...SALE, amount: 1330 });
    const receipt = {
      "entryNumber": "TXN-9002",
      "sourceJournalID": "bank",
      "postingDate": "2025-06-20",
      "accountMainID": "current-account",
      "diya-gl:bankAccountID": "current-account",
      "diya-gl:bankCode": "DR",
      "debitCreditCode": "D",
      "amount": 1330,
      "documentType": "bank-statement",
      "documentReference": "BNK-9002",
      "detailComment": "Acme Ltd",
      "taxCode": "OS",
      "taxRate": 0,
      "diya-gl:settlesEntry": { state: "confirmed", entries: [{ entryNumber: SALE.entryNumber, amount: 1330 }] },
    };
    session.lines = [...session.lines, receipt];
    const { bookId, clientId } = session.cloud;
    await saveBook(session, { cloud: true, bookId, clientId });
    store.calls.length = 0;
    return session;
  }

  const answerOf = async (session, name, args) => {
    const response = await handleMcpRequest(
      new Request(`${BASE}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", "accept": "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      }),
      { session, toolNames: hostedToolNames("prod"), overrides: HOSTED_OVERRIDES },
    );
    return (await response.json()).result;
  };

  it("an edit after which the saved book would not open is refused in words a person can use, and undo_book_change works after it", async () => {
    const session = await openBookWithASettledSale();
    const { book, lines, cloud } = session;

    const refused = await answerOf(session, "change_line", { entryNumber: SALE.entryNumber, amount: 1 });

    expect(refused.isError).toBe(true);
    const [{ text }] = refused.content;
    expect(text).toMatch(/^Refused, because the saved DIYA-GL book would not open again\. TXN-9001 is £1\.00 but .* £1,330\.00 of it\./);
    expect(text).toMatch(/TXN-9002, the payment of £1,330\.00 on 20 June 2025, settles TXN-9001: take its match off first, /);
    expect(text).toMatch(/Nothing was saved, and the DIYA-GL book is as it was\. .* at https:\/\/\S+ and work on it there\.$/);
    expect(text).not.toMatch(/clearMatch|changeLineAmount|diya-gl:|edits\[/);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
    expect([session.book, session.lines, session.cloud]).toEqual([book, lines, cloud]);

    const undone = await answerOf(session, "undo_book_change", {});
    expect(undone.isError, JSON.stringify(undone.content)).toBeFalsy();
    expect(undone.structuredContent).toMatchObject({ restoredVersion: 2, previousVersion: 3, version: 4, lineCount: lines.length - 1 });
  });

  it("an edit is in the book's history under the tool's name, by the connector", async () => {
    const session = await openSavedBook(store);
    await addSale(session);
    const { events } = await HISTORY_TOOL.handler({ book: null, lines: null }, { book: session.book, lines: session.lines });
    expect(events.at(-1)).toMatchObject({ op: "addSaleLine", tool: "add_sale_line", via: "hosted-mcp", by: "DIY Accounting Submit MCP" });
  });

  it.each(["bst", "se", "taxi"])("a new %s book that states no tax rates is saved, changed and taken back", async (product) => {
    const book = buildNewBook({ product, businessName: "Harbour Bakery", yearEnd: "2027-04-05" });
    const [account] = Object.keys(book.accounts.sales);
    const sale = (entryNumber, amount) => ({
      entryNumber,
      postingDate: "2026-05-04",
      sourceJournalID: "sales",
      accountMainID: account,
      amount,
    });
    const line = { ...sale("S1", 210), amountCurrency: "GBP" };
    const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
    const bytes = Buffer.from(JSON.stringify({ format: "diya-gl", version: 1, product, book, lines: [line] }));
    Object.assign(session, await readBookSource(bytes, "book.json", { products: PRODUCTS }));
    const bookId = "22222222-2222-4333-8444-555555555555";
    await saveBook(session, { cloud: true, bookId, newBook: true });
    await addSale(session, sale("S2", 48));

    const answer = await HOSTED_WRITE_OVERRIDES.undo_book_change.handler(session, {});

    expect(answer).toMatchObject({ version: 3, restoredVersion: 1, lineCount: 1 });
    expect(answer.movedFigures.length).toBeGreaterThan(0);
    const saved = await readBookSource(Buffer.from(store.books.get(bookId).zips.get(3), "base64"), "b.zip", { products: PRODUCTS });
    const changed = await readBookSource(Buffer.from(store.books.get(bookId).zips.get(2), "base64"), "b.zip", { products: PRODUCTS });
    for (const { book: kept } of [changed, saved]) expect(kept).not.toHaveProperty("tax");

    for (const [name, params] of [["report"], ["chart"], ["pack", { name: "accountant" }]])
      expect(await (BOOK_READ_TOOLS[name] ?? HOSTED_OVERRIDES[name]).handler(session, params ?? {}), name).toBeTruthy();
    expect(session.book).not.toHaveProperty("tax");
    const rolled = await HOSTED_WRITE_OVERRIDES.roll_forward.handler(session);
    expect(rolled.priorBookId).toBe(bookId);
  });

  it("undo_book_change refuses a version no longer kept, naming the oldest kept and each version's change", async () => {
    store = fakeBookStore({ versionsKept: 2 });
    vi.stubGlobal("fetch", store.fetch);
    const session = await openSavedBook(store);
    await addSale(session);
    await addSale(session, { ...SALE, entryNumber: "TXN-9002", amount: 50 });

    await expect(HOSTED_WRITE_OVERRIDES.undo_book_change.handler(session, { toVersion: 1 })).rejects.toThrow(
      /oldest kept is 2.*"tool":"add_sale_line","editCount":1/,
    );
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(2);
  });

  const STATEMENT_CSV = "Date,Description,Amount,Balance\n10/03/2026,Acme Ltd,500.00,1500.00\n12/03/2026,Fuel,-40.00,1460.00\n";
  const asBase64 = (text) => Buffer.from(text).toString("base64");
  const savedBookOf = async (put) => readBookSource(Buffer.from(put.body.zipBase64, "base64"), "b.zip", { products: PRODUCTS });

  // A one-sheet workbook whose cells are written as inline strings and numbers.
  async function statementWorkbook(rows) {
    const cell = (value, ref) =>
      typeof value === "number" ? `<c r="${ref}"><v>${value}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`;
    const cellRef = (c, r) => String.fromCharCode(65 + c) + (r + 1);
    const sheetRows = rows
      .map((row, r) => `<row r="${r + 1}">${row.map((value, c) => cell(value, cellRef(c, r))).join("")}</row>`)
      .join("");
    const zip = new JSZip();
    zip.file(
      "[Content_Types].xml",
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/></Types>',
    );
    zip.file(
      "xl/workbook.xml",
      '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        '<sheet name="Statement" sheetId="1" r:id="rId1"/></sheets></workbook>',
    );
    zip.file(
      "xl/_rels/workbook.xml.rels",
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" ' +
        'Target="worksheets/sheet1.xml"/></Relationships>',
    );
    zip.file(
      "xl/worksheets/sheet1.xml",
      `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`,
    );
    return zip.generateAsync({ type: "nodebuffer" });
  }

  it("import_statement reads a CSV statement into proposed bank lines, logs the import and saves the book under its own name", async () => {
    const session = await openSavedBook(store);
    const before = session.lines.length;

    const answer = await HOSTED_WRITE_OVERRIDES.import_statement.handler(session, {
      bankAccountID: "current-account",
      dateOrder: "dmy",
      base64: asBase64(STATEMENT_CSV),
      fileName: "march.csv",
    });

    expect(answer).toMatchObject({ format: "csv", accepted: true, version: 2, lineCount: before + 2 });
    expect(answer.balanceCheck.state).toBe("agrees");
    expect(answer).not.toHaveProperty("book");
    expect(answer).not.toHaveProperty("bookLines");
    expect(session.lines).toHaveLength(before + 2);
    for (const entryNumber of answer.importLogEntry.entryNumbers) {
      expect(session.lines.find((line) => line.entryNumber === entryNumber).postingStatus).toBe("proposed");
    }
    const puts = store.calls.filter((call) => call.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].body.change).toEqual({ tool: "import_statement" });
    const saved = await savedBookOf(puts[0]);
    expect(saved.book["diya-gl:importLog"]).toEqual([
      expect.objectContaining({ importID: "IMP-0001", fileName: "march.csv", format: "csv", accepted: true, rowCount: 2 }),
    ]);
    const { events } = await HISTORY_TOOL.handler({ book: null, lines: null }, { book: saved.book, lines: saved.lines });
    expect(events.at(-1)).toMatchObject({ op: "importStatement", tool: "import_statement", via: "hosted-mcp" });
  });

  it("import_statement adds no line when the balances differ, and still logs the refused import", async () => {
    const session = await openSavedBook(store);
    const before = session.lines.length;

    const answer = await HOSTED_WRITE_OVERRIDES.import_statement.handler(session, {
      bankAccountID: "current-account",
      dateOrder: "dmy",
      base64: asBase64(STATEMENT_CSV),
      closingBalance: 9999,
    });

    expect(answer.accepted).toBe(false);
    expect(answer.refusal).toMatch(/No lines were added/);
    expect(answer.proposedLines).toHaveLength(2);
    expect(session.lines).toHaveLength(before);
    expect(session.book["diya-gl:importLog"]).toEqual([expect.objectContaining({ accepted: false, balanceCheck: "differs" })]);
  });

  it("import_statement leaves out the rows a statement read before put in the book, and names the repeat", async () => {
    const session = await openSavedBook(store);
    await HOSTED_WRITE_OVERRIDES.import_statement.handler(session, {
      bankAccountID: "current-account",
      dateOrder: "dmy",
      base64: asBase64(STATEMENT_CSV),
    });
    const after = session.lines.length;

    const again = await HOSTED_WRITE_OVERRIDES.import_statement.handler(session, {
      bankAccountID: "current-account",
      dateOrder: "dmy",
      base64: asBase64(STATEMENT_CSV),
    });

    expect(again.overlap.alreadyInBook).toHaveLength(2);
    expect(again.importLogEntry.repeatOf).toBe("IMP-0001");
    expect(again.repeat).toMatch(/read before/);
    expect(session.lines).toHaveLength(after);
  });

  it("import_statement reads an Excel statement's first sheet", async () => {
    const session = await openSavedBook(store);
    const workbook = await statementWorkbook([
      ["Date", "Description", "Amount", "Balance"],
      ["10/03/2026", "Acme Ltd", 500, 1500],
      ["12/03/2026", "Fuel", -40, 1460],
    ]);

    const answer = await HOSTED_WRITE_OVERRIDES.import_statement.handler(session, {
      bankAccountID: "current-account",
      dateOrder: "dmy",
      base64: workbook.toString("base64"),
      fileName: "march.xlsx",
    });

    expect(answer).toMatchObject({ format: "xlsx", accepted: true });
    expect(answer.statement.rows.map((row) => row.amount)).toEqual([500, -40]);
  });

  it("import_statement fetches the file from an https link", async () => {
    const session = await openSavedBook(store);
    const fileUrl = "https://files.example.com/march.csv";
    vi.stubGlobal("fetch", async (url, init) =>
      String(url) === fileUrl ? new Response(STATEMENT_CSV, { status: 200 }) : store.fetch(url, init),
    );

    const answer = await HOSTED_WRITE_OVERRIDES.import_statement.handler(session, {
      bankAccountID: "current-account",
      dateOrder: "dmy",
      fileUrl,
    });

    expect(answer.accepted).toBe(true);
  });

  it("import_statement asks which way a date reads, and saves nothing until it is told", async () => {
    const session = await openSavedBook(store);
    const before = session.lines.length;

    const answer = await HOSTED_WRITE_OVERRIDES.import_statement.handler(session, {
      bankAccountID: "current-account",
      base64: asBase64(STATEMENT_CSV),
    });

    expect(answer).toMatchObject({ accepted: false, lineCount: before, questions: [{ name: "dateOrder", example: "10/03/2026" }] });
    expect(answer).not.toHaveProperty("book");
    expect(session.lines).toHaveLength(before);
    expect(session.book["diya-gl:importLog"]).toBeUndefined();
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it.each([
    ["new", 1],
    ["held", 0],
  ])("import_statement asks about a row close to a line of the book, and takes the answer %s", async (held, added) => {
    const session = await openSavedBook(store);
    const read = (text, more = {}) =>
      HOSTED_WRITE_OVERRIDES.import_statement.handler(
        session,
        inputOf("import_statement").parse({ bankAccountID: "current-account", dateOrder: "dmy", base64: asBase64(text), ...more }),
      );
    await read(STATEMENT_CSV);
    const before = session.lines.length;
    const nextDay = STATEMENT_CSV.replace("10/03/2026", "11/03/2026");

    const asked = await read(nextDay);
    expect(asked).toMatchObject({ accepted: false, questions: [{ name: "possiblyInBook", row: 0 }] });
    expect(session.lines).toHaveLength(before);

    const answered = await read(nextDay, { possiblyInBook: { 0: held } });
    expect(answered.accepted).toBe(true);
    expect(session.lines).toHaveLength(before + added);
  });

  it("import_statement refuses a link that is not https to a named host, and a call with both or neither file inputs, and saves nothing", async () => {
    const session = await openSavedBook(store);
    const refuse = (params) => HOSTED_WRITE_OVERRIDES.import_statement.handler(session, { bankAccountID: "current-account", ...params });

    for (const fileUrl of [
      "http://files.example.com/a.csv",
      "https://169.254.169.254/latest",
      "https://[::1]/a.csv",
      "https://localhost/a.csv",
    ]) {
      await expect(refuse({ fileUrl }), fileUrl).rejects.toThrow(/https link to a named host/);
    }
    await expect(refuse({})).rejects.toThrow(/one of the two/);
    await expect(refuse({ base64: asBase64(STATEMENT_CSV), fileUrl: "https://files.example.com/a.csv" })).rejects.toThrow(/one of the two/);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("import_statement offers the formats the hosted server reads, and no PDF or photo", () => {
    expect(HOSTED_STATEMENT_FORMATS).toEqual(["csv", "xlsx", "ofx", "qif", "camt053", "mt940"]);
    expect(inputOf("import_statement").safeParse({ bankAccountID: "current-account", base64: "x", format: "pdf" }).success).toBe(false);
  });

  it("upload_book_link answers the upload page on the public address and makes no call", () => {
    const answer = HOSTED_WRITE_OVERRIDES.upload_book_link.handler(createSession(), { clientId: "client 1" });
    expect(answer.uploadLink).toBe(`${BASE}/records.html?clientId=client%201#upload`);
    expect(answer.instruction).toMatch(/DIYA-GL book/);
    expect(store.fetch).not.toHaveBeenCalled();
  });

  it("download_book_link answers the download page for the open book and refuses xlsx for a set of workbooks", async () => {
    const session = await openSavedBook(store);
    const answer = HOSTED_WRITE_OVERRIDES.download_book_link.handler(session, { format: "zip" });
    expect(answer.downloadLink).toBe(`${BASE}/records.html?bookId=${session.cloud.bookId}&format=zip`);
    expect(() => HOSTED_WRITE_OVERRIDES.download_book_link.handler(session, {})).toThrow(/package zip/);
    expect(store.fetch).not.toHaveBeenCalled();
  });
});
