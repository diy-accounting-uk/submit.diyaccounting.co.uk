// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// book-tools.test.js -- open_book and save_book over the two example
// company books, round-tripped through every filesystem format the engine
// reads back: the reopened book must answer the same summary, the same
// canonical lines and the same report figures as the original.

import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { buildFileReportDocument } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";
import { canonicalLinesJsonl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-canonical.js";
import { productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { productModule } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { calculateFromDiyaGl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-calculator.js";

vi.mock("@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-calculator.js", async (importOriginal) => {
  const engine = await importOriginal();
  return { ...engine, calculateFromDiyaGl: vi.fn(engine.calculateFromDiyaGl) };
});

import { createSession, listBooks, openBook, restoreCloudBook, saveBook, SAVE_FORMATS } from "../lib/book-tools.js";
import { createServer, TOOLS } from "../lib/server.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");

const EXAMPLES = [
  { name: "BrickWork Pro Ltd", dir: "brickwork-pro-ltd-vat", lineCount: 171 },
  { name: "Precision Code Ltd", dir: "precision-code-ltd-full", lineCount: 736 },
];

// Every field diyaGlPut.js stores in a book's metadata.json, as the list route answers it.
const STORED_METADATA = {
  formatVersion: 1,
  bookId: "book-1",
  product: "ltd",
  title: "BrickWork Pro Ltd",
  latestVersion: 3,
  latestETag: "etag-3",
  latestSize: 41234,
  versions: [{ version: 3, etag: "etag-3", size: 41234, createdAt: "2026-11-01T10:00:00.000Z" }],
  retention: "resident",
  expiresAt: null,
  createdAt: "2026-10-01T10:00:00.000Z",
  updatedAt: "2026-11-01T10:00:00.000Z",
  periodCoveredStart: "2025-04-01",
  periodCoveredEnd: "2026-03-31",
  provenance: { source: "spreadsheet" },
  entitlementAtPut: { retention: "resident", reason: "active-subscription", bundleId: "resident-pro" },
};

function figures(book, lines) {
  const product = productOf(book);
  return buildFileReportDocument(book, lines, product, productModule(product)).values;
}

let scratch;
beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), "diya-submit-"));
});
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

// The BrickWork Pro Ltd example as a v3 DIYA-GL book: its format stated, the member's nominal value,
// and the fields v3 adds, an account's class and Welsh label and the register of filings.
function writeV3Book(name) {
  const source = join(FIXTURES, EXAMPLES[0].dir);
  const v3 = join(scratch, name);
  mkdirSync(v3, { recursive: true });
  const toml =
    readFileSync(join(source, "book.toml"), "utf8")
      .replace('defaultCurrency = "GBP"', 'defaultCurrency = "GBP"\n"diya-gl:formatVersion" = "diya-gl/3"')
      .replace("shares = 100\nacquiredDate", "shares = 100\nnominalValue = 1\nacquiredDate")
      .replace(
        '[accounts.sales."4000"]\n',
        '[accounts.sales."4000"]\n"diya-gl:accountClass" = "income"\n"diya-gl:labels" = { cy = "Gwerthiant" }\n',
      ) + '\n[["diya-gl:filings"]]\nkind = "vat"\nperiodStart = 2025-04-01\nperiodEnd = 2025-06-30\nfiledDate = 2025-08-01\n';
  writeFileSync(join(v3, "book.toml"), toml);
  copyFileSync(join(source, "lines.jsonl"), join(v3, "lines.jsonl"));
  return v3;
}

