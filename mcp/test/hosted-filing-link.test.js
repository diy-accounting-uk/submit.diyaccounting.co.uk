// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-filing-link.test.js -- prepare_vat_return of the hosted connector: the sealed link of a saved
// DIYA-GL book, the link that carries a book of the chat, and what each hides from the assistant.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { readBookSource, writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { parseDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSession, openBook, saveBook } from "../lib/book-tools.js";
import { BOOK_TOO_LARGE_META, CARD_LINK_MAX_CHARACTERS, FILING_LINK_META, FORM_LINK_META } from "../lib/hosted-filing-link.js";
import { HOSTED_OVERRIDES, hostedToolNames } from "../lib/hosted-tools.js";
import { createServer } from "../lib/server.js";

const FIXTURE = join(resolve(dirname(fileURLToPath(import.meta.url)), "fixtures"), "brickwork-pro-ltd-vat");
const BOOK_TOML = readFileSync(join(FIXTURE, "book.toml"), "utf8");
const LINES_JSONL = readFileSync(join(FIXTURE, "lines.jsonl"), "utf8");
const SITE = "https://ci.submit.diyaccounting.co.uk";
const DIYA_GL = "https://ci.diya-gl.co.uk";
const BOOK_ID = "6f1c1f0a-3b52-4c6e-9a41-1d0c5e7a2b01";
const SEALED = `${SITE}/api/v1/book-links/v1.a.b.c`;
const EXPIRES_AT = "2026-12-24T10:15:00.000Z";
const PERIOD = { periodEnd: "2025-06-30" };
const OVER_THE_YEAR_END = { periodEnd: "2026-04-30" };
const BOXES = "5610.00,0.00,5610.00,3789.00,1821.00,28050.00,18945.00,0.00,0.00";

// A first VAT period opens on the day of registration, inside the quarter or in a month before it.
const OTHER_PERIODS = [
  ["shorter", { periodStart: "2025-05-06", periodEnd: "2025-06-30" }, "3660.00,0.00,3660.00,2538.00,1122.00,18300.00,12690.00,0.00,0.00"],
  ["longer", { periodStart: "2025-04-20", periodEnd: "2025-07-31" }, "5985.00,0.00,5985.00,3354.00,2631.00,29925.00,16770.00,0.00,0.00"],
];

const credentials = { accessToken: async () => "bearer", idToken: async () => null };
const newSession = () => createSession({ credentials, client: "claude" });
const prepare = (session, params) => HOSTED_OVERRIDES.prepare_vat_return.handler(session, { ...PERIOD, ...params });
const attached = { bookToml: BOOK_TOML, linesJsonl: LINES_JSONL };

// The storage routes over versions of one book: each entry is a stored zip under its etag, the last the latest.
function storage() {
  const versions = [];
  const linked = [];
  const fetch = vi.fn(async (url, init = {}) => {
    const { pathname } = new URL(url);
    const answer = (body) => ({ ok: true, status: 200, json: async () => body });
    if (init.method === "PUT") {
      versions.push({ etag: `etag-${versions.length + 1}`, zipBase64: JSON.parse(init.body).zipBase64 });
      return answer({ metadata: { latestETag: versions.at(-1).etag } });
    }
    if (pathname.endsWith("/link")) {
      linked.push(pathname);
      const page = `${DIYA_GL}/ltd.html?book=${encodeURIComponent(SEALED)}`;
      return answer({
        url: SEALED,
        openUrl: page,
        expiresAt: EXPIRES_AT,
        version: versions.length,
        etag: versions.at(-1).etag,
        product: "ltd",
      });
    }
    return answer({ zipBase64: versions.at(-1).zipBase64, metadata: { latestETag: versions.at(-1).etag } });
  });
  vi.stubGlobal("fetch", fetch);
  return { versions, linked, fetch };
}

