// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// paypal-statement-lines.test.js -- paypalLinesFromStatementText and
// paypalLinesFromStatementPdf over a hand-written statement shaped like
// poppler's pdftotext -layout output for one PayPal "Transaction History"
// PDF: a purchase whose description wraps across the date line, a hold and
// its reversal, a pending authorisation, a donation receipt, and a
// withdrawal to the linked bank account. Amounts are rounded, every id is
// invented, and the one donor name is fictional.
//
// chooseReleaseRows, parsePaypalActivitySummary and settlesElsewhere get
// their own scenarios, built with statementText/activitySummaryText rather
// than the file fixture, because each one turns on the exact combination of
// a Releases figure and a candidate row's amount that a hand-written pair
// makes easy to see.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import { validateLines } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-schema.js";

import {
  chooseReleaseRows,
  parsePaypalActivitySummary,
  parsePaypalStatementRecords,
  paypalLinesFromStatementPdf,
  paypalLinesFromStatementText,
  paypalWalletLinesFromStatementPdf,
  paypalWalletLinesFromStatementText,
  reconcilePaypalMonth,
  runPdftotext,
  settlesElsewhere,
} from "../lib/finance/paypal-statement-lines.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures", "finance");
const STATEMENT = readFileSync(join(FIXTURES, "paypal-statement.txt"), "utf8");

const SALES_ACCOUNT = "sales-product-a";
const PURCHASES_ACCOUNT = "equipment-hire";
const FEE_ACCOUNT = "7901";
const ACCOUNTS = { salesAccountMainID: SALES_ACCOUNT, purchasesAccountMainID: PURCHASES_ACCOUNT, feeAccountMainID: FEE_ACCOUNT };

function formatAmount(value) {
  return (value < 0 ? "-" : "") + Math.abs(value).toFixed(2);
}

// One row of a statement, in the same shape parsePaypalStatementRecords
// reads: a description line, the date/status/currency/gross/fee/net row,
// then the id line.
function statementRow({ date, description, status, currency = "GBP", gross, fee = 0, id }) {
  const net = gross + fee;
  return [
    `             ${description}`,
    `${date}                                                     ${status}   ${currency}   ${formatAmount(gross)}   ${formatAmount(fee)}   ${formatAmount(net)}`,
    `             ID: ${id}`,
    "",
  ].join("\n");
}

function statementText(rows) {
  return [
    "Transaction History",
    "",
    "Date         Description                                       Status      Currency   Gross     Fee       Net",
    "",
    ...rows.map(statementRow),
  ].join("\n");
}

// One statement.PDF's "Activity Summary" table: a currency header line
// followed by a row per label, in the same shape parsePaypalActivitySummary
// reads. `rows` is an array of [label, valuesByCurrencyOrder].
function activitySummaryText(currencies, rows) {
  return [
    "Activity Summary (01/06/2026 - 30/06/2026)",
    `                              ${currencies.join("                      ")}`,
    ...rows.map(
      ([label, values]) =>
        `${label}                                                                      ${values.map(formatAmount).join("                    ")}`,
    ),
  ].join("\n");
}

describe("parsePaypalStatementRecords", () => {
  // A statement's page as pdftotext lays it out: the header with the account holder's own name and
  // email address, the column header, then the records. Every name here is invented.
  const pageFor = (holder, email, records) =>
    [
      "Transaction History",
      "July 01, 2025 through July 31, 2025",
      holder,
      email,
      "Date         Description                                       Status      Currency   Gross     Fee       Net",
      ...records,
      "July 01, 2025 through July 31, 2025                                                                    Page 1",
    ].join("\n");

  it("reads no line of the page header into a description, whoever holds the account", () => {
    const text = pageFor("Brackenfold Trading Ltd", "accounts@brackenfold.example", [
      "             Donation Payment: Ada Fernsby",
      "03/07/2025                                                     Completed   GBP         15.00   -0.65     14.35",
      "             ID: HDR0001AAAAAAAA",
    ]);
    expect(parsePaypalStatementRecords(text).map((record) => record.description)).toEqual(["Donation Payment: Ada Fernsby"]);
  });

  it("keeps a wrapped description line that starts with any company's name", () => {
    const text = pageFor("Brackenfold Trading Ltd", "accounts@brackenfold.example", [
      "             Pre-approved Payment Bill User Payment:",
      "             DIY Accounting Tools Ltd",
      "08/07/2025                                                     Completed   GBP        -18.00   0.00     -18.00",
      "             ID: HDR0002BBBBBBBB",
    ]);
    expect(parsePaypalStatementRecords(text).map((record) => record.description)).toEqual([
      "Pre-approved Payment Bill User Payment: DIY Accounting Tools Ltd",
    ]);
  });

  it("reassembles a description that wraps across the date line", () => {
    const records = parsePaypalStatementRecords(STATEMENT);
    const googleCloud = records.find((record) => record.id === "TESTID0001AAAAAAAA");
    expect(googleCloud.description).toBe("Pre-approved Payment Bill User Payment: Google Cloud EMEA Limited");
  });

  it("parses every record's date, status, currency and figures", () => {
    const records = parsePaypalStatementRecords(STATEMENT);
    expect(records).toHaveLength(6);
    const donation = records.find((record) => record.id === "TESTID0005EEEEEEEE");
    expect(donation).toMatchObject({ date: "2026-06-04", status: "Completed", currency: "GBP", gross: 10.0, fee: -0.59, net: 9.41 });
  });
});

