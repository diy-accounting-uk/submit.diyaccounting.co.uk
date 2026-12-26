// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/system-tests/simulatorCommissionRoutes.system.test.js

// The simulator lane's commission route on dynalite: what an affiliate with referrals earned, against the prices of
// submit.catalogue.toml and the rates of referrals.toml.

import { describe, test, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import { dotenvConfigIfNotBlank } from "../lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const AS_OF = "2026-12-25T12:00:00.000Z";
const REFERRER = "affiliate-with-referrals";

let stopDynalite;
let server;
let hashSub;
let queryLinesByReferrer;
let toCommissionTotals;
let getPassFigures;
let getPassesByIssuer;
let outcome;

async function post(body) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/simulator/commission`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

beforeAll(async () => {
  const { default: dynalite } = await import("dynalite");
  const tables = await import("../bin/dynamodb.js");
  const database = dynalite({ createTableMs: 0 });
  await new Promise((resolve, reject) => database.listen(0, "127.0.0.1", (error) => (error ? reject(error) : resolve())));
  stopDynalite = () => database.close();
  const endpoint = `http://127.0.0.1:${database.address().port}`;

  process.env.AWS_REGION = process.env.AWS_REGION || "us-east-1";
  process.env.AWS_ACCESS_KEY_ID = process.env.AWS_ACCESS_KEY_ID || "dummy";
  process.env.AWS_SECRET_ACCESS_KEY = process.env.AWS_SECRET_ACCESS_KEY || "dummy";
  process.env.AWS_ENDPOINT_URL = endpoint;
  process.env.AWS_ENDPOINT_URL_DYNAMODB = endpoint;
  process.env.BUNDLE_DYNAMODB_TABLE_NAME = "bundles-system-test-simulator-commission";
  process.env.PASSES_DYNAMODB_TABLE_NAME = "passes-system-test-simulator-commission";
  process.env.SUBSCRIPTIONS_DYNAMODB_TABLE_NAME = "subscriptions-system-test-simulator-commission";
  process.env.COMMISSIONS_DYNAMODB_TABLE_NAME = "commissions-system-test-simulator-commission";
  process.env.USER_SUB_HASH_SALT = '{"current":"v1","versions":{"v1":"test-salt-for-simulator-commission"}}';
  await tables.ensureBundleTableExists(process.env.BUNDLE_DYNAMODB_TABLE_NAME, endpoint);
  await tables.ensurePassesTableExists(process.env.PASSES_DYNAMODB_TABLE_NAME, endpoint);
  await tables.ensureSubscriptionsTableExists(process.env.SUBSCRIPTIONS_DYNAMODB_TABLE_NAME, endpoint);
  await tables.ensureCommissionsTableExists(process.env.COMMISSIONS_DYNAMODB_TABLE_NAME, endpoint);

  const { registerSimulatorCommissionRoutes } = await import("../bin/simulatorCommissionRoutes.js");
  const app = express();
  app.use(express.json());
  registerSimulatorCommissionRoutes(app);
  server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });

  const subHasher = await import("../services/subHasher.js");
  await subHasher.initializeSalt();
  hashSub = subHasher.hashSub;
  ({ queryLinesByReferrer } = await import("../data/dynamoDbCommissionRepository.js"));
  ({ toCommissionTotals } = await import("../functions/account/commissionMineGet.js"));
  ({ getPassFigures, getPassesByIssuer } = await import("../data/dynamoDbPassRepository.js"));

  const { putBundleByHashedSub } = await import("../data/dynamoDbBundleRepository.js");
  await putBundleByHashedSub(hashSub(REFERRER), {
    bundleId: "resident-vat",
    stripeSubscriptionId: "sub_affiliate",
    subscriptionStatus: "active",
  });

  outcome = await post({ action: "affiliateWithReferrals", referrerSub: REFERRER, asOf: AS_OF });
});

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  stopDynalite?.();
});

