// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// attached-records.js -- the book.toml and lines.jsonl that a call carries, read and checked against the
// published schema as diya-gl.co.uk and Submit's forms check a DIYA-GL book. Records that those pages would not
// open are refused here, with each fault's entry and field, so that no link leads to a page that refuses them.

import {
  nodeResourceLoader,
  SCHEMA_RESOURCES,
  SCHEMA_VERSIONS,
  schemaVersionOf,
} from "@diy-accounting-uk/diya-gl/dist/app/lib/app-resources.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { readDiyaGlFiles } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { isUnknownField, validateBook, validateLines } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-schema.js";
import { migrateToV5 } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-v5.js";

const FAULTS_SHOWN = 10;

const WHAT_TO_DO =
  "Correct each one in the records and attach them again. Call book_format and copy its example, one whole valid DIYA-GL book; " +
  "it answers the fields too. Nothing has been worked out.";

function refusal(faults, count = faults.length) {
  const more = count > FAULTS_SHOWN ? [`and ${count - FAULTS_SHOWN} more`] : [];
  const list = [...faults.slice(0, FAULTS_SHOWN), ...more].map((fault) => `- ${fault}`).join("\n");
  return new Error(`These records are not a DIYA-GL book that DIY Accounting Submit or diya-gl.co.uk can open.\n${list}\n${WHAT_TO_DO}`);
}

function refuseUnreadableRows(linesJsonl) {
  const faults = [];
  linesJsonl.split("\n").forEach((text, index) => {
    if (!text.trim()) return;
    try {
      const line = JSON.parse(text);
      if (line === null || typeof line !== "object" || Array.isArray(line)) faults.push(`lines.jsonl, row ${index + 1}: not a JSON object`);
    } catch (error) {
      faults.push(`lines.jsonl, row ${index + 1}: not JSON (${error.message})`);
    }
  });
  if (faults.length > 0) throw refusal(faults);
}

const without = (object, key) => Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));

const stepsOf = (pointer) =>
  pointer
    .split("/")
    .filter(Boolean)
    .map((step) => step.replaceAll("~1", "/").replaceAll("~0", "~"));

const valueAt = (value, steps) => steps.reduce((inner, step) => inner?.[step], value);

function withValueAt(value, [step, ...rest], content) {
  if (step === undefined) return content;
  if (Array.isArray(value)) return value.map((item, index) => (String(index) === step ? withValueAt(item, rest, content) : item));
  return { ...value, [step]: withValueAt(value[step], rest, content) };
}

// The part of a published schema that a place in a book answers to.
function schemaAt(root, steps) {
  const resolved = (schema) => (schema?.$ref ? resolved(valueAt(root, stepsOf(schema.$ref.slice(1)))) : schema);
  return steps.reduce((outer, step) => {
    const schema = resolved(outer);
    const byPattern = Object.entries(schema?.patternProperties ?? {}).find(([pattern]) => new RegExp(pattern).test(step))?.[1];
    return schema?.properties?.[step] ?? byPattern ?? schema?.items ?? schema?.additionalProperties;
  }, root);
}

// The library's fault as the object it is in, the place inside it and what is wrong there. Its other faults, which hold
// one entry to another, name both already and have no place.
const FAULT = /^(book|line \d+ \([^)]*\): )(\S*) (must .+)$/;

// The library says that an object holds a field too many and not which: it is one whose removal takes a fault away.
function unknownFields(part, steps, error) {
  const count = (whole) => part.errorsOf(whole).filter((fault) => fault === error).length;
  const before = count(part.whole);
  const object = valueAt(part.whole, steps);
  return Object.keys(object).filter((key) => count(withValueAt(part.whole, steps, without(object, key))) < before);
}

