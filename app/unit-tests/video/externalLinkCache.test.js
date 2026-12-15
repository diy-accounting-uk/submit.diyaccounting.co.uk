// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/externalLinkCache.test.js
//
// A workbook served to Collabora carries its links' cached values from the package's workbooks as
// last saved, because Collabora cannot load a linked workbook from inside its jail.

import { describe, test, expect } from "vitest";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import { readZipEntries, writeZip } from "../../../scripts/lib/video/packageZip.js";
import { refreshExternalLinks, workbookCellValues } from "../../../scripts/lib/video/externalLinkCache.js";
import { createSheetHost } from "../../../scripts/lib/video/sheetHost.js";

const WORKBOOK_RELS = (sheets) =>
  `<Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`;
const WORKBOOK_XML = (sheets) =>
  `<workbook><sheets>${sheets.map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`;

function salesWorkbook(productB) {
  return writeZip([
    { name: "xl/workbook.xml", bytes: Buffer.from(WORKBOOK_XML(["Apr", "May"])) },
    { name: "xl/_rels/workbook.xml.rels", bytes: Buffer.from(WORKBOOK_RELS(["Apr", "May"])) },
    { name: "xl/sharedStrings.xml", bytes: Buffer.from("<sst><si><t>Wine &amp; cheese</t></si></sst>") },
    {
      name: "xl/worksheets/sheet1.xml",
      bytes: Buffer.from(
        `<worksheet><sheetData><row r="1"><c r="P1"><f>SUM(P5:P300)</f><v>7800</v></c><c r="Q1"><v>${productB}</v></c><c r="R1" t="s"><v>0</v></c></row></sheetData></worksheet>`,
      ),
    },
    {
      name: "xl/worksheets/sheet2.xml",
      bytes: Buffer.from(`<worksheet><sheetData><row r="1"><c r="Q1"><v>600</v></c></row></sheetData></worksheet>`),
    },
  ]);
}

function accountsWorkbook(cachedQ1) {
  return writeZip([
    { name: "xl/workbook.xml", bytes: Buffer.from(WORKBOOK_XML(["Profit & Loss Account"])) },
    { name: "xl/_rels/workbook.xml.rels", bytes: Buffer.from(WORKBOOK_RELS(["Profit & Loss Account"])) },
    {
      name: "xl/worksheets/sheet1.xml",
      bytes: Buffer.from(
        `<worksheet><sheetData><row r="6"><c r="C6"><f>[1]Apr!$Q$1</f><v>${cachedQ1}</v></c></row></sheetData></worksheet>`,
      ),
    },
    {
      name: "xl/externalLinks/externalLink1.xml",
      bytes: Buffer.from(
        `<externalLink><externalBook r:id="rId1"><sheetNames><sheetName val="Apr"/><sheetName val="May"/></sheetNames><sheetDataSet>` +
          `<sheetData sheetId="0"><row r="1"><cell r="P1"><v>7800</v></cell><cell r="Q1"><v>${cachedQ1}</v></cell><cell r="R1" t="str"><v>old</v></cell></row></sheetData>` +
          `<sheetData sheetId="1"><row r="1"><cell r="Q1"><v>1</v></cell></row></sheetData></sheetDataSet></externalBook></externalLink>`,
      ),
    },
    {
      name: "xl/externalLinks/_rels/externalLink1.xml.rels",
      bytes: Buffer.from(`<Relationships><Relationship Id="rId1" Target="Sales.xlsx" TargetMode="External"/></Relationships>`),
    },
  ]);
}

function linkCache(workbookBytes) {
  const entry = readZipEntries(workbookBytes).find((each) => each.name === "xl/externalLinks/externalLink1.xml");
  return entry.bytes.toString("utf8");
}

describe("workbookCellValues", () => {
  test("reads numbers, formula results and shared strings by sheet name", () => {
    const sheets = workbookCellValues(salesWorkbook(1100));
    expect(sheets.get("Apr").get("P1")).toEqual({ number: "7800" });
    expect(sheets.get("Apr").get("Q1")).toEqual({ number: "1100" });
    expect(sheets.get("Apr").get("R1")).toEqual({ string: "Wine & cheese" });
    expect(sheets.get("May").get("Q1")).toEqual({ number: "600" });
  });
});

describe("refreshExternalLinks", () => {
  test("sets each linked cell's cached value from the linked workbook, sheet by sheet", () => {
    const cache = linkCache(refreshExternalLinks(accountsWorkbook(950), new Map([["Sales.xlsx", salesWorkbook(1100)]])));
    expect(cache).toContain(
      '<sheetData sheetId="0"><row r="1"><cell r="P1"><v>7800</v></cell><cell r="Q1"><v>1100</v></cell><cell r="R1" t="str"><v>Wine &amp; cheese</v></cell></row></sheetData>',
    );
    expect(cache).toContain('<sheetData sheetId="1"><row r="1"><cell r="Q1"><v>600</v></cell></row></sheetData>');
  });

  test("a link to a workbook the package does not hold keeps its cache", () => {
    const workbook = accountsWorkbook(950);
    expect(refreshExternalLinks(workbook, new Map([["Purchases.xlsx", salesWorkbook(1100)]]))).toBe(workbook);
  });

  test("a workbook with no external links comes back as it was", () => {
    const workbook = salesWorkbook(1100);
    expect(refreshExternalLinks(workbook, new Map([["Sales.xlsx", workbook]]))).toBe(workbook);
  });
});

describe("the sheet host", () => {
  test("opens a linked workbook with the figures of a workbook saved before it", async () => {
    const workbooks = [
      { name: "Financialaccounts.xlsx", bytes: accountsWorkbook(950) },
      { name: "Sales.xlsx", bytes: salesWorkbook(950) },
    ];
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-host-"));
    const host = createSheetHost({
      entries: workbooks,
      workbooks,
      editUrl: "http://cool/edit?",
      wopiBase: "http://host",
      savedPackagePath: path.join(dir, "package.zip"),
    });
    const server = http.createServer(host.handle);
    await new Promise((resolve) => server.listen(0, resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      await fetch(`${base}/wopi/files/1-1/contents`, { method: "POST", body: salesWorkbook(1100) });
      const info = await (await fetch(`${base}/wopi/files/0-2`)).json();
      const opened = Buffer.from(await (await fetch(`${base}/wopi/files/0-2/contents`)).arrayBuffer());
      expect(info.Size).toBe(opened.length);
      expect(linkCache(opened)).toContain('<cell r="Q1"><v>1100</v></cell>');
    } finally {
      server.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
