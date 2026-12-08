---
name: do-next
description: Work NEXT.md top to bottom as waves of concurrent worktree sub-agents, land them on one branch, push in batches, raise one PR, and hand over to /watch. Invoke when the operator says "do next", "work the backlog", "clear NEXT.md", or when a landed batch leaves items still open.
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability DEV-28 Work NEXT.md as dispatched sub-agents
- **Use when:** the operator says do next, work the backlog, clear NEXT.md, or a landed batch leaves items still open.
- **Does:** do-next works NEXT.md top to bottom as waves of concurrent worktree sub-agents. It lands them on one branch, pushes in batches, raises one PR, and hands over to watch. It is the coordinator: it plans, dispatches, merges and pushes, and does not write the code.
- **Run:** `/do-next`
- **Entry:** `.claude/skills/do-next/SKILL.md`
- **Files:** .claude/skills/do-next/SKILL.md
- **Keywords:** do-next, next.md, worktree sub-agents, batch branch, wave dispatch, coordinator model, backlog work
- **Related:** DEV-27, DEV-29, DEV-32
@end-capability -->

# do-next — work `NEXT.md` with the coordinator model

**AWS credentials.** Reach for the next step only when the one before cannot answer: (1) a Submit API
or page with the operator token, (2) a GitHub Actions workflow, (3) the session profile
(`scripts/aws-session.sh`, then `--profile diya-submit-ci-session`), (4) the SSO profiles, last. Before the first AWS call, run `scripts/sso-check.sh`. It checks the
session profile through the CLI and a Node SDK client and prints one line: live or not live. When it
reports not live, run `scripts/aws-session.sh`. When an SSO profile
is needed and its login has expired, run `aws sso login --sso-session diyaccounting` as its own
command, then retry.

You are the coordinator. You plan, dispatch, merge, push and answer the operator. You do not
write the code. **Keep the main chat free for chat**: anything long-running goes to a sub-agent
or a background task.

Work `NEXT.md` top to bottom, taking the unblocked items. As an item's blocker clears, promote it
to ready and resequence the board. Then keep going, top to bottom, until the board is empty or the
operator stops you. An approved plan is the authorisation: a green suite, a landed wave and a tidy
summary are the middle of the work, not the end of it.

Plans of record are `PLAN_*.md` at this repo's root, and wave sets are `WAVE_SET_*.md` there. `NEXT.md`'s own shape rules are in
`../NEXT.md` and in this repo's `CLAUDE.md`.

## If cool-down is on, wake first

The operator invoking this skill is the operator lifting cool-down in their own words. "Work the
backlog" and "stay cool" cannot both be true, and cool-down forbids exactly the dispatch this skill
exists to do.

So when `NEXT.md` carries the cool-down marker, **run `/wake` first and in full** — all seven steps
of the cool-down skill's "Waking up" section, in order. Waking ends with a board render, so that
render is this skill's `/board` step; do not render twice.

If a wake step cannot be completed — a red branch, an unaccounted worktree, a hotfix branch that is
neither merged nor open — say which and stay cool. That is the one case where this skill stops
without dispatching, and settling that step is then the work. Do not dispatch around it.

A session goes back into cool-down only when the operator says so, or when this skill's own judgement
says a batch is stacking problems faster than it lands them.

## Start with `/board`

**Invoke `/board` before dispatching anything.** It reads `NEXT.md`, the `PLAN_*.md` and the `WAVE_SET_*.md` documents fresh, puts
the rows in board order, and reports the things that decide what this batch should contain: which
alarms are open, which deployment sets are standing, and which branches carry unpushed work. It
also writes the sequenced board back, so the order you then work is the order on disk rather than
one you hold in your head.

Do not skip it because you rendered a board earlier in the session. Deploys finish, alarms fire and
PRs merge between renders, and the board is how you find out.

## Check the inboxes

Other Claude Code sessions and Cowork coordinate through plain-Markdown inboxes, no daemon. The
protocol is `~/.claude/inboxes/README.md`.

**Check if you have not checked in the last five minutes**, at these two moments:

