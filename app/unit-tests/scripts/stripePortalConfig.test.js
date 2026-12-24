// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { loadCatalogFromRoot, parseCatalog } from "@app/services/productCatalog.js";
import { changeTargets, parseArgs, portalFeatures, withPortalId } from "../../../infra/stripe/portal-config.js";
import { check, faultsOf, verdictOf } from "../../../infra/stripe/prove-bundle-change.js";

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
    expect(faultsOf(ends, ending("pro", 1840000000), paid)).toEqual([expect.stringContaining("the subscription now ends at")]);
    expect(faultsOf(ends, { ...ending("pro"), cancel_at_period_end: false }, paid)).toEqual(["the subscription is no longer set to end"]);
  });

  test("a monthly subscription set to end that changes to yearly passes when the end moves with the period paid for", async () => {
    const monthEnd = 1802592000;
    const yearEnd = 1831536000;
    const proof = { ...moves, name: "a case", endsAt: monthEnd, changesInterval: true };
    const changed = (end, fields) => ({
      status: "active",
      cancel_at_period_end: true,
      items: { data: [{ price: { id: "pro" }, current_period_end: end }] },
      ...fields,
    });
    expect(faultsOf(proof, changed(yearEnd), paid)).toEqual([]);
    expect(faultsOf(proof, changed(yearEnd, { cancel_at: yearEnd }), paid)).toEqual([]);
    expect(faultsOf(proof, changed(monthEnd), paid)).toEqual(["the longer period did not move the end"]);
    // A year is paid for, and the subscription still ends after the month.
    expect(verdictOf(proof, changed(yearEnd, { cancel_at: monthEnd }), paid).verdict).toBe("FAIL");

    const printed = vi.spyOn(console, "log").mockImplementation(() => {});
    const invoice = { ...paid, billing_reason: "subscription_update", total: 3499 };
    await check({ subscriptions: { retrieve: async () => changed(yearEnd) }, invoices: { list: async () => ({ data: [invoice] }) } }, [
      proof,
    ]);
    expect(printed.mock.calls.flat().join("\n")).toContain(
      `end date before ${new Date(monthEnd * 1000).toISOString()}, after ${new Date(yearEnd * 1000).toISOString()}`,
    );
    printed.mockRestore();
  });

  test.each([
    ["one that should be paid", moves],
    ["one whose card should be declined", stays],
    ["one of a subscription set to end", { ...moves, endsAt: 1830000000 }],
  ])("a case that nobody confirmed is not tried: %s", async (name, proof) => {
    expect(verdictOf(proof, subscription("vat"), undefined).verdict).toBe("NOT TRIED");
    const printed = vi.spyOn(console, "log").mockImplementation(() => {});
    const stripe = {
      subscriptions: { retrieve: async () => subscription("vat") },
      invoices: { list: async () => ({ data: [{ billing_reason: "subscription_create", status: "paid" }] }) },
    };
    await expect(check(stripe, [{ ...proof, name: "a case" }])).rejects.toThrow("1 of 1 cases did not pass");
    expect(printed.mock.calls[0][0]).toMatch(/^NOT TRIED a case/);
    printed.mockRestore();
  });

  test("a change that Stripe refused to open needs no confirmation, and one with a declined card passes on its open invoice", () => {
    expect(verdictOf({ ...moves, refused: true }, subscription("vat"), undefined).verdict).toBe("PASS");
    expect(verdictOf(stays, subscription("vat"), { status: "open", lines: { data: [] } }).verdict).toBe("PASS");
  });

  test("fails a new price with no invoice, one with no credit, and one that Stripe made unpaid", () => {
    expect(verdictOf(moves, subscription("pro"), undefined).verdict).toBe("FAIL");
    expect(faultsOf(moves, subscription("pro"), { status: "paid", lines: { data: [{ amount: 3999 }] } })).toEqual([
      "the invoice credits no unused part",
    ]);
    expect(faultsOf(stays, subscription("pro", "past_due"), { status: "open", lines: { data: [] } })).toHaveLength(2);
  });
});
