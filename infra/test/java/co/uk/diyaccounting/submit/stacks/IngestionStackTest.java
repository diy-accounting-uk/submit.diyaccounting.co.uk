/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.Runtime;

class IngestionStackTest {

    private static IngestionStack synthIngestionStack() {
        return synthIngestionStack("docs", null, null);
    }

    // Defaults ga4PropertyId and ga4BigQueryProjectId to placeholder values so tests exercising
    // Stripe-only behaviour, including a "prod" envName, don't trip either blank-in-prod synth
    // failure below. Tests that specifically exercise GA4 wiring call the full overload directly.
    private static IngestionStack synthIngestionStack(
            String envName, String stripeSecretKeyArn, String stripeTestSecretKeyArn) {
        return synthIngestionStack(
                envName, stripeSecretKeyArn, stripeTestSecretKeyArn, "999000111", "docs-ga4", null, null);
    }

    private static IngestionStack synthIngestionStack(
            String envName, String stripeSecretKeyArn, String stripeTestSecretKeyArn, String ga4PropertyId) {
        return synthIngestionStack(
                envName, stripeSecretKeyArn, stripeTestSecretKeyArn, ga4PropertyId, "docs-ga4", null, null);
    }

    private static IngestionStack synthIngestionStack(
            String envName,
            String stripeSecretKeyArn,
            String stripeTestSecretKeyArn,
            String ga4PropertyId,
            String ga4BigQueryProjectId,
            String ga4BigQueryDatasetId,
            String ga4BigQueryLocation) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        var builder = IngestionStack.IngestionStackProps.builder()
                .env(Environment.builder()
                        .account("111111111111")
                        .region("eu-west-2")
                        .build())
                .crossRegionReferences(false)
                .envName(envName)
                .deploymentName(envName)
                .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                .cloudTrailEnabled("false")
                .sharedNames(sharedNames)
                .baseImageTag("latest");
        if (stripeSecretKeyArn != null) {
            builder.stripeSecretKeyArn(stripeSecretKeyArn);
        }
        if (stripeTestSecretKeyArn != null) {
            builder.stripeTestSecretKeyArn(stripeTestSecretKeyArn);
        }
        if (ga4PropertyId != null) {
            builder.ga4PropertyId(ga4PropertyId);
        }
        if (ga4BigQueryProjectId != null) {
            builder.ga4BigQueryProjectId(ga4BigQueryProjectId);
        }
        if (ga4BigQueryDatasetId != null) {
            builder.ga4BigQueryDatasetId(ga4BigQueryDatasetId);
        }
        if (ga4BigQueryLocation != null) {
            builder.ga4BigQueryLocation(ga4BigQueryLocation);
        }