- while polling or watching a deploy or CI run — the waiting is free time, and a sibling's message
  often changes what the run means before you have finished reading it;
- when a sub-agent reports back, before you merge its work.

Three files, all three every time:

- `~/.claude/inboxes/submit.md` — this repository's own inbox.
- `~/.claude/inboxes/diyaccounting.md` — the workspace handle's inbox.
- `/Users/antony/projects/diy-accounting-limited/INBOX.md` — the bridge for sessions that cannot
  reach `~/.claude/`: Cowork's Linux VM and Desktop chats.

Act on every `[unread]` block in the same turn you read it, reply by appending to the sender's
inbox, then change its marker to `[read]`. Do not poll on a tight loop — the two moments above are
the cadence, and a sibling waiting on a line from you is a reason to check, not a reason to check
constantly.

A message can change what this batch should contain: a sibling reporting a defect in what you just
pushed, a repository asking you to hold an identifier, an operator note arriving through Cowork. Read
before you merge, not after.

## The shape of a batch

**One branch. One PR. Waves inside it.**

A branch deployment is expensive and slow, so everything that can share a deploy should. The batch
branch is `claude/<codename>-<theme>` (see Naming the batch), taken from `main`. Every sub-agent worktree branches from **the
batch branch**, not from `main`, so each wave builds on what the last one landed.
A worktree for an analysis or review agent branches from `origin/main` after a fetch; the brief names that commit.

Give the batch branch its own worktree (`.claude/worktrees/<codename>`) and leave the primary checkout on
`main`. You merge into the batch worktree; you edit `NEXT.md` on `main`.

### Naming the batch

The batch branch is `claude/<codename>-<theme>`. The code names live in `CODENAMES.txt` at the
repository root: 26 lines, one per first letter from `a` to `z`, nine names per line in
alphabetical order, no two sharing their first five letters. The code name is taken from the line
after the last batch's letter, wrapping from `z` back to `a`, so the letters run in alphabetical
order; the name is picked at random from that line, so a name can repeat in a later round. The theme is one or two lowercase words for the area most of the batch's rows
touch (`itsa`, `pricing`, `ch-filing`, `ops`, `cdk`, `docs`). Example: `claude/arclight-pricing`,
then `claude/basalt-itsa`.

The letters keep batches sorting in the order they ran within a round; the random pick keeps
rounds from reading as a fixed sequence. Names are single lowercase words: a branch name never
reaches an AWS resource name whole (`get-names` keeps five cleaned characters and a hash), so the
only limit is the branch dropdown.

Find the last batch's name, then the next one:

```bash
used=$(git for-each-ref --sort=-committerdate --format='%(refname:short) %(subject)' refs/heads refs/remotes/origin \
  | cat - <(git log origin/main --merges --format=%s -n 400) \
  | grep -oE 'claude/[a-z]+-' | sed -e 's#claude/##' -e 's/-$//')
last=$(printf '%s\n' "$used" | awk 'NR==FNR{for(i=1;i<=NF;i++) n[$i]=1; next} ($1 in n){print; exit}' CODENAMES.txt -)
letter=$(printf '%s' "${last:-z}" | cut -c1)
line=$(( ( $(printf '%d' "'$letter") - 96 ) % 26 + 1 ))
set -- $(sed -n "${line}p" CODENAMES.txt)
shift $(( RANDOM % $# ))
echo "$1"
```

No match for the last batch means none has run yet: start at the `a` line. The batch's worktree is
named for its code name.

**`NEXT.md` never travels on the batch branch.** The board is maintained on `main` under the
docs exception. A second copy on the branch guarantees a conflict at merge time, and two sub-agents
editing it guarantees a lost row. If a merge drags `NEXT.md` onto the batch, restore it to the
branch point in the same commit.

## Wave-set mode

When `/iterate` runs a wave of a wave set (`WAVE_SET_<NAME>.md`; the `wave-set` skill), this
skill builds that one wave and stops. The differences from the rest of this file:

