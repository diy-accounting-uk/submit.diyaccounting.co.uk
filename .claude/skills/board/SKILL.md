---
name: board
description: Render the open-work board — one table for NEXT.md items, then one list per PLAN_*.md of the open tasks not yet on the board, the open alarm issues grouped by family with a recommended action each, the live ci and prod deployments with when each spare set goes, and a branch audit. Ends with /unblock, /clear-ready and /compact-ready. Invoke when the operator asks for the board, the open items, or "what's in flight".
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability DEV-27 Render the open-work board
- **Use when:** the operator asks for the board, the open items, or what is in flight.
- **Does:** board renders a table for NEXT.md items, then one list per PLAN_*.md of the open tasks not yet on the board. It also renders open alarm issues by family, live ci and prod deployments, and a branch audit. It reads NEXT.md and the PLAN_*.md documents fresh every time, never from memory.
- **Run:** `/board`
- **Entry:** `.claude/skills/board/SKILL.md`
- **Files:** .claude/skills/board/SKILL.md, .claude/hooks/board-questions.mjs, .claude/hooks/board-questions.test.mjs
- **Keywords:** board, open work, next.md, backlog, alarm issues, ci deployments, branch audit, in flight, stop hook, board questions
- **Related:** DEV-33, DEV-28
@end-capability -->

# board

**AWS credentials.** Reach for the next step only when the one before cannot answer: (1) a Submit API
or page with the operator token, (2) a GitHub Actions workflow, (3) the session profile
(`scripts/aws-session.sh`, then `--profile diya-submit-ci-session`), (4) the SSO profiles, last. Before the first AWS call, run `scripts/sso-check.sh`. It checks the
session profile through the CLI and a Node SDK client and prints one line: live or not live. When it
reports not live, run `scripts/aws-session.sh`. When an SSO profile
is needed and its login has expired, run `aws sso login --sso-session diyaccounting` as its own
command, then retry.

Render the current open-work board from `NEXT.md`, the `PLAN_*.md` documents and the
`WAVE_SET_*.md` documents (all at the repo root). Read every file fresh every time — never render from memory of an earlier turn.

## Output shape

A mode line, then exactly five parts, in this order.

**The mode line — one line, before Part 1.** Two facts, because both change what the reader
should do with everything below.

**Cool-down.** `/cool-down` writes its marker at the top of `NEXT.md`'s `## In flight` section, and
`/wake` deletes it:

```bash
grep -n "^\*\*COOL-DOWN is on since" NEXT.md
```

If it is there, say so and quote its timestamp: under cool-down nothing on the board should be
dispatched, so a render that does not mention it invites exactly the wrong next move. If it is not,
say nothing about it — an absent mode needs no announcement.

**Monitors.** `/watch` runs a background poller. It is session-local, so a monitor another session
started is not yours to report and yours does not survive this one:

```bash
pgrep -fl 'watch[-a-z]*\.sh' 2>/dev/null | head -5
```

Say whether one is running and over what scope, or that none is. This matters because a red in
Part 1 or Part 3 reads differently depending on whether anything is watching it: an unwatched red
needs an owner now, a watched one already has one.

Neither fact belongs in a table. One sentence each, or one sentence for both when both are quiet —
"no cool-down, no monitor running" is worth saying once, because its absence is otherwise
indistinguishable from not having looked.

**Part 1 — a table** covering every open item in `NEXT.md`. Columns:

| # | Item | Plan | State | Where | Needs | Size | Model | Status | GH issue |

Rows run in board order: **in-flight rows first, whatever their class, at the top of the
table**, then **machine-only, then machine-ask, then human-driven, then blocked**. Within
a group, a row that other rows wait on comes first, the most rows unblocked (counted through
the chain: CS-H2 unblocks CS-9, which unblocks CS-11 and CS-13b) ahead of fewer, because
clearing it is what lets the board move; then an alarm or a pipeline failure ahead of every
other row; then the rows that can start run by the size of the change, fewest files first,
read from `Size` (a row without a count follows the counted ones); equal sizes keep
`NEXT.md`'s order. A `waiting` row stays in its class's group and follows the rows there
that can start, the soonest point in time first. In the blocked group the same rule runs on the
chain: a row whose blockers are closest to clearing comes first. Never group rows by plan.