describe("open_book", () => {
  for (const example of EXAMPLES) {
    it(`opens the ${example.name} example from its directory`, async () => {
      const session = createSession();
      const summary = await openBook(session, { path: join(FIXTURES, example.dir) });
      expect(summary.kind).toBe("diya-gl-dir");
      expect(summary.product).toBe("ltd");
      expect(summary.entity).toBe(example.name);
      expect(summary.period).toEqual({ start: "2025-04-01", end: "2026-03-31" });
      expect(summary.lineCount).toBe(example.lineCount);
      expect(summary.bookChecks.fail).toBe(0);
      expect(summary.failedChecks).toEqual([]);
      expect(session.lines).toHaveLength(example.lineCount);
    });
  }

  it("answers no link from a path, which the person already holds", async () => {
    const summary = await openBook(createSession(), { path: join(FIXTURES, EXAMPLES[0].dir) });
    expect(summary).not.toHaveProperty("openUrl");
    expect(summary).not.toHaveProperty("instruction");
  });

  it("opens a v3 book as diya-gl/5 with the summary and report figures of the same book in v2, keeping the fields v3 adds", async () => {
    const source = join(FIXTURES, EXAMPLES[0].dir);
    const v3 = writeV3Book("brickwork-v3");

    const original = createSession();
    const before = await openBook(original, { path: source });
    const session = createSession();
    const summary = await openBook(session, { path: v3 });
    expect({ ...summary, sourcePath: undefined }).toEqual({ ...before, sourcePath: undefined });
    expect(session.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
    expect(session.book.accounts.sales["sales-product-a"]["diya-gl:accountClass"]).toBe("income");
    expect(session.book["diya-gl:filings"]).toHaveLength(1);
    expect(figures(session.book, session.lines)).toEqual(figures(original.book, original.lines));
  });

  it("refuses a path that does not exist", async () => {
    await expect(openBook(createSession(), { path: join(FIXTURES, "no-such-book") })).rejects.toThrow(/No such file or directory/);
  });

  it("refuses a directory without the two book files", async () => {
    await expect(openBook(createSession(), { path: FIXTURES })).rejects.toThrow(/has no book.toml/);
  });

  it("refuses to save before a book is open", async () => {
    await expect(saveBook(createSession(), { path: join(scratch, "nothing") })).rejects.toThrow(/Call open_book first/);
  });
});

describe("save_book of a book in a later format than the engine writes", () => {
  // The engine writes diya-gl/5, so a book opened as v3 and then marked with a later format
  // stands for a book the engine would lose fields of.
  async function sessionWithLaterFormat(name) {
    const session = createSession();
    await openBook(session, { path: writeV3Book(name) });
    session.book.documentInfo["diya-gl:formatVersion"] = "diya-gl/6";
    return session;
  }

  for (const format of ["diya-gl-dir", "diya-gl-zip", "json", "zip", "xlsx"]) {
    it(`refuses ${format} and writes nothing`, async () => {
      const session = await sessionWithLaterFormat(`brickwork-v6-save-${format}`);
      const target = join(scratch, "v6-saved", format);

      await expect(saveBook(session, { path: target, format })).rejects.toThrow(
        "This DIYA-GL book states the format diya-gl/6, and the diya-gl engine this server uses writes diya-gl/5 books only. Saving it would drop the fields its format adds, so nothing was saved.",
      );
      expect(existsSync(target)).toBe(false);
    });
  }

  it("refuses to save it to the account, and sends nothing", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const session = await sessionWithLaterFormat("brickwork-v6-save-cloud");

    await expect(saveBook(session, { cloud: true, bookId: "book-1" })).rejects.toThrow("so nothing was saved");
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe("save_book of a v3 book", () => {
  it("writes it as diya-gl/5 and keeps the fields v3 adds", async () => {
    const session = createSession();
    await openBook(session, { path: writeV3Book("brickwork-v3-save-dir") });
    const target = join(scratch, "v3-saved", "diya-gl-dir");

    await saveBook(session, { path: target, format: "diya-gl-dir" });
    const saved = readFileSync(join(target, "book.toml"), "utf8");
    expect(saved).toMatch(/"diya-gl:formatVersion" = "diya-gl\/5"/);
    expect(saved).toContain("Gwerthiant");
    expect(saved).toContain("diya-gl:filings");
  });
});

describe("save_book round trips", () => {
  // The three formats the engine reads back without a template fetch; xlsx
  // and zip compose a workbook from spreadsheets.diyaccounting.co.uk's
  // templates and stay out of a unit test.
  const ROUND_TRIPS = [
    { format: "diya-gl-dir", target: (dir) => join(dir, "book") },
    { format: "diya-gl-zip", target: (dir) => join(dir, "book-diya-gl.zip") },
    { format: "json", target: (dir) => join(dir, "book-diya-gl.json") },
  ];

  for (const example of EXAMPLES) {
    for (const trip of ROUND_TRIPS) {
      it(`${example.name} survives ${trip.format}`, async () => {
        const original = createSession();
        const before = await openBook(original, { path: join(FIXTURES, example.dir) });

        const dir = join(scratch, example.dir, trip.format);
        const saved = await saveBook(original, { path: trip.target(dir), format: trip.format });
        expect(saved.format).toBe(trip.format);
        expect(saved.lineCount).toBe(example.lineCount);
        expect(saved.bytes).toBeGreaterThan(0);

        const reopened = createSession();
        const after = await openBook(reopened, { path: saved.path });
        expect(after.kind).toBe(trip.format === "diya-gl-dir" ? "diya-gl-dir" : "file");
        expect({ ...after, kind: undefined, sourcePath: undefined }).toEqual({
          ...before,
          kind: undefined,
          sourcePath: undefined,
        });
        expect(canonicalLinesJsonl(reopened.lines)).toBe(canonicalLinesJsonl(original.lines));
        expect(figures(reopened.book, reopened.lines)).toEqual(figures(original.book, original.lines));
      });
    }
  }

  it("infers the format from the path's extension", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, EXAMPLES[0].dir) });
    expect((await saveBook(session, { path: join(scratch, "inferred", "b.json") })).format).toBe("json");
    expect((await saveBook(session, { path: join(scratch, "inferred", "b.zip") })).format).toBe("diya-gl-zip");
    expect((await saveBook(session, { path: join(scratch, "inferred", "b") })).format).toBe("diya-gl-dir");
    await expect(saveBook(session, { path: join(scratch, "inferred", "b.txt") })).rejects.toThrow(/Cannot infer/);
    await expect(saveBook(session, { path: join(scratch, "inferred", "b"), format: "csv" })).rejects.toThrow(/Unknown format/);
  });
});

