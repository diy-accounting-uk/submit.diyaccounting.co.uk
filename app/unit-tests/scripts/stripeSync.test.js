// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/stripeSync.test.js

import { describe, test, expect, vi } from "vitest";

import { buildStripeProductsFromCatalog, stripeProductName } from "../../../infra/stripe/lib/stripeCatalogue.js";
import {
  parseArgs,
  parseConfig,
  planEndpoints,
  findUndeclaredEndpoints,
  planPaymentLinks,
  rewriteEnvLines,
  computeEnvUpdates,
  planProductUpdate,
  findOrCreateProduct,
} from "../../../infra/stripe/stripe-sync.js";
import { loadCatalogFromRoot } from "../../services/productCatalog.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

describe("buildStripeProductsFromCatalog", () => {
  const catalog = loadCatalogFromRoot();

  test("returns the Stripe prices with the correct amounts, each subscription bundle carrying two", () => {
    const products = buildStripeProductsFromCatalog(catalog);
    const pricesOf = (bundleId) => products.filter((p) => p.bundleId === bundleId);
    const confirmationStatementPrices = pricesOf("file-confirmation-statement");

    expect(products).toHaveLength(13);

    const expected = {
      "resident-vat": ["Resident VAT", 999, 99],
      "resident-ltd": ["Resident Ltd", 999, 99],
      "resident-se": ["Resident SE", 999, 99],
      "resident-pro": ["Resident Pro", 3999, 399],
      "resident-tax-agent": ["Resident Tax Agent", 19999, 1999],
    };
    for (const [bundleId, [name, year, month]] of Object.entries(expected)) {
      expect(pricesOf(bundleId)).toHaveLength(2);
      expect(pricesOf(bundleId)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name, priceAmount: year, currency: "gbp", interval: "year", multiPrice: true }),
          expect.objectContaining({ name, priceAmount: month, currency: "gbp", interval: "month", multiPrice: true }),
        ]),
      );
    }

    expect(confirmationStatementPrices).toHaveLength(1);
    expect(confirmationStatementPrices[0]).toMatchObject({
      name: "File Confirmation Statement (Companies House)",
      priceAmount: 6135,
      currency: "gbp",
      interval: "submission",
      multiPrice: false,
    });
  });

  test("gives the change of company name one product with its standard and same-day one-off prices, each named by its key", () => {
    const products = buildStripeProductsFromCatalog(catalog, { bundleId: "change-company-name" });
    expect(products).toEqual([
      expect.objectContaining({
        name: "Change of company name",
        priceAmount: 2469,
        interval: "submission",
        key: "standard",
        multiPrice: true,
      }),
      expect.objectContaining({
        name: "Change of company name",
        priceAmount: 10412,
        interval: "submission",
        key: "same-day",
        multiPrice: true,
      }),
    ]);
  });

  test("skips a bundle without Stripe price fields", () => {
    const catalogWithGap = {
      bundles: [
        { id: "default", name: "Default", allocation: "automatic" },
        {
          id: "resident-vat",
          name: "Resident VAT",
          description: "VAT",
          allocation: "on-subscription",
          prices: [{ interval: "month", amount: 99, currency: "gbp", default: true }],
        },
      ],
    };
    const products = buildStripeProductsFromCatalog(catalogWithGap);
    expect(products.map((p) => p.bundleId)).toEqual(["resident-vat"]);
  });

  test("filters to a single bundle when bundleId is given", () => {
    const products = buildStripeProductsFromCatalog(catalog, { bundleId: "resident-vat" });
    expect(new Set(products.map((p) => p.bundleId))).toEqual(new Set(["resident-vat"]));
  });

  test("filters to a single activity's one-off price when bundleId names an activity id", () => {
    const products = buildStripeProductsFromCatalog(catalog, { bundleId: "file-confirmation-statement" });
    expect(products).toEqual([
      expect.objectContaining({ bundleId: "file-confirmation-statement", priceAmount: 6135, interval: "submission", multiPrice: false }),
    ]);
  });

  test.each(["resident-vat", "resident-ltd", "resident-pro", "resident-tax-agent"])(
    "filters to %s's two prices when bundleId names a multi-price bundle",
    (bundleId) => {
      const products = buildStripeProductsFromCatalog(catalog, { bundleId });
      expect(products.map((p) => p.interval).sort()).toEqual(["month", "year"]);
      expect(products.every((p) => p.bundleId === bundleId && p.multiPrice === true)).toBe(true);
    },
  );

  test("returns an empty list when the requested bundle has no Stripe price fields", () => {
    const products = buildStripeProductsFromCatalog(catalog, { bundleId: "default" });
    expect(products).toEqual([]);
  });

  test("returns an empty list when the requested bundle does not exist", () => {
    const products = buildStripeProductsFromCatalog(catalog, { bundleId: "no-such-bundle" });
    expect(products).toEqual([]);
  });
});

