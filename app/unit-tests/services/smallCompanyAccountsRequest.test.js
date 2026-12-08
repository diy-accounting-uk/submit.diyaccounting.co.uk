// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/smallCompanyAccountsRequest.test.js

import { describe, test, expect } from "vitest";
import { extractAndValidateSmallCompany } from "@app/services/smallCompanyAccountsRequest.js";
import {
  SMALL_COMPANY_CASE_INPUT,
  SMALL_COMPANY_FORMAT_2_CASE_INPUT,
  SMALL_COMPANY_EVERY_LINE_CASE_INPUT,
} from "@app/test-helpers/accountsDocumentCases.js";

const STATEMENTS = {
  section477Exemption: true,
  membersNotRequiredAudit: true,
  directorsResponsibilities: true,
  smallCompaniesRegime: true,
};

function sectionFrom(caseInput, overrides = {}) {
  return {
    principalActivity: caseInput.principalActivity,
    accountingPolicies: caseInput.accountingPolicies,
    goingConcernBasis: caseInput.goingConcernBasis,
    directors: caseInput.directors,
    balanceSheet: { currentYear: caseInput.balanceSheet.current, priorYear: caseInput.balanceSheet.prior },
    profitAndLoss: { currentYear: caseInput.profitAndLoss.current, priorYear: caseInput.profitAndLoss.prior },
    fixedAssetNote: caseInput.fixedAssetNote,
    ...overrides,
  };
}

function validate(section) {
  const errors = [];
  const result = extractAndValidateSmallCompany(section, STATEMENTS, errors);
  return { result, errors };
}

describe("services/smallCompanyAccountsRequest profit and loss format", () => {
  test("a Format 1 body without a format validates as Format 1", () => {
    const { result, errors } = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT));
    expect(errors).toEqual([]);
    expect(result.profitAndLossFormat).toBe(1);
    expect(result.profitAndLoss.current).toEqual({
      ...SMALL_COMPANY_CASE_INPUT.profitAndLoss.current,
      distributionCosts: 0,
      otherOperatingIncome: 0,
      interestPayable: 0,
    });
  });

  test("a Format 1 year with distribution costs, other operating income and interest payable adds up through them", () => {
    const current = {
      turnover: 100000,
      costOfSales: 40000,
      grossProfit: 60000,
      distributionCosts: 5000,
      administrativeExpenses: 20000,
      otherOperatingIncome: 3000,
      operatingProfit: 38000,
      interestReceivable: 100,
      interestPayable: 1100,
      profitBeforeTax: 37000,
      tax: 7000,
      profit: 30000,
    };
    const body = sectionFrom(SMALL_COMPANY_CASE_INPUT);
    body.profitAndLoss = { currentYear: current, priorYear: current };
    const { result, errors } = validate(body);
    expect(errors).toEqual([]);
    expect(result.profitAndLoss.current).toEqual(current);
    const { errors: wrong } = validate({
      ...body,
      profitAndLoss: { currentYear: { ...current, interestPayable: 1000 }, priorYear: current },
    });
    expect(wrong.join(" ")).toContain("profitBeforeTax must equal operatingProfit plus interestReceivable less interestPayable");
  });

  test("a Format 2 body validates and keeps the Format 2 lines for both years", () => {
    const { result, errors } = validate(sectionFrom(SMALL_COMPANY_FORMAT_2_CASE_INPUT, { profitAndLossFormat: 2 }));
    expect(errors).toEqual([]);
    expect(result.profitAndLossFormat).toBe(2);
    expect(result.profitAndLoss.current).toEqual(SMALL_COMPANY_FORMAT_2_CASE_INPUT.profitAndLoss.current);
    expect(result.profitAndLoss.prior).toEqual(SMALL_COMPANY_FORMAT_2_CASE_INPUT.profitAndLoss.prior);
  });

  test("a Format 2 body that names no format is refused for its missing Format 1 lines", () => {
    const { errors } = validate(sectionFrom(SMALL_COMPANY_FORMAT_2_CASE_INPUT));
    expect(errors).toContain("Invalid or missing smallCompany.profitAndLoss.currentYear.costOfSales");
  });

  test("a Format 1 body that names Format 2 is refused for its missing Format 2 lines", () => {
    const { errors } = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { profitAndLossFormat: 2 }));
    expect(errors).toContain("Invalid or missing smallCompany.profitAndLoss.currentYear.changeInStocks");
  });

  test("a format other than 1 or 2 is refused", () => {
    const { errors } = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { profitAndLossFormat: 3 }));
    expect(errors).toContain("Invalid smallCompany.profitAndLossFormat - must be 1 or 2");
  });

  test("a Format 2 operating profit that is not the lines above it is refused", () => {
    const broken = { ...SMALL_COMPANY_FORMAT_2_CASE_INPUT.profitAndLoss.current, operatingProfit: 1 };
    const { errors } = validate(
      sectionFrom(SMALL_COMPANY_FORMAT_2_CASE_INPUT, {
        profitAndLossFormat: 2,
        profitAndLoss: { currentYear: broken },
      }),
    );
    expect(errors.some((message) => message.includes("operatingProfit must equal turnover plus"))).toBe(true);
  });
});

