// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/github-access.js
// The repository and the token a local script uses to read a GitHub Actions run, so it can see that
// the run holding something has finished. In Actions the environment names both; on a laptop the
// repository comes from the checkout's origin remote and the token from the signed-in gh CLI.

import { execFileSync } from "child_process";

/** Runs a command and answers its trimmed standard output; throws when it fails. */
function runCommand(command, args) {
  return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

/**
 * The owner/name of a GitHub repository from a remote URL: https, ssh, or a proxy address that ends
 * in /owner/name. Null for a URL that names no repository.
 * @param {string} url
 * @returns {string|null}
 */
export function repositoryFromRemoteUrl(url) {
  const match = /[/:]([^/:]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url ?? "");
  return match ? `${match[1]}/${match[2]}` : null;
}

/**
 * The repository and token for reading a run, the environment first, then the origin remote and gh.
 * skipped names why the check cannot run, or is null when both are known.
 * @param {{env?: object, run?: (command: string, args: string[]) => string}} [options]
 * @returns {{repository: string|undefined, token: string|undefined, skipped: string|null}}
 */
export function resolveGitHubAccess({ env = process.env, run = runCommand } = {}) {
  const reasons = [];
  let repository = env.GITHUB_REPOSITORY || undefined;
  if (!repository) {
    try {
      repository = repositoryFromRemoteUrl(run("git", ["remote", "get-url", "origin"])) ?? undefined;
      if (!repository) reasons.push("the origin remote names no GitHub repository");
    } catch (error) {
      reasons.push(`no GITHUB_REPOSITORY and no origin remote (${error.message.split("\n")[0]})`);
    }
  }
  let token = env.GITHUB_TOKEN || undefined;
  if (!token) {
    try {
      token = run("gh", ["auth", "token"]) || undefined;
      if (!token) reasons.push("gh gave no token");
    } catch (error) {
      reasons.push(`no GITHUB_TOKEN and gh is not signed in (${error.message.split("\n")[0]})`);
    }
  }
  return { repository, token, skipped: reasons.length > 0 ? reasons.join("; ") : null };
}
