/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import co.uk.diyaccounting.submit.stacks.BackupAccountAccessStack;
import co.uk.diyaccounting.submit.stacks.CrossAccountBackupVaultStack;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Matcher;
import software.amazon.awscdk.assertions.Template;

class SubmitBackupAccountCdkResourceTest {

    private static final String PROD_BACKUP_ROLE = "arn:aws:iam::972912397388:role/prod-env-backup-role";
    private static final String CI_BACKUP_ROLE = "arn:aws:iam::367191799875:role/ci-env-backup-role";

    private static Template synthVaultStack() {
        App app = new App();
        var stack = new CrossAccountBackupVaultStack(
                app,
                "backup-CrossAccountBackupVaultStack",
                CrossAccountBackupVaultStack.CrossAccountBackupVaultStackProps.builder()
                        .env(Environment.builder()
                                .account("914216784828")
                                .region("eu-west-2")
                                .build())
                        .vaultName("submit-cross-account-vault")
                        .sourceBackupRoleArns(List.of(PROD_BACKUP_ROLE, CI_BACKUP_ROLE))
                        .build());
        return Template.fromStack(stack);
    }

    @Test
    void vaultIsEncryptedAndSurvivesStackDeletion() {
        Template template = synthVaultStack();

        template.resourceCountIs("AWS::Backup::BackupVault", 1);
        template.resourceCountIs("AWS::KMS::Key", 1);

        // The vault is the last copy of the data, so nothing stands behind it if a teardown
        // removes it. This is the one place RETAIN is the right removal policy.
        template.hasResource("AWS::Backup::BackupVault", Map.of("DeletionPolicy", "Retain"));
        template.hasResource("AWS::KMS::Key", Map.of("DeletionPolicy", "Retain"));

        template.hasResourceProperties("AWS::KMS::Key", Match.objectLike(Map.of("EnableKeyRotation", true)));
    }

