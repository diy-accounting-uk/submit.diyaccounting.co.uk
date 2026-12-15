// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/externalLinkCache.js
//
// A package's workbooks link to each other (Financialaccounts.xlsx reads Sales.xlsx!Apr!$P$1).
// Collabora opens each workbook alone in its own jail, so it cannot load a linked workbook and
// shows the cached values the xlsx holds for each link. This rewrites that cache from the
// package's current workbooks, so a workbook opened after a save in another one shows the saved
// figures, as Excel does when it updates the links.

import path from "path";
import { readZipEntries, writeZip } from "./packageZip.js";

const ZIP_LOCAL_HEADER = 0x04034b50;
const XML_ENTITIES = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&amp;": "&" };

function decodeXml(text) {
  return text.replace(/&(lt|gt|quot|apos|amp);/g, (entity) => XML_ENTITIES[entity]);
}

function encodeXml(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

function attribute(tag, name) {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return match ? decodeXml(match[1]) : null;
}

function relationshipTargets(relsXml) {
  const targets = new Map();
  for (const [tag] of relsXml.matchAll(/<Relationship\b[^>]*>/g)) targets.set(attribute(tag, "Id"), attribute(tag, "Target"));
  return targets;
}

function sharedStrings(entries) {
  const entry = entries.get("xl/sharedStrings.xml");
  if (!entry) return [];
  return [...entry.toString("utf8").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, item]) =>
    [...item.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(([, text]) => decodeXml(text)).join(""),
  );
}

/** The cached value of every cell on each sheet of a workbook: Map(sheet name, Map(cell, {number|string})). */
export function workbookCellValues(workbookBytes) {
  const entries = new Map(readZipEntries(workbookBytes).map((entry) => [entry.name, entry.bytes]));
  const strings = sharedStrings(entries);
  const sheetPaths = relationshipTargets(entries.get("xl/_rels/workbook.xml.rels").toString("utf8"));
  const sheets = new Map();
  for (const [tag] of entries
    .get("xl/workbook.xml")
    .toString("utf8")
    .matchAll(/<sheet\b[^>]*>/g)) {
    const target = sheetPaths.get(attribute(tag, "r:id"));
    const sheetXml = entries.get(target.startsWith("/") ? target.slice(1) : `xl/${target}`)?.toString("utf8") ?? "";
    const cells = new Map();
    for (const [, open, body] of sheetXml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const value = /<v>([\s\S]*?)<\/v>/.exec(body ?? "");
      const inline = /<is>[\s\S]*?<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/.exec(body ?? "");
      const type = attribute(open, "t");
      const reference = attribute(open, "r");
      if (type === "inlineStr" && inline) cells.set(reference, { string: decodeXml(inline[1]) });
      else if (!value) continue;
      else if (type === "s") cells.set(reference, { string: strings[Number(value[1])] ?? "" });
      else if (type === "str" || type === "e") cells.set(reference, { string: decodeXml(value[1]) });
      else if (type === "b") cells.set(reference, { number: value[1] });
      else cells.set(reference, { number: value[1] });
    }
    sheets.set(attribute(tag, "name"), cells);
  }
  return sheets;
}

function cachedCell(reference, value) {
  if (!value) return `<cell r="${reference}"/>`;
  if ("string" in value) return `<cell r="${reference}" t="str"><v>${encodeXml(value.string)}</v></cell>`;
  return `<cell r="${reference}"><v>${value.number}</v></cell>`;
}

/**
 * The workbook with each external link's cached cells set from the linked workbook in
 * workbooksByName (Map(file name, bytes)). A link to a workbook not in the map keeps its cache;
 * a workbook with no external links, or bytes that are not a zip, come back unchanged.
 */
export function refreshExternalLinks(workbookBytes, workbooksByName) {
  if (workbookBytes.length < 4 || workbookBytes.readUInt32LE(0) !== ZIP_LOCAL_HEADER) return workbookBytes;
  const entries = readZipEntries(workbookBytes);
  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  const links = entries.filter((entry) => /^xl\/externalLinks\/externalLink\d+\.xml$/.test(entry.name));
  if (links.length === 0) return workbookBytes;
  const valuesByWorkbook = new Map();
  let changed = false;
  for (const link of links) {
    const rels = byName.get(`xl/externalLinks/_rels/${path.posix.basename(link.name)}.rels`);
    if (!rels) continue;
    const linkXml = link.bytes.toString("utf8");
    const target = relationshipTargets(rels.bytes.toString("utf8")).get(
      attribute(/<externalBook\b[^>]*>/.exec(linkXml)?.[0] ?? "", "r:id"),
    );
    const linkedName = target ? path.posix.basename(decodeURIComponent(target.replace(/\\/g, "/"))) : null;
    if (!linkedName || !workbooksByName.has(linkedName)) continue;
    if (!valuesByWorkbook.has(linkedName)) valuesByWorkbook.set(linkedName, workbookCellValues(workbooksByName.get(linkedName)));
    const linkedSheets = valuesByWorkbook.get(linkedName);
    const sheetNames = [...linkXml.matchAll(/<sheetName\b[^>]*>/g)].map(([tag]) => attribute(tag, "val"));
    const refreshed = linkXml.replace(/<sheetData\b([^>]*?)(?:\/>|>([\s\S]*?)<\/sheetData>)/g, (whole, open, body) => {
      const sheet = linkedSheets.get(sheetNames[Number(attribute(open, "sheetId"))]);
      if (!sheet || !body) return whole;
      return `<sheetData${open}>${body.replace(/<cell\b([^>]*?)(?:\/>|>[\s\S]*?<\/cell>)/g, (cell, cellOpen) => {
        const reference = attribute(cellOpen, "r");
        return cachedCell(reference, sheet.get(reference));
      })}</sheetData>`;
    });
    if (refreshed !== linkXml) {
      link.bytes = Buffer.from(refreshed, "utf8");
      changed = true;
    }
  }
  return changed ? writeZip(entries) : workbookBytes;
}
