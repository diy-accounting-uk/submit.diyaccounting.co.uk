// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/companiesHouseCompanyReportGet.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const mockEnforceBundles = vi.fn();
vi.mock("@app/services/bundleManagement.js", async (importOriginal) => ({
  ...(await importOriginal()),
  enforceBundles: (...args) => mockEnforceBundles(...args),
}));

const mockCachedLookupRefusal = vi.fn();
const mockChargeLookupCalls = vi.fn();
vi.mock("@app/services/companiesHouseLookupLimit.js", async (importOriginal) => ({
  ...(await importOriginal()),
  cachedLookupRefusal: (...args) => mockCachedLookupRefusal(...args),
  chargeLookupCalls: (...args) => mockChargeLookupCalls(...args),
  companiesHouseStopSecondsLeft: async () => 0,
}));

// Companies House answers every call with a full page, and the cache holds nothing.
const mockCompaniesHouseHttpGet = vi.fn(async () => ({
  ok: true,
  status: 200,
  data: { total_count: 5000, items: Array.from({ length: 100 }, () => ({})) },
}));
vi.mock("@app/services/companiesHouseApi.js", async (importOriginal) => ({
  ...(await importOriginal()),
  companiesHouseHttpGet: (...args) => mockCompaniesHouseHttpGet(...args),
}));
// The shared cache, empty at the start of each test.
const cacheEntries = new Map();
vi.mock("@app/data/dynamoDbCompaniesHouseCacheRepository.js", () => ({
  getCacheEntry: async (companyNumber, sk) => cacheEntries.get(`${companyNumber}#${sk}`) ?? null,
  putCacheEntry: async (companyNumber, sk, value, readAt) => {
    cacheEntries.set(`${companyNumber}#${sk}`, { value, readAt });
  },
}));

vi.mock("@app/services/subHasher.js", async (importOriginal) => ({ ...(await importOriginal()), initializeSalt: async () => {} }));

const { ingestHandler, REPORT_MODULES, REPORT_NAMES } = await import("@app/functions/companies-house/companiesHouseCompanyReportGet.js");
const { BundleEntitlementError } = await import("@app/services/bundleManagement.js");
const { cachedCompaniesHouseGetAllPages } = await import("@app/services/companiesHouseCache.js");
const { buildPeopleReport } = await import("@app/lib/companyReports/people.js");

// The modules the route registers, before each test below replaces them with its own.
const REGISTERED_MODULES = { ...REPORT_MODULES };

function reportEvent(companyNumber, report) {
  return {
    requestContext: { http: { method: "GET", path: `/api/v1/companies-house/company/${companyNumber}/reports/${report}` } },
    pathParameters: { companyNumber, report },
    headers: { host: "localhost" },
  };
}

const bodyOf = (response) => JSON.parse(response.body);

