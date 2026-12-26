// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { describe, test, expect, vi, beforeAll, beforeEach } from "vitest";

const mockQueryJobsDue = vi.fn();
const mockAdvanceMonthEndJob = vi.fn();
const mockDeleteMonthEndJob = vi.fn();
vi.mock("@app/data/dynamoDbDueListRepository.js", () => ({
  queryJobsDue: (...args) => mockQueryJobsDue(...args),
  advanceMonthEndJob: (...args) => mockAdvanceMonthEndJob(...args),
  deleteMonthEndJob: (...args) => mockDeleteMonthEndJob(...args),
}));

const mockGetAccountSettings = vi.fn();
vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  getAccountSettings: (...args) => mockGetAccountSettings(...args),
}));

const mockListBooks = vi.fn();
const mockGetVersion = vi.fn();
vi.mock("@app/data/s3DiyaGlRepository.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    isBookVisible: actual.isBookVisible,
    resolveOwnerPrefix: async (sub) => `prefix-${sub}`,
    listBooks: (...args) => mockListBooks(...args),
    getVersion: (...args) => mockGetVersion(...args),
  };
});

const mockRequestCustomerEmail = vi.fn();
vi.mock("@app/lib/customerEmailRequest.js", () => ({
  requestCustomerEmail: (...args) => mockRequestCustomerEmail(...args),
}));

vi.mock("@app/services/subHasher.js", () => ({ initializeSalt: async () => {} }));

const { runMonthEndAlerts, bookHoldsMonth, alertItem } = await import("@app/functions/account/monthEndAlerts.js");

const BOOK_DIR = join(resolve(dirname(fileURLToPath(import.meta.url)), "../../.."), "mcp", "test", "fixtures", "precision-code-ltd-full");
const NOW = new Date("2025-12-05T07:00:00Z");

const job = (sub) => ({ hashedSub: `hashed-${sub}`, sk: "month-end", sub, job: "month-end", jobOn: "2025-12-05" });
const metadata = (overrides = {}) => ({
  bookId: "11111111-1111-4111-8111-111111111111",
  title: "Precision Code Ltd 2025-26",
  latestVersion: 3,
  retention: "resident",
  expiresAt: null,
  periodCoveredStart: "2025-04-01",
  periodCoveredEnd: "2026-03-31",
  ...overrides,
});

let bookZip;

