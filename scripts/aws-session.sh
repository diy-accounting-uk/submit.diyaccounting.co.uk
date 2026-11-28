#!/usr/bin/env bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

# @capability DEV-69 Make the session's own one-hour ci AWS credentials
# - **Use when:** a session needs ci AWS access and has no SSO token, or its session profile has expired.
# - **Does:** aws-session.sh dispatches coordinator-credentials.yml on main with the coordinator's public key and waits for the run. It downloads the age ciphertext, decrypts it with the coordinator's private key, and writes the [diya-submit-ci-session] profile, with its expiration, to a credentials file of mode 600 outside ~/.aws. It prints the two export lines that select the profile. --check says whether the file exists and has not expired.
# - **Run:** `scripts/aws-session.sh`; `scripts/aws-session.sh --check`; `scripts/aws-session.sh --out <file> --key <public key>`
# - **Entry:** `scripts/aws-session.sh:main`
# - **Files:** scripts/aws-session.sh, .github/workflows/coordinator-credentials.yml
# - **Keywords:** aws session, session profile, coordinator credentials, temporary credentials, age, diya-submit-ci-session, no sso
# - **Related:** DEV-68
# @end-capability

# Makes one-hour ci credentials for this session through coordinator-credentials.yml.
#
#   scripts/aws-session.sh [--key <public key>] [--identity <private key>] [--out <credentials file>]
#   scripts/aws-session.sh --check [--out <credentials file>]
#
# Bash 3.2 (macOS): no associative arrays, no mapfile, no ${var,,}.

set -euo pipefail

REPOSITORY=diy-accounting-uk/submit.diyaccounting.co.uk
WORKFLOW=coordinator-credentials.yml
ARTIFACT=coordinator.aws.age
PROFILE=diya-submit-ci-session
WAIT_SECONDS=300
KEY=$HOME/.ssh/submit-collab-coordinator.pub
IDENTITY=""
TMP_ROOT=${TMPDIR:-/tmp}
OUT=${TMP_ROOT%/}/$PROFILE/credentials
CHECK=0
WORK=""

die() {
  echo "aws-session: $*" >&2
  exit 1
}

usage() {
  sed -n '17,18p' "${BASH_SOURCE[0]}" | sed 's/^# *//' >&2
  exit 2
}

cleanup() {
  if [ -n "$WORK" ]; then rm -rf "$WORK"; fi
}
trap cleanup EXIT

iso_to_epoch() {
  date -j -u -f '%Y-%m-%dT%H:%M:%SZ' "$1" +%s 2>/dev/null || date -u -d "$1" +%s
}

# The expiration the credentials file records, or nothing.
expiration_of() {
  sed -n 's/^expiration *= *//p' "$1" | head -1
}

check() {
  local expires
  if [ ! -f "$OUT" ]; then
    echo "missing: $OUT"
    return 1
  fi
  expires=$(expiration_of "$OUT")
  [ -n "$expires" ] || { echo "no expiration in $OUT"; return 1; }
  if [ "$(iso_to_epoch "$expires")" -le "$(date -u +%s)" ]; then
    echo "expired at $expires: $OUT"
    return 1
  fi
  echo "valid until $expires: $OUT"
}

# The id of the run of the workflow this script dispatched: the newest workflow_dispatch run on main
# created at or after the dispatch.
find_run() {
  local since=$1 id
  for _ in $(seq 1 24); do
    id=$(gh run list --repo "$REPOSITORY" --workflow "$WORKFLOW" --branch main --event workflow_dispatch --limit 10 \
      --json databaseId,createdAt --jq "[.[] | select(.createdAt >= \"$since\")] | sort_by(.createdAt) | last | .databaseId // empty")
    if [ -n "$id" ]; then
      echo "$id"
      return 0
    fi
    sleep 5
  done
  die "no $WORKFLOW run appeared on main within 120 seconds"
}

wait_for_run() {
  local id=$1 waited=0 status conclusion
  while :; do
    status=$(gh run view "$id" --repo "$REPOSITORY" --json status --jq .status)
    if [ "$status" = completed ]; then
      conclusion=$(gh run view "$id" --repo "$REPOSITORY" --json conclusion --jq .conclusion)
      [ "$conclusion" = success ] || die "run $id ended $conclusion: gh run view $id --repo $REPOSITORY --log-failed"
      return 0
    fi
    [ "$waited" -lt "$WAIT_SECONDS" ] || die "run $id did not finish within $WAIT_SECONDS seconds"
    sleep 10
    waited=$((waited + 10))
  done
}

main() {
  while [ $# -gt 0 ]; do
    case $1 in
      --key) KEY=${2:?--key needs a public key file}; shift 2 ;;
      --identity) IDENTITY=${2:?--identity needs a private key file}; shift 2 ;;
      --out) OUT=${2:?--out needs a file}; shift 2 ;;
      --check) CHECK=1; shift ;;
      -h | --help) usage ;;
      *) usage ;;
    esac
  done
  if [ "$CHECK" = 1 ]; then
    check
    return
  fi

  IDENTITY=${IDENTITY:-${KEY%.pub}}
  [ -f "$KEY" ] || die "no public key at $KEY"
  [ -f "$IDENTITY" ] || die "no private key at $IDENTITY"
  case $OUT in
    "$HOME/.aws/"*) die "the session profile never goes into ~/.aws; choose another --out" ;;
  esac
  local tool
  for tool in gh age; do
    command -v "$tool" >/dev/null || die "$tool is not installed"
  done

  local since id public_key
  public_key=$(head -1 "$KEY")
  since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  gh workflow run "$WORKFLOW" --repo "$REPOSITORY" --ref main -f "public_key=$public_key" >/dev/null
  id=$(find_run "$since")
  echo "run: https://github.com/$REPOSITORY/actions/runs/$id" >&2
  wait_for_run "$id"

  WORK=$(mktemp -d)
  gh run download "$id" --repo "$REPOSITORY" -n "$ARTIFACT" -D "$WORK"
  [ "$(head -c 21 "$WORK/$ARTIFACT")" = "age-encryption.org/v1" ] || die "the artifact of run $id is not an age file"

  # The plain text is written to the target file only, created with mode 600.
  mkdir -p "$(dirname "$OUT")"
  chmod 700 "$(dirname "$OUT")"
  (
    umask 077
    age -d -i "$IDENTITY" -o "$OUT" "$WORK/$ARTIFACT"
  )
  chmod 600 "$OUT"
  grep -qx "\[$PROFILE\]" "$OUT" || die "$OUT holds no [$PROFILE] profile"
  echo "credentials: $OUT, expires $(expiration_of "$OUT")" >&2
  printf 'export AWS_SHARED_CREDENTIALS_FILE=%q\n' "$OUT"
  printf 'export AWS_PROFILE=%s\n' "$PROFILE"
}

main "$@"
