// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/companyBookWaysIn.test.js
// A company's DIYA-GL book that names its accounts by number has them by their long codes before a figure is worked out,
// whichever way the book comes in. The computation counts nothing on an account that it does not know, so a book left in
// numbers would give a tax of 0 and no error.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import JSZip from "jszip";
import { describe, expect, test } from "vitest";
import { ACCOUNT_CODES, isOnChart } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import { readBookSource, readBookSources } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { readDiyaGlFiles } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { storedVersionsOf, versionsFileOf } from "@app/lib/bookHistory.js";
import { companyBookResults } from "@app/services/companyBookResults.js";
import { flatRateWorkbookOf, withFlatRateScheme } from "@app/services/vatFlatRate.js";
import { bookOfHandoff } from "../../../web/public/lib/book-handoff.js";
import { readBookFile } from "../../../web/public/lib/book-store.js";
import { deflatedJson } from "../../../web/public/lib/diya-gl-link.js";

const BOOK = "fixtures/diya-gl/precision-code-ltd";
const TAX = 31282.12;
const toml = readFileSync(join(BOOK, "book.toml"), "utf8");
const linesText = readFileSync(join(BOOK, "lines.jsonl"), "utf8");
const saved = readDiyaGlFiles(toml, linesText);
const savedDocument = JSON.parse(
  JSON.stringify({ format: "diya-gl", version: 1, product: "ltd", ...saved }, (_key, value) =>
    typeof value === "string" && /T00:00:00\.000Z$/.test(value) ? value.slice(0, 10) : value,
  ),
);

// The reader as the browser's books bundle makes it.
const bundle = {
  readBookSource: (bytes, name) => readBookSource(bytes, name, { products: PRODUCTS }),
  readBookSources: (files) => readBookSources(files, { products: PRODUCTS }),
  flatRateWorkbookOf,
  withFlatRateScheme,
};
const bytesOf = (text) => new TextEncoder().encode(text);
const zipOf = async (files) => {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return zip.generateAsync({ type: "uint8array" });
};
const savedZip = () => zipOf({ "book.toml": toml, "lines.jsonl": linesText });

const isNumber = (account) => /^\d+$/.test(account);
const accountsOf = ({ book, lines }) => [
  ...Object.values(book.accounts).flatMap((table) => Object.keys(table)),
  ...lines.map((line) => String(line.accountMainID)),
];

test("the saved book names each account by its number", () => {
  const numbers = new Set(ACCOUNT_CODES.ltd.map(({ account }) => account));
  expect(accountsOf(saved).filter((account) => !numbers.has(account))).toEqual([]);
});

describe("a company's book in numbers has long codes and its tax when it comes from", () => {
  const storedCopy = async () => {
    const versions = await versionsFileOf(
      { bookId: "precision", versions: [{ version: 1, createdAt: "2026-04-05T10:00:00.000Z" }] },
      async () => savedZip(),
    );
    const [{ bytes }] = await storedVersionsOf(versions);
    return bundle.readBookSource(bytes, "precision-v1.zip");
  };
  const ofLink = async (carried) =>
    bookOfHandoff(bundle, { carried: { bookDeflated: await deflatedJson(carried) }, sourceFileName: "book.json" });

  test.each([
    ["the account, as it was stored", async () => bundle.readBookSource(await savedZip(), "precision-v1.zip")],
    ["the account's versions file", storedCopy],
    ["a link that carries the book", () => ofLink(savedDocument)],
    ["an uploaded DIYA-GL file", () => readBookFile(bundle, bytesOf(JSON.stringify(savedDocument)), "precision.diya-gl.json")],
    ["an uploaded DIYA-GL zip", async () => readBookFile(bundle, await savedZip(), "precision.diya-gl.zip")],
  ])("%s", async (_way, read) => {
    const { book, lines } = await read();
    expect(accountsOf({ book, lines }).filter(isNumber)).toEqual([]);
    const { companyTax } = await companyBookResults(book, lines);
    expect(companyTax.tax).toBeCloseTo(TAX, 2);
  });
});

test("a company's workbooks give a book in long codes, and its tax", async () => {
  const { book, lines } = await readBookFile(bundle, readFileSync("videos/fixtures/ladder/L6/Company.zip"), "Company.zip");
  expect(accountsOf({ book, lines }).filter((account) => !isOnChart("ltd", account))).toEqual([]);
  expect((await companyBookResults(book, lines)).companyTax.tax).toBeCloseTo(4653.52, 2);
}, 30_000);
