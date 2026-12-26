// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// vat-tools.test.js -- derive_vat_return over the two example company
// books: every quarter the tool answers equals the engine's own VATQtr form
// for that period end, box by box, the attributed lines add up to the boxes,
// and the refusals name what is wrong.

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { calculatedResultsFor } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";
import { interfaceRows, isoFromSerial } from "@diy-accounting-uk/diya-gl/dist/app/lib/derivations/vat-return.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";

import { createSession, openBook } from "../lib/book-tools.js";
import { notCoveredQuestion, questionFields, rangeText } from "../lib/vat-questions.js";
import { deriveVatReturn } from "../lib/vat-tools.js";
import { TOOLS } from "../lib/server.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");

const EXAMPLES = [
  { name: "BrickWork Pro Ltd", dir: "brickwork-pro-ltd-vat", vrn: "376543219", straddling: 0 },
  { name: "Precision Code Ltd", dir: "precision-code-ltd-full", vrn: "123456789", straddling: 10 },
];

const pence = (value) => Math.round(value * 100) / 100;

async function engineResults(session) {
  return calculatedResultsFor(session.book, session.lines, await loadTaxDataForBook(session.book));
}

// The four quarters the package's VATQtr1 to VATQtr4 forms are filled for,
// and the fifth that reaches past the year end into the straddling rows.
function quarterForms(results) {
  const forms = [];
  for (let q = 1; q <= 5; q++) {
    const form = results[`Vatreturns.xlsx!VATQtr${q}`];
    forms.push({ q, periodEnd: isoFromSerial(form.G5), dueDate: isoFromSerial(form.G7), form });
  }
  return forms;
}

