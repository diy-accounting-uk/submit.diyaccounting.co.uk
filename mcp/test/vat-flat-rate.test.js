// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// vat-flat-rate.test.js -- records on the VAT Flat Rate Scheme, by each way they reach a VAT tool: a book that declares
// the scheme, a package opened from a path, and a package given in the call. The library works out each one that gives a
// percentage, and its refusal of one that gives none reaches the assistant as it is.

import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { declaresFlatRateScheme, withFlatRateScheme } from "../../app/services/vatFlatRate.js";
import { packageWithFlatRate } from "../../app/test-helpers/flatRatePackage.js";
import { createSession, openBook, saveBook } from "../lib/book-tools.js";
import { writeFinancePackage } from "../lib/finance/package-writer.js";
import { prepareVatReturn } from "../lib/handoff-tools.js";
import { readAttachedRecords, withAttachedRecords } from "../lib/hosted-storage-tools.js";
import { submitVatReturn } from "../lib/submit-tools.js";
import { deriveVatReturn } from "../lib/vat-tools.js";

vi.setConfig({ testTimeout: 120_000 });

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const PERIOD = { periodEnd: "2025-06-30" };
const NO_PERCENTAGE =
  /The book declares BrickWork Pro Ltd on the VAT Flat Rate Scheme but states no flat rate percentage \(.+\), so its VAT return cannot be worked out/;
// The fixture's sales of the quarter are 33,660 with VAT.
const AT_12_5_PERCENT = { box1: 4207.5, box4: 0, box5: 4207.5, box6: 33660, box7: 0 };

let scratch;
beforeEach(() => {
  vi.stubEnv("DIYA_SUBMIT_BASE_URL", "https://ci-example.submit.diyaccounting.co.uk");
  vi.stubEnv("DIY_SUBMIT_BASE_URL", "https://ci-example.submit.diyaccounting.co.uk");
  scratch = mkdtempSync(join(tmpdir(), "diya-flat-rate-"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(scratch, { recursive: true, force: true });
});

async function expectEachToolRefuses(session) {
  await expect(deriveVatReturn(session, PERIOD)).rejects.toThrow(NO_PERCENTAGE);
  await expect(prepareVatReturn(session, PERIOD)).rejects.toThrow(NO_PERCENTAGE);
  await expect(submitVatReturn(session, { vatNumber: "123456789", ...PERIOD })).rejects.toThrow(NO_PERCENTAGE);
}

describe("records on the VAT Flat Rate Scheme", () => {
  it("are refused in the library's words when the open book declares the scheme and no percentage", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
    const derived = await deriveVatReturn(session, PERIOD);
    expect(derived.scheme).toBe("standard");
    expect(derived.ratesNote).toContain("If your business is on the VAT Flat Rate Scheme, do not send them");
    expect((await prepareVatReturn(session, PERIOD)).ratesNote).toBe(derived.ratesNote);
    session.book = withFlatRateScheme(session.book);
    await expectEachToolRefuses(session);
  });

  it("give the scheme's boxes from a book that states the percentage, under words that say so", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
    const entityInformation = { ...session.book.entityInformation, "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePercent": 9.5 };
    session.book = { ...session.book, entityInformation };
    const derived = await deriveVatReturn(session, PERIOD);
    const turnover = session.lines
      .filter(
        ({ sourceJournalID, postingDate }) => sourceJournalID === "sales" && postingDate >= "2025-04-01" && postingDate <= "2025-06-30",
      )
      .reduce((total, { amount }) => total + amount, 0);
    expect(derived.boxes.box1).toBe(Math.round(turnover * 9.5) / 100);
    expect(derived.ratesNote).toMatch(/^These boxes follow the VAT Flat Rate Scheme, at the percentage in your DIYA-GL book\./);
    expect(derived.ratesNote).not.toContain("do not send");
  });

  it("give the scheme's boxes from a book whose VAT table alone has the scheme", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
    const { book } = session;
    session.book = { ...book, tax: { ...book.tax, vat: { ...book.tax?.vat, flatRateScheme: true, flatRatePercentage: 0.125 } } };
    const derived = await deriveVatReturn(session, PERIOD);
    expect(derived.scheme).toBe("flat-rate");
    expect(derived.boxes).toMatchObject(AT_12_5_PERCENT);
  });

  it("give the scheme's boxes from a package opened from a path, and the open book then declares the scheme", async () => {
    const path = join(scratch, "package.zip");
    writeFileSync(path, await packageWithFlatRate("ltd", { rate: 12.5 }));
    const session = createSession();
    await openBook(session, { path });
    expect(declaresFlatRateScheme(session.book)).toBe(true);
    expect((await deriveVatReturn(session, PERIOD)).boxes).toMatchObject(AT_12_5_PERCENT);
  });

  it("are refused when the call gives a package whose rate is no number", async () => {
    const base64 = (await packageWithFlatRate("ltd", { rate: "12.5%", month: "Oct" })).toString("base64");
    for (const tool of [deriveVatReturn, prepareVatReturn]) {
      await expect(withAttachedRecords(tool)(createSession(), { ...PERIOD, base64 })).rejects.toThrow(NO_PERCENTAGE);
    }
  });

  it("a standard-rate package answers its boxes as before, from a path and in the call", async () => {
    const bytes = await packageWithFlatRate("ltd", { rate: 0 });
    const path = join(scratch, "package.zip");
    writeFileSync(path, bytes);
    const session = createSession();
    await openBook(session, { path });
    expect(declaresFlatRateScheme(session.book)).toBe(false);
    expect((await deriveVatReturn(session, PERIOD)).boxes.box1).toBe(5610);
    const { book } = await readAttachedRecords({ base64: bytes.toString("base64") });
    expect(declaresFlatRateScheme(book)).toBe(false);
  });

  it("save as a DIYA-GL zip and as JSON, which keep the scheme, and never as a spreadsheet package", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
    session.book = withFlatRateScheme(session.book);
    const PACKAGE_REFUSAL = /use the VAT Flat Rate Scheme, and Submit cannot write their spreadsheet package yet/;
    await expect(saveBook(session, { path: join(scratch, "package.zip"), format: "zip" })).rejects.toThrow(PACKAGE_REFUSAL);
    await expect(writeFinancePackage({ book: session.book, lines: session.lines, outputDir: scratch })).rejects.toThrow(PACKAGE_REFUSAL);
    expect(readdirSync(scratch)).toEqual([]);

    for (const [name, format] of [
      ["book-diya-gl.zip", "diya-gl-zip"],
      ["book.json", "json"],
    ]) {
      const path = join(scratch, name);
      await saveBook(session, { path, format });
      const reopened = createSession();
      await openBook(reopened, { path });
      expect(declaresFlatRateScheme(reopened.book), format).toBe(true);
    }
  });
});