describe("services/smallCompanyAccountsRequest optional lines, policies and controlling party", () => {
  const withYear = (extra) => {
    const section = sectionFrom(SMALL_COMPANY_CASE_INPUT);
    section.balanceSheet = { ...section.balanceSheet, currentYear: { ...section.balanceSheet.currentYear, ...extra } };
    return section;
  };

  test("an absent bank or taxation line reads as 0", () => {
    const { result, errors } = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT));
    expect(errors).toEqual([]);
    expect(result.balanceSheet.current).toMatchObject({
      bankLoansOverdrafts: 0,
      taxationSocialSecurity: 0,
      accruals: 0,
      bankLoansAfterOneYear: 0,
    });
  });

  test("a negative or fractional line is refused", () => {
    expect(validate(withYear({ bankLoansOverdrafts: -5 })).errors.join(" ")).toContain("bankLoansOverdrafts");
    expect(validate(withYear({ taxationSocialSecurity: 1.5 })).errors.join(" ")).toContain("taxationSocialSecurity");
  });

  test("bank loans after one year above the creditors after one year are refused", () => {
    const { errors } = validate(withYear({ bankLoansAfterOneYear: 2500 }));
    expect(errors).toContain("smallCompany.balanceSheet.currentYear.bankLoansAfterOneYear must not be more than creditorsAfterOneYear");
  });

  test("a debtors split that does not add up to the debtors is refused and one that does is kept", () => {
    const base = SMALL_COMPANY_CASE_INPUT.balanceSheet.current;
    const wrong = validate(withYear({ tradeDebtors: 1 })).errors.join(" ");
    expect(wrong).toContain(
      `tradeDebtors, otherDebtors, amountsOwedByDirectors, calledUpShareCapitalNotPaidInDebtors, debtorsAfterOneYear and prepayments (1) must add up to debtors (${base.debtors})`,
    );
    const { result, errors } = validate(withYear({ tradeDebtors: base.debtors - 100, otherDebtors: 60, prepayments: 40 }));
    expect(errors).toEqual([]);
    expect(result.balanceSheet.current).toMatchObject({ tradeDebtors: base.debtors - 100, otherDebtors: 60, prepayments: 40 });
  });

  test("debtors due after more than one year count in the debtors split and deferred tax stays within the provisions", () => {
    const base = SMALL_COMPANY_CASE_INPUT.balanceSheet.current;
    const { result, errors } = validate(withYear({ tradeDebtors: base.debtors - 100, debtorsAfterOneYear: 100 }));
    expect(errors).toEqual([]);
    expect(result.balanceSheet.current).toMatchObject({ debtorsAfterOneYear: 100 });
    const tooMuch = validate(withYear({ deferredTax: 50 })).errors.join(" ");
    expect(tooMuch).toContain("deferredTax (50) must not be more than provisionsForLiabilities (0)");
  });

  test("reads the deferred tax charge of each year, a credit negative, and refuses a prior year without a prior profit and loss account", () => {
    const { result, errors } = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { deferredTaxCharge: { currentYear: -40 } }));
    expect(errors).toEqual([]);
    expect(result.deferredTaxCharge).toEqual({ current: -40 });
    const withoutPriorProfitAndLoss = sectionFrom(SMALL_COMPANY_CASE_INPUT, {
      profitAndLoss: { currentYear: SMALL_COMPANY_CASE_INPUT.profitAndLoss.current },
      deferredTaxCharge: { currentYear: 10, priorYear: 5 },
    });
    const prior = validate(withoutPriorProfitAndLoss).errors;
    expect(prior).toContain("smallCompany.deferredTaxCharge.priorYear needs smallCompany.profitAndLoss.priorYear");
    const fraction = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { deferredTaxCharge: { currentYear: 1.5 } })).errors;
    expect(fraction).toContain("Invalid smallCompany.deferredTaxCharge.currentYear - must be a whole number of pounds");
  });

  test("the directors loan and group balances stay within the creditors after one year", () => {
    const base = SMALL_COMPANY_CASE_INPUT.balanceSheet.current;
    const { errors } = validate(withYear({ amountsOwedToDirectors: base.creditorsAfterOneYear + 1 }));
    expect(errors.join(" ")).toContain("must not be more than creditorsAfterOneYear");
    const kept = validate(withYear({ amountsOwedToDirectors: 1, amountsOwedToGroupUndertakings: 2 }));
    expect(kept.errors).toEqual([]);
    expect(kept.result.balanceSheet.current).toMatchObject({ amountsOwedToDirectors: 1, amountsOwedToGroupUndertakings: 2 });
  });

  test("provisions for liabilities enter the net assets check", () => {
    const base = SMALL_COMPANY_CASE_INPUT.balanceSheet.current;
    const { errors } = validate(withYear({ provisionsForLiabilities: 100 }));
    expect(errors).toContain(
      `smallCompany.balanceSheet.currentYear.capitalAndReserves does not equal net assets (${base.capitalAndReserves - 100})`,
    );
    const matched = validate(
      withYear({
        provisionsForLiabilities: 100,
        profitAndLossAccount: base.profitAndLossAccount - 100,
        capitalAndReserves: base.capitalAndReserves - 100,
      }),
    );
    expect(matched.errors).toEqual([]);
  });

  test("a negative or fractional accruals line is refused and a figure is kept", () => {
    expect(validate(withYear({ accruals: -5 })).errors.join(" ")).toContain("accruals");
    expect(validate(withYear({ accruals: 2.5 })).errors.join(" ")).toContain("accruals");
    const base = SMALL_COMPANY_CASE_INPUT.balanceSheet.current;
    const { result, errors } = validate(withYear({ accruals: 100, otherCreditors: base.otherCreditors - 100 }));
    expect(errors).toEqual([]);
    expect(result.balanceSheet.current.accruals).toBe(100);
  });

  test("an intangible assets note is kept and its net book value is held against the fixed assets", () => {
    const base = SMALL_COMPANY_CASE_INPUT.balanceSheet.current;
    const note = {
      costAtStart: base.fixedAssets,
      additions: 0,
      disposals: 0,
      amortisationAtStart: 0,
      amortisationCharge: 0,
      amortisationOnDisposals: 0,
    };
    const kept = validate({ ...withYear({}), fixedAssetNote: undefined, intangibleAssetNote: note });
    expect(kept.errors).toEqual([]);
    expect(kept.result.intangibleAssetNote).toEqual(note);
    const refused = validate({ ...withYear({}), fixedAssetNote: undefined, intangibleAssetNote: { ...note, amortisationCharge: 1 } });
    expect(refused.errors.join(" ")).toContain("intangibleAssetNote net book value");
    const negative = validate({ ...withYear({}), fixedAssetNote: undefined, intangibleAssetNote: { ...note, additions: -1 } });
    expect(negative.errors.join(" ")).toContain("intangibleAssetNote.additions must not be negative");
    expect(validate(withYear({})).result).not.toHaveProperty("intangibleAssetNote");
  });

  test("the net assets check includes the new lines", () => {
    const base = SMALL_COMPANY_CASE_INPUT.balanceSheet.current;
    const { errors } = validate(withYear({ taxationSocialSecurity: 100 }));
    expect(errors).toContain(
      `smallCompany.balanceSheet.currentYear.capitalAndReserves does not equal net assets (${base.capitalAndReserves - 100})`,
    );
  });

  test("keeps the policies as trimmed text and drops empty ones", () => {
    const { result, errors } = validate(
      sectionFrom(SMALL_COMPANY_CASE_INPUT, {
        goingConcernStatement: " Going on. ",
        impairmentPolicy: "  ",
        leasesPolicy: " Leases are operating leases. ",
        deferredTaxPolicy: " No deferred tax. ",
        taxPolicy: "Tax.",
        currentIncomeTaxPolicy: " Current. ",
        dividendPolicy: " Dividends. ",
      }),
    );
    expect(errors).toEqual([]);
    expect(result.goingConcernStatement).toBe("Going on.");
    expect(result.leasesPolicy).toBe("Leases are operating leases.");
    expect(result.deferredTaxPolicy).toBe("No deferred tax.");
    expect(result).not.toHaveProperty("impairmentPolicy");
    expect(result.taxPolicy).toBe("Tax.");
    expect(result.currentIncomeTaxPolicy).toBe("Current.");
    expect(result.dividendPolicy).toBe("Dividends.");
    expect(validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { revenueRecognitionPolicy: 5 })).errors).toContain(
      "Invalid smallCompany.revenueRecognitionPolicy - must be text",
    );
  });

  test("reads the controlling party and refuses a missing ultimate flag or an ultimate party without a name", () => {
    const party = (controllingParty) => validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { controllingParty }));
    expect(party({ ultimate: false }).result.controllingParty).toEqual({ ultimate: false });
    expect(party({ name: "Pat Lee", ultimate: true }).result.controllingParty).toEqual({ name: "Pat Lee", ultimate: true });
    expect(party({ name: "Pat Lee" }).errors).toContain("Invalid smallCompany.controllingParty.ultimate - must be true or false");
    expect(party({ ultimate: true }).errors).toContain("Missing smallCompany.controllingParty.name");
  });
});

