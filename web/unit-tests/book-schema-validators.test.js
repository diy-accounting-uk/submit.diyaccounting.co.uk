// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/book-schema-validators.test.js
// The small validators that the books bundle carries give the verdict and the errors of the library's own, on whole
// books of each format and on the same books with one thing wrong at a time.

import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { generateStandaloneValidatorSource, STANDALONE_VALIDATOR_NAMES } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-schema.js";
import { SCHEMA_VERSIONS } from "@diy-accounting-uk/diya-gl/dist/app/lib/app-resources.js";
import { parse as parseToml } from "smol-toml";
import { bookValidatorSource, sharingEqualParts, withoutReaderWords } from "../../scripts/lib/bookSchemaValidators.js";

const PACKAGE_DIR = path.join(process.cwd(), "node_modules/@diy-accounting-uk/diya-gl");
const SCHEMA_DIR = path.join(PACKAGE_DIR, "dist/web/spreadsheets.diyaccounting.co.uk/public/schema");
const schemas = Object.fromEntries(
  SCHEMA_VERSIONS.map((version) => [
    version,
    Object.fromEntries(
      ["book", "lines"].map((kind) => [
        kind,
        JSON.parse(fs.readFileSync(path.join(SCHEMA_DIR, `diya-gl-${kind}-${version}.schema.json`), "utf8")),
      ]),
    ),
  ]),
);
const BOOKS = [
  "mcp/test/fixtures/brickwork-pro-ltd-vat",
  "mcp/test/fixtures/brickwork-pro-ltd-vat-long-codes",
  "mcp/test/fixtures/landlord-uk-property",
  "mcp/test/fixtures/precision-code-ltd-full",
  "fixtures/diya-gl/precision-code-ltd-accruals",
];

// The library's generator writes its reference to the formats as data, and leaves the reference to its caller.
const FORMATS_AS_DATA = JSON.stringify({ _items: ['require("ajv-formats/dist/formats").', { str: "fullFormats" }, ""] });
const librarySource = () =>
  generateStandaloneValidatorSource(schemas).replaceAll(FORMATS_AS_DATA, 'require("ajv-formats/dist/formats").fullFormats');

async function validatorsOf(source) {
  const { outputFiles } = await build({
    stdin: { contents: source, resolveDir: PACKAGE_DIR, loader: "js" },
    bundle: true,
    format: "esm",
    write: false,
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
}

const readBook = (directory) => JSON.parse(JSON.stringify(parseToml(fs.readFileSync(path.join(directory, "book.toml"), "utf8"))));

const isTable = (value) => value !== null && typeof value === "object";

// The value with one thing wrong: a field of another type, a field missing, or a field that no schema has.
function* withOneFault(value) {
  for (const key of Object.keys(value)) {
    const put = (changed) => (Array.isArray(value) ? value.with(Number(key), changed) : { ...value, [key]: changed });
    yield put(typeof value[key] === "string" ? -1 : "wrong");
    if (!Array.isArray(value)) {
      const { [key]: _gone, ...rest } = value;
      yield rest;
    }
    if (isTable(value[key])) for (const inner of withOneFault(value[key])) yield put(inner);
  }
  if (!Array.isArray(value)) yield { ...value, unheardOf: 1 };
}

const verdictOf = (validate, value) => ({
  valid: validate(value),
  errors: (validate.errors ?? []).map(({ instancePath, keyword, message, params }) => ({ instancePath, keyword, message, params })),
});

describe("the validators of the books bundle", () => {
  let library;
  let small;
  beforeAll(async () => {
    [library, small] = await Promise.all(
      [librarySource(), bookValidatorSource(schemas, STANDALONE_VALIDATOR_NAMES, PACKAGE_DIR)].map(validatorsOf),
    );
  }, 120_000);

  it("accept a book of each format in use", () => {
    expect(small.validateBookV5(readBook("mcp/test/fixtures/brickwork-pro-ltd-vat-long-codes"))).toBe(true);
    expect(small.validateBookV4(readBook("fixtures/diya-gl/precision-code-ltd-accruals"))).toBe(true);
    expect(small.validateBookV2(readBook("mcp/test/fixtures/precision-code-ltd-full"))).toBe(true);
  });

  for (const directory of BOOKS)
    for (const version of SCHEMA_VERSIONS)
      it(`answer as the library's ${version} validators do on ${path.basename(directory)}`, { timeout: 120_000 }, () => {
        const { book: bookName, lines: linesName } = STANDALONE_VALIDATOR_NAMES[version];
        const book = readBook(directory);
        const lines = fs.readFileSync(path.join(directory, "lines.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
        for (const value of [book, ...withOneFault(book)])
          expect(verdictOf(small[bookName], value)).toEqual(verdictOf(library[bookName], value));
        for (const line of lines.slice(0, 40))
          for (const value of [line, ...withOneFault(line)])
            expect(verdictOf(small[linesName], value)).toEqual(verdictOf(library[linesName], value));
      });
});

describe("the schemas made small", () => {
  it("lose the words for a reader and keep a field that has the name of one", () => {
    const schema = { title: "A book", properties: { title: { type: "string", description: "Its name" } }, required: ["title"] };
    expect(withoutReaderWords(schema)).toEqual({ properties: { title: { type: "string" } }, required: ["title"] });
  });

  it("hold a part that stands in two schemas once", () => {
    const amount = { type: "object", properties: { amount: { type: "number", minimum: 0 } } };
    const { schemas: small, sharedParts } = sharingEqualParts([
      { $id: "https://example.com/a", properties: { sale: amount } },
      { $id: "https://example.com/b", properties: { sale: amount } },
    ]);
    expect(small[0].properties.sale).toEqual(small[1].properties.sale);
    expect(Object.values(sharedParts.$defs)).toEqual([amount]);
  });

  it("are refused when a reference has something beside it", () => {
    const schema = { $id: "https://example.com/a", $defs: { day: {} }, properties: { on: { $ref: "#/$defs/day", type: "string" } } };
    expect(() => sharingEqualParts([schema])).toThrow("a reference this build cannot share: #/$defs/day");
  });
});