- **The plan fixes the wave.** Take the batches and the row order from the wave's table in the
  plan, and each brief from the row on `NEXT.md`. Rows are found by their `**Wave set**: <name>
  W<n> <batch>.` label; a row with another wave's label or with none is not dispatched.
- **The batch branch of this file is the wave branch** `claude/<name>-w<nn>`, in its own worktree
  `.claude/worktrees/<name>-w<nn>`. Wave 1 starts from `origin/main`; each later wave starts from
  the tip of the wave before it. A plan batch is one agent, or a chain of agents on one worktree
  `claude/<name>-w<nn>-<batch>` when the plan names more than one; it lands on the wave branch by
  `git merge --squash`, one commit per row.
- **Nothing is pushed and no pull request is opened.** "Pushing" and "Merging the PR" below do not
  apply to a wave. A push of a wave or batch branch starts a ci deployment, which the set exists
  to avoid.
- **A generated file is never merged by hand.** On a conflict in one, take either side and run its
  generator; after the last batch lands, run every generator the wave touched and commit.
- **The behaviour tier does run, on the wave branch**, after `scripts/batch-check.sh
  claude/<name>-w<nn>`: the simulator suites that the wave's rows reach, one at a time under the
  simulator lock. An agent in a batch worktree still runs its blast radius only.
- **Park the wave**: write `gated <tip sha>` on the wave's state line in the plan (a docs commit on
  `main`). The wave's worktrees and branches stay until the set is on `main`; print no removal
  block for them before then.
- Sibling-repository rows of the set build in that repository's checkout with its own
  `scripts/worktree-add.sh` and its own gates, under the same branch names.

## Waves

A wave is a set of concurrent workstreams grouped by area of the repository, sized so that no two
agents own the same file.

**Fill the wave until file contention stops you, not until a count stops you.** There is no target
number of agents. Keep adding independent workstreams while independent work remains; stop when the
next item would have to share a file with one already dispatched.

1. **Sequence the board.** Take the unblocked items in board order. Group them by where they live:
   `infra/**` (Java CDK), `app/functions/**` and their tests, `web/public/**`,
   `web/browser-tests/`, `behaviour-tests/`,
   `.github/workflows/**` and `.github/actions/**`, `scripts/**`, and the root `PLAN_*.md`,
   `WAVE_SET_*.md` and `REPORT_*.md` documents.
2. **Items that share a file are one workstream, so give them to one agent in one brief.** Not one
   per wave with the rest queued behind: that turns a file boundary into three round trips and the
   later items wait for nothing. Say "do A, then B, then C on these files, a commit per item", give
   the order the plan fixes, and let one owner make the whole pass. A four-line change that happens
   to touch a contended file rides along with the big item rather than waiting a wave for its own
   turn — name it in the brief as its own separate commit and say plainly that it is unrelated.

   Scoping two agents to different regions of one file is the fallback, not the default, and only
   when the regions are genuinely disjoint and both briefs say so. Where a plan already fixes an
   order — the DIYA-GL naming chain, the ITSA shared spine — that order is the specification.

   Rows that touch the same page or module run in sequence in one agent or the later brief carries the earlier row's changes, so dependencies do not require a reconciliation pass.

   A brief this size needs one extra instruction: if the total is more than the agent can finish,
   commit what is done and report exactly where it stopped. A clean stopping point mid-sequence is
   recoverable; a rushed tail is not.

   You can extend a running agent rather than dispatching a second one. `SendMessage` to its id
   continues it with its context intact, which is cheaper than a fresh agent rebuilding the same
   understanding of the same files.
3. **Run a design wave when the plan is not rich enough to execute.** A higher tier writes the
   design as a document at the repo root; cheaper, faster models then build from it. The test is
   whether a Sonnet or Haiku agent could pick up the document and build without asking a question.
   Do not put a design task and a mechanical sweep in one wave: the hard one prices the batch.
4. **Pick each workstream's tier deliberately**, lowest that fits — Fable, Opus, Sonnet, Haiku.
   Opus for a decision with architectural weight or a comparison the operator will choose from.
   Sonnet for a bounded change against an existing pattern. Haiku for renames, sweeps and
   one-file mechanical edits.

