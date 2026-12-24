// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/diyaGlFilings.test.js

import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { loadCatalogFromRoot } from "@app/services/productCatalog.js";
import { diyaGlFilings, hasHandoffParser, publishDiyaGlFilings } from "../../../scripts/diya-gl-filings.mjs";
import { BOOK_FILING_KINDS } from "../../../web/public/lib/book-filing-kinds.js";

const CATALOG = loadCatalogFromRoot();
const PROD_KINDS = ["vat", "micro-entity-accounts", "ct600"];
const COMMITTED_FILE = "web/public/diya-gl-filings.json";

describe("diyaGlFilings", () => {
  test("prod takes the VAT return, a company's accounts and its tax return, and no Income Tax kind", () => {
    const filings = diyaGlFilings(CATALOG, "prod");
    expect(filings).toEqual({ formatVersion: 1, kinds: PROD_KINDS, accountSavesItself: true, handoffMaxCharacters: 1000000 });
    expect(filings.kinds.filter((kind) => kind.startsWith("itsa"))).toEqual([]);
  });

  test.each(["ci", "proxy", "simulator", "test", "local"])("%s takes the three Income Tax kinds too", (environmentName) => {
    expect(diyaGlFilings(CATALOG, environmentName).kinds).toEqual([...PROD_KINDS, "itsa-quarterly", "itsa-annual", "foreign-property"]);
  });

  test("a kind goes when the catalogue stops listing its form", () => {
    const activities = CATALOG.activities.map((activity) =>
      activity.id === "file-company-tax-return" ? { ...activity, environments: ["ci"] } : activity,
    );
    expect(diyaGlFilings({ activities }, "prod").kinds).toEqual(["vat", "micro-entity-accounts"]);
  });

  test("a form that the catalogue does not name is an error, and never a kind left out", () => {
    const activities = CATALOG.activities.filter(({ id }) => id !== "submit-vat");
    expect(() => diyaGlFilings({ activities }, "prod")).toThrow("no activity submit-vat");
  });
});

describe("the longest hand-off", () => {
  beforeAll(async () => {
    globalThis.window = globalThis;
    await import("../../../web/public/lib/auth-url-builder.js");
  });

  test("the file names the length that the form reads, and no longer one", () => {
    const { handoffMaxCharacters } = diyaGlFilings(CATALOG, "prod");
    const { readBooksFragment } = globalThis.authUrlBuilder;
    expect(readBooksFragment(`#books=${"A".repeat(handoffMaxCharacters)}`)).toHaveProperty("text");
    expect(readBooksFragment(`#books=${"A".repeat(handoffMaxCharacters + 1)}`)).toHaveProperty("problem");
  });
});

describe("the kinds and the hand-off parsers", () => {
  test.each(Object.keys(BOOK_FILING_KINDS))("a parser reads %s", (kind) => {
    expect(hasHandoffParser(kind)).toBe(true);
  });

  test("a kind that no parser reads is seen", () => {
    expect(hasHandoffParser("confirmation-statement")).toBe(false);
  });
});

describe("the file", () => {
  test("the committed one holds what prod's build writes: npm run build:diya-gl-filings", () => {
    const webRoot = mkdtempSync(join(tmpdir(), "diya-gl-filings-"));
    try {
      copyFileSync("web/public/submit.catalogue.toml", join(webRoot, "submit.catalogue.toml"));
      publishDiyaGlFilings(webRoot, "prod");
      const built = JSON.parse(readFileSync(join(webRoot, "diya-gl-filings.json"), "utf8"));
      expect(JSON.parse(readFileSync(COMMITTED_FILE, "utf8"))).toEqual(built);
    } finally {
      rmSync(webRoot, { recursive: true, force: true });
    }
  });
});
