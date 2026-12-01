#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

# @capability OPS-109 Disaster-recovery restore into a new prod account
# - **Use when:** a full disaster-recovery drill needs a new prod AWS account restored from the backup account's vault.
# - **Does:** dr-restore-from-backup-account.sh restores a new prod AWS account from the backup account's vault as a full disaster-recovery drill. restore-tables-from-backup.sh copies DynamoDB table data cross-account by scan and batch-write-item, since AWS Backup's cross-account copy needs a vault setup this repository has not built yet. Before traffic returns it deletes again the data of anyone erased after the recovery point, from the erasure record (erasures-since.js, delete-user-data.js --restored-table).
# - **Run:** `./scripts/dr-restore-from-backup-account.sh <new-account-id> <backup-account-id> [restore-point] [region]`; `./scripts/aws-accounts/restore-tables-from-backup.sh --source-profile <profile> --target-profile <profile> [--env <env>] [--dry-run]`
# - **Entry:** `scripts/dr-restore-from-backup-account.sh`; `scripts/aws-accounts/restore-tables-from-backup.sh`
# - **Files:** scripts/dr-restore-from-backup-account.sh, scripts/aws-accounts/restore-tables-from-backup.sh, scripts/erasures-since.js
# - **Keywords:** disaster recovery, dr drill, restore prod, backup vault, cross-account restore, scan and batch-write
# - **Related:** OPS-105
# @end-capability

#
# Disaster Recovery: Restore from backup account to new PROD account
#
# Prerequisites:
# - New AWS account created
# - AWS credentials configured for new account
# - Access to backup account
#
# See BACKUP_STRATEGY_PLAN.md for full architecture documentation.

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# The AWS profile of the account that holds the erasure record (<env>-env-erasures), when it is
# not the account this script restores into. Unset, the current credentials read it.
ERASURE_RECORD_PROFILE="${ERASURE_RECORD_PROFILE:-}"
NEW_ACCOUNT_ID="${1:-}"
BACKUP_ACCOUNT_ID="${2:-}"
RESTORE_POINT="${3:-latest}"
REGION="${4:-eu-west-2}"

if [ -z "$NEW_ACCOUNT_ID" ] || [ -z "$BACKUP_ACCOUNT_ID" ]; then
    echo "Usage: $0 <new-account-id> <backup-account-id> [restore-point] [region]"
    echo ""
    echo "restore-point: 'latest' or specific recovery point ARN"
    exit 1
fi

echo "=============================================="
echo "DISASTER RECOVERY: Restore to New Account"
echo "=============================================="
echo "New Account:    $NEW_ACCOUNT_ID"
echo "Backup Account: $BACKUP_ACCOUNT_ID"
echo "Restore Point:  $RESTORE_POINT"
echo "Region:         $REGION"
echo "=============================================="
echo ""

# Step 1: List available recovery points
echo "Step 1: Listing available recovery points in backup account..."
aws backup list-recovery-points-by-backup-vault \
    --backup-vault-name "central-backup-vault" \
    --region "$REGION" \
    --max-results 10 \
    --query 'RecoveryPoints[*].[RecoveryPointArn,CreationDate,ResourceType]' \
    --output table

if [ "$RESTORE_POINT" = "latest" ]; then
    echo ""
    echo "Getting latest recovery point..."
    RECOVERY_POINT_ARN=$(aws backup list-recovery-points-by-backup-vault \
        --backup-vault-name "central-backup-vault" \
        --region "$REGION" \
        --max-results 1 \
        --query 'RecoveryPoints[0].RecoveryPointArn' \
        --output text)
    echo "Using recovery point: $RECOVERY_POINT_ARN"
else
    RECOVERY_POINT_ARN="$RESTORE_POINT"
fi

# Step 2: Create IAM role for restore in new account
echo ""
echo "Step 2: Creating restore IAM role in new account..."
cat > /tmp/restore-role-trust.json << 'EOF'
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Principal": {
                "Service": "backup.amazonaws.com"
            },
            "Action": "sts:AssumeRole"
        }
    ]
}
EOF

RESTORE_ROLE_ARN=$(aws iam create-role \
    --role-name "BackupRestoreRole" \
    --assume-role-policy-document file:///tmp/restore-role-trust.json \
    --query 'Role.Arn' \
    --output text 2>/dev/null || \
    aws iam get-role --role-name "BackupRestoreRole" --query 'Role.Arn' --output text)

aws iam attach-role-policy \
    --role-name "BackupRestoreRole" \
    --policy-arn "arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForRestores" || true

echo "Restore role: $RESTORE_ROLE_ARN"

# Step 3: Create local backup vault in new account
echo ""
echo "Step 3: Creating backup vault in new account..."
aws backup create-backup-vault \
    --backup-vault-name "prod-submit-primary-vault" \
    --region "$REGION" \
    --backup-vault-tags Environment=prod,Purpose=primary || true

# Step 4: Copy recovery point to new account
echo ""
echo "Step 4: Copying recovery point to new account..."
COPY_JOB_ID=$(aws backup start-copy-job \
    --recovery-point-arn "$RECOVERY_POINT_ARN" \
    --source-backup-vault-name "central-backup-vault" \
    --destination-backup-vault-arn "arn:aws:backup:${REGION}:${NEW_ACCOUNT_ID}:backup-vault:prod-submit-primary-vault" \
    --iam-role-arn "$RESTORE_ROLE_ARN" \
    --region "$REGION" \
    --query 'CopyJobId' \
    --output text)