**Check the declared blockers before ordering.** Every "Blocked on …" names rows, dates or
outside events. For each named row: is it still on `NEXT.md` or open in its plan? A
blocker that has closed (its row gone, its PR merged, its date passed) is stale; a blocker
the board contradicts (the named row is itself described as done or unblocked elsewhere on
the board, or a newer row supersedes it) is stale too. A row whose every blocker is stale
moves to the section its class dictates; a row with some stale blockers keeps only the live
ones. A date counts as live until the date; a row whose only wait is a date or a passive event is
`waiting`, not `blocked`. An outside event (a reply, an email)
stays live until something on the board or in the repository records it. List the stale
blockers you removed after the lists, one line each, and write the corrected blocker lines
back to `NEXT.md` with the rest of the write-back. A row that names another row as unblocked
by it says so in its `Status` (`unblocks CS-9`).

- `#`: the NEXT.md label (`B14a`). A label is not a GitHub issue number — never conflate them.
- `Item`: a short name, not the row's full prose.
- `Plan`: the `PLAN_*.md` at the repo root that owns the row, by the part after `PLAN_`
  (`COMPANIES_HOUSE`), read from the row's **Source** line and confirmed by grep for the label
  in that file; `—` when no plan carries it. An alarm item or a pipeline failure (a failed,
  cancelled or wrongly firing workflow, deploy, sweep or cron, or a set the sweep left
  standing) orders first whatever this column says.
- `State`: exactly one word — `in-flight`, `ready` (nothing prevents starting it, whoever
  the owner is), `waiting` (nothing to do until a future point in time: a date, a scheduled
  run, the next nightly, or the next event that happens with no one acting, such as the next
  customer filing or the next prod deploy), or `blocked` (waiting on a prerequisite item, a
  decision not yet made, or an outside party's action, such as a reply or a review).
  Operator-owned work that could start today is `ready`, not `blocked`. A `waiting` row's
  `Status` names the point in time or the event (`the 16 Dec 07:00Z read`, `the next customer
  accounts filing`).

  `in-flight` means evidence of work in motion, checked this render: an agent working the row
  now (a worktree with its branch), the row's change on a branch or an open pull request not
  yet on `main` (here or in a sibling repository), or a run the row waits on in progress (a
  deploy, a capture, a drill). A row whose change is on `main` and waits only for a passive
  event (a scheduled run, the next nightly) is `waiting` with that remainder, not in flight.
  A branch absent from `git ls-remote --heads origin`, or whose pull request `gh pr list --state all
  --head <branch>` reports `MERGED`, is merged: the row is not in flight whatever its prose says.
- `Where`: for an in-flight row, the branch, the pull request and any running run, in that
  order (`claude/vat-view-entitlement, PR #202, deploy 34784881334`); for any other row `—`.
  Read from `git worktree list`, `gh pr list` and `gh run list`, never from the row's prose.
- `Needs`: exactly one of `machine-only`, `machine-ask`, `human-driven` — what it
  takes to carry the row to completion, not who happens to own it now. `machine-ask` is
  work a session drives end to end with a human present to authenticate or approve: a
  second factor, an SSO login, a command the session's policy denies, a send from the
  operator's address, a write to Google or GitHub the operator says go to. `human-driven`
  is work a human must navigate themselves: a coding assistant's practical limits, a
  physical restriction beyond one authentication (a proctored exam, a signature in
  person), or policy (a payment mandate, a filing against the operator's own company, a
  decision between named alternatives). Everything else is `machine-only`, including a
  row whose only human step is merging the PR — that is the standing workflow, not an
  action the row needs.

  A `machine-ask` row's `Status` names the ask — what the human must authenticate or
  approve — in a few words. When the ask is a command the session's policy denies, print
  the operator's command in full in a fenced block with the `!` prefix, as this skill
  already requires for operator commands.

  Judge this from the work, not from the row's **Owner** line. A row that says "hand the
  list to Claude Code" because reading the operator's mail was assumed to be theirs is
  `machine-only` once the mail mirror is local. Say so after the lists when a
  classification contradicts the row's own owner.
- `Size`: the estimated number of files the change touches, `~n files`, from the item's own
  estimate; `—` when nothing has estimated it. Row order reads this column.
- `Model`: the proposed sub-agent tier for the row, one of `Fable`, `Opus`, `Sonnet`, `Haiku`,
  the lowest that fits; `operator` for a `human-driven` row; a `machine-ask` row names the tier
  that drives it; `—` when not yet chosen.
- `Status`: an annotation, not a paragraph — one clause, 12 words or fewer, current
  as of this render. Date-gated items name the date; blocked items name the blocker;
  in-flight items name the current step only (their branch and PR are in `Where`). The full
  narrative lives in `NEXT.md`, never in this column.
- `GH issue`: only when the row cites one (`Issue #18` → `#18`), else `—`.
- **Wave sets.** A row that ends with `**Wave set**: <name> W<n> <batch>.` starts its `Status` with
  `<name> W<n>` (or `<name> beside`), and a row of a wave in progress is `in-flight` with the wave
  branch in `Where`. A `WAVE_SET_<NAME>.md` is a tracking plan with no task of its own: Part
  2b lists it with the plans it carries, and Part 5 lists its wave and batch branches as `open`
  while the set is not on `main`; none of them goes in the removal block.

**Part 2 — the plans.** Every `PLAN_*.md` and `WAVE_SET_*.md` at the repo root appears once, in exactly one of
the five sub-parts below, so a plan missing from all of them reads as unread. Each sub-part has
its own heading, printed as written here; a sub-part with no plan prints its heading and `none`.
A task is open when the plan's own status line or task entry does not record it as landed (a
merge commit, a PR number, "on main"); it is on the board when its label, or a NEXT.md row whose
**Source** names it, appears in `NEXT.md` (grep both, never recall).

