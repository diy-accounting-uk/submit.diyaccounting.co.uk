// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-calculation-add-ons.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint as calculationsEndpoint } from "@app/http-simulator/routes/itsa-calculations.js";
import { apiEndpoint as cisEndpoint } from "@app/http-simulator/routes/itsa-cis-deductions.js";
import { apiEndpoint as dividendsEndpoint } from "@app/http-simulator/routes/itsa-dividends.js";
import { apiEndpoint as savingsEndpoint } from "@app/http-simulator/routes/itsa-savings.js";
import { apiEndpoint as employmentsEndpoint } from "@app/http-simulator/routes/itsa-employments.js";
import { apiEndpoint as pensionsIncomeEndpoint } from "@app/http-simulator/routes/itsa-pensions-income.js";
import { apiEndpoint as reliefsEndpoint } from "@app/http-simulator/routes/itsa-reliefs.js";
import { apiEndpoint as stateBenefitsEndpoint } from "@app/http-simulator/routes/itsa-state-benefits.js";
import { apiEndpoint as chargesEndpoint } from "@app/http-simulator/routes/itsa-charges.js";
import { reset as resetState } from "@app/http-simulator/state/store.js";
import { ADD_ONS_CALCULATION_SCENARIO } from "@app/http-simulator/scenarios/itsa-calculation-add-ons.js";

const NINO = "AA123456A";
const TAX_YEAR = "2025-26";

function buildApp() {
  const app = express();
  app.use(express.json());
  for (const endpoint of [
    cisEndpoint,
    dividendsEndpoint,
    savingsEndpoint,
    employmentsEndpoint,
    pensionsIncomeEndpoint,
    reliefsEndpoint,
    stateBenefitsEndpoint,
    chargesEndpoint,
    calculationsEndpoint,
  ]) {
    endpoint(app);
  }
  return app;
}

async function retrieveCalculation(app, scenario) {
  const trigger = await request(app)
    .post(`/individuals/calculations/${NINO}/self-assessment/${TAX_YEAR}/trigger/intent-to-finalise`)
    .send({});
  const read = request(app).get(`/individuals/calculations/${NINO}/self-assessment/${TAX_YEAR}/${trigger.body.calculationId}`);
  return scenario ? read.set("Gov-Test-Scenario", scenario) : read;
}

const SUSPEND = { "suspend-temporal-validations": "true" };

async function fileEveryAddOn(app) {
  await request(app)
    .post(`/individuals/deductions/cis/${NINO}/amendments`)
    .send({
      fromDate: "2025-04-06",
      toDate: "2026-04-05",
      contractorName: "Pennine Groundworks Ltd",
      employerRef: "123/AB56797",
      periodData: [{ deductionFromDate: "2025-04-06", deductionToDate: "2025-05-05", deductionAmount: 240 }],
    })
    .expect(200);
  await request(app)
    .put(`/individuals/dividends-income/uk/${NINO}/${TAX_YEAR}`)
    .send({ ukDividends: 1500, otherUkDividends: 250 })
    .expect(200);
  const account = await request(app)
    .post(`/individuals/savings-income/uk-accounts/${NINO}`)
    .send({ accountName: "Year end saver" })
    .expect(200);
  await request(app)
    .put(`/individuals/savings-income/uk-accounts/${NINO}/${TAX_YEAR}/${account.body.savingsAccountId}`)
    .send({ untaxedUkInterest: 400 })
    .expect(200);
  const employment = await request(app)
    .post(`/individuals/employments-income/${NINO}/${TAX_YEAR}`)
    .set(SUSPEND)
    .send({ employerName: "Calder Valley Joinery Ltd", startDate: "2025-04-06", occupationalPension: false })
    .expect(200);
  await request(app)
    .put(`/individuals/employments-income/${NINO}/${TAX_YEAR}/${employment.body.employmentId}/financial-details`)
    .set(SUSPEND)
    .send({ employment: { pay: { taxablePayToDate: 9000, totalTaxToDate: 400 }, offPayrollWorker: false } })
    .expect(200);
  await request(app)
    .put(`/individuals/pensions-income/${NINO}/${TAX_YEAR}`)
    .send({ foreignPensions: [{ countryCode: "FRA", taxableAmount: 1800, taxTakenOff: 180 }] })
    .expect(200);
  await request(app)
    .put(`/individuals/reliefs/pensions/${NINO}/${TAX_YEAR}`)
    .send({ pensionReliefs: { regularPensionContributions: 1200, oneOffPensionContributionsPaid: 300 } });
  await request(app)
    .put(`/individuals/reliefs/charitable-giving/${NINO}/${TAX_YEAR}`)
    .send({ giftAidPayments: { totalAmount: 400 } });
  const benefit = await request(app)
    .post(`/individuals/state-benefits/${NINO}/${TAX_YEAR}`)
    .set(SUSPEND)
    .send({ benefitType: "jobSeekersAllowance", startDate: "2025-04-06" })
    .expect(200);
  await request(app)
    .put(`/individuals/state-benefits/${NINO}/${TAX_YEAR}/${benefit.body.benefitId}/amounts`)
    .send({ amount: 1500 })
    .expect(204);
  await request(app)
    .put(`/individuals/charges/high-income-child-benefit/${NINO}/${TAX_YEAR}`)
    .send({ amountOfChildBenefitReceived: 1331.2, numberOfChildren: 1 });
  return { savingsAccountId: account.body.savingsAccountId, employmentId: employment.body.employmentId, benefitId: benefit.body.benefitId };
}

