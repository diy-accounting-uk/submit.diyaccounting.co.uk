#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

# @capability OPS-109 Disaster-recovery restore into a new prod account
# - **Use when:** a full disaster-recovery drill needs a new prod AWS account restored from the backup account's vault.
# - **Does:** dr-restore-from-backup-account.sh copies a recovery point out of the backup account's vault into the new account's primary vault, starting the copy in the backup account as AWS Backup requires, then restores it there beside the live table. Every vault name comes from the stacks' outputs. Before traffic returns it deletes again the data of anyone erased after the recovery point, from the erasure record (erasures-since.js, delete-user-data.js --restored-table). --dry-run prints the plan and writes nothing. restore-tables-from-backup.sh copies DynamoDB table data cross-account by scan and batch-write-item.
# - **Run:** `BACKUP_PROFILE=<backup-account-profile> ./scripts/dr-restore-from-backup-account.sh [--dry-run] [--no-erasure-record] <new-account-id> <backup-account-id> [restore-point] [region]`; `./scripts/aws-accounts/restore-tables-from-backup.sh --source-profile <profile> --target-profile <profile> [--env <env>] [--dry-run] [--no-erasure-record]`
# - **Entry:** `scripts/dr-restore-from-backup-account.sh`; `scripts/aws-accounts/restore-tables-from-backup.sh`
# - **Files:** scripts/dr-restore-from-backup-account.sh, scripts/aws-accounts/restore-tables-from-backup.sh, scripts/erasures-since.js
# - **Keywords:** disaster recovery, dr drill, restore prod, backup vault, cross-account restore, scan and batch-write
# - **Related:** OPS-105
# @end-capability

#
# Disaster Recovery: restore from the backup account into a new PROD account
#
# Prerequisites:
# - jq installed
# - The new account bootstrapped and its environment stacks deployed (DataStack, BackupStack):
#   the copy lands in that account's primary vault, named by its BackupStack's outputs
# - Credentials for the new account in the environment (the account this script restores into)
# - BACKUP_PROFILE: an AWS CLI profile for the backup account, where the copy has to start
# - The copy role (COPY_ROLE_NAME, default backup-copy-role, BackupAccountAccessStack) allowed to
#   copy into the new account's vault and use its backup key, and that vault and key allowing it in
#
# See BACKUP_STRATEGY_PLAN.md for full architecture documentation.

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DRY_RUN=false
# --no-erasure-record restores even when the erasure record began after the recovery point or does
# not exist; erasures-since.js then warns who is not erased again and for which time range.
NO_ERASURE_RECORD=""
POSITIONAL=()
for ARG in "$@"; do
    if [ "$ARG" = "--dry-run" ]; then
        DRY_RUN=true
    elif [ "$ARG" = "--no-erasure-record" ]; then
        NO_ERASURE_RECORD="--no-erasure-record"
    else
        POSITIONAL+=("$ARG")
    fi
done
NEW_ACCOUNT_ID="${POSITIONAL[0]:-}"
BACKUP_ACCOUNT_ID="${POSITIONAL[1]:-}"
RESTORE_POINT="${POSITIONAL[2]:-latest}"
REGION="${POSITIONAL[3]:-eu-west-2}"
ENVIRONMENT_NAME="${ENVIRONMENT_NAME:-prod}"
BACKUP_PROFILE="${BACKUP_PROFILE:-}"
# The service role AWS Backup assumes in the backup account to read its vault and write the copy.
COPY_ROLE_NAME="${COPY_ROLE_NAME:-backup-copy-role}"
# With RESTORE_POINT latest, the table whose newest recovery point is copied.
TABLE_NAME="${TABLE_NAME:-${ENVIRONMENT_NAME}-env-receipts}"
BACKUP_ACCOUNT_STACK="backup-CrossAccountBackupVaultStack"
TARGET_BACKUP_STACK="${ENVIRONMENT_NAME}-env-BackupStack"
# The AWS profile of the account that holds the erasure record (<env>-env-erasures), when it is
# not the account this script restores into. Unset, the current credentials read it. When it
# names the backup account, the script restores the newest copy of the record from the backup
# vault into a table there, reads it and deletes that table: the record's copy survives the loss
# of the prod account.
ERASURE_RECORD_PROFILE="${ERASURE_RECORD_PROFILE:-}"

if [ -z "$NEW_ACCOUNT_ID" ] || [ -z "$BACKUP_ACCOUNT_ID" ] || [ -z "$BACKUP_PROFILE" ]; then
    echo "Usage: BACKUP_PROFILE=<backup-account-profile> $0 [--dry-run] [--no-erasure-record] <new-account-id> <backup-account-id> [restore-point] [region]"
    echo ""
    echo "restore-point: 'latest' (the newest of TABLE_NAME, default ${ENVIRONMENT_NAME}-env-receipts) or a recovery point ARN"
    echo "--no-erasure-record: restore even when the erasure record cannot name everyone erased since the"
    echo "  recovery point; a warning names who is not erased again and the time range"
    exit 1
