/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks.analytics;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;
import software.amazon.awscdk.services.s3.Bucket;

/**
 * Instantiates {@link OperatorSnapshotPublish} standalone in a throwaway stack, the way {@code
 * AnalyticsDashboardTest} keeps its construct's tests independent of {@code AnalyticsStack.java}.
 */
class OperatorSnapshotPublishTest {

    private static final Map<String, String> FILING_FEE_SETTINGS = Map.of(
            "FILING_FEE_CAP_PENCE_PER_SUBSCRIBER", "15000",
            "FILING_FEE_CAP_PENCE_PER_ENVIRONMENT", "15000",
            "FILING_FEE_CAP_WINDOW_DAYS", "30");

    private Template synthOperatorSnapshotPublish(String envName) {
        return synthOperatorSnapshotPublish(envName, !"ci".equals(envName));
    }

    private Template synthOperatorSnapshotPublish(String envName, boolean securityServicesEnabled) {
        var sharedNames = SubmitSharedNames.forDocs();
        App app = new App();
        Stack stack = new Stack(
                app,
                "TestStack",
                StackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .build());

        var lakeBucket = Bucket.fromBucketName(stack, "LakeBucket", sharedNames.analytics.analyticsLakeBucketName);
        var resultsBucket =
                Bucket.fromBucketName(stack, "ResultsBucket", sharedNames.analytics.analyticsResultsBucketName);

        var props = OperatorSnapshotPublish.OperatorSnapshotPublishProps.builder()
                .idPrefix(sharedNames.envResourceNamePrefix)
                .envName(envName)
                .baseImageTag("test-tag")
                .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                .resultsBucket(resultsBucket)
                .lakeBucket(lakeBucket)
                .passesTableName(sharedNames.data.passesTableName)
                .integrationCallsTableName(sharedNames.data.integrationCallsTableName)
                .dataTableNames(List.of(sharedNames.data.bundlesTableName, sharedNames.data.receiptsTableName))
                .dataBucketNames(List.of(sharedNames.analytics.analyticsLakeBucketName))
                .diyaGlBucketName(sharedNames.data.diyaGlBucketName)
                .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                .athenaWorkGroupName(sharedNames.analytics.athenaWorkGroupName)
                .securityServicesEnabled(securityServicesEnabled)
                .filingFeeSettings(FILING_FEE_SETTINGS)
                .build();

        new OperatorSnapshotPublish(stack, props);

        return Template.fromStack(stack);
    }

