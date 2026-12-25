// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-property-tools.js -- what the hosted connector offers a person who lets property, where it lists the
// Income Tax tools. withPropertyTools puts it over the tools of a connector that lists them. A connector that
// does not list them, as on prod, keeps each tool without a word of property.

import { recordChange } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-history.js";
import { refuseLockedLine } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-filings.js";
import { PROPERTIES_FIELD, PROPERTY_REF_FIELD, propertyAccount } from "@diy-accounting-uk/diya-gl/dist/app/lib/property-accounts.js";
import { productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { z } from "zod";
import { accountNameAndId } from "../../app/services/accountNames.js";

import {
  addLine,
  applyEdits,
  changeLine,
  CONNECTOR_AUTHOR,
  CONNECTOR_VIA,
  HOSTED_WRITE_OVERRIDES,
  lineOfInput,
  newBook,
  nextEntryNumber,
  requireCloudBook,
  SAVED_AS_NEXT_VERSION,
} from "./hosted-write-tools.js";
import { CHANGES_OUTSIDE_UNDOABLE } from "./tool-annotations.js";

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

const without = (record, fields) => Object.fromEntries(Object.entries(record).filter(([field]) => !fields.includes(field)));

const LOCATION_WORDS = { uk: "UK", foreign: "foreign" };
const propertiesOf = (book) => book[PROPERTIES_FIELD] ?? [];

// The properties of the open book to choose from, at one location or at both.
function choiceOf(book, location) {
  const listed = propertiesOf(book).filter((property) => !location || property.location === location);
  const kind = location ? `${LOCATION_WORDS[location]} property` : "property";
  if (listed.length === 0) return `The DIYA-GL book lists no ${kind} yet: add it with set_properties, then give its propertyRef.`;
  const choice = listed.map(({ propertyRef, name }) => `${propertyRef} (${name})`).join(", ");
  return `Give the propertyRef of one of these: ${choice}.`;
}

// The accounts take their property at the entry, so that no figure is refused later for a line that names none.
function requireItsProperty(book, line) {
  const { entryNumber, accountMainID } = line;
  const propertyRef = line[PROPERTY_REF_FIELD];
  const isPosted = line.sourceJournalID === "sales" || line.sourceJournalID === "purchases";
  const location = isPosted ? propertyAccount(accountMainID)?.location : undefined;
  if (propertyRef === undefined) {
    if (location !== "foreign") return;
    throw new Error(
      `${entryNumber} is on the foreign property account ${accountNameAndId(book, accountMainID)} and names no property. ${choiceOf(book, location)}`,
    );
  }
  const property = propertiesOf(book).find((each) => each.propertyRef === propertyRef);
  if (!property) throw new Error(`The DIYA-GL book lists no property ${propertyRef}. ${choiceOf(book, location)}`);
  if (location && property.location !== location) {
    throw new Error(
      `${entryNumber} is on the ${LOCATION_WORDS[location]} property account ${accountNameAndId(book, accountMainID)}, and ${propertyRef} (${property.name}) is a ` +
        `${LOCATION_WORDS[property.location]} property. ${choiceOf(book, location)}`,
    );
  }
}

const PROPERTY_REF_WORDS =
  "The propertyRef of the property that the line belongs to, as the book tool lists it. A line on a foreign property account " +
  "needs one; a line on a UK property account has one when the property is let jointly. The chart tool lists the property accounts";

const LINE_TOOLS = {
  add_sale_line: { journal: "sales", edit: "addSaleLine" },
  add_purchase_line: { journal: "purchases", edit: "addPurchaseLine" },
  add_bank_line: { journal: "bank", edit: "addBankLine" },
};

function addLineWithProperty(tool, { journal, edit }) {
  const plain = HOSTED_WRITE_OVERRIDES[tool];
  return {
    ...plain,
    description: `${plain.description} propertyRef names the property that the line belongs to, for a person who lets property.`,
    inputSchema: { ...plain.inputSchema, propertyRef: z.string().optional().describe(PROPERTY_REF_WORDS) },
    handler: (session, { propertyRef, ...fields } = {}) => {
      const line = { ...lineOfInput(fields), ...(propertyRef === undefined ? {} : { [PROPERTY_REF_FIELD]: propertyRef }) };
      requireCloudBook(session);
      line.entryNumber ||= nextEntryNumber(session.lines);
      requireItsProperty(session.book, { ...line, sourceJournalID: journal });
      return addLine(session, { journal, edit, tool }, line);
    },
  };
}

const recorded = (before, after, op, tool) => recordChange({ before, after, op, by: CONNECTOR_AUTHOR, via: CONNECTOR_VIA, tool });

function withLineProperty({ book, lines }, entryNumber, propertyRef) {
  const changed = lines.map((line) => {
    if (line.entryNumber !== entryNumber) return line;
    refuseLockedLine(book, line, "change_line");
    const rest = without(line, [PROPERTY_REF_FIELD]);
    const moved = propertyRef === null ? rest : { ...rest, [PROPERTY_REF_FIELD]: propertyRef };
    requireItsProperty(book, moved);
    return moved;
  });
  return recorded({ book, lines }, { book, lines: changed }, "setLineProperty", "change_line");
}

async function changeLineWithProperty(session, { propertyRef, ...fields } = {}) {
  const { entryNumber } = fields;
  const others = Object.keys(fields).filter((field) => field !== "entryNumber" && fields[field] !== undefined);
  if (propertyRef === undefined && others.length === 0) {
    const names = Object.keys(HOSTED_PROPERTY_OVERRIDES.change_line.inputSchema).filter((name) => name !== "entryNumber");
    throw new Error(`change_line needs at least one field to change: ${names.join(", ")}`);
  }
  return changeLine(session, fields, (edited) => {
    if (!edited.lines.some((line) => line.entryNumber === entryNumber)) throw new Error(`No line has the entryNumber ${entryNumber}`);
    const { book, lines } = propertyRef === undefined ? edited : withLineProperty(edited, entryNumber, propertyRef);
    requireItsProperty(
      book,
      lines.find((line) => line.entryNumber === entryNumber),
    );
    return { book, lines };
  });
}

// The fields that a property has only while it is abroad, or let jointly.
const FOREIGN_FIELDS = ["countryCode", "hmrcPropertyId"];
const JOINT_FIELDS = ["expensesAtYearEnd", "share"];

// A field left out of a property that the book lists keeps its value, so a new list loses none of HMRC's IDs.
function propertyFrom(given, stored) {
  const kept = without(stored ?? {}, [
    ...(given.location === "uk" ? FOREIGN_FIELDS : []),
    ...(given.jointlyLet === false ? JOINT_FIELDS : []),
  ]);
  const property = Object.fromEntries(Object.entries({ ...kept, ...given }).filter(([, value]) => value !== null && value !== undefined));
  const called = `${property.propertyRef} (${property.name})`;
  if (property.location === "foreign" && !property.countryCode) {
    throw new Error(`${called} is a foreign property with no country. Give its countryCode, such as FRA for France.`);
  }
  if (property.location === "foreign" && property.countryCode === "GBR") {
    throw new Error(`${called} is in the UK. Give it the location uk and no countryCode.`);
  }
  if (property.location === "uk" && FOREIGN_FIELDS.some((field) => property[field] !== undefined)) {
    throw new Error(`${called} is a UK property. countryCode and hmrcPropertyId are for a foreign property.`);
  }
  if (property.jointlyLet !== true && JOINT_FIELDS.some((field) => property[field] !== undefined)) {
    throw new Error(`${called} is not let jointly. expensesAtYearEnd and share are for a property with jointlyLet true.`);
  }
  return property;
}

function withProperties({ book, lines }, given) {
  const stored = new Map(propertiesOf(book).map((property) => [property.propertyRef, property]));
  const properties = given.map((property) => propertyFrom(property, stored.get(property.propertyRef)));
  const refs = properties.map(({ propertyRef }) => propertyRef);
  const twice = refs.find((ref, index) => refs.indexOf(ref) !== index);
  if (twice !== undefined) throw new Error(`The list has the propertyRef ${twice} twice. Each property has its own.`);

  const rest = without(book, [PROPERTIES_FIELD]);
  const changed = properties.length > 0 ? { ...rest, [PROPERTIES_FIELD]: properties } : rest;
  for (const { propertyRef, name } of stored.values()) {
    const count = lines.filter((line) => line[PROPERTY_REF_FIELD] === propertyRef).length;
    if (count > 0 && !refs.includes(propertyRef)) {
      throw new Error(
        `${propertyRef} (${name}) has ${count} ${count === 1 ? "line" : "lines"} in the DIYA-GL book, so it stays on the list. ` +
          "Give the whole list with it, or move its lines to another property with change_line first.",
      );
    }
  }
  for (const line of lines) if (line[PROPERTY_REF_FIELD] !== undefined) requireItsProperty(changed, line);
  return recorded({ book, lines }, { book: changed, lines }, "setProperties", "set_properties");
}

async function setProperties(session, { properties = [] } = {}) {
  requireCloudBook(session);
  if (productOf(session.book) === "ltd") {
    throw new Error(
      "A Company DIYA-GL book lists no properties: the list is for a person's own Income Tax return, and the rents of a company go on " +
        "its Company Tax Return.",
    );
  }
  const answer = await applyEdits(session, "set_properties", [], (start) => withProperties(start, properties));
  return { ...answer, properties: propertiesOf(session.book) };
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
  ...Object.fromEntries(Object.entries(LINE_TOOLS).map(([tool, line]) => [tool, addLineWithProperty(tool, line)])),
  change_line: {
    ...HOSTED_WRITE_OVERRIDES.change_line,
    description: `${HOSTED_WRITE_OVERRIDES.change_line.description} propertyRef moves the line to another property of a person who lets property.`,
    inputSchema: {
      ...HOSTED_WRITE_OVERRIDES.change_line.inputSchema,
      propertyRef: z.string().nullable().optional().describe(`${PROPERTY_REF_WORDS}; null takes the property off the line`),
    },
    handler: changeLineWithProperty,
  },
  set_properties: {
    title: "Set the properties in a DIYA-GL book",
    annotations: CHANGES_OUTSIDE_UNDOABLE,
    description:
      "Replaces the list of the properties that a person lets, in the open DIYA-GL book of a sole trader: each property's name, " +
      "whether it is in the UK or abroad and in which country, HMRC's ID for it, whether it is let jointly, and whether its " +
      "expenses then go to HMRC at the year end. Give the whole list; the book tool shows the present one. A field left out of a " +
      "property already on the list stays as it is, and null takes it off. A property that has lines stays on the list. Use this " +
      `when the person says which properties they let, before their rents and costs are added. ${SAVED_AS_NEXT_VERSION}`,
    inputSchema: {
      properties: z
        .array(
          z.object({
            propertyRef: z.string().min(1).describe("A short reference of the property, which its lines name, such as MILL"),
            name: z.string().min(1).max(105).describe("The property's name, such as its address"),
            location: z.enum(["uk", "foreign"]).describe("uk, or foreign for a property outside the UK"),
            countryCode: z
              .string()
              .regex(/^[A-Z]{3}$/)
              .nullable()
              .optional()
              .describe("foreign only, and needed there: the country's three-letter code, such as FRA"),
            hmrcPropertyId: z
              .string()
              .regex(/^\S{1,50}$/)
              .nullable()
              .optional()
              .describe("foreign only: the ID that HMRC gave the property, which its returns from 2026-27 need"),
            jointlyLet: z.boolean().optional().describe("true when the person lets the property with someone else"),
            expensesAtYearEnd: z
              .boolean()
              .nullable()
              .optional()
              .describe("jointlyLet only: true sends the property's expenses with the year's last update, and not with each one"),
            share: z
              .number()
              .gt(0)
              .max(1)
              .nullable()
              .optional()
              .describe("jointlyLet only: the person's share, 0.5 for half; the lines hold their own share already"),
          }),
        )
        .describe("The whole list of properties; an empty list takes every property off"),
    },
    handler: setProperties,
  },
};

/** The tool of property that takes no other tool's place. */
export const HOSTED_PROPERTY_TOOL_NAMES = ["set_properties"];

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
