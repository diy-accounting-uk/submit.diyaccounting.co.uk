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
// two after the bundles point, one of them the same person. The step's own node -e time reads go
// to the real node.
const NODE_STAND_IN = `#!/bin/bash
[ "$1" = "-e" ] && exec "$REAL_NODE" "$@"
echo "$*" >> "$NODE_LOG"
case "$*" in
  *"erasures-since.js prod 2026-12-01T03:00:00.000000+00:00 --table ci-restore-erasures"*) echo "hashed-sub-a" ;;
  *"erasures-since.js prod 2026-12-01T03:05:00.000000+00:00 --table ci-restore-erasures"*) printf 'hashed-sub-a\\nhashed-sub-b\\n' ;;
  *"erasures-since.js prod 2026-12-01T03:09:00.000000+00:00 --table ci-restore-erasures"*) echo "hashed-sub-c" ;;
  *"--restored-table prod-env-passes="*) echo '{"totals":{"deleted":4,"anonymized":0,"unlinked":1}}' ;;
  *"--restored-table prod-env-hmrc-api-requests="*) echo '{"notSearched":"the script skipped it","totals":{"deleted":0,"anonymized":0,"unlinked":0}}' ;;
  *"--hashed-sub hashed-sub-c "*) exit 1 ;;
  *"delete-user-data.js"*) echo '{"totals":{"deleted":2,"anonymized":1,"unlinked":0}}' ;;
esac
`;

const copyRow = (table, point) => `${table}\tcopied\tarn:aws:backup:eu-west-2:367191799875:recovery-point:${table}\t2048\t60\t${point}`;

