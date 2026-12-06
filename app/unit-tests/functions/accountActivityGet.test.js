// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach } from "vitest";
import { buildLambdaEvent, buildJwtAuthorizerContext } from "@app/test-helpers/eventBuilders.js";

const mockList = vi.fn();
vi.mock("@app/services/accountActivity.js", () => ({
  listAccountActivity: (...args) => mockList(...args),
}));
vi.mock("@app/services/subHasher.js", () => ({
  initializeSalt: vi.fn().mockResolvedValue(undefined),
}));

import { ingestHandler } from "@app/functions/account/accountActivityGet.js";

function activityEvent(queryStringParameters = null, authorizer = buildJwtAuthorizerContext("user-sub-1")) {
  return buildLambdaEvent({ method: "GET", path: "/api/v1/account/activity", queryStringParameters, authorizer });
}

describe("accountActivityGet", () => {
  beforeEach(() => {
    mockList.mockReset();
  });

  test("refuses a request with no signed-in user", async () => {
    const result = await ingestHandler(activityEvent(null, {}));
    expect(result.statusCode).toBe(401);
    expect(mockList).not.toHaveBeenCalled();
  });

  test("lists the caller's own activity by their sub", async () => {
    const activity = [{ occurredAt: "2026-12-01T09:30:00.000Z", kind: "sign-in", event: "login", provider: "Google" }];
    mockList.mockResolvedValue({ activity, next: null });
    const result = await ingestHandler(activityEvent());
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toMatchObject({ activity, next: null });
    expect(mockList).toHaveBeenCalledWith("user-sub-1", { before: undefined });
  });

  test("pages on from a before key", async () => {
    mockList.mockResolvedValue({ activity: [], next: null });
    const before = "2026-12-01T09:30:00.000Z#4f1c2b9e-0d7a-4a51-9a3e-2b6d8c1e5f70";
    await ingestHandler(activityEvent({ before }));
    expect(mockList).toHaveBeenCalledWith("user-sub-1", { before });
  });

  test("refuses a before key that is not an activity key", async () => {
    const result = await ingestHandler(activityEvent({ before: "anything" }));
    expect(result.statusCode).toBe(400);
    expect(mockList).not.toHaveBeenCalled();
  });

  test("answers 500 in JSON when the history cannot be read", async () => {
    mockList.mockRejectedValue(new Error("down"));
    const result = await ingestHandler(activityEvent());
    expect(result.statusCode).toBe(500);
    expect(() => JSON.parse(result.body)).not.toThrow();
  });
});
