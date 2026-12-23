#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Which test tiers a push needs, from its changed files, one on each line of the input. test.yml's changes job runs it.
// code=false: only Markdown changed, so no tier runs. build=false: only Markdown and video files changed, so the unit,
// page and Welsh tests run, and the Java, browser and simulator tiers do not.

// Usage: git diff --name-only <range> | node scripts/changed-tiers.mjs >> "$GITHUB_OUTPUT"

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isVideoSourceFile } from "./lib/video/videoSiteFiles.mjs";

/** @param {string[]} changedFiles - paths from the repository's root; none means that the change is not known */
export function tiersFor(changedFiles) {
  const isUnknown = changedFiles.length === 0;
  const beyondMarkdown = changedFiles.filter((path) => !path.endsWith(".md"));
  return {
    code: isUnknown || beyondMarkdown.length > 0,
    build: isUnknown || beyondMarkdown.some((path) => !isVideoSourceFile(path)),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { code, build } = tiersFor(readFileSync(0, "utf8").split("\n").filter(Boolean));
  console.log(`code=${code}\nbuild=${build}`);
}
