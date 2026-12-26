// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/foreign-property-book.test.js

import fs from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { deriveForeignPropertyAnnual, deriveForeignPropertyPeriod } from "@diy-accounting-uk/diya-gl";
import { ACCOUNT_CODES } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { PROPERTY_ACCOUNT_WELSH_NAMES, PROPERTY_CHARTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/property-accounts.js";
import { accountName, accountNameFromSentence } from "@app/services/accountNames.js";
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
  accountName,
  accountNameFromSentence,
};

// The shared rules and the dates are plain scripts of the page.
beforeAll(() => {
  vi.stubGlobal("window", globalThis);
  for (const script of ["long-date.js", "records-fill-rules.js"]) {
    // eslint-disable-next-line no-new-func
    new Function(fs.readFileSync(path.join(process.cwd(), "web/public/lib", script), "utf8"))();
  }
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

const chartTableOf = (accountMainID) => ACCOUNT_CODES.bst.find(({ longCode }) => longCode === accountMainID).chartTable;

let entry = 0;
const line = (accountMainID, amount, propertyRef, more = {}) => ({
  entryNumber: more.entryNumber ?? `E-${++entry}`,
  sourceJournalID: chartTableOf(accountMainID),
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
      line("foreign-property-rents-and-other-receipts", 700, "NICE"),
      line("foreign-property-rents-and-other-receipts", 300, "LYON"),
      line("foreign-property-repairs-and-maintenance", 80, "NICE"),
      line("foreign-property-rents-and-other-receipts", 50, "MALAGA"),
    ]);
    expect(entries.map(({ key }) => key).sort()).toEqual(["ESP", "FRA"]);
    const france = entries.find(({ key }) => key === "FRA");
    expect(amountsOf(france)).toEqual({ [RENT]: 1000, [REPAIRS]: 80 });
    expect(france.figures[RENT].source).toBe("Foreign rents and other receipts: Rue Verdi, Nice; Lyon apartment");
  });

  it("leaves out a proposed and a cancelled entry, and says which", async () => {
    const { entries, notes } = await period([
      line("foreign-property-rents-and-other-receipts", 1000, "NICE"),
      line("foreign-property-rents-and-other-receipts", 400, "NICE", { entryNumber: "S-9", postingStatus: "proposed" }),
      line("foreign-property-repairs-and-maintenance", 60, "NICE", { entryNumber: "P-9", postingStatus: "cancelled" }),
    ]);
    expect(amountsOf(entries[0])).toEqual({ [RENT]: 1000 });
    expect(notes).toEqual([
      "These entries are proposed or cancelled, so they are not in the figures: S-9 of 1 May 2025, P-9 of 1 May 2025.",
    ]);
  });

  it("offers one total of the expenses, with the accounts that it adds", async () => {
    const lines = [
      line("foreign-property-rents-and-other-receipts", 700, "NICE"),
      line("foreign-property-repairs-and-maintenance", 80, "NICE"),
      line("foreign-property-travel-expenses", 20, "NICE"),
      line("foreign-property-residential-finance-costs", 5, "NICE"),
    ];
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
      lines: [
        {
          account: "foreign-property-other-allowable-expenses",
          field: "expenses.other",
          propertyRef: "NICE",
          countryCode: "FRA",
          amount: 80,
        },
      ],
      warnings: [],
    });
    const limitless = {
      ...bundle,
      deriveForeignPropertyPeriod: (_book, _lines, { oneTotalOfExpenses = false }) => {
        asked.push(oneTotalOfExpenses);
        return answer(oneTotalOfExpenses);
      },
    };
    const lines = [
      line("foreign-property-rents-and-other-receipts", 95000, "NICE"),
      line("foreign-property-other-allowable-expenses", 80, "NICE"),
    ];
    const { totalEntries } = await foreignPeriodOfBook(
      { bundle: limitless, book: book(), lines, fileName: "marlow.json" },
      QUARTER,
      labelOf,
    );
    expect(asked).toEqual([false, true]);
    expect(amountsOf(totalEntries[0])[TOTAL]).toBe(80);
  });

  it("gives one total for every country when the book holds a total for one and single expenses for another", async () => {
    const { entries, totalEntries, givesTotal, notes } = await period([
      line("foreign-property-expenses-as-one-total", 80, "NICE"),
      line("foreign-property-repairs-and-maintenance", 20, "MALAGA"),
    ]);
    expect(entries.map(amountsOf)).toEqual([{ [TOTAL]: 80 }, { [TOTAL]: 20 }]);
    expect(entries.map(({ figures }) => figures[TOTAL].source)[1]).toContain("Malaga villa");
    expect(totalEntries).toBeNull();
    expect(givesTotal).toBe(true);
    expect(notes[0]).toContain("So the form gives one total for all of them.");
  });

  it("offers one total whatever the year's income is", async () => {
    const { totalEntries } = await period([
      line("foreign-property-rents-and-other-receipts", 120000, "NICE"),
      line("foreign-property-repairs-and-maintenance", 80, "NICE"),
    ]);
    expect(amountsOf(totalEntries[0])).toEqual({ [RENT]: 120000, [TOTAL]: 80 });
  });

  it("takes the first days of April with a book of the year to 31 March, and says so", async () => {
    const lines = [
      line("foreign-property-rents-and-other-receipts", 500, "NICE", { postingDate: "2025-04-02", entryNumber: "S-1" }),
      line("foreign-property-rents-and-other-receipts", 700, "NICE"),
    ];
    const { entries, notes } = await period(lines, QUARTER, book("2026-03-31"));
    expect(amountsOf(entries[0])).toEqual({ [RENT]: 1200 });
    expect(notes).toEqual([
      "Your DIYA-GL book's year runs from 1 April 2025 to 31 March 2026, so the figures also take these entries: S-1 of 2 April 2025.",
    ]);
  });

  it("leaves the first days of April out of a book of the tax year", async () => {
    const { entries } = await period([
      line("foreign-property-rents-and-other-receipts", 500, "NICE", { postingDate: "2025-04-02" }),
      line("foreign-property-rents-and-other-receipts", 700, "NICE"),
    ]);
    expect(amountsOf(entries[0])).toEqual({ [RENT]: 700 });
  });

  it("takes one total that the book holds", async () => {
    const { entries, totalEntries, givesTotal } = await period([
      line("foreign-property-rents-and-other-receipts", 700, "NICE"),
      line("foreign-property-expenses-as-one-total", 80, "NICE"),
    ]);
    expect(givesTotal).toBe(true);
    expect(totalEntries).toBeNull();
    expect(amountsOf(entries[0])).toEqual({ [RENT]: 700, [TOTAL]: 80 });
  });

  it("refuses an entry that names a UK property or one that the book does not list, in a period and in the journals", async () => {
    const of = book();
    of["diya-gl:properties"].push({ propertyRef: "MILL", name: "2 Mill Lane", location: "uk" });
    const held = new Map([["FRA", { name: "France", holdsTotal: false }]]);
    const year = { taxYear: "2025-26", periodStart: "2025-04-06", periodEnd: "2026-04-05", held };
    for (const [ref, words] of [
      ["MILL", "name a property in the UK: S-1"],
      ["GONE", "is not in your DIYA-GL book's list of properties: S-1"],
    ]) {
      await expect(
        period([line("foreign-property-rents-and-other-receipts", 700, ref, { entryNumber: "S-1" })], QUARTER, of),
      ).rejects.toThrow(words);
      const journals = [journal("foreign-property-rents-and-other-receipts", 7, "C", ref, { entryNumber: "S-1" })];
      expect(() => foreignAdjustmentsOfBook({ bundle, book: of, lines: journals, fileName: "marlow.json" }, year, labelOf)).toThrow(words);
    }
  });

  // Each fault of a book, and the words that say what is missing and what to do.
  const nice = (of) => of["diya-gl:properties"].find(({ propertyRef }) => propertyRef === "NICE");
  const eachAccount = (of, change) =>
    Object.values(of.accounts).forEach((chart) => change(chart["foreign-property-rents-and-other-receipts"] ?? {}));
  it.each([
    ["no country", (of) => delete nice(of).countryCode, {}, "Rue Verdi, Nice has no country in your DIYA-GL book. Add the country"],
    [
      "a wrong journal",
      () => {},
      { sourceJournalID: "purchases" },
      "in the wrong place: S-1 of 1 May 2025. In your DIYA-GL book, enter a rent",
    ],
    [
      "an account set to no known figure",
      (of) =>
        eachAccount(of, (account) => account["diya-gl:foreignPropertyField"] && (account["diya-gl:foreignPropertyField"] = "income.x")),
      {},
      "Account Foreign rents and other receipts of your DIYA-GL book is set to a foreign property figure that HMRC does not have",
    ],
  ])("says %s in words to act on, with no key name", async (_fault, spoil, change, words) => {
    const of = book();
    spoil(of);
    const refused = period(
      [line("foreign-property-rents-and-other-receipts", 700, "NICE", { entryNumber: "S-1", ...change })],
      QUARTER,
      of,
    );
    await expect(refused).rejects.toThrow(words);
    await expect(refused).rejects.toThrow(/^(?!.*(diya-gl:|[a-z][A-Z]))/);
  });

  it("names both properties that have one HMRC property ID", async () => {
    const form = { taxYear: "2026-27", periodStart: "2026-04-06", periodEnd: "2026-07-05", yearSoFar: true };
    const lines = ["NICE", "LYON"].map((ref) => line("foreign-property-rents-and-other-receipts", 5, ref, { postingDate: "2026-05-01" }));
    await expect(period(lines, form, book("2027-04-05", { NICE: "id-1", LYON: "id-1" }))).rejects.toThrow(
      "Rue Verdi, Nice and Lyon apartment have the same HMRC property ID in your DIYA-GL book: id-1.",
    );
  });

  it("gives what to do for a sentence of the library that holds a key name and has no words of its own", async () => {
    const thrower = (message) => ({
      ...bundle,
      deriveForeignPropertyPeriod: () => {
        throw new Error(message);
      },
    });
    const refusal = (message) =>
      foreignPeriodOfBook(
        {
          bundle: thrower(message),
          book: book(),
          lines: [line("foreign-property-rents-and-other-receipts", 7, "NICE")],
          fileName: "a.json",
        },
        QUARTER,
        labelOf,
      );
    await expect(refusal("diya-gl:properties[0].propertyRef is not text")).rejects.toThrow("holds something that this form cannot use");
    await expect(refusal("the rent is on two days")).rejects.toThrow("the rent is on two days.");
  });

  it("refuses an entry with no property, and names it", async () => {
    await expect(period([line("foreign-property-rents-and-other-receipts", 700, undefined, { entryNumber: "S-1" })])).rejects.toThrow(
      "These entries name no property: S-1 of 1 May 2025.",
    );
  });

  it("keys the figures by HMRC's property ID from 2026-27, and names a property that has none", async () => {
    const form = { taxYear: "2026-27", periodStart: "2026-04-06", periodEnd: "2026-07-05", yearSoFar: true };
    const dated = { postingDate: "2026-05-01" };
    const { entries } = await period(
      [line("foreign-property-rents-and-other-receipts", 700, "NICE", dated)],
      form,
      book("2027-04-05", { NICE: "8e8b8450-dc1b-4360" }),
    );
    expect(entries[0]).toMatchObject({ key: "8e8b8450-dc1b-4360", name: "Rue Verdi, Nice (FRA)" });
    await expect(period([line("foreign-property-rents-and-other-receipts", 700, "LYON", dated)], form, book("2027-04-05"))).rejects.toThrow(
      "Lyon apartment has no HMRC property ID",
    );
  });

  it("gives no figure from a book with no entry in the period, and offers a filing of nil for its properties", async () => {
    const refusal = await period([line("foreign-property-rents-and-other-receipts", 700, "NICE", { postingDate: "2025-08-01" })]).catch(
      (error) => error,
    );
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
    const lines = [
      line("foreign-property-rents-and-other-receipts", 700, "NICE"),
      line("foreign-property-rents-and-other-receipts", 500, "NICE", { postingDate: "2025-08-01" }),
    ];
    const second = { ...QUARTER, periodStart: "2025-07-06", periodEnd: "2025-10-05" };
    await expect(period(lines, second)).rejects.toThrow("Start the period on 6 April 2025.");
    const { entries } = await period(lines, { ...second, periodStart: "2025-04-06" });
    expect(amountsOf(entries[0])).toEqual({ [RENT]: 1200 });
  });

  it("refuses dates of another tax year than the form's", async () => {
    await expect(
      period([line("foreign-property-rents-and-other-receipts", 700, "NICE")], { ...QUARTER, taxYear: "2026-27" }),
    ).rejects.toThrow("the form is for 2026-27");
  });

  it("takes a period of the calendar quarters from a book of the tax year", async () => {
    const { entries } = await period([line("foreign-property-rents-and-other-receipts", 700, "NICE")], {
      ...QUARTER,
      periodStart: "2025-04-01",
      periodEnd: "2025-06-30",
    });
    expect(amountsOf(entries[0])).toEqual({ [RENT]: 700 });
  });

  it.each(["foreign-property-rents-and-other-receipts", "foreign-property-residential-finance-costs"])(
    "refuses a figure of account %s below nil, by its label, its country and its entries",
    async (account) => {
      const label = (field) => (field === RENT ? "Rental income" : "Residential property finance costs");
      const refused = foreignPeriodOfBook(
        { bundle, book: book(), lines: [line(account, -5, "NICE", { entryNumber: "S-9" })], fileName: "marlow.json" },
        QUARTER,
        label,
      );
      await expect(refused).rejects.toThrow(
        `${account === "foreign-property-rents-and-other-receipts" ? "Rental income" : "Residential property finance costs"}, FRA comes to -£5.00 (S-9 of 1 May 2025). HMRC takes no amount under nil there.`,
      );
    },
  );

  it("names the property of a figure below nil from 2026-27, and not HMRC's ID", async () => {
    const lines = [line("foreign-property-rents-and-other-receipts", -5, "NICE", { postingDate: "2026-05-01" })];
    const form = { taxYear: "2026-27", periodStart: "2026-04-06", periodEnd: "2026-07-05", yearSoFar: true };
    const refused = period(lines, form, book("2027-04-05", { NICE: "8e8b8450-dc1c-4360-8109-7067337b42cb" }));
    await expect(refused).rejects.toThrow(`${RENT}, Rue Verdi, Nice (FRA) comes to -£5.00`);
  });
});

