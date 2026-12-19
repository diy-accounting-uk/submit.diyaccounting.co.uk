#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

# The copy and restore legs of restore-drill.yml's restore-drill job. The job runs them in two rounds:
# the erasure record first, so that its latest erasure is known, then the data tables, each from the
# newest recovery point older than that erasure. A restore of old data with the newest record is the
# case that the second deletion exists for.
#
# Usage:
#   scripts/restore-drill.sh copy <short table name>...
#       copies each prod table's newest completed recovery point from the cross-account vault into
#       ci's vault (run as the backup account)
#   scripts/restore-drill.sh copy-before <latest erasure ISO time, or ""> <short table name>...
#       the same, from the newest point older than the latest erasure; with no erasure, or no point
#       older than it, from the newest point, and the copies file says which
#   scripts/restore-drill.sh choose <latest erasure ISO time, or ""> <source table ARN>
#       prints the chosen recovery point as JSON, a tab and the reason for the choice
#   scripts/restore-drill.sh restore <short table name>...
#       restores each copied recovery point into ci as ci-restore-<name> (run as ci)
#
# Files: /tmp/restore-drill-copies.tsv (table, status, recovery point ARN, bytes, seconds, point time,
# choice), /tmp/restore-drill-copied-recovery-points.txt, /tmp/restore-drill-results.tsv and
# /tmp/restore-drill-created-tables.txt. Each command appends; the job empties them once.
#
# Environment: AWS_REGION, BACKUP_ACCOUNT_ID, CI_ACCOUNT_ID, PROD_ACCOUNT_ID, CROSS_ACCOUNT_VAULT_NAME,
# CI_PRIMARY_VAULT_NAME, and RESTORE_ROLE_ARN for restore.

set -uo pipefail

# Seconds since the epoch of an AWS Backup time (2026-12-01T02:05:12.345000+00:00) or an ISO time.
JQ_EPOCH='def epoch: sub("\\.[0-9]+"; "") | sub("(\\+00:00|Z)$"; "Z") | fromdateiso8601;'