describe("the server", () => {
  it("registers the book tools, the derivations, the Submit-facing tools and the practice's client tools", () => {
    expect(Object.keys(TOOLS).sort()).toEqual([
      "add_client",
      "book_format",
      "client_authorisation_status",
      "company_filing_deadlines",
      "derive_company_tax_return",
      "derive_micro_entity_accounts",
      "derive_small_company_accounts",
      "derive_vat_return",
      "find_help",
      "get_confirmation_statement_data_sandbox",
      "get_filed_accounts",
      "get_vat_receipt",
      "get_vat_return",
      "invite_client",
      "list_accounts_receipts",
      "list_books",
      "list_clients",
      "list_vat_liabilities",
      "list_vat_obligations",
      "list_vat_payments",
      "list_vat_penalties",
      "list_vat_receipts",
      "look_up_rule",
      "move_book_to_client",
      "mtd_start_date",
      "new_book_from_companies_house",
      "open_book",
      "poll_submission",
      "prepare_company_tax_return",
      "prepare_micro_entity_accounts",
      "prepare_small_company_accounts",
      "prepare_vat_payment",
      "prepare_vat_return",
      "render_confirmation_statement_sandbox",
      "render_micro_entity_accounts_sandbox",
      "render_small_company_accounts_sandbox",
      "request_companies_house_codes",
      "request_hmrc_authorisation",
      "run_for_clients",
      "save_book",
      "sign_in",
      "sign_out",
      "submit_confirmation_statement_sandbox",
      "submit_micro_entity_accounts_sandbox",
      "submit_small_company_accounts_sandbox",
      "submit_vat_return",
      "write_finance_package",
    ]);
    expect(SAVE_FORMATS).toEqual(["diya-gl-dir", "diya-gl-zip", "json", "xlsx", "zip"]);
    const server = createServer();
    expect(server).toBeDefined();
  });
});

