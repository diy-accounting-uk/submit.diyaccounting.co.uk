// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/bundles-href.test.js
// The Bundles link of a failure message: a form that needs a bundle sends its path as next, and any other page sends none.

import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import TOML from "@iarna/toml";
import { bundlesHref } from "../public/lib/bundles-href.js";
import { classifyFilingFailure } from "../public/lib/filing-failure.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const { activities } = TOML.parse(fs.readFileSync(path.join(PUBLIC_ROOT, "submit.catalogue.toml"), "utf8"));
const FORM_DIRECTORIES = ["hmrc/vat", "hmrc/itsa", "companies-house"];

const withNext = (pathname) => `/bundles.html?${new URLSearchParams({ next: pathname })}`;

function needsABundle(page) {
  return activities.some((activity) => (activity.paths || []).includes(page) && !(activity.bundles || []).includes("default"));
}

describe("bundlesHref", () => {
  const pages = FORM_DIRECTORIES.flatMap((directory) =>
    fs
      .readdirSync(path.join(PUBLIC_ROOT, directory))
      .filter((name) => name.endsWith(".html"))
      .map((name) => `${directory}/${name}`),
  );

  it.each(pages)("%s has a way back exactly when the catalogue asks a bundle for it and it holds a form", (page) => {
    const isForm = /<form\b/.test(fs.readFileSync(path.join(PUBLIC_ROOT, page), "utf8"));
    expect(bundlesHref(`/${page}`)).toBe(needsABundle(page) && isForm ? withNext(`/${page}`) : "/bundles.html");
  });

  it("keeps the path of a Welsh copy", () => {
    expect(bundlesHref("/cy/hmrc/vat/submitVat.html")).toBe("/bundles.html?next=%2Fcy%2Fhmrc%2Fvat%2FsubmitVat.html");
  });

  it.each(["/", "/index.html", "/bundles.html", "/guide.html", "/spreadsheets/download.html", "/hmrc/receipt/receipts.html"])(
    "%s keeps the plain link",
    (page) => {
      expect(bundlesHref(page)).toBe("/bundles.html");
    },
  );
});

describe("the scripts of a page that needs a bundle", () => {
  // The menu's link to Bundles stands on every page, and a pass just generated is shown there.
  const OWN_ADDRESS = new Set([
    "lib/bundles-href.js",
    "widgets/page-chrome.js",
    "passes/generate-digital.page.js",
    "passes/generate-physical.page.js",
  ]);

  // The scripts a page loads, and the modules those import by a literal path.
  function scriptsOf(page) {
    const found = new Set();
    const add = (specifier, from) => {
      if (/^(https?:)?\/\//.test(specifier)) return;
      const file = specifier.startsWith("/") ? specifier.slice(1) : path.posix.join(path.posix.dirname(from), specifier);
      if (found.has(file) || !file.endsWith(".js") || !fs.existsSync(path.join(PUBLIC_ROOT, file))) return;
      found.add(file);
      const source = fs.readFileSync(path.join(PUBLIC_ROOT, file), "utf8");
      for (const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)"([^"\n]+\.js)"/g)) add(match[1], file);
    };
    const html = fs.readFileSync(path.join(PUBLIC_ROOT, page), "utf8");
    for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) add(match[1], page);
    return [...found];
  }

  const pagesThatNeedABundle = [
    ...new Set(
      activities.flatMap((activity) => activity.paths || []).filter((page) => /^[a-z].*\.html$/i.test(page) && needsABundle(page)),
    ),
  ].filter((page) => fs.existsSync(path.join(PUBLIC_ROOT, page)));

  it("reads the pages and their scripts", () => {
    expect(pagesThatNeedABundle).toContain("hmrc/vat/submitVat.html");
    expect(scriptsOf("hmrc/vat/submitVat.html")).toEqual(
      expect.arrayContaining([
        "hmrc/vat/submitVat.page.js",
        "widgets/entitlement-status.js",
        "lib/filing-failure.js",
        "lib/bundles-href.js",
      ]),
    );
  });

  it("take the address of Bundles from bundles-href.js", () => {
    const writers = new Set();
    for (const page of pagesThatNeedABundle) {
      for (const file of scriptsOf(page)) {
        if (OWN_ADDRESS.has(file)) continue;
        const code = fs.readFileSync(path.join(PUBLIC_ROOT, file), "utf8").replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, "");
        if (/["'`][^"'`\n]*bundles\.html/.test(code)) writers.add(`${page}: ${file}`);
      }
    }
    expect([...writers]).toEqual([]);
  });
});

describe("the links that use it", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lead a reader of Welsh to the Welsh Bundles page", () => {
    vi.stubGlobal("siteLanguage", { chrome: () => "cy" });
    expect(bundlesHref("/cy/hmrc/vat/submitVat.html")).toBe("/cy/bundles.html?next=%2Fcy%2Fhmrc%2Fvat%2FsubmitVat.html");
    expect(bundlesHref("/guide.html")).toBe("/cy/bundles.html");
  });

  it("a filing's failure on a form carries the form", () => {
    vi.stubGlobal("location", { pathname: "/companies-house/fileMicroEntityAccounts.html" });
    const failure = classifyFilingFailure({ status: 403, body: { reason: "BUNDLE_ENTITLEMENT_REQUIRED" } }, { service: "hmrc" });
    expect(failure.next.href).toBe(withNext("/companies-house/fileMicroEntityAccounts.html"));
  });
});
