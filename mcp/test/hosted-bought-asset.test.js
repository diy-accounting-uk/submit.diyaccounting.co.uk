// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-bought-asset.test.js -- add_purchase_line for an asset that the business bought: what it asks, the register entry
// that it writes with the line, and the capital allowance that the saved DIYA-GL book then claims.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BOOK_READ_TOOLS } from "../lib/book-read-tools.js";
import { createSession, openBook } from "../lib/book-tools.js";
import { hostedOverrides, hostedToolNames } from "../lib/hosted-tools.js";
import { HOSTED_WRITE_OVERRIDES } from "../lib/hosted-write-tools.js";
import { fakeBookStore } from "./helpers/fake-book-store.js";

const BASE = "https://ci.submit.diyaccounting.co.uk";
const TOOLS = HOSTED_WRITE_OVERRIDES;
const PURCHASE = {
  postingDate: "2025-06-10",
  accountMainID: "fixed-asset-purchases",
  amount: 10000,
  documentType: "invoice",
  detailComment: "Whitby Motors",
};
const CAR = { assetBought: "car", carOver50gPerKm: false, privateUsePercent: 0 };
const VAN = { assetBought: "van-or-lorry", privateUsePercent: 0 };

// The answers that a Company takes: none about private use.
const answersFor = (product, { privateUsePercent, ...answers }) => (product === "ltd" ? answers : { ...answers, privateUsePercent });