describe("services/smallCompanyAccountsRequest share capital note", () => {
  test("keeps the share class and nominal value the form sends", () => {
    const { result, errors } = validate(
      sectionFrom(SMALL_COMPANY_CASE_INPUT, { shareCapital: { shareClass: "preferenceShares", nominalValue: 0.5 } }),
    );
    expect(errors).toEqual([]);
    expect(result.shareCapital).toEqual({ shareClass: "preferenceShares", nominalValue: 0.5 });
  });

  test("carries no note when the form sends none", () => {
    const { result, errors } = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT));
    expect(errors).toEqual([]);
    expect(result.shareCapital).toBeUndefined();
  });

  test("refuses an unknown class, and a nominal value that does not divide the called up share capital", () => {
    expect(
      validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { shareCapital: { shareClass: "founderShares", nominalValue: 1 } })).errors,
    ).toEqual([
      "Invalid smallCompany.shareCapital.shareClass - must be one of ordinaryShares, preferenceShares, deferredShares, otherShares",
    ]);
    expect(
      validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { shareCapital: { shareClass: "ordinaryShares", nominalValue: 0.3 } })).errors,
    ).toEqual(["smallCompany.shareCapital.nominalValue must divide calledUpShareCapital into a whole number of shares"]);
  });
});

