// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Builds web/public/lib/books-bundle.js: the diya-gl book reader and the three
// filing derivations as one browser ES module, loaded with import() on first use
// of the "Fill from your records" card.
//
// The bundle imports the published @diy-accounting-uk/diya-gl package exactly as
// it stands. Two substitutions keep it running under the production CSP in a
// browser: Node's own fs, path, url, os, crypto and child_process resolve to
// stubs, and ajv resolves to a stub carrying the two validators ajv's standalone
// generator produced here, under Node, so that ajv.compile() and its
// `new Function` never ship.
//
// The derivations read the tax-year TOML and the SA103 mapping through the
// package's default Node loader and accept no loader of their own. The fs stub
// therefore serves those files from a table built into the bundle, and the path
// and url stubs are enough pure-JS path handling for the default loader to find
// them. Every other file read throws.
//
// Usage: node scripts/build-books-bundle.mjs   (npm run bundle:books)

import { build } from "esbuild";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { STANDALONE_VALIDATOR_NAMES } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-schema.js";
import { SCHEMA_VERSIONS } from "@diy-accounting-uk/diya-gl/dist/app/lib/app-resources.js";
import { parse as parseToml } from "smol-toml";
import { bookValidatorSource, withoutReaderWords } from "./lib/bookSchemaValidators.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGE_DIR = resolve(ROOT, "node_modules", "@diy-accounting-uk", "diya-gl");
const SCHEMA_DIR = resolve(PACKAGE_DIR, "dist", "web", "spreadsheets.diyaccounting.co.uk", "public", "schema");
export const BUNDLE_FILE = resolve(ROOT, "web", "public", "lib", "books-bundle.js");

// Each schema version's book and lines schema: its file name and the $id it publishes.
const SCHEMA_FILES = Object.fromEntries(
  SCHEMA_VERSIONS.map((version) => [
    version,
    Object.fromEntries(
      ["book", "lines"].map((kind) => [
        kind,
        {
          file: `diya-gl-${kind}-${version}.schema.json`,
          id: `https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-${kind}-${version}.schema.json`,
        },
      ]),
    ),
  ]),
);

const LICENCE_COMMENT = "/*!\n * SPDX-License-Identifier: Apache-2.0\n * Copyright (C) 2006-2026 DIY Accounting Limited\n */";

const THROWING_STUBS = {
  os: ["tmpdir", "platform", "homedir"],
  crypto: ["randomBytes", "createHash"],
  child_process: ["execSync", "spawnSync"],
};

const THROWING_FS_NAMES = ["writeFileSync", "readdirSync", "mkdirSync", "rmSync", "cpSync", "statSync", "appendFileSync", "renameSync"];
const EMBEDDED_RESOURCE_DIRS = [
  { dir: resolve(PACKAGE_DIR, "dist", "app", "data"), prefix: "data/", pattern: /^(ltd|se|payroll)-\d{4}(-\d{4})?\.toml$/ },
];
const EMBEDDED_RESOURCE_FILES = [
  { file: resolve(PACKAGE_DIR, "dist", "app", "data", "hmrc", "sa103-mtd-mapping.json"), key: "data/hmrc/sa103-mtd-mapping.json" },
];

// The taxi workbook reader parses its template's meta.toml before the
// overtype baseline needs it. The bundle carries no templates (the overtype
// sidecar is stubbed out), so the read is answered with an empty document
// instead of a fetch from the template site, which the page's CSP refuses.
const EMPTY_TEMPLATE_META = { "templates/taxi/meta.toml": "" };

function embeddedResources() {
  const table = { ...EMPTY_TEMPLATE_META };
  for (const { dir, prefix, pattern } of EMBEDDED_RESOURCE_DIRS) {
    for (const name of readdirSync(dir)
      .filter((entry) => pattern.test(entry))
      .sort()) {
      table[prefix + name] = readFileSync(resolve(dir, name), "utf8");
    }
  }
  for (const { file, key } of EMBEDDED_RESOURCE_FILES) table[key] = readFileSync(file, "utf8");
  return table;
}

