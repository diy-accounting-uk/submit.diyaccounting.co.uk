// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildEventWithToken, makeIdToken } from "@app/test-helpers/eventBuilders.js";

// Mock the Stripe client factory directly, so the test can assert which mode
// (test vs. live) billingPortalGet.js asked for without fighting stripeClient.js's
// own client-caching-by-secret-key.
const mockBillingPortalSessionsCreate = vi.fn();
const mockGetStripeClient = vi.fn();
vi.mock("@app/lib/stripeClient.js", () => ({
  getStripeClient: (...args) => mockGetStripeClient(...args),
}));

// Mock EventBridge (activityAlert.js uses it)
vi.mock("@aws-sdk/client-eventbridge", () => ({
  EventBridgeClient: class {
    send() {
      return {};
    }
  },
  PutEventsCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

// Mock DynamoDB bundle repository
const mockGetUserBundles = vi.fn();
vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  getUserBundles: (...args) => mockGetUserBundles(...args),
}));

import { ingestHandler } from "@app/functions/billing/billingPortalGet.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

describe("billingPortalGet", () => {
  const validToken = makeIdToken("test-user-sub", { email: "user@example.com" });

  beforeEach(() => {
    mockBillingPortalSessionsCreate.mockReset();
    mockGetStripeClient.mockReset();
    mockGetUserBundles.mockReset();

    mockBillingPortalSessionsCreate.mockResolvedValue({
      url: "https://billing.stripe.com/p/session/test_portal_session",
    });
    mockGetStripeClient.mockResolvedValue({
      billingPortal: { sessions: { create: mockBillingPortalSessionsCreate } },
    });

    process.env.STRIPE_SECRET_KEY = "sk_test_mock";
    process.env.DIY_SUBMIT_BASE_URL = "https://test-submit.diyaccounting.co.uk/";
    process.env.USER_SUB_HASH_SALT = '{"current":"v1","versions":{"v1":"test-salt-for-unit-tests"}}';
    process.env.BILLING_RETURN_URL_ORIGINS = "https://ci.diya-gl.co.uk,http://localhost:3001";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("returns 401 when no authorization header", async () => {
    const event = buildEventWithToken(null);
    const result = await ingestHandler(event);
    expect(result.statusCode).toBe(401);
  });

  test("returns 404 when user has no subscription bundles", async () => {
    mockGetUserBundles.mockResolvedValue([{ bundleId: "day-guest", allocated: true }]);

    const event = buildEventWithToken(validToken);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(404);
    const body = JSON.parse(result.body);
    expect(body.message).toContain("No active subscription");
  });

  test("returns 200 with portal URL when user has subscription", async () => {
    mockGetUserBundles.mockResolvedValue([
      { bundleId: "resident-pro", allocated: true, stripeCustomerId: "cus_test_123", stripeSubscriptionId: "sub_test_456" },
    ]);

    const event = buildEventWithToken(validToken);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    expect(body.portalUrl).toBe("https://billing.stripe.com/p/session/test_portal_session");
  });

  describe("a person with two subscriptions, each with its own Stripe customer", () => {
    const portalFor = (bundleId) =>
      ingestHandler(buildEventWithToken(validToken, {}, { queryStringParameters: bundleId ? { bundleId } : {} }));

    beforeEach(() => {
      mockGetUserBundles.mockResolvedValue([
        { bundleId: "resident-vat", stripeCustomerId: "cus_vat" },
        { bundleId: "resident-se", stripeCustomerId: "cus_se", qualifiers: { stripeTestMode: true } },
        { bundleId: "resident-ltd" },
      ]);
    });

    test("opens the page of the bundle that the call names, in that bundle's Stripe mode", async () => {
      expect((await portalFor("resident-se")).statusCode).toBe(200);
      expect(mockBillingPortalSessionsCreate.mock.calls[0][0].customer).toBe("cus_se");
      expect(mockGetStripeClient).toHaveBeenCalledWith({ test: true });
    });

    test.each(["resident-pro", "resident-ltd"])("answers 404 for %s, which the person does not pay for", async (bundleId) => {
      expect((await portalFor(bundleId)).statusCode).toBe(404);
      expect(mockBillingPortalSessionsCreate).not.toHaveBeenCalled();
    });

    test("refuses a call that names no bundle", async () => {
      const result = await portalFor(null);
      expect(result.statusCode).toBe(400);
      expect(JSON.parse(result.body).code).toBe("bundle-not-named");
      expect(mockBillingPortalSessionsCreate).not.toHaveBeenCalled();
    });
  });

  test("opens the page with no bundle named when two bundles share one customer", async () => {
    mockGetUserBundles.mockResolvedValue([
      { bundleId: "resident-vat", stripeCustomerId: "cus_one" },
      { bundleId: "resident-se", stripeCustomerId: "cus_one" },
    ]);
    expect((await ingestHandler(buildEventWithToken(validToken))).statusCode).toBe(200);
  });

  test("creates portal session with correct parameters", async () => {
    mockGetUserBundles.mockResolvedValue([{ bundleId: "resident-pro", stripeCustomerId: "cus_test_789" }]);

    const event = buildEventWithToken(validToken);
    await ingestHandler(event);

    expect(mockBillingPortalSessionsCreate).toHaveBeenCalledTimes(1);
    const params = mockBillingPortalSessionsCreate.mock.calls[0][0];
    expect(params.customer).toBe("cus_test_789");
    expect(params.return_url).toBe("https://test-submit.diyaccounting.co.uk/bundles.html");
  });

  test("picks the Stripe test client when the bundle's qualifiers.stripeTestMode is true", async () => {
    mockGetUserBundles.mockResolvedValue([
      { bundleId: "resident-pro", stripeCustomerId: "cus_test_123", qualifiers: { synthetic: false, stripeTestMode: true } },
    ]);

    const event = buildEventWithToken(validToken);
    await ingestHandler(event);

    expect(mockGetStripeClient).toHaveBeenCalledWith({ test: true });
  });

  test("picks the Stripe live client when qualifiers.stripeTestMode is absent, even if qualifiers.synthetic is true", async () => {
    mockGetUserBundles.mockResolvedValue([{ bundleId: "resident-pro", stripeCustomerId: "cus_test_123", qualifiers: { synthetic: true } }]);

    const event = buildEventWithToken(validToken);
    await ingestHandler(event);

    expect(mockGetStripeClient).toHaveBeenCalledWith({ test: false });
  });

  test("uses an allowed returnTo as the portal return_url", async () => {
    mockGetUserBundles.mockResolvedValue([{ bundleId: "resident-diya-gl", stripeCustomerId: "cus_test_789" }]);

    const event = buildEventWithToken(validToken, {}, { queryStringParameters: { returnTo: "https://ci.diya-gl.co.uk/ltd.html" } });
    await ingestHandler(event);

    const params = mockBillingPortalSessionsCreate.mock.calls[0][0];
    expect(params.return_url).toBe("https://ci.diya-gl.co.uk/ltd.html");
  });

  test("falls back to bundles.html when returnTo's origin is not allowed", async () => {
    mockGetUserBundles.mockResolvedValue([{ bundleId: "resident-pro", stripeCustomerId: "cus_test_789" }]);

    const event = buildEventWithToken(validToken, {}, { queryStringParameters: { returnTo: "https://evil.example/steal" } });
    await ingestHandler(event);

    const params = mockBillingPortalSessionsCreate.mock.calls[0][0];
    expect(params.return_url).toBe("https://test-submit.diyaccounting.co.uk/bundles.html");
  });

  test("returns 500 when Stripe API fails", async () => {
    mockGetUserBundles.mockResolvedValue([{ bundleId: "resident-pro", stripeCustomerId: "cus_test_123" }]);
    mockBillingPortalSessionsCreate.mockRejectedValue(new Error("Stripe API error"));

    const event = buildEventWithToken(validToken);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(500);
  });
});