describe("stripeProductName", () => {
  test("drops a trailing sandbox, preview or production status inside the final parentheses", () => {
    expect(stripeProductName("File Confirmation Statement (Companies House, sandbox)")).toBe(
      "File Confirmation Statement (Companies House)",
    );
    expect(stripeProductName("File Company Tax Return (HMRC, preview)")).toBe("File Company Tax Return (HMRC)");
    expect(stripeProductName("Self Assessment (HMRC, Production)")).toBe("Self Assessment (HMRC)");
  });

  test("keeps a name whose parentheses carry no status", () => {
    expect(stripeProductName("Resident VAT")).toBe("Resident VAT");
    expect(stripeProductName("File Small Company Accounts (Companies House)")).toBe("File Small Company Accounts (Companies House)");
    expect(stripeProductName("Self Assessment (HMRC, sandbox) reads")).toBe("Self Assessment (HMRC, sandbox) reads");
  });
});

describe("parseArgs", () => {
  test("requires --environment", () => {
    expect(() => parseArgs(["--mode", "test"])).toThrow(/--environment/);
  });

  test("requires --mode", () => {
    expect(() => parseArgs(["--environment", "ci"])).toThrow(/--mode/);
  });

  test("rejects an environment that isn't ci or prod", () => {
    expect(() => parseArgs(["--environment", "staging", "--mode", "test"])).toThrow(/ci.*prod/);
  });

  test("rejects a mode that isn't test or live", () => {
    expect(() => parseArgs(["--environment", "ci", "--mode", "staging"])).toThrow(/test.*live/);
  });

  test("reads every flag", () => {
    expect(
      parseArgs([
        "--environment",
        "ci",
        "--mode",
        "test",
        "--apply",
        "--products-only",
        "--payment-links-only",
        "--bundle",
        "resident-vat",
      ]),
    ).toEqual({
      environment: "ci",
      mode: "test",
      apply: true,
      productsOnly: true,
      paymentLinksOnly: true,
      bundleId: "resident-vat",
    });
  });

  test("defaults apply, productsOnly, paymentLinksOnly and bundleId", () => {
    expect(parseArgs(["--environment", "prod", "--mode", "live"])).toEqual({
      environment: "prod",
      mode: "live",
      apply: false,
      productsOnly: false,
      paymentLinksOnly: false,
      bundleId: undefined,
    });
  });

  test("throws on an unknown flag", () => {
    expect(() => parseArgs(["--environment", "ci", "--mode", "test", "--dry-run"])).toThrow(/Unknown argument/);
  });
});

const SAMPLE_TOML = `
[[endpoint]]
environment = "ci"
url = "https://ci-billing.submit.diyaccounting.co.uk/api/v1/billing/webhook"
modes = ["test"]

  [endpoint.secret.test]
  github_secret = "STRIPE_TEST_WEBHOOK_SECRET"
  aws_secret = "ci/submit/stripe/test_webhook_secret"

[[endpoint]]
environment = "prod"
url = "https://prod-billing.submit.diyaccounting.co.uk/api/v1/billing/webhook"
modes = ["test", "live"]

  [endpoint.secret.test]
  github_secret = "STRIPE_TEST_WEBHOOK_SECRET"
  aws_secret = "prod/submit/stripe/test_webhook_secret"

  [endpoint.secret.live]
  github_secret = "STRIPE_WEBHOOK_SECRET"
  aws_secret = "prod/submit/stripe/webhook_secret"

[[payment_link]]
bundle_id = "donation-10"
url = "https://buy.stripe.com/aaa"

[[payment_link]]
bundle_id = "donation-20"
url = "https://buy.stripe.com/bbb"

[events]
enabled = ["checkout.session.completed", "invoice.paid"]

[keys.ci]
test = "ci/submit/stripe/test_secret_key"

[keys.prod]
test = "prod/submit/stripe/test_secret_key"
live = "prod/submit/stripe/secret_key"
`;

