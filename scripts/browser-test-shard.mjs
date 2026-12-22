#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/browser-test-shard.mjs
//
// Splits the browser test files into shards that take about the same time. Playwright's own --shard
// cuts the list by test count, so a test added to one file moves files between shards, and the
// longest files can land together. Here each file goes whole to the shard with the least time so far,
// longest file first, by the times in browser-test-times.json.
//
//   node scripts/browser-test-shard.mjs 2/3              prints the files of shard 2 of 3
//   node scripts/browser-test-shard.mjs --times <log>... writes browser-test-times.json from the logs of
//                                                        one or more rounds (gh api --allow-escape-sequences
//                                                        repos/<repository>/actions/jobs/<id>/logs)

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { stripVTControlCharacters } from "node:util";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TEST_DIRECTORY = "web/browser-tests";
const TIMES_FILE = join(ROOT, "scripts", "browser-test-times.json");
const SECONDS = { ms: 0.001, s: 1, m: 60 };
const RESULT_LINE = /[✓✘]\s+\d+ .*?› (web\/browser-tests\/[^:]+):\d+:\d+ › .*\((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/;

/** The browser test files, as `npm run test:browser` runs them. */
export function browserTestFiles(root = ROOT) {
  return readdirSync(join(root, TEST_DIRECTORY))
    .filter((name) => name.endsWith(".test.js"))
    .map((name) => `${TEST_DIRECTORY}/${name}`)
    .sort();
}

/**
 * The files of each shard. A file with no time yet counts as an average one.
 * @param {string[]} files
 * @param {Record<string, number>} times - seconds by file
 * @param {number} total - how many shards
 * @returns {string[][]}
 */
export function shardsByTime(files, times, total) {
  const known = files.map((file) => times[file]).filter((seconds) => seconds !== undefined);
  const average = known.length > 0 ? known.reduce((sum, seconds) => sum + seconds, 0) / known.length : 1;
  const timeOf = (file) => times[file] ?? average;
  const shards = Array.from({ length: total }, () => ({ seconds: 0, files: [] }));
  const longestFirst = [...files].sort((a, b) => timeOf(b) - timeOf(a) || a.localeCompare(b));
  for (const file of longestFirst) {
    const least = shards.reduce((a, b) => (b.seconds < a.seconds ? b : a));
    least.seconds += timeOf(file);
    least.files.push(file);
  }
  return shards.map((shard) => shard.files.sort());
}

/**
 * The seconds each file took, from the list reporter's lines: the mean over the logs that hold the file.
 * @param {string[]} logs - the text of each log
 * @returns {Record<string, number>}
 */
export function timesFromLogs(logs) {
  const taken = new Map();
  for (const log of logs) {
    const inThisLog = new Map();
    for (const line of stripVTControlCharacters(log).split(/\r?\n/)) {
      const [, file, amount, unit] = line.match(RESULT_LINE) ?? [];
      if (file) inThisLog.set(file, (inThisLog.get(file) ?? 0) + Number(amount) * SECONDS[unit]);
    }
    for (const [file, seconds] of inThisLog) taken.set(file, [...(taken.get(file) ?? []), seconds]);
  }
  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return Object.fromEntries(
    [...taken].sort(([a], [b]) => a.localeCompare(b)).map(([file, values]) => [file, Number(mean(values).toFixed(1))]),
  );
}

function main(args) {
  if (args[0] === "--times" && args.length > 1) {
    const times = timesFromLogs(args.slice(1).map((path) => readFileSync(path, "utf8")));
    if (Object.keys(times).length === 0) throw new Error("The logs hold no browser test result.");
    writeFileSync(TIMES_FILE, `${JSON.stringify(times, null, 2)}\n`);
    console.log(`${Object.keys(times).length} files, ${Math.round(Object.values(times).reduce((a, b) => a + b, 0) / 60)} minutes`);
    return;
  }
  const [, shard, total] = (args[0] ?? "").match(/^(\d+)\/(\d+)$/)?.map(Number) ?? [];
  if (!shard || shard > total) throw new Error("Usage: browser-test-shard.mjs <shard>/<total> | --times <log>...");
  const times = JSON.parse(readFileSync(TIMES_FILE, "utf8"));
  console.log(shardsByTime(browserTestFiles(), times, total)[shard - 1].join("\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