describe("PayPal's Transaction details layout", () => {
  // The report that replaced Transaction History: type, id, name and email on the date line, then
  // Gross, Net and Fee, and a long type carried on at its column's indent. Every row is invented.
  const TRANSACTION_DETAILS = [
    "Merchant account ID: TESTMERCHANT01",
    "Transaction details for all transactions",
    "01/07/2025 - 31/07/2025",
    "",
    "Date        Transaction type          Transaction ID       Name                Email                       Gross      Net       Fee",
    "03/07/2025  Donation payment          5AB12345CD678901E    Ada Fernsby         ada@example.invalid         20.00      19.21     -0.79",
    "08/07/2025  Pre-approved payment      7CD23456EF789012G    Linewise Hosting    billing@example.invalid     -12.00     -12.00    0.00",
    "            bill user payment",
    "14/07/2025  General hold              9EF34567GH890123I                                                    -42.50     -42.50    0.00",
    "16/07/2025  Other                     1GH45678IJ901234K    Quillmore Supplies                              42.50      42.50     0.00",
    "22/07/2025  Account hold for open     3IJ56789KL012345M                                                    -5.00      -5.00     0.00",
    "            authorisation",
    "Page 1 of 1",
    "",
  ].join("\n");

  it("reads each row's date, type and counterparty, id and Gross, Net and Fee", () => {
    expect(parsePaypalStatementRecords(TRANSACTION_DETAILS)).toEqual([
      {
        date: "2025-07-03",
        description: "Donation payment: Ada Fernsby",
        status: "Completed",
        currency: "GBP",
        gross: 20,
        fee: -0.79,
        net: 19.21,
        id: "5AB12345CD678901E",
      },
      {
        date: "2025-07-08",
        description: "Pre-approved payment bill user payment: Linewise Hosting",
        status: "Completed",
        currency: "GBP",
        gross: -12,
        fee: 0,
        net: -12,
        id: "7CD23456EF789012G",
      },
      {
        date: "2025-07-14",
        description: "General hold",
        status: "Completed",
        currency: "GBP",
        gross: -42.5,
        fee: 0,
        net: -42.5,
        id: "9EF34567GH890123I",
      },
      {
        date: "2025-07-16",
        description: "Other: Quillmore Supplies",
        status: "Completed",
        currency: "GBP",
        gross: 42.5,
        fee: 0,
        net: 42.5,
        id: "1GH45678IJ901234K",
      },
      {
        date: "2025-07-22",
        description: "Account hold for open authorisation",
        status: "Pending",
        currency: "GBP",
        gross: -5,
        fee: 0,
        net: -5,
        id: "3IJ56789KL012345M",
      },
    ]);
  });

  it("posts the receipt, its fee and the bill, and no hold", () => {
    const { lines } = paypalLinesFromStatementText(TRANSACTION_DETAILS, ACCOUNTS);
    expect(lines.map((line) => [line.documentReference, line.accountMainID, line.amount])).toEqual([
      ["5AB12345CD678901E", SALES_ACCOUNT, 20],
      ["5AB12345CD678901E", FEE_ACCOUNT, 0.79],
      ["7CD23456EF789012G", PURCHASES_ACCOUNT, 12],
      ["1GH45678IJ901234K", SALES_ACCOUNT, 42.5],
    ]);
  });

  it("moves the wallet by the receipt, its fee and the bill, and not by the hold's release two days later", () => {
    const lines = paypalWalletLinesFromStatementText(TRANSACTION_DETAILS, { walletAccountMainID: "1250" });
    expect(lines.map((line) => [line.documentReference, line.amount, line.debitCreditCode])).toEqual([
      ["5AB12345CD678901E", 20, "D"],
      ["5AB12345CD678901E", 0.79, "C"],
      ["7CD23456EF789012G", 12, "C"],
    ]);
  });
});

describe("parsePaypalActivitySummary", () => {
  it("reads a row's amount per currency, keyed by the header's own order", () => {
    const text = activitySummaryText(
      ["GBP", "USD"],
      [
        ["Releases", [82.77, 0]],
        ["Withheld", [-98.43, 0]],
        ["Other", [15.66, 0]],
      ],
    );

    const summary = parsePaypalActivitySummary(text);

    expect(summary.releases).toEqual({ GBP: 82.77, USD: 0 });
    expect(summary.withheld).toEqual({ GBP: -98.43, USD: 0 });
    expect(summary.other).toEqual({ GBP: 15.66, USD: 0 });
  });

  it("returns an empty summary when no currency header is found", () => {
    expect(parsePaypalActivitySummary("nothing recognisable here")).toEqual({});
  });
});

