// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/itsa-sandbox-year.test.js

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";

import {
  extractCheckpointId,
  buildStandardQuarterlyPeriods,
  buildCumulativeQuarterlyPeriods,
  buildCumulativeSelfEmploymentTestFigures,
  buildCumulativePropertyTestFigures,
  deriveAccountingPeriodFromPeriods,
  buildQuarterlyTestFigures,
  buildTestBusinessRequestBody,
  buildTestPropertyBusinessRequestBody,
  buildItsaStatusRequestBody,
  buildCognitoAuthorizerContext,
  isFraudHeaderValidationClean,
  isLossesAndAdjustmentsSupportedTaxYear,
  bothBusinessesInCalculationIncomeSources,
  evaluateLossClaimsReadBack,
  evaluateSuspendTemporalValidationsHeaderOnWrites,
  buildAddOnTestFigures,
  evaluateAddOnsInCalculation,
  addOnPayload,
} from "../../../scripts/itsa-sandbox-year.js";
import { extractAndValidateParameters as cisDeductionsParameters } from "../../functions/hmrc/hmrcItsaCisDeductionsPost.js";
import { extractAndValidateParameters as dividendsParameters } from "../../functions/hmrc/hmrcItsaDividendsPut.js";
import { extractAndValidateParameters as savingsAccountParameters } from "../../functions/hmrc/hmrcItsaSavingsAccountsPost.js";
import { extractAndValidateParameters as employmentParameters } from "../../functions/hmrc/hmrcItsaEmploymentsPost.js";
import { extractAndValidateParameters as employmentPayParameters } from "../../functions/hmrc/hmrcItsaEmploymentPayPut.js";
import { extractAndValidateParameters as pensionsIncomeParameters } from "../../functions/hmrc/hmrcItsaPensionsIncomePut.js";
import { extractAndValidateParameters as pensionReliefsParameters } from "../../functions/hmrc/hmrcItsaPensionReliefsPut.js";
import { extractAndValidateParameters as giftAidParameters } from "../../functions/hmrc/hmrcItsaGiftAidPut.js";
import { extractAndValidateParameters as stateBenefitParameters } from "../../functions/hmrc/hmrcItsaStateBenefitsPost.js";
import { extractAndValidateParameters as childBenefitChargeParameters } from "../../functions/hmrc/hmrcItsaChildBenefitChargePut.js";

// A minimal, unsigned JWT carrying only the claims buildCognitoAuthorizerContext reads - this
// script trusts the token because it just received it directly from Cognito's own sign-in
// response, not from the network, so a real signature is not part of what's under test here.
function makeIdToken(claims) {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" }))
    .toString("base64")
    .replace(/=+$/g, "");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return `${header}.${payload}.`;
}

describe("extractCheckpointId", () => {
  test("reads checkpointId directly", () => {
    expect(extractCheckpointId({ checkpointId: "abc-123" })).toBe("abc-123");
  });

  test("falls back to id", () => {
    expect(extractCheckpointId({ id: "abc-456" })).toBe("abc-456");
  });

  test("falls back to a nested checkpoint.id", () => {
    expect(extractCheckpointId({ checkpoint: { id: "abc-789" } })).toBe("abc-789");
  });

  test("throws with the raw body when no id field is recognised", () => {
    expect(() => extractCheckpointId({ unexpected: "shape" })).toThrow(/unexpected/);
  });

  test("throws on an empty body", () => {
    expect(() => extractCheckpointId({})).toThrow(/recognisable id/);
  });
});

describe("buildStandardQuarterlyPeriods", () => {
  test("returns the four standard quarters of the tax year in order", () => {
    expect(buildStandardQuarterlyPeriods("2023-24")).toEqual([
      { periodStartDate: "2023-04-06", periodEndDate: "2023-07-05" },
      { periodStartDate: "2023-07-06", periodEndDate: "2023-10-05" },
      { periodStartDate: "2023-10-06", periodEndDate: "2024-01-05" },
      { periodStartDate: "2024-01-06", periodEndDate: "2024-04-05" },
    ]);
  });
});

