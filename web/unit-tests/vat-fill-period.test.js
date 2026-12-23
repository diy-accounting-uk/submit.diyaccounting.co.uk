// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/vat-fill-period.test.js
// A return is refused when its figures' period differs from the form's by a day, so a fill must record
// exactly the period the form asked for. A book's figures are for a quarter that ends on a month end:
// for any other period the engine refuses, and it never answers with other dates than it was asked for.

import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { stampBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/provenance.js";
import { validatedVatFillSource } from "@app/services/vatFillSource.js";
import { prepareVatReturn } from "../../mcp/lib/handoff-tools.js";

vi.mock("../public/lib/book-store.js", async (importOriginal) => ({ ...(await importOriginal()), saveBook: async () => {} }));
const { fillVat } = await import("../public/lib/vat-fill.js");

const BOOKS = ["brickwork-pro-ltd-vat", "brickwork-pro-se-vat", "precision-code-ltd-full"];
const OTHER_PERIODS = [
  ["a month", "2026-03-01", "2026-03-31"],
  ["a year", "2025-04-01", "2026-03-31"],
  ["a first period of an odd length", "2025-05-14", "2025-07-31"],
  ["a quarter that does not end on a month end", "2026-01-08", "2026-04-07"],
  ["a quarter that starts a day late", "2026-01-02", "2026-03-31"],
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

const bundle = { deriveVatReturn, stampBook, writeBookJson: () => "{}" };
const fill = (name, fields) => fillVat({ bundle, source: sources[name], fileName: `${name}.zip` }, formHolding(fields));

describe.each(BOOKS)("the period of a fill from %s", (name) => {
  test("is the form's for each quarter that ends on a month end, with the start given or left to the book", async () => {
    for (const [periodStart, periodEnd] of QUARTERS) {
      for (const fields of [{ periodStart, periodEnd }, { periodEnd }]) {
        const { fillSource } = await fill(name, fields);
        expect(fillSource).toMatchObject({ periodStart, periodEnd });
        expect(fields).toMatchObject({ periodStart, periodEnd });
        const errors = [];
        validatedVatFillSource(fillSource, errors, { periodStart: fields.periodStart, periodEnd: fields.periodEnd });
        expect(errors).toEqual([]);
      }
    }
  }, 60000);

  test.each(OTHER_PERIODS)("is refused for %s, and nothing fills", async (_kind, periodStart, periodEnd) => {
    const fields = { periodStart, periodEnd };
    await expect(fill(name, fields)).rejects.toThrow(/Nothing filled/);
    expect(fields).toEqual({ periodStart, periodEnd });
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
