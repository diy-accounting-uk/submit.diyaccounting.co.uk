// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSession, openBook, saveBook } from "../lib/book-tools.js";
import { HOSTED_OVERRIDES, HOSTED_TOOL_NAMES, hostedToolNames, REVIEWER_GROUP } from "../lib/hosted-tools.js";
import { HOSTED_DOCUMENT_OVERRIDES, HOSTED_DOCUMENT_TOOL_NAMES } from "../lib/hosted-document-tools.js";
import { createServer } from "../lib/server.js";
import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";
import { documentFile } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-documents.js";
import { fakeBookStore } from "./helpers/fake-book-store.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const BASE = "https://ci.submit.diyaccounting.co.uk";
const BOOK_ID = "11111111-2222-4333-8444-555555555555";
const KEY_PATTERN = /^[a-zA-Z0-9_.-]{1,64}$/;
const ADDRESS = "abcdefghijklmnopqrst@inbox.diyaccounting.co.uk";

const RECEIPT = Buffer.from("%PDF-1.4 a fuel receipt");
const RECEIPT_SHA = createHash("sha256").update(RECEIPT).digest("hex");
const HELD = {
  file: documentFile(RECEIPT_SHA, "shell-receipt.pdf"),
  sha256: RECEIPT_SHA,
  size: RECEIPT.length,
  mediaType: "application/pdf",
  name: "shell-receipt.pdf",
  source: "inbox",
  receivedDate: "2026-12-01",
};

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function openSavedBook(store) {
  const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
  await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
  await saveBook(session, { cloud: true, bookId: BOOK_ID, newBook: true });
  store.calls.length = 0;
  return session;
}