describe("parseConfig", () => {
  test("reads both endpoints, the event list and the keys", () => {
    const config = parseConfig(SAMPLE_TOML);
    expect(config.endpoints).toHaveLength(2);
    expect(config.endpoints[0]).toEqual({
      environment: "ci",
      url: "https://ci-billing.submit.diyaccounting.co.uk/api/v1/billing/webhook",
      modes: ["test"],
      secrets: { test: { githubSecret: "STRIPE_TEST_WEBHOOK_SECRET", awsSecret: "ci/submit/stripe/test_webhook_secret" } },
    });
    expect(config.endpoints[1].secrets).toEqual({
      test: { githubSecret: "STRIPE_TEST_WEBHOOK_SECRET", awsSecret: "prod/submit/stripe/test_webhook_secret" },
      live: { githubSecret: "STRIPE_WEBHOOK_SECRET", awsSecret: "prod/submit/stripe/webhook_secret" },
    });
    expect(config.paymentLinks).toEqual([
      { bundleId: "donation-10", url: "https://buy.stripe.com/aaa" },
      { bundleId: "donation-20", url: "https://buy.stripe.com/bbb" },
    ]);
    expect(config.events).toEqual(["checkout.session.completed", "invoice.paid"]);
    expect(config.keys).toEqual({
      ci: { test: "ci/submit/stripe/test_secret_key" },
      prod: { test: "prod/submit/stripe/test_secret_key", live: "prod/submit/stripe/secret_key" },
    });
  });

  test("throws when there are no [[endpoint]] entries", () => {
    expect(() => parseConfig('[events]\nenabled = ["x"]\n[keys.ci]\ntest="t"\n[keys.prod]\ntest="t"\nlive="l"\n')).toThrow(/endpoint/);
  });

  test("throws when an endpoint's mode has no matching secret table", () => {
    const toml = `
[[endpoint]]
environment = "ci"
url = "https://x"
modes = ["test"]
[events]
enabled = ["x"]
[keys.ci]
test = "t"
[keys.prod]
test = "t"
live = "l"
`;
    expect(() => parseConfig(toml)).toThrow(/secret/);
  });

  test("throws when [events].enabled is empty", () => {
    const toml = `
[[endpoint]]
environment = "ci"
url = "https://x"
modes = ["test"]
  [endpoint.secret.test]
  github_secret = "G"
  aws_secret = "A"
[keys.ci]
test = "t"
[keys.prod]
test = "t"
live = "l"
`;
    expect(() => parseConfig(toml)).toThrow(/events/);
  });

  test("defaults paymentLinks to an empty list when stripe.toml has none", () => {
    const toml = `
[[endpoint]]
environment = "ci"
url = "https://x"
modes = ["test"]
  [endpoint.secret.test]
  github_secret = "G"
  aws_secret = "A"
[events]
enabled = ["x"]
[keys.ci]
test = "t"
[keys.prod]
test = "t"
live = "l"
`;
    expect(parseConfig(toml).paymentLinks).toEqual([]);
  });

  test("throws when a payment_link entry is missing url or bundle_id", () => {
    const toml = `
[[endpoint]]
environment = "ci"
url = "https://x"
modes = ["test"]
  [endpoint.secret.test]
  github_secret = "G"
  aws_secret = "A"
[[payment_link]]
bundle_id = "donation-10"
[events]
enabled = ["x"]
[keys.ci]
test = "t"
[keys.prod]
test = "t"
live = "l"
`;
    expect(() => parseConfig(toml)).toThrow(/payment_link/);
  });

  test("throws when a key is missing", () => {
    const toml = `
[[endpoint]]
environment = "ci"
url = "https://x"
modes = ["test"]
  [endpoint.secret.test]
  github_secret = "G"
  aws_secret = "A"
[events]
enabled = ["x"]
[keys.ci]
test = "t"
`;
    expect(() => parseConfig(toml)).toThrow(/keys/);
  });
});