describe("functions/companiesHouseCompanyReportGet", () => {
  beforeEach(() => {
    process.env.COMPANIES_HOUSE_BASE_URI = "https://api.company-information.service.gov.uk";
    mockEnforceBundles.mockReset().mockResolvedValue({ userSub: "user-1" });
    mockCachedLookupRefusal.mockReset().mockResolvedValue(null);
    mockChargeLookupCalls.mockReset().mockResolvedValue(undefined);
    mockCompaniesHouseHttpGet.mockClear();
    cacheEntries.clear();
    for (const name of Object.keys(REPORT_MODULES)) delete REPORT_MODULES[name];
  });

  test("names the six reports", () => {
    expect(REPORT_NAMES).toEqual(["filings", "people", "capital", "charges", "history", "accounts"]);
    expect(Object.keys(REGISTERED_MODULES).every((name) => REPORT_NAMES.includes(name))).toBe(true);
  });

  test("answers the people report from its module", () => {
    expect(REGISTERED_MODULES.people).toBe(buildPeopleReport);
  });

  test("answers a JSON 403 for an account without the company reports activity", async () => {
    mockEnforceBundles.mockRejectedValue(new BundleEntitlementError("Forbidden", { code: "BUNDLE_FORBIDDEN" }));

    const response = await ingestHandler(reportEvent("00000001", "filings"));

    expect(response.statusCode).toBe(403);
    expect(() => bodyOf(response)).not.toThrow();
    expect(mockCachedLookupRefusal).not.toHaveBeenCalled();
  });

  test("answers a JSON 400 for a value that is not a company number", async () => {
    REPORT_MODULES.filings = vi.fn();

    const response = await ingestHandler(reportEvent("not-a-number", "filings"));

    expect(response.statusCode).toBe(400);
    expect(JSON.stringify(bodyOf(response))).toContain("Invalid company number");
    expect(REPORT_MODULES.filings).not.toHaveBeenCalled();
  });

  test.each(["unknown", "filings", "toString", "constructor", "__proto__"])(
    "answers a JSON 404 for the report %s, which has no module",
    async (report) => {
      const response = await ingestHandler(reportEvent("00000001", report));

      expect(response.statusCode).toBe(404);
      expect(bodyOf(response)).toMatchObject({ message: `No company report named ${report}` });
      expect(mockCachedLookupRefusal).not.toHaveBeenCalled();
    },
  );

  test("answers the report a module builds, with the company number and the report's name", async () => {
    REPORT_MODULES.filings = vi.fn(async () => ({ rows: [{ type: "AA" }], readAt: "2026-11-22T14:05:00.000Z" }));

    const response = await ingestHandler(reportEvent("sc000001", "filings"));

    expect(response.statusCode).toBe(200);
    expect(bodyOf(response)).toMatchObject({ companyNumber: "SC000001", report: "filings", rows: [{ type: "AA" }] });
    expect(REPORT_MODULES.filings).toHaveBeenCalledWith("SC000001");
    expect(mockCachedLookupRefusal).toHaveBeenCalledWith("user-1");
  });

  test("is refused before it reads, with Retry-After and whose limit refused it, and charges nothing", async () => {
    REPORT_MODULES.people = vi.fn();
    mockCachedLookupRefusal.mockResolvedValue({ seconds: 42, reason: "account_share" });

    const response = await ingestHandler(reportEvent("00000001", "people"));

    expect(response.statusCode).toBe(429);
    expect(response.headers["Retry-After"]).toBe("42");
    expect(bodyOf(response)).toMatchObject({ reason: "account_share" });
    expect(REPORT_MODULES.people).not.toHaveBeenCalled();
    expect(mockChargeLookupCalls).not.toHaveBeenCalled();
  });

  const officersAndCharges = async (companyNumber) => {
    const officers = await cachedCompaniesHouseGetAllPages(
      companyNumber,
      `/company/${companyNumber}/officers`,
      {},
      { kind: "officers", maxPages: 2 },
    );
    const charges = await cachedCompaniesHouseGetAllPages(
      companyNumber,
      `/company/${companyNumber}/charges`,
      {},
      { kind: "charges", maxPages: 1 },
    );
    return { officers: officers.data.items.length, charges: charges.data.items.length };
  };

  test("a cold report charges the account the Companies House calls it made", async () => {
    REPORT_MODULES.people = officersAndCharges;

    const response = await ingestHandler(reportEvent("00000001", "people"));

    expect(response.statusCode).toBe(200);
    expect(mockCompaniesHouseHttpGet).toHaveBeenCalledTimes(3);
    expect(mockChargeLookupCalls).toHaveBeenCalledWith("user-1", 3);
  });

  test("a report served wholly from the cache charges nothing", async () => {
    REPORT_MODULES.people = officersAndCharges;
    await ingestHandler(reportEvent("00000001", "people"));
    mockCompaniesHouseHttpGet.mockClear();
    mockChargeLookupCalls.mockClear();

    const response = await ingestHandler(reportEvent("00000001", "people"));

    expect(response.statusCode).toBe(200);
    expect(mockCompaniesHouseHttpGet).not.toHaveBeenCalled();
    expect(mockChargeLookupCalls).toHaveBeenCalledWith("user-1", 0);
  });

  test("a module that reads two long lists makes no more calls than a cold report may, and is charged them", async () => {
    REPORT_MODULES.filings = async (companyNumber) => {
      const filings = await cachedCompaniesHouseGetAllPages(
        companyNumber,
        `/company/${companyNumber}/filing-history`,
        {},
        { kind: "filingHistory", maxPages: 15 },
      );
      const charges = await cachedCompaniesHouseGetAllPages(
        companyNumber,
        `/company/${companyNumber}/charges`,
        {},
        { kind: "charges", maxPages: 15 },
      );
      return { filings: filings.data.items.length, partial: !charges.ok, charges: charges.partialItems.length };
    };

    const response = await ingestHandler(reportEvent("00000001", "filings"));

    expect(mockCompaniesHouseHttpGet).toHaveBeenCalledTimes(20);
    expect(mockChargeLookupCalls).toHaveBeenCalledWith("user-1", 20);
    expect(bodyOf(response)).toMatchObject({ filings: 1500, partial: true, charges: 500 });
  });

  test("answers a JSON 500 when a report module fails", async () => {
    REPORT_MODULES.charges = vi.fn(async () => {
      throw new Error("boom");
    });

    const response = await ingestHandler(reportEvent("00000001", "charges"));

    expect(response.statusCode).toBe(500);
    expect(bodyOf(response)).toMatchObject({ message: "The company report could not be built" });
  });
});
