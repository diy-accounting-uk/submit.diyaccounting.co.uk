// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @vitest-environment happy-dom

// web/unit-tests/field-detail.test.js

import { describe, test, expect } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  CT600_FORM_FIELDS,
  DONATIONS_PAID_FIELD,
  CT600_BOX_ROWS,
  LOAN_ROW_FIELDS,
  PAGE_QUESTION_FIELDS,
  REPAYMENT_ROW_FIELDS,
} from "../public/lib/ct600-fields.js";
import {
  ACCOUNTS_TEXT_FIELDS,
  BALANCE_SHEET_FIELDS,
  FIXED_ASSET_CLASSES,
  FIXED_ASSET_FIELDS,
  MICRO_BALANCE_SHEET_FIELDS,
  MICRO_PROFIT_AND_LOSS_FIELDS,
  MICRO_STATEMENT_FIELD,
  PROFIT_AND_LOSS_FIELDS,
  STATEMENT_FIELDS,
  noteSheetCell,
} from "../public/lib/company-accounts-fields.js";
import {
  labelWithReference,
  noteOf,
  parseSheetCells,
  referenceText,
  sourceDisclosure,
  sourceImagePath,
  sourceLinkOf,
  sourceLinksOf,
} from "../public/lib/field-detail.js";

const FIELDS = [
  ...CT600_FORM_FIELDS,
  DONATIONS_PAID_FIELD,
  ...MICRO_PROFIT_AND_LOSS_FIELDS,
  ...MICRO_BALANCE_SHEET_FIELDS,
  ...PROFIT_AND_LOSS_FIELDS,
  ...BALANCE_SHEET_FIELDS,
  ...FIXED_ASSET_CLASSES,
  ...FIXED_ASSET_FIELDS,
  ...STATEMENT_FIELDS,
  MICRO_STATEMENT_FIELD,
  ...ACCOUNTS_TEXT_FIELDS,
  ...LOAN_ROW_FIELDS,
  ...REPAYMENT_ROW_FIELDS,
  ...PAGE_QUESTION_FIELDS,
];

