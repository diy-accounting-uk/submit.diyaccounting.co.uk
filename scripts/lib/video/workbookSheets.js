// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/workbookSheets.js
//
// Reads the sheets of an .xlsx: each cell's value, whether it holds a formula, and whether its
// number format shows a date. The figures come from the values that the workbook was saved with,
// so a caption or a manifest quotes the workbook itself and no figure is typed by hand.

import { readZipEntries } from "./packageZip.js";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeXml(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name) => {
    if (name[0] !== "#") return ENTITIES[name] ?? whole;
    return String.fromCodePoint(name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
  });
}

const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

// A rich-text string is several runs; its phonetic guide (rPh) is not part of the text.
function textOf(xml) {
  return [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)]
    .map((match) => decodeXml(match[1] ?? ""))
    .join("");
}

function isDateFormat(formatId, customFormats) {
  if (formatId >= 14 && formatId <= 17) return true;
  const code = customFormats.get(formatId);
  return Boolean(code) && /[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""));
}

function dateStyles(stylesXml) {
  const customFormats = new Map(
    [...stylesXml.matchAll(/<numFmt\b[^>]*>/g)].map(([tag]) => [
      Number(attribute(tag, "numFmtId")),
      decodeXml(attribute(tag, "formatCode")),
    ]),
  );
  const cellFormats = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml)?.[1] ?? "";
  return [...cellFormats.matchAll(/<xf\b[^>]*>/g)].map(([tag]) => isDateFormat(Number(attribute(tag, "numFmtId")), customFormats));
}

function valueOf(type, body, sharedStrings) {
  if (type === "inlineStr") return textOf(body);
  const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1];
  if (raw === undefined) return null;
  if (type === "s") return sharedStrings[Number(raw)];
  if (type === "str" || type === "e") return decodeXml(raw);
  if (type === "b") return raw === "1";
  return Number(raw);
}

function sheetCells(xml, sharedStrings, isDateStyle) {
  const cells = new Map();
  for (const [, attributes, body = ""] of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const value = valueOf(attribute(attributes, "t"), body, sharedStrings);
    const formula = /<f\b/.test(body);
    if ((value === null || value === "") && !formula) continue;
    const date = typeof value === "number" && Boolean(isDateStyle[Number(attribute(attributes, "s") ?? 0)]);
    cells.set(attribute(attributes, "r"), { value, formula, date });
  }
  return cells;
}

const mergedRanges = (xml) => [...xml.matchAll(/<mergeCell\b[^>]*>/g)].map(([tag]) => attribute(tag, "ref"));

// The rows a sheet freezes above its scrolling part. A split pane that is not frozen counts none.
function frozenRowCount(xml) {
  const pane = /<pane\b[^>]*>/.exec(xml)?.[0];
  return pane && /^frozen/.test(attribute(pane, "state") ?? "") ? Number(attribute(pane, "ySplit") ?? 0) : 0;
}

/**
 * Every sheet of the workbook by its name: its cells, a Map from "A4" to { value, formula, date }
 * with blank cells left out, its merged ranges, such as "B2:E2", and the count of its frozen rows.
 */
export function readWorkbookSheets(bytes) {
  const parts = new Map(readZipEntries(bytes).map((entry) => [entry.name, entry.bytes.toString("utf8")]));
  const sharedStrings = [...(parts.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((match) => textOf(match[1]));
  const isDateStyle = dateStyles(parts.get("xl/styles.xml") ?? "");
  const targets = new Map(
    [...parts.get("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [
      attribute(tag, "Id"),
      attribute(tag, "Target"),
    ]),
  );
  return new Map(
    [...parts.get("xl/workbook.xml").matchAll(/<sheet\b[^>]*>/g)].map(([tag]) => {
      const target = targets.get(attribute(tag, "r:id"));
      const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
      const xml = parts.get(path) ?? "";
      return [
        decodeXml(attribute(tag, "name")),
        { cells: sheetCells(xml, sharedStrings, isDateStyle), merges: mergedRanges(xml), frozenRows: frozenRowCount(xml) },
      ];
    }),
  );
}

const pad = (number) => String(number).padStart(2, "0");

/** A cell's value the way a person types it: a date as 04/04/2026, a number to the penny, anything else as it stands. */
export function typedText({ value, date }) {
  if (date) {
    const day = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000);
    return `${pad(day.getUTCDate())}/${pad(day.getUTCMonth() + 1)}/${day.getUTCFullYear()}`;
  }
  return typeof value === "number" ? String(Math.round(value * 100) / 100) : String(value).replace(/\s+/g, " ").trim();
}
