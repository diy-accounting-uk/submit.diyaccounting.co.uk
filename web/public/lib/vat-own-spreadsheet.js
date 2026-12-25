// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-own-spreadsheet.js
// The VAT form's fill from the person's own spreadsheet. From a workbook (.xlsx) the person chooses
// the sheet and the cell that holds box 1, and boxes 1 to 9 are that cell and the eight cells below
// it; on a DIY Accounting VAT tab, G9 gives the nine boxes from the tab's own rows. A nine-box CSV
// fills the form too: one box a line, or a header row and a row of the nine values. The file is read
// in this browser and never uploaded. Each box names the cell it came from; a cell that is not a
// number refuses the fill and names the cell.

import { sha256Hex } from "./vat-fill.js";
import { vatBoxPounds } from "./vat-box-labels.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

// The nine boxes in order; boxes 3 and 5 are calculated on the form, so they are checked, not filled.
export const BOX_FIELDS = [
  "vatDueSales",
  "vatDueAcquisitions",
  "totalVatDue",
  "vatReclaimedCurrPeriod",
  "netVatDue",
  "totalValueSalesExVAT",
  "totalValuePurchasesExVAT",
  "totalValueGoodsSuppliedExVAT",
  "totalAcquisitionsExVAT",
];
const CALCULATED_BOXES = new Set([3, 5]);

export class OwnSpreadsheetRefusal extends Error {}

/** "C10" as its column letters and its row number; null for anything else. */
export function parseCellReference(text) {
  const match = /^\s*\$?([A-Za-z]{1,3})\$?(\d{1,7})\s*$/.exec(String(text ?? ""));
  return match ? { column: match[1].toUpperCase(), row: Number(match[2]) } : null;
}

function columnLetters(index) {
  let letters = "";
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) letters = String.fromCharCode(65 + ((rest - 1) % 26)) + letters;
  return letters;
}

// A figure as a spreadsheet saves it in a CSV: "1,234.56", "£1234.56" or "-20" read as numbers.
function numberFromText(text) {
  const plain = String(text).trim().replace(/^£/, "").replace(/,/g, "");
  const [pounds, pence, extra] = plain.split(".");
  const isFigure = extra === undefined && /^-?\d+$/.test(pounds) && (pence === undefined || /^\d\d?$/.test(pence));
  return isFigure ? Number(plain) : null;
}

/** The number a cell holds, or a refusal that names the cell and what it holds. */
function cellNumber(value, cell) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const number = typeof value === "string" ? numberFromText(value) : null;
  if (number !== null) return number;
  const held =
    value === null || value === undefined || String(value).trim() === ""
      ? siteText("vat.own-cell-empty", "Cell {cell} is empty, not a number. Nothing filled.", { cell })
      : siteText("vat.own-cell-not-number", "Cell {cell} holds “{value}”, not a number. Nothing filled.", {
          cell,
          value: String(value).trim().slice(0, 40),
        });
  throw new OwnSpreadsheetRefusal(held);
}

// A quarter tab of the DIY Accounting VAT workbook holds the boxes in rows of its own. Its boxes 6 to 9 can hold pence,
// which HMRC does not take, and a Self Employed tab has no box 8 or 9, which are then nil.
const VAT_TAB_ROWS = [9, 11, 13, 15, 17, 21, 23, 34, 36];
const FIRST_WHOLE_POUNDS_BOX = 6;

const BOX_1_OF_VAT_TAB = `G${VAT_TAB_ROWS[0]}`;

const dayText = (isoDate) => globalThis.longDate.dayText(isoDate);

