// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import Stripe from "stripe";
import { resetSecretCache } from "@app/lib/cachedSecret.js";

// Mock Stripe SDK
const mockSubscriptionsRetrieve = vi.fn();
const mockWebhooksConstructEvent = vi.fn();
const mockChargesRetrieve = vi.fn();
const mockPaymentIntentsRetrieve = vi.fn();
const mockInvoicesRetrieve = vi.fn();
const mockDisputesClose = vi.fn();
const mockDisputesUpdate = vi.fn();
const mockDisputesRetrieve = vi.fn();
const mockCheckoutSessionsList = vi.fn();
const mockInvoicePaymentsList = vi.fn();
const mockRefundsCreate = vi.fn();
vi.mock("stripe", () => {
  return {
    default: class Stripe {
      constructor() {
        this.subscriptions = {
          retrieve: mockSubscriptionsRetrieve,
        };
        this.webhooks = {
          constructEvent: mockWebhooksConstructEvent,
        };
        this.charges = {
          retrieve: mockChargesRetrieve,
        };
        this.paymentIntents = {
          retrieve: mockPaymentIntentsRetrieve,
        };
        this.invoices = {
          retrieve: mockInvoicesRetrieve,
        };
        this.disputes = {
          close: mockDisputesClose,
          update: mockDisputesUpdate,
          retrieve: mockDisputesRetrieve,
        };
        this.checkout = {
          sessions: { list: mockCheckoutSessionsList },
        };
        this.invoicePayments = {
          list: mockInvoicePaymentsList,
        };
        this.refunds = {
          create: mockRefundsCreate,
        };
      }
    },
  };
});

// Mock Secrets Manager (stripeClient.js uses it)
const mockSecretValue = vi.fn(() => "sk_test_mock");
vi.mock("@aws-sdk/client-secrets-manager", () => ({
  SecretsManagerClient: class {
    send(command) {
      return { SecretString: mockSecretValue(command.input.SecretId) };
    }
  },
  GetSecretValueCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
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

// Mock DynamoDB bundle repository
const mockPutBundleByHashedSub = vi.fn();
const mockUpdateBundleSubscriptionFields = vi.fn();
const mockResetTokensByHashedSub = vi.fn();
const mockGetBundlesByHashedSub = vi.fn();
vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  putBundleByHashedSub: (...args) => mockPutBundleByHashedSub(...args),
  getBundlesByHashedSub: (...args) => mockGetBundlesByHashedSub(...args),
  updateBundleSubscriptionFields: (...args) => mockUpdateBundleSubscriptionFields(...args),
  resetTokensByHashedSub: (...args) => mockResetTokensByHashedSub(...args),
  BUNDLE_MISSING: "bundle-missing",
}));

// Mock DynamoDB subscription repository
const mockPutSubscription = vi.fn();
const mockGetSubscription = vi.fn();
const mockUpdateSubscription = vi.fn();
vi.mock("@app/data/dynamoDbSubscriptionRepository.js", () => ({
  putSubscription: (...args) => mockPutSubscription(...args),
  getSubscription: (...args) => mockGetSubscription(...args),
  updateSubscription: (...args) => mockUpdateSubscription(...args),
}));

// Mock DynamoDB activity charge repository (activityCharges.js's data layer)
const mockPutActivityChargeIfAbsent = vi.fn();
const mockGetActivityCharge = vi.fn();
const mockMarkActivityChargeDisputed = vi.fn();
const mockPutAccountHoldIfAbsent = vi.fn();
const mockDeleteAccountHold = vi.fn();
const mockQueryChargesCreatedSince = vi.fn();
vi.mock("@app/data/dynamoDbActivityChargeRepository.js", () => ({
  buildChargeKey: (activityId, subjectKey) => `charge#${activityId}#${subjectKey}`,
  putActivityChargeIfAbsent: (...args) => mockPutActivityChargeIfAbsent(...args),
  getActivityCharge: (...args) => mockGetActivityCharge(...args),
  markActivityChargeDisputed: (...args) => mockMarkActivityChargeDisputed(...args),
  putAccountHoldIfAbsent: (...args) => mockPutAccountHoldIfAbsent(...args),
  deleteAccountHold: (...args) => mockDeleteAccountHold(...args),
  markActivityChargeUsed: vi.fn(),
  markActivityChargeRefunded: vi.fn(),
  markActivityChargeAccepted: vi.fn(),
  queryAccountHolds: vi.fn(),
  queryChargesCreatedSince: (...args) => mockQueryChargesCreatedSince(...args),
}));

// The fee gate's answers and its table; which activities it covers stays the real list
const mockFeeGate = vi.fn();
const mockSubscriptionStanding = vi.fn();
vi.mock("@app/services/filingFeeGate.js", async (importOriginal) => ({
  ...(await importOriginal()),
  feeGate: (...args) => mockFeeGate(...args),
  subscriptionStanding: (...args) => mockSubscriptionStanding(...args),
}));
const mockAddUnseasonedDayTotal = vi.fn();
const mockPutCardIndexEntry = vi.fn();
const mockQuerySubscriptionIdsForCard = vi.fn();
const mockQueryUnseasonedDayTotalsSince = vi.fn();
vi.mock("@app/data/dynamoDbFilingFeeRepository.js", () => ({
  queryUnseasonedDayTotalsSince: (...args) => mockQueryUnseasonedDayTotalsSince(...args),
  addUnseasonedDayTotal: (...args) => mockAddUnseasonedDayTotal(...args),
  putCardIndexEntry: (...args) => mockPutCardIndexEntry(...args),
  querySubscriptionIdsForCard: (...args) => mockQuerySubscriptionIdsForCard(...args),
}));

const mockLoggerInfo = vi.fn();
const mockLoggerError = vi.fn();
const mockLoggerWarn = vi.fn();
vi.mock("@app/lib/logger.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createLogger: (bindings) => {
      const child = actual.createLogger(bindings);
      return {
        info: (obj) => mockLoggerInfo(obj),
        error: (obj) => mockLoggerError(obj),
        warn: (obj) => mockLoggerWarn(obj),
        debug: (...args) => child.debug(...args),
        trace: (...args) => child.trace(...args),
        fatal: (...args) => child.fatal(...args),
      };
    },
  };
});

// Mock the diya-gl book retention move (S3) and the practice client list (DynamoDB)
const mockSetOwnerBooksRetention = vi.fn();
vi.mock("@app/data/s3DiyaGlRepository.js", () => ({
  setOwnerBooksRetention: (...args) => mockSetOwnerBooksRetention(...args),
}));

const mockListClientsByHashedSub = vi.fn();
vi.mock("@app/data/dynamoDbPracticeClientRepository.js", () => ({
  listClientsByHashedSub: (...args) => mockListClientsByHashedSub(...args),
}));

const mockAccrueCommission = vi.fn();
const mockReverseCommissionForCharge = vi.fn();
vi.mock("@app/services/commissionLedger.js", () => ({
  accrueCommission: (...args) => mockAccrueCommission(...args),
  reverseCommissionForCharge: (...args) => mockReverseCommissionForCharge(...args),
}));

const mockRequestCustomerEmail = vi.fn();
vi.mock("@app/lib/customerEmailRequest.js", () => ({
  requestCustomerEmail: (...args) => mockRequestCustomerEmail(...args),
}));

import { ingestHandler } from "@app/functions/billing/billingWebhookPost.js";
import { callActorClass } from "@app/lib/integrationCalls.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

function buildWebhookEvent(body, sig = "t=123,v1=abc") {
  return {
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: {
      "stripe-signature": sig,
      "content-type": "application/json",
    },
    requestContext: {
      http: { method: "POST", path: "/api/v1/billing/webhook" },
    },
  };
}

function buildCheckoutSessionPayload(overrides = {}) {
  return {
    id: "evt_test_123",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_abc",
        mode: "subscription",
        subscription: "sub_test_456",
        customer: "cus_test_789",
        client_reference_id: "hashed_sub_value",
        customer_email: "user@example.com",
        metadata: {
          hashedSub: "hashed_sub_value",
          bundleId: "resident-pro",
        },
        ...overrides,
      },
    },
  };
}

function buildActivityChargeSessionPayload(overrides = {}) {
  return {
    id: "evt_test_activity_charge",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_activity_charge",
        mode: "payment",
        customer: "cus_test_activity",
        customer_email: "user@example.com",
        amount_total: 6135,
        currency: "gbp",
        payment_intent: "pi_test_activity_charge",
        metadata: {
          hashedSub: "hashed_sub_value",
          activityId: "file-confirmation-statement",
          subjectKey: "00000007#2026-01-01",
        },
        ...overrides,
      },
    },
  };
}

function activityEventsNamed(name) {
  return mockEventBridgeSend.mock.calls
    .map((call) => JSON.parse(call[0].input.Entries[0].Detail))
    .filter((detail) => detail.event === name);
}

