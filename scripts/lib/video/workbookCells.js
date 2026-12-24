// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/workbookCells.js
//
// Fills a scene script's words from the workbooks it shows. A script names its workbooks in a
// top-level "workbooks" map, { "L2": "videos/fixtures/ladder/L2/SelfEmployed.zip" }, and a step's
// text then reads a cell of one of them:
//   {{pounds:L2/Sales.xlsx!Apr!G9}}   £720, or £94.65 when the cell has pence; the sign is dropped
//   {{number:L2/Sales.xlsx!Apr!G9}}   720, as a person types it
//   {{percent:L7/Fixedassets.xlsx!Schedule!E5}}   19%, for a cell that holds 0.19
//   {{date:L2/Sales.xlsx!Apr!A9}}     25/04/2026, as a person types it
//   {{day:L2/Sales.xlsx!Apr!A9}}      25 April
//   {{text:L2/Sales.xlsx!Apr!B9}}     Lantern Tea Room
//   {{capital:L2/Sales.xlsx!Apr!F9}}  A
//   {{debits:L7/Financialaccounts.xlsx!TrialBalance!EF4:EF90}}   the total of the column's amounts above
//                                     nil, and {{credits:...}} of those below it, as pounds
// A map entry that is one .xlsx needs no file name: {{pounds:L1!SalesApr!F4}}. A cell that is empty,
// or holds the wrong kind of value, fails the run, so a script and its workbooks cannot part.

import fs from "node:fs";
import { readZipEntries, workbookEntries } from "./packageZip.js";
import { workbookCellValues } from "./externalLinkCache.js";

const CELL_PLACEHOLDER = /\{\{(pounds|percent|number|date|day|text|capital):([^{}]+)\}\}/g;
const TOTAL_PLACEHOLDER = /\{\{(debits|credits):([^{}]+)\}\}/g;
const COLUMN_BLOCK = /^(.+!)([A-Z]{1,3})([0-9]{1,7}):\2([0-9]{1,7})$/;
const REFERENCE = /^([^/!]+)(?:\/([^!]+))?!(.+)!([A-Z]{1,3}[0-9]{1,7})$/;
const DAY_MS = 86400000;
const SPREADSHEET_EPOCH_MS = Date.UTC(1899, 11, 30);

const cellsByFile = new Map();

function workbooksOf(file) {
  if (!cellsByFile.has(file)) {
    const bytes = fs.readFileSync(file);
    const workbooks = file.toLowerCase().endsWith(".zip") ? workbookEntries(readZipEntries(bytes)) : [{ name: null, bytes }];
    cellsByFile.set(file, new Map(workbooks.map((workbook) => [workbook.name, { bytes: workbook.bytes, sheets: null }])));
  }
  return cellsByFile.get(file);
}

// The workbook's sheet a reference names, with the reference's cell.
function locateCell(workbooks, reference) {
  const match = REFERENCE.exec(reference);
  if (!match) throw new Error(`"${reference}" is not a cell of a workbook, like L2/Sales.xlsx!Apr!G9`);
  const [, key, workbookName = null, sheetName, cell] = match;
  const file = workbooks?.[key];
  if (!file) throw new Error(`"${reference}" names no workbook of the script's "workbooks": ${Object.keys(workbooks ?? {}).join(", ")}`);
  const workbook = workbooksOf(file).get(workbookName);
  if (!workbook) throw new Error(`"${reference}": ${file} holds ${[...workbooksOf(file).keys()].join(", ")}`);
  workbook.sheets ??= workbookCellValues(workbook.bytes);
  const sheet = workbook.sheets.get(sheetName);
  if (!sheet) throw new Error(`"${reference}": the workbook has no sheet "${sheetName}"`);
  return { sheet, cell };
}

/** The value a cell holds, { number } or { string }, for a reference such as L2/Sales.xlsx!Apr!G9. */
export function readWorkbookCell(workbooks, reference) {
  const { sheet, cell } = locateCell(workbooks, reference);
  const value = sheet.get(cell);
  if (!value || ("string" in value && value.string.trim() === "")) throw new Error(`"${reference}" is an empty cell`);
  return value;
}

function numberIn(value, reference) {
  const number = Number(value.number);
  if (!("number" in value) || !Number.isFinite(number)) throw new Error(`"${reference}" does not hold a number`);
  // A formula's stored value can carry binary noise, such as -3428.6499999999996.
  return Math.round(number * 100) / 100;
}

function dateIn(value, reference) {
  return new Date(SPREADSHEET_EPOCH_MS + Math.floor(numberIn(value, reference)) * DAY_MS);
}

function textIn(value, reference) {
  if (!("string" in value)) throw new Error(`"${reference}" does not hold text`);
  return value.string.trim();
}

const twoDigits = (number) => String(number).padStart(2, "0");

const FORMATS = {
  pounds(value, reference) {
    const amount = Math.abs(numberIn(value, reference));
    const digits = Number.isInteger(amount) ? 0 : 2;
    return `£${amount.toLocaleString("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
  },
  percent(value, reference) {
    if (Math.abs(Number(value.number)) > 1)
      throw new Error(`"${reference}" holds ${value.number}, not a share of one: write {{number:...}}%`);
    if (!Number.isFinite(Number(value.number))) throw new Error(`"${reference}" does not hold a number`);
    return `${(Number(value.number) * 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}%`;
  },
  number: (value, reference) => String(numberIn(value, reference)),
  date(value, reference) {
    const date = dateIn(value, reference);
    return `${twoDigits(date.getUTCDate())}/${twoDigits(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`;
  },
  day: (value, reference) => dateIn(value, reference).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }),
  text: textIn,
  capital: (value, reference) => textIn(value, reference).toUpperCase(),
};

// A trial balance keeps each account's balance in one column, a debit above nil and a credit below it.
function columnTotal(kind, workbooks, reference) {
  const match = COLUMN_BLOCK.exec(reference);
  if (!match) throw new Error(`"${reference}" is not one column of cells, like L7/Financialaccounts.xlsx!TrialBalance!EF4:EF90`);
  const [, sheetReference, column, first, last] = match;
  const { sheet } = locateCell(workbooks, `${sheetReference}${column}${first}`);
  let total = 0;
  for (let row = Number(first); row <= Number(last); row++) {
    const amount = Number(sheet.get(`${column}${row}`)?.number ?? 0);
    if (kind === "debits" ? amount > 0 : amount < 0) total += amount;
  }
  if (total === 0) throw new Error(`"${reference}" holds no ${kind}`);
  return FORMATS.pounds({ number: total }, reference);
}

/** The text with every cell placeholder replaced by what its cell holds. */
export function fillFromCells(text, workbooks) {
  return text
    .replace(TOTAL_PLACEHOLDER, (_whole, kind, reference) => columnTotal(kind, workbooks, reference))
    .replace(CELL_PLACEHOLDER, (_whole, format, reference) => FORMATS[format](readWorkbookCell(workbooks, reference), reference));
}

/** The script with every string of its steps filled from its workbooks; a script with no "workbooks" is returned as it is. */
export function fillScriptFromCells(script) {
  if (!script.workbooks) return script;
  const fill = (value) => {
    if (typeof value === "string") return fillFromCells(value, script.workbooks);
    if (Array.isArray(value)) return value.map(fill);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, fill(each)]));
    return value;
  };
  return { ...script, scenes: script.scenes.map((scene) => ({ ...scene, steps: fill(scene.steps) })) };
}