describe("a fixed asset bought through add_purchase_line", () => {
  let store;

  beforeEach(() => {
    vi.stubEnv("DIYA_SUBMIT_BASE_URL", BASE);
    vi.stubEnv("DIY_SUBMIT_BASE_URL", BASE);
    store = fakeBookStore();
    vi.stubGlobal("fetch", store.fetch);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function newSavedBook(product) {
    const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
    await TOOLS.new_book.handler(session, { product, businessName: "Harbour Joinery", yearEnd: "2026-03-31", vatRegistered: false });
    store.calls.length = 0;
    return session;
  }

  const savesOf = () => store.calls.filter(({ method }) => method === "PUT");

  async function openedAgain({ cloud }) {
    const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
    await openBook(session, { cloud: true, bookId: cloud.bookId });
    return session;
  }

  // The capital allowances that the bridge from the accounting profit to the tax profit takes off.
  async function claimOf(session) {
    const { report } = await BOOK_READ_TOOLS.report.handler(session, {});
    return report.values
      .filter(({ key }) => /accounting-profit-to-tax-profit-bridge\/less-(annual-investment|other-capital|capital)-allowance/.test(key))
      .reduce((total, { value }) => total - Number(value), 0);
  }

  it.each([
    ["bst", 1800, 10000],
    ["se", 1800, 10000],
    ["ltd", 1800, 10000],
    ["taxi", 1800, 10000],
  ])("in a %s book claims £%i as a car and £%i as a van, read back from the saved book", async (product, asCar, asVan) => {
    for (const [answers, claim, kind] of [
      [CAR, asCar, "car"],
      [VAN, asVan, "van"],
    ]) {
      const session = await newSavedBook(product);
      const answer = await TOOLS.add_purchase_line.handler(session, { ...PURCHASE, ...answersFor(product, answers) });
      expect(savesOf()).toHaveLength(1);
      expect(savesOf()[0].body.change).toEqual({ tool: "add_purchase_line", editCount: 1 });

      const { book, lines } = await openedAgain(session);
      expect(lines.at(-1)).toMatchObject({ "entryNumber": answer.entryNumber, "amount": 10000, "diya-gl:assetID": "FA-001" });
      expect(book.fixedAssets).toHaveLength(1);
      expect(book.fixedAssets[0]).toMatchObject({ assetID: "FA-001", [kind]: true, cost: 10000, description: "Whitby Motors" });
      expect(book.fixedAssets[0].class).toBe(["se", "ltd"].includes(product) ? "motorVehicles" : undefined);
      expect(await claimOf(await openedAgain(session))).toBe(claim);
      expect(answer.movedFigures.length).toBeGreaterThan(0);
    }
  });

  it.each([
    ["se", 600],
    ["ltd", 600],
    ["taxi", 600],
    ["bst", 1800],
  ])("in a %s book claims £%i for a car over 50g/km, and says when that is too high", async (product, claim) => {
    const session = await newSavedBook(product);
    const answers = answersFor(product, { ...CAR, carOver50gPerKm: true });
    const answer = await TOOLS.add_purchase_line.handler(session, { ...PURCHASE, ...answers });
    const saved = await openedAgain(session);
    expect(saved.book.fixedAssets[0]).toMatchObject({ car: true, capitalAllowancePool: "special" });
    expect(await claimOf(saved)).toBe(claim);
    if (product === "bst")
      expect(answer.claimWarning).toMatch(/no 6% rate.*the claim is too high.*Self Employed DIYA-GL book has the 6% rate/);
    else expect(answer).not.toHaveProperty("claimWarning");
  });

  it("claims the business share alone of an asset with private use, which is a pool of its own", async () => {
    const session = await newSavedBook("se");
    await TOOLS.add_purchase_line.handler(session, { ...PURCHASE, ...CAR, privateUsePercent: 40 });
    const saved = await openedAgain(session);
    expect(saved.book.fixedAssets[0]).toMatchObject({ privateUseProportion: 0.4, singleAssetPool: true });
    expect(await claimOf(saved)).toBe(1080);
  });

  it("puts other equipment in the plant class, and a purpose-built taxi in a Taxi Driver book", async () => {
    const joinery = await newSavedBook("se");
    await TOOLS.add_purchase_line.handler(joinery, { ...PURCHASE, assetBought: "other-equipment", privateUsePercent: 0 });
    expect(joinery.book.fixedAssets[0]).toMatchObject({ class: "plantMachinery" });
    expect(await claimOf(joinery)).toBe(10000);

    const cab = await newSavedBook("taxi");
    await TOOLS.add_purchase_line.handler(cab, { ...PURCHASE, assetBought: "purpose-built-taxi", privateUsePercent: 0 });
    expect(cab.book.fixedAssets[0]).toMatchObject({ purposeBuiltTaxi: true });
    expect(await claimOf(cab)).toBe(10000);
  });

  it("asks what was bought while an answer is missing, and saves nothing", async () => {
    const session = await newSavedBook("se");
    const { book, lines } = session;
    const asked = await TOOLS.add_purchase_line.handler(session, PURCHASE);
    expect(asked.instruction).toBe(
      "What did you buy for £10,000.00 on 10 June 2025: a car, a van or lorry, or other equipment? " +
        "If it is a car, are its CO2 emissions over 50g/km? The V5C registration certificate gives them. " +
        "What percentage of its use is private? Say 0 if all of it is for the business.",
    );
    expect(asked.askFirst).toMatch(
      /^Nothing was saved\..*never answer for them.*assetBought, carOver50gPerKm for a car, and privateUsePercent\.$/,
    );
    expect(asked).not.toHaveProperty("entryNumber");

    const stillAsked = await TOOLS.add_purchase_line.handler(session, { ...PURCHASE, assetBought: "car", privateUsePercent: 0 });
    expect(stillAsked.instruction).toBe("Are the car's CO2 emissions over 50g/km? The V5C registration certificate gives them.");
    expect(savesOf()).toEqual([]);
    expect(session.book).toBe(book);
    expect(session.lines).toBe(lines);
  });

  it("asks a Company nothing of private use, and a taxi driver of a purpose-built taxi", async () => {
    const company = await TOOLS.add_purchase_line.handler(await newSavedBook("ltd"), PURCHASE);
    expect(company.instruction).not.toContain("private");
    expect(company.askFirst).not.toContain("privateUsePercent");
    const driver = await TOOLS.add_purchase_line.handler(await newSavedBook("taxi"), PURCHASE);
    expect(driver.instruction).toContain("a purpose-built taxi, a car, a van or lorry, or other equipment?");
  });

  it.each([
    ["ltd", { ...CAR, privateUsePercent: 20 }, "A Company DIYA-GL book takes no private use of an asset"],
    ["se", { assetBought: "purpose-built-taxi", privateUsePercent: 0 }, "Only a Taxi Driver DIYA-GL book"],
    ["se", { ...VAN, carOver50gPerKm: true }, "carOver50gPerKm is for a car, and this is a van or lorry"],
    ["se", { ...CAR, accountMainID: "motor-expenses" }, "are for a purchase of a fixed asset"],
    ["se", { ...CAR, documentType: "credit-note" }, "are for a purchase of a fixed asset"],
  ])("in a %s book refuses %o, and saves nothing", async (product, fields, words) => {
    const session = await newSavedBook(product);
    await expect(TOOLS.add_purchase_line.handler(session, { ...PURCHASE, ...fields })).rejects.toThrow(words);
    expect(savesOf()).toEqual([]);
    expect(session.book).not.toHaveProperty("fixedAssets");
  });

  it("numbers each asset, and adds a second payment for one on the register without a question", async () => {
    const session = await newSavedBook("se");
    await TOOLS.add_purchase_line.handler(session, { ...PURCHASE, ...VAN });
    await TOOLS.add_purchase_line.handler(session, { ...PURCHASE, ...CAR });
    expect(session.book.fixedAssets.map(({ assetID }) => assetID)).toEqual(["FA-001", "FA-002"]);
    const fittings = await TOOLS.add_purchase_line.handler(session, { ...PURCHASE, amount: 500, assetID: "FA-001" });
    expect(fittings.entryNumber).toBe("TXN-0003");
    expect(session.book.fixedAssets).toHaveLength(2);
    await expect(TOOLS.add_purchase_line.handler(session, { ...PURCHASE, ...VAN, assetID: "FA-001" })).rejects.toThrow(
      "FA-001 is on the fixed asset register already",
    );
  });

  it("undo_book_change takes the line and its entry back together", async () => {
    const session = await newSavedBook("se");
    await TOOLS.add_purchase_line.handler(session, { ...PURCHASE, ...CAR });
    await TOOLS.undo_book_change.handler(session, {});
    const { book, lines } = await openedAgain(session);
    expect(lines).toEqual([]);
    expect(book).not.toHaveProperty("fixedAssets");
  });

  it("change_line and remove_line keep the register in step with the purchase", async () => {
    const session = await newSavedBook("se");
    const { entryNumber } = await TOOLS.add_purchase_line.handler(session, { ...PURCHASE, ...CAR });
    await TOOLS.change_line.handler(session, { entryNumber, amount: 5000, postingDate: "2025-07-01" });
    expect(session.book.fixedAssets).toEqual([expect.objectContaining({ car: true, cost: 5000, acquiredDate: "2025-07-01" })]);
    expect(await claimOf(session)).toBe(900);

    await TOOLS.change_line.handler(session, { entryNumber, accountMainID: "motor-expenses" });
    expect(session.book).not.toHaveProperty("fixedAssets");
    expect(session.lines[0]).not.toHaveProperty("diya-gl:assetID");

    const van = await TOOLS.add_purchase_line.handler(session, { ...PURCHASE, ...VAN });
    const removed = await TOOLS.remove_line.handler(session, { entryNumber: van.entryNumber, reason: "Bought by someone else" });
    expect(session.book).not.toHaveProperty("fixedAssets");
    expect(removed.movedFigures.find(({ key }) => key.includes("cost-carried-forward"))?.after ?? "0").toBe("0");
  });

  it("asks the same where the connector lists the tools for property", async () => {
    const session = await newSavedBook("se");
    const { add_purchase_line: tool } = hostedOverrides(hostedToolNames("ci"));
    expect((await tool.handler(session, PURCHASE)).instruction).toContain("What did you buy");
    await tool.handler(session, { ...PURCHASE, ...CAR });
    expect(session.book.fixedAssets).toHaveLength(1);
    expect(Object.keys(tool.inputSchema)).toEqual(
      expect.arrayContaining(["propertyRef", "assetBought", "carOver50gPerKm", "privateUsePercent"]),
    );
  });
});
