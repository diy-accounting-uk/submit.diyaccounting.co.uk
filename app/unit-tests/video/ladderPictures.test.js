// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/ladderPictures.test.js
//
// The ladder walkthrough's picture scripts against the workbooks they open: every cell a picture
// quotes holds a value, and every entry of the two focus months has a picture. The entries come
// from the ladder's own books as well as from the sheets, so a layout that reads the wrong column
// or stops short of a row fails here.

import { describe, test, expect } from "vitest";
import { LADDER_BOOKS } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-sample-ladder.js";
import { edgeCell, gapsBefore } from "../../../scripts/ladder-pictures.mjs";
import {
  columnLetters,
  columnNumber,
  compactRanges,
  expandRanges,
  loadStep,
  planShots,
  readPackage,
  splitCell,
} from "../../../scripts/lib/video/ladderShots.js";
import { typedText } from "../../../scripts/lib/video/workbookSheets.js";

const STEPS = ["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8"];
const FOCUS = { first: "2026-04", yearEnd: "2027-03" };

// The engine writes each posted row's account number in this column, far to the right of the sheet.
const ACCOUNT_COLUMN = "BZ";

const steps = Object.fromEntries(
  STEPS.map((name) => {
    const step = loadStep(name);
    const workbooks = readPackage(step.script.package);
    return [name, { ...step, workbooks, pictures: planShots(step, workbooks) }];
  }),
);

const cellsOf = ({ workbooks }, { workbook, sheet }) => workbooks.get(workbook).get(sheet).cells;
const typedIn = (pictures) => pictures.flatMap((picture) => picture.entries.map((entry) => entry.typed));

// The Taxi Driver workbook prints whole weeks on each sales sheet, so a month's last days can be
// on the next month's sheet. The dates of the days are the sheet's own.
function daysOnTaxiSales({ script, workbooks }, month) {
  if (script.layout !== "TaxiDriver") return null;
  const { cells } = workbooks.get("TaxiDriver.xlsx").get(`Sales${month}`);
  const dates = [...cells].filter(([cell, { date }]) => splitCell(cell).column === "A" && date).map(([, held]) => typedText(held));
  return new Set(dates.map((date) => date.split("/").reverse().join("-")));
}

describe.each(STEPS)("the %s pictures", (name) => {
  const step = steps[name];

  test("cover both focus months and the results, each under a file name of its own", () => {
    expect(new Set(step.pictures.map((picture) => picture.period))).toEqual(new Set(["first", "yearEnd", "results"]));
    expect(new Set(step.pictures.map((picture) => picture.file)).size).toBe(step.pictures.length);
  });

  test("quote cells that hold a value, inside the picture, each with a heading", () => {
    for (const picture of step.pictures) {
      const cells = cellsOf(step, picture);
      for (const entry of picture.entries) {
        const { column, row } = splitCell(entry.cell);
        const where = `${picture.file} ${entry.cell}`;
        expect(cells.get(entry.cell)?.value, where).not.toBeUndefined();
        expect(cells.get(entry.cell).formula, where).toBe(false);
        expect(picture.columns, where).toContain(columnNumber(column));
        expect(picture.rows, where).toContain(row);
        expect(entry.typed, where).not.toBe("");
        expect(entry.heading, where).toMatch(/[A-Za-z]/);
      }
      for (const figure of picture.totals) expect(figure.heading, `${picture.file} ${figure.cell}`).toMatch(/[A-Za-z]/);
    }
  });

  test.each(Object.entries(FOCUS))("show every line of the ladder's book in the %s month", (period, month) => {
    const typed = typedIn(step.pictures.filter((picture) => picture.period === period));
    const days = daysOnTaxiSales(step, step.script[period].month);
    const lines = LADDER_BOOKS[`cheese-shop-${name.toLowerCase()}`].lines
      .filter((line) => ["sales", "purchases"].includes(line.sourceJournalID))
      .filter((line) => (days && line.sourceJournalID === "sales" ? days.has(line.postingDate) : line.postingDate.startsWith(month)));
    expect(lines.length).toBeGreaterThan(0);
    // The Taxi Driver sales sheet has no column for a reference, so those lines are matched by customer.
    const missing = lines.filter((line) => !typed.includes(line.documentReference) && !typed.includes(line.detailComment));
    expect(missing.map((line) => line.documentReference)).toEqual([]);
    for (const journal of ["sales", "purchases"]) {
      const taken = step.pictures.filter((picture) => picture.period === period && picture.name === journal);
      expect(taken.length, journal).toBe(lines.filter((line) => line.sourceJournalID === journal).length);
    }
  });

  test.each(Object.keys(FOCUS))("show every bank and cash row of the %s month", (period) => {
    const { month } = step.script[period];
    const focus = new Set(
      step.pictures.filter((picture) => picture.period === period).map(({ workbook, sheet, focus }) => `${workbook} ${sheet} ${focus}`),
    );
    const missing = [...step.workbooks]
      .filter(([workbook]) => /^(Bank|Cash|.*account)\.xlsx$/.test(workbook))
      .flatMap(([workbook, sheets]) => {
        const { cells } = sheets.get(month);
        return [...cells]
          .filter(([cell, { value, formula }]) => splitCell(cell).row > 5 && typeof value === "number" && value !== 0 && !formula)
          .filter(
            ([cell]) =>
              typeof cells.get(`${columnLetters(columnNumber(splitCell(cell).column) - 1)}${splitCell(cell).row}`)?.value === "string",
          )
          .map(([cell]) => `${workbook} ${month} ${cell}`);
      });
    expect(missing.filter((cell) => !focus.has(cell))).toEqual([]);
  });
});

