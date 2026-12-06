// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildEventWithToken, makeIdToken } from "@app/test-helpers/eventBuilders.js";

// Mock Stripe SDK
const mockCheckoutSessionsCreate = vi.fn();
const mockCustomersCreate = vi.fn();
vi.mock("stripe", () => {
  return {
    default: class Stripe {
      constructor() {
        this.customers = { create: mockCustomersCreate };
        this.checkout = {
          sessions: {
            create: mockCheckoutSessionsCreate,
          },
        };
      }
    },
  };
});

// Mock Secrets Manager (stripeClient.js uses it)
vi.mock("@aws-sdk/client-secrets-manager", () => ({
  SecretsManagerClient: class {
    send() {
      return { SecretString: "sk_test_mock" };
    }
  },
  GetSecretValueCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

// Mock DynamoDB bundle repository (getUserBundles for synthetic auto-detection)
const mockGetUserBundles = vi.fn();
vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  getUserBundles: (...args) => mockGetUserBundles(...args),
}));

// Mock EventBridge (activityAlert.js uses it), capturing sends so activity-event
// tests can inspect the Detail JSON directly.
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

import { ingestHandler } from "@app/functions/billing/billingCheckoutPost.js";
import { hashSub } from "@app/services/subHasher.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

describe("billingCheckoutPost", () => {
  const validToken = makeIdToken("test-user-sub", { email: "user@example.com" });
  const syntheticEmailToken = () => makeIdToken("synthetic-sub", { email: "synthetic-local@test.diyaccounting.co.uk" });

  beforeEach(() => {
    mockGetUserBundles.mockReset();
    mockGetUserBundles.mockResolvedValue([]); // No bundles by default
    mockCustomersCreate.mockReset();
    mockCustomersCreate.mockResolvedValue({ id: "cus_clock_1" });
    mockCheckoutSessionsCreate.mockReset();
    mockCheckoutSessionsCreate.mockResolvedValue({
      id: "cs_test_123",
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
    });
    process.env.ENVIRONMENT_NAME = "test";
    process.env.STRIPE_SECRET_KEY = "sk_test_mock";
    process.env.STRIPE_PRICE_ID_RESIDENT_PRO_YEAR = "price_test_123";
    process.env.STRIPE_TEST_PRICE_ID_RESIDENT_PRO_YEAR = "price_test_synthetic_456";
    process.env.DIY_SUBMIT_BASE_URL = "https://test-submit.diyaccounting.co.uk/";
    process.env.USER_SUB_HASH_SALT = '{"current":"v1","versions":{"v1":"test-salt-for-unit-tests"}}';
    process.env.BILLING_RETURN_URL_ORIGINS = "https://ci.diya-gl.co.uk,http://localhost:3001";
    mockEventBridgeSend.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("returns 200 with checkout URL on success", async () => {
    const event = buildEventWithToken(validToken);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    expect(body.checkoutUrl).toBe("https://checkout.stripe.com/c/pay/cs_test_123");
  });

  test("asks Stripe with an idempotency key of the session's parameters and the minute, so a second press within it makes no second session", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:15:05.000Z"));
    try {
      await ingestHandler(buildEventWithToken(validToken));
      vi.setSystemTime(new Date("2026-12-06T10:15:55.000Z"));
      await ingestHandler(buildEventWithToken(validToken));
    } finally {
      vi.useRealTimers();
    }

    const [first, second] = mockCheckoutSessionsCreate.mock.calls;
    expect(first[1].idempotencyKey).toMatch(/^checkout:[0-9a-f]{40}:2026-12-06T10:15$/);
    expect(second[1].idempotencyKey).toBe(first[1].idempotencyKey);
  });

  test("gives a checkout from another language its own idempotency key within the same minute", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:15:05.000Z"));
    try {
      await ingestHandler(buildEventWithToken(validToken));
      const welsh = buildEventWithToken(validToken);
      welsh.headers = { ...welsh.headers, "X-Site-Language": "cy" };
      await ingestHandler(welsh);
    } finally {
      vi.useRealTimers();
    }

    const [english, cymraeg] = mockCheckoutSessionsCreate.mock.calls;
    expect(cymraeg[0].metadata.language).toBe("cy");
    expect(cymraeg[1].idempotencyKey).not.toBe(english[1].idempotencyKey);
  });

  test("creates checkout session with correct parameters", async () => {
    const event = buildEventWithToken(validToken);
    await ingestHandler(event);

    expect(mockCheckoutSessionsCreate).toHaveBeenCalledTimes(1);
    const params = mockCheckoutSessionsCreate.mock.calls[0][0];

    expect(params.mode).toBe("subscription");
    expect(params.customer_email).toBe("user@example.com");
    expect(params.metadata.bundleId).toBe("resident-pro");
    expect(params.metadata.hashedSub).toBeDefined();
    expect(params.metadata.hashedSub.length).toBe(64); // SHA-256 hex
    expect(params.subscription_data.metadata.hashedSub).toBe(params.metadata.hashedSub);
    expect(params.subscription_data.metadata.bundleId).toBe("resident-pro");
    expect(params.subscription_data.metadata.actor).toBe("customer");
    expect(params.line_items).toEqual([{ price: "price_test_123", quantity: 1 }]);
    expect(params.success_url).toBe(
      "https://test-submit.diyaccounting.co.uk/bundles.html?checkout=success&session_id={CHECKOUT_SESSION_ID}",
    );
    expect(params.cancel_url).toBe("https://test-submit.diyaccounting.co.uk/bundles.html?checkout=canceled");
  });

  describe("testClockId", () => {
    test("a synthetic caller gets a customer on the clock and the session takes that customer", async () => {
      const result = await ingestHandler(
        buildEventWithToken(syntheticEmailToken(), { bundleId: "resident-pro", testClockId: "clock_1AbC" }),
      );

      expect(result.statusCode).toBe(200);
      expect(mockCustomersCreate).toHaveBeenCalledTimes(1);
      const customerParams = mockCustomersCreate.mock.calls[0][0];
      expect(customerParams.email).toBe("synthetic-local@test.diyaccounting.co.uk");
      expect(customerParams.test_clock).toBe("clock_1AbC");
      expect(customerParams.metadata.hashedSub).toHaveLength(64);
      const params = mockCheckoutSessionsCreate.mock.calls[0][0];
      expect(params.customer).toBe("cus_clock_1");
      expect(params.customer_email).toBeUndefined();
      expect(params.client_reference_id).toBe(customerParams.metadata.hashedSub);
    });

    test("a caller that is not synthetic gets 400 and nothing reaches Stripe", async () => {
      const result = await ingestHandler(buildEventWithToken(validToken, { bundleId: "resident-pro", testClockId: "clock_1AbC" }));

      expect(result.statusCode).toBe(400);
      expect(JSON.parse(result.body).message).toBe("test-clock-not-allowed");
      expect(mockCustomersCreate).not.toHaveBeenCalled();
      expect(mockCheckoutSessionsCreate).not.toHaveBeenCalled();
    });

    test("a synthetic caller with an id that is not a clock id gets 400", async () => {
      const result = await ingestHandler(buildEventWithToken(syntheticEmailToken(), { bundleId: "resident-pro", testClockId: "cus_123" }));

      expect(result.statusCode).toBe(400);
      expect(mockCustomersCreate).not.toHaveBeenCalled();
    });

    test("without testClockId no customer is created and the session keeps customer_email", async () => {
      await ingestHandler(buildEventWithToken(syntheticEmailToken(), { bundleId: "resident-pro" }));

      expect(mockCustomersCreate).not.toHaveBeenCalled();
      expect(mockCheckoutSessionsCreate.mock.calls[0][0].customer_email).toBe("synthetic-local@test.diyaccounting.co.uk");
    });
  });

  test("puts the whitelisted acquisition fields into the session metadata, trimmed and capped", async () => {
    const acquisition = {
      gclid: "  abc123  ",
      msclkid: "  bing456  ",
      utmSource: "google",
      utmMedium: "cpc",
      utmCampaign: "c".repeat(500),
      ref: "partner",
      landedAt: "2026-01-01T00:00:00.000Z",
      hashedSub: "attacker-value",
      extra: "ignored",
      utmTerm: 42,
    };
    await ingestHandler(buildEventWithToken(validToken, { bundleId: "resident-pro", acquisition }));

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.metadata).toEqual({
      hashedSub: params.metadata.hashedSub,
      bundleId: "resident-pro",
      language: "en",
      acq_gclid: "abc123",
      acq_msclkid: "bing456",
      acq_utmSource: "google",
      acq_utmMedium: "cpc",
      acq_utmCampaign: "c".repeat(200),
      acq_ref: "partner",
      acq_landedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(params.metadata.hashedSub).toHaveLength(64);
  });

  test("adds no acquisition metadata when the request carries none", async () => {
    await ingestHandler(buildEventWithToken(validToken, { bundleId: "resident-pro" }));

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(Object.keys(params.metadata).sort()).toEqual(["bundleId", "hashedSub", "language"]);
  });

  test("names the reader's language in the session metadata: cy from the Welsh site, en otherwise", async () => {
    const welsh = buildEventWithToken(validToken, { bundleId: "resident-pro" });
    welsh.headers["X-Site-Language"] = "cy";
    await ingestHandler(welsh);
    await ingestHandler(buildEventWithToken(validToken, { bundleId: "resident-pro" }));

    const [welshParams, englishParams] = mockCheckoutSessionsCreate.mock.calls.map(([params]) => params);
    expect(welshParams.metadata.language).toBe("cy");
    expect(englishParams.metadata.language).toBe("en");
    expect(welshParams.subscription_data.metadata).not.toHaveProperty("language");
  });

  test("publishes the checkout-session-created event with the hashed sub, never the raw sub", async () => {
    const event = buildEventWithToken(validToken);
    await ingestHandler(event);

    expect(mockEventBridgeSend).toHaveBeenCalledTimes(1);
    const rawDetail = mockEventBridgeSend.mock.calls[0][0].input.Entries[0].Detail;
    expect(rawDetail).not.toContain('"test-user-sub"');
    const detail = JSON.parse(rawDetail);
    expect(detail.event).toBe("checkout-session-created");
    expect(detail.hashedSub).toBe(hashSub("test-user-sub"));
  });

  test("classifies a real customer's checkout as customer even though every Cognito user carries a cognito:username claim", async () => {
    const realCustomerToken = makeIdToken("real-customer-sub", {
      "email": "real.customer@example.com",
      "cognito:username": "real-customer-sub",
    });
    const event = buildEventWithToken(realCustomerToken);
    await ingestHandler(event);

    const detail = JSON.parse(mockEventBridgeSend.mock.calls[0][0].input.Entries[0].Detail);
    expect(detail.actor).toBe("customer");
  });

  test("classifies a synthetic lane's checkout as test-user from its email", async () => {
    const syntheticToken = makeIdToken("synthetic-sub", {
      "email": "synthetic-local@test.diyaccounting.co.uk",
      "cognito:username": "synthetic-sub",
    });
    const event = buildEventWithToken(syntheticToken);
    await ingestHandler(event);

    const detail = JSON.parse(mockEventBridgeSend.mock.calls[0][0].input.Entries[0].Detail);
    expect(detail.actor).toBe("test-user");
  });

  test("returns 401 when no authorization header", async () => {
    const event = buildEventWithToken(null);
    const result = await ingestHandler(event);
    expect(result.statusCode).toBe(401);
  });

  test("returns 401 for invalid token", async () => {
    const event = buildEventWithToken("not-a-jwt");
    const result = await ingestHandler(event);
    expect(result.statusCode).toBe(401);
  });

  test("returns 500 when no price ID configured", async () => {
    delete process.env.STRIPE_PRICE_ID_RESIDENT_PRO_YEAR;
    const event = buildEventWithToken(validToken);
    const result = await ingestHandler(event);
    expect(result.statusCode).toBe(500);
    const body = JSON.parse(result.body);
    expect(body.message).toContain("configuration");
  });

  test("returns 500 when Stripe API fails", async () => {
    mockCheckoutSessionsCreate.mockRejectedValue(new Error("Stripe API error"));
    const event = buildEventWithToken(validToken);
    const result = await ingestHandler(event);
    expect(result.statusCode).toBe(500);
  });

  test("uses STRIPE_TEST_PRICE_ID_RESIDENT_PRO_YEAR for a synthetic test user's verified email", async () => {
    const event = buildEventWithToken(syntheticEmailToken(), {});
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).toBe("price_test_synthetic_456");
  });

  test("keeps the live price when the request body or hmrcaccount header asks for test mode", async () => {
    const event = buildEventWithToken(validToken, { bundleId: "resident-pro", synthetic: true }, { headers: { hmrcaccount: "synthetic" } });
    event.headers.Authorization = `Bearer ${validToken}`;
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).not.toBe("price_test_synthetic_456");
  });

  test("keeps the live price for an email that only resembles a synthetic test user", async () => {
    const lookalike = makeIdToken("lookalike-sub", { email: "synthetic-local@test.diyaccounting.co.uk.example.com" });
    await ingestHandler(buildEventWithToken(lookalike, { bundleId: "resident-pro" }));

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).not.toBe("price_test_synthetic_456");
  });

  test("uses STRIPE_PRICE_ID_RESIDENT_PRO_YEAR by default (annual) when no synthetic flag", async () => {
    const event = buildEventWithToken(validToken, { bundleId: "resident-pro" });
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).toBe("price_test_123");
  });

  test("uses STRIPE_PRICE_ID_RESIDENT_PRO_MONTH when the interval is monthly", async () => {
    process.env.STRIPE_PRICE_ID_RESIDENT_PRO_MONTH = "price_pro_monthly_789";
    const event = buildEventWithToken(validToken, { bundleId: "resident-pro", interval: "monthly" });
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).toBe("price_pro_monthly_789");
  });

  test("uses STRIPE_TEST_PRICE_ID_RESIDENT_PRO_YEAR when user has synthetic bundle qualifier (no explicit flag needed)", async () => {
    mockGetUserBundles.mockResolvedValue([{ bundleId: "resident-pro", qualifiers: { synthetic: true } }]);
    const event = buildEventWithToken(validToken, { bundleId: "resident-pro" });
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).toBe("price_test_synthetic_456");
  });

  test("qualifiers.stripeTestMode on an existing bundle does not affect checkout mode", async () => {
    mockGetUserBundles.mockResolvedValue([{ bundleId: "resident-pro", qualifiers: { synthetic: false, stripeTestMode: true } }]);
    const event = buildEventWithToken(validToken, { bundleId: "resident-pro" });
    await ingestHandler(event);

    // Checkout reads qualifiers.synthetic only — a user in live HMRC mode must never be
    // charged for real just because a past subscription happened to be bought in Stripe test mode.
    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).toBe("price_test_123");
  });

  test("uses STRIPE_PRICE_ID_RESIDENT_VAT_YEAR by default (annual) for resident-vat checkout", async () => {
    process.env.STRIPE_PRICE_ID_RESIDENT_VAT_YEAR = "price_vat_year_789";
    const event = buildEventWithToken(validToken, { bundleId: "resident-vat" });
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).toBe("price_vat_year_789");
    expect(params.metadata.bundleId).toBe("resident-vat");
  });

  test("uses STRIPE_PRICE_ID_RESIDENT_VAT_MONTH when the resident-vat interval is monthly", async () => {
    process.env.STRIPE_PRICE_ID_RESIDENT_VAT_MONTH = "price_vat_month_789";
    const event = buildEventWithToken(validToken, { bundleId: "resident-vat", interval: "monthly" });
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).toBe("price_vat_month_789");
  });

  test("uses STRIPE_TEST_PRICE_ID_RESIDENT_VAT_YEAR for resident-vat synthetic checkout", async () => {
    process.env.STRIPE_TEST_PRICE_ID_RESIDENT_VAT_YEAR = "price_vat_test_789";
    const event = buildEventWithToken(syntheticEmailToken(), { bundleId: "resident-vat" });
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).toBe("price_vat_test_789");
    expect(params.metadata.bundleId).toBe("resident-vat");
  });

  test("returns 500 when resident-vat price ID is not configured", async () => {
    delete process.env.STRIPE_PRICE_ID_RESIDENT_VAT_YEAR;
    delete process.env.STRIPE_TEST_PRICE_ID_RESIDENT_VAT_YEAR;
    const event = buildEventWithToken(validToken, { bundleId: "resident-vat" });
    const result = await ingestHandler(event);
    expect(result.statusCode).toBe(500);
  });

  test("returns bundle-not-listed for a retired bundle id", async () => {
    const event = buildEventWithToken(validToken, { bundleId: "resident-itsa" });
    const result = await ingestHandler(event);
    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body).code).toBe("bundle-not-listed");
  });

  test("returns bundle-not-listed for the folded resident bundle id", async () => {
    const event = buildEventWithToken(validToken, { bundleId: "resident" });
    const result = await ingestHandler(event);
    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body).code).toBe("bundle-not-listed");
  });

  test("uses STRIPE_PRICE_ID_RESIDENT_LTD_YEAR by default (annual) for resident-ltd checkout", async () => {
    process.env.STRIPE_PRICE_ID_RESIDENT_LTD_YEAR = "price_ltd_annual_789";
    const event = buildEventWithToken(validToken, { bundleId: "resident-ltd" });
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).toBe("price_ltd_annual_789");
    expect(params.metadata.bundleId).toBe("resident-ltd");
  });

  test("uses STRIPE_PRICE_ID_RESIDENT_LTD_MONTH when the interval is monthly", async () => {
    process.env.STRIPE_PRICE_ID_RESIDENT_LTD_MONTH = "price_ltd_monthly_789";
    const event = buildEventWithToken(validToken, { bundleId: "resident-ltd", interval: "monthly" });
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).toBe("price_ltd_monthly_789");
  });

  test("uses STRIPE_TEST_PRICE_ID_RESIDENT_LTD_MONTH for a synthetic resident-ltd monthly checkout", async () => {
    process.env.STRIPE_TEST_PRICE_ID_RESIDENT_LTD_MONTH = "price_ltd_monthly_test_789";
    const event = buildEventWithToken(syntheticEmailToken(), { bundleId: "resident-ltd", interval: "monthly" });
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.line_items[0].price).toBe("price_ltd_monthly_test_789");
  });

  test("returns 500 when resident-ltd's annual price is not configured", async () => {
    delete process.env.STRIPE_PRICE_ID_RESIDENT_LTD_YEAR;
    delete process.env.STRIPE_TEST_PRICE_ID_RESIDENT_LTD_YEAR;
    const event = buildEventWithToken(validToken, { bundleId: "resident-ltd" });
    const result = await ingestHandler(event);
    expect(result.statusCode).toBe(500);
  });

  test("returns 400 for an unrecognised checkout interval", async () => {
    const event = buildEventWithToken(validToken, { bundleId: "resident-ltd", interval: "weekly" });
    const result = await ingestHandler(event);
    expect(result.statusCode).toBe(400);
    const body = JSON.parse(result.body);
    expect(body.code).toBe("invalid-interval");
    expect(mockCheckoutSessionsCreate).not.toHaveBeenCalled();
  });

  test("uses an allowed returnTo for the checkout success and cancel URLs", async () => {
    const event = buildEventWithToken(validToken, {
      bundleId: "resident-pro",
      returnTo: "https://ci.diya-gl.co.uk/ltd.html",
    });
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.success_url).toBe("https://ci.diya-gl.co.uk/ltd.html?checkout=success&session_id={CHECKOUT_SESSION_ID}");
    expect(params.cancel_url).toBe("https://ci.diya-gl.co.uk/ltd.html?checkout=canceled");
  });

  test("falls back to bundles.html URLs when returnTo's origin is not allowed", async () => {
    const event = buildEventWithToken(validToken, { bundleId: "resident-pro", returnTo: "https://evil.example/steal" });
    await ingestHandler(event);

    const params = mockCheckoutSessionsCreate.mock.calls[0][0];
    expect(params.success_url).toBe(
      "https://test-submit.diyaccounting.co.uk/bundles.html?checkout=success&session_id={CHECKOUT_SESSION_ID}",
    );
    expect(params.cancel_url).toBe("https://test-submit.diyaccounting.co.uk/bundles.html?checkout=canceled");
  });

  test("refuses a bundle not listed for the current environment before calling Stripe", async () => {
    process.env.ENVIRONMENT_NAME = "prod";
    const event = buildEventWithToken(validToken, { bundleId: "resident-tax-agent" });
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(400);
    const body = JSON.parse(result.body);
    expect(body.code).toBe("bundle-not-listed");
    expect(mockCheckoutSessionsCreate).not.toHaveBeenCalled();
  });

  test("proceeds when the bundle is listed for the current environment", async () => {
    process.env.ENVIRONMENT_NAME = "ci";
    process.env.STRIPE_PRICE_ID_RESIDENT_TAX_AGENT_YEAR = "price_tax_agent_annual_789";
    const event = buildEventWithToken(validToken, { bundleId: "resident-tax-agent" });
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockCheckoutSessionsCreate).toHaveBeenCalledTimes(1);
  });

  test("refuses an unknown bundle id before calling Stripe", async () => {
    const event = buildEventWithToken(validToken, { bundleId: "not-a-real-bundle" });
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(400);
    const body = JSON.parse(result.body);
    expect(body.code).toBe("bundle-not-listed");
    expect(mockCheckoutSessionsCreate).not.toHaveBeenCalled();
  });
});
