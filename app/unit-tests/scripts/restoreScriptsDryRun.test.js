// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/restoreScriptsDryRun.test.js
//
// The restore scripts' dry runs, against stand-ins for the aws and node commands that log every
// call: each prints its plan and makes no AWS write.

import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const NEW_ACCOUNT = "111111111111";
const BACKUP_ACCOUNT = "914216784828";
const SOURCE_ACCOUNT = "222222222222";
const WRITES = /start-copy-job|start-restore-job|start-backup-job|delete-table|batch-write-item|put-item|delete-item|update-item/;

// A stand-in aws command: logs its arguments and answers each read the scripts make.
const AWS_STAND_IN = `#!/bin/bash
echo "$*" >> "$CALL_LOG"
ARGS="$*"
case "$ARGS" in
  *"sts get-caller-identity"*)
    case "$ARGS" in
      *"--profile backup"*) echo "${BACKUP_ACCOUNT}" ;;
      *"--profile source"*) echo "${SOURCE_ACCOUNT}" ;;
      *"--profile target"*) echo "${NEW_ACCOUNT}" ;;
      *) echo "${NEW_ACCOUNT}" ;;
    esac ;;
  *"cloudformation describe-stacks"*)
    case "$ARGS" in
      *CrossAccountVaultName*) echo "submit-cross-account-vault" ;;
      *PrimaryVaultName*) echo "prod-env-primary-vault" ;;
      *PrimaryVaultArn*) echo "arn:aws:backup:eu-west-2:${NEW_ACCOUNT}:backup-vault:prod-env-primary-vault" ;;
      *BackupRoleArn*) echo "arn:aws:iam::${NEW_ACCOUNT}:role/prod-env-backup-role" ;;
    esac ;;
  *"backup list-recovery-points-by-backup-vault"*) echo "arn:aws:backup:eu-west-2:${BACKUP_ACCOUNT}:recovery-point:rp-1" ;;
  *"backup describe-recovery-point"*)
    case "$ARGS" in
      *ResourceArn*) echo "arn:aws:dynamodb:eu-west-2:972912397388:table/prod-env-receipts" ;;
      *CreationDate*) echo "2026-11-01T03:00:00Z" ;;
    esac ;;
  *"dynamodb describe-table"*)
    case "$ARGS" in
      *TableStatus*) echo "ACTIVE" ;;
      *) echo '{"ItemCount": 3, "SizeBytes": 2048}' ;;
    esac ;;
  *"dynamodb scan"*) echo "0" ;;
esac
`;

// A stand-in node command: logs its arguments and names one person erased since the copy began.
const NODE_STAND_IN = `#!/bin/bash
echo "$*" >> "$NODE_LOG"
case "$*" in
  *erasures-since.js*) echo "hashed-sub-erased-since" ;;
esac
`;

describe("the restore scripts' dry runs", () => {
  let dir;
  let env;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "restore-dry-run-"));
    for (const [name, body] of [
      ["aws", AWS_STAND_IN],
      ["node", NODE_STAND_IN],
    ]) {
      writeFileSync(join(dir, name), body);
      chmodSync(join(dir, name), 0o755);
    }
    env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, CALL_LOG: join(dir, "aws.log"), NODE_LOG: join(dir, "node.log") };
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const log = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : "");

  test("the disaster recovery script prints its copy, restore and second deletion, reads the vaults from the stacks and writes nothing", () => {
    const run = spawnSync("/bin/bash", ["scripts/dr-restore-from-backup-account.sh", "--dry-run", NEW_ACCOUNT, BACKUP_ACCOUNT], {
      env: { ...env, BACKUP_PROFILE: "backup" },
      encoding: "utf8",
    });

    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("Source vault (backup account): submit-cross-account-vault");
    expect(run.stdout).toContain("Target vault (new account):    prod-env-primary-vault");
    expect(run.stdout).toContain(`under arn:aws:iam::${BACKUP_ACCOUNT}:role/backup-copy-role`);
    expect(run.stdout).toContain("restore the copy into prod-env-receipts-restored");
    expect(run.stdout).toContain("anyone erased after 2026-11-01T03:00:00Z");
    expect(log("aws.log")).toContain("cloudformation describe-stacks --profile backup --stack-name backup-CrossAccountBackupVaultStack");
    expect(log("aws.log")).toContain("--profile backup --backup-vault-name submit-cross-account-vault");
    expect(log("aws.log")).not.toMatch(WRITES);
    expect(log("aws.log")).not.toContain("central-backup-vault");
  });

  test("the disaster recovery script refuses credentials that reach the wrong account", () => {
    const run = spawnSync("/bin/bash", ["scripts/dr-restore-from-backup-account.sh", "--dry-run", "333333333333", BACKUP_ACCOUNT], {
      env: { ...env, BACKUP_PROFILE: "backup" },
      encoding: "utf8",
    });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("not the new account 333333333333");
  });

  test("the cross-account table copy counts the tables and the people erased since, and copies and deletes nothing", () => {
    const run = spawnSync(
      "/bin/bash",
      ["scripts/aws-accounts/restore-tables-from-backup.sh", "--source-profile", "source", "--target-profile", "target", "--dry-run"],
      { env, encoding: "utf8" },
    );

    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("Would copy ~3 items");
    expect(run.stdout).toContain("prod-env-erasures");
    expect(run.stdout).toContain("Erased since the copy began: 1");
    expect(run.stdout).toContain("Would delete their data again from each copied table");
    expect(log("aws.log")).not.toMatch(WRITES);
    expect(log("node.log")).toContain("erasures-since.js prod");
    expect(log("node.log")).not.toContain("delete-user-data.js");
  });
});