describe("derive_vat_return", () => {
  for (const example of EXAMPLES) {
    describe(example.name, () => {
      let session;
      let results;
      beforeAll(async () => {
        session = createSession();
        await openBook(session, { path: join(FIXTURES, example.dir) });
        results = await engineResults(session);
      });

      it("answers the five quarters the package's return forms are filled for, box by box, as the workbook's boxes", async () => {
        for (const { periodEnd, form } of quarterForms(results)) {
          const answer = await deriveVatReturn(session, { periodEnd });
          expect(answer.periodEnd).toBe(periodEnd);
          expect(answer).not.toHaveProperty("dueDate");
          expect(answer.workbookBoxes.box1).toBe(pence(form.G9));
          expect(answer.workbookBoxes.box2).toBe(0);
          expect(answer.workbookBoxes.box3).toBe(pence(form.G13));
          expect(answer.workbookBoxes.box4).toBe(pence(form.G15));
          expect(Math.abs(answer.workbookBoxes.box5 - form.G17)).toBeLessThan(0.011);
          expect(answer.workbookBoxes.box6).toBe(Math.round(form.G21));
          expect(answer.workbookBoxes.box7).toBe(Math.round(form.G23));
          expect(answer.workbookBoxes.box8).toBe(0);
          expect(answer.workbookBoxes.box9).toBe(0);
        }
      });

      it("answers every in-year month end, with the workbook's boxes equal to the interface row's quarter columns", async () => {
        const rows = interfaceRows(results, "ltd").filter((r) => r.quarter);
        expect(rows).toHaveLength(15);
        for (const row of rows) {
          const answer = await deriveVatReturn(session, { periodEnd: row.periodEnd });
          expect(answer.workbookBoxes.box1).toBe(pence(row.quarter.salesVat));
          expect(answer.workbookBoxes.box4).toBe(pence(row.quarter.purchasesVat));
          expect(answer.workbookBoxes.box6).toBe(Math.round(row.quarter.salesNet));
          expect(answer.workbookBoxes.box7).toBe(Math.round(row.quarter.purchasesNet));
          expect(answer.months).toHaveLength(3);
          expect(answer.months[2].periodEnd).toBe(row.periodEnd);
        }
      });

      it("answers the workbook's boxes for a quarter of standard-rated lines, and otherwise the boxes each line's tax code gives, naming how they differ", async () => {
        const rows = interfaceRows(results, "ltd").filter((r) => r.quarter);
        for (const row of rows) {
          const answer = await deriveVatReturn(session, { periodEnd: row.periodEnd });
          if (!answer.followsTaxCodes) {
            expect(answer.boxes).toEqual(answer.workbookBoxes);
            expect(answer.workbookDifference).toBeNull();
          } else if (JSON.stringify(answer.boxes) !== JSON.stringify(answer.workbookBoxes)) {
            expect(answer.workbookDifference).toEqual(expect.stringContaining("differ from the workbook's VAT return"));
          }
          expect(answer.hmrc.vatDueSales).toBe(answer.boxes.box1);
          expect(answer.hmrc.vatReclaimedCurrPeriod).toBe(answer.boxes.box4);
        }
      });

      it("attributes lines whose contributions add up to the boxes, and box 5 to HMRC's own check", async () => {
        const answer = await deriveVatReturn(session, { periodEnd: "2025-09-30", periodStart: "2025-07-01", periodKey: "25A2" });
        expect(answer.periodKey).toBe("25A2");
        expect(answer.periodStart).toBe("2025-07-01");
        expect(answer.vatRegistrationNumber).toBe(example.vrn);
        expect(answer.scheme).toBe("standard");
        const total = (entries) => pence(entries.reduce((sum, entry) => sum + entry.contributes, 0));
        expect(Math.abs(total(answer.lines.box1) - answer.boxes.box1)).toBeLessThan(0.02);
        expect(Math.abs(total(answer.lines.box4) - answer.boxes.box4)).toBeLessThan(0.02);
        expect(Math.abs(total(answer.lines.box6) - answer.boxes.box6)).toBeLessThan(0.51);
        expect(Math.abs(total(answer.lines.box7) - answer.boxes.box7)).toBeLessThan(0.51);
        expect(answer.lines.box1.length).toBeGreaterThan(0);
        expect(answer.lines.box4.length).toBeGreaterThan(0);
        expect(answer.hmrc.netVatDue).toBe(pence(answer.hmrc.totalVatDue - answer.hmrc.vatReclaimedCurrPeriod));
        expect(answer.hmrc.totalVatDue).toBe(pence(answer.hmrc.vatDueSales + answer.hmrc.vatDueAcquisitions));
        for (const entry of [...answer.lines.box1, ...answer.lines.box6]) {
          expect(entry.date >= "2025-07-01" && entry.date <= "2025-09-30").toBe(true);
        }
      });

      it("takes the straddling lines by their own period end", async () => {
        const straddling = session.lines.filter((l) => l["diya-gl:vatPeriodEnd"] !== undefined);
        expect(straddling).toHaveLength(example.straddling);
        // The quarter ending three months after the year end reads rows 18 to
        // 20, which only the straddling lines feed.
        const answer = await deriveVatReturn(session, { periodEnd: "2026-06-30" });
        const afterYear = straddling.filter((l) => l.sourceJournalID === "sales" && l["diya-gl:vatPeriodEnd"] > "2026-03-31");
        const key = (date, reference) => `${date} ${reference}`;
        expect(answer.lines.box1.map((l) => key(l.date, l.reference)).sort()).toEqual(
          afterYear.map((l) => key(l.postingDate, l.documentReference ?? null)).sort(),
        );
      });

      it("refuses a period end the book does not carry, and a start before the book's months", async () => {
        await expect(deriveVatReturn(session, { periodEnd: "2025-09-15" })).rejects.toThrow(/15 September 2025 is not one/);
        await expect(deriveVatReturn(session, { periodEnd: "2025-09-30", periodStart: "2025-03-01" })).rejects.toThrow(
          /months start on 1 April 2025.*The quarter that ends on 30 September 2025 starts on 1 July 2025/,
        );
        const { periodStart } = await deriveVatReturn(session, { periodEnd: "2025-09-30", periodStart: "2025-06-01" });
        expect(periodStart).toBe("2025-06-01");
        await expect(deriveVatReturn(session, { periodEnd: "2025-03-31" })).rejects.toThrow(
          /earliest quarter this book answers ends 2025-04-30/,
        );
        await expect(deriveVatReturn(session, {})).rejects.toThrow(/requires periodEnd/);
      });
    });
  }

  it("counts a first VAT period from its own start date, and says the Cash Accounting Scheme's note once", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
    const answer = await deriveVatReturn(session, { periodStart: "2025-08-05", periodEnd: "2025-09-30" });
    expect(answer.periodStart).toBe("2025-08-05");
    const dates = Object.values(answer.lines).flatMap((lines) => lines.map(({ date }) => date));
    expect(dates.length).toBeGreaterThan(0);
    expect(dates.filter((date) => date < "2025-08-05")).toEqual([]);
    expect(answer.notes.join(" ")).toContain("The boxes count from 5 August 2025");
    expect(JSON.stringify(answer).match(/Cash Accounting Scheme/g)).toHaveLength(1);
  });

  describe("the days of a quarter that the book does not hold", () => {
    let session;
    beforeAll(async () => {
      session = createSession();
      await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
    });

    it("are asked about, with what the assistant does before a link", async () => {
      const answer = await deriveVatReturn(session, { periodEnd: "2026-05-31" });
      expect(answer.notCovered).toEqual([{ from: "2026-04-01", to: "2026-05-31", lines: 0 }]);
      expect(answer.instruction).toBe(
        "This VAT period runs from 1 March to 31 May 2026, and your DIYA-GL book holds nothing for 1 April to 31 May 2026. " +
          "Did you sell or buy anything from 1 April to 31 May 2026? If you did, which DIYA-GL book or spreadsheet has it?",
      );
      expect(answer.askFirst).toMatch(/^Ask the person each question in instruction before you show the boxes/);
    });

    it("are not asked about for a quarter inside the book's year", async () => {
      const answer = await deriveVatReturn(session, { periodEnd: "2026-03-31" });
      expect(answer.notCovered).toEqual([]);
      expect(answer).not.toHaveProperty("instruction");
      expect(answer).not.toHaveProperty("askFirst");
    });

    it("leave a second question for an entry on the side of a refund, which only its own answer closes", async () => {
      const answer = await deriveVatReturn(session, { periodEnd: "2025-06-30" });
      expect(answer.sideUnclear).toEqual([]);
      const unclear = { ...answer, sideUnclear: [{ date: "2025-06-15", counterparty: "Acme Ltd", amount: 240, reason: "x" }] };
      expect(questionFields(unclear)).toEqual({
        instruction:
          "This entry counts as a sale or a purchase, but it is entered on the side of a refund: 15 June 2025, Acme Ltd, £240.00. Is it a refund?",
        askFirst: expect.stringMatching(/noneIsARefund true\.$/),
      });
      expect(questionFields(unclear, { nothingOnDaysNotCovered: true })).toHaveProperty("instruction");
      expect(questionFields(unclear, { noneIsARefund: true })).toEqual({});
    });

    it("ask for anything else when the book holds some lines for them", () => {
      const notCovered = [{ from: "2026-02-01", to: "2026-03-31", lines: 1 }];
      expect(notCoveredQuestion({ periodStart: "2026-02-01", periodEnd: "2026-04-30", notCovered })).toBe(
        "This VAT period runs from 1 February to 30 April 2026, and your DIYA-GL book holds only 1 line for 1 February to 31 March 2026. " +
          "Did you sell or buy anything else from 1 February to 31 March 2026? If you did, which DIYA-GL book or spreadsheet has it?",
      );
    });

    it("read across a year end with both years", () => {
      expect(rangeText({ from: "2026-12-01", to: "2027-01-31" })).toBe("1 December 2026 to 31 January 2027");
      expect(rangeText({ from: "2027-01-31", to: "2027-01-31" })).toBe("31 January 2027");
    });
  });

  it("refuses before a book is open", async () => {
    await expect(deriveVatReturn(createSession(), { periodEnd: "2025-06-30" })).rejects.toThrow(/Call open_book first/);
  });

  it("refuses a book that is not VAT registered instead of answering nil boxes", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
    session.book = { ...session.book, entityInformation: { ...session.book.entityInformation, "diya-gl:vatRegistered": false } };
    await expect(deriveVatReturn(session, { periodEnd: "2025-06-30" })).rejects.toThrow(/not declare BrickWork Pro Ltd VAT registered/);
  });

  it("counts no sale dated outside the book's year", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
    const { boxes } = await deriveVatReturn(session, { periodEnd: "2025-09-30" });
    const sale = session.lines.find((l) => l.sourceJournalID === "sales" && l.postingDate.startsWith("2025-08"));
    session.lines = session.lines.map((l) => (l === sale ? { ...l, postingDate: "2024-08-15" } : l));
    const answer = await deriveVatReturn(session, { periodEnd: "2025-09-30" });
    expect(answer.boxes.box6).toBeCloseTo(boxes.box6 - sale.amount / 1.2, 2);
  });

  it("is registered on the server with the period fields", () => {
    expect(TOOLS.derive_vat_return.handler).toBe(deriveVatReturn);
    expect(Object.keys(TOOLS.derive_vat_return.inputSchema).sort()).toEqual(["periodEnd", "periodKey", "periodStart"]);
  });
});