// The Taxi Driver workbook has no account column.
describe.each(STEPS.filter((name) => name !== "L8"))("the %s pictures", (name) => {
  const step = steps[name];

  test.each(Object.keys(FOCUS))("show every posted row of the %s month's sheets", (period) => {
    const { month } = step.script[period];
    const shown = new Set(
      step.pictures
        .filter((picture) => picture.period === period)
        .flatMap((picture) => picture.entries.map(({ cell }) => `${picture.workbook} ${picture.sheet} ${splitCell(cell).row}`)),
    );
    const posted = [...step.workbooks].flatMap(([workbook, sheets]) =>
      [...sheets]
        .filter(([sheet]) => sheet.endsWith(month))
        .flatMap(([sheet, { cells }]) =>
          [...cells.keys()]
            .filter((cell) => splitCell(cell).column === ACCOUNT_COLUMN)
            .map((cell) => `${workbook} ${sheet} ${splitCell(cell).row}`),
        ),
    );
    expect(posted.length).toBeGreaterThan(0);
    expect(posted.filter((row) => !shown.has(row))).toEqual([]);
  });
});

describe("a picture of an entry", () => {
  const sale = steps.L1.pictures.find((picture) => picture.file === "first-sales-03.webp");
  const cells = cellsOf(steps.L1, sale);

  test("points at the amount and quotes what the workbook holds", () => {
    expect(sale.sheet).toBe("SalesApr");
    expect(sale.focus).toBe("F6");
    expect(sale.entries.at(-1)).toEqual({ cell: "F6", heading: "Gross Sales Value", typed: typedText(cells.get("F6")) });
    expect(sale.totals).toEqual([{ sheet: "SalesApr", cell: "F1", heading: "Gross Sales Value", value: cells.get("F1").value }]);
  });

  test("gives a purchase its total and its expense column's total", () => {
    const rent = steps.L1.pictures.find((picture) => picture.file === "first-purchases-01.webp");
    expect(rent.totals.map((figure) => figure.heading)).toEqual(["Total Purchase Value incl Vat", "Premises Costs"]);
  });

  test("fails on a named cell that holds no typed value", () => {
    const { script, layout, workbooks } = steps.L1;
    const moved = { ...layout, closingStock: { ...layout.closingStock, cells: ["D29"] } };
    expect(() => planShots({ script, layout: moved }, workbooks)).toThrow(/PurchasesStock!D29 holds no typed value/);
  });
});

describe("a picture's edges", () => {
  test("ranges and columns count as a spreadsheet does", () => {
    expect(["A", "Z", "AA", "BZ"].map(columnNumber)).toEqual([1, 26, 27, 78]);
    expect([1, 26, 27, 78].map(columnLetters)).toEqual(["A", "Z", "AA", "BZ"]);
    expect(expandRanges(["1:3", "7"])).toEqual([1, 2, 3, 7]);
    expect(compactRanges([1, 2, 3, 7])).toBe("1:3,7");
    expect(compactRanges([1, 2, 15], columnLetters)).toBe("A:B,O");
  });

  test("the gaps are the rows to hide before the last one shown", () => {
    expect(gapsBefore([1, 2, 6, 9])).toEqual([
      [3, 5],
      [7, 8],
    ]);
  });

  test("an edge is measured on a cell that ends there, not on one merged across it", () => {
    const row = [1, 2, 3].map((column) => ({ column, row: 1 }));
    expect(edgeCell(["A1:A4", "B1:B3"], row, "bottom")).toBe("C1");
    expect(edgeCell(["A1:C1"], [{ column: 3, row: 1 }], "right")).toBe("A1");
    expect(() => edgeCell(["A1:D1"], [{ column: 3, row: 1 }], "right")).toThrow(/no cell ends at the right/);
  });
});

describe("typedText", () => {
  test("writes a date, an amount and a text the way a person types them", () => {
    expect(typedText({ value: 46116, date: true })).toBe("04/04/2026");
    expect(typedText({ value: 7.6000000000000005 })).toBe("7.6");
    expect(typedText({ value: "Sales    \n Date" })).toBe("Sales Date");
  });
});
