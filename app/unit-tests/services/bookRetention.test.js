// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/bookRetention.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";

import { TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";
import { writeDiyaGlZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";

const mockGetVersion = vi.fn();
vi.mock("@app/data/s3DiyaGlRepository.js", () => ({
  getVersion: (...args) => mockGetVersion(...args),
}));

const { storedBookDeletionWarning } = await import("@app/services/bookRetention.js");

const BOOK_ID = "11111111-2222-4333-8444-555555555555";

async function companyBookZip(yearEnd) {
  const session = {};
  await TOOLS.new_book.handler(session, { product: "ltd", businessName: "Acme Trading Ltd", yearEnd });
  return writeDiyaGlZip({ book: session.book, lines: session.lines ?? [] });
}

describe("storedBookDeletionWarning", () => {
  beforeEach(() => {
    mockGetVersion.mockReset();
  });

  test("reads the latest stored version and warns that a company book is kept 6 years from its period end", async () => {
    mockGetVersion.mockResolvedValue({ bytes: await companyBookZip("2025-12-31"), etag: "v3-etag" });

    const warning = await storedBookDeletionWarning("owner", BOOK_ID, { latestVersion: 3 }, "2026-12-09");

    expect(mockGetVersion).toHaveBeenCalledWith("owner", BOOK_ID, 3);
    expect(warning).toEqual({
      early: true,
      keepUntil: "2031-12-31",
      message: expect.stringContaining("Keep this book until 31 December 2031"),
    });
    expect(warning.message).toContain("HMRC: company records, 6 years from the end of the accounting period");
  });

  test("past the keep-until date it still names the company registers kept for as long as the company exists", async () => {
    mockGetVersion.mockResolvedValue({ bytes: await companyBookZip("2025-12-31"), etag: "v1-etag" });

    const warning = await storedBookDeletionWarning("owner", BOOK_ID, { latestVersion: 1 }, "2032-01-01");

    expect(warning).toEqual({
      early: false,
      keepUntil: "2031-12-31",
      message: expect.stringContaining("kept for as long as the company exists"),
    });
  });

  test("answers no warning when the stored version cannot be read as a DIYA-GL book", async () => {
    mockGetVersion.mockResolvedValue({ bytes: Buffer.from("not a book"), etag: "v1-etag" });

    expect(await storedBookDeletionWarning("owner", BOOK_ID, { latestVersion: 1 }, "2026-12-09")).toBeNull();
  });
});
