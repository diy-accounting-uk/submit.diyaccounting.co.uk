// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// small-company-accounts.test.js -- derive_small_company_accounts over the two example company
// books: the profit and loss and balance sheet sub-lines equal the engine's published statements
// in whole pounds, every identity the filing checks holds, the fixed asset note balances to the
// balance sheet, and the derived figures render through buildSmallCompanyAccounts.

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { companyBookResults } from "../../app/services/companyBookResults.js";
import {
  buildSmallCompanyAccounts,
  profitAndLossProblems,
  fixedAssetNoteNetBookValue,
} from "../../app/services/smallCompanyAccountsIxbrl.js";
import { parseXmlDocument } from "../../app/test-helpers/xmlDocument.js";
import { deriveSmallCompanyAccounts } from "../lib/accounts-tools.js";
import { createSession, openBook } from "../lib/book-tools.js";
import { TOOLS } from "../lib/server.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");

const EXAMPLES = [
  { name: "BrickWork Pro Ltd", dir: "brickwork-pro-ltd-vat", director: "Mike Brown" },
  { name: "Precision Code Ltd", dir: "precision-code-ltd-full", director: "Carol Smith" },
];

describe("derive_small_company_accounts", () => {
  for (const example of EXAMPLES) {
    describe(example.name, () => {
      let session;
      let results;
      let answer;
      beforeAll(async () => {
        session = createSession();
        await openBook(session, { path: join(FIXTURES, example.dir) });
        ({ results } = await companyBookResults(session.book, session.lines));
        answer = await deriveSmallCompanyAccounts(session);
      });

      it("takes the company, the period and the directors from the book", () => {
        expect(answer.companyName).toBe(example.name);
        expect(answer.periodStart).toBe("2025-04-01");
        expect(answer.periodEnd).toBe("2026-03-31");
        expect(answer.directorName).toBe(example.director);
        expect(answer.directors).toContain(example.director);
      });

      it("answers every profit and loss line from the published account, grants as other operating income and bank interest paid as interest payable, in whole pounds with every subtotal holding", () => {
        const pl = answer.profitAndLoss.currentYear;
        const sheet = results["PubP&L"];
        const grants = Math.round(sheet.F8 ?? 0) || 0;
        const bankInterestPaid = Math.round(results["MnthP&L"].B35 ?? 0) || 0;
        expect(pl.turnover).toBe(Math.round(sheet.F9) - grants);
        expect(pl.otherOperatingIncome).toBe(grants);
        expect(pl.costOfSales).toBe(Math.round(sheet.F16));
        // The administrative expenses take the pound that rounding each other line alone leaves.
        expect(Math.abs(pl.administrativeExpenses - (sheet.F44 - bankInterestPaid))).toBeLessThan(2);
        expect(pl.interestPayable).toBe(bankInterestPaid);
        expect(pl.profitBeforeTax).toBe(Math.round(sheet.F49));
        expect(pl.tax).toBe(Math.round(sheet.F50));
        expect(profitAndLossProblems(pl)).toEqual([]);
        for (const value of Object.values(pl)) expect(Number.isInteger(value)).toBe(true);
      });

      it("answers the balance sheet sub-lines from the published balance sheet and the identities hold", () => {
        const year = answer.balanceSheet.currentYear;
        const sheet = results.PubBalSht;
        expect(year.fixedAssets).toBe(Math.round(sheet.F6));
        expect(year.stocks).toBe(Math.round(sheet.E10));
        expect(year.debtors).toBe(Math.round(sheet.E11));
        expect(year.cashAtBank).toBe(Math.round(sheet.E12));
        const leasesAndHirePurchaseWithinOneYear =
          Math.round((results["Fixedassets.xlsx!HPfinance"]?.M2 ?? 0) + (results["Fixedassets.xlsx!Leases"]?.AC15 ?? 0)) || 0;
        expect(year.bankLoansOverdrafts).toBe(Math.round(sheet.E19) - leasesAndHirePurchaseWithinOneYear);
        expect(year.tradeCreditors).toBe(Math.round(sheet.E16));
        expect(year.corporationTax).toBe(Math.round(sheet.E17));
        expect(year.taxationSocialSecurity).toBe(Math.round(sheet.E18));
        // The sheet shows the directors' loan (E29) as due after more than one year. It has no term, so it is due within one.
        expect(year.otherCreditors).toBe(leasesAndHirePurchaseWithinOneYear + Math.round(sheet.E29));
        expect(year.creditorsAfterOneYear).toBe(Math.round(sheet.F31 - sheet.E29) || 0);
        expect(year.calledUpShareCapital).toBe(Math.round(sheet.F36));
        const netAssets =
          year.fixedAssets +
          year.stocks +
          year.debtors +
          year.cashAtBank -
          year.bankLoansOverdrafts -
          year.tradeCreditors -
          year.corporationTax -
          year.taxationSocialSecurity -
          year.otherCreditors -
          year.creditorsAfterOneYear;
        expect(netAssets).toBe(year.capitalAndReserves);
        expect(year.calledUpShareCapital + year.profitAndLossAccount).toBe(year.capitalAndReserves);
      });

      it("derives a prior-year balance sheet that balances and no prior-year profit and loss account", () => {
        const year = answer.balanceSheet.priorYear;
        const netAssets =
          year.fixedAssets +
          year.stocks +
          year.debtors +
          year.cashAtBank -
          year.bankLoansOverdrafts -
          year.tradeCreditors -
          year.corporationTax -
          year.taxationSocialSecurity -
          year.otherCreditors -
          year.creditorsAfterOneYear;
        expect(netAssets).toBe(year.capitalAndReserves);
        expect(answer.profitAndLoss.priorYear).toBeUndefined();
      });

      it("renders through buildSmallCompanyAccounts once the typed fields are added", () => {
        const fixedAssetNote = Object.keys(answer.fixedAssetNote).length > 0 ? answer.fixedAssetNote : undefined;
        if (fixedAssetNote) {
          expect(Math.abs(fixedAssetNoteNetBookValue(fixedAssetNote) - answer.balanceSheet.currentYear.fixedAssets)).toBeLessThan(5);
        }
        const xhtml = buildSmallCompanyAccounts({
          companyNumber: "00000007",
          companyName: answer.companyName,
          registeredOffice: { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" },
          periodStart: answer.periodStart,
          periodEnd: answer.periodEnd,
          priorBalanceSheetDate: answer.priorBalanceSheetDate,
          averageNumberOfEmployees: answer.averageNumberOfEmployees,
          principalActivity: "Trading",
          accountingPolicies: "Historical cost convention.",
          directors: answer.directors,
          directorName: answer.directorName,
          dateOfApproval: "2026-06-30",
          balanceSheet: { current: answer.balanceSheet.currentYear, prior: answer.balanceSheet.priorYear },
          profitAndLoss: { current: answer.profitAndLoss.currentYear },
        });
        expect(() => parseXmlDocument(xhtml)).not.toThrow();
        expect(xhtml).toContain('name="core:TurnoverRevenue"');
      });
    });
  }

  it("refuses before a book is open, and is registered on the server with no inputs", async () => {
    await expect(deriveSmallCompanyAccounts(createSession())).rejects.toThrow(/Call open_book first/);
    expect(TOOLS.derive_small_company_accounts.handler).toBe(deriveSmallCompanyAccounts);
    expect(TOOLS.derive_small_company_accounts.inputSchema).toEqual({});
  });
});
