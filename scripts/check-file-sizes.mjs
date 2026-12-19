#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-222 Limit the size of tracked code files
// - **Use when:** a change may grow a large .js, .mjs or .java file, or a gate needs the size check.
// - **Does:** check-file-sizes.mjs counts the lines of each tracked .js, .mjs and .java file. It fails when a file passes 3000 lines, a file over 2000 lines grows past its count in .file-size-baseline.json, or a file passes 2000 lines with no baseline. Generated and vendored files are left out.
// - **Run:** `node scripts/check-file-sizes.mjs`
// - **Entry:** `scripts/check-file-sizes.mjs`
// - **Files:** scripts/check-file-sizes.mjs, .file-size-baseline.json, app/unit-tests/scripts/checkFileSizes.test.js
// - **Keywords:** file size, line count, large files, baseline, ratchet, tech debt, gate
// - **Related:** DEV-44
// @end-capability

// Usage: node scripts/check-file-sizes.mjs   (from the repository root)
// Exit 1 with one line per failure, exit 0 otherwise.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const HARD_LIMIT = 3000;
export const BASELINE_LIMIT = 2000;
export const BASELINE_FILE = ".file-size-baseline.json";

// Files a build writes or a vendor ships; their size is not written by hand.
export const EXCLUDED_FILES = [
  "web/public/lib/welsh-text.js", // scripts/build-welsh-pages.mjs
  "web/public/lib/books-bundle.js", // scripts/build-books-bundle.mjs
  "web/public/lib/company/filing-history-descriptions.js", // scripts/build-filing-history-descriptions.mjs
  "web/public/lib/rates/rates-data.js", // scripts/build-rates-page.mjs
  "web/public/lib/review-links.js", // scripts/build-review-links.mjs
  "app/lib/reviewLinks.js", // scripts/build-review-links.mjs
  "web/public/lib/qrcode.min.js", // vendored
];
export const EXCLUDED_DIRECTORIES = ["web/public/docs/api/vendor/"];

const CODE_FILE = /\.(js|mjs|java)$/;

export function isExcluded(path) {
  return EXCLUDED_FILES.includes(path) || EXCLUDED_DIRECTORIES.some((directory) => path.startsWith(directory));
}

export function lineCount(text) {
  return (text.match(/\n/g) || []).length;
}

export function trackedCodeFiles(root) {
  return execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0")
    .filter((path) => CODE_FILE.test(path) && !isExcluded(path));
}

/**
 * @param {Array<{path: string, lines: number}>} files
 * @param {Record<string, number>} baseline
 * @returns {string[]} one line per failure
 */
export function sizeFailures(files, baseline) {
  const failures = [];
  for (const { path, lines } of files) {
    const allowed = baseline[path];
    if (allowed === undefined) {
      if (lines > HARD_LIMIT) failures.push(`${path}: ${lines} lines, over ${HARD_LIMIT}`);
      else if (lines > BASELINE_LIMIT) failures.push(`${path}: ${lines} lines, over ${BASELINE_LIMIT} with no baseline`);
    } else if (lines > allowed) {
      failures.push(`${path}: ${lines} lines, over its baseline of ${allowed}`);
    }
  }
  return failures;
}

export function checkFileSizes(root) {
  const baselinePath = join(root, BASELINE_FILE);
  const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, "utf8")) : {};
  const files = trackedCodeFiles(root)
    .filter((path) => existsSync(join(root, path)))
    .map((path) => ({ path, lines: lineCount(readFileSync(join(root, path), "utf8")) }));
  return { checked: files.length, failures: sizeFailures(files, baseline) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { checked, failures } = checkFileSizes(process.cwd());
  for (const failure of failures) console.error(failure);
  if (failures.length) {
    console.error(`${failures.length} file(s) over the size limit; split the file, or keep it within its baseline in ${BASELINE_FILE}`);
    process.exit(1);
  }
  console.log(`${checked} tracked code files are within the size limit`);
}