fi

# One output of a stack, in the account the given profile (or, with none, the current credentials) reaches.
stack_output() {
    local stack="$1"
    local key="$2"
    local profile="$3"
    if [ -n "$profile" ]; then
        aws cloudformation describe-stacks --profile "$profile" --stack-name "$stack" --region "$REGION" \
            --query "Stacks[0].Outputs[?OutputKey=='$key'].OutputValue" --output text
    else
        aws cloudformation describe-stacks --stack-name "$stack" --region "$REGION" \
            --query "Stacks[0].Outputs[?OutputKey=='$key'].OutputValue" --output text
    fi
}

echo "=============================================="
echo "DISASTER RECOVERY: Restore to New Account"
echo "=============================================="
echo "New Account:    $NEW_ACCOUNT_ID"
echo "Backup Account: $BACKUP_ACCOUNT_ID (profile $BACKUP_PROFILE)"
echo "Restore Point:  $RESTORE_POINT"
echo "Region:         $REGION"
if [ "$DRY_RUN" = "true" ]; then
    echo "Mode:           DRY RUN - reads only, no copy, restore or deletion"
fi
echo "=============================================="
echo ""

# Step 1: check each set of credentials reaches the account it is meant for
echo "Step 1: Checking the accounts..."
CURRENT_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
PROFILE_ACCOUNT_ID=$(aws sts get-caller-identity --profile "$BACKUP_PROFILE" --query Account --output text)
if [ "$CURRENT_ACCOUNT_ID" != "$NEW_ACCOUNT_ID" ]; then
    echo "ERROR: the current credentials reach $CURRENT_ACCOUNT_ID, not the new account $NEW_ACCOUNT_ID."
    exit 1
fi
if [ "$PROFILE_ACCOUNT_ID" != "$BACKUP_ACCOUNT_ID" ]; then
    echo "ERROR: BACKUP_PROFILE reaches $PROFILE_ACCOUNT_ID, not the backup account $BACKUP_ACCOUNT_ID."
    exit 1
fi

# Step 2: the vaults, from the stacks that create them
echo ""
echo "Step 2: Reading the vaults from the stacks..."
SOURCE_VAULT_NAME=$(stack_output "$BACKUP_ACCOUNT_STACK" CrossAccountVaultName "$BACKUP_PROFILE")
TARGET_VAULT_NAME=$(stack_output "$TARGET_BACKUP_STACK" PrimaryVaultName "")
TARGET_VAULT_ARN=$(stack_output "$TARGET_BACKUP_STACK" PrimaryVaultArn "")
RESTORE_ROLE_ARN=$(stack_output "$TARGET_BACKUP_STACK" BackupRoleArn "")
for VALUE in "$SOURCE_VAULT_NAME" "$TARGET_VAULT_NAME" "$TARGET_VAULT_ARN" "$RESTORE_ROLE_ARN"; do
    if [ -z "$VALUE" ] || [ "$VALUE" = "None" ]; then
        echo "ERROR: a stack output is missing; deploy $BACKUP_ACCOUNT_STACK and $TARGET_BACKUP_STACK first."
        exit 1
    fi
done
COPY_ROLE_ARN="arn:aws:iam::${BACKUP_ACCOUNT_ID}:role/${COPY_ROLE_NAME}"
echo "Source vault (backup account): $SOURCE_VAULT_NAME"
echo "Target vault (new account):    $TARGET_VAULT_NAME"

# Step 3: the recovery point, in the backup account's vault
echo ""
echo "Step 3: Choosing the recovery point..."
if [ "$RESTORE_POINT" = "latest" ]; then
    RECOVERY_POINT_ARN=$(aws backup list-recovery-points-by-backup-vault \
        --profile "$BACKUP_PROFILE" \
        --backup-vault-name "$SOURCE_VAULT_NAME" \
        --region "$REGION" \
        --query "sort_by(RecoveryPoints[?Status=='COMPLETED' && ends_with(ResourceArn, 'table/${TABLE_NAME}')], &CreationDate)[-1].RecoveryPointArn" \
        --output text)
    if [ -z "$RECOVERY_POINT_ARN" ] || [ "$RECOVERY_POINT_ARN" = "None" ]; then
        echo "ERROR: $SOURCE_VAULT_NAME holds no completed recovery point of $TABLE_NAME."
        exit 1
    fi