echo "Copy job started: $COPY_JOB_ID"
echo "Waiting for copy to complete..."

# Wait for copy to complete
while true; do
    STATUS=$(aws backup describe-copy-job \
        --copy-job-id "$COPY_JOB_ID" \
        --region "$REGION" \
        --query 'CopyJob.State' \
        --output text)
    echo "  Status: $STATUS"
    if [ "$STATUS" = "COMPLETED" ]; then
        break
    elif [ "$STATUS" = "FAILED" ]; then
        echo "ERROR: Copy job failed!"
        exit 1
    fi
    sleep 30
done

# Step 5: Get the copied recovery point ARN
echo ""
echo "Step 5: Getting copied recovery point..."
COPIED_RECOVERY_POINT=$(aws backup describe-copy-job \
    --copy-job-id "$COPY_JOB_ID" \
    --region "$REGION" \
    --query 'CopyJob.DestinationRecoveryPointArn' \
    --output text)

echo "Copied recovery point: $COPIED_RECOVERY_POINT"

# Step 6: Restore DynamoDB tables
echo ""
echo "Step 6: Restoring DynamoDB tables..."

# Extract table name from recovery point
RESOURCE_ARN=$(aws backup describe-recovery-point \
    --backup-vault-name "prod-submit-primary-vault" \
    --recovery-point-arn "$COPIED_RECOVERY_POINT" \
    --region "$REGION" \
    --query 'ResourceArn' \
    --output text)

TABLE_NAME=$(echo "$RESOURCE_ARN" | sed 's/.*table\///')
RESTORE_TABLE_NAME="${TABLE_NAME}"

echo "Restoring table: $RESTORE_TABLE_NAME"

RESTORE_JOB_ID=$(aws backup start-restore-job \
    --recovery-point-arn "$COPIED_RECOVERY_POINT" \
    --iam-role-arn "$RESTORE_ROLE_ARN" \
    --metadata "{\"targetTableName\":\"$RESTORE_TABLE_NAME\"}" \
    --region "$REGION" \
    --query 'RestoreJobId' \
    --output text)

echo "Restore job started: $RESTORE_JOB_ID"
echo "Waiting for the restore to complete..."
while true; do
    RESTORE_STATUS=$(aws backup describe-restore-job \
        --restore-job-id "$RESTORE_JOB_ID" \
        --region "$REGION" \
        --query 'Status' \
        --output text)
    echo "  Status: $RESTORE_STATUS"
    if [ "$RESTORE_STATUS" = "COMPLETED" ]; then
        break
    elif [ "$RESTORE_STATUS" = "FAILED" ] || [ "$RESTORE_STATUS" = "ABORTED" ]; then
        echo "ERROR: Restore job $RESTORE_STATUS!"
        exit 1
    fi
    sleep 30
done

# Step 7: before traffic returns, delete again the data of anyone erased after the recovery
# point. The erasure record is never restored, so it holds every erasure since.
echo ""
echo "Step 7: Deleting again the data of anyone erased after the recovery point..."
RECOVERY_POINT_TIME=$(aws backup describe-recovery-point \
    --backup-vault-name "prod-submit-primary-vault" \
    --recovery-point-arn "$COPIED_RECOVERY_POINT" \
    --region "$REGION" \
    --query 'CreationDate' \
    --output text)
ENVIRONMENT_NAME="${TABLE_NAME%%-env-*}"
ERASED_FILE="$(mktemp)"
if [ -n "$ERASURE_RECORD_PROFILE" ]; then
    AWS_PROFILE="$ERASURE_RECORD_PROFILE" AWS_REGION="$REGION" \
        node "$SCRIPT_DIR/erasures-since.js" "$ENVIRONMENT_NAME" "$RECOVERY_POINT_TIME" > "$ERASED_FILE"
else
    echo "ERASURE_RECORD_PROFILE is not set: reading the erasure record with the current credentials."
    AWS_REGION="$REGION" node "$SCRIPT_DIR/erasures-since.js" "$ENVIRONMENT_NAME" "$RECOVERY_POINT_TIME" > "$ERASED_FILE"
fi
ERASED_COUNT=$(grep -c . "$ERASED_FILE" || true)
echo "Erased after $RECOVERY_POINT_TIME: $ERASED_COUNT"
while IFS= read -r HASHED_SUB; do
    [ -n "$HASHED_SUB" ] || continue
    AWS_REGION="$REGION" node "$SCRIPT_DIR/delete-user-data.js" "$ENVIRONMENT_NAME" \
        --hashed-sub "$HASHED_SUB" \
        --restored-table "${TABLE_NAME}=${RESTORE_TABLE_NAME}" \
        --confirm
done < "$ERASED_FILE"
rm -f "$ERASED_FILE"

echo ""
echo "=============================================="
echo "DISASTER RECOVERY RESTORED"
echo "=============================================="
echo ""
echo "Next steps:"
echo "1. Verify data in restored table"
echo "2. Run CDK deployment to recreate infrastructure"
echo "3. Update DNS records"
echo "4. Verify application functionality"
