// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/hmrc-service.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("../public/lib/services/api-client.js", () => ({
  authorizedFetch: vi.fn(),
}));

import { authorizedFetch } from "../public/lib/services/api-client.js";
import {
  submitVat,
  getBusinessDetails,
  getObligations,
  postSelfEmploymentPeriod,
  getOrCreateDeviceId,
  resolveSyntheticTestScenario,
} from "../public/lib/services/hmrc-service.js";

describe("hmrc-service resolveSyntheticTestScenario", () => {
  test("an explicit scenario always wins, synthetic or live", () => {
    expect(resolveSyntheticTestScenario("NOT_FOUND", "synthetic", "UK_PROPERTY_FULL_EXPENSES")).toBe("NOT_FOUND");
    expect(resolveSyntheticTestScenario("NOT_FOUND", "live", "UK_PROPERTY_FULL_EXPENSES")).toBe("NOT_FOUND");
  });

  test("a synthetic account with nothing chosen falls back to the named scenario", () => {
    expect(resolveSyntheticTestScenario(null, "synthetic", "UK_PROPERTY_FULL_EXPENSES")).toBe("UK_PROPERTY_FULL_EXPENSES");
    expect(resolveSyntheticTestScenario("", "synthetic", "UK_PROPERTY_FULL_EXPENSES")).toBe("UK_PROPERTY_FULL_EXPENSES");
  });

  test("a live account, or no account at all, never carries a sandbox-only header", () => {
    expect(resolveSyntheticTestScenario(null, "live", "UK_PROPERTY_FULL_EXPENSES")).toBeNull();
    expect(resolveSyntheticTestScenario(null, null, "UK_PROPERTY_FULL_EXPENSES")).toBeNull();
  });
});

