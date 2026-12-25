// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";

import { createSession, openBook, saveBook } from "../lib/book-tools.js";
import { bankLinesCsv, HOSTED_BANK_LINES_OVERRIDES, HOSTED_BANK_LINES_TOOL_NAMES, MAX_BANK_LINES } from "../lib/hosted-bank-lines-tools.js";
import { HOSTED_OVERRIDES, HOSTED_TOOL_NAMES, hostedToolNames, REVIEWER_GROUP } from "../lib/hosted-tools.js";
import { HOSTED_WRITE_OVERRIDES } from "../lib/hosted-write-tools.js";
import { createServer } from "../lib/server.js";
import { fakeBookStore } from "./helpers/fake-book-store.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const BASE = "https://ci.submit.diyaccounting.co.uk";
const HISTORY_TOOL = DIYA_GL_TOOLS.history;

const LINES = [
  { date: "2026-03-10", description: "Acme Ltd, invoice 42", paidIn: 500, balance: 1500 },
  { date: "2026-03-12", description: "Fuel", paidOut: 40, balance: 1460 },
];
const STATEMENT = { bankAccountID: "current-account", openingBalance: 1000, closingBalance: 1460, lines: LINES };

const addBankLines = (session, params) => HOSTED_BANK_LINES_OVERRIDES.add_bank_lines.handler(session, params);
const savedBookOf = async (put) => readBookSource(Buffer.from(put.body.zipBase64, "base64"), "b.zip", { products: PRODUCTS });
const inputOf = () => z.object(HOSTED_BANK_LINES_OVERRIDES.add_bank_lines.inputSchema);

async function openSavedBook(store, bookId = "11111111-2222-4333-8444-555555555555") {
  const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
  await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
  await saveBook(session, { cloud: true, bookId, newBook: true });
  store.calls.length = 0;
  store.fetch.mockClear();
  return session;
}