**Part 2a — Plans with open tasks not on the board.** One list per plan with an open task not on
`NEXT.md`, each headed `**PLAN_<NAME>.md**`, holding only those tasks. Within a list, one task per
line, in the plan's own order: the plan's task label, a short name, then a bracketed status of
two fields:

```
**PLAN_COMPANIES_HOUSE_APPROVAL.md**
- CS-11b Confirmation statement customer launch [ready, —]
- B34c Accounts filing on prod [blocked, O34c]
```

- Field 1, the state, exactly one of `ready`, `waiting` or `blocked`, by the same tests Part 1 uses
  (nothing in flight belongs here: in-flight work has a board row).
- Field 2, the blocker: the label, date or outside event the plan names, `—` when ready.

These lists are the board's intake. A task here goes onto `NEXT.md` only by the rule in
`/collab-loop`'s Rules ("When a task goes on the board"): when it is dispatched, or when it is a
human step that a task about to start waits on. Pulling is not part of a render.

**Part 2b — Wave sets.** One entry per `WAVE_SET_<NAME>.md`: its Status, then one indented
line per repository the set changes, saying where that repository's part is (branch, PR, gate
state), then one indented line per plan whose tasks the set carries, with the labels it carries
and their wave state. A plan whose every open task the set carries is listed here only, not again
in Part 2c.

```
- WAVE_SET_BRAMBLE.md: started.
  - Submit: the set and DSC9 are on PR #895; all gates passed on ce6cbf3.
  - Spreadsheets: S1 to S3 landed; gl-reject going onto the head; S4 building.
  - PLAN_FILING_FEE_PROTECTION.md: FFP1 to FFP4, on PR #895.
  - PLAN_DIYA_GL_STANDARDS.md: GLS14, GLS18, GLS20, on the spreadsheets set.
```

**Part 2c — Plans with every open task on the board.** One line per plan: the plan's name, the
count of its open tasks, then the count and the board labels for each `State` that Part 1 gives
those tasks, in the order in-flight, ready, waiting, blocked. Leave out a state with no task.

```
- PLAN_MANUALS_AND_TUTOR.md: 13 open, all boarded: in-flight 8 (MAN12 to MAN18, MAN22); blocked 5 (MAN20, MAN21, MAN23 to MAN25).
- PLAN_DONATIONS.md: 4 open, all boarded: in-flight 2 (DON6c, DLB1); ready 2 (DON7, ODON2).
```

