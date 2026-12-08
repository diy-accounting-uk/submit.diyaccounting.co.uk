// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/testCompanyNumbers.test.js
// Tests invent companies under numbers the Companies House register does not hold (00000001 to
// 00000011, SC000001). These are numbers of companies the register holds, which tests once named
// with invented data; no test names them again.

import { describe, test, expect, beforeAll } from "vitest";
import { execFileSync } from "node:child_process";

const REGISTERED_COMPANY_NUMBERS = {
  "02706061": "SPECIALIST PENSION SERVICES LIMITED",
  "09876543": "SPECIALISED IN TAX ACCOUNTING LTD",
  "SC612345": "SASQUATCH MONITOR LIMITED",
  "07654321": "WEYMOUTH FENCING LTD",
};

const SEARCHED = ["app", "web", "mcp", "behaviour-tests", "scripts", "videos"];

// The files that name each number, from one git grep over the searched tree: fixed strings,
// whole words, text files only (a number inside an image or a video is not a test naming it).
function filesNamingEach(numbers) {
  let output = "";
  try {
    output = execFileSync(
      "git",
      [
        "grep",
        "-I",
        "-F",
        "-w",
        "-o",
        ...numbers.flatMap((number) => ["-e", number]),
        "--",
        ...SEARCHED,
        ":!app/unit-tests/lib/testCompanyNumbers.test.js",
      ],
      { encoding: "utf8" },
    );
  } catch (error) {
    // git grep exits 1 when nothing matches.
    if (error.status !== 1) throw error;
  }
  const files = Object.fromEntries(numbers.map((number) => [number, []]));
  for (const line of output.split("\n").filter(Boolean)) {
    const separator = line.lastIndexOf(":");
    const file = line.slice(0, separator);
    const number = line.slice(separator + 1);
    if (!files[number].includes(file)) files[number].push(file);
  }
  return files;
}

// The scan reads every tracked file under SEARCHED; on a 4-core machine running the whole parallel
// suite it can take many times its 0.4 s alone.
const TREE_WALK_TIMEOUT_MS = 60_000;

describe("company numbers in tests", () => {
  let found;

  beforeAll(() => {
    found = filesNamingEach(Object.keys(REGISTERED_COMPANY_NUMBERS));
  }, TREE_WALK_TIMEOUT_MS);

  test.each(Object.entries(REGISTERED_COMPANY_NUMBERS))("no test names %s, the register's %s", (number) => {
    expect(found[number]).toEqual([]);
  });
});
