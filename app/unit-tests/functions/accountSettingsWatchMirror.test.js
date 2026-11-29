// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

const mockListBusinessesAndRows = vi.fn();
const mockPutBusiness = vi.fn();
const mockDeleteBusiness = vi.fn();
const mockDeleteSeen = vi.fn();
vi.mock("@app/data/dynamoDbDueListRepository.js", () => ({
  listBusinessesAndRows: (...args) => mockListBusinessesAndRows(...args),
  putBusiness: (...args) => mockPutBusiness(...args),
  deleteBusiness: (...args) => mockDeleteBusiness(...args),
  deleteSeen: (...args) => mockDeleteSeen(...args),
}));

const mockUpdateAccountSettings = vi.fn();
vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  updateAccountSettings: (...args) => mockUpdateAccountSettings(...args),
  addToWatchedCompanies: vi.fn(),
  removeFromWatchedCompanies: vi.fn(),
}));

vi.mock("@app/services/subHasher.js", () => ({ initializeSalt: async () => {} }));

const { mirrorWatchList, ingestHandler } = await import("@app/functions/account/accountSettingsPut.js");
const { watchedBusinessId } = await import("@app/services/dueListWatched.js");
const { WATCH_LIST_CAP } = await import("@app/lib/accountSettings.js");

const putEvent = (body) => ({
  requestContext: {
    requestId: "r1",
    http: { method: "PUT", path: "/api/v1/account/settings" },
    authorizer: { lambda: { sub: "user-1", username: "user-1", email: "person@test.diyaccounting.co.uk", scope: "read write" } },
  },
  headers: {},
  body: JSON.stringify(body),
});

describe("account settings write mirrors the watch list on the due list", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T10:00:00Z"));
    process.env.BUNDLE_DYNAMODB_TABLE_NAME = "test-bundles";
    process.env.ENVIRONMENT_NAME = "test";
    for (const mock of [mockListBusinessesAndRows, mockPutBusiness, mockDeleteBusiness, mockDeleteSeen, mockUpdateAccountSettings])
      mock.mockReset();
    mockListBusinessesAndRows.mockResolvedValue({ businesses: [], rows: [] });
  });
  afterEach(() => vi.useRealTimers());

  test("adds each watched company as a watched business due its first read today, counted against the watch list's own cap", async () => {
    await mirrorWatchList("user-1", { watchAlerts: true, watchedCompanies: ["00000001"] });

    expect(mockPutBusiness).toHaveBeenCalledWith(
      "user-1",
      {
        id: watchedBusinessId("00000001"),
        kind: "watched",
        label: "00000001",
        companyNumber: "00000001",
        job: "refresh",
        jobOn: "2026-11-29",
      },
      WATCH_LIST_CAP,
    );
  });

  test("removes a company taken off the list with what the account saw of it", async () => {
    mockListBusinessesAndRows.mockResolvedValue({
      businesses: [{ businessId: watchedBusinessId("00000002"), kind: "watched", companyNumber: "00000002" }],
      rows: [],
    });

    await mirrorWatchList("user-1", { watchAlerts: true, watchedCompanies: [] });

    expect(mockDeleteBusiness).toHaveBeenCalledWith("user-1", watchedBusinessId("00000002"));
    expect(mockDeleteSeen).toHaveBeenCalledWith("user-1", "00000002");
    expect(mockPutBusiness).not.toHaveBeenCalled();
  });

  test("turning watch alerts on is a settings write that mirrors a list made before", async () => {
    mockUpdateAccountSettings.mockResolvedValue({ watchAlerts: true, watchedCompanies: ["00000001", "SC000000"] });

    const response = await ingestHandler(putEvent({ watchAlerts: true }));

    expect(response.statusCode).toBe(200);
    expect(mockPutBusiness.mock.calls.map(([, business]) => business.companyNumber)).toEqual(["00000001", "SC000000"]);
  });

  test("a settings write with watch alerts off and not changing them reads no due list", async () => {
    mockUpdateAccountSettings.mockResolvedValue({ passGeneration: false, watchedCompanies: ["00000001"] });

    const response = await ingestHandler(putEvent({ passGeneration: false }));

    expect(response.statusCode).toBe(200);
    expect(mockListBusinessesAndRows).not.toHaveBeenCalled();
  });

  test("a mirror that fails leaves the settings saved and says the watch list did not reach the due list", async () => {
    mockUpdateAccountSettings.mockResolvedValue({ watchAlerts: true, watchedCompanies: ["00000001"] });
    mockListBusinessesAndRows.mockRejectedValue(new Error("throttled"));

    const response = await ingestHandler(putEvent({ watchAlerts: true }));

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ settings: { watchAlerts: true }, watchListMirror: "failed" });
  });

  test("a mirror that holds says nothing more", async () => {
    mockUpdateAccountSettings.mockResolvedValue({ watchAlerts: true, watchedCompanies: ["00000001"] });

    const response = await ingestHandler(putEvent({ watchAlerts: true }));

    expect(JSON.parse(response.body)).not.toHaveProperty("watchListMirror");
  });

  test.each(["dueReminders", "watchAlerts"])(
    "where the due list is not listed, as on prod, %s is refused and nothing is written",
    async (name) => {
      process.env.ENVIRONMENT_NAME = "prod";

      const response = await ingestHandler(putEvent({ [name]: true }));

      expect(response.statusCode).toBe(400);
      expect(response.body).toContain(`Setting ${name} needs the due list, which is not offered here`);
      expect(mockUpdateAccountSettings).not.toHaveBeenCalled();
    },
  );

  test("where the due list is not listed, the other settings are still written", async () => {
    process.env.ENVIRONMENT_NAME = "prod";
    mockUpdateAccountSettings.mockResolvedValue({ passGeneration: false });

    const response = await ingestHandler(putEvent({ passGeneration: false }));

    expect(response.statusCode).toBe(200);
  });
});