describe("functions/account/monthEndAlerts", () => {
  beforeAll(async () => {
    const zip = new JSZip();
    zip.file("book.toml", readFileSync(join(BOOK_DIR, "book.toml")));
    zip.file("lines.jsonl", readFileSync(join(BOOK_DIR, "lines.jsonl")));
    bookZip = Buffer.from(await zip.generateAsync({ type: "uint8array" }));
  });

  beforeEach(() => {
    vi.resetAllMocks();
    mockAdvanceMonthEndJob.mockResolvedValue(true);
    mockGetAccountSettings.mockResolvedValue({ monthEndAlerts: true });
    mockListBooks.mockResolvedValue([metadata()]);
    mockGetVersion.mockResolvedValue({ bytes: bookZip, etag: "e" });
    mockRequestCustomerEmail.mockResolvedValue({ requested: true });
  });

  test("checks the month before the run day in each saved book that holds it, and emails what is in the way", async () => {
    mockQueryJobsDue.mockResolvedValue([job("user-a")]);

    const outcome = await runMonthEndAlerts({ now: NOW });

    expect(mockQueryJobsDue).toHaveBeenCalledWith("month-end", "2025-12-05");
    expect(mockGetVersion).toHaveBeenCalledWith("prefix-user-a", "11111111-1111-4111-8111-111111111111", 3);
    expect(mockRequestCustomerEmail).toHaveBeenCalledTimes(1);
    const { kind, userSub, data } = mockRequestCustomerEmail.mock.calls[0][0];
    expect(kind).toBe("month-end-status");
    expect(userSub).toBe("user-a");
    expect(data.month).toBe("2025-11");
    expect(data.books).toHaveLength(1);
    expect(data.books[0].title).toBe("Precision Code Ltd 2025-26");
    expect(data.books[0].items.length).toBeGreaterThan(0);
    expect(data.books[0].items.map((item) => item.kind)).toContain("statement-missing");
    for (const item of data.books[0].items) expect(item).toMatchObject({ monthEnd: "2025-11-30", accountName: expect.any(String) });
    expect(mockAdvanceMonthEndJob).toHaveBeenCalledWith({ hashedSub: "hashed-user-a", sk: "month-end" }, "2026-01-05");
    expect(outcome).toEqual({ accounts: 1, emails: 1, moved: 1, removed: 0, failures: 0 });
  });

  test("sends the email in Welsh to an account whose language is Welsh", async () => {
    mockQueryJobsDue.mockResolvedValue([job("user-a")]);
    mockGetAccountSettings.mockResolvedValue({ monthEndAlerts: true, language: "cy" });

    await runMonthEndAlerts({ now: NOW });

    expect(mockRequestCustomerEmail.mock.calls[0][0].data.language).toBe("cy");
  });

  test("leaves out a book whose period does not hold the month, and sends nothing when no book holds it", async () => {
    mockQueryJobsDue.mockResolvedValue([job("user-a")]);
    mockListBooks.mockResolvedValue([metadata({ periodCoveredStart: "2024-04-01", periodCoveredEnd: "2025-03-31" })]);

    const outcome = await runMonthEndAlerts({ now: NOW });

    expect(mockGetVersion).not.toHaveBeenCalled();
    expect(mockRequestCustomerEmail).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ emails: 0, moved: 1 });
  });

  test("leaves out a sandbox book past its expiry", async () => {
    mockQueryJobsDue.mockResolvedValue([job("user-a")]);
    mockListBooks.mockResolvedValue([metadata({ retention: "sandbox", expiresAt: "2025-11-30T00:00:00.000Z" })]);

    await runMonthEndAlerts({ now: NOW });

    expect(mockGetVersion).not.toHaveBeenCalled();
    expect(mockRequestCustomerEmail).not.toHaveBeenCalled();
  });

  test("takes an account whose setting is off off the job, reading none of its books", async () => {
    mockQueryJobsDue.mockResolvedValue([job("user-a")]);
    mockGetAccountSettings.mockResolvedValue({ monthEndAlerts: false });

    const outcome = await runMonthEndAlerts({ now: NOW });

    expect(mockDeleteMonthEndJob).toHaveBeenCalledWith("user-a");
    expect(mockListBooks).not.toHaveBeenCalled();
    expect(mockAdvanceMonthEndJob).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ removed: 1, emails: 0 });
  });

  test("keeps the day of an account whose book could not be read, and goes on to the next account", async () => {
    mockQueryJobsDue.mockResolvedValue([job("user-a"), job("user-b")]);
    mockGetVersion.mockRejectedValueOnce(Object.assign(new Error("gone"), { name: "NoSuchKey" }));

    const outcome = await runMonthEndAlerts({ now: NOW });

    expect(mockAdvanceMonthEndJob).toHaveBeenCalledTimes(1);
    expect(mockAdvanceMonthEndJob).toHaveBeenCalledWith({ hashedSub: "hashed-user-b", sk: "month-end" }, "2026-01-05");
    expect(outcome).toMatchObject({ accounts: 2, emails: 1, moved: 1, failures: 1 });
  });

  test("passes over a job item with no sub", async () => {
    mockQueryJobsDue.mockResolvedValue([{ ...job("user-a"), sub: undefined }]);

    const outcome = await runMonthEndAlerts({ now: NOW });

    expect(mockGetAccountSettings).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ failures: 1 });
  });

  test("a book holds a month when its period holds the month's last day", () => {
    expect(bookHoldsMonth(metadata(), "2025-04")).toBe(true);
    expect(bookHoldsMonth(metadata(), "2026-03")).toBe(true);
    expect(bookHoldsMonth(metadata(), "2026-04")).toBe(false);
    expect(bookHoldsMonth(metadata({ periodCoveredStart: "2025-04-10" }), "2025-03")).toBe(false);
  });

  test("an item carries its account's figures for its kind", () => {
    const status = {
      monthEnd: "2025-11-30",
      accounts: [
        {
          account: "current-account",
          name: "Current account",
          statementReach: "2025-11-30",
          reconciliation: { date: "2025-11-30", statementBalance: 1500, expectedStatement: 1250, difference: 250 },
          provisional: { stale: ["P-1"], missing: [{}], extra: ["P-2", "P-3"] },
        },
      ],
    };
    const of = (kind) => alertItem({ kind, account: "current-account", message: "m" }, status);

    expect(of("reconciliation-difference")).toMatchObject({
      accountName: "Current account",
      balanceDate: "2025-11-30",
      statementBalance: 1500,
      bookBalance: 1250,
      difference: 250,
    });
    expect(of("provisional-stale")).toMatchObject({ stale: ["P-1"], statementReach: "2025-11-30" });
    expect(of("provisional-refresh")).toMatchObject({ toAdd: 1, toDrop: 2 });
    expect(of("statement-missing")).toEqual({
      kind: "statement-missing",
      account: "current-account",
      message: "m",
      accountName: "Current account",
      monthEnd: "2025-11-30",
      statementReach: "2025-11-30",
    });
  });
});
