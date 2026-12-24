// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/foreign-property-book.test.js

import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { deriveForeignPropertyAnnual, deriveForeignPropertyPeriod } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { PROPERTY_ACCOUNT_WELSH_NAMES } from "@diy-accounting-uk/diya-gl/dist/app/lib/property-accounts.js";
import { propertyMarkRefusal } from "@app/services/propertyMarks.js";
import { EmptyBook, foreignAdjustmentsOfBook, foreignAnnualOfBook, foreignPeriodOfBook } from "../public/lib/foreign-property-book.js";

const RENT = "income.rentIncome.rentAmount";
const REPAIRS = "expenses.repairsAndMaintenance";
const TOTAL = "expenses.consolidatedExpenses";
const QUARTER = { taxYear: "2025-26", periodStart: "2025-04-06", periodEnd: "2025-07-05", yearSoFar: true };
const labelOf = (field) => field;

const bundle = {
  deriveForeignPropertyPeriod: deriveForeignPropertyPeriod,
  deriveForeignPropertyAnnual,
  propertyMarkRefusal,
  PROPERTY_ACCOUNT_WELSH_NAMES,
};

// The shared rules are a plain script of the page.
beforeAll(() => {
  vi.stubGlobal("window", globalThis);
  // eslint-disable-next-line no-new-func
  new Function(fs.readFileSync(path.join(process.cwd(), "web/public/lib/records-fill-rules.js"), "utf8"))();
});
afterAll(() => vi.unstubAllGlobals());

function book(yearEnd = "2026-04-05", hmrcIds = {}) {
  const made = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd, property: ["foreign"] });
  made["diya-gl:properties"] = [
    { propertyRef: "NICE", name: "Rue Verdi, Nice", location: "foreign", countryCode: "FRA" },
    { propertyRef: "LYON", name: "Lyon apartment", location: "foreign", countryCode: "FRA" },
    { propertyRef: "MALAGA", name: "Malaga villa", location: "foreign", countryCode: "ESP" },
  ].map((property) => (hmrcIds[property.propertyRef] ? { ...property, hmrcPropertyId: hmrcIds[property.propertyRef] } : property));
  return made;
}

let entry = 0;
const line = (accountMainID, amount, propertyRef, more = {}) => ({
  entryNumber: more.entryNumber ?? `E-${++entry}`,
  sourceJournalID: accountMainID.startsWith("4") ? "sales" : "purchases",
  postingDate: "2025-05-01",
  accountMainID,
  amount,
  documentType: "invoice",
  detailComment: "Fixture",
  ...(propertyRef ? { "diya-gl:propertyRef": propertyRef } : {}),
  ...more,
});
const journal = (accountMainID, amount, side, propertyRef, more = {}) =>
  line(accountMainID, amount, propertyRef, {
    sourceJournalID: "journal",
    documentType: "journal",
    debitCreditCode: side,
    postingDate: "2026-04-05",
    ...more,
  });

const period = (lines, form = QUARTER, of = book()) =>
  foreignPeriodOfBook({ bundle, book: of, lines, fileName: "marlow.json" }, form, labelOf);
const amountsOf = ({ figures }) => Object.fromEntries(Object.entries(figures).map(([field, { amount }]) => [field, amount]));

