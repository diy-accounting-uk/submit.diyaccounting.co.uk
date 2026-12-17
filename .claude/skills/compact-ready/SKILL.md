---
name: compact-ready
description: Say whether now is a good time for a compaction and make it true. Land or commit every agent's and worktree's work, write NEXT.md and chat decisions to files, keep monitors, then answer yes or not yet (ready now, never conditional) and print the /compact line with what the summary must keep. Runs after every verified merge and at the end of every /board render. Invoke when the operator asks "can I compact", "compact ready", or whether the session is ready for a compaction.
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# compact-ready

Answer "is now a good time for compaction?" and make it true. A compaction keeps a summary and
drops the rest, so everything a later turn needs must sit in a commit, `NEXT.md`, a plan file or
the summary text before `/compact` runs. Invoke as `/compact-ready`; `/auto-merge` runs it after
every verified merge, and `/board` at the end of every render. `/clear-ready` answers the same
question for `/clear` and for a restart of Claude Code.

## 1. Gather

Read, do not recall:

```bash
git status --short                                  # main checkout
git worktree list
for w in $(git worktree list --porcelain | awk '/^worktree /{print $2}'); do
  echo "== $w"; git -C "$w" status --short; git -C "$w" log --oneline -1
done
gh pr list --state open --json number,headRefName,mergeStateStatus
gh run list --limit 15 --json workflowName,status,headBranch,databaseId \
  --jq '.[]|select(.status!="completed")'
```

Also list this session's running sub-agents, Monitors and background commands, by their labels.

## 2. Settle each item

| Found | Action before compaction |
|---|---|
| A sub-agent mid-edit | Wait for its report, or `SendMessage` it to commit what it has and report; never compact over uncommitted agent work |
| A sub-agent that reported, work not landed | Land it: `git status --short` in its worktree, cherry-pick or copy its own files onto the batch, one commit per row, content proof (`git diff <agent-branch> <batch> -- <files>` empty) |
| Uncommitted changes in a batch worktree or the main checkout | Commit them (own files only) or name them in the summary as deliberately left |
| A `NEXT.md` row whose state changed this session | Write it back: move it to its section, update its remainder, run `npx vitest run app/unit-tests/nextShape.test.js`, commit, push to `main` as its own command |
| A decision or fact the operator gave in chat | Write it into its `NEXT.md` row, plan file or memory now |
| A merge in progress (`/auto-merge` between gate and verify) | Finish it first |
| A push waiting on a deploy | Leave it waiting; name the branch, the commit and the run it waits on in the summary |
| A Monitor or background command | Keep it: notifications still arrive after a compaction. Name each in the summary with what to do on its events |

## 3. Answer

Settle every item in section 2 first, then gather again. The answer describes the state at the
moment it is printed, never a state expected later.

One line first: `yes` or `not yet: <what is still open>`. No other answer exists. A conditional
answer ("yes after <action>", "yes once the agent commits") is `not yet`. When an action would make
it `yes`, do the action, gather again, and answer from that result.

`not yet` has exactly two causes, and nothing else earns it:

1. A sub-agent is mid-edit and its work is not committed.
2. A merge is between its gates and its verification.

Everything else is `yes`, with the item named in the summary. That includes a PR in CI, a deploy
running, a push waiting for a deploy, a scheduled or nightly run, an operator's pending yes, a
Monitor or background command, and a sub-agent that has committed but not yet reported. Each of
these goes on waiting unaided, and its notification arrives after the compaction. Waiting for them
before compacting only delays the compaction; it protects nothing. Before writing `not yet`, name
which of the two causes applies; if neither does, the answer is `yes`.

With `not yet`, print no `/compact` line. The operator runs what is printed, so a line printed
before the state is ready compacts over the uncommitted work it was meant to wait for. Run
`/compact-ready` again when the cause clears.

Then the list the summary must keep, because it lives only in this conversation:

1. What is running: each agent, Monitor and background command, and what to do when it reports.
2. The batch's next steps: branch, worktree, the commits on it, what verifies it, the PR.
3. Operator decisions from this session not yet in a file.
4. Operator commands handed over and not yet run, in full with the `!` prefix.

Keep only what the operator asked for or decided, and the facts of the work. Never list a question or
a suggestion that the session raised itself: the next context reads it as a decision that
the operator owes.

Only when the answer is `yes`, print one line, `/compact ` followed by the list, in a fenced block,
so the operator runs it as typed; the built-in `/compact` is the operator's to run.
