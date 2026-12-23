// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/vat-box-labels.test.js

import { describe, test, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as library from "@diy-accounting-uk/diya-gl";
import { VAT_BOXES, vatBoxDecimals, vatBoxFigure, vatBoxPounds } from "../public/lib/vat-box-labels.js";
import { VAT_BOX_FIELDS } from "../public/lib/vat-fields.js";

const read = (page) => fs.readFileSync(path.join(process.cwd(), "web/public", page), "utf8");
const labels = VAT_BOXES.map(({ label }) => label);

// The text of the label of each box on a page of the form, with its box number from beside it.
function formLabels(html) {
  return VAT_BOXES.map(({ field }) => {
    const [, number, label] = new RegExp(
      `<span[^>]*class="vat-box-number"[^>]*>([^<]*)</span>\\s*<label for="${field}"[^>]*>([^<]*)</label\\s*>`,
    ).exec(html);
    return { number, label: label.replace(/\s+/g, " ") };
  });
}

describe("the labels of the nine VAT boxes", () => {
  test("name boxes 1 to 9 in order, with no box number inside a label", () => {
    expect(VAT_BOXES.map(({ box }) => box)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(labels).toEqual([
      "VAT due in the period on sales and other outputs",
      "VAT due in the period on acquisitions of goods made in Northern Ireland from EU member states",
      "Total VAT due",
      "VAT reclaimed in the period on purchases and other inputs (including acquisitions from the EU)",
      "Net VAT to pay to HMRC or reclaim",
      "Total value of sales and all other outputs excluding any VAT",
      "Total value of purchases and all other inputs excluding any VAT",
      "Total value of all supplies of goods and related costs, excluding any VAT, to EU member states",
      "Total value of all acquisitions of goods and related costs, excluding any VAT, from EU member states",
    ]);
  });

  test("are the words of the VAT form, with the box number beside each", () => {
    expect(formLabels(read("hmrc/vat/submitVat.html"))).toEqual(VAT_BOXES.map(({ box, label }) => ({ number: `Box ${box}`, label })));
  });

  test("are the words of the Welsh VAT form in Welsh", () => {
    const scope = {};
    new Function("window", read("lib/welsh-text.js"))(scope);
    const welsh = VAT_BOXES.map(({ box }) => ({ number: `Blwch ${box}`, label: scope.WELSH_TEXT[`vat.box-${box}`] }));
    expect(formLabels(read("cy/hmrc/vat/submitVat.html"))).toEqual(welsh);
  });

  test("are the words of the form's box table, beside the workbook's own words", () => {
    expect(VAT_BOX_FIELDS.map(({ label }) => label)).toEqual(labels);
    expect(VAT_BOX_FIELDS[0].source.workbookLabel).toBe("VAT due on sales");
  });

  test("are the words of the assistant's review card and of the help page's table of the boxes", () => {
    const card = fs.readFileSync(path.join(process.cwd(), "mcp/lib/vat-review-card.html"), "utf8");
    const help = read("help.html");
    for (const { box, label } of VAT_BOXES) {
      expect(card).toContain(`["box${box}", "${label}", ${vatBoxDecimals(box)}]`);
      expect(help).toMatch(new RegExp(`<td class="cell-figure">${box}</td>\\s*<td>\\s*${label.replace(/[()]/g, "\\$&")}`));
    }
  });

  test.runIf(library.VAT_RETURN_BOXES)(
    "and formats equal the diya-gl library's list (runs once the pinned version exports VAT_RETURN_BOXES)",
    () => {
      const ours = VAT_BOXES.map(({ box, label }) => ({ box, label, wholePounds: vatBoxDecimals(box) === 0 }));
      expect(library.VAT_RETURN_BOXES.map(({ box, label, wholePounds }) => ({ box, label, wholePounds }))).toEqual(ours);
    },
  );
});

describe("the figure of a VAT box", () => {
  test("has commas, with pence in boxes 1 to 5 and none in boxes 6 to 9", () => {
    for (const box of [1, 2, 3, 4, 5]) expect(vatBoxPounds(box, 3690)).toBe("£3,690.00");
    for (const box of [6, 7, 8, 9]) expect(vatBoxPounds(box, "21092")).toBe("£21,092");
    expect(vatBoxFigure(1, 1234567.5)).toBe("1,234,567.50");
    expect(vatBoxPounds(2, 0)).toBe("£0.00");
    expect(vatBoxPounds(1, -1200)).toBe("-£1,200.00");
  });
});
