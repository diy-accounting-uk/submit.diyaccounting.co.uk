// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/sourceLicence.test.js
// Each page that quotes GOV.UK, HMRC, Companies House or legislation.gov.uk carries the Open Government
// Licence attribution once, where the reader of any quote sees it, and so does its Welsh copy. A
// quotation is known by what it is: the words of a source file, a source quote block, quoted words that
// name one of those bodies, or a script that puts a quote or a definition in quotation marks.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { describe, expect, test } from "vitest";
import { Window } from "happy-dom";
import { PUBLIC_DIR, WELSH_PAGES, siteScriptPaths } from "../../scripts/build-welsh-pages.mjs";
import { SOURCE_LICENCE_HTML, loadSources, normaliseText, withSourceLicence } from "../../scripts/tax-sources.mjs";

const ROOT = join(PUBLIC_DIR, "..", "..");

const QUOTING_PAGES = [
  "companies-house/appointOfficer.html",
  "companies-house/changeAccountingRefDate.html",
  "companies-house/changeCompanyName.html",
  "companies-house/changeOfficer.html",
  "companies-house/companySearch.html",
  "companies-house/removeOfficer.html",
  "company-accounts-by-software-from-april-2028.html",
  "confirmation-statement.html",
  "dormant-company-accounts.html",
  "hmrc-company-tax-return-service-closed.html",
  "making-tax-digital-income-tax-over-30000.html",
  "micro-entity-accounts.html",
  "mtd-calendar.html",
  "mtd-income-tax-checker.html",
  "rates.html",
  "small-company-accounts.html",
  "vat-return-due-date-and-penalty-points.html",
  "vat-return-from-a-spreadsheet.html",
];

const ENGLISH = {
  text: "Contains public sector information licensed under the Open Government Licence v3.0.",
  href: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
};
const WELSH = {
  text: "Yn cynnwys gwybodaeth sector cyhoeddus a drwyddedwyd dan Drwydded Llywodraeth Agored v3.0.",
  href: "https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/",
};

const welshPages = QUOTING_PAGES.flatMap((en) => WELSH_PAGES.filter((page) => page.en === en).map((page) => page.cy));

function mainOf(file) {
  const window = new Window();
  const parsed = new window.DOMParser().parseFromString(readFileSync(join(PUBLIC_DIR, file), "utf8"), "text/html");
  return parsed.querySelector("main");
}

// The words of each source, long enough that no other text holds them by chance.
const plain = (text) => normaliseText(text).replace(/[‘’]/g, "'").toLowerCase();
const SOURCE_WORDS = loadSources()
  .filter((source) => source.quote && !source.table)
  .map((source) => plain(source.quote))
  .filter((words) => words.length > 20);
const ATTRIBUTED_WORDS = /(?:Companies House|HMRC|GOV\.UK|legislation\.gov\.uk)(?:['’]s [a-z ]{1,30})?(?: says)?: “[^”]+”/;
const SCRIPT_QUOTATION = /“\$\{[^}]*\b(?:quote|definition)\b[^}]*\}”/;

function holdsSourceWords(text) {
  const shown = plain(text);
  return SOURCE_WORDS.some((words) => shown.includes(words));
}

function mainHtmlOf(file) {
  const html = readFileSync(join(PUBLIC_DIR, file), "utf8");
  return html.match(/<main\b[\s\S]*<\/main>/)?.[0] ?? "";
}

function pageQuotes(file) {
  const html = mainHtmlOf(file);
  return html.includes('class="source-quote') || ATTRIBUTED_WORDS.test(normaliseText(html)) || holdsSourceWords(html);
}

// Comments name sources and quote their words for the next reader of the code; the site does not show them.
const withoutComments = (script) => script.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

function scriptQuotes(script) {
  const code = withoutComments(script);
  return SCRIPT_QUOTATION.test(code) || ATTRIBUTED_WORDS.test(code) || holdsSourceWords(code);
}