    @Test
    void prodAndCiShareOneLambdaNoAlarmAndNoSchedule() {
        // The function name is stable across every redeploy of this env-scoped stack, so its
        // log group goes through the idempotent AwsCustomResource path, adding a second Lambda
        // function: the shared create-if-missing/retention singleton provider. The ingestion
        // state machine starts this function; it carries no rule of its own.
        for (var envName : List.of("prod", "ci")) {
            Template template = synthOperatorSnapshotPublish(envName);
            template.resourceCountIs("AWS::Lambda::Function", 2);
            template.resourceCountIs("AWS::Events::Rule", 0);
            template.resourceCountIs("AWS::CloudWatch::Alarm", 0);
            template.resourceCountIs("AWS::S3::Bucket", 0);
            template.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of("FunctionName", "docs-env-operator-snapshot-publish")));
        }
    }

    @Test
    void lambdaGetsTheSecurityServicesFlagItWasBuiltWith() {
        assertSecurityServicesEnvironment(synthOperatorSnapshotPublish("ci", false), "false");
        assertSecurityServicesEnvironment(synthOperatorSnapshotPublish("prod", true), "true");
    }

    @Test
    void lambdaGetsTheFilingFeeCapsTheFilingFeesPanelMeasuresAgainst() {
        synthOperatorSnapshotPublish("prod", true)
                .hasResourceProperties(
                        "AWS::Lambda::Function",
                        Match.objectLike(Map.of(
                                "FunctionName",
                                "docs-env-operator-snapshot-publish",
                                "Environment",
                                Map.of("Variables", Match.objectLike(FILING_FEE_SETTINGS)))));
    }

    private void assertSecurityServicesEnvironment(Template template, String expected) {
        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "docs-env-operator-snapshot-publish",
                        "Environment",
                        Map.of("Variables", Match.objectLike(Map.of("SECURITY_SERVICES_ENABLED", expected))))));
    }

    @Test
    void lambdaCanWriteOnlyUnderTheSnapshotsPrefixOfTheLake() {
        Template template = synthOperatorSnapshotPublish("prod");

        var found = new java.util.ArrayList<Object>();
        var policies = template.findResources("AWS::IAM::Policy");
        for (Map<String, Object> policy : policies.values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.get("Properties");
            @SuppressWarnings("unchecked")
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            @SuppressWarnings("unchecked")
            var statements = (java.util.List<Map<String, Object>>) document.get("Statement");
            for (Map<String, Object> statement : statements) {
                if ("s3:PutObject".equals(statement.get("Action"))
                        && resourceEndsWithSnapshotsGlob(statement.get("Resource"))) {
                    found.add(statement.get("Resource"));
                }
            }
        }
        assertTrue(
                found.size() == 1,
                "expected exactly one s3:PutObject statement scoped to /snapshots/*, found: " + found);
    }

    @Test
    void lambdaReadsBothEmailListsTheSaltAndTheLookupItemsByKeyOnly() {
        Template template = synthOperatorSnapshotPublish("prod");

        var secretArns = new java.util.ArrayList<String>();
        var dynamoActions = new java.util.ArrayList<Object>();
        for (Map<String, Object> policy :
                template.findResources("AWS::IAM::Policy").values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.get("Properties");
            @SuppressWarnings("unchecked")
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            @SuppressWarnings("unchecked")
            var statements = (java.util.List<Map<String, Object>>) document.get("Statement");
            for (Map<String, Object> statement : statements) {
                if ("secretsmanager:GetSecretValue".equals(statement.get("Action"))) {
                    secretArns.add(String.valueOf(statement.get("Resource")));
                }
                if (String.valueOf(statement.get("Resource")).contains("arn:aws:dynamodb")) {
                    dynamoActions.add(statement.get("Action"));
                }
            }
        }
        assertTrue(
                secretArns.stream().anyMatch(arn -> arn.contains("/submit/operator-emails*")),
                "operator list not granted: " + secretArns);
        assertTrue(
                secretArns.stream().anyMatch(arn -> arn.contains("/submit/family-affiliate-emails*")),
                "family affiliate list not granted: " + secretArns);
        assertTrue(
                secretArns.stream().anyMatch(arn -> arn.contains("/submit/user-sub-hash-salt*")),
                "salt not granted: " + secretArns);
        assertEquals(
                java.util.List.of(
                        "dynamodb:GetItem",
                        "dynamodb:Query",
                        java.util.List.of("dynamodb:DescribeTable", "dynamodb:DescribeTimeToLive")),
                dynamoActions);
        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of("PASSES_DYNAMODB_TABLE_NAME", "docs-env-passes")))))));
    }

    @Test
    void lambdaDescribesOnlyTheNamedTablesAndHoldsNoWildcardOnDynamoDb() {
        Template template = synthOperatorSnapshotPublish("prod");

        var describedTables = new java.util.ArrayList<String>();
        for (Map<String, Object> policy :
                template.findResources("AWS::IAM::Policy").values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.get("Properties");
            @SuppressWarnings("unchecked")
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            @SuppressWarnings("unchecked")
            var statements = (java.util.List<Map<String, Object>>) document.get("Statement");
            for (Map<String, Object> statement : statements) {
                if (String.valueOf(statement.get("Action")).contains("dynamodb:DescribeTable")) {
                    describedTables.add(String.valueOf(statement.get("Resource")));
                }
            }
        }
        assertEquals(1, describedTables.size());
        assertTrue(describedTables.get(0).contains("table/docs-env-bundles"), describedTables.get(0));
        assertTrue(describedTables.get(0).contains("table/docs-env-receipts"), describedTables.get(0));
        assertTrue(!describedTables.get(0).contains("*"), "a wildcard on the described tables: " + describedTables);
    }

    @Test
    void lambdaDescribesTheLogGroupsOfItsOwnAccountInBothRegionsAndListsTheBuckets() {
        Template template = synthOperatorSnapshotPublish("prod");

        var logGroupResources = new java.util.ArrayList<String>();
        var listsBuckets = false;
        for (Map<String, Object> policy :
                template.findResources("AWS::IAM::Policy").values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.get("Properties");
            @SuppressWarnings("unchecked")
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            @SuppressWarnings("unchecked")
            var statements = (java.util.List<Map<String, Object>>) document.get("Statement");
            for (Map<String, Object> statement : statements) {
                if ("logs:DescribeLogGroups".equals(statement.get("Action"))) {
                    logGroupResources.add(String.valueOf(statement.get("Resource")));
                }
                if ("s3:ListAllMyBuckets".equals(statement.get("Action"))) {
                    listsBuckets = true;
                }
            }
        }
        assertEquals(1, logGroupResources.size(), "log group grants: " + logGroupResources);
        assertTrue(logGroupResources.get(0).contains("eu-west-2"), logGroupResources.get(0));
        assertTrue(logGroupResources.get(0).contains("us-east-1"), logGroupResources.get(0));
        assertTrue(listsBuckets, "the bucket list is not granted");
    }

    @Test
    void lambdaRunsAsTheRoleItsNameGivesTheCiReadRoleTrust() {
        Template template = synthOperatorSnapshotPublish("prod");
        var prefix = SubmitSharedNames.forDocs().envResourceNamePrefix;

        template.hasResourceProperties(
                "AWS::IAM::Role", Map.of("RoleName", OperatorSnapshotPublish.executionRoleName(prefix)));
        assertEquals(prefix + "-operator-snapshot", OperatorSnapshotPublish.executionRoleName(prefix));
    }

    @Test
    void lambdaReadsTheDeploymentsOfItsOwnEnvironmentOnly() {
        var statements = statementsOf(synthOperatorSnapshotPublish("prod"));

        assertEquals(List.of("*"), resourcesOf(statements, "cloudformation:ListStacks"));
        assertEquals(
                List.of("arn:aws:cloudformation:eu-west-2:111111111111:stack/prod-*-app-*/*"),
                resourcesOf(statements, "cloudformation:DescribeStacks"));
        assertEquals(
                List.of("arn:aws:cloudformation:eu-west-2:111111111111:stack/prod-*-app-*/*"),
                resourcesOf(statements, "cloudformation:DescribeStackEvents"));
        assertEquals(
                List.of("arn:aws:ssm:eu-west-2:111111111111:parameter/submit/prod/last-known-good-deployment"),
                resourcesOf(statements, "ssm:GetParameter"));
        assertEquals(
                List.of(
                        "arn:aws:ssm:eu-west-2:111111111111:parameter/submit/prod/slots",
                        "arn:aws:ssm:eu-west-2:111111111111:parameter/submit/prod/slots/*"),
                resourcesOf(statements, "ssm:GetParametersByPath"));
        var writes = statements.stream()
                .flatMap(statement -> actionList(statement).stream())
                .filter(action -> action.startsWith("cloudformation:") || action.startsWith("ssm:"))
                .filter(action -> !action.matches("cloudformation:(ListStacks|DescribeStacks|DescribeStackEvents)")
                        && !action.matches("ssm:(GetParameter|GetParametersByPath)"))
                .toList();
        assertEquals(List.of(), writes);
    }

    @Test
    void prodAssumesTheCiReadRoleWithItsExternalIdAndCiAssumesNone() {
        Template prod = synthOperatorSnapshotPublish("prod");
        var ciRoleArn = "arn:aws:iam::367191799875:role/ci-env-console-capture-read";

        assertEquals(List.of(ciRoleArn), resourcesOf(statementsOf(prod), "sts:AssumeRole"));
        prod.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "Environment",
                        Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "CI_DEPLOYMENTS_READ_ROLE_ARN",
                                        ciRoleArn,
                                        "CI_DEPLOYMENTS_READ_EXTERNAL_ID",
                                        "submit-console-capture"))))));

        Template ci = synthOperatorSnapshotPublish("ci");
        assertEquals(List.of(), resourcesOf(statementsOf(ci), "sts:AssumeRole"));
        assertTrue(!ci.findResources("AWS::Lambda::Function").toString().contains("CI_DEPLOYMENTS_READ_ROLE_ARN"));
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> statementsOf(Template template) {
        var statements = new java.util.ArrayList<Map<String, Object>>();
        for (Map<String, Object> policy :
                template.findResources("AWS::IAM::Policy").values()) {
            var properties = (Map<String, Object>) policy.get("Properties");
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            statements.addAll((List<Map<String, Object>>) document.get("Statement"));
        }
        return statements;
    }

    @SuppressWarnings("unchecked")
    private static List<String> actionList(Map<String, Object> statement) {
        var action = statement.get("Action");
        return action instanceof List<?> list ? (List<String>) list : List.of(String.valueOf(action));
    }

    @SuppressWarnings("unchecked")
    private static List<String> resourcesOf(List<Map<String, Object>> statements, String action) {
        return statements.stream()
                .filter(statement -> actionList(statement).contains(action))
                .flatMap(statement -> {
                    var resource = statement.get("Resource");
                    return resource instanceof List<?> list
                            ? ((List<Object>) list).stream().map(String::valueOf)
                            : java.util.stream.Stream.of(String.valueOf(resource));
                })
                .toList();
    }

    /**
     * The bucket ARN is an imported-by-name {@code Bucket.fromBucketName} reference, so
     * CloudFormation resolves it as an {@code Fn::Join} of the partition ref and the literal
     * bucket name/prefix, not a plain string - unwrap it to check the literal suffix.
     */
    @SuppressWarnings("unchecked")
    private static boolean resourceEndsWithSnapshotsGlob(Object resource) {
        if (resource instanceof String s) return s.endsWith("/snapshots/*");
        if (!(resource instanceof Map<?, ?> map)) return false;
        var joinParts = (java.util.List<Object>) map.get("Fn::Join");
        if (joinParts == null || joinParts.size() < 2) return false;
        var parts = (java.util.List<Object>) joinParts.get(1);
        var lastPart = parts.get(parts.size() - 1);
        return lastPart instanceof String s && s.endsWith("/snapshots/*");
    }
}
