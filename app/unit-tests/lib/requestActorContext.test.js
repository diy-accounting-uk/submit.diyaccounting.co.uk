// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/requestActorContext.test.js

import { describe, test, expect, beforeEach } from "vitest";
import { context } from "@app/lib/logger.js";
import { extractRequest, extractUserFromAuthorizerContext } from "@app/lib/httpResponseHelper.js";
import { callActorClass } from "@app/lib/integrationCalls.js";
import { resetRememberedActors } from "@app/lib/activityAlert.js";

function apiEvent(claims) {
  return {
    rawPath: "/api/v1/bundle",
    headers: { host: "submit.example" },
    requestContext: { requestId: `aws-${Math.random()}`, ...(claims ? { authorizer: { jwt: { claims } } } : {}) },
  };
}

// Runs a request as a handler does: the request is read first, then the signed-in user.
function actorOfRequest(claims) {
  const event = apiEvent(claims);
  extractRequest(event);
  extractUserFromAuthorizerContext(event);
  return callActorClass();
}

describe("the actor class of each request in a warm container", () => {
  beforeEach(() => {
    resetRememberedActors();
    // One context for the whole test, as a warm Lambda container keeps between invocations.
    context.enterWith(new Map());
  });

  test("a signed-in request with no email does not take the previous request's email", () => {
    expect(actorOfRequest({ sub: "sub-1", email: "lane-1@test.diyaccounting.co.uk" })).toBe("test-user");
    expect(actorOfRequest({ sub: "sub-2" })).toBe("customer");
    expect(context.get("userSub")).toBe("sub-2");
  });

  test("a request with no signed-in user does not take the previous request's user", () => {
    expect(actorOfRequest({ sub: "sub-1", email: "lane-1@test.diyaccounting.co.uk" })).toBe("test-user");
    expect(actorOfRequest(undefined)).toBe("customer");
    expect(context.get("userSub")).toBeUndefined();
    expect(context.get("userEmail")).toBeNull();
  });

  test("a request that reads its user before the request keeps its own email", () => {
    expect(actorOfRequest({ sub: "sub-1", email: "alice@example.com" })).toBe("customer");
    const event = apiEvent({ sub: "sub-2", email: "lane-2@test.diyaccounting.co.uk" });
    extractUserFromAuthorizerContext(event);
    extractRequest(event);
    expect(callActorClass()).toBe("test-user");
  });

  test("a handler that reads the request again after its user keeps that user", () => {
    const event = apiEvent({ sub: "sub-1", email: "lane-1@test.diyaccounting.co.uk" });
    extractRequest(event);
    extractUserFromAuthorizerContext(event);
    extractRequest(event);
    expect(callActorClass()).toBe("test-user");
    expect(context.get("userSub")).toBe("sub-1");
  });
});
