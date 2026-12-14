// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@app/lib/cachedSecret.js", () => ({ readSecret: vi.fn(), refreshAfterAuthFailure: vi.fn() }));
vi.mock("@app/data/dynamoDbIntegrationCallRepository.js", () => ({
  putIntegrationCall: vi.fn().mockResolvedValue(undefined),
}));

import { readSecret } from "@app/lib/cachedSecret.js";
import { putIntegrationCall } from "@app/data/dynamoDbIntegrationCallRepository.js";
import { withLambdaRequestId } from "@app/lib/logger.js";
import { fetchCompanyProfile } from "@app/lib/trustedEvents/companiesHouseProfile.js";

// The trusted event function's daily deadline read runs as a scheduled invocation: the handler is
// wrapped so its log lines carry the Lambda request id, and no inbound request is in context.
const scheduledRead = withLambdaRequestId((companyNumber) => fetchCompanyProfile(companyNumber));

describe("the trusted event company read's call record", () => {
  let consoleSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    putIntegrationCall.mockResolvedValue(undefined);
    consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    process.env.COMPANIES_HOUSE_BASE_URI = "https://api.company-information.service.gov.uk";
    process.env.COMPANIES_HOUSE_API_KEY_ARN = "prod/key";
    process.env.AWS_LAMBDA_FUNCTION_NAME = "prod-env-trusted-event-to-github-issue";
    process.env.DEPLOYMENT_NAME = "prod";
    readSecret.mockResolvedValue("key-1");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ company_name: "DIY ACCOUNTING LIMITED" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
  });

  afterEach(() => {
    consoleSpy.mockRestore();
    vi.unstubAllGlobals();
    delete process.env.COMPANIES_HOUSE_BASE_URI;
    delete process.env.COMPANIES_HOUSE_API_KEY_ARN;
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    delete process.env.DEPLOYMENT_NAME;
  });

  test("writes one live Companies House record with the system actor and the scheduled source", async () => {
    await expect(scheduledRead("06846849", { awsRequestId: "lambda-invocation-1" })).resolves.toEqual({
      company_name: "DIY ACCOUNTING LIMITED",
    });

    expect(putIntegrationCall).toHaveBeenCalledTimes(1);
    const record = putIntegrationCall.mock.calls[0][0];
    expect(record).toMatchObject({
      org: "companies-house",
      target: "live",
      api: "GET /company/{id}",
      method: "GET",
      status: 200,
      actor: "system",
      source: "scheduled",
      requestId: "lambda-invocation-1",
      function: "prod-env-trusted-event-to-github-issue",
    });
  });
});
