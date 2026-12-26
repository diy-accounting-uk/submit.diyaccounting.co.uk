// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { createSession, openBook, saveBook } from "../lib/book-tools.js";
import { HOSTED_BANK_LINES_OVERRIDES } from "../lib/hosted-bank-lines-tools.js";
import { HOSTED_OVERRIDES, HOSTED_TOOL_NAMES, hostedToolNames, REVIEWER_GROUP } from "../lib/hosted-tools.js";
import { HOSTED_SOURCE_OVERRIDES, HOSTED_SOURCE_TOOL_NAMES, MAILBOX_ON_HOSTED_MESSAGE } from "../lib/hosted-source-tools.js";
import { createServer } from "../lib/server.js";
import { toolErrorText } from "../lib/tool-error-text.js";
import { pullSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/source-connectors.js";
import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";
import { fakeBookStore } from "./helpers/fake-book-store.js";

vi.mock("@diy-accounting-uk/diya-gl/dist/app/lib/source-connectors.js", async (importOriginal) => {
  const connectors = await importOriginal();
  return { ...connectors, pullSource: vi.fn(connectors.pullSource) };
});

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const BASE = "https://ci.submit.diyaccounting.co.uk";
// Joined at run time so no line of the source holds a whole key for the secret scanners.
const STRIPE_KEY = ["rk", "test", "abcdefghijklmnop"].join("_");
const KEY_PATTERN = /^[a-zA-Z0-9_.-]{1,64}$/;

const unix = (isoDay) => Math.floor(Date.parse(`${isoDay}T12:00:00Z`) / 1000);
const STRIPE_RECORDS = [
  { id: "txn_1", created: unix("2025-06-03"), currency: "gbp", amount: 5000, fee: 95, type: "charge", description: "Invoice 1" },
  { id: "txn_2", created: unix("2025-06-10"), currency: "gbp", amount: 2500, fee: 55, type: "charge", description: "Invoice 2" },
];

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function openSavedBook(store, credentials) {
  const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
  await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
  await saveBook(session, { cloud: true, bookId: "11111111-2222-4333-8444-555555555555", newBook: true });
  store.calls.length = 0;
  session.sourceCredential = async (source) => credentials[source] ?? null;
  return session;
}

describe("the hosted source tools", () => {
  let store;
  let stripeCalls;

  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = BASE;
    process.env.DIY_SUBMIT_BASE_URL = BASE;
    store = fakeBookStore();
    stripeCalls = [];
    vi.stubGlobal("fetch", async (url, init) => {
      if (String(url).startsWith("https://api.stripe.com/")) {
        stripeCalls.push({ url: String(url), authorization: init?.headers?.Authorization });
        if (String(url).includes("/balance_transactions")) return jsonResponse(200, { data: STRIPE_RECORDS, has_more: false });
        return jsonResponse(200, { available: [{ currency: "gbp", amount: 7350 }], pending: [] });
      }
      return store.fetch(url, init);
    });
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    delete process.env.DIY_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("are offered in every environment, prod included, with the engine's names and inputs and no credential input", () => {
    for (const name of HOSTED_SOURCE_TOOL_NAMES) {
      expect(HOSTED_TOOL_NAMES, name).toContain(name);
      expect(hostedToolNames("ci"), name).toContain(name);
      expect(hostedToolNames("prod"), name).toContain(name);
      expect(hostedToolNames("ci", [REVIEWER_GROUP]), name).toContain(name);
      expect(HOSTED_OVERRIDES[name].description, name).toBe(HOSTED_SOURCE_OVERRIDES[name].description);
      expect(HOSTED_OVERRIDES[name].inputSchema, name).toBe(HOSTED_SOURCE_OVERRIDES[name].inputSchema);
      const hostedKeys = Object.keys(HOSTED_SOURCE_OVERRIDES[name].inputSchema);
      const engineKeys = Object.keys(DIYA_GL_TOOLS[name].inputSchema.properties).filter((key) => key !== "book" && key !== "lines");
      expect(hostedKeys.sort(), name).toEqual(engineKeys.sort());
      for (const key of hostedKeys) expect(key, name).toMatch(KEY_PATTERN);
      expect(hostedKeys.join(" "), name).not.toMatch(/apiKey|secret|token/i);
    }
    const server = createServer(createSession(), { toolNames: hostedToolNames("ci"), overrides: HOSTED_OVERRIDES });
    for (const name of HOSTED_SOURCE_TOOL_NAMES) expect(Object.keys(server._registeredTools), name).toContain(name);
  });

  it("connect_source answers the settings link when nothing is connected", async () => {
    const session = await openSavedBook(store, {});
    const answer = await HOSTED_SOURCE_OVERRIDES.connect_source.handler(session, { source: "stripe" });
    expect(answer).toMatchObject({ source: "stripe", connected: false, connectLink: `${BASE}/settings.html#sources` });
    expect(stripeCalls).toHaveLength(0);
  });

  it("connect_source checks the stored credential and names the account", async () => {
    const session = await openSavedBook(store, { stripe: { apiKey: STRIPE_KEY } });
    const answer = await HOSTED_SOURCE_OVERRIDES.connect_source.handler(session, { source: "stripe" });
    expect(answer).toMatchObject({ source: "stripe", connected: true, account: "Stripe balance £73.50" });
    expect(stripeCalls[0].authorization).toBe(`Bearer ${STRIPE_KEY}`);
    expect(JSON.stringify(answer)).not.toContain(STRIPE_KEY);
  });

  it("connect_source takes stripe or paypal only, and pull_source keeps the three choices", async () => {
    const connect = z.object(HOSTED_SOURCE_OVERRIDES.connect_source.inputSchema);
    expect(connect.safeParse({ source: "stripe" }).success).toBe(true);
    expect(connect.safeParse({ source: "paypal" }).success).toBe(true);
    expect(connect.safeParse({ source: "mailbox" }).success).toBe(false);
    const pull = z.object(HOSTED_SOURCE_OVERRIDES.pull_source.inputSchema);
    for (const source of ["stripe", "paypal", "mailbox"]) {
      expect(pull.safeParse({ source, from: "2025-06-01", to: "2025-06-30" }).success, source).toBe(true);
    }
  });

  it("pull_source leaves the mailbox to the local connector", async () => {
    const session = await openSavedBook(store, {});
    await expect(
      HOSTED_SOURCE_OVERRIDES.pull_source.handler(session, { source: "mailbox", from: "2025-06-01", to: "2025-06-30" }),
    ).rejects.toThrow(MAILBOX_ON_HOSTED_MESSAGE);
  });

  it("pull_source refuses when the source is not connected, and saves nothing", async () => {
    const session = await openSavedBook(store, {});
    await expect(
      HOSTED_SOURCE_OVERRIDES.pull_source.handler(session, {
        source: "stripe",
        from: "2025-06-01",
        to: "2025-06-30",
        bankAccountID: "current-account",
      }),
    ).rejects.toThrow(/Stripe is not connected.*settings\.html#sources/);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("pull_source reads the records into the open book and saves it as the next version", async () => {
    const session = await openSavedBook(store, { stripe: { apiKey: STRIPE_KEY } });
    const linesBefore = session.lines.length;
    const answer = await HOSTED_SOURCE_OVERRIDES.pull_source.handler(session, {
      source: "stripe",
      from: "2025-06-01",
      to: "2025-06-30",
      bankAccountID: "current-account",
      openingBalance: 0,
      closingBalance: 73.5,
    });
    expect(answer.source).toBe("stripe");
    expect(answer.accepted).toBe(true);
    expect(answer.lineCount).toBe(linesBefore + 4);
    expect(session.lines).toHaveLength(linesBefore + 4);
    expect(answer.version).toBe(2);
    expect(answer.importLogEntry.importID).toMatch(/^IMP-\d{4}$/);
    expect(answer.sourceFiles).toHaveLength(1);
    expect(answer.sourceFiles[0].path).toMatch(/^sources\/stripe\/IMP-\d{4}\/records\.json$/);
    expect(JSON.parse(Buffer.from(answer.sourceFiles[0].base64, "base64").toString("utf8")).records).toHaveLength(2);
    expect(JSON.stringify(answer)).not.toContain(STRIPE_KEY);
    expect(answer).not.toHaveProperty("book");
    expect(answer).not.toHaveProperty("bookLines");
  });

  it("pull_source refuses records after which the saved book would not open, and saves nothing", async () => {
    const session = await openSavedBook(store, { stripe: { apiKey: STRIPE_KEY } });
    const { book, lines } = session;
    pullSource.mockImplementationOnce(async () => ({
      source: "stripe",
      accepted: true,
      book,
      lines: [{ ...lines[0], entryNumber: "TXN-9001", sourceJournalID: "no-such-journal" }],
      sourceFiles: [],
    }));
    const refusal = await HOSTED_SOURCE_OVERRIDES.pull_source
      .handler(session, { source: "stripe", from: "2025-06-01", to: "2025-06-30", bankAccountID: "current-account" })
      .catch((error) => error);
    expect(toolErrorText(refusal)).toMatch(/^Refused, because the saved DIYA-GL book would not open again\. .*Nothing was saved/);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
    expect([session.book, session.lines]).toEqual([book, lines]);
  });

  it.each([
    ["new", 2],
    ["held", 1],
  ])("pull_source asks about a record close to a statement line of the book, and takes the answer %s", async (held, recordsRead) => {
    const session = await openSavedBook(store, { stripe: { apiKey: STRIPE_KEY } });
    await HOSTED_BANK_LINES_OVERRIDES.add_bank_lines.handler(session, {
      bankAccountID: "current-account",
      openingBalance: 0,
      closingBalance: 50,
      lines: [{ date: "2025-06-03", description: "Card sale", paidIn: 50 }],
    });
    const linesBefore = session.lines.length;
    const pull = (possiblyInBook) =>
      HOSTED_SOURCE_OVERRIDES.pull_source.handler(
        session,
        z.object(HOSTED_SOURCE_OVERRIDES.pull_source.inputSchema).parse({
          source: "stripe",
          from: "2025-06-01",
          to: "2025-06-30",
          bankAccountID: "current-account",
          openingBalance: 0,
          closingBalance: 73.5,
          possiblyInBook,
        }),
      );

    const asked = await pull();
    expect(asked).toMatchObject({ accepted: false, questions: [{ name: "possiblyInBook", reason: expect.stringContaining("Card sale") }] });
    expect(session.lines).toHaveLength(linesBefore);

    const answered = await pull({ [asked.questions[0].row]: held });
    expect(answered.accepted).toBe(true);
    // Each record adds its own line and its fee's; a held one adds the fee's alone.
    expect(session.lines).toHaveLength(linesBefore + 2 + recordsRead);
  });

  it("pull_source needs a saved book open", async () => {
    const session = createSession();
    session.sourceCredential = async () => ({ apiKey: STRIPE_KEY });
    await expect(
      HOSTED_SOURCE_OVERRIDES.pull_source.handler(session, { source: "stripe", from: "2025-06-01", to: "2025-06-30" }),
    ).rejects.toThrow(/No saved DIYA-GL book is open/);
    expect(stripeCalls).toHaveLength(0);
  });

  it("pull_source's input takes no credential", () => {
    const input = z.object(HOSTED_SOURCE_OVERRIDES.pull_source.inputSchema).strict();
    expect(input.safeParse({ source: "stripe", from: "2025-06-01", to: "2025-06-30", apiKey: STRIPE_KEY }).success).toBe(false);
  });
});
