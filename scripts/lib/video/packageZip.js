// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/packageZip.js
//
// Reads a spreadsheets package zip into its entries and writes entries back out as a zip, with
// zlib alone, so the capture container needs no unzip or zip binary. The workbook host serves the
// package's workbooks from the entries and writes the saved package from them.

import path from "path";
import zlib from "zlib";

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_HEADER = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;
const DEFLATE = 8;
const STORE = 0;

/** Every entry of the zip, in the order of its central directory, as { name, bytes }. Folders are left out. */
export function readZipEntries(zip) {
  let eocd = zip.length - 22;
  while (eocd >= 0 && zip.readUInt32LE(eocd) !== END_OF_CENTRAL_DIRECTORY) eocd--;
  if (eocd < 0) throw new Error("not a zip file");
  const entries = [];
  let entry = zip.readUInt32LE(eocd + 16);
  for (let i = 0; i < zip.readUInt16LE(eocd + 10); i++) {
    if (zip.readUInt32LE(entry) !== CENTRAL_DIRECTORY_HEADER) throw new Error("the zip's central directory is damaged");
    const method = zip.readUInt16LE(entry + 10);
    const compressedSize = zip.readUInt32LE(entry + 20);
    const nameLength = zip.readUInt16LE(entry + 28);
    const name = zip.toString("utf8", entry + 46, entry + 46 + nameLength);
    const local = zip.readUInt32LE(entry + 42);
    if (!name.endsWith("/")) {
      const dataStart = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(dataStart, dataStart + compressedSize);
      if (method !== DEFLATE && method !== STORE) throw new Error(`zip entry ${name} uses compression method ${method}`);
      entries.push({ name, bytes: method === DEFLATE ? zlib.inflateRawSync(data) : Buffer.from(data) });
    }
    entry += 46 + nameLength + zip.readUInt16LE(entry + 30) + zip.readUInt16LE(entry + 32);
  }
  return entries;
}

/** The package's workbooks, in the zip's order, each named by its file name alone. */
export function workbookEntries(entries) {
  const workbooks = entries.filter((entry) => entry.name.toLowerCase().endsWith(".xlsx"));
  if (workbooks.length === 0) throw new Error("the zip holds no .xlsx");
  return workbooks.map((entry) => ({ name: path.basename(entry.name), entryName: entry.name, bytes: entry.bytes }));
}

/** A zip of the entries, each deflated, with no timestamps beyond a fixed date, so the same entries give the same bytes. */
export function writeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  // 1 January 2026, 00:00, in MS-DOS date and time form.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const { name, bytes } of entries) {
    const nameBytes = Buffer.from(name, "utf8");
    const data = zlib.deflateRawSync(bytes);
    const crc = zlib.crc32(bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_FILE_HEADER, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(DEFLATE, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    locals.push(local, nameBytes, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_DIRECTORY_HEADER, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(DEFLATE, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(bytes.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const centralDirectory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END_OF_CENTRAL_DIRECTORY, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDirectory, end]);
}

/** The package's entries with each saved workbook in place of the one it was opened from. savedByName maps a workbook's file name to its saved bytes. */
export function packageWithSaves(entries, savedByName) {
  return entries.map((entry) => {
    const saved = savedByName.get(path.basename(entry.name));
    return saved && entry.name.toLowerCase().endsWith(".xlsx") ? { name: entry.name, bytes: saved } : entry;
  });
}
