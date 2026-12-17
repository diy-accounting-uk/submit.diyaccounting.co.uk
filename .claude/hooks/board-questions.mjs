#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Stop hook. A /board reply may ask the operator only about a task under Machine-ask, Human-driven or
// Blocked in NEXT.md. When the reply asks about anything else (a ready task, a task held in a plan, a
// question with no task), the hook continues the turn once, so that the session withdraws the question.

import { readFileSync } from "node:fs";
import { join } from "node:path";

const ASKABLE_SECTIONS = ["## Machine-ask", "## Human-driven", "## Blocked"];
const TASK_LABEL = /\b[A-Z][A-Z0-9-]*\d[a-z]?\b/g;
const QUESTION = /\?(?=["'”’`*_)\]]*(\s|$))/;
const OPEN_DECISION = /\bwhether to\b|\bquestions? (is |still )?open\b|\bopen questions?\b/i;

function askableLabels(nextMd) {
  const labels = new Set();
  let section = "";
  for (const line of nextMd.split(/\r?\n/)) {
    if (line.startsWith("## ")) section = line.trim();
    const task = line.match(/^- \[ \] \*\*([A-Za-z0-9-]+)\./);
    if (task && ASKABLE_SECTIONS.includes(section)) labels.add(task[1]);
  }
  return labels;
}

const isBoardReply = (message) => /^#+ Part 1\b/m.test(message) && /^#+ Part 5\b/m.test(message);

function questionsOutOfScope(message, askable) {
  return message
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("|"))
    .flatMap((line) => line.split(/(?<=[.;?])\s+(?=[("*A-Z])/))
    .filter((sentence) => {
      const labels = sentence.match(TASK_LABEL) ?? [];
      if (labels.some((label) => askable.has(label))) return false;
      return QUESTION.test(sentence) || (OPEN_DECISION.test(sentence) && labels.length > 0);
    });
}

const input = JSON.parse(readFileSync(0, "utf8"));
const message = input.last_assistant_message ?? "";
if (input.stop_hook_active || !isBoardReply(message)) process.exit(0);

const nextMd = readFileSync(join(process.env.CLAUDE_PROJECT_DIR ?? input.cwd, "NEXT.md"), "utf8");
const found = questionsOutOfScope(message, askableLabels(nextMd));
if (found.length > 0) {
  const reason = [
    "This board reply asks the operator about something that is not a Machine-ask, Human-driven or Blocked task in NEXT.md:",
    ...found.map((sentence) => `- ${sentence.trim()}`),
    "Never ask whether to start a ready task or a task held in a plan. Reply with one short message that withdraws each question above, and do not print the board again.",
    "When the /compact line carries one of them, print the corrected line in full. Remove it from the handover file too.",
    "When a question above does serve an askable task, ask it again with the task's label.",
  ].join("\n");
  console.log(JSON.stringify({ decision: "block", reason }));
}