// A quarter tab says in G5 which quarter it is for, so it fills that quarter's return and no other.
function refuseOtherQuarter(sheet, tab, periodEnd) {
  if (!tab.periodEnd) {
    throw new OwnSpreadsheetRefusal(
      siteText("vat.own-tab-no-date", "The sheet {sheet} has no date in G5, so nothing says which quarter it is for. Nothing filled.", {
        sheet,
      }),
    );
  }
  if (tab.periodEnd === periodEnd) return;
  throw new OwnSpreadsheetRefusal(
    siteText(
      "vat.own-tab-other-quarter",
      "The sheet {sheet} is for the quarter that ends on {tab}, and the return ends on {form}. Choose the sheet of the return's quarter. Nothing filled.",
      { sheet, tab: dayText(tab.periodEnd), form: dayText(periodEnd) },
    ),
  );
}

function boxesFromVatTab(workbook, sheet, tab) {
  const hasBoxes8And9 = tab.isCompany;
  return VAT_TAB_ROWS.map((row, index) => {
    const box = index + 1;
    const cell = `${sheet}!G${row}`;
    if (box > 7 && !hasBoxes8And9) return { box, cell: sheet, value: 0 };
    const value = cellNumber(workbook.cell(sheet, `G${row}`), cell);
    return { box, cell, value: box < FIRST_WHOLE_POUNDS_BOX ? value : Math.round(value) };
  });
}

/**
 * Boxes 1 to 9 from a workbook: the box 1 cell and the eight cells below it, or the rows of a DIY Accounting VAT tab.
 * @param {{sheetNames: string[], cell: (sheet: string, ref: string) => unknown, vatTab: (sheet: string) => object|null}} workbook
 * @param {string} periodEnd - the return's period end, which a VAT tab must be for
 * @returns {{box: number, cell: string, value: number}[]}
 */
export function boxesFromWorkbook(workbook, sheet, firstCell, periodEnd) {
  if (!workbook.sheetNames.includes(sheet)) {
    throw new OwnSpreadsheetRefusal(siteText("vat.own-no-sheet", "The workbook has no sheet {sheet}. Nothing filled.", { sheet }));
  }
  const first = parseCellReference(firstCell);
  if (!first) {
    throw new OwnSpreadsheetRefusal(
      siteText("vat.own-bad-cell", "“{cell}” is not a cell. Write the cell that holds box 1, for example C10. Nothing filled.", {
        cell: String(firstCell ?? "").slice(0, 20),
      }),
    );
  }
  const tab = `${first.column}${first.row}` === BOX_1_OF_VAT_TAB ? workbook.vatTab(sheet) : null;
  if (tab) {
    refuseOtherQuarter(sheet, tab, periodEnd);
    return boxesFromVatTab(workbook, sheet, tab);
  }
  return BOX_FIELDS.map((field, index) => {
    const ref = `${first.column}${first.row + index}`;
    const cell = `${sheet}!${ref}`;
    return { box: index + 1, cell, value: cellNumber(workbook.cell(sheet, ref), cell) };
  });
}

// One CSV line as its fields: a quoted field may hold commas and doubled quotes.
function csvFields(line) {
  const fields = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quoted && character === '"' && line[index + 1] === '"') {
      field += '"';
      index += 1;
    } else if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) {
      fields.push(field);
      field = "";
    } else field += character;
  }
  fields.push(field);
  return fields.map((text) => text.trim());
}

/**
 * Boxes 1 to 9 from a nine-box CSV: one box a line, the figure in the line's last field, or a header
 * row and a row of the nine values. Each box names its cell as a spreadsheet shows the CSV.
 * @returns {{box: number, cell: string, value: number}[]}
 */
export function boxesFromCsv(text) {
  const rows = String(text)
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line, index) => ({ row: index + 1, fields: csvFields(line) }))
    .filter(({ fields }) => fields.some((field) => field !== ""));
  if (rows.length === 2 && rows[0].fields.length >= 9 && rows[1].fields.length >= 9) {
    const { row, fields } = rows[1];
    return BOX_FIELDS.map((field, index) => {
      const cell = `${columnLetters(index)}${row}`;
      return { box: index + 1, cell, value: cellNumber(fields[index], cell) };
    });
  }
  if (rows.length === 9) {
    return rows.map(({ row, fields }, index) => {
      const cell = `${columnLetters(fields.length - 1)}${row}`;
      return { box: index + 1, cell, value: cellNumber(fields[fields.length - 1], cell) };
    });
  }
  throw new OwnSpreadsheetRefusal(
    siteText(
      "vat.own-csv-shape",
      "The CSV has {count} rows with figures. It needs nine lines, one box a line, or a header row and a row of the nine values. Nothing filled.",
      { count: rows.length },
    ),
  );
}