describe("cloud books over the session's credentials", () => {
  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("restores a saved cloud book into a fresh session, sending the session's bearer both ways", async () => {
    process.env.DIYA_SUBMIT_BASE_URL = "https://submit.diyaccounting.co.uk/";
    const credentials = { accessToken: async () => "request-bearer", idToken: async () => null };
    const original = createSession({ credentials });
    await openBook(original, { path: join(FIXTURES, EXAMPLES[0].dir) });

    let storedZipBase64;
    const mockFetch = vi.fn(async (url, init) => {
      if (init?.method === "PUT") {
        storedZipBase64 = JSON.parse(init.body).zipBase64;
        return { ok: true, status: 200, json: async () => ({ metadata: { latestETag: "etag-1" } }) };
      }
      return { ok: true, status: 200, json: async () => ({ zipBase64: storedZipBase64, metadata: { latestETag: "etag-1" } }) };
    });
    vi.stubGlobal("fetch", mockFetch);
    await saveBook(original, { cloud: true, bookId: "book-1" });

    const restored = createSession({ credentials });
    const summary = await restoreCloudBook(restored, { bookId: "book-1", clientId: null, etag: "etag-1" });

    expect(summary.lineCount).toBe(EXAMPLES[0].lineCount);
    expect(restored.cloud).toEqual({ bookId: "book-1", clientId: null, etag: "etag-1" });
    for (const [, init] of mockFetch.mock.calls) expect(init.headers.Authorization).toBe("Bearer request-bearer");
  });

  it("lists the cloud books with the session's bearer, narrowed to a client when given", async () => {
    process.env.DIYA_SUBMIT_BASE_URL = "https://submit.diyaccounting.co.uk/";
    const session = createSession({ credentials: { accessToken: async () => "request-bearer", idToken: async () => null } });
    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ entitlement: { reason: "active-subscription" }, books: [STORED_METADATA] }),
    }));
    vi.stubGlobal("fetch", mockFetch);

    const own = await listBooks(session, {});
    await listBooks(session, { clientId: "client 1" });

    expect(own).toEqual({
      books: [{ bookId: "book-1", title: "BrickWork Pro Ltd", product: "ltd", period: { start: "2025-04-01", end: "2026-03-31" } }],
    });
    expect(mockFetch.mock.calls.map(([url]) => url)).toEqual([
      "https://submit.diyaccounting.co.uk/api/v1/books",
      "https://submit.diyaccounting.co.uk/api/v1/books?clientId=client%201",
    ]);
    for (const [, init] of mockFetch.mock.calls) expect(init.headers.Authorization).toBe("Bearer request-bearer");
  });

  it("throws the route's message when the list is refused", async () => {
    process.env.DIYA_SUBMIT_BASE_URL = "https://submit.diyaccounting.co.uk";
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 403, json: async () => ({ message: "client-not-found" }) }));
    const session = createSession({ credentials: { accessToken: async () => "request-bearer", idToken: async () => null } });
    await expect(listBooks(session, { clientId: "x" })).rejects.toThrow(/client-not-found/);
  });

  it("starts a session with the stored credentials and an unbounded poll budget by default", () => {
    const session = createSession();
    expect(typeof session.credentials.accessToken).toBe("function");
    expect(typeof session.credentials.idToken).toBe("function");
    expect(session.pollBudgetMs).toBeNull();
  });
});