describe("chooseReleaseRows", () => {
  const HOLD_RELEASE = {
    date: "2026-06-02",
    description: "Reversal of General Account Hold: PayPal",
    status: "Completed",
    gross: 82.0,
    id: "REL0001",
  };
  const HOLD_RELEASE_2 = {
    date: "2026-06-10",
    description: "Reversal of General Account Hold: PayPal",
    status: "Completed",
    gross: 0.77,
    id: "REL0002",
  };
  const AMBIGUOUS_OTHER = { date: "2026-06-02", description: "Other: AWS EMEA", status: "Completed", gross: 15.66, id: "REL0003" };

  it("counts an 'Other:' row matching a hold by amount only when the Releases total needs it", () => {
    // The unambiguous releases alone (82.00 + 0.77) already reach the
    // Releases total: the Other: row is a separate real movement that
    // happens to share a hold's amount, not that hold's release.
    const releasesTotal = 82.77;
    const result = chooseReleaseRows([HOLD_RELEASE, HOLD_RELEASE_2, AMBIGUOUS_OTHER], releasesTotal);

    expect(result.matched).toBe(true);
    expect(result.releaseIds).toEqual(new Set(["REL0001", "REL0002"]));
    expect(result.releaseIds.has("REL0003")).toBe(false);
  });

  it("adds the 'Other:' row needed to close the gap when the unambiguous releases fall short", () => {
    // Releases this time also counts the 15.66 the Other: row carries.
    const releasesTotal = 98.43;
    const result = chooseReleaseRows([HOLD_RELEASE, HOLD_RELEASE_2, AMBIGUOUS_OTHER], releasesTotal);

    expect(result.matched).toBe(true);
    expect(result.releaseIds).toEqual(new Set(["REL0001", "REL0002", "REL0003"]));
  });

  it("reports no match when no combination closes the gap exactly", () => {
    const result = chooseReleaseRows([HOLD_RELEASE, AMBIGUOUS_OTHER], 50.0);

    expect(result.matched).toBe(false);
    expect(result.releaseIds).toEqual(new Set(["REL0001"])); // the unambiguous release still counts
  });
});

describe("settlesElsewhere", () => {
  const PENDING_DEPOSIT = { date: "2026-06-02", description: "Bank deposit to PayPal account", status: "Pending", id: "DEP0001" };

  it("is true when the same id settles as Completed in a later month's records", () => {
    const nextMonthRecords = [{ date: "2026-07-01", description: "Bank deposit to PayPal account", status: "Completed", id: "DEP0001" }];
    expect(settlesElsewhere(PENDING_DEPOSIT, nextMonthRecords)).toBe(true);
  });

  it("is false when no later record carries the same id as Completed", () => {
    const nextMonthRecords = [{ date: "2026-07-01", description: "Donation Payment: A N Other", status: "Completed", id: "DEP0002" }];
    expect(settlesElsewhere(PENDING_DEPOSIT, nextMonthRecords)).toBe(false);
  });
});