const pence = (value) => Math.round(value * 100);

/** Refuses boxes whose box 3 or box 5 is not the sum the form makes from the other boxes. */
export function checkCalculatedBoxes(boxes) {
  const [box1, box2, box3, box4, box5] = boxes;
  const total = pence(box1.value) + pence(box2.value);
  if (pence(box3.value) !== total) {
    throw new OwnSpreadsheetRefusal(
      siteText("vat.own-box3", "Box 3 in {cell} is {value}, but boxes 1 and 2 add to {sum}. Nothing filled.", {
        cell: box3.cell,
        value: box3.value.toFixed(2),
        sum: (total / 100).toFixed(2),
      }),
    );
  }
  const net = Math.abs(total - pence(box4.value));
  if (Math.abs(pence(box5.value)) !== net) {
    throw new OwnSpreadsheetRefusal(
      siteText("vat.own-box5", "Box 5 in {cell} is {value}, but the difference between boxes 3 and 4 is {sum}. Nothing filled.", {
        cell: box5.cell,
        value: box5.value.toFixed(2),
        sum: (net / 100).toFixed(2),
      }),
    );
  }
  return boxes;
}

function element(tag, attributes = {}, text) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * The "own spreadsheet" part of the VAT card.
 * @param {HTMLElement} container
 * @param {{fieldValue: Function, setField: Function, figureText: Function, loadBundle: () => Promise<object>, recordFill: (fillSource: object, cells: object) => void, onRefused: (fileName: string) => void}} page - recordFill takes the cell of each box by field id; onRefused runs before the part says why a file filled nothing
 */
