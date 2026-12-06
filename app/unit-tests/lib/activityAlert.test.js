// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/activityAlert.test.js

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

const mockSend = vi.fn().mockResolvedValue({});
vi.mock("@aws-sdk/client-eventbridge", () => ({
  EventBridgeClient: class {
    send(...args) {
      return mockSend(...args);
    }
  },
  PutEventsCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

import {
  classifyActor,
  classifyFlow,
  maskEmail,
  maskVrn,
  publishActivityEvent,
  publishActivityFailureEvent,
  resolveActivityBusRegion,
  resolveActorClass,
  resetRememberedActors,
} from "@app/lib/activityAlert.js";
import { context } from "@app/lib/logger.js";
import { extractUserFromAuthorizerContext } from "@app/lib/httpResponseHelper.js";
import { decodeJwtToken } from "@app/lib/jwtHelper.js";
import { initializeSalt, hashSub } from "@app/services/subHasher.js";
import { _clearOperatorsCache, warmOperators } from "@app/lib/operators.js";

describe("lib/activityAlert", () => {
  describe("classifyActor", () => {
    describe("operators", () => {
      beforeEach(() => {
        _clearOperatorsCache();
        process.env.OPERATOR_EMAILS = "Boss@Example.com, second@example.com";
      });
      afterEach(() => {
        delete process.env.OPERATOR_EMAILS;
        _clearOperatorsCache();
      });

      test("returns 'operator' for a listed email once the operator list is loaded, case-insensitively", async () => {
        await warmOperators();
        expect(classifyActor("boss@example.com")).toBe("operator");
        expect(classifyActor("SECOND@example.com")).toBe("operator");
        expect(classifyActor("alice@example.com")).toBe("customer");
      });

      test("reads a listed email as a customer while the operator list is not loaded", () => {
        expect(classifyActor("boss@example.com")).toBe("customer");
      });

      test("test-user and probe patterns take priority over the operator list", async () => {
        process.env.OPERATOR_EMAILS = "probe-boss@example.com,boss@test.diyaccounting.co.uk";
        await warmOperators();
        expect(classifyActor("probe-boss@example.com")).toBe("probe");
        expect(classifyActor("boss@test.diyaccounting.co.uk")).toBe("test-user");
      });

      test("an operator's later event with no email keeps the operator class", async () => {
        resetRememberedActors();
        await warmOperators();
        await context.run(new Map(), async () => {
          context.set("requestId", "abc-123");
          context.set("userEmail", "boss@example.com");
          expect(resolveActorClass(undefined, "hash-op")).toBe("operator");
        });
        await context.run(new Map(), async () => {
          context.set("requestId", "def-456");
          expect(resolveActorClass(undefined, "hash-op")).toBe("operator");
        });
      });

      test("publishActivityEvent loads the operator list only when the caller gives no actor", async () => {
        process.env.ACTIVITY_BUS_NAME = "bus";
        await publishActivityEvent({ event: "waf-scan", summary: "s", actor: "system" });
        expect(classifyActor("boss@example.com")).toBe("customer");
        await publishActivityEvent({ event: "vat-return-submitted", summary: "s" });
        expect(classifyActor("boss@example.com")).toBe("operator");
        delete process.env.ACTIVITY_BUS_NAME;
      });

      test("publishActivityEvent carries the operator class on the event", async () => {
        process.env.ACTIVITY_BUS_NAME = "bus";
        mockSend.mockClear();
        await context.run(new Map(), async () => {
          context.set("userEmail", "boss@example.com");
          await publishActivityEvent({ event: "vat-return-submitted", summary: "s" });
        });
        delete process.env.ACTIVITY_BUS_NAME;
        const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
        expect(detail.actor).toBe("operator");
      });
    });

    describe("a handler that decodes the bearer token itself", () => {
      const bearer = (claims) => ({ Authorization: `Bearer h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s` });

      test("a test lane's token resolves to test-user on the event", async () => {
        resetRememberedActors();
        await context.run(new Map(), async () => {
          decodeJwtToken(bearer({ sub: "s1", email: "synthetic-local@test.diyaccounting.co.uk" }));
          expect(resolveActorClass(undefined, "hash-s1")).toBe("test-user");
        });
      });

      test("a native-pool access token with the email as username resolves to test-user", async () => {
        resetRememberedActors();
        await context.run(new Map(), async () => {
          decodeJwtToken(bearer({ sub: "s2", username: "synthetic-ci@test.diyaccounting.co.uk" }));
          expect(resolveActorClass(undefined, "hash-s2")).toBe("test-user");
        });
      });

      test("a real customer's token still resolves to customer", async () => {
        resetRememberedActors();
        await context.run(new Map(), async () => {
          decodeJwtToken(bearer({ sub: "s3", email: "someone@example.com" }));
          expect(resolveActorClass(undefined, "hash-s3")).toBe("customer");
        });
      });
    });

    test("returns 'customer' for normal email addresses", () => {
      expect(classifyActor("user@example.com")).toBe("customer");
      expect(classifyActor("alice@gmail.com")).toBe("customer");
    });

    test("returns 'test-user' for @test.diyaccounting.co.uk emails", () => {
      expect(classifyActor("test-123@test.diyaccounting.co.uk")).toBe("test-user");
    });

    test("returns 'probe' for probe email patterns", () => {
      expect(classifyActor("probe-abc@example.com")).toBe("probe");
      expect(classifyActor("user+probe@example.com")).toBe("probe");
    });

    test("returns 'system' when email is not provided", () => {
      expect(classifyActor(null)).toBe("system");
      expect(classifyActor(undefined)).toBe("system");
      expect(classifyActor("")).toBe("system");
    });

    test("test-user domain takes priority over probe prefix", () => {
      expect(classifyActor("probe-abc@test.diyaccounting.co.uk")).toBe("test-user");
    });
  });

  describe("classifyFlow", () => {
    test("returns 'user-journey' by default", () => {
      expect(classifyFlow()).toBe("user-journey");
      expect(classifyFlow(null)).toBe("user-journey");
      expect(classifyFlow("browser")).toBe("user-journey");
    });

    test("returns 'ci-pipeline' for CI-related sources", () => {
      expect(classifyFlow("ci-test")).toBe("ci-pipeline");
      expect(classifyFlow("github-actions")).toBe("ci-pipeline");
      expect(classifyFlow("pipeline-deploy")).toBe("ci-pipeline");
    });

    test("returns 'infrastructure' for infrastructure sources", () => {
      expect(classifyFlow("cloudformation-event")).toBe("infrastructure");
      expect(classifyFlow("deploy-hook")).toBe("infrastructure");
    });

    test("returns 'operational' for operational sources", () => {
      expect(classifyFlow("schedule-rule")).toBe("operational");
      expect(classifyFlow("cron-job")).toBe("operational");
      expect(classifyFlow("reconcile-task")).toBe("operational");
    });
  });

  describe("maskEmail", () => {
    test("masks email correctly", () => {
      expect(maskEmail("user@example.com")).toBe("u***@example.com");
      expect(maskEmail("alice@gmail.com")).toBe("a***@gmail.com");
    });

    test("handles edge cases", () => {
      expect(maskEmail(null)).toBe("***");
      expect(maskEmail(undefined)).toBe("***");
      expect(maskEmail("")).toBe("***");
      expect(maskEmail("nodomain")).toBe("***");
      expect(maskEmail("@domain.com")).toBe("***");
    });
  });

  describe("maskVrn", () => {
    test("masks VRN correctly", () => {
      expect(maskVrn("123456789")).toBe("***6789");
      expect(maskVrn("GB123456789")).toBe("***6789");
    });

    test("handles short VRNs", () => {
      expect(maskVrn("1234")).toBe("***1234");
      expect(maskVrn("12")).toBe("***12");
    });

    test("handles edge cases", () => {
      expect(maskVrn(null)).toBe("***");
      expect(maskVrn(undefined)).toBe("***");
      expect(maskVrn("")).toBe("***");
    });
  });

  describe("publishActivityEvent", () => {
    const originalEnv = process.env.ACTIVITY_BUS_NAME;

    beforeEach(() => {
      mockSend.mockClear();
    });

    afterEach(() => {
      if (originalEnv === undefined) {
        delete process.env.ACTIVITY_BUS_NAME;
      } else {
        process.env.ACTIVITY_BUS_NAME = originalEnv;
      }
    });

    test("is a no-op when ACTIVITY_BUS_NAME is not set, and reports unpublished", async () => {
      delete process.env.ACTIVITY_BUS_NAME;
      // Should not throw
      const result = await publishActivityEvent({ event: "test-event", summary: "Test" });
      expect(result.published).toBe(false);
      expect(result.error).toBe("ACTIVITY_BUS_NAME not set");
    });

    test("does not throw on EventBridge failure, and reports unpublished with the error", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      mockSend.mockRejectedValueOnce(new Error("AWS error"));
      const result = await publishActivityEvent({ event: "test-event", summary: "Test" });
      expect(result.published).toBe(false);
      expect(result.error).toBe("AWS error");
    });

    test("reports published on success", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      const result = await publishActivityEvent({ event: "test-event", summary: "Test" });
      expect(result).toEqual({ published: true });
    });

    test("includes requestId from context in event detail", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await context.run(new Map(), async () => {
        context.set("requestId", "req-abc-123");
        await publishActivityEvent({ event: "login", summary: "Login" });
      });

      expect(mockSend).toHaveBeenCalledTimes(1);
      const cmd = mockSend.mock.calls[0][0];
      const detail = JSON.parse(cmd.input.Entries[0].Detail);
      expect(detail.requestId).toBe("req-abc-123");
    });

    test("defaults actor to test-user when requestId has test_ prefix and no explicit actor", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await context.run(new Map(), async () => {
        context.set("requestId", "test_abc-123");
        await publishActivityEvent({ event: "checkout", summary: "Checkout" });
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.actor).toBe("test-user");
      expect(detail.requestId).toBe("test_abc-123");
    });

    test("does not override explicit actor even with test_ requestId prefix", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await context.run(new Map(), async () => {
        context.set("requestId", "test_abc-123");
        await publishActivityEvent({ event: "checkout", summary: "Checkout", actor: "customer" });
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.actor).toBe("customer");
    });

    test("defaults actor to customer when no requestId prefix and no explicit actor (fail-safe → LIVE)", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await context.run(new Map(), async () => {
        context.set("requestId", "normal-request-id");
        await publishActivityEvent({ event: "login", summary: "Login" });
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.actor).toBe("customer");
    });

    test("defaults flow to user-journey when userSub is in context", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await context.run(new Map(), async () => {
        context.set("requestId", "normal-request-id");
        context.set("userSub", "b6b252d4-9001-708e-7778-1264e34ac341");
        await publishActivityEvent({ event: "vat-return-submitted", summary: "VAT return submitted" });
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.actor).toBe("customer");
      expect(detail.flow).toBe("user-journey");
    });

    test("defaults flow to unknown when no userSub in context", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await context.run(new Map(), async () => {
        context.set("requestId", "normal-request-id");
        await publishActivityEvent({ event: "login", summary: "Login" });
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.flow).toBe("unknown");
    });

    test("omits requestId from detail when not in context (still defaults to customer)", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await publishActivityEvent({ event: "login", summary: "Login" });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.requestId).toBeUndefined();
      expect(detail.actor).toBe("customer");
    });

    test("carries the hashed sub from an explicit userSub, and never the raw sub", async () => {
      process.env.USER_SUB_HASH_SALT = '{"current":"v1","versions":{"v1":"test-salt-for-unit-tests"}}';
      await initializeSalt();
      process.env.ACTIVITY_BUS_NAME = "test-bus";

      await publishActivityEvent({ event: "vat-return-submitted", summary: "VAT return submitted", userSub: "explicit-sub-123" });

      const rawDetail = mockSend.mock.calls[0][0].input.Entries[0].Detail;
      expect(rawDetail).not.toContain("explicit-sub-123");
      expect(JSON.parse(rawDetail).hashedSub).toBe(hashSub("explicit-sub-123"));
    });

    test("a publisher's detail cannot replace the event, the actor, the site or the hashed sub", async () => {
      process.env.USER_SUB_HASH_SALT = '{"current":"v1","versions":{"v1":"test-salt-for-unit-tests"}}';
      await initializeSalt();
      process.env.ACTIVITY_BUS_NAME = "test-bus";

      await publishActivityEvent({
        event: "book-saved",
        summary: "Book saved",
        actor: "customer",
        userSub: "owner-sub",
        detail: { event: "login", actor: "operator", site: "elsewhere", hashedSub: "someone-else", product: "ltd" },
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.event).toBe("book-saved");
      expect(detail.actor).toBe("customer");
      expect(detail.site).toBe("submit");
      expect(detail.hashedSub).toBe(hashSub("owner-sub"));
      expect(detail.product).toBe("ltd");
    });

    test("a detail's hashed sub stands when the publisher knows no user sub", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await publishActivityEvent({ event: "dispute-created", summary: "Dispute", actor: "customer", detail: { hashedSub: "payer-hash" } });
      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.hashedSub).toBe("payer-hash");
    });

    test("falls back to the userSub in context when no explicit userSub is passed", async () => {
      process.env.USER_SUB_HASH_SALT = '{"current":"v1","versions":{"v1":"test-salt-for-unit-tests"}}';
      await initializeSalt();
      process.env.ACTIVITY_BUS_NAME = "test-bus";

      await context.run(new Map(), async () => {
        context.set("userSub", "context-sub-456");
        await publishActivityEvent({ event: "vat-return-submitted", summary: "VAT return submitted" });
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.hashedSub).toBe(hashSub("context-sub-456"));
    });

    test("omits the hashed sub when no sub is available", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await publishActivityEvent({ event: "new-session", summary: "New session" });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.hashedSub).toBeUndefined();
    });

    test("carries the client id when the event was for a client-scoped submission", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await publishActivityEvent({ event: "vat-return-submitted", summary: "VAT return submitted", clientId: "client-1" });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.clientId).toBe("client-1");
    });

    test("omits the client id when the event was not for a client", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await publishActivityEvent({ event: "vat-return-submitted", summary: "VAT return submitted" });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.clientId).toBeUndefined();
    });

    test("carries the app client and session id when the event is a sign-in or refresh", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await publishActivityEvent({ event: "login", summary: "Login", appClient: "books", sessionId: "session-id-1" });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.appClient).toBe("books");
      expect(detail.sessionId).toBe("session-id-1");
    });

    test("omits the app client and session id when not given", async () => {
      process.env.ACTIVITY_BUS_NAME = "test-bus";
      await publishActivityEvent({ event: "vat-return-submitted", summary: "VAT return submitted" });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.appClient).toBeUndefined();
      expect(detail.sessionId).toBeUndefined();
    });
  });

  describe("resolveActivityBusRegion", () => {
    const originalActivityBusRegion = process.env.ACTIVITY_BUS_REGION;
    const originalAwsRegion = process.env.AWS_REGION;

    afterEach(() => {
      if (originalActivityBusRegion === undefined) {
        delete process.env.ACTIVITY_BUS_REGION;
      } else {
        process.env.ACTIVITY_BUS_REGION = originalActivityBusRegion;
      }
      if (originalAwsRegion === undefined) {
        delete process.env.AWS_REGION;
      } else {
        process.env.AWS_REGION = originalAwsRegion;
      }
    });

    test("comes from ACTIVITY_BUS_REGION when set", () => {
      process.env.ACTIVITY_BUS_REGION = "us-east-1";
      process.env.AWS_REGION = "eu-west-2";
      expect(resolveActivityBusRegion()).toBe("us-east-1");
    });

    test("falls back to AWS_REGION when ACTIVITY_BUS_REGION is not set", () => {
      delete process.env.ACTIVITY_BUS_REGION;
      process.env.AWS_REGION = "eu-west-2";
      expect(resolveActivityBusRegion()).toBe("eu-west-2");
    });

    test("falls back to eu-west-2 when neither is set", () => {
      delete process.env.ACTIVITY_BUS_REGION;
      delete process.env.AWS_REGION;
      expect(resolveActivityBusRegion()).toBe("eu-west-2");
    });
  });

  describe("resolveActorClass", () => {
    test("returns the explicit actor when one is supplied", async () => {
      await context.run(new Map(), async () => {
        context.set("requestId", "test_abc-123");
        expect(resolveActorClass("probe")).toBe("probe");
      });
    });

    test("classifies from an email the caller holds when the context has none", async () => {
      await context.run(new Map(), async () => {
        context.set("requestId", "abc-123");
        expect(resolveActorClass(undefined, null, "synthetic-local@test.diyaccounting.co.uk")).toBe("test-user");
        expect(resolveActorClass(undefined, null, "alice@example.com")).toBe("customer");
      });
    });

    test("classifies from the signed-in user's email over any requestId prefix", async () => {
      await context.run(new Map(), async () => {
        context.set("requestId", "abc-123");
        context.set("userEmail", "alice@example.com");
        expect(resolveActorClass()).toBe("customer");
      });
    });

    test("classifies a synthetic lane's email as test-user even with no requestId prefix", async () => {
      await context.run(new Map(), async () => {
        context.set("requestId", "abc-123");
        context.set("userEmail", "synthetic-local@test.diyaccounting.co.uk");
        expect(resolveActorClass()).toBe("test-user");
      });
    });

    describe("account memory", () => {
      beforeEach(() => resetRememberedActors());

      test("an event with no email keeps the test-user class an earlier event of the account showed", async () => {
        await context.run(new Map(), async () => {
          context.set("requestId", "abc-123");
          context.set("userEmail", "synthetic-local@test.diyaccounting.co.uk");
          expect(resolveActorClass(undefined, "hash-a")).toBe("test-user");
        });
        await context.run(new Map(), async () => {
          context.set("requestId", "def-456");
          expect(resolveActorClass(undefined, "hash-a")).toBe("test-user");
        });
      });

      test("an account never shown to be a test user stays a customer", async () => {
        await context.run(new Map(), async () => {
          context.set("requestId", "abc-123");
          context.set("userEmail", "synthetic-local@test.diyaccounting.co.uk");
          resolveActorClass(undefined, "hash-a");
        });
        await context.run(new Map(), async () => {
          context.set("requestId", "def-456");
          expect(resolveActorClass(undefined, "hash-b")).toBe("customer");
        });
      });
    });

    describe("through the authorizer claims", () => {
      const eventWithClaims = (claims) => ({ requestContext: { authorizer: { lambda: claims } } });

      test("classifies an access token whose username is a synthetic email as test-user", async () => {
        await context.run(new Map(), async () => {
          context.set("requestId", "abc-123");
          const user = extractUserFromAuthorizerContext(
            eventWithClaims({ sub: "s1", username: "synthetic-video@test.diyaccounting.co.uk", client_id: "c1" }),
          );
          expect(user.email).toBe("");
          expect(resolveActorClass()).toBe("test-user");
        });
      });

      test("classifies an access token whose username is an ordinary email as customer", async () => {
        await context.run(new Map(), async () => {
          context.set("requestId", "abc-123");
          extractUserFromAuthorizerContext(eventWithClaims({ sub: "s2", username: "alice@example.com" }));
          expect(resolveActorClass()).toBe("customer");
        });
      });

      test("leaves a federated username unclassified by email so the requestId prefix decides", async () => {
        await context.run(new Map(), async () => {
          context.set("requestId", "test_abc-123");
          extractUserFromAuthorizerContext(eventWithClaims({ sub: "s3", username: "Google_1234567890" }));
          expect(context.get("userEmail")).toBeUndefined();
          expect(resolveActorClass()).toBe("test-user");
        });
      });

      test("prefers the email claim of an ID token over the cognito username", async () => {
        await context.run(new Map(), async () => {
          context.set("requestId", "abc-123");
          const user = extractUserFromAuthorizerContext(
            eventWithClaims({ "sub": "s4", "cognito:username": "Google_99", "email": "bob@test.diyaccounting.co.uk" }),
          );
          expect(user.email).toBe("bob@test.diyaccounting.co.uk");
          expect(resolveActorClass()).toBe("test-user");
        });
      });
    });

    test("falls back to a test_ prefixed requestId when no user is signed in", async () => {
      await context.run(new Map(), async () => {
        context.set("requestId", "test_abc-123");
        expect(resolveActorClass()).toBe("test-user");
      });
    });

    test("returns customer for any other requestId when no user is signed in", async () => {
      await context.run(new Map(), async () => {
        context.set("requestId", "abc-123");
        expect(resolveActorClass()).toBe("customer");
      });
      expect(resolveActorClass()).toBe("customer");
    });
  });

  describe("publishActivityFailureEvent", () => {
    const originalEnv = process.env.ACTIVITY_BUS_NAME;

    beforeEach(() => {
      mockSend.mockClear();
      process.env.ACTIVITY_BUS_NAME = "test-bus";
    });

    afterEach(() => {
      if (originalEnv === undefined) {
        delete process.env.ACTIVITY_BUS_NAME;
      } else {
        process.env.ACTIVITY_BUS_NAME = originalEnv;
      }
    });

    test("marks the event as a failure and carries the failure category", async () => {
      await publishActivityFailureEvent({
        event: "vat-return-failed",
        summary: "VAT return rejected by HMRC",
        failure: "hmrc-rejected",
        detail: { hmrcStatus: 400 },
      });

      const entry = mockSend.mock.calls[0][0].input.Entries[0];
      expect(entry.DetailType).toBe("ActivityEvent");
      const detail = JSON.parse(entry.Detail);
      expect(detail.event).toBe("vat-return-failed");
      expect(detail.outcome).toBe("failure");
      expect(detail.failure).toBe("hmrc-rejected");
      expect(detail.hmrcStatus).toBe(400);
    });

    test("carries the hashed sub and never the raw sub", async () => {
      process.env.USER_SUB_HASH_SALT = '{"current":"v1","versions":{"v1":"test-salt-for-unit-tests"}}';
      await initializeSalt();

      await publishActivityFailureEvent({
        event: "vat-return-failed",
        summary: "VAT return failed unexpectedly",
        failure: "internal-error",
        userSub: "user-sub-abc",
      });

      const rawDetail = mockSend.mock.calls[0][0].input.Entries[0].Detail;
      expect(rawDetail).not.toContain("user-sub-abc");
      expect(JSON.parse(rawDetail).hashedSub).toBe(hashSub("user-sub-abc"));
    });

    test("falls back to the userSub in context when none is passed", async () => {
      process.env.USER_SUB_HASH_SALT = '{"current":"v1","versions":{"v1":"test-salt-for-unit-tests"}}';
      await initializeSalt();

      await context.run(new Map(), async () => {
        context.set("userSub", "context-sub");
        await publishActivityFailureEvent({
          event: "vat-return-failed",
          summary: "VAT return failed unexpectedly",
          failure: "internal-error",
        });
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.hashedSub).toBe(hashSub("context-sub"));
    });

    test("omits the hashed sub when no sub is available", async () => {
      await publishActivityFailureEvent({
        event: "vat-return-failed",
        summary: "VAT return blocked: no entitlement",
        failure: "access-denied",
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.hashedSub).toBeUndefined();
    });

    test("routes to test-user when the requestId marks a test run", async () => {
      await context.run(new Map(), async () => {
        context.set("requestId", "test_run-1");
        await publishActivityFailureEvent({
          event: "vat-return-failed",
          summary: "VAT return rejected by HMRC",
          failure: "hmrc-rejected",
        });
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.actor).toBe("test-user");
    });

    test("carries the client id when the failure was for a client-scoped submission", async () => {
      await publishActivityFailureEvent({
        event: "vat-return-failed",
        summary: "VAT return blocked: client not authorised for MTD-VAT",
        failure: "client-not-authorised",
        clientId: "client-1",
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.clientId).toBe("client-1");
    });

    test("omits the client id when the failure was not for a client", async () => {
      await publishActivityFailureEvent({
        event: "vat-return-failed",
        summary: "VAT return blocked: no entitlement",
        failure: "access-denied",
      });

      const detail = JSON.parse(mockSend.mock.calls[0][0].input.Entries[0].Detail);
      expect(detail.clientId).toBeUndefined();
    });
  });
});
