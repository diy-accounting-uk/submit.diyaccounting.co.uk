// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// alarmCustomerLookupWorkflow.test.js -- the lookup's file holds personal data, so the step that
// commits it to the private repository prints fixed lines only, whatever GitHub answers.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { githubRepositoryDouble } from "./helpers/githubRepositoryDouble.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const text = readFileSync(resolve(ROOT, ".github/workflows/alarm-customer-lookup.yml"), "utf8");
const step = text.split("- name: Commit the file to the private repository\n")[1].split("\n      - name: ")[0] + "\n";

describe("the Commit the file to the private repository step", () => {
  const FILE = "support/alarms/7-prod-env-hmrc-submission-failure.md";
  const WRITTEN = `file-path=${FILE}\n`;
  const REFUSED = "github-api-commit: call=createCommitOnBranch http-status=200 type=UNPROCESSABLE\n";
  let repository;

  const runStep = (extra = {}, script = step) => {
    const { status, log } = repository.runStep(script, {
      ISSUE_NUMBER: "7",
      ALARM_NAME: "prod-env-hmrc-submission-failure",
      GITHUB_OUTPUT: join(repository.dir, "output.txt"),
      ...extra,
    });
    return { status, log: log.replace(/^Cloning into .*\n/m, "") };
  };
  const onMain = (file) => repository.git("remote.git", "show", `main:${file}`);
  const stepOutput = () => readFileSync(join(repository.dir, "output.txt"), "utf8");

  beforeEach(() => {
    repository = githubRepositoryDouble(ROOT);
    // The step clones from github.com: git reads the double in its place.
    repository.git(
      "other",
      "config",
      "--global",
      `url.${repository.remoteUrl}.insteadOf`,
      "https://x-access-token:app-token@github.com/owner/private.git",
    );
    repository.put(".", "alarm-lookup.md", "customer n@example.com");
  });

  afterEach(() => repository.remove());

  it("commits through the API with the step's token, and never with git", () => {
    expect(step).toContain("GH_TOKEN: ${{ steps.private-token.outputs.token }}");
    expect(text).not.toMatch(/git (commit|push)\b/);
  });

  it("puts the file on main and passes its path on", () => {
    expect(runStep()).toEqual({ status: 0, log: WRITTEN });
    expect(stepOutput()).toBe(WRITTEN);
    expect(onMain(FILE)).toBe("customer n@example.com");
    expect(repository.filesOnMain()).toEqual(["finance/kept.md", FILE]);
    expect(repository.commitRequests()[0].message.headline).toBe("Alarm lookup for #7: prod-env-hmrc-submission-failure");
  });

  it("names the refused call and fails, with nothing of the file or of GitHub's message", () => {
    expect(runStep({ STUB_REFUSES: "createCommitOnBranch" })).toEqual({
      status: 1,
      log: `${REFUSED}::error::The commit was refused and main has not moved.\n`,
    });
    expect(repository.commitRequests()).toHaveLength(1);
    expect(repository.filesOnMain()).toEqual(["finance/kept.md"]);
  });

  it("commits onto the new main when main moved after the clone", () => {
    const movedAfterClone = step.replace('cd "$RUNNER_TEMP/private"\n', (line) => `${line}          "$RUNNER_TEMP/move-main.sh"\n`);
    expect(movedAfterClone).not.toBe(step);
    repository.put(
      ".",
      "move-main.sh",
      [
        "#!/usr/bin/env bash",
        "set -e",
        'cd "$RUNNER_TEMP/other"',
        "echo landed > finance/landed.md",
        "git add -A",
        "git commit -q -m landed",
        "git push -q origin HEAD:refs/heads/main",
        "",
      ].join("\n"),
    );
    repository.run("chmod", ["755", "move-main.sh"]);

    expect(runStep({}, movedAfterClone)).toEqual({ status: 0, log: WRITTEN });
    expect(repository.commitRequests()).toHaveLength(2);
    expect(repository.filesOnMain()).toEqual(["finance/kept.md", "finance/landed.md", FILE]);
  });
});
