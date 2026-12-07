#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

# @capability OPS-50 Drill and test PITR database restoration
# - **Use when:** a PITR restore procedure must be drilled or tested against a real table.
# - **Does:** restore-dynamodb-pitr.sh restores a DynamoDB table to a point in time, or to a target table. restore-drill.yml runs monthly or on demand: it restores one table from the prod account vault in prod, and restores the critical prod tables into ci from the cross-account vault. Before the restored table is renamed into place, the script deletes again the data of anyone erased after the restore time, from the erasure record (erasures-since.js, delete-user-data.js --restored-table).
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