describe("http-simulator calculation retrieve with add-ons held", () => {
  let app;

  beforeEach(() => {
    resetState();
    app = buildApp();
  });

  test("a year with no add-ons keeps the calculation's own sections", async () => {
    const response = await retrieveCalculation(app, ADD_ONS_CALCULATION_SCENARIO);

    expect(response.status).toBe(200);
    expect(Object.keys(response.body.calculation).sort()).toEqual(["allowancesAndDeductions", "endOfYearEstimate", "taxCalculation"]);
  });

  test.each([[undefined], ["STATEFUL"], ["DYNAMIC"]])(
    "the calculation read with HMRC's scenario %s stays HMRC's example",
    async (scenario) => {
      await fileEveryAddOn(app);

      const { body } = await retrieveCalculation(app, scenario);

      expect(Object.keys(body.calculation).sort()).toEqual(["allowancesAndDeductions", "endOfYearEstimate", "taxCalculation"]);
    },
  );

  test("the calculation read under Submit's add-ons scenario shows each add-on held", async () => {
    const ids = await fileEveryAddOn(app);

    const { body } = await retrieveCalculation(app, ADD_ONS_CALCULATION_SCENARIO);
    const sections = body.calculation;

    // The pay write also brings in the employment HMRC holds, whose tax to date is 1136.
    expect(sections.taxDeductedAtSource).toEqual({ cis: 240, payeEmployments: 1536 });
    expect(sections.dividendsIncome.ukDividends).toMatchObject({ dividends: 1500, otherUkDividends: 250 });
    expect(sections.dividendsIncome.totalUkDividends).toBe(1750);
    expect(sections.savingsAndGainsIncome.ukSavingsAndGainsIncome).toEqual([
      expect.objectContaining({ incomeSourceId: ids.savingsAccountId, grossIncome: 400, netIncome: 400, taxDeducted: 0 }),
    ]);
    expect(sections.employmentAndPensionsIncome.employmentAndPensionsIncomeDetail).toEqual([
      expect.objectContaining({ incomeSourceId: ids.employmentId, source: "customer", taxablePayToDate: 9000, totalTaxToDate: 400 }),
      expect.objectContaining({ source: "hmrc-held", taxablePayToDate: 18250, totalTaxToDate: 1136 }),
    ]);
    expect(sections.employmentAndPensionsIncome.totalPayeEmploymentAndLumpSumIncome).toBe(27250);
    expect(sections.foreignIncome.overseasPensionsStateBenefitsRoyaltiesDetail).toEqual([
      { countryCode: "FRA", grossIncome: 1800, netIncome: 1620, taxDeducted: 180 },
    ]);
    expect(sections.pensionContributionReliefs.totalPensionContributionReliefs).toBe(1500);
    expect(sections.giftAid.grossGiftAidPayments).toBe(500);
    expect(sections.stateBenefitsIncome.stateBenefitsDetail.jobSeekersAllowance).toEqual([
      { incomeSourceId: ids.benefitId, amount: 1500, source: "customer" },
    ]);
    expect(sections.highIncomeChildBenefitCharge.amountOfChildBenefitReceived).toBe(1331.2);
  });

  test("a named example calculation stays as HMRC publishes it", async () => {
    await fileEveryAddOn(app);

    const { body } = await retrieveCalculation(app, "UK_SE_GIFTAID_EXAMPLE");

    expect(body.calculation.dividendsIncome).toBeUndefined();
    expect(body.calculation.allowancesAndDeductions.giftAidRelief).toBe(400);
  });

  test("an ignored HMRC-held employment leaves the calculation", async () => {
    const listed = await request(app).get(`/individuals/employments-income/${NINO}/${TAX_YEAR}`);
    const hmrcHeld = listed.body.employments[0].employmentId;

    const before = await retrieveCalculation(app, ADD_ONS_CALCULATION_SCENARIO);
    await request(app).post(`/individuals/employments-income/${NINO}/${TAX_YEAR}/${hmrcHeld}/ignore`).set(SUSPEND).expect(200);
    const after = await retrieveCalculation(app, ADD_ONS_CALCULATION_SCENARIO);

    expect(before.body.calculation.employmentAndPensionsIncome.employmentAndPensionsIncomeDetail[0]).toMatchObject({
      incomeSourceId: hmrcHeld,
      source: "hmrc-held",
    });
    expect(after.body.calculation.employmentAndPensionsIncome).toBeUndefined();
  });

  test("relief at source contributions are reliefs, and the other pension payments are deductions beside the personal allowance", async () => {
    await request(app)
      .put(`/individuals/reliefs/pensions/${NINO}/${TAX_YEAR}`)
      .send({
        pensionReliefs: {
          regularPensionContributions: 1200,
          oneOffPensionContributionsPaid: 300,
          retirementAnnuityPayments: 600,
          paymentToEmployersSchemeNoTaxRelief: 250,
          overseasPensionSchemeContributions: 150,
        },
      });

    const { body } = await retrieveCalculation(app, ADD_ONS_CALCULATION_SCENARIO);

    expect(body.calculation.pensionContributionReliefs).toEqual({
      totalPensionContributionReliefs: 1500,
      pensionContributionDetail: { regularPensionContributions: 1200, oneOffPensionContributionsPaid: 300 },
    });
    expect(body.calculation.allowancesAndDeductions).toEqual({
      personalAllowance: 12570,
      pensionContributions: 1000,
      pensionContributionsDetail: {
        retirementAnnuityPayments: 600,
        paymentToEmployersSchemeNoTaxRelief: 250,
        overseasPensionSchemeContributions: 150,
      },
    });
  });

  test("grosses up the Gift Aid paid in the year to whole pounds, after the payments carried back and forward", async () => {
    await request(app)
      .put(`/individuals/reliefs/charitable-giving/${NINO}/${TAX_YEAR}`)
      .send({ giftAidPayments: { totalAmount: 333.33, amountTreatedAsPreviousTaxYear: 100, amountTreatedAsSpecifiedTaxYear: 50 } });

    const { body } = await retrieveCalculation(app, ADD_ONS_CALCULATION_SCENARIO);

    // (333.33 - 100 + 50) x 1.25 = 354.16, shown as 354.
    expect(body.calculation.giftAid).toEqual({ grossGiftAidPayments: 354, rate: 20, giftAidTax: 70.8 });
  });

  test("grosses up taxed interest with its tax in bbsi, and carries a state benefit's tax paid to tax deducted at source", async () => {
    const account = await request(app).post(`/individuals/savings-income/uk-accounts/${NINO}`).send({ accountName: "Taxed saver" });
    await request(app)
      .put(`/individuals/savings-income/uk-accounts/${NINO}/${TAX_YEAR}/${account.body.savingsAccountId}`)
      .send({ taxedUkInterest: 80, untaxedUkInterest: 50 })
      .expect(200);
    const benefit = await request(app)
      .post(`/individuals/state-benefits/${NINO}/${TAX_YEAR}`)
      .set(SUSPEND)
      .send({ benefitType: "employmentSupportAllowance", startDate: "2025-04-06" })
      .expect(200);
    await request(app)
      .put(`/individuals/state-benefits/${NINO}/${TAX_YEAR}/${benefit.body.benefitId}/amounts`)
      .send({ amount: 2000, taxPaid: 150 })
      .expect(204);

    const { body } = await retrieveCalculation(app, ADD_ONS_CALCULATION_SCENARIO);

    expect(body.calculation.savingsAndGainsIncome.ukSavingsAndGainsIncome[0]).toMatchObject({
      grossIncome: 150,
      netIncome: 130,
      taxDeducted: 20,
    });
    expect(body.calculation.taxDeductedAtSource).toMatchObject({ bbsi: 20, stateBenefits: 150 });
  });

  test("works the add-ons' Income Tax, the child benefit charge and the tax deducted into the totals the page reads", async () => {
    await request(app)
      .post(`/individuals/deductions/cis/${NINO}/amendments`)
      .send({
        fromDate: "2025-04-06",
        toDate: "2026-04-05",
        contractorName: "Pennine Groundworks Ltd",
        employerRef: "123/AB56797",
        periodData: [{ deductionFromDate: "2025-04-06", deductionToDate: "2025-05-05", deductionAmount: 240 }],
      })
      .expect(200);
    await request(app).put(`/individuals/dividends-income/uk/${NINO}/${TAX_YEAR}`).send({ ukDividends: 50000 }).expect(200);
    await request(app)
      .put(`/individuals/charges/high-income-child-benefit/${NINO}/${TAX_YEAR}`)
      .send({ amountOfChildBenefitReceived: 1331.2, numberOfChildren: 1 });

    const { body } = await retrieveCalculation(app, ADD_ONS_CALCULATION_SCENARIO);

    // The example's business income is 15,000. Adjusted net income 65,000 is 5,000 over the
    // threshold: 25 steps of 200, so 25% of 1,331.20, 332 in whole pounds.
    expect(body.calculation.highIncomeChildBenefitCharge).toEqual({
      adjustedNetIncome: 65000,
      amountOfChildBenefitReceived: 1331.2,
      incomeThreshold: 60000,
      childBenefitChargeTaper: 200,
      rate: 1,
      highIncomeBenefitCharge: 332,
    });
    // Dividends of 50,000 above 2,430 of taxable business income: 500 at nil, 34,770 at 8.75%
    // and 14,730 at 33.75% is 8,013.75, on top of the example's 1,400, with the charge.
    expect(body.calculation.taxCalculation).toEqual({
      incomeTax: { totalIncomeTaxDue: 9745.75 },
      nics: { totalNic: 500 },
      totalTaxDeducted: 240,
      totalIncomeTaxAndNicsDue: 10005.75,
    });
  });
});
