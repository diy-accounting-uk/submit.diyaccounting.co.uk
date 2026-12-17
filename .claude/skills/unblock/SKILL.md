---
name: unblock
description: Check every blocked, machine-ask and human-driven row on NEXT.md for a stale state, correct it, then ask the operator each open decision, record the answers, and print the commands that unblock or part-deliver a row. Runs at the end of every /board render and every /iterate cycle. Invoke when the operator says "unblock", "what do you need from me", "what can I run", or asks whether the board's blockers are still true.
---
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability DEV-59 Check blockers and ask the operator what moves the board
- **Use when:** the operator asks what is needed from them, or a board render or an iterate cycle reaches its end.
- **Does:** unblock tests every blocked, machine-ask and human-driven row against evidence, and moves each row whose state is stale. It then asks each open decision, records the answers on NEXT.md, and prints in full each command that unblocks or part-delivers a row.
- **Run:** `/unblock`, or `/unblock quick wins` for the half of the operator's items that close fastest
- **Entry:** `.claude/skills/unblock/SKILL.md`
- **Files:** .claude/skills/unblock/SKILL.md
- **Keywords:** unblock, stale blocker, operator asks, operator commands, machine-ask, human-driven, decisions, quick wins
- **Related:** DEV-27, DEV-29, DEV-30
@end-capability -->

# unblock

A blocker is a claim about the present. This skill tests each claim, corrects the board, and then
puts in front of the operator only what moves a row.

`/refine`'s Pass 5 tests dependencies before a wave. This skill tests the same claims every render,
and adds the operator's side: the question to answer or the command to run.

## When it runs

- At the end of every `/board` render, after the write-back and before `/compact-ready`.
- At the end of every `/iterate` cycle, through that cycle's `/board`.
- When the operator invokes it.

## 1. Read

Read `NEXT.md` in full, then take every row under `## Machine-ask`, `## Human-driven` and
`## Blocked`. Take the in-flight rows too when a row names one as its blocker.

## 2. Test each row against evidence

Name the evidence for each row. Never mark a row current from memory.

| The row waits on | Read |
|---|---|
| Another row | Is it still on `NEXT.md`, or open in its plan? |
| A date | Today's date. A date that has passed is a stale blocker |
| A merge or a deploy | `gh pr list --state all --head <branch>`, `gh run list`, the prod line |
| A secret or a variable | `gh secret list --env <env>`, `gh variable list --env <env>` |
| A GitHub setting, an alarm or an issue | `gh issue list`, `gh api`, read-only `aws cloudwatch describe-alarms` |
| A mail, a reply or a send | The mail mirror under `../mail/`, or `corpus-loom` search, and the inboxes |
| A vendor console value | The repository's read-only API script or CLI first (`look-it-up-via-api`) |
| A count, for example clicks | The script the row names |
| A third-party release | `npm view <package> <field>` |

Each row then has one result:

- **Current**: the evidence shows the state holds. Leave the row.
- **Stale**: the blocker has cleared, or the ask has been answered. Remove the blocker. A row left
  with no live blocker moves to its class's section.
- **Wrong class**: a `human-driven` row a session can now drive moves to `## Machine-ask` or
  `## Machine-only`. A `machine-ask` row whose ask is answered moves to `## Machine-only`.
- **Splittable**: part of the row can run now. Split it as `/refine` Pass 4 says.
- **Unknown**: the read needs a login or a console. Say what would settle it, and leave the row.

Read-only commands need no approval. Never write to AWS, GitHub settings or a vendor in this
pass, and never change an issue during a `/board` render.

An SSO login is never an ask on recall. Run `scripts/sso-check.sh` first and `scripts/aws-session.sh` when it reports the session profile not live. When step 1 to 3 cannot answer, run `aws sso login --sso-session diyaccounting` as its own command.

An AWS write that the session's permissions allow gets no `!` block. Present it with what it
changes. On the operator's yes, run it, read the result back and report it. Print the `!` block
only for a command that the session's policy denies or that needs the operator's own identity.

## 3. Sort what the operator can move

