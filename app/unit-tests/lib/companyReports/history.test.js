// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/companyReports/history.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";

let profileAnswer;
let historyAnswer;
const historyCalls = [];

vi.mock("@app/services/companiesHouseCache.js", () => ({
  cachedCompaniesHouseGet: async () => profileAnswer,
  cachedCompaniesHouseGetAllPages: async (companyNumber, endpoint, queryParams, options) => {
    historyCalls.push({ endpoint, queryParams, options });
    return historyAnswer;
  },
}));

const { historyReport, previousNames, registeredOfficeChanges } = await import("@app/lib/companyReports/history.js");
const { KINDS } = await vi.importActual("@app/services/companiesHouseCache.js");

const READ_AT = "2026-11-20T10:00:00.000Z";
const EARLIER_READ_AT = "2026-11-20T09:55:00.000Z";

const profile = (fields) => ({ ok: true, readAt: READ_AT, fromCache: true, data: { company_number: "00000001", ...fields } });
const history = (items) => ({
  ok: true,
  readAt: EARLIER_READ_AT,
  fromCache: true,
  data: { items, totalCount: items.length, truncated: false },
});

const addressChange = (transactionId, descriptionValues, date = "2023-01-12") => ({
  transaction_id: transactionId,
  category: "address",
  type: "AD01",
  date,
  description: "change-registered-office-address-company-with-date-old-address-new-address",
  description_values: descriptionValues,
});

