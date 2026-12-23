// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/collaboraSheet.test.js
//
// The pure parts of the Collabora sheet scene actions: how a scene script's cell name becomes
// Collabora's reference, which zoom steps exist, and that a sheetType step sends its characters
// and key over the document socket and never through the page keyboard.

import { describe, test, expect, vi } from "vitest";

vi.mock("../../../scripts/lib/video/overlay.js", () => ({
  pointTo: vi.fn(async () => {}),
  highlight: vi.fn(async () => {}),
  typeChar: vi.fn(async () => {}),
}));

import { libreOfficeReference, zoomStepFor, firstRowCells } from "../../../scripts/lib/video/collabora.js";
import { groupFor } from "../../../scripts/lib/video/pacing.js";
import { validateScript } from "../../../scripts/lib/video/scriptSchema.js";
import { executeAction } from "../../../scripts/lib/video/actions.js";
import * as overlay from "../../../scripts/lib/video/overlay.js";
import fs from "fs";

describe("firstRowCells", () => {
  test("names row 1 of each column on the sheet", () => {
    expect(firstRowCells("PurchasesApr", ["C", "D", "F"])).toEqual(["$PurchasesApr.C1", "$PurchasesApr.D1", "$PurchasesApr.F1"]);
  });

  test("refuses a column that is not letters", () => {
    expect(() => firstRowCells("PurchasesApr", ["C1"])).toThrow(/column letter/);
  });
});

describe("libreOfficeReference", () => {
  test("a one-word sheet name takes a leading dollar", () => {
    expect(libreOfficeReference("SalesApr!A4")).toBe("$SalesApr.A4");
  });

  test("a sheet name with spaces and an ampersand is quoted", () => {
    expect(libreOfficeReference("Profit & Loss Acc!C24")).toBe("$'Profit & Loss Acc'.C24");
  });

  test("a quote inside a sheet name is doubled", () => {
    expect(libreOfficeReference("Sam's sheet!B2")).toBe("$'Sam''s sheet'.B2");
  });

  test("a reference without a sheet fails", () => {
    expect(() => libreOfficeReference("A4")).toThrow(/needs a sheet and a cell/);
  });

  test("a reference whose cell is not a cell fails", () => {
    expect(() => libreOfficeReference("SalesApr!total")).toThrow(/no cell like A4/);
  });
});

describe("zoomStepFor", () => {
  test("100 percent is step 10 and 150 percent is step 12", () => {
    expect(zoomStepFor(100)).toBe(10);
    expect(zoomStepFor(150)).toBe(12);
  });

  test("a percentage Collabora does not offer fails", () => {
    expect(() => zoomStepFor(130)).toThrow(/no 130% zoom/);
  });
});