describe("paypalLinesFromStatementText", () => {
  it("posts a completed bill payment's gross to purchases", () => {
    const { lines } = paypalLinesFromStatementText(STATEMENT, ACCOUNTS);
    const googleCloud = lines.find((line) => line.documentReference === "TESTID0001AAAAAAAA");
    expect(googleCloud).toMatchObject({
      sourceJournalID: "purchases",
      documentType: "invoice",
      postingDate: "2026-06-01",
      accountMainID: PURCHASES_ACCOUNT,
      amount: 24.0,
      amountCurrency: "GBP",
      detailComment: "Pre-approved Payment Bill User Payment: Google Cloud EMEA Limited",
    });
  });

  it("posts a completed receipt's gross to sales and its fee to purchases, never netted", () => {
    const { lines } = paypalLinesFromStatementText(STATEMENT, ACCOUNTS);
    const gross = lines.find((line) => line.documentReference === "TESTID0005EEEEEEEE" && line.sourceJournalID === "sales");
    const fee = lines.find((line) => line.entryNumber === "PAYPAL-TESTID0005EEEEEEEE-FEE");
    expect(gross).toMatchObject({ sourceJournalID: "sales", documentType: "receipt", accountMainID: SALES_ACCOUNT, amount: 10.0 });
    expect(fee).toMatchObject({ sourceJournalID: "purchases", accountMainID: FEE_ACCOUNT, amount: 0.59 });
  });

  it("excludes a hold and its reversal", () => {
    const { lines } = paypalLinesFromStatementText(STATEMENT, ACCOUNTS);
    expect(lines.some((line) => line.documentReference === "TESTID0002BBBBBBBB")).toBe(false);
    expect(lines.some((line) => line.documentReference === "TESTID0003CCCCCCCC")).toBe(false);
  });

  it("excludes a pending authorisation", () => {
    const { lines } = paypalLinesFromStatementText(STATEMENT, ACCOUNTS);
    expect(lines.some((line) => line.documentReference === "TESTID0004DDDDDDDD")).toBe(false);
  });

  it("excludes a withdrawal to the linked bank account", () => {
    const { lines } = paypalLinesFromStatementText(STATEMENT, ACCOUNTS);
    expect(lines.some((line) => line.documentReference === "TESTID0006FFFFFFFF")).toBe(false);
  });

  it("emits exactly the lines a completed bill payment, a completed receipt and its fee carry", () => {
    const { lines } = paypalLinesFromStatementText(STATEMENT, ACCOUNTS);
    expect(lines).toHaveLength(3);
  });

  it("emits lines that validate against the diya-gl lines schema", () => {
    const { lines } = paypalLinesFromStatementText(STATEMENT, ACCOUNTS);
    const book = { accounts: { sales: { [SALES_ACCOUNT]: {} }, purchases: { [PURCHASES_ACCOUNT]: {}, [FEE_ACCOUNT]: {} } } };
    const result = validateLines(lines, book);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("requires salesAccountMainID", () => {
    expect(() =>
      paypalLinesFromStatementText(STATEMENT, { purchasesAccountMainID: PURCHASES_ACCOUNT, feeAccountMainID: FEE_ACCOUNT }),
    ).toThrow(/salesAccountMainID is required/);
  });

  it("requires purchasesAccountMainID", () => {
    expect(() => paypalLinesFromStatementText(STATEMENT, { salesAccountMainID: SALES_ACCOUNT, feeAccountMainID: FEE_ACCOUNT })).toThrow(
      /purchasesAccountMainID is required/,
    );
  });

  it("requires feeAccountMainID", () => {
    expect(() =>
      paypalLinesFromStatementText(STATEMENT, { salesAccountMainID: SALES_ACCOUNT, purchasesAccountMainID: PURCHASES_ACCOUNT }),
    ).toThrow(/feeAccountMainID is required/);
  });

  it("posts an 'Other:' row matching a hold's amount as real income when no statementText is given", () => {
    const text = statementText([
      { date: "02/06/2026", description: "General Hold", status: "Completed", gross: -20.0, id: "OTH0001" },
      { date: "02/06/2026", description: "Other: AWS EMEA", status: "Completed", gross: 20.0, id: "OTH0002" },
    ]);
    const { lines } = paypalLinesFromStatementText(text, ACCOUNTS);
    expect(lines.some((line) => line.documentReference === "OTH0002")).toBe(true);
  });

  it("excludes that same 'Other:' row only when the month's own Releases figure needs it", () => {
    const text = statementText([
      { date: "02/06/2026", description: "General Hold", status: "Completed", gross: -20.0, id: "OTH0003" },
      { date: "02/06/2026", description: "Other: AWS EMEA", status: "Completed", gross: 20.0, id: "OTH0004" },
    ]);
    const activity = activitySummaryText(["GBP"], [["Releases", [20.0]]]);

    const { lines } = paypalLinesFromStatementText(text, { ...ACCOUNTS, statementText: activity });
    expect(lines.some((line) => line.documentReference === "OTH0004")).toBe(false);
  });

  it("leaves that 'Other:' row posting as real when the Releases figure does not need it", () => {
    // The Releases total is 0.00: PayPal's own summary says nothing
    // released this month, so the 15.66 "Other:" row -- despite matching
    // the hold's amount -- is a real, separate movement.
    const text = statementText([
      { date: "02/06/2026", description: "General Hold", status: "Completed", gross: -15.66, id: "OTH0005" },
      { date: "02/06/2026", description: "Other: AWS EMEA", status: "Completed", gross: 15.66, id: "OTH0006" },
    ]);
    const activity = activitySummaryText(["GBP"], [["Releases", [0.0]]]);

    const { lines } = paypalLinesFromStatementText(text, { ...ACCOUNTS, statementText: activity });
    expect(lines.some((line) => line.documentReference === "OTH0006")).toBe(true);
  });
});

describe("a receipt in another currency", () => {
  // PayPal takes its fee in the receipt's own currency and converts what is left, the net.
  const EURO_RECEIPT = statementText([
    {
      date: "14/08/2025",
      description: "Donation Payment: Ada Fernsby",
      status: "Completed",
      currency: "EUR",
      gross: 20.0,
      fee: -1.03,
      id: "TESTEUR001AAAAAAAA",
    },
    {
      date: "14/08/2025",
      description: "General Currency Conversion",
      status: "Completed",
      currency: "EUR",
      gross: -18.97,
      id: "TESTEUR002BBBBBBBB",
    },
    {
      date: "14/08/2025",
      description: "General Currency Conversion",
      status: "Completed",
      currency: "GBP",
      gross: 16.2,
      id: "TESTEUR003CCCCCCCC",
    },
  ]);

  it("posts its pound gross to sales and its pound fee to purchases, split from the converted net at the conversion's rate", () => {
    const { lines } = paypalLinesFromStatementText(EURO_RECEIPT, ACCOUNTS);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ sourceJournalID: "sales", accountMainID: SALES_ACCOUNT, amount: 17.08, amountCurrency: "GBP" });
    expect(lines[1]).toMatchObject({ sourceJournalID: "purchases", accountMainID: FEE_ACCOUNT, amount: 0.88, amountCurrency: "GBP" });
  });

  it("moves the wallet by the pound net the conversion credited", () => {
    const lines = paypalWalletLinesFromStatementText(EURO_RECEIPT, { walletAccountMainID: "1250" });
    const signed = lines.reduce((total, line) => total + (line.debitCreditCode === "D" ? line.amount : -line.amount), 0);
    expect(signed).toBeCloseTo(16.2, 2);
  });

  it("posts nothing when no conversion converted its net", () => {
    const unconverted = statementText([
      {
        date: "14/08/2025",
        description: "Donation Payment: Ada Fernsby",
        status: "Completed",
        currency: "EUR",
        gross: 20.0,
        fee: -1.03,
        id: "TESTEUR001AAAAAAAA",
      },
    ]);
    expect(paypalLinesFromStatementText(unconverted, ACCOUNTS).lines).toEqual([]);
  });
});

