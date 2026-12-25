// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// company-book-ways-in.test.js -- a company's DIYA-GL book that names its accounts by number has them by their long
// codes before a tool works out a figure, whichever way the tools take the book.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readRecordTexts } from "../lib/attached-records.js";
import { createSession, openBook } from "../lib/book-tools.js";
import { companyBookResults } from "../../app/services/companyBookResults.js";

const BOOK = fileURLToPath(new URL("../../fixtures/diya-gl/precision-code-ltd", import.meta.url));
const TAX = 31282.12;
const bookToml = readFileSync(join(BOOK, "book.toml"), "utf8");
const linesJsonl = readFileSync(join(BOOK, "lines.jsonl"), "utf8");

const numbersIn = ({ book, lines }) =>
  [...Object.values(book.accounts).flatMap((table) => Object.keys(table)), ...lines.map((line) => String(line.accountMainID))].filter(
    (account) => /^\d+$/.test(account),
  );

describe("a company's book in numbers has long codes and its tax", () => {
  let scratch;
  beforeEach(() => (scratch = mkdtempSync(join(tmpdir(), "company-book-ways-in-"))));
  afterEach(() => rmSync(scratch, { recursive: true, force: true }));

  const opened = async (path) => {
    const session = createSession();
    await openBook(session, { path });
    return session;
  };
  const zipFile = async () => {
    const zip = new JSZip();
    zip.file("book.toml", bookToml);
    zip.file("lines.jsonl", linesJsonl);
    const path = join(scratch, "precision.diya-gl.zip");
    writeFileSync(path, await zip.generateAsync({ type: "nodebuffer" }));
    return path;
  };

  it.each([
    ["opened from its folder", () => opened(BOOK)],
    ["opened from a zip", async () => opened(await zipFile())],
    ["attached to a call", () => readRecordTexts({ bookToml, linesJsonl })],
  ])("when it is %s", async (_way, read) => {
    const { book, lines } = await read();
    expect(numbersIn({ book, lines })).toEqual([]);
    const { companyTax } = await companyBookResults(book, lines);
    expect(companyTax.tax).toBeCloseTo(TAX, 2);
  });
});