function scriptsOf(file) {
  const html = readFileSync(join(PUBLIC_DIR, file), "utf8");
  return [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(([, src]) =>
    src.startsWith("/") ? src.slice(1) : posix.join(posix.dirname(file), src),
  );
}

function occurrences(text, part) {
  return text.replace(/\s+/g, " ").split(part).length - 1;
}

function expectAttributionOnce(file, { text, href }) {
  const main = mainOf(file);
  expect(occurrences(main.textContent, text)).toBe(1);
  const links = [...main.querySelectorAll("a")].filter((link) => link.getAttribute("href") === href);
  expect(links).toHaveLength(1);
  const blocks = [...main.querySelectorAll("blockquote.source-quote")];
  const DOCUMENT_POSITION_FOLLOWING = 4;
  if (blocks.length > 0) expect(blocks.at(-1).compareDocumentPosition(links[0]) & DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const shown = main.textContent.replace(/\s+/g, " ");
  expect(shown.indexOf(text)).toBeGreaterThan(shown.lastIndexOf("”"));
  // A form shows one step at a time: an attribution inside a hidden step would not show beside the first step's quotes.
  expect(links[0].closest('[style*="display: none"], [hidden]')).toBeNull();
}

function htmlFiles(folder = "") {
  return readdirSync(join(PUBLIC_DIR, folder), { withFileTypes: true }).flatMap((entry) => {
    const file = `${folder}${entry.name}`;
    if (entry.isDirectory()) return ["docs", "tests"].includes(file) ? [] : htmlFiles(`${file}/`);
    return file.endsWith(".html") ? [file] : [];
  });
}

describe("the Open Government Licence attribution", () => {
  test.each(QUOTING_PAGES)("%s shows it once, after its last quote", (file) => {
    expectAttributionOnce(file, ENGLISH);
  });

  test.each(welshPages)("%s shows it once in Welsh, after its last quote", (file) => {
    expectAttributionOnce(file, WELSH);
    expect(mainOf(file).textContent).not.toContain("Contains public sector information");
  });

  test("the lists above are every page that shows a quotation, in its own text or by its own script", () => {
    const scripts = new Map();
    const quotesByScript = (file) =>
      scriptsOf(file)
        .filter((script) => existsSync(join(PUBLIC_DIR, script)) && script.endsWith(".page.js"))
        .some((script) => {
          if (!scripts.has(script)) scripts.set(script, readFileSync(join(PUBLIC_DIR, script), "utf8"));
          return scriptQuotes(scripts.get(script)) && !scripts.get(script).includes("sourceLicenceHtml()");
        });
    const quoting = htmlFiles().filter((file) => pageQuotes(file) || quotesByScript(file));
    const isWelsh = (file) => file.startsWith("cy/");
    expect(quoting.filter((file) => !isWelsh(file)).sort()).toEqual([...QUOTING_PAGES].sort());
    // A Welsh copy can give the quotation in translation, so it follows its English page.
    expect(welshPages).toEqual(expect.arrayContaining(quoting.filter(isWelsh)));
    for (const file of QUOTING_PAGES) expect(existsSync(join(PUBLIC_DIR, "cy", file)), file).toBe(welshPages.includes(`cy/${file}`));
  });

  test("each script that quotes a source writes it, or its page carries it", () => {
    const quoting = siteScriptPaths().filter((file) => scriptQuotes(readFileSync(join(PUBLIC_DIR, file), "utf8")));
    expect(quoting).toEqual(["companies-house/companySearch.page.js", "hmrc/vat/viewVatReturn.page.js", "lib/hmrc-field-table.js"]);
    for (const file of quoting) {
      const writesIt = readFileSync(join(PUBLIC_DIR, file), "utf8").includes("sourceLicenceHtml()");
      const pages = htmlFiles().filter((page) => scriptsOf(page).includes(file));
      const carriers = [...QUOTING_PAGES, ...welshPages];
      expect(writesIt || (pages.length > 0 && pages.every((page) => carriers.includes(page))), file).toBe(true);
    }
  });

  test("no email, receipt or filed document quotes a source, so none carries it", () => {
    const quoting = ["app/lib", "app/services", "app/functions"]
      .flatMap((folder) =>
        readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile() && /\.m?js$/.test(entry.name))
          .map((entry) => join(entry.parentPath, entry.name)),
      )
      .filter((file) => scriptQuotes(readFileSync(file, "utf8")));
    expect(quoting).toEqual([]);
  });

  test("the form field standards page, which repeats HMRC's hint text, shows it once", () => {
    const html = normaliseText(readFileSync(join(PUBLIC_DIR, "docs/hmrc-form-field-standards/index.html"), "utf8"));
    expect(occurrences(html, ENGLISH.text)).toBe(1);
  });

  test("a quotation is found by its words, its block, its attribution or its marks, and other text is not one", () => {
    const [words] = loadSources().filter((source) => source.quote && !source.table);
    expect(scriptQuotes(`const line = "${words.quote}";`)).toBe(true);
    expect(scriptQuotes(`// ${words.quote}`)).toBe(false);
    expect(scriptQuotes("item.append(`“${note.quote}” `, link);")).toBe(true);
    expect(scriptQuotes("message = `Cell holds “${value}”, not a number.`;")).toBe(false);
    expect(ATTRIBUTED_WORDS.test("Companies House's paper form says: “All information.”")).toBe(true);
    expect(ATTRIBUTED_WORDS.test("GOV.UK says: “You cannot.”")).toBe(true);
    expect(ATTRIBUTED_WORDS.test("Choose “Allow access to DIY Accounting Submit”.")).toBe(false);
  });

  test("a generator adds it after the last quote only, and to no page without one", () => {
    const quote = '<blockquote class="source-quote"><p>A</p></blockquote>';
    expect(withSourceLicence(`${quote}<p>B</p>${quote}<p>C</p>`)).toBe(`${quote}<p>B</p>${quote}${SOURCE_LICENCE_HTML}<p>C</p>`);
    expect(withSourceLicence("<p>No quote</p>")).toBe("<p>No quote</p>");
  });
});