describe("paypalLinesFromStatementText with labels", () => {
  const LABELS = {
    rule: [
      { pattern: "WIDGET DONATION", sourceJournalID: "sales", accountMainID: "sales-product-c", taxCode: "OS" },
      { pattern: "WIDGET SUPPLIES", sourceJournalID: "purchases", accountMainID: "5302", taxCode: "OS" },
    ],
  };

  it("sets a matched receipt's account, sourceJournalID and taxCode from the rule, in place of salesAccountMainID", () => {
    const text = statementText([
      { date: "02/06/2026", description: "Donation Payment: Widget Donation Drive", status: "Completed", gross: 25.0, id: "LBL0001" },
    ]);

    const { lines } = paypalLinesFromStatementText(text, { ...ACCOUNTS, labels: LABELS });

    const line = lines.find((entry) => entry.documentReference === "LBL0001");
    expect(line).toMatchObject({ sourceJournalID: "sales", accountMainID: "sales-product-c", taxCode: "OS" });
  });

  it("sets a matched bill's account, sourceJournalID and taxCode from the rule, in place of purchasesAccountMainID", () => {
    const text = statementText([
      { date: "02/06/2026", description: "Payment: Widget Supplies Co", status: "Completed", gross: -12.5, id: "LBL0002" },
    ]);

    const { lines } = paypalLinesFromStatementText(text, { ...ACCOUNTS, labels: LABELS });

    const line = lines.find((entry) => entry.documentReference === "LBL0002");
    expect(line).toMatchObject({ sourceJournalID: "purchases", accountMainID: "5302", taxCode: "OS" });
  });

  it("leaves an unmatched record posting to the default sales account, and lists it in unlabelled", () => {
    const text = statementText([
      { date: "02/06/2026", description: "Donation Payment: A N Other", status: "Completed", gross: 8.0, id: "LBL0003" },
    ]);

    const { lines, unlabelled } = paypalLinesFromStatementText(text, { ...ACCOUNTS, labels: LABELS });

    const line = lines.find((entry) => entry.documentReference === "LBL0003");
    expect(line).toMatchObject({ sourceJournalID: "sales", accountMainID: SALES_ACCOUNT });
    expect(unlabelled).toHaveLength(1);
    expect(unlabelled[0].id).toBe("LBL0003");
  });

  it("never redirects the fee line, whatever the gross line's own rule", () => {
    const text = statementText([
      {
        date: "02/06/2026",
        description: "Donation Payment: Widget Donation Drive",
        status: "Completed",
        gross: 25.0,
        fee: -1.2,
        id: "LBL0004",
      },
    ]);

    const { lines } = paypalLinesFromStatementText(text, { ...ACCOUNTS, labels: LABELS });

    const fee = lines.find((entry) => entry.entryNumber === "PAYPAL-LBL0004-FEE");
    expect(fee).toMatchObject({ sourceJournalID: "purchases", accountMainID: FEE_ACCOUNT });
  });

  it("never posts a payment out to the sales journal when a sales rule matches its description", () => {
    const labels = { rule: [{ pattern: "Mobile Payment", sourceJournalID: "sales", accountMainID: "sales-product-c", taxCode: "OS" }] };
    const text = statementText([
      { date: "02/06/2026", description: "Mobile Payment: A N Other", status: "Completed", gross: -7.0, id: "LBL0006" },
    ]);

    const { lines } = paypalLinesFromStatementText(text, { ...ACCOUNTS, labels });

    const line = lines.find((entry) => entry.documentReference === "LBL0006");
    expect(line).toMatchObject({ sourceJournalID: "purchases", accountMainID: PURCHASES_ACCOUNT, amount: 7 });
  });

  it("lists a payment out in unlabelled when the only rule matching it was written for money in", () => {
    const labels = { rule: [{ pattern: "Mobile Payment", sourceJournalID: "sales", accountMainID: "sales-product-c" }] };
    const text = statementText([
      { date: "02/06/2026", description: "Mobile Payment: A N Other", status: "Completed", gross: -7.0, id: "LBL0007" },
    ]);

    const { unlabelled } = paypalLinesFromStatementText(text, { ...ACCOUNTS, labels });

    expect(unlabelled.map((record) => record.id)).toEqual(["LBL0007"]);
  });

  it("codes each direction by the rule written for it when two rules share a pattern", () => {
    const labels = {
      rule: [
        { pattern: "Mobile Payment", sign: "in", sourceJournalID: "sales", accountMainID: "sales-product-c" },
        { pattern: "Mobile Payment", sign: "out", sourceJournalID: "purchases", accountMainID: "5302" },
      ],
    };
    const text = statementText([
      { date: "02/06/2026", description: "Mobile Payment: A N Other", status: "Completed", gross: 12.0, id: "LBL0008" },
      { date: "03/06/2026", description: "Mobile Payment: A N Other", status: "Completed", gross: -7.0, id: "LBL0009" },
    ]);

    const { lines, unlabelled } = paypalLinesFromStatementText(text, { ...ACCOUNTS, labels });

    expect(lines.find((entry) => entry.documentReference === "LBL0008")).toMatchObject({
      sourceJournalID: "sales",
      accountMainID: "sales-product-c",
    });
    expect(lines.find((entry) => entry.documentReference === "LBL0009")).toMatchObject({
      sourceJournalID: "purchases",
      accountMainID: "5302",
    });
    expect(unlabelled).toEqual([]);
  });

  it("lets a rule's own sign carry its journal to the other direction", () => {
    const labels = {
      rule: [
        { pattern: "Mobile Payment", sign: "out", sourceJournalID: "sales", accountMainID: "sales-product-c", documentType: "credit-note" },
      ],
    };
    const text = statementText([
      { date: "02/06/2026", description: "Mobile Payment: A N Other", status: "Completed", gross: -7.0, id: "LBL0010" },
    ]);

    const { lines } = paypalLinesFromStatementText(text, { ...ACCOUNTS, labels });

    expect(lines.find((entry) => entry.documentReference === "LBL0010")).toMatchObject({
      sourceJournalID: "sales",
      accountMainID: "sales-product-c",
      documentType: "credit-note",
    });
  });

  it("behaves exactly as today when no labels are given", () => {
    const text = statementText([
      { date: "02/06/2026", description: "Donation Payment: Widget Donation Drive", status: "Completed", gross: 25.0, id: "LBL0005" },
    ]);

    const { lines, unlabelled } = paypalLinesFromStatementText(text, ACCOUNTS);

    const line = lines.find((entry) => entry.documentReference === "LBL0005");
    expect(line).toMatchObject({ sourceJournalID: "sales", accountMainID: SALES_ACCOUNT });
    expect(line.taxCode).toBeUndefined();
    expect(unlabelled).toEqual([]);
  });
});

