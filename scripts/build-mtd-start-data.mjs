// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Builds mcp/lib/mtd-start-data.json, the rules the MCP server's mtd_start_date answers from: each
// qualifying income figure with its tax year and start date, read from the words of its tax-sources
// file, and the sources for partnerships, companies, combined income and exemptions.
// build-mtd-calendar.mjs runs it, so the calendar and the tool are built from the same files.
// Usage: node scripts/build-mtd-start-data.mjs
// The build throws when a source file is missing, or when its words do not hold the figure, the tax
// year and the date that the calendar gives for the same fact.

import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import prettier from "prettier";
import { formatIsoDate, loadSources } from "./tax-sources.mjs";
import { DATED_FACTS } from "./build-mtd-calendar.mjs";
import { SOURCED_RULE_FACTS } from "./rules-facts.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const MTD_START_DATA_PATH = join(ROOT, "mcp", "lib", "mtd-start-data.json");

const THRESHOLDS = [
  { sourceName: "itsa-mtd-over-50k", factId: "itsa-mtd-over-50k-2026-04" },
  { sourceName: "itsa-mtd-over-30k", factId: "itsa-mtd-over-30k-2027-04" },
  { sourceName: "itsa-mtd-over-20k", factId: "itsa-mtd-over-20k-2028-04" },
];

// "£30,000 for the 2025 to 2026 tax year, you will need to use it from 6 April 2027"
const FIGURE_WORDS = /£([\d,]+) for the (\d{4}) to (\d{4}) tax year, .*? from (\d{1,2} [A-Z][a-z]+ \d{4})/g;

function thresholdOf(sources, { sourceName, factId }) {
  const source = sourceNamed(sources, sourceName);
  const fact = DATED_FACTS.find((dated) => dated.id === factId);
  const startsOn = formatIsoDate(fact.date);
  const stated = [...source.quote.matchAll(FIGURE_WORDS)].find(([, , , , date]) => date === startsOn);
  if (!stated) throw new Error(`${sourceName}: the quote gives no figure that starts on ${startsOn}`);
  const [, figure, from, to] = stated;
  return {
    taxYear: `${from}-${to.slice(2)}`,
    over: Number(figure.replaceAll(",", "")),
    startDate: fact.date,
    calendarAnchor: factId,
    source: citationOf(source),
  };
}

function sourceNamed(sources, name) {
  const source = sources.find((candidate) => candidate.name === name);
  if (!source) throw new Error(`No source file ${name}`);
  return source;
}

function citationOf({ title, url, retrieved }) {
  return { title, url, retrieved };
}

function statedFact(sources, factId) {
  const source = sources.find(({ facts }) => facts.includes(factId));
  if (!source) throw new Error(`No source lists the fact ${factId}`);
  return { text: SOURCED_RULE_FACTS.find(({ id }) => id === factId).value, source: citationOf(source) };
}

export function buildMtdStartData(sources = loadSources()) {
  return {
    thresholds: THRESHOLDS.map((threshold) => thresholdOf(sources, threshold)),
    partnership: {
      calendarAnchor: "itsa-mtd-partnerships-date-unset",
      source: citationOf(sourceNamed(sources, "itsa-mtd-partnerships")),
    },
    limitedCompany: { source: citationOf(sourceNamed(sources, "itsa-mtd-who-needs-to-use")) },
    combinedIncome: statedFact(sources, "itsa-qualifying-income-combined"),
    exemptions: statedFact(sources, "itsa-mtd-exemptions"),
  };
}

export async function renderMtdStartData(sources = loadSources()) {
  const config = (await prettier.resolveConfig(MTD_START_DATA_PATH)) ?? {};
  return prettier.format(JSON.stringify(buildMtdStartData(sources)), { ...config, filepath: MTD_START_DATA_PATH });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(MTD_START_DATA_PATH, await renderMtdStartData());
  console.log(`wrote ${MTD_START_DATA_PATH}`);
}