describe("the reference, the note and the spreadsheet disclosure of a field", () => {
  test.each(FIELDS.map((field) => [field.id, field]))(
    "%s has a reference, a label led by it and a source link, or neither",
    (id, field) => {
      expect(labelWithReference(field)).toContain(field.label);
      if (field.box === undefined && field.reference === undefined) {
        expect(labelWithReference(field)).toBe(field.label);
        expect(sourceLinkOf(field)).toBeNull();
        return;
      }
      expect(referenceText(field)).toMatch(/\S/);
      expect(sourceLinkOf(field)?.href).toMatch(/^https:\/\//);
    },
  );

  test("references read as the format's items, the Act's sections, the CT600A's boxes and the return's boxes", () => {
    const line = (list, id) => list.find((field) => field.id === id);
    expect(labelWithReference(line(BALANCE_SHEET_FIELDS, "stocks"))).toBe("Stocks (Balance sheet item C.I)");
    expect(labelWithReference(line(PROFIT_AND_LOSS_FIELDS, "turnover"))).toBe("Turnover (Profit and loss item 1)");
    expect(labelWithReference(line(MICRO_PROFIT_AND_LOSS_FIELDS, "otherCharges"))).toBe("Other charges (Profit and loss item F)");
    expect(referenceText(line(LOAN_ROW_FIELDS, "Amount"))).toBe("CT600A A10");
    expect(referenceText(line(ACCOUNTS_TEXT_FIELDS, "averageEmployees"))).toBe("Companies Act section 411");
    expect(referenceText(line(CT600_FORM_FIELDS, "lossCarriedBack"))).toBe("Boxes 275 and 280");
    expect(referenceText({ id: "tradeOutsideUk", reference: "Box 780 or 790" })).toBe("Box 780 or 790");
    expect(labelWithReference(line(CT600_FORM_FIELDS, "tradeName"))).toBe("Trade name");
    expect(referenceText({ id: "turnover", box: 145 })).toBe("Box 145");
    expect(() => referenceText({ id: "unknown", reference: "Somewhere else" })).toThrow("unknown");
  });

  test("a label that already names its box, in English or in Welsh, does not name it again", () => {
    expect(labelWithReference({ box: 3, label: "Tax reference (box 3)" })).toBe("Tax reference (box 3)");
    expect(labelWithReference({ box: 3, label: "Cyfeirnod treth (blwch 3)" })).toBe("Cyfeirnod treth (blwch 3)");
    expect(labelWithReference({ box: 160, label: "Trading losses brought forward" })).toBe("Trading losses brought forward (box 160)");
  });

  test("a sheetCell reads as its cells, with each sign, on one sheet or several", () => {
    expect(parseSheetCells("Financialaccounts.xlsx!PubP&L!F16+F44-E43")).toEqual([
      { sign: "+", file: "Financialaccounts.xlsx", sheet: "PubP&L", cell: "F16" },
      { sign: "+", file: "Financialaccounts.xlsx", sheet: "PubP&L", cell: "F44" },
      { sign: "-", file: "Financialaccounts.xlsx", sheet: "PubP&L", cell: "E43" },
    ]);
    expect(
      parseSheetCells("Financialaccounts.xlsx!PubBalSht!E29-Financialaccounts.xlsx!OpenAccounts!E30").map(({ sheet }) => sheet),
    ).toEqual(["PubBalSht", "OpenAccounts"]);
    expect(() => parseSheetCells("F9")).toThrow("Not a sheetCell");
    expect(sourceImagePath({ sheet: "PubP&L", cell: "F9" })).toBe("/images/ct600-sources/PubPandL-F9.webp");
  });

  test("a field whose term comes from HMRC's API documentation links to HMRC's description of it", () => {
    const termSource = "https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/individual-losses-api/7.0";
    expect(sourceLinkOf({ id: "terminalLosses", termSource })).toEqual({ href: termSource, text: "HMRC's description of this field" });
  });

  test("the note ends with its source link, and the disclosure is closed with the cells, the label and a picture of each cell", () => {
    const field = MICRO_PROFIT_AND_LOSS_FIELDS.find(({ id }) => id === "otherCharges");
    const note = noteOf(field, "microCurrentOtherCharges");
    expect(note.id).toBe("microCurrentOtherCharges-hint");
    expect(note.querySelector("a").getAttribute("href")).toBe(field.termSource);
    const disclosure = sourceDisclosure(field, { id: "microCurrentOtherCharges" });
    expect(disclosure.hasAttribute("open")).toBe(false);
    expect(disclosure.querySelector("summary").textContent).toBe("In DIY Accounting's spreadsheets");
    expect(disclosure.querySelector("dl").textContent).toContain(
      "PubP&L!F44 − PubP&L!E43 − MnthP&L!B18 − MnthP&L!B19 − MnthP&L!B20 (worked from these cells)",
    );
    expect(disclosure.querySelector(".field-source__note").textContent).toBe(field.source.differenceNote);
    expect([...disclosure.querySelectorAll("img")].map((image) => image.getAttribute("src"))).toHaveLength(5);
  });

  test("a hint with no full stop of its own is a sentence before the source link", () => {
    const linked = FIELDS.filter((field) => field.hint && sourceLinksOf(field).length > 0);
    const bare = linked.find(({ hint }) => hint === "For example, £600 or £1,200");
    expect(noteOf(bare).textContent).toMatch(/^For example, £600 or £1,200\. \S/);
    const sentence = linked.find(({ hint }) => hint.endsWith("."));
    expect(noteOf(sentence).textContent.startsWith(`${sentence.hint} `)).toBe(true);
  });

  test("a hint writes an amount in thousands with its pound sign", () => {
    const bare = FIELDS.filter(({ hint }) => /(?<![£\d,.])\d{1,3}(?:,\d{3})+/.test(hint ?? "")).map(({ id }) => id);
    expect(bare).toEqual([]);
  });

  test("a field the spreadsheets do not hold says so in its disclosure", () => {
    const rate = LOAN_ROW_FIELDS.find(({ id }) => id === "Rate");
    expect(sourceDisclosure(rate, { id: "loanRate1" }).textContent).toContain("The spreadsheets have no cell for this.");
  });

  test("every picture a disclosure shows is a file in the site, fixed asset note cells included", () => {
    const disclosures = [...CT600_BOX_ROWS.filter((row) => row.source), ...FIELDS].map((field) => sourceDisclosure(field, { id: "x" }));
    const sources = disclosures.flatMap((disclosure) => [...disclosure.querySelectorAll("img")].map((image) => image.getAttribute("src")));
    expect(sources.length).toBeGreaterThan(90);
    for (const src of sources) expect(existsSync(join(process.cwd(), "web/public", src)), src).toBe(true);
    const [{ sheet, cell }] = parseSheetCells(noteSheetCell("plantMachinery", "additions"));
    expect(sourceImagePath({ sheet, cell })).toBe("/images/ct600-sources/PubNotes-C9.webp");
    expect(sourceImagePath({ sheet: "PubNotes", cell: "Z99" })).toBeNull();
  });

  test("separate cells read as a list, not a sum", () => {
    const directors = ACCOUNTS_TEXT_FIELDS.find(({ id }) => id === "directors");
    const disclosure = sourceDisclosure(directors, { id: "directors" });
    expect(disclosure.querySelector("dl").textContent).toContain("E5, E6");
    expect(disclosure.querySelector("dl").textContent).not.toContain("worked from these cells");
  });
});
