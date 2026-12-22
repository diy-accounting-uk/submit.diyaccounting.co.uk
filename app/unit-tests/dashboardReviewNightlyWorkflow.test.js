// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// dashboardReviewNightlyWorkflow.test.js -- dashboard-review-nightly.yml handles the prod snapshot and
// the held passes, so its shape is pinned line by line: which job holds which power, and that no step
// can leave a figure, a screenshot or a model answer in this public repository's logs, summaries or artifacts.

import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const AWS_ROLE_STEP = /configure-aws-credentials|\.\/\.github\/actions\/aws-role/;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const WORKFLOW_DIR = resolve(ROOT, ".github/workflows");
const FILE = "dashboard-review-nightly.yml";
const text = readFileSync(resolve(WORKFLOW_DIR, FILE), "utf8");

function jobBlock(name) {
  const start = text.indexOf(`\n  ${name}:\n`);
  if (start === -1) throw new Error(`no job ${name}`);
  const rest = text.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][a-z-]*:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

function permissionsOf(block) {
  const lines = block.match(/\n {4}permissions:\n((?: {6}.+\n)+)/)[1];
  return lines
    .trim()
    .split("\n")
    .map((line) => line.trim());
}

describe("dashboard-review-nightly.yml", () => {
  it("has an empty top-level permissions block", () => {
    expect(text).toMatch(/\npermissions: \{\}\n/);
  });

  it("runs on one schedule and on dispatch with a proof input", () => {
    const on = text.slice(text.indexOf("\non:\n"), text.indexOf("\npermissions:"));
    expect(on).toMatch(/cron: '43 6 \* \* \*'/);
    expect(on.match(/cron:/g)).toHaveLength(1);
    expect(on).toMatch(/workflow_dispatch:/);
    expect(on).toMatch(/proof:\n(?: {8}.+\n)*? {8}type: choice/);
    expect(on).toContain("- leading-keys");
    expect(on).toMatch(/default: none/);
    expect(on).not.toMatch(/issues:|issue_comment:|pull_request|push:/);
  });

  it("is the only workflow that runs at 06:43", () => {
    const others = readdirSync(WORKFLOW_DIR)
      .filter((name) => name.endsWith(".yml") && name !== FILE)
      .filter((name) => /cron:\s*["']43 6 /.test(readFileSync(resolve(WORKFLOW_DIR, name), "utf8")));
    expect(others).toEqual([]);
  });

  it("runs every job in the prod environment with a time limit", () => {
    for (const job of ["review", "write", "notify", "ledger"]) {
      const block = jobBlock(job);
      expect(block).toContain("environment: prod");
      expect(block).toMatch(/\n {4}timeout-minutes: \d+\n/);
    }
    expect(jobBlock("review")).toContain("timeout-minutes: 30");
    expect(jobBlock("review")).toMatch(/id: review\n {8}timeout-minutes: 25\n/);
  });

  it("grants each job exactly its permissions", () => {
    expect(permissionsOf(jobBlock("review"))).toEqual(["contents: read", "actions: read", "issues: read", "id-token: write"]);
    expect(permissionsOf(jobBlock("write"))).toEqual(["contents: read"]);
    expect(permissionsOf(jobBlock("notify"))).toEqual(["contents: read"]);
    expect(permissionsOf(jobBlock("ledger"))).toEqual(["id-token: write", "contents: read", "actions: read"]);
  });

  it("gives only review the dashboard review role", () => {
    expect(text.match(/prod-env-dashboard-review-role/g)).toHaveLength(1);
    expect(jobBlock("review")).toContain("arn:aws:iam::${{ vars.SUBMIT_ACCOUNT_ID }}:role/prod-env-dashboard-review-role");
  });

  it("gives write and notify no AWS credentials", () => {
    for (const job of ["write", "notify"]) {
      const block = jobBlock(job);
      expect(block).not.toMatch(AWS_ROLE_STEP);
      expect(block).not.toContain("id-token");
    }
  });

  it("holds a private-repository token only in write and notify, with the exact permission", () => {
    expect(jobBlock("review")).not.toContain("create-github-app-token");
    expect(jobBlock("ledger")).not.toContain("create-github-app-token");
    expect(jobBlock("write")).toContain("permission-contents: write");
    expect(jobBlock("write")).not.toContain("permission-issues");
    expect(jobBlock("notify")).toContain("permission-issues: write");
    expect(jobBlock("notify")).not.toContain("permission-contents");
  });

  it("gives the review job no write permission", () => {
    expect(permissionsOf(jobBlock("review")).filter((line) => line.endsWith(": write"))).toEqual(["id-token: write"]);
  });

  it("checks the budget and the kill switch before the review script", () => {
    const review = jobBlock("review");
    const script = review.indexOf("node scripts/dashboard-review-nightly.mjs review");
    expect(script).toBeGreaterThan(-1);
    expect(review.indexOf("./.github/actions/agent-run-budget")).toBeGreaterThan(-1);
    expect(review.indexOf("./.github/actions/agent-run-budget")).toBeLessThan(script);
    expect(review.indexOf("./.github/actions/agent-kill-switch")).toBeGreaterThan(-1);
    expect(review.indexOf("./.github/actions/agent-kill-switch")).toBeLessThan(script);
    expect(review.indexOf("Assume the dashboard review role")).toBeLessThan(review.indexOf("./.github/actions/agent-kill-switch"));
  });

  it("counts the budget on the write job's Commit the report step", () => {
    expect(text.match(/agent-run-budget/g)).toHaveLength(1);
    expect(text).toContain("workflow-file: dashboard-review-nightly.yml");
    expect(text).toContain("job-name: write");
    expect(text).toContain("step-name: Commit the report");
    expect(jobBlock("write")).toMatch(/- name: Commit the report\n/);
    expect(text).toContain("DASHBOARD_REVIEW_BUDGET_PER_DAY: '2'");
  });

  it("names the model in one place", () => {
    expect(text.match(/amazon\.nova-pro-v1:0/g)).toHaveLength(1);
    expect(text).toContain("REVIEW_MODEL_ID: 'amazon.nova-pro-v1:0'");
  });

  it("reads the guardrail from the parameters the quarantine readers use", () => {
    expect(jobBlock("review")).toContain("/submit/prod/alarm-triage/guardrail-id");
    expect(jobBlock("review")).toContain("/submit/prod/alarm-triage/guardrail-version");
    expect(jobBlock("review")).toContain("/submit/prod/last-known-good-deployment");
  });

  it("passes the bundle to write as a file, from the job output, with no echo", () => {
    const write = jobBlock("write");
    for (const part of [0, 1, 2, 3, 4, 5, 6, 7]) {
      expect(write).toContain(`BUNDLE_${part}: \${{ needs.review.outputs.bundle-${part} }}`);
      expect(write).toContain(`"$BUNDLE_${part}"`);
    }
    expect(write).toContain('> "$RUNNER_TEMP/bundle.txt"');
    expect(write).toContain('--bundle "$RUNNER_TEMP/bundle.txt"');
    expect(text).not.toMatch(/echo[^\n]*\$\{?BUNDLE/);
  });

  it("runs write only when review proceeds, and holds the report in the private repository", () => {
    const write = jobBlock("write");
    expect(write).toContain("if: needs.review.outputs.proceed == 'true'");
    expect(write).toContain("repository: ${{ env.PRIVATE_REPO }}");
    expect(write).toContain("sparse-checkout: operator/dashboard-reviews");
  });

  it("commits the report through the API with the write job's token, and never with git", () => {
    const step = jobBlock("write").split("- name: Commit the report\n")[1];
    expect(step).toContain("working-directory: private");
    expect(step).toContain("GH_TOKEN: ${{ steps.private-token.outputs.token }}");
    expect(step).toContain('"$GITHUB_WORKSPACE/scripts/github-api-commit.sh" --repo "$PRIVATE_REPO" --branch main');
    expect(text).not.toMatch(/git (commit|push)\b/);
  });

  it("stops after the proof when the input asks for it", () => {
    const review = jobBlock("review");
    expect(review).toContain("proceed: ${{ steps.budget.outputs.over-budget == 'false' && inputs.proof != 'leading-keys' }}");
    expect(review).toContain("leading-keys denied");
    expect(review).toContain("leading-keys allowed");
    expect(review).toContain('--expression-attribute-values \'{":issuer":{"S":"not-held"}}\'');
    expect(jobBlock("ledger")).toContain("inputs.proof != 'leading-keys'");
    expect(jobBlock("notify")).toContain("inputs.proof != 'leading-keys'");
  });

  it("writes a ledger outcome from the fixed list", () => {
    const ledger = jobBlock("ledger");
    for (const word of ["committed", "write-failed", "killed", "review-failed", "over-budget", "no-action"]) {
      expect(ledger).toContain(`OUTCOME="${word}"`);
    }
    expect(ledger).toContain('workflow: "dashboard-review-nightly"');
    expect(ledger).toContain("SUBMIT_ALARM_TRIAGE_ROLE_ARN");
  });

  it("opens one failure issue with fixed text and closes it on the next commit", () => {
    const notify = jobBlock("notify");
    expect(notify).toContain("ISSUE_TITLE: Nightly dashboard review failed");
    expect(notify).toContain("--label dashboard-review");
    expect(notify).toContain('"Committed again on ${TODAY}."');
    expect(notify).toContain('gh issue close "$OPEN"');
    expect(notify).toContain('BODY="Date: ${TODAY}. Failed job: ${JOB}. Run: ${RUN_URL}"');
  });

  it("uploads no artifact", () => {
    expect(text).not.toContain("upload-artifact");
  });

  it("never writes to the step summary or masks data", () => {
    expect(text).not.toContain("GITHUB_STEP_SUMMARY");
    expect(text).not.toContain("::add-mask::");
  });

  it("never prints a data file", () => {
    expect(text).not.toMatch(/\bcat\b/);
    expect(text).not.toMatch(/\becho\b[^\n]*(alarms|bundle|snapshot|answer)/);
  });

  it("derives the transit pass from the app key and the run id, in the steps that use it", () => {
    for (const job of ["review", "write"]) {
      expect(jobBlock(job)).toContain("TRANSIT_PASS=$(printf '%s' \"${TRANSIT_KEY}${GITHUB_RUN_ID}\" | sha256sum | cut -d' ' -f1)");
    }
  });

  it("never tees, so no step needs pipefail for it", () => {
    expect(text).not.toMatch(/\btee\b/);
  });

  it("pins every external action to a 40-character SHA with its version as a comment", () => {
    const uses = text.split("\n").filter((line) => /^\s*(- )?uses: /.test(line) && !line.includes("uses: ./"));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(/uses: [\w./-]+@[0-9a-f]{40} # v\d/);
  });
});

// Runs the step's own script in a sparse, shallow clone, as the runner does, against a bare
// repository. The stub gh answers the two API calls as GitHub does: the ref exists, and a commit is
// made only when expectedHeadOid is the tip of main.
describe("the Commit the report step", () => {
  const REPORT = "operator/dashboard-reviews/REPORT_DASHBOARD_REVIEW_2026-01-02-nightly.md";
  const GH_STUB = `#!/usr/bin/env node
const { execFileSync } = require("node:child_process");
const { appendFileSync, readFileSync, writeFileSync, mkdirSync, rmSync } = require("node:fs");
const { dirname, join } = require("node:path");
const args = process.argv.slice(2);
const { STUB_DIR, GH_TOKEN } = process.env;
const fail = (message) => { console.error(message); process.exit(1); };
if (GH_TOKEN !== "app-token") fail("bad credentials");
if (args[1].endsWith("/git/refs")) fail("gh: Reference already exists (HTTP 422)");
if (args[1] !== "graphql") fail("unexpected call");
const { input } = JSON.parse(readFileSync(args[args.indexOf("--input") + 1], "utf8")).variables;
appendFileSync(join(STUB_DIR, "calls.jsonl"), JSON.stringify(input) + "\\n");
const other = join(STUB_DIR, "other");
const git = (...rest) => execFileSync("git", ["-C", other, ...rest], { encoding: "utf8" }).trim();
git("pull", "-q", "origin", "main");
if (process.env.STUB_REFUSES) fail("gh: Repository rule violations found");
if (git("rev-parse", "HEAD") !== input.expectedHeadOid) fail("gh: Expected branch to point to another commit");
for (const { path, contents } of input.fileChanges.additions) {
  mkdirSync(dirname(join(other, path)), { recursive: true });
  writeFileSync(join(other, path), Buffer.from(contents, "base64"));
}
for (const { path } of input.fileChanges.deletions) rmSync(join(other, path));
git("add", "-A");
git("commit", "-q", "-m", input.message.headline);
git("push", "-q", "origin", "HEAD:main");
const oid = git("rev-parse", "HEAD");
console.log(JSON.stringify({ data: { createCommitOnBranch: { commit: { oid, url: "https://private.example/" + oid } } } }));
`;
  let dir;
  let env;

  const git = (folder, ...args) => execFileSync("git", ["-C", join(dir, folder), ...args], { encoding: "utf8", env }).trim();
  const put = (folder, file, contents) => {
    mkdirSync(dirname(join(dir, folder, file)), { recursive: true });
    writeFileSync(join(dir, folder, file), contents);
  };
  const landOnMain = (file, contents) => {
    put("other", file, contents);
    git("other", "add", "-A");
    git("other", "commit", "-q", "-m", "a private subject");
    git("other", "push", "-q", "origin", "HEAD:main");
  };
  const runStep = (extra = {}) => {
    const step = jobBlock("write").split("- name: Commit the report\n")[1];
    const script = step
      .split("run: |\n")[1]
      .match(/^(?: {10}.*\n|\n)+/)[0]
      .replaceAll(/^ {10}/gm, "");
    const { status, stdout, stderr } = spawnSync("bash", ["-e", "-c", script], {
      cwd: join(dir, "private"),
      encoding: "utf8",
      env: { ...env, ...extra },
    });
    return { status, log: stdout + stderr };
  };
  const filesOnMain = () => git("remote.git", "ls-tree", "-r", "--name-only", "main").split("\n");
  const commitRequests = () =>
    readFileSync(join(dir, "calls.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "commit-report-"));
    env = {
      ...process.env,
      PATH: `${join(dir, "bin")}:${process.env.PATH}`,
      HOME: dir,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "test",
      GIT_COMMITTER_EMAIL: "test@example.com",
      STUB_DIR: dir,
      GH_TOKEN: "app-token",
      GITHUB_WORKSPACE: ROOT,
      RUNNER_TEMP: dir,
      PRIVATE_REPO: "owner/private",
    };
    put("bin", "gh", GH_STUB);
    chmodSync(join(dir, "bin/gh"), 0o755);
    mkdirSync(join(dir, "remote.git"));
    git("remote.git", "init", "-q", "--bare", "-b", "main");
    mkdirSync(join(dir, "other"));
    git("other", "init", "-q", "-b", "main");
    git("other", "remote", "add", "origin", join(dir, "remote.git"));
    put("other", "finance/kept.md", "kept");
    landOnMain("operator/dashboard-reviews/earlier.md", "earlier");
    execFileSync("git", ["clone", "-q", "--depth", "1", "--sparse", `file://${join(dir, "remote.git")}`, join(dir, "private")], { env });
    git("private", "sparse-checkout", "set", "operator/dashboard-reviews");
    put("private", REPORT, "the report");
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("puts the report on main and prints one fixed line", () => {
    expect(runStep()).toEqual({ status: 0, log: "The report is committed.\n" });
    expect(filesOnMain()).toEqual(["finance/kept.md", "operator/dashboard-reviews/earlier.md", REPORT].sort());
    expect(git("remote.git", "show", `main:${REPORT}`)).toBe("the report");
    expect(commitRequests()[0].message.headline).toMatch(/^Nightly dashboard review \d{4}-\d\d-\d\d$/);
  });

  it("commits onto the new main when main moved, and keeps what landed in between", () => {
    landOnMain("finance/landed.md", "landed");
    landOnMain("operator/dashboard-reviews/earlier.md", "changed by a person");

    expect(runStep()).toEqual({ status: 0, log: "The report is committed.\n" });

    expect(filesOnMain()).toContain("finance/landed.md");
    expect(git("remote.git", "show", "main:operator/dashboard-reviews/earlier.md")).toBe("changed by a person");
    expect(git("remote.git", "show", `main:${REPORT}`)).toBe("the report");
    const requests = commitRequests();
    expect(requests).toHaveLength(2);
    expect(requests[1].fileChanges.additions.map(({ path }) => path)).toEqual([REPORT]);
    expect(requests[1].fileChanges.deletions).toEqual([]);
  });

  it("fails after one try when the commit is refused and main has not moved", () => {
    expect(runStep({ STUB_REFUSES: "1" })).toEqual({ status: 1, log: "::error::The commit was refused and main has not moved.\n" });
    expect(commitRequests()).toHaveLength(1);
  });

  it("fails after two tries when the commit is refused on the new main as well", () => {
    landOnMain("finance/landed.md", "landed");
    expect(runStep({ STUB_REFUSES: "1" })).toEqual({ status: 1, log: "::error::The commit was refused again after main moved.\n" });
    expect(commitRequests()).toHaveLength(2);
  });

  it("does not overwrite the same report when another commit put it on main", () => {
    landOnMain(REPORT, "another report");
    expect(runStep()).toEqual({ status: 1, log: "::error::The commit was refused again after main moved.\n" });
    expect(git("remote.git", "show", `main:${REPORT}`)).toBe("another report");
  });
});
