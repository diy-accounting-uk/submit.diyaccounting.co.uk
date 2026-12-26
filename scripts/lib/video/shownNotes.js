// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/shownNotes.js
//
// A workbook can save a cell note as always shown (CorporationTax!I31 of the Company package's
// Financialaccounts.xlsx). LibreOffice draws such a note into the sheet itself, so no page element can
// be hidden, and Collabora's commands to hide notes leave it open. This closes each shown note in the
// copy that the editor opens; the note and its corner mark stay on the cell.

import { readZipEntries, writeZip } from "./packageZip.js";

const ZIP_LOCAL_HEADER = 0x04034b50;
const NOTE_DRAWING = /^xl\/drawings\/[^/]+\.vml$/;
const SHAPE = /<v:shape\b[\s\S]*?<\/v:shape>/g;

function closedShape(shape) {
  if (!/ObjectType="Note"/.test(shape)) return shape;
  return shape.replace(/<x:Visible\s*\/>|<x:Visible>[^<]*<\/x:Visible>/g, "").replace(/visibility:\s*visible/g, "visibility:hidden");
}

/** The workbook with every cell note closed, or the same bytes when none is saved as shown. */
export function closeShownNotes(workbookBytes) {
  if (workbookBytes.length < 4 || workbookBytes.readUInt32LE(0) !== ZIP_LOCAL_HEADER) return workbookBytes;
  const entries = readZipEntries(workbookBytes);
  let changed = false;
  for (const entry of entries.filter(({ name }) => NOTE_DRAWING.test(name))) {
    const drawing = entry.bytes.toString("utf8");
    const closed = drawing.replace(SHAPE, closedShape);
    if (closed === drawing) continue;
    entry.bytes = Buffer.from(closed, "utf8");
    changed = true;
  }
  return changed ? writeZip(entries) : workbookBytes;
}