choose_point() {
  local LATEST="$1" SOURCE_TABLE_ARN="$2" POINTS NEWEST BEFORE
  POINTS=$(aws backup list-recovery-points-by-backup-vault \
    --backup-vault-name "${CROSS_ACCOUNT_VAULT_NAME}" \
    --region "${AWS_REGION}" --output json) || return 1
  NEWEST=$(jq -c --arg arn "$SOURCE_TABLE_ARN" \
    '[.RecoveryPoints[] | select(.Status == "COMPLETED" and .ResourceArn == $arn)] | sort_by(.CreationDate) | last // empty' <<<"$POINTS")
  [ -n "$NEWEST" ] || return 1
  if [ -z "$LATEST" ]; then
    printf '%s\tnewest point: the erasure record holds no erasure\n' "$NEWEST"
    return 0
  fi
  local LATEST_EPOCH
  # BSD date has no -d, so jq reads the time by the same rule as the points' CreationDate.
  LATEST_EPOCH=$(jq -rn --arg t "$LATEST" "$JQ_EPOCH"' $t | epoch') || return 1
  BEFORE=$(jq -c --arg arn "$SOURCE_TABLE_ARN" --argjson latest "$LATEST_EPOCH" "$JQ_EPOCH"'
    [.RecoveryPoints[] | select(.Status == "COMPLETED" and .ResourceArn == $arn and (.CreationDate | epoch) < $latest)]
    | sort_by(.CreationDate) | last // empty' <<<"$POINTS")
  if [ -n "$BEFORE" ]; then
    printf '%s\tnewest point before the latest erasure\n' "$BEFORE"
  else
    printf '%s\tnewest point: the vault holds no point older than the latest erasure\n' "$NEWEST"
  fi
}

copy_table() {
  local SHORT_NAME="$1" MODE="$2" LATEST="$3"
  local SOURCE_TABLE="prod-env-${SHORT_NAME}"
  local SOURCE_TABLE_ARN="arn:aws:dynamodb:${AWS_REGION}:${PROD_ACCOUNT_ID}:table/${SOURCE_TABLE}"
  local COPY_ROLE_ARN="arn:aws:iam::${BACKUP_ACCOUNT_ID}:role/backup-copy-role"
  local DESTINATION_VAULT_ARN="arn:aws:backup:${AWS_REGION}:${CI_ACCOUNT_ID}:backup-vault:${CI_PRIMARY_VAULT_NAME}"
  local START_TS
  START_TS=$(date +%s)

  echo "=== ${SOURCE_TABLE}: copying into ${CI_PRIMARY_VAULT_NAME} ==="

  local CHOSEN RP CHOICE
  if [ "$MODE" = "newest" ]; then
    CHOSEN=$(choose_point "" "$SOURCE_TABLE_ARN") && CHOSEN="$(cut -f1 <<<"$CHOSEN")"$'\t'"newest point"
  else
    CHOSEN=$(choose_point "$LATEST" "$SOURCE_TABLE_ARN")
  fi
  if [ -z "${CHOSEN:-}" ]; then
    echo "FAIL: could not find a completed recovery point for ${SOURCE_TABLE} in ${CROSS_ACCOUNT_VAULT_NAME}."
    printf '%s\tno-recovery-point\t-\t-\t%s\n' "$SOURCE_TABLE" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-copies.tsv
    return 1
  fi
  RP=$(cut -f1 <<<"$CHOSEN")
  CHOICE=$(cut -f2 <<<"$CHOSEN")

  local RP_ARN BACKUP_SIZE_BYTES RP_CREATED_AT
  RP_ARN=$(jq -r '.RecoveryPointArn' <<<"$RP")
  BACKUP_SIZE_BYTES=$(jq -r '.BackupSizeInBytes // 0' <<<"$RP")
  RP_CREATED_AT=$(jq -r '.CreationDate' <<<"$RP")
  echo "Recovery point: $RP_ARN ($BACKUP_SIZE_BYTES bytes, taken $RP_CREATED_AT; $CHOICE)"

  local COPY_JOB_ID
  if ! COPY_JOB_ID=$(aws backup start-copy-job \
    --recovery-point-arn "$RP_ARN" \
    --source-backup-vault-name "${CROSS_ACCOUNT_VAULT_NAME}" \
    --destination-backup-vault-arn "$DESTINATION_VAULT_ARN" \
    --iam-role-arn "$COPY_ROLE_ARN" \
    --region "${AWS_REGION}" \
    --query CopyJobId --output text 2>&1); then
    echo "FAIL: could not start the copy job for ${SOURCE_TABLE}."
    echo "$COPY_JOB_ID"
    printf '%s\tstart-copy-failed\t-\t%s\t%s\n' "$SOURCE_TABLE" "$BACKUP_SIZE_BYTES" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-copies.tsv
    return 1
  fi
  echo "Copy job: $COPY_JOB_ID"

  local STATE="RUNNING" ATTEMPT=0
  while [ "$ATTEMPT" -lt 40 ]; do
    STATE=$(aws backup describe-copy-job --copy-job-id "$COPY_JOB_ID" \
      --region "${AWS_REGION}" --query CopyJob.State --output text 2>/dev/null || echo "UNKNOWN")
    echo "$(date -u +%H:%M:%S) copy job $COPY_JOB_ID: $STATE"
    case "$STATE" in
      COMPLETED) break ;;
      FAILED | PARTIAL)
        aws backup describe-copy-job --copy-job-id "$COPY_JOB_ID" --region "${AWS_REGION}" --output json
        printf '%s\tcopy-%s\t-\t%s\t%s\n' "$SOURCE_TABLE" "$STATE" "$BACKUP_SIZE_BYTES" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-copies.tsv
        return 1
        ;;
    esac
    sleep 30
    ATTEMPT=$((ATTEMPT + 1))
  done
  if [ "$STATE" != "COMPLETED" ]; then
    echo "FAIL: copy job $COPY_JOB_ID did not finish within 20 minutes."
    printf '%s\ttimed-out\t-\t%s\t%s\n' "$SOURCE_TABLE" "$BACKUP_SIZE_BYTES" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-copies.tsv
    return 1
  fi

  local DEST_RP_ARN
  DEST_RP_ARN=$(aws backup describe-copy-job --copy-job-id "$COPY_JOB_ID" \
    --region "${AWS_REGION}" --query CopyJob.DestinationRecoveryPointArn --output text)
  echo "Copied into ${DEST_RP_ARN}"
  echo "$DEST_RP_ARN" >>/tmp/restore-drill-copied-recovery-points.txt

  printf '%s\tcopied\t%s\t%s\t%s\t%s\t%s\n' "$SOURCE_TABLE" "$DEST_RP_ARN" "$BACKUP_SIZE_BYTES" "$(($(date +%s) - START_TS))" "$RP_CREATED_AT" "$CHOICE" >>/tmp/restore-drill-copies.tsv
  return 0
}

