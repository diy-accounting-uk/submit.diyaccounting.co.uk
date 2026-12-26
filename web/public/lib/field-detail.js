// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/field-detail.js
// What a form field says about itself: its label led by its reference ("Box 155", "Balance sheet
// item C"), its note with a link to the source of its term, and the "In DIY Accounting's
// spreadsheets" disclosure, which names the workbook cells that hold the figure and shows a picture
// of each. The fields come from ct600-fields.js and company-accounts-fields.js, where each carries its register entry.

import { boxRow, guideUrl } from "./ct600-fields.js";
import { namedCells, sourceImageUrl } from "./ct600-source-cells.js";

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

function create(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

// The reference of a field with no box, from the register's code: the first code it names.
const REFERENCE_PATTERNS = [
  [
    /^SA105 boxes ([\d.]+) to ([\d.]+)$/,
    ([, first, last]) => siteText("field.reference-sa105-boxes", "UK property boxes {first} to {last}", { first, last }),
  ],
  [/^SA105 box ([\d.]+)$/, ([, box]) => siteText("field.reference-sa105-box", "UK property box {box}", { box })],
  [/^CT600A (A\d+)/, ([, box]) => siteText("field.reference-ct600a", "CT600A {box}", { box })],
  [/μ?BS1 ([A-Z][A-Z.\d]*)/, ([, item]) => siteText("field.reference-balance-sheet", "Balance sheet item {item}", { item })],
  [/PL2 (\d+\([ab]\)|\d+)/, ([, item]) => siteText("field.reference-profit-and-loss", "Profit and loss item {item}", { item })],
  [/μ?PL1? (\w+)/, ([, item]) => siteText("field.reference-profit-and-loss", "Profit and loss item {item}", { item })],
  [/\bR, note (\d+)/, ([, note]) => siteText("field.reference-balance-sheet-note", "Balance sheet note {note}", { note })],
  [
    /^CA (\d+[A-Z]?); CA (\d+[A-Z]?)$/,
    ([, first, second]) => siteText("field.reference-companies-act-two", "Companies Act sections {first} and {second}", { first, second }),
  ],
  [/^CA (\d+[A-Z]{0,2})/, ([, section]) => siteText("field.reference-companies-act", "Companies Act section {section}", { section })],
  [/^R(\d+)/, ([, paragraph]) => siteText("field.reference-regulations", "Schedule 1 paragraph {paragraph}", { paragraph })],
  [/^Notes$/, () => siteText("field.reference-notes", "Notes to the accounts")],
  [/^Declaration$/, () => siteText("field.reference-declaration", "Declaration")],
  [/^SA106 box (\d+(?:\.\d)?)$/, ([, box]) => siteText("field.reference-sa106-box", "SA106 box {box}", { box })],
  [/^SA106 column ([A-F])$/, ([, column]) => siteText("field.reference-sa106-column", "SA106 column {column}", { column })],
  [
    /\b[Bb]oxes (\d+) and (\d+)/,
    ([, first, second]) => siteText("field.reference-boxes-and", "Boxes {first} and {second}", { first, second }),
  ],
  [/\b[Bb]ox (\d+) or (\d+)/, ([, first, second]) => siteText("field.reference-box-or", "Box {first} or {second}", { first, second })],
  [/\b[Bb]ox (\d+\.\d+|\d+)/, ([, box]) => siteText("field.reference-box", "Box {box}", { box })],
];

/** The reference that leads a field's label: its box, or the item, section or page the register names. */
export function referenceText(field) {
  if (field.box !== undefined) return siteText("field.reference-box", "Box {box}", { box: field.box });
  for (const [pattern, text] of REFERENCE_PATTERNS) {
    const match = pattern.exec(field.reference ?? "");
    if (match) return text(match);
  }
  throw new Error(`No reference text for ${field.id}: ${field.reference}`);
}

/**
 * The label with its reference after it in brackets. A label that already names its box number, in
 * either language, keeps its words, and so does a field the register gives no reference.
 */
// In brackets after the label a box reads in lower case: "Trading losses brought forward (box 160)".
function bracketedReference(field) {
  const reference = referenceText(field);
  return /^(Box|Boxes|Blwch|Blychau) /.test(reference) ? reference.charAt(0).toLowerCase() + reference.slice(1) : reference;
}

export function labelWithReference(field) {
  if (field.box === undefined && field.reference === undefined) return field.label;
  if (field.box !== undefined && new RegExp(`(^|\\D)${field.box}(\\D|$)`).test(field.label)) return field.label;
  return siteText("field.reference-label", "{label} ({reference})", { reference: bracketedReference(field), label: field.label });
}

const COMPANIES_ACT = /^https:\/\/www\.legislation\.gov\.uk\/ukpga\/2006\/46\/section\/(\w+)$/;
const REGULATIONS = /^https:\/\/www\.legislation\.gov\.uk\/uksi\/2008\/409\/schedule\/1\/(?:paragraph\/(\d+)|part\/1)$/;

/** Every link a field's note carries: one for its box or termSource, or one for each of its termSources. */
export function sourceLinksOf(field) {
  if (field.termSources) return field.termSources.map((termSource) => sourceLinkOf({ id: field.id, termSource }));
  const link = sourceLinkOf(field);
  return link ? [link] : [];
}

/**
 * Where a field's term comes from: the guide at the box's anchor, or the field's termSource, named
 * by its termSourceText when the field gives one.
 */
export function sourceLinkOf(field) {
  if (field.box !== undefined) {
    const anchor = boxRow(field.box)?.anchor;
    return anchor ? { href: guideUrl(anchor), text: siteText("ch.ct.guide-link", "Company Tax Return guide") } : null;
  }
  const href = field.termSource;
  if (!href) return null;
  if (field.termSourceText) return { href, text: field.termSourceText };
  if (href.startsWith("https://www.gov.uk/guidance/the-company-tax-return-guide")) {
    return { href, text: siteText("ch.ct.guide-link", "Company Tax Return guide") };
  }
  if (href.startsWith("https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/")) {
    return { href, text: siteText("field.source-hmrc-api", "HMRC's description of this field") };
  }
  if (href.startsWith("https://www.gov.uk/guidance/supplementary-pages-ct600a")) {
    return { href, text: siteText("field.source-ct600a-guide", "CT600A guide") };
  }
  if (href.startsWith("https://www.gov.uk/government/publications/self-assessment-uk-property-sa105")) {
    return { href, text: siteText("field.source-sa105-notes", "UK property notes (SA105)") };
  }
  if (href.startsWith("https://www.gov.uk/government/publications/life-of-a-company-annual-requirements")) {
    return { href, text: siteText("field.source-life-of-a-company", "Life of a company: accounts") };
  }
  if (href === "https://www.gov.uk/government/publications/self-assessment-foreign-sa106") {
    return { href, text: siteText("field.source-sa106-notes", "Foreign (SA106) notes") };
  }
  const section = COMPANIES_ACT.exec(href);
  if (section)
    return { href, text: siteText("field.source-companies-act", "Companies Act 2006, section {section}", { section: section[1] }) };
  const regulations = REGULATIONS.exec(href);
  if (regulations) {
    return {
      href,
      text: regulations[1]
        ? siteText("field.source-regulations-paragraph", "The accounts regulations, Schedule 1, paragraph {paragraph}", {
            paragraph: regulations[1],
          })
        : siteText("field.source-regulations", "The accounts regulations, Schedule 1"),
    };
  }
  throw new Error(`No link text for ${field.id}: ${href}`);
}

// What goes between a hint and the source links: nothing without a hint, a space after a hint that
// ends its sentence, and a full stop and a space after one that does not.
function gapAfterHint(hint) {
  if (!hint) return "";
  return /[.!?]$/.test(hint.trim()) ? " " : ". ";
}

/** The note under a label: the hint, then the link to the term's source, marked as English for a Welsh reader. */
export function noteOf(field, id = field.id) {
  const note = create("p", { id: `${id}-hint`, class: "hint" }, field.hint ?? "");
  const links = sourceLinksOf(field);
  if (!field.hint && links.length === 0) note.hidden = true;
  if (links.length > 0) {
    // The sources are in English only, so a Welsh reader is told before following the link.
    const inEnglish = globalThis.siteLanguage?.chrome?.() === "cy" ? [" ", create("span", { class: "lang-mark" }, "(yn Saesneg)")] : [];
    const anchors = links.flatMap((link, index) => [
      ...(index > 0 ? [", "] : []),
      create("a", { href: link.href, target: "_blank", rel: "noopener" }, link.text),
    ]);
    note.append(gapAfterHint(field.hint), ...anchors, ...inEnglish, ".");
  }
  return note;
}

/**
 * The cells of a sheetCell: `File.xlsx!Sheet!F16+F44-E43`, or cells on other sheets each with its
 * own file and sheet. Each cell carries its sign.
 */
export function parseSheetCells(value) {
  if (Array.isArray(value)) return value.flatMap((one) => parseSheetCells(one).map((cell) => ({ ...cell, separate: true })));
  const cells = [];
  let file;
  let sheet;
  for (const [, sign, reference] of String(value).matchAll(/([+-]?)([^+-]+)/g)) {
    const parts = reference.split("!");
    if (parts.length === 3) [file, sheet] = parts;
    else if (parts.length !== 1 || !sheet) throw new Error(`Not a sheetCell: ${value}`);
    cells.push({ sign: sign || "+", file, sheet, cell: parts.at(-1) });
  }
  return cells;
}

// The cells with a picture cut from the published workbook: every cell a `source` names.
let picturedCells = null;

function pictured() {
  picturedCells ??= new Set(namedCells().map((named) => `${named.sheet}!${named.cell}`));
  return picturedCells;
}

/** Mark the cells of another field table as pictured: its sources' cells, as namedCells gives them. */
export function addPicturedCells(cells) {
  for (const { sheet, cell } of cells) pictured().add(`${sheet}!${cell}`);
}

/** A cell's picture, or null when no picture of it has been cut. */
export function sourceImagePath({ sheet, cell }) {
  return pictured().has(`${sheet}!${cell}`) ? sourceImageUrl({ sheet, cell }) : null;
}

function cellsText(cells) {
  const oneSheet = new Set(cells.map(({ sheet }) => sheet)).size === 1;
  if (cells.every(({ separate }) => separate)) return cells.map(({ sheet, cell }) => (oneSheet ? cell : `${sheet}!${cell}`)).join(", ");
  return cells
    .map(({ sign, sheet, cell }, index) => {
      const name = oneSheet ? cell : `${sheet}!${cell}`;
      if (index === 0) return sign === "-" ? `− ${name}` : name;
      return `${sign === "-" ? "−" : "+"} ${name}`;
    })
    .join(" ");
}

function term(list, title, ...value) {
  list.append(create("dt", {}, title), create("dd", {}, ...value));
}

/** The rows a disclosure lists by default: this year's cells and last year's. */
function sourceRowsOf(source) {
  return [
    source.thisYear && { title: siteText("field.source-this-year", "This year"), value: source.thisYear },
    source.lastYear && { title: siteText("field.source-last-year", "Last year"), value: source.lastYear },
  ].filter(Boolean);
}

// A note as text, with each phrase that its English original quotes in the same words marked as English: a Welsh note
// quotes the spreadsheet's labels as the spreadsheet gives them, and its own terms in Welsh.
function noteText(note) {
  const english = globalThis.siteTextEnglish?.(note);
  if (!english) return [note];
  return note
    .split(/(“[^“”]*”)/)
    .map((part) => (part.startsWith("“") && english.includes(part) ? create("span", { lang: "en" }, part.slice(1, -1)) : part))
    .flatMap((part) => (typeof part === "string" ? [part] : ["“", part, "”"]));
}

/**
 * The closed "In DIY Accounting's spreadsheets" disclosure: the file, the sheet and the cells for
 * each year, the sum when there is one, the workbook's label, the difference note and a picture of
 * each cell.
 * @param {object} field - a field with its register entry
 * @param {{id?: string, rows?: Array<{title: string, value: string}>}} [options]
 */
export function sourceDisclosure(field, { id = field.id, rows } = {}) {
  const source = field.source ?? (field.box !== undefined ? boxRow(field.box)?.source : undefined);
  const details = create("details", { "class": "field-source", "id": `${id}-source`, "data-source-of": field.id });
  details.append(create("summary", {}, siteText("field.source-summary", "In DIY Accounting's spreadsheets")));
  if (!source) {
    details.append(create("p", {}, siteText("field.source-none", "The spreadsheets have no cell for this.")));
    return details;
  }
  const listed = (rows ?? sourceRowsOf(source)).map((row) => ({ ...row, cells: parseSheetCells(row.value) }));
  const all = listed.flatMap(({ cells }) => cells);
  const list = create("dl", { class: "field-source__cells" });
  if (all.length) {
    term(list, siteText("field.source-file", "File"), [...new Set(all.map(({ file }) => file))].join(", "));
    term(list, siteText("field.source-sheet", "Sheet"), [...new Set(all.map(({ sheet }) => sheet))].join(", "));
  }
  for (const row of listed) {
    const text = cellsText(row.cells);
    term(
      list,
      row.title,
      row.cells.length > 1 && !row.cells[0].separate
        ? siteText("field.source-sum", "{cells} (worked from these cells)", { cells: text })
        : text,
    );
  }
  if (source.workbookLabel) {
    const labelCell = source.labelCell ? parseSheetCells(source.labelCell)[0] : null;
    // The label is the spreadsheet's own English words, quoted as they stand on a Welsh page too.
    const label = create("span", { lang: "en" }, source.workbookLabel);
    term(
      list,
      siteText("field.source-workbook-label", "The spreadsheet's label"),
      ...(labelCell ? [label, " ", siteText("field.source-workbook-label-cell", "(in {cell})", { cell: labelCell.cell })] : [label]),
    );
  }
  details.append(list);
  if (source.differenceNote) details.append(create("p", { class: "field-source__note" }, ...noteText(source.differenceNote)));
  const pictured = new Set();
  for (const cell of all) {
    const path = sourceImagePath(cell);
    if (!path || pictured.has(path)) continue;
    pictured.add(path);
    details.append(
      create("img", {
        src: path,
        alt: siteText("field.source-image-alt", "The {sheet} sheet at cell {cell}", { sheet: cell.sheet, cell: cell.cell }),
        loading: "lazy",
        class: "field-source__image",
      }),
    );
  }
  return details;
}

/** Whether a field carries a register entry to disclose. */
export function hasRegisterEntry(field) {
  return field.box !== undefined || field.reference !== undefined || field.source !== undefined;
}
