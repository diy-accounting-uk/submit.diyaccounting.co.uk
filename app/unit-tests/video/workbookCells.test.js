// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/workbookCells.test.js

import { describe, test, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeZip } from "../../../scripts/lib/video/packageZip.js";
import { fillFromCells, fillScriptFromCells } from "../../../scripts/lib/video/workbookCells.js";
import { validateScript } from "../../../scripts/lib/video/scriptSchema.js";

// 46137 is 25 April 2026 in a workbook's day count.
const CELLS = {
  A9: `<c r="A9"><v>46137</v></c>`,
  B9: `<c r="B9" t="str"><v>Lantern Tea Room</v></c>`,
  F9: `<c r="F9" t="str"><v>a</v></c>`,
  G9: `<c r="G9"><v>1720</v></c>`,
  J9: `<c r="J9"><v>0.19</v></c>`,
  K9: `<c r="K9"><v>0.265</v></c>`,
  H9: `<c r="H9"><f>SUM(H1:H2)</f><v>-3428.6499999999996</v></c>`,
  I9: `<c r="I9" t="str"><f>IF(A1," ")</f><v> </v></c>`,
};

function workbook() {
  return writeZip([
    { name: "xl/workbook.xml", bytes: Buffer.from(`<workbook><sheets><sheet name="Apr" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    {
      name: "xl/_rels/workbook.xml.rels",
      bytes: Buffer.from(`<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`),
    },
    {
      name: "xl/worksheets/sheet1.xml",
      bytes: Buffer.from(`<worksheet><sheetData><row r="9">${Object.values(CELLS).join("")}</row></sheetData></worksheet>`),
    },
  ]);
}

describe("text filled from a workbook's cells", () => {
  let dir;
  let workbooks;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "workbook-cells-test-"));
    workbooks = { L1: path.join(dir, "One.xlsx"), L2: path.join(dir, "Package.zip") };
    fs.writeFileSync(workbooks.L1, workbook());
    fs.writeFileSync(workbooks.L2, writeZip([{ name: "Package/Sales.xlsx", bytes: workbook() }]));
  });

  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  test.each([
    ["pounds", "G9", "£1,720"],
    ["pounds", "H9", "£3,428.65"],
    ["percent", "J9", "19%"],
    ["percent", "K9", "26.5%"],
    ["number", "G9", "1720"],
    ["number", "H9", "-3428.65"],
    ["date", "A9", "25/04/2026"],
    ["day", "A9", "25 April"],
    ["text", "B9", "Lantern Tea Room"],
    ["capital", "F9", "A"],
  ])("%s of %s reads %s", (format, cell, expected) => {
    expect(fillFromCells(`{{${format}:L1!Apr!${cell}}}`, workbooks)).toBe(expected);
    expect(fillFromCells(`{{${format}:L2/Sales.xlsx!Apr!${cell}}}`, workbooks)).toBe(expected);
  });

  test("several cells in one sentence are all filled", () => {
    expect(fillFromCells("On {{day:L1!Apr!A9}}, {{text:L1!Apr!B9}} owes {{pounds:L1!Apr!G9}}.", workbooks)).toBe(
      "On 25 April, Lantern Tea Room owes £1,720.",
    );
  });

  test("a column's debits and credits are totalled apart", () => {
    expect(fillFromCells("{{debits:L1!Apr!G8:G9}} and {{credits:L2/Sales.xlsx!Apr!H1:H9}}", workbooks)).toBe("£1,720 and £3,428.65");
    expect(() => fillFromCells("{{credits:L1!Apr!G8:G9}}", workbooks)).toThrow(/holds no credits/);
    expect(() => fillFromCells("{{debits:L1!Apr!G9:H9}}", workbooks)).toThrow(/not one column/);
  });

  test.each([
    ["{{pounds:L1!Apr!Z9}}", /empty cell/],
    ["{{text:L1!Apr!I9}}", /empty cell/],
    ["{{pounds:L1!Apr!B9}}", /does not hold a number/],
    ["{{percent:L1!Apr!G9}}", /not a share of one/],
    ["{{percent:L1!Apr!B9}}", /does not hold a number/],
    ["{{text:L1!Apr!G9}}", /does not hold text/],
    ["{{pounds:L9!Apr!G9}}", /names no workbook/],
    ["{{pounds:L2/Bank.xlsx!Apr!G9}}", /holds Sales.xlsx/],
    ["{{pounds:L1!May!G9}}", /no sheet "May"/],
    ["{{pounds:L1}}", /not a cell/],
  ])("%s fails the run", (text, message) => {
    expect(() => fillFromCells(text, workbooks)).toThrow(message);
  });

  test("a script's steps are filled, and a script with no workbooks is unchanged", () => {
    const script = { workbooks, scenes: [{ id: "a", steps: [{ action: "sheetType", text: "{{number:L1!Apr!G9}}", then: "Tab" }] }] };
    expect(fillScriptFromCells(script).scenes[0].steps[0]).toEqual({ action: "sheetType", text: "1720", then: "Tab" });
    const plain = { scenes: [{ id: "a", steps: [{ action: "sheetType", text: "{{today}}" }] }] };
    expect(fillScriptFromCells(plain)).toBe(plain);
  });
});

describe("the scene script schema", () => {
  const script = JSON.parse(fs.readFileSync("videos/course-h-618-3583.json", "utf8"));

  test("refuses a workbooks map, a lesson and a cleared block of the wrong form", () => {
    expect(() => validateScript(script)).not.toThrow();
    expect(() => validateScript({ ...script, workbooks: {} })).toThrow(/workbooks/);
    expect(() => validateScript({ ...script, workbooks: { L1: "book.csv" } })).toThrow(/workbooks\.L1/);
    expect(() => validateScript({ ...script, scenes: [{ ...script.scenes[0], lesson: "Lesson 1" }] })).toThrow(/lesson/);
    const cleared = { id: "a", chapter: "A", steps: [{ action: "sheetClear", cells: "A4:F7" }] };
    expect(() => validateScript({ ...script, scenes: [cleared] })).toThrow(/block of cells/);
  });
});