describe("affiliateWithReferrals", () => {
  test("earns credit on the referral made as a customer and cash on the ones made as an approved affiliate", () => {
    expect(outcome.status).toBe(200);
    const kinds = outcome.body.lines.map(({ tier, form, state, amountPence }) => `${tier} ${form} ${state} ${amountPence}`).sort();
    expect(kinds).toEqual([
      ...Array(3).fill("creator cash held 123"),
      "creator cash held 241",
      ...Array(2).fill("creator cash held 25"),
      ...Array(3).fill("creator cash payable 123"),
      ...Array(3).fill("customer credit paid 25"),
    ]);
  });

  test("each line is its tier's rate of the catalogue price after Stripe's fee", async () => {
    const { loadReferralConfig, getTier } = await import("../services/referralConfig.js");
    const { loadCatalogFromRoot, getCatalogBundleById, getBundlePriceForInterval } = await import("../services/productCatalog.js");
    const priceOf = (bundleId, interval) =>
      getBundlePriceForInterval(getCatalogBundleById(loadCatalogFromRoot(), bundleId), interval).amount;
    const pricesPence = [priceOf("resident-vat", "month"), priceOf("resident-pro", "month"), priceOf("resident-ltd", "year")];
    const lines = await queryLinesByReferrer(hashSub(REFERRER));
    expect(new Set(lines.map((line) => line.grossPence))).toEqual(new Set(pricesPence));
    for (const line of lines) {
      const tier = getTier(loadReferralConfig(), line.tier);
      const rateBps = line.lineMonths === 12 ? tier.annualRateBps : tier.rateBps;
      expect(line.netPence).toBe(line.grossPence - Math.round(line.grossPence * 0.015) - 20);
      expect(line.amountPence).toBe(Math.floor((line.netPence * rateBps) / 10000));
    }
  });

  test("the page's totals are the sums of the lines, with the held part split by release day after the date asked for", async () => {
    const totals = toCommissionTotals(await queryLinesByReferrer(hashSub(REFERRER)));
    expect(totals).toEqual({
      held: {
        totalPence: 660,
        releases: [
          { releaseDate: "2027-02-22", amountPence: 123 },
          { releaseDate: "2027-03-25", amountPence: 389 },
          { releaseDate: "2027-04-24", amountPence: 148 },
        ],
      },
      payable: { totalPence: 369 },
      paid: { totalPence: 75 },
    });
  });

  test("the one pass the affiliate has open was redeemed inside its 90 days by the three newest referrals", async () => {
    const { items: passes } = await getPassesByIssuer(hashSub(REFERRER));
    expect(passes).toHaveLength(1);
    const [pass] = passes;
    expect(pass).toMatchObject({ code: outcome.body.code, useCount: 3, passTypeId: "digital-pass", bundleId: "week-guest" });
    const figures = (await getPassFigures([pass.code])).get(pass.code);
    expect(figures).toMatchObject({ uses: 3, newAccounts: 3, subscribers: 3, paidCharges: 6, lastUsed: "2026-11-24T00:00:00.000Z" });
    expect(pass.validFrom < figures.lastUsed && figures.lastUsed < pass.validUntil).toBe(true);
    expect(pass.validUntil > AS_OF).toBe(true);
  });

  test("a second call for the same referrer is refused, so the referrals are never counted twice", async () => {
    const again = await post({ action: "affiliateWithReferrals", referrerSub: REFERRER, asOf: AS_OF });
    expect(again).toEqual({ status: 500, body: { message: "referral-1 has already been referred" } });
    expect((await getPassesByIssuer(hashSub(REFERRER))).items).toHaveLength(1);
  });

  test.each(["2026-05-31T12:00:00.000Z", "2024-02-29T00:30:00.000Z", "2026-03-01T00:00:00.000Z", "2099-06-15T12:00:00.000Z"])(
    "on %s the same referrals are paid, payable and held in the same amounts",
    async (asOf) => {
      const referrerSub = `${REFERRER}-${asOf}`;
      const { putBundleByHashedSub } = await import("../data/dynamoDbBundleRepository.js");
      await putBundleByHashedSub(hashSub(referrerSub), {
        bundleId: "resident-vat",
        stripeSubscriptionId: `sub_${asOf}`,
        subscriptionStatus: "active",
      });
      expect((await post({ action: "affiliateWithReferrals", referrerSub, asOf })).status).toBe(200);
      const totals = toCommissionTotals(await queryLinesByReferrer(hashSub(referrerSub)));
      expect([totals.held.totalPence, totals.payable.totalPence, totals.paid.totalPence]).toEqual([660, 369, 75]);
      expect(totals.held.releases.every(({ releaseDate }) => releaseDate > asOf.slice(0, 10))).toBe(true);
    },
  );
});

describe("invoicePaid", () => {
  test("refuses a bundle with no price in the catalogue", async () => {
    const refused = await post({
      action: "invoicePaid",
      redeemerSub: "someone",
      bundleId: "day-guest",
      interval: "month",
      periodStart: "2026-01-01",
    });
    expect(refused).toEqual({ status: 500, body: { message: "No month price in the catalogue for day-guest" } });
  });
});