Ask the operator everything that an answer can move (operator, 2026-11-22). A question comes only
from a `NEXT.md` task under `## Machine-ask`, `## Human-driven` or `## Blocked`, and names that task.
Never ask whether to start a ready task or a task held in a plan, also when this session wrote the
task: both wait for the operator's word with no reminder (operator, 2026-12-17). With no such
question, print none. From those rows, make three lists, ordered by how many rows each item
unblocks:

- **Decisions**: a choice between named alternatives that only the operator can make. The question
  gives the context and a recommendation.
- **Approvals**: a step that waits only for the operator's yes (a launch on prod, a test filing, a
  write to a vendor, a click in the operator's browser). Ask for the approval.
- **Commands**: an action the session's policy denies, or one needing the operator's identity,
  that a single command delivers or part-delivers. Give the command.

**Ask ahead.** A row that is blocked now, or that reaches its approval or its command a few tasks
later, still has its approval asked in this pass. The answer is recorded on the row (section 5), so
the session does the step when it gets there and does not ask again. Ask ahead for every row whose
blocker line, Owner line or brief names the operator's approval, the operator's go, the operator
present, or a command that the operator runs.

Leave out a row whose only wait is a date, a third party, or a machine step, with no approval or
command after it. Leave out a choice already built, or a recommendation already followed
(`ask-only-open-questions`). Never re-ask a decision or an approval that `NEXT.md` or the plan
already records. A question about money states the amount.

## 4. Ask and print

**Decisions and approvals.** With the operator present, ask through `AskUserQuestion`, at most four
to a call. Each question stands alone, names the row, and puts the recommended option first. Put
approvals of one kind in one question with `multiSelect`, one option for each row, and say in each
option what the step does and what it waits on. During an unattended `/iterate` tick, print the
decisions and approvals as a numbered list and carry on, because a dialog in an empty room holds
the loop.

**Commands.** Print each in full, in its own fenced block with the `!` prefix, with one line above
it saying what it unblocks. Print only a command that can run now with no condition attached
(`ready-means-ready-now`). An email, a console walk-through or a physical step has no command: name
the exact action with its URL.

## Quick wins: `/unblock quick wins`

The operator has a short window and asks for the items they can close fastest. Steps 1 and 2 run
as above. Then, in place of step 3's two lists, rank every item the operator can move (a decision,
a command the session runs on their go, an action only they can take) by the time it takes them to
close it, fastest first, in these tiers:

1. A yes to what is already built or already recommended ("stay as built").
2. One word of go for a command the session then runs.
3. One physical or console action that takes under a minute (print a card, delete one secret).
4. A read of one page and a number or a word back.
5. A choice plus one short send (pick a slot and reply).
6. A console walk-through of several steps, or an edit and a send.
7. A block of presence (a key rotation, a journey through the product, a manual test).

Inside a tier, the item that unblocks more rows comes first. Take the top half of the ranked list
(round up), and leave the rest for a plain `/unblock`. Present the half as one numbered list, one
line each: the row, the question or the action, and what it closes or unblocks. With the operator
present, ask the decisions through `AskUserQuestion`, at most four to a call, in rank order; print
each command in full with the `!` prefix, as step 4 says. Record the answers as step 5 says.

Leave out what no answer can move today: a date, a third party, a machine step the session has not
yet run. Those belong to the board, not to this list.

## 5. Record

An answer lands on `NEXT.md` in the same turn:

- Delete the operator's row when the answer closes it, and write the decision into the row it
  unblocks, with the date.
- Move that row to its class's section.
- Add a machine row for any work the answer creates.
- An approval given ahead goes into the row that needs it, with the date and its scope: "The
  operator approved the launch on <date>: the session runs it when the preconditions hold." Take
  the approval out of the row's blocker line and its Owner line, and change the same words in the
  row's plan. The row stays blocked on its other preconditions.
- An approval that the operator keeps ("I'll do it myself") makes that step the operator's: write
  it as a human-driven step, and split the machine part out as `/refine` Pass 4 says.

Run `npx vitest run app/unit-tests/nextShape.test.js`, commit `NEXT.md` alone, and push it as its
own command. Public rows name a security finding by its id only.

## Output

Open with one line: the count of rows moved, questions asked and commands printed. Then:

1. The rows moved, one line each, with the evidence.
2. The rows left as Unknown, with what would settle each.
3. The commands, then the decisions.

Say nothing about a row whose state is current.