describe("planEndpoints", () => {
  const { endpoints, events } = parseConfig(SAMPLE_TOML);

  test("plans a create when the endpoint has no live webhook yet", () => {
    const plans = planEndpoints(endpoints, "test", [], events);
    expect(plans).toEqual([
      { environment: "ci", url: endpoints[0].url, secret: endpoints[0].secrets.test, action: "create" },
      { environment: "prod", url: endpoints[1].url, secret: endpoints[1].secrets.test, action: "create" },
    ]);
  });

  test("only plans endpoints that run in the given mode", () => {
    const plans = planEndpoints(endpoints, "live", [], events);
    expect(plans).toEqual([{ environment: "prod", url: endpoints[1].url, secret: endpoints[1].secrets.live, action: "create" }]);
  });

  test("plans a noop when the live webhook already matches", () => {
    const existing = [{ id: "we_1", url: endpoints[0].url, status: "enabled", enabled_events: [...events] }];
    const plans = planEndpoints(endpoints, "test", existing, events);
    expect(plans[0]).toMatchObject({ action: "noop", id: "we_1" });
  });

  test("plans an update when the events list has drifted", () => {
    const existing = [{ id: "we_1", url: endpoints[0].url, status: "enabled", enabled_events: ["checkout.session.completed"] }];
    const plans = planEndpoints(endpoints, "test", existing, events);
    expect(plans[0]).toMatchObject({ action: "update", id: "we_1", eventsChanged: true, needsEnable: false });
  });

  test("plans an update to re-enable a disabled webhook even with matching events", () => {
    const existing = [{ id: "we_1", url: endpoints[0].url, status: "disabled", enabled_events: [...events] }];
    const plans = planEndpoints(endpoints, "test", existing, events);
    expect(plans[0]).toMatchObject({ action: "update", id: "we_1", eventsChanged: false, needsEnable: true });
  });
});

describe("findUndeclaredEndpoints", () => {
  const declared = [
    { environment: "ci", url: "https://ci.example/webhook", modes: ["test"] },
    { environment: "prod", url: "https://prod.example/webhook", modes: ["test", "live"] },
  ];

  test("lists an enabled endpoint that no declared endpoint names", () => {
    const stray = { id: "we_stray", url: "https://ci.example/webhook", status: "enabled", enabled_events: [] };
    expect(findUndeclaredEndpoints(declared, "live", [stray])).toEqual([{ id: "we_stray", url: stray.url, status: "enabled" }]);
  });

  test("lists a disabled endpoint with its status", () => {
    const stray = { id: "we_old", url: "https://old.example/webhook", status: "disabled" };
    expect(findUndeclaredEndpoints(declared, "test", [stray])).toEqual([stray]);
  });

  test("does not list a declared endpoint", () => {
    const existing = [{ id: "we_1", url: "https://prod.example/webhook", status: "enabled" }];
    expect(findUndeclaredEndpoints(declared, "live", existing)).toEqual([]);
  });

  test("a URL declared for test mode only is undeclared in live mode", () => {
    const existing = [{ id: "we_ci", url: "https://ci.example/webhook", status: "enabled" }];
    expect(findUndeclaredEndpoints(declared, "test", existing)).toEqual([]);
    expect(findUndeclaredEndpoints(declared, "live", existing)).toHaveLength(1);
  });
});