**Part 2d — Plans held off the board.** One line per plan that the operator keeps off the board
(planning only, a draft whose tasks follow a later step), with the reason in a few words
(`PLAN_PRODUCT_SELF_ASSESSMENT.md: planning only`). The plan's own Status section, a task heading
("Tasks (held off the board)") or `NEXT.md` records the decision. Before a plan goes in Part 2a, read its
whole Status section and `grep -n -i 'held' <plan>`: a plan with such a record goes here, and its tasks are
never listed as `ready` in Part 2a. A plan with open tasks and no such record belongs in Part 2a. A plan whose tasks not on the board are all held by such a record goes here, and its line names
the held tasks; its boarded tasks stay in Part 1. A plan that is the
topic of an active wave set for a substantial number of its tasks is not held (operator, 2026-12-25):
its other tasks go in Part 2a.

**Part 2e — Plans with no open task.** One line per plan, each a candidate for the archive
(`PLAN_<NAME>.md: no open task; candidate for ../private.diyaccounting.co.uk/engineering/submit/archive/`).
Archiving is not part of a render.

**Part 3 — the open alarm issues, grouped.** Run
`gh issue list --state open --label alarm --limit 200 --json number,title,createdAt,updatedAt`
(titles are `[ALARM] <alarm name>`). Parse each name into environment (`ci`/`prod`), scope
(`env` or a deployment name such as `prod-b2bad16`), and family (the alarm name with the
deployment segment removed, e.g. `app-api-5xx`, `env-salt-secret-unexpected-read`). One row per
family, deployment-scoped and environment-scoped kept apart:

| Family | Issues | Exists now | Recommended action | NEXT.md item |

- `Exists now`: whether the alarm still exists — a deployment-scoped alarm on a destroyed
  deployment does not (`gh run list --workflow destroy-ci.yml` and `NEXT.md`'s prod line say
  which deployments are gone; a read-only `aws cloudwatch describe-alarms` settles it when the
  session profile or an approved SSO session exists, otherwise say "unverified").
- `Recommended action`: exactly one of `close as stale` (deployment gone or alarm type deleted),
  `close as superseded` (renamed or moved by landed work; name the new alarm), `fix` (name the
  file), `tune` (name the threshold or filter), `keep open and watch` (real signal, action
  pending elsewhere), `investigate` (needs logs or CloudTrail; say what). CloudTrail is in
  two places: `/aws/events/<env>-env-security-detections` holds only the events a security
  detector counts, as EventBridge copies with the CloudTrail record under `detail`; every
  event, a denied read or a root read included, is in the trail `<env>-env-trail`, in S3
  (the `TrailBucketName` output of `<env>-env-ObservabilityStack`, read with Athena or
  `aws s3 cp`).
- `NEXT.md item`: the label of the item that carries the action, or `new` when this render
  creates one.

**Part 4 — deployments.** Read it from the prod snapshot first:
`node scripts/operator-api.mjs /api/v1/operator/snapshot`, then its `deployments.environments`
(one entry each for prod and ci: every deployment with its stack count, created time, worst
status, first failed resource and reason, last-known-good mark, next self-destruct time and slot
claim; an entry with `error` was not read). Use it when its `readAt` is under six hours old. When
the snapshot is older, or an environment carries an error, read that environment from
CloudFormation: the session profile (`scripts/aws-session.sh`) first; an SSO session (`aws sso
login --sso-session diyaccounting`) second, run by the session itself. With none, render the
part as "unverified: no AWS credentials" and move on. For each of `submit-ci` and `submit-prod`:
`aws --profile <p> cloudformation list-stacks --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE UPDATE_ROLLBACK_COMPLETE --query "StackSummaries[?contains(StackName,'-app-')].[StackName,CreationTime]" --output text`
grouped by deployment name (the part before `-app-`), and
`aws --profile <p> ssm get-parameter --name /submit/<env>/last-known-good-deployment --query Parameter.Value --output text`
for the one that is live (the apex and the probes point at it). One row per deployment set:

| Env | Deployment | Stacks | Created (UTC) | Live | Goes when | Follow-up |