describe("lib/companyReports/history", () => {
  beforeEach(() => {
    historyCalls.length = 0;
    profileAnswer = profile({});
    historyAnswer = history([]);
  });

  test("lists each previous name with the dates it applied, and links the filing that changed it", () => {
    const names = previousNames(
      {
        previous_company_names: [
          { name: "ACME WIDGETS LTD", effective_from: "2015-03-01", ceased_on: "2021-06-05" },
          { name: "ACME HOLDINGS LTD", effective_from: "2010-01-04", ceased_on: "2015-03-01" },
        ],
      },
      [{ transaction_id: "NM1", category: "change-of-name", type: "CERTNM", date: "2021-06-05" }],
    );
    expect(names).toEqual([
      { name: "ACME WIDGETS LTD", from: "2015-03-01", to: "2021-06-05", transactionId: "NM1" },
      { name: "ACME HOLDINGS LTD", from: "2010-01-04", to: "2015-03-01" },
    ]);
  });

  test("a change of registered office carries its old and new addresses when the filing states them", () => {
    const changes = registeredOfficeChanges([
      addressChange("AD1", {
        change_date: "2023-01-09",
        old_address: "1 Old Road, Leeds, LS1 1AA",
        new_address: "2 New Road, Leeds, LS2 2BB",
      }),
    ]);
    expect(changes).toEqual([
      {
        transactionId: "AD1",
        changedOn: "2023-01-09",
        processedOn: "2023-01-12",
        oldAddress: "1 Old Road, Leeds, LS1 1AA",
        newAddress: "2 New Road, Leeds, LS2 2BB",
      },
    ]);
  });

  test("a change whose filing states no old address keeps the row, with the filing to link and no address guessed", () => {
    const [change] = registeredOfficeChanges([addressChange("AD2", { change_date: "2020-05-01" })]);
    expect(change).toEqual({
      transactionId: "AD2",
      changedOn: "2020-05-01",
      processedOn: "2023-01-12",
      oldAddress: null,
      newAddress: null,
    });
  });

  test("an inspection location change is not a change of registered office", () => {
    expect(registeredOfficeChanges([{ ...addressChange("AD3", {}), type: "AD02" }])).toEqual([]);
  });

  test("the report reads the profile and the whole filing history, and takes the address and change of name items from it", async () => {
    profileAnswer = profile({
      previous_company_names: [{ name: "ACME WIDGETS LTD", effective_from: "2015-03-01", ceased_on: "2021-06-05" }],
      registered_office_is_in_dispute: true,
      undeliverable_registered_office_address: true,
    });
    historyAnswer = history([
      { transaction_id: "AA1", category: "accounts", type: "AA", date: "2024-10-01" },
      addressChange("AD1", { change_date: "2023-01-09", old_address: "1 Old Road", new_address: "2 New Road" }),
      { transaction_id: "NM1", category: "change-of-name", type: "CERTNM", date: "2021-06-05" },
    ]);

    const report = await historyReport("00000001");
    expect(historyCalls[0]).toMatchObject({
      endpoint: "/company/00000001/filing-history",
      queryParams: {},
      options: { kind: "filingHistory" },
    });
    expect(report).toMatchObject({
      names: [{ name: "ACME WIDGETS LTD", to: "2021-06-05", transactionId: "NM1" }],
      officeChanges: [{ transactionId: "AD1", oldAddress: "1 Old Road", newAddress: "2 New Road" }],
      inDispute: true,
      undeliverable: true,
      readAt: EARLIER_READ_AT,
    });
    expect(report.partial).toBeUndefined();
  });

  test("a company with neither flag says neither", async () => {
    const report = await historyReport("00000001");
    expect(report).toMatchObject({ names: [], officeChanges: [], inDispute: false, undeliverable: false });
  });

  test("a 429 on the history answers the names and what it read as partial", async () => {
    profileAnswer = profile({ previous_company_names: [{ name: "ACME WIDGETS LTD", ceased_on: "2021-06-05" }] });
    historyAnswer = { ok: false, status: 429, retryAfterSeconds: 60, partialItems: [addressChange("AD1", { change_date: "2023-01-09" })] };
    const report = await historyReport("00000001");
    expect(report).toMatchObject({ partial: true, retryAfterSeconds: 60, officeChanges: [{ transactionId: "AD1" }] });
    expect(report.names).toHaveLength(1);
  });

  test("a limited liability partnership's change of registered office is listed", () => {
    expect(registeredOfficeChanges([{ ...addressChange("LL1", { change_date: "2022-02-02" }), type: "LLAD01" }])).toMatchObject([
      { transactionId: "LL1", changedOn: "2022-02-02" },
    ]);
  });

  test("a profile Companies House failed to give leaves the names unread, not empty, and is not a rate limit", async () => {
    profileAnswer = { ok: false, status: 500 };
    historyAnswer = history([addressChange("AD1", { change_date: "2023-01-09" })]);
    const report = await historyReport("00000001");
    expect(report).toMatchObject({ namesRead: false, officeChangesRead: true, officeChanges: [{ transactionId: "AD1" }] });
    expect(report.partial).toBeUndefined();
  });

  test("a filing history Companies House failed to give leaves the changes unread, not empty", async () => {
    profileAnswer = profile({ previous_company_names: [{ name: "ACME WIDGETS LTD", ceased_on: "2021-06-05" }] });
    historyAnswer = { ok: false, status: 503, partialItems: [] };
    const report = await historyReport("00000001");
    expect(report).toMatchObject({ namesRead: true, officeChangesRead: false, officeChanges: [] });
    expect(report.names).toHaveLength(1);
    expect(report.partial).toBeUndefined();
  });

  test("a profile cut by the stop leaves the names unread and still lists the changes the history gave", async () => {
    profileAnswer = { ok: false, status: 429, retryAfterSeconds: 45 };
    historyAnswer = history([addressChange("AD1", { change_date: "2023-01-09" })]);
    const report = await historyReport("00000001");
    expect(report).toMatchObject({
      namesRead: false,
      officeChangesRead: true,
      partial: true,
      retryAfterSeconds: 45,
      officeChanges: [{ transactionId: "AD1" }],
    });
  });

  test("an unknown company says so", async () => {
    profileAnswer = { ok: false, status: 404, readAt: READ_AT };
    expect(await historyReport("99999999")).toMatchObject({ notFound: true, names: [], officeChanges: [] });
  });

  test("the profile trim keeps the previous names and both registered office flags", () => {
    const trimmed = KINDS.profile.trim({
      company_name: "ACME LTD",
      previous_company_names: [{ name: "ACME WIDGETS LTD" }],
      registered_office_is_in_dispute: true,
      undeliverable_registered_office_address: false,
      etag: "dropped",
    });
    expect(trimmed).toEqual({
      company_name: "ACME LTD",
      previous_company_names: [{ name: "ACME WIDGETS LTD" }],
      registered_office_is_in_dispute: true,
      undeliverable_registered_office_address: false,
    });
  });
});
