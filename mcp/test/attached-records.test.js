// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// attached-records.test.js -- the records of a call are the DIYA-GL books that the site's own reader opens: what one
// refuses the other refuses, with the entry, the field and the values it can have.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inflateRawSync } from "node:zlib";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";

import { readRecordTexts } from "../lib/attached-records.js";
import { createSession } from "../lib/book-tools.js";
import { bookFormat } from "../lib/help-tools.js";
import { FILING_LINK_META } from "../lib/hosted-filing-link.js";
import { HOSTED_OVERRIDES } from "../lib/hosted-tools.js";

const fixture = (name) => readFileSync(new URL(`fixtures/brickwork-pro-ltd-vat/${name}`, import.meta.url), "utf8");
const BOOK_TOML = fixture("book.toml");
const LINES_JSONL = fixture("lines.jsonl");
const FIRST_LINE = LINES_JSONL.split("\n")[0];

const read = (change = {}) => readRecordTexts({ bookToml: BOOK_TOML, linesJsonl: LINES_JSONL, ...change });
const refusalOf = (change) =>
  read(change).then(
    () => null,
    (error) => error.message,
  );
const faultsOf = async (change) => (await refusalOf(change)).split("\n").filter((row) => row.startsWith("- "));
const lineWith = (fields) => JSON.stringify({ ...JSON.parse(FIRST_LINE), ...fields });

