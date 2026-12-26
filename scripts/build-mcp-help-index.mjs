// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Builds mcp/lib/help-index.json, the data behind the hosted connector's find_help and book_format tools:
// the Submit guide's journeys and the sections of the MCP, rates and MTD calendar pages, the diya-gl
// knowledge base's articles, the sections of the DIYA-GL book format's specification an assistant reaches
// for, the sections of the spreadsheet manuals, of their worked examples and of the bookkeeping course, the
// book format from the diya-gl package's v5 schemas with one small example book, and the CT600 box map from the same package.
// Usage: node scripts/build-mcp-help-index.mjs [--fetch]   (npm run build:mcp-help-index)
// The diya-gl package ships the knowledge base's keywords but not its index, and the manuals and the course
// are published on the spreadsheets site only, so --fetch reads knowledge-base.toml, each manual's and the
// course's index.json, the worked examples' pages and references.toml from that site; without it the build keeps the entries the
// committed file already holds from those sources.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import toml from "@iarna/toml";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { readDiyaGlFiles } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { newBookChart } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { validateBook, validateLines } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-schema.js";
import prettier from "prettier";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const OUTPUT_PATH = join(ROOT, "mcp", "lib", "help-index.json");
const PUBLIC_DIR = join(ROOT, "web", "public");
const DIYA_GL_DIR = join(ROOT, "node_modules", "@diy-accounting-uk", "diya-gl");
const SCHEMA_DIR = join(DIYA_GL_DIR, "dist", "web", "spreadsheets.diyaccounting.co.uk", "public", "schema");
const CT600_PATH = join(DIYA_GL_DIR, "dist", "app", "data", "filing", "ct600-v3.toml");
const SPECIFICATION_PATH = join(SCHEMA_DIR, "diya-gl-docs.md");

export const SUBMIT_ORIGIN = "https://submit.diyaccounting.co.uk";
export const SPREADSHEETS_ORIGIN = "https://spreadsheets.diyaccounting.co.uk";
// The published site of the diya-gl library: the book format's specification for a reader.
export const LIBRARY_SITE = "https://diy-accounting-uk.github.io/spreadsheets.diyaccounting.co.uk";
export const KNOWLEDGE_BASE_URL = `${SPREADSHEETS_ORIGIN}/knowledge-base.toml`;
export const SPECIFICATION_URL = `${SPREADSHEETS_ORIGIN}/schema/diya-gl-docs.md`;
export const REFERENCES_URL = `${SPREADSHEETS_ORIGIN}/references.toml`;
// The published sidecar of each spreadsheet manual, and of the Basic Sole Trader's Getting Started walk-through.
export const MANUAL_INDEX_URLS = ["bst", "bst-getting-started", "se", "ltd", "taxi", "payslip"].map(
  (manual) => `${SPREADSHEETS_ORIGIN}/guides/${manual}.index.json`,
);
// The manuals' worked examples: one business a page, entered on the workbook step by step. They publish no sidecar.
export const WORKED_EXAMPLE_URLS = [1, 2, 3, 4, 5, 6, 7, 8].map((step) => `${SPREADSHEETS_ORIGIN}/guides/ladder/l${step}.html`);
export const COURSE_INDEX_URL = `${SPREADSHEETS_ORIGIN}/courses/bookkeeping.index.json`;
export const MANUAL_SOURCE = "DIY Accounting manual";
export const COURSE_SOURCE = "Bookkeeping course";
const PUBLISHED_SOURCES = ["diya-gl knowledge base", MANUAL_SOURCE, COURSE_SOURCE];
const PAGES = ["mcp.html", "rates.html", "mtd-calendar.html"];
// The specification's sections on what an assistant does in a person's records, named by heading so a
// release that renumbers them changes nothing here.
const SPECIFICATION_SECTIONS = [
  "Who Owes You and What You Owe",
  "The Audit History, Period Closes and Approvals",
  "Partnerships and LLPs",
  "Source Documents",
  "Reconciliations",
  "Portable History",
  "The Import Log",
  "Source connectors",
  "Provisional Lines",
  "Month-End Checks",
  "Documents into the Book",
  "Packs",
  "Management Reports",
];
const SUMMARY_LIMIT = 240;
const TEXT_LIMIT = 1500;

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&pound;": "£", "&rsquo;": "’" };