function explained(error, part) {
  const [, , pointer, words] = error.match(FAULT) ?? [];
  if (!words) return [`${part.place}: ${error.replace(/^line \d+ \([^)]*\): /, "")}`];
  const steps = stepsOf(pointer);
  const place = [part.place, ...steps].join(", ");
  if (isUnknownField(error)) {
    return unknownFields(part, steps, error).map((key) => {
      const format = part.laterFormats.find(({ schema }) => schemaAt(schema, steps)?.properties?.[key])?.format;
      // A field of a later format can say what the book is, as the mark of a sample does, so it stays.
      const advice = format
        ? `belongs to the format ${format}. Keep it, and give documentInfo the field "diya-gl:formatVersion" = "${format}"`
        : "is not a field that a DIYA-GL book has here. Take it out";
      return `${place}: "${key}" ${advice}.`;
    });
  }
  const allowed = schemaAt(part.schema, steps)?.enum;
  if (!allowed || !words.includes("allowed values")) return [`${place}: ${words}`];
  return [
    `${place}: ${JSON.stringify(valueAt(part.whole, steps))} must be one of ${allowed.map((value) => JSON.stringify(value)).join(", ")}`,
  ];
}

// The published schema of the records' own version, and those of the versions after it with the format that names each.
async function formatsOf(versions, file) {
  const [own, ...later] = await Promise.all(
    versions.map(async (version) => ({
      format: version.replace("v", "diya-gl/"),
      schema: JSON.parse(await nodeResourceLoader().readText(SCHEMA_RESOURCES[version][file])),
    })),
  );
  return { schema: own.schema, laterFormats: later };
}

async function refuseFaults(book, lines) {
  const bookErrors = [...new Set(validateBook(book).errors)];
  const lineErrors = [...new Set(validateLines(lines, book).errors)];
  const count = bookErrors.length + lineErrors.length;
  if (count === 0) return;
  const versions = SCHEMA_VERSIONS.slice(SCHEMA_VERSIONS.indexOf(schemaVersionOf(book)));
  const [bookFormats, lineFormats] = await Promise.all(["book", "lines"].map((file) => formatsOf(versions, file)));
  const bookPart = { place: "book.toml", whole: book, ...bookFormats, errorsOf: (whole) => validateBook(whole).errors };
  const linePart = (error) => {
    const [label, number] = error.match(/^line (\d+) \([^)]*\)/);
    // One line checked alone is always the first, and its label goes with its entry number.
    const errorsOf = (line) => validateLines([line], book).errors.map((fault) => fault.replace(/^line 1 \([^)]*\)/, label));
    return { place: `lines.jsonl, ${label}`, whole: lines[number - 1], ...lineFormats, errorsOf };
  };
  const faults = [
    ...bookErrors.slice(0, FAULTS_SHOWN).flatMap((error) => explained(error, bookPart)),
    ...lineErrors.slice(0, FAULTS_SHOWN).flatMap((error) => explained(error, linePart(error))),
  ];
  throw refusal(faults, Math.max(count, faults.length));
}

/**
 * The DIYA-GL book of a book.toml and a lines.jsonl. An empty lines.jsonl is a book with no line.
 * A book in a later format than the library reads throws the library's LaterFormatError, which tool-error-text.js words.
 * @param {{bookToml?: string, linesJsonl?: string}} texts
 * @returns {Promise<{book: Object, lines: Object[]}>}
 */
export async function readRecordTexts({ bookToml, linesJsonl }) {
  if (!bookToml || typeof linesJsonl !== "string") {
    const missing = [!bookToml ? "bookToml" : null, typeof linesJsonl !== "string" ? "linesJsonl" : null].filter(Boolean).join(" and ");
    throw new Error(
      `Attach the records as bookToml with linesJsonl, or as base64. This call has no ${missing}. Records with no line yet have an empty linesJsonl.`,
    );
  }
  refuseUnreadableRows(linesJsonl);
  let read;
  try {
    read = readDiyaGlFiles(bookToml, linesJsonl);
  } catch (error) {
    throw refusal([`book.toml: ${error.message.trim()}`]);
  }
  const { book, lines } = read;
  await refuseFaults(book, lines);
  try {
    const records = migrateToV5(book, lines);
    // Every link and hand-off writes the book again, and the writer holds it to more than the schema does.
    writeBookJson(records.book, records.lines);
    return records;
  } catch (error) {
    throw refusal([`book.toml: ${error.message}`]);
  }
}