function throwing(moduleName, name) {
  return `export function ${name}() { throw new Error('${name}(): ${moduleName} is not available in the books bundle. This code path only runs under Node; the page supplies its files through a resource loader instead.'); }`;
}

function fsStubSource(resources) {
  return `const RESOURCES = ${JSON.stringify(resources)};
function embedded(path) {
  const normal = String(path).replace(/\\\\/g, "/");
  return Object.keys(RESOURCES).find((key) => normal === key || normal.endsWith("/" + key));
}
export function existsSync(path) { return embedded(path) !== undefined; }
export function readFileSync(path, encoding) {
  const key = embedded(path);
  if (key === undefined) throw new Error("readFileSync(): " + path + " is not one of the files the books bundle carries (" + Object.keys(RESOURCES).join(", ") + ").");
  return encoding ? RESOURCES[key] : new TextEncoder().encode(RESOURCES[key]);
}
${THROWING_FS_NAMES.map((name) => throwing("fs", name)).join("\n")}
export default { existsSync, readFileSync, ${THROWING_FS_NAMES.join(", ")} };`;
}

const PATH_STUB_SOURCE = `function segments(parts) {
  const out = [];
  for (const part of parts) for (const piece of String(part).split("/")) {
    if (piece === "" || piece === ".") continue;
    if (piece === "..") out.pop();
    else out.push(piece);
  }
  return out;
}
export function resolve(...parts) {
  let start = 0;
  parts.forEach((part, index) => { if (String(part).startsWith("/")) start = index; });
  return "/" + segments(parts.slice(start)).join("/");
}
export function join(...parts) { return "/" + segments(parts).join("/"); }
export function dirname(path) { const parts = segments([path]); parts.pop(); return "/" + parts.join("/"); }
export function basename(path) { const parts = segments([path]); return parts[parts.length - 1] ?? ""; }
export function extname(path) { const name = basename(path); const dot = name.lastIndexOf("."); return dot > 0 ? name.slice(dot) : ""; }
export function relative() { throw new Error("relative(): path.relative is not available in the books bundle."); }
export default { resolve, join, dirname, basename, extname, relative };`;

const URL_STUB_SOURCE = `export function fileURLToPath(url) { return decodeURIComponent(new URL(String(url)).pathname); }
${throwing("url", "pathToFileURL")}
export default { fileURLToPath, pathToFileURL };`;

function nodeAbsentPlugin(resources) {
  const names = ["fs", "path", "url", ...Object.keys(THROWING_STUBS)];
  const pattern = new RegExp(`^(node:)?(${names.join("|")})$`);
  const sources = {
    fs: fsStubSource(resources),
    path: PATH_STUB_SOURCE,
    url: URL_STUB_SOURCE,
    ...Object.fromEntries(
      Object.entries(THROWING_STUBS).map(([moduleName, fnNames]) => [
        moduleName,
        [...fnNames.map((name) => throwing(moduleName, name)), `export default { ${fnNames.join(", ")} };`].join("\n"),
      ]),
    ),
  };
  return {
    name: "node-absent",
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: pattern }, (args) => ({
        path: args.path.replace(/^node:/, ""),
        namespace: "node-absent",
      }));
      pluginBuild.onLoad({ filter: /.*/, namespace: "node-absent" }, (args) => ({
        contents: sources[args.path],
        loader: "js",
      }));
    },
  };
}

// Overtype detection compares an uploaded workbook's formulas to the product
// templates, which are not part of the published package and are too large to
// ship in the bundle. The filing derivations never read its result.
const OVERTYPE_SIDECAR_STUB_SOURCE = `export const BST_TEMPLATE_PATH = "";
export async function overtypedCells() { return {}; }`;

