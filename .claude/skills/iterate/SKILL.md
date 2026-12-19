---
name: iterate
description: Run the delivery cycle unattended until the board has no machine-only row that can start — board, a wave of isolated sub-agent batches on one branch and one PR, watch, auto-merge, watch, board, again — with the self-pacing loop, the SSO window and the lessons of the session reports built in. Invoke when the operator says "iterate", "run the cycle", or "keep going until the board is clear".
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability DEV-30 Run the delivery cycle unattended
- **Use when:** the operator says iterate, run the cycle, or keep going until the board is clear.
- **Does:** iterate runs the cycle board, do-next, watch, auto-merge, watch, board, again, until no machine-only row can start. It runs under loop in dynamic mode, self-pacing between rounds. It carries the SSO login window and the lessons of prior session reports.
- **Run:** `/iterate`
- **Entry:** `.claude/skills/iterate/SKILL.md`
- **Files:** .claude/skills/iterate/SKILL.md
- **Keywords:** iterate, delivery cycle, unattended loop, board do-next watch auto-merge, self-pacing, sso window
- **Related:** DEV-27, DEV-28, DEV-33, DEV-35
@end-capability -->

# iterate

**AWS credentials.** Reach for the next step only when the one before cannot answer: (1) a Submit API
or page with the operator token, (2) a GitHub Actions workflow, (3) the session profile
(`scripts/aws-session.sh`, then `--profile diya-submit-ci-session`), (4) the SSO profiles, last. Before the first AWS call, run `scripts/sso-check.sh`. It checks the
session profile through the CLI and a Node SDK client and prints one line: live or not live. When it
reports not live, run `scripts/aws-session.sh`. When an SSO profile
is needed and its login has expired, run `aws sso login --sso-session diyaccounting` as its own
command, then retry.

The cycle this repository has settled on, run under `/loop` in dynamic mode:

```
/rc (operator) → /board → /do-next (one wave) → /watch → /auto-merge → /watch → /board → …
```

until `/board` shows no machine-only row in state `ready`. This skill names the cycle, fixes its
order, and carries the rules the session reports paid for. The parts are the existing skills;
this one is the conductor.

## When a wave set is defined

A `WAVE_SET_<NAME>.md` at the repository root whose Status is not `on main` changes the cycle.
The operator's `/iterate` on a set whose Status is `defined` is its approval: write `approved
<date>` into the plan first. The goal of a set is in the `wave-set` skill: do every piece of work
that can be done locally before anything is pushed, then pay for one ci deployment and one prod
deployment in each repository. The cycle is then:

```
/board → wave 1 (/do-next in wave-set mode, no push) → gate → park → wave 2 → … → last wave
       → set branch → every local gate → one push → /watch → ci proofs → /auto-merge → /watch → prod proofs → /board
