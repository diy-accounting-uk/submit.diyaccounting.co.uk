// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Run: node --test .claude/hooks/board-questions.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const HOOK = fileURLToPath(new URL("./board-questions.mjs", import.meta.url));
const project = mkdtempSync(join(tmpdir(), "board-questions-"));
after(() => rmSync(project, { recursive: true, force: true }));

writeFileSync(
  join(project, "NEXT.md"),
  [
    "## In flight",
    "## Machine-only",
    "- [ ] **RDY1. A ready task.** Text.",
    "## Machine-ask",
    "- [ ] **ASK1. A task that needs a yes.** Text.",
    "## Human-driven",
    "- [ ] **HUM1. An operator task.** Text.",
    "## Blocked",
    "- [ ] **BLK1. A blocked task.** Text.",
    "## Discipline",
  ].join("\n"),
);

const board = (ending) =>
  `## Part 1: the board\n\n| # | Item |\n|---|---|\n| RDY1 | Is this ready? |\n\n## Part 5: branch audit\n\nnone\n\n${ending}`;

function runHook(message, extra = {}) {
  const result = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: message, ...extra }),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: project },
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout) : null;
}

const blocked = {
  "a held plan task": "Shall I do DEP11 now, and merge it once its checks pass?",
  "a ready task": "Do you want me to start **RDY1**?",
  "a question with no task": "Want me to fix the nightly update?",
  "an open question in the compact line": "```\n/compact Keep: (1) Nothing is running. (2) Question open: whether to start DEP11 (fast-check 5).\n```",
  "a held task beside an askable one": "ASK1: do you approve the launch? Shall I also start DEP11?",
};
for (const [name, ending] of Object.entries(blocked)) {
  test(`continues the turn for ${name}`, () => {
    assert.equal(runHook(board(ending))?.decision, "block");
  });
}

const allowed = {
  "no question": "**MCR1:** press **Rescan** and paste the result.",
  "a machine-ask question": "ASK1: do you approve the launch on prod?",
  "a human-driven question": "Which of the two dates do you want for HUM1?",
  "a blocked task's approval": "Do you approve the prod write that BLK1 reaches later?",
  "an address with a query": "Open https://example.com/page?tab=mcp and press **Rescan**.",
  "a new task reported as a fact": "New task DEP11 is in `PLAN_OPS_DEPS.md`. The nightly update fails until it is done.",
};
for (const [name, ending] of Object.entries(allowed)) {
  test(`lets the turn end for ${name}`, () => {
    assert.equal(runHook(board(ending)), null);
  });
}

test("ignores a reply that is not a board", () => {
  assert.equal(runHook("Shall I start DEP11?"), null);
});

test("continues a turn once only", () => {
  assert.equal(runHook(board("Shall I start DEP11?"), { stop_hook_active: true }), null);
});