describe("the hosted add_bank_lines tool", () => {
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

  it("is offered in every environment, prod included, as an undoable change", () => {
    for (const name of HOSTED_BANK_LINES_TOOL_NAMES) {
      expect(HOSTED_TOOL_NAMES, name).toContain(name);
      expect(hostedToolNames("ci"), name).toContain(name);
      expect(hostedToolNames("prod"), name).toContain(name);
      expect(hostedToolNames("ci", [REVIEWER_GROUP]), name).toContain(name);
      expect(HOSTED_OVERRIDES[name].description, name).toBe(HOSTED_BANK_LINES_OVERRIDES[name].description);
      expect(HOSTED_OVERRIDES[name].inputSchema, name).toBe(HOSTED_BANK_LINES_OVERRIDES[name].inputSchema);
    }
    expect(HOSTED_BANK_LINES_OVERRIDES.add_bank_lines.annotations).toEqual(HOSTED_WRITE_OVERRIDES.import_statement.annotations);
    const server = createServer(createSession(), { toolNames: hostedToolNames("prod"), overrides: HOSTED_OVERRIDES });
    expect(Object.keys(server._registeredTools)).toContain("add_bank_lines");
  });

  it("takes the balances and a list of plain lines, and no file", () => {
    expect(inputOf().safeParse(STATEMENT).success).toBe(true);
    expect(inputOf().safeParse({ ...STATEMENT, openingBalance: undefined }).success).toBe(false);
    expect(inputOf().safeParse({ ...STATEMENT, lines: [] }).success).toBe(false);
    expect(inputOf().safeParse({ ...STATEMENT, lines: [{ ...LINES[0], paidIn: -5 }] }).success).toBe(false);
    expect(inputOf().safeParse({ ...STATEMENT, lines: Array(MAX_BANK_LINES + 1).fill(LINES[0]) }).success).toBe(false);
    expect(Object.keys(HOSTED_BANK_LINES_OVERRIDES.add_bank_lines.inputSchema)).not.toContain("base64");
  });

  it("writes the lines as a CSV statement whose header no bank preset claims, quoting a description with a comma", () => {
    const csv = bankLinesCsv(LINES);
    expect(csv.split("\n")[0]).toBe("Transaction date,Details,Money in,Money out,Running balance,Transaction id");
    expect(csv).toContain('2026-03-10,"Acme Ltd, invoice 42",500.00,,1500.00,');
    expect(csv).toContain("2026-03-12,Fuel,,40.00,1460.00,");
  });

  it("adds the lines proposed when the balances agree, logs the import and saves the book", async () => {
    const session = await openSavedBook(store);
    const before = session.lines.length;

    const answer = await addBankLines(session, STATEMENT);

    expect(answer).toMatchObject({ accepted: true, added: 2, version: 2, lineCount: before + 2 });
    expect(answer.balanceCheck.state).toBe("agrees");
    expect(answer).not.toHaveProperty("book");
    expect(answer.lines.map((line) => [line.postingDate, line.debitCreditCode, line.amount, line.postingStatus])).toEqual([
      ["2026-03-10", "D", 500, "proposed"],
      ["2026-03-12", "C", 40, "proposed"],
    ]);
    expect(answer.lines[0].detailComment).toBe("Acme Ltd, invoice 42");
    expect(session.lines).toHaveLength(before + 2);
    const puts = store.calls.filter((call) => call.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].body.change).toEqual({ tool: "add_bank_lines" });
    const saved = await savedBookOf(puts[0]);
    expect(saved.book["diya-gl:importLog"]).toEqual([
      expect.objectContaining({ importID: "IMP-0001", fileName: "add_bank_lines", accepted: true, rowCount: 2, openingSource: "given" }),
    ]);
    expect(saved.book["diya-gl:importLog"][0]).not.toHaveProperty("preset");
    const { events } = await HISTORY_TOOL.handler({ book: null, lines: null }, { book: saved.book, lines: saved.lines });
    expect(events.at(-1)).toMatchObject({ op: "importStatement", tool: "add_bank_lines", via: "hosted-mcp" });
  });

  it("adds nothing and saves nothing when the opening balance and the lines do not come to the closing balance", async () => {
    const session = await openSavedBook(store);
    const before = session.lines.length;

    const answer = await addBankLines(session, { ...STATEMENT, closingBalance: 1500 });

    expect(answer).toMatchObject({ accepted: false, added: 0 });
    expect(answer.balanceCheck.state).toBe("differs");
    expect(answer.refusal).toMatch(/^No lines were added\. .*£40\.00 apart/);
    expect(answer.proposedLines).toHaveLength(2);
    expect(session.lines).toHaveLength(before);
    expect(session.book["diya-gl:importLog"]).toBeUndefined();
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("adds nothing when a running balance breaks, though the totals agree", async () => {
    const session = await openSavedBook(store);
    const lines = [{ ...LINES[0], balance: 1499 }, LINES[1]];

    const answer = await addBankLines(session, { ...STATEMENT, lines });

    expect(answer.accepted).toBe(false);
    expect(answer.balanceCheck.runningBreaks).toHaveLength(2);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("adds nothing and names the book's lines when a line is already in the book", async () => {
    const session = await openSavedBook(store);
    await addBankLines(session, STATEMENT);
    const after = session.lines.length;
    store.calls.length = 0;

    const answer = await addBankLines(session, {
      bankAccountID: "current-account",
      openingBalance: 1460,
      closingBalance: 1450,
      lines: [
        { date: "2026-03-12", description: "Fuel", paidOut: 40 },
        { date: "2026-03-14", description: "Refund", paidIn: 30 },
      ],
    });

    expect(answer).toMatchObject({ accepted: false, added: 0 });
    expect(answer.overlap.alreadyInBook).toHaveLength(1);
    expect(answer.refusal).toMatch(/One line is already in the DIYA-GL book: 2026-03-12 Fuel \(the book's TXN-\d+\)/);
    expect(answer.refusal).toMatch(/give as openingBalance £1420\.00, the balance after the last of them\.$/);
    expect(session.lines).toHaveLength(after);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("asks about a line close to one of the book, and adds it once the person says that it is new", async () => {
    const session = await openSavedBook(store);
    await addBankLines(session, STATEMENT);
    const before = session.lines.length;
    store.calls.length = 0;
    const close = {
      bankAccountID: "current-account",
      openingBalance: 1460,
      closingBalance: 1420,
      lines: [{ date: "2026-03-13", description: "Fuel", paidOut: 40 }],
    };

    const asked = await addBankLines(session, close);
    expect(asked).toMatchObject({ accepted: false, added: 0, questions: [{ name: "possiblyInBook", row: 0 }] });
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);

    const answered = await addBankLines(session, inputOf().parse({ ...close, possiblyInBook: { 0: "new" } }));
    expect(answered).toMatchObject({ accepted: true, added: 1, lineCount: before + 1 });
  });

  it("prints an overdrawn opening balance with the minus before the pound sign", async () => {
    const session = await openSavedBook(store);
    await addBankLines(session, STATEMENT);

    const answer = await addBankLines(session, {
      bankAccountID: "current-account",
      openingBalance: -100,
      closingBalance: -110,
      lines: [
        { date: "2026-03-12", description: "Fuel", paidOut: 40 },
        { date: "2026-03-14", description: "Refund", paidIn: 30 },
      ],
    });

    expect(answer.refusal).toMatch(/give as openingBalance -£140\.00, the balance after the last of them\.$/);
  });

  it("when a line the book holds sits after a new one, gives the opening balance that the remaining lines need", async () => {
    const session = await openSavedBook(store);
    await addBankLines(session, STATEMENT);
    store.calls.length = 0;

    const answer = await addBankLines(session, {
      bankAccountID: "current-account",
      openingBalance: 1490,
      closingBalance: 1450,
      lines: [
        { date: "2026-03-11", description: "Bank charge", paidOut: 30 },
        { date: "2026-03-12", description: "Fuel", paidOut: 40 },
        { date: "2026-03-14", description: "Refund", paidIn: 30 },
      ],
    });

    expect(answer).toMatchObject({ accepted: false, added: 0 });
    expect(answer.refusal).toMatch(/give as openingBalance £1450\.00, so the lines that remain come to the closing balance/);
    expect(answer.refusal).toMatch(/leave out the running balance of each remaining line before the last of them/);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("refuses an amount or a balance with more than two decimals, before reading anything", async () => {
    const session = await openSavedBook(store);
    await expect(addBankLines(session, { ...STATEMENT, lines: [LINES[0], { ...LINES[1], paidOut: 40.005 }] })).rejects.toThrow(
      /Line 2: amounts are in pounds and pence, at most two decimals/,
    );
    await expect(addBankLines(session, { ...STATEMENT, lines: [{ ...LINES[0], balance: 1500.125 }, LINES[1]] })).rejects.toThrow(
      /Line 1: amounts are in pounds and pence/,
    );
    await expect(addBankLines(session, { ...STATEMENT, openingBalance: 1000.001 })).rejects.toThrow(
      /openingBalance and closingBalance are in pounds and pence/,
    );
    expect(
      await addBankLines(session, {
        ...STATEMENT,
        lines: [
          { ...LINES[0], paidIn: 500.1, balance: 1500.1 },
          { ...LINES[1], balance: 1460.1 },
        ],
        closingBalance: 1460.1,
      }),
    ).toMatchObject({ accepted: true });
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(1);
  });

  it("refuses a line with no money or money both ways, or a date that is not a day, before reading anything", async () => {
    const session = await openSavedBook(store);
    const refuse = (line) => addBankLines(session, { ...STATEMENT, lines: [LINES[0], line] });
    await expect(refuse({ date: "2026-03-12", description: "Fuel" })).rejects.toThrow(/Line 2: give the amount as paidIn or as paidOut/);
    await expect(refuse({ date: "2026-03-12", description: "Fuel", paidIn: 1, paidOut: 1 })).rejects.toThrow(/Line 2/);
    await expect(refuse({ date: "12/03/2026", description: "Fuel", paidOut: 40 })).rejects.toThrow(
      /Line 2: date must be a day as YYYY-MM-DD/,
    );
    await expect(refuse({ date: "2026-02-30", description: "Fuel", paidOut: 40 })).rejects.toThrow(/Line 2: date/);
    await expect(refuse({ date: "2026-13-01", description: "Fuel", paidOut: 40 })).rejects.toThrow(/Line 2: date/);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("refuses a bank account the book does not declare, and a session with no saved book open", async () => {
    const session = await openSavedBook(store);
    await expect(addBankLines(session, { ...STATEMENT, bankAccountID: "9999" })).rejects.toThrow(/9999/);
    const empty = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
    await expect(addBankLines(empty, STATEMENT)).rejects.toThrow(/No saved DIYA-GL book is open/);
  });
});
