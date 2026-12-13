#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited
#
# The cloud watcher for a collab-loop Monitor: one line per new or moved claude/* tip in the
# submit-cloud-<codename> and spreadsheets-cloud-<codename> work repositories, "<pool>-<codename>
# <branch> <sha9>". A repository whose read fails keeps its last snapshot, so a failed read reports
# nothing: a whole-pool snapshot let one failed read list every old branch of a repository again.
# Run from the submit checkout. Usage: .claude/skills/collab-loop/watch-cloud.sh
set -u
root=$(git rev-parse --show-toplevel) || exit 1
d=$(mktemp -d)
repos() {
  awk '!/^#/ && NF { print "sub", $1, "submit-cloud-" $1 }' "$root/.claude/skills/new-cloud-session/pool.txt"
  awk '!/^#/ && NF { print "ss", $1, "spreadsheets-cloud-" $1 }' "$root/.claude/skills/new-cloud-session/pool-spreadsheets.txt"
}
snap() {
  local out
  out=$(git ls-remote --exit-code "git@github.com:diy-accounting-uk/$1.git" 'refs/heads/claude/*' 2>/dev/null) || return 1
  printf '%s\n' "$out" | sed 's|refs/heads/||' | sort
}
repos | while read -r pool cn repo; do snap "$repo" > "$d/$repo" || rm -f "$d/$repo"; done
while true; do
  sleep 90
  repos | while read -r pool cn repo; do
    if snap "$repo" > "$d/$repo.new"; then
      # A repository with no snapshot yet (its first read failed) is stored, not reported.
      [ -f "$d/$repo" ] && comm -13 "$d/$repo" "$d/$repo.new" | awk -v p="$pool-$cn" '{ print p, $2, substr($1, 1, 9); fflush() }'
      mv "$d/$repo.new" "$d/$repo"
    fi
  done
done
