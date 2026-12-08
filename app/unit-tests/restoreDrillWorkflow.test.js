// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/restoreDrillWorkflow.test.js
//
// restore-drill.yml's second deletion: the step that erases again from the restored ci tables
// everyone the restored erasure record names, run here against a stand-in node command.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "js-yaml";

const workflow = load(readFileSync(".github/workflows/restore-drill.yml", "utf8"));
const drillSteps = workflow.jobs["restore-drill"].steps;
const stepNamed = (name) => drillSteps.find((step) => step.name === name);
const indexOfStep = (name) => drillSteps.findIndex((step) => step.name === name);
const ERASE_AGAIN = "Erase again from the restored tables";

// Logs every script call; erasures-since.js names one person erased after the receipts point and
// two after the bundles point, one of them the same person.
const NODE_STAND_IN = `#!/bin/bash
echo "$*" >> "$NODE_LOG"
case "$*" in
  *"erasures-since.js prod 2026-12-01T03:00:00.000000+00:00 --table ci-restore-erasures"*) echo "hashed-sub-a" ;;
  *"erasures-since.js prod 2026-12-01T03:05:00.000000+00:00 --table ci-restore-erasures"*) printf 'hashed-sub-a\\nhashed-sub-b\\n' ;;
esac
`;

const copyRow = (table, point) => `${table}\tcopied\tarn:aws:backup:eu-west-2:367191799875:recovery-point:${table}\t2048\t60\t${point}`;

