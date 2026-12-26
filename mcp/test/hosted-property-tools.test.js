// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-property-tools.test.js -- what the hosted connector offers a person who lets property, and that a connector
// with no Income Tax tools says nothing of it.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { closePeriod } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-filings.js";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";

import { createSession } from "../lib/book-tools.js";
import { ITSA_TOOLS } from "../lib/itsa-tools.js";
import { HOSTED_TOOL_NAMES, hostedOverrides, hostedToolNames, REVIEWER_GROUP } from "../lib/hosted-tools.js";
import { handleMcpRequest } from "../lib/http.js";
import { fakeBookStore } from "./helpers/fake-book-store.js";

const BASE = "https://ci.submit.diyaccounting.co.uk";
const tools = hostedOverrides(HOSTED_TOOL_NAMES);

async function listedTools(toolNames) {
  const request = new Request(`${BASE}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", "accept": "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  const answer = await (await handleMcpRequest(request, { session: createSession(), toolNames })).json();
  return Object.fromEntries(answer.result.tools.map((tool) => [tool.name, tool]));
}

// new_book as the directories have reviewed it on prod.
const PROD_NEW_BOOK = {
  description:
    "Starts an empty DIYA-GL book for a new business (the product's starting accounts, the twelve months to the year " +
    "end and that year's tax rates) and saves it in the person's DIY Accounting Submit account as a new book, which " +
    "becomes the open one. Use this when the person starts keeping their records for a new business. It changes no " +
    "other DIYA-GL book and does not file anything.",
  properties: {
    product: {
      type: "string",
      enum: ["bst", "taxi", "se", "ltd"],
      description: "bst (Basic Sole Trader), taxi (Taxi Driver), se (Self Employed) or ltd (Limited Company)",
    },
    businessName: { type: "string", description: "The business or company name" },
    yearEnd: { type: "string", description: "The last day of the first accounting year, YYYY-MM-DD" },
    vatRegistered: { type: "boolean", description: "se and ltd only: the business is VAT registered" },
    clientId: { type: "string", description: "A practice client's id, to keep the DIYA-GL book in that client's set" },
  },
  required: ["product", "businessName", "yearEnd"],
};

describe("a connector with no Income Tax tools", () => {
  it.each([
    ["prod", hostedToolNames("prod")],
    ["a directory's reviewer on ci", hostedToolNames("ci", [REVIEWER_GROUP])],
  ])("lists new_book as it was reviewed: %s", async (_where, names) => {
    const { description, inputSchema } = (await listedTools(names)).new_book;
    expect(description).toBe(PROD_NEW_BOOK.description);
    expect(inputSchema.properties).toEqual(PROD_NEW_BOOK.properties);
    expect(inputSchema.required).toEqual(PROD_NEW_BOOK.required);
  });
});

describe("the tools for property", () => {
  const LINE_TOOLS = ["add_sale_line", "add_purchase_line", "add_bank_line", "change_line"];

  it("show on a connector with the Income Tax tools alone", async () => {
    const [ci, prod] = [await listedTools(hostedToolNames("ci")), await listedTools(hostedToolNames("prod"))];
    expect(Object.keys(ci)).toContain("set_properties");
    expect(Object.keys(prod)).not.toContain("set_properties");
    for (const name of LINE_TOOLS) {
      expect(Object.keys(ci[name].inputSchema.properties), name).toContain("propertyRef");
      expect(Object.keys(prod[name].inputSchema.properties), name).not.toContain("propertyRef");
      expect(prod[name].description, name).not.toMatch(/propert/i);
    }
  });
});

describe("a connector with the Income Tax tools", () => {
  let store;

  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = BASE;
    process.env.DIY_SUBMIT_BASE_URL = BASE;
    store = fakeBookStore();
    vi.stubGlobal("fetch", store.fetch);
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    delete process.env.DIY_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("asks in new_book whether the person lets property", async () => {
    const { new_book: newBook } = await listedTools(hostedToolNames("ci"));
    expect(newBook.description).toContain("whether they let property");
    expect(newBook.inputSchema.properties.property.items.enum).toEqual(["uk", "foreign"]);
  });

  it.each([
    [
      "bst",
      ["uk"],
      ["uk-property-total-rent", "uk-property-rent-rates-insurance-and-ground-rents"],
      ["foreign-property-rents-and-other-receipts", "foreign-property-rent-rates-insurance-and-ground-rents"],
    ],
    [
      "se",
      ["foreign"],
      ["foreign-property-rents-and-other-receipts", "foreign-property-rent-rates-insurance-and-ground-rents"],
      ["uk-property-total-rent", "uk-property-rent-rates-insurance-and-ground-rents"],
    ],
    [
      "taxi",
      ["uk", "foreign"],
      [
        "uk-property-total-rent",
        "uk-property-rent-rates-insurance-and-ground-rents",
        "foreign-property-rents-and-other-receipts",
        "foreign-property-rent-rates-insurance-and-ground-rents",
      ],
      [],
    ],
    [
      "bst",
      undefined,
      [],
      [
        "uk-property-total-rent",
        "uk-property-rent-rates-insurance-and-ground-rents",
        "foreign-property-rents-and-other-receipts",
        "foreign-property-rent-rates-insurance-and-ground-rents",
      ],
    ],
  ])("new_book gives a %s book the accounts of the property let: %s", async (product, property, held, absent) => {
    const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
    const input = { product, businessName: "Marlow Lettings", yearEnd: "2027-04-05", ...(property ? { property } : {}) };
    expect(z.object(tools.new_book.inputSchema).safeParse(input).success).toBe(true);
    await tools.new_book.handler(session, input);

    const put = store.calls.find((call) => call.method === "PUT");
    const { book } = await readBookSource(Buffer.from(put.body.zipBase64, "base64"), "new.zip", { products: PRODUCTS });
    const accounts = Object.keys({ ...book.accounts.sales, ...book.accounts.purchases });
    expect(accounts).toEqual(expect.arrayContaining(held));
    expect(accounts.filter((code) => absent.includes(code))).toEqual([]);
  });

  it("new_book refuses property for a company, says why, and saves nothing", async () => {
    const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
    const company = { product: "ltd", businessName: "Marlow Lettings Ltd", yearEnd: "2027-03-31" };
    await expect(tools.new_book.handler(session, { ...company, property: ["uk"] })).rejects.toThrow(
      /the rents of a company go on its Company Tax Return/,
    );
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
    await tools.new_book.handler(session, { ...company, property: [] });
    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(1);
  });

  const NICE = { propertyRef: "NICE", name: "Rue Verdi, Nice", location: "foreign", countryCode: "FRA" };
  const MILL = { propertyRef: "MILL", name: "2 Mill Lane", location: "uk" };
  const RENT = { postingDate: "2026-05-04", accountMainID: "foreign-property-rents-and-other-receipts", amount: 700 };
  const QUARTER = { periodStartDate: "2026-04-06", periodEndDate: "2026-07-05" };
  const CLOSED = { periodStart: "2026-05-01", periodEnd: "2026-05-31", closedDate: "2026-06-10" };
  const puts = () => store.calls.filter((call) => call.method === "PUT");
  const entryOf = (session, number) => session.lines.find((line) => line.entryNumber === number);

  async function landlord(properties = [NICE, MILL], product = "bst") {
    const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
    await tools.new_book.handler(session, { product, businessName: "Marlow Lettings", yearEnd: "2027-04-05", property: ["uk", "foreign"] });
    if (properties.length > 0) await tools.set_properties.handler(session, { properties });
    store.calls.length = 0;
    return session;
  }

  it("keeps the list, the lines and what made each version from the first property to the foreign figures", async () => {
    const session = await landlord([]);
    const listed = await tools.set_properties.handler(session, { properties: [{ ...NICE, hmrcPropertyId: "8e8b8450-dc1b-4360" }, MILL] });
    expect(listed).toMatchObject({ version: 2, previousVersion: 1, movedFigures: [] });
    expect(listed.properties.map(({ propertyRef }) => propertyRef)).toEqual(["NICE", "MILL"]);
    expect(puts().at(-1).body.change).toEqual({ tool: "set_properties", editCount: 1 });

    const added = await tools.add_sale_line.handler(session, { ...RENT, propertyRef: "NICE" });
    expect(entryOf(session, added.entryNumber)["diya-gl:propertyRef"]).toBe("NICE");
    await tools.add_purchase_line.handler(session, {
      ...RENT,
      accountMainID: "foreign-property-repairs-and-maintenance",
      amount: 80,
      propertyRef: "NICE",
    });
    const { entries } = await ITSA_TOOLS.derive_foreign_property_period.handler(session, QUARTER);
    expect(entries).toEqual([
      {
        propertyId: "8e8b8450-dc1b-4360",
        income: { rentIncome: { rentAmount: 700 } },
        expenses: { repairsAndMaintenance: 80 },
      },
    ]);

    const zip = Buffer.from(puts().at(-1).body.zipBase64, "base64");
    const { book, lines } = await readBookSource(zip, "b.zip", { products: PRODUCTS });
    expect(book["diya-gl:properties"]).toHaveLength(2);
    expect(lines.map((line) => line["diya-gl:propertyRef"])).toEqual(["NICE", "NICE"]);
    expect(book["diya-gl:history"].map(({ op }) => op)).toEqual(["setProperties", "addSaleLine", "addPurchaseLine"]);
  });

  it("refuses a foreign line with no property at once, with the foreign properties to choose from, and saves nothing", async () => {
    const session = await landlord();
    await expect(tools.add_sale_line.handler(session, RENT)).rejects.toThrow(
      /^TXN-0001 is on the foreign property account Foreign rents and other receipts \(foreign-property-rents-and-other-receipts\) and names no property\. .* one of these: NICE \(Rue Verdi, Nice\)\.$/,
    );
    await expect(tools.add_sale_line.handler(session, { ...RENT, propertyRef: "ROME" })).rejects.toThrow(/lists no property ROME.*NICE/);
    await expect(tools.add_sale_line.handler(session, { ...RENT, propertyRef: "MILL" })).rejects.toThrow(
      /MILL \(2 Mill Lane\) is a UK property/,
    );
    expect(puts()).toHaveLength(0);
    expect(session.lines).toHaveLength(0);
    await expect(tools.add_sale_line.handler(await landlord([]), RENT)).rejects.toThrow(
      /no foreign property yet: add it with set_properties/,
    );
  });

  it("takes a UK line with a property or without one", async () => {
    const session = await landlord();
    await tools.add_sale_line.handler(session, { ...RENT, accountMainID: "uk-property-total-rent" });
    await tools.add_purchase_line.handler(session, { ...RENT, accountMainID: "uk-property-repairs-and-maintenance", propertyRef: "MILL" });
    expect(session.lines.map((line) => line["diya-gl:propertyRef"])).toEqual([undefined, "MILL"]);
  });

  it("change_line moves a line to another property, and to a foreign account only with its property", async () => {
    const session = await landlord([NICE, MILL, { ...NICE, propertyRef: "LYON", name: "Quai 4, Lyon" }]);
    const { entryNumber } = await tools.add_sale_line.handler(session, { ...RENT, accountMainID: "uk-property-total-rent" });
    store.calls.length = 0;
    await expect(
      tools.change_line.handler(session, { entryNumber, accountMainID: "foreign-property-rents-and-other-receipts" }),
    ).rejects.toThrow(/names no property.*NICE.*LYON/);
    await expect(tools.change_line.handler(session, { entryNumber })).rejects.toThrow(/at least one field to change: .*propertyRef/);
    await expect(tools.change_line.handler(session, { entryNumber: "TXN-99", propertyRef: "NICE" })).rejects.toThrow(
      /No line has .*TXN-99/,
    );
    expect(puts()).toHaveLength(0);

    await tools.change_line.handler(session, {
      entryNumber,
      accountMainID: "foreign-property-rents-and-other-receipts",
      amount: 650,
      propertyRef: "NICE",
    });
    expect(entryOf(session, entryNumber)).toMatchObject({
      "accountMainID": "foreign-property-rents-and-other-receipts",
      "amount": 650,
      "diya-gl:propertyRef": "NICE",
    });
    await tools.change_line.handler(session, { entryNumber, propertyRef: "LYON" });
    expect(entryOf(session, entryNumber)["diya-gl:propertyRef"]).toBe("LYON");
    expect(puts().map(({ body }) => body.change.tool)).toEqual(["change_line", "change_line"]);
    await expect(tools.change_line.handler(session, { entryNumber, propertyRef: null })).rejects.toThrow(/names no property/);
  });

  it("change_line leaves the property of a line in a closed period", async () => {
    const session = await landlord();
    const { entryNumber } = await tools.add_sale_line.handler(session, { ...RENT, accountMainID: "uk-property-total-rent" });
    session.book = closePeriod(session.book, session.lines, { ...CLOSED, reason: "May is agreed" });
    await expect(tools.change_line.handler(session, { entryNumber, propertyRef: "MILL" })).rejects.toThrow(/locked by/);
  });

  it("a reversed foreign line keeps its property", async () => {
    const session = await landlord();
    const { entryNumber } = await tools.add_sale_line.handler(session, { ...RENT, propertyRef: "NICE" });
    await tools.reverse_entry.handler(session, { entryNumber, reason: "Entered twice" });
    expect(session.lines.map((line) => line["diya-gl:propertyRef"])).toEqual(["NICE", "NICE"]);
  });

  it("set_properties keeps a property that has lines, and what is left out of one on the list", async () => {
    const session = await landlord([{ ...NICE, hmrcPropertyId: "ID-1", jointlyLet: true, expensesAtYearEnd: true, share: 0.5 }, MILL]);
    await tools.add_sale_line.handler(session, { ...RENT, propertyRef: "NICE" });
    await expect(tools.set_properties.handler(session, { properties: [MILL] })).rejects.toThrow(/^NICE \(Rue Verdi, Nice\) has 1 line/);
    await expect(
      tools.set_properties.handler(session, { properties: [{ propertyRef: "NICE", name: "Nice", location: "uk" }] }),
    ).rejects.toThrow(/NICE \(Nice\) is a UK property/);

    const { properties } = await tools.set_properties.handler(session, { properties: [{ ...NICE, name: "Rue Verdi 3" }] });
    expect(properties).toEqual([
      { ...NICE, name: "Rue Verdi 3", hmrcPropertyId: "ID-1", jointlyLet: true, expensesAtYearEnd: true, share: 0.5 },
    ]);
    const alone = await tools.set_properties.handler(session, { properties: [{ ...NICE, hmrcPropertyId: null, jointlyLet: false }] });
    expect(alone.properties).toEqual([{ ...NICE, jointlyLet: false }]);
  });

  it.each([
    ["a foreign property with no country", { ...NICE, countryCode: undefined }, /no country/],
    ["a UK property called foreign", { ...NICE, countryCode: "GBR" }, /is in the UK/],
    ["a UK property with a country", { ...MILL, countryCode: "FRA" }, /is a UK property/],
    ["a share of a property let alone", { ...MILL, share: 0.5 }, /not let jointly/],
  ])("set_properties refuses %s, and saves nothing", async (_what, property, words) => {
    const session = await landlord();
    await expect(tools.set_properties.handler(session, { properties: [property] })).rejects.toThrow(words);
    await expect(tools.set_properties.handler(session, { properties: [MILL, MILL] })).rejects.toThrow(/MILL twice/);
    expect(puts()).toHaveLength(0);
  });

  it("set_properties refuses a company's DIYA-GL book and says why", async () => {
    const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
    await tools.new_book.handler(session, { product: "ltd", businessName: "Marlow Lettings Ltd", yearEnd: "2027-03-31" });
    await expect(tools.set_properties.handler(session, { properties: [MILL] })).rejects.toThrow(/its Company Tax Return/);
  });

  it("undo_book_change takes back a new list of properties", async () => {
    const session = await landlord();
    await tools.set_properties.handler(session, { properties: [NICE] });
    await tools.undo_book_change.handler(session, {});
    expect(session.book["diya-gl:properties"].map(({ propertyRef }) => propertyRef)).toEqual(["NICE", "MILL"]);
  });
});
