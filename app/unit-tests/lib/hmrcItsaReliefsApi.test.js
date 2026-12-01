// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import {
  buildChildBenefitChargeBody,
  buildGiftAidBody,
  buildPensionReliefsBody,
  buildStateBenefitAmountsBody,
  buildStateBenefitBody,
  hasNonUkCharities,
  validateBenefitId,
} from "@app/lib/hmrcItsaReliefsApi.js";

function build(builder, fields) {
  const errorMessages = [];
  const body = builder(fields, errorMessages);
  return { body, errorMessages };
}

describe("pension reliefs body", () => {
  test("keeps the amounts entered, rounded to pence, and drops blank ones", () => {
    const { body, errorMessages } = build(buildPensionReliefsBody, {
      pensionReliefs: { regularPensionContributions: "100.005", oneOffPensionContributionsPaid: "", overseasPensionSchemeContributions: 0 },
    });
    expect(errorMessages).toEqual([]);
    expect(body).toEqual({ pensionReliefs: { regularPensionContributions: 100.01, overseasPensionSchemeContributions: 0 } });
  });

  test("refuses a body with no amount", () => {
    expect(build(buildPensionReliefsBody, { pensionReliefs: {} }).errorMessages).toEqual(["Enter at least one pension contribution"]);
  });

  test("refuses a negative amount", () => {
    const { errorMessages } = build(buildPensionReliefsBody, { pensionReliefs: { retirementAnnuityPayments: -1 } });
    expect(errorMessages[0]).toContain("Invalid pensionReliefs.retirementAnnuityPayments");
  });
});

describe("Gift Aid body", () => {
  test("carries payments and gifts", () => {
    const { body, errorMessages } = build(buildGiftAidBody, {
      taxYear: "2025-26",
      giftAidPayments: { totalAmount: 300, amountTreatedAsPreviousTaxYear: 50 },
      gifts: { landAndBuildings: 1000 },
    });
    expect(errorMessages).toEqual([]);
    expect(body).toEqual({ giftAidPayments: { totalAmount: 300, amountTreatedAsPreviousTaxYear: 50 }, gifts: { landAndBuildings: 1000 } });
  });

  test("carries non-UK charities up to 2024-25", () => {
    const { body, errorMessages } = build(buildGiftAidBody, {
      taxYear: "2024-25",
      giftAidPayments: { totalAmount: 300, nonUkCharities: { charityNames: [" Croix-Rouge ", ""], totalAmount: 40 } },
    });
    expect(errorMessages).toEqual([]);
    expect(body.giftAidPayments.nonUkCharities).toEqual({ charityNames: ["Croix-Rouge"], totalAmount: 40 });
  });

  test("refuses non-UK charities from 2025-26", () => {
    const { errorMessages } = build(buildGiftAidBody, {
      taxYear: "2025-26",
      gifts: { nonUkCharities: { charityNames: ["Croix-Rouge"], totalAmount: 40 } },
    });
    expect(errorMessages).toEqual(["Non-UK charities are not part of the return from 2025-26; remove them for 2025-26"]);
  });

  test("names charities only with their total", () => {
    const { errorMessages } = build(buildGiftAidBody, { taxYear: "2023-24", gifts: { nonUkCharities: { charityNames: ["A"] } } });
    expect(errorMessages).toContain("Missing gifts.nonUkCharities.totalAmount");
  });

  test("refuses an empty body", () => {
    expect(build(buildGiftAidBody, { taxYear: "2025-26" }).errorMessages).toEqual(["Enter at least one Gift Aid payment or gift"]);
  });

  test("the last year with non-UK charities is 2024-25", () => {
    expect(hasNonUkCharities("2024-25")).toBe(true);
    expect(hasNonUkCharities("2025-26")).toBe(false);
  });
});