function overtypeSidecarAbsentPlugin() {
  return {
    name: "overtype-sidecar-absent",
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: /overtype-sidecar\.js$/ }, (args) => ({
        path: args.path,
        namespace: "overtype-sidecar-absent",
      }));
      pluginBuild.onLoad({ filter: /.*/, namespace: "overtype-sidecar-absent" }, () => ({
        contents: OVERTYPE_SIDECAR_STUB_SOURCE,
        loader: "js",
      }));
    },
  };
}

function ajvAbsentPlugin(generatedSource) {
  const stubbed = new Set(["ajv/dist/2020.js", "ajv-formats", "ajv/dist/standalone/index.js"]);
  const stubSources = {
    "ajv/dist/2020.js": `${generatedSource}
const VALIDATORS_BY_ID = {
${SCHEMA_VERSIONS.flatMap((version) =>
  ["book", "lines"].map((kind) => `  ${JSON.stringify(SCHEMA_FILES[version][kind].id)}: ${STANDALONE_VALIDATOR_NAMES[version][kind]},`),
).join("\n")}
};
class Ajv2020Stub {
  compile(schema) {
    const id = schema && schema.$id;
    if (VALIDATORS_BY_ID[id]) return VALIDATORS_BY_ID[id];
    throw new Error("Ajv2020.compile(): the books bundle carries only the published diya-gl schemas precompiled, got $id " + id);
  }
}
export default Ajv2020Stub;`,
    "ajv-formats": "export default function addFormats() {}",
    "ajv/dist/standalone/index.js": `export default function standaloneCode() {
  throw new Error("standaloneCode(): runs once at build time to generate the precompiled validators the bundle carries.");
}`,
  };
  return {
    name: "ajv-absent",
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: /^ajv/ }, (args) => {
        if (!stubbed.has(args.path)) return null;
        return { path: args.path, namespace: "ajv-absent" };
      });
      // The precompiled validators require ajv's runtime helpers (ucs2length for a string length
      // limit), which only the ajv that diya-gl depends on carries; the repository's own ajv is v6.
      pluginBuild.onLoad({ filter: /.*/, namespace: "ajv-absent" }, (args) => ({
        contents: stubSources[args.path],
        loader: "js",
        resolveDir: PACKAGE_DIR,
      }));
    },
  };
}

// The writers take a book's field order and types from the schemas, and no words.
const schemaWordsAbsentPlugin = {
  name: "schema-words-absent",
  setup(pluginBuild) {
    pluginBuild.onLoad({ filter: /\/public\/schema\/diya-gl-(book|lines)-v\d+\.schema\.json$/ }, ({ path }) => ({
      contents: JSON.stringify(withoutReaderWords(JSON.parse(readFileSync(path, "utf8")))),
      loader: "json",
    }));
  },
};

// The bundle's public surface: the engine read, the book of a company's next period from the register, the book writers (a JSON file, book.toml and lines.jsonl text, the provenance stamps), the three derivations, the CT600 figures
// model (ct600Figures.js and ct600LongPeriod.js, the modules the server works the boxes with), the two accounts derivations, and the schemas
// registered so the read validates and the writers order their keys with no further setup.
// Under Node the engine holds every payroll year from the start; a bundle holds
// none until one is registered, and a book read calculates without loading one.
// The years are parsed here and written as literals, so the bundle parses no
// TOML date when it loads: a page under a fake clock (Playwright's
// clock.install) replaces Date, and a TOML date made then has no methods.
function literalSource(value) {
  if (value instanceof Date) return `new Date(${JSON.stringify(value.toISOString())})`;
  if (Array.isArray(value)) return `[${value.map(literalSource).join(", ")}]`;
  if (value !== null && typeof value === "object") {
    return `{ ${Object.entries(value)
      .map(([key, entry]) => `${JSON.stringify(key)}: ${literalSource(entry)}`)
      .join(", ")} }`;
  }
  return JSON.stringify(value);
}

const PAYROLL_YEARS_SOURCE = `[${readdirSync(resolve(PACKAGE_DIR, "dist", "app", "data"))
  .filter((name) => /^payroll-\d{4}-\d{4}\.toml$/.test(name))
  .sort()
  .map((name) => literalSource(parseToml(readFileSync(resolve(PACKAGE_DIR, "dist", "app", "data", name), "utf8"))))
  .join(", ")}]`;