describe("hmrc-service getOrCreateDeviceId", () => {
  let store;

  beforeEach(() => {
    store = {};
    global.localStorage = {
      getItem: vi.fn((key) => (key in store ? store[key] : null)),
      setItem: vi.fn((key, value) => {
        store[key] = value;
      }),
    };
  });

  test("generates and stores a device id on first call", () => {
    const id = getOrCreateDeviceId();

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(store.hmrcDeviceId).toBe(id);
  });

  test("reuses the stored device id on later calls instead of generating a new one", () => {
    const first = getOrCreateDeviceId();
    const second = getOrCreateDeviceId();

    expect(second).toBe(first);
    expect(global.localStorage.setItem).toHaveBeenCalledTimes(1);
  });

  test("regenerates only when the stored value is absent", () => {
    store.hmrcDeviceId = "existing-device-id";

    expect(getOrCreateDeviceId()).toBe("existing-device-id");
    expect(global.localStorage.setItem).not.toHaveBeenCalled();
  });

  test("falls back to a per-request id when localStorage throws", () => {
    global.localStorage = {
      getItem: vi.fn(() => {
        throw new Error("storage disabled");
      }),
      setItem: vi.fn(),
    };

    const id = getOrCreateDeviceId();
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("hmrc-service submitVat error handling", () => {
  const vatData = {
    periodStart: "2017-04-01",
    periodEnd: "2017-06-30",
    vatDueSales: 1000.0,
    vatDueAcquisitions: 0,
    totalVatDue: 1000.0,
    vatReclaimedCurrPeriod: 0,
    netVatDue: 1000.0,
    totalValueSalesExVAT: 5000,
    totalValuePurchasesExVAT: 0,
    totalValueGoodsSuppliedExVAT: 0,
    totalAcquisitionsExVAT: 0,
    finalised: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    global.localStorage = {
      getItem: vi.fn(() => null),
    };
  });

  test("throws a friendly message when the token allowance is exhausted", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      statusText: "Forbidden",
      json: () =>
        Promise.resolve({
          message: "Token limit reached",
          reason: "tokens_exhausted",
          tokensRemaining: 0,
        }),
    });

    await expect(submitVat("111222333", vatData, "test-token")).rejects.toThrow(
      "No tokens remaining. Your token allowance has been used. Tokens refresh at the start of the next period. Visit the Bundles page for more options.",
    );
  });

  test("throws a friendly message and clears the stored token when the HMRC scope is insufficient", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      json: () =>
        Promise.resolve({
          message: "Forbidden",
          reason: "hmrc_scope_insufficient",
          userMessage: "Your HMRC authorization does not include the required permissions for this action",
          actionAdvice: "Please re-authorize with HMRC to grant the necessary permissions",
        }),
    });

    const clearHmrcToken = vi.fn();
    global.window = { hmrcScopeCheck: { clearHmrcToken } };

    await expect(submitVat("111222333", vatData, "test-token")).rejects.toThrow(
      "Your HMRC authorization does not include the required permissions for this action",
    );
    expect(clearHmrcToken).toHaveBeenCalledTimes(1);

    delete global.window;
  });

  test("still throws the raw response for unrecognised failure reasons", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: () => Promise.resolve({ message: "Something else went wrong" }),
    });

    await expect(submitVat("111222333", vatData, "test-token")).rejects.toThrow(/Failed to submit VAT/);
  });

  test.each([
    [{ code: "BUSINESS_ERROR", errors: [{ code: "DUPLICATE_SUBMISSION" }] }, "DUPLICATE_SUBMISSION"],
    [{ code: "INVALID_REQUEST", errors: [{ code: "VAT_NET_VALUE" }] }, "VAT_NET_VALUE"],
    [{ code: "INVALID_REQUEST" }, "INVALID_REQUEST"],
    [{ code: "TAX_PERIOD_NOT_ENDED" }, "TAX_PERIOD_NOT_ENDED"],
  ])("HMRC's answer %o fails with the code %s", async (responseBody, code) => {
    authorizedFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      statusText: "Forbidden",
      json: () => Promise.resolve({ message: "Refused", hmrcResponseCode: 403, responseBody }),
    });

    const error = await submitVat("111222333", vatData, "test-token").catch((caught) => caught);
    expect(error.code).toBe(code);
  });

  test("reads the failure to the customer without the raw response body", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: () => Promise.resolve({ message: "An unexpected error occurred", hmrcResponse: { code: "X" } }),
    });

    const error = await submitVat("111222333", vatData, "test-token").catch((caught) => caught);
    expect(error.message).toBe("Failed to submit VAT. An unexpected error occurred");
  });
});

describe("hmrc-service getBusinessDetails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("returns the parsed business list on success", async () => {
    const listOfBusinesses = [{ typeOfBusiness: "self-employment", businessId: "XBIS12345678901", tradingName: "Company X" }];
    authorizedFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ listOfBusinesses }),
    });

    const result = await getBusinessDetails("AB123456C", "test-token");
    expect(result).toEqual({ listOfBusinesses });
    expect(authorizedFetch).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/hmrc/itsa/business/details?nino=AB123456C"),
      expect.objectContaining({ method: "GET" }),
    );
  });

  test("throws a friendly message and clears the stored token when the HMRC scope is insufficient", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      json: () =>
        Promise.resolve({
          message: "Forbidden",
          reason: "hmrc_scope_insufficient",
          userMessage: "Your HMRC authorization does not include the required permissions for this action",
        }),
    });

    const clearHmrcToken = vi.fn();
    global.window = { hmrcScopeCheck: { clearHmrcToken } };

    await expect(getBusinessDetails("AB123456C", "test-token")).rejects.toThrow(
      "Your HMRC authorization does not include the required permissions for this action",
    );
    expect(clearHmrcToken).toHaveBeenCalledTimes(1);

    delete global.window;
  });

  test("throws the raw response for unrecognised failure reasons", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: () => Promise.resolve({ message: "Something else went wrong" }),
    });

    await expect(getBusinessDetails("AB123456C", "test-token")).rejects.toThrow(/Failed to retrieve business details/);
  });
});

