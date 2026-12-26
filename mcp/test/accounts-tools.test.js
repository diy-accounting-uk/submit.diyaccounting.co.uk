// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// accounts-tools.test.js -- derive_micro_entity_accounts over the two
// example company books: the current-year lines equal the engine's
// published balance sheet, the prior-year lines equal its opening balance
// sheet, the filing's identity holds after rounding, BrickWork Pro's lines
// render through buildMicroEntityAccounts, and an unbalanced sheet is
// refused.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { decodeBookFragment } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-link.js";
import { diyaGlToScenario } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";

import { companyBookResults } from "../../app/services/companyBookResults.js";
import { buildMicroEntityAccounts } from "../../app/services/microEntityAccountsIxbrl.js";
import {
  BALANCE_SHEET_LINES,
  deriveCompanyTaxReturn,
  deriveMicroEntityAccounts,
  getFiledAccounts,
  linesFromOpeningBalance,
  newBookFromCompaniesHouse,
  linesFromPublishedBalanceSheet,
  profitAndLossFromPublishedAccount,
  roundForFiling,
} from "../lib/accounts-tools.js";
import { createSession, openBook } from "../lib/book-tools.js";
import { TOOLS } from "../lib/server.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");

const EXAMPLES = [
  { name: "BrickWork Pro Ltd", dir: "brickwork-pro-ltd-vat", companyNumber: "87654321", director: "Mike Brown", employees: 2 },
  { name: "Precision Code Ltd", dir: "precision-code-ltd-full", companyNumber: "00000007", director: "Carol Smith", employees: 3 },
];

const netAssetsOf = (year) => year.fixedAssets + year.currentAssets - year.creditorsWithinOneYear - year.creditorsAfterOneYear;

