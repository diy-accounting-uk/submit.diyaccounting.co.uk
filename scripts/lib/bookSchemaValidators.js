// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/bookSchemaValidators.js
// The compiled validators of the DIYA-GL book schemas, made small for a page to download. Each version's schema says
// most of what the version before it said, and the library's own generator compiles every version whole. Here a part
// that stands in more than one place is compiled once, and each place calls it. The words that explain a field to a
// reader go, because no validator reads them.

import { createRequire } from "node:module";

const READER_KEYWORDS = new Set(["$comment", "description", "examples", "title"]);
// The keywords whose keys are names that the schema's author chose, "description" and "title" among them.
const NAMED_PARTS = new Set(["$defs", "patternProperties", "properties"]);
// The keywords whose value is data, and holds no schema.
const DATA_KEYWORDS = new Set(["const", "default", "enum", "required"]);
const SHARED_PARTS_ID = "https://spreadsheets.diyaccounting.co.uk/schema/shared-parts";
// A call to a part shorter than this costs more than its own checks do.
const SHARED_FROM_CHARACTERS = 20;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const mapValues = (object, change) => Object.fromEntries(Object.entries(object).map(([name, value]) => [name, change(value)]));

// A copy of a schema with change made to each schema directly inside it.
function mapParts(schema, change) {
  const changed = (value) => (isObject(value) ? change(value) : value);
  return Object.fromEntries(
    Object.entries(schema).map(([keyword, value]) => {
      if (DATA_KEYWORDS.has(keyword)) return [keyword, value];
      if (NAMED_PARTS.has(keyword)) return [keyword, mapValues(value, changed)];
      return [keyword, Array.isArray(value) ? value.map(changed) : changed(value)];
    }),
  );
}

/**
 * A schema without the words that explain it to a reader.
 * @param {object} schema
 * @returns {object}
 */
export function withoutReaderWords(schema) {
  const kept = Object.fromEntries(Object.entries(schema).filter(([keyword]) => !READER_KEYWORDS.has(keyword)));
  return mapParts(kept, withoutReaderWords);
}

// The schema with each reference to one of its own definitions replaced by the definition.
function withoutReferences({ $defs = {}, ...root }) {
  const DEFINITION = /^#\/\$defs\/([^/]+)$/;
  const resolved = (part) => {
    if (!part.$ref) return mapParts(part, resolved);
    const { $ref, ...beside } = part;
    const definition = $defs[DEFINITION.exec($ref)?.[1]];
    if (!definition || Object.keys(beside).length > 0)
      throw new Error(`The schema ${root.$id} has a reference this build cannot share: ${$ref}`);
    return resolved(definition);
  };
  return mapParts(root, resolved);
}

/**
 * The schemas with each part that stands in more than one place moved to a schema of shared parts.
 * @param {object[]} schemas - each with its own $id
 * @returns {{schemas: object[], sharedParts: object}} the schemas in the same order
 */
export function sharingEqualParts(schemas) {
  const parts = new Map();
  // Equal parts get one entry, from the innermost out, so a part's text names the parts inside it by their entries.
  const enter = (part) => {
    const inner = mapParts(part, enter);
    const text = JSON.stringify(inner);
    if (!parts.has(text)) parts.set(text, { name: `part${parts.size}`, part: inner, places: 0 });
    const entry = parts.get(text);
    return { $ref: entry.name };
  };
  const roots = schemas.map((schema) => mapParts(withoutReferences(schema), enter));
  const byName = new Map([...parts.values()].map((entry) => [entry.name, entry]));
  const countPlaces = (part) => {
    byName.get(part.$ref).places += 1;
    return part;
  };
  [...roots, ...[...parts.values()].map(({ part }) => part)].forEach((schema) => mapParts(schema, countPlaces));

  const written = ({ $ref }) => mapParts(byName.get($ref).part, placed);
  const isShared = ({ places }, schema) => places > 1 && JSON.stringify(schema).length >= SHARED_FROM_CHARACTERS;
  const $defs = {};
  function placed(reference) {
    const entry = byName.get(reference.$ref);
    entry.schema ??= written(reference);
    if (!isShared(entry, entry.schema)) return entry.schema;
    $defs[entry.name] = entry.schema;
    return { $ref: `${SHARED_PARTS_ID}#/$defs/${entry.name}` };
  }
  const placedRoots = roots.map((root) => mapParts(root, placed));
  return { schemas: placedRoots, sharedParts: { $id: SHARED_PARTS_ID, $defs } };
}

/**
 * The source of an ES module that exports each version's two validators under the names given. Each validator answers
 * and reports as the library's own does, but for the schemaPath of an error in a shared part.
 * @param {Record<string, {book: object, lines: object}>} schemas - by version, the earliest first
 * @param {Record<string, {book: string, lines: string}>} names
 * @param {string} packageDir - the library's folder, whose ajv compiles the schemas
 * @returns {string}
 */
export function bookValidatorSource(schemas, names, packageDir) {
  const requireFromLibrary = createRequire(`${packageDir}/package.json`);
  const { default: Ajv2020 } = requireFromLibrary("ajv/dist/2020.js");
  const { default: standaloneCode } = requireFromLibrary("ajv/dist/standalone/index.js");
  const { default: addFormats } = requireFromLibrary("ajv-formats");
  // An inlined reference would be compiled again in each place that it is used.
  const ajv = new Ajv2020({ allErrors: true, inlineRefs: false, strictTypes: false, code: { source: true, esm: true } });
  addFormats(ajv);
  const slots = Object.keys(schemas).flatMap((version) => ["book", "lines"].map((kind) => ({ version, kind })));
  const small = sharingEqualParts(slots.map(({ version, kind }) => withoutReaderWords(schemas[version][kind])));
  [small.sharedParts, ...small.schemas].forEach((schema) => ajv.addSchema(schema));
  const exported = Object.fromEntries(slots.map(({ version, kind }, index) => [names[version][kind], small.schemas[index].$id]));
  // Without "new Function" the generator writes its reference to the formats as data; this is the reference.
  return standaloneCode(ajv, exported).replaceAll(
    JSON.stringify({ _items: ['require("ajv-formats/dist/formats").', { str: "fullFormats" }, ""] }),
    'require("ajv-formats/dist/formats").fullFormats',
  );
}
