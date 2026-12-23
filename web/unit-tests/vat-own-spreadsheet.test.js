// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/vat-own-spreadsheet.test.js

import { describe, it, expect } from "vitest";

import { vatTabOf } from "@app/services/vatFlatRate.js";
import {
  boxesFromCsv,
  boxesFromWorkbook,
  checkCalculatedBoxes,
  OwnSpreadsheetRefusal,
  parseCellReference,
} from "../public/lib/vat-own-spreadsheet.js";

// Boxes 1 to 9 of a return whose box 3 and box 5 agree with boxes 1, 2 and 4.
const NINE = [1200.5, 0, 1200.5, 300.25, 900.25, 6000, 1500, 0, 0];

function workbookWith(cells) {
  return { sheetNames: ["Notes", "VAT Q1"], cell: (sheet, ref) => cells[`${sheet}!${ref}`] ?? null, vatTab: () => null };
}

const columnOfNine = (sheet, column, firstRow) =>
  Object.fromEntries(NINE.map((value, index) => [`${sheet}!${column}${firstRow + index}`, value]));

function refusalOf(work) {
  try {
    work();
  } catch (error) {
    expect(error).toBeInstanceOf(OwnSpreadsheetRefusal);
    return error.message;
  }
  throw new Error("no refusal");
}