describe("services/smallCompanyAccountsRequest advances to more than one director", () => {
  const ADVANCES = [
    {
      name: "Alex Jones",
      terms: "Interest free and repayable on demand",
      balanceAtStart: 300,
      advanced: 400,
      repaid: 200,
      balanceAtEnd: 500,
    },
    { name: "Alan James Morgan", terms: "Interest at 2.25% a year", balanceAtStart: 0, advanced: 300, repaid: 0, balanceAtEnd: 300 },
  ];
  const section = (directorsAdvances) => sectionFrom(SMALL_COMPANY_EVERY_LINE_CASE_INPUT, { fixedAssetNote: undefined, directorsAdvances });

  test("keeps one advance a director, in the order the form sends them", () => {
    const { result, errors } = validate(section(ADVANCES));
    expect(errors).toEqual([]);
    expect(result.directorsAdvances).toEqual(ADVANCES);
  });

  test("refuses a second row for a director, whose two advances would state two values for one fact", () => {
    const split = [
      { ...ADVANCES[0], advanced: 100, balanceAtEnd: 200 },
      { ...ADVANCES[0], terms: "Car loan at 2% a year", balanceAtStart: 0, advanced: 300, repaid: 0, balanceAtEnd: 300 },
      ADVANCES[1],
    ];
    expect(validate(section(split)).errors).toEqual([
      "smallCompany.directorsAdvances[1].name names Alex Jones again: give each director one row, with the amounts of all their advances added together",
    ]);
  });

  test("refuses advances whose amounts owed at the end do not add up to the amounts owed by directors", () => {
    expect(validate(section([ADVANCES[0]])).errors).toEqual([
      "smallCompany.directorsAdvances balanceAtEnd (500) must equal balanceSheet.currentYear.amountsOwedByDirectors",
    ]);
  });
});