/** Text of an HTML fragment: no tags, scripts or styles, entities read, white space folded. */
export function textOf(html) {
  return html
    .replace(/<(script|style|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;|&#\d+;/gi, (entity) => ENTITIES[entity] ?? " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first sentences of a text, up to the summary limit: about two lines. */
export function summaryOf(text) {
  // A sentence ends at a stop followed by a space, so a cell such as PurchasesStock!D30 or an address stays whole.
  const sentences = text.match(/[\s\S]*?[.!?]+(?:\s+|$)/g) ?? [text];
  let summary = "";
  for (const sentence of sentences) {
    if (summary && (summary + sentence).length > SUMMARY_LIMIT) break;
    summary += sentence;
  }
  summary = summary.trim() || text;
  return summary.length > SUMMARY_LIMIT ? `${summary.slice(0, SUMMARY_LIMIT - 1).trimEnd()}…` : summary;
}

/** The guide's journeys: each one's title, its group, its steps' titles and captions, and its address. */
export function guideEntries(html) {
  const entries = [];
  const groups = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((match) => ({ at: match.index, name: textOf(match[1]) }));
  for (const match of html.matchAll(
    /<details class="guide-journey" id="([^"]+)">\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g,
  )) {
    const [, id, summaryHtml, body] = match;
    const group = groups.filter((candidate) => candidate.at < match.index).at(-1)?.name ?? "";
    // A note beside the title (the journey runs on HMRC's test service) goes in brackets after it.
    const note = summaryHtml.match(/<span class="guide-journey-note">([\s\S]*?)<\/span>/)?.[1];
    const title = textOf(summaryHtml.replace(/<span class="guide-journey-note">[\s\S]*?<\/span>/, ""));
    const steps = [...body.matchAll(/<h3 class="guide-step-title">([\s\S]*?)<\/h3>/g)].map((step) => textOf(step[1]));
    const captions = [...body.matchAll(/<p class="guide-caption">([\s\S]*?)<\/p>/g)].map((caption) => textOf(caption[1]));
    entries.push({
      source: "Submit guide",
      title: note ? `${title} (${textOf(note)})` : title,
      section: group,
      summary: summaryOf(captions.join(" ")),
      url: `${SUBMIT_ORIGIN}/guide.html#${id}`,
      text: [group, ...steps, ...captions].join(" ").slice(0, TEXT_LIMIT),
    });
  }
  return entries;
}

/** A page's sections, one per h2: its heading, its text, and the page address with the heading's id. */
export function pageEntries(html, page) {
  const title = textOf(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? page).replace(/ - DIY Accounting Submit$/, "");
  const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? html;
  const parts = main.split(/(?=<h2[\s>])/).slice(1);
  return parts.map((part) => {
    const heading = part.match(/^<h2([^>]*)>([\s\S]*?)<\/h2>/);
    const id = heading?.[1].match(/id="([^"]+)"/)?.[1];
    const text = textOf(part.slice(heading?.[0].length ?? 0));
    return {
      source: "Submit guide",
      title: `${title}: ${textOf(heading?.[2] ?? "")}`,
      section: title,
      summary: summaryOf(text),
      url: `${SUBMIT_ORIGIN}/${page}${id ? `#${id}` : ""}`,
      text: text.slice(0, TEXT_LIMIT),
    };
  });
}

/** The knowledge base's articles from its published index: question, description, keywords and address. */
export function knowledgeBaseEntries(tomlText) {
  return (toml.parse(tomlText).article ?? []).map((article) => ({
    source: "diya-gl knowledge base",
    title: article.question,
    section: article.category,
    summary: summaryOf(article.description ?? ""),
    url: `${SPREADSHEETS_ORIGIN}/articles/${article.id}.html`,
    text: [article.category, ...(article.keywords ?? [])].join(" "),
  }));
}

/** Each cited reference's id, its claim, and the title and address of each of its sources, by id. */
export function referenceSources(tomlText) {
  return new Map(
    (toml.parse(tomlText).reference ?? []).map((reference) => [
      reference.id,
      {
        id: reference.id,
        claim: reference.claim,
        sources: (reference.source ?? []).map((source) => ({ title: source.title, url: source.url })),
      },
    ]),
  );
}