describe("the hosted document tools", () => {
  let store;
  let documentCalls;
  let held;

  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = BASE;
    store = fakeBookStore();
    documentCalls = [];
    held = [HELD];
    vi.stubGlobal("fetch", async (url, init = {}) => {
      const { pathname } = new URL(url);
      if (pathname === `/api/v1/books/${BOOK_ID}/inbox`) {
        documentCalls.push({ method: init.method ?? "GET", pathname });
        return jsonResponse(200, { bookId: BOOK_ID, address: ADDRESS });
      }
      if (pathname === `/api/v1/books/${BOOK_ID}/documents`) {
        const method = init.method ?? "GET";
        documentCalls.push({ method, pathname, body: init.body ? JSON.parse(init.body) : undefined });
        if (method === "GET") return jsonResponse(200, { bookId: BOOK_ID, documents: held });
        const body = JSON.parse(init.body);
        const bytes = Buffer.from(body.contentBase64, "base64");
        if (bytes.length > 16) return jsonResponse(413, { message: "document-too-large" });
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        return jsonResponse(200, {
          bookId: BOOK_ID,
          document: { file: documentFile(sha256, body.name), sha256, size: bytes.length, mediaType: "image/jpeg", name: body.name },
        });
      }
      return store.fetch(url, init);
    });
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("are offered in every environment, prod included, attach_document with the engine's input keys", () => {
    for (const name of HOSTED_DOCUMENT_TOOL_NAMES) {
      expect(HOSTED_TOOL_NAMES, name).toContain(name);
      expect(hostedToolNames("ci"), name).toContain(name);
      expect(hostedToolNames("prod"), name).toContain(name);
      expect(hostedToolNames("ci", [REVIEWER_GROUP]), name).toContain(name);
      expect(HOSTED_OVERRIDES[name].description, name).toBe(HOSTED_DOCUMENT_OVERRIDES[name].description);
      expect(HOSTED_OVERRIDES[name].inputSchema, name).toBe(HOSTED_DOCUMENT_OVERRIDES[name].inputSchema);
      for (const key of Object.keys(HOSTED_DOCUMENT_OVERRIDES[name].inputSchema)) expect(key, name).toMatch(KEY_PATTERN);
    }
    const hostedKeys = Object.keys(HOSTED_DOCUMENT_OVERRIDES.attach_document.inputSchema).sort();
    expect(hostedKeys).toEqual(Object.keys(DIYA_GL_TOOLS.attach_document.inputSchema.properties).sort());
    expect(Object.keys(HOSTED_DOCUMENT_OVERRIDES.book_inbox_address.inputSchema)).toEqual(["replace"]);
    const server = createServer(createSession(), { toolNames: hostedToolNames("prod"), overrides: HOSTED_OVERRIDES });
    for (const name of HOSTED_DOCUMENT_TOOL_NAMES) expect(Object.keys(server._registeredTools), name).toContain(name);
  });

  it("book_inbox_address answers the open book's address and saves nothing", async () => {
    const session = await openSavedBook(store);
    const answer = await HOSTED_DOCUMENT_OVERRIDES.book_inbox_address.handler(session, {});
    expect(answer).toMatchObject({ bookId: BOOK_ID, address: ADDRESS });
    expect(answer.instruction).toMatch(/documents\//);
    expect(store.calls).toHaveLength(0);
  });

  it("book_inbox_address is marked as one that can change what it reaches, since its first ask makes the address", () => {
    expect(HOSTED_DOCUMENT_OVERRIDES.book_inbox_address.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: true,
    });
    expect(HOSTED_DOCUMENT_OVERRIDES.book_inbox_address.description).toMatch(/makes it on the first ask/);
  });

  it("book_inbox_address with replace asks for a new address, and saves nothing to the book", async () => {
    const session = await openSavedBook(store);
    const answer = await HOSTED_DOCUMENT_OVERRIDES.book_inbox_address.handler(session, { replace: true });
    expect(answer).toMatchObject({ bookId: BOOK_ID, address: ADDRESS, replaced: true });
    expect(documentCalls).toEqual([{ method: "POST", pathname: `/api/v1/books/${BOOK_ID}/inbox` }]);
    expect(store.calls).toHaveLength(0);
  });

  it("book_inbox_address needs a saved book open", async () => {
    const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
    await expect(HOSTED_DOCUMENT_OVERRIDES.book_inbox_address.handler(session, {})).rejects.toThrow(/No saved DIYA-GL book is open/);
  });

  it("attach_document attaches a document the book holds by its name and saves the next version", async () => {
    const session = await openSavedBook(store);
    const answer = await HOSTED_DOCUMENT_OVERRIDES.attach_document.handler(session, {
      entryNumber: "TXN-0001",
      name: "shell-receipt.pdf",
      kind: "receipt",
    });
    expect(answer.document).toMatchObject({ file: HELD.file, sha256: RECEIPT_SHA, size: RECEIPT.length, kind: "receipt" });
    expect(answer.document.attachedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(answer.entry.documents.map((document) => document.file)).toEqual([HELD.file]);
    expect(answer).toMatchObject({ bookId: BOOK_ID, version: 2, previousVersion: 1 });
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(1);
    expect(store.calls.find((call) => call.method === "PUT").body.change).toEqual({ tool: "attach_document" });
    const line = session.lines.find((one) => one.entryNumber === "TXN-0001");
    expect(JSON.stringify(line)).toContain(HELD.file);
  });

  it("attach_document attaches a held document by its file under documents/", async () => {
    const session = await openSavedBook(store);
    const answer = await HOSTED_DOCUMENT_OVERRIDES.attach_document.handler(session, { entryNumber: "TXN-0001", file: HELD.file });
    expect(answer.document).toMatchObject({ file: HELD.file, sha256: RECEIPT_SHA, name: "shell-receipt.pdf" });
    expect(documentCalls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("attach_document refuses a call with neither file nor name, and saves nothing", async () => {
    const session = await openSavedBook(store);
    await expect(HOSTED_DOCUMENT_OVERRIDES.attach_document.handler(session, { entryNumber: "TXN-0001" })).rejects.toThrow(
      /requires a file the book holds under documents\/, or the document's name/,
    );
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("attach_document stores given content beside the book, then attaches it", async () => {
    const session = await openSavedBook(store);
    const content = Buffer.from("jpeg bytes").toString("base64");
    const answer = await HOSTED_DOCUMENT_OVERRIDES.attach_document.handler(session, { entryNumber: "TXN-0001", name: "till.jpg", content });
    const put = documentCalls.find((call) => call.method === "PUT");
    expect(put.body).toEqual({ name: "till.jpg", contentBase64: content });
    expect(answer.document.name).toBe("till.jpg");
    expect(answer.document.file).toMatch(/^documents\/[0-9a-f]{12}-till\.jpg$/);
  });

  it("attach_document names the held documents when the name picks none, and saves nothing", async () => {
    const session = await openSavedBook(store);
    await expect(
      HOSTED_DOCUMENT_OVERRIDES.attach_document.handler(session, { entryNumber: "TXN-0001", name: "missing.pdf" }),
    ).rejects.toThrow(/holds no document named missing\.pdf\. It holds: shell-receipt\.pdf/);
    held = [];
    await expect(
      HOSTED_DOCUMENT_OVERRIDES.attach_document.handler(session, { entryNumber: "TXN-0001", name: "missing.pdf" }),
    ).rejects.toThrow(/holds no documents yet/);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("attach_document refuses a document too large to carry, pointing at the inbound address", async () => {
    const session = await openSavedBook(store);
    const content = Buffer.alloc(64, 1).toString("base64");
    await expect(
      HOSTED_DOCUMENT_OVERRIDES.attach_document.handler(session, { entryNumber: "TXN-0001", name: "big.pdf", content }),
    ).rejects.toThrow(/inbound address/);
  });

  it("attach_document refuses a line the book does not hold before it stores given content", async () => {
    const session = await openSavedBook(store);
    const content = Buffer.from("jpeg bytes").toString("base64");
    await expect(
      HOSTED_DOCUMENT_OVERRIDES.attach_document.handler(session, { entryNumber: "NOPE-1", name: "till.jpg", content }),
    ).rejects.toThrow(/NOPE-1/);
    expect(documentCalls.filter((call) => call.method === "PUT")).toHaveLength(0);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });

  it("attach_document refuses a line the book does not hold, and saves nothing", async () => {
    const session = await openSavedBook(store);
    await expect(
      HOSTED_DOCUMENT_OVERRIDES.attach_document.handler(session, { entryNumber: "NOPE-1", name: "shell-receipt.pdf" }),
    ).rejects.toThrow(/NOPE-1/);
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
  });
});