        return new IngestionStack(app, "TestIngestionStack-" + envName, builder.build());
    }

    private static IngestionStack synthIngestionStackWithGithubApp(String githubAppId, String githubAppInstallationId) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        var builder = IngestionStack.IngestionStackProps.builder()
                .env(Environment.builder()
                        .account("111111111111")
                        .region("eu-west-2")
                        .build())
                .crossRegionReferences(false)
                .envName("docs")
                .deploymentName("docs")
                .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                .cloudTrailEnabled("false")
                .sharedNames(sharedNames)
                .baseImageTag("latest")
                .ga4PropertyId("999000111")
                .ga4BigQueryProjectId("docs-ga4");
        if (githubAppId != null) {
            builder.githubAppId(githubAppId);
        }
        if (githubAppInstallationId != null) {
            builder.githubAppInstallationId(githubAppInstallationId);
        }

        return new IngestionStack(
                app, "TestIngestionStack-githubapp-" + (githubAppId == null ? "unset" : "set"), builder.build());
    }

    private static final String COMPANY_BOOK_ID = "11111111-2222-4333-8444-555555555555";
    private static final String COMPANY_BOOK_OWNER_PREFIX = "a".repeat(64);

    private static IngestionStack synthIngestionStackWithCompanyBook(
            String testId, String companyBookId, String companyBookOwnerPrefix) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        var builder = IngestionStack.IngestionStackProps.builder()
                .env(Environment.builder()
                        .account("111111111111")
                        .region("eu-west-2")
                        .build())
                .crossRegionReferences(false)
                .envName("docs")
                .deploymentName("docs")
                .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                .cloudTrailEnabled("false")
                .sharedNames(sharedNames)
                .baseImageTag("latest")
                .ga4PropertyId("999000111")
                .ga4BigQueryProjectId("docs-ga4");
        if (companyBookId != null) {
            builder.companyBookId(companyBookId);
        }
        if (companyBookOwnerPrefix != null) {
            builder.companyBookOwnerPrefix(companyBookOwnerPrefix);
        }

        return new IngestionStack(app, "TestIngestionStack-companybook-" + testId, builder.build());
    }

    @Test
    @SuppressWarnings("unchecked")
    void spreadsheetsDownloadsPullRunsUnderTheRoleNameTheReadRoleTrustsAndOnlyProdIsGivenTheReadRole() {
        for (String envName : List.of("ci", "prod")) {
            Template template = Template.fromStack(synthIngestionStack(envName, null, null));
            template.hasResourceProperties(
                    "AWS::IAM::Role",
                    Match.objectLike(Map.of("RoleName", envName + "-env-spreadsheets-downloads-pull")));
            template.hasResourceProperties(
                    "AWS::IAM::Policy",
                    Match.objectLike(Map.of(
                            "PolicyDocument",
                            Match.objectLike(Map.of(
                                    "Statement",
                                    Match.arrayWith(List.of(Match.objectLike(Map.of(
                                            "Action",
                                            "sts:AssumeRole",
                                            "Resource",
                                            "arn:aws:iam::064390746177:role/spreadsheets-downloads-log-read")))))))));
            var function = template.findResources(
                            "AWS::Lambda::Function",
                            Match.objectLike(Map.of(
                                    "Properties",
                                    Match.objectLike(Map.of("FunctionName", "docs-env-spreadsheets-downloads-pull")))))
                    .values()
                    .iterator()
                    .next();
            var variables = (Map<String, Object>)
                    ((Map<String, Object>) ((Map<String, Object>) function.get("Properties")).get("Environment"))
                            .get("Variables");
            assertEquals("distribution-prod-spreadsheets-logs", variables.get("SPREADSHEETS_DOWNLOADS_LOG_GROUP"));
            assertEquals("us-east-1", variables.get("SPREADSHEETS_DOWNLOADS_LOG_REGION"));
            assertEquals(
                    "prod".equals(envName),
                    variables.containsKey("SPREADSHEETS_DOWNLOADS_READ_ROLE_ARN"),
                    envName + " is given the read role only on prod");
        }
    }

    @Test
    void stackWiresTheStripeAndBothGa4JobsByDefault() {
        IngestionStack ingestionStack = synthIngestionStack();
        Template template = Template.fromStack(ingestionStack);

        // Importing the lake bucket by name creates no bucket of its own. The constructor wires
        // five jobs: Stripe reconciliation, the GA4 Data API report pull, the GA4 BigQuery event
        // export pull, the GA4 daily aggregate pull and the operator effort pull; nothing else
        // self-registers yet. Every job's function name is stable across every redeploy of this
        // env-scoped stack, so their log groups go through the idempotent AwsCustomResource path,
        // adding one more Lambda function: the shared create-if-missing/retention singleton
        // provider. The AI vendor ranges pull runs on its own rule and adds one more, and the
        // spreadsheets downloads pull one more.
        template.resourceCountIs("AWS::S3::Bucket", 0);
        template.resourceCountIs("AWS::Lambda::Function", 9);

        // No per-job schedule, DLQ or DLQ-depth alarm any more: NightlyIngestionWorkflow's one
        // state machine and one scheduler schedule replace them. The GA4 daily pull Errors alarm
        // plus the state machine's ExecutionsFailed alarm; the ExecutionsMissed alarm is
        // prod-only. The AI vendor ranges pull's errors alarm makes three for a non-prod envName
        // ("docs"). The one rule is the AI vendor ranges pull's daily schedule.
        template.resourceCountIs("AWS::Events::Rule", 1);
        template.resourceCountIs("AWS::SQS::Queue", 0);
        template.resourceCountIs("AWS::CloudWatch::Alarm", 3);
        template.resourceCountIs("AWS::StepFunctions::StateMachine", 1);
        template.resourceCountIs("AWS::Scheduler::Schedule", 1);

        template.hasResourceProperties(
                "AWS::Lambda::Function", Match.objectLike(Map.of("FunctionName", "docs-env-stripe-reconcile")));
        template.hasResourceProperties(
                "AWS::Lambda::Function", Match.objectLike(Map.of("FunctionName", "docs-env-ga4-report-pull")));
        template.hasResourceProperties(
                "AWS::Lambda::Function", Match.objectLike(Map.of("FunctionName", "docs-env-ga4-event-export-pull")));
    }

    @Test
    void stripeReconciliationGetsScopedSecretAndSaltGrantsOnlyWhenArnsAreConfigured() {
        Template unconfigured = Template.fromStack(synthIngestionStack());
        // The salt grant is unconditional, so a secretsmanager:GetSecretValue statement always
        // exists; what must NOT exist without configured ARNs is a Stripe secret grant.
        unconfigured.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "secretsmanager:GetSecretValue",
                                        "Resource",
                                        Match.stringLikeRegexp(".*stripe.*"))))))))),
                0);

        Template configured = Template.fromStack(synthIngestionStack(
                "docs",
                "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/stripe/secret_key",
                "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/stripe/test_secret_key"));

        // Both the live and test secret grants carry the -* suffix Secrets Manager requires,
        // plus the salt secret grant every hashSub() caller needs.
        configured.hasResourceProperties(
                "AWS::IAM::Policy",
                Match.objectLike(
                        Map.of(
                                "PolicyDocument",
                                Match.objectLike(
                                        Map.of(
                                                "Statement",
                                                Match.arrayWith(
                                                        List.of(
                                                                Match.objectLike(
                                                                        Map.of(
                                                                                "Action",
                                                                                "secretsmanager:GetSecretValue",
                                                                                "Resource",
                                                                                "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/stripe/secret_key-*")),
                                                                Match.objectLike(
                                                                        Map.of(
                                                                                "Action",
                                                                                "secretsmanager:GetSecretValue",
                                                                                "Resource",
                                                                                "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/stripe/test_secret_key-*")),
                                                                Match.objectLike(
                                                                        Map.of(
                                                                                "Action",
                                                                                "secretsmanager:GetSecretValue",
                                                                                "Resource",
                                                                                "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/user-sub-hash-salt*")))))))));
    }

    @Test
    @SuppressWarnings("unchecked")
    void operatorEffortPullGetsGithubAppEnvVarsAndSecretGrantOnlyWhenConfigured() {
        Template unconfigured = Template.fromStack(synthIngestionStackWithGithubApp(null, null));
        var unconfiguredFunctions = unconfigured.findResources(
                "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", "docs-env-operator-effort-pull")));
        assertEquals(1, unconfiguredFunctions.size());
        var unconfiguredEnv = environmentVariablesOf(unconfiguredFunctions);
        assertFalse(unconfiguredEnv.containsKey("GITHUB_APP_ID"));
        assertFalse(unconfiguredEnv.containsKey("GITHUB_APP_INSTALLATION_ID"));
        assertFalse(unconfiguredEnv.containsKey("GITHUB_APP_PRIVATE_KEY_SECRET_ID"));

        Template configured = Template.fromStack(synthIngestionStackWithGithubApp("123456", "78901234"));
        var configuredFunctions = configured.findResources(
                "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", "docs-env-operator-effort-pull")));
        assertEquals(1, configuredFunctions.size());
        var configuredEnv = environmentVariablesOf(configuredFunctions);
        assertEquals("123456", configuredEnv.get("GITHUB_APP_ID"));
        assertEquals("78901234", configuredEnv.get("GITHUB_APP_INSTALLATION_ID"));
        assertEquals("docs/submit/github/ops_app_private_key", configuredEnv.get("GITHUB_APP_PRIVATE_KEY_SECRET_ID"));

        var grantResources = configured.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> "secretsmanager:GetSecretValue".equals(statement.get("Action")))
                .map(statement -> String.valueOf(statement.get("Resource")))
                .filter(resource -> resource.contains("ops_app_private_key"))
                .toList();
        assertEquals(
                List.of(
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/github/ops_app_private_key-*"),
                grantResources);
    }

    @Test
    void stripeReconciliationCanOnlyPutObjectsUnderItsOwnLakePrefix() {
        Template template = Template.fromStack(synthIngestionStack());

        // The bucket is imported by name, so its ARN is an unresolved token: the Resource here
        // synthesizes as an Fn::Join, not a plain string, hence the manual walk rather than a
        // Match.stringLikeRegexp against the whole statement.
        var policies = template.findResources("AWS::IAM::Policy");
        var found = policies.values().stream().anyMatch(policy -> {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.get("Properties");
            @SuppressWarnings("unchecked")
            var policyDocument = (Map<String, Object>) properties.get("PolicyDocument");
            @SuppressWarnings("unchecked")
            var statements = (List<Map<String, Object>>) policyDocument.get("Statement");
            return statements.stream()
                    .anyMatch(statement -> "s3:PutObject".equals(statement.get("Action"))
                            && endsWithCuratedStripeWildcard(statement.get("Resource")));
        });

        assertTrue(found, "expected an s3:PutObject statement scoped to .../curated/stripe/*");
    }

    private static boolean endsWithCuratedStripeWildcard(Object resource) {
        if (resource instanceof String s) {
            return s.endsWith("/curated/stripe/*");
        }
        if (resource instanceof Map<?, ?> map) {
            var join = (List<?>) map.get("Fn::Join");
            if (join == null || join.size() < 2) return false;
            var parts = (List<?>) join.get(1);
            var last = parts.get(parts.size() - 1);
            return last instanceof String s && s.endsWith("/curated/stripe/*");
        }
        return false;
    }

    @Test
    void registerIngestionJobWiresOnlyAnErrorsAlarmWithNoDlqOrRule() {
        IngestionStack ingestionStack = synthIngestionStack();
        var jobLambda = Function.Builder.create(ingestionStack, "TestJobLambda")
                .functionName("docs-env-test-job")
                .runtime(Runtime.NODEJS_24_X)
                .handler("index.handler")
                .code(Code.fromInline("exports.handler = async () => {};"))
                .build();

        ingestionStack.registerIngestionJob("TestJob", "docs-env-test-job", jobLambda, "Test ingestion job");

        Template template = Template.fromStack(ingestionStack);

        // No DLQ or rule of its own: the nightly state machine invokes every job directly. The one
        // rule is the AI vendor ranges pull's.
        template.resourceCountIs("AWS::SQS::Queue", 0);
        template.resourceCountIs("AWS::Events::Rule", 1);

        // The GA4 daily pull's errors alarm (its hourly rule runs outside the state machine) plus
        // the state machine's ExecutionsFailed alarm plus the AI vendor ranges pull's errors alarm
        // plus this test's own job alarm. The jobs that only the state machine runs have no
        // errors alarm.
        template.resourceCountIs("AWS::CloudWatch::Alarm", 4);
        var alarms = template.findResources("AWS::CloudWatch::Alarm");
        for (Map<String, Object> alarm : alarms.values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) alarm.get("Properties");
            assertFalse(properties.containsKey("AlarmActions"), "alarm should have no SNS action: " + properties);
        }

        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName", "docs-env-test-job-errors",
                        "MetricName", "Errors",
                        "Namespace", "AWS/Lambda",
                        "ComparisonOperator", "GreaterThanOrEqualToThreshold",
                        "Threshold", 1)));
    }

    @Test
    void onlyJobsOutsideTheRetriedChainHaveAnErrorsAlarmAndTheStateMachineAlarmsOnFailure() {
        Template template = Template.fromStack(synthIngestionStack());

        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm", Match.objectLike(Map.of("AlarmName", "docs-env-analytics-nightly-failed")));
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm", Match.objectLike(Map.of("AlarmName", "docs-env-ga4-daily-pull-errors")));

        var alarmNames = template.findResources("AWS::CloudWatch::Alarm").values().stream()
                .map(alarm -> ((Map<?, ?>) alarm.get("Properties")).get("AlarmName"))
                .toList();
        for (var retriedJob : List.of(
                "stripe-reconcile",
                "ga4-report-pull",
                "ga4-event-export-pull",
                "operator-effort-pull",
                "fx-rate-pull")) {
            assertFalse(
                    alarmNames.contains("docs-env-" + retriedJob + "-errors"),
                    retriedJob + " is retried by the state machine and has no errors alarm");
        }
    }

    @Test
    void blankGa4PropertyIdFailsSynthInProdButNotElsewhere() {
        assertThrows(
                IllegalStateException.class,
                () -> synthIngestionStack("prod", null, null, null),
                "a blank ga4PropertyId in prod must fail synth, not silently run with no property configured");

        // Same blank property id, non-prod envName: synth succeeds, matching the ci-deploys-fine-
        // before-the-operator-creates-the-service-account guarantee the design calls for.
        Template template = Template.fromStack(synthIngestionStack("docs", null, null, null));
        template.resourceCountIs("AWS::Lambda::Function", 9);
    }

    @Test
    void blankGa4BigQueryProjectIdFailsSynthInProdButNotElsewhere() {
        assertThrows(
                IllegalStateException.class,
                () -> synthIngestionStack("prod", null, null, "999000111", null, null, null),
                "a blank ga4BigQueryProjectId in prod must fail synth, not silently run with the job misconfigured");

        // Same blank project id, non-prod envName: synth succeeds, matching the ci-deploys-fine-
        // before-the-operator-grants-BigQuery-access guarantee the design calls for.
        Template template = Template.fromStack(synthIngestionStack("docs", null, null, "999000111", null, null, null));
        template.resourceCountIs("AWS::Lambda::Function", 9);
    }

    @Test
    void ga4PropertyIdEnvVarIsOmittedWhenBlankAndPresentWhenConfigured() {
        Template blank = Template.fromStack(synthIngestionStack("docs", null, null, null));
        var blankFunctions = blank.findResources(
                "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", "docs-env-ga4-report-pull")));
        assertEquals(1, blankFunctions.size());
        assertFalse(
                environmentVariablesOf(blankFunctions).containsKey("GA4_PROPERTY_ID"),
                "GA4_PROPERTY_ID must not be set when ga4PropertyId is blank");

        Template configured = Template.fromStack(synthIngestionStack("docs", null, null, "523400333"));
        configured.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "docs-env-ga4-report-pull",
                        "Environment",
                        Match.objectLike(
                                Map.of("Variables", Match.objectLike(Map.of("GA4_PROPERTY_ID", "523400333")))))));
    }

    @Test
    void ga4ReportPullCanOnlyPutObjectsUnderItsOwnLakePrefix() {
        Template template = Template.fromStack(synthIngestionStack());

        // The bucket is imported by name, so its ARN is an unresolved token: the Resource here
        // synthesizes as an Fn::Join, not a plain string, hence the manual walk rather than a
        // Match.stringLikeRegexp against the whole statement.
        var policies = template.findResources("AWS::IAM::Policy");
        var found = policies.values().stream().anyMatch(policy -> {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.get("Properties");
            @SuppressWarnings("unchecked")
            var policyDocument = (Map<String, Object>) properties.get("PolicyDocument");
            @SuppressWarnings("unchecked")
            var statements = (List<Map<String, Object>>) policyDocument.get("Statement");
            return statements.stream()
                    .anyMatch(statement -> "s3:PutObject".equals(statement.get("Action"))
                            && endsWithCuratedGa4Wildcard(statement.get("Resource")));
        });

        assertTrue(found, "expected an s3:PutObject statement scoped to .../curated/ga4/*");
    }

    @Test
    void ga4ReportPullCanPutSearchConsoleObjectsUnderTheirOwnPrefix() {
        Template template = Template.fromStack(synthIngestionStack());

        var found = template.findResources("AWS::IAM::Policy").values().stream().anyMatch(policy -> {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.get("Properties");
            @SuppressWarnings("unchecked")
            var policyDocument = (Map<String, Object>) properties.get("PolicyDocument");
            @SuppressWarnings("unchecked")
            var statements = (List<Map<String, Object>>) policyDocument.get("Statement");
            return statements.stream()
                    .anyMatch(statement -> "s3:PutObject".equals(statement.get("Action"))
                            && endsWithWildcard(statement.get("Resource"), "/curated/searchconsole/*"));
        });

        assertTrue(found, "expected an s3:PutObject statement scoped to .../curated/searchconsole/*");
    }

    private static boolean endsWithCuratedGa4Wildcard(Object resource) {
        return endsWithWildcard(resource, "/curated/ga4/*");
    }

    private static boolean endsWithWildcard(Object resource, String suffix) {
        if (resource instanceof String s) {
            return s.endsWith(suffix);
        }
        if (resource instanceof Map<?, ?> map) {
            var join = (List<?>) map.get("Fn::Join");
            if (join == null || join.size() < 2) return false;
            var parts = (List<?>) join.get(1);
            var last = parts.get(parts.size() - 1);
            return last instanceof String s && s.endsWith(suffix);
        }
        return false;
    }

    @Test
    void ga4BigQueryConfigEnvVarsAreOmittedWhenBlankAndPresentWhenConfigured() {
        Template blank = Template.fromStack(synthIngestionStack("docs", null, null, "999000111", null, null, null));
        var blankFunctions = blank.findResources(
                "AWS::Lambda::Function",
                Map.of("Properties", Map.of("FunctionName", "docs-env-ga4-event-export-pull")));
        assertEquals(1, blankFunctions.size());
        var blankEnv = environmentVariablesOf(blankFunctions);
        assertFalse(blankEnv.containsKey("GA4_BIGQUERY_PROJECT_ID"));
        assertFalse(blankEnv.containsKey("GA4_BIGQUERY_DATASET_ID"));
        assertFalse(blankEnv.containsKey("GA4_BIGQUERY_LOCATION"));

        Template configured = Template.fromStack(synthIngestionStack(
                "docs", null, null, "999000111", "diyaccounting-ga4", "analytics_523400333", "europe-west2"));
        configured.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "docs-env-ga4-event-export-pull",
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "GA4_BIGQUERY_PROJECT_ID",
                                        "diyaccounting-ga4",
                                        "GA4_BIGQUERY_DATASET_ID",
                                        "analytics_523400333",
                                        "GA4_BIGQUERY_LOCATION",
                                        "europe-west2")))))));
    }

    @Test
    void aiVendorRangesPullRunsDailyBeforeTheNightlyWorkflowWithItsOwnAlarmAndLakePrefix() {
        Template template = Template.fromStack(synthIngestionStack());

        template.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "Name",
                        "docs-env-ai-vendor-ranges-pull-schedule",
                        "ScheduleExpression",
                        "cron(50 1 * * ? *)",
                        "Targets",
                        Match.arrayWith(
                                List.of(Match.objectLike(Map.of("RetryPolicy", Map.of("MaximumRetryAttempts", 0))))))));
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of("AlarmName", "docs-env-ai-vendor-ranges-pull-errors")));
        assertTrue(
                actionResources(template, "s3:ListBucket").stream()
                        .allMatch(resource -> resource.contains("analytics-lake")),
                "the only list grant in the stack is the ranges job's, on the lake");
        @SuppressWarnings("unchecked")
        var readWriteResources = template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> List.of("s3:GetObject", "s3:PutObject").equals(statement.get("Action")))
                .map(statement -> resourceAsString(statement.get("Resource")))
                .toList();
        assertEquals(1, readWriteResources.size(), "one statement reads and writes the ranges object");
        assertTrue(
                readWriteResources.get(0).endsWith("/reference/ai_vendor_ranges/*"),
                "the ranges job reads and writes only its own reference prefix: " + readWriteResources);
    }

    @Test
    void hourlyGa4SessionsPullIsScheduledInProdOnly() {
        Template prod = Template.fromStack(synthIngestionStack(
                "prod", null, null, "523400333", "diyaccounting-ga4", "analytics_523400333", "europe-west2"));
        prod.resourceCountIs("AWS::Events::Rule", 2);
        prod.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "Name",
                        "docs-env-ga4-daily-pull-hourly-schedule",
                        "ScheduleExpression",
                        "cron(20 * * * ? *)",
                        "Targets",
                        Match.arrayWith(List.of(Match.objectLike(Map.of("Input", "{\"mode\":\"hourly\"}")))))));

        Template ci = Template.fromStack(synthIngestionStack(
                "ci", null, null, "552917343", "diyaccounting-ga4", "analytics_552917343", "europe-west2"));
        ci.resourceCountIs("AWS::Events::Rule", 1);
    }

    @Test
    void ga4EventExportPullCanOnlyPutObjectsUnderItsOwnLakePrefix() {
        Template template = Template.fromStack(synthIngestionStack());

        var policies = template.findResources("AWS::IAM::Policy");
        var found = policies.values().stream().anyMatch(policy -> {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.get("Properties");
            @SuppressWarnings("unchecked")
            var policyDocument = (Map<String, Object>) properties.get("PolicyDocument");
            @SuppressWarnings("unchecked")
            var statements = (List<Map<String, Object>>) policyDocument.get("Statement");
            return statements.stream()
                    .anyMatch(statement -> "s3:PutObject".equals(statement.get("Action"))
                            && endsWithCuratedGa4BqWildcard(statement.get("Resource")));
        });

        assertTrue(found, "expected an s3:PutObject statement scoped to .../curated/ga4_bq/*");
    }

    private static boolean endsWithCuratedGa4BqWildcard(Object resource) {
        if (resource instanceof String s) {
            return s.endsWith("/curated/ga4_bq/*");
        }
        if (resource instanceof Map<?, ?> map) {
            var join = (List<?>) map.get("Fn::Join");
            if (join == null || join.size() < 2) return false;
            var parts = (List<?>) join.get(1);
            var last = parts.get(parts.size() - 1);
            return last instanceof String s && s.endsWith("/curated/ga4_bq/*");
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> environmentVariablesOf(Map<String, Map<String, Object>> functions) {
        var resource = functions.values().iterator().next();
        var properties = (Map<String, Object>) resource.get("Properties");
        var environment = (Map<String, Object>) properties.get("Environment");
        return (Map<String, Object>) environment.get("Variables");
    }

    @Test
    void ga4JobsCarryTheFederationVariablesForTheirEnvironment() {
        Template ci =
                Template.fromStack(synthIngestionStack("ci", null, null, "552917343", "diyaccounting-ga4", null, null));
        for (String functionName :
                List.of("docs-env-ga4-report-pull", "docs-env-ga4-event-export-pull", "docs-env-ga4-daily-pull")) {
            var functions = ci.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size(), functionName);
            var env = environmentVariablesOf(functions);
            assertEquals(
                    "//iam.googleapis.com/projects/958354756046/locations/global/workloadIdentityPools/submit-federation/providers/aws-ci",
                    env.get("GOOGLE_WIF_AUDIENCE"),
                    functionName);
            assertEquals(
                    "ga4-report-pull@diyaccounting-ga4.iam.gserviceaccount.com",
                    env.get("GA4_SERVICE_ACCOUNT_EMAIL"),
                    functionName);
        }

        Template docs = Template.fromStack(synthIngestionStack("docs", null, null, null));
        var reportPull = docs.findResources(
                "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", "docs-env-ga4-report-pull")));
        var env = environmentVariablesOf(reportPull);
        assertTrue(((String) env.get("GOOGLE_WIF_AUDIENCE")).endsWith("/providers/aws-docs"));
    }

    private static IngestionStack synthIngestionStackWithAds(String testId, boolean adsCostPullEnabled) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        var props = IngestionStack.IngestionStackProps.builder()
                .env(Environment.builder()
                        .account("111111111111")
                        .region("eu-west-2")
                        .build())
                .crossRegionReferences(false)
                .envName("docs")
                .deploymentName("docs")
                .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                .cloudTrailEnabled("false")
                .sharedNames(sharedNames)
                .baseImageTag("latest")
                .ga4PropertyId("999000111")
                .ga4BigQueryProjectId("docs-ga4")
                .adsCostPullEnabled(adsCostPullEnabled)
                .build();

        return new IngestionStack(app, "TestIngestionStack-ads-" + testId, props);
    }

    @Test
    void adsCostPullJobExistsOnlyWhenAdsCostPullIsEnabled() {
        Template disabled = Template.fromStack(synthIngestionStackWithAds("disabled", false));

        disabled.resourceCountIs("AWS::Lambda::Function", 9);
        assertEquals(
                0,
                disabled.findResources(
                                "AWS::Lambda::Function",
                                Map.of("Properties", Map.of("FunctionName", "docs-env-ms-ads-cost-pull")))
                        .size());
        assertEquals(
                0,
                disabled.findResources(
                                "AWS::Lambda::Function",
                                Map.of("Properties", Map.of("FunctionName", "docs-env-ads-cost-pull")))
                        .size());
        assertFalse(
                joinedDefinitionString(disabled).contains("\"Ads cost pull\":{"),
                "a disabled Ads cost pull should leave the workflow without its branch");
        assertFalse(
                joinedDefinitionString(disabled).contains("\"Microsoft Ads cost pull\":{"),
                "a disabled Ads cost pull should leave the workflow without the Microsoft branch");

        Template enabled = Template.fromStack(synthIngestionStackWithAds("enabled", true));

        enabled.resourceCountIs("AWS::Lambda::Function", 11);
        assertEquals(
                1,
                enabled.findResources(
                                "AWS::Lambda::Function",
                                Map.of("Properties", Map.of("FunctionName", "docs-env-ms-ads-cost-pull")))
                        .size());
        assertEquals(
                1,
                enabled.findResources(
                                "AWS::Lambda::Function",
                                Map.of("Properties", Map.of("FunctionName", "docs-env-ads-cost-pull")))
                        .size());
        assertTrue(
                joinedDefinitionString(enabled).contains("\"Ads cost pull\":{"),
                "an enabled Ads cost pull should add its branch to the workflow");
        assertTrue(
                joinedDefinitionString(enabled).contains("\"Microsoft Ads cost pull\":{"),
                "an enabled Ads cost pull should add the Microsoft branch to the workflow");
    }

    @Test
    @SuppressWarnings("unchecked")
    void adsCostPullCanOnlyPutUnderCuratedAdsAndReadItsTwoSecretsByArn() {
        Template template = Template.fromStack(synthIngestionStackWithAds("scoped", true));

        assertTrue(
                actionResources(template, "s3:PutObject").stream()
                        .anyMatch(resource -> resource.endsWith("/curated/ads/*")),
                "expected an s3:PutObject statement scoped to .../curated/ads/*");

        var secretStatements = template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> "secretsmanager:GetSecretValue".equals(statement.get("Action")))
                .filter(statement -> statement.get("Resource") instanceof List)
                .toList();
        assertEquals(2, secretStatements.size());
        assertTrue(
                secretStatements.stream()
                        .anyMatch(
                                statement -> statement
                                        .get("Resource")
                                        .equals(
                                                List.of(
                                                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/youtube/oauth_client-*",
                                                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/google/ads/refresh_token-*"))),
                "the Google Ads pull reads its two secrets");

        var lambdaEnvironment = environmentVariablesOf(template.findResources(
                "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", "docs-env-ads-cost-pull"))));
        assertEquals(
                "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/youtube/oauth_client",
                lambdaEnvironment.get("ADS_OAUTH_CLIENT_SECRET_ARN"));
        assertEquals(
                "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/google/ads/refresh_token",
                lambdaEnvironment.get("ADS_REFRESH_TOKEN_SECRET_ARN"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void msAdsCostPullReadsOnlyTheThreeMicrosoftAdsSecretsAndPutsUnderCuratedAds() {
        Template template = Template.fromStack(synthIngestionStackWithAds("ms-scoped", true));

        var secretStatements = template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> "secretsmanager:GetSecretValue".equals(statement.get("Action")))
                .filter(statement -> statement.get("Resource") instanceof List)
                .filter(statement -> ((List<String>) statement.get("Resource")).size() == 3)
                .toList();
        assertEquals(1, secretStatements.size());
        assertEquals(
                List.of(
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/microsoft-ads/developer_token-*",
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/microsoft-ads/google_refresh_token-*",
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/youtube/oauth_client-*"),
                secretStatements.get(0).get("Resource"));

        var lambdaEnvironment = environmentVariablesOf(template.findResources(
                "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", "docs-env-ms-ads-cost-pull"))));
        assertTrue(lambdaEnvironment.containsKey("ANALYTICS_LAKE_BUCKET_NAME"));
        assertFalse(lambdaEnvironment.keySet().stream().anyMatch(key -> key.endsWith("_SECRET_ARN")));
    }

    @Test
    void fxRatePullExistsInEveryEnvironmentAndCanOnlyPutUnderCuratedFx() {
        Template template = Template.fromStack(synthIngestionStack());

        template.hasResourceProperties(
                "AWS::Lambda::Function", Match.objectLike(Map.of("FunctionName", "docs-env-fx-rate-pull")));
        assertTrue(
                actionResources(template, "s3:PutObject").stream()
                        .anyMatch(resource -> resource.endsWith("/curated/fx/*")),
                "expected an s3:PutObject statement scoped to .../curated/fx/*");
    }

    private static IngestionStack synthIngestionStackWithPaypal(String testId, boolean paypalPullEnabled) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        var props = IngestionStack.IngestionStackProps.builder()
                .env(Environment.builder()
                        .account("111111111111")
                        .region("eu-west-2")
                        .build())
                .crossRegionReferences(false)
                .envName("docs")
                .deploymentName("docs")
                .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                .cloudTrailEnabled("false")
                .sharedNames(sharedNames)
                .baseImageTag("latest")
                .ga4PropertyId("999000111")
                .ga4BigQueryProjectId("docs-ga4")
                .paypalPullEnabled(paypalPullEnabled)
                .build();

        return new IngestionStack(app, "TestIngestionStack-paypal-" + testId, props);
    }

    @Test
    void paypalDonationsPullJobExistsOnlyWhenPaypalPullIsEnabled() {
        Template disabled = Template.fromStack(synthIngestionStackWithPaypal("disabled", false));

        disabled.resourceCountIs("AWS::Lambda::Function", 9);
        assertEquals(
                0,
                disabled.findResources(
                                "AWS::Lambda::Function",
                                Map.of("Properties", Map.of("FunctionName", "docs-env-paypal-donations-pull")))
                        .size());
        assertFalse(
                joinedDefinitionString(disabled).contains("\"PayPal donations pull\":{"),
                "a disabled PayPal pull should leave the workflow without its branch");

        Template enabled = Template.fromStack(synthIngestionStackWithPaypal("enabled", true));

        enabled.resourceCountIs("AWS::Lambda::Function", 10);
        assertEquals(
                1,
                enabled.findResources(
                                "AWS::Lambda::Function",
                                Map.of("Properties", Map.of("FunctionName", "docs-env-paypal-donations-pull")))
                        .size());
        assertTrue(
                joinedDefinitionString(enabled).contains("\"PayPal donations pull\":{"),
                "an enabled PayPal pull should add its branch to the workflow");
    }

    @Test
    @SuppressWarnings("unchecked")
    void paypalDonationsPullCanOnlyPutUnderCuratedPaypalAndReadItsTwoSecrets() {
        Template template = Template.fromStack(synthIngestionStackWithPaypal("scoped", true));

        assertTrue(
                actionResources(template, "s3:PutObject").stream()
                        .anyMatch(resource -> resource.endsWith("/curated/paypal/*")),
                "expected an s3:PutObject statement scoped to .../curated/paypal/*");

        var secretStatements = template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> "secretsmanager:GetSecretValue".equals(statement.get("Action")))
                .filter(statement -> statement.get("Resource") instanceof List)
                .toList();
        assertEquals(1, secretStatements.size());
        assertEquals(
                List.of(
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/paypal/client_id-*",
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/paypal/client_secret-*"),
                secretStatements.get(0).get("Resource"));
    }

    @Test
    void companyBookPullJobAndDiyaGlGrantExistOnlyWhenBothValuesAreConfigured() {
        Template unconfigured = Template.fromStack(synthIngestionStackWithCompanyBook("unconfigured", null, null));

        unconfigured.resourceCountIs("AWS::Lambda::Function", 9);
        assertEquals(
                0,
                unconfigured
                        .findResources(
                                "AWS::Lambda::Function",
                                Map.of("Properties", Map.of("FunctionName", "docs-env-company-book-pull")))
                        .size());
        assertEquals(0, actionResources(unconfigured, "s3:GetObject").size());

        var definitionText = joinedDefinitionString(unconfigured);
        assertFalse(
                definitionText.contains("\"company book pull\":{"),
                "the unconfigured workflow should keep its five parallel branches, no sixth");

        Template configured = Template.fromStack(
                synthIngestionStackWithCompanyBook("configured", COMPANY_BOOK_ID, COMPANY_BOOK_OWNER_PREFIX));

        configured.resourceCountIs("AWS::Lambda::Function", 10);
        assertEquals(
                1,
                configured
                        .findResources(
                                "AWS::Lambda::Function",
                                Map.of("Properties", Map.of("FunctionName", "docs-env-company-book-pull")))
                        .size());
        assertTrue(
                joinedDefinitionString(configured).contains("\"company book pull\":{"),
                "the configured workflow should carry a sixth branch for the company book pull job");
    }

    @Test
    void companyBookPullCanOnlyGetItsOwnBookPrefixAndPutObjectsUnderCuratedFinance() {
        Template template = Template.fromStack(
                synthIngestionStackWithCompanyBook("scoped", COMPANY_BOOK_ID, COMPANY_BOOK_OWNER_PREFIX));

        var getObjectResources = actionResources(template, "s3:GetObject");
        assertEquals(
                List.of("arn:aws:s3:::docs-env-diya-gl-111111111111/users/" + COMPANY_BOOK_OWNER_PREFIX + "/books/"
                        + COMPANY_BOOK_ID + "/*"),
                getObjectResources);

        var putObjectResources = actionResources(template, "s3:PutObject");
        assertTrue(
                putObjectResources.stream().anyMatch(resource -> resource.endsWith("/curated/finance/*")),
                "expected an s3:PutObject statement scoped to .../curated/finance/*: " + putObjectResources);
    }

    @Test
    void companyBookPullFunctionGetsNoListBucketAndNoSecretGrant() {
        Template template = Template.fromStack(
                synthIngestionStackWithCompanyBook("noextras", COMPANY_BOOK_ID, COMPANY_BOOK_OWNER_PREFIX));

        assertTrue(
                actionResources(template, "s3:ListBucket").stream().noneMatch(resource -> resource.contains("diya-gl")),
                "the company book pull job's role should carry no list grant on the DIYA-GL books bucket");
        assertTrue(
                actionResources(template, "secretsmanager:GetSecretValue").stream()
                        .noneMatch(resource -> resource.contains("diya-gl")),
                "the company book pull job's role should carry no secret grant");
    }

    @Test
    void malformedCompanyBookIdOrOwnerPrefixFailsSynth() {
        assertThrows(
                IllegalStateException.class,
                () -> synthIngestionStackWithCompanyBook("bad-id", "not-a-uuid", COMPANY_BOOK_OWNER_PREFIX),
                "a malformed companyBookId must fail synth, not silently produce a wrong grant");
        assertThrows(
                IllegalStateException.class,
                () -> synthIngestionStackWithCompanyBook("bad-prefix", COMPANY_BOOK_ID, "TOO-SHORT"),
                "a malformed companyBookOwnerPrefix must fail synth, not silently produce a wrong grant");
    }

    @SuppressWarnings("unchecked")
    private static List<String> actionResources(Template template, String action) {
        var policies = template.findResources("AWS::IAM::Policy");
        return policies.values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> action.equals(statement.get("Action")))
                .map(statement -> resourceAsString(statement.get("Resource")))
                .filter(resource -> resource != null)
                .toList();
    }

    @SuppressWarnings("unchecked")
    private static String resourceAsString(Object resource) {
        if (resource instanceof String s) {
            return s;
        }
        if (resource instanceof Map<?, ?> map) {
            var join = (List<Object>) map.get("Fn::Join");
            if (join == null || join.size() < 2) return null;
            var parts = (List<Object>) join.get(1);
            var builder = new StringBuilder();
            for (Object part : parts) {
                if (part instanceof String s) {
                    builder.append(s);
                }
            }
            return builder.toString();
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private static String joinedDefinitionString(Template template) {
        var stateMachines = template.findResources("AWS::StepFunctions::StateMachine");
        assertEquals(1, stateMachines.size());
        var resource = stateMachines.values().iterator().next();
        var properties = (Map<String, Object>) resource.get("Properties");
        var definitionString = properties.get("DefinitionString");
        if (definitionString instanceof String s) {
            return s;
        }
        var join = (Map<String, Object>) definitionString;
        var parts = (List<Object>) join.get("Fn::Join");
        var pieces = (List<Object>) parts.get(1);
        var builder = new StringBuilder();
        for (Object piece : pieces) {
            if (piece instanceof String s) {
                builder.append(s);
            }
        }
        return builder.toString();
    }
}
