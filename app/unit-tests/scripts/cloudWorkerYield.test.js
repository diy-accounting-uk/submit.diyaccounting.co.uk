// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/cloudWorkerYield.test.js

import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HOOK = fileURLToPath(new URL("../../../.claude/hooks/cloud-worker-yield.sh", import.meta.url));

let workRepository;

beforeAll(() => {
  workRepository = mkdtempSync(join(tmpdir(), "cloud-worker-yield-"));
  execFileSync("git", ["init", "-q", workRepository]);
  execFileSync("git", ["-C", workRepository, "remote", "add", "origin", "https://github.com/diy-accounting-uk/submit-cloud-test.git"]);
});

afterAll(() => {
  rmSync(workRepository, { recursive: true, force: true });
});

function runHook(input, { remote = true } = {}) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: workRepository };
  if (remote) env.CLAUDE_CODE_REMOTE = "true";
  else delete env.CLAUDE_CODE_REMOTE;
  const result = spawnSync("bash", [HOOK], { input: JSON.stringify(input), encoding: "utf8", env });
  expect(result.status).toBe(0);
  return result.stdout;
}

const permissionRequest = (command) => ({ hook_event_name: "PermissionRequest", tool_name: "Bash", tool_input: { command } });
const behaviourFor = (command) => JSON.parse(runHook(permissionRequest(command))).hookSpecificOutput.decision.behavior;

describe("cloud-worker-yield.sh in a worker session", () => {
  test.each([
    "dockerd",
    "dockerd > /tmp/dockerd.log 2>&1 &",
    "dockerd --data-root=/tmp/docker >/tmp/dockerd.log 2>&1 &",
    "node scripts/collabora-sheet-host.js --file target/videos/bst-example.xlsx",
    "node scripts/collabora-sheet-host.js --file target/videos/bst-example.xlsx --saved-package target/collabora/package.zip > /tmp/sheet-host.log 2>&1 &",
  ])("allows the approved command %s", (command) => {
    expect(behaviourFor(command)).toBe("allow");
  });

  test.each([
    ["a semicolon", "dockerd; id"],
    ["&&", "dockerd && id"],
    ["||", "dockerd || id"],
    ["a pipe", "dockerd | tee /tmp/dockerd.log"],
    ["a backtick", "dockerd `id`"],
    ["a command substitution", "dockerd $(id)"],
    ["a newline", "dockerd\nid"],
    ["a variable", "dockerd --data-root=$HOME"],
    ["a glob", "dockerd /tmp/*"],
    ["a single quote", "dockerd 'x'"],
    ["a double quote", 'node scripts/collabora-sheet-host.js --package "GB Accounts Company"'],
    ["an input redirect", "dockerd < /tmp/input"],
    ["an output redirect outside /tmp", "dockerd > /etc/dockerd.log"],
    ["a /tmp redirect that climbs out", "dockerd > /tmp/../etc/dockerd.log"],
    ["dockerd -H", "dockerd -H tcp://0.0.0.0:2375"],
    ["-H inside grouped short flags", "dockerd -DH tcp://0.0.0.0:2375"],
    ["dockerd --host", "dockerd --host=tcp://0.0.0.0:2375"],
    ["dockerd --host as its own word", "dockerd --host tcp://0.0.0.0:2375"],
    ["dockerd --authorization-plugin", "dockerd --authorization-plugin=open"],
    ["dockerd --group", "dockerd --group=users"],
    ["dockerd --config-file", "dockerd --config-file /tmp/daemon.json"],
    ["another program", "sudo dockerd"],
    ["another command", "npm run test:browser"],
  ])("denies a command with %s", (_, command) => {
    const answer = JSON.parse(runHook(permissionRequest(command)));
    expect(answer.hookSpecificOutput.decision.behavior).toBe("deny");
    expect(answer.hookSpecificOutput.decision.message).toMatch(/No person answers prompts/);
  });

  test("denies a call of another tool", () => {
    const answer = JSON.parse(runHook({ hook_event_name: "PermissionRequest", tool_name: "Write", tool_input: { command: "dockerd" } }));
    expect(answer.hookSpecificOutput.decision.behavior).toBe("deny");
  });

  test("denies AskUserQuestion", () => {
    const answer = JSON.parse(runHook({ hook_event_name: "PreToolUse", tool_name: "AskUserQuestion", tool_input: {} }));
    expect(answer.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(answer.hookSpecificOutput.permissionDecisionReason).toMatch(/No person answers questions/);
  });
});

describe("cloud-worker-yield.sh outside a cloud session", () => {
  test("answers nothing on a laptop", () => {
    expect(runHook(permissionRequest("dockerd"), { remote: false })).toBe("");
    expect(runHook(permissionRequest("dockerd; id"), { remote: false })).toBe("");
    expect(runHook({ hook_event_name: "PreToolUse", tool_name: "AskUserQuestion", tool_input: {} }, { remote: false })).toBe("");
  });
});