describe("a period's figures of a DIYA-GL book", () => {
  it("adds the properties of a country together and names the account and the properties of each figure", async () => {
    const { entries } = await period([
      line("4150", 700, "NICE"),
      line("4150", 300, "LYON"),
      line("6551", 80, "NICE"),
      line("4150", 50, "MALAGA"),
    ]);
    expect(entries.map(({ key }) => key).sort()).toEqual(["ESP", "FRA"]);
    const france = entries.find(({ key }) => key === "FRA");
    expect(amountsOf(france)).toEqual({ [RENT]: 1000, [REPAIRS]: 80 });
    expect(france.figures[RENT].source).toBe("Foreign rents and other receipts: Rue Verdi, Nice; Lyon apartment");
  });

  it("leaves out a proposed and a cancelled entry, and says which", async () => {
    const { entries, notes } = await period([
      line("4150", 1000, "NICE"),
      line("4150", 400, "NICE", { entryNumber: "S-9", postingStatus: "proposed" }),
      line("6551", 60, "NICE", { entryNumber: "P-9", postingStatus: "cancelled" }),
    ]);
    expect(amountsOf(entries[0])).toEqual({ [RENT]: 1000 });
    expect(notes).toEqual(["These entries are proposed or cancelled, so they are not in the figures: S-9, P-9."]);
  });

  it("offers one total of the expenses, with the accounts that it adds", async () => {
    const lines = [line("4150", 700, "NICE"), line("6551", 80, "NICE"), line("6556", 20, "NICE"), line("6553", 5, "NICE")];
    const { entries, totalEntries, givesTotal } = await period(lines);
    expect(givesTotal).toBe(false);
    expect(amountsOf(entries[0])).toMatchObject({ [REPAIRS]: 80, "expenses.travelCosts": 20 });
    expect(amountsOf(totalEntries[0])).toEqual({ [RENT]: 700, [TOTAL]: 100, "expenses.residentialFinancialCost": 5 });
    expect(totalEntries[0].figures[TOTAL].source).toContain("Travel expenses, foreign property");
  });

  it("offers one total whatever the income is, because HMRC's limit is for UK property alone", async () => {
    const asked = [];
    const answer = (oneTotal) => ({
      taxYear: "2025-26",
      entryKey: "countryCode",
      entries: [
        {
          countryCode: "FRA",
          income: { rentIncome: { rentAmount: 95000 } },
          expenses: oneTotal ? { consolidatedExpenses: 80 } : { other: 80 },
        },
      ],
      oneTotal: { offered: true, incomeForYear: 95000, incomeLimit: null },
      lines: [{ account: "6557", field: "expenses.other", propertyRef: "NICE", countryCode: "FRA", amount: 80 }],
      warnings: [],
    });
    const limitless = {
      ...bundle,
      deriveForeignPropertyPeriod: (_book, _lines, { oneTotalOfExpenses = false }) => {
        asked.push(oneTotalOfExpenses);
        return answer(oneTotalOfExpenses);
      },
    };
    const lines = [line("4150", 95000, "NICE"), line("6557", 80, "NICE")];
    const { totalEntries } = await foreignPeriodOfBook(
      { bundle: limitless, book: book(), lines, fileName: "marlow.json" },
      QUARTER,
      labelOf,
    );
    expect(asked).toEqual([false, true]);
    expect(amountsOf(totalEntries[0])[TOTAL]).toBe(80);
  });

  it("refuses a book that holds one total for one country and single expenses for another", async () => {
    await expect(period([line("6558", 80, "NICE"), line("6551", 20, "MALAGA")])).rejects.toThrow("one kind for every property");
  });

  it("takes one total that the book holds", async () => {
    const { entries, totalEntries, givesTotal } = await period([line("4150", 700, "NICE"), line("6558", 80, "NICE")]);
    expect(givesTotal).toBe(true);
    expect(totalEntries).toBeNull();
    expect(amountsOf(entries[0])).toEqual({ [RENT]: 700, [TOTAL]: 80 });
  });

  it("refuses an entry with no property, and names it", async () => {
    await expect(period([line("4150", 700, undefined, { entryNumber: "S-1" })])).rejects.toThrow("These entries name no property: S-1.");
  });

  it("keys the figures by HMRC's property ID from 2026-27, and names a property that has none", async () => {
    const form = { taxYear: "2026-27", periodStart: "2026-04-06", periodEnd: "2026-07-05", yearSoFar: true };
    const dated = { postingDate: "2026-05-01" };
    const { entries } = await period([line("4150", 700, "NICE", dated)], form, book("2027-04-05", { NICE: "8e8b8450-dc1b-4360" }));
    expect(entries[0]).toMatchObject({ key: "8e8b8450-dc1b-4360", name: "Rue Verdi, Nice (FRA)" });
    await expect(period([line("4150", 700, "LYON", dated)], form, book("2027-04-05"))).rejects.toThrow(
      "Lyon apartment has no HMRC property ID",
    );
  });

  it("gives no figure from a book with no entry in the period, and offers a filing of nil for its properties", async () => {
    const refusal = await period([line("4150", 700, "NICE", { postingDate: "2025-08-01" })]).catch((error) => error);
    expect(refusal).toBeInstanceOf(EmptyBook);
    expect(refusal.nilEntries.map((nil) => [nil.key, amountsOf(nil)])).toEqual([
      ["FRA", { [RENT]: 0 }],
      ["ESP", { [RENT]: 0 }],
    ]);
  });

  it("refuses last year's book and a trader's book", async () => {
    await expect(period([], QUARTER, book("2025-04-05"))).rejects.toThrow("Choose the book of that year.");
    const trader = buildNewBook({ product: "bst", businessName: "Marlow", yearEnd: "2026-04-05" });
    await expect(period([], QUARTER, trader)).rejects.toThrow("has no account for these figures");
  });

  it("refuses a year so far that starts after the year's first entry", async () => {
    const lines = [line("4150", 700, "NICE"), line("4150", 500, "NICE", { postingDate: "2025-08-01" })];
    const second = { ...QUARTER, periodStart: "2025-07-06", periodEnd: "2025-10-05" };
    await expect(period(lines, second)).rejects.toThrow("Start the period on 6 April 2025.");
    const { entries } = await period(lines, { ...second, periodStart: "2025-04-06" });
    expect(amountsOf(entries[0])).toEqual({ [RENT]: 1200 });
  });

  it("refuses dates of another tax year than the form's", async () => {
    await expect(period([line("4150", 700, "NICE")], { ...QUARTER, taxYear: "2026-27" })).rejects.toThrow("the form is for 2026-27");
  });

  it("takes a period of the calendar quarters from a book of the tax year", async () => {
    const { entries } = await period([line("4150", 700, "NICE")], { ...QUARTER, periodStart: "2025-04-01", periodEnd: "2025-06-30" });
    expect(amountsOf(entries[0])).toEqual({ [RENT]: 700 });
  });

  it("refuses rents that come to less than nil", async () => {
    await expect(period([line("4150", -5, "NICE")])).rejects.toThrow(`${RENT} for FRA comes to less than nil in your records`);
  });

  it("refuses them by the property's name where HMRC takes each property", async () => {
    const of = book("2027-04-05", { NICE: "8e8b8450-dc1b-4360" });
    const form = { taxYear: "2026-27", periodStart: "2026-04-06", periodEnd: "2026-07-05", yearSoFar: true };
    const rent = line("4150", -5, "NICE", { postingDate: "2026-05-01" });
    await expect(foreignPeriodOfBook({ bundle, book: of, lines: [rent], fileName: "marlow.json" }, form, labelOf)).rejects.toThrow(
      `${RENT} for Rue Verdi, Nice (FRA) comes to less than nil in your records`,
    );
  });
});