describe("services/smallCompanyAccountsRequest comparatives", () => {
  function validateFor(section, periodStart) {
    const errors = [];
    const result = extractAndValidateSmallCompany(section, STATEMENTS, errors, periodStart);
    return { result, errors };
  }

  test("accounts with the prior year's balance sheet need no date of incorporation", () => {
    const { errors } = validateFor(sectionFrom(SMALL_COMPANY_CASE_INPUT), SMALL_COMPANY_CASE_INPUT.periodStart);
    expect(errors).toEqual([]);
  });

  test("first accounts give the date of incorporation, equal to the period start, and keep it for the builder", () => {
    const section = sectionFrom(SMALL_COMPANY_CASE_INPUT, {
      dateOfIncorporation: SMALL_COMPANY_CASE_INPUT.periodStart,
      balanceSheet: { currentYear: SMALL_COMPANY_CASE_INPUT.balanceSheet.current },
      profitAndLoss: { currentYear: SMALL_COMPANY_CASE_INPUT.profitAndLoss.current },
    });
    const { result, errors } = validateFor(section, SMALL_COMPANY_CASE_INPUT.periodStart);
    expect(errors).toEqual([]);
    expect(result.dateOfIncorporation).toBe(SMALL_COMPANY_CASE_INPUT.periodStart);
  });

  test("a date of incorporation that is not a date is refused", () => {
    const section = sectionFrom(SMALL_COMPANY_CASE_INPUT, { dateOfIncorporation: "first" });
    expect(validateFor(section, SMALL_COMPANY_CASE_INPUT.periodStart).errors).toContain(
      "Invalid smallCompany.dateOfIncorporation - must be YYYY-MM-DD",
    );
  });
});

describe("services/smallCompanyAccountsRequest going concern", () => {
  test("refuses a section with no going concern answer", () => {
    const { errors } = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { goingConcernBasis: undefined }));
    expect(errors).toContain(
      "Missing or invalid smallCompany.goingConcernBasis - the director must confirm the accounts are prepared on the going concern basis (going-concern), describe a material uncertainty (material-uncertainty), or say they are not prepared on it (not-going-concern)",
    );
  });

  test("refuses a material uncertainty with no description", () => {
    const { errors } = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { goingConcernBasis: "material-uncertainty" }));
    expect(errors).toContain("Missing smallCompany.goingConcernStatement - describe the material uncertainty");
  });

  test("refuses accounts not prepared on the going concern basis without the reason and the basis used", () => {
    const { errors } = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { goingConcernBasis: "not-going-concern" }));
    expect(errors).toContain("Missing smallCompany.goingConcernStatement - say why the company is not regarded as a going concern");
    expect(errors).toContain("Missing smallCompany.goingConcernPreparationBasis - say the basis the accounts are prepared on");
  });

  test("keeps the reason and the basis used of accounts not prepared on the going concern basis, and refuses a basis used with any other answer", () => {
    const { result, errors } = validate(
      sectionFrom(SMALL_COMPANY_CASE_INPUT, {
        goingConcernBasis: "not-going-concern",
        goingConcernStatement: " Winding up. ",
        goingConcernPreparationBasis: " Break-up basis. ",
      }),
    );
    expect(errors).toEqual([]);
    expect(result).toMatchObject({
      goingConcernBasis: "not-going-concern",
      goingConcernStatement: "Winding up.",
      goingConcernPreparationBasis: "Break-up basis.",
    });
    expect(
      validate(
        sectionFrom(SMALL_COMPANY_CASE_INPUT, { goingConcernBasis: "going-concern", goingConcernPreparationBasis: "Break-up basis." }),
      ).errors,
    ).toContain(
      "Invalid smallCompany.goingConcernPreparationBasis - only accounts not prepared on the going concern basis state another basis",
    );
  });

  test("keeps the basis and the trimmed description of a material uncertainty", () => {
    const { result, errors } = validate(
      sectionFrom(SMALL_COMPANY_CASE_INPUT, { goingConcernBasis: "material-uncertainty", goingConcernStatement: " The lease ends. " }),
    );
    expect(errors).toEqual([]);
    expect(result).toMatchObject({ goingConcernBasis: "material-uncertainty", goingConcernStatement: "The lease ends." });
  });
});