const PUBLISHED_VIDEOS = new Set(
  JSON.parse(readFileSync(join(ROOT, "videos", "publish.json"), "utf8"))
    .videos.filter((video) => video.publish && video.videoId)
    .map((video) => video.id),
);

// A video's /watch/ address opens its current recording, whatever YouTube id that has.
function videoUrlOf(video) {
  if (!PUBLISHED_VIDEOS.has(video)) throw new Error(`${video} is no video of videos/publish.json`);
  return `${SUBMIT_ORIGIN}/watch/${video}`;
}

/** The fields a manual or course section carries beyond the text: its cells, its rules' sources and its videos. */
function sectionDetails(section, references) {
  const rules = (section.references ?? []).map((id) => {
    const reference = references.get(id);
    if (!reference) throw new Error(`${section.url} cites ${id}, which ${REFERENCES_URL} does not hold`);
    return reference;
  });
  return {
    ...(section.sheets?.length ? { sheets: section.sheets } : {}),
    ...(section.cells?.length ? { cells: section.cells } : {}),
    ...(rules.length ? { rules } : {}),
    ...(section.videos?.length ? { videos: section.videos.map(videoUrlOf) } : {}),
  };
}

/** A manual's sections from its published sidecar: each one's title, anchor address, cells, rules and videos. */
export function manualEntries(sidecar, references) {
  const manual = sidecar.title.replace(/^DIY Accounting /, "");
  return sidecar.sections.map((section) => ({
    source: MANUAL_SOURCE,
    title: `${manual}: ${section.title}`,
    section: manual,
    summary: summaryOf(section.text),
    url: section.url,
    text: section.text.slice(0, TEXT_LIMIT),
    ...sectionDetails(section, references),
  }));
}

// A link before a stop leaves a space where its closing tag was.
const proseOf = (html) => textOf(html).replace(/ ([.,;:)])/g, "$1");
const SHEET_HEADING = /^(.+): the (.+) sheet(?: of .+)?$/;
const unique = (values) => [...new Set(values)];

/**
 * A worked example's page: one entry for the step, and one for each of its sections with the sheets it fills and the
 * manual sections it cites. A section's text starts with its headings, because the entries themselves pass the limit.
 */