## Briefing a sub-agent

A fresh agent carries none of your context, so the brief stands alone. Every brief says:

- **Its worktree path and branch**, and that it works only there. It may `git add` its own files
  and commit. Never `git stash`, `git reset`, `git checkout --` or `git clean`. Never push, never
  open a PR, never edit `NEXT.md`.
- **Its pre-commit checks.** Before each commit the agent runs every generator that its changed
  files feed (the coordinator names them in the brief), `npx prettier --check` on its changed
  files, and each test file that names a string, a selector or an address it changed. It finds
  those files with `grep -rn` over `web/browser-tests`, `behaviour-tests` and `app/unit-tests`.
- **It must not call the `Agent` tool or fork.** Only the coordinator fans out. A brief whose work
  needs splitting is split by the coordinator before dispatch, not handed to the worker to split
  itself — a worker that forked itself recursively once ran to 0.78M reported tokens with
  duplicate writers whose errors then had to be relayed and corrected.
- **Every Bash call starts with `cd <worktree>` or uses `git -C <worktree>`**, because a shell that
  starts in the primary checkout edits `main` and leaves work uncommitted there.
- **Create every worktree, the batch one and each agent's, with `scripts/worktree-add.sh <path>
  <branch> <base>`** (each repository has its own copy; a sibling-repository worktree uses that
  repository's). It runs `git worktree add -b`, links `node_modules` (and `mcp/node_modules` in
  submit) from that repository's main checkout, and exits 1 when the link is missing. A fresh
  worktree with no `node_modules` is what turned a sibling-repository push into three attempts,
  one of them 41 minutes, and a spreadsheets batch's router run into a 46-minute failure.
- **Every Read, Edit and Write path is absolute under the worktree**, not only the Bash `cd`. The
  file tools resolve a repository-relative path against the primary checkout, so an agent that
  only `cd`s writes its change into `main`'s tree as well as its own; the batch then carries the
  change twice and the inventory before a merge has to catch it.
- **A wait is a `sleep` loop inside one Bash call with a timeout**, never a Monitor or a backgrounded
  wait, because an agent that hands its wait to a Monitor ends its turn and never resumes.
- **A background command that expands a list runs under `bash -c`**, because the shell where a background command runs is not bash and does not split unquoted variables into words.
- **What it owns and what it must not touch**, with the reason. Where another agent in the same
  wave is nearby, name it.
- **For a brief that adds or changes an Athena view, name the ci type proof.** Run
  `SELECT * FROM (<view sql>) LIMIT 0` with `aws --profile diya-submit-ci-session athena start-query-execution`
  (workgroup `ci-env-analytics`, database `ci_env_analytics`; prod's are `prod-env-analytics` and
  `prod_env_analytics`) and read the column types back from `get-query-results` ResultSetMetadata,
  read-only. `AthenaViewColumnTypesTest` catches the time-zone family before a deploy; the run
  catches the rest.
- **For a brief that touches a workflow, three facts about called workflows and one instruction.**
  A called workflow inherits its caller's `github.event_name`, so a `schedule` guard inside it fires
  during the scheduled deploy's own probes and rolls the apex back. A called workflow may request no
  permission its callers do not grant, or every caller fails at startup. `gh` in a job with no
  checkout needs `--repo` on every call. Then: grep the sibling workflows for the same defect before
  committing, because each of these has been fixed in one workflow and found again in the next.
- **For a brief adding a job to `deploy-environment.yml`, name the sibling job whose stack also
  carries a Lambda** (`deploy-scan-detection`'s build-push-deploy shape), and say to grep the stack
  for `baseImageTag` first. A job copied from a stack with no Lambda deploys the chain with an image
  tag nothing pushes, the container Lambda has no image, and the run fails after hundreds of
  job-minutes.
- **The evidence, not just the task.** Paste the run ids, the log lines, the timestamps. An agent
  given a diagnosis it can verify beats one given a symptom to rediscover.
- **Commit before verifying, not after.** This is the instruction that matters most and the one
  that is easiest to get wrong. A build like `./mvnw clean verify` runs for minutes, the harness
  promotes a long command to the background, and that ends the agent's turn — so "run verification
  in the foreground, then commit" is not a thing an agent can actually do. Told that, it stops with
  the work uncommitted in a worktree, which is exactly how work is lost. Tell it instead: write the
  change, commit it, then verify, and amend or add a fixing commit if the verification fails. A
  commit that needs amending is recoverable; an uncommitted worktree is not.

  For a suite that finishes in seconds — a targeted `vitest` run, a YAML parse, actionlint — verify
  first and commit after, as normal. The inversion is for the long ones.

  For a long check that blocks the agent's next action, start it with the background flag and
  report at once with "build pending, surefire reports at `target/surefire-reports`" or similar.
  The coordinator reads the reports on the merged tree and feeds the verdict back; the agent does
  not wait for the logs to return and does not re-wait on the next turn.
- **For a proof against a real service with a permanent cost per attempt** (a Companies House
  submission number, an HMRC sandbox scenario that cannot be reset), brief the agent to fix,
  lean-deploy, re-prove, all in one turn. `npm run deploy:app-ci -- --deployment <set>` updates
  Lambda code and web assets in three to five minutes. Only then spend the next scenario or
  submission number. Otherwise a fix takes the full deploy cost (35 minutes) and the day's budget is
  gone before the proof runs.
- **Any new file needs the licence header.** Every comment-capable tracked file carries the SPDX
  identifier and the copyright line, and `app/unit-tests/licenceHeaders.test.js` fails the suite
  when one does not. A new `_developers/*.md` written at the end of an investigation is the usual
  casualty, because the agent is writing prose by then rather than code. Say it in the brief: the
  two-line header goes on before the first commit.
- **Blast-radius testing only.** `npm run bundle` first for anything touching `app/` or `web/` —
  the bundle is gitignored and `pretest` fires only for a bare `npm test`, so without it nine
  unrelated tests fail on a missing file. Then the unit, system or browser tests its change
  reaches, or `./mvnw clean verify` for `infra/`. No behaviour tier inside a worktree: that needs a
  live environment and belongs to the deploy.
- **A gate or threshold a CI job enforces is set from runs on that job's runner.** When a row
  changes one, the brief says to dispatch the job and read its scores first.
- **A report-back contract**: what it changed and why, what it deliberately did not do, any
  adjacent bug it found with file and line, the exact commands run with counts, and its commit
  SHAs.
- **Say what would change your mind.** For a design or a judgement call, ask for the rejected
  options and the reasons, not just the chosen one.

## Landing a wave

Merge each workstream as its notification arrives. Do not hold them for the end.

- **A sub-agent's "done" is not proof.** Run `git status --short` in its worktree before anything
  else. Uncommitted work is real and you get one look at it.
- `git merge --squash <agent-branch>` into the batch worktree, then one commit naming the item:
  one commit per task on the batch, the agent's fixing commits folded into the task they fix.
  Keep the agent's commit message body where it explains the why.

  To rebuild a batch whose fixing commits landed after their tasks (interactive git is not
  available here, so `git rebase -i --autosquash` is out): make a new branch from the batch's
  base, `git cherry-pick -n` each task's commits in order, commit once per task, then move the
  batch branch to the result. Batch b30 was rebuilt this way with 19 cherry-picks.
  `git rebase -i --autosquash <base>` on an unpushed batch branch is a command the operator may
  choose to allow in `.claude/settings.json`; that allowlist is theirs.
- Run that change's blast radius on the merged tree, not the agent's own report.
- Update `NEXT.md` on `main` in the same breath: mark the item code complete, and remove it only
  once its checks pass. A bug the agent surfaced is that item's remainder, not a new item, unless
  it is genuinely separate work — then say so explicitly rather than deciding quietly.
- Prove the content landed as the merge lands
  (`git diff <agent-branch> <batch> -- $(git diff --name-only <batch>...<agent-branch>)` is empty),
  then hand the removal to the operator: `git worktree remove` and `git branch -D` are denied to
  the session here, so print the one command in a fenced block with the `!` prefix and carry on.
  Use `git worktree remove --force --force <path>` for each worktree and join with `;` so one
  failure does not stop the rest. The `/board` render lists every such worktree and branch again
  until it is gone. Nothing waits on the removal.

**Editing `NEXT.md` is where rows get lost.** Never replace the slice between two markers unless
you have checked they are adjacent — an edit that removes what it did not name is invisible until
someone counts the rows. Split on the row boundary, filter by row key, and rejoin.

## Pushing

**Push once per wave, not once per workstream.** Gather what has landed and push it together.

Before the push, read the ci slot parameters: `aws --profile diya-submit-ci-session ssm get-parameters-by-path --path /submit/ci/slots`.
An absent parameter is a free slot; hold the push while every slot is claimed by a running deploy.
`main` deploys to prod and takes no ci slot.

When a named `deploy.yml` dispatch already covers the branch's head, cancel the push-triggered
deploy of the same head in its first minute (before any stack job): two deploys of one head are
pure cost and contention. A local sync with `main` costs nothing and can happen any time; only the
push waits.

Before any push, check **every** deploy workflow for that branch — this repo has `deploy` and
`deploy environment`, and checking only the one you were watching is how you push
into a running deploy. Confirm they are finished by reading the runs, not by assuming elapsed time.

Before the first push of a batch, run `scripts/batch-check.sh <batch-branch>` once, in one background
command. It runs every CI gate (maven verify, `npm test`, the mcp tests, browser tests, Prettier, Spotless, the
ESLint ratchets, the docker build when touched) in a clean worktree and prints PASS, FAIL or SKIP per
gate. Fix every FAIL first. Then run `npm run test:<suite>Behaviour-simulator` for every suite whose routes, pages or
helpers the batch changed, serially (at least `auth`, `bundle`, `postVatReturn` and `practiceLicence`
when the batch touched auth, sign-in or practice code). That is the moment the change becomes someone else's problem.

Raise the PR as soon as the branch is testing and deploying, so its checks and its description grow
together. Keep the description honest about what each item actually turned out to be — a row's
premise is often wrong, and the PR is where that gets recorded.

**Then invoke `/watch`.** Every push hands over to it: it holds the scope, reports every terminal
state, and drives the branch and `main` green. Do not go back to checking runs by hand.

## When something goes red

**Gather the whole run's failures before fixing anything.** One run's worth, diagnosed together,
fixed together, pushed once. A workflow costs minutes per cycle; three pushes for three failures
from one run wastes two of them.

Read the failing job's log, not the check summary. Count the distinct causes: thirteen failing
behaviour tests behind one failed `deploy api` are one failure, not thirteen.

**Name the layer you fixed, not the symptom you saw.** If a fix moves the failure from step 7 to
step 10, the fix worked and a second layer was behind it. Called "the cost export fix" the next
failure reads as a fix that did not take; called "the column fix" it reads as progress.

**Check what changed underneath you.** A run can fail because a registry returned 403, because
another repository's `main` moved, or because a live endpoint changed. The repository is not the
only variable.

**Pipeline fixes ride on top of the next ready batch** rather than getting a branch of their own.

## Merging the PR

The batch merges to `main` with `--merge`, never squash, so the one-commit-per-task history the
squash step built stays readable on `main`. `/auto-merge` is the path. Before it runs, **compare
the PR's head with the branch tip**: a merge takes
the head it was opened or last updated against, and anything pushed after that is left behind. A
batch has lost commits that way twice.

Anything orphaned goes into the next batch immediately, with its own branch off the batch branch
and its own PR to `main`.

## What not to do

- Do not let a sub-agent push, merge, open a PR or edit `NEXT.md`.
- Do not run the behaviour tier inside a worktree.
- Do not give a workstream a branch of its own PR when it could ride the batch.
- Do not push while any deploy workflow for that branch is in flight.
- Do not report a run's state from memory or from `gh pr checks`. Open the run.
- Do not stop at a green suite or a landed wave to ask whether to continue. The board says what is
  next; work it.
