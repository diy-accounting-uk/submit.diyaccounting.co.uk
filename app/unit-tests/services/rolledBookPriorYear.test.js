// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/rolledBookPriorYear.test.js
// A Company book rolled forward states its previous year: both accounts derivations take that year's
// profit and loss account and average number of employees as the prior year, and each document prints
// the prior employee count on the prior-year context.

import path from "node:path";
import { beforeAll, describe, test, expect } from "vitest";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";
import { readIxbrl } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-reader.js";
import { deriveMicroEntityAccounts } from "@app/services/microEntityAccounts.js";
import { deriveSmallCompanyAccounts } from "@app/services/smallCompanyAccounts.js";
import { buildMicroEntityAccounts } from "@app/services/microEntityAccountsIxbrl.js";
import { buildSmallCompanyAccounts, profitAndLossProblems } from "@app/services/smallCompanyAccountsIxbrl.js";
import { ixbrlStructureProblems } from "@app/lib/ixbrlStructure.js";
import { SMALL_COMPANY_CASE_INPUT } from "@app/test-helpers/accountsDocumentCases.js";

const PLAIN_BOOK = path.join(process.cwd(), "fixtures/diya-gl/precision-code-ltd");
const REGISTERED_OFFICE = { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" };

function employeeFacts(xhtml) {
  return readIxbrl(xhtml)
    .facts.filter((fact) => fact.localName === "AverageNumberEmployeesDuringPeriod")
    .map((fact) => ({ end: fact.period.endDate, value: Number(fact.value) }));
}

describe("accounts from a book rolled forward from the year before", () => {
  let lastYear;
  let rolled;
  beforeAll(async () => {
    lastYear = loadDiyaGlData(PLAIN_BOOK);
    rolled = await DIYA_GL_TOOLS.roll_forward.handler({ book: null, lines: null }, lastYear);
  });

  test("the small company accounts take last year's profit and loss account and employee count as the prior year", async () => {
    const before = await deriveSmallCompanyAccounts(lastYear);
    const accounts = await deriveSmallCompanyAccounts({ book: rolled.book, lines: rolled.lines });
    // The rolled book holds the tax that the year's workbook worked out.
    const { tax: _tax, profit: _profit, ...beforeTax } = before.profitAndLoss.currentYear;
    expect(accounts.profitAndLoss.priorYear).toMatchObject(beforeTax);
    expect(profitAndLossProblems(accounts.profitAndLoss.priorYear)).toEqual([]);
    expect(accounts.priorAverageNumberOfEmployees).toBe(before.averageNumberOfEmployees);
    expect(accounts.priorYearSource).toBe("rolled");
  });

  test("the rolled year's tax and profit are the ones that its accounts stated", async () => {
    const before = await deriveSmallCompanyAccounts(lastYear);
    const accounts = await deriveSmallCompanyAccounts({ book: rolled.book, lines: rolled.lines });
    expect(before.profitAndLoss.currentYear.tax).toBe(31282);
    expect(accounts.profitAndLoss.priorYear.tax).toBe(31282);
    expect(accounts.profitAndLoss.priorYear.profit).toBe(before.profitAndLoss.currentYear.profit);
  });

  test("the micro-entity accounts take last year's turnover and employee count", async () => {
    const before = await deriveMicroEntityAccounts(lastYear);
    const accounts = await deriveMicroEntityAccounts({ book: rolled.book, lines: rolled.lines });
    expect(accounts.priorYearProfitAndLoss.turnover).toBe(before.profitAndLoss.turnover);
    expect(accounts.priorAverageNumberOfEmployees).toBe(before.averageNumberOfEmployees);
    expect(accounts.priorYearSource).toBe("rolled");
  });

  test("last year's bank interest paid is interest payable in the prior year, as it is in the current year", async () => {
    const before = await deriveSmallCompanyAccounts(lastYear);
    const priorYear = rolled.book["diya-gl:priorYear"];
    const withInterest = {
      ...rolled.book,
      "diya-gl:priorYear": { ...priorYear, profitAndLoss: { ...priorYear.profitAndLoss, bankInterestPaid: 500 } },
    };
    const accounts = await deriveSmallCompanyAccounts({ book: withInterest, lines: rolled.lines });
    const prior = accounts.profitAndLoss.priorYear;
    expect(prior.interestPayable).toBe(500);
    expect(prior.administrativeExpenses).toBe(before.profitAndLoss.currentYear.administrativeExpenses);
    expect(prior.operatingProfit).toBe(before.profitAndLoss.currentYear.operatingProfit);
    expect(prior.profitBeforeTax).toBe(before.profitAndLoss.currentYear.profitBeforeTax - 500);
    expect(profitAndLossProblems(prior)).toEqual([]);
  });

  test("a book that states no previous year gives no prior-year profit and loss account or employee count", async () => {
    const small = await deriveSmallCompanyAccounts(lastYear);
    const micro = await deriveMicroEntityAccounts(lastYear);
    expect(small.profitAndLoss).not.toHaveProperty("priorYear");
    expect(small).not.toHaveProperty("priorAverageNumberOfEmployees");
    expect(micro).not.toHaveProperty("priorYearProfitAndLoss");
    expect(micro).not.toHaveProperty("priorYearSource");
  });

  test("the small company document prints both years' employee counts and profit and loss accounts", async () => {
    const accounts = await deriveSmallCompanyAccounts({ book: rolled.book, lines: rolled.lines });
    const xhtml = buildSmallCompanyAccounts({
      companyNumber: accounts.companyNumber,
      companyName: accounts.companyName,
      registeredOffice: REGISTERED_OFFICE,
      periodStart: accounts.periodStart,
      periodEnd: accounts.periodEnd,
      averageNumberOfEmployees: 4,
      priorAverageNumberOfEmployees: accounts.priorAverageNumberOfEmployees,
      directorName: accounts.directorName,
      directors: accounts.directors,
      directorsAdvances: (accounts.directorsAdvances ?? []).map((advance) => ({ ...advance, terms: "Interest free" })),
      dateOfApproval: "2027-06-01",
      principalActivity: "Software development",
      accountingPolicies: "Prepared under FRS 102 Section 1A.",
      balanceSheet: { current: accounts.balanceSheet.currentYear, prior: accounts.balanceSheet.priorYear },
      profitAndLoss: { current: accounts.profitAndLoss.currentYear, prior: accounts.profitAndLoss.priorYear },
      statementsAccepted: {
        section477Exemption: true,
        membersNotRequiredAudit: true,
        directorsResponsibilities: true,
        smallCompaniesRegime: true,
      },
    });
    expect(ixbrlStructureProblems(xhtml)).toEqual([]);
    expect(employeeFacts(xhtml)).toEqual([
      { end: accounts.periodEnd, value: 4 },
      { end: accounts.priorBalanceSheetDate, value: accounts.priorAverageNumberOfEmployees },
    ]);
    expect(xhtml).toContain("The average number of employees in the previous period was");
  });
});

describe("the employees note's prior-year count", () => {
  const MICRO = {
    companyNumber: "00000006",
    companyName: "TEST LTD",
    registeredOffice: REGISTERED_OFFICE,
    periodStart: "2025-01-01",
    periodEnd: "2025-12-31",
    averageNumberOfEmployees: 2,
    directorName: "Jo Director",
    dateOfApproval: "2026-01-15",
    balanceSheet: {
      current: {
        fixedAssets: 1000,
        currentAssets: 5000,
        creditorsWithinOneYear: 2000,
        creditorsAfterOneYear: 0,
        calledUpShareCapital: 100,
        profitAndLossAccount: 3900,
        capitalAndReserves: 4000,
      },
      prior: {
        fixedAssets: 900,
        currentAssets: 3500,
        creditorsWithinOneYear: 1500,
        creditorsAfterOneYear: 0,
        calledUpShareCapital: 100,
        profitAndLossAccount: 2800,
        capitalAndReserves: 2900,
      },
    },
  };

  test("a micro-entity document states the prior count on the previous year's duration", () => {
    const xhtml = buildMicroEntityAccounts({ ...MICRO, priorAverageNumberOfEmployees: 1 });
    expect(ixbrlStructureProblems(xhtml)).toEqual([]);
    expect(employeeFacts(xhtml)).toEqual([
      { end: "2025-12-31", value: 2 },
      { end: "2024-12-31", value: 1 },
    ]);
  });

  test("a filleted small company document states the prior count on a plain prior-year duration", () => {
    const xhtml = buildSmallCompanyAccounts({ ...SMALL_COMPANY_CASE_INPUT, filleted: true, priorAverageNumberOfEmployees: 1 });
    expect(ixbrlStructureProblems(xhtml)).toEqual([]);
    const facts = employeeFacts(xhtml);
    expect(facts).toHaveLength(2);
    expect(facts[1].value).toBe(1);
    expect(facts[1].end < facts[0].end).toBe(true);
  });

  test("a micro-entity document without a prior count states the current year's alone", () => {
    expect(employeeFacts(buildMicroEntityAccounts(MICRO))).toEqual([{ end: "2025-12-31", value: 2 }]);
  });
});
