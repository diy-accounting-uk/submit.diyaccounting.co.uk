// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { loadCatalogFromRoot, parseCatalog } from "@app/services/productCatalog.js";
import { changeTargets, parseArgs, portalFeatures, withPortalId } from "../../../infra/stripe/portal-config.js";
import { faultsOf } from "../../../infra/stripe/prove-bundle-change.js";

const catalogueText = fs.readFileSync(path.join(process.cwd(), "web/public/submit.catalogue.toml"), "utf-8");

describe("portal-config", () => {
  test("plans unless it is told to apply", () => {
    expect(parseArgs(["--environment", "ci", "--mode", "test"]).apply).toBe(false);
    expect(parseArgs(["--environment", "ci", "--mode", "test", "--dry-run"]).apply).toBe(false);
    expect(parseArgs(["--environment", "prod", "--mode", "live", "--apply"]).apply).toBe(true);
    expect(() => parseArgs(["--environment", "ci", "--mode", "live"])).toThrow(/no live key/);
    expect(() => parseArgs(["--environment", "ci", "--mode", "test", "--aply"])).toThrow(/Unknown argument/);
  });

  test("lists the prices of the bundles that include others, by the names the checkout reads", () => {
    const env = { STRIPE_PRICE_ID_RESIDENT_PRO_YEAR: "price_y", STRIPE_PRICE_ID_RESIDENT_PRO_MONTH: "price_m" };
    const targets = changeTargets(loadCatalogFromRoot(), env, "live", "prod");
    expect(targets.map(({ envVar, priceId }) => [envVar, priceId])).toEqual([
      ["STRIPE_PRICE_ID_RESIDENT_PRO_YEAR", "price_y"],
      ["STRIPE_PRICE_ID_RESIDENT_PRO_MONTH", "price_m"],
    ]);
  });

  test("keeps a bundle that the environment sells and has no price for, so that the run stops on it", () => {
    const missing = changeTargets(loadCatalogFromRoot(), {}, "test", "ci").filter(({ priceId }) => !priceId);
    expect(missing.map(({ bundleId }) => bundleId)).toContain("resident-tax-agent");
  });

  test("credits the unused part on an invoice at once, and offers no other change", () => {
    const products = [{ product: "prod_1", prices: ["price_y"] }];
    const { subscription_update: update, ...others } = portalFeatures(products);
    expect(update).toEqual({ enabled: true, default_allowed_updates: ["price"], proration_behavior: "always_invoice", products });
    expect(others.subscription_cancel.enabled).toBe(false);
  });

  test("writes one mode's id to the catalogue and leaves the rest as it was", () => {
    const written = withPortalId(catalogueText, "test", "bpc_123");
    const before = parseCatalog(catalogueText);
    expect(parseCatalog(written)).toEqual({ ...before, stripePortal: { ...before.stripePortal, test: "bpc_123" } });
    expect(() => withPortalId("[[bundles]]\n", "test", "bpc_123")).toThrow(/no \[stripePortal\] row/);
  });
});

describe("prove-bundle-change", () => {
  const subscription = (price, status = "active") => ({ status, items: { data: [{ price: { id: price } }] } });
  const paid = { status: "paid", lines: { data: [{ amount: -500 }, { amount: 3999 }] } };
  const moves = { fails: false, fromPrice: "vat", toPrice: "pro" };
  const stays = { ...moves, fails: true };

  test("passes a change that is paid with a credit, and a failed one that changed nothing", () => {
    expect(faultsOf(moves, subscription("pro"), paid)).toEqual([]);
    expect(faultsOf(stays, subscription("vat"), { status: "open", lines: { data: [] } })).toEqual([]);
  });

  test("passes a subscription set to end that keeps its date, changed or refused, and fails one that lost it", () => {
    const ending = (price, end = 1830000000) => {
      const item = { price: { id: price }, current_period_end: end };
      return { status: "active", cancel_at_period_end: true, items: { data: [item] } };
    };
    const ends = { ...moves, endsAt: 1830000000 };
    expect(faultsOf(ends, ending("pro"), paid)).toEqual([]);
    expect(faultsOf({ ...ends, refused: true }, ending("vat"), undefined)).toEqual([]);
    expect(faultsOf(ends, ending("pro", 1840000000), paid)).toEqual(["the subscription now ends at 1840000000, not 1830000000"]);
    expect(faultsOf(ends, { ...ending("pro"), cancel_at_period_end: false }, paid)).toEqual(["the subscription is no longer set to end"]);
  });

  test("fails a change that nobody confirmed, one with no credit, and one that Stripe made unpaid", () => {
    expect(faultsOf(moves, subscription("vat"), undefined)).toHaveLength(2);
    expect(faultsOf(moves, subscription("pro"), { status: "paid", lines: { data: [{ amount: 3999 }] } })).toEqual([
      "the invoice credits no unused part",
    ]);
    expect(faultsOf(stays, subscription("pro", "past_due"), { status: "open", lines: { data: [] } })).toHaveLength(2);
  });
});
