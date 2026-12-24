// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-property-tools.test.js -- what the hosted connector offers a person who lets property, and that a connector
// with no Income Tax tools says nothing of it.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";

import { createSession } from "../lib/book-tools.js";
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
    ["bst", ["uk"], ["4100", "6500"], ["4150", "6550"]],
    ["se", ["foreign"], ["4150", "6550"], ["4100", "6500"]],
    ["taxi", ["uk", "foreign"], ["4100", "6500", "4150", "6550"], []],
    ["bst", undefined, [], ["4100", "6500", "4150", "6550"]],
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
});
