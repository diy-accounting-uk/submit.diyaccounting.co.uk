#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

#
# Copy the erasure record (<env>-env-erasures) to the backup account's vault at once, so a record
# of every erasure outlives the loss of this account. It takes an on-demand backup of the table
# into this environment's primary vault and copies that recovery point to the cross-account vault,
# both under this environment's backup role, which the cross-account vault already accepts copies
# from. The daily backup plan copies the table there too; this closes the gap between an erasure
# and the next daily copy. delete-user-data.yml runs it after a confirmed erasure.
#
# Usage: scripts/copy-erasure-record-to-backup-account.sh <environment-name>
#
# Reads the backup role, the primary vault and the cross-account vault from the outputs of
# <env>-env-BackupStack. With no cross-account vault configured it copies nothing.

set -euo pipefail

ENVIRONMENT_NAME="${1:-}"
REGION="${AWS_REGION:-eu-west-2}"
# A recovery point copied to the backup account outlives the longest backup retention, as the
# erasure record's own items do (delete-user-data.js ERASURE_RECORD_RETENTION_DAYS).
COPY_RETENTION_DAYS=2600
# The on-demand recovery point in this account is only the copy's source.
SOURCE_RETENTION_DAYS=35
POLL_SECONDS=10
MAX_POLLS=180

if [ -z "$ENVIRONMENT_NAME" ]; then
    echo "Usage: $0 <environment-name>"
    exit 1
fi

STACK_NAME="${ENVIRONMENT_NAME}-env-BackupStack"

stack_output() {
    aws cloudformation describe-stacks \
        --stack-name "$STACK_NAME" \
        --region "$REGION" \
        --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" \
        --output text
}

# Waits for a backup or copy job to finish; prints its final state.
wait_for_job() {
    local kind="$1"
    local job_id="$2"
    local state=""
    local polls=0
    while [ "$polls" -lt "$MAX_POLLS" ]; do
        if [ "$kind" = "backup" ]; then
            state=$(aws backup describe-backup-job --backup-job-id "$job_id" --region "$REGION" --query State --output text)
        else
            state=$(aws backup describe-copy-job --copy-job-id "$job_id" --region "$REGION" --query CopyJob.State --output text)
        fi
        case "$state" in
            COMPLETED | FAILED | ABORTED | EXPIRED | PARTIAL) break ;;
        esac
        polls=$((polls + 1))
        sleep "$POLL_SECONDS"
    done
    echo "$state"
}

COPY_VAULT_ARN=$(stack_output CrossAccountCopyVaultArn)
if [ -z "$COPY_VAULT_ARN" ] || [ "$COPY_VAULT_ARN" = "none" ] || [ "$COPY_VAULT_ARN" = "None" ]; then
    echo "No cross-account vault is configured for $ENVIRONMENT_NAME: the erasure record is not copied."
    exit 0
fi
BACKUP_ROLE_ARN=$(stack_output BackupRoleArn)
PRIMARY_VAULT_NAME=$(stack_output PrimaryVaultName)
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
TABLE_ARN="arn:aws:dynamodb:${REGION}:${ACCOUNT_ID}:table/${ENVIRONMENT_NAME}-env-erasures"

echo "Backing up ${ENVIRONMENT_NAME}-env-erasures into $PRIMARY_VAULT_NAME..."
BACKUP_JOB_ID=$(aws backup start-backup-job \
    --backup-vault-name "$PRIMARY_VAULT_NAME" \
    --resource-arn "$TABLE_ARN" \
    --iam-role-arn "$BACKUP_ROLE_ARN" \
    --lifecycle "DeleteAfterDays=${SOURCE_RETENTION_DAYS}" \
    --region "$REGION" \
    --query BackupJobId \
    --output text)
BACKUP_STATE=$(wait_for_job backup "$BACKUP_JOB_ID")
if [ "$BACKUP_STATE" != "COMPLETED" ]; then
    echo "ERROR: the backup of the erasure record ended $BACKUP_STATE (job $BACKUP_JOB_ID)."
    exit 1
fi
RECOVERY_POINT_ARN=$(aws backup describe-backup-job \
    --backup-job-id "$BACKUP_JOB_ID" \
    --region "$REGION" \
    --query RecoveryPointArn \
    --output text)

echo "Copying the erasure record to the backup account's vault..."
COPY_JOB_ID=$(aws backup start-copy-job \
    --recovery-point-arn "$RECOVERY_POINT_ARN" \
    --source-backup-vault-name "$PRIMARY_VAULT_NAME" \
    --destination-backup-vault-arn "$COPY_VAULT_ARN" \
    --iam-role-arn "$BACKUP_ROLE_ARN" \
    --lifecycle "DeleteAfterDays=${COPY_RETENTION_DAYS}" \
    --region "$REGION" \
    --query CopyJobId \
    --output text)
COPY_STATE=$(wait_for_job copy "$COPY_JOB_ID")
if [ "$COPY_STATE" != "COMPLETED" ]; then
    echo "ERROR: the copy of the erasure record to the backup account ended $COPY_STATE (job $COPY_JOB_ID)."
    exit 1
fi
echo "The erasure record is in the backup account's vault (copy job $COPY_JOB_ID)."
