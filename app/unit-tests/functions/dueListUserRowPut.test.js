// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/dueListUserRowPut.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";
import { dueListEvent, responseBody } from "@app/test-helpers/dueListRouteDoubles.js";

const mockEnforceBundles = vi.fn();
vi.mock("@app/services/bundleManagement.js", async (importOriginal) => ({
  ...(await importOriginal()),
  enforceBundles: (...args) => mockEnforceBundles(...args),
}));
const mockPutRows = vi.fn(async () => ({ written: 1, refreshed: 0, removed: 0, unwritten: [] }));
const mockCloseRow = vi.fn(async () => true);
vi.mock("@app/data/dynamoDbDueListRepository.js", async (importOriginal) => {
  const { DueListBusinessMissingError, DueListFullError, DueListBusyError, rowSk } = await importOriginal();
  return {
    DueListBusinessMissingError,
    DueListFullError,
    DueListBusyError,
    rowSk,
    putRows: (...args) => mockPutRows(...args),
    closeRow: (...args) => mockCloseRow(...args),
  };
});
vi.mock("@app/services/subHasher.js", async (importOriginal) => ({ ...(await importOriginal()), initializeSalt: async () => {} }));

const { ingestHandler, parseRowId } = await import("@app/functions/account/dueListUserRowPut.js");
const { BundleEntitlementError } = await import("@app/services/bundleManagement.js");
const { DueListBusinessMissingError } = await import("@app/data/dynamoDbDueListRepository.js");

function event(method, rowId, body) {
  return dueListEvent({ method, path: `/api/v1/due-list/user-rows/${rowId}`, pathParameters: { rowId }, body });
}

describe("the due list's user rows", () => {
  beforeEach(() => {
    mockEnforceBundles.mockReset().mockResolvedValue({ userSub: "user-1" });
    mockPutRows.mockClear();
    mockCloseRow.mockReset().mockResolvedValue(true);
  });

  test("reads the business, the type and the date from the row id", () => {
    expect(parseRowId("acme_officer-change_2026-11-20")).toEqual({ businessId: "acme", type: "officer-change", date: "2026-11-20" });
    expect(parseRowId("acme_officer-change_2026-02-31")).toBeNull();
    expect(parseRowId("acme_salary_2026-11-20")).toBeNull();
    expect(parseRowId("acme-officer-change-2026-11-20")).toBeNull();
  });

  test("a director change is stored as the person's row, due 14 days after the change", async () => {
    const response = await ingestHandler(event("PUT", "acme_officer-change_2026-11-20", { source: "user" }));
    expect(response.statusCode).toBe(200);
    const [userSub, rows, replaces, options] = mockPutRows.mock.calls[0];
    expect(userSub).toBe("user-1");
    expect(rows).toEqual([
      expect.objectContaining({
        businessId: "acme",
        type: "officer-change",
        filterType: "people",
        kind: "filing",
        date: "2026-11-20",
        dueDate: "2026-12-04",
        source: "user",
      }),
    ]);
    expect(replaces({ businessId: "acme", type: "officer-change" })).toBe(false);
    expect(options.forBusiness.id).toBe("acme");
  });

  test("the ICO fee is stored as an ICO row, due on its expiry date", async () => {
    const response = await ingestHandler(event("PUT", "acme_ico-fee_2027-03-31", { source: "ico" }));
    expect(response.statusCode).toBe(200);
    expect(mockPutRows.mock.calls[0][1][0]).toMatchObject({
      type: "ico-fee",
      filterType: "other",
      kind: "payment",
      dueDate: "2027-03-31",
      source: "ico",
    });
  });

  test("refuses a field outside a due list row, another source, and a type no person enters", async () => {
    const extra = await ingestHandler(event("PUT", "acme_psc-change_2026-11-20", { source: "user", vrn: "123456789" }));
    expect(extra.statusCode).toBe(400);
    expect(JSON.stringify(responseBody(extra))).toContain("holds no field vrn");
    const wrongSource = await ingestHandler(event("PUT", "acme_psc-change_2026-11-20", { source: "hmrc" }));
    expect(wrongSource.statusCode).toBe(400);
    const notEntered = await ingestHandler(event("PUT", "acme_vat-return_2026-11-20", { source: "user" }));
    expect(notEntered.statusCode).toBe(400);
    expect(mockPutRows).not.toHaveBeenCalled();
  });

  test("marks the person's own row as done", async () => {
    const response = await ingestHandler(event("PUT", "acme_officer-change_2026-11-20", { status: "closed" }));
    expect(response.statusCode).toBe(200);
    expect(mockCloseRow).toHaveBeenCalledWith("user-1", "row#acme#officer-change#2026-11-20");
  });

  test("marks a Company Tax Return row as done by its period end", async () => {
    const response = await ingestHandler(event("PUT", "acme_ct600_2026-03-31", { status: "closed" }));
    expect(response.statusCode).toBe(200);
    expect(mockCloseRow).toHaveBeenCalledWith("user-1", "row#acme#ct600#2026-03-31");
  });

  test("a row the account does not hold cannot be marked as done", async () => {
    mockCloseRow.mockResolvedValueOnce(false);
    expect((await ingestHandler(event("PUT", "acme_ct600_2026-03-31", { status: "closed" }))).statusCode).toBe(404);
  });

  test("removes only a row the person entered", async () => {
    mockPutRows.mockResolvedValueOnce({ written: 0, refreshed: 0, removed: 1, unwritten: [] });
    const removed = await ingestHandler(event("DELETE", "acme_ico-fee_2027-03-31"));
    expect(removed.statusCode).toBe(200);
    const replaces = mockPutRows.mock.calls[0][2];
    expect(replaces({ sk: "row#acme#ico-fee#2027-03-31", source: "ico" })).toBe(true);
    expect(replaces({ sk: "row#acme#ico-fee#2027-03-31", source: "computed" })).toBe(false);
    expect((await ingestHandler(event("DELETE", "acme_ct600_2026-03-31"))).statusCode).toBe(400);
  });

  test("answers 404 for a business the account does not hold, and 403 without the due list bundle", async () => {
    mockPutRows.mockRejectedValueOnce(new DueListBusinessMissingError());
    expect((await ingestHandler(event("PUT", "gone_officer-change_2026-11-20", { source: "user" }))).statusCode).toBe(404);
    mockEnforceBundles.mockRejectedValueOnce(new BundleEntitlementError("no bundle", { code: "BUNDLE_ENTITLEMENT_REQUIRED" }));
    expect((await ingestHandler(event("PUT", "acme_officer-change_2026-11-20", { source: "user" }))).statusCode).toBe(403);
  });
});