describe("reconcilePaypalMonth", () => {
  // The fixture's own Activity Summary: a Releases figure matching its
  // one Reversal row exactly (12.34, no "Other:" row in this fixture to
  // choose between), a Withheld figure for the still-open Pending
  // authorisation (-50.00), and a Start/End Available balance whose
  // movement (-102.25) is exactly what those figures plus the fixture's
  // posted and transfer rows sum to.
  const STATEMENT_ACTIVITY_SUMMARY = activitySummaryText(
    ["GBP"],
    [
      ["Start Available Balance", [200.0]],
      ["Releases", [12.34]],
      ["Withheld", [-50.0]],
      ["End Available Balance", [97.75]],
    ],
  );

  it("reconciles the fixture statement to zero", () => {
    const result = reconcilePaypalMonth({ transactionsText: STATEMENT, statementText: STATEMENT_ACTIVITY_SUMMARY });

    expect(result).toEqual({
      posted: -14.59, // -24.00 (Google Cloud) + 9.41 (donation net of its fee)
      transfers: -50.0, // the General Withdrawal
      releases: 12.34,
      withheld: -50.0,
      total: -102.25,
      statementMovement: -102.25,
      residual: 0,
      reconciled: true,
      pendingTransfersConfirmed: true, // nothing Pending to confirm in this fixture
    });
  });

  it("counts a still-Pending bank deposit in its own month's transfers, confirmed or not", () => {
    const text = statementText([
      { date: "02/06/2026", description: "Bank deposit to PayPal account", status: "Pending", gross: 20.0, id: "DEP0010" },
    ]);
    const summary = activitySummaryText(
      ["GBP"],
      [
        ["Start Available Balance", [100.0]],
        ["End Available Balance", [120.0]],
      ],
    );

    const withoutNextMonth = reconcilePaypalMonth({ transactionsText: text, statementText: summary });
    expect(withoutNextMonth.transfers).toBe(20.0);
    expect(withoutNextMonth.pendingTransfersConfirmed).toBe(false);
    expect(withoutNextMonth.reconciled).toBe(true);

    const nextMonthText = statementText([
      { date: "01/07/2026", description: "Bank deposit to PayPal account", status: "Completed", gross: 20.0, id: "DEP0010" },
    ]);
    const withNextMonth = reconcilePaypalMonth({ transactionsText: text, statementText: summary, nextMonthText });
    expect(withNextMonth.transfers).toBe(20.0); // the amount counted is unchanged either way
    expect(withNextMonth.pendingTransfersConfirmed).toBe(true);
  });

  it("requires transactionsText", () => {
    expect(() => reconcilePaypalMonth({ statementText: STATEMENT_ACTIVITY_SUMMARY })).toThrow(/transactionsText is required/);
  });

  it("requires statementText", () => {
    expect(() => reconcilePaypalMonth({ transactionsText: STATEMENT })).toThrow(/statementText is required/);
  });
});

describe("paypalLinesFromStatementPdf", () => {
  it("renders the PDF with pdftotext and parses the result", async () => {
    const runPdftotext = vi.fn().mockResolvedValue(STATEMENT);
    const { lines } = await paypalLinesFromStatementPdf("2026-06 PayPal - transactions.PDF", ACCOUNTS, { runPdftotext });

    expect(runPdftotext).toHaveBeenCalledWith("2026-06 PayPal - transactions.PDF");
    expect(lines).toHaveLength(3);
  });

  it("also reads statementPdfPath, when given, to resolve which 'Other:' rows are releases", async () => {
    const transactionsText = statementText([
      { date: "02/06/2026", description: "General Hold", status: "Completed", gross: -20.0, id: "PDF0001" },
      { date: "02/06/2026", description: "Other: AWS EMEA", status: "Completed", gross: 20.0, id: "PDF0002" },
    ]);
    const activity = activitySummaryText(["GBP"], [["Releases", [20.0]]]);
    const runPdftotext = vi.fn().mockImplementation(async (path) => (path === "statement.pdf" ? activity : transactionsText));

    const { lines } = await paypalLinesFromStatementPdf(
      "transactions.pdf",
      { ...ACCOUNTS, statementPdfPath: "statement.pdf" },
      { runPdftotext },
    );

    expect(runPdftotext).toHaveBeenCalledWith("statement.pdf");
    expect(lines.some((line) => line.documentReference === "PDF0002")).toBe(false);
  });
});

