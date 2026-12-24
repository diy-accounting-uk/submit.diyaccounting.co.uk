// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-property-tools.js -- what the hosted connector offers a person who lets property, where it lists the
// Income Tax tools. withPropertyTools puts it over the tools of a connector that lists them. A connector that
// does not list them, as on prod, keeps each tool without a word of property.

import { z } from "zod";

import { HOSTED_WRITE_OVERRIDES, newBook } from "./hosted-write-tools.js";

const INCOME_TAX_TOOL = "derive_uk_property_period";

async function newBookWithProperty(session, params = {}) {
  if (params.product === "ltd" && params.property?.length > 0) {
    throw new Error(
      "A Company DIYA-GL book takes no property accounts: they feed a person's own Income Tax return, and the rents of a company " +
        "go on its Company Tax Return. If the person lets the property in their own name, start a bst, taxi or se book with " +
        "property. If the company lets it, start the ltd book without property.",
    );
  }
  return newBook(session, params);
}

export const HOSTED_PROPERTY_OVERRIDES = {
  new_book: {
    ...HOSTED_WRITE_OVERRIDES.new_book,
    description:
      `${HOSTED_WRITE_OVERRIDES.new_book.description} Ask a sole trader whether they let property, in the UK or abroad, and ` +
      "give property: the DIYA-GL book then has the accounts for the rents and the property costs, apart from the trade.",
    inputSchema: {
      ...HOSTED_WRITE_OVERRIDES.new_book.inputSchema,
      property: z
        .array(z.enum(["uk", "foreign"]))
        .optional()
        .describe("bst, taxi and se only: the property that the person lets, uk, foreign or both; left out when they let none"),
    },
    handler: newBookWithProperty,
  },
};

/**
 * The tools of a connector, with those for property where it lists the Income Tax tools.
 * @param {string[]} toolNames - the names that the connector lists
 * @param {Object} overrides - its tools without property
 * @param {Object} propertyOverrides - the tools that take their place
 * @returns {Object}
 */
export function withPropertyTools(toolNames, overrides, propertyOverrides) {
  return toolNames.includes(INCOME_TAX_TOOL) ? { ...overrides, ...propertyOverrides } : overrides;
}