describe("buildCumulativeQuarterlyPeriods", () => {
  test("each period runs from the tax year start to a standard quarter's end", () => {
    expect(buildCumulativeQuarterlyPeriods("2025-26")).toEqual([
      { fromDate: "2025-04-06", toDate: "2025-07-05" },
      { fromDate: "2025-04-06", toDate: "2025-10-05" },
      { fromDate: "2025-04-06", toDate: "2026-01-05" },
      { fromDate: "2025-04-06", toDate: "2026-04-05" },
    ]);
  });
});

describe("buildCumulativeSelfEmploymentTestFigures", () => {
  test("the first quarter's total equals its own quarterly figures", () => {
    const first = buildQuarterlyTestFigures(0);
    expect(buildCumulativeSelfEmploymentTestFigures(0)).toEqual({
      income: first.periodIncome,
      expenses: first.periodExpenses,
    });
  });

  test("later quarters carry the running total, not just that quarter's own figures", () => {
    const cumulative = buildCumulativeSelfEmploymentTestFigures(1);
    const secondQuarterOnly = buildQuarterlyTestFigures(1);

    expect(cumulative.income.turnover).toBeGreaterThan(secondQuarterOnly.periodIncome.turnover);
    expect(cumulative.expenses.consolidatedExpenses).toBeGreaterThan(secondQuarterOnly.periodExpenses.consolidatedExpenses);
  });

  test("the running total grows every quarter", () => {
    const totals = [0, 1, 2, 3].map((index) => buildCumulativeSelfEmploymentTestFigures(index));

    for (let index = 1; index < totals.length; index += 1) {
      expect(totals[index].income.turnover).toBeGreaterThan(totals[index - 1].income.turnover);
      expect(totals[index].expenses.consolidatedExpenses).toBeGreaterThan(totals[index - 1].expenses.consolidatedExpenses);
    }
  });
});

describe("buildCumulativePropertyTestFigures", () => {
  test("reports income under periodAmount, not turnover - the property field name", () => {
    const figures = buildCumulativePropertyTestFigures(0);

    expect(figures.income).toHaveProperty("periodAmount");
    expect(figures.income).not.toHaveProperty("turnover");
  });

  test("the running total grows every quarter", () => {
    const totals = [0, 1, 2, 3].map((index) => buildCumulativePropertyTestFigures(index));

    for (let index = 1; index < totals.length; index += 1) {
      expect(totals[index].income.periodAmount).toBeGreaterThan(totals[index - 1].income.periodAmount);
      expect(totals[index].expenses.consolidatedExpenses).toBeGreaterThan(totals[index - 1].expenses.consolidatedExpenses);
    }
  });
});

describe("deriveAccountingPeriodFromPeriods", () => {
  test("spans the earliest start to the latest end", () => {
    const periods = [
      { periodStartDate: "2023-07-06", periodEndDate: "2023-10-05" },
      { periodStartDate: "2023-04-06", periodEndDate: "2023-07-05" },
      { periodStartDate: "2024-01-06", periodEndDate: "2024-04-05" },
      { periodStartDate: "2023-10-06", periodEndDate: "2024-01-05" },
    ];

    expect(deriveAccountingPeriodFromPeriods(periods)).toEqual({
      accountingPeriodStartDate: "2023-04-06",
      accountingPeriodEndDate: "2024-04-05",
    });
  });

  test("throws on an empty period list", () => {
    expect(() => deriveAccountingPeriodFromPeriods([])).toThrow(/empty period list/);
  });
});

describe("buildQuarterlyTestFigures", () => {
  test("varies turnover and expenses by quarter index", () => {
    const first = buildQuarterlyTestFigures(0);
    const second = buildQuarterlyTestFigures(1);

    expect(first.periodIncome.turnover).toBeLessThan(second.periodIncome.turnover);
    expect(first.periodExpenses.consolidatedExpenses).toBeLessThan(second.periodExpenses.consolidatedExpenses);
  });

  test("never sends both consolidatedExpenses and an itemised expense field", () => {
    const figures = buildQuarterlyTestFigures(2);

    expect(Object.keys(figures.periodExpenses)).toEqual(["consolidatedExpenses"]);
  });
});