const REAL_PAYPAL_DIR = "/Users/antony/projects/diy-accounting-limited/drive/DIY Accounting Limited/finance/2026-2027 accounts/paypal/";
const WALLET = "cash-account";

function signedNet(lines) {
  const cents = lines.reduce((sum, line) => sum + (line.debitCreditCode === "D" ? 1 : -1) * Math.round(line.amount * 100), 0);
  return cents / 100;
}

describe.skipIf(!existsSync(REAL_PAYPAL_DIR))("paypalWalletLinesFromStatementPdf over the real months", () => {
  const MONTHS = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08"];

  async function readMonth(month) {
    const transactionsPdf = `${REAL_PAYPAL_DIR}${month} PayPal - transactions.PDF`;
    const statementPdf = `${REAL_PAYPAL_DIR}${month} PayPal - statement.PDF`;
    return {
      transactionsPdf,
      statementPdf,
      transactionsText: await runPdftotext(transactionsPdf),
      statementText: await runPdftotext(statementPdf),
    };
  }

  // The bank statement carries a top-up and a withdrawal as its own line, so
  // the wallet lines plus those transfers are the whole statement movement.
  function bankTransfersNet(transactionsText) {
    return round(
      parsePaypalStatementRecords(transactionsText)
        .filter((record) => record.currency === "GBP" && /^(bank deposit to paypal account|.*\bwithdrawal\b)/i.test(record.description))
        .filter((record) => record.status === "Completed" || /^bank deposit/i.test(record.description))
        .reduce((sum, record) => sum + record.net, 0),
    );
  }

  function round(value) {
    return Math.round(value * 100) / 100;
  }

  it.each(MONTHS)("%s wallet lines plus the bank transfers equal the statement movement, residual 0", async (month) => {
    const { transactionsPdf, statementPdf, transactionsText, statementText } = await readMonth(month);

    expect(reconcilePaypalMonth({ transactionsText, statementText }).residual).toBe(0);

    const lines = await paypalWalletLinesFromStatementPdf(transactionsPdf, { walletAccountMainID: WALLET, statementPdfPath: statementPdf });
    const { statementMovement } = reconcilePaypalMonth({ transactionsText, statementText });

    expect(round(signedNet(lines) + bankTransfersNet(transactionsText))).toBe(statementMovement);
  });

  it("posts a dollar bill at the pound figure of its conversion pair", async () => {
    const { transactionsText, statementText } = await readMonth("2026-06");

    const { lines } = paypalLinesFromStatementText(transactionsText, { ...ACCOUNTS, statementText });

    const gitHub = lines.filter((line) => line.detailComment.includes("GitHub"));
    expect(gitHub.map((line) => [line.postingDate, line.amount, line.amountCurrency])).toEqual([
      ["2026-06-02", 11.59, "GBP"],
      ["2026-06-06", 3.13, "GBP"],
    ]);
  });

  it("leaves out a dollar row that has no conversion pair", async () => {
    const { transactionsText, statementText } = await readMonth("2026-05");

    const { lines } = paypalLinesFromStatementText(transactionsText, { ...ACCOUNTS, statementText });

    expect(lines.filter((line) => line.detailComment.includes("GitHub")).map((line) => line.amount)).toEqual([3.09]);
  });

  it("moves nothing on the wallet for a credit that returns a same-day hold", async () => {
    const { transactionsText, statementText } = await readMonth("2026-05");

    const lines = paypalWalletLinesFromStatementText(transactionsText, { walletAccountMainID: WALLET, statementText });

    expect(lines.some((line) => line.detailComment === "Other: AWS EMEA")).toBe(false);
  });
});

