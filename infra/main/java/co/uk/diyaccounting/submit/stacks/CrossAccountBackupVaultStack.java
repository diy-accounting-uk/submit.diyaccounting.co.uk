/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.backup.BackupVault;
import software.amazon.awscdk.services.iam.AnyPrincipal;
import software.amazon.awscdk.services.iam.ArnPrincipal;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyDocument;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.kms.Key;
import software.constructs.Construct;

/**
 * The vault in the submit-backup account that receives backup copies from submit-prod and submit-ci.
 *
 * <p>This stack deploys into the backup account itself, not into a deployment account, so it has its
 * own CDK app ({@code SubmitBackupAccount}) rather than sitting in {@code SubmitEnvironment}. The
 * point of a separate account is that losing a deployment account does not lose the backups, which
 * only holds if nothing in a deployment account can reach in and delete them.
 *
 * <p>The vault and its key are the one place {@link RemovalPolicy#RETAIN} is right. Everywhere else
 * in this repository, data survives a teardown because a backup exists; here, the backup is the
 * thing being torn down, so nothing is behind it.
 */
public class CrossAccountBackupVaultStack extends Stack {

    public BackupVault crossAccountVault;
    public Key vaultEncryptionKey;

    @Value.Immutable
    public interface CrossAccountBackupVaultStackProps extends StackProps {

        @Override
        Environment getEnv();

        /** Name of the vault that receives copies, e.g. submit-cross-account-vault. */
        String vaultName();

        /**
         * ARNs of the AWS Backup service roles in the deployment accounts that copy into this vault,
         * e.g. arn:aws:iam::972912397388:role/prod-env-backup-role.
         */
        List<String> sourceBackupRoleArns();

        static ImmutableCrossAccountBackupVaultStackProps.Builder builder() {
            return ImmutableCrossAccountBackupVaultStackProps.builder();
        }
    }

    public CrossAccountBackupVaultStack(Construct scope, String id, CrossAccountBackupVaultStackProps props) {
        super(scope, id, props);

        List<ArnPrincipal> sourceBackupRoles =
                props.sourceBackupRoleArns().stream().map(ArnPrincipal::new).toList();

        // A vault access policy only ever grants backup:CopyIntoBackupVault cross-account - AWS
        // Backup rejects any other cross-account action on it as a "cross-account sharing
        // restrictions" error, restore included. So nothing that reads back out of this vault can
        // be granted here. The restore drill instead copies a recovery point out of this vault
        // under a role in this account (backup-copy-role, BackupAccountAccessStack) into a vault
        // in the source account, and restores it there. That copy-back is the grant ci's own
        // BackupStack adds on its vault and KMS key, not a grant this vault makes about itself.

        // ============================================================================
        // KMS key encrypting recovery points at rest in this account
        // ============================================================================

        this.vaultEncryptionKey = Key.Builder.create(this, "CrossAccountBackupKey")
                .alias("alias/submit-cross-account-backup")
                .enableKeyRotation(true)
                .removalPolicy(RemovalPolicy.RETAIN)
                .pendingWindow(Duration.days(30))
                .description("Encrypts backup copies received from submit-prod and submit-ci")
                .build();

        // A copy job runs under the source account's backup role but writes with this account's key,
        // so that role needs to use the key from outside the account that owns it.
        this.vaultEncryptionKey.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid("AllowSourceAccountBackupRolesToEncrypt")
                .effect(Effect.ALLOW)
                .principals(List.copyOf(sourceBackupRoles))
                .actions(List.of(
                        "kms:Encrypt", "kms:Decrypt", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:DescribeKey"))
                .resources(List.of("*"))
                .build());
        // CreateGrant is what AWS Backup itself asks for when it hands the copy to the destination
        // vault, so it is allowed only for a grant to an AWS resource.
        this.vaultEncryptionKey.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid("AllowSourceAccountBackupRolesToGrantForBackup")
                .effect(Effect.ALLOW)
                .principals(List.copyOf(sourceBackupRoles))
                .actions(List.of("kms:CreateGrant"))
                .resources(List.of("*"))
                .conditions(Map.of("Bool", Map.of("kms:GrantIsForAWSResource", "true")))
                .build());

        // ============================================================================
        // Cross-account vault
        // ============================================================================

        PolicyDocument vaultAccessPolicy = PolicyDocument.Builder.create()
                .statements(List.of(
                        PolicyStatement.Builder.create()
                                .sid("AllowCrossAccountCopy")
                                .effect(Effect.ALLOW)
                                .principals(List.copyOf(sourceBackupRoles))
                                .actions(List.of("backup:CopyIntoBackupVault"))
                                .resources(List.of("*"))
                                .build(),
                        // Copy-in is the only thing a deployment account may do here. Even an
                        // attacker holding submit-prod credentials cannot delete what has landed.
                        PolicyStatement.Builder.create()
                                .sid("DenyDeleteFromOutsideBackupAccount")
                                .effect(Effect.DENY)
                                .principals(List.of(new AnyPrincipal()))
                                .actions(List.of(
                                        "backup:DeleteBackupVault",
                                        "backup:DeleteBackupVaultAccessPolicy",
                                        "backup:DeleteRecoveryPoint",
                                        "backup:UpdateRecoveryPointLifecycle",
                                        "backup:PutBackupVaultAccessPolicy"))
                                .resources(List.of("*"))
                                .conditions(java.util.Map.of(
                                        "StringNotEquals", java.util.Map.of("aws:PrincipalAccount", this.getAccount())))
                                .build()))
                .build();

        this.crossAccountVault = BackupVault.Builder.create(this, "CrossAccountVault")
                .backupVaultName(props.vaultName())
                .encryptionKey(this.vaultEncryptionKey)
                .accessPolicy(vaultAccessPolicy)
                .removalPolicy(RemovalPolicy.RETAIN)
                .build();

        // ============================================================================
        // Outputs - the source accounts need these to configure their copy actions
        // ============================================================================

        cfnOutput(this, "CrossAccountVaultArn", this.crossAccountVault.getBackupVaultArn());
        cfnOutput(this, "CrossAccountVaultName", this.crossAccountVault.getBackupVaultName());
        cfnOutput(this, "CrossAccountBackupKeyArn", this.vaultEncryptionKey.getKeyArn());

        infof(
                "CrossAccountBackupVaultStack created vault %s accepting copies from %s",
                props.vaultName(), props.sourceBackupRoleArns());
    }
}