- ci sets self-destruct on their own, by two mechanisms with different rules. Work out
  `Goes when` from both:
  - **The self-destruct.** `SelfDestructStack`'s rule `<set>-app-sd-schedule` fires at fixed
    times: first `selfDestructDelayHours` after creation (`deploy.yml`'s default is 4; the
    `cdk.json` value applies only to a local synth), then every `selfDestructDelayHours` at the
    same minute (`aws --profile diya-submit-ci events list-rules --name-prefix <set>-app-sd`
    gives the cron, such as `cron(59 2/4 * * ? *)`). At each firing it skips the set when the
    set is the live ci set (`/submit/ci/last-known-good-deployment`) and that pointer was set
    less than 12 hours ago (`LAST_KNOWN_GOOD_PROTECTION_HOURS`, `SelfDestructStack.java`), or
    when a deploy's claim younger than 3 hours holds `/submit/ci/slots/<set>`. Read the
    pointer's time with `aws --profile diya-submit-ci ssm get-parameter --name
    /submit/ci/last-known-good-deployment --query Parameter.LastModifiedDate`.
  - **The sweep.** `destroy-ci.yml` sweeps on its cron (`34 2,4,6,8,10,12 * * *` UTC) and
    removes a set at least 8 hours old (`SELF_DESTRUCT_SWEEP_MIN_AGE_HOURS`), but never the
    live ci set, however old.
  - So `Goes when` for a set that is not the live ci set is the first self-destruct firing at
    or after creation plus the delay, or the first sweep after it is 8 hours old if that is
    sooner. For the live ci set it is the first self-destruct firing at or after the pointer's
    time plus 12 hours; the sweep never takes it. A set that a deploy still builds is not yet
    the live ci set, but becomes it when that deploy promotes it, so give both times when the
    deploy's outcome is open. Name the firing time, not an interval.
- A prod deploy removes the set it replaced: `deploy-finish.yml` dispatches `destroy-prod.yml`
  for the previous set when the new one is live. List only the sets the `list-stacks` read of
  this render returns, and read `gh run list --workflow destroy-prod.yml --limit 3` before a
  set is called spare: a set with a destroy run in progress gets no command. A set that still
  stands when that run has ended, or that no run named, is spare and costs $35.28 a month
  (`../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_COST_OPTIMISATION.md`). Its
  `Goes when` is "on destroy-prod", and `Follow-up` names the dispatch:
  `gh workflow run destroy-prod.yml -f deployment-name=<name>`, which is the operator's to run,
  printed in full in a fenced block with the `!` prefix.
- A destroy or removal command is printed only when its target can go now. A prod set is
  spare, and its `destroy-prod.yml` command printed, only when it is not the live set and no
  `deploy.yml` run on `main` is in flight (a failed deploy rolls the apex back to the live set,
  and a deploy in flight has not yet promoted the next one). A set that becomes spare later
  gets no command and no "once spare" note; the render after it becomes spare prints it.
- A live set's `Follow-up` is none. A ci set past its self-destruct time that is still
  standing, or a live prod set with a stack in a failed state, is a follow-up: say what.
- Keep `NEXT.md`'s prod line ("**Prod runs deployment …**") matching the live set; that edit is
  part of the write-back.

**Part 5 — branch audit.** `git fetch --prune origin`, then for every local branch and every
`origin/*` branch except `main`, compute: commits ahead of `main`; whether the branch tip is an
ancestor of the current integration branch (`git merge-base --is-ancestor <ref> <batch>`); and
for branches with commits nowhere else, whether their content already exists on `main`
(`git diff main <ref> -- $(git diff --name-only main...<ref>)` empty means it does). Classify:

| Branch | Where | Ahead of main | Last commit | Class | Action |

- `open`: content not on `main`, carried by an open PR (say which) or the integration branch.
- `unique, desirable`: content not on `main`, not on any open PR, and it belongs to an open
  `NEXT.md` item or plan task (name it): needs a PR or folding into the batch.
- `stale`: every commit on `main`, or content identical to `main` (merged under other commits),
  or an abandoned design superseded by a plan doc on `main`. Action: delete, by the operator
  for local and origin alike.
- Summarise `worktree-agent-*` branches as one line (count, how many carry content not on
  `main` or the batch, and those names) rather than one row each.
A worktree or branch goes in the block only when it can go now: its content is on `main` or
the batch and no agent, gate run or deploy is using it. Never print a removal with a condition
attached ("after the merge", "once the agent reports").
`../submit-worktrees/books-toolkit` never goes in the block: it is the diya-books toolkit's pinned
worktree (`CLAUDE.md`, "Keep `../submit-worktrees/books-toolkit`").
Never delete anything from this skill: `git worktree remove`, `git branch -d` and `-D` are
denied to the session here, and an origin branch is the operator's anyway. After the table, print
one fenced block with the `!` prefix that removes every stale worktree and local branch and every
merged origin branch, so the operator runs it or leaves it; a stale branch on disk blocks nothing,
and the block reappears in every render until it is empty. Join removal commands with `;` so one
failure does not stop the rest. Use `--force --force` on worktree remove to override locks:

```
! git worktree remove --force --force /path/to/worktree1; git worktree remove --force --force /path/to/worktree2
```
Branch names follow `CLAUDE.md`: the integration branch is `claude/<codename>-<theme>` (`/do-next` names it), a track branch
`claude/<ns>-<n>-<topic>` or `claude/<ns>-<topic>`, the distinctive part right after `claude/`.
A branch named the old way (`claude/board-batch-<n>`, `claude/b<n>-board`, a generic preamble, a series number at
the end) gets a note in `Action`: rename before its next push.

## Rules

- **Every render is complete.** Print all five parts in full, every time, from a fresh read: every row, every plan list, every alarm family, every deployment set and every branch. Never replace a part with "no change since the last render", "as before", a pointer to an earlier render, or a summary such as "all boarded". The operator reads each render on its own and an earlier one may be off screen or compacted away (operator, 2026-11-10).
- Open and in-flight work only. Nothing done, decided-against, or removed.
- Never annotate an item "deferred", "later", or similar. Status words describe state (open, in flight, blocked on X, operator-owned,
  date-gated), not priority.
- If a GitHub issue referenced by a row is known to be closed, drop the ref rather
  than list a dead issue; run `gh issue list --state open` to check only when the
  answer would change a row.
- End with one line for any open GitHub issue that is referenced from NEXT.md without a
  row of its own (e.g. a standing-drift issue), so the table stays complete without
  inventing rows.
- No commentary beyond the table, the lists, and that closing line, except one sentence for
  each fix this render made to a file, with its commit. Never write a sentence about a stale
  fact the render found and left unfixed: fix it first (the next rule), then report the fix.
- **Keep `NEXT.md` in board order.** Its open items sit under five headings in this
  sequence: `## In flight`, `## Machine-only`, `## Machine-ask`, `## Human-driven`,
  `## Blocked` (each blocked entry naming its blocker, and ordered inside that section by
  the same three classes). `## In flight` is first and holds every in-flight row, each
  naming its branch, pull request and running run in its text; it is also where
  `/cool-down` writes its marker. The heading is where the classification lives, so a row
  carries no separate tag and cannot drift from its section. Within a heading, items run
  exactly as Part 1's rows do. Before rendering, move any item whose class, state or
  position no longer matches (a row whose branch merged leaves `## In flight` for its
  class's section with its remainder, or leaves the file; a row whose ask is answered
  moves up to `## Machine-only`; a row that gained a blocker moves down to `## Blocked`, and a `waiting` row stays in its
  class's section; a
  new alarm or pipeline item goes to the top of its section).
  That move is part of the write-back below.
- **Every alarm family has a home on `NEXT.md`.** A family whose action is `close as stale`
  or `close as superseded` joins the operator item that lists issues to close (create it if
  missing; keep the list current, adding new numbers and dropping closed ones). A family whose
  action is `fix`, `tune` or `investigate` gets its own Claude Code item labelled `AL<n>` (the
  next free number) with the file or lookup it needs, the owner and the model
  tier, in the ready or blocked section its blocker dictates (an AWS lookup with no session profile
  is blocked on `scripts/aws-session.sh`, then on `aws sso login --sso-session diyaccounting`, which the session runs itself). `keep open and watch` needs no
  item. **Never close, label or comment on an issue while rendering the board.** A render is a
  read-and-report pass: it must not change GitHub state, or the thing being reported moves while it
  is being described. That is this skill's own restriction and nothing wider — outside a render,
  labelling, closing or commenting on an issue is ordinary work, needs no special permission, and
  should be done rather than handed back. If a render finds an issue whose label is wrong, say so
  and do it after the render, not during.
- **Show every operator command in full.** Whenever the board hands a command to the
  operator (a dispatch, a re-run, a deletion, a cancel, anything the permission system or
  a classifier blocked in the session), print the whole command in a fenced block on its
  own, prefixed with `!` so it runs as typed in this chat or a terminal:
  ```
  ! gh run rerun <run-id> --failed
  ```
  Never describe such a command in prose alone or abbreviate it.
- **Write the statuses and the sequencing back.** The explanatory status lives in
  `NEXT.md`, not just in the rendering: after rendering, update any `NEXT.md` item whose
  entry no longer matches the status you just printed (same facts, prose fitted to the
  entry), **and move every row whose class changed into its correct section, so the file
  carries the same machine-only / machine-ask / human-driven / blocked sequence the
  table just printed.** A render that shows one order while the file holds another is the
  failure this rule exists to prevent. Before committing the `NEXT.md` write-back, run `npx vitest run app/unit-tests/nextShape.test.js` and fix the file if it fails. Commit the `NEXT.md` and plan changes to `main` (the
  docs exception allows a direct push) and push.
- **Fix every stale fact the render finds, in the same write-back.** A render reads every plan,
  so it is the moment to correct them. A plan task whose evidence shows it landed (its row closed
  on `NEXT.md`, its code on `main`, its pull request merged) gets its checkbox ticked and the plan's
  Status line corrected. A plan or a row that names a closed row, a moved or renamed file, an
  archived plan, a gone branch or a superseded blocker gets the reference corrected. Name the
  evidence in the commit message: a commit, a file, a run. A stale fact reported as a note for the
  operator, and not fixed, is the failure this rule exists to prevent (2026-12-09: ISA1 to ISA8
  stayed unticked in `PLAN_PRODUCT_ITSA_APPROVAL.md` after a render saw that they had landed). Pulling a
  held task onto the board and archiving a plan stay the operator's decisions; the render names
  them and does not do them.

- **A task that this render creates is a fact, not an offer.** Report it once, in the sentence for its
  fix, with the plan or the section that holds it. Never offer to start it, and never ask about it
  (operator, 2026-12-17). `.claude/hooks/board-questions.mjs` reads each board reply when the turn
  ends, and continues the turn when a question names no Machine-ask, Human-driven or Blocked task.

## Then `/unblock`

Every render runs `/unblock` after the write-back is pushed, and before `/clear-ready`. It tests
the blocked, machine-ask and human-driven rows against evidence, moves the stale ones, asks the
operator's open decisions and prints the commands that move a row. Its corrections land in a second
`NEXT.md` commit. The render's rule against changing GitHub state holds through it.

## Then `/clear-ready`

Every render runs `/clear-ready` after `/unblock` and before `/compact-ready`. It answers whether
the operator can run `/clear` now and whether a restart of Claude Code is safe now. Before it answers, it
commits work, writes `NEXT.md` back and writes the handover file
`../private.diyaccounting.co.uk/sessions/HANDOVER_SUBMIT.md`. It prints `/clear` or the restart
steps only for a `yes`. `/compact-ready` may use the state that it gathered.

## Then `/compact-ready`

Every render ends with `/compact-ready`, after `/clear-ready`. A board render is a
natural break: the file and the table agree, so the next thing to settle is whether the session's
work in flight (agents, worktrees, monitors, chat decisions) is in a state a compaction keeps.
Act on its answer as that skill says: `yes` prints the `/compact <summary>` line in full for the
operator; `not yet` names what must land first and prints no `/compact` line. There is no
conditional answer: an action that would make it `yes` is done first, and the answer comes from
the state after it. `not yet` is only for an agent mid-edit with no commit or a merge between its
gates and its verification; PRs in CI, running deploys and pending asks are `yes`, named in the
summary. Its output follows the board's lists, and is the last thing in the reply.
