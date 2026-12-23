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

describe("the links that use it", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("a filing's failure on a form carries the form", () => {
    vi.stubGlobal("location", { pathname: "/companies-house/fileMicroEntityAccounts.html" });
    const failure = classifyFilingFailure({ status: 403, body: { reason: "BUNDLE_ENTITLEMENT_REQUIRED" } }, { service: "hmrc" });
    expect(failure.next.href).toBe(withNext("/companies-house/fileMicroEntityAccounts.html"));
  });
});