export function workedExampleEntries(html, url) {
  const article = html.match(/<article[^>]*>([\s\S]*?)<\/article>/)?.[1] ?? "";
  const heading = textOf(article.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "");
  const [, step, product] = heading.match(/, step (L\d+): (.+)$/) ?? [];
  const sections = [...article.matchAll(/<section id="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)];
  if (!step || sections.length === 0) throw new Error(`${url} is not a worked example's page with a step and sections`);
  const name = `Worked example ${step}`;
  const intro = [...article.slice(0, sections[0].index).matchAll(/<p>([\s\S]*?)<\/p>/g)]
    .map((paragraph) => proseOf(paragraph[1]))
    .join(" ");
  return [
    {
      source: MANUAL_SOURCE,
      title: `${name}: ${product}`,
      section: heading,
      summary: summaryOf(intro),
      url,
      text: intro.slice(0, TEXT_LIMIT),
    },
    ...sections.map(([, id, body]) => {
      const title = textOf(body.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? "");
      const headings = [...body.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map((match) => textOf(match[1]));
      const content = proseOf(body.replace(/<h[23][^>]*>[\s\S]*?<\/h[23]>|<thead>[\s\S]*?<\/thead>/g, " "));
      const sheets = unique(headings.map((text) => text.match(SHEET_HEADING)?.[2]).filter(Boolean));
      const manual = unique([...body.matchAll(/href="(\.\.\/[a-z-]+\.html#[^"]+)"/g)].map((match) => new URL(match[1], url).href));
      return {
        source: MANUAL_SOURCE,
        title: `${name}: ${title}`,
        section: heading,
        summary: summaryOf(headings.length > 1 ? `${headings.map((text) => text.match(SHEET_HEADING)?.[1] ?? text).join(". ")}.` : content),
        url: `${url}#${id}`,
        text: [...headings, content].join(" ").slice(0, TEXT_LIMIT),
        ...(sheets.length ? { sheets } : {}),
        ...(manual.length ? { manual } : {}),
      };
    }),
  ];
}

/** The course's lessons from its published sidecar: each one's title, anchor address, manual sections and the rest. */
export function courseEntries(sidecar, references) {
  return sidecar.sections.map((section) => ({
    source: COURSE_SOURCE,
    title: section.title,
    section: sidecar.title,
    summary: summaryOf(section.text),
    url: section.url,
    text: section.text.slice(0, TEXT_LIMIT),
    ...(section.manual?.length ? { manual: section.manual } : {}),
    ...sectionDetails(section, references),
  }));
}

/** Text of a Markdown fragment: no code blocks, emphasis marks or table rules, white space folded. */
function markdownText(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[`*]/g, "")
    .replace(/\|/g, " ")
    .replace(/-{3,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The numbered sections of the book format's specification, by heading: each one's number and body. */
export function specificationSections(markdown) {
  const sections = new Map();
  for (const part of markdown.split(/^(?=#{2,3} \d)/m)) {
    const heading = part.match(/^#{2,3} (\d+(?:\.\d+)?)\.? (.+)\n/);
    if (heading) sections.set(heading[2].trim(), { number: heading[1], title: heading[2].trim(), body: part.slice(heading[0].length) });
  }
  return sections;
}

function sectionHeaded(sections, title) {
  const section = sections.get(title);
  if (!section) throw new Error(`the DIYA-GL book format's specification has no section headed "${title}"`);
  return section;
}

/** The named sections of the book format's specification: each one's heading, first paragraph and text. */
export function specificationEntries(markdown, titles) {
  const sections = specificationSections(markdown);
  return titles.map((title) => {
    const section = sectionHeaded(sections, title);
    const blocks = section.body.split(/\n\s*\n/).map((block) => block.trim());
    const paragraph = markdownText(blocks.find((block) => /^[A-Za-z`]/.test(block)) ?? "");
    // A sentence ends at a stop followed by a space, so a file name such as book.toml stays whole.
    const sentences = paragraph.match(/[\s\S]*?[.!?:](?=\s|$)/g) ?? [paragraph];
    let summary = "";
    for (const sentence of sentences.map((part) => part.trim())) {
      if (summary && summary.length + sentence.length + 1 > SUMMARY_LIMIT) break;
      summary = summary ? `${summary} ${sentence}` : sentence;
    }
    return {
      source: "DIYA-GL book format",
      title: `DIYA-GL book format: ${section.title}`,
      section: "DIYA-GL book format",
      summary: summary.length > SUMMARY_LIMIT ? `${summary.slice(0, SUMMARY_LIMIT - 1).trimEnd()}…` : summary,
      url: SPECIFICATION_URL,
      text: markdownText(section.body).slice(0, TEXT_LIMIT),
    };
  });
}

function fieldsOf(schema) {
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties ?? {}).map(([name, property]) => ({
    name,
    ...(property.type ? { type: Array.isArray(property.type) ? property.type.join(" or ") : property.type } : {}),
    ...(required.has(name) ? { required: true } : {}),
    description: property.description ?? "",
  }));
}

// The tables inside a book whose own fields an assistant needs: where each sits, and its specification section.
const TABLES = [
  { name: "import log", file: "book.toml", key: "diya-gl:importLog", heading: "The Import Log" },
  { name: "provisional line", file: "lines.jsonl", key: "diya-gl:provisional", heading: "Provisional Lines" },
  { name: "documents", file: "lines.jsonl", key: "diya-gl:documents", heading: "Source Documents" },
  { name: "history", file: "book.toml", key: "diya-gl:history", heading: "The Audit History, Period Closes and Approvals" },
  { name: "partners register", file: "book.toml", key: "partners", heading: "Partnerships and LLPs" },
];

/**
 * The texts of a book.toml and a lines.jsonl, when the diya-gl package opens them as a DIYA-GL book and can write it again.
 * @param {string} bookToml
 * @param {string} linesJsonl
 * @returns {{bookToml: string, linesJsonl: string}}
 */
export function validBookTexts(bookToml, linesJsonl) {
  const { book, lines } = readDiyaGlFiles(bookToml, linesJsonl);
  const faults = [...validateBook(book).errors, ...validateLines(lines, book).errors];
  if (faults.length > 0) throw new Error(`the example is not a valid DIYA-GL book: ${faults.join("; ")}`);
  writeBookJson(book, lines);
  return { bookToml, linesJsonl };
}

const EXAMPLE_LINES = [
  {
    entryNumber: "S1",
    sourceJournalID: "sales",
    postingDate: "2026-07-10",
    accountMainID: "sales-product-a",
    amount: 600,
    detailComment: "Harbour Lane Cafe, mugs",
    taxCode: "S",
    taxRate: 0.2,
    taxAmount: 100,
  },
  {
    entryNumber: "P1",
    sourceJournalID: "purchases",
    postingDate: "2026-07-20",
    accountMainID: "stock-and-materials",
    amount: 240,
    detailComment: "Kiln Yard Supplies, clay",
    taxCode: "S",
    taxRate: 0.2,
    taxAmount: 40,
  },
];

/** One whole small DIYA-GL book to copy: a VAT registered sole trader's, with each account that its sales and purchases can go to. */
export function exampleBook() {
  const chart = newBookChart("se");
  const accountsOf = (journal) =>
    Object.entries(chart[journal]).map(
      ([account, { accountMainDescription }]) => `${account} = { accountMainDescription = ${JSON.stringify(accountMainDescription)} }`,
    );
  const bookToml = [
    "[documentInfo]",
    'entriesType = "journal"',
    "periodCoveredStart = 2026-04-06",
    "periodCoveredEnd = 2027-04-05",
    'defaultCurrency = "GBP"',
    '"diya-gl:formatVersion" = "diya-gl/5"',
    "",
    "[entityInformation]",
    'organizationIdentifier = "Juniper Lane Pottery"',
    '"diya-gl:product" = "SelfEmployed"',
    '"diya-gl:vatRegistered" = true',
    "",
    "[accounts.sales]",
    ...accountsOf("sales"),
    "",
    "[accounts.purchases]",
    ...accountsOf("purchases"),
    "",
  ].join("\n");
  const linesJsonl = EXAMPLE_LINES.map((line) => `${JSON.stringify(line)}\n`).join("");
  return {
    holds:
      "One whole valid DIYA-GL book to copy: a VAT registered sole trader's year with one sale and one purchase. Keep " +
      "diya-gl:formatVersion as it is. A SelfEmployed book's sales and purchases go only to the accounts named here. Each " +
      "amount includes the VAT in taxAmount.",
    ...validBookTexts(bookToml, linesJsonl),
  };
}

/** The DIYA-GL book format: its files, an example, the fields of each file, and the tables inside them, from the package's v5 schemas. */
export function bookFormat(bookSchema, linesSchema, version, specificationMarkdown, example) {
  const sections = specificationSections(specificationMarkdown);
  const schemaOf = { "book.toml": bookSchema, "lines.jsonl": linesSchema };
  return {
    diyaGlVersion: version,
    files: [
      { name: "book.toml", holds: "the business, the period, the chart of accounts, the tax settings and the registers, in TOML" },
      { name: "lines.jsonl", holds: "the transaction lines, one JSON object a line" },
      { name: "documents/", holds: "the source documents attached to lines, each named by the start of its SHA-256 and its own name" },
      {
        name: ".diya-gl-history/",
        holds: "the book's saved versions on a computer: versions.json and a folder of the two files for each version",
      },
    ],
    // Before the fields, so that an assistant that reads the start of the answer alone has the example.
    example,
    bookSections: fieldsOf(bookSchema),
    lineFields: fieldsOf(linesSchema),
    tables: TABLES.map(({ name, file, key, heading }) => {
      const property = schemaOf[file].properties?.[key];
      if (!property) throw new Error(`the diya-gl ${file} schema has no ${key}`);
      const section = `${sectionHeaded(sections, heading).number}. ${heading}`;
      return { name, file, key, description: property.description ?? "", fields: fieldsOf(property.items ?? property), section };
    }),
    schemas: [`${SPREADSHEETS_ORIGIN}/schema/diya-gl-book-v5.schema.json`, `${SPREADSHEETS_ORIGIN}/schema/diya-gl-lines-v5.schema.json`],
    specification: `${LIBRARY_SITE}/spec.html`,
    fullSpecification: SPECIFICATION_URL,
  };
}

/** The CT600 box map: the form's version, its source, and each box's number, label, section and format. */
export function ct600BoxMap(tomlText) {
  const map = toml.parse(tomlText);
  return {
    version: map.version,
    source: map.source,
    boxes: (map.box ?? []).map((box) => ({
      number: box.number,
      label: box.label,
      section: box.section,
      format: box.format,
      ...(box.notes ? { notes: box.notes } : {}),
    })),
  };
}

async function published(url, read) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return read(response);
}

/** The knowledge base's, the manuals', the worked examples' and the course's entries, read from the spreadsheets site. */
export async function publishedEntries(fetchText = (url) => published(url, (response) => response.text())) {
  const references = referenceSources(await fetchText(REFERENCES_URL));
  const sidecar = async (url) => JSON.parse(await fetchText(url));
  return [
    ...knowledgeBaseEntries(await fetchText(KNOWLEDGE_BASE_URL)),
    ...(await Promise.all(MANUAL_INDEX_URLS.map(sidecar))).flatMap((manual) => manualEntries(manual, references)),
    ...(await Promise.all(WORKED_EXAMPLE_URLS.map(async (url) => workedExampleEntries(await fetchText(url), url)))).flat(),
    ...courseEntries(await sidecar(COURSE_INDEX_URL), references),
  ];
}

async function publishedOrKept(fetchPublished) {
  if (fetchPublished) return publishedEntries();
  if (!existsSync(OUTPUT_PATH)) throw new Error(`no ${OUTPUT_PATH} to keep the published entries from; run with --fetch`);
  return JSON.parse(readFileSync(OUTPUT_PATH, "utf8")).entries.filter((entry) => PUBLISHED_SOURCES.includes(entry.source));
}

/**
 * The help index, formatted as the committed file is.
 * @param {{fetchPublished?: boolean}} [options]
 * @returns {Promise<string>}
 */
export async function buildHelpIndex({ fetchPublished = false } = {}) {
  const specification = readFileSync(SPECIFICATION_PATH, "utf8");
  const publishedSources = Object.groupBy(await publishedOrKept(fetchPublished), (entry) => entry.source);
  const entries = [
    ...guideEntries(readFileSync(join(PUBLIC_DIR, "guide.html"), "utf8")),
    ...PAGES.flatMap((page) => pageEntries(readFileSync(join(PUBLIC_DIR, page), "utf8"), page)),
    ...(publishedSources["diya-gl knowledge base"] ?? []),
    ...specificationEntries(specification, SPECIFICATION_SECTIONS),
    ...(publishedSources[MANUAL_SOURCE] ?? []),
    ...(publishedSources[COURSE_SOURCE] ?? []),
  ];
  const version = JSON.parse(readFileSync(join(DIYA_GL_DIR, "package.json"), "utf8")).version;
  const index = {
    entries,
    bookFormat: bookFormat(
      JSON.parse(readFileSync(join(SCHEMA_DIR, "diya-gl-book-v5.schema.json"), "utf8")),
      JSON.parse(readFileSync(join(SCHEMA_DIR, "diya-gl-lines-v5.schema.json"), "utf8")),
      version,
      specification,
      exampleBook(),
    ),
    ct600: ct600BoxMap(readFileSync(CT600_PATH, "utf8")),
  };
  return prettier.format(JSON.stringify(index), { ...(await prettier.resolveConfig(OUTPUT_PATH)), filepath: OUTPUT_PATH });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = await buildHelpIndex({ fetchPublished: process.argv.includes("--fetch") });
  writeFileSync(OUTPUT_PATH, text);
  const index = JSON.parse(text);
  const bySource = Object.groupBy(index.entries, (entry) => entry.source);
  console.log(
    `wrote ${OUTPUT_PATH}: ${Object.entries(bySource)
      .map(([source, entries]) => `${entries.length} ${source}`)
      .join(", ")}, ${index.bookFormat.lineFields.length} line fields, ${index.ct600.boxes.length} CT600 boxes`,
  );
}
