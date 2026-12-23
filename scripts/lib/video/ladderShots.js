// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/ladderShots.js
//
// Turns a ladder step's script (videos/ladder/l1.json) and its product's layout
// (videos/ladder/layouts/<product>.json) into the pictures to take: one for each entry of the
// step's two focus months and one for each result sheet. The layout is the one place that names a
// cell. The entries, the values typed and the totals come from the workbook, so a workbook
// written again with other figures needs no change here.
//
// A layout names three kinds of picture:
//   rows     a sheet with one entry on each row: a picture for each row that holds a typed amount
//   cells    entries that have cells of their own: one picture for all of them
//   figures  a result sheet: one picture, and the figures to quote from it

import fs from "fs";
import path from "path";
import { readZipEntries, workbookEntries } from "./packageZip.js";
import { readWorkbookSheets, typedText } from "./workbookSheets.js";

export const LADDER_DIR = "videos/ladder";
export const PERIODS = ["first", "yearEnd", "results"];

export function columnNumber(letters) {
  return [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
}

export function columnLetters(number) {
  let letters = "";
  for (let left = number; left > 0; left = Math.floor((left - 1) / 26)) letters = String.fromCharCode(65 + ((left - 1) % 26)) + letters;
  return letters;
}

/** ["B:D", "F"] as [2, 3, 4, 6]; rows and columns both take this form. */
export function expandRanges(ranges, toNumber = Number) {
  return ranges.flatMap((range) => {
    const [from, to = from] = range.split(":").map(toNumber);
    return Array.from({ length: to - from + 1 }, (_, index) => from + index);
  });
}

/** [1, 2, 3, 15] as "1:3,15", the form a person reads; toName names a number, such as a column's letters. */
export function compactRanges(numbers, toName = String) {
  const runs = [];
  for (const number of numbers) {
    const run = runs.at(-1);
    if (run && run[1] === number - 1) run[1] = number;
    else runs.push([number, number]);
  }
  return runs.map(([from, to]) => (from === to ? toName(from) : `${toName(from)}:${toName(to)}`)).join(",");
}

export function splitCell(cell) {
  const [, column, row] = /^([A-Z]{1,3})(\d+)$/.exec(cell);
  return { column, row: Number(row) };
}

export function loadStep(step, dir = LADDER_DIR) {
  const script = JSON.parse(fs.readFileSync(path.join(dir, `${step.toLowerCase()}.json`), "utf8"));
  const layout = JSON.parse(fs.readFileSync(path.join(dir, "layouts", `${script.layout}.json`), "utf8"));
  return { script, layout };
}

/** Every workbook of the step's package by its file name, each as its sheets. */
export function readPackage(file) {
  const bytes = fs.readFileSync(file);
  const workbooks = file.toLowerCase().endsWith(".zip") ? workbookEntries(readZipEntries(bytes)) : [{ name: path.basename(file), bytes }];
  return new Map(workbooks.map((workbook) => [workbook.name, readWorkbookSheets(workbook.bytes)]));
}

const isTyped = (cell) => Boolean(cell) && !cell.formula;
const isAmount = (cell) => isTyped(cell) && typeof cell.value === "number" && cell.value !== 0;
const isText = (cell) => typeof cell?.value === "string" && /[A-Za-z]/.test(cell.value);

// A column's heading can run over several rows. The row of totals carries words of its own
// ("Total for Month"), which name the column only when no other row does, and a lone code letter
// is not a heading. Where a sheet puts other words above the heading, the layout names its cell.
function columnHeading(cells, column, headingRows, totalRow, labels = {}) {
  if (labels[column]) return typedText(cells.get(labels[column]));
  const linesOf = (rows) =>
    rows
      .map((row) => cells.get(`${column}${row}`))
      .filter((cell) => isText(cell) && cell.value.trim().length > 2)
      .map(typedText);
  const below = linesOf(headingRows.filter((row) => row !== totalRow));
  return (below.length > 0 ? below : linesOf(headingRows)).join(" ");
}

// The words beside a cell name it: the nearest text to its left, or failing that its column's
// heading. On a form the words sit elsewhere, so the layout names the cell that holds them.
function cellHeading(cells, cell, headingRows, labels = {}) {
  if (labels[cell]) return typedText(cells.get(labels[cell]));
  const { column, row } = splitCell(cell);
  for (let number = columnNumber(column) - 1; number > 0; number--) {
    const beside = cells.get(`${columnLetters(number)}${row}`);
    if (isText(beside)) return typedText(beside);
  }
  return columnHeading(cells, column, headingRows);
}

function monthOfSerial(serial) {
  return new Date(Date.UTC(1899, 11, 30) + serial * 86400000).toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
}

function forMonth(setting, month) {
  return setting && !Array.isArray(setting) && Object.hasOwn(setting, month) ? setting[month] : setting;
}

export function planShots({ script, layout }, workbooks) {
  const cellsOf = (workbook, sheet) => {
    const cells = workbooks.get(workbook)?.get(sheet)?.cells;
    if (!cells) throw new Error(`${script.step}: the package has no sheet "${sheet}" in ${workbook}`);
    return cells;
  };

  const total = (picture, reference) => {
    const bang = reference.lastIndexOf("!");
    const sheet = bang < 0 ? picture.sheet : reference.slice(0, bang);
    const cell = reference.slice(bang + 1);
    const cells = cellsOf(picture.workbook, sheet);
    if (typeof cells.get(cell)?.value !== "number") throw new Error(`${script.step}: ${sheet}!${cell} holds no figure`);
    return {
      sheet,
      cell,
      heading: picture.totalRow
        ? columnHeading(cells, splitCell(cell).column, picture.headingRows, picture.totalRow, picture.labels)
        : cellHeading(cells, cell, picture.headingRows, sheet === picture.sheet ? picture.labels : {}),
      value: Math.round(cells.get(cell).value * 100) / 100,
    };
  };

  const entry = (picture, cells, cell, dates = []) => {
    const held = cells.get(cell);
    const { column } = splitCell(cell);
    return {
      cell,
      heading:
        picture.byRow && !picture.labels?.[cell]
          ? columnHeading(cells, column, picture.headingRows, picture.totalRow, picture.labels)
          : cellHeading(cells, cell, picture.headingRows, picture.labels),
      typed: typedText({ value: held.value, date: held.date || dates.includes(column) }),
    };
  };

  // One picture for each row with a typed amount: the headings, the entries just above, and the row itself.
  const rowPictures = (picture, plan, cells, month) => {
    const { from, to = Infinity, headings } = forMonth(plan.rows, month);
    const headingRows = expandRanges(headings);
    const known = { ...picture, headingRows, byRow: true, totalRow: plan.totalRow, labels: plan.labels };
    const entryRows = [...new Set([...cells.keys()].map((cell) => splitCell(cell).row))]
      .filter((row) => row >= from && row <= to)
      .filter((row) => plan.amount.some((column) => isAmount(cells.get(`${column}${row}`))))
      .filter((row) => !plan.datedInMonth || monthOfSerial(cells.get(`${plan.datedInMonth}${row}`)?.value) === month)
      .sort((first, second) => first - second);
    return entryRows.map((row, index) => {
      const amount = plan.amount.find((column) => isAmount(cells.get(`${column}${row}`)));
      const above = plan.sectionRow ? [row - 1] : entryRows.slice(Math.max(0, index - plan.context), index);
      const first = above[0] ?? row;
      const rows = [...headingRows, ...expandRanges([`${first}:${row}`])];
      const typed = plan.typed.map((column) => `${column}${row}`).filter((cell) => isTyped(cells.get(cell)));
      if (index === 0) typed.unshift(...(plan.once?.[month] ?? []));
      const totals = plan.totalRow ? [`${amount}${plan.totalRow}`] : [];
      if (plan.code) {
        const letter = typedText(cells.get(`${plan.code.column}${row}`)).toUpperCase();
        const analysis = [...cells.keys()].find((cell) => {
          const at = splitCell(cell);
          return (
            at.row === plan.code.row &&
            columnNumber(at.column) > columnNumber(plan.code.column) &&
            typedText(cells.get(cell)).toUpperCase() === letter
          );
        });
        if (!analysis) throw new Error(`${script.step}: no column of ${picture.sheet} takes the code ${letter} of row ${row}`);
        if (typeof cells.get(`${splitCell(analysis).column}${plan.totalRow}`)?.value === "number")
          totals.push(`${splitCell(analysis).column}${plan.totalRow}`);
      }
      return {
        ...picture,
        file: `${picture.period}-${picture.name}-${String(index + 1).padStart(2, "0")}.webp`,
        rows,
        focus: `${amount}${row}`,
        entries: typed.map((cell) => entry(known, cells, cell, plan.dates)),
        totals: [...new Set(totals)].map((cell) => total(known, cell)),
      };
    });
  };

  // One picture for a few named cells, or for a result sheet.
  const wholePicture = (picture, plan, cells) => {
    const headingRows = expandRanges(plan.show.headings ?? []);
    const known = { ...picture, headingRows, labels: plan.labels };
    const withFigures = plan.show.rowsWith
      ? expandRanges([plan.show.rowsWith.rows]).filter((row) => typeof cells.get(`${plan.show.rowsWith.column}${row}`)?.value === "number")
      : [];
    const typed = plan.cells ?? [];
    const blank = typed.find((cell) => !isTyped(cells.get(cell)));
    if (blank) throw new Error(`${script.step}: ${picture.sheet}!${blank} holds no typed value`);
    return {
      ...picture,
      file: `${picture.period}-${picture.name}.webp`,
      rows: [...new Set([...headingRows, ...expandRanges(plan.show.rows ?? []), ...withFigures])].sort((first, second) => first - second),
      focus: typed.at(-1) ?? null,
      entries: typed.map((cell) => entry(known, cells, cell)),
      totals: (plan.totals ?? plan.figures ?? []).map((cell) => total(known, cell)),
    };
  };

  return PERIODS.flatMap((period) =>
    (script[period].take ?? []).flatMap((name) => {
      const plan = layout[name];
      if (!plan) throw new Error(`${script.step}: ${script.layout}.json has no "${name}"`);
      const month = script[period].month ?? null;
      const picture = {
        period,
        name,
        workbook: plan.workbook,
        sheet: plan.sheet.replace("{month}", month),
        columns: expandRanges(plan.columns, columnNumber),
        widen: plan.widen ?? {},
      };
      const cells = cellsOf(picture.workbook, picture.sheet);
      return plan.rows ? rowPictures(picture, plan, cells, month) : [wholePicture(picture, plan, cells)];
    }),
  );
}