describe("restore-drill.yml", () => {
  it("checks out the repository and sets up node before the drill runs a script", () => {
    expect(indexOfStep("Checkout")).toBe(0);
    expect(stepNamed("Set up the toolchain").uses).toBe("./.github/actions/setup-toolchain");
  });

  it("restores and reads the erasure record before it chooses and copies the data tables' recovery points", () => {
    const order = [
      "Copy the erasure record's newest recovery point into ci's vault",
      "Restore the erasure record and read its latest erasure",
      "Configure AWS role via GitHub OIDC (backup account, data tables)",
      "Copy each data table's recovery point into ci's vault",
      "Configure AWS role via GitHub OIDC (ci, data tables)",
      "Restore each copied data table in ci",
    ].map(indexOfStep);
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(stepNamed("Copy the erasure record's newest recovery point into ci's vault").run).toContain(
      "scripts/restore-drill.sh copy erasures",
    );
    expect(stepNamed("Restore the erasure record and read its latest erasure").run).toContain(
      "node scripts/erasures-since.js prod --latest --table ci-restore-erasures",
    );
    expect(stepNamed("Copy each data table's recovery point into ci's vault").run).toContain(
      'scripts/restore-drill.sh copy-before "${LATEST_ERASURE}" receipts bundles hmrc-api-requests passes subscriptions',
    );
    expect(stepNamed("Restore each copied data table in ci").run).toContain(
      "scripts/restore-drill.sh restore receipts bundles hmrc-api-requests passes subscriptions",
    );
  });

  it("states each table's recovery point and the latest erasure in the summary", () => {
    const publish = stepNamed("Publish the result").run;
    expect(publish).toContain("| Source table | Result | Recovery point | Point chosen |");
    expect(publish).toContain('echo "Latest erasure in the restored record: ${LATEST_ERASURE}."');
    expect(publish).toContain("each data table restored from its newest recovery point");
  });

  it("erases again after the restores and before the restored tables are deleted", () => {
    expect(indexOfStep(ERASE_AGAIN)).toBeGreaterThan(indexOfStep("Restore each copied data table in ci"));
    expect(indexOfStep(ERASE_AGAIN)).toBeLessThan(indexOfStep("Delete the tables this run created"));
    expect(stepNamed(ERASE_AGAIN).if).toBe("always()");
  });

  it("names the subjects erased again in the summary and fails the drill when the second deletion failed", () => {
    const publish = stepNamed("Publish the result");
    expect(publish.env.ERASED_AGAIN).toBe("${{ steps.erase-again.outputs.erased_again }}");
    expect(publish.run).toContain('echo "Subjects erased again: ${ERASED_AGAIN:--}"');
    expect(publish.run).toContain('if [ "${ERASURE_STATUS:-1}" != "0" ]; then');
  });

  describe("the choice of a data table's recovery point", () => {
    let dir;
    const POINTS = {
      RecoveryPoints: [
        { RecoveryPointArn: "rp-1", ResourceArn: "arn:table", Status: "COMPLETED", CreationDate: "2026-12-01T02:05:12.345000+00:00" },
        { RecoveryPointArn: "rp-2", ResourceArn: "arn:table", Status: "COMPLETED", CreationDate: "2026-12-02T02:05:12.345000+00:00" },
        { RecoveryPointArn: "rp-3", ResourceArn: "arn:table", Status: "COMPLETED", CreationDate: "2026-12-03T02:05:12.345000+00:00" },
        { RecoveryPointArn: "rp-running", ResourceArn: "arn:table", Status: "RUNNING", CreationDate: "2026-12-02T12:00:00.000000+00:00" },
        { RecoveryPointArn: "rp-other", ResourceArn: "arn:other", Status: "COMPLETED", CreationDate: "2026-12-02T09:00:00.000000+00:00" },
      ],
    };

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "restore-drill-choice-"));
      writeFileSync(join(dir, "aws"), `#!/bin/bash\ncat <<'JSON'\n${JSON.stringify(POINTS)}\nJSON\n`);
      chmodSync(join(dir, "aws"), 0o755);
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    function choose(latestErasure) {
      const run = spawnSync("bash", ["scripts/restore-drill.sh", "choose", latestErasure, "arn:table"], {
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, AWS_REGION: "eu-west-2", CROSS_ACCOUNT_VAULT_NAME: "vault" },
        encoding: "utf8",
      });
      expect(run.status, run.stderr).toBe(0);
      const [point, reason] = run.stdout.trim().split("\t");
      return { arn: JSON.parse(point).RecoveryPointArn, reason };
    }

    it("takes the newest completed point older than the latest erasure", () => {
      expect(choose("2026-12-02T10:00:00.000Z")).toEqual({ arn: "rp-2", reason: "newest point before the latest erasure" });
    });

    it("takes the newest point, and says why, when the record holds no erasure or no point is older", () => {
      expect(choose("")).toEqual({ arn: "rp-3", reason: "newest point: the erasure record holds no erasure" });
      expect(choose("2026-11-01T00:00:00.000Z")).toEqual({
        arn: "rp-3",
        reason: "newest point: the vault holds no point older than the latest erasure",
      });
    });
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

    function runStep({ results, copies, latestErasure }) {
      writeFileSync(join(dir, "restore-drill-results.tsv"), results.map((row) => `${row}\n`).join(""));
      writeFileSync(join(dir, "restore-drill-copies.tsv"), copies.map((row) => `${row}\n`).join(""));
      const script = stepNamed(ERASE_AGAIN).run.replaceAll("/tmp/", `${dir}/`);
      return spawnSync("/bin/bash", ["-c", script], {
        env: {
          ...process.env,
          PATH: `${dir}:${process.env.PATH}`,
          NODE_LOG: join(dir, "node.log"),
          REAL_NODE: process.execPath,
          GITHUB_OUTPUT: join(dir, "output"),
          GITHUB_ENV: join(dir, "env"),
          ...(latestErasure ? { LATEST_ERASURE: latestErasure } : {}),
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
        "scripts/delete-user-data.js prod --hashed-sub hashed-sub-a --restored-table prod-env-receipts=ci-restore-receipts --confirm --json",
        "scripts/erasures-since.js prod 2026-12-01T03:05:00.000000+00:00 --table ci-restore-erasures",
        "scripts/delete-user-data.js prod --hashed-sub hashed-sub-a --restored-table prod-env-bundles=ci-restore-bundles --confirm --json",
        "scripts/delete-user-data.js prod --hashed-sub hashed-sub-b --restored-table prod-env-bundles=ci-restore-bundles --confirm --json",
      ]);
      expect(run.stdout).toContain("::add-mask::hashed-sub-a");
      expect(run.stdout).toContain("::add-mask::hashed-sub-b");
      expect(read("output")).toContain("erased_again=2");
      expect(read("env")).toContain("ERASURE_STATUS=0");
      expect(read("restore-drill-erased-again.tsv")).toContain(
        "ci-restore-bundles\t2026-12-01T03:05:00.000000+00:00\terased-again (2), 6 rows\t-",
      );
    });

    it("erases again from the passes copy, and counts a pass that lost its issuer as a row", () => {
      const run = runStep({
        results: ["prod-env-passes\tpass\t3\t-\t2048\t60", "prod-env-erasures\tpass\t2\t-\t512\t60"],
        copies: [
          copyRow("prod-env-passes", "2026-12-01T03:00:00.000000+00:00"),
          copyRow("prod-env-erasures", "2026-12-01T03:06:00.000000+00:00"),
        ],
      });

      expect(run.status, run.stderr).toBe(0);
      expect(read("restore-drill-erased-again.tsv")).toBe(
        "ci-restore-passes\t2026-12-01T03:00:00.000000+00:00\terased-again (1), 5 rows\t-\n",
      );
      expect(read("output")).toContain("erased_again=1");
      expect(read("env")).toContain("ERASURE_STATUS=0");
    });

    it("prints not searched for a table that the script skips, and counts nobody as erased from it", () => {
      const run = runStep({
        results: ["prod-env-hmrc-api-requests\tpass\t3\t-\t2048\t60", "prod-env-erasures\tpass\t2\t-\t512\t60"],
        copies: [
          copyRow("prod-env-hmrc-api-requests", "2026-12-01T03:00:00.000000+00:00"),
          copyRow("prod-env-erasures", "2026-12-01T03:06:00.000000+00:00"),
        ],
      });

      expect(run.status, run.stderr).toBe(0);
      expect(read("restore-drill-erased-again.tsv")).toBe(
        "ci-restore-hmrc-api-requests\t2026-12-01T03:00:00.000000+00:00\tnot searched (1)\t-\n",
      );
      expect(read("output")).toContain("erased_again=0");
      expect(read("env")).toContain("ERASURE_STATUS=0");
    });

    it("counts a person whose rows were erased from one table when another table is not searched", () => {
      const run = runStep({
        results: [
          "prod-env-hmrc-api-requests\tpass\t3\t-\t2048\t60",
          "prod-env-subscriptions\tpass\t3\t-\t2048\t60",
          "prod-env-erasures\tpass\t2\t-\t512\t60",
        ],
        copies: [
          copyRow("prod-env-hmrc-api-requests", "2026-12-01T03:00:00.000000+00:00"),
          copyRow("prod-env-subscriptions", "2026-12-01T03:00:00.000000+00:00"),
          copyRow("prod-env-erasures", "2026-12-01T03:06:00.000000+00:00"),
        ],
      });

      expect(run.status, run.stderr).toBe(0);
      const rows = read("restore-drill-erased-again.tsv");
      expect(rows).toContain("ci-restore-hmrc-api-requests\t2026-12-01T03:00:00.000000+00:00\tnot searched (1)");
      expect(rows).toContain("ci-restore-subscriptions\t2026-12-01T03:00:00.000000+00:00\terased-again (1), 3 rows");
      expect(read("output")).toContain("erased_again=1");
    });

    it("fails the drill and counts nobody when the second deletion fails", () => {
      const run = runStep({
        results: ["prod-env-receipts\tpass\t3\t-\t2048\t60", "prod-env-erasures\tpass\t2\t-\t512\t60"],
        copies: [
          copyRow("prod-env-receipts", "2026-12-01T03:09:00.000000+00:00"),
          copyRow("prod-env-erasures", "2026-12-01T03:10:00.000000+00:00"),
        ],
      });

      expect(run.status, run.stderr).toBe(0);
      expect(read("restore-drill-erased-again.tsv")).toContain("\tdelete-failed (1)\t-");
      expect(read("output")).toContain("erased_again=0");
      expect(read("env")).toContain("ERASURE_STATUS=1");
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

    it("fails the drill when the record holds an erasure after a table's point and nobody was erased again", () => {
      const run = runStep({
        results: ["prod-env-receipts\tpass\t3\t-\t2048\t60", "prod-env-erasures\tpass\t1\t-\t512\t60"],
        copies: [copyRow("prod-env-receipts", "2026-12-02T03:00:00Z"), copyRow("prod-env-erasures", "2026-12-04T03:00:00Z")],
        latestErasure: "2026-12-03T10:00:00.000Z",
      });

      expect(run.status, run.stderr).toBe(0);
      expect(run.stdout).toContain("none was erased again from ci-restore-receipts");
      expect(read("env")).toContain("ERASURE_STATUS=1");
      expect(read("restore-drill-erased-again.tsv")).toContain("ci-restore-receipts\t2026-12-02T03:00:00Z\tnone-erased (0)");
    });

    it("passes a table whose point is after the latest erasure with nobody to erase again", () => {
      const run = runStep({
        results: ["prod-env-receipts\tpass\t3\t-\t2048\t60", "prod-env-erasures\tpass\t1\t-\t512\t60"],
        copies: [copyRow("prod-env-receipts", "2026-12-04T03:00:00Z"), copyRow("prod-env-erasures", "2026-12-04T03:00:00Z")],
        latestErasure: "2026-12-03T10:00:00.000Z",
      });

      expect(run.status, run.stderr).toBe(0);
      expect(read("env")).toContain("ERASURE_STATUS=0");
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