describe("planPaymentLinks", () => {
  const { paymentLinks } = parseConfig(SAMPLE_TOML);

  test("plans an update when the live link has no bundleId metadata yet", () => {
    const live = [{ id: "plink_1", url: paymentLinks[0].url, payment_intent_data: { metadata: {} } }];
    const plans = planPaymentLinks({ paymentLinks }, live);
    expect(plans[0]).toEqual({ bundleId: "donation-10", url: paymentLinks[0].url, action: "update", id: "plink_1" });
  });

  test("plans an update when the live link's bundleId differs", () => {
    const live = [{ id: "plink_1", url: paymentLinks[0].url, payment_intent_data: { metadata: { bundleId: "donation-old" } } }];
    const plans = planPaymentLinks({ paymentLinks }, live);
    expect(plans[0]).toMatchObject({ action: "update", id: "plink_1" });
  });

  test("plans a noop when the live link's bundleId already matches", () => {
    const live = [{ id: "plink_1", url: paymentLinks[0].url, payment_intent_data: { metadata: { bundleId: "donation-10" } } }];
    const plans = planPaymentLinks({ paymentLinks }, live);
    expect(plans[0]).toEqual({ bundleId: "donation-10", url: paymentLinks[0].url, action: "noop", id: "plink_1" });
  });

  test("reports a declared link the account doesn't have as missing", () => {
    const plans = planPaymentLinks({ paymentLinks }, []);
    expect(plans).toEqual([
      { bundleId: "donation-10", url: paymentLinks[0].url, action: "missing" },
      { bundleId: "donation-20", url: paymentLinks[1].url, action: "missing" },
    ]);
  });

  test("plans every declared link independently", () => {
    const live = [
      { id: "plink_1", url: paymentLinks[0].url, payment_intent_data: { metadata: { bundleId: "donation-10" } } },
      { id: "plink_2", url: paymentLinks[1].url, payment_intent_data: { metadata: {} } },
    ];
    const plans = planPaymentLinks({ paymentLinks }, live);
    expect(plans.map((p) => p.action)).toEqual(["noop", "update"]);
  });
});

describe("rewriteEnvLines", () => {
  test("replaces the value on a line whose key matches", () => {
    const lines = ["FOO=1", "STRIPE_PRICE_ID_RESIDENT_VAT=price_old", "BAR=2"];
    expect(rewriteEnvLines(lines, { STRIPE_PRICE_ID_RESIDENT_VAT: "price_new" })).toEqual([
      "FOO=1",
      "STRIPE_PRICE_ID_RESIDENT_VAT=price_new",
      "BAR=2",
    ]);
  });

  test("appends a new line for a key that isn't present", () => {
    const lines = ["FOO=1"];
    expect(rewriteEnvLines(lines, { STRIPE_PRICE_ID_NEW_BUNDLE: "price_new" })).toEqual(["FOO=1", "STRIPE_PRICE_ID_NEW_BUNDLE=price_new"]);
  });

  test("leaves unrelated lines untouched, in order", () => {
    const lines = ["# comment", "FOO=1", "", "BAR=2"];
    expect(rewriteEnvLines(lines, { BAR: "3" })).toEqual(["# comment", "FOO=1", "", "BAR=3"]);
  });

  test("applies several updates in one pass", () => {
    const lines = ["A=1", "B=2"];
    expect(rewriteEnvLines(lines, { A: "10", C: "30" })).toEqual(["A=10", "B=2", "C=30"]);
  });
});

describe("computeEnvUpdates", () => {
  test("a test-mode price lands in both env files' test rows, and .env.ci's live-named row too", () => {
    const updates = computeEnvUpdates("test", [{ bundleId: "file-confirmation-statement", priceId: "price_test_1" }]);
    expect(updates[".env.ci"]).toEqual({
      STRIPE_TEST_PRICE_ID_FILE_CONFIRMATION_STATEMENT: "price_test_1",
      STRIPE_PRICE_ID_FILE_CONFIRMATION_STATEMENT: "price_test_1",
    });
    expect(updates[".env.prod"]).toEqual({ STRIPE_TEST_PRICE_ID_FILE_CONFIRMATION_STATEMENT: "price_test_1" });
  });

  test("a price named by a key with a hyphen gets the key in its row name, the hyphen read as an underscore", () => {
    const updates = computeEnvUpdates("test", [{ bundleId: "change-company-name", priceId: "price_test_9", interval: "same-day" }]);
    expect(updates[".env.ci"]).toEqual({
      STRIPE_TEST_PRICE_ID_CHANGE_COMPANY_NAME_SAME_DAY: "price_test_9",
      STRIPE_PRICE_ID_CHANGE_COMPANY_NAME_SAME_DAY: "price_test_9",
    });
  });

  test("a live-mode price lands only in .env.prod's live-named row", () => {
    const updates = computeEnvUpdates("live", [{ bundleId: "file-confirmation-statement", priceId: "price_live_1" }]);
    expect(updates[".env.ci"]).toEqual({});
    expect(updates[".env.prod"]).toEqual({ STRIPE_PRICE_ID_FILE_CONFIRMATION_STATEMENT: "price_live_1" });
  });

  test("a result carrying an interval gets the interval in its row name", () => {
    const updates = computeEnvUpdates("test", [
      { bundleId: "resident-ltd", priceId: "price_annual_1", interval: "year" },
      { bundleId: "resident-ltd", priceId: "price_monthly_1", interval: "month" },
    ]);
    expect(updates[".env.ci"]).toEqual({
      STRIPE_TEST_PRICE_ID_RESIDENT_LTD_YEAR: "price_annual_1",
      STRIPE_PRICE_ID_RESIDENT_LTD_YEAR: "price_annual_1",
      STRIPE_TEST_PRICE_ID_RESIDENT_LTD_MONTH: "price_monthly_1",
      STRIPE_PRICE_ID_RESIDENT_LTD_MONTH: "price_monthly_1",
    });
  });
});