let scratch;
beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), "diya-submit-accounts-"));
});
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe("derive_micro_entity_accounts", () => {
  for (const example of EXAMPLES) {
    describe(example.name, () => {
      let session;
      let results;
      let opening;
      let answer;
      beforeAll(async () => {
        session = createSession();
        await openBook(session, { path: join(FIXTURES, example.dir) });
        ({ results } = await companyBookResults(session.book, session.lines));
        opening = diyaGlToScenario(session.book, session.lines, productOf(session.book)).opening_balance;
        answer = await deriveMicroEntityAccounts(session);
      });

      it("takes the company, the period, the director and the employee count from the book", () => {
        expect(answer.companyNumber).toBe(example.companyNumber);
        expect(answer.companyName).toBe(example.name);
        expect(answer.periodStart).toBe("2025-04-01");
        expect(answer.periodEnd).toBe("2026-03-31");
        expect(answer.priorBalanceSheetDate).toBe("2025-03-31");
        expect(answer.directorName).toBe(example.director);
        expect(answer.averageNumberOfEmployees).toBe(example.employees);
        expect(answer.dormant).toBe(false);
      });

      it("answers the current year from the published balance sheet, in whole pounds", () => {
        const sheet = results.PubBalSht;
        const year = answer.balanceSheet.currentYear;
        expect(Object.keys(year).sort()).toEqual([...BALANCE_SHEET_LINES].sort());
        expect(year.fixedAssets).toBe(Math.round(sheet.F6));
        // A line with pence can stand on its other pound, so that the reserve is the one the profit and loss account leads to.
        expect(Math.abs(year.currentAssets - sheet.E13)).toBeLessThan(1);
        // The sheet shows the directors' loan (E29) as due after more than one year. It has no term, so it is due within one.
        expect(Math.abs(year.creditorsWithinOneYear - (sheet.E20 + sheet.E29))).toBeLessThan(1);
        expect(year.creditorsAfterOneYear).toBe(Math.round(sheet.F31 - sheet.E29) || 0);
        expect(year.calledUpShareCapital).toBe(Math.round(sheet.F36));
        expect(Math.abs(year.capitalAndReserves - sheet.F39)).toBeLessThan(2.5);
        expect(Math.abs(year.profitAndLossAccount - (sheet.F39 - sheet.F36))).toBeLessThan(2.5);
        expect(netAssetsOf(year)).toBe(year.capitalAndReserves);
        expect(year.capitalAndReserves - year.calledUpShareCapital).toBe(year.profitAndLossAccount);
        for (const value of Object.values(year)) expect(Number.isInteger(value)).toBe(true);
      });

      it("answers the prior year from the opening balance sheet the engine shows", () => {
        // The OpenAccounts sheet displays the common rows; the opening
        // balances it does not display (long-term debtors and creditors,
        // wages and dividends due, a capital reserve) still count in its own
        // accuracy check, so they count here too.
        const open = results.OpenAccounts;
        const at = (key) => opening[key] || 0;
        const year = answer.balanceSheet.priorYear;
        expect(year.fixedAssets).toBe(Math.round(open.E13));
        expect(year.currentAssets).toBe(Math.round(open.E15 + open.E16 + open.E18 + at("long_term_debtors")));
        expect(year.creditorsWithinOneYear).toBe(
          Math.round(open.E20 + open.E24 + open.E26 + open.E30 + at("net_wages_due") + at("wage_deductions_due") + at("dividends_due")),
        );
        expect(year.creditorsAfterOneYear).toBe(Math.round(at("long_term_creditors")));
        expect(year.calledUpShareCapital).toBe(Math.round(open.E33));
        expect(year.profitAndLossAccount).toBe(Math.round(open.E34 + at("capital_reserves")));
        expect(year.capitalAndReserves).toBe(Math.round(open.E33 + open.E34 + at("capital_reserves")));
        expect(open.E37).toBe(0);
        expect(netAssetsOf(year)).toBe(year.capitalAndReserves);
        if (example.dir === "precision-code-ltd-full") expect(at("long_term_creditors")).toBe(25000);
      });

      it("keeps the unrounded derivation beside the filing figures", () => {
        expect(answer.derivation.currentYear.sheet).toBe("PubBalSht");
        expect(answer.derivation.priorYear.sheet).toBe("OpenAccounts");
        expect(Math.abs(answer.derivation.currentYear.lines.capitalAndReserves - results.PubBalSht.F39)).toBeLessThan(0.01);
        expect(answer.derivation.priorYear.lines.calledUpShareCapital).toBe(results.OpenAccounts.E33);
      });

      it("answers turnover, costs and profit from the published profit and loss account, in whole pounds", () => {
        const pl = results["PubP&L"];
        expect(answer.profitAndLoss.turnover).toBe(Math.round(pl.F9));
        expect(answer.profitAndLoss.profit).toBe(Math.round(pl.F51));
        expect(answer.profitAndLoss.turnover - answer.profitAndLoss.costs).toBe(answer.profitAndLoss.profit);
        for (const value of Object.values(answer.profitAndLoss)) expect(Number.isInteger(value)).toBe(true);
      });
    });
  }

  it("renders BrickWork Pro's derived lines through buildMicroEntityAccounts", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
    const answer = await deriveMicroEntityAccounts(session);
    const xhtml = buildMicroEntityAccounts({
      companyNumber: answer.companyNumber,
      companyName: answer.companyName,
      registeredOffice: { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" },
      periodStart: answer.periodStart,
      periodEnd: answer.periodEnd,
      priorBalanceSheetDate: answer.priorBalanceSheetDate,
      dormant: answer.dormant,
      averageNumberOfEmployees: answer.averageNumberOfEmployees,
      directorName: answer.directorName,
      dateOfApproval: "2026-06-30",
      balanceSheet: { current: answer.balanceSheet.currentYear, prior: answer.balanceSheet.priorYear },
    });
    expect(xhtml).toContain(answer.companyNumber);
    expect(xhtml).toContain("BrickWork Pro Ltd");
    expect(xhtml).toContain(new Intl.NumberFormat("en-GB").format(answer.balanceSheet.currentYear.fixedAssets));
    const path = join(scratch, "brickwork-pro-accounts.html");
    writeFileSync(path, xhtml);
    expect(xhtml.length).toBeGreaterThan(1000);
  });

  it("refuses a published balance sheet whose net assets do not equal shareholders' funds", () => {
    expect(() => linesFromPublishedBalanceSheet({ F6: 100, E13: 50, E20: 10, F31: 0, F33: 140, F36: 1, F39: 120 })).toThrow(
      /does not balance: net assets 140 against shareholders' funds 120/,
    );
    expect(() => linesFromPublishedBalanceSheet(undefined)).toThrow(/no published balance sheet/);
  });

  it("derives turnover, costs and profit from a published profit and loss account", () => {
    expect(profitAndLossFromPublishedAccount({ F9: 10000.4, F51: 2000.6 })).toEqual({
      turnover: 10000,
      costs: 7999,
      profit: 2001,
    });
    expect(() => profitAndLossFromPublishedAccount(undefined)).toThrow(/no published profit and loss account/);
  });

  it("refuses an opening balance whose assets do not equal its liabilities and equity", () => {
    expect(() => linesFromOpeningBalance({ stock: 100, share_capital: 1, retained_earnings: 50 })).toThrow(
      /opening balance sheet does not balance/,
    );
    const lines = linesFromOpeningBalance({
      fixed_asset_cost: { plant_machinery: 1000 },
      fixed_asset_depreciation: { plant_machinery: 250 },
      stock: 100,
      trade_debtors: 200,
      current_account: 300,
      trade_creditors: 150,
      vat_due: 50,
      directors_loan: 400,
      share_capital: 1,
      retained_earnings: 749,
    });
    expect(lines).toEqual({
      fixedAssets: 750,
      currentAssets: 600,
      amountsOwedByDirectors: 0,
      creditorsWithinOneYear: 600,
      creditorsAfterOneYear: 0,
      calledUpShareCapital: 1,
      profitAndLossAccount: 749,
      capitalAndReserves: 750,
    });
  });

  it("rounds to whole pounds without breaking the filing's identity", () => {
    const rounded = roundForFiling({
      fixedAssets: 10.4,
      currentAssets: 20.6,
      creditorsWithinOneYear: 5.5,
      creditorsAfterOneYear: 0.4,
      calledUpShareCapital: 1,
      profitAndLossAccount: 24.1,
      capitalAndReserves: 25.1,
    });
    expect(rounded).toEqual({
      fixedAssets: 10,
      currentAssets: 21,
      creditorsWithinOneYear: 6,
      creditorsAfterOneYear: 0,
      calledUpShareCapital: 1,
      profitAndLossAccount: 24,
      capitalAndReserves: 25,
    });
  });

  it("refuses before a book is open, and is registered on the server with no inputs", async () => {
    await expect(deriveMicroEntityAccounts(createSession())).rejects.toThrow(/Call open_book first/);
    expect(TOOLS.derive_micro_entity_accounts.handler).toBe(deriveMicroEntityAccounts);
    expect(TOOLS.derive_micro_entity_accounts.inputSchema).toEqual({});
  });
});