describe("vat-own-spreadsheet", () => {
  it("reads a cell reference with or without dollar signs, and nothing else", () => {
    expect(parseCellReference("c10")).toEqual({ column: "C", row: 10 });
    expect(parseCellReference("$AB$7")).toEqual({ column: "AB", row: 7 });
    expect(parseCellReference("10C")).toBeNull();
    expect(parseCellReference("")).toBeNull();
  });

  it("reads box 1 from the chosen cell and boxes 2 to 9 from the eight cells below it", () => {
    const boxes = boxesFromWorkbook(workbookWith(columnOfNine("VAT Q1", "D", 4)), "VAT Q1", "D4");
    expect(boxes.map((entry) => entry.cell)).toEqual([
      "VAT Q1!D4",
      "VAT Q1!D5",
      "VAT Q1!D6",
      "VAT Q1!D7",
      "VAT Q1!D8",
      "VAT Q1!D9",
      "VAT Q1!D10",
      "VAT Q1!D11",
      "VAT Q1!D12",
    ]);
    expect(boxes.map((entry) => entry.value)).toEqual(NINE);
  });

  // A DIY Accounting VAT tab: each box in a row of its own, boxes 6 and 7 with pence, and its period end in G5.
  const JUNE = 45838;
  const VAT_TAB = { G5: JUNE, G9: 4207.5, G11: 0, G13: 4207.5, G15: 0, G17: 4207.5, G21: 33660.4, G23: 12.5 };
  function vatWorkbook(cells) {
    const sheetNames = ["VATQtr1", "Vatinterface"];
    const cell = (sheet, ref) => (sheet === "VATQtr1" ? (cells[ref] ?? null) : null);
    return { sheetNames, cell, vatTab: (sheet) => vatTabOf(sheetNames, sheet, (ref) => cell(sheet, ref)) };
  }

  it.each(["box8", 8])("reads the nine boxes of a Company VAT tab whose box 8 is labelled %s, in whole pounds from box 6", (label) => {
    const boxes = boxesFromWorkbook(vatWorkbook({ ...VAT_TAB, F34: label, G34: 120, F36: 9, G36: 80 }), "VATQtr1", "G9", "2025-06-30");
    expect(boxes.map((entry) => entry.value)).toEqual([4207.5, 0, 4207.5, 0, 4207.5, 33660, 13, 120, 80]);
    expect(boxes.map((entry) => entry.cell)).toEqual(
      ["G9", "G11", "G13", "G15", "G17", "G21", "G23", "G34", "G36"].map((ref) => `VATQtr1!${ref}`),
    );
    expect(checkCalculatedBoxes(boxes)).toBe(boxes);
  });

  it("gives nil for boxes 8 and 9 on a Self Employed VAT tab, which has neither", () => {
    const boxes = boxesFromWorkbook(vatWorkbook(VAT_TAB), "VATQtr1", "$G$9", "2025-06-30");
    expect(boxes.slice(7)).toEqual([
      { box: 8, cell: "VATQtr1", value: 0 },
      { box: 9, cell: "VATQtr1", value: 0 },
    ]);
  });

  it("refuses an empty box of a VAT tab, naming its cell", () => {
    expect(refusalOf(() => boxesFromWorkbook(vatWorkbook({ ...VAT_TAB, G21: undefined }), "VATQtr1", "G9", "2025-06-30"))).toBe(
      "Cell VATQtr1!G21 is empty, not a number. Nothing filled.",
    );
  });

  it("refuses the tab of another quarter, naming both dates, and a tab with no date to read", () => {
    globalThis.longDate = { dayText: (isoDate) => isoDate };
    expect(refusalOf(() => boxesFromWorkbook(vatWorkbook(VAT_TAB), "VATQtr1", "G9", "2025-09-30"))).toBe(
      "The sheet VATQtr1 is for the quarter that ends on 2025-06-30, and the return ends on 2025-09-30. Choose the sheet of the return's quarter. Nothing filled.",
    );
    for (const end of [undefined, "30 June 2025"]) {
      expect(refusalOf(() => boxesFromWorkbook(vatWorkbook({ ...VAT_TAB, G5: end }), "VATQtr1", "G9", "2025-06-30"))).toContain(
        "has no date in G5",
      );
    }
  });

  it("refuses a cell that is not a number, naming the cell", () => {
    const cells = { ...columnOfNine("VAT Q1", "D", 4), "VAT Q1!D7": "see note" };
    expect(refusalOf(() => boxesFromWorkbook(workbookWith(cells), "VAT Q1", "D4"))).toBe(
      "Cell VAT Q1!D7 holds “see note”, not a number. Nothing filled.",
    );
    const empty = { ...columnOfNine("VAT Q1", "D", 4), "VAT Q1!D12": null };
    expect(refusalOf(() => boxesFromWorkbook(workbookWith(empty), "VAT Q1", "D4"))).toBe(
      "Cell VAT Q1!D12 is empty, not a number. Nothing filled.",
    );
  });

  it("refuses a sheet the workbook does not have and a box 1 cell that is not a cell", () => {
    const workbook = workbookWith(columnOfNine("VAT Q1", "D", 4));
    expect(refusalOf(() => boxesFromWorkbook(workbook, "VAT Q2", "D4"))).toBe("The workbook has no sheet VAT Q2. Nothing filled.");
    expect(refusalOf(() => boxesFromWorkbook(workbook, "VAT Q1", "box one"))).toContain("“box one” is not a cell.");
  });

  it("reads a CSV of one box a line, the figure in each line's last field, with commas and a pound sign", () => {
    const csv = [
      'Box 1,"£1,200.50"',
      "Box 2,0",
      "Box 3,1200.50",
      "Box 4,300.25",
      "Box 5,900.25",
      "Box 6,6000",
      "Box 7,1500",
      "Box 8,0",
      "Box 9,0",
    ].join("\r\n");
    const boxes = boxesFromCsv(csv);
    expect(boxes.map((entry) => entry.value)).toEqual(NINE);
    expect(boxes.map((entry) => entry.cell)).toEqual(["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9"]);
  });

  it("reads a CSV of a header row and a row of the nine values", () => {
    const csv = `Box 1,Box 2,Box 3,Box 4,Box 5,Box 6,Box 7,Box 8,Box 9\n${NINE.join(",")}\n`;
    const boxes = boxesFromCsv(csv);
    expect(boxes.map((entry) => entry.value)).toEqual(NINE);
    expect(boxes.map((entry) => entry.cell)).toEqual(["A2", "B2", "C2", "D2", "E2", "F2", "G2", "H2", "I2"]);
  });

  it("refuses a CSV with another number of rows, and a CSV value that is not a number, naming its cell", () => {
    expect(refusalOf(() => boxesFromCsv("1\n2\n3\n"))).toContain("The CSV has 3 rows with figures.");
    const csv = `Box 1,Box 2,Box 3,Box 4,Box 5,Box 6,Box 7,Box 8,Box 9\n1,0,1,0,1,10,x,0,0\n`;
    expect(refusalOf(() => boxesFromCsv(csv))).toBe("Cell G2 holds “x”, not a number. Nothing filled.");
  });

  it("reads a whole or two-place figure, signed, and refuses three places, a second point or a bare point", () => {
    const row = (seventh) => `Box 1,Box 2,Box 3,Box 4,Box 5,Box 6,Box 7,Box 8,Box 9\n1,0,1,0,1,10,${seventh},0,0\n`;
    expect(boxesFromCsv(row("-20"))[6].value).toBe(-20);
    expect(boxesFromCsv(row("12.5"))[6].value).toBe(12.5);
    expect(boxesFromCsv(row("12.05"))[6].value).toBe(12.05);
    for (const figure of ["1.234", "1.2.3", "12.", ".5", "--1"]) {
      expect(refusalOf(() => boxesFromCsv(row(figure)))).toBe(`Cell G2 holds “${figure}”, not a number. Nothing filled.`);
    }
  });

  it("refuses a box 3 or box 5 that does not agree with the boxes the form adds, naming the cell", () => {
    const boxes = (values) => values.map((value, index) => ({ box: index + 1, cell: `C${10 + index}`, value }));
    expect(checkCalculatedBoxes(boxes(NINE))).toHaveLength(9);
    expect(checkCalculatedBoxes(boxes([100, 0, 100, 300, -200, 1, 1, 0, 0]))).toHaveLength(9);
    expect(refusalOf(() => checkCalculatedBoxes(boxes([100, 10, 100, 0, 100, 1, 1, 0, 0])))).toBe(
      "Box 3 in C12 is 100.00, but boxes 1 and 2 add to 110.00. Nothing filled.",
    );
    expect(refusalOf(() => checkCalculatedBoxes(boxes([100, 0, 100, 40, 50, 1, 1, 0, 0])))).toBe(
      "Box 5 in C14 is 50.00, but the difference between boxes 3 and 4 is 60.00. Nothing filled.",
    );
  });
});
