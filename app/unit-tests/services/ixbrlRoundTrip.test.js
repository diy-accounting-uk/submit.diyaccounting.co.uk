// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/ixbrlRoundTrip.test.js
// The accounts our builders write, read back by the diya-gl iXBRL reader, carry the figures they were built from.

import { readFileSync } from "node:fs";
import { describe, test, expect } from "vitest";
import { mapIxbrlAccounts } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-accounts.js";
import { readIxbrl } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-reader.js";
import { SMALL_COMPANY_BANK_LINES_CASE_INPUT, SMALL_COMPANY_FORMAT_2_CASE_INPUT } from "@app/test-helpers/accountsDocumentCases.js";
import {
  buildSmallCompanyAccounts,
  SMALL_COMPANY_FORMAT_2_PROFIT_AND_LOSS_LINES,
  FORMAT_2_PROFIT_AND_LOSS_CONCEPT_KEY,
} from "@app/services/smallCompanyAccountsIxbrl.js";
import { CONCEPTS } from "@app/services/accountsIxbrlCommon.js";
import { buildAccountsIxbrl, extractAndValidateAccountsParameters } from "@app/functions/companies-house/companiesHouseAccountsPost.js";

const cases = JSON.parse(readFileSync("scripts/fixtures/companies-house-test-service-cases.json", "utf8")).filter(
  (testCase) => testCase.type === "accounts",
);

function builtDocument(testCase) {
  const { name, type, govTestScenario, expectedOutcome, ...requestBody } = testCase;
  const errors = [];
  const accounts = extractAndValidateAccountsParameters({ body: JSON.stringify(requestBody) }, errors);
  expect(errors).toEqual([]);
  return buildAccountsIxbrl(accounts);
}

function figuresOf(mapped, lines) {
  return Object.fromEntries(lines.filter((line) => line in mapped).map((line) => [line, mapped[line]]));
}

