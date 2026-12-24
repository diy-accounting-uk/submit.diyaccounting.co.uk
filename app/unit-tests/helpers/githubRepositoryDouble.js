// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// A bare git repository behind a stub gh, for the scripts and workflow steps that commit through
// the GitHub API. The stub answers as `gh api --include` does: the status line, a header, the body.
// A commit is made only when expectedHeadOid is the tip of its branch. STUB_REFUSES names a call to
// refuse, and each refusal carries a message that must never reach a log.

import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const REFUSAL_MESSAGE = "a private rule refused operator/secret-path.md";

const GH_STUB = `#!/usr/bin/env node
const { execFileSync } = require("node:child_process");
const { appendFileSync, readFileSync, writeFileSync, mkdirSync, rmSync } = require("node:fs");
const { dirname, join } = require("node:path");
const args = process.argv.slice(2).filter((arg) => arg !== "--include");
const { STUB_DIR, STUB_REFUSES, GH_TOKEN } = process.env;
const answer = (status, body) => {
  process.stdout.write("HTTP/2.0 " + status + "\\r\\nContent-Type: application/json\\r\\n\\r\\n" + JSON.stringify(body));
  if (status !== "200 OK" && status !== "201 Created" || body.errors) {
    console.error("gh: ${REFUSAL_MESSAGE}");
    process.exit(1);
  }
  process.exit(0);
};
const refuse = (status, extra) => answer(status, { message: "${REFUSAL_MESSAGE}", ...extra });
const call = args[1] === "graphql" ? "createCommitOnBranch" : args[1].endsWith("/git/refs") ? "create-branch" : "read-branch";
appendFileSync(join(STUB_DIR, "calls.txt"), call + "\\n");
if (STUB_REFUSES === "no-answer") process.exit(1);
if (GH_TOKEN !== "app-token") refuse("401 Unauthorized");
const other = join(STUB_DIR, "other");
const git = (...rest) => execFileSync("git", ["-C", other, ...rest], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const tipOf = (branch) => git("ls-remote", "origin", "refs/heads/" + branch).split("\\t")[0];
if (call === "read-branch") {
  if (STUB_REFUSES === call) refuse("403 Forbidden");
  const branch = args[1].split("/git/ref/heads/")[1];
  const sha = tipOf(branch);
  if (sha) answer("200 OK", { ref: "refs/heads/" + branch, object: { sha } });
  refuse("404 Not Found");
}
if (call === "create-branch") {
  if (STUB_REFUSES === call) refuse("422 Unprocessable Entity", { errors: [{ code: "custom", message: "${REFUSAL_MESSAGE}" }] });
  const { ref, sha } = Object.fromEntries(args.filter((arg) => /^(ref|sha)=/.test(arg)).map((arg) => arg.split("=")));
  git("push", "-q", "origin", sha + ":" + ref);
  answer("201 Created", { ref });
}
const { input } = JSON.parse(readFileSync(args[args.indexOf("--input") + 1], "utf8")).variables;
appendFileSync(join(STUB_DIR, "commits.jsonl"), JSON.stringify(input) + "\\n");
const error = (type) => answer("200 OK", { data: { createCommitOnBranch: null }, errors: [{ type, message: "${REFUSAL_MESSAGE}" }] });
if (STUB_REFUSES === call) error("UNPROCESSABLE");
const branch = input.branch.branchName;
if (tipOf(branch) !== input.expectedHeadOid) error("STALE_DATA");
git("fetch", "-q", "origin", branch);
git("checkout", "-q", "--detach", "FETCH_HEAD");
for (const { path, contents } of input.fileChanges.additions) {
  mkdirSync(dirname(join(other, path)), { recursive: true });
  writeFileSync(join(other, path), Buffer.from(contents, "base64"));
}
for (const { path } of input.fileChanges.deletions) rmSync(join(other, path));
git("add", "-A");
git("commit", "-q", "-m", input.message.headline);
git("push", "-q", "origin", "HEAD:refs/heads/" + branch);
const oid = git("rev-parse", "HEAD");
answer("200 OK", { data: { createCommitOnBranch: { commit: { oid, url: "https://github.example/" + oid } } } });
`;

export function githubRepositoryDouble(workspace) {
  const dir = mkdtempSync(join(tmpdir(), "github-repository-"));
  const env = {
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
    GITHUB_WORKSPACE: workspace,
    RUNNER_TEMP: dir,
    PRIVATE_REPO: "owner/private",
  };
  const remoteUrl = `file://${join(dir, "remote.git")}`;
  const git = (folder, ...args) =>
    execFileSync("git", ["-C", join(dir, folder), ...args], { encoding: "utf8", env, stdio: ["ignore", "pipe", "ignore"] }).trim();
  const put = (folder, file, contents) => {
    mkdirSync(dirname(join(dir, folder, file)), { recursive: true });
    writeFileSync(join(dir, folder, file), contents);
  };
  const landOnMain = (file, contents) => {
    if (file !== "finance/kept.md") {
      git("other", "fetch", "-q", "origin", "main");
      git("other", "checkout", "-q", "--detach", "FETCH_HEAD");
    }
    put("other", file, contents);
    git("other", "add", "-A");
    git("other", "commit", "-q", "-m", "a private subject");
    git("other", "push", "-q", "origin", "HEAD:refs/heads/main");
  };
  const linesOf = (file) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), "utf8").trim().split("\n") : []);
  const run = (command, args, { cwd = ".", ...extra } = {}) => {
    const { status, stdout, stderr } = spawnSync(command, args, { cwd: join(dir, cwd), encoding: "utf8", env: { ...env, ...extra } });
    return { status, stdout, stderr };
  };

  put("bin", "gh", GH_STUB);
  chmodSync(join(dir, "bin/gh"), 0o755);
  mkdirSync(join(dir, "remote.git"));
  git("remote.git", "init", "-q", "--bare", "-b", "main");
  mkdirSync(join(dir, "other"));
  git("other", "init", "-q", "-b", "main");
  git("other", "remote", "add", "origin", remoteUrl);
  landOnMain("finance/kept.md", "kept");

  return {
    dir,
    remoteUrl,
    git,
    put,
    landOnMain,
    run,
    // Runs a workflow step's own script, as the runner does.
    runStep: (step, options) => {
      const script = step
        .split("run: |\n")[1]
        .match(/^(?: {10}.*\n|\n)+/)[0]
        .replaceAll(/^ {10}/gm, "");
      const { status, stdout, stderr } = run("bash", ["-e", "-c", script], options);
      return { status, log: stdout + stderr };
    },
    clone: (folder, ...args) => execFileSync("git", ["clone", "-q", "--depth", "1", ...args, remoteUrl, join(dir, folder)], { env }),
    filesOnMain: () => git("remote.git", "ls-tree", "-r", "--name-only", "main").split("\n"),
    calls: () => linesOf("calls.txt"),
    commitRequests: () => linesOf("commits.jsonl").map((line) => JSON.parse(line)),
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}
