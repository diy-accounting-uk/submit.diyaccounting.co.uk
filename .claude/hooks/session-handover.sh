#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

# SessionStart hook (sources startup and clear). Reads the session handover file and checks each
# branch and board label it names against the repositories, then prints the result. Claude Code
# adds the output to the new session's context; the last line names the /handover skill, which
# does the judgement work. Read-only: it fetches nothing into a working tree and writes no file.
#
#   .claude/hooks/session-handover.sh [<handover file>]
#
# Bash 3.2 (macOS): no associative arrays, no mapfile, no ${var,,}.

set -u

SUBMIT_DIR="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
WORKSPACE_DIR="$(cd "$SUBMIT_DIR/.." && pwd)"
PRIVATE_DIR="$WORKSPACE_DIR/private.diyaccounting.co.uk"
SPREADSHEETS_DIR="$WORKSPACE_DIR/spreadsheets.diyaccounting.co.uk"
HANDOVER="${1:-$PRIVATE_DIR/sessions/HANDOVER_SUBMIT.md}"
NEXT_FILE="$SUBMIT_DIR/NEXT.md"

# The hook's stdin carries the session's JSON; nothing here needs it.
cat >/dev/null 2>&1 || true

# Runs a command with a time limit, so a slow network never holds the session start. macOS has no
# timeout(1); perl's alarm ends the command with SIGALRM when the limit passes.
bounded() {
  local seconds="$1"
  shift
  perl -e 'alarm shift; exec @ARGV' "$seconds" "$@"
}

echo "## Session handover check (SessionStart hook)"
echo

if [ ! -f "$HANDOVER" ]; then
  echo "No handover file at $HANDOVER. Nothing to take over."
  exit 0
fi

modified=$(stat -f '%Sm' -t '%Y-%m-%d %H:%M' "$HANDOVER" 2>/dev/null || date -r "$HANDOVER" '+%Y-%m-%d %H:%M')
written=$(grep -m1 '^Written ' "$HANDOVER" | cut -c1-160)
echo "- File: $HANDOVER"
echo "- Last modified: $modified (local time). ${written:-No Written line.}"

behind=""
if bounded 10 git -C "$PRIVATE_DIR" fetch -q origin main 2>/dev/null; then
  count=$(git -C "$PRIVATE_DIR" rev-list --count HEAD..origin/main -- sessions/HANDOVER_SUBMIT.md 2>/dev/null || echo 0)
  [ "$count" != "0" ] && behind="yes"
fi
if [ -n "$behind" ]; then
  echo "- The private repository's origin has a newer handover file: pull it before reading (git -C $PRIVATE_DIR pull --ff-only)."
fi

# Entries per numbered section: lines that start a list item or a paragraph under the heading.
echo "- Sections with entries:"
awk '
  /^## [0-9]+\./ { if (name != "") print "  - " name ": " count; name = $0; sub(/^## /, "", name); count = 0; next }
  name != "" && /^(- |[0-9]+\. |[A-Za-z*`])/ { count++ }
  END { if (name != "") print "  - " name ": " count }
' "$HANDOVER"

if grep -q '^\*\*COOL-DOWN is on since' "$NEXT_FILE" 2>/dev/null; then
  echo "- Cool-down: $(grep -m1 -o '^\*\*COOL-DOWN is on since [^*]*' "$NEXT_FILE" | sed 's/^\*\*//')"
else
  echo "- Cool-down: off (no marker in NEXT.md)."
fi

# Branches the file names, checked on origin in submit and spreadsheets, and against merged PRs.
branches=$(grep -o -E '(^|[^.A-Za-z0-9/])claude/[A-Za-z0-9._/-]*[A-Za-z0-9]' "$HANDOVER" | sed -E 's#^[^c]*claude/#claude/#' | sort -u)
if [ -n "$branches" ]; then
  submit_heads=$(bounded 15 git -C "$SUBMIT_DIR" ls-remote --heads origin 2>/dev/null | awk '{print $2}' | sed 's#^refs/heads/##')
  sheets_heads=""
  [ -d "$SPREADSHEETS_DIR/.git" ] && sheets_heads=$(bounded 15 git -C "$SPREADSHEETS_DIR" ls-remote --heads origin 2>/dev/null | awk '{print $2}' | sed 's#^refs/heads/##')
  merged=$(cd "$SUBMIT_DIR" && bounded 15 gh pr list --state merged --limit 300 --json headRefName --jq '.[].headRefName' 2>/dev/null)
  echo "- Branches named in the file:"
  for b in $branches; do
    grep -q -F -- "$b-*" "$HANDOVER" && continue
    where=""
    printf '%s\n' "$submit_heads" | grep -qx "$b" && where="submit origin"
    printf '%s\n' "$sheets_heads" | grep -qx "$b" && where="${where:+$where, }spreadsheets origin"
    if [ -z "$where" ] && git -C "$SUBMIT_DIR" show-ref --verify -q "refs/heads/$b"; then where="submit local only"; fi
    if [ -z "$where" ] && [ -d "$SPREADSHEETS_DIR/.git" ] && git -C "$SPREADSHEETS_DIR" show-ref --verify -q "refs/heads/$b"; then where="spreadsheets local only"; fi
    state="${where:-gone}"
    printf '%s\n' "$merged" | grep -qx "$b" && state="$state; PR merged"
    echo "  - $b: $state"
  done
fi

# Board labels the file names, checked against NEXT.md's open rows.
labels=$(grep -o -E '\b[A-Z]{2,6}[0-9]+[a-z]?\b' "$HANDOVER" | sort -u)
if [ -n "$labels" ] && [ -f "$NEXT_FILE" ]; then
  open=""
  closed=""
  past=$(git -C "$SUBMIT_DIR" log --since=90.days -p -- NEXT.md 2>/dev/null | grep -o -E '^[-+]- \[ \] \*\*[A-Z]{2,6}[0-9]+[a-z]?\.' | sed -E 's/.*[*][*]//; s/[.]$//' | sort -u)
  for l in $labels; do
    if grep -q -E "^- \[ \] \*\*$l\." "$NEXT_FILE"; then
      open="$open $l"
    elif printf '%s\n' "$past" | grep -qx "$l"; then
      closed="$closed $l"
    fi
  done
  echo "- Board labels still open on NEXT.md:${open:- none}"
  echo "- Board labels named in the file and no longer on NEXT.md:${closed:- none}"
fi

echo
echo "Run /handover first (the skill file is $SUBMIT_DIR/.claude/skills/handover/SKILL.md): it checks each item of the handover file for staleness, corrects or removes it, and does the file's first actions."