describe("the records that a call carries", () => {
  it("are read when they are a DIYA-GL book", async () => {
    const { book, lines } = await read();
    expect(book.entityInformation.organizationIdentifier).toBe("BrickWork Pro Ltd");
    expect(lines).toHaveLength(LINES_JSONL.trim().split("\n").length);
  });

  it("are refused with the field, what it holds and the values that it can have", async () => {
    const bookToml = BOOK_TOML.replace('"diya-gl:basisOfAccounting" = "accrual"', '"diya-gl:basisOfAccounting" = "accruals"');
    const message = await refusalOf({ bookToml });
    expect(message).toMatch(/^These records are not a DIYA-GL book that DIY Accounting Submit or diya-gl\.co\.uk can open\./);
    expect(message).toContain('- book.toml, entityInformation, diya-gl:basisOfAccounting: "accruals" must be one of "cash", "accrual"');
    expect(message).toContain("Correct each one in the records and attach them again");
  });

  it("are refused with the faults first, then the example of book_format to copy", async () => {
    const rows = (
      await refusalOf({ linesJsonl: `${lineWith({ taxCode: "QQ" })}\n${lineWith({ entryNumber: "TXN-0002", colour: "red" })}` })
    ).split("\n");
    expect(rows.slice(1, -1)).toEqual([
      '- lines.jsonl, line 1 (TXN-0001), taxCode: "QQ" must be one of "S", "R", "Z", "E", "OS", "RC", "NA"',
      '- lines.jsonl, line 2 (TXN-0002): "colour" is not a field that a DIYA-GL book has here. Take it out.',
    ]);
    expect(rows.at(-1)).toContain("Call book_format and copy its example");
  });

  it("are read when they are the example of book_format", async () => {
    const { bookToml, linesJsonl } = bookFormat(createSession(), {}).example;
    const { book, lines } = await readRecordTexts({ bookToml, linesJsonl });
    expect(book.entityInformation["diya-gl:vatRegistered"]).toBe(true);
    expect(lines.map((line) => line.sourceJournalID)).toEqual(["sales", "purchases"]);
  });

  it("are refused with the line's place and entry number", async () => {
    const { postingDate, ...undated } = JSON.parse(lineWith({ taxCode: "QQ", colour: "red" }));
    expect(postingDate).toBeTruthy();
    expect(await faultsOf({ linesJsonl: JSON.stringify(undated) })).toEqual([
      "- lines.jsonl, line 1 (TXN-0001): must have required property 'postingDate'",
      '- lines.jsonl, line 1 (TXN-0001): "colour" is not a field that a DIYA-GL book has here. Take it out.',
      '- lines.jsonl, line 1 (TXN-0001), taxCode: "QQ" must be one of "S", "R", "Z", "E", "OS", "RC", "NA"',
    ]);
  });

  it("are refused with each field that the format does not have, wherever it is in book.toml", async () => {
    const bookToml = BOOK_TOML.replace("[entityInformation]", "[entityInformation]\ncolour = 1\nshade = 2").replace(
      '[accounts.sales."4000"]',
      '[accounts.sales."4000"]\nfoo = 1',
    );
    const has = "is not a field that a DIYA-GL book has here. Take it out.";
    expect(await faultsOf({ bookToml })).toEqual([
      `- book.toml, entityInformation: "colour" ${has}`,
      `- book.toml, entityInformation: "shade" ${has}`,
      `- book.toml, accounts, sales, 4000: "foo" ${has}`,
    ]);
  });

  it("keep the mark of a sample: a field of a later format asks for that format", async () => {
    const mark = '\n["diya-gl:sample"]\nscenario = "marlow-joinery"\nasOf = 2025-07-01\n';
    const [fault, ...others] = await faultsOf({ bookToml: BOOK_TOML + mark });
    expect(others).toEqual([]);
    const [, format] = fault.match(/^- book\.toml: "diya-gl:sample" belongs to the format (diya-gl\/\d)\. Keep it, and give documentInfo/);
    const inItsFormat = BOOK_TOML.replace("[documentInfo]", `[documentInfo]\n"diya-gl:formatVersion" = "${format}"`).replaceAll(
      "[[members]]",
      "[[members]]\nnominalValue = 1",
    );
    const { book } = await read({ bookToml: inItsFormat + mark });
    expect(book["diya-gl:sample"].scenario).toBe("marlow-joinery");
  });

  it("are refused with what their own format asks of every entry", async () => {
    const bookToml = BOOK_TOML.replace("[documentInfo]", '[documentInfo]\n"diya-gl:formatVersion" = "diya-gl/4"');
    expect(await faultsOf({ bookToml })).toEqual([expect.stringMatching(/^- book\.toml: members\[\] ".+" has no nominalValue/)]);
  });

  it("are refused when a line names an account that the book does not have", async () => {
    expect(await faultsOf({ linesJsonl: lineWith({ accountMainID: "1299" }) })).toEqual([
      '- lines.jsonl, line 1 (TXN-0001): accountMainID "1299" is not declared in book.toml accounts',
    ]);
  });

  it("are refused with the row that is not JSON, and with the TOML that does not parse", async () => {
    expect(await faultsOf({ linesJsonl: `${FIRST_LINE}\n{bad\n[1]` })).toEqual([
      expect.stringMatching(/^- lines\.jsonl, row 2: not JSON \(/),
      "- lines.jsonl, row 3: not a JSON object",
    ]);
    expect(await refusalOf({ bookToml: "a = = 1" })).toContain("- book.toml: Invalid TOML document");
  });

  it("name ten faults at the most and count the others", async () => {
    const linesJsonl = Array.from({ length: 5000 }, (_, index) => lineWith({ entryNumber: `A${index}`, taxCode: "QQ" })).join("\n");
    const faults = await faultsOf({ linesJsonl });
    expect(faults).toHaveLength(11);
    expect(faults.at(-1)).toBe("- and 4990 more");
  });

  it("are refused in the library's own words when their format is later than it reads", async () => {
    const bookToml = BOOK_TOML.replace("[documentInfo]", '[documentInfo]\n"diya-gl:formatVersion" = "diya-gl/99"');
    expect(await refusalOf({ bookToml })).toMatch(
      /^This DIYA-GL book is in the format diya-gl\/99\. This version of DIYA-GL reads formats up to/,
    );
  });

  it("are refused when a file is missing, and the refusal names it", async () => {
    expect(await refusalOf({ linesJsonl: undefined })).toContain("This call has no linesJsonl.");
    expect(await refusalOf({ bookToml: undefined })).toContain("This call has no bookToml.");
    expect(await refusalOf({ bookToml: "" })).toContain("This call has no bookToml.");
  });
});

describe("a VAT return from records with no line yet", () => {
  const ADDRESSES = {
    DIYA_SUBMIT_BASE_URL: "https://ci.submit.diyaccounting.co.uk",
    DIY_SUBMIT_BASE_URL: "https://ci.submit.diyaccounting.co.uk",
    DIYA_GL_BASE_URL: "https://ci.diya-gl.co.uk/",
  };
  beforeEach(() => Object.assign(process.env, ADDRESSES));
  afterEach(() => Object.keys(ADDRESSES).forEach((name) => delete process.env[name]));

  it("is nil in the nine boxes, and its card's link carries a DIYA-GL book that the site opens", async () => {
    const attached = { periodEnd: "2025-06-30", bookToml: BOOK_TOML, linesJsonl: "" };
    const derived = await HOSTED_OVERRIDES.derive_vat_return.handler(createSession(), attached);
    expect(Object.values(derived.boxes)).toEqual(Array(9).fill(0));

    const prepared = await HOSTED_OVERRIDES.prepare_vat_return.handler(createSession(), attached);
    expect(Object.values(prepared.figures).every((figure) => figure === 0)).toBe(true);
    const encoded = new URL(prepared._meta[FILING_LINK_META]).hash.split("book=")[1];
    const { book } = JSON.parse(inflateRawSync(Buffer.from(encoded, "base64url")).toString("utf8"));
    const opened = await readBookSource(Buffer.from(JSON.stringify(book)), "book.json", { products: PRODUCTS });
    expect(opened.lines).toEqual([]);
  });
});