describe("buildTestBusinessRequestBody", () => {
  test("carries every field HMRC's test-support create-business endpoint requires for self-employment", () => {
    const body = buildTestBusinessRequestBody();

    expect(body.typeOfBusiness).toBe("self-employment");
    expect(body.tradingType).toBeTruthy();
    expect(body.tradingName).toBeTruthy();
    expect(body.businessAddressLineOne).toBeTruthy();
    expect(body.businessAddressCountryCode).toBe("GB");
  });
});

describe("buildTestPropertyBusinessRequestBody", () => {
  test("carries only typeOfBusiness", () => {
    expect(buildTestPropertyBusinessRequestBody()).toEqual({ typeOfBusiness: "uk-property" });
  });

  test("carries no business address, trading type or trading name - all self-employment-only fields", () => {
    const body = buildTestPropertyBusinessRequestBody();

    expect(body.businessAddressLineOne).toBeUndefined();
    expect(body.tradingType).toBeUndefined();
    expect(body.tradingName).toBeUndefined();
  });
});

describe("buildItsaStatusRequestBody", () => {
  test("carries one itsaStatusDetails entry with a timestamped submittedOn", () => {
    const body = buildItsaStatusRequestBody();

    expect(body.itsaStatusDetails).toHaveLength(1);
    expect(body.itsaStatusDetails[0].status).toBe("MTD Mandated");
    expect(body.itsaStatusDetails[0].submittedOn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });
});

describe("isFraudHeaderValidationClean", () => {
  test("is clean when HMRC reports VALID_HEADERS", () => {
    expect(isFraudHeaderValidationClean({ code: "VALID_HEADERS" })).toBe(true);
  });

  test("is not clean when HMRC reports any warning, including gov-client-multi-factor", () => {
    const body = {
      code: "POTENTIALLY_INVALID_HEADERS",
      warnings: [{ code: "POTENTIALLY_INVALID_HEADER", message: "missing", headers: ["gov-client-multi-factor"] }],
    };

    expect(isFraudHeaderValidationClean(body)).toBe(false);
  });

  test("is not clean when a warning names a different header", () => {
    const body = {
      code: "POTENTIALLY_INVALID_HEADERS",
      warnings: [{ code: "POTENTIALLY_INVALID_HEADER", message: "missing", headers: ["gov-client-user-ids"] }],
    };

    expect(isFraudHeaderValidationClean(body)).toBe(false);
  });

  test("is not clean when any error is present", () => {
    const body = { code: "INVALID_HEADERS", errors: [{ code: "MISSING_HEADER", message: "missing", headers: ["gov-client-device-id"] }] };

    expect(isFraudHeaderValidationClean(body)).toBe(false);
  });
});

describe("buildCognitoAuthorizerContext", () => {
  test("reads sub, custom:mfa_method as mfa_method, and auth_time from the ID token", () => {
    const idToken = makeIdToken({ "sub": "cognito-sub-123", "custom:mfa_method": "TOTP", "auth_time": 1_700_000_000 });

    expect(buildCognitoAuthorizerContext(idToken)).toEqual({
      sub: "cognito-sub-123",
      mfa_method: "TOTP",
      auth_time: "1700000000",
    });
  });

  test("carries an undefined mfa_method and auth_time when the token has neither claim", () => {
    const idToken = makeIdToken({ sub: "cognito-sub-456" });

    expect(buildCognitoAuthorizerContext(idToken)).toEqual({
      sub: "cognito-sub-456",
      mfa_method: undefined,
      auth_time: undefined,
    });
  });

  test("throws when the token does not decode to a payload with a sub claim", () => {
    const idToken = makeIdToken({ "custom:mfa_method": "TOTP" });

    expect(() => buildCognitoAuthorizerContext(idToken)).toThrow(/sub claim/);
  });

  test("throws when the token is not a well-formed JWT", () => {
    expect(() => buildCognitoAuthorizerContext("not-a-jwt")).toThrow(/sub claim/);
  });
});

describe("isLossesAndAdjustmentsSupportedTaxYear", () => {
  test("is false for a tax year below Individual Losses 7.0's minimum", () => {
    expect(isLossesAndAdjustmentsSupportedTaxYear("2023-24")).toBe(false);
    expect(isLossesAndAdjustmentsSupportedTaxYear("2025-26")).toBe(false);
  });

  test("is true for the minimum supported tax year and later", () => {
    expect(isLossesAndAdjustmentsSupportedTaxYear("2026-27")).toBe(true);
    expect(isLossesAndAdjustmentsSupportedTaxYear("2027-28")).toBe(true);
  });
});

describe("bothBusinessesInCalculationIncomeSources", () => {
  test("is true when both business ids appear in the recorded income sources", () => {
    const transcript = [
      { step: "calculation-retrieve-income-sources", businessIncomeSources: [{ businessId: "B1" }, { businessId: "P1" }] },
    ];

    expect(bothBusinessesInCalculationIncomeSources(transcript, "B1", "P1")).toBe(true);
  });

  test("is false when only one business id appears", () => {
    const transcript = [{ step: "calculation-retrieve-income-sources", businessIncomeSources: [{ businessId: "B1" }] }];

    expect(bothBusinessesInCalculationIncomeSources(transcript, "B1", "P1")).toBe(false);
  });

  test("is false when the transcript carries no such entry", () => {
    expect(bothBusinessesInCalculationIncomeSources([], "B1", "P1")).toBe(false);
  });

  test("is false when businessIncomeSources is not an array", () => {
    const transcript = [{ step: "calculation-retrieve-income-sources", businessIncomeSources: [null] }];

    expect(bothBusinessesInCalculationIncomeSources(transcript, "B1", "P1")).toBe(false);
  });
});

describe("evaluateLossClaimsReadBack", () => {
  test("is skipped when the loss claim sequence did not run", () => {
    expect(evaluateLossClaimsReadBack([])).toBe("skipped");
  });

  test("is true when the self-employment and tax liability read-backs carry the expected fields, with no property leg", () => {
    const transcript = [
      { step: "self-employment-loss-claim-get", responseBody: { claims: { carryBack: { previousYearGeneralIncome: 100 } } } },
      { step: "tax-liability-adjustments-get", responseBody: { carryBackLossesDecrease: { incomeTax: 20 } } },
    ];

    expect(evaluateLossClaimsReadBack(transcript)).toBe(true);
  });

  test("is true when the property leg also read back its carry-forward and its carry-back 400", () => {
    const transcript = [
      { step: "self-employment-loss-claim-get", responseBody: { claims: { carryBack: { previousYearGeneralIncome: 100 } } } },
      { step: "tax-liability-adjustments-get", responseBody: { carryBackLossesDecrease: { incomeTax: 20 } } },
      { step: "uk-property-loss-claim-get", responseBody: { claims: { carryForward: { currentYearLosses: 300 } } } },
      { step: "property-carry-back-rejected", status: 400 },
    ];

    expect(evaluateLossClaimsReadBack(transcript)).toBe(true);
  });

  test("is false when the self-employment read-back carries no claims.carryBack", () => {
    const transcript = [
      { step: "self-employment-loss-claim-get", responseBody: { claims: {} } },
      { step: "tax-liability-adjustments-get", responseBody: { carryBackLossesDecrease: { incomeTax: 20 } } },
    ];

    expect(evaluateLossClaimsReadBack(transcript)).toBe(false);
  });

  test("is false when the tax liability read-back carries no carryBackLossesDecrease", () => {
    const transcript = [
      { step: "self-employment-loss-claim-get", responseBody: { claims: { carryBack: { previousYearGeneralIncome: 100 } } } },
      { step: "tax-liability-adjustments-get", responseBody: {} },
    ];

    expect(evaluateLossClaimsReadBack(transcript)).toBe(false);
  });

  test("is false when the property carry-back was not actually rejected with 400", () => {
    const transcript = [
      { step: "self-employment-loss-claim-get", responseBody: { claims: { carryBack: { previousYearGeneralIncome: 100 } } } },
      { step: "tax-liability-adjustments-get", responseBody: { carryBackLossesDecrease: { incomeTax: 20 } } },
      { step: "uk-property-loss-claim-get", responseBody: { claims: { carryForward: { currentYearLosses: 300 } } } },
      { step: "property-carry-back-rejected", status: 200 },
    ];

    expect(evaluateLossClaimsReadBack(transcript)).toBe(false);
  });
});

describe("evaluateSuspendTemporalValidationsHeaderOnWrites", () => {
  test("is skipped when no losses-or-adjustments write ran", () => {
    expect(evaluateSuspendTemporalValidationsHeaderOnWrites([])).toBe("skipped");
  });

  test("is true when every write carried the kebab-case header", () => {
    const transcript = [
      { step: "self-employment-loss-claim-put", requestHeaders: { "suspend-temporal-validations": "true" } },
      { step: "tax-liability-adjustments-put", requestHeaders: { "suspend-temporal-validations": "true" } },
      { step: "uk-property-loss-claim-put", requestHeaders: { "suspend-temporal-validations": "true" } },
      { step: "property-carry-back-rejected", requestHeaders: { "suspend-temporal-validations": "true" } },
    ];

    expect(evaluateSuspendTemporalValidationsHeaderOnWrites(transcript)).toBe(true);
  });

  test("is false when one write is missing the header", () => {
    const transcript = [
      { step: "self-employment-loss-claim-put", requestHeaders: { "suspend-temporal-validations": "true" } },
      { step: "tax-liability-adjustments-put", requestHeaders: {} },
    ];

    expect(evaluateSuspendTemporalValidationsHeaderOnWrites(transcript)).toBe(false);
  });

  test("ignores steps outside the losses-and-adjustments write list", () => {
    const transcript = [
      { step: "self-employment-loss-claim-put", requestHeaders: { "suspend-temporal-validations": "true" } },
      { step: "self-employment-loss-claim-get", requestHeaders: {} },
    ];

    expect(evaluateSuspendTemporalValidationsHeaderOnWrites(transcript)).toBe(true);
  });
});

describe("the add-ons a final declaration takes", () => {
  const ids = {
    savingsAccountId: "SAVKB2UVwUTBQGJ",
    employmentId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c",
    benefitId: "b1e8057e-fbbc-47a8-a8b4-78d9f015c253",
  };

  function calculationShowing(figures) {
    return {
      calculation: {
        taxDeductedAtSource: { cis: 240 },
        dividendsIncome: {
          ukDividends: { dividends: figures.dividends.ukDividends, otherUkDividends: figures.dividends.otherUkDividends },
        },
        savingsAndGainsIncome: { ukSavingsAndGainsIncome: [{ incomeSourceId: ids.savingsAccountId, grossIncome: 400 }] },
        employmentAndPensionsIncome: {
          employmentAndPensionsIncomeDetail: [{ incomeSourceId: ids.employmentId, taxablePayToDate: 9000, totalTaxToDate: 400 }],
        },
        foreignIncome: { overseasPensionsStateBenefitsRoyaltiesDetail: [{ countryCode: "FRA", grossIncome: 1800 }] },
        pensionContributionReliefs: { totalPensionContributionReliefs: 1500 },
        giftAid: { grossGiftAidPayments: 500 },
        stateBenefitsIncome: { stateBenefitsDetail: { jobSeekersAllowance: [{ incomeSourceId: ids.benefitId, amount: 1500 }] } },
        highIncomeChildBenefitCharge: { amountOfChildBenefitReceived: 1331.2 },
      },
    };
  }

  test.each([
    ["cisDeductions", cisDeductionsParameters, "POST"],
    ["dividends", dividendsParameters, "PUT"],
    ["savingsAccount", savingsAccountParameters, "POST"],
    ["employment", employmentParameters, "POST"],
    ["pensionsIncome", pensionsIncomeParameters, "PUT"],
    ["pensionReliefs", pensionReliefsParameters, "PUT"],
    ["giftAid", giftAidParameters, "PUT"],
    ["stateBenefit", stateBenefitParameters, "POST"],
    ["childBenefitCharge", childBenefitChargeParameters, "PUT"],
  ])("the %s figures pass the add-on route's own checks in every tax year the script files", (name, extract, method) => {
    for (const taxYear of ["2022-23", "2023-24", "2025-26", "2026-27"]) {
      const figures = buildAddOnTestFigures(taxYear, "a1b2c3d4");
      expect(() => addOnPayload(name, extract, method, { nino: "AA123456A", taxYear, ...figures[name] })).not.toThrow();
    }
  });

  test.each(["2022-23", "2023-24", "2026-27"])("the employment pay figures pass the pay route's checks for %s", (taxYear) => {
    const figures = buildAddOnTestFigures(taxYear, "a1b2c3d4");
    const payload = addOnPayload("pay", employmentPayParameters, "PUT", {
      nino: "AA123456A",
      taxYear,
      employmentId: ids.employmentId,
      ...figures.employmentPay,
    });
    expect(payload.employment.pay).toEqual({ taxablePayToDate: 9000, totalTaxToDate: 400 });
  });

  test("an add-on route's refusal stops the run with the route's own message", () => {
    expect(() => addOnPayload("add-on-dividends", dividendsParameters, "PUT", { nino: "AA123456A", taxYear: "2025-26" })).toThrow(
      "add-on-dividends: the add-on route refused the fields: Enter ukDividends or otherUkDividends",
    );
  });

  test("a calculation that shows every add-on passes each check", () => {
    const figures = buildAddOnTestFigures("2025-26", "a1b2c3d4");
    const checks = evaluateAddOnsInCalculation(calculationShowing(figures), figures, ids);
    expect(checks).toHaveLength(11);
    expect(checks.every((check) => check.ok)).toBe(true);
  });

  test("a calculation without the add-ons, as HMRC's canned DYNAMIC answer is, fails each check with what it found", () => {
    const figures = buildAddOnTestFigures("2025-26", "a1b2c3d4");
    const checks = evaluateAddOnsInCalculation({ calculation: { allowancesAndDeductions: { personalAllowance: 12570 } } }, figures, ids);
    expect(checks.filter((check) => check.ok)).toEqual([]);
    expect(checks.find((check) => check.addOn === "gift-aid")).toEqual({ addOn: "gift-aid", expected: 500, found: undefined, ok: false });
  });

  test("a savings figure on another account does not count as this run's", () => {
    const figures = buildAddOnTestFigures("2025-26", "a1b2c3d4");
    const calculation = calculationShowing(figures);
    calculation.calculation.savingsAndGainsIncome.ukSavingsAndGainsIncome[0].incomeSourceId = "SAVOTHERACCOUNT";
    const savings = evaluateAddOnsInCalculation(calculation, figures, ids).find((check) => check.addOn === "savings");
    expect(savings.ok).toBe(false);
  });
});

describe("the sandbox year script's run line", () => {
  const source = readFileSync("scripts/itsa-sandbox-year.js", "utf8");

  test("names every variable main() requires beyond what proxy-secrets.sh and .env.proxy supply, and the SSO session", () => {
    const runLine = source.split("\n").find((line) => line.startsWith("// - **Run:**"));
    const required = [...source.matchAll(/requireEnv\("([A-Z_]+)"\)/g)].map((match) => match[1]);
    const fromEnvironmentFiles = ["HMRC_SANDBOX_BASE_URI", "HMRC_SANDBOX_CLIENT_ID", "HMRC_SANDBOX_CLIENT_SECRET", "DIY_SUBMIT_BASE_URL"];
    const fromTheRunLine = required.filter((name) => !fromEnvironmentFiles.includes(name));
    expect(fromTheRunLine.sort()).toEqual(["ITSA_SANDBOX_COGNITO_PASSWORD", "ITSA_SANDBOX_TAX_YEAR", "ITSA_SANDBOX_TEST_USER_FILE"]);
    for (const name of fromTheRunLine) expect(runLine).toContain(`${name}=`);
    expect(runLine).toContain("SSO session");
  });

  test("names CIS deductions among the writes the suspend-temporal-validations header lets through", () => {
    expect(source).toContain("suspend-temporal-validations lets the CIS deductions, employment and state benefit writes");
  });
});
