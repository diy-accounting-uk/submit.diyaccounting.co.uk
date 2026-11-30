// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/companyReports/charges.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";

// The register as Companies House answers it, by path; each read passes through the cache's own
// trim of its kind, as the cache does before it keeps an answer.
const register = new Map();
const reads = [];
const READ_AT = "2026-11-22T14:05:00.000Z";

vi.mock("@app/services/companiesHouseCache.js", async (importOriginal) => {
  const actual = await importOriginal();
  const answer = (endpoint, kind) => {
    reads.push(endpoint);
    const raw = register.get(endpoint);
    if (raw === undefined) return { ok: false, status: 404, readAt: READ_AT };
    if (raw.status) return { ok: false, ...raw };
    return { ok: true, data: actual.KINDS[kind].trim(raw), readAt: raw.readAt || READ_AT, fromCache: false };
  };
  return {
    ...actual,
    cachedCompaniesHouseGet: async (companyNumber, endpoint, queryParams, { kind }) => answer(endpoint, kind),
    cachedCompaniesHouseGetAllPages: async (companyNumber, endpoint, queryParams, { kind }) => {
      const page = answer(endpoint, kind);
      if (!page.ok) return { ...page, partialItems: [] };
      return { ok: true, data: { items: page.data.items, totalCount: page.data.total_count, truncated: false }, readAt: page.readAt };
    },
  };
});

const { chargesReport, REPORT_WORDING } = await import("@app/lib/companyReports/charges.js");
const { KINDS } = await import("@app/services/companiesHouseCache.js");

const COMPANY = "00000002";
const PROFILE = `/company/${COMPANY}`;
const CHARGES = `/company/${COMPANY}/charges`;
const INSOLVENCY = `/company/${COMPANY}/insolvency`;

const BANK_CHARGE = {
  charge_code: "000000020001",
  status: "outstanding",
  created_on: "2018-03-12",
  delivered_on: "2018-03-20",
  classification: { type: "charge-description", description: "A registered charge" },
  particulars: {
    type: "brief-description",
    description: "All that freehold property known as 4 Northgate, the free text no report shows",
    contains_fixed_charge: true,
    contains_floating_charge: true,
  },
  persons_entitled: [{ name: "Example Bank PLC" }],
  secured_details: { type: "amount-secured", description: "All monies due" },
};

const SATISFIED_CHARGE = {
  charge_code: "000000020002",
  status: "fully-satisfied",
  created_on: "2012-05-01",
  delivered_on: "2012-05-09",
  satisfied_on: "2024-10-01",
  classification: { type: "charge-description", description: "Debenture" },
  particulars: { contains_floating_charge: true },
  persons_entitled: [{ name: "Example Finance Limited" }],
};

const PART_SATISFIED_CHARGE = { ...SATISFIED_CHARGE, charge_code: "000000020003", status: "part-satisfied", satisfied_on: undefined };

const LIQUIDATION = {
  cases: [
    {
      type: "creditors-voluntary-liquidation",
      number: "1",
      dates: [
        { type: "wound-up-on", date: "2025-02-03" },
        { type: "dissolved-on", date: "2026-06-30" },
      ],
      practitioners: [
        {
          name: "Jane Example",
          role: "final-liquidator",
          appointed_on: "2025-02-03",
          address: { address_line_1: "1 Practitioner Street", locality: "Leeds", postal_code: "LS1 1AA" },
        },
      ],
    },
  ],
};

beforeEach(() => {
  register.clear();
  reads.length = 0;
});

