#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Usage: node scripts/diya-gl-filings.mjs <web-root> <environment-name>
// Writes diya-gl-filings.json, which the DIYA-GL pages read to know what Submit takes from a book.
// publish-content.mjs writes it for the environment of a deploy, and app/bin/server.js answers it
// for the local one. The committed file is prod's: npm run build:diya-gl-filings.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { isActivityListedInEnvironment, parseCatalog } from "../app/services/productCatalog.js";
import { BOOK_FILING_KINDS } from "../web/public/lib/book-filing-kinds.js";

export const DIYA_GL_FILINGS_FILE = "diya-gl-filings.json";
// PublishStack.java gives the file the same life.
export const DIYA_GL_FILINGS_CACHE_CONTROL = "max-age=300";

const PARSERS_SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "../web/public/widgets/handoff-arrival.js");
const FRAGMENT_SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "../web/public/lib/auth-url-builder.js");

/** The longest "#books=" payload the forms read, from the script that reads it. */
export function handoffMaxCharacters() {
  const window = {};
  vm.runInNewContext(readFileSync(FRAGMENT_SCRIPT, "utf8"), { window });
  return window.authUrlBuilder.MAX_BOOKS_FRAGMENT_LENGTH;
}

/** Whether the script of the hand-off parsers has one for a kind: a kind with none is refused before its period is read. */
export function hasHandoffParser(kind, parsersScript = readFileSync(PARSERS_SCRIPT, "utf8")) {
  const window = {};
  vm.runInNewContext(parsersScript, { window });
  try {
    window.handoffArrival.parseHandoff(JSON.stringify({ kind }));
  } catch (error) {
    return !error.message.includes("is not one this site fills");
  }
  return true;
}

/**
 * What the DIYA-GL pages can send to an environment.
 * @param {{activities: Array<object>}} catalog
 * @param {string} environmentName
 * @returns {{formatVersion: number, kinds: string[], accountSavesItself: boolean, handoffMaxCharacters: number}}
 */
export function diyaGlFilings(catalog, environmentName) {
  const kinds = Object.entries(BOOK_FILING_KINDS)
    .filter(([kind, activityId]) => {
      const activity = catalog.activities.find(({ id }) => id === activityId);
      if (!activity) throw new Error(`The catalogue has no activity ${activityId}, which files ${kind}`);
      return isActivityListedInEnvironment(activity, environmentName);
    })
    .map(([kind]) => kind);
  const unread = kinds.filter((kind) => !hasHandoffParser(kind));
  if (unread.length > 0) throw new Error(`No hand-off parser reads ${unread.join(", ")}`);
  return { formatVersion: 1, kinds, accountSavesItself: true, handoffMaxCharacters: handoffMaxCharacters() };
}

/**
 * Write the file for an environment into a web root.
 * @param {string} webRoot directory whose contents are served at the site root
 * @param {string} environmentName
 */
export function publishDiyaGlFilings(webRoot, environmentName) {
  const catalog = parseCatalog(readFileSync(join(webRoot, "submit.catalogue.toml"), "utf8"));
  writeFileSync(join(webRoot, DIYA_GL_FILINGS_FILE), `${JSON.stringify(diyaGlFilings(catalog, environmentName))}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [webRoot, environmentName] = process.argv.slice(2);
  if (!webRoot || !environmentName) {
    console.error("Usage: node scripts/diya-gl-filings.mjs <web-root> <environment-name>");
    process.exit(1);
  }
  publishDiyaGlFilings(webRoot, environmentName);
  console.log(`Wrote ${DIYA_GL_FILINGS_FILE} for ${environmentName} into ${webRoot}`);
}