describe("the year's allowances of a DIYA-GL book", () => {
  const annual = (lines) => foreignAnnualOfBook({ bundle, book: book(), lines, fileName: "marlow.json" }, { taxYear: "2025-26" }, labelOf);

  it("gives the cost of replacing domestic items, and no entry for a book with none", async () => {
    const { entries } = await annual([line("6560", 210, "NICE")]);
    expect(amountsOf(entries[0])).toEqual({ "allowances.costOfReplacingDomesticItems": 210 });
    expect((await annual([line("4150", 700, "NICE")])).entries).toEqual([]);
  });

  it("refuses an allowance below nil", async () => {
    await expect(annual([line("6560", -100, "NICE")])).rejects.toThrow("comes to less than nil");
  });
});

describe("the year-end adjustments of a DIYA-GL book", () => {
  const held = new Map([
    ["FRA", { name: "France", holdsTotal: false }],
    ["ESP", { name: "Spain", holdsTotal: true }],
  ]);
  const form = { taxYear: "2025-26", periodStart: "2025-04-06", periodEnd: "2026-04-05", held };
  const adjustments = (lines, { of = book(), ...more } = {}) =>
    foreignAdjustmentsOfBook({ bundle, book: of, lines, fileName: "marlow.json" }, { ...form, ...more }, labelOf);

  it("gives the change that each journal makes, by its side", () => {
    const { entries } = adjustments([
      journal("4150", 100, "C", "NICE"),
      journal("4150", 30, "D", "LYON"),
      journal("6551", 25, "D", "NICE"),
      journal("6556", 10, "C", "NICE"),
    ]);
    expect(entries).toHaveLength(1);
    expect(amountsOf(entries[0])).toEqual({ "income.totalRentsReceived": 70, [REPAIRS]: 25, "expenses.travelCosts": -10 });
  });

  it("adjusts the one total where HMRC holds one, and leaves the residential finance costs beside it", () => {
    const { entries } = adjustments([journal("6551", 25, "D", "MALAGA"), journal("6553", 9, "D", "MALAGA")]);
    expect(amountsOf(entries[0])).toEqual({ [TOTAL]: 25, "expenses.residentialFinancialCost": 9 });
  });

  it("takes the VAT off a journal line", () => {
    const { entries } = adjustments([journal("6551", 120, "D", "NICE", { taxCode: "S", taxRate: 0.2 })]);
    expect(amountsOf(entries[0])).toEqual({ [REPAIRS]: 100 });
  });

  it("sets aside the residential finance costs from 2026-27 and says so", () => {
    const of = book("2027-04-05", { NICE: "8e8b8450-dc1b-4360" });
    const { entries, notes } = adjustments(
      [journal("6551", 25, "D", "NICE", { postingDate: "2027-04-05" }), journal("6553", 9, "D", "NICE", { postingDate: "2027-04-05" })],
      {
        of,
        taxYear: "2026-27",
        periodStart: "2026-04-06",
        periodEnd: "2027-04-05",
        held: new Map([["8e8b8450-dc1b-4360", { name: "Rue Verdi, Nice (France)", holdsTotal: false }]]),
      },
    );
    expect(amountsOf(entries[0])).toEqual({ [REPAIRS]: 25 });
    expect(notes.join(" ")).toContain("expenses.residentialFinancialCost");
  });

  it("counts no opening balance, no proposed journal, and none outside the year", () => {
    expect(() =>
      adjustments([
        journal("6551", 25, "D", "NICE", { documentReference: "OB-1" }),
        journal("6551", 25, "D", "NICE", { postingStatus: "proposed" }),
        journal("6551", 25, "D", "NICE", { postingDate: "2025-04-05" }),
      ]),
    ).toThrow("press Nothing to adjust");
  });

  it("refuses a journal with no side, with no property, or for a country that HMRC's summary lacks", () => {
    expect(() => adjustments([journal("6551", 25, undefined, "NICE", { entryNumber: "J-1" })])).toThrow("Journal J-1 says neither");
    expect(() => adjustments([journal("6551", 25, "D", undefined, { entryNumber: "J-2" })])).toThrow("name no property: J-2");
    expect(() => adjustments([journal("6551", 25, "D", "NICE")], { held: new Map([["ESP", held.get("ESP")]]) })).toThrow(
      "HMRC's summary has no figures for it",
    );
  });
});
