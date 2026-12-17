---
name: session-report
description: Write the session's report as REPORT_SESSION_SUBMIT_<id>_<date>.md in the private repository's sessions/ folder (~/projects/diy-accounting-limited/private.diyaccounting.co.uk/sessions/) — what the session landed, the mechanisms that made it efficient, where it lost time or money, and the improvements it suggests, each with its value, ranked most impactful first — from measured figures (git, GitHub Actions job minutes, agent token counts, the deploy runs, the transcript), never from memory. Invoke when the operator asks for a session report, an account of the session, or "how did this session do".
---
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability DEV-37 Write the session report
- **Use when:** the operator asks for a session report, an account of the session, or how did this session do.
- **Does:** session-report writes REPORT_SESSION_SUBMIT_<id>_<date>.md at the workspace root. It records what the session landed, what made it efficient, where it lost time or money, and ranked improvements. Every figure comes from git, job minutes, agent token counts, deploy runs and the transcript, never from memory.
- **Run:** `/session-report`
- **Entry:** `.claude/skills/session-report/SKILL.md`
- **Files:** .claude/skills/session-report/SKILL.md
- **Keywords:** session report, measured figures, job minutes, token counts, loss ranking, report_session file
- **Related:** DEV-24
@end-capability -->

# session-report

**AWS credentials.** Reach for the next step only when the one before cannot answer: (1) a Submit API
or page with the operator token, (2) a GitHub Actions workflow, (3) the session profile
(`scripts/aws-session.sh`, then `--profile diya-submit-ci-session`), (4) the SSO profiles, last. Before the first AWS call, run `scripts/sso-check.sh`. It checks the
session profile through the CLI and a Node SDK client and prints one line: live or not live. When it
reports not live, run `scripts/aws-session.sh`. When an SSO profile
is needed and its login has expired, run `aws sso login --sso-session diyaccounting` as its own
command, then retry.

One file per session, in `../private.diyaccounting.co.uk/sessions/` (the private repository beside this one): `REPORT_SESSION_SUBMIT_<id>_<YYYY-MM-DD>.md`. It leads with the
result and the mechanisms that produced it, then the losses, each loss tied to a suggested
improvement and its value. Every figure in it is measured in this session; nothing is recalled.

## The file name

`<id>` is the first six characters of the base64 SHA-256 of the session id (the
`Claude-Session:` URL's last path segment), so the same session always names the same file:

```bash
printf '%s' "$SESSION_ID" | shasum -a 256 | cut -d' ' -f1 | xxd -r -p | base64 | cut -c1-6
```

`<date>` is today's UTC date. Re-running the skill in the same session overwrites the file.

## Gather, do not recall

Run these before writing a line. Tee each to a file under the scratchpad before filtering.

**Output.** Session commits, PRs, and the diff, with generated output separated from
hand-written change. `_developers/*.md` reports written at the end of an investigation are
prose, not code; count them apart:

```bash
git log --since="<session start ISO>" --format='%h' --grep="<session id>" --no-merges | wc -l
gh pr list --state merged --search "<session id>" --json number,title,mergedAt
git diff --shortstat <main at session start>..<main now> -- . ':!_developers' ':!fixtures'
git diff --shortstat <main at session start>..<main now>
```

Board rows closed: the rows that left `NEXT.md` between the session's first and last `/board`
render (`git log -p --since=<start> -- NEXT.md` shows each `- [ ] **<label>.` line removed).
Sibling-repository PRs the session opened (`spreadsheets.diyaccounting.co.uk`,
`www.diyaccounting.co.uk`, `root.diyaccounting.co.uk`, `ledger.diyaccounting.co.uk`,
`diy-accounting-archive`, `homebrew-diya-gl`) count separately; they are not this repository's
output.

**Elapsed.** Session start is the first tool call's timestamp; batch dispatch to prod is the first
agent dispatch to the prod deploy that promoted the batch (`finish / set last known good deployment`
succeeded). Both from timestamps, not estimates.

**LLM.** Every sub-agent's completion notification carries `subagent_tokens`; sum them and list
them per agent with its model. The main session's usage is not exposed to the session: estimate it
from turn count and context size, say it is an estimate, and price at the current list rates
(input, output, cache read) with the subscription's marginal cost stated beside it.

**GitHub Actions.** Billable job-minutes, not wall-clock run minutes; jobs run in parallel inside
a run, and a `deploy.yml` run here fans out into ten stack jobs and twenty-odd probe jobs:

```bash
for id in $(gh run list --limit 200 --created ">=<session start ISO>" --json databaseId --jq '.[].databaseId'); do
  gh api "repos/diy-accounting-uk/submit.diyaccounting.co.uk/actions/runs/$id/jobs?per_page=100" \
    --jq '[.jobs[] | select(.completed_at!=null) | ((.completed_at|fromdate)-(.started_at|fromdate))] | add // 0'
done | paste -sd+ | bc
```

Also count runs per workflow and note which were duplicates (push and pull_request on one
commit), supersessions, cancellations made on purpose (a push deploy cancelled in favour of a
named dispatch), reruns after contention, or docs-only triggers. A public repository bills
nothing; say so and give the private-rate figure beside it.

**AWS.** Count the deploys (`gh run list --workflow deploy.yml` and `deploy-environment.yml`, by
environment), the ci sets created and how long each stood (`SelfDestructStack` creation to
deletion, from CloudFormation), and any prod set left standing beside the live one (`$35.28` a
month each, `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_COST_OPTIMISATION.md`). Every ci set costs its hours of
Lambda, DynamoDB, CloudFront and Cognito; name the source for any figure. The workflows make no
metered LLM call; say so if that is still true.

**Operator.** Count the operator's messages in the transcript and class each: a decision between
named alternatives, a paste of a command the session could not run (`aws sso login`, a
`gh workflow run` the permission system blocked, a `git branch -D`), a question, a correction of
the session's behaviour, a new requirement. The pastes and corrections carry the lessons; the
new requirements are listed for the operator to place.

## The report's shape

In this order. Lead with the result; the operator reads the first line and decides whether to
read on.

1. **Result line**: PRs merged, rows closed, commits, hand-written lines, generated files, what
   prod serves (the deployment name), the board's state (rows open, in flight, blocked).
2. **Method, in prose.** First person, the operator's voice, four to six sentences, so it can be
   sent as it stands. State what the operator does, what the sessions do, what the operator
   decides, what this session landed and for what, and what the operator's next area to develop
   is. The shape:

   > I use Claude Code as a coordinator. I write the plan and the rules into the repo, it
   > dispatches several agents in parallel on separate branches, merges what passes the tests,
   > and I make the decisions it can't (which design, what gets merged, anything that spends
   > money, files against my own company or deletes things). In this session that landed
   > thirteen tracks in one batch and three follow-up fixes to production in one day for roughly
   > $100 of tokens. I spend my time reviewing evidence and fixing the process when it wastes
   > cycles, not writing code or even looking at it. Today the batch-and-watch loop became
   > reliable and my next areas to develop are the ci contention between concurrent deploys and
   > the sandbox proofs that need a real service round trip.

   Every figure in it is this session's; the last sentence names what became reliable this
   session and the one or two areas the losses table points at.