describe("sheet actions in the scene script", () => {
  test("the sheet actions are paced like a click, or not at all when they only set up", () => {
    expect(groupFor("sheetCell")).toBe(2);
    expect(groupFor("sheetType")).toBe(2);
    expect(groupFor("sheetPoint")).toBe(2);
    expect(groupFor("sheetPrepare")).toBeNull();
    expect(groupFor("sheetZoom")).toBeNull();
    expect(groupFor("sheetHideColumns")).toBeNull();
    expect(groupFor("sheetWidenColumns")).toBeNull();
  });

  test("a sheetWidenColumns step names a sheet, column letters and a width in millimetres", () => {
    const script = JSON.parse(fs.readFileSync("videos/accounting-spreadsheet-profit.json", "utf8"));
    const withStep = (step) => ({ ...script, scenes: [{ id: "setup", chapter: "Setup", offCamera: true, steps: [step] }] });
    expect(() =>
      validateScript(withStep({ action: "sheetWidenColumns", sheet: "Boardmeeting", columns: ["F"], widthMm: 55 })),
    ).not.toThrow();
    expect(() => validateScript(withStep({ action: "sheetWidenColumns", sheet: "Boardmeeting", columns: ["f"], widthMm: 55 }))).toThrow(
      /columns/,
    );
    expect(() => validateScript(withStep({ action: "sheetWidenColumns", sheet: "Boardmeeting", columns: ["F"] }))).toThrow(/widthMm/);
    expect(() => validateScript(withStep({ action: "sheetWidenColumns", sheet: "Boardmeeting", columns: ["F"], widthMm: 0 }))).toThrow(
      /widthMm/,
    );
  });

  test("sheetWidenColumns sets the width of the column the cursor is in, in hundredths of a millimetre", async () => {
    const sent = [];
    const page = {
      waitForTimeout: vi.fn(async () => {}),
      waitForFunction: vi.fn(async () => {}),
      evaluate: vi.fn(async (fn, arg) => {
        globalThis.window = { app: { map: { sendUnoCommand: (command, args) => sent.push([command, args]) } } };
        try {
          return fn(arg);
        } finally {
          delete globalThis.window;
        }
      }),
    };
    await executeAction(
      page,
      { action: "sheetWidenColumns", sheet: "Boardmeeting", columns: ["F"], widthMm: 55 },
      { sceneId: "dividend", stepIndex: 0 },
    );
    expect(sent).toEqual([
      [".uno:GoToCell", { ToPoint: { type: "string", value: "$Boardmeeting.F1" } }],
      [".uno:ColumnWidth", { ColumnWidth: { type: "unsigned short", value: 5500 } }],
    ]);
  });

  test("sheetFormatAmounts selects the block and shows it as amounts with two decimal places", async () => {
    const sent = [];
    const page = {
      waitForTimeout: vi.fn(async () => {}),
      waitForFunction: vi.fn(async () => {}),
      evaluate: vi.fn(async (fn, arg) => {
        globalThis.window = { app: { map: { sendUnoCommand: (command, args) => sent.push([command, args]) } } };
        try {
          return fn(arg);
        } finally {
          delete globalThis.window;
        }
      }),
    };
    await executeAction(page, { action: "sheetFormatAmounts", cells: "PurchasesApr!F5:F40" }, { sceneId: "setup", stepIndex: 0 });
    expect(sent).toEqual([
      [".uno:GoToCell", { ToPoint: { type: "string", value: "$PurchasesApr.F5:F40" } }],
      [".uno:NumberFormatDecimal", undefined],
    ]);
  });

  test("a sheetFormatAmounts step names a block of cells", () => {
    const script = JSON.parse(fs.readFileSync("videos/accounting-spreadsheet-profit.json", "utf8"));
    const withStep = (step) => ({ ...script, scenes: [{ id: "setup", chapter: "Setup", offCamera: true, steps: [step] }] });
    expect(() => validateScript(withStep({ action: "sheetFormatAmounts", cells: "PurchasesApr!F5:F40" }))).not.toThrow();
    expect(() => validateScript(withStep({ action: "sheetFormatAmounts", cells: "PurchasesApr!F5" }))).toThrow(/cells/);
    expect(() => validateScript(withStep({ action: "sheetFormatAmounts" }))).toThrow(/cells/);
  });

  test("a sheetHideColumns step names a sheet and column letters", () => {
    const script = JSON.parse(fs.readFileSync("videos/accounting-spreadsheet-profit.json", "utf8"));
    const withStep = (step) => ({ ...script, scenes: [{ id: "setup", chapter: "Setup", offCamera: true, steps: [step] }] });
    expect(() => validateScript(withStep({ action: "sheetHideColumns", sheet: "PurchasesApr", columns: ["C", "D", "F"] }))).not.toThrow();
    expect(() => validateScript(withStep({ action: "sheetHideColumns", sheet: "PurchasesApr", columns: ["c"] }))).toThrow(/columns/);
    expect(() => validateScript(withStep({ action: "sheetHideColumns", sheet: "PurchasesApr", columns: [] }))).toThrow(/columns/);
  });

  test("the accounting spreadsheet script validates", () => {
    const script = JSON.parse(fs.readFileSync("videos/accounting-spreadsheet-profit.json", "utf8"));
    expect(() => validateScript(script)).not.toThrow();
  });
});

