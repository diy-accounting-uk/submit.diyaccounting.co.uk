#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-224 Take the ladder walkthrough's pictures from its workbooks
// - **Use when:** a guide page needs a still of each entry or result sheet of a ladder step's Excel workbooks, or the ladder workbooks are written again.
// - **Does:** ladder-pictures.mjs opens a step's workbooks in Collabora Online through collabora-sheet-host.js. planShots reads the entries of the first month and the year-end month from the workbook. The run writes one WebP for each entry and result sheet. manifest.json names each picture's workbook, sheet, cells, typed values and totals. The run fails at its end when a recalculation changes a figure that the workbook was saved with.
// - **Run:** `node scripts/ladder-pictures.mjs --step L1`; `node scripts/ladder-pictures.mjs --step L4 --period first`
// - **Entry:** `scripts/ladder-pictures.mjs`; `scripts/lib/video/ladderShots.js:planShots`
// - **Files:** scripts/ladder-pictures.mjs, scripts/lib/video/ladderShots.js, scripts/lib/video/workbookSheets.js, videos/ladder/README.md, app/unit-tests/video/ladderPictures.test.js
// - **Keywords:** ladder, walkthrough, screenshots, stills, workbook, excel, collabora, webp, manifest, cheese shop
// - **Related:** OPS-140
// @end-capability

// scripts/ladder-pictures.mjs
//
// Takes the pictures of a ladder step's walkthrough from the step's own workbooks, open in
// Collabora Online: one for each entry of the first month and of the year-end month, and one for
// each result sheet. Writes them as WebP with a manifest.json that names each picture's workbook,
// sheet and cells, the values typed and the totals they change, all read from the workbook.
//
// Each figure the manifest quotes is also read off the open workbook, which Collabora recalculates.
// The run takes every picture, then fails with the list of figures that the workbook was saved
// with and that a recalculation changes.
//
// Usage: node scripts/ladder-pictures.mjs --step L1 [--period first|yearEnd|results] [--out target/ladder/l1] [--port 8099]
// COLLABORA_URL names a Collabora server that is already running.

import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { chromium } from "playwright";
import {
  cellCursorRect,
  goToCell,
  libreOfficeReference,
  prepareWorkbook,
  readNumber,
  setZoom,
  waitForWorkbook,
} from "./lib/video/collabora.js";
import { resolveFfmpegBinary } from "./lib/video/encode.js";
import { imageSize } from "./lib/video/imageSize.js";
import {
  PERIODS,
  columnLetters,
  columnNumber,
  compactRanges,
  loadStep,
  planShots,
  readPackage,
  splitCell,
} from "./lib/video/ladderShots.js";
import { startLocalApp } from "./lib/video/localApp.js";
import { clipWithin } from "./lib/video/sceneFrame.js";

const VIEWPORT = { width: 2400, height: 1600 };
const ZOOM_PERCENT = 120;
const SETTLE_MS = 400;
const HIDE_ATTEMPTS = 4;