restore_table() {
  local SHORT_NAME="$1"
  local SOURCE_TABLE="prod-env-${SHORT_NAME}"
  local TARGET_TABLE="ci-restore-${SHORT_NAME}"
  local START_TS
  START_TS=$(date +%s)

  echo "=== ${SOURCE_TABLE} -> ${TARGET_TABLE} ==="

  local COPY_ROW
  COPY_ROW=$(awk -F'\t' -v t="$SOURCE_TABLE" '$1 == t { print }' /tmp/restore-drill-copies.tsv | tail -1)
  if [ -z "$COPY_ROW" ] || [ "$(cut -f2 <<<"$COPY_ROW")" != "copied" ]; then
    echo "FAIL: no successful copy for ${SOURCE_TABLE}, skipping restore."
    printf '%s\tno-copy\t-\t-\t-\t%s\n' "$SOURCE_TABLE" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-results.tsv
    return 1
  fi
  local RP_ARN BACKUP_SIZE_BYTES
  RP_ARN=$(cut -f3 <<<"$COPY_ROW")
  BACKUP_SIZE_BYTES=$(cut -f4 <<<"$COPY_ROW")

  local META
  if ! META=$(aws backup get-recovery-point-restore-metadata \
    --backup-vault-name "${CI_PRIMARY_VAULT_NAME}" \
    --recovery-point-arn "$RP_ARN" \
    --region "${AWS_REGION}" \
    --query RestoreMetadata --output json 2>&1); then
    echo "FAIL: could not read restore metadata for $RP_ARN."
    echo "$META"
    printf '%s\tmetadata-failed\t-\t-\t%s\t%s\n' "$SOURCE_TABLE" "$BACKUP_SIZE_BYTES" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-results.tsv
    return 1
  fi
  META=$(jq --arg t "$TARGET_TABLE" '.targetTableName = $t' <<<"$META")

  local JOB_ID
  if ! JOB_ID=$(aws backup start-restore-job \
    --recovery-point-arn "$RP_ARN" \
    --iam-role-arn "$RESTORE_ROLE_ARN" \
    --resource-type DynamoDB \
    --metadata "$META" \
    --region "${AWS_REGION}" \
    --query RestoreJobId --output text 2>&1); then
    echo "FAIL: could not start the restore job for ${TARGET_TABLE}."
    echo "$JOB_ID"
    printf '%s\tstart-failed\t-\t-\t%s\t%s\n' "$SOURCE_TABLE" "$BACKUP_SIZE_BYTES" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-results.tsv
    return 1
  fi
  echo "Restore job: $JOB_ID"
  echo "$TARGET_TABLE" >>/tmp/restore-drill-created-tables.txt

  local STATUS="RUNNING" ATTEMPT=0
  while [ "$ATTEMPT" -lt 40 ]; do
    STATUS=$(aws backup describe-restore-job --restore-job-id "$JOB_ID" \
      --region "${AWS_REGION}" --query Status --output text 2>/dev/null || echo "UNKNOWN")
    echo "$(date -u +%H:%M:%S) restore job $JOB_ID: $STATUS"
    case "$STATUS" in
      COMPLETED) break ;;
      FAILED | ABORTED)
        aws backup describe-restore-job --restore-job-id "$JOB_ID" --region "${AWS_REGION}" --output json
        printf '%s\trestore-%s\t-\t-\t%s\t%s\n' "$SOURCE_TABLE" "$STATUS" "$BACKUP_SIZE_BYTES" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-results.tsv
        return 1
        ;;
    esac
    sleep 30
    ATTEMPT=$((ATTEMPT + 1))
  done
  if [ "$STATUS" != "COMPLETED" ]; then
    echo "FAIL: restore job $JOB_ID did not finish within 20 minutes."
    printf '%s\ttimed-out\t-\t-\t%s\t%s\n' "$SOURCE_TABLE" "$BACKUP_SIZE_BYTES" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-results.tsv
    return 1
  fi

  local TABLE_STATE
  TABLE_STATE=$(aws dynamodb describe-table --table-name "$TARGET_TABLE" \
    --region "${AWS_REGION}" --query 'Table.TableStatus' --output text 2>/dev/null || echo "MISSING")
  if [ "$TABLE_STATE" != "ACTIVE" ]; then
    echo "FAIL: restored table ${TARGET_TABLE} is ${TABLE_STATE}, not ACTIVE."
    printf '%s\ttable-%s\t-\t-\t%s\t%s\n' "$SOURCE_TABLE" "$TABLE_STATE" "$BACKUP_SIZE_BYTES" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-results.tsv
    return 1
  fi

  local RESTORED_ITEMS
  RESTORED_ITEMS=$(aws dynamodb scan --table-name "$TARGET_TABLE" --select COUNT \
    --region "${AWS_REGION}" --query Count --output text | awk '{ total += $1 } END { print total + 0 }')
  echo "Restored ${TARGET_TABLE}: ${RESTORED_ITEMS} items (recovery point held ${BACKUP_SIZE_BYTES} bytes)"

  # DynamoDB recovery points carry a byte size, not an item count, so the check available here
  # is: a recovery point that held real data must not restore empty.
  if [ "$RESTORED_ITEMS" -eq 0 ] && [ "$BACKUP_SIZE_BYTES" -gt 0 ]; then
    echo "FAIL: restored table is empty but its recovery point held ${BACKUP_SIZE_BYTES} bytes."
    printf '%s\tempty-restore\t%s\t-\t%s\t%s\n' "$SOURCE_TABLE" "$RESTORED_ITEMS" "$BACKUP_SIZE_BYTES" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-results.tsv
    return 1
  fi

  local SALT_NOTE="-"
  if [ "$SHORT_NAME" = "bundles" ]; then
    local SALT_ITEM
    SALT_ITEM=$(aws dynamodb get-item --table-name "$TARGET_TABLE" \
      --key '{"hashedSub": {"S": "system#canary"}, "bundleId": {"S": "salt-health-check"}}' \
      --region "${AWS_REGION}" --output json 2>/dev/null || echo "")
    if [ -n "$SALT_ITEM" ] && jq -e '.Item' >/dev/null 2>&1 <<<"$SALT_ITEM"; then
      SALT_NOTE="salt backup item present"
    else
      SALT_NOTE="salt backup item not present"
    fi
    echo "Salt backup check (system#canary/salt-health-check): $SALT_NOTE"
  fi

  printf '%s\tpass\t%s\t%s\t%s\t%s\n' "$SOURCE_TABLE" "$RESTORED_ITEMS" "$SALT_NOTE" "$BACKUP_SIZE_BYTES" "$(($(date +%s) - START_TS))" >>/tmp/restore-drill-results.tsv
  return 0
}

COMMAND="${1:-}"
shift || true
STATUS=0
case "$COMMAND" in
  copy)
    for TABLE in "$@"; do copy_table "$TABLE" newest "" || STATUS=1; done
    ;;
  copy-before)
    LATEST="${1:-}"
    shift || true
    for TABLE in "$@"; do copy_table "$TABLE" before "$LATEST" || STATUS=1; done
    ;;
  choose)
    choose_point "${1:-}" "${2:-}" || STATUS=1
    ;;
  restore)
    for TABLE in "$@"; do restore_table "$TABLE" || STATUS=1; done
    ;;
  *)
    echo "Usage: scripts/restore-drill.sh copy|copy-before|choose|restore ..." >&2
    exit 2
    ;;
esac
exit "$STATUS"