describe("derive_company_tax_return", () => {
  it("answers the figures file the Company Tax Return card reads, from the package's Corporation Tax computation", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, EXAMPLES[0].dir) });
    const answer = await deriveCompanyTaxReturn(session);
    expect(answer.kind).toBe("ct600");
    expect(answer.sourceFileName).toBe(EXAMPLES[0].dir);
    expect(answer.packageVersion).toMatch(/^\d+\.\d+\.\d+/);
    expect(answer.period).toEqual({ periodStart: "2025-04-01", periodEnd: "2026-03-31" });
    expect(answer.figures.depreciation).toBe(1200);
    expect(answer.figures.workingSheet.tradingProfit).toBe(7969);
    expect(answer.figures.profitAndLoss.current).toBeDefined();
    expect(answer.workbookDifferences).toEqual([]);
  });

  it("writes the answer as JSON when given a path", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, EXAMPLES[1].dir) });
    const path = join(scratch, "nested", "ct600.json");
    const answer = await deriveCompanyTaxReturn(session, { path });
    expect(answer.path).toBe(path);
    const written = JSON.parse(readFileSync(path, "utf8"));
    expect(written.kind).toBe("ct600");
    expect(written.workbookDifferences).toContainEqual({
      figure: "qualifyingDonations",
      workbook: 0,
      amount: 500,
      reason:
        "The workbook takes donations to charity off your trading profit, and the tax return takes them off your total profits, in a box of their own.",
    });
    expect(written.path).toBeUndefined();
  });

  it("refuses a sole trader book", async () => {
    const session = createSession();
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-se-vat") });
    await expect(deriveCompanyTaxReturn(session)).rejects.toThrow();
  });

  it("refuses when no book is loaded", async () => {
    await expect(deriveCompanyTaxReturn(createSession())).rejects.toThrow(/No book is loaded/);
  });
});