async function saveVersion(change = (book) => book) {
  const saving = createSession({ credentials });
  await openBook(saving, { path: FIXTURE });
  change(saving);
  await saveBook(saving, { cloud: true, bookId: BOOK_ID });
}

const doubleTheSales = (session) => {
  session.lines = session.lines.map((line) => (line.sourceJournalID === "sales" ? { ...line, amount: line.amount * 2 } : line));
};

const handoffOf = (link) => JSON.parse(Buffer.from(new URL(link).hash.slice("#books=".length), "base64url").toString("utf8"));

function carriedBook(link) {
  const encoded = new URL(link).hash.split("book=")[1];
  return JSON.parse(inflateRawSync(Buffer.from(encoded, "base64url")).toString("utf8"));
}

describe("prepare_vat_return on the hosted connector", () => {
  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = SITE;
    process.env.DIY_SUBMIT_BASE_URL = SITE;
    process.env.DIYA_GL_BASE_URL = `${DIYA_GL}/`;
  });

  afterEach(() => {
    for (const name of ["DIYA_SUBMIT_BASE_URL", "DIY_SUBMIT_BASE_URL", "DIYA_GL_BASE_URL"]) delete process.env[name];
    vi.unstubAllGlobals();
  });

  describe("for a DIYA-GL book saved in the account", () => {
    it("answers the sealed link with the VAT view, the period and the box 5 of the chat", async () => {
      const store = storage();
      await saveVersion();
      const session = newSession();
      await openBook(session, { cloud: true, bookId: BOOK_ID });

      const answer = await prepare(session);

      const campaign = "utm_source=claude&utm_medium=mcp";
      const address = `${DIYA_GL}/ltd.html?view=file-vat&to=2025-06-30&${campaign}&book=${encodeURIComponent(SEALED)}`;
      expect(answer.link).toBe(`${address}#bookId=${BOOK_ID}&boxes=${BOXES}`);
      expect(answer.expiresAt).toBe(EXPIRES_AT);
      expect(answer.entity).toBe("BrickWork Pro Ltd");
      expect(answer.instruction).toBe(
        "Open this link to see the nine boxes and the lines behind them, then press File with DIY Accounting Submit. " +
          "The link works for 15 minutes; ask again for a new one. Nothing has been filed.",
      );
      expect(new URL(answer._meta[FORM_LINK_META]).pathname).toBe("/hmrc/vat/submitVat.html");
      expect(answer._meta).not.toHaveProperty([FILING_LINK_META]);
      expect(store.linked).toEqual([`/api/v1/books/${BOOK_ID}/versions/latest/link`]);
    });

    it.each(OTHER_PERIODS)("opens the filing view on the first day of a VAT period %s than a quarter", async (_size, period, boxes) => {
      storage();
      await saveVersion();
      const session = newSession();
      await openBook(session, { cloud: true, bookId: BOOK_ID });
      const answer = await HOSTED_OVERRIDES.prepare_vat_return.handler(session, period);
      expect(answer.period).toEqual(period);
      expect(answer.link).toContain(
        `/ltd.html?view=file-vat&from=${period.periodStart}&to=${period.periodEnd}&utm_source=claude&utm_medium=mcp&book=`,
      );
      expect(answer.link).toMatch(new RegExp(`#bookId=${BOOK_ID}&boxes=${boxes.replaceAll(".", "\\.")}`));
      expect(answer.expiresAt).toBe(EXPIRES_AT);
      expect(new URL(answer._meta[FORM_LINK_META]).pathname).toBe("/hmrc/vat/submitVat.html");
    });

    it("names the client whose DIYA-GL book it is, for a practice's client only", async () => {
      storage();
      await saveVersion();
      const session = newSession();
      await openBook(session, { cloud: true, bookId: BOOK_ID, clientId: "client-1" });
      expect((await prepare(session)).link).toMatch(new RegExp(`#bookId=${BOOK_ID}&clientId=client-1&boxes=[\\d.,]+$`));

      await openBook(session, { cloud: true, bookId: BOOK_ID });
      expect((await prepare(session)).link).not.toContain("clientId");
    });

    it("works out the version the account holds now when a newer one was saved elsewhere, and says so", async () => {
      storage();
      await saveVersion();
      const session = newSession();
      await openBook(session, { cloud: true, bookId: BOOK_ID });
      const before = await prepare(session);
      await saveVersion(doubleTheSales);

      const answer = await prepare(session);

      expect(answer.figures.vatDueSales).toBe(before.figures.vatDueSales * 2);
      expect(answer.link).toMatch(/&boxes=11220\.00,0\.00,11220\.00,3789\.00,7431\.00,56100\.00,18945\.00,0\.00,0\.00$/);
      expect(answer.instruction).toMatch(
        /^The DIYA-GL book changed in your account since it was opened\. These figures are from the version saved now\. Open this link/,
      );
      expect(session.cloud.etag).toBe("etag-2");
      expect((await prepare(session)).instruction).not.toContain("changed in your account");
    });

    it("asks about the days the book does not hold and gives no link, until the person has answered", async () => {
      storage();
      await saveVersion();
      const session = newSession();
      await openBook(session, { cloud: true, bookId: BOOK_ID });
      await saveVersion();

      const asked = await prepare(session, OVER_THE_YEAR_END);
      expect(asked.instruction).toBe(
        "The DIYA-GL book changed in your account since it was opened. These figures are from the version saved now. " +
          "This VAT period runs from 1 February to 30 April 2026, and your DIYA-GL book holds nothing for 1 to 30 April 2026. " +
          "Did you sell or buy anything from 1 to 30 April 2026? If you did, which DIYA-GL book or spreadsheet has it?",
      );
      expect(asked.askFirst).toMatch(/Only the person knows it: never answer for them/);
      for (const field of ["link", "expiresAt", "_meta"]) expect(asked).not.toHaveProperty(field);

      const answered = await prepare(session, { ...OVER_THE_YEAR_END, nothingOnDaysNotCovered: true });
      expect(answered.link).toContain("to=2026-04-30");
      expect(answered.instruction).toMatch(/^Open this link/);
      expect(answered).not.toHaveProperty("askFirst");
      const form = handoffOf(answered._meta[FORM_LINK_META]);
      expect(form.notCovered).toEqual([{ from: "2026-04-01", to: "2026-04-30", lines: 0 }]);
      for (const [field, exact] of Object.entries(form.hmrcExact)) expect(Math.round(exact), field).toBe(form.figures[field]);
      expect(Object.keys(form.hmrcExact)).toHaveLength(4);
      expect(JSON.stringify(form)).not.toContain("confirmed");
    });

    it("answers no link while the stored book keeps changing, so the chat and the link never show two versions", async () => {
      const store = storage();
      await saveVersion();
      const session = newSession();
      await openBook(session, { cloud: true, bookId: BOOK_ID });
      const answerOf = store.fetch.getMockImplementation();
      store.fetch.mockImplementation(async (url, init) => {
        if (new URL(url).pathname.endsWith("/link"))
          store.versions.push({ ...store.versions.at(-1), etag: `etag-${store.versions.length + 1}` });
        return answerOf(url, init);
      });

      await expect(prepare(session)).rejects.toThrow(/is being changed in your account/);
    });
  });

  describe("for the records given in the call", () => {
    beforeEach(() => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          throw new Error("records in the call make no network call");
        }),
      );
    });

    it("answers the figures-only link, and the whole DIYA-GL book in _meta alone", async () => {
      const answer = await prepare(newSession(), attached);

      expect(new URL(answer.link).pathname).toBe("/hmrc/vat/submitVat.html");
      expect(answer).not.toHaveProperty("expiresAt");
      expect(answer.instruction).toMatch(/^If a VAT return card shows, press See your records and file on it/);
      expect(answer.instruction).toMatch(/Nothing is saved in your account, and nothing has been filed\.$/);
      expect(Object.keys(answer._meta)).toEqual([FILING_LINK_META]);
      const link = answer._meta[FILING_LINK_META];
      expect(link).toMatch(
        /^https:\/\/ci\.diya-gl\.co\.uk\/ltd\.html\?view=file-vat&to=2025-06-30&utm_source=claude&utm_medium=mcp#boxes=5610\.00,0\.00,5610\.00,3789\.00,1821\.00,28050\.00,18945\.00,0\.00,0\.00&book=[\w-]+$/,
      );
    });

    it.each(OTHER_PERIODS)(
      "opens the card's filing view on the first day of a VAT period %s than a quarter",
      async (_size, period, boxes) => {
        const answer = await prepare(newSession(), { ...attached, ...period });
        expect(answer.instruction).toMatch(/^If a VAT return card shows, press See your records and file on it/);
        const { search, hash } = new URL(answer._meta[FILING_LINK_META]);
        expect(search).toBe(`?view=file-vat&from=${period.periodStart}&to=${period.periodEnd}&utm_source=claude&utm_medium=mcp`);
        expect(new URLSearchParams(hash.slice(1)).get("boxes")).toBe(boxes);
        expect(handoffOf(answer.link).period).toEqual(period);
      },
    );

    it("refuses a period that opens before the DIYA-GL book's months, in the library's words", async () => {
      await expect(prepare(newSession(), { ...attached, periodStart: "2025-03-20", periodEnd: "2025-07-31" })).rejects.toThrow(
        /^This DIYA-GL book's months start on 1 April 2025, so the VAT period from 20 March 2025 to 31 July 2025 is not one that it can answer\./,
      );
    });

    it("gives box 5 of a reclaim with a minus sign", async () => {
      const reclaim = LINES_JSONL.trimEnd()
        .split("\n")
        .map((line) => JSON.parse(line))
        .map((line) => (line.sourceJournalID === "purchases" ? { ...line, amount: line.amount * 2 } : line));
      const linesJsonl = reclaim.map((line) => JSON.stringify(line)).join("\n");
      const answer = await prepare(newSession(), { ...attached, linesJsonl });
      const { vatDueSales, vatReclaimedCurrPeriod } = answer.figures;
      const boxes = new URLSearchParams(new URL(answer._meta[FILING_LINK_META]).hash.slice(1)).get("boxes").split(",");
      expect(vatReclaimedCurrPeriod).toBeGreaterThan(vatDueSales);
      expect(boxes[4]).toBe(`-${(vatReclaimedCurrPeriod - vatDueSales).toFixed(2)}`);
      expect(boxes).toHaveLength(9);
      for (const box of boxes) expect(box).toMatch(/^-?\d+\.\d{2}$/);
    });

    it("asks before either link when the records do not hold the whole period", async () => {
      const asked = await prepare(newSession(), { ...attached, ...OVER_THE_YEAR_END });
      expect(asked.instruction).toMatch(/^This VAT period runs from 1 February to 30 April 2026/);
      expect(asked).not.toHaveProperty("link");
      expect(asked).not.toHaveProperty("_meta");
      const answered = await prepare(newSession(), { ...attached, ...OVER_THE_YEAR_END, nothingOnDaysNotCovered: true });
      expect(answered._meta[FILING_LINK_META]).toContain("to=2026-04-30");
    });

    it("carries the same DIYA-GL book, under a new id each time", async () => {
      const carried = carriedBook((await prepare(newSession(), attached))._meta[FILING_LINK_META]);
      const again = carriedBook((await prepare(newSession(), attached))._meta[FILING_LINK_META]);
      expect(Object.keys(carried)).toEqual(["bookId", "product", "book"]);
      expect(carried.product).toBe("ltd");
      expect(carried.bookId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(again.bookId).not.toBe(carried.bookId);

      const opened = await readBookSource(Buffer.from(JSON.stringify(carried.book)), "book.json", { products: PRODUCTS });
      const given = parseDiyaGlData(BOOK_TOML, LINES_JSONL);
      expect(writeBookJson(opened.book, opened.lines)).toBe(writeBookJson(given.book, given.lines));
    });

    it("gives the assistant neither the link nor any part of it, in content or in structuredContent", async () => {
      const server = createServer(newSession(), { toolNames: hostedToolNames("prod"), overrides: HOSTED_OVERRIDES });
      const client = new Client({ name: "hosted-filing-link-test", version: "1.0.0" });
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      await server.connect(serverSide);
      await client.connect(clientSide);

      const result = await client.callTool({ name: "prepare_vat_return", arguments: { ...PERIOD, ...attached } });
      await client.close();

      expect(result.isError).toBeFalsy();
      const link = result._meta[FILING_LINK_META];
      const { bookId } = carriedBook(link);
      for (const seen of [JSON.stringify(result.content), JSON.stringify(result.structuredContent)]) {
        expect(seen).not.toContain("_meta");
        expect(seen).not.toContain("diyaccounting/");
        expect(seen).not.toContain("#boxes=");
        expect(seen).not.toContain(link.split("book=")[1].slice(0, 40));
        expect(seen).not.toContain(bookId);
      }
      expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
    });

    it("answers the figures-only link alone when the link would hold over 100,000 characters", async () => {
      const lines = LINES_JSONL.trim()
        .split("\n")
        .map((text) => JSON.parse(text));
      const line = lines.find(({ sourceJournalID }) => sourceJournalID === "purchases");
      // Text that does not repeat, so the compression leaves the book long.
      let seed = 7;
      const digit = () => {
        seed = (seed * 48271) % 2147483647;
        return (seed % 36).toString(36);
      };
      const noise = () => Array.from({ length: 24 }, digit).join("");
      const extra = Array.from({ length: 6000 }, (_, index) =>
        JSON.stringify({ ...line, entryNumber: `X${index}`, lineNumber: 1, detailComment: noise(), amount: 0 }),
      );
      const answer = await prepare(newSession(), { ...attached, linesJsonl: `${LINES_JSONL.trimEnd()}\n${extra.join("\n")}\n` });

      expect(answer._meta).toEqual({ [BOOK_TOO_LARGE_META]: true });
      expect(new URL(answer.link).pathname).toBe("/hmrc/vat/submitVat.html");
      expect(answer.link.length).toBeLessThan(1000);
      expect(answer.instruction).toMatch(/^Open this link: it fills the VAT form with the figures, without the lines\./);
      expect(answer.instruction).not.toContain("card");
    });

    it("keeps the link the card gets within its limit", async () => {
      const link = (await prepare(newSession(), attached))._meta[FILING_LINK_META];
      expect(link.length).toBeLessThanOrEqual(CARD_LINK_MAX_CHARACTERS);
    });

    it("carries a sample DIYA-GL book with its marker, and says that it files nothing live", async () => {
      const marker = '\n["diya-gl:sample"]\nscenario = "marlow-joinery"\nasOf = 2025-07-01\n';
      const inItsFormat = BOOK_TOML.replace("[documentInfo]", '[documentInfo]\n"diya-gl:formatVersion" = "diya-gl/4"').replaceAll(
        "[[members]]",
        "[[members]]\nnominalValue = 1",
      );
      const marked = `${inItsFormat.trimEnd()}\n${marker}`;
      const answer = await prepare(newSession(), { ...attached, bookToml: marked });

      expect(answer.instruction).toMatch(/come from a sample DIYA-GL book: .* files nothing live\.$/);
      expect(JSON.stringify(carriedBook(answer._meta[FILING_LINK_META]).book)).toContain("diya-gl:sample");
    });
  });
});
