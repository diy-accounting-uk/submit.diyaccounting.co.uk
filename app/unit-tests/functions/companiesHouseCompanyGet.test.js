// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/companiesHouseCompanyGet.test.js
import { describe, test, beforeEach, expect, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildHmrcEvent } from "@app/test-helpers/eventBuilders.js";
import { setupTestEnv, parseResponseBody, setupFetchMock } from "@app/test-helpers/mockHelpers.js";

const mockSend = vi.fn();

vi.mock("@aws-sdk/lib-dynamodb", () => {
  class PutCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class QueryCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class DeleteCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class GetCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class UpdateCommand {
    constructor(input) {
      this.input = input;
    }
  }
  return {
    DynamoDBDocumentClient: { from: () => ({ send: mockSend }) },
    PutCommand,
    QueryCommand,
    DeleteCommand,
    GetCommand,
    UpdateCommand,
  };
});

vi.mock("@aws-sdk/client-dynamodb", () => {
  class DynamoDBClient {
    constructor(_config) {
      // no-op in unit tests
    }
  }
  return { DynamoDBClient };
});

const mockEventBridgeSend = vi.fn().mockResolvedValue({});
vi.mock("@aws-sdk/client-eventbridge", () => ({
  EventBridgeClient: class {
    send(...args) {
      return mockEventBridgeSend(...args);
    }
  },
  PutEventsCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

import {
  ingestHandler as companiesHouseCompanyGetHandler,
  registeredOfficeFromAddress,
} from "@app/functions/companies-house/companiesHouseCompanyGet.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

let mockFetch;

const EXAMPLE_COMPANY_PROFILE = {
  company_number: "00000001",
  company_name: "SIMULATOR EXAMPLE COMPANY LIMITED",
  company_status: "active",
  type: "ltd",
  date_of_creation: "2009-04-16",
  jurisdiction: "england-wales",
  registered_office_address: {
    address_line_1: "1 Some Street",
    locality: "Leeds",
    postal_code: "LS1 1AA",
    country: "United Kingdom",
  },
  sic_codes: ["62012"],
  accounts: {
    next_accounts: {
      due_on: "2027-01-31",
      period_end_on: "2026-04-30",
    },
  },
  confirmation_statement: {
    next_due: "2027-04-30",
    next_made_up_to: "2026-04-16",
  },
};

function fakeHeaders(headers) {
  return {
    get: (name) => headers[name.toLowerCase()] || null,
    forEach: (callback) => {
      Object.entries(headers).forEach(([key, value]) => callback(value, key));
    },
  };
}

function mockCompaniesHouseSuccess(fetchMock, body, headers = {}) {
  fetchMock.mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: () => Promise.resolve(body),
    headers: fakeHeaders(headers),
  });
}

function mockCompaniesHouseError(fetchMock, status, body, headers = {}) {
  fetchMock.mockResolvedValueOnce({
    ok: false,
    status,
    json: () => Promise.resolve(body),
    headers: fakeHeaders(headers),
  });
}

function eventForCompanyNumber(companyNumber) {
  const event = buildHmrcEvent({ pathParameters: { companyNumber } });
  event.requestContext.http.method = "GET";
  return event;
}

describe("companiesHouseCompanyGet ingestHandler", () => {
  beforeEach(() => {
    Object.assign(
      process.env,
      setupTestEnv({
        COMPANIES_HOUSE_BASE_URI: "https://api.company-information.service.gov.uk",
        COMPANIES_HOUSE_API_KEY: "env-ch-api-key",
      }),
    );
    delete process.env.COMPANIES_HOUSE_API_KEY_ARN;
    mockFetch = setupFetchMock();
    vi.resetAllMocks();
    mockEventBridgeSend.mockResolvedValue({});
    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      if (cmd instanceof lib.QueryCommand) {
        return { Items: [], Count: 0 };
      }
      return {};
    });
  });

  test("returns the company profile for a valid company number", async () => {
    mockCompaniesHouseSuccess(mockFetch, EXAMPLE_COMPANY_PROFILE);
    const response = await companiesHouseCompanyGetHandler(eventForCompanyNumber("00000001"));
    expect(response.statusCode).toBe(200);
    const body = parseResponseBody(response);
    expect(body.companyName).toBe("SIMULATOR EXAMPLE COMPANY LIMITED");
    expect(body.companyNumber).toBe("00000001");
  });

  test("left-pads a short numeric company number to eight digits", async () => {
    mockCompaniesHouseSuccess(mockFetch, EXAMPLE_COMPANY_PROFILE);
    await companiesHouseCompanyGetHandler(eventForCompanyNumber("1"));
    const requestedUrl = mockFetch.mock.calls[0][0];
    expect(requestedUrl).toContain("/company/00000001");
  });

  test("accepts a company number with a jurisdiction prefix", async () => {
    mockCompaniesHouseSuccess(mockFetch, { ...EXAMPLE_COMPANY_PROFILE, company_number: "SC000000" });
    const response = await companiesHouseCompanyGetHandler(eventForCompanyNumber("SC000000"));
    expect(response.statusCode).toBe(200);
    const requestedUrl = mockFetch.mock.calls[0][0];
    expect(requestedUrl).toContain("/company/SC000000");
  });

  test("rejects a malformed company number with 400", async () => {
    const response = await companiesHouseCompanyGetHandler(eventForCompanyNumber("bad-number"));
    expect(response.statusCode).toBe(400);
    const body = parseResponseBody(response);
    expect(body.message).toContain("Invalid company number");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("returns 404 when Companies House has no such company", async () => {
    mockCompaniesHouseError(mockFetch, 404, { errors: [{ error: "company-profile-not-found", type: "ch:service" }] });
    const response = await companiesHouseCompanyGetHandler(eventForCompanyNumber("99999999"));
    expect(response.statusCode).toBe(404);
  });

  test("returns 429 with Retry-After when Companies House throttles the key", async () => {
    mockCompaniesHouseError(mockFetch, 429, { error: "rate-limited" }, { "retry-after": "300" });
    const response = await companiesHouseCompanyGetHandler(eventForCompanyNumber("42942942"));
    expect(response.statusCode).toBe(429);
    expect(response.headers["Retry-After"]).toBe("300");
  });

  test("maps the accounts and confirmation statement due dates into the response", async () => {
    mockCompaniesHouseSuccess(mockFetch, EXAMPLE_COMPANY_PROFILE);
    const response = await companiesHouseCompanyGetHandler(eventForCompanyNumber("00000001"));
    const body = parseResponseBody(response);
    expect(body.accountsNextDue).toBe("2027-01-31");
    expect(body.accountsNextPeriodEnd).toBe("2026-04-30");
    expect(body.confirmationStatementNextDue).toBe("2027-04-30");
    expect(body.confirmationStatementNextMadeUpTo).toBe("2026-04-16");
    expect(body.sicCodes).toEqual(["62012"]);
    expect(body.registeredOfficeAddress).toEqual(EXAMPLE_COMPANY_PROFILE.registered_office_address);
  });

  test("answers the reference date, the next period start and the last accounts", async () => {
    mockCompaniesHouseSuccess(mockFetch, {
      ...EXAMPLE_COMPANY_PROFILE,
      accounts: {
        accounting_reference_date: { day: "30", month: "04" },
        next_accounts: { due_on: "2027-01-31", period_start_on: "2025-05-01", period_end_on: "2026-04-30" },
        last_accounts: { period_start_on: "2024-05-01", period_end_on: "2025-04-30", type: "micro-entity" },
      },
    });
    const body = parseResponseBody(await companiesHouseCompanyGetHandler(eventForCompanyNumber("00000001")));
    expect(body.accountingReferenceDate).toEqual({ day: "30", month: "04" });
    expect(body.accountsNextPeriodStart).toBe("2025-05-01");
    expect(body.accountsLastPeriodStart).toBe("2024-05-01");
    expect(body.accountsLastPeriodEnd).toBe("2025-04-30");
    expect(body.accountsLastType).toBe("micro-entity");
  });

  test("answers whether the accounts and the confirmation statement are overdue", async () => {
    mockCompaniesHouseSuccess(mockFetch, {
      ...EXAMPLE_COMPANY_PROFILE,
      accounts: { next_accounts: { due_on: "2026-01-31", period_start_on: "2024-05-01", period_end_on: "2025-04-30", overdue: true } },
      confirmation_statement: { next_due: "2027-04-30", next_made_up_to: "2026-04-16", overdue: false },
    });
    const body = parseResponseBody(await companiesHouseCompanyGetHandler(eventForCompanyNumber("00000001")));
    expect(body.accountsOverdue).toBe(true);
    expect(body.confirmationStatementOverdue).toBe(false);
  });

  test("answers the last accounts fields as absent for a company that has filed none", async () => {
    mockCompaniesHouseSuccess(mockFetch, EXAMPLE_COMPANY_PROFILE);
    const body = parseResponseBody(await companiesHouseCompanyGetHandler(eventForCompanyNumber("00000001")));
    expect(body).not.toHaveProperty("accountsLastPeriodStart");
    expect(body).not.toHaveProperty("accountsLastPeriodEnd");
    expect(body).not.toHaveProperty("accountsLastType");
  });
});

describe("registeredOfficeFromAddress", () => {
  test("maps the register address to the parts the accounts tag", () => {
    expect(
      registeredOfficeFromAddress({
        address_line_1: "37 Sutherland Avenue",
        locality: "Leeds",
        region: "West Yorkshire",
        postal_code: "LS8 1BY",
        country: "England",
      }),
    ).toEqual({
      addressLine1: "37 Sutherland Avenue",
      cityOrTown: "Leeds",
      countyRegion: "West Yorkshire",
      postalCode: "LS8 1BY",
      country: "England",
    });
  });

  test("puts care of, PO box and premises on their own lines and drops premises that line 1 repeats", () => {
    expect(
      registeredOfficeFromAddress({
        care_of: "A Trustee",
        po_box: "12",
        premises: "Unit 4",
        address_line_1: "Morgan Court",
        address_line_2: "Cardiff Gate",
        locality: "Cardiff",
      }),
    ).toEqual({
      addressLine1: "c/o A Trustee",
      addressLine2: "PO Box 12",
      addressLine3: "Unit 4 Morgan Court, Cardiff Gate",
      cityOrTown: "Cardiff",
    });
    expect(registeredOfficeFromAddress({ premises: "Unit 4", address_line_1: "Unit 4 Morgan Court" }).addressLine1).toBe(
      "Unit 4 Morgan Court",
    );
  });

  test("gives an empty office for no address", () => {
    expect(registeredOfficeFromAddress(undefined)).toEqual({});
  });
});
