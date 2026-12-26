// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/shownNotes.test.js
//
// What the recorder keeps off the sheet: a cell note saved as always shown, and the boxes that the
// editor opens beside the cursor.

import { afterEach, describe, expect, test, vi } from "vitest";
import fs from "fs";
import { Window } from "happy-dom";
import { prepareWorkbook } from "../../../scripts/lib/video/collabora.js";
import { readZipEntries, workbookEntries, writeZip } from "../../../scripts/lib/video/packageZip.js";
import { createSheetHost } from "../../../scripts/lib/video/sheetHost.js";
import { closeShownNotes } from "../../../scripts/lib/video/shownNotes.js";

const shape = (type, visibility, shown) =>
  `<v:shape id="s1" style='position:absolute;\n  visibility:${visibility}'><x:ClientData ObjectType="${type}"><x:Row>30</x:Row>${shown ? "<x:Visible/>" : ""}</x:ClientData></v:shape>`;
const workbook = (drawing) =>
  writeZip([
    { name: "xl/workbook.xml", bytes: Buffer.from("<workbook/>") },
    { name: "xl/drawings/vmlDrawing1.vml", bytes: Buffer.from(drawing) },
  ]);
const drawingOf = (bytes) =>
  readZipEntries(bytes)
    .find(({ name }) => name.endsWith(".vml"))
    .bytes.toString("utf8");

describe("closeShownNotes", () => {
  test("closes a note saved as shown and leaves a button of the sheet as it is", () => {
    const button = shape("Button", "visible", true);
    const closed = drawingOf(closeShownNotes(workbook(`<xml>${shape("Note", "visible", true)}${button}</xml>`)));
    expect(closed).toBe(`<xml>${shape("Note", "hidden", false)}${button}</xml>`);
  });

  test("gives back the same bytes when no note is shown, and for a file that is no zip", () => {
    const quiet = workbook(`<xml>${shape("Note", "hidden", false)}</xml>`);
    expect(closeShownNotes(quiet)).toBe(quiet);
    const text = Buffer.from("not a zip");
    expect(closeShownNotes(text)).toBe(text);
  });

  test("the sheet host opens the Company accounts workbook with no note shown, and keeps the package's own copy", async () => {
    const entries = readZipEntries(fs.readFileSync("videos/fixtures/ladder/L7/Company.zip"));
    const workbooks = workbookEntries(entries).filter(({ name }) => name === "Financialaccounts.xlsx");
    const host = createSheetHost({ entries, workbooks, editUrl: "http://cool/edit?", wopiBase: "http://host" });
    const served = await new Promise((resolve, reject) => {
      host.handle({ url: "/wopi/files/0-1/contents", method: "GET" }, { setHeader: () => {}, end: resolve }).catch(reject);
    });
    expect(drawingOf(workbooks[0].bytes)).toContain("<x:Visible/>");
    expect(drawingOf(served)).toContain('ObjectType="Note"');
    expect(drawingOf(served)).not.toMatch(/<x:Visible|visibility:visible/);
  });
});

describe("prepareWorkbook", () => {
  afterEach(() => vi.unstubAllGlobals());

  test.each(["input-help", "cool-annotation"])("hides a %s box that opens after it has run", async (className) => {
    const window = new Window();
    window.app = { map: { sendUnoCommand: () => {} } };
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", window.document);
    vi.stubGlobal("MutationObserver", window.MutationObserver);
    await prepareWorkbook({ evaluate: async (run, argument) => run(argument), waitForTimeout: async () => {} });

    const [box, cell] = [className, "cell"].map((name) => {
      const element = window.document.createElement("div");
      element.className = name;
      window.document.body.append(element);
      return element;
    });
    await window.happyDOM.waitUntilComplete();
    expect(box.style.display).toBe("none");
    expect(cell.style.display).toBe("");
  });
});
