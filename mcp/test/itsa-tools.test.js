// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { createSession, openBook } from "../lib/book-tools.js";
import { annualFieldSlotsForTaxYear, quarterlyFieldSlots } from "@diy-accounting-uk/diya-gl/dist/app/lib/derivations/itsa.js";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { sampleBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-sample-book.js";

import {
  deriveItsaAnnualSubmission,
  deriveItsaQuarterlyUpdate,
  deriveUkPropertyAnnual,
  deriveUkPropertyPeriod,
  submitItsaAnnualSubmission,
  submitItsaQuarterlyUpdate,
  ITSA_TOOLS,
} from "../lib/itsa-tools.js";

const FIXTURES = fileURLToPath(new URL("./fixtures/", import.meta.url));
const SE_VAT = join(FIXTURES, "brickwork-pro-se-vat");
const LANDLORD = join(FIXTURES, "landlord-uk-property");
const LTD = join(FIXTURES, "precision-code-ltd-full");

function readPath(target, path) {
  return path.split(".").reduce((node, part) => (node && typeof node === "object" ? node[part] : undefined), target);
}

describe("the field slots", () => {
  test("the quarterly slots carry both fields of a shared box and the consolidated election", () => {
    const slots = quarterlyFieldSlots();
    expect(slots).toContain("periodIncome.turnover");
    expect(slots).toContain("periodExpenses.advertisingCosts");
    expect(slots).toContain("periodExpenses.businessEntertainmentCosts");
    expect(slots).toContain("periodExpenses.consolidatedExpenses");
    expect(slots).toContain("periodDisallowableExpenses.costOfGoodsDisallowable");
    expect(new Set(slots).size).toBe(slots.length);
  });

  test("the annual slots follow the mapping's api.years by tax year", () => {
    const y2324 = annualFieldSlotsForTaxYear("2023-24");
    const y2425 = annualFieldSlotsForTaxYear("2024-25");
    const y2526 = annualFieldSlotsForTaxYear("2025-26");
    const y2627 = annualFieldSlotsForTaxYear("2026-27");

    expect(y2324).not.toContain("adjustments.transitionProfitAmount");
    expect(y2425).toContain("adjustments.transitionProfitAmount");

    expect(y2425).toContain("allowances.zeroEmissionsGoodsVehicleAllowance");
    expect(y2425).toContain("allowances.electricChargePointAllowance");
    expect(y2526).not.toContain("allowances.zeroEmissionsGoodsVehicleAllowance");
    expect(y2526).not.toContain("allowances.electricChargePointAllowance");

    expect(y2526).toContain("adjustments.overlapReliefUsed");
    expect(y2627).not.toContain("adjustments.overlapReliefUsed");

    expect(y2627).not.toContain("adjustments.adjustmentToProfitsForClass4");
    expect(y2627).not.toContain("allowances.firstYearAllowanceOnPlantAndMachinery");
    expect(y2627).toContain("allowances.annualInvestmentAllowance");
  });

  test("an unknown tax year is refused", () => {
    expect(() => annualFieldSlotsForTaxYear("2019-20")).toThrow(/api.years carries no entry/);
  });
});

describe("derive_itsa_quarterly_update", () => {
  let session;

  beforeEach(async () => {
    session = createSession();
    await openBook(session, { path: SE_VAT });
  });

  test("a cumulative year answers the running total through the period named", async () => {
    const answer = await deriveItsaQuarterlyUpdate(session, { periodEndDate: "2025-10-05" });
    expect(answer.taxYear).toBe("2025-26");
    expect(answer.shape).toBe("cumulative-period-summary");
    expect(answer.quarterlyPeriodType).toBe("standard");
    expect(answer.periods).toHaveLength(1);
    const [period] = answer.periods;
    expect(period.periodDates).toEqual({ periodStartDate: "2025-04-06", periodEndDate: "2025-10-05" });
    expect(period.covers).toEqual(["2025-04-06 to 2025-07-05", "2025-07-06 to 2025-10-05"]);
    expect(period.periodIncome.turnover).toBe(28050 + 27900);
    expect(period.periodExpenses.paymentsToSubcontractors).toBe(9000 + 7500);
    expect(period.periodDisallowableExpenses.depreciationDisallowable).toBe(600);
  });

  test("with no period named every period is answered and the last covers the whole year", async () => {
    const answer = await deriveItsaQuarterlyUpdate(session);
    expect(answer.periods).toHaveLength(4);
    const last = answer.periods[3];
    expect(last.covers).toHaveLength(4);
    expect(last.periodDates.periodStartDate).toBe("2025-04-06");
    expect(last.periodDates.periodEndDate).toBe("2026-04-05");
    const turnoverOfEach = [28050, 27900, 27750, 28800];
    expect(last.periodIncome.turnover).toBe(turnoverOfEach.reduce((a, b) => a + b, 0));
  });

  test("a slot the template cannot source is omitted, never sent as zero", async () => {
    const answer = await deriveItsaQuarterlyUpdate(session, { periodEndDate: "2025-07-05" });
    const [period] = answer.periods;
    expect(period.omitted).toContain("periodDisallowableExpenses.costOfGoodsDisallowable");
    expect(period.omitted).toContain("periodExpenses.consolidatedExpenses");
    expect(period.omitted).toContain("periodExpenses.businessEntertainmentCosts");
    for (const slot of period.omitted) {
      expect(readPath(period, slot)).toBeUndefined();
    }
    for (const slot of answer.fieldSlots) {
      if (!period.omitted.includes(slot)) expect(typeof readPath(period, slot)).toBe("number");
    }
    expect(period.omitted.length + answer.fieldSlots.filter((slot) => readPath(period, slot) !== undefined).length).toBe(
      answer.fieldSlots.length,
    );
  });

  test("a dated year answers the period's own figures", async () => {
    const answer = await deriveItsaQuarterlyUpdate(session, { taxYear: "2024-25", periodEndDate: "2025-04-05" });
    expect(answer.taxYear).toBe("2024-25");
    expect(answer.shape).toBe("period-summary");
    const [period] = answer.periods;
    expect(period.covers).toEqual(["2025-01-06 to 2025-04-05"]);
    expect(period.periodDates).toEqual({ periodStartDate: "2025-01-06", periodEndDate: "2025-04-05" });
    expect(typeof period.periodIncome.turnover).toBe("number");
  });

  test("a period end the year does not have is refused, naming the four it has", async () => {
    await expect(deriveItsaQuarterlyUpdate(session, { periodEndDate: "2025-09-30" })).rejects.toThrow(
      /2025-07-05, 2025-10-05, 2026-01-05, 2026-04-05/,
    );
  });

  test("a calendar election moves the period ends", async () => {
    const answer = await deriveItsaQuarterlyUpdate(session, { quarterlyPeriodType: "calendar", periodEndDate: "2025-09-30" });
    expect(answer.periods[0].periodDates.periodEndDate).toBe("2025-09-30");
  });

  test("a malformed tax year is refused", async () => {
    await expect(deriveItsaQuarterlyUpdate(session, { taxYear: "2025/26" })).rejects.toThrow(/must look like 2025-26/);
    await expect(deriveItsaQuarterlyUpdate(session, { taxYear: "2025-27" })).rejects.toThrow(/consecutive/);
  });

  test("a company book is refused", async () => {
    const ltd = createSession();
    await openBook(ltd, { path: LTD });
    await expect(deriveItsaQuarterlyUpdate(ltd)).rejects.toThrow(/"ltd" book/);
  });

  test("no loaded book is refused", async () => {
    await expect(deriveItsaQuarterlyUpdate(createSession())).rejects.toThrow(/open_book first/);
  });
});

describe("derive_itsa_annual_submission", () => {
  let session;
  const tmp = mkdtempSync(join(tmpdir(), "itsa-annual-"));

  beforeEach(async () => {
    session = createSession();
    await openBook(session, { path: SE_VAT });
  });

  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  test("answers the year's allowances and adjustments from the book", async () => {
    const answer = await deriveItsaAnnualSubmission(session);
    expect(answer.taxYear).toBe("2025-26");
    expect(answer.allowances.annualInvestmentAllowance).toBe(12000);
    expect(answer.fieldSlots).toEqual(annualFieldSlotsForTaxYear("2025-26"));
    expect(answer.omitted).toContain("adjustments.overlapReliefUsed");
    expect(answer.omitted).toContain("allowances.tradingIncomeAllowance");
    for (const slot of answer.omitted) expect(readPath(answer, slot)).toBeUndefined();
    expect(Array.isArray(answer.warnings)).toBe(true);
  });

  test("a field HMRC's schema no longer accepts for the year is dropped even when the book states it", async () => {
    session.book.tax = { selfEmployment: { allowances: { zeroEmissionsGoodsVehicleAllowance: 500, zeroEmissionsCarAllowance: 250 } } };
    const answer = await deriveItsaAnnualSubmission(session);
    expect(answer.allowances.zeroEmissionsCarAllowance).toBe(250);
    expect(answer.allowances.zeroEmissionsGoodsVehicleAllowance).toBeUndefined();
    expect(answer.fieldSlots).not.toContain("allowances.zeroEmissionsGoodsVehicleAllowance");
    expect(answer.omitted).not.toContain("allowances.zeroEmissionsGoodsVehicleAllowance");
  });

  test("the same book in 2024-25 still files the zero-emission goods vehicle allowance", async () => {
    session.book.tax = { selfEmployment: { allowances: { zeroEmissionsGoodsVehicleAllowance: 500 } } };
    const answer = await deriveItsaAnnualSubmission(session, { taxYear: "2024-25" });
    expect(answer.taxYear).toBe("2024-25");
    expect(answer.allowances.zeroEmissionsGoodsVehicleAllowance).toBe(500);
  });

  test("with a path the answer is written as the JSON the annual submission page imports", async () => {
    const path = join(tmp, "nested", "annual.json");
    const answer = await deriveItsaAnnualSubmission(session, { path });
    expect(answer.path).toBe(path);
    const written = JSON.parse(readFileSync(path, "utf8"));
    expect(written.taxYear).toBe("2025-26");
    expect(written.allowances.annualInvestmentAllowance).toBe(12000);
    expect(written.path).toBeUndefined();
  });

  test("a company book is refused", async () => {
    const ltd = createSession();
    await openBook(ltd, { path: LTD });
    await expect(deriveItsaAnnualSubmission(ltd)).rejects.toThrow(/"ltd" book/);
  });
});

describe("the UK property derivations", () => {
  let landlord;
  beforeEach(async () => {
    landlord = createSession();
    await openBook(landlord, { path: LANDLORD });
  });

  test("derive_uk_property_period answers the period's income and expenses from the landlord book", async () => {
    const answer = await deriveUkPropertyPeriod(landlord, { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" });
    expect(answer.periodDates).toEqual({ periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" });
    expect(answer.income).toEqual({ periodAmount: 2000, premiumsOfLeaseGrant: 500, otherIncome: 75.5 });
    expect(answer.expenses.repairsAndMaintenance).toBe(450.25);
  });

  test("derive_uk_property_period refuses an end date before the start date", async () => {
    await expect(deriveUkPropertyPeriod(landlord, { periodStartDate: "2025-07-05", periodEndDate: "2025-04-06" })).rejects.toThrow(
      /after it ends/,
    );
  });

  test("derive_uk_property_annual answers the named tax year", async () => {
    const answer = await deriveUkPropertyAnnual(landlord, { taxYear: "2025-26" });
    expect(answer.taxYear).toBe("2025-26");
    expect(answer.leftToPage.length).toBeGreaterThan(0);
  });

  test("both refuse when no book is loaded", async () => {
    await expect(deriveUkPropertyPeriod(createSession(), {})).rejects.toThrow(/No book is loaded/);
    await expect(deriveUkPropertyAnnual(createSession(), {})).rejects.toThrow(/No book is loaded/);
  });
});

describe("the property derivations over a sole trader's property accounts", () => {
  const JOINT = { propertyRef: "MILL", name: "2 Mill Lane", location: "uk", jointlyLet: true, expensesAtYearEnd: true, share: 0.5 };
  const NICE = { propertyRef: "NICE", name: "Rue Verdi, Nice", location: "foreign", countryCode: "FRA" };
  const QUARTER = { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" };
  const line = (entryNumber, sourceJournalID, accountMainID, amount, propertyRef) => ({
    entryNumber,
    sourceJournalID,
    postingDate: "2025-05-12",
    accountMainID,
    amount,
    ...(propertyRef ? { "diya-gl:propertyRef": propertyRef } : {}),
  });

  function sessionWith(property, lines, properties) {
    const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2026-04-05", property });
    if (properties) book["diya-gl:properties"] = properties;
    return Object.assign(createSession(), { book, lines });
  }

  test("a UK period gives the rent-a-room rents, the lines held to the year end and whether one total may be sent", async () => {
    const lines = [
      line("S-1", "sales", "uk-property-total-rent", 900),
      line("S-2", "sales", "uk-property-rent-a-room", 300),
      line("P-1", "purchases", "uk-property-repairs-and-maintenance", 120),
      line("P-2", "purchases", "uk-property-repairs-and-maintenance", 80, "MILL"),
    ];
    const answer = await deriveUkPropertyPeriod(sessionWith(["uk"], lines, [JOINT]), {
      ...QUARTER,
      residentialFinancialCostsCarriedForward: 50,
    });
    expect(answer.income).toEqual({ periodAmount: 900, rentARoom: { rentsReceived: 300 } });
    expect(answer.expenses).toEqual({ repairsAndMaintenance: 120, residentialFinancialCostsCarriedForward: 50 });
    expect(answer.heldToYearEnd.map(({ entryNumber }) => entryNumber)).toEqual(["P-2"]);
    expect(answer.oneTotal).toEqual({ offered: true, incomeForYear: 1200, incomeLimit: 90000 });
  });

  test("a foreign period and year give an entry for each country", async () => {
    const lines = [
      line("S-1", "sales", "foreign-property-rents-and-other-receipts", 700, "NICE"),
      line("P-1", "purchases", "foreign-property-repairs-and-maintenance", 80, "NICE"),
      line("P-2", "purchases", "foreign-property-replacing-domestic-items", 210, "NICE"),
    ];
    const session = sessionWith(["foreign"], lines, [NICE]);
    const period = await ITSA_TOOLS.derive_foreign_property_period.handler(session, {
      ...QUARTER,
      oneTotalOfExpenses: true,
      residentialFinancialCostsBroughtForward: { FRA: 50 },
    });
    expect(period.entryKey).toBe("countryCode");
    expect(period.entries).toEqual([
      {
        countryCode: "FRA",
        income: { rentIncome: { rentAmount: 700 } },
        expenses: { consolidatedExpenses: 80, broughtFwdResidentialFinancialCost: 50 },
      },
    ]);
    const year = await ITSA_TOOLS.derive_foreign_property_annual.handler(session, { taxYear: "2025-26" });
    expect(year.entries).toEqual([{ countryCode: "FRA", allowances: { costOfReplacingDomesticItems: 210 } }]);
  });

  test.each([
    ["uk", "diya-gl:ukPropertyField", "income.periodAmount", "on the UK property accounts"],
    ["foreign", "diya-gl:foreignPropertyField", "income.rentIncome.rentAmount", "on the foreign property accounts"],
  ])("a refusal over a %s property account gives its name with its id", async (location, mark) => {
    const id = `${location}-property-repairs-and-maintenance`;
    const name = `Property repairs and maintenance${location === "uk" ? "" : ", foreign property"}`;
    const session = sessionWith([location], []);
    const account = session.book.accounts.purchases[id];
    expect(account.accountMainDescription).toBe(name);
    const derive = () => ITSA_TOOLS[`derive_${location}_property_annual`].handler(session, { taxYear: "2025-26" });
    account[mark] = "expenses.unknown";
    await expect(derive()).rejects.toThrow(`account ${name} (${id}) names ${mark}`);
  });

  test.each([
    ["uk", "diya-gl:ukPropertyField", "income.periodAmount", "on the UK property accounts"],
    ["foreign", "diya-gl:foreignPropertyField", "income.rentIncome.rentAmount", "on the foreign property accounts"],
  ])("a %s property mark on a trade account is refused with what the person does", async (location, mark, field, accounts) => {
    const session = sessionWith([location], []);
    session.book.accounts.sales["sales-product-a"][mark] = field;
    for (const [suffix, params] of [
      ["period", QUARTER],
      ["annual", { taxYear: "2025-26" }],
    ]) {
      const asked = ITSA_TOOLS[`derive_${location}_property_${suffix}`].handler(session, params);
      await expect(asked).rejects.toThrow(
        /^Account Sales \(sales-product-a\) of this DIYA-GL book is a trade account with a property mark/,
      );
      await expect(ITSA_TOOLS[`derive_${location}_property_${suffix}`].handler(session, params)).rejects.toThrow(accounts);
    }
  });

  test("the foreign tools refuse when no book is loaded", async () => {
    for (const name of ["derive_foreign_property_period", "derive_foreign_property_annual"])
      await expect(ITSA_TOOLS[name].handler(createSession(), {})).rejects.toThrow(/No book is loaded/);
  });
});

describe("the Income Tax filing tools", () => {
  const GRANT_ID = "11111111-2222-4333-8444-555555555555";
  const reply = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, headers: { get: () => null } });
  let session;
  let calls;

  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = "https://submit.diyaccounting.co.uk";
    session = createSession({ credentials: { accessToken: async () => "session-bearer", idToken: async () => "session-id" } });
    session.hmrcGrant = { grantId: GRANT_ID, hmrcAccount: "synthetic" };
    calls = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        if (String(url).includes(`/api/v1/mcp/hmrc-grants/${GRANT_ID}`)) {
          return reply({ status: "granted", hmrcAccount: "synthetic" });
        }
        calls.push({ url: String(url), init });
        return reply({ receipt: { ok: true } });
      }),
    );
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  const ids = { nino: "AA123456A", businessId: "XAIS12345678901", taxYear: "2025-26" };

  test("the quarterly update posts the confirmed sections with the grant id in x-mcp-hmrc-grant and the session on X-Authorization", async () => {
    const result = await submitItsaQuarterlyUpdate(session, {
      ...ids,
      periodIncome: { turnover: 1000 },
      periodExpenses: { costOfGoods: 200 },
      govTestScenario: "STATEFUL",
    });
    expect(result).toEqual({ receipt: { ok: true } });
    const [{ url, init }] = calls;
    expect(url).toBe("https://submit.diyaccounting.co.uk/api/v1/hmrc/itsa/self-employment/period");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBeUndefined();
    expect(init.headers["x-mcp-hmrc-grant"]).toBe(GRANT_ID);
    expect(init.headers["X-Authorization"]).toBe("Bearer session-bearer");
    expect(init.headers.hmrcAccount).toBe("synthetic");
    expect(init.headers["Gov-Test-Scenario"]).toBe("STATEFUL");
    expect(JSON.parse(init.body)).toEqual({ ...ids, periodIncome: { turnover: 1000 }, periodExpenses: { costOfGoods: 200 } });
  });

  test("the quarterly update requires the identifiers", async () => {
    await expect(submitItsaQuarterlyUpdate(session, { nino: ids.nino, taxYear: ids.taxYear })).rejects.toThrow("businessId");
  });

  test("the annual submission puts the allowances and adjustments", async () => {
    await submitItsaAnnualSubmission(session, {
      ...ids,
      allowances: { annualInvestmentAllowance: 12000 },
      adjustments: { includedNonTaxableProfits: 5 },
    });
    const [{ url, init }] = calls;
    expect(url).toBe("https://submit.diyaccounting.co.uk/api/v1/hmrc/itsa/self-employment/annual");
    expect(init.method).toBe("PUT");
    expect(init.headers.Authorization).toBeUndefined();
    expect(init.headers["x-mcp-hmrc-grant"]).toBe(GRANT_ID);
    expect(JSON.parse(init.body)).toEqual({
      ...ids,
      allowances: { annualInvestmentAllowance: 12000 },
      adjustments: { includedNonTaxableProfits: 5 },
    });
  });

  test("both file a sample DIYA-GL book's figures to HMRC's sandbox", async () => {
    session.book = sampleBook("priya-shah-photography", "2026-05-31").book;
    await submitItsaQuarterlyUpdate(session, { ...ids, periodIncome: { turnover: 1000 } });
    await submitItsaAnnualSubmission(session, ids);
    expect(calls).toHaveLength(2);
  });

  test("both refuse a sample DIYA-GL book's figures under a live HMRC authorisation, filing nothing", async () => {
    session.book = sampleBook("priya-shah-photography", "2026-05-31").book;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        if (String(url).includes(`/api/v1/mcp/hmrc-grants/${GRANT_ID}`)) return reply({ status: "granted", hmrcAccount: "live" });
        calls.push({ url: String(url), init });
        return reply({ receipt: { ok: true } });
      }),
    );
    await expect(submitItsaQuarterlyUpdate(session, ids)).rejects.toThrow(
      "submit_itsa_quarterly_update: the open DIYA-GL book is a sample book (priya-shah-photography as on 2026-05-31)",
    );
    await expect(submitItsaAnnualSubmission(session, ids)).rejects.toThrow(/HMRC's sandbox.*Nothing was filed/);
    expect(calls).toEqual([]);
  });

  test("both refuse with the authorisation message when the session holds no HMRC grant", async () => {
    session.hmrcGrant = null;
    await expect(submitItsaQuarterlyUpdate(session, ids)).rejects.toThrow(/request_hmrc_authorisation/);
    await expect(submitItsaAnnualSubmission(session, ids)).rejects.toThrow(/request_hmrc_authorisation/);
    expect(calls).toEqual([]);
  });

  test("a call for the live account is refused on a synthetic grant", async () => {
    await expect(submitItsaAnnualSubmission(session, { ...ids, hmrcAccount: "live" })).rejects.toThrow(/synthetic account, not live/);
  });
});
