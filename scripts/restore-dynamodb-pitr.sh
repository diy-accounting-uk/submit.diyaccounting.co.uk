#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

# @capability OPS-50 Drill and test PITR database restoration
# - **Use when:** a PITR restore procedure must be drilled or tested against a real table.
# - **Does:** restore-dynamodb-pitr.sh restores a DynamoDB table to a point in time, or to a target table. restore-drill.yml runs monthly or on demand: it restores one table from the prod account vault in prod, and restores the critical prod tables into ci from the cross-account vault. The script waits, up to 10 minutes, until the table's latest restorable time has passed the restore time, and refuses a time in the future. Before the restored table is renamed into place, it deletes again the data of anyone erased after the restore time, from the erasure record (erasures-since.js, delete-user-data.js --restored-table); the drill restores the erasure record with the tables and deletes again from each restored table the same way, naming in its summary how many people it erased again.
# - **Run:** `gh workflow run restore-drill.yml -f table-name=<table>`; `./scripts/restore-dynamodb-pitr.sh <table-name> <restore-datetime> [target-table-name]`
# - **Entry:** `scripts/restore-dynamodb-pitr.sh`
# - **Files:** .github/workflows/restore-drill.yml, scripts/restore-dynamodb-pitr.sh, scripts/erasures-since.js, ../private.diyaccounting.co.uk/engineering/submit/archive/_developers/RESTORE_DRILL.md
# - **Keywords:** pitr restore, restore drill, point in time recovery, dynamodb restore, cross-account backup
# - **Related:** OPS-49
# @end-capability

#
# Restore DynamoDB table using Point-in-Time Recovery
#
# Use this for quick recovery from accidental data deletion.
#
# See BACKUP_STRATEGY_PLAN.md for full architecture documentation.

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# --no-erasure-record restores even when the erasure record began after the restore time or does
# not exist; erasures-since.js then warns who is not erased again and for which time range.
NO_ERASURE_RECORD=""
POSITIONAL=()
for ARG in "$@"; do
    if [ "$ARG" = "--no-erasure-record" ]; then
        NO_ERASURE_RECORD="--no-erasure-record"
    else
        POSITIONAL+=("$ARG")
    fi
done
TABLE_NAME="${POSITIONAL[0]:-}"
RESTORE_DATETIME="${POSITIONAL[1]:-}"
TARGET_TABLE="${POSITIONAL[2]:-${TABLE_NAME}-restored}"

if [ -z "$TABLE_NAME" ] || [ -z "$RESTORE_DATETIME" ]; then
    echo "Usage: $0 [--no-erasure-record] <table-name> <restore-datetime> [target-table-name]"
    echo ""
    echo "--no-erasure-record  restore even when the erasure record cannot name everyone erased since the"
    echo "                     restore time; a warning names who is not erased again and the time range"
    echo ""
    echo "Example: $0 prod-submit-receipts '2026-01-08T12:00:00Z'"
    exit 1
fi

echo "Restoring $TABLE_NAME to $TARGET_TABLE at $RESTORE_DATETIME..."

# Check PITR status
PITR_STATUS=$(aws dynamodb describe-continuous-backups \
    --table-name "$TABLE_NAME" \
    --query 'ContinuousBackupsDescription.PointInTimeRecoveryDescription.PointInTimeRecoveryStatus' \
    --output text)

if [ "$PITR_STATUS" != "ENABLED" ]; then
    echo "ERROR: PITR is not enabled on $TABLE_NAME"
    exit 1
fi

# Get earliest restore time
EARLIEST=$(aws dynamodb describe-continuous-backups \
    --table-name "$TABLE_NAME" \
    --query 'ContinuousBackupsDescription.PointInTimeRecoveryDescription.EarliestRestorableDateTime' \
    --output text)

echo "Earliest restorable time: $EARLIEST"
echo "Requested restore time:   $RESTORE_DATETIME"

