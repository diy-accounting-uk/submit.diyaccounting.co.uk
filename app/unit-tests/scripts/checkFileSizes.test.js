// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/checkFileSizes.test.js

import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { sizeFailures, isExcluded, lineCount } from "../../../scripts/check-file-sizes.mjs";

const SCRIPT = resolve("scripts/check-file-sizes.mjs");

function lines(count) {
  return "x\n".repeat(count);
}

function git(cwd, ...args) {
  execFileSync("git", args, { cwd, stdio: "ignore" });
}

function runCheck(cwd) {
  return spawnSync(process.execPath, [SCRIPT], { cwd, encoding: "utf8" });
}

describe("check-file-sizes.mjs on a git repository", () => {
  let repo;

  function addFile(path, count) {
    mkdirSync(join(repo, path, ".."), { recursive: true });
    writeFileSync(join(repo, path), lines(count));
    git(repo, "add", path);
  }

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), "check-file-sizes-"));
    git(repo, "init", "-q");
    addFile("app/big.js", 2500);
    addFile("app/small.mjs", 100);
    addFile("infra/Stack.java", 3200);
    writeFileSync(join(repo, ".file-size-baseline.json"), JSON.stringify({ "app/big.js": 2500, "infra/Stack.java": 3200 }));
  });

  afterEach(() => {
    rmSync(repo, { recursive: true, force: true });
  });

  test("exits 0 when every file is within its baseline, a file over 3000 included", () => {
    const result = runCheck(repo);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  test("exits 1 when a file grows past its baseline", () => {
    addFile("app/big.js", 2501);
    const result = runCheck(repo);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("app/big.js: 2501 lines, over its baseline of 2500");
  });

  test("exits 1 for a new file over 3000 lines", () => {
    addFile("app/new.js", 3001);
    const result = runCheck(repo);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("app/new.js: 3001 lines, over 3000");
  });

  test("leaves out an untracked file and a generated one", () => {
    writeFileSync(join(repo, "app/untracked.js"), lines(3500));
    addFile("web/public/lib/welsh-text.js", 6000);
    expect(runCheck(repo).status).toBe(0);
  });
});

describe("sizeFailures", () => {
  test("a file over 2000 lines with no baseline fails, one at 2000 passes", () => {
    expect(
      sizeFailures(
        [
          { path: "a.js", lines: 2000 },
          { path: "b.js", lines: 2001 },
        ],
        {},
      ),
    ).toEqual(["b.js: 2001 lines, over 2000 with no baseline"]);
  });

  test("a file under its baseline passes", () => {
    expect(sizeFailures([{ path: "a.js", lines: 3100 }], { "a.js": 3200 })).toEqual([]);
  });
});

test("the vendored and generated files are left out", () => {
  expect(isExcluded("web/public/lib/books-bundle.js")).toBe(true);
  expect(isExcluded("web/public/docs/api/vendor/swagger-ui-bundle.js")).toBe(true);
  expect(isExcluded("web/public/lib/ct600-fields.js")).toBe(false);
});

test("lineCount counts newlines, as wc -l does", () => {
  expect(lineCount("a\nb\n")).toBe(2);
  expect(lineCount("a")).toBe(0);
});
