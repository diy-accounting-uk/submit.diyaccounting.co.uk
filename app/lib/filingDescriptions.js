// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/filingDescriptions.js
// A filing's description in Companies House's own words, for the server: the register's description
// key looked up in the browser's vendored map (web/public/lib/company/filing-history-descriptions.js,
// read as the object literal it assigns), each placeholder filled from the filing's description
// values as web/public/lib/company/filing-description.js fills it, with dates in the caller's form.

import { readFileSync } from "node:fs";
import path from "node:path";

export const DESCRIPTIONS_SCRIPT = "web/public/lib/company/filing-history-descriptions.js";

const PLACEHOLDER = /\{([a-z_]+)\}/g;
const DATE_PLACEHOLDER = /(^|_)date$/;

let descriptions;

// The map the script assigns to window.filingHistoryDescriptions: a JSON object, as its generator
// writes it, with the trailing comma the formatter adds.
function descriptionMap() {
  if (!descriptions) {
    const text = readFileSync(path.join(process.cwd(), DESCRIPTIONS_SCRIPT), "utf-8");
    const literal = text.slice(text.indexOf("= {") + 2, text.lastIndexOf("}") + 1).replace(/,\s*}$/, "}");
    descriptions = JSON.parse(literal);
  }
  return descriptions;
}

/**
 * @param {{description?: string, descriptionValues?: object}} filing
 * @param {(isoDate: string) => string} formatDate
 * @returns {string|null} The words, or null when the filing names no description the register's enumeration holds
 */
export function registerDescription(filing, formatDate) {
  const words = filing.description ? descriptionMap()[filing.description] : undefined;
  if (words === undefined) return null;
  const values = filing.descriptionValues || {};
  return words
    .replace(PLACEHOLDER, (whole, name) => {
      const value = values[name];
      if (value === undefined || value === null) return "";
      return DATE_PLACEHOLDER.test(name) ? formatDate(value) : String(value);
    })
    .replace(/\s+/g, " ")
    .trim();
}