describe("paypalWalletLinesFromStatementText", () => {
  it("moves nothing on the wallet for a credit that releases a hold up to three days later, and moves a credit four days later", () => {
    const hold = { date: "01/08/2025", description: "General Hold", status: "Completed", gross: -42.5, id: "HOLD0001" };
    const releasedAfter = (date, id) =>
      statementText([hold, { date, description: "Other: Quillmore Supplies", status: "Completed", gross: 42.5, id }]);

    for (const date of ["01/08/2025", "04/08/2025"]) {
      expect(paypalWalletLinesFromStatementText(releasedAfter(date, "REL0001"), { walletAccountMainID: "1250" })).toEqual([]);
    }
    const lines = paypalWalletLinesFromStatementText(releasedAfter("05/08/2025", "REL0002"), { walletAccountMainID: "1250" });
    expect(lines.map((line) => [line.documentReference, line.amount, line.debitCreditCode])).toEqual([["REL0002", 42.5, "D"]]);
  });

  it("moves a credit dated before the hold of the same amount", () => {
    const text = statementText([
      { date: "03/08/2025", description: "General Hold", status: "Completed", gross: -42.5, id: "HOLD0002" },
      { date: "02/08/2025", description: "Other: Quillmore Supplies", status: "Completed", gross: 42.5, id: "REL0003" },
    ]);
    expect(paypalWalletLinesFromStatementText(text, { walletAccountMainID: "1250" }).map((line) => line.documentReference)).toEqual([
      "REL0003",
    ]);
  });

  const rows = [
    { date: "02/06/2026", description: "Donation Payment: A N Other", status: "Completed", gross: 10, fee: -0.59, id: "WALLET0001" },
    {
      date: "03/06/2026",
      description: "Pre-approved Payment Bill User Payment: Google Cloud EMEA Limited",
      status: "Completed",
      gross: -24,
      id: "WALLET0002",
    },
    { date: "04/06/2026", description: "Debit Card Cashback Bonus", status: "Completed", gross: 0.44, id: "WALLET0003" },
    { date: "05/06/2026", description: "Mobile Payment: A N Other", status: "Completed", gross: 1000, fee: -29.3, id: "WALLET0004" },
  ];
  const text = statementText(rows);
  const labels = {
    rule: [
      { pattern: "Debit Card Cashback Bonus", skipJournalLine: true, walletBankCode: "K" },
      { pattern: "Mobile Payment", skipJournalLine: true, walletBankCode: "DL" },
    ],
  };

  it("brings a receipt's gross in as DR and takes its fee and a bill out as CR", () => {
    const lines = paypalWalletLinesFromStatementText(text, { walletAccountMainID: WALLET });

    const byEntry = Object.fromEntries(lines.map((line) => [line.entryNumber, line]));
    expect(byEntry["PAYPAL-WALLET-WALLET0001"]).toMatchObject({
      "amount": 10,
      "debitCreditCode": "D",
      "diya-gl:bankCode": "DR",
      "accountMainID": WALLET,
    });
    expect(byEntry["PAYPAL-WALLET-WALLET0001-FEE"]).toMatchObject({ "amount": 0.59, "debitCreditCode": "C", "diya-gl:bankCode": "CR" });
    expect(byEntry["PAYPAL-WALLET-WALLET0002"]).toMatchObject({ "amount": 24, "debitCreditCode": "C", "diya-gl:bankCode": "CR" });
  });

  it("takes the bank code a label rule names for a receipt's wallet line", () => {
    const lines = paypalWalletLinesFromStatementText(text, { walletAccountMainID: WALLET, labels });

    const byEntry = Object.fromEntries(lines.map((line) => [line.entryNumber, line]));
    expect(byEntry["PAYPAL-WALLET-WALLET0003"]["diya-gl:bankCode"]).toBe("K");
    expect(byEntry["PAYPAL-WALLET-WALLET0004"]).toMatchObject({ "amount": 1000, "diya-gl:bankCode": "DL" });
  });
});

describe("paypalLinesFromStatementText label rule fields", () => {
  const rows = [
    { date: "03/06/2026", description: "Other: AWS EMEA", status: "Completed", gross: 15.66, id: "RULE0001" },
    { date: "05/06/2026", description: "Mobile Payment: A N Other", status: "Completed", gross: 1000, fee: -29.3, id: "RULE0002" },
  ];
  const labels = {
    rule: [
      {
        pattern: "Other: AWS EMEA",
        sourceJournalID: "purchases",
        accountMainID: "equipment-hire",
        documentType: "credit-note",
        taxCode: "OS",
      },
      { pattern: "Mobile Payment", skipJournalLine: true },
    ],
  };

  it("posts a rule's documentType on the gross line", () => {
    const { lines } = paypalLinesFromStatementText(statementText(rows), { ...ACCOUNTS, labels });

    expect(lines.find((line) => line.entryNumber === "PAYPAL-RULE0001")).toMatchObject({
      sourceJournalID: "purchases",
      accountMainID: "equipment-hire",
      documentType: "credit-note",
    });
  });

  it("posts no gross line for a skipJournalLine rule and still posts its fee", () => {
    const { lines } = paypalLinesFromStatementText(statementText(rows), { ...ACCOUNTS, labels });

    expect(lines.some((line) => line.entryNumber === "PAYPAL-RULE0002")).toBe(false);
    expect(lines.find((line) => line.entryNumber === "PAYPAL-RULE0002-FEE")).toMatchObject({ amount: 29.3 });
  });

  it("still posts a payment out's gross line when a skipJournalLine rule written for money in matches it", () => {
    const text = statementText([
      { date: "06/06/2026", description: "Mobile Payment: A N Other", status: "Completed", gross: -7.0, id: "RULE0003" },
    ]);
    const walletLabels = { rule: [{ pattern: "Mobile Payment", skipJournalLine: true, walletBankCode: "DL" }] };

    const { lines } = paypalLinesFromStatementText(text, { ...ACCOUNTS, labels: walletLabels });

    expect(lines.find((line) => line.entryNumber === "PAYPAL-RULE0003")).toMatchObject({
      sourceJournalID: "purchases",
      accountMainID: PURCHASES_ACCOUNT,
      amount: 7,
    });
  });
});