describe("restore-drill.yml", () => {
  it("checks out the repository and sets up node before the drill runs a script", () => {
    expect(indexOfStep("Checkout")).toBe(0);
    expect(stepNamed("Set up the toolchain").uses).toBe("./.github/actions/setup-toolchain");
  });

  it("copies and restores the erasure record with the critical tables", () => {
    const copy = stepNamed("Copy each prod table's recovery point into ci's vault").run;
    const restore = stepNamed("Restore each copied recovery point in ci").run;
    expect(copy).toContain("for TABLE in receipts bundles hmrc-api-requests passes subscriptions erasures; do");
    expect(restore).toContain("for TABLE in receipts bundles hmrc-api-requests passes subscriptions erasures; do");
  });

  it("erases again after the restores and before the restored tables are deleted", () => {
    expect(indexOfStep(ERASE_AGAIN)).toBeGreaterThan(indexOfStep("Restore each copied recovery point in ci"));
    expect(indexOfStep(ERASE_AGAIN)).toBeLessThan(indexOfStep("Delete the tables this run created"));
    expect(stepNamed(ERASE_AGAIN).if).toBe("always()");
  });

  it("names the subjects erased again in the summary and fails the drill when the second deletion failed", () => {
    const publish = stepNamed("Publish the result");
    expect(publish.env.ERASED_AGAIN).toBe("${{ steps.erase-again.outputs.erased_again }}");
    expect(publish.run).toContain('echo "Subjects erased again: ${ERASED_AGAIN:--}"');
    expect(publish.run).toContain('if [ "${ERASURE_STATUS:-1}" != "0" ]; then');
  });

  describe("the second deletion", () => {
    let dir;

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "restore-drill-"));
      writeFileSync(join(dir, "node"), NODE_STAND_IN);
      chmodSync(join(dir, "node"), 0o755);
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    const read = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : "");

    function runStep({ results, copies }) {
      writeFileSync(join(dir, "restore-drill-results.tsv"), results.map((row) => `${row}\n`).join(""));
      writeFileSync(join(dir, "restore-drill-copies.tsv"), copies.map((row) => `${row}\n`).join(""));
      const script = stepNamed(ERASE_AGAIN).run.replaceAll("/tmp/", `${dir}/`);
      return spawnSync("/bin/bash", ["-c", script], {
        env: {
          ...process.env,
          PATH: `${dir}:${process.env.PATH}`,
          NODE_LOG: join(dir, "node.log"),
          GITHUB_OUTPUT: join(dir, "output"),
          GITHUB_ENV: join(dir, "env"),
        },
        encoding: "utf8",
      });
    }

    it("deletes each person erased after a table's recovery point from that restored table, and counts each person once", () => {
      const run = runStep({
        results: [
          "prod-env-receipts\tpass\t3\t-\t2048\t60",
          "prod-env-bundles\tpass\t3\tsalt backup item present\t2048\t60",
          "prod-env-passes\tno-copy\t-\t-\t-\t1",
          "prod-env-erasures\tpass\t2\t-\t512\t60",
        ],
        copies: [
          copyRow("prod-env-receipts", "2026-12-01T03:00:00.000000+00:00"),
          copyRow("prod-env-bundles", "2026-12-01T03:05:00.000000+00:00"),
          copyRow("prod-env-erasures", "2026-12-01T03:06:00.000000+00:00"),
        ],
      });

      expect(run.status, run.stderr).toBe(0);
      const calls = read("node.log").trim().split("\n");
      expect(calls).toEqual([
        "scripts/erasures-since.js prod 2026-12-01T03:00:00.000000+00:00 --table ci-restore-erasures",
        "scripts/delete-user-data.js prod --hashed-sub hashed-sub-a --restored-table prod-env-receipts=ci-restore-receipts --confirm",
        "scripts/erasures-since.js prod 2026-12-01T03:05:00.000000+00:00 --table ci-restore-erasures",
        "scripts/delete-user-data.js prod --hashed-sub hashed-sub-a --restored-table prod-env-bundles=ci-restore-bundles --confirm",
        "scripts/delete-user-data.js prod --hashed-sub hashed-sub-b --restored-table prod-env-bundles=ci-restore-bundles --confirm",
      ]);
      expect(run.stdout).toContain("::add-mask::hashed-sub-a");
      expect(run.stdout).toContain("::add-mask::hashed-sub-b");
      expect(read("output")).toContain("erased_again=2");
      expect(read("env")).toContain("ERASURE_STATUS=0");
      expect(read("restore-drill-erased-again.tsv")).toContain("ci-restore-bundles\t2026-12-01T03:05:00.000000+00:00\terased-again (2)\t-");
    });

    it("answers 0 when nobody was erased after the recovery points", () => {
      const run = runStep({
        results: ["prod-env-receipts\tpass\t3\t-\t2048\t60", "prod-env-erasures\tpass\t0\t-\t0\t60"],
        copies: [copyRow("prod-env-receipts", "2026-12-02T03:00:00Z"), copyRow("prod-env-erasures", "2026-12-02T03:06:00Z")],
      });

      expect(run.status, run.stderr).toBe(0);
      expect(read("node.log")).not.toContain("delete-user-data.js");
      expect(read("output")).toContain("erased_again=0");
      expect(read("env")).toContain("ERASURE_STATUS=0");
    });

    it("notes a record copy older than a table's recovery point", () => {
      runStep({
        results: ["prod-env-receipts\tpass\t3\t-\t2048\t60", "prod-env-erasures\tpass\t0\t-\t0\t60"],
        copies: [copyRow("prod-env-receipts", "2026-12-02T03:10:00Z"), copyRow("prod-env-erasures", "2026-12-02T03:00:00Z")],
      });

      expect(read("restore-drill-erased-again.tsv")).toContain(
        "record copy taken 2026-12-02T03:00:00Z, before this point: erasures in between are not named",
      );
    });

    it("fails the drill and erases nothing when the erasure record did not restore", () => {
      const run = runStep({
        results: ["prod-env-receipts\tpass\t3\t-\t2048\t60", "prod-env-erasures\tno-copy\t-\t-\t-\t1"],
        copies: [copyRow("prod-env-receipts", "2026-12-02T03:00:00Z")],
      });

      expect(run.status, run.stderr).toBe(0);
      expect(run.stdout).toContain("the erasure record did not restore into ci-restore-erasures");
      expect(read("node.log")).toBe("");
      expect(read("env")).toContain("ERASURE_STATUS=1");
    });
  });
});