    @Test
    void deploymentAccountsMayCopyInButNotDelete() {
        Template template = synthVaultStack();

        template.hasResourceProperties(
                "AWS::Backup::BackupVault",
                Match.objectLike(Map.of(
                        "BackupVaultName",
                        "submit-cross-account-vault",
                        "AccessPolicy",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(
                                        Match.objectLike(
                                                Map.of(
                                                        "Sid", "AllowCrossAccountCopy",
                                                        "Effect", "Allow",
                                                        "Action", "backup:CopyIntoBackupVault")),
                                        Match.objectLike(
                                                Map.of(
                                                        "Sid", "DenyDeleteFromOutsideBackupAccount",
                                                        "Effect", "Deny")))))))));
    }

    @Test
    @SuppressWarnings("unchecked")
    void vaultGrantsOnlyCopyInAndTheDenyGuard() {
        Template template = synthVaultStack();

        List<Matcher> expectedStatements = List.of(
                Match.objectLike(Map.of("Sid", "AllowCrossAccountCopy")),
                Match.objectLike(Map.of("Sid", "DenyDeleteFromOutsideBackupAccount")));
        template.hasResourceProperties(
                "AWS::Backup::BackupVault",
                Match.objectLike(Map.of(
                        "AccessPolicy", Match.objectLike(Map.of("Statement", Match.arrayWith(expectedStatements))))));

        var vault = (Map<String, Object>) template.findResources("AWS::Backup::BackupVault").values().stream()
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected the cross-account vault"));
        var accessPolicy = (Map<String, Object>) ((Map<String, Object>) vault.get("Properties")).get("AccessPolicy");
        var statements = (List<Object>) accessPolicy.get("Statement");
        assertEquals(2, statements.size());
    }

    @Test
    void copyInRoleIsStillJustTheBackupServiceRoleNotTheDeploymentRole() {
        Template template = synthVaultStack();

        template.hasResourceProperties(
                "AWS::Backup::BackupVault",
                Match.objectLike(Map.of(
                        "AccessPolicy",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Sid",
                                        "AllowCrossAccountCopy",
                                        "Effect",
                                        "Allow",
                                        "Principal",
                                        Map.of("AWS", List.of(PROD_BACKUP_ROLE, CI_BACKUP_ROLE)),
                                        "Action",
                                        "backup:CopyIntoBackupVault")))))))));
    }

    private static Template synthAccessStack() {
        App app = new App();
        var stack = new BackupAccountAccessStack(
                app,
                "backup-BackupAccountAccessStack",
                BackupAccountAccessStack.BackupAccountAccessStackProps.builder()
                        .env(Environment.builder()
                                .account("914216784828")
                                .region("eu-west-2")
                                .build())
                        .githubRepository("diy-accounting-uk/submit.diyaccounting.co.uk")
                        .vaultEncryptionKeyArn(
                                "arn:aws:kms:eu-west-2:914216784828:key/12345678-1234-1234-1234-123456789012")
                        .build());
        return Template.fromStack(stack);
    }

    @Test
    void onlyTheSubmitRepositoryCanFederateIntoTheBackupAccount() {
        Template template = synthAccessStack();

        template.hasResourceProperties(
                "AWS::IAM::Role",
                Match.objectLike(
                        Map.of(
                                "RoleName",
                                "backup-github-actions-role",
                                "AssumeRolePolicyDocument",
                                Match.objectLike(
                                        Map.of(
                                                "Statement",
                                                Match.arrayWith(
                                                        List.of(
                                                                Match.objectLike(
                                                                        Map.of(
                                                                                "Action",
                                                                                "sts:AssumeRoleWithWebIdentity",
                                                                                "Condition",
                                                                                Map.of(
                                                                                        "StringEquals",
                                                                                                Map.of(
                                                                                                        "token.actions.githubusercontent.com:aud",
                                                                                                        "sts.amazonaws.com"),
                                                                                        "StringLike",
                                                                                                Map.of(
                                                                                                        "token.actions.githubusercontent.com:sub",
                                                                                                        List.of(
                                                                                                                "repo:diy-accounting-uk/submit.diyaccounting.co.uk:ref:refs/heads/main",
                                                                                                                "repo:diy-accounting-uk/submit.diyaccounting.co.uk:environment:ci"))))))))))));
    }

    @Test
    void awsBackupHasARoleToRestoreUnder() {
        Template template = synthAccessStack();

        template.hasResourceProperties(
                "AWS::IAM::Role",
                Match.objectLike(Map.of(
                        "RoleName",
                        "backup-restore-role",
                        "AssumeRolePolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(
                                        Map.of("Principal", Map.of("Service", "backup.amazonaws.com"))))))))));
    }

    @Test
    void theCopyRoleMayCopyIntoProdsPrimaryVaultAndUseOnlyProdsBackupKey() {
        Template template = synthAccessStack();

        Matcher copyIntoProd = Match.objectLike(Map.of(
                "Sid",
                "CopyIntoProdVault",
                "Effect",
                "Allow",
                "Action",
                "backup:CopyIntoBackupVault",
                "Resource",
                "arn:aws:backup:eu-west-2:972912397388:backup-vault:prod-env-primary-vault"));
        Matcher encryptIntoProdKey = Match.objectLike(Map.of(
                "Sid",
                "EncryptIntoProdVaultKey",
                "Effect",
                "Allow",
                "Action",
                List.of("kms:Encrypt", "kms:GenerateDataKey*", "kms:DescribeKey"),
                "Resource",
                "arn:aws:kms:eu-west-2:972912397388:key/*",
                "Condition",
                Map.of("ForAnyValue:StringEquals", Map.of("kms:ResourceAliases", List.of("alias/prod-env-backup")))));
        template.hasResourceProperties(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(
                                Map.of("Statement", Match.arrayWith(List.of(copyIntoProd, encryptIntoProdKey)))))));
    }

    @Test
    void theCopyRoleGrantsNameTheirResourcesAndNeverEveryResource() {
        Template template = synthAccessStack();

        var policies = template.findResources("AWS::IAM::Policy");
        var copyRolePolicy = policies.values().stream()
                .filter(policy -> policy.toString().contains("CopyIntoProdVault"))
                .findFirst()
                .orElseThrow();
        @SuppressWarnings("unchecked")
        var statements = (List<Map<String, Object>>)
                ((Map<String, Object>) ((Map<String, Object>) copyRolePolicy.get("Properties")).get("PolicyDocument"))
                        .get("Statement");
        for (var statement : statements) {
            assertNotEquals("*", statement.get("Resource"), String.valueOf(statement.get("Sid")));
        }
    }

    @Test
    void everyCopyRoleKeyGrantOnAnAccountsKeysIsNarrowedToItsBackupKeyAlias() {
        Template template = synthAccessStack();

        var copyRolePolicy = template.findResources("AWS::IAM::Policy").values().stream()
                .filter(policy -> policy.toString().contains("EncryptIntoCiVaultKey"))
                .findFirst()
                .orElseThrow();
        @SuppressWarnings("unchecked")
        var statements = (List<Map<String, Object>>)
                ((Map<String, Object>) ((Map<String, Object>) copyRolePolicy.get("Properties")).get("PolicyDocument"))
                        .get("Statement");
        var aliases = new java.util.HashMap<String, Object>();
        for (var statement : statements) {
            if (!String.valueOf(statement.get("Resource")).endsWith(":key/*")) continue;
            @SuppressWarnings("unchecked")
            var condition = (Map<String, Map<String, Object>>) statement.get("Condition");
            assertNotNull(condition, String.valueOf(statement.get("Sid")));
            aliases.put(
                    String.valueOf(statement.get("Sid")),
                    condition.get("ForAnyValue:StringEquals").get("kms:ResourceAliases"));
        }
        assertEquals(
                Map.of(
                        "EncryptIntoCiVaultKey", List.of("alias/ci-env-backup"),
                        "GrantOnCiVaultKeyForBackup", List.of("alias/ci-env-backup"),
                        "EncryptIntoProdVaultKey", List.of("alias/prod-env-backup"),
                        "GrantOnProdVaultKeyForBackup", List.of("alias/prod-env-backup")),
                aliases);
    }

    @Test
    void theCopyRoleCreatesGrantsOnTheEnvironmentKeysOnlyForAwsBackup() {
        Template template = synthAccessStack();

        var copyRolePolicy = template.findResources("AWS::IAM::Policy").values().stream()
                .filter(policy -> policy.toString().contains("EncryptIntoCiVaultKey"))
                .findFirst()
                .orElseThrow();
        @SuppressWarnings("unchecked")
        var statements = (List<Map<String, Object>>)
                ((Map<String, Object>) ((Map<String, Object>) copyRolePolicy.get("Properties")).get("PolicyDocument"))
                        .get("Statement");
        var granting = new java.util.ArrayList<String>();
        for (var statement : statements) {
            var actions = statement.get("Action");
            boolean createsGrant = actions instanceof List<?> list
                    ? list.contains("kms:CreateGrant")
                    : "kms:CreateGrant".equals(actions);
            if (!createsGrant || !String.valueOf(statement.get("Resource")).endsWith(":key/*")) continue;
            granting.add(String.valueOf(statement.get("Sid")));
            assertEquals("kms:CreateGrant", actions, String.valueOf(statement.get("Sid")));
            @SuppressWarnings("unchecked")
            var condition = (Map<String, Map<String, Object>>) statement.get("Condition");
            assertEquals(Map.of("kms:GrantIsForAWSResource", "true"), condition.get("Bool"));
        }
        assertEquals(List.of("GrantOnCiVaultKeyForBackup", "GrantOnProdVaultKeyForBackup"), granting);
    }

    @Test
    void noStatementInTheBackupAccountStacksCreatesAGrantExceptForAnAwsResource() {
        var granting = new java.util.ArrayList<String>();
        for (Template template : List.of(synthVaultStack(), synthAccessStack())) {
            collectGrantStatements(template.toJSON(), granting);
        }
        assertEquals(
                List.of(
                        "AllowSourceAccountBackupRolesToGrantForBackup",
                        "GrantOnVaultKeyForRestore",
                        "GrantOnSourceVaultKeyForCopy",
                        "GrantOnCiVaultKeyForBackup",
                        "GrantOnProdVaultKeyForBackup"),
                granting);
    }

    @SuppressWarnings("unchecked")
    private static void collectGrantStatements(Object node, List<String> granting) {
        if (node instanceof List<?> list) {
            list.forEach(child -> collectGrantStatements(child, granting));
            return;
        }
        if (!(node instanceof Map<?, ?> map)) return;
        var actions = map.get("Action");
        boolean createsGrant =
                actions instanceof List<?> list ? list.contains("kms:CreateGrant") : "kms:CreateGrant".equals(actions);
        if (createsGrant && "Allow".equals(map.get("Effect"))) {
            String sid = String.valueOf(map.get("Sid"));
            granting.add(sid);
            assertEquals("kms:CreateGrant", actions, sid);
            var condition = (Map<String, Map<String, Object>>) map.get("Condition");
            assertNotNull(condition, sid);
            assertEquals(Map.of("kms:GrantIsForAWSResource", "true"), condition.get("Bool"), sid);
        }
        map.values().forEach(child -> collectGrantStatements(child, granting));
    }

    @Test
    void aVaultNothingCanCopyIntoIsRefused() {
        App app = new App();
        assertThrows(IllegalStateException.class, () -> new SubmitBackupAccount(app));
    }
}