# Seconds since the epoch of an ISO time in any offset, or nothing when it is not a time.
epoch_of() {
    node -e 'const t = Date.parse(process.argv[1]); if (Number.isNaN(t)) process.exit(1); console.log(Math.floor(t / 1000))' "$1"
}

RESTORE_EPOCH=$(epoch_of "$RESTORE_DATETIME") || {
    echo "ERROR: the restore time $RESTORE_DATETIME is not a time"
    exit 1
}
if [ "$RESTORE_EPOCH" -gt "$(date -u +%s)" ]; then
    echo "ERROR: the restore time $RESTORE_DATETIME is in the future; give a time that has passed"
    exit 1
fi

# The latest restorable time trails now by about five minutes, and a restore to a time after it
# fails, so a restore to a recent time waits for it: every 30 seconds, for at most 10 minutes.
WAIT_POLLS=20
POLL=0
while true; do
    LATEST=$(aws dynamodb describe-continuous-backups \
        --table-name "$TABLE_NAME" \
        --query 'ContinuousBackupsDescription.PointInTimeRecoveryDescription.LatestRestorableDateTime' \
        --output text)
    LATEST_EPOCH=$(epoch_of "$LATEST") || LATEST_EPOCH=0
    [ "$LATEST_EPOCH" -ge "$RESTORE_EPOCH" ] && break
    if [ "$POLL" -ge "$WAIT_POLLS" ]; then
        echo "ERROR: the latest restorable time of $TABLE_NAME is still $LATEST, before $RESTORE_DATETIME, after 10 minutes"
        exit 1
    fi
    echo "Latest restorable time $LATEST is before $RESTORE_DATETIME; waiting 30 seconds"
    sleep "${RESTORE_WAIT_POLL_SECONDS:-30}"
    POLL=$((POLL + 1))
done
echo "Latest restorable time:   $LATEST"

# Restore table
aws dynamodb restore-table-to-point-in-time \
    --source-table-name "$TABLE_NAME" \
    --target-table-name "$TARGET_TABLE" \
    --restore-date-time "$RESTORE_DATETIME"

echo "Restore initiated. Waiting for $TARGET_TABLE..."
# A restore can take hours, past the table-exists waiter's limit, and the second deletion below has
# to run on the finished table, so this polls until the table is ACTIVE however long it takes.
while true; do
    TABLE_STATUS=$(aws dynamodb describe-table --table-name "$TARGET_TABLE" --query 'Table.TableStatus' --output text)
    echo "  $TARGET_TABLE: $TABLE_STATUS"
    [ "$TABLE_STATUS" = "ACTIVE" ] && break
    sleep "${RESTORE_POLL_SECONDS:-30}"
done

# Before the restored table takes traffic, delete again the data of anyone erased after the
# recovery point: the erasure record (<env>-env-erasures) is never restored, so it holds them.
ENVIRONMENT_NAME="${TABLE_NAME%%-env-*}"
ERASED_FILE="$(mktemp)"
node "$SCRIPT_DIR/erasures-since.js" "$ENVIRONMENT_NAME" "$RESTORE_DATETIME" $NO_ERASURE_RECORD > "$ERASED_FILE"
ERASED_COUNT=$(grep -c . "$ERASED_FILE" || true)
echo "Erased after $RESTORE_DATETIME: $ERASED_COUNT"
while IFS= read -r HASHED_SUB; do
    [ -n "$HASHED_SUB" ] || continue
    node "$SCRIPT_DIR/delete-user-data.js" "$ENVIRONMENT_NAME" \
        --hashed-sub "$HASHED_SUB" \
        --restored-table "${TABLE_NAME}=${TARGET_TABLE}" \
        --confirm
done < "$ERASED_FILE"
rm -f "$ERASED_FILE"

echo ""
echo "After restore completes:"
echo "1. Verify data in $TARGET_TABLE"
echo "2. If correct, rename tables:"
echo "   - Rename $TABLE_NAME to ${TABLE_NAME}-old"
echo "   - Rename $TARGET_TABLE to $TABLE_NAME"
echo "3. Delete old table after verification"
