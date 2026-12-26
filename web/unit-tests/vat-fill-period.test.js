// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/vat-fill-period.test.js
// A return is refused when its figures' period differs from the form's by more than HMRC's match allows, so a fill
// records the period of its figures. A book's figures are for a quarter that ends on a month end, or for a shorter or a
// longer period to one, as a first VAT period can be, inside the book's months: for any other period the engine refuses, and it never answers with other dates
// than it was asked for.

import fs from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import JSZip from "jszip";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { stampBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/provenance.js";
import { validatedVatFillSource } from "@app/services/vatFillSource.js";
import { prepareVatReturn } from "../../mcp/lib/handoff-tools.js";

vi.mock("../public/lib/book-store.js", async (importOriginal) => ({ ...(await importOriginal()), keepBook: async () => {} }));
const { fillVat, applyVatHandoff } = await import("../public/lib/vat-fill.js");

const BOOKS = ["brickwork-pro-ltd-vat", "brickwork-pro-se-vat", "precision-code-ltd-full"];
const OTHER_PERIODS = [
  ["a period that opens before the book's months", "2025-03-14", "2025-07-31"],
  ["a quarter that does not end on a month end", "2026-01-08", "2026-04-07"],
];
const LATER_STARTS = [
  ["a month", "2026-03-01", "2026-03-31"],
  ["a first period of an odd length", "2025-05-14", "2025-07-31"],
  ["a quarter that starts four days late", "2026-01-05", "2026-03-31"],
];
const LONG_FIRST_PERIODS = [
  ["five months from the day of registration", "2025-05-14", "2025-09-30"],
  ["a whole year", "2025-04-01", "2026-03-31"],
];
const BOXES = ["vatDueSales", "vatReclaimedCurrPeriod"];

const isoDate = (year, monthIndex, day) => new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
// The quarters that end in each month of the books' accounting years.
const QUARTERS = Array.from({ length: 10 }, (_, index) => [isoDate(2025, 3 + index, 1), isoDate(2025, 6 + index, 0)]);

class Refusal extends Error {}

function formHolding(fields) {
  return {
    boxes: BOXES,
    fieldValue: (id) => fields[id] ?? "",
    setField: (id, text) => (fields[id] = text),
    figureText: String,
    withoutFinalStop: (text) => text.replace(/\.$/, ""),
    refusal: (text) => new Refusal(text),
    loadBundle: async () => bundle,
  };
}

const sources = {};
beforeAll(async () => {
  globalThis.longDate = { dayText: (isoText) => isoText };
  globalThis.document = { getElementById: () => null };
  for (const name of BOOKS) {
    const zip = new JSZip();
    for (const file of ["book.toml", "lines.jsonl"]) zip.file(file, fs.readFileSync(path.join("mcp/test/fixtures", name, file)));
    sources[name] = await readBookSource(await zip.generateAsync({ type: "uint8array" }), `${name}.zip`, { products: PRODUCTS });
  }
});

const bundle = {
  deriveVatReturn,
  stampBook,
  writeBookJson: () => "{}",
  readBookSource: (bytes, name) => readBookSource(bytes, name, { products: PRODUCTS }),
};
const fill = (name, fields) => fillVat({ bundle, source: sources[name], fileName: `${name}.zip` }, formHolding(fields));

// The quarters that run over the start and the end of the books' accounting year, with the days that the books do not hold.
const OVER_A_YEAR_END = [
  ["2025-02-01", "2025-04-30", "2025-02-01", "2025-03-31"],
  ["2025-03-01", "2025-05-31", "2025-03-01", "2025-03-31"],
  ["2026-02-01", "2026-04-30", "2026-04-01", "2026-04-30"],
  ["2026-03-01", "2026-05-31", "2026-04-01", "2026-05-31"],
];

test.each(OVER_A_YEAR_END)("a quarter from %s to %s fills once the person says that %s to %s held nothing", async (...days) => {
  const [periodStart, periodEnd, from, to] = days;
  const fields = { periodStart, periodEnd };
  const page = formHolding(fields);
  const file = { bundle, source: sources["brickwork-pro-ltd-vat"], fileName: "book.zip" };
  const refused = await fillVat(file, page).catch((error) => error);
  expect(refused).toBeInstanceOf(Refusal);
  expect(refused.question).toMatchObject({ kind: "days", notCovered: [{ from, to, lines: 0 }], period: { periodStart, periodEnd } });
  expect(fields).toEqual({ periodStart, periodEnd });

  const answers = { periodStart, periodEnd, nothingOnDays: true };
  const { fillSource } = await fillVat({ ...file, answers }, page);
  expect(fillSource).toMatchObject({ periodStart, periodEnd, nothingOn: [{ from, to }] });
  const errors = [];
  expect(validatedVatFillSource(fillSource, errors, { periodStart, periodEnd })).not.toBeNull();
  expect(errors).toEqual([]);

  const ofAnotherPeriod = { ...answers, periodEnd: "2025-06-30" };
  await expect(fillVat({ ...file, answers: ofAnotherPeriod }, formHolding({ periodStart, periodEnd }))).rejects.toThrow(
    /Nothing filled yet/,
  );
});

describe.each(BOOKS)("the period of a fill from %s", (name) => {
  test("is the form's for each quarter that ends on a month end, with the start given or left to the book", async () => {
    for (const [periodStart, periodEnd] of QUARTERS) {
      for (const fields of [{ periodStart, periodEnd }, { periodEnd }]) {
        const { fillSource } = await fill(name, fields);
        expect(fillSource).toMatchObject({ periodStart, periodEnd });
        expect(fields).toMatchObject({ periodStart, periodEnd });
        const errors = [];
        validatedVatFillSource(fillSource, errors, {
          periodStart: fields.periodStart,
          periodEnd: fields.periodEnd,
        });
        expect(errors).toEqual([]);
      }
    }
  }, 60000);

  test.each(OTHER_PERIODS)("is refused for %s, and nothing fills", async (_kind, periodStart, periodEnd) => {
    const fields = { periodStart, periodEnd };
    await expect(fill(name, fields)).rejects.toThrow(/Nothing filled/);
    expect(fields).toEqual({ periodStart, periodEnd });
  });

  test.each(LATER_STARTS)(
    "is the form's for %s, and the message says which entries it leaves out",
    async (_kind, periodStart, periodEnd) => {
      const fields = { periodStart, periodEnd };
      const { fillSource, message } = await fill(name, fields);
      expect(fillSource).toMatchObject({ periodStart, periodEnd });
      expect(fields).toMatchObject({ periodStart, periodEnd });
      expect(message).toMatch(new RegExp(`\\d+ (entry|entries) dated before ${periodStart} (is|are) in no box`));
    },
  );

  test.each(LONG_FIRST_PERIODS)("is the form's for %s, and no entry is said to be left out", async (_kind, periodStart, periodEnd) => {
    const fields = { periodStart, periodEnd };
    const { fillSource, message } = await fill(name, fields);
    expect(fillSource).toMatchObject({ periodStart, periodEnd });
    expect(fields).toMatchObject({ periodStart, periodEnd });
    expect(message).not.toContain("in no box");
    const { period } = await prepareVatReturn(sources[name], { periodStart, periodEnd });
    expect(period).toEqual({ periodStart, periodEnd });
  });

  test.each([
    [
      "2025-03-14",
      "2025-07-31",
      /^This DIYA-GL book's months start on 2025-04-01, so the VAT period from 2025-03-14 to 2025-07-31 is not one/,
    ],
    ["2025-08-01", "2025-07-31", /^A VAT period starts on or before the day it ends, and 2025-08-01 to 2025-07-31 is not one\./],
  ])("from %s to %s is refused with the library's reason, and its dates as the page writes them", async (periodStart, periodEnd, words) => {
    await expect(fill(name, { periodStart, periodEnd })).rejects.toThrow(words);
  });

  test("prepare_vat_return's link carries the period it was asked for, and is refused for any other", async () => {
    const { book, lines } = sources[name];
    const session = { book, lines };
    const { period } = await prepareVatReturn(session, { periodStart: "2026-01-01", periodEnd: "2026-03-31" });
    expect(period).toEqual({ periodStart: "2026-01-01", periodEnd: "2026-03-31" });
    for (const [, periodStart, periodEnd] of OTHER_PERIODS)
      await expect(prepareVatReturn(session, { periodStart, periodEnd })).rejects.toThrow();
  });
});

describe("a period a few days from a quarter", () => {
  const MARCH_QUARTER = { periodStart: "2026-01-01", periodEnd: "2026-03-31" };
  const NEAR_PERIODS = [
    ["ends on 2 April", "2026-01-01", "2026-04-02"],
    ["starts on 30 March", "2025-03-30", "2025-06-30"],
  ];

  test.each(NEAR_PERIODS)(
    "that %s fills nothing from a book, also when no line is dated near it",
    async (_kind, periodStart, periodEnd) => {
      const whole = sources["brickwork-pro-ltd-vat"];
      const midMonth = { ...whole, lines: whole.lines.filter((line) => /-1\d$/.test(line.postingDate)) };
      for (const source of [whole, midMonth]) {
        const fields = { periodStart, periodEnd };
        await expect(fillVat({ bundle, source, fileName: "book.zip" }, formHolding(fields))).rejects.toThrow(/Nothing filled/);
        expect(fields).toEqual({ periodStart, periodEnd });
      }
    },
  );

  test("that starts on 3 January says nothing of entries when none is dated before it", async () => {
    const whole = sources["brickwork-pro-ltd-vat"];
    const source = { ...whole, lines: whole.lines.filter((line) => /-1\d$/.test(line.postingDate)) };
    const page = formHolding({ periodStart: "2026-01-03", periodEnd: "2026-03-31" });
    const { message } = await fillVat({ bundle, source, fileName: "book.zip" }, page);
    expect(message).not.toContain("in no box");
  });

  const handedOff = (carried) => {
    const figures = Object.fromEntries(BOXES.map((id) => [id, 1]));
    return applyVatHandoff(
      {
        route: "mcp-link",
        sourceFileName: "book",
        packageVersion: "4.0.0",
        period: MARCH_QUARTER,
        figures,
        notCovered: [],
        leftOut: [],
        leftOutCount: 0,
        sideUnclear: [],
        sideUnclearCount: 0,
        scheme: "standard",
        carried,
      },
      formHolding({}),
    );
  };
  const faultsFor = (fillSource, period) => {
    const errors = [];
    validatedVatFillSource(fillSource, errors, period);
    return errors;
  };
  const near = { periodStart: "2026-01-03", periodEnd: "2026-03-31" };

  test("takes a link's figures that came without their lines", async () => {
    const { fillSource } = await handedOff({});
    expect(fillSource).toMatchObject({ ...MARCH_QUARTER, figuresOnly: true });
    expect(faultsFor(fillSource, near)).toEqual([]);
  });

  test("refuses a link's figures that came with their book", async () => {
    const book = { format: "diya-gl", version: 1, product: "ltd", book: { entityInformation: {} }, lines: [] };
    const bookDeflated = deflateRawSync(Buffer.from(JSON.stringify(book), "utf8")).toString("base64url");
    const { fillSource } = await handedOff({ product: "ltd", bookDeflated });
    expect(fillSource).not.toHaveProperty("figuresOnly");
    expect(faultsFor(fillSource, MARCH_QUARTER)).toEqual([]);
    expect(faultsFor(fillSource, near)).toEqual([expect.stringContaining("1 January 2026 to 31 March 2026")]);
  });
});