describe("sheetType", () => {
  function fakePage() {
    const sent = [];
    return {
      sent,
      keyboard: { type: vi.fn(), press: vi.fn() },
      waitForTimeout: vi.fn(async () => {}),
      waitForFunction: vi.fn(async (fn, arg) => sent.push(`wait for a cell other than ${arg}`)),
      evaluate: vi.fn(async (fn, arg) => {
        globalThis.window = { app: { socket: { sendMessage: (m) => sent.push(m) }, calc: {} } };
        try {
          const source = fn.toString();
          if (source.includes("cellCursorRectangle")) return { left: 10, top: 20, width: 100, height: 20 };
          if (source.includes("pos_window-input-address")) return "F5";
          return fn(arg);
        } finally {
          delete globalThis.window;
        }
      }),
    };
  }
  const ctx = { sceneId: "april", stepIndex: 1, values: {}, now: new Date(), pacing: { perCharMs: 0 }, onTargetRect: null };

  test("types each character, refuses the offered completion, and presses the key, all through the document socket", async () => {
    const page = fakePage();
    await executeAction(page, { action: "sheetType", text: "a/b", then: "Tab" }, ctx);
    const text = page.sent.filter((m) => m.startsWith("textinput")).map((m) => decodeURIComponent(m.split("text=")[1]));
    expect(text).toEqual(["a", "/", "b"]);
    expect(page.sent.filter((m) => m.startsWith("key type=input"))).toEqual([
      "key type=input char=0 key=1286",
      "key type=input char=9 key=1282",
    ]);
    expect(page.keyboard.type).not.toHaveBeenCalled();
    expect(page.keyboard.press).not.toHaveBeenCalled();
  });

  test("a slow browser round trip comes out of the per-character wait", async () => {
    const page = fakePage();
    const roundTripMs = 70;
    const evaluate = page.evaluate;
    const typedAt = [];
    overlay.typeChar.mockImplementation(async () => {
      typedAt.push(Date.now());
      await new Promise((resolve) => setTimeout(resolve, roundTripMs));
    });
    page.evaluate = vi.fn(async (fn, arg) => {
      if (fn.toString().includes("textinput")) await new Promise((resolve) => setTimeout(resolve, roundTripMs));
      return evaluate(fn, arg);
    });
    const perCharMs = 100;
    await executeAction(page, { action: "sheetType", text: "abcdef" }, { ...ctx, pacing: { perCharMs } });
    const gaps = typedAt.slice(1).map((t, i) => t - typedAt[i]);
    const meanGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    expect(gaps).toHaveLength(5);
    expect(Math.abs(meanGap - perCharMs)).toBeLessThan(25);
    overlay.typeChar.mockImplementation(async () => {});
  });

  test("empty text presses the key alone", async () => {
    const page = fakePage();
    await executeAction(page, { action: "sheetType", text: "", then: "Enter" }, ctx);
    expect(page.sent.filter((m) => m.startsWith("textinput"))).toEqual([]);
    expect(page.sent.filter((m) => m.startsWith("key type=input"))).toEqual(["key type=input char=13 key=1280"]);
  });

  test("the step ends once the cursor has left the cell the key was pressed in", async () => {
    const page = fakePage();
    await executeAction(page, { action: "sheetType", text: "s", then: "Tab" }, ctx);
    expect(page.sent.slice(-2)).toEqual(["key type=up char=0 key=1282", "wait for a cell other than F5"]);
  });

  test("a step with no key does not wait for the cursor", async () => {
    const page = fakePage();
    await executeAction(page, { action: "sheetType", text: "s" }, ctx);
    expect(page.waitForFunction).not.toHaveBeenCalled();
  });

  test("points the overlay at the middle of the cell", async () => {
    const page = fakePage();
    await executeAction(page, { action: "sheetType", text: "", then: "Tab" }, ctx);
    expect(overlay.pointTo).toHaveBeenCalledWith(page, 60, 30);
  });
});