const ENTRY_SOURCE = `
${SCHEMA_VERSIONS.flatMap((version) =>
  ["book", "lines"].map(
    (kind) =>
      `import ${kind}Schema${version.toUpperCase()} from "@diy-accounting-uk/diya-gl/dist/web/spreadsheets.diyaccounting.co.uk/public/schema/${SCHEMA_FILES[version][kind].file}";`,
  ),
).join("\n")}
import { useSchemas } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-schema.js";
import { useSchemas as useCanonicalSchemas } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-canonical.js";
const SCHEMAS = { ${SCHEMA_VERSIONS.map((version) => `${version}: { book: bookSchema${version.toUpperCase()}, lines: linesSchema${version.toUpperCase()} }`).join(", ")} };
useSchemas(SCHEMAS);
useCanonicalSchemas(SCHEMAS);
import { readBookSource as readBookSourceWith, readBookSources as readBookSourcesWith } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
export const readBookSource = (bytes, name) => readBookSourceWith(bytes, name, { products: PRODUCTS });
export const readBookSources = (files, deps = {}) => readBookSourcesWith(files, { products: PRODUCTS, ...deps });
export { deriveVatReturn, deriveItsaQuarterlyUpdate, deriveItsaAnnualSubmission, deriveUkPropertyPeriod, deriveUkPropertyAnnual, deriveForeignPropertyPeriod, deriveForeignPropertyAnnual } from "@diy-accounting-uk/diya-gl";
export { PROPERTY_ACCOUNT_WELSH_NAMES, PROPERTY_CHARTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/property-accounts.js";
import { parse as parseToml } from "smol-toml";
import { readFileSync } from "node:fs";
import { registerPayrollYear } from "@diy-accounting-uk/diya-gl/dist/app/lib/payroll-year.js";
for (const payroll of ${PAYROLL_YEARS_SOURCE}) registerPayrollYear(payroll);
import { companyBookResults } from "./app/services/companyBookResults.js";
import { ct600FiguresFromResults } from "./app/services/ct600Figures.js";
import { smallCompanyAccountsFromResults } from "./app/services/smallCompanyAccountsFromResults.js";
import { microEntityAccountsFromResults } from "./app/services/microEntityAccountsFromResults.js";
export { mapIxbrlAccounts } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-accounts.js";
export { writeBookJson, writeDiyaGlZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
export { propertyMarkRefusal } from "./app/services/propertyMarks.js";
export { reportOfBook } from "./app/services/bookReport.js";
export { selfEmploymentAdjustmentsFromBook } from "./app/services/selfEmploymentAdjustments.js";
export { selfEmploymentSourcesFromBook } from "./app/services/selfEmploymentSources.js";
export { canonicalBookToml, canonicalLinesJsonl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-canonical.js";
import JSZip from "jszip";
import { buildSheetMap, loadSharedStrings, readCellValue } from "@diy-accounting-uk/diya-gl/dist/app/lib/xlsx-parts.js";
export async function readWorkbookCells(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const sheetPaths = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);
  const sheets = new Map();
  for (const [name, sheetPath] of sheetPaths) {
    const part = zip.file(sheetPath);
    if (part) sheets.set(name, await part.async("string"));
  }
  const sheetNames = [...sheets.keys()];
  const cell = (sheet, ref) => readCellValue(sheets.get(sheet), ref, sharedStrings);
  return { sheetNames, cell, vatTab: (sheet) => vatTabOf(sheetNames, sheet, (ref) => cell(sheet, ref)) };
}
import { vatTabOf } from "./app/services/vatFlatRate.js";
export { declaresFlatRateScheme, flatRateRecordsOfBook, flatRateRefusal, flatRateWorkbookOf, withFlatRateScheme } from "./app/services/vatFlatRate.js";
export { stampBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/provenance.js";
export { buildBookFromRegister, RegisterBookError } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-register-book.js";
export { annualInvestmentAllowanceMaximum, deriveCt600FromFigures, validateCt600Figures, section455RateChangeDate } from "./app/services/ct600Figures.js";
export { accountingPeriodsOf, deriveLongPeriodReturns, splitLongPeriodFigures } from "./app/services/ct600LongPeriod.js";
export async function ltdTaxData(financialYear) {
  return parseToml(readFileSync("data/ltd-" + financialYear + ".toml", "utf8"));
}
export async function companyFormFiguresFromBook(book, lines, answers) {
  const { results, scenario, companyTax } = await companyBookResults(book, lines, answers);
  const small = smallCompanyAccountsFromResults(book, results, scenario, { requireDirectorsNote: false });
  return {
    figures: ct600FiguresFromResults(results, { profitAndLoss: {} }, companyTax),
    accounts: {
      ...small,
      tradeName: book.entityInformation?.organizationDescription || small.companyName,
      principalActivity: book.entityInformation?.organizationDescription,
    },
    microAccounts: microEntityAccountsFromResults(book, results, scenario, { requireDirectorsNote: false }),
    workbookDifferences: companyTax.workbookDifferences,
    sideUnclear: companyTax.sideUnclear,
  };
}
export async function smallCompanyAccountsFromBook(book, lines) {
  const { results, scenario, companyTax } = await companyBookResults(book, lines);
  const accounts = smallCompanyAccountsFromResults(book, results, scenario, { requireDirectorsNote: false });
  return {
    ...accounts,
    tradeName: book.entityInformation?.organizationDescription || accounts.companyName,
    workbookDifferences: companyTax.workbookDifferences,
    sideUnclear: companyTax.sideUnclear,
  };
}
export async function microEntityAccountsFromBook(book, lines) {
  const { results, scenario, companyTax } = await companyBookResults(book, lines);
  const accounts = microEntityAccountsFromResults(book, results, scenario, { requireDirectorsNote: false });
  return { ...accounts, workbookDifferences: companyTax.workbookDifferences, sideUnclear: companyTax.sideUnclear };
}
`;

