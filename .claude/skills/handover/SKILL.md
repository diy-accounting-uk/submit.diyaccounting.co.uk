---
name: handover
description: Take over the session handover file at the start of a session. Check each item of ../private.diyaccounting.co.uk/sessions/HANDOVER_SUBMIT.md against evidence, correct or remove what is stale, do its first actions, and delete each part taken over. The SessionStart hook runs its fixed checks on a new `claude` and after `/clear` and asks for this skill; invoke as `/handover`.
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability DEV-70 Take over the session handover file
- **Use when:** a session starts with `claude` or after `/clear`, and the SessionStart hook reports a handover file; or the operator says take over, resume, or read the handover.
- **Does:** handover reads the handover file and the hook's report, checks each item in the file against evidence, corrects or removes the stale ones, does the file's first actions, and deletes each part it has taken over, in one commit in the private repository.
- **Run:** `/handover`
- **Entry:** `.claude/skills/handover/SKILL.md`
- **Files:** .claude/skills/handover/SKILL.md, .claude/hooks/session-handover.sh, .claude/settings.json
- **Keywords:** handover, session start, sessionstart hook, clear, resume, staleness, take over, first actions
- **Related:** DEV-62
@end-capability -->

# handover

`/clear-ready` writes the handover file; this skill reads it. The file is
`../private.diyaccounting.co.uk/sessions/HANDOVER_SUBMIT.md`, and holds only what was live when it
was written: running work, batches, operator steps, script paths and the first actions. Some of it
is stale by the time a new session reads it. This skill finds which parts.

## 1. Read

1. Pull the private repository when the hook said its origin has a newer file:
   `git -C ../private.diyaccounting.co.uk pull --ff-only`.
2. Read the hook's report in the session's context. If it is not there (the session started some
   other way), run `.claude/hooks/session-handover.sh` and read its output.
3. Read the handover file in full, then `NEXT.md` in full, and each `PLAN_*.md` the file names.
4. Read the inboxes (`~/.claude/inboxes/submit.md`, `~/.claude/inboxes/diyaccounting.md`, the
   workspace `INBOX.md`) and act on each `[unread]` block.

## 2. Check each item

Name the evidence for each item. Never mark an item current from memory or from the file's own
words.

| Section | Item | Evidence |
|---|---|---|
| 1. Running | A background command, Monitor, sub-agent or wakeup | It ended with the old process. Read its log and done-marker; when it finished, take its result; when it did not, start it again with the command the entry gives, if the work is still wanted |
| 2. Batches | A branch | The hook's line for it (on origin, local only, gone, PR merged); `git log --oneline -1 <branch>` against the tip the file names |
| 2. Batches | A PR or a run | `gh pr view <n> --json state,mergeStateStatus`; `gh run view <id> --json status,conclusion` |
| 2. Batches | A wave set's state | The plan's Status section and wave state lines |
| 3. Operator steps | A step | Its row on `NEXT.md` (the hook lists labels still open and those gone); the mail mirror (`corpus-loom` search) or the repository for a sign it is done |
| 4. Scripts | A path | `[ -e <path> ]`; a scratchpad path from an old session is gone, so use the copy under `target/` the file names |
| 5. First actions | An action | Whether a commit, a board row or a run since the file was written has already done it |

Each item then has one result:

- **Current**: leave it, and act on it as section 3 says.
- **Stale**: the branch merged, the run ended, the step is done, the path is gone. Remove the item.
- **Corrected**: the item holds, but a fact in it changed (a new tip, a new run id, a moved file).
  Rewrite the item with the new fact.

## 3. Take over

1. Do the first actions of section 5, in order, each against the rules they name (cool-down,
   approvals, the credential order).
2. A running item from section 1 that is still wanted: start it again in this session, and keep
   its label.
3. A batch from section 2: carry on with its next step, as the plan and `NEXT.md` say.
4. An operator step from section 3 that is still open: print it in this session's first reply with
   its URL or its command, the way `/unblock` prints it.

## 4. Write back

1. Delete from the handover file each part this session has taken over, and each stale item.
   Rewrite each corrected item. Leave a section heading with nothing under it empty.
2. Commit the file in the private repository with a message that lists what was taken over, what
   was stale and what was corrected, then push it as its own command
   (`git -C ../private.diyaccounting.co.uk push origin main`).
3. A `NEXT.md` row whose state the check changed: write it back, run
   `npx vitest run app/unit-tests/nextShape.test.js`, commit, and push to `main` as its own command.

## Output

One line first: the count of items taken over, removed and corrected. Then, one line each:

1. Taken over, with the evidence.
2. Removed as stale, with the evidence.
3. Corrected, with the old fact and the new.
4. The operator steps still open, each in full.

Say nothing about a section with nothing in it.