describe("the builders' accounts read back through the diya-gl reader", () => {
  test("the fixture holds the four accounts cases, a revision of each, and two going concern answers", () => {
    expect(cases.map((testCase) => testCase.name)).toEqual([
      "micro-entity-accounts",
      "micro-entity-accounts-dormant",
      "small-company-accounts-full",
      "small-company-accounts-filleted",
      "micro-entity-accounts-revised",
      "micro-entity-accounts-dormant-revised",
      "small-company-accounts-full-revised",
      "small-company-accounts-filleted-revised",
      "micro-entity-accounts-not-going-concern",
      "small-company-accounts-full-material-uncertainty",
    ]);
  });

  test.each(cases.filter((testCase) => !testCase.smallCompany))(
    "$name: the micro-entity balance sheets, period, employees and director",
    (testCase) => {
      const mapped = mapIxbrlAccounts(builtDocument(testCase), { regime: "micro", companyNumber: testCase.companyNumber });

      expect(mapped.regime).toBe("micro");
      expect(mapped.company).toEqual({ number: testCase.companyNumber, name: testCase.companyName });
      expect(mapped.period).toEqual({ start: testCase.periodStart, end: testCase.periodEnd });
      expect(mapped.dormant).toBe(Boolean(testCase.dormant));
      for (const year of ["currentYear", "priorYear"]) {
        expect(figuresOf(mapped.balanceSheet[year], Object.keys(testCase.balanceSheet[year]))).toEqual(testCase.balanceSheet[year]);
      }
      expect(mapped.averageEmployees).toBe(testCase.averageEmployees);
      expect(mapped.signer).toBe(testCase.director.name);
      expect(mapped.approvalDate).toBe(testCase.director.dateApproved);
      if (testCase.dormant) {
        expect(mapped.shareNote.nominalValue).toBe(testCase.nominalValue);
        expect(mapped.shareNote.shares).toBe(testCase.balanceSheet.currentYear.calledUpShareCapital / testCase.nominalValue);
      }
    },
  );

  test.each(cases.filter((testCase) => testCase.smallCompany))(
    "$name: the small company balance sheets, profit and loss, note and directors",
    (testCase) => {
      const small = testCase.smallCompany;
      const mapped = mapIxbrlAccounts(builtDocument(testCase), { regime: "small", companyNumber: testCase.companyNumber });

      expect(mapped.regime).toBe("small");
      expect(mapped.period).toEqual({ start: testCase.periodStart, end: testCase.periodEnd });
      expect(mapped.filleted).toBe(small.filleted);
      for (const year of ["currentYear", "priorYear"]) {
        expect(figuresOf(mapped.balanceSheet[year], Object.keys(small.balanceSheet[year]))).toEqual(small.balanceSheet[year]);
      }
      if (small.filleted) {
        expect(mapped.profitAndLoss).toBeNull();
      } else {
        for (const year of ["currentYear", "priorYear"]) {
          expect(figuresOf(mapped.profitAndLoss[year], Object.keys(small.profitAndLoss[year]))).toEqual(small.profitAndLoss[year]);
        }
      }
      expect(mapped.fixedAssetNote).toEqual(small.fixedAssetNote);
      expect(mapped.averageEmployees).toBe(testCase.averageEmployees);
      expect(mapped.principalActivity).toBe(small.principalActivity);
      expect(mapped.directors).toEqual(small.filleted ? [testCase.director.name] : small.directors);
      expect(mapped.signer).toBe(testCase.director.name);
    },
  );

  test("a micro-entity document is refused by the small company page and the reverse", () => {
    const micro = builtDocument(cases[0]);
    const small = builtDocument(cases[2]);

    expect(() => mapIxbrlAccounts(micro, { regime: "small" })).toThrow(/micro-entity/);
    expect(() => mapIxbrlAccounts(small, { regime: "micro" })).toThrow(/small company/);
  });

  test("a document for another company number is refused", () => {
    expect(() => mapIxbrlAccounts(builtDocument(cases[0]), { companyNumber: "99999999" })).toThrow(/99999999/);
  });

  test("a Format 2 small company document reads back with the figures it was built from", () => {
    const { facts } = readIxbrl(buildSmallCompanyAccounts(SMALL_COMPANY_FORMAT_2_CASE_INPUT));
    const valueOf = (localName, periodEnd) => {
      const fact = facts.find(
        (candidate) =>
          candidate.localName === localName && candidate.period.endDate === periodEnd && Object.keys(candidate.dimensions).length === 0,
      );
      return fact ? Number(fact.value) : undefined;
    };
    const priorPeriodEnd = new Date(Date.parse(SMALL_COMPANY_FORMAT_2_CASE_INPUT.periodStart) - 86400000).toISOString().slice(0, 10);
    for (const [year, periodEnd] of [
      ["current", SMALL_COMPANY_FORMAT_2_CASE_INPUT.periodEnd],
      ["prior", priorPeriodEnd],
    ]) {
      for (const line of SMALL_COMPANY_FORMAT_2_PROFIT_AND_LOSS_LINES) {
        const { name } = CONCEPTS[FORMAT_2_PROFIT_AND_LOSS_CONCEPT_KEY[line]];
        expect(valueOf(name, periodEnd), `${year} ${line}`).toBe(SMALL_COMPANY_FORMAT_2_CASE_INPUT.profitAndLoss[year][line]);
      }
    }
  });

  test("a Format 2 small company document maps to the Format 2 line set for both years", () => {
    const mapped = mapIxbrlAccounts(buildSmallCompanyAccounts(SMALL_COMPANY_FORMAT_2_CASE_INPUT), {
      regime: "small",
      companyNumber: SMALL_COMPANY_FORMAT_2_CASE_INPUT.companyNumber,
    });

    expect(mapped.profitAndLoss.format).toBe(2);
    for (const [year, builtYear] of [
      ["currentYear", "current"],
      ["priorYear", "prior"],
    ]) {
      const built = SMALL_COMPANY_FORMAT_2_CASE_INPUT.profitAndLoss[builtYear];
      expect(figuresOf(mapped.profitAndLoss[year], SMALL_COMPANY_FORMAT_2_PROFIT_AND_LOSS_LINES), year).toEqual(
        Object.fromEntries(SMALL_COMPANY_FORMAT_2_PROFIT_AND_LOSS_LINES.map((line) => [line, built[line]])),
      );
    }
  });

  test("a small company document with bank, tax and accruals lines reads back all four figures for both years", () => {
    const mapped = mapIxbrlAccounts(buildSmallCompanyAccounts(SMALL_COMPANY_BANK_LINES_CASE_INPUT), {
      regime: "small",
      companyNumber: SMALL_COMPANY_BANK_LINES_CASE_INPUT.companyNumber,
    });
    const lines = ["bankLoansOverdrafts", "bankLoansAfterOneYear", "taxationSocialSecurity", "accruals"];

    for (const [year, builtYear] of [
      ["currentYear", "current"],
      ["priorYear", "prior"],
    ]) {
      const built = SMALL_COMPANY_BANK_LINES_CASE_INPUT.balanceSheet[builtYear];
      expect(figuresOf(mapped.balanceSheet[year], lines), year).toEqual(Object.fromEntries(lines.map((line) => [line, built[line]])));
    }
  });
});