describe("the check counts open_book and checks answer", () => {
  // The totals the DIYA-GL app shows in its Checks summary (renderDriftSummary in its shell.js:
  // every pass, and every check that does not pass as needing attention, over its book checks and
  // its compliance checks), read from the app at diya-gl.co.uk with each fixture's book.toml and
  // lines.jsonl loaded. The landlord book is one the engine works out only with its tax year's data; it
  // holds property accounts and no trade, so the checks of a trade's categories and VAT do not run on
  // it, and its total is the engine's own.
  const APP_TOTALS = {
    "precision-code-ltd-full": { pass: 1201, attention: 7 },
    "brickwork-pro-ltd-vat": { pass: 1121, attention: 0 },
    "brickwork-pro-se-vat": { pass: 903, attention: 0 },
    "landlord-uk-property": { pass: 665, attention: 0 },
  };

  it.each(Object.entries(APP_TOTALS))("answers the totals the DIYA-GL app shows for %s", async (dir, appTotals) => {
    const session = createSession();
    const summary = await openBook(session, { path: join(FIXTURES, dir) });
    const { BOOK_READ_TOOLS } = await import("../lib/book-read-tools.js");
    const checks = await BOOK_READ_TOOLS.checks.handler(session, {});

    expect(summary.checkTotals).toEqual(appTotals);
    expect(checks.checkTotals).toEqual(appTotals);
    expect(summary.complianceUnavailable).toBeUndefined();
    expect(summary.complianceAttention).toHaveLength(summary.complianceChecks.warn + summary.complianceChecks.fail);
  });

  it("says a book the engine cannot work out has no compliance checks, and answers no total", async () => {
    const dir = mkdtempSync(join(tmpdir(), "no-tax-year-"));
    const source = join(FIXTURES, "landlord-uk-property");
    const bookToml = readFileSync(join(source, "book.toml"), "utf8")
      .replace("periodCoveredStart = 2025-04-06", "periodCoveredStart = 2095-04-06")
      .replace("periodCoveredEnd = 2026-04-05", "periodCoveredEnd = 2096-04-05");
    writeFileSync(join(dir, "book.toml"), bookToml);
    copyFileSync(join(source, "lines.jsonl"), join(dir, "lines.jsonl"));
    const session = createSession();

    const summary = await openBook(session, { path: dir });
    const { BOOK_READ_TOOLS } = await import("../lib/book-read-tools.js");
    const checks = await BOOK_READ_TOOLS.checks.handler(session, {});
    rmSync(dir, { recursive: true, force: true });

    for (const answer of [summary, checks]) {
      expect(answer.complianceChecks).toBeNull();
      expect(answer.complianceAttention).toEqual([]);
      expect(answer.complianceUnavailable).toBe(
        "The engine could not work out this book: it holds no tax rates for a year ending 2096-04-05",
      );
      expect(answer.checkTotals).toBeNull();
    }
    expect(summary.bookChecks.pass + summary.bookChecks.warn + summary.bookChecks.fail).toBeGreaterThan(0);
  });

  it("runs the engine once for open_book's summary, a hosted save's summary and the checks tool", async () => {
    const session = createSession();
    calculateFromDiyaGl.mockClear();
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
    expect(calculateFromDiyaGl).toHaveBeenCalledTimes(1);

    session.cloud = { bookId: "book-1", clientId: null, etag: "etag-1" };
    const { summaryOf } = await import("../lib/hosted-write-tools.js");
    calculateFromDiyaGl.mockClear();
    const saved = await summaryOf(session, 2);
    expect(calculateFromDiyaGl).toHaveBeenCalledTimes(1);

    const { BOOK_READ_TOOLS } = await import("../lib/book-read-tools.js");
    calculateFromDiyaGl.mockClear();
    await BOOK_READ_TOOLS.checks.handler(session, {});
    expect(calculateFromDiyaGl).toHaveBeenCalledTimes(1);
    expect(saved.checkTotals).toEqual(APP_TOTALS["brickwork-pro-ltd-vat"]);
  });
});