describe("services/smallCompanyAccountsRequest commitments", () => {
  test("keeps the items given, trimmed, and refuses one without its total", () => {
    const { result, errors } = validate(
      sectionFrom(SMALL_COMPANY_CASE_INPUT, {
        commitments: {
          guarantees: [{ description: " A lease guarantee. ", amount: 5000 }],
          offBalanceSheetArrangements: " Stock on consignment. ",
        },
      }),
    );
    expect(errors).toEqual([]);
    expect(result.commitments).toEqual({
      guarantees: [{ description: "A lease guarantee.", amount: 5000 }],
      offBalanceSheetArrangements: "Stock on consignment.",
    });
    const refused = validate(
      sectionFrom(SMALL_COMPANY_CASE_INPUT, { commitments: { guarantees: [{ description: "A lease", amount: null }] } }),
    );
    expect(refused.errors).toContain("smallCompany.commitments.guarantees[0].amount must be a whole number of pounds, not negative");
  });

  test("takes a contingency without its amount, and refuses a commitment without one", () => {
    const { result, errors } = validate(
      sectionFrom(SMALL_COMPANY_CASE_INPUT, { commitments: { contingencies: [{ description: "A disputed claim" }] } }),
    );
    expect(errors).toEqual([]);
    expect(result.commitments).toEqual({ contingencies: [{ description: "A disputed claim" }] });
    const refused = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { commitments: { guarantees: [{ description: "A guarantee" }] } }));
    expect(refused.errors).toContain("smallCompany.commitments.guarantees[0].amount must be a whole number of pounds, not negative");
  });

  test("keeps a capital commitment", () => {
    const { result, errors } = validate(
      sectionFrom(SMALL_COMPANY_CASE_INPUT, { commitments: { capitalCommitments: [{ description: "A van", amount: 32000 }] } }),
    );
    expect(errors).toEqual([]);
    expect(result.commitments).toEqual({ capitalCommitments: [{ description: "A van", amount: 32000 }] });
  });

  test("keeps several items of one kind, and refuses a kind that is not a list", () => {
    const list = [
      { description: "A lease", amount: 24000 },
      { description: "A licence", amount: 3600 },
    ];
    const { result, errors } = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { commitments: { financialCommitments: list } }));
    expect(errors).toEqual([]);
    expect(result.commitments).toEqual({ financialCommitments: list });
    const refused = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { commitments: { financialCommitments: list[0] } }));
    expect(refused.errors).toContain(
      "Invalid smallCompany.commitments.financialCommitments - must be a list of at least one {description, amount}",
    );
  });

  test("keeps the commitments shown apart and the security given", () => {
    const commitments = {
      pensionCommitments: [{ description: "Contributions due", amount: 6000 }],
      groupUndertakingCommitments: [{ description: "A facility", amount: 50000 }],
      participatingInterestCommitments: [{ description: "Capital due", amount: 8000 }],
      securityGiven: "A fixed charge",
    };
    const { result, errors } = validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, { commitments }));
    expect(errors).toEqual([]);
    expect(result.commitments).toEqual(commitments);
  });

  test("gives no commitments for a section without them", () => {
    expect(validate(sectionFrom(SMALL_COMPANY_CASE_INPUT)).result).not.toHaveProperty("commitments");
  });
});