const FILED_ACCOUNTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../app/unit-tests/fixtures/filed-accounts");
const FILED_EXPECTED = JSON.parse(readFileSync(join(FILED_ACCOUNTS, "expected.json"), "utf8"));
const SUBMIT_BASE = "https://ci.submit.diyaccounting.co.uk";
const DIYA_GL_BASE = "https://ci.diya-gl.co.uk/";
const MICRO_DOCUMENT = "register-micro-entity-companies-house-both-years.xhtml";

// DIY Accounting Submit's Companies House routes for one company, in the shapes the routes answer,
// with an officer's date of birth and nationality and a holder's address, which no book may take.
function companiesHouseRoutes({ sets, document = MICRO_DOCUMENT }) {
  const calls = [];
  const answers = {
    "/api/v1/companies-house/company/99000001": {
      companyNumber: "99000001",
      companyName: "EXAMPLE INFORMATION LTD",
      dateOfCreation: "2019-03-14",
      registeredOffice: { addressLine1: "1 Castle Street", cityOrTown: "Cardiff", postalCode: "CF10 1BS", country: "Wales" },
      accountsLastPeriodEnd: "2025-06-30",
      accountsNextPeriodStart: "2025-07-01",
      accountsNextPeriodEnd: "2026-06-30",
    },
    "/api/v1/companies-house/company/99000001/officers": {
      companyNumber: "99000001",
      officers: [
        {
          name: "PRYS, Owen",
          officerRole: "director",
          appointedOn: "2019-03-14",
          dateOfBirth: { month: 4, year: 1971 },
          nationality: "Welsh",
        },
      ],
    },
    "/api/v1/companies-house/company/99000001/filed-accounts": { companyNumber: "99000001", filedAccounts: sets, truncated: false },
    "/api/v1/companies-house/company/99000001/filed-accounts/MzQ1Njc4OTAxMg/document": {
      companyNumber: "99000001",
      ...sets[0],
      contentType: "application/xhtml+xml",
      document: readFileSync(join(FILED_ACCOUNTS, document), "utf8"),
    },
    "/api/v1/companies-house/company/99000001/filing-data": {
      madeUpDate: "2026-06-01",
      statementOfCapital: {
        shareCurrency: "GBP",
        totalAggregateNominalValue: "100",
        shares: [{ shareClass: "ORDINARY", numShares: "100", aggregateNominalValue: "100" }],
      },
      shareholdings: [
        { shareClass: "ORDINARY", numberHeld: "100", shareholders: [{ forename: "Owen", surname: "Prys", address: "7 Hidden Lane" }] },
      ],
    },
  };
  const fetch = vi.fn(async (url, init = {}) => {
    const { pathname } = new URL(url);
    calls.push({ pathname, method: init.method ?? "GET", body: init.body ? JSON.parse(init.body) : undefined });
    const answer = answers[pathname];
    if (!answer) return { ok: false, status: 404, json: async () => ({ message: `No route ${pathname}` }) };
    return { ok: true, status: 200, json: async () => answer };
  });
  return { fetch, calls };
}

const NEWEST_SET = {
  transactionId: "MzQ1Njc4OTAxMg",
  madeUpDate: "2025-06-30",
  filedOn: "2026-03-24",
  accountsType: "micro-entity",
  amended: false,
  paperFiled: false,
  ixbrl: true,
};

function signedInSession() {
  return createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
}

