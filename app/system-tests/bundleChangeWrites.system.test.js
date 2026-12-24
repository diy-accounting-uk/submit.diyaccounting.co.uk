// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/system-tests/bundleChangeWrites.system.test.js
// The two conditional writes of a change of bundle, against a local dynalite: a second grant by the
// same subscription, and a second move of the subscription's record, change nothing.

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const bundlesTable = "bundles-system-test-change";
const subscriptionsTable = "subscriptions-system-test-change";
let server;
let bundleRepository;
let subscriptionRepository;

beforeAll(async () => {
  const { ensureBundleTableExists, ensureSubscriptionsTableExists } = await import("../bin/dynamodb.js");
  const { default: dynalite } = await import("dynalite");
  server = dynalite({ createTableMs: 0 });
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", (error) => (error ? reject(error) : resolve())));
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  Object.assign(process.env, {
    AWS_REGION: "us-east-1",
    AWS_ACCESS_KEY_ID: "dummy",
    AWS_SECRET_ACCESS_KEY: "dummy",
    AWS_ENDPOINT_URL: endpoint,
    AWS_ENDPOINT_URL_DYNAMODB: endpoint,
    BUNDLE_DYNAMODB_TABLE_NAME: bundlesTable,
    SUBSCRIPTIONS_DYNAMODB_TABLE_NAME: subscriptionsTable,
    USER_SUB_HASH_SALT: '{"current":"v1","versions":{"v1":"test-salt-for-change-tests"}}',
  });
  const { initializeSalt } = await import("../services/subHasher.js");
  await initializeSalt();
  await ensureBundleTableExists(bundlesTable, endpoint);
  await ensureSubscriptionsTableExists(subscriptionsTable, endpoint);
  bundleRepository = await import("../data/dynamoDbBundleRepository.js");
  subscriptionRepository = await import("../data/dynamoDbSubscriptionRepository.js");
});

afterAll(() => server?.close());

describe("System: the writes of a change of bundle", () => {
  const grant = (stripeSubscriptionId, tokensConsumed) => ({
    bundleId: "resident-pro",
    expiry: "2099-01-01T00:00:00.000Z",
    stripeSubscriptionId,
    tokensConsumed,
  });
  const put = (hashedSub, bundle) =>
    bundleRepository.putBundleByHashedSub(hashedSub, bundle, { unlessGrantedBy: bundle.stripeSubscriptionId });
  const held = async (hashedSub) => (await bundleRepository.getBundlesByHashedSub(hashedSub))[0];

  it("grant once for one subscription", async () => {
    expect(await put("person-1", grant("sub_1", 4))).toEqual({ stored: true });
    expect(await put("person-1", grant("sub_1", 0))).toEqual({ stored: false });
    expect(await held("person-1")).toMatchObject({ tokensConsumed: 4 });
  });

  it.each([
    ["another subscription", { stripeSubscriptionId: "sub_old" }],
    ["a subscription that ended", { stripeSubscriptionId: null }],
    ["no subscription", {}],
  ])("grant over a bundle of %s", async (name, link) => {
    await bundleRepository.putBundleByHashedSub(name, { ...grant("x", 9), stripeSubscriptionId: undefined, ...link });
    expect(await put(name, grant("sub_1", 0))).toEqual({ stored: true });
    expect(await held(name)).toMatchObject({ stripeSubscriptionId: "sub_1", tokensConsumed: 0 });
  });

  it("move the subscription's record once", async () => {
    const pk = "stripe#sub_1";
    await subscriptionRepository.putSubscription({ pk, bundleId: "resident-vat" });
    const move = () => subscriptionRepository.updateSubscription(pk, { bundleId: "resident-pro" }, { whileBundleId: "resident-vat" });
    expect(await move()).toEqual({ updated: true });
    expect(await move()).toEqual({ updated: false });
    expect(await subscriptionRepository.getSubscription(pk)).toMatchObject({ bundleId: "resident-pro" });
  });
});