describe("hmrc-service getObligations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("returns the parsed obligations on success", async () => {
    const obligations = [{ typeOfBusiness: "self-employment", businessId: "XAIS12345678901", obligationDetails: [] }];
    authorizedFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ obligations }),
    });

    const result = await getObligations("AB123456C", "test-token");
    expect(result).toEqual({ obligations });
    expect(authorizedFetch).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/hmrc/itsa/obligations?nino=AB123456C"),
      expect.objectContaining({ method: "GET" }),
    );
  });

  test("forwards typeOfBusiness, businessId and status filters as query parameters", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ obligations: [] }),
    });

    await getObligations("AB123456C", "test-token", {}, false, null, {
      typeOfBusiness: "self-employment",
      businessId: "XAIS12345678901",
      status: "open",
    });

    const calledUrl = authorizedFetch.mock.calls[0][0];
    expect(calledUrl).toContain("typeOfBusiness=self-employment");
    expect(calledUrl).toContain("businessId=XAIS12345678901");
    expect(calledUrl).toContain("status=open");
  });

  test("throws a friendly message and clears the stored token when the HMRC scope is insufficient", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      json: () =>
        Promise.resolve({
          message: "Forbidden",
          reason: "hmrc_scope_insufficient",
          userMessage: "Your HMRC authorization does not include the required permissions for this action",
        }),
    });

    const clearHmrcToken = vi.fn();
    global.window = { hmrcScopeCheck: { clearHmrcToken } };

    await expect(getObligations("AB123456C", "test-token")).rejects.toThrow(
      "Your HMRC authorization does not include the required permissions for this action",
    );
    expect(clearHmrcToken).toHaveBeenCalledTimes(1);

    delete global.window;
  });

  test("throws the raw response for unrecognised failure reasons", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: () => Promise.resolve({ message: "Something else went wrong" }),
    });

    await expect(getObligations("AB123456C", "test-token")).rejects.toThrow(/Failed to retrieve obligations/);
  });
});

describe("hmrc-service postSelfEmploymentPeriod", () => {
  const periodData = {
    nino: "AB123456C",
    businessId: "XAIS12345678910",
    periodStartDate: "2024-04-06",
    periodEndDate: "2024-07-05",
    periodIncome: { turnover: 1000, other: 0 },
    periodExpenses: { costOfGoods: 100 },
    periodDisallowableExpenses: {},
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("returns the parsed periodId on success", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ periodId: "2024-04-06_2024-07-05" }),
    });

    const result = await postSelfEmploymentPeriod(periodData, "test-token");
    expect(result).toEqual({ periodId: "2024-04-06_2024-07-05" });
    expect(authorizedFetch).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/hmrc/itsa/self-employment/period"),
      expect.objectContaining({ method: "POST" }),
    );
    const sentBody = JSON.parse(authorizedFetch.mock.calls[0][1].body);
    expect(sentBody.nino).toBe("AB123456C");
    expect(sentBody.businessId).toBe("XAIS12345678910");
    expect(sentBody.periodIncome).toEqual({ turnover: 1000, other: 0 });
  });

  test("throws a friendly message and clears the stored token when the HMRC scope is insufficient", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      json: () =>
        Promise.resolve({
          message: "Forbidden",
          reason: "hmrc_scope_insufficient",
          userMessage: "Your HMRC authorization does not include the required permissions for this action",
        }),
    });

    const clearHmrcToken = vi.fn();
    global.window = { hmrcScopeCheck: { clearHmrcToken } };

    await expect(postSelfEmploymentPeriod(periodData, "test-token")).rejects.toThrow(
      "Your HMRC authorization does not include the required permissions for this action",
    );
    expect(clearHmrcToken).toHaveBeenCalledTimes(1);

    delete global.window;
  });

  test("throws the raw response for unrecognised failure reasons", async () => {
    authorizedFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: () => Promise.resolve({ message: "Something else went wrong" }),
    });

    await expect(postSelfEmploymentPeriod(periodData, "test-token")).rejects.toThrow(/Failed to file the quarterly update/);
  });
});