else
    RECOVERY_POINT_ARN="$RESTORE_POINT"
fi
RESOURCE_ARN=$(aws backup describe-recovery-point \
    --profile "$BACKUP_PROFILE" \
    --backup-vault-name "$SOURCE_VAULT_NAME" \
    --recovery-point-arn "$RECOVERY_POINT_ARN" \
    --region "$REGION" \
    --query ResourceArn \
    --output text)
RECOVERY_POINT_TIME=$(aws backup describe-recovery-point \
    --profile "$BACKUP_PROFILE" \
    --backup-vault-name "$SOURCE_VAULT_NAME" \
    --recovery-point-arn "$RECOVERY_POINT_ARN" \
    --region "$REGION" \
    --query CreationDate \
    --output text)
TABLE_NAME="${RESOURCE_ARN##*table/}"
# The new account's environment stacks already made the live table, so the restore lands beside it.
RESTORE_TABLE_NAME="${TABLE_NAME}-restored"
echo "Recovery point: $RECOVERY_POINT_ARN"
echo "Table:          $TABLE_NAME, taken $RECOVERY_POINT_TIME, restored as $RESTORE_TABLE_NAME"

if [ "$DRY_RUN" = "true" ]; then
    echo ""
    echo "Plan (dry run, nothing started):"
    echo "  4. In the backup account, copy $RECOVERY_POINT_ARN"
    echo "     from $SOURCE_VAULT_NAME into $TARGET_VAULT_ARN under $COPY_ROLE_ARN"
    echo "  5. In the new account, restore the copy into $RESTORE_TABLE_NAME under $RESTORE_ROLE_ARN"
    echo "  6. Delete again from $RESTORE_TABLE_NAME the data of anyone erased after $RECOVERY_POINT_TIME"
    exit 0
fi

# Step 4: copy the recovery point into the new account's vault. AWS Backup resolves a copy job's
# source vault against the calling account, so the copy starts in the backup account.
echo ""
echo "Step 4: Copying the recovery point into the new account's vault..."
COPY_JOB_ID=$(aws backup start-copy-job \
    --profile "$BACKUP_PROFILE" \
    --recovery-point-arn "$RECOVERY_POINT_ARN" \
    --source-backup-vault-name "$SOURCE_VAULT_NAME" \
    --destination-backup-vault-arn "$TARGET_VAULT_ARN" \
    --iam-role-arn "$COPY_ROLE_ARN" \
    --region "$REGION" \
    --query CopyJobId \
    --output text)
echo "Copy job started: $COPY_JOB_ID"
while true; do
    STATUS=$(aws backup describe-copy-job \
        --profile "$BACKUP_PROFILE" \
        --copy-job-id "$COPY_JOB_ID" \
        --region "$REGION" \
        --query 'CopyJob.State' \
        --output text)
    echo "  Status: $STATUS"
    if [ "$STATUS" = "COMPLETED" ]; then
        break
    elif [ "$STATUS" = "FAILED" ] || [ "$STATUS" = "ABORTED" ] || [ "$STATUS" = "PARTIAL" ]; then
        echo "ERROR: Copy job $STATUS!"
        exit 1
    fi
    sleep 30
done
COPIED_RECOVERY_POINT=$(aws backup describe-copy-job \
    --profile "$BACKUP_PROFILE" \
    --copy-job-id "$COPY_JOB_ID" \
    --region "$REGION" \
    --query 'CopyJob.DestinationRecoveryPointArn' \
    --output text)
echo "Copied recovery point: $COPIED_RECOVERY_POINT"

# Step 5: restore the copy in the new account, beside the live table
echo ""
echo "Step 5: Restoring $RESTORE_TABLE_NAME in the new account..."
RESTORE_METADATA=$(aws backup get-recovery-point-restore-metadata \
    --backup-vault-name "$TARGET_VAULT_NAME" \
    --recovery-point-arn "$COPIED_RECOVERY_POINT" \
    --region "$REGION" \
    --query RestoreMetadata \
    --output json | jq --arg t "$RESTORE_TABLE_NAME" '.targetTableName = $t')
RESTORE_JOB_ID=$(aws backup start-restore-job \
    --recovery-point-arn "$COPIED_RECOVERY_POINT" \
    --iam-role-arn "$RESTORE_ROLE_ARN" \
    --resource-type DynamoDB \
    --metadata "$RESTORE_METADATA" \
    --region "$REGION" \
    --query RestoreJobId \
    --output text)
echo "Restore job started: $RESTORE_JOB_ID"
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