async function main() {
  const schemas = Object.fromEntries(
    SCHEMA_VERSIONS.map((version) => [
      version,
      Object.fromEntries(
        ["book", "lines"].map((kind) => {
          const { file, id } = SCHEMA_FILES[version][kind];
          const schema = JSON.parse(readFileSync(resolve(SCHEMA_DIR, file), "utf8"));
          if (schema.$id !== id) throw new Error(`${file}'s $id is ${schema.$id}, not ${id}; update SCHEMA_FILES to match`);
          return [kind, schema];
        }),
      ),
    ]),
  );
  const generatedSource = bookValidatorSource(schemas, STANDALONE_VALIDATOR_NAMES, PACKAGE_DIR);

  const result = await build({
    stdin: { contents: ENTRY_SOURCE, resolveDir: ROOT, loader: "js", sourcefile: "books-bundle-entry.js" },
    outfile: BUNDLE_FILE,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    sourcemap: false,
    legalComments: "eof",
    banner: { js: LICENCE_COMMENT },
    plugins: [
      nodeAbsentPlugin(embeddedResources()),
      overtypeSidecarAbsentPlugin(),
      ajvAbsentPlugin(generatedSource),
      schemaWordsAbsentPlugin,
    ],
    metafile: true,
    // export.js tests process.argv when it loads, to run as a command; a browser has no argv.
    define: { "process.env.NODE_ENV": '"production"', "process.argv": "[]", "DIYA_GL_BUNDLE": "true" },
  });

  const bytes = statSync(BUNDLE_FILE).size;
  const inputCount = Object.keys(result.metafile.inputs).length;
  console.log(`Books bundle: ${BUNDLE_FILE.replace(ROOT + "/", "")}, ${(bytes / 1024).toFixed(1)} KiB from ${inputCount} modules`);
}

await main();