describe("state benefit body", () => {
  test("carries the type and dates", () => {
    const { body, errorMessages } = build(buildStateBenefitBody, {
      benefitType: "statePension",
      startDate: "2025-04-06",
      endDate: "2026-04-05",
    });
    expect(errorMessages).toEqual([]);
    expect(body).toEqual({ benefitType: "statePension", startDate: "2025-04-06", endDate: "2026-04-05" });
  });

  test("refuses an unknown type, a missing start and an end before the start", () => {
    expect(build(buildStateBenefitBody, { benefitType: "winterFuel", startDate: "2025-04-06" }).errorMessages).toEqual([
      "Invalid benefitType",
    ]);
    expect(build(buildStateBenefitBody, { benefitType: "statePension" }).errorMessages).toEqual(["Missing startDate"]);
    expect(
      build(buildStateBenefitBody, { benefitType: "statePension", startDate: "2025-06-01", endDate: "2025-05-01" }).errorMessages,
    ).toEqual(["The end date cannot be before the start date"]);
  });

  test("the amounts need an amount; the tax paid is optional", () => {
    expect(build(buildStateBenefitAmountsBody, { amount: "250.5" }).body).toEqual({ amount: 250.5 });
    expect(build(buildStateBenefitAmountsBody, { taxPaid: 10 }).errorMessages).toEqual(["Missing amount"]);
  });

  test("a benefit id is a UUID", () => {
    const errorMessages = [];
    validateBenefitId({ benefitId: "not-a-uuid" }, errorMessages);
    expect(errorMessages).toEqual(["Invalid benefitId format"]);
  });
});

describe("High Income Child Benefit Charge body", () => {
  test("carries the amount, the children and the date ceased", () => {
    const { body, errorMessages } = build(buildChildBenefitChargeBody, {
      amountOfChildBenefitReceived: "1331.20",
      numberOfChildren: "2",
      dateCeased: "2025-12-31",
    });
    expect(errorMessages).toEqual([]);
    expect(body).toEqual({ amountOfChildBenefitReceived: 1331.2, numberOfChildren: 2, dateCeased: "2025-12-31" });
  });

  test("refuses no children, a fraction of a child and a missing amount", () => {
    expect(build(buildChildBenefitChargeBody, { amountOfChildBenefitReceived: 1, numberOfChildren: 0 }).errorMessages).toEqual([
      "Invalid numberOfChildren - must be a whole number from 1 to 99",
    ]);
    expect(build(buildChildBenefitChargeBody, { amountOfChildBenefitReceived: 1, numberOfChildren: 1.5 }).errorMessages).toHaveLength(1);
    expect(build(buildChildBenefitChargeBody, { numberOfChildren: 1 }).errorMessages).toEqual(["Missing amountOfChildBenefitReceived"]);
  });
});

describe("checks HMRC makes, made before sending", () => {
  test("a non-UK charities total needs the charities' names", () => {
    const { errorMessages } = build(buildGiftAidBody, { taxYear: "2024-25", gifts: { nonUkCharities: { totalAmount: 40 } } });
    expect(errorMessages[0]).toContain("Missing gifts.nonUkCharities.charityNames");
  });

  test("a charity name keeps to HMRC's characters and 75 of them", () => {
    const refused = (name) =>
      build(buildGiftAidBody, { taxYear: "2024-25", giftAidPayments: { nonUkCharities: { charityNames: [name], totalAmount: 1 } } })
        .errorMessages;
    expect(refused("Médecins Sans Frontières")[0]).toContain("Invalid giftAidPayments.nonUkCharities.charityNames");
    expect(refused("A".repeat(76))[0]).toContain("Invalid giftAidPayments.nonUkCharities.charityNames");
    expect(refused("Save the Children (Fund) & Co. 1/2")).toEqual([]);
  });

  test("a benefit's tax paid may be negative, a repayment", () => {
    expect(build(buildStateBenefitAmountsBody, { amount: 100, taxPaid: -25.5 }).body).toEqual({ amount: 100, taxPaid: -25.5 });
  });

  test("a benefit starts by the end of the tax year and ends after it starts", () => {
    const benefit = (dates) => build(buildStateBenefitBody, { benefitType: "statePension", taxYear: "2025-26", ...dates }).errorMessages;
    expect(benefit({ startDate: "2026-04-06" })).toEqual(["The start date cannot be after the tax year ends on 2026-04-05"]);
    expect(benefit({ startDate: "2024-01-01", endDate: "2025-04-05" })).toEqual([
      "The end date cannot be before the tax year starts on 2025-04-06",
    ]);
    expect(benefit({ startDate: "2024-01-01", endDate: "2025-04-06" })).toEqual([]);
  });

  test("the date Child Benefit stopped falls in the tax year", () => {
    const charge = (dateCeased) =>
      build(buildChildBenefitChargeBody, { taxYear: "2025-26", amountOfChildBenefitReceived: 1, numberOfChildren: 1, dateCeased })
        .errorMessages;
    expect(charge("2026-04-06")).toEqual(["The date Child Benefit stopped must be in the tax year, 2025-04-06 to 2026-04-05"]);
    expect(charge("2025-04-05")).toHaveLength(1);
    expect(charge("2026-04-05")).toEqual([]);
  });
});