# Step 6: before traffic returns, delete again the data of anyone erased after the recovery
# point. The erasure record is never restored, so it holds every erasure since.
echo ""
echo "Step 6: Deleting again the data of anyone erased after the recovery point..."
ERASED_FILE="$(mktemp)"
RECORD_ACCOUNT_ID=""
if [ -n "$ERASURE_RECORD_PROFILE" ]; then
    RECORD_ACCOUNT_ID=$(aws sts get-caller-identity --profile "$ERASURE_RECORD_PROFILE" --query Account --output text)
fi
if [ -n "$ERASURE_RECORD_PROFILE" ] && [ "$RECORD_ACCOUNT_ID" = "$BACKUP_ACCOUNT_ID" ]; then
    RECORD_TABLE="${ENVIRONMENT_NAME}-env-erasures"
    echo "Reading the erasure record's newest copy from $SOURCE_VAULT_NAME in the backup account..."
    RECORD_POINT=$(aws backup list-recovery-points-by-backup-vault \
        --profile "$ERASURE_RECORD_PROFILE" \
        --backup-vault-name "$SOURCE_VAULT_NAME" \
        --region "$REGION" \
        --query "sort_by(RecoveryPoints[?Status=='COMPLETED' && ends_with(ResourceArn, 'table/${RECORD_TABLE}')], &CreationDate)[-1].RecoveryPointArn" \
        --output text)
    if [ -z "$RECORD_POINT" ] || [ "$RECORD_POINT" = "None" ]; then
        echo "ERROR: the backup account holds no copy of $RECORD_TABLE."
        exit 1
    fi
    RECORD_COPY_TABLE="${RECORD_TABLE}-dr-$(date -u +%Y%m%d%H%M%S)"
    RECORD_METADATA=$(aws backup get-recovery-point-restore-metadata \
        --profile "$ERASURE_RECORD_PROFILE" \
        --backup-vault-name "$SOURCE_VAULT_NAME" \
        --recovery-point-arn "$RECORD_POINT" \
        --region "$REGION" \
        --query RestoreMetadata \
        --output json | jq --arg t "$RECORD_COPY_TABLE" '.targetTableName = $t')
    RECORD_JOB_ID=$(aws backup start-restore-job \
        --profile "$ERASURE_RECORD_PROFILE" \
        --recovery-point-arn "$RECORD_POINT" \
        --iam-role-arn "arn:aws:iam::${BACKUP_ACCOUNT_ID}:role/backup-restore-role" \
        --resource-type DynamoDB \
        --metadata "$RECORD_METADATA" \
        --region "$REGION" \
        --query RestoreJobId \
        --output text)
    while true; do
        RECORD_STATUS=$(aws backup describe-restore-job \
            --profile "$ERASURE_RECORD_PROFILE" \
            --restore-job-id "$RECORD_JOB_ID" \
            --region "$REGION" \
            --query Status \
            --output text)
        echo "  Erasure record copy: $RECORD_STATUS"
        if [ "$RECORD_STATUS" = "COMPLETED" ]; then
            break
        elif [ "$RECORD_STATUS" = "FAILED" ] || [ "$RECORD_STATUS" = "ABORTED" ]; then
            echo "ERROR: restoring the erasure record's copy ended $RECORD_STATUS!"
            exit 1
        fi
        sleep 30
    done
    AWS_PROFILE="$ERASURE_RECORD_PROFILE" AWS_REGION="$REGION" \
        node "$SCRIPT_DIR/erasures-since.js" "$ENVIRONMENT_NAME" "$RECOVERY_POINT_TIME" --table "$RECORD_COPY_TABLE" > "$ERASED_FILE"
    aws dynamodb delete-table --profile "$ERASURE_RECORD_PROFILE" --table-name "$RECORD_COPY_TABLE" --region "$REGION" > /dev/null
elif [ -n "$ERASURE_RECORD_PROFILE" ]; then
    AWS_PROFILE="$ERASURE_RECORD_PROFILE" AWS_REGION="$REGION" \
        node "$SCRIPT_DIR/erasures-since.js" "$ENVIRONMENT_NAME" "$RECOVERY_POINT_TIME" $NO_ERASURE_RECORD > "$ERASED_FILE"
else
    echo "ERASURE_RECORD_PROFILE is not set: reading the erasure record with the current credentials."
    AWS_REGION="$REGION" node "$SCRIPT_DIR/erasures-since.js" "$ENVIRONMENT_NAME" "$RECOVERY_POINT_TIME" $NO_ERASURE_RECORD > "$ERASED_FILE"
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
echo "1. Verify data in $RESTORE_TABLE_NAME"
echo "2. Move it into $TABLE_NAME, then delete $RESTORE_TABLE_NAME"
echo "3. Update DNS records"
echo "4. Verify application functionality"
