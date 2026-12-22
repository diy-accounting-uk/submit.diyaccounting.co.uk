// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/sourceLicence.test.js
// Each page that quotes GOV.UK carries the Open Government Licence attribution once, where the reader
// of any quote sees it, and so does its Welsh copy.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { Window } from "happy-dom";
import { PUBLIC_DIR, WELSH_PAGES, siteScriptPaths } from "../../scripts/build-welsh-pages.mjs";
import { SOURCE_LICENCE_HTML, withSourceLicence } from "../../scripts/tax-sources.mjs";

const QUOTING_PAGES = [
  "companies-house/changeAccountingRefDate.html",
  "companies-house/changeCompanyName.html",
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

function occurrences(text, part) {
  return text.replace(/\s+/g, " ").split(part).length - 1;
}

function expectAttributionOnce(file, { text, href }) {
  const main = mainOf(file);
  expect(occurrences(main.textContent, text)).toBe(1);
  const links = [...main.querySelectorAll("a")].filter((link) => link.getAttribute("href") === href);
  expect(links).toHaveLength(1);
  const quotes = [...main.querySelectorAll("blockquote.source-quote")];
  expect(quotes.length).toBeGreaterThan(0);
  const DOCUMENT_POSITION_FOLLOWING = 4;
  expect(quotes.at(-1).compareDocumentPosition(links[0]) & DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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

  test("the lists above are every page that shows a source quote", () => {
    const quoting = htmlFiles().filter((file) => readFileSync(join(PUBLIC_DIR, file), "utf8").includes('class="source-quote'));
    expect(quoting.sort()).toEqual([...QUOTING_PAGES, ...welshPages].sort());
    for (const file of QUOTING_PAGES) expect(existsSync(join(PUBLIC_DIR, "cy", file)), file).toBe(welshPages.includes(`cy/${file}`));
  });

  test("each script that quotes HMRC's definition of a line or a box ends its source note with it", () => {
    const quoting = siteScriptPaths()
      .map((file) => ({ file, script: readFileSync(join(PUBLIC_DIR, file), "utf8") }))
      .filter(({ script }) => /“\$\{[^}]*\bdefinition\b[^}]*\}”/.test(script));
    expect(quoting.map(({ file }) => file)).toEqual(expect.arrayContaining(["hmrc/vat/viewVatReturn.page.js", "lib/hmrc-field-table.js"]));
    expect(quoting.filter(({ script }) => !script.includes("sourceLicenceHtml()")).map(({ file }) => file)).toEqual([]);
  });

  test("a generator adds it after the last quote only, and to no page without one", () => {
    const quote = '<blockquote class="source-quote"><p>A</p></blockquote>';
    expect(withSourceLicence(`${quote}<p>B</p>${quote}<p>C</p>`)).toBe(`${quote}<p>B</p>${quote}${SOURCE_LICENCE_HTML}<p>C</p>`);
    expect(withSourceLicence("<p>No quote</p>")).toBe("<p>No quote</p>");
  });
});