describe("the source of a figure, for a Welsh reader", () => {
  afterEach(() => delete globalThis.document);

  it("names each account in Welsh, and each property as the person does", async () => {
    globalThis.document = { documentElement: { lang: "cy" } };
    const { entries } = await period([
      line("foreign-property-rents-and-other-receipts", 700, "NICE"),
      line("foreign-property-repairs-and-maintenance", 80, "NICE"),
    ]);
    const { figures } = entries.find(({ key }) => key === "FRA");
    expect(figures[RENT].source).toBe("Rhenti tramor a derbyniadau eraill: Rue Verdi, Nice");
    expect(figures[REPAIRS].source).toBe("Atgyweirio a chynnal a chadw eiddo, eiddo tramor: Rue Verdi, Nice");
  });
});

describe("the year's allowances of a DIYA-GL book", () => {
  const annual = (lines) => foreignAnnualOfBook({ bundle, book: book(), lines, fileName: "marlow.json" }, { taxYear: "2025-26" }, labelOf);

  it("gives the cost of replacing domestic items, and no entry for a book with none", async () => {
    const { entries } = await annual([line("foreign-property-replacing-domestic-items", 210, "NICE")]);
    expect(amountsOf(entries[0])).toEqual({ "allowances.costOfReplacingDomesticItems": 210 });
    expect((await annual([line("foreign-property-rents-and-other-receipts", 700, "NICE")])).entries).toEqual([]);
  });

  it("refuses an allowance below nil", async () => {
    await expect(annual([line("foreign-property-replacing-domestic-items", -100, "NICE")])).rejects.toThrow(
      "allowances.costOfReplacingDomesticItems, FRA comes to -£100.00",
    );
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
      journal("foreign-property-rents-and-other-receipts", 100, "C", "NICE"),
      journal("foreign-property-rents-and-other-receipts", 30, "D", "LYON"),
      journal("foreign-property-repairs-and-maintenance", 25, "D", "NICE"),
      journal("foreign-property-travel-expenses", 10, "C", "NICE"),
    ]);
    expect(entries).toHaveLength(1);
    expect(amountsOf(entries[0])).toEqual({ "income.totalRentsReceived": 70, [REPAIRS]: 25, "expenses.travelCosts": -10 });
  });

  it("adjusts the one total where HMRC holds one, and leaves the residential finance costs beside it", () => {
    const { entries } = adjustments([
      journal("foreign-property-repairs-and-maintenance", 25, "D", "MALAGA"),
      journal("foreign-property-residential-finance-costs", 9, "D", "MALAGA"),
    ]);
    expect(amountsOf(entries[0])).toEqual({ [TOTAL]: 25, "expenses.residentialFinancialCost": 9 });
  });

  it("takes a journal of the first days of April with the year that the book puts it in", () => {
    const early = [journal("foreign-property-repairs-and-maintenance", 25, "D", "NICE", { postingDate: "2025-04-02" })];
    expect(amountsOf(adjustments(early, { of: book("2026-03-31") }).entries[0])).toEqual({ [REPAIRS]: 25 });
    expect(() => adjustments(early)).toThrow("has no journal dated");
    const late = [journal("foreign-property-repairs-and-maintenance", 25, "D", "NICE")];
    const toMarch = { periodStart: "2025-04-01", periodEnd: "2026-03-31" };
    expect(amountsOf(adjustments(late, toMarch).entries[0])).toEqual({ [REPAIRS]: 25 });
  });

  it("takes the VAT off a journal line", () => {
    const { entries } = adjustments([
      journal("foreign-property-repairs-and-maintenance", 120, "D", "NICE", { taxCode: "S", taxRate: 0.2 }),
    ]);
    expect(amountsOf(entries[0])).toEqual({ [REPAIRS]: 100 });
  });

  it("sets aside the residential finance costs from 2026-27 and says so", () => {
    const of = book("2027-04-05", { NICE: "8e8b8450-dc1b-4360" });
    const { entries, notes } = adjustments(
      [
        journal("foreign-property-repairs-and-maintenance", 25, "D", "NICE", { postingDate: "2027-04-05" }),
        journal("foreign-property-residential-finance-costs", 9, "D", "NICE", { postingDate: "2027-04-05" }),
      ],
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
        journal("foreign-property-repairs-and-maintenance", 25, "D", "NICE", { documentReference: "OB-1" }),
        journal("foreign-property-repairs-and-maintenance", 25, "D", "NICE", { postingStatus: "proposed" }),
        journal("foreign-property-repairs-and-maintenance", 25, "D", "NICE", { postingDate: "2025-04-05" }),
      ]),
    ).toThrow("press Nothing to adjust");
  });

  it("refuses a journal with no side, with no property, or for a country that HMRC's summary lacks", () => {
    expect(() => adjustments([journal("foreign-property-repairs-and-maintenance", 25, undefined, "NICE", { entryNumber: "J-1" })])).toThrow(
      "Journal J-1 says neither",
    );
    expect(() => adjustments([journal("foreign-property-repairs-and-maintenance", 25, "D", undefined, { entryNumber: "J-2" })])).toThrow(
      "name no property: J-2",
    );
    expect(() =>
      adjustments([journal("foreign-property-repairs-and-maintenance", 25, "D", "NICE")], { held: new Map([["ESP", held.get("ESP")]]) }),
    ).toThrow("HMRC's summary has no figures for it");
  });
});
