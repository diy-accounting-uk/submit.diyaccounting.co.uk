// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// long-code-book.test.js -- a diya-gl/5 DIYA-GL book names each account by a long code, such as
// "current-account". The connector opens it from a directory, a zip, the account and the call itself, answers what
// it answers for the same book with account numbers, and saves it. A book in a later format is refused in words that
// a person can act on, and nothing is written.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createSession, openBook, saveBook } from "../lib/book-tools.js";
import { callHarnessTool } from "../lib/harness.js";
import { HOSTED_OVERRIDES } from "../lib/hosted-tools.js";
import { deriveVatReturn } from "../lib/vat-tools.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const NUMBERED = join(FIXTURES, "brickwork-pro-ltd-vat");
const LONG_CODES = join(FIXTURES, "brickwork-pro-ltd-vat-long-codes");
const QUARTER = { periodEnd: "2025-06-30" };
const TOML = readFileSync(join(LONG_CODES, "book.toml"), "utf8");
const JSONL = readFileSync(join(LONG_CODES, "lines.jsonl"), "utf8");
const LATER_TOML = TOML.replace("diya-gl/5", "diya-gl/6");

const REFUSAL =
  "This DIYA-GL book is in the format diya-gl/6, from a newer version of DIYA-GL than this connector reads. Nothing was changed. " +
  "The person can open the DIYA-GL book at https://diya-gl.co.uk and work on it there. If the connector runs on the person's own computer, " +
  "they can update it, start it again and ask again.";

let scratch;
let numbered;
beforeAll(async () => {
  scratch = mkdtempSync(join(tmpdir(), "long-code-book-"));
  numbered = await opened(NUMBERED);
});
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
beforeEach(() => vi.stubEnv("DIYA_SUBMIT_BASE_URL", "https://ci.submit.diyaccounting.co.uk"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function opened(path) {
  const session = createSession();
  await openBook(session, { path });
  return session;
}

async function zipBytes(toml) {
  const zip = new JSZip();
  zip.file("book.toml", toml);
  zip.file("lines.jsonl", JSONL);
  return zip.generateAsync({ type: "nodebuffer" });
}

function accountAnswers(zip) {
  const metadata = { bookId: "b1", latestVersion: 1, latestETag: '"1"', versions: [{ version: 1 }] };
  const body = JSON.stringify({ metadata, zipBase64: zip.toString("base64") });
  const fetch = vi.fn(async () => new Response(body, { status: 200, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const signedIn = () => createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => "bearer" } });

describe("a DIYA-GL book that names its accounts by long codes", () => {
  it("names no account by a number in its files", () => {
    expect(TOML).not.toMatch(/"\d{4}"\]?/);
    expect(JSONL).not.toMatch(/"(accountMainID|diya-gl:bankAccountID)":"\d/);
  });

  it("opens with the accounts, the lines and the VAT return of the same book with numbers", async () => {
    const session = await opened(LONG_CODES);
    expect(session.book.accounts).toEqual(numbered.book.accounts);
    expect(session.book.openingBalances).toEqual(numbered.book.openingBalances);
    expect(session.lines).toEqual(numbered.lines);
    expect(await deriveVatReturn(session, QUARTER)).toEqual(await deriveVatReturn(numbered, QUARTER));
  });

  it("opens from the account", async () => {
    accountAnswers(await zipBytes(TOML));
    const session = signedIn();
    await openBook(session, { cloud: true, bookId: "b1" });
    expect(session.lines).toEqual(numbered.lines);
  });

  it("is worked out from the call itself", async () => {
    const { handler } = HOSTED_OVERRIDES.derive_vat_return;
    const answer = await handler(createSession(), { ...QUARTER, bookToml: TOML, linesJsonl: JSONL });
    expect(answer.boxes).toEqual((await deriveVatReturn(numbered, QUARTER)).boxes);
  });

  for (const [format, name] of [
    ["diya-gl-dir", "saved"],
    ["diya-gl-zip", "saved.zip"],
    ["json", "saved.json"],
  ]) {
    it(`saves as ${format} and opens again with the same lines`, async () => {
      const path = join(scratch, name);
      await saveBook(await opened(LONG_CODES), { path, format });
      const again = await opened(path);
      expect(again.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
      expect(again.lines).toEqual(numbered.lines);
    });
  }
});

describe("a DIYA-GL book in a format later than the connector reads", () => {
  it("is refused from a file, with what the person can do, and the open book stays", async () => {
    const path = join(scratch, "later.zip");
    writeFileSync(path, await zipBytes(LATER_TOML));
    const session = await opened(NUMBERED);
    expect(await callHarnessTool(session, "open_book", { path })).toEqual({ ok: false, result: REFUSAL });
    expect(session.lines).toEqual(numbered.lines);
  });

  it("is refused from the account, and nothing is sent back", async () => {
    const fetch = accountAnswers(await zipBytes(LATER_TOML));
    expect(await callHarnessTool(signedIn(), "open_book", { cloud: true, bookId: "b1" })).toEqual({ ok: false, result: REFUSAL });
    expect(fetch.mock.calls.filter(([, options]) => (options?.method ?? "GET") !== "GET")).toEqual([]);
  });

  it("is refused in the call itself", async () => {
    const options = { toolNames: ["derive_vat_return"], overrides: HOSTED_OVERRIDES };
    const args = { ...QUARTER, bookToml: LATER_TOML, linesJsonl: JSONL };
    expect(await callHarnessTool(createSession(), "derive_vat_return", args, options)).toEqual({ ok: false, result: REFUSAL });
  });
});
