#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

# Keeps a cloud worker from waiting on a person (.claude/skills/collaborate/SKILL.md, "Never wait on a
# person"). It acts only in a cloud session whose origin is a work repository (submit-cloud-<codename>,
# spreadsheets-cloud-<codename>); in every other session it exits with no output. The same file is in the
# submit and the spreadsheets repository.
#
#   PermissionRequest  allows the two approved Bash commands (approved_command) and denies every other
#                      call that would show a prompt.
#   PreToolUse         denies AskUserQuestion, EnterPlanMode and a WrapUp that carries a question.
#   Stop               continues the turn when it ends on a question, or when a task of the queue
#                      has no done or not-done push and nothing runs in the background.

set -u

[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
repo=${CLAUDE_PROJECT_DIR:-.}
origin=$(git -C "$repo" remote get-url origin 2>/dev/null) || exit 0
[[ $origin =~ (submit|spreadsheets)-cloud-([a-z]+)(\.git)?/?$ ]] || exit 0
codename=${BASH_REMATCH[2]}

input=$(cat)
field() { printf '%s' "$input" | jq -r "$1 // empty"; }

yield="Push what you have with Collab-Status: not-done (or wip) and the question in the commit body, then take the next task of your queue."

deny_tool() {
  jq -n --arg r "$1" '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:$r}}'
  exit 0
}

# Continues the turn once for each distinct cause, so a cause that the worker cannot clear ends the turn.
continue_turn() {
  local seen
  seen="${TMPDIR:-/tmp}/cloud-worker-yield-$(field .session_id)"
  [ "$(cat "$seen" 2>/dev/null)" = "$1" ] && exit 0
  printf '%s' "$1" >"$seen"
  jq -n --arg r "$2" '{decision:"block",reason:$r}'
  exit 0
}

# The two commands that the operator approved for a worker, each as the whole command: the program, plain
# words, an output redirect to a file under /tmp, 2>&1 and a final &. Any other shell syntax (; && || |
# backtick $( ) newline, a variable, a glob, a quote, an input redirect) makes it another command. dockerd
# may not take an option that opens the daemon or changes who controls it, by flag or by a config file.
approved_command() {
  local command=$1 word='[A-Za-z0-9._/:=,-]+' arg
  local ending="( +>>? *(/tmp/$word))?( +2>&1)?( +&)?"
  local dockerd="^dockerd(( +$word)*)$ending\$"
  local sheet_host="^node +scripts/collabora-sheet-host\.js( +$word)*$ending\$"
  [[ $command != *..* ]] || return 1
  [[ $command =~ $sheet_host ]] && return 0
  [[ $command =~ $dockerd ]] || return 1
  for arg in ${BASH_REMATCH[1]}; do
    [[ $arg =~ ^-[A-Za-z]*[HG] || $arg =~ ^--(host|group|authorization-plugin|config-file)(=|$) ]] && return 1
  done
  return 0
}

# The tasks of .collab/<codename>.md on collab whose branch is missing or whose tip is not done or not-done.
open_tasks() {
  local row tip
  git -C "$repo" show "refs/remotes/origin/collab:.collab/$codename.md" 2>/dev/null |
    sed -n 's/^task:[[:space:]]*\([^[:space:]]*\).*/\1/p' | tr '[:upper:]' '[:lower:]' |
    while read -r row; do
      tip=$(git -C "$repo" log -1 --format=%B "refs/remotes/origin/claude/$codename-$row" -- 2>/dev/null)
      printf '%s\n' "$tip" | grep -qE '^Collab-Status: *(done|not-done) *$' || printf '%s ' "$row"
    done
}

case $(field .hook_event_name) in
  PermissionRequest)
    if [ "$(field .tool_name)" = Bash ] && approved_command "$(field .tool_input.command)"; then
      jq -n '{hookSpecificOutput:{hookEventName:"PermissionRequest",decision:{behavior:"allow"}}}'
      exit 0
    fi
    jq -n --arg m "No person answers prompts in this worker session. Do not retry this call, and do not get its result another way. When the task can go on without it, go on and name it in the report. When it cannot: $yield" \
      '{hookSpecificOutput:{hookEventName:"PermissionRequest",decision:{behavior:"deny",message:$m}}}'
    ;;
  PreToolUse)
    case $(field .tool_name) in
      AskUserQuestion) deny_tool "No person answers questions in this worker session. $yield" ;;
      EnterPlanMode) deny_tool "No person approves a plan in this worker session. Build the task by its brief." ;;
      WrapUp)
        [ -z "$(field .tool_input.ask)" ] ||
          deny_tool "No person answers questions in this worker session. $yield Call WrapUp with no ask and no actions."
        ;;
    esac
    ;;
  Stop)
    message=$(field .last_assistant_message)
    message=${message%"${message##*[![:space:]]}"}
    [[ $message != *\? ]] || continue_turn question "The turn ends on a question, and no person reads it. $yield"
    [ "$(field '[.background_tasks[]?, .session_crons[]?] | length')" = 0 ] || exit 0
    [[ $(git -C "$repo" rev-parse --abbrev-ref HEAD 2>/dev/null) == claude/$codename-* ]] || exit 0
    git -C "$repo" fetch -q origin "+refs/heads/collab:refs/remotes/origin/collab" \
      "+refs/heads/claude/$codename-*:refs/remotes/origin/claude/$codename-*" 2>/dev/null || exit 0
    open=$(open_tasks)
    [ -z "$open" ] ||
      continue_turn "tasks $open" "Your queue (.collab/$codename.md on collab) holds tasks with no done or not-done push: ${open% }. Finish the one you started, then take the next. When a decision, a permission or a credential is missing: $yield End the turn when each of these is pushed, also under another branch name."
    ;;
esac
exit 0