export function mountOwnSpreadsheet(container, page) {
  const section = element("details", { id: "ownSpreadsheet", class: "own-spreadsheet" });
  section.append(
    element("summary", {}, siteText("vat.own-summary", "Your own spreadsheet? Choose the cell that holds box 1.")),
    element(
      "p",
      { id: "ownSpreadsheetHint", class: "hint" },
      siteText(
        "vat.own-hint",
        "Boxes 1 to 9 are read from that cell and the eight cells below it. On a VATQtr tab of the DIY Accounting VAT workbook, give G9, and the boxes are read from the tab's own rows. A CSV of the nine boxes fills the form too: one box a line, or a header row and a row of the nine values. The file is read in this browser and never uploaded.",
      ),
    ),
  );
  const fileLabel = element("label", { for: "ownSpreadsheetFile" }, siteText("vat.own-file", "Spreadsheet (.xlsx) or CSV"));
  const fileInput = element("input", {
    "type": "file",
    "id": "ownSpreadsheetFile",
    "accept": ".xlsx,.csv,text/csv",
    "aria-describedby": "ownSpreadsheetHint",
  });
  const sheetLabel = element("label", { for: "ownSpreadsheetSheet" }, siteText("vat.own-sheet", "Sheet"));
  const sheetSelect = element("select", { id: "ownSpreadsheetSheet" });
  const cellLabel = element("label", { for: "ownSpreadsheetCell" }, siteText("vat.own-cell", "Cell that holds box 1"));
  const cellInput = element("input", {
    type: "text",
    id: "ownSpreadsheetCell",
    autocomplete: "off",
    inputmode: "text",
    placeholder: "C10",
  });
  const fillButton = element(
    "button",
    { type: "button", id: "ownSpreadsheetFill", class: "secondary-button" },
    siteText("vat.own-fill", "Fill the boxes"),
  );
  const workbookControls = element("div", { id: "ownSpreadsheetWorkbook", hidden: "" });
  workbookControls.append(sheetLabel, sheetSelect, cellLabel, cellInput, fillButton);
  const status = element("p", { "id": "ownSpreadsheetStatus", "role": "status", "aria-live": "polite" });
  const cells = element("ol", { id: "ownSpreadsheetCells", class: "own-spreadsheet-cells" });
  section.append(fileLabel, fileInput, workbookControls, status, cells);
  container.append(section);

  let workbook = null;
  let file = null;

  function fill(read) {
    const [periodStart, periodEnd] = [page.fieldValue("periodStart"), page.fieldValue("periodEnd")];
    if (!periodStart || !periodEnd) {
      throw new OwnSpreadsheetRefusal(
        workbook
          ? siteText("vat.own-period-first", "Choose the VAT period first, then Fill the boxes. Nothing filled.")
          : siteText("vat.own-period-first-csv", "Choose the VAT period first, then load {file} again. Nothing filled.", {
              file: file.name,
            }),
      );
    }
    const boxes = checkCalculatedBoxes(read(periodEnd));
    boxes.forEach((entry, index) => {
      if (!CALCULATED_BOXES.has(entry.box)) page.setField(BOX_FIELDS[index], page.figureText(entry.value));
    });
    page.recordFill(
      { route: "own-spreadsheet", fileName: file.name, fileSha256: file.sha256, periodStart, periodEnd },
      Object.fromEntries(boxes.map((entry, index) => [BOX_FIELDS[index], entry.cell])),
    );
    cells.replaceChildren(
      ...boxes.map((entry) =>
        element(
          "li",
          {},
          siteText("vat.own-box-cell", "Box {box} from {cell}: {value}", {
            box: entry.box,
            cell: entry.cell,
            value: vatBoxPounds(entry.box, entry.value),
          }),
        ),
      ),
    );
    status.textContent = siteText("vat.own-filled", "Filled the nine boxes from {file}. Check each one against its cell, then submit.", {
      file: file.name,
    });
  }

  function attempt(work) {
    try {
      work();
    } catch (error) {
      if (!(error instanceof OwnSpreadsheetRefusal)) throw error;
      page.onRefused(file.name);
      cells.replaceChildren();
      status.textContent = error.message;
    }
  }

  fileInput.addEventListener("change", async () => {
    const chosen = fileInput.files?.[0];
    if (!chosen) return;
    const bytes = new Uint8Array(await chosen.arrayBuffer());
    file = { name: chosen.name, sha256: await sha256Hex(bytes) };
    workbook = null;
    cells.replaceChildren();
    if (/\.csv$/i.test(chosen.name)) {
      workbookControls.hidden = true;
      // A CSV fills as it is chosen, so the same file must count as a new choice after the period changes.
      fileInput.value = "";
      attempt(() => fill(() => boxesFromCsv(new TextDecoder().decode(bytes))));
      return;
    }
    try {
      workbook = await (await page.loadBundle()).readWorkbookCells(bytes);
    } catch {
      page.onRefused(chosen.name);
      status.textContent = siteText("vat.own-not-workbook", "{file} is not an .xlsx workbook or a CSV. Nothing filled.", {
        file: chosen.name,
      });
      return;
    }
    sheetSelect.replaceChildren(...workbook.sheetNames.map((name) => element("option", { value: name }, name)));
    const periodEnd = page.fieldValue("periodEnd");
    const quarterSheet = periodEnd && workbook.sheetNames.find((name) => workbook.vatTab(name)?.periodEnd === periodEnd);
    if (quarterSheet) sheetSelect.value = quarterSheet;
    workbookControls.hidden = false;
    status.textContent = siteText("vat.own-choose-cell", "Choose the sheet and the cell that holds box 1, then Fill the boxes.");
  });

  fillButton.addEventListener("click", () => {
    if (!workbook) return;
    attempt(() => fill((periodEnd) => boxesFromWorkbook(workbook, sheetSelect.value, cellInput.value, periodEnd)));
  });
}