3. **What worked**: one table, a row per efficiency (elapsed time, LLM cost, AWS cost, GitHub
   Actions minutes, operator input, quality), the measured figure, and the mechanism that produced
   it. Mechanisms are named things the next session can repeat: a skill, a rule, a brief shape, a
   file boundary, a worktree-per-agent, a named ci deployment with a long self-destruct.
4. **Room for improvement**: one table, a row per loss, the measured size of the loss, the cause,
   and the improvement that would remove it. A loss with no suggested improvement is not finished
   being reported.
   Losses this repository produces by shape: concurrent ci deploys contending for the apex alias
   or a shared Cognito lane user; a sandbox proof that burns a permanent submission number on
   code that could not be deployed in time; an agent that ends its turn on a long foreground
   build; a scheduled workflow colliding with a deploy's probes.
5. **Placement**: where the session sits on each efficiency against published anchors, with the
   anchors cited and the scales labelled as constructed. Anchors come from `anchors/` in this
   skill's directory (see Anchors below), never from the last report's text.
6. **Suggested improvements**: one line each, ranked most impactful first: what to change, its
   value (the measured loss it removes, in the losses table's unit), and the board row that already
   covers it, if one does.


## Anchors

`anchors/` beside this file holds one file per source (a site, a report, a price list), each with
front matter: `source`, `url`, `retrieved` (the UTC date the facts were read), `query` (the search
that found it), `efficiencies` (the report rows it anchors) and `read` (`page` when the page was
read, `search-summary` when only a search engine's summary was). The body lists the facts, one per
line, as the source states them.

**Maximum age: 30 days.** For each efficiency the Placement table needs, use the anchor files whose
`retrieved` date is within 30 days of today. When an efficiency has none, or all of its files are
older, run a fresh web search for it (anchors published within the last three months), then write
or overwrite that source's file with today's `retrieved` date and the query used; a source whose
new search finds nothing current is left as it is, and the report names it as stale. Prefer
reading the page over the search summary, and set `read: page` when you do. Commit the changed
anchor files with the report.

The same folder, with the same files and rule, lives in `submit.diyaccounting.co.uk`,
`spreadsheets.diyaccounting.co.uk` and `ledger.diyaccounting.co.uk`; a refresh in one is copied to
the other two in the same session.

## The suggested improvements

The report suggests; it opens no board row. Every loss in the "Room for improvement" table
gets one suggestion: what to change, in one line, and its value as the measured loss it would
remove (minutes, dollars, job-minutes, operator messages), in the unit the losses table used.
Rank the list by value, most impactful first; where two values are in different units, say which
ranks higher and why. Name any board row that already covers a suggestion. A loss whose remedy is
an action the operator has kept for themselves (a command that spends money, deletes, files, or
refreshes a credential) gets a suggestion about handling the block efficiently, never one that
pre-authorises the command. The operator picks which suggestions become rows.

## Write-back

Prettier the report alone (`npx prettier --write ../private.diyaccounting.co.uk/sessions/REPORT_SESSION_SUBMIT_<id>_<date>.md` from the repository; never reformat
`NEXT.md`) and keep the licence header comment the other reports carry. Commit the report and push it in the private repository (`git -C ../private.diyaccounting.co.uk add sessions/<file>`, commit, push), never left loose. Commit any anchor files it refreshed as a docs-only commit to `main` (a refreshed anchor file
is also copied to the other repository's `anchors/` and committed there), and push. Then say, in the
reply: the file name and the result line, and end the reply with the ranked suggestions and their
values as its last block, so the operator's choice sits where they stop reading.

## What the report is not

Not a transcript, not a log of tool calls, not a place for the session to grade itself in prose.
Figures, mechanisms, losses, suggestions. Where a figure could not be measured, the report says
"estimated" beside it and how; it never fills the gap with a confident number.