describe("services/smallCompanyAccountsRequest Schedule 1 notes", () => {
  const notes = (overrides) => validate(sectionFrom(SMALL_COMPANY_CASE_INPUT, overrides));

  test("keeps each note as given, trimmed", () => {
    const { result, errors } = notes({
      creditorsAfterFiveYears: 1200,
      securedDebts: [{ line: "creditorsAfterOneYear", amount: 1500, security: " A fixed charge over the van. " }],
      exceptionalItems: [{ line: "administrativeExpenses", description: " Moving costs. ", amount: 3000 }],
      eventsAfterPeriod: "A new lease.",
      parentUndertaking: { name: "Holdco Limited", registeredOffice: "2 High Street, Leeds" },
      relatedPartyTransactions: [{ relationship: " Jo Smith, a director ", description: "Rent paid.", amount: 6000 }],
      dividends: { declared: 4000, unpaidAtPeriodEnd: 1000 },
    });
    expect(errors).toEqual([]);
    expect(result).toMatchObject({
      creditorsAfterFiveYears: 1200,
      securedDebts: [{ line: "creditorsAfterOneYear", amount: 1500, security: "A fixed charge over the van." }],
      exceptionalItems: [{ line: "administrativeExpenses", description: "Moving costs.", amount: 3000 }],
      eventsAfterPeriod: "A new lease.",
      parentUndertaking: { name: "Holdco Limited", registeredOffice: "2 High Street, Leeds" },
      relatedPartyTransactions: [{ relationship: "Jo Smith, a director", description: "Rent paid.", amount: 6000 }],
      dividends: { declared: 4000, unpaidAtPeriodEnd: 1000 },
    });
  });

  test("leaves every note out when none is given", () => {
    const { result } = notes({});
    for (const field of [
      "creditorsAfterFiveYears",
      "securedDebts",
      "exceptionalItems",
      "eventsAfterPeriod",
      "parentUndertaking",
      "relatedPartyTransactions",
      "dividends",
    ]) {
      expect(result, field).not.toHaveProperty(field);
    }
  });

  test("refuses a secured amount larger than its creditor line, and a line given twice", () => {
    const { errors } = notes({
      securedDebts: [
        { line: "creditorsAfterOneYear", amount: 9999, security: "A charge" },
        { line: "creditorsAfterOneYear", amount: 1, security: "A charge" },
      ],
    });
    expect(errors).toContain(
      "smallCompany.securedDebts[0].amount (9999) must not be more than the balance sheet's creditorsAfterOneYear (2000)",
    );
    expect(errors).toContain("smallCompany.securedDebts[1].line names creditorsAfterOneYear again: give each creditor line one row");
  });

  test("refuses an exceptional item larger than its line, and a second item on one line", () => {
    const { errors } = notes({
      exceptionalItems: [
        { line: "administrativeExpenses", description: "Moving", amount: 999999 },
        { line: "administrativeExpenses", description: "Moving again", amount: 1 },
      ],
    });
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(
          /^smallCompany\.exceptionalItems\[0\]\.amount \(999999\) must not be more than the profit and loss account's administrativeExpenses/,
        ),
        "smallCompany.exceptionalItems[1].line names administrativeExpenses again: give each profit and loss line one exceptional item",
      ]),
    );
  });

  test("refuses a related party transaction without its relationship or amount", () => {
    const { errors } = notes({ relatedPartyTransactions: [{ description: "Rent" }] });
    expect(errors).toContain("Missing smallCompany.relatedPartyTransactions[0].relationship");
    expect(errors).toContain("Missing smallCompany.relatedPartyTransactions[0].amount");
  });

  test("refuses a parent undertaking without its registered office or place of business", () => {
    const { errors } = notes({ parentUndertaking: { name: "Holdco Limited" } });
    expect(errors).toContain("Missing smallCompany.parentUndertaking.registeredOffice");
  });

  test("refuses figures and notes that cannot stand", () => {
    const { errors } = notes({
      creditorsAfterFiveYears: 999999,
      securedDebts: [
        { line: "tradeCreditors", amount: -1 },
        { line: "loans", amount: 1, security: "A charge" },
      ],
      parentUndertaking: { registeredOffice: "Leeds" },
      dividends: { declared: 100, unpaidAtPeriodEnd: 200 },
      exceptionalItems: [{ line: "profit", description: "", amount: 1 }],
    });
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^smallCompany\.creditorsAfterFiveYears \(999999\) must not be more than creditorsAfterOneYear/),
        "Invalid smallCompany.securedDebts[0].amount - must be a whole number of pounds, not negative",
        "Missing smallCompany.securedDebts[0].security",
        expect.stringMatching(/^Invalid smallCompany\.securedDebts\[1\]\.line - must be one of bankLoansOverdrafts/),
        "Missing smallCompany.parentUndertaking.name",
        "smallCompany.dividends.unpaidAtPeriodEnd (200) must not be more than declared (100)",
        expect.stringMatching(/^Invalid smallCompany\.exceptionalItems\[0\]\.line - must be one of turnover, costOfSales/),
        "Missing smallCompany.exceptionalItems[0].description",
      ]),
    );
  });
});