describe("the charges and insolvency report", () => {
  test("reads only the profile of a company with no charges and no insolvency history", async () => {
    register.set(PROFILE, { company_number: COMPANY, has_charges: false, has_insolvency_history: false });

    const report = await chargesReport(COMPANY);

    expect(report).toEqual({ readAt: READ_AT, hasCharges: false, hasInsolvencyHistory: false, charges: null, insolvency: null });
    expect(reads).toEqual([PROFILE]);
  });

  test("lists outstanding and satisfied charges, newest first, with their counts and whether each is fixed or floating", async () => {
    register.set(PROFILE, { company_number: COMPANY, has_charges: true, has_insolvency_history: false });
    register.set(CHARGES, { total_count: 3, items: [SATISFIED_CHARGE, BANK_CHARGE, PART_SATISFIED_CHARGE] });

    const report = await chargesReport(COMPANY);

    expect(report.charges.counts).toEqual({ outstanding: 1, partSatisfied: 1, satisfied: 1 });
    expect(report.charges.items.map((row) => row.chargeCode)).toEqual(["000000020001", "000000020002", "000000020003"]);
    expect(report.charges.items[0]).toEqual({
      chargeCode: "000000020001",
      createdOn: "2018-03-12",
      deliveredOn: "2018-03-20",
      status: "outstanding",
      satisfiedOn: undefined,
      personsEntitled: ["Example Bank PLC"],
      classification: "A registered charge",
      containsFixedCharge: true,
      containsFloatingCharge: true,
    });
    expect(report.charges.items[1]).toMatchObject({ status: "satisfied", satisfiedOn: "2024-10-01", containsFixedCharge: false });
    expect(report.insolvency).toBeNull();
    expect(reads).toEqual([PROFILE, CHARGES]);
  });

  test("keeps no free text of a charge's particulars or secured details", async () => {
    register.set(PROFILE, { company_number: COMPANY, has_charges: true, has_insolvency_history: false });
    register.set(CHARGES, { total_count: 1, items: [BANK_CHARGE] });

    const report = await chargesReport(COMPANY);

    const written = JSON.stringify(report);
    expect(written).not.toContain("freehold property");
    expect(written).not.toContain("All monies due");
  });

  test("the cache keeps a charge's fixed and floating flags and none of its particulars' free text", () => {
    const [kept] = KINDS.charges.trim({ items: [BANK_CHARGE] }).items;
    expect(kept.particulars).toEqual({ contains_fixed_charge: true, contains_floating_charge: true });
    expect(JSON.stringify(kept)).not.toContain("freehold property");
    expect(kept).not.toHaveProperty("secured_details");
  });

  test("shows an insolvency case with its type, dates and practitioners' names and roles", async () => {
    register.set(PROFILE, { company_number: COMPANY, has_charges: false, has_insolvency_history: true });
    register.set(INSOLVENCY, LIQUIDATION);

    const report = await chargesReport(COMPANY);

    expect(report.insolvency).toEqual({
      cases: [
        {
          type: "creditors-voluntary-liquidation",
          number: "1",
          dates: [
            { type: "wound-up-on", date: "2025-02-03" },
            { type: "dissolved-on", date: "2026-06-30" },
          ],
          practitioners: [{ name: "Jane Example", role: "final-liquidator", appointedOn: "2025-02-03", ceasedToActOn: undefined }],
        },
      ],
    });
    expect(report.charges).toBeNull();
    expect(reads).toEqual([PROFILE, INSOLVENCY]);
  });

  test("drops the practitioner's address", async () => {
    register.set(PROFILE, { company_number: COMPANY, has_charges: false, has_insolvency_history: true });
    register.set(INSOLVENCY, LIQUIDATION);

    const written = JSON.stringify(await chargesReport(COMPANY));

    expect(written).not.toContain("Practitioner Street");
    expect(written).not.toContain("LS1 1AA");
  });

  test("gives the oldest read time of the answers it used", async () => {
    register.set(PROFILE, { company_number: COMPANY, has_charges: true, has_insolvency_history: true, readAt: "2026-11-22T14:10:00.000Z" });
    register.set(CHARGES, { total_count: 1, items: [BANK_CHARGE], readAt: "2026-11-22T13:50:00.000Z" });
    register.set(INSOLVENCY, LIQUIDATION);

    expect((await chargesReport(COMPANY)).readAt).toBe("2026-11-22T13:50:00.000Z");
  });

  test("stops short with the wait Companies House gave when it is rate limiting, and reads no further", async () => {
    register.set(PROFILE, { company_number: COMPANY, has_charges: true, has_insolvency_history: true });
    register.set(CHARGES, { status: 429, retryAfterSeconds: 120 });

    const report = await chargesReport(COMPANY);

    expect(report).toMatchObject({ partial: true, retryAfterSeconds: 120, charges: { items: [] }, insolvency: null });
    expect(reads).toEqual([PROFILE, CHARGES]);
  });

  test("says the register has no such company", async () => {
    expect(await chargesReport(COMPANY)).toEqual({ notFound: true, readAt: READ_AT, charges: null, insolvency: null });
  });

  test("shows no sentence of its own: the page words every row", () => {
    expect(REPORT_WORDING).toEqual([]);
  });
});