```

- The ci proofs that a started wave set's plan lists, and a `-ci` proof that a `NEXT.md` row names, are approved by the set's start or by the row: run them, writes on the ci account included (Cognito native sign-in with `test:enableCognitoNative` and `test:disableCognitoNative`, a forced Lambda error, an alarm state set), without asking. A write to prod, or a write that no plan or row names, still needs the operator's yes.
- Follow "How a set is delivered" in `.claude/skills/wave-set/SKILL.md` and the plan's own Gates
  and Push sections. The plan's wave tables fix which rows each batch builds and in what order;
  do not re-plan them from the board.
- **No push, no pull request and no `/watch` until the set branch has passed every local gate.**
  A wave ends with its gates and a `gated <sha>` line in the plan, never with a push. The rules
  below that size a wave to the SSO window and to a ci deploy apply to the one push at the end;
  a wave needs an SSO session only for the read-only AWS proofs its rows name.
- Only rows with the set's `**Wave set**` label are dispatched while the set is open. A row
  labelled `beside` runs at any time. A machine-only row with no label waits for the next set,
  unless it is an alarm or a pipeline failure, which rides as a fix on the wave in progress.
- Write the plan's state lines as each wave moves (`building`, `landed`, `gated <sha>`) and its
  Status line as the set moves, in docs commits on `main`. Rows leave `NEXT.md` when the set is
  on `main`, not when a wave lands.
- The local waves use the laptop while it is otherwise idle: keep the gates serial, run the
  load probe of the `behaviour-tests` skill before a timing is trusted, and carry on from one wave to the next
  with no question to the operator.
- When the set branch cannot be made to pass, push a prefix of the waves as the plan's last
  section says, and say which waves stay local.

With no wave set defined, the cycle is the one below.

## The name

It is a **Plan–Do–Check–Act cycle** (the Deming cycle, from Shewhart) in the
**orchestrator–workers** shape: the coordinator plans (the board), workers do (the wave), CI
checks (the watch), the merge acts (auto-merge), and the next board is the next plan. The delivery
practice around it is **trunk-based development with short-lived branches**, one batch branch per
wave and `main`'s own deploy as the integration proof, with a **work-in-progress limit** in the
Kanban sense: a wave holds as many batches as file ownership and the SSO window allow, and no more.

## Before the first cycle

1. **Remote Control.** Read the state before saying anything about it. A `/remote-control is
active` line carrying a `https://claude.ai/code/session_…` URL means the session is connected,
   and `/rc` is then never printed or suggested: on a connected session `/rc` opens the disconnect
   panel, and the `/rc` that follows reconnects under a new session URL, which leaves a phone or
   browser still on the old URL showing the session as disconnected. Only when nothing says the
   session is connected, print `/rc` once for the operator; it is their command, not the session's.
   The `/config` toggle "Enable Remote Control for all sessions" (user settings; a `true` in a
   project's `.claude/settings.local.json` is ignored) connects every new session on its own.
2. **AWS credentials.** `scripts/sso-check.sh`. If it reports the session profile not live, run `scripts/aws-session.sh`. When a row needs an SSO profile and it is not live, run
   `aws sso login --sso-session diyaccounting` as its own command; the window it opens (8 to 12 hours) is the
   budget every wave is sized to. Note the login time; read every AWS fact a cycle needs while the
   token is fresh, and when a render finds it expired, run the login command again once,
   not on every tick.
3. **Inboxes.** `~/.claude/inboxes/submit.md`, `~/.claude/inboxes/diyaccounting.md` and the
   workspace `INBOX.md`, every `[unread]` block acted on before the first dispatch.
4. **Start the loop.** `/loop` with this skill's cycle as the prompt, no interval. The loop's
   `ScheduleWakeup` is a fallback heartbeat only; agent completions, Monitor events and background
   commands are the wake signals.

## One cycle

### 1. Board

`/refine` first when the session's first wave is about to be dispatched or the board has gained
rows since the last pass (its four passes correct the references, complete the briefs, share the
facts between rows and split the human steps out). Then `/board`, in full, with its write-back. The write-back is a docs commit pushed straight to `main`
(the docs exception, which the Admin bypass on ruleset 16057564 allows); commit first, then push
as its own command. Read the Part 1 rows whose State is `ready` and Needs is `machine-only`: that
is the wave's input, in board order. In a wave set, the wave's input also holds the set's plan tasks;
each gets its `NEXT.md` row when its batch is dispatched, and not before. **When a task goes on the board** (operator, 2026-12-19). A task gets a `NEXT.md` row only when one of these holds: (1) it starts: it is assigned to a cloud session, a sub-agent or a background process, and its row is written in the same commit or tick as that dispatch; (2) it is a machine-ask or human-driven step that must be resolved to unblock a task that is about to start. Every other task stays in its `PLAN_*.md` or `WAVE_SET_*.md`, whatever its readiness. Never board the tasks of a plan or a set ahead of their dispatch. Rows whose remainder is a scheduled run, a nightly, or a date
are not startable; leave them.

### 2. Wave

Before a push that starts a branch deploy, read the ci slots:
`aws --profile diya-submit-ci-session ssm get-parameters-by-path --path /submit/ci/slots`. An absent parameter
is a free slot; a parameter naming a running `deploy.yml` run holds its slot. Hold the push while
every slot is held; `main` deploys to prod and takes no ci slot.

`/do-next`'s shape, sized by these rules:

- **One batch branch per wave** (`claude/<codename>-<theme>`, named as `/do-next` says, its own worktree under
  `.claude/worktrees/<codename>`), every agent worktree branched from it, `NEXT.md` never on it.
  Every worktree, the batch one and each agent's, is created with `scripts/worktree-add.sh <path>
  <branch> <base>`, which links `node_modules` from the main checkout and fails when it cannot.
  A worktree for an analysis or review agent branches from `origin/main` after a fetch; the brief names that commit.
- **One agent per row.** Rows that share a file go to one agent in one brief, in the order the
  plan fixes, a commit per row. A row over about 25 files is a two-agent chain (design, then
  build), never one long-context agent. Size from the row's `Size`, not from plan prose.
- **Fill until file contention stops you**, then stop; there is no target count. Every batch
  must finish inside what is left of the SSO window, including its ci deploy (35 to 45 minutes)
  and one redeploy for a fix.
- **Lowest tier that fits**: Haiku for a one-file mechanical change or a dispatch-and-read,
  Sonnet for a bounded change against an existing pattern, Opus only for a design a Sonnet could
  then build from. A hard row never shares a batch with mechanical ones.
- **Every brief carries** the worktree path and branch, absolute paths for every file tool,
  `cd <worktree>` in every Bash call, the evidence (run ids, log lines, file:line), "commit before
  a long verification", "a wait is a sleep loop inside one Bash call, never a Monitor", the
  licence header rule for new files, "it must not call the `Agent` tool or fork — only the
  coordinator fans out", and the report-back contract. A brief whose work needs splitting is split
  by the coordinator before dispatch, never left to the worker to split. A brief that touches a workflow
  carries the called-workflow checklist: inherited `github.event_name`, permissions the callers
  must grant, `--repo` on `gh` with no checkout, grep the siblings for the same defect. A brief
  that adds or changes an Athena view names the ci type proof: `SELECT * FROM (<view sql>) LIMIT 0`
  via `aws --profile diya-submit-ci-session athena start-query-execution` (workgroup `ci-env-analytics`, database
  `ci_env_analytics`; prod's are `prod-env-analytics` and `prod_env_analytics`), column types read
  back from `get-query-results` ResultSetMetadata, read-only. A brief
  that dispatches a workflow names the exact inputs (`destroy-ci.yml` needs
  `-f sweep-for-stacks=true` to sweep).
- **Land each report as it arrives**: `git status --short` in the worktree first, then
  `git merge --squash` onto the batch, one commit per row with the why in its body, and the
  content proof (`git diff <agent-branch> <batch> -- <its files>` empty). Read the diff before
  landing it; a test that asserts a count across the whole stack, or a comment that restates the
  code, is fixed on the batch, not sent back.
- **Once per batch before its first push**: run `scripts/batch-check.sh <batch-branch>` in one
  background command. It checks out a clean detached worktree of the branch, links `node_modules`,
  and runs the CI gates serially: maven verify, `npm test`, the mcp tests, browser tests, Prettier, Spotless, the
  two ESLint ratchets, ESLint on added files and the docker build when the branch touches it.
  Each gate prints PASS, FAIL or SKIP with its log path. Fix every FAIL before the push. Then run
  `npm run test:<suite>Behaviour-simulator` for every suite whose routes, pages or helpers the
  batch changed, serially (e.g. `auth`, `bundle`, `postVatReturn`, `practiceLicence` when the batch touched auth, sign-in or practice code).
  Then one push, one PR whose body says what each row turned out
  to be, and `/watch`.

  **A long gate reports every 15 minutes.** When a gate starts (`scripts/batch-check.sh` or the
  simulator suites), arm a background Monitor on its logs that wakes the coordinator every 15
  minutes. Each wake gives the operator one line: the gates passed, the browser test count (the
  last `✓ <n>` of `<logdir>/browser-tests.log` against its `Running <n> tests` line), the failures
  so far and the expected end time. The Monitor stops when the gate ends.

### 3. Watch

`/watch` arms `scripts/watch-ci.sh` as a Monitor for 30 minutes; re-arm on every expiry notice
while anything in scope is in flight. A red is diagnosed from the run's own jobs and logs
(`gh api .../jobs/<id>/logs --allow-escape-sequences`, tee'd, then grep), the whole run's failures
gathered before any fix, the layer named. The round's fixes ride on the same batch branch in one
push (`/watch`, "Push discipline"). A redeploy of the same branch reuses its deployment name and
the first set's self-destruct clock. A scheduled deploy of a
head the push deploy already covered is cancelled before its first stack job; a duplicate that has
started a stack job is left to finish.

### 4. Merge

On the watch's `MERGEABLE` event, `/auto-merge`: every gate re-read, `gh pr merge <n> --merge` as
a command on its own (the classifier refuses it chained with anything), the merge verified, local
`main` updated, then `/watch` over `main`'s deploy. One PR at a time; a second merge waits for the
first deploy's terminal state.

### 5. Close the cycle

When `main` is stable (the watch's tally with no red), `/board` again with its write-back. That render runs `/unblock`, so each cycle ends with the board's blockers tested and the operator's questions and commands in front of them; on an unattended tick the decisions print as a list. It then runs `/clear-ready` and `/compact-ready`, so the handover file is current and the operator can see whether a `/clear`, a restart or a compaction is safe. Print
the removal block for the wave's worktrees and branches in full with the `!` prefix; the operator
runs it or leaves it. Close any alarm issue the wave's deploy settled, with the evidence in the
closing comment.

## Pacing

- An agent completion, a Monitor event or a background command's exit is the wake signal;
  `ScheduleWakeup` at 1200 to 1800 seconds is the fallback while anything runs.
- With nothing running and the next unblock at a known time inside the SSO window (a triage
  budget freeing, a scheduled run), hold with hourly ticks and wake just after it.
- With nothing startable and the next unblock past the SSO window or on another day, stop the
  loop: one push notification with the outcome, `ScheduleWakeup` with `stop`, and any Monitor
  stopped. The notification names every operator decision that would restart the loop (a parked
  list to triage, a URI to register, an email to send, a `machine-ask` row's approval), not only
  the next scheduled event: on 2026-09-21 the loop stopped at 14:12 naming a snapshot run due the
  next day, while the `PARKED.md` triage that restarted it at 19:08 sat unmentioned in an earlier
  reply. The loop still stops; the operator restarts it with `/iterate`.
- A direct question from the operator gets its answer as the whole reply, and the cycle resumes
  on the next turn.

## Blocked commands

`git worktree remove`, `git branch -D`, `git push --delete`, a ruleset or Actions-settings write,
an AWS write that the session's permissions deny, an AWS write that needs the operator's own
identity, and a Cognito or Step Functions invocation are the operator's.
Print each as one fenced block with the `!` prefix at the moment it arises, collect them again in
the next board's Part 5, and carry on; nothing waits on them. Never ask another session to run
one.

An AWS write that the session's permissions allow is not blocked. Present it with what it
changes. On the operator's yes, run it, read the result back and report it. The approval rule of
`CLAUDE.md` stays: no AWS write runs before the operator says yes.

When a denied command must fire inside a window (e.g., a `destroy-ci.yml` dispatch with forced
sweep options during a branch deploy), hand the operator a wait-then-run script rather than the
bare command. `scripts/ci-claim-check-proof.sh` waits until a ci slot is claimed by a running
deployment with stacks standing, then dispatches `destroy-ci.yml` and prints the sweep results.

## Report

Each cycle ends with one line per PR merged (number, rows, merge commit), the live prod set, the
open alarm issues, and what the next cycle starts with or why the loop stopped.

Then one ETA line for each open PR or wave: its next step and its time on prod, in UTC
(`galileo W2: gate running; prod 16:40Z`). Work the ETA out as follows:

1. List the steps left to prod: each wave's gate, the set gate, the push deploy, the ci proofs,
   the merge, `main`'s deploy, the prod proofs.
2. Give each step the time the same step took in the last set. Read the deploy and test times
   with `gh run list --workflow <file> --branch <branch> --json createdAt,updatedAt,conclusion`.
   Read the gate times from the state lines of the last set's plan.
3. Add the times to now. A step that runs now counts only its time left.

Send a `PushNotification`, one line under 200 characters, on these events only: a PR merges, a set
reaches prod, an ETA moves later by one hour or more. The notification when the loop stops
("Pacing") is the one other.