describe("a company's filed accounts and its next DIYA-GL book from Companies House", () => {
  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = SUBMIT_BASE;
    process.env.DIYA_GL_BASE_URL = DIYA_GL_BASE;
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    delete process.env.DIYA_GL_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("lists the sets of accounts the register holds and loads no DIYA-GL book", async () => {
    const routes = companiesHouseRoutes({ sets: [NEWEST_SET] });
    vi.stubGlobal("fetch", routes.fetch);
    const session = signedInSession();

    const answer = await getFiledAccounts(session, { companyNumber: " 99000001 " });

    expect(answer).toEqual({ companyNumber: "99000001", filedAccounts: [NEWEST_SET], truncated: false });
    expect(routes.calls.map((call) => call.pathname)).toEqual(["/api/v1/companies-house/company/99000001/filed-accounts"]);
    expect(session.book).toBeNull();
  });

  it("reads one set's iXBRL document as the session's DIYA-GL book of the year it covers, with a link the DIYA-GL app opens", async () => {
    const routes = companiesHouseRoutes({ sets: [NEWEST_SET] });
    vi.stubGlobal("fetch", routes.fetch);
    const session = signedInSession();

    const answer = await getFiledAccounts(session, { companyNumber: "99000001", transactionId: "MzQ1Njc4OTAxMg" });

    const filed = FILED_EXPECTED[MICRO_DOCUMENT];
    expect(answer).toMatchObject({
      companyNumber: "99000001",
      transactionId: "MzQ1Njc4OTAxMg",
      madeUpDate: "2025-06-30",
      accountsType: "micro-entity",
      period: { end: "2025-06-30" },
    });
    expect(answer.balanceSheet.capitalAndReserves).toBe(filed.balanceSheet.capitalAndReserves);
    expect(session.book.documentInfo.periodCoveredEnd).toContain("2025-06-30");
    expect(session.product).toBe("ltd");
    expect(answer.bookLink.startsWith("https://ci.diya-gl.co.uk/ltd.html#book=")).toBe(true);
    const carried = decodeBookFragment(answer.bookLink.split("#book=")[1]);
    expect(carried.toml).toContain("EXAMPLE INFORMATION LTD");
    expect(answer.bookLinkLength).toBe(answer.bookLink.split("#book=")[1].length);
  });

  it("links to the public DIYA-GL site when no DIYA-GL address is set", async () => {
    delete process.env.DIYA_GL_BASE_URL;
    const routes = companiesHouseRoutes({ sets: [NEWEST_SET] });
    vi.stubGlobal("fetch", routes.fetch);
    const session = signedInSession();

    const filed = await getFiledAccounts(session, { companyNumber: "99000001", transactionId: "MzQ1Njc4OTAxMg" });
    const started = await newBookFromCompaniesHouse(session, { companyNumber: "99000001" });

    expect(filed.bookLink.startsWith("https://diya-gl.co.uk/ltd.html#book=")).toBe(true);
    expect(started.bookLink.startsWith("https://diya-gl.co.uk/ltd.html#book=")).toBe(true);
    expect(session.book.openingBalances).toEqual(started.openingBalances);
  });

  it("starts the next period's DIYA-GL book on the balance sheet the newest filed accounts closed on, without a director's date of birth", async () => {
    const routes = companiesHouseRoutes({ sets: [NEWEST_SET] });
    vi.stubGlobal("fetch", routes.fetch);
    const session = signedInSession();

    const answer = await newBookFromCompaniesHouse(session, { companyNumber: "99000001" });

    expect(routes.calls.map((call) => call.pathname)).toEqual([
      "/api/v1/companies-house/company/99000001",
      "/api/v1/companies-house/company/99000001/officers",
      "/api/v1/companies-house/company/99000001/filed-accounts",
      "/api/v1/companies-house/company/99000001/filed-accounts/MzQ1Njc4OTAxMg/document",
    ]);
    expect(answer).toMatchObject({
      companyNumber: "99000001",
      companyName: "EXAMPLE INFORMATION LTD",
      fromFiledAccounts: true,
      withCapital: false,
      period: { start: "2025-07-01", end: "2026-06-30" },
    });
    expect(Array.isArray(answer.differences)).toBe(true);
    const filed = FILED_EXPECTED[MICRO_DOCUMENT].balanceSheet;
    const opening = answer.openingBalances;
    expect(opening.tradeCreditors).toBe(filed.creditorsWithinOneYear);
    expect((opening.shareCapital ?? 0) + opening.retainedEarnings).toBe(filed.capitalAndReserves);
    expect(session.book.openingBalances).toEqual(opening);
    const carried = decodeBookFragment(answer.bookLink.split("#book=")[1]);
    expect(carried.toml).toContain("PRYS");
    expect(JSON.stringify(session.book)).not.toMatch(/1971|Welsh/);
    expect(carried.toml).not.toMatch(/1971|Welsh/);
  });

  it("with a codesEntryId, writes in the statement of capital and the shareholders by name only", async () => {
    const routes = companiesHouseRoutes({ sets: [NEWEST_SET] });
    vi.stubGlobal("fetch", routes.fetch);
    const session = signedInSession();

    const answer = await newBookFromCompaniesHouse(session, {
      companyNumber: "99000001",
      codesEntryId: "entry-1",
      madeUpDate: "2026-06-01",
    });

    const filingData = routes.calls.find((call) => call.pathname.endsWith("/filing-data"));
    expect(filingData).toMatchObject({ method: "POST", body: { codesEntryId: "entry-1", madeUpDate: "2026-06-01" } });
    expect(answer.withCapital).toBe(true);
    expect(JSON.stringify(session.book)).toContain("Prys");
    expect(JSON.stringify(session.book)).not.toContain("Hidden Lane");
  });

  it("starts an empty DIYA-GL book and says why when the newest filed accounts were filed on paper", async () => {
    const routes = companiesHouseRoutes({ sets: [{ ...NEWEST_SET, paperFiled: true, ixbrl: false }] });
    vi.stubGlobal("fetch", routes.fetch);
    const session = signedInSession();

    const answer = await newBookFromCompaniesHouse(session, { companyNumber: "99000001" });

    expect(answer).toMatchObject({ fromFiledAccounts: false, filedAccountsNotRead: "paper" });
    expect(routes.calls.some((call) => call.pathname.endsWith("/document"))).toBe(false);
    expect(session.book.documentInfo.periodCoveredEnd).toContain("2026-06-30");
  });

  it("starts an empty DIYA-GL book and gives the reason when the newest filed accounts state only their own year", async () => {
    const routes = companiesHouseRoutes({
      sets: [NEWEST_SET],
      document: "register-micro-entity-filleted-digita-current-year-only.xhtml",
    });
    vi.stubGlobal("fetch", routes.fetch);
    const session = signedInSession();

    const answer = await newBookFromCompaniesHouse(session, { companyNumber: "99000001" });

    expect(answer.fromFiledAccounts).toBe(false);
    expect(answer.filedAccountsNotRead).toMatch(/prior-year/);
    expect(session.book.documentInfo.periodCoveredEnd).toContain("2026-06-30");
    expect(answer.bookLink.startsWith("https://ci.diya-gl.co.uk/ltd.html#book=")).toBe(true);
  });

  it("starts an empty DIYA-GL book and gives the reason when the newest set's document cannot be fetched", async () => {
    const routes = companiesHouseRoutes({ sets: [{ ...NEWEST_SET, transactionId: "Tm9Eb2N1bWVudA" }] });
    vi.stubGlobal("fetch", routes.fetch);
    const session = signedInSession();

    const answer = await newBookFromCompaniesHouse(session, { companyNumber: "99000001" });

    expect(answer).toMatchObject({ fromFiledAccounts: false, filedAccountsNotRead: expect.stringContaining("/document") });
    expect(session.book.documentInfo.periodCoveredEnd).toContain("2026-06-30");
  });

  it("refuses a call with no company number", async () => {
    await expect(getFiledAccounts(signedInSession(), {})).rejects.toThrow("get_filed_accounts requires companyNumber");
    await expect(newBookFromCompaniesHouse(signedInSession(), {})).rejects.toThrow("new_book_from_companies_house requires companyNumber");
  });

  it("registers both as reads of Companies House on the local server", () => {
    for (const name of ["get_filed_accounts", "new_book_from_companies_house"]) {
      expect(TOOLS[name].annotations, name).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: true });
      expect(TOOLS[name].title, name).toMatch(/\S/);
    }
    expect(TOOLS.get_filed_accounts.handler).toBe(getFiledAccounts);
    expect(TOOLS.new_book_from_companies_house.handler).toBe(newBookFromCompaniesHouse);
  });
});
