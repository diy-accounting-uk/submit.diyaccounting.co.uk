// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/copyLake.test.js

import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SCRIPT = resolve("scripts/copy-lake.sh");
const OLD = "prod-env-analytics-lake-972912397388";
const NEW = "prod-env-analytics-lake-240256170924";

// A stub `aws` over two directories that stand for the buckets: $STUB_DIR/buckets/<name>/<key>.
// It logs each call to $STUB_DIR/calls.log and answers a missing object or bucket with S3's 404,
// or with a 403 for the call STUB_FORBID names. `s3 sync` copies every file of the source; when
// STUB_SYNC_DROPS is set it leaves that many files out.
const STUB = `#!/bin/bash
args=("$@")
flag() { local i; for ((i = 0; i < \${#args[@]}; i++)); do [ "\${args[$i]}" = "$1" ] && { echo "\${args[$((i + 1))]}"; return; }; done; }
echo "$*" >> "$STUB_DIR/calls.log"
root="$STUB_DIR/buckets"
notFound() { echo "An error occurred (404) when calling the $1 operation: Not Found" >&2; exit 254; }
if [ "$1 $2" = "\${STUB_FORBID:-}" ]; then
  echo "An error occurred (403) when calling the $2 operation: Forbidden" >&2
  exit 254
fi
case "$1 $2" in
  "s3api head-object") [ -f "$root/$(flag --bucket)/$(flag --key)" ] || notFound HeadObject ;;
  "s3api head-bucket") [ -d "$root/$(flag --bucket)" ] || notFound HeadBucket ;;
  "s3api put-object")
    dest="$root/$(flag --bucket)/$(flag --key)"
    mkdir -p "$(dirname "$dest")"
    cp "$(flag --body)" "$dest"
    ;;
  "s3api list-objects-v2") (cd "$root/$(flag --bucket)" && find . -type f | wc -l | tr -d ' ') ;;
  "s3 sync")
    src="$root/\${3#s3://}"; dst="$root/\${4#s3://}"
    drop="\${STUB_SYNC_DROPS:-0}"
    (cd "$src" && find . -type f | sort) | tail -n +$((drop + 1)) | while read -r file; do
      mkdir -p "$dst/$(dirname "$file")"; cp "$src/$file" "$dst/$file"
    done
    ;;
esac
`;

let dir;

function put(bucket, key, body = "x") {
  const path = join(dir, "buckets", bucket, key);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, body);
}

function read(bucket, key) {
  return readFileSync(join(dir, "buckets", bucket, key), "utf8");
}

function run(env = {}, args = [OLD, NEW]) {
  const result = spawnSync("bash", [SCRIPT, ...args], {
    env: { ...process.env, PATH: `${join(dir, "bin")}:${process.env.PATH}`, STUB_DIR: dir, ...env },
    encoding: "utf8",
  });
  const calls = existsSync(join(dir, "calls.log")) ? readFileSync(join(dir, "calls.log"), "utf8").trim().split("\n") : [];
  return { ...result, calls };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "copy-lake-"));
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "aws"), STUB);
  chmodSync(join(dir, "bin", "aws"), 0o755);
  mkdirSync(join(dir, "buckets", NEW), { recursive: true });
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("copy-lake.sh", () => {
  test("copies every object, compacted state included, then writes the done marker", () => {
    put(OLD, "raw/cloudfront/year=2026/month=12/day=05/a.gz");
    put(OLD, "compacted/activity-events/state.json", "old-state");
    put(OLD, "snapshots/prod/latest.json", "old-snapshot");

    const result = run();

    expect(result.status).toBe(0);
    expect(read(NEW, "compacted/activity-events/state.json")).toBe("old-state");
    expect(read(NEW, "raw/cloudfront/year=2026/month=12/day=05/a.gz")).toBe("x");
    expect(read(NEW, "copy-lake/done")).toContain("3 objects before, 3 after");
    expect(result.stdout).toContain(`s3://${OLD} holds 3 objects.`);
    expect(result.calls).toContain(`s3 sync s3://${OLD} s3://${NEW} --acl bucket-owner-full-control --only-show-errors`);
  });

  test("copies nothing when the done marker exists, so newer objects are not overwritten", () => {
    put(OLD, "snapshots/prod/latest.json", "old-snapshot");
    put(NEW, "snapshots/prod/latest.json", "new-snapshot");
    put(NEW, "copy-lake/done");

    const result = run();

    expect(result.status).toBe(0);
    expect(read(NEW, "snapshots/prod/latest.json")).toBe("new-snapshot");
    expect(result.calls.some((call) => call.startsWith("s3 sync"))).toBe(false);
  });

  test("copies nothing when the old bucket is gone", () => {
    const result = run();

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("does not exist");
    expect(result.calls.some((call) => call.startsWith("s3 sync"))).toBe(false);
    expect(existsSync(join(dir, "buckets", NEW, "copy-lake/done"))).toBe(false);
  });

  test.each([["s3api head-object"], ["s3api head-bucket"]])(
    "stops, copies nothing and writes no marker when %s fails with anything but a 404",
    (call) => {
      put(OLD, "snapshots/prod/latest.json", "old-snapshot");

      const result = run({ STUB_FORBID: call });

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("(403)");
      expect(result.calls.some((logged) => logged.startsWith("s3 sync"))).toBe(false);
      expect(existsSync(join(dir, "buckets", NEW, "copy-lake/done"))).toBe(false);
    },
  );

  test("copies nothing when the lake has not moved", () => {
    const result = run({}, [OLD, OLD]);

    expect(result.status).toBe(0);
    expect(result.calls).toEqual([]);
  });

  test("fails without the marker when the new bucket holds fewer objects than the old one", () => {
    put(OLD, "a");
    put(OLD, "b");

    const result = run({ STUB_SYNC_DROPS: "1" });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("fewer objects (1) than the old one (2)");
    expect(existsSync(join(dir, "buckets", NEW, "copy-lake/done"))).toBe(false);
  });

  test("refuses to run without both bucket names", () => {
    const result = run({}, [OLD]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Usage:");
  });
});