describe("planProductUpdate", () => {
  const desired = { name: "Resident Ltd", description: "Companies House filings" };

  test("returns undefined when name, description and active state match", () => {
    expect(planProductUpdate({ name: "Resident Ltd", description: "Companies House filings", active: true }, desired)).toBeUndefined();
  });

  test("returns the changed name and description", () => {
    expect(planProductUpdate({ name: "Resident Pro", description: "Practice text", active: true }, desired)).toEqual({
      name: "Resident Ltd",
      description: "Companies House filings",
    });
  });

  test("returns active true for an archived product with matching text", () => {
    expect(planProductUpdate({ name: "Resident Ltd", description: "Companies House filings", active: false }, desired)).toEqual({
      active: true,
    });
  });

  test("treats a null description as empty", () => {
    expect(
      planProductUpdate({ name: "Resident Ltd", description: null, active: true }, { name: "Resident Ltd", description: "" }),
    ).toBeUndefined();
  });
});

describe("findOrCreateProduct", () => {
  const archived = { id: "prod_old", name: "Resident Ltd (old)", description: "Old text", active: false };
  const stripeWith = (found) => ({
    products: {
      search: vi.fn().mockResolvedValue({ data: found }),
      update: vi.fn().mockImplementation(async (id, fields) => ({ id, ...fields })),
      create: vi.fn().mockResolvedValue({ id: "prod_new" }),
    },
  });

  test("with apply, reactivates an archived product and updates its text", async () => {
    const stripe = stripeWith([archived]);
    const product = await findOrCreateProduct(stripe, "resident-ltd", "Resident Ltd", "Companies House filings", true);
    expect(stripe.products.update).toHaveBeenCalledWith("prod_old", {
      name: "Resident Ltd",
      description: "Companies House filings",
      active: true,
    });
    expect(stripe.products.create).not.toHaveBeenCalled();
    expect(product.id).toBe("prod_old");
  });

  test("without apply, sends no write and returns the found product", async () => {
    const stripe = stripeWith([archived]);
    const product = await findOrCreateProduct(stripe, "resident-ltd", "Resident Ltd", "Companies House filings", false);
    expect(stripe.products.update).not.toHaveBeenCalled();
    expect(stripe.products.create).not.toHaveBeenCalled();
    expect(product.id).toBe("prod_old");
  });

  test("sends no update for a product that matches the catalogue", async () => {
    const stripe = stripeWith([{ id: "prod_ok", name: "Resident Ltd", description: "Companies House filings", active: true }]);
    await findOrCreateProduct(stripe, "resident-ltd", "Resident Ltd", "Companies House filings", true);
    expect(stripe.products.update).not.toHaveBeenCalled();
  });

  test("creates a product only when none is found", async () => {
    const stripe = stripeWith([]);
    await findOrCreateProduct(stripe, "resident-tax-agent", "Resident Tax Agent", "Text", true);
    expect(stripe.products.create).toHaveBeenCalledWith({
      name: "Resident Tax Agent",
      description: "Text",
      metadata: { bundleId: "resident-tax-agent" },
    });
  });
});
