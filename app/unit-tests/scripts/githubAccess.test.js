// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/githubAccess.test.js

import { describe, test, expect, vi } from "vitest";

import { repositoryFromRemoteUrl, resolveGitHubAccess } from "../../../scripts/lib/github-access.js";

// A stand-in for running git and gh: answers by command, or throws the way a failed command does.
function commands(answers) {
  return vi.fn((command) => {
    const answer = answers[command];
    if (answer instanceof Error) throw answer;
    if (answer === undefined) throw new Error(`${command}: not found`);
    return answer;
  });
}

describe("repositoryFromRemoteUrl", () => {
  test.each([
    ["https://github.com/diy-accounting-uk/submit.diyaccounting.co.uk.git", "diy-accounting-uk/submit.diyaccounting.co.uk"],
    ["https://github.com/diy-accounting-uk/submit.diyaccounting.co.uk", "diy-accounting-uk/submit.diyaccounting.co.uk"],
    ["git@github.com:diy-accounting-uk/submit.diyaccounting.co.uk.git", "diy-accounting-uk/submit.diyaccounting.co.uk"],
    ["http://local_proxy@127.0.0.1:39437/git/diy-accounting-uk/submit-cloud-lantern", "diy-accounting-uk/submit-cloud-lantern"],
  ])("reads the owner and name from %s", (url, repository) => {
    expect(repositoryFromRemoteUrl(url)).toBe(repository);
  });

  test("answers null for a URL that names no repository", () => {
    expect(repositoryFromRemoteUrl("")).toBeNull();
    expect(repositoryFromRemoteUrl(undefined)).toBeNull();
  });
});

describe("resolveGitHubAccess", () => {
  test("takes the repository and token the environment names, and runs nothing", () => {
    const run = commands({});
    const access = resolveGitHubAccess({ env: { GITHUB_REPOSITORY: "owner/repo", GITHUB_TOKEN: "env-token" }, run });
    expect(access).toEqual({ repository: "owner/repo", token: "env-token", skipped: null });
    expect(run).not.toHaveBeenCalled();
  });

  test("without them, takes the repository from the origin remote and the token from gh", () => {
    const run = commands({ git: "git@github.com:owner/repo.git", gh: "gh-token" });
    const access = resolveGitHubAccess({ env: {}, run });
    expect(access).toEqual({ repository: "owner/repo", token: "gh-token", skipped: null });
    expect(run).toHaveBeenCalledWith("git", ["remote", "get-url", "origin"]);
    expect(run).toHaveBeenCalledWith("gh", ["auth", "token"]);
  });

  test("uses the environment's value for one and the checkout for the other", () => {
    const run = commands({ gh: "gh-token" });
    expect(resolveGitHubAccess({ env: { GITHUB_REPOSITORY: "owner/repo" }, run })).toEqual({
      repository: "owner/repo",
      token: "gh-token",
      skipped: null,
    });
    expect(run).not.toHaveBeenCalledWith("git", expect.anything());
  });

  test("with no remote and gh not signed in, says why the check was skipped and gives neither", () => {
    const run = commands({
      git: new Error("fatal: No such remote 'origin'"),
      gh: new Error("You are not logged into any GitHub hosts."),
    });
    const access = resolveGitHubAccess({ env: {}, run });
    expect(access.repository).toBeUndefined();
    expect(access.token).toBeUndefined();
    expect(access.skipped).toBe(
      "no GITHUB_REPOSITORY and no origin remote (fatal: No such remote 'origin'); " +
        "no GITHUB_TOKEN and gh is not signed in (You are not logged into any GitHub hosts.)",
    );
  });

  test("an origin remote that names no repository, or an empty token from gh, is a reason to skip", () => {
    const run = commands({ git: "", gh: "" });
    expect(resolveGitHubAccess({ env: {}, run }).skipped).toBe("the origin remote names no GitHub repository; gh gave no token");
  });
});
