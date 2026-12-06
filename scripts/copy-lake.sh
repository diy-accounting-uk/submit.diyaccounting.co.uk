#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

# @capability DATA-79 Copy the analytics lake into the lake account once
# - **Use when:** an environment's analytics lake bucket has moved to the lake account and the objects of the old bucket in the primary account must reach the new one, once.
# - **Does:** copy-lake.sh copies every object of the old lake bucket to the new one with `aws s3 sync`, compacted/ included, since no rule re-creates it. It counts the old bucket's objects before the copy and the new bucket's after it, and fails when the new count is lower. Then it writes `copy-lake/done` to the new bucket. A later run that finds that object, or finds no old bucket, copies nothing, so a second sync never puts an old snapshot or compaction state over a newer one.
# - **Run:** `scripts/copy-lake.sh <old-bucket> <new-bucket>`; called by the `copy lake` job of `deploy-environment.yml`
# - **Entry:** `scripts/copy-lake.sh`
# - **Files:** scripts/copy-lake.sh, app/unit-tests/scripts/copyLake.test.js, .github/workflows/deploy-environment.yml
# - **Keywords:** lake account, copy lake, s3 sync, one-time copy, analytics lake, done marker, object count
# @end-capability

#
# Usage: scripts/copy-lake.sh <old-bucket> <new-bucket>
#
# Needs credentials that can list and read the old bucket and list, read and write the new one.
# Works on bash 3.2.

set -euo pipefail

if [ $# -ne 2 ] || [ -z "$1" ] || [ -z "$2" ]; then
  echo "Usage: $0 <old-bucket> <new-bucket>" >&2
  exit 2
fi

OLD_BUCKET="$1"
NEW_BUCKET="$2"
DONE_KEY="copy-lake/done"

if [ "$OLD_BUCKET" = "$NEW_BUCKET" ]; then
  echo "The old and new bucket are the same (${OLD_BUCKET}); nothing to copy."
  exit 0
fi

# "present" or "absent" for a HEAD request; only S3's 404 is "absent". Any other failure (403,
# expired credentials, throttling) stops the script, because reading it as "absent" would skip the
# copy, let the writers move, and leave a later copy to put old objects over newer ones.
head_state() {
  local output
  if output="$(aws s3api "$@" 2>&1)"; then
    echo present
  elif grep -q '(404)' <<< "$output"; then
    echo absent
  else
    echo "aws s3api $* failed: ${output}" >&2
    return 1
  fi
}

# Assigned first, so that set -e stops the script when head_state fails.
DONE_STATE="$(head_state head-object --bucket "$NEW_BUCKET" --key "$DONE_KEY")"
if [ "$DONE_STATE" = present ]; then
  echo "s3://${NEW_BUCKET}/${DONE_KEY} exists: the lake was copied before; nothing to copy."
  exit 0
fi

OLD_BUCKET_STATE="$(head_state head-bucket --bucket "$OLD_BUCKET")"
if [ "$OLD_BUCKET_STATE" = absent ]; then
  echo "s3://${OLD_BUCKET} does not exist; nothing to copy."
  exit 0
fi

# The CLI follows every page of the listing and applies the query to all of them.
count_objects() {
  # shellcheck disable=SC2016 # the backticks are a JMESPath literal
  aws s3api list-objects-v2 --bucket "$1" --query 'length(Contents || `[]`)' --output text
}

OLD_COUNT="$(count_objects "$OLD_BUCKET")"
echo "s3://${OLD_BUCKET} holds ${OLD_COUNT} objects."

aws s3 sync "s3://${OLD_BUCKET}" "s3://${NEW_BUCKET}" --acl bucket-owner-full-control --only-show-errors

NEW_COUNT="$(count_objects "$NEW_BUCKET")"
echo "s3://${NEW_BUCKET} holds ${NEW_COUNT} objects after the copy."

if [ "$NEW_COUNT" -lt "$OLD_COUNT" ]; then
  echo "The new bucket holds fewer objects (${NEW_COUNT}) than the old one (${OLD_COUNT}); the copy is not complete." >&2
  exit 1
fi

MARKER="$(mktemp)"
trap 'rm -f "$MARKER"' EXIT
printf 'copied from s3://%s at %s: %s objects before, %s after\n' \
  "$OLD_BUCKET" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$OLD_COUNT" "$NEW_COUNT" > "$MARKER"
aws s3api put-object --bucket "$NEW_BUCKET" --key "$DONE_KEY" --body "$MARKER" \
  --acl bucket-owner-full-control > /dev/null
echo "Wrote s3://${NEW_BUCKET}/${DONE_KEY}."