function parseArgs(argv) {
  const args = { port: 8099 };
  for (let i = 0; i < argv.length; i++) {
    const next = () => argv[++i];
    if (argv[i] === "--step") args.step = next().toUpperCase();
    else if (argv[i] === "--period") args.period = next();
    else if (argv[i] === "--out") args.out = next();
    else if (argv[i] === "--port") args.port = Number(next());
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  if (!/^L[1-8]$/.test(args.step ?? "")) throw new Error("give --step L1 to L8");
  if (args.period && !PERIODS.includes(args.period)) throw new Error(`--period is one of ${PERIODS.join(", ")}`);
  return { ...args, out: args.out ?? `target/ladder/${args.step.toLowerCase()}` };
}

function hostCommand(file, port) {
  const server = process.env.COLLABORA_URL
    ? ` --cool-url ${process.env.COLLABORA_URL} --wopi-base "http://$(hostname -i | cut -d' ' -f1):${port}"`
    : "";
  return `exec node scripts/collabora-sheet-host.js --file ${file} --port ${port}${server}`;
}

/** The runs of numbers from 1 to the last wanted one that are not wanted: [1, 2, 6] gives [[3, 5]]. */
export function gapsBefore(wanted) {
  const gaps = [];
  let next = 1;
  for (const number of [...wanted].sort((first, second) => first - second)) {
    if (number > next) gaps.push([next, number - 1]);
    next = Math.max(next, number + 1);
  }
  return gaps;
}

const MARGIN_CELLS = 3;
const FIGURE_READINGS = 6;
const BOX_READINGS = 8;

function mergeAt(merges, column, row) {
  return merges
    .map((range) => range.split(":").map(splitCell))
    .map(([from, to = from]) => ({
      left: columnNumber(from.column),
      right: columnNumber(to.column),
      top: from.row,
      bottom: to.row,
    }))
    .find((merge) => column >= merge.left && column <= merge.right && row >= merge.top && row <= merge.bottom);
}

// The cursor covers a whole merged cell, so a picture's edge is measured on a cell that ends at
// that edge. side is the edge of the merge that has to lie on the picture's edge.
export function edgeCell(merges, candidates, side) {
  for (const { column, row } of candidates) {
    const merge = mergeAt(merges, column, row);
    if (!merge) return `${columnLetters(column)}${row}`;
    if (merge[side] === (side === "top" || side === "bottom" ? row : column)) return `${columnLetters(merge.left)}${merge.top}`;
  }
  throw new Error(`no cell ends at the ${side} of the picture`);
}

function lastUsed(cells, merges) {
  const used = [...cells.keys(), ...merges.map((range) => range.split(":").at(-1))].map(splitCell);
  return { column: Math.max(...used.map(({ column }) => columnNumber(column))), row: Math.max(...used.map(({ row }) => row)) };
}

// Where a cell starts on the sheet, whatever the scroll.
async function startOf(page, sheet, cell) {
  await goToCell(page, libreOfficeReference(`${sheet}!${cell}`));
  await page.waitForTimeout(SETTLE_MS);
  return page.evaluate(() => {
    const { pX1, pY1 } = window.app.calc.cellCursorRectangle;
    return { x: pX1, y: pY1 };
  });
}

// Rows and columns are hidden from cells beyond the sheet's last one, where no merged cell widens the selection.
// Collabora can take the command before the selection has grown from its first cell, and then hides one column or
// row of the range. The range is hidden when the next cell starts where its first cell did.
async function hide(page, sheet, command, { first, last, next }) {
  const start = libreOfficeReference(`${sheet}!${first}`);
  const from = await startOf(page, sheet, first);
  for (let attempt = 0; attempt < HIDE_ATTEMPTS; attempt++) {
    await goToCell(page, first === last ? start : `${start}:${last}`);
    await page.waitForTimeout(SETTLE_MS);
    await page.evaluate((name) => window.app.map.sendUnoCommand(name), command);
    await page.waitForTimeout(SETTLE_MS);
    const to = await startOf(page, sheet, next);
    if (Math.abs(to.x - from.x) < 2 && Math.abs(to.y - from.y) < 2) return;
  }
  throw new Error(`${sheet}!${first}:${last} is not hidden after ${HIDE_ATTEMPTS} attempts`);
}

// Makes a column wide enough to read a value that its cell cuts off. ColumnWidth takes hundredths
// of a millimetre and sizes the column that the cursor is in.
async function widenColumn(page, sheet, cell, widthMm) {
  await goToCell(page, libreOfficeReference(`${sheet}!${cell}`));
  await page.evaluate(
    (width) => window.app.map.sendUnoCommand(".uno:ColumnWidth", { ColumnWidth: { type: "unsigned short", value: width } }),
    widthMm * 100,
  );
  await page.waitForTimeout(SETTLE_MS);
}

async function boxOf(page, sheet, cell) {
  await goToCell(page, libreOfficeReference(`${sheet}!${cell}`));
  await page.waitForTimeout(SETTLE_MS);
  return cellCursorRect(page);
}

// One open copy of a workbook. Rows and columns outside a picture are hidden, so the headings and
// the entry sit together; a picture that needs a hidden one again opens a fresh copy.
class OpenWorkbook {
  constructor(page, baseUrl, pictures) {
    Object.assign(this, { page, baseUrl, pictures, workbook: null, hidden: new Map(), figures: new Map() });
  }

  async show({ workbook, sheet, rows, columns, widen }, { cells, merges }) {
    const before = this.hidden.get(sheet);
    const stale = before && (rows.some((row) => before.rows.has(row)) || columns.join() !== before.columns);
    if (this.workbook !== workbook || stale) {
      await this.page.goto(`${this.baseUrl}/?workbook=${encodeURIComponent(workbook)}`);
      await waitForWorkbook(this.page, { timeoutMs: 180000 });
      await prepareWorkbook(this.page);
      await setZoom(this.page, ZOOM_PERCENT);
      this.workbook = workbook;
      this.hidden = new Map();
      if (!this.figures.has(workbook)) {
        const pictures = this.pictures.filter((picture) => picture.workbook === workbook);
        this.figures.set(workbook, await readFigures(this.page, pictures));
      }
    }
    const beyond = lastUsed(cells, merges);
    if (!this.hidden.has(sheet)) {
      // The columns after the picture go too, so a merged heading at its edge closes up.
      for (const [from, to] of gapsBefore([...columns, beyond.column + 1])) {
        const row = beyond.row + MARGIN_CELLS;
        const at = (column) => `${columnLetters(column)}${row}`;
        await hide(this.page, sheet, ".uno:HideColumn", { first: at(from), last: at(to), next: at(to + 1) });
      }
      this.hidden.set(sheet, { rows: new Set(), columns: columns.join(), widened: new Set() });
    }
    const { widened } = this.hidden.get(sheet);
    for (const [cell, widthMm] of Object.entries(widen).filter(([cell]) => !widened.has(cell))) {
      await widenColumn(this.page, sheet, cell, widthMm);
      widened.add(cell);
    }
    const hiddenRows = this.hidden.get(sheet).rows;
    for (const [from, to] of gapsBefore(rows)) {
      let start = from;
      while (start <= to && hiddenRows.has(start)) start++;
      if (start > to) continue;
      const column = columnLetters(beyond.column + MARGIN_CELLS);
      await hide(this.page, sheet, ".uno:HideRow", { first: `${column}${start}`, last: `${column}${to}`, next: `${column}${to + 1}` });
      for (let row = start; row <= to; row++) hiddenRows.add(row);
    }
  }
}

// Collabora's status bar gives a figure as its cell formats it, so a cell in whole pounds reads
// 17030 for 17029.98.
function sameFigure(shown, value) {
  return Math.abs(shown - value) <= (Number.isInteger(shown) ? 0.501 : 0.006);
}

// The status bar can still hold the figure of the cell before, so a figure that differs is read again.
async function shownFigure(page, reference, value) {
  let shown;
  for (let reading = 0; reading < FIGURE_READINGS; reading++) {
    shown = (await readNumber(page, libreOfficeReference(reference))) ?? 0;
    if (sameFigure(shown, value)) break;
  }
  return shown;
}

// Reads every figure that the workbook's pictures quote, before any of its rows or columns is
// hidden: the status bar gives no sum for a hidden cell.
async function readFigures(page, pictures) {
  const shown = new Map();
  for (const { sheet, cell, value } of pictures.flatMap((picture) => picture.totals)) {
    const reference = `${sheet}!${cell}`;
    if (!shown.has(reference)) shown.set(reference, await shownFigure(page, reference, value));
  }
  return shown;
}

// A picture shows the workbook recalculated. Where that differs from the value that the workbook
// was saved with, by rounding or by more, the figure carries what a reader sees as "shown".
function withShown(figure, shown) {
  return Math.abs(shown - figure.value) > 0.005 ? { ...figure, shown } : figure;
}

// The corner of the grid on the page, below the column letters and right of the row numbers.
async function gridCorner(page) {
  return page.evaluate(() => {
    const [x, y] = window.app.sectionContainer.getDocumentAnchor();
    const canvas = document.getElementById("document-canvas").getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    return { left: canvas.left + x / dpr, top: canvas.top + y / dpr };
  });
}

// Collabora moves the cursor before it has finished a scroll, so a box measured too soon lies
// above the grid and would show the toolbar. The box counts once two readings agree inside the grid.
async function settledBox(page, sheet, scrollBack, edges) {
  let before = null;
  for (let reading = 0; reading < BOX_READINGS; reading++) {
    await boxOf(page, sheet, scrollBack);
    const { left } = await boxOf(page, sheet, edges.left);
    const { top } = await boxOf(page, sheet, edges.top);
    const right = await boxOf(page, sheet, edges.right);
    const bottom = await boxOf(page, sheet, edges.bottom);
    const box = { left, top, width: right.left + right.width - left, height: bottom.top + bottom.height - top };
    const grid = await gridCorner(page);
    const inside = box.left >= grid.left - 1 && box.top >= grid.top - 1 && box.width > 0 && box.height > 0;
    const same = before && Object.keys(box).every((side) => Math.abs(box[side] - before[side]) < 1);
    if (inside && same) return box;
    before = box;
  }
  throw new Error(`the picture of ${sheet} did not settle: ${JSON.stringify(before)}`);
}

async function takePicture(page, picture, { cells, merges, frozenRows }, pngPath) {
  const { sheet, rows, columns, focus } = picture;
  const inRow = (row, across) => across.map((column) => ({ column, row }));
  const inColumn = (column, down) => down.map((row) => ({ column, row }));
  const edges = {
    left: edgeCell(merges, inColumn(columns[0], rows), "left"),
    top: edgeCell(merges, inRow(rows[0], columns), "top"),
    right: edgeCell(merges, inColumn(columns.at(-1), rows.toReversed()), "right"),
    bottom: edgeCell(merges, inRow(rows.at(-1), columns.toReversed()), "bottom"),
  };
  // Hiding scrolled the sheet, and a frozen heading does not scroll it back. The first row that scrolls does.
  const firstScrolling = rows.find((row) => row > frozenRows) ?? Math.max(frozenRows, rows.at(-1)) + 1;
  const scrollBack = edgeCell(merges, inRow(firstScrolling, columns), "top");
  const box = await settledBox(page, sheet, scrollBack, edges);
  // A result sheet has no entry to point at, so the cell cursor waits outside the picture.
  const aside = `${columnLetters(lastUsed(cells, merges).column + MARGIN_CELLS)}${rows.at(-1)}`;
  await goToCell(page, libreOfficeReference(`${sheet}!${focus ?? aside}`));
  await page.waitForTimeout(SETTLE_MS);
  await page.screenshot({ path: pngPath, clip: clipWithin(box, VIEWPORT, 2) });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const step = loadStep(args.step);
  const workbooks = readPackage(step.script.package);
  const pictures = planShots(step, workbooks).filter((picture) => !args.period || picture.period === args.period);
  fs.rmSync(args.out, { recursive: true, force: true });
  fs.mkdirSync(args.out, { recursive: true });

  const host = await startLocalApp({
    command: hostCommand(step.script.package, args.port),
    url: `http://localhost:${args.port}`,
    readyPattern: "collabora sheet host ready",
    readyTimeoutMs: 240000,
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 2, locale: "en-GB" });
    const open = new OpenWorkbook(page, host.url, pictures);
    const taken = [];
    for (const picture of pictures) {
      const pngPath = path.join(args.out, "picture.png");
      const file = path.join(args.out, picture.file);
      const sheet = workbooks.get(picture.workbook).get(picture.sheet);
      await open.show(picture, sheet);
      const figures = open.figures.get(picture.workbook);
      const totals = picture.totals.map((figure) => withShown(figure, figures.get(`${figure.sheet}!${figure.cell}`)));
      await takePicture(page, picture, sheet, pngPath);
      execFileSync(resolveFfmpegBinary(), ["-y", "-loglevel", "error", "-i", pngPath, "-c:v", "libwebp", "-lossless", "1", file]);
      fs.rmSync(pngPath);
      const { period, name, workbook, columns, rows, entries } = picture;
      const cells = { columns: compactRanges(columns, columnLetters), rows: compactRanges(rows) };
      taken.push({ file: picture.file, ...imageSize(file), period, name, workbook, sheet: picture.sheet, cells, entries, totals });
      console.log(`${picture.file} ${picture.sheet}`);
    }
    const manifest = { step: step.script.step, layout: step.script.layout, package: path.basename(step.script.package), pictures: taken };
    fs.writeFileSync(path.join(args.out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`${taken.length} pictures and manifest.json in ${args.out}`);
    const changed = taken.flatMap(({ workbook, totals }) =>
      totals
        .filter(({ value, shown }) => shown !== undefined && !sameFigure(shown, value))
        .map(({ sheet, cell, value, shown }) => `${workbook} ${sheet}!${cell} was saved as ${value} and recalculates to ${shown}`),
    );
    if (changed.length > 0) {
      console.error([...new Set(changed)].join("\n"));
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    await host.stop();
  }
}

if (process.argv[1] === import.meta.filename) await main();