describe("billingWebhookPost", () => {
  beforeEach(() => {
    mockAccrueCommission.mockReset();
    mockReverseCommissionForCharge.mockReset();
    mockWebhooksConstructEvent.mockReset();
    mockSubscriptionsRetrieve.mockReset();
    mockChargesRetrieve.mockReset();
    mockPaymentIntentsRetrieve.mockReset();
    mockDisputesUpdate.mockReset().mockResolvedValue({});
    mockDisputesRetrieve.mockReset().mockResolvedValue({ status: "needs_response", evidence_details: { submission_count: 0 } });
    mockCheckoutSessionsList.mockReset().mockResolvedValue({ data: [] });
    mockInvoicePaymentsList.mockReset().mockResolvedValue({ data: [] });
    mockGetActivityCharge.mockReset().mockResolvedValue(null);
    mockMarkActivityChargeDisputed.mockReset().mockResolvedValue(true);
    mockPutAccountHoldIfAbsent.mockReset().mockResolvedValue(true);
    mockDeleteAccountHold.mockReset().mockResolvedValue(true);
    mockInvoicesRetrieve.mockReset();
    mockRefundsCreate.mockReset().mockResolvedValue({ id: "re_refused_1" });
    mockGetBundlesByHashedSub.mockReset().mockResolvedValue([]);
    mockFeeGate.mockReset().mockResolvedValue({ allowed: true, code: null, until: null });
    mockSubscriptionStanding.mockReset().mockReturnValue({ subscribed: true, seasoned: true, bundle: {}, subscriptionId: "sub_test_456" });
    mockAddUnseasonedDayTotal.mockReset().mockResolvedValue(undefined);
    mockPutCardIndexEntry.mockReset().mockResolvedValue(undefined);
    mockQuerySubscriptionIdsForCard.mockReset().mockResolvedValue([]);
    mockQueryChargesCreatedSince.mockReset().mockResolvedValue([]);
    mockQueryUnseasonedDayTotalsSince.mockReset().mockResolvedValue([]);
    mockRequestCustomerEmail.mockReset().mockResolvedValue({ requested: true });
    mockPutBundleByHashedSub.mockReset();
    mockPutSubscription.mockReset();
    mockGetSubscription.mockReset();
    mockUpdateSubscription.mockReset();
    mockUpdateBundleSubscriptionFields.mockReset();
    mockResetTokensByHashedSub.mockReset();
    mockPutActivityChargeIfAbsent.mockReset();
    mockSetOwnerBooksRetention.mockReset();
    mockListClientsByHashedSub.mockReset();
    mockEventBridgeSend.mockClear();
    mockLoggerInfo.mockClear();
    mockLoggerError.mockClear();
    mockLoggerWarn.mockClear();

    mockPutActivityChargeIfAbsent.mockResolvedValue(true);
    mockSetOwnerBooksRetention.mockResolvedValue([]);
    mockListClientsByHashedSub.mockResolvedValue([]);
    mockPutBundleByHashedSub.mockResolvedValue(undefined);
    mockPutSubscription.mockResolvedValue(undefined);
    mockUpdateSubscription.mockResolvedValue(undefined);
    mockUpdateBundleSubscriptionFields.mockResolvedValue({ updated: true });
    mockResetTokensByHashedSub.mockResolvedValue({ updated: true });
    mockGetSubscription.mockResolvedValue(null);
    mockChargesRetrieve.mockResolvedValue({ id: "ch_test", billing_details: { email: "user@example.com" }, payment_intent: "pi_test" });
    mockPaymentIntentsRetrieve.mockResolvedValue({ id: "pi_test", invoice: "in_test" });
    mockInvoicesRetrieve.mockResolvedValue({ id: "in_test", parent: { subscription_details: { subscription: "sub_test_456" } } });
    mockDisputesClose.mockResolvedValue({ id: "dp_test", status: "lost" });
    mockSubscriptionsRetrieve.mockResolvedValue({
      id: "sub_test_456",
      status: "active",
      current_period_start: Math.floor(Date.now() / 1000),
      current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
    });

    process.env.STRIPE_SECRET_KEY = "sk_test_mock";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_live_mock";
    process.env.STRIPE_TEST_WEBHOOK_SECRET = "whsec_test_mock";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("returns 400 when stripe-signature header is missing", async () => {
    const event = {
      body: "{}",
      headers: { "content-type": "application/json" },
      requestContext: { http: { method: "POST", path: "/api/v1/billing/webhook" } },
    };

    const result = await ingestHandler(event);
    expect(result.statusCode).toBe(400);
    const body = JSON.parse(result.body);
    expect(body.error).toContain("stripe-signature");
  });

  test("returns 400 when signature verification fails", async () => {
    mockWebhooksConstructEvent.mockImplementation(() => {
      throw new Error("No signatures found matching the expected signature for payload");
    });

    const event = buildWebhookEvent({ type: "test" });
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(400);
    const body = JSON.parse(result.body);
    expect(body.error).toContain("Invalid webhook signature");
  });

  test("checks the signature again once with the new secret when the webhook secret was rolled", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1_700_000_000_000);
      resetSecretCache();
      process.env.STRIPE_WEBHOOK_SECRET = "arn:aws:secretsmanager:eu-west-2:1:secret:webhook";
      const reads = ["whsec_old", "whsec_new"];
      mockSecretValue.mockImplementation((secretId) => {
        if (!secretId.endsWith(":webhook")) return "sk_test_mock";
        vi.setSystemTime(Date.now() + 11_000);
        return reads.length > 1 ? reads.shift() : reads[0];
      });
      mockWebhooksConstructEvent.mockImplementation((body, signature, secret) => {
        if (secret === "whsec_old") throw new Error("No signatures found matching the expected signature for payload");
        return { id: "evt_1", type: "ping", livemode: true, data: { object: {} } };
      });

      const result = await ingestHandler(buildWebhookEvent({ type: "ping", livemode: true }));

      expect(result.statusCode).toBe(200);
      expect(mockWebhooksConstructEvent.mock.calls.map((call) => call[2])).toEqual(["whsec_old", "whsec_new"]);
    } finally {
      vi.useRealTimers();
      mockSecretValue.mockReset();
      mockSecretValue.mockReturnValue("sk_test_mock");
      resetSecretCache();
    }
  });

  test("checks the signature only once when the webhook secret is unchanged", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1_700_000_000_000);
      resetSecretCache();
      process.env.STRIPE_WEBHOOK_SECRET = "arn:aws:secretsmanager:eu-west-2:1:secret:webhook";
      mockSecretValue.mockImplementation(() => {
        vi.setSystemTime(Date.now() + 11_000);
        return "whsec_same";
      });
      mockWebhooksConstructEvent.mockImplementation(() => {
        throw new Error("No signatures found matching the expected signature for payload");
      });

      const result = await ingestHandler(buildWebhookEvent({ type: "ping", livemode: true }));

      expect(result.statusCode).toBe(400);
      expect(mockWebhooksConstructEvent).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      mockSecretValue.mockReset();
      mockSecretValue.mockReturnValue("sk_test_mock");
      resetSecretCache();
    }
  });

  test("returns 200 and grants bundle on checkout.session.completed", async () => {
    const checkoutPayload = buildCheckoutSessionPayload();
    mockWebhooksConstructEvent.mockReturnValue(checkoutPayload);

    const event = buildWebhookEvent(checkoutPayload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    expect(body.received).toBe(true);

    // Verify bundle was granted
    expect(mockPutBundleByHashedSub).toHaveBeenCalledTimes(1);
    const [hashedSub, bundle] = mockPutBundleByHashedSub.mock.calls[0];
    expect(hashedSub).toBe("hashed_sub_value");
    expect(bundle.bundleId).toBe("resident-pro");
    expect(bundle.tokensGranted).toBe(100);
    expect(bundle.tokensConsumed).toBe(0);
    expect(bundle.subscriptionStatus).toBe("active");
    expect(bundle.stripeSubscriptionId).toBe("sub_test_456");
    expect(bundle.stripeCustomerId).toBe("cus_test_789");
    expect(bundle.cancelAtPeriodEnd).toBe(false);
    expect(bundle.qualifiers).toEqual({ synthetic: false, stripeTestMode: false });

    // Verify subscription record was stored
    expect(mockPutSubscription).toHaveBeenCalledTimes(1);
    const subRecord = mockPutSubscription.mock.calls[0][0];
    expect(subRecord.pk).toBe("stripe#sub_test_456");
    expect(subRecord.hashedSub).toBe("hashed_sub_value");
    expect(subRecord.bundleId).toBe("resident-pro");
    expect(subRecord.status).toBe("active");
  });

  test("a year subscriber's tokens are set to refresh one month on, not at the period end", async () => {
    const yearOn = Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60;
    mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_test_456", current_period_end: yearOn });
    const checkoutPayload = buildCheckoutSessionPayload();
    mockWebhooksConstructEvent.mockReturnValue(checkoutPayload);

    await ingestHandler(buildWebhookEvent(checkoutPayload));

    const [, bundle] = mockPutBundleByHashedSub.mock.calls[0];
    expect(bundle.expiry).toBe(new Date(yearOn * 1000).toISOString());
    expect(Date.parse(bundle.tokenResetAt)).toBeGreaterThan(Date.now() + 27 * 24 * 60 * 60 * 1000);
    expect(Date.parse(bundle.tokenResetAt)).toBeLessThan(Date.now() + 32 * 24 * 60 * 60 * 1000);
  });

  test("a bundle with no refresh interval resets its tokens at the period end", async () => {
    const periodEnd = Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60;
    mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_test_456", current_period_end: periodEnd });
    const checkoutPayload = buildCheckoutSessionPayload({ metadata: { hashedSub: "hashed_sub_value", bundleId: "resident-tax-agent" } });
    mockWebhooksConstructEvent.mockReturnValue(checkoutPayload);

    await ingestHandler(buildWebhookEvent(checkoutPayload));

    const [, bundle] = mockPutBundleByHashedSub.mock.calls[0];
    expect(bundle.tokensGranted).toBe("unlimited");
    expect(bundle.tokenResetAt).toBe(new Date(periodEnd * 1000).toISOString());
  });

  test("uses client_reference_id as fallback when metadata.hashedSub is missing", async () => {
    const payload = buildCheckoutSessionPayload();
    delete payload.data.object.metadata.hashedSub;
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockPutBundleByHashedSub).toHaveBeenCalledTimes(1);
    const [hashedSub] = mockPutBundleByHashedSub.mock.calls[0];
    expect(hashedSub).toBe("hashed_sub_value");
  });

  test("skips bundle grant when hashedSub is missing from both metadata and client_reference_id", async () => {
    const payload = buildCheckoutSessionPayload({
      client_reference_id: null,
      metadata: { bundleId: "resident-pro" },
    });
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockPutBundleByHashedSub).not.toHaveBeenCalled();
    expect(mockPutSubscription).not.toHaveBeenCalled();
  });

  test("grants bundle even when subscription retrieval fails", async () => {
    mockSubscriptionsRetrieve.mockRejectedValue(new Error("Stripe API error"));
    const payload = buildCheckoutSessionPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockPutBundleByHashedSub).toHaveBeenCalledTimes(1);
    // Bundle should still have subscription fields with fallback values
    const [, bundle] = mockPutBundleByHashedSub.mock.calls[0];
    expect(bundle.bundleId).toBe("resident-pro");
    expect(bundle.currentPeriodEnd).toBeNull();
  });

  test("invoice.paid refreshes tokens when subscription record exists", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });
    const periodEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
    mockSubscriptionsRetrieve.mockResolvedValue({
      id: "sub_test_456",
      current_period_end: periodEnd,
    });

    const payload = {
      id: "evt_test_invoice",
      type: "invoice.paid",
      data: {
        object: { id: "in_test_123", parent: { subscription_details: { subscription: "sub_test_456" } } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockResetTokensByHashedSub).toHaveBeenCalledTimes(1);
    expect(mockResetTokensByHashedSub).toHaveBeenCalledWith("hashed_sub_value", "resident-pro", 100, expect.any(String));
    expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledTimes(1);
    expect(mockUpdateSubscription).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["subscription_cycle", true],
    ["subscription_create", false],
  ])("invoice.paid with billing_reason %s sets renewedAt on the bundle: %s", async (billingReason, renewed) => {
    mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-pro" });
    const payload = {
      id: "evt_test_invoice_renewal",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_test_renewal",
          billing_reason: billingReason,
          parent: { subscription_details: { subscription: "sub_test_456" } },
        },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const fields = mockUpdateBundleSubscriptionFields.mock.calls[0][2];
    if (renewed) expect(fields.renewedAt).toEqual(expect.any(String));
    else expect(fields).not.toHaveProperty("renewedAt");
  });

  test("invoice.paid for a renewal whose bundle item is missing writes renewedAt on the bundle written again", async () => {
    mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-pro" });
    mockUpdateBundleSubscriptionFields.mockResolvedValue({ updated: false, reason: "bundle-missing" });
    const payload = {
      id: "evt_test_invoice_renewal_missing",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_test_renewal_2",
          billing_reason: "subscription_cycle",
          parent: { subscription_details: { subscription: "sub_test_456" } },
        },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    expect(mockPutBundleByHashedSub.mock.calls[0][1].renewedAt).toEqual(expect.any(String));
  });

  test.each([
    [true, 1],
    [false, 0],
  ])("checkout.session.completed in live mode %s indexes the subscription's card %i times", async (live, times) => {
    mockSubscriptionsRetrieve.mockResolvedValue({
      id: "sub_test_456",
      status: "active",
      current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
      default_payment_method: { card: { fingerprint: "fp_subscription" } },
    });
    const payload = { ...buildCheckoutSessionPayload(), livemode: live };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    expect(mockSubscriptionsRetrieve).toHaveBeenCalledWith("sub_test_456", { expand: ["default_payment_method"] });
    expect(mockPutCardIndexEntry).toHaveBeenCalledTimes(times);
    if (live) expect(mockPutCardIndexEntry).toHaveBeenCalledWith("fp_subscription", "sub_test_456");
  });

  test("invoice.paid accrues commission for the invoice and subscription record", async () => {
    const subRecord = { pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-pro" };
    mockGetSubscription.mockResolvedValue(subRecord);
    mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_test_456", current_period_end: Math.floor(Date.now() / 1000) + 2592000 });
    const invoice = { id: "in_test_123", parent: { subscription_details: { subscription: "sub_test_456" } } };
    const payload = { id: "evt_test_invoice_accrue", type: "invoice.paid", data: { object: invoice } };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockAccrueCommission).toHaveBeenCalledTimes(1);
    const [arg] = mockAccrueCommission.mock.calls[0];
    expect(arg.invoice).toEqual(invoice);
    expect(arg.subscriptionId).toBe("sub_test_456");
    expect(arg.subRecord).toEqual(subRecord);
    expect(arg.stripe.invoices.retrieve).toBeDefined();
  });

  test("invoice.paid still returns 200 and logs the failure when commission accrual throws", async () => {
    mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-pro" });
    mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_test_456", current_period_end: Math.floor(Date.now() / 1000) + 2592000 });
    mockAccrueCommission.mockRejectedValue(new Error("ledger down"));
    const payload = {
      id: "evt_test_invoice_accrue_fail",
      type: "invoice.paid",
      data: { object: { id: "in_test_123", parent: { subscription_details: { subscription: "sub_test_456" } } } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Commission accrual failed", invoiceId: "in_test_123", error: "ledger down" }),
    );
  });

  test("invoice.paid leaves a resident-tax-agent holder's token count untouched - the practice licence has nothing to refresh", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-tax-agent",
    });
    const periodEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
    mockSubscriptionsRetrieve.mockResolvedValue({
      id: "sub_test_456",
      current_period_end: periodEnd,
    });

    const payload = {
      id: "evt_test_invoice_unlimited",
      type: "invoice.paid",
      data: {
        object: { id: "in_test_unlimited", parent: { subscription_details: { subscription: "sub_test_456" } } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockResetTokensByHashedSub).not.toHaveBeenCalled();
    // The billing period itself still updates - only the token count is exempt.
    expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledTimes(1);
    expect(mockUpdateSubscription).toHaveBeenCalledTimes(1);
  });

  test("invoice.paid fails and writes nothing when the Stripe retrieve fails", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
      currentPeriodEnd: "2026-09-06T09:38:58.000Z",
    });
    mockSubscriptionsRetrieve.mockRejectedValue(new Error("Stripe API error"));

    const payload = {
      id: "evt_test_invoice_retrieve_failed",
      type: "invoice.paid",
      data: {
        object: { id: "in_test_retrieve_failed", parent: { subscription_details: { subscription: "sub_test_456" } } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(500);
    expect(mockResetTokensByHashedSub).not.toHaveBeenCalled();
    expect(mockUpdateBundleSubscriptionFields).not.toHaveBeenCalled();
    expect(mockUpdateSubscription).not.toHaveBeenCalled();
  });

  test("invoice.paid fails and writes nothing when Stripe's reply carries no period end anywhere", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
      currentPeriodEnd: "2026-09-06T09:38:58.000Z",
    });
    mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_test_456", items: { data: [{ id: "si_1" }] } });

    const payload = {
      id: "evt_test_invoice_no_period_end",
      type: "invoice.paid",
      data: {
        object: { id: "in_test_no_period_end", parent: { subscription_details: { subscription: "sub_test_456" } } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(500);
    expect(mockResetTokensByHashedSub).not.toHaveBeenCalled();
    expect(mockUpdateBundleSubscriptionFields).not.toHaveBeenCalled();
    expect(mockUpdateSubscription).not.toHaveBeenCalled();
  });

  test("invoice.paid moves expiry and period end to the period end carried on the subscription item, and the token reset one refresh interval on", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
      currentPeriodEnd: "2026-06-06T09:38:58.000Z",
    });
    const itemPeriodEnd = 1790000000;
    mockSubscriptionsRetrieve.mockResolvedValue({
      id: "sub_test_456",
      items: { data: [{ id: "si_1", current_period_start: 1787400000, current_period_end: itemPeriodEnd }] },
    });

    const payload = {
      id: "evt_test_invoice_item_period",
      type: "invoice.paid",
      data: {
        object: { id: "in_test_item_period", parent: { subscription_details: { subscription: "sub_test_456" } } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    const expectedEnd = new Date(itemPeriodEnd * 1000).toISOString();
    expect(result.statusCode).toBe(200);
    expect(mockResetTokensByHashedSub).toHaveBeenCalledWith("hashed_sub_value", "resident-pro", 100, expect.any(String));
    const nextReset = Date.parse(mockResetTokensByHashedSub.mock.calls[0][3]);
    expect(nextReset).toBeGreaterThan(Date.now() + 27 * 24 * 60 * 60 * 1000);
    expect(nextReset).toBeLessThan(Date.now() + 32 * 24 * 60 * 60 * 1000);
    const [, , bundleUpdates] = mockUpdateBundleSubscriptionFields.mock.calls[0];
    expect(bundleUpdates.expiry).toBe(expectedEnd);
    expect(bundleUpdates.currentPeriodEnd).toBe(expectedEnd);
    const [, updates] = mockUpdateSubscription.mock.calls[0];
    expect(updates.currentPeriodEnd).toBe(expectedEnd);
  });

  test("invoice.paid still reads a period end carried on the subscription itself", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
      currentPeriodEnd: "2026-06-06T09:38:58.000Z",
    });
    const topLevelPeriodEnd = 1790000000;
    mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_test_456", current_period_end: topLevelPeriodEnd });

    const payload = {
      id: "evt_test_invoice_top_level_period",
      type: "invoice.paid",
      data: {
        object: { id: "in_test_top_level_period", parent: { subscription_details: { subscription: "sub_test_456" } } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    const [, , bundleUpdates] = mockUpdateBundleSubscriptionFields.mock.calls[0];
    expect(bundleUpdates.expiry).toBe(new Date(topLevelPeriodEnd * 1000).toISOString());
  });

  test("invoice.paid refreshes tokens when the subscription is an expanded object", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });
    const periodEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
    mockSubscriptionsRetrieve.mockResolvedValue({
      id: "sub_test_456",
      current_period_end: periodEnd,
    });

    const payload = {
      id: "evt_test_invoice_expanded",
      type: "invoice.paid",
      data: {
        object: { id: "in_test_expanded", parent: { subscription_details: { subscription: { id: "sub_test_456", status: "active" } } } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockGetSubscription).toHaveBeenCalledWith("stripe#sub_test_456");
    expect(mockResetTokensByHashedSub).toHaveBeenCalledTimes(1);
    expect(mockResetTokensByHashedSub).toHaveBeenCalledWith("hashed_sub_value", "resident-pro", 100, expect.any(String));
  });

  test("invoice.paid skips when no subscription record found", async () => {
    mockGetSubscription.mockResolvedValue(null);

    const payload = {
      id: "evt_test_invoice",
      type: "invoice.paid",
      data: {
        object: { id: "in_test_123", parent: { subscription_details: { subscription: "sub_test_456" } } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockResetTokensByHashedSub).not.toHaveBeenCalled();
  });

  describe("invoice.paid before checkout.session.completed has written the record", () => {
    const metadata = { hashedSub: "hashed_meta", bundleId: "resident-pro", actor: "customer" };
    const invoice = { id: "in_first", parent: { subscription_details: { subscription: "sub_first", metadata } } };
    const send = async () => {
      const payload = { id: "evt_first_invoice", type: "invoice.paid", data: { object: invoice } };
      mockWebhooksConstructEvent.mockReturnValue(payload);
      return ingestHandler(buildWebhookEvent(payload));
    };

    test("accrues from the invoice metadata and leaves tokens and bundle to checkout", async () => {
      mockGetSubscription.mockResolvedValue(null);
      const result = await send();

      expect(result.statusCode).toBe(200);
      expect(mockAccrueCommission).toHaveBeenCalledTimes(1);
      const [arg] = mockAccrueCommission.mock.calls[0];
      expect(arg.invoice).toEqual(invoice);
      expect(arg.subscriptionId).toBe("sub_first");
      expect(arg.subRecord).toEqual(metadata);
      expect(mockResetTokensByHashedSub).not.toHaveBeenCalled();
      expect(mockUpdateBundleSubscriptionFields).not.toHaveBeenCalled();
      expect(mockUpdateSubscription).not.toHaveBeenCalled();
    });

    test("a second delivery passes the same invoice to the ledger, whose conditional put records it once", async () => {
      mockGetSubscription.mockResolvedValue(null);
      mockAccrueCommission.mockResolvedValueOnce({ status: "recorded" }).mockResolvedValueOnce({ status: "duplicate" });
      await send();
      await send();

      expect(mockAccrueCommission).toHaveBeenCalledTimes(2);
      expect(mockAccrueCommission.mock.calls.map(([a]) => a.invoice.id)).toEqual(["in_first", "in_first"]);
    });

    test("a retry that finds the record takes the renewal path", async () => {
      mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_first", ...metadata });
      mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_first", current_period_end: Math.floor(Date.now() / 1000) + 2592000 });
      await send();

      expect(mockResetTokensByHashedSub).toHaveBeenCalledTimes(1);
      expect(mockAccrueCommission).toHaveBeenCalledTimes(1);
    });

    test("without metadata the warning stays and nothing accrues", async () => {
      mockGetSubscription.mockResolvedValue(null);
      const bare = { id: "in_bare", parent: { subscription_details: { subscription: "sub_first" } } };
      const payload = { id: "evt_bare", type: "invoice.paid", data: { object: bare } };
      mockWebhooksConstructEvent.mockReturnValue(payload);
      const result = await ingestHandler(buildWebhookEvent(payload));

      expect(result.statusCode).toBe(200);
      expect(mockAccrueCommission).not.toHaveBeenCalled();
      expect(mockResetTokensByHashedSub).not.toHaveBeenCalled();
      expect(mockLoggerInfo).not.toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining("accruing from invoice metadata") }),
      );
    });
  });

  test("invoice.paid skips when invoice carries no subscription id", async () => {
    const payload = {
      id: "evt_test_invoice_no_sub",
      type: "invoice.paid",
      data: {
        object: { id: "in_test_no_sub", parent: { subscription_details: null } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockGetSubscription).not.toHaveBeenCalled();
    expect(mockResetTokensByHashedSub).not.toHaveBeenCalled();
  });

  test("customer.subscription.updated updates bundle status", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });

    const payload = {
      id: "evt_test_sub_update",
      type: "customer.subscription.updated",
      data: {
        object: { id: "sub_test_456", status: "past_due", cancel_at_period_end: false },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledWith("hashed_sub_value", "resident-pro", {
      subscriptionStatus: "past_due",
      cancelAtPeriodEnd: false,
    });
    expect(mockUpdateSubscription).toHaveBeenCalledWith(
      "stripe#sub_test_456",
      { status: "past_due", cancelAtPeriodEnd: false },
      { test: false },
    );
  });

  test("customer.subscription.updated active with a later period end extends expiry and period end without resetting tokens", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
      currentPeriodEnd: "2026-06-06T09:38:58.000Z",
    });
    const payload = {
      id: "evt_test_sub_update_period",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_test_456",
          status: "active",
          cancel_at_period_end: false,
          items: { data: [{ id: "si_1", current_period_end: 1790000000 }] },
        },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockResetTokensByHashedSub).not.toHaveBeenCalled();
    const expectedEnd = new Date(1790000000 * 1000).toISOString();
    expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledWith("hashed_sub_value", "resident-pro", {
      currentPeriodEnd: expectedEnd,
      expiry: expectedEnd,
    });
    expect(mockUpdateSubscription).toHaveBeenCalledWith("stripe#sub_test_456", { currentPeriodEnd: expectedEnd }, { test: false });
  });

  test("customer.subscription.updated past_due with a later period end extends nothing", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
      currentPeriodEnd: "2026-06-06T09:38:58.000Z",
    });
    const payload = {
      id: "evt_test_sub_update_period",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_test_456",
          status: "past_due",
          cancel_at_period_end: false,
          items: { data: [{ id: "si_1", current_period_end: 1790000000 }] },
        },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockResetTokensByHashedSub).not.toHaveBeenCalled();
    for (const [, , updates] of mockUpdateBundleSubscriptionFields.mock.calls) {
      expect(updates).not.toHaveProperty("expiry");
      expect(updates).not.toHaveProperty("currentPeriodEnd");
    }
    for (const [, updates] of mockUpdateSubscription.mock.calls) {
      expect(updates).not.toHaveProperty("currentPeriodEnd");
    }
  });

  test("customer.subscription.updated active with a period end that is not later extends nothing", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
      currentPeriodEnd: "2026-11-30T00:00:00.000Z",
    });
    const payload = {
      id: "evt_test_sub_update_period",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_test_456",
          status: "active",
          cancel_at_period_end: false,
          items: { data: [{ id: "si_1", current_period_end: 1790000000 }] },
        },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockResetTokensByHashedSub).not.toHaveBeenCalled();
    for (const [, , updates] of mockUpdateBundleSubscriptionFields.mock.calls) {
      expect(updates).not.toHaveProperty("expiry");
      expect(updates).not.toHaveProperty("currentPeriodEnd");
    }
    for (const [, updates] of mockUpdateSubscription.mock.calls) {
      expect(updates).not.toHaveProperty("currentPeriodEnd");
    }
  });

  test("customer.subscription.deleted marks bundle as canceled", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });

    const payload = {
      id: "evt_test_sub_delete",
      type: "customer.subscription.deleted",
      data: {
        object: { id: "sub_test_456", ended_at: 1_700_000_000 },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledWith("hashed_sub_value", "resident-pro", {
      subscriptionStatus: "canceled",
      cancelAtPeriodEnd: false,
    });
    expect(mockUpdateSubscription).toHaveBeenCalledWith(
      "stripe#sub_test_456",
      {
        status: "canceled",
        canceledAt: new Date(1_700_000_000 * 1000).toISOString(),
        ttl: 1_700_000_000 + 180 * 86400,
        ttl_datestamp: new Date((1_700_000_000 + 180 * 86400) * 1000).toISOString(),
      },
      { test: false },
    );
  });

  test("customer.subscription.deleted of a test-mode subscription sets a ttl 2 days from now", async () => {
    mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-pro" });
    const payload = { ...buildSubscriptionDeletedPayload(), livemode: false };
    mockWebhooksConstructEvent.mockReturnValue(payload);
    const before = Math.floor(Date.now() / 1000);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    const updates = mockUpdateSubscription.mock.calls[0][1];
    expect(updates.ttl).toBeGreaterThanOrEqual(before + 2 * 86400);
    expect(updates.ttl).toBeLessThanOrEqual(before + 2 * 86400 + 60);
  });

  test("a live-mode checkout writes a subscription row with livemode true and no ttl, whatever the actor", async () => {
    const payload = { ...buildCheckoutSessionPayload({ customer_email: "someone@test.diyaccounting.co.uk" }), livemode: true };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const subRecord = mockPutSubscription.mock.calls[0][0];
    expect(subRecord.actor).toBe("test-user");
    expect(subRecord.livemode).toBe(true);
    expect(subRecord.ttl).toBeUndefined();
    expect(subRecord.ttl_datestamp).toBeUndefined();
  });

  test("a checkout with no actor proof and no mode flag writes a row with no ttl", async () => {
    const payload = buildCheckoutSessionPayload({ customer_email: "" });
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const subRecord = mockPutSubscription.mock.calls[0][0];
    expect(subRecord.ttl).toBeUndefined();
  });

  test("a test-mode checkout writes a subscription row with livemode false and a ttl 2 days from now", async () => {
    const payload = { ...buildCheckoutSessionPayload(), livemode: false };
    mockWebhooksConstructEvent.mockReturnValue(payload);
    const before = Math.floor(Date.now() / 1000);

    await ingestHandler(buildWebhookEvent(payload));

    const subRecord = mockPutSubscription.mock.calls[0][0];
    expect(subRecord.livemode).toBe(false);
    expect(subRecord.ttl).toBeGreaterThanOrEqual(before + 2 * 86400);
    expect(subRecord.ttl).toBeLessThanOrEqual(before + 2 * 86400 + 60);
    expect(subRecord.ttl_datestamp).toBe(new Date(subRecord.ttl * 1000).toISOString());
  });

  function buildSubscriptionDeletedPayload(subscriptionId = "sub_test_456") {
    return {
      id: "evt_test_sub_delete",
      type: "customer.subscription.deleted",
      data: { object: { id: subscriptionId, ended_at: 1_700_000_000 } },
    };
  }

  test("customer.subscription.deleted for the personal resident bundle moves the owner's books to sandbox", async () => {
    mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-pro" });
    const payload = buildSubscriptionDeletedPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockSetOwnerBooksRetention).toHaveBeenCalledTimes(1);
    expect(mockSetOwnerBooksRetention).toHaveBeenCalledWith("hashed_sub_value", "sandbox", { expiresAt: expect.any(String) });
    expect(mockListClientsByHashedSub).not.toHaveBeenCalled();
  });

  test("customer.subscription.deleted gives a lapsed subscriber's books 35 days before the bucket deletes them", async () => {
    mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-pro" });
    const payload = buildSubscriptionDeletedPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);
    const before = Date.now();

    await ingestHandler(buildWebhookEvent(payload));

    const { expiresAt } = mockSetOwnerBooksRetention.mock.calls[0][2];
    const graceMs = Date.parse(expiresAt) - before;
    expect(graceMs).toBeGreaterThanOrEqual(35 * 24 * 60 * 60 * 1000);
    expect(graceMs).toBeLessThan(35 * 24 * 60 * 60 * 1000 + 60_000);
  });

  test("customer.subscription.deleted for a practice's resident-tax-agent bundle moves the owner's and every client's books to sandbox", async () => {
    mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-tax-agent" });
    mockListClientsByHashedSub.mockResolvedValue([{ clientId: "client-1" }, { clientId: "client-2" }]);
    const payload = buildSubscriptionDeletedPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockListClientsByHashedSub).toHaveBeenCalledWith("hashed_sub_value");
    expect(mockSetOwnerBooksRetention).toHaveBeenCalledTimes(3);
    const ownerPrefixes = mockSetOwnerBooksRetention.mock.calls.map((call) => call[0]).sort();
    expect(ownerPrefixes).toEqual(["hashed_sub_value", "hashed_sub_value/clients/client-1", "hashed_sub_value/clients/client-2"]);
    for (const call of mockSetOwnerBooksRetention.mock.calls) {
      expect(call[1]).toBe("sandbox");
      expect(call[2]).toEqual({ expiresAt: expect.any(String) });
    }
  });

  test("customer.subscription.deleted for resident-tax-agent keeps the books of a holder who still has Resident Pro", async () => {
    mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-tax-agent" });
    mockGetBundlesByHashedSub.mockResolvedValue([
      { hashedSub: "hashed_sub_value", bundleId: "resident-tax-agent", subscriptionStatus: "canceled" },
      { hashedSub: "hashed_sub_value", bundleId: "resident-pro", subscriptionStatus: "active" },
    ]);
    mockListClientsByHashedSub.mockResolvedValue([{ clientId: "client-1" }]);
    const payload = buildSubscriptionDeletedPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockSetOwnerBooksRetention.mock.calls.map((call) => call[0])).toEqual(["hashed_sub_value/clients/client-1"]);
  });

  test("customer.subscription.deleted for Resident Pro keeps the books of a holder who still has Resident Tax Agent", async () => {
    mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-pro" });
    mockGetBundlesByHashedSub.mockResolvedValue([
      { hashedSub: "hashed_sub_value", bundleId: "resident-tax-agent", subscriptionStatus: "active" },
    ]);
    const payload = buildSubscriptionDeletedPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockSetOwnerBooksRetention).not.toHaveBeenCalled();
  });

  test("a replayed customer.subscription.deleted moves nothing further once every book is already sandboxed", async () => {
    mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-pro" });
    // setOwnerBooksRetention itself already answers [] once nothing is left to move - the
    // handler carries no separate replay guard, so this proves the whole round-trip is a no-op.
    mockSetOwnerBooksRetention.mockResolvedValue([]);
    const payload = buildSubscriptionDeletedPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const first = await ingestHandler(buildWebhookEvent(payload));
    const second = await ingestHandler(buildWebhookEvent(payload));

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(mockSetOwnerBooksRetention).toHaveBeenCalledTimes(2);
    expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledTimes(2);
  });

  test("checkout.session.completed writes the session's acquisition metadata onto the paid bundle", async () => {
    const checkoutPayload = buildCheckoutSessionPayload({
      metadata: {
        hashedSub: "hashed_sub_value",
        bundleId: "resident-pro",
        acq_gclid: "abc123",
        acq_msclkid: "bing456",
        acq_utmSource: "google",
        acq_landedAt: "2026-01-01T00:00:00.000Z",
        acq_unknownField: "ignored",
      },
    });
    mockWebhooksConstructEvent.mockReturnValue(checkoutPayload);

    await ingestHandler(buildWebhookEvent(checkoutPayload));

    const [, bundle] = mockPutBundleByHashedSub.mock.calls[0];
    expect(bundle.acquisition).toEqual({ gclid: "abc123", msclkid: "bing456", utmSource: "google", landedAt: "2026-01-01T00:00:00.000Z" });
  });

  test("checkout.session.completed without acquisition metadata leaves the paid bundle untagged", async () => {
    const checkoutPayload = buildCheckoutSessionPayload();
    mockWebhooksConstructEvent.mockReturnValue(checkoutPayload);

    await ingestHandler(buildWebhookEvent(checkoutPayload));

    const [, bundle] = mockPutBundleByHashedSub.mock.calls[0];
    expect(bundle.acquisition).toBeUndefined();
  });

  test("checkout.session.completed for the personal resident bundle restores the owner's sandboxed books", async () => {
    const payload = buildCheckoutSessionPayload({ metadata: { hashedSub: "hashed_sub_value", bundleId: "resident-pro" } });
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockSetOwnerBooksRetention).toHaveBeenCalledTimes(1);
    expect(mockSetOwnerBooksRetention).toHaveBeenCalledWith("hashed_sub_value", "resident");
    expect(mockListClientsByHashedSub).not.toHaveBeenCalled();
  });

  test("checkout.session.completed for a practice's resident-tax-agent bundle restores every client's sandboxed books", async () => {
    mockListClientsByHashedSub.mockResolvedValue([{ clientId: "client-1" }]);
    const payload = buildCheckoutSessionPayload({ metadata: { hashedSub: "hashed_sub_value", bundleId: "resident-tax-agent" } });
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockListClientsByHashedSub).toHaveBeenCalledWith("hashed_sub_value");
    expect(mockSetOwnerBooksRetention).toHaveBeenCalledWith("hashed_sub_value/clients/client-1", "resident");
  });

  test("checkout.session.completed for a bundle outside diya-gl touches no book retention", async () => {
    const payload = buildCheckoutSessionPayload({ metadata: { hashedSub: "hashed_sub_value", bundleId: "resident-vat" } });
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockSetOwnerBooksRetention).not.toHaveBeenCalled();
    expect(mockListClientsByHashedSub).not.toHaveBeenCalled();
  });

  test("a replayed checkout.session.completed restores nothing further once every book is already resident", async () => {
    const payload = buildCheckoutSessionPayload({ metadata: { hashedSub: "hashed_sub_value", bundleId: "resident-pro" } });
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const first = await ingestHandler(buildWebhookEvent(payload));
    const second = await ingestHandler(buildWebhookEvent(payload));

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(mockSetOwnerBooksRetention).toHaveBeenCalledTimes(2);
    expect(mockPutBundleByHashedSub).toHaveBeenCalledTimes(2);
  });

  test("returns 200 for unhandled event types", async () => {
    const payload = {
      id: "evt_test_unknown",
      type: "customer.created",
      data: { object: { id: "cus_test_new" } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockPutBundleByHashedSub).not.toHaveBeenCalled();
  });

  test("logs unhandled event types without tripping the log-error-metric alarm's trigger words", async () => {
    // The billing webhook log filter feeding prod-<deployment>-app-billing-webhook-stack-errors matches any log
    // line containing ERROR, Error, Exception, Unhandled, "Task timed out", SEVERE, or
    // FATAL — regardless of pino log level. An expected, no-op event type (e.g.
    // customer.subscription.created, which routinely accompanies checkout.session.completed)
    // must not emit a line matching any of those terms, or every occurrence pages as a
    // false-positive error alarm.
    const payload = {
      id: "evt_test_subscription_created",
      type: "customer.subscription.created",
      data: { object: { id: "sub_test_new" } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const writeSpy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      const event = buildWebhookEvent(payload);
      const result = await ingestHandler(event);

      expect(result.statusCode).toBe(200);
      const loggedLines = writeSpy.mock.calls.map((call) => call[0]).join("");
      const triggerWords = ["ERROR", "Error", "Exception", "Unhandled", "Task timed out", "SEVERE", "FATAL"];
      for (const word of triggerWords) {
        expect(loggedLines).not.toContain(word);
      }
    } finally {
      writeSpy.mockRestore();
    }
  });

  test("uses test webhook secret for test-mode events (livemode: false)", async () => {
    const payload = {
      ...buildCheckoutSessionPayload(),
      livemode: false,
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    // constructEvent should have been called with the test webhook secret
    expect(mockWebhooksConstructEvent.mock.calls[0][2]).toBe("whsec_test_mock");

    const bundle = mockPutBundleByHashedSub.mock.calls[0][1];
    expect(bundle.qualifiers).toEqual({ synthetic: true, stripeTestMode: true });
  });

  test("uses live webhook secret for live-mode events (livemode: true)", async () => {
    const payload = {
      ...buildCheckoutSessionPayload(),
      livemode: true,
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    // constructEvent should have been called with the live webhook secret
    expect(mockWebhooksConstructEvent.mock.calls[0][2]).toBe("whsec_live_mock");

    const bundle = mockPutBundleByHashedSub.mock.calls[0][1];
    expect(bundle.qualifiers).toEqual({ synthetic: false, stripeTestMode: false });
  });

  test("returns 500 when bundle grant fails", async () => {
    mockPutBundleByHashedSub.mockRejectedValue(new Error("DynamoDB error"));
    const payload = buildCheckoutSessionPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(500);
    const body = JSON.parse(result.body);
    expect(body.error).toContain("processing error");
  });

  test("invoice.payment_failed updates bundle and subscription status to past_due", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });

    const payload = {
      id: "evt_test_payment_failed",
      type: "invoice.payment_failed",
      data: {
        object: { id: "in_test_fail", parent: { subscription_details: { subscription: "sub_test_456" } } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledWith("hashed_sub_value", "resident-pro", {
      subscriptionStatus: "past_due",
    });
    expect(mockUpdateSubscription).toHaveBeenCalledWith("stripe#sub_test_456", { status: "past_due" }, { test: false });
  });

  test("invoice.payment_failed updates bundle when the subscription is an expanded object", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });

    const payload = {
      id: "evt_test_payment_failed_expanded",
      type: "invoice.payment_failed",
      data: {
        object: {
          id: "in_test_fail_expanded",
          parent: { subscription_details: { subscription: { id: "sub_test_456", status: "past_due" } } },
        },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockGetSubscription).toHaveBeenCalledWith("stripe#sub_test_456");
    expect(mockUpdateSubscription).toHaveBeenCalledWith("stripe#sub_test_456", { status: "past_due" }, { test: false });
  });

  test("invoice.payment_failed skips when no subscription record found", async () => {
    mockGetSubscription.mockResolvedValue(null);

    const payload = {
      id: "evt_test_payment_failed",
      type: "invoice.payment_failed",
      data: {
        object: { id: "in_test_fail", parent: { subscription_details: { subscription: "sub_test_456" } } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockUpdateBundleSubscriptionFields).not.toHaveBeenCalled();
    expect(mockUpdateSubscription).not.toHaveBeenCalled();
  });

  test("invoice.payment_failed skips when no subscription ID in invoice", async () => {
    const payload = {
      id: "evt_test_payment_failed_no_sub",
      type: "invoice.payment_failed",
      data: {
        object: { id: "in_test_fail_no_sub", parent: { subscription_details: null } },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockGetSubscription).not.toHaveBeenCalled();
  });

  describe("invoice.paid and the bundle item", () => {
    const periodEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
    const renewalPayload = {
      id: "evt_renewal_item",
      type: "invoice.paid",
      data: { object: { id: "in_renewal", parent: { subscription_details: { subscription: "sub_test_456" } } } },
    };

    beforeEach(() => {
      mockGetSubscription.mockResolvedValue({
        pk: "stripe#sub_test_456",
        hashedSub: "hashed_sub_value",
        bundleId: "resident-pro",
        stripeCustomerId: "cus_test_1",
        actor: "customer",
      });
      mockSubscriptionsRetrieve.mockResolvedValue({
        id: "sub_test_456",
        status: "active",
        customer: "cus_test_1",
        cancel_at_period_end: false,
        current_period_end: periodEnd,
      });
      mockWebhooksConstructEvent.mockReturnValue(renewalPayload);
    });

    test("a renewal writes the subscription link with the period, in the one update", async () => {
      const result = await ingestHandler(buildWebhookEvent(renewalPayload));

      expect(result.statusCode).toBe(200);
      expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledTimes(1);
      expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledWith("hashed_sub_value", "resident-pro", {
        currentPeriodEnd: new Date(periodEnd * 1000).toISOString(),
        expiry: new Date(periodEnd * 1000).toISOString(),
        actor: "customer",
        stripeSubscriptionId: "sub_test_456",
        stripeCustomerId: "cus_test_1",
        subscriptionStatus: "active",
        cancelAtPeriodEnd: false,
      });
      expect(mockResetTokensByHashedSub).toHaveBeenCalledTimes(1);
      expect(mockPutBundleByHashedSub).not.toHaveBeenCalled();
    });

    test("a renewal for a missing bundle item writes the whole bundle with the subscription ids and warns", async () => {
      mockUpdateBundleSubscriptionFields.mockResolvedValue({ updated: false, reason: "bundle-missing" });

      const result = await ingestHandler(buildWebhookEvent(renewalPayload));

      expect(result.statusCode).toBe(200);
      expect(mockPutBundleByHashedSub).toHaveBeenCalledTimes(1);
      const [hashedSub, bundle] = mockPutBundleByHashedSub.mock.calls[0];
      expect(hashedSub).toBe("hashed_sub_value");
      expect(bundle).toMatchObject({
        bundleId: "resident-pro",
        expiry: new Date(periodEnd * 1000).toISOString(),
        currentPeriodEnd: new Date(periodEnd * 1000).toISOString(),
        stripeSubscriptionId: "sub_test_456",
        stripeCustomerId: "cus_test_1",
        subscriptionStatus: "active",
        cancelAtPeriodEnd: false,
        actor: "customer",
        tokensGranted: 100,
        tokensConsumed: 0,
      });
      expect(bundle.tokenResetAt).toEqual(expect.any(String));
      expect(bundle.qualifiers).toEqual({ synthetic: false, stripeTestMode: false });
      expect(mockResetTokensByHashedSub).not.toHaveBeenCalled();
      expect(mockLoggerWarn).toHaveBeenCalledWith(
        expect.objectContaining({ subscriptionId: "sub_test_456", hashedSub: "hashed_sub_value" }),
      );
    });

    test("a renewal for an item that lacks the subscription ids writes them from the subscription record", async () => {
      mockGetSubscription.mockResolvedValue({
        pk: "stripe#sub_test_456",
        hashedSub: "hashed_sub_value",
        bundleId: "resident-pro",
      });
      mockSubscriptionsRetrieve.mockResolvedValue({
        id: "sub_test_456",
        status: "active",
        customer: { id: "cus_expanded_1" },
        cancel_at_period_end: true,
        current_period_end: periodEnd,
      });

      await ingestHandler(buildWebhookEvent(renewalPayload));

      expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledWith(
        "hashed_sub_value",
        "resident-pro",
        expect.objectContaining({ stripeSubscriptionId: "sub_test_456", stripeCustomerId: "cus_expanded_1", cancelAtPeriodEnd: true }),
      );
      const fields = mockUpdateBundleSubscriptionFields.mock.calls[0][2];
      expect(fields).not.toHaveProperty("createdAt");
      expect(fields).not.toHaveProperty("tokensConsumed");
    });

    test("an update that finds no bundle item on subscription.updated writes nothing else and warns", async () => {
      mockUpdateBundleSubscriptionFields.mockResolvedValue({ updated: false, reason: "bundle-missing" });
      const payload = {
        id: "evt_updated_missing",
        type: "customer.subscription.updated",
        data: { object: { id: "sub_test_456", status: "active", cancel_at_period_end: false } },
      };
      mockWebhooksConstructEvent.mockReturnValue(payload);

      const result = await ingestHandler(buildWebhookEvent(payload));

      expect(result.statusCode).toBe(200);
      expect(mockPutBundleByHashedSub).not.toHaveBeenCalled();
      expect(mockLoggerWarn).toHaveBeenCalledWith(expect.objectContaining({ subscriptionId: "sub_test_456" }));
    });
  });

  test("customer.subscription.updated with cancel_at_period_end writes cancellation intent", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });

    const payload = {
      id: "evt_test_sub_cancel_intent",
      type: "customer.subscription.updated",
      data: {
        object: { id: "sub_test_456", status: "active", cancel_at_period_end: true },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledWith("hashed_sub_value", "resident-pro", {
      subscriptionStatus: "active",
      cancelAtPeriodEnd: true,
    });
    expect(mockUpdateSubscription).toHaveBeenCalledWith(
      "stripe#sub_test_456",
      {
        status: "active",
        cancelAtPeriodEnd: true,
      },
      { test: false },
    );
  });

  describe("a cancellation that Stripe schedules with cancel_at", () => {
    const periodEnd = Math.floor(Date.now() / 1000) + 20 * 24 * 60 * 60;
    const subscriptionEvent = (fields) => {
      const payload = {
        id: `evt_cancel_at_${Math.random()}`,
        type: "customer.subscription.updated",
        data: {
          object: {
            id: "sub_test_456",
            status: "active",
            cancel_at_period_end: false,
            items: { data: [{ current_period_start: periodEnd - 30 * 24 * 60 * 60, current_period_end: periodEnd }] },
            ...fields,
          },
        },
      };
      mockWebhooksConstructEvent.mockReturnValue(payload);
      return buildWebhookEvent(payload);
    };

    beforeEach(() => {
      mockGetSubscription.mockResolvedValue({
        pk: "stripe#sub_test_456",
        hashedSub: "hashed_sub_value",
        bundleId: "resident-pro",
        currentPeriodEnd: new Date(periodEnd * 1000).toISOString(),
      });
    });

    test("cancel_at equal to the period end sets cancelAtPeriodEnd on the bundle and the record and publishes the event once", async () => {
      await ingestHandler(subscriptionEvent({ cancel_at: periodEnd }));

      expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledWith("hashed_sub_value", "resident-pro", {
        subscriptionStatus: "active",
        cancelAtPeriodEnd: true,
      });
      expect(mockUpdateSubscription).toHaveBeenCalledWith(
        "stripe#sub_test_456",
        { status: "active", cancelAtPeriodEnd: true },
        { test: false },
      );
      expect(activityEventsNamed("subscription-cancellation-scheduled")).toHaveLength(1);
    });

    test("clearing cancel_at clears cancelAtPeriodEnd and publishes nothing", async () => {
      await ingestHandler(subscriptionEvent({ cancel_at: null }));

      expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledWith("hashed_sub_value", "resident-pro", {
        subscriptionStatus: "active",
        cancelAtPeriodEnd: false,
      });
      expect(activityEventsNamed("subscription-cancellation-scheduled")).toHaveLength(0);
    });

    test("cancel_at after the period end is stored as no cancellation at this period end", async () => {
      await ingestHandler(subscriptionEvent({ cancel_at: periodEnd + 40 * 24 * 60 * 60 }));

      expect(mockUpdateSubscription).toHaveBeenCalledWith(
        "stripe#sub_test_456",
        { status: "active", cancelAtPeriodEnd: false },
        { test: false },
      );
      expect(activityEventsNamed("subscription-cancellation-scheduled")).toHaveLength(0);
    });

    test("cancel_at_period_end true still schedules the cancellation", async () => {
      await ingestHandler(subscriptionEvent({ cancel_at_period_end: true }));

      expect(mockUpdateSubscription).toHaveBeenCalledWith(
        "stripe#sub_test_456",
        { status: "active", cancelAtPeriodEnd: true },
        { test: false },
      );
      expect(activityEventsNamed("subscription-cancellation-scheduled")).toHaveLength(1);
    });
  });

  test("charge.refunded returns 200 and logs", async () => {
    const payload = {
      id: "evt_test_refund",
      type: "charge.refunded",
      data: {
        object: { id: "ch_test_refund_123" },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    expect(mockPutBundleByHashedSub).not.toHaveBeenCalled();
    expect(mockReverseCommissionForCharge).toHaveBeenCalledWith("ch_test_refund_123", "refund");
  });

  test("charge.refunded names the payment intent and whether the refund is in full", async () => {
    const payload = {
      id: "evt_test_refund_full",
      type: "charge.refunded",
      data: { object: { id: "ch_test_refund_full", payment_intent: "pi_refunded", refunded: true } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    expect(activityEventsNamed("charge-refunded")[0]).toMatchObject({
      chargeId: "ch_test_refund_full",
      paymentIntentId: "pi_refunded",
      fullyRefunded: true,
    });
  });

  test("charge.refunded returns 200 when the commission reversal throws", async () => {
    mockReverseCommissionForCharge.mockRejectedValue(new Error("ledger down"));
    const payload = { id: "evt_test_refund_fail", type: "charge.refunded", data: { object: { id: "ch_test_refund_123" } } };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockLoggerError).toHaveBeenCalledWith(expect.objectContaining({ message: "Commission reversal failed" }));
  });

  test("charge.dispute.created flags subscription and bundle records", async () => {
    // The chain: dispute -> charge -> payment_intent -> invoice payment -> invoice -> subscription
    mockChargesRetrieve.mockResolvedValue({
      id: "ch_test_dispute_123",
      billing_details: { email: "disputed@example.com" },
      payment_intent: "pi_test_dispute",
    });
    mockInvoicePaymentsList.mockResolvedValue({ data: [{ invoice: "in_test_dispute" }] });
    mockInvoicesRetrieve.mockResolvedValue({
      id: "in_test_dispute",
      parent: { subscription_details: { subscription: "sub_test_dispute_456" } },
    });
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_dispute_456",
      hashedSub: "hashed_sub_dispute",
      bundleId: "resident-pro",
    });

    const payload = {
      id: "evt_test_dispute",
      type: "charge.dispute.created",
      data: {
        object: { id: "dp_test_dispute_789", charge: "ch_test_dispute_123" },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);

    // Verify subscription record was flagged
    expect(mockUpdateSubscription).toHaveBeenCalledWith(
      "stripe#sub_test_dispute_456",
      {
        disputed: true,
        disputeId: "dp_test_dispute_789",
      },
      { test: false },
    );

    // Verify bundle record was flagged
    expect(mockUpdateBundleSubscriptionFields).toHaveBeenCalledWith("hashed_sub_dispute", "resident-pro", {
      disputed: true,
    });

    // Verify dispute was auto-accepted (no-quibble policy)
    expect(mockDisputesClose).toHaveBeenCalledWith("dp_test_dispute_789");
  });

  test("charge.dispute.created reverses the commission on the disputed charge", async () => {
    mockChargesRetrieve.mockResolvedValue({
      id: "ch_test_dispute_123",
      billing_details: { email: "d@example.com" },
      payment_intent: "pi_test_dispute",
    });
    mockInvoicePaymentsList.mockResolvedValue({ data: [{ invoice: "in_test_dispute" }] });
    mockInvoicesRetrieve.mockResolvedValue({
      id: "in_test_dispute",
      parent: { subscription_details: { subscription: "sub_test_dispute_456" } },
    });
    mockGetSubscription.mockResolvedValue(null);
    const payload = {
      id: "evt_test_dispute_commission",
      type: "charge.dispute.created",
      data: { object: { id: "dp_test_dispute_789", charge: "ch_test_dispute_123" } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockReverseCommissionForCharge).toHaveBeenCalledWith("ch_test_dispute_123", "dispute");
  });

  test("charge.dispute.created handles gracefully when no subscription record found", async () => {
    mockChargesRetrieve.mockResolvedValue({
      id: "ch_test_dispute_no_sub",
      billing_details: { email: "nosub@example.com" },
      payment_intent: "pi_test_no_sub",
    });
    mockInvoicePaymentsList.mockResolvedValue({ data: [{ invoice: "in_test_no_sub" }] });
    mockInvoicesRetrieve.mockResolvedValue({
      id: "in_test_no_sub",
      parent: { subscription_details: { subscription: "sub_test_not_found" } },
    });
    mockGetSubscription.mockResolvedValue(null);

    const payload = {
      id: "evt_test_dispute_no_sub",
      type: "charge.dispute.created",
      data: {
        object: { id: "dp_test_no_sub", charge: "ch_test_dispute_no_sub" },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
    // Should not attempt to update subscription or bundle
    expect(mockUpdateSubscription).not.toHaveBeenCalled();
    expect(mockUpdateBundleSubscriptionFields).not.toHaveBeenCalled();
  });

  test("charge.dispute.closed returns 200 and logs", async () => {
    const payload = {
      id: "evt_test_dispute_closed",
      type: "charge.dispute.closed",
      data: {
        object: { id: "dp_test_closed_123", status: "lost", reason: "product_not_received" },
      },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(200);
  });

  describe("disputes and early fraud warnings on a filing fee or a subscription", () => {
    const FEE_SESSION = {
      id: "cs_fee_1",
      mode: "payment",
      customer_details: { email: "owner@example.co.uk" },
      metadata: { hashedSub: "hashed_fee_owner", activityId: "file-confirmation-statement", subjectKey: "00000007#2026-06-01" },
    };
    const ACCEPTED_FEE_CHARGE = {
      activityId: "file-confirmation-statement",
      subjectKey: "00000007#2026-06-01",
      status: "used",
      amount: 6135,
      currency: "gbp",
      acceptedAt: "2026-06-03T10:15:00.000Z",
      submissionNumber: "000123",
    };

    async function deliver(type, object) {
      const payload = { id: `evt_${object.id}`, type, livemode: false, data: { object } };
      mockWebhooksConstructEvent.mockReturnValue(payload);
      return ingestHandler(buildWebhookEvent(payload));
    }

    function heldWith(holdId, reason) {
      expect(mockPutAccountHoldIfAbsent).toHaveBeenCalledWith(expect.any(String), holdId, expect.objectContaining({ reason }));
    }

    test("a dispute of a fee whose filing Companies House accepted is contested with the evidence, and holds the account", async () => {
      mockCheckoutSessionsList.mockResolvedValue({ data: [FEE_SESSION] });
      mockGetActivityCharge.mockResolvedValue(ACCEPTED_FEE_CHARGE);

      const result = await deliver("charge.dispute.created", {
        id: "dp_fee_1",
        charge: "ch_fee_1",
        payment_intent: "pi_fee_1",
        amount: 6135,
      });

      expect(result.statusCode).toBe(200);
      expect(mockCheckoutSessionsList).toHaveBeenCalledWith({ payment_intent: "pi_fee_1", limit: 1 });
      expect(mockGetActivityCharge).toHaveBeenCalledWith("hashed_fee_owner", "charge#file-confirmation-statement#00000007#2026-06-01");
      const [disputeId, update] = mockDisputesUpdate.mock.calls[0];
      expect(disputeId).toBe("dp_fee_1");
      expect(update.submit).toBe(true);
      expect(update.evidence).toMatchObject({ customer_email_address: "owner@example.co.uk", service_date: "2026-06-03" });
      expect(update.evidence.uncategorized_text).toContain("Companies House submission number: 000123");
      expect(mockDisputesClose).not.toHaveBeenCalled();
      expect(mockMarkActivityChargeDisputed).not.toHaveBeenCalled();
      expect(mockPutAccountHoldIfAbsent).toHaveBeenCalledWith(
        "hashed_fee_owner",
        "dp_fee_1",
        expect.objectContaining({ reason: "dispute" }),
      );
      expect(activityEventsNamed("fee-dispute-contested")[0]).toMatchObject({ hashedSub: "hashed_fee_owner", holdId: "dp_fee_1" });
      expect(activityEventsNamed("account-held")[0]).toMatchObject({ hashedSub: "hashed_fee_owner", holdId: "dp_fee_1" });
    });

    test("each dispute asks for a fee-dispute notice, one Stripe could not tie to an account included", async () => {
      mockCheckoutSessionsList.mockResolvedValue({ data: [FEE_SESSION] });
      mockGetActivityCharge.mockResolvedValue(ACCEPTED_FEE_CHARGE);
      await deliver("charge.dispute.created", { id: "dp_fee_9", charge: "ch_fee_9", payment_intent: "pi_fee_9", amount: 6135 });

      mockCheckoutSessionsList.mockResolvedValue({ data: [] });
      await deliver("charge.dispute.created", { id: "dp_unknown", charge: "ch_unknown", payment_intent: "pi_unknown", amount: 999 });

      const notices = mockRequestCustomerEmail.mock.calls.map(([request]) => request).filter((request) => request.kind === "fee-dispute");
      expect(notices).toEqual([
        {
          kind: "fee-dispute",
          hashedSub: "hashed_fee_owner",
          synthetic: true,
          data: {
            disputeId: "dp_fee_9",
            paymentKind: "fee",
            outcome: "contested",
            activityId: "file-confirmation-statement",
            amountPence: 6135,
          },
        },
        expect.objectContaining({
          hashedSub: "unresolved",
          data: expect.objectContaining({ disputeId: "dp_unknown", outcome: "accepted" }),
        }),
      ]);
    });

    test("a live dispute of a test account's fee sends its notice to the test sink", async () => {
      mockCheckoutSessionsList.mockResolvedValue({
        data: [{ ...FEE_SESSION, customer_details: { email: "synthetic-local@test.diyaccounting.co.uk" } }],
      });
      mockGetActivityCharge.mockResolvedValue({ ...ACCEPTED_FEE_CHARGE, status: "paid", acceptedAt: undefined });
      const payload = {
        id: "evt_dp_live",
        type: "charge.dispute.created",
        livemode: true,
        data: { object: { id: "dp_live", charge: "ch_live", payment_intent: "pi_live", amount: 6135 } },
      };
      mockWebhooksConstructEvent.mockReturnValue(payload);

      await ingestHandler(buildWebhookEvent(payload));

      const notice = mockRequestCustomerEmail.mock.calls.map(([request]) => request).find((request) => request.kind === "fee-dispute");
      expect(notice.synthetic).toBe(true);
    });

    test("an early fraud warning asks for an early-fraud-warning notice", async () => {
      mockCheckoutSessionsList.mockResolvedValue({ data: [FEE_SESSION] });

      await deliver("radar.early_fraud_warning.created", {
        id: "issfr_9",
        charge: "ch_fee_9",
        payment_intent: "pi_fee_9",
        fraud_type: "misc",
      });

      expect(mockRequestCustomerEmail).toHaveBeenCalledWith({
        kind: "early-fraud-warning",
        hashedSub: "hashed_fee_owner",
        synthetic: true,
        data: { chargeId: "ch_fee_9", fraudType: "misc", paymentKind: "fee" },
      });
    });

    test("a dispute of a fee whose filing was not accepted is accepted, its charge disputed, and the account held", async () => {
      mockCheckoutSessionsList.mockResolvedValue({ data: [FEE_SESSION] });
      mockGetActivityCharge.mockResolvedValue({ ...ACCEPTED_FEE_CHARGE, status: "paid", acceptedAt: undefined });

      await deliver("charge.dispute.created", { id: "dp_fee_2", charge: "ch_fee_2", payment_intent: "pi_fee_2" });

      expect(mockDisputesClose).toHaveBeenCalledWith("dp_fee_2");
      expect(mockDisputesUpdate).not.toHaveBeenCalled();
      expect(mockMarkActivityChargeDisputed).toHaveBeenCalledWith(
        "hashed_fee_owner",
        "charge#file-confirmation-statement#00000007#2026-06-01",
        "dp_fee_2",
      );
      heldWith("dp_fee_2", "dispute");
    });

    test("a dispute of a subscription payment is accepted and holds the subscriber's account", async () => {
      mockInvoicePaymentsList.mockResolvedValue({ data: [{ invoice: "in_sub_1" }] });
      mockInvoicesRetrieve.mockResolvedValue({ id: "in_sub_1", parent: { subscription_details: { subscription: "sub_1" } } });
      mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_1", hashedSub: "hashed_subscriber", bundleId: "resident-pro" });

      await deliver("charge.dispute.created", { id: "dp_sub_1", charge: "ch_sub_1", payment_intent: "pi_sub_1" });

      expect(mockInvoicePaymentsList).toHaveBeenCalledWith({ payment: { type: "payment_intent", payment_intent: "pi_sub_1" }, limit: 1 });
      expect(mockDisputesClose).toHaveBeenCalledWith("dp_sub_1");
      expect(mockDisputesUpdate).not.toHaveBeenCalled();
      expect(mockPutAccountHoldIfAbsent).toHaveBeenCalledWith(
        "hashed_subscriber",
        "dp_sub_1",
        expect.objectContaining({ reason: "dispute" }),
      );
    });

    test("a subscription dispute that arrives before its record is written finds the account in the invoice's metadata", async () => {
      mockInvoicePaymentsList.mockResolvedValue({ data: [{ invoice: "in_sub_2" }] });
      mockInvoicesRetrieve.mockResolvedValue({
        id: "in_sub_2",
        parent: { subscription_details: { subscription: "sub_2", metadata: { hashedSub: "hashed_new_subscriber" } } },
      });
      mockGetSubscription.mockResolvedValue(null);

      await deliver("charge.dispute.created", { id: "dp_sub_2", charge: "ch_sub_2", payment_intent: "pi_sub_2" });

      expect(mockUpdateSubscription).not.toHaveBeenCalled();
      expect(mockPutAccountHoldIfAbsent).toHaveBeenCalledWith(
        "hashed_new_subscriber",
        "dp_sub_2",
        expect.objectContaining({ reason: "dispute" }),
      );
      expect(activityEventsNamed("dispute-created")[0]).toMatchObject({ hashedSub: "hashed_new_subscriber", kind: "subscription" });
    });

    test("an early fraud warning holds the account, refunds nothing and closes no dispute", async () => {
      mockCheckoutSessionsList.mockResolvedValue({ data: [FEE_SESSION] });

      const result = await deliver("radar.early_fraud_warning.created", {
        id: "issfr_1",
        object: "radar.early_fraud_warning",
        charge: "ch_fee_3",
        payment_intent: "pi_fee_3",
        fraud_type: "unauthorized_use_of_card",
        actionable: true,
      });

      expect(result.statusCode).toBe(200);
      expect(mockPutAccountHoldIfAbsent).toHaveBeenCalledWith(
        "hashed_fee_owner",
        "issfr_1",
        expect.objectContaining({ reason: "early-fraud-warning", chargeId: "ch_fee_3" }),
      );
      expect(mockDisputesClose).not.toHaveBeenCalled();
      expect(mockMarkActivityChargeDisputed).not.toHaveBeenCalled();
      expect(activityEventsNamed("early-fraud-warning")[0]).toMatchObject({ hashedSub: "hashed_fee_owner", holdId: "issfr_1" });
    });

    test("a warning with no payment intent is resolved through its charge", async () => {
      mockChargesRetrieve.mockResolvedValue({ id: "ch_fee_4", payment_intent: "pi_fee_4" });
      mockCheckoutSessionsList.mockResolvedValue({ data: [FEE_SESSION] });

      await deliver("radar.early_fraud_warning.created", { id: "issfr_2", charge: "ch_fee_4", fraud_type: "misc" });

      expect(mockCheckoutSessionsList).toHaveBeenCalledWith({ payment_intent: "pi_fee_4", limit: 1 });
      heldWith("issfr_2", "early-fraud-warning");
    });

    test.each([["won"], ["warning_closed"]])("a dispute closed %s clears that dispute's hold", async (status) => {
      mockCheckoutSessionsList.mockResolvedValue({ data: [FEE_SESSION] });

      await deliver("charge.dispute.closed", { id: "dp_fee_1", charge: "ch_fee_1", payment_intent: "pi_fee_1", status });

      expect(mockDeleteAccountHold).toHaveBeenCalledWith("hashed_fee_owner", "dp_fee_1");
      expect(activityEventsNamed("account-hold-cleared")[0]).toMatchObject({ hashedSub: "hashed_fee_owner", holdId: "dp_fee_1" });
    });

    test("a dispute the customer won keeps the hold for the operator to lift", async () => {
      mockCheckoutSessionsList.mockResolvedValue({ data: [FEE_SESSION] });

      await deliver("charge.dispute.closed", { id: "dp_fee_1", charge: "ch_fee_1", payment_intent: "pi_fee_1", status: "lost" });

      expect(mockDeleteAccountHold).not.toHaveBeenCalled();
      expect(mockCheckoutSessionsList).not.toHaveBeenCalled();
    });

    test("a redelivered dispute keeps the first hold, submits the evidence once and answers 200 both times", async () => {
      mockCheckoutSessionsList.mockResolvedValue({ data: [FEE_SESSION] });
      mockGetActivityCharge.mockResolvedValue(ACCEPTED_FEE_CHARGE);
      mockPutAccountHoldIfAbsent.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      mockDisputesRetrieve
        .mockResolvedValueOnce({ status: "needs_response", evidence_details: { submission_count: 0 } })
        .mockResolvedValueOnce({ status: "under_review", evidence_details: { submission_count: 1 } });

      const first = await deliver("charge.dispute.created", { id: "dp_fee_5", charge: "ch_fee_5", payment_intent: "pi_fee_5" });
      const second = await deliver("charge.dispute.created", { id: "dp_fee_5", charge: "ch_fee_5", payment_intent: "pi_fee_5" });

      expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
      expect(mockDisputesRetrieve).toHaveBeenCalledWith("dp_fee_5");
      expect(activityEventsNamed("account-held")).toHaveLength(1);
      expect(mockDisputesUpdate).toHaveBeenCalledTimes(1);
      expect(activityEventsNamed("fee-dispute-contested")).toHaveLength(1);
      expect(activityEventsNamed("dispute-created").map((event) => event.outcome)).toEqual(["contested", "contested"]);
      expect(mockReverseCommissionForCharge).toHaveBeenCalledTimes(2);
    });

    test("a won dispute whose hold was never written publishes no account-hold-cleared", async () => {
      mockCheckoutSessionsList.mockResolvedValue({ data: [FEE_SESSION] });
      mockDeleteAccountHold.mockResolvedValue(false);

      const result = await deliver("charge.dispute.closed", {
        id: "dp_fee_6",
        charge: "ch_fee_6",
        payment_intent: "pi_fee_6",
        status: "won",
      });

      expect(result.statusCode).toBe(200);
      expect(mockDeleteAccountHold).toHaveBeenCalledWith("hashed_fee_owner", "dp_fee_6");
      expect(activityEventsNamed("account-hold-cleared")).toHaveLength(0);
      expect(activityEventsNamed("dispute-closed")).toHaveLength(1);
    });
  });

  test("checkout records the period carried on the subscription item", async () => {
    mockSubscriptionsRetrieve.mockResolvedValue({
      id: "sub_test_456",
      status: "active",
      items: { data: [{ id: "si_1", current_period_start: 1787400000, current_period_end: 1790000000 }] },
    });

    const payload = buildCheckoutSessionPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const [, bundle] = mockPutBundleByHashedSub.mock.calls[0];
    expect(bundle.currentPeriodEnd).toBe(new Date(1790000000 * 1000).toISOString());
    expect(bundle.expiry).toBe(new Date(1790000000 * 1000).toISOString());
    const [subscriptionRecord] = mockPutSubscription.mock.calls[0];
    expect(subscriptionRecord.currentPeriodStart).toBe(new Date(1787400000 * 1000).toISOString());
    expect(subscriptionRecord.currentPeriodEnd).toBe(new Date(1790000000 * 1000).toISOString());
  });

  test("sets currentPeriodEnd from Stripe subscription when available", async () => {
    const periodEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
    mockSubscriptionsRetrieve.mockResolvedValue({
      id: "sub_test_456",
      status: "active",
      current_period_start: Math.floor(Date.now() / 1000),
      current_period_end: periodEnd,
    });

    const payload = buildCheckoutSessionPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const event = buildWebhookEvent(payload);
    await ingestHandler(event);

    const [, bundle] = mockPutBundleByHashedSub.mock.calls[0];
    expect(bundle.currentPeriodEnd).toBe(new Date(periodEnd * 1000).toISOString());
    expect(bundle.expiry).toBe(new Date(periodEnd * 1000).toISOString());
  });

  // ---------------------------------------------------------------------------
  // Activity events carry the pre-hashed sub from Stripe metadata/subscription
  // records — the webhook never sees the raw Cognito sub, so it can't pass a
  // `userSub` for activityAlert.js to hash; it must pass the already-hashed
  // value straight through in `detail`.
  // ---------------------------------------------------------------------------

  test("checkout.session.completed publishes subscription-activated with hashedSub in detail", async () => {
    const payload = buildCheckoutSessionPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const events = activityEventsNamed("subscription-activated");
    expect(events).toHaveLength(1);
    expect(events[0].hashedSub).toBe("hashed_sub_value");
  });

  test("checkout.session.completed classifies actor from the customer's email and stores it on the subscription record", async () => {
    const payload = buildCheckoutSessionPayload({ customer_email: "real.customer@example.com" });
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const events = activityEventsNamed("subscription-activated");
    expect(events[0].actor).toBe("customer");
    const [subscriptionRecord] = mockPutSubscription.mock.calls[0];
    expect(subscriptionRecord.actor).toBe("customer");
    const [, bundleRecord] = mockPutBundleByHashedSub.mock.calls[0];
    expect(bundleRecord.actor).toBe("customer");
  });

  test("checkout.session.completed classifies actor as test-user for a synthetic lane's email", async () => {
    const payload = buildCheckoutSessionPayload({ customer_email: "synthetic-local@test.diyaccounting.co.uk" });
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const events = activityEventsNamed("subscription-activated");
    expect(events[0].actor).toBe("test-user");
    const [subscriptionRecord] = mockPutSubscription.mock.calls[0];
    expect(subscriptionRecord.actor).toBe("test-user");
    const [, bundleRecord] = mockPutBundleByHashedSub.mock.calls[0];
    expect(bundleRecord.actor).toBe("test-user");
  });

  describe("the actor that the webhook's Stripe calls record", () => {
    const actorsAtSubscriptionRetrieve = () => {
      const actors = [];
      mockSubscriptionsRetrieve.mockImplementation(async (id) => {
        actors.push(callActorClass());
        return { id, status: "active", current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 };
      });
      return actors;
    };

    test.each([
      ["synthetic-local@test.diyaccounting.co.uk", "test-user"],
      ["real.customer@example.com", "customer"],
    ])("checkout.session.completed for %s records its Stripe call as %s", async (email, actor) => {
      const actors = actorsAtSubscriptionRetrieve();
      const payload = buildCheckoutSessionPayload({ customer_email: email });
      mockWebhooksConstructEvent.mockReturnValue(payload);

      await ingestHandler(buildWebhookEvent(payload));

      expect(actors).toEqual([actor]);
    });

    test.each([
      ["test-user", true, "test-user"],
      ["customer", false, "customer"],
    ])(
      "invoice.paid for a subscription whose record holds %s records its Stripe call by the record",
      async (recordActor, livemode, actor) => {
        const actors = actorsAtSubscriptionRetrieve();
        mockGetSubscription.mockResolvedValue({
          pk: "stripe#sub_test_456",
          hashedSub: "hashed_sub_value",
          bundleId: "resident-pro",
          actor: recordActor,
        });
        const payload = {
          id: "evt_test_invoice_call_actor",
          type: "invoice.paid",
          livemode,
          data: { object: { id: "in_test_call_actor", parent: { subscription_details: { subscription: "sub_test_456" } } } },
        };
        mockWebhooksConstructEvent.mockReturnValue(payload);

        await ingestHandler(buildWebhookEvent(payload));

        expect(actors).toEqual([actor]);
      },
    );
  });

  test("invoice.paid publishes subscription-renewed with hashedSub in detail", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });
    const payload = {
      id: "evt_test_invoice_activity",
      type: "invoice.paid",
      data: { object: { id: "in_test_activity", parent: { subscription_details: { subscription: "sub_test_456" } } } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const events = activityEventsNamed("subscription-renewed");
    expect(events).toHaveLength(1);
    expect(events[0].hashedSub).toBe("hashed_sub_value");
  });

  test("invoice.paid carries the subscription record's own actor into subscription-renewed", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
      actor: "test-user",
    });
    const payload = {
      id: "evt_test_invoice_renewal_actor",
      type: "invoice.paid",
      data: { object: { id: "in_test_activity", parent: { subscription_details: { subscription: "sub_test_456" } } } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const events = activityEventsNamed("subscription-renewed");
    expect(events[0].actor).toBe("test-user");
  });

  test("invoice.paid falls back to the Stripe test/live mode flag when the subscription record predates the actor field", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });
    const payload = {
      id: "evt_test_invoice_legacy_actor",
      livemode: true,
      type: "invoice.paid",
      data: { object: { id: "in_test_activity", parent: { subscription_details: { subscription: "sub_test_456" } } } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const events = activityEventsNamed("subscription-renewed");
    expect(events[0].actor).toBe("customer");
  });

  test("customer.subscription.updated with cancel_at_period_end publishes cancellation-scheduled with hashedSub in detail", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });
    const payload = {
      id: "evt_test_sub_cancel_activity",
      type: "customer.subscription.updated",
      data: { object: { id: "sub_test_456", status: "active", cancel_at_period_end: true } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const events = activityEventsNamed("subscription-cancellation-scheduled");
    expect(events).toHaveLength(1);
    expect(events[0].hashedSub).toBe("hashed_sub_value");
  });

  test("customer.subscription.deleted publishes subscription-canceled with hashedSub in detail", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });
    const payload = {
      id: "evt_test_sub_delete_activity",
      type: "customer.subscription.deleted",
      data: { object: { id: "sub_test_456", ended_at: 1_700_000_000 } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const events = activityEventsNamed("subscription-canceled");
    expect(events).toHaveLength(1);
    expect(events[0].hashedSub).toBe("hashed_sub_value");
  });

  test("invoice.payment_failed publishes payment-failed with hashedSub in detail", async () => {
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_456",
      hashedSub: "hashed_sub_value",
      bundleId: "resident-pro",
    });
    const payload = {
      id: "evt_test_payment_failed_activity",
      type: "invoice.payment_failed",
      data: { object: { id: "in_test_fail_activity", parent: { subscription_details: { subscription: "sub_test_456" } } } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const events = activityEventsNamed("payment-failed");
    expect(events).toHaveLength(1);
    expect(events[0].hashedSub).toBe("hashed_sub_value");
  });

  test("charge.dispute.created publishes dispute-created with hashedSub in detail when a subscription is resolved", async () => {
    mockChargesRetrieve.mockResolvedValue({
      id: "ch_test_dispute_activity",
      billing_details: { email: "disputed@example.com" },
      payment_intent: "pi_test_dispute_activity",
    });
    mockInvoicePaymentsList.mockResolvedValue({ data: [{ invoice: "in_test_dispute_activity" }] });
    mockInvoicesRetrieve.mockResolvedValue({
      id: "in_test_dispute_activity",
      parent: { subscription_details: { subscription: "sub_test_dispute_activity" } },
    });
    mockGetSubscription.mockResolvedValue({
      pk: "stripe#sub_test_dispute_activity",
      hashedSub: "hashed_sub_dispute",
      bundleId: "resident-pro",
    });

    const payload = {
      id: "evt_test_dispute_activity",
      type: "charge.dispute.created",
      data: { object: { id: "dp_test_dispute_activity", charge: "ch_test_dispute_activity" } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const events = activityEventsNamed("dispute-created");
    expect(events).toHaveLength(1);
    expect(events[0].hashedSub).toBe("hashed_sub_dispute");
  });

  test("charge.dispute.created omits hashedSub when no subscription can be resolved", async () => {
    mockChargesRetrieve.mockResolvedValue({
      id: "ch_test_dispute_no_sub_activity",
      billing_details: { email: "nosub@example.com" },
      payment_intent: "pi_test_no_sub_activity",
    });
    mockInvoicePaymentsList.mockResolvedValue({ data: [{ invoice: "in_test_no_sub_activity" }] });
    mockInvoicesRetrieve.mockResolvedValue({
      id: "in_test_no_sub_activity",
      parent: { subscription_details: { subscription: "sub_test_not_found_activity" } },
    });
    mockGetSubscription.mockResolvedValue(null);

    const payload = {
      id: "evt_test_dispute_no_sub_activity",
      type: "charge.dispute.created",
      data: { object: { id: "dp_test_no_sub_activity", charge: "ch_test_dispute_no_sub_activity" } },
    };
    mockWebhooksConstructEvent.mockReturnValue(payload);

    await ingestHandler(buildWebhookEvent(payload));

    const events = activityEventsNamed("dispute-created");
    expect(events).toHaveLength(1);
    expect(events[0].hashedSub).toBeNull();
  });

  test("returns 200 and records a paid activity charge on checkout.session.completed in payment mode", async () => {
    const payload = buildActivityChargeSessionPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockPutActivityChargeIfAbsent).toHaveBeenCalledTimes(1);
    const [hashedSub, chargeKey, charge] = mockPutActivityChargeIfAbsent.mock.calls[0];
    expect(hashedSub).toBe("hashed_sub_value");
    expect(chargeKey).toBe("charge#file-confirmation-statement#00000007#2026-01-01");
    expect(charge.status).toBe("paid");
    expect(charge.stripeSessionId).toBe("cs_test_activity_charge");
    expect(charge.stripePaymentIntentId).toBe("pi_test_activity_charge");
    expect(charge.amount).toBe(6135);
    expect(charge.currency).toBe("gbp");

    // A payment-mode session never grants a bundle - that is handleCheckoutComplete's job.
    expect(mockPutBundleByHashedSub).not.toHaveBeenCalled();

    const events = activityEventsNamed("activity-charge-paid");
    expect(events).toHaveLength(1);
    expect(events[0].hashedSub).toBe("hashed_sub_value");
    expect(events[0].activityId).toBe("file-confirmation-statement");
  });

  test("ignores a redelivered event whose session already has its charge recorded", async () => {
    mockGetActivityCharge.mockResolvedValue({ status: "paid", stripeSessionId: "cs_test_activity_charge" });
    const payload = buildActivityChargeSessionPayload();
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockPutActivityChargeIfAbsent).not.toHaveBeenCalled();
    expect(mockRefundsCreate).not.toHaveBeenCalled();
    expect(mockPaymentIntentsRetrieve).not.toHaveBeenCalled();
  });

  describe("a filing fee payment's checks", () => {
    // The fee charge Stripe shows on the PaymentIntent.
    function feeCharge(overrides = {}) {
      mockPaymentIntentsRetrieve.mockResolvedValue({
        id: "pi_test_activity_charge",
        latest_charge: {
          id: "ch_fee_1",
          refunded: false,
          disputed: false,
          outcome: { risk_level: "normal" },
          payment_method_details: { card: { fingerprint: "fp_fee" } },
          ...overrides,
        },
      });
    }

    // A test-mode event unless the session says it is live, as Stripe sends both flags.
    async function deliver(overrides = {}) {
      const payload = { ...buildActivityChargeSessionPayload(overrides), livemode: overrides.livemode === true };
      mockWebhooksConstructEvent.mockReturnValue(payload);
      return ingestHandler(buildWebhookEvent(payload));
    }

    function refusedRecord() {
      return mockPutActivityChargeIfAbsent.mock.calls.map(([, , charge]) => charge).find((charge) => charge.refusedCode);
    }

    beforeEach(() => feeCharge());

    test("reads the PaymentIntent with its latest charge, in the event's mode", async () => {
      await deliver();

      expect(mockPaymentIntentsRetrieve).toHaveBeenCalledWith("pi_test_activity_charge", { expand: ["latest_charge"] });
    });

    test("an elevated risk score holds the account under the charge's id and refunds the payment", async () => {
      feeCharge({ outcome: { risk_level: "elevated" } });

      const result = await deliver();

      expect(result.statusCode).toBe(200);
      expect(mockPutAccountHoldIfAbsent).toHaveBeenCalledWith(
        "hashed_sub_value",
        "ch_fee_1",
        expect.objectContaining({ chargeId: "ch_fee_1" }),
      );
      expect(mockRefundsCreate).toHaveBeenCalledWith(
        {
          payment_intent: "pi_test_activity_charge",
          metadata: { activityId: "file-confirmation-statement", subjectKey: "00000007#2026-01-01" },
        },
        { idempotencyKey: "refund-pi_test_activity_charge" },
      );
      expect(refusedRecord()).toMatchObject({ status: "refunded", refusedCode: "fee-account-held", stripeRefundId: "re_refused_1" });
      expect(mockFeeGate).not.toHaveBeenCalled();
      const refused = activityEventsNamed("fee-refused");
      expect(refused).toHaveLength(1);
      expect(refused[0]).toMatchObject({ refusedCode: "fee-account-held", amountPence: 6135 });
      expect(activityEventsNamed("activity-charge-paid")).toHaveLength(0);
    });

    test("an unseasoned subscriber paying with a card other than the subscription's is refused", async () => {
      mockSubscriptionStanding.mockReturnValue({ subscribed: true, seasoned: false, bundle: {}, subscriptionId: "sub_test_456" });
      mockSubscriptionsRetrieve.mockResolvedValue({
        id: "sub_test_456",
        default_payment_method: { card: { fingerprint: "fp_subscription" } },
      });

      await deliver();

      expect(mockSubscriptionsRetrieve).toHaveBeenCalledWith("sub_test_456", { expand: ["default_payment_method"] });
      expect(refusedRecord()).toMatchObject({ status: "refunded", refusedCode: "fee-card-not-subscription" });
      expect(mockRefundsCreate).toHaveBeenCalledTimes(1);
    });

    test("an unseasoned subscriber whose subscription's payment method has no card fingerprint is refused", async () => {
      mockSubscriptionStanding.mockReturnValue({ subscribed: true, seasoned: false, bundle: {}, subscriptionId: "sub_test_456" });
      mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_test_456", default_payment_method: null });

      await deliver();

      expect(refusedRecord().refusedCode).toBe("fee-card-not-subscription");
    });

    test("in live mode, a card another account's subscription paid with is refused", async () => {
      mockQuerySubscriptionIdsForCard.mockResolvedValue(["sub_other"]);
      mockGetSubscription.mockImplementation(async (pk) => (pk === "stripe#sub_other" ? { hashedSub: "other_hashed_sub" } : null));

      await deliver({ livemode: true });

      expect(mockQuerySubscriptionIdsForCard).toHaveBeenCalledWith("fp_fee");
      expect(refusedRecord().refusedCode).toBe("fee-card-other-account");
    });

    test("in test mode the card index is not read, because Stripe's test cards share fingerprints", async () => {
      await deliver();

      expect(mockQuerySubscriptionIdsForCard).not.toHaveBeenCalled();
      expect(mockPutCardIndexEntry).not.toHaveBeenCalled();
    });

    test("the gate run again with this payment refuses a cap reached after the checkout opened", async () => {
      mockFeeGate.mockResolvedValue({ allowed: false, code: "fee-subscriber-cap", until: "2026-12-20T00:00:00.000Z" });

      await deliver();

      expect(mockFeeGate).toHaveBeenCalledWith(expect.objectContaining({ hashedSub: "hashed_sub_value", amountPence: 6135 }));
      expect(refusedRecord().refusedCode).toBe("fee-subscriber-cap");
    });

    test("a refused payment Stripe already shows disputed is recorded disputed, and not refunded", async () => {
      feeCharge({ disputed: true });
      mockFeeGate.mockResolvedValue({ allowed: false, code: "fee-account-held", until: null });

      await deliver();

      expect(mockRefundsCreate).not.toHaveBeenCalled();
      expect(refusedRecord()).toMatchObject({ status: "disputed", refusedCode: "fee-account-held" });
      expect(activityEventsNamed("fee-refused")[0].disputed).toBe(true);
    });

    test("a payment Stripe already shows refunded is ignored", async () => {
      feeCharge({ refunded: true });

      await deliver();

      expect(mockPutActivityChargeIfAbsent).not.toHaveBeenCalled();
      expect(mockRefundsCreate).not.toHaveBeenCalled();
    });

    test("a passed payment from an unseasoned subscriber adds to the day total, and in live mode indexes the card", async () => {
      mockSubscriptionStanding.mockReturnValue({ subscribed: true, seasoned: false, bundle: {}, subscriptionId: "sub_test_456" });
      mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_test_456", default_payment_method: { card: { fingerprint: "fp_fee" } } });

      await deliver({ livemode: true });

      expect(mockPutActivityChargeIfAbsent.mock.calls[0][2].status).toBe("paid");
      expect(mockAddUnseasonedDayTotal).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), 6135);
      expect(mockPutCardIndexEntry).toHaveBeenCalledWith("fp_fee", "sub_test_456");
      expect(activityEventsNamed("activity-charge-paid")[0]).toMatchObject({ amountPence: 6135, unseasoned: true });
    });

    test("a passed payment from a seasoned subscriber adds nothing to the day total", async () => {
      await deliver();

      expect(mockAddUnseasonedDayTotal).not.toHaveBeenCalled();
      expect(activityEventsNamed("activity-charge-paid")[0]).toMatchObject({ unseasoned: false });
    });

    function noticesOf(kind) {
      return mockRequestCustomerEmail.mock.calls.map(([request]) => request).filter((request) => request.kind === kind);
    }

    test("a recorded payment asks for a filing-fee-paid notice to the operator", async () => {
      await deliver();

      expect(noticesOf("filing-fee-paid")).toEqual([
        {
          kind: "filing-fee-paid",
          hashedSub: "hashed_sub_value",
          synthetic: true,
          data: { activityId: "file-confirmation-statement", amountPence: 6135, unseasoned: false },
        },
      ]);
      expect(noticesOf("filing-fee-cap")).toEqual([]);
    });

    test("a payment that takes the subscriber's total to the cap asks for a cap notice, and one below it does not", async () => {
      mockQueryChargesCreatedSince.mockResolvedValue([
        { status: "used", amount: 8865 },
        { status: "paid", amount: 6135 },
        { status: "refunded", amount: 6135 },
      ]);

      await deliver();

      expect(mockQueryChargesCreatedSince).toHaveBeenCalledWith("hashed_sub_value", expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/));
      expect(noticesOf("filing-fee-cap")).toEqual([
        expect.objectContaining({
          hashedSub: "hashed_sub_value",
          data: { cap: "subscriber", threshold: 1, totalPence: 15000, capPence: 15000, windowDays: 30 },
        }),
      ]);
      expect(mockQueryUnseasonedDayTotalsSince).not.toHaveBeenCalled();

      mockRequestCustomerEmail.mockClear();
      mockQueryChargesCreatedSince.mockResolvedValue([{ status: "paid", amount: 6135 }]);
      await deliver();
      expect(noticesOf("filing-fee-cap")).toEqual([]);
    });

    test("an unseasoned payment that crosses 80% of the environment cap asks for that notice once", async () => {
      mockSubscriptionStanding.mockReturnValue({ subscribed: true, seasoned: false, bundle: {}, subscriptionId: "sub_test_456" });
      mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_test_456", default_payment_method: { card: { fingerprint: "fp_fee" } } });
      mockQueryChargesCreatedSince.mockResolvedValue([{ status: "paid", amount: 6135 }]);
      mockQueryUnseasonedDayTotalsSince.mockResolvedValue([
        { day: "2026-11-01", pence: 6135 },
        { day: "2026-11-02", pence: 6135 },
      ]);

      await deliver();

      expect(mockQueryUnseasonedDayTotalsSince).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
      expect(noticesOf("filing-fee-cap").map(({ data }) => data)).toEqual([
        { cap: "environment", threshold: 0.8, totalPence: 12270, capPence: 15000, windowDays: 30 },
      ]);
    });

    test("an unseasoned payment that takes the environment total to the cap asks for the cap-reached notice only", async () => {
      mockSubscriptionStanding.mockReturnValue({ subscribed: true, seasoned: false, bundle: {}, subscriptionId: "sub_test_456" });
      mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_test_456", default_payment_method: { card: { fingerprint: "fp_fee" } } });
      mockQueryChargesCreatedSince.mockResolvedValue([{ status: "paid", amount: 2730 }]);
      mockQueryUnseasonedDayTotalsSince.mockResolvedValue([
        { day: "2026-11-01", pence: 12270 },
        { day: "2026-11-02", pence: 2730 },
      ]);

      await deliver({ amount_total: 2730 });

      expect(noticesOf("filing-fee-cap").map(({ data }) => data)).toEqual([
        { cap: "environment", threshold: 1, totalPence: 15000, capPence: 15000, windowDays: 30 },
      ]);
    });

    test("one unseasoned payment that crosses 80% and reaches the environment cap asks for both notices", async () => {
      mockSubscriptionStanding.mockReturnValue({ subscribed: true, seasoned: false, bundle: {}, subscriptionId: "sub_test_456" });
      mockSubscriptionsRetrieve.mockResolvedValue({ id: "sub_test_456", default_payment_method: { card: { fingerprint: "fp_fee" } } });
      mockQueryChargesCreatedSince.mockResolvedValue([{ status: "paid", amount: 6135 }]);
      mockQueryUnseasonedDayTotalsSince.mockResolvedValue([
        { day: "2026-11-01", pence: 8865 },
        { day: "2026-11-02", pence: 6135 },
      ]);

      await deliver();

      expect(noticesOf("filing-fee-cap").map(({ data }) => [data.cap, data.threshold])).toEqual([
        ["environment", 0.8],
        ["environment", 1],
      ]);
    });

    test("a cap check that cannot read its totals answers 200 and tells the operator the caps went unchecked", async () => {
      mockQueryChargesCreatedSince.mockRejectedValue(new Error("throttled"));

      const result = await deliver();

      expect(result.statusCode).toBe(200);
      expect(noticesOf("filing-fee-paid")).toHaveLength(1);
      expect(noticesOf("filing-fee-cap")).toEqual([
        { kind: "filing-fee-cap", hashedSub: "hashed_sub_value", synthetic: true, data: { cap: "unchecked", amountPence: 6135 } },
      ]);
    });

    test("a live payment from a test account sends its notices to the test sink", async () => {
      await deliver({ livemode: true, customer_email: "synthetic-local@test.diyaccounting.co.uk" });

      expect(noticesOf("filing-fee-paid")[0].synthetic).toBe(true);

      mockRequestCustomerEmail.mockClear();
      await deliver({ livemode: true });
      expect(noticesOf("filing-fee-paid")[0].synthetic).toBe(false);
    });

    test("the payment event names the payment intent, so a later full refund takes it out of the panel's totals", async () => {
      await deliver();

      expect(activityEventsNamed("activity-charge-paid")[0]).toMatchObject({ paymentIntentId: "pi_test_activity_charge" });
    });

    test("a second payment for a filing whose first charge is live is refunded as fee-already-paid", async () => {
      mockPutActivityChargeIfAbsent.mockResolvedValue(false);

      await deliver();

      expect(mockPutActivityChargeIfAbsent).toHaveBeenCalledTimes(1);
      expect(mockRefundsCreate).toHaveBeenCalledWith(expect.objectContaining({ payment_intent: "pi_test_activity_charge" }), {
        idempotencyKey: "refund-pi_test_activity_charge",
      });
      expect(activityEventsNamed("fee-refused")[0].refusedCode).toBe("fee-already-paid");
    });

    test("a second payment after a refund is checked and recorded paid over the refunded charge", async () => {
      mockGetActivityCharge.mockResolvedValue({ status: "refunded", stripeSessionId: "cs_first", refusedCode: "fee-cooling-off" });

      await deliver();

      expect(mockPaymentIntentsRetrieve).toHaveBeenCalled();
      expect(mockPutActivityChargeIfAbsent.mock.calls[0][2]).toMatchObject({ status: "paid", stripeSessionId: "cs_test_activity_charge" });
      expect(mockRefundsCreate).not.toHaveBeenCalled();
    });
  });

  test("logs and skips an activity charge session missing required metadata", async () => {
    const payload = buildActivityChargeSessionPayload({ metadata: { hashedSub: "hashed_sub_value" } });
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockPutActivityChargeIfAbsent).not.toHaveBeenCalled();
  });

  test("a payment-mode Payment Link checkout without metadata is logged at info and records no charge", async () => {
    const payload = buildActivityChargeSessionPayload({ metadata: {}, payment_link: "plink_test" });
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockPutActivityChargeIfAbsent).not.toHaveBeenCalled();
    expect(mockLoggerError).not.toHaveBeenCalled();
    expect(mockLoggerInfo).toHaveBeenCalledWith({
      message: "Payment Link checkout, no activity charge",
      sessionId: "cs_test_activity_charge",
      paymentLink: "plink_test",
    });
  });

  test("a payment-mode checkout without a Payment Link and without metadata is logged as an error and records no charge", async () => {
    const payload = buildActivityChargeSessionPayload({ metadata: {} });
    mockWebhooksConstructEvent.mockReturnValue(payload);

    const result = await ingestHandler(buildWebhookEvent(payload));

    expect(result.statusCode).toBe(200);
    expect(mockPutActivityChargeIfAbsent).not.toHaveBeenCalled();
    expect(mockLoggerError).toHaveBeenCalledWith({
      message: "checkout.session.completed (payment mode) missing metadata",
      sessionId: "cs_test_activity_charge",
    });
  });

  describe("the customer email request", () => {
    beforeEach(() => {
      mockRequestCustomerEmail.mockReset();
      mockRequestCustomerEmail.mockResolvedValue({ requested: true });
    });

    test("a subscription checkout requests a subscription-started email with the webhook's address and hashed sub", async () => {
      const payload = buildCheckoutSessionPayload();
      mockWebhooksConstructEvent.mockReturnValue(payload);

      await ingestHandler(buildWebhookEvent(payload));

      expect(mockRequestCustomerEmail).toHaveBeenCalledTimes(1);
      const request = mockRequestCustomerEmail.mock.calls[0][0];
      expect(request).toMatchObject({
        kind: "subscription-started",
        to: "user@example.com",
        hashedSub: "hashed_sub_value",
        synthetic: false,
      });
      expect(request.userSub).toBeUndefined();
      expect(request.data.bundleId).toBe("resident-pro");
      expect(request.data.currentPeriodEnd).toEqual(expect.any(String));
    });

    test("a checkout started from the Welsh site asks for the email in Welsh", async () => {
      const payload = buildCheckoutSessionPayload({
        metadata: { hashedSub: "hashed_sub_value", bundleId: "resident-pro", language: "cy" },
      });
      mockWebhooksConstructEvent.mockReturnValue(payload);

      await ingestHandler(buildWebhookEvent(payload));

      expect(mockRequestCustomerEmail.mock.calls[0][0].data.language).toBe("cy");
    });

    test("a checkout started in English, or an older session with no language, asks for the email in English", async () => {
      for (const metadata of [
        { hashedSub: "hashed_sub_value", bundleId: "resident-pro", language: "en" },
        { hashedSub: "hashed_sub_value", bundleId: "resident-pro" },
      ]) {
        mockRequestCustomerEmail.mockClear();
        const payload = buildCheckoutSessionPayload({ metadata });
        mockWebhooksConstructEvent.mockReturnValue(payload);

        await ingestHandler(buildWebhookEvent(payload));

        expect(mockRequestCustomerEmail.mock.calls[0][0].data).not.toHaveProperty("language");
      }
    });

    test("a Stripe test-mode checkout marks the request synthetic", async () => {
      const payload = { ...buildCheckoutSessionPayload(), livemode: false };
      mockWebhooksConstructEvent.mockReturnValue(payload);

      await ingestHandler(buildWebhookEvent(payload));

      expect(mockRequestCustomerEmail.mock.calls[0][0].synthetic).toBe(true);
    });

    test("a checkout without a hashed sub requests no email", async () => {
      const payload = buildCheckoutSessionPayload({ metadata: {}, client_reference_id: undefined });
      mockWebhooksConstructEvent.mockReturnValue(payload);

      await ingestHandler(buildWebhookEvent(payload));

      expect(mockRequestCustomerEmail).not.toHaveBeenCalled();
    });

    test("a payment-mode checkout requests no customer email, only the operator's filing-fee-paid notice", async () => {
      const payload = buildActivityChargeSessionPayload();
      mockWebhooksConstructEvent.mockReturnValue(payload);

      await ingestHandler(buildWebhookEvent(payload));

      expect(mockRequestCustomerEmail.mock.calls.map(([request]) => request.kind)).toEqual(["filing-fee-paid"]);
    });

    test("a renewal requests no email", async () => {
      mockGetSubscription.mockResolvedValue({ pk: "stripe#sub_test_456", hashedSub: "hashed_sub_value", bundleId: "resident-pro" });
      const payload = {
        id: "evt_test_invoice_no_email",
        type: "invoice.paid",
        data: { object: { id: "in_test_no_email", parent: { subscription_details: { subscription: "sub_test_456" } } } },
      };
      mockWebhooksConstructEvent.mockReturnValue(payload);

      await ingestHandler(buildWebhookEvent(payload));

      expect(mockRequestCustomerEmail).not.toHaveBeenCalled();
    });

    test("the response is unchanged when the request fails", async () => {
      mockRequestCustomerEmail.mockResolvedValue({ requested: false });
      const payload = buildCheckoutSessionPayload();
      mockWebhooksConstructEvent.mockReturnValue(payload);

      const result = await ingestHandler(buildWebhookEvent(payload));

      expect(result.statusCode).toBe(200);
      expect(JSON.parse(result.body).received).toBe(true);
      expect(mockPutBundleByHashedSub).toHaveBeenCalledTimes(1);
    });
  });
});
