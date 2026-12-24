// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/githubApiCommit.test.js

import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { REFUSAL_MESSAGE, githubRepositoryDouble } from "../helpers/githubRepositoryDouble.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("github-api-commit.sh", () => {
  let repository;

  const commit = (branch, extra = {}) =>
    repository.run(
      join(ROOT, "scripts/github-api-commit.sh"),
      [
        ...["--repo", "owner/private", "--branch", branch],
        ...["--base-sha", repository.git("checkout", "rev-parse", "HEAD"), "--message-file", join(repository.dir, "message.txt")],
      ],
      { cwd: "checkout", ...extra },
    );

  beforeEach(() => {
    repository = githubRepositoryDouble(ROOT);
    repository.clone("checkout");
    repository.put("checkout", "a new file.md", "new");
    repository.put(".", "message.txt", "The headline\n\nThe body\n");
  });

  afterEach(() => repository.remove());

  test("commits to a branch that the remote holds and never asks to create it", () => {
    const { status, stdout, stderr } = commit("main");
    const tip = repository.git("remote.git", "rev-parse", "main");
    expect(status, stderr).toBe(0);
    expect(stdout).toContain(`commit-oid=${tip}\ncommit-url=https://github.example/${tip}\n`);
    expect(repository.calls()).toEqual(["read-branch", "createCommitOnBranch"]);
    expect(repository.filesOnMain()).toEqual(["a new file.md", "finance/kept.md"]);
    expect(repository.git("checkout", "rev-parse", "HEAD")).toBe(tip);
  });

  test("creates a branch that the remote does not hold, then commits to it", () => {
    repository.git("checkout", "switch", "-q", "-c", "claude/triage-1");
    repository.git("checkout", "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
    const { status, stderr } = commit("claude/triage-1");
    expect(status, stderr).toBe(0);
    expect(repository.calls()).toEqual(["read-branch", "create-branch", "createCommitOnBranch"]);
    expect(repository.git("remote.git", "show", "claude/triage-1:a new file.md")).toBe("new");
    expect(repository.filesOnMain()).toEqual(["finance/kept.md"]);
  });

  test.each([
    ["the read of the branch", "main", { STUB_REFUSES: "read-branch" }, "call=read-branch http-status=403 type=none"],
    ["the creation of the branch", "claude/new", { STUB_REFUSES: "create-branch" }, "call=create-branch http-status=422 type=custom"],
    ["the commit", "main", { STUB_REFUSES: "createCommitOnBranch" }, "call=createCommitOnBranch http-status=200 type=UNPROCESSABLE"],
    ["the token", "main", { GH_TOKEN: "another" }, "call=read-branch http-status=401 type=none"],
    ["the connection", "main", { STUB_REFUSES: "no-answer" }, "call=read-branch http-status=none type=none"],
  ])("names the call, its status and the error's type alone when GitHub refuses %s", (_, branch, extra, line) => {
    const { status, stdout, stderr } = commit(branch, extra);
    expect({ status, stdout, stderr }).toEqual({ status: 1, stdout: "", stderr: `github-api-commit: ${line}\n` });
    expect(stderr).not.toContain(REFUSAL_MESSAGE);
    expect(repository.filesOnMain()).toEqual(["finance/kept.md"]);
  });

  test("names a commit that a newer tip refuses", () => {
    repository.landOnMain("finance/landed.md", "landed");
    expect(commit("main").stderr).toBe("github-api-commit: call=createCommitOnBranch http-status=200 type=STALE_DATA\n");
  });
});
