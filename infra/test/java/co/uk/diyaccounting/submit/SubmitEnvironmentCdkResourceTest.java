/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.jetbrains.annotations.NotNull;
import org.junit.jupiter.api.Test;
import org.junitpioneer.jupiter.SetEnvironmentVariable;
import software.amazon.awscdk.App;
import software.amazon.awscdk.AppProps;
import software.amazon.awscdk.CfnElement;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

@SetEnvironmentVariable.SetEnvironmentVariables({
    @SetEnvironmentVariable(key = "ENVIRONMENT_NAME", value = "test"),
    @SetEnvironmentVariable(key = "DEPLOYMENT_NAME", value = "tt-witheight"),
    @SetEnvironmentVariable(
            key = "GOOGLE_CLIENT_SECRET_ARN",
            value = "arn:aws:secretsmanager:us-east-1:111111111111:secret:tt-witheight-google-secret"),
    @SetEnvironmentVariable(
            key = "MICROSOFT_CLIENT_SECRET_ARN",
            value = "arn:aws:secretsmanager:us-east-1:111111111111:secret:tt-witheight-microsoft-secret"),
    @SetEnvironmentVariable(key = "CLOUD_TRAIL_ENABLED", value = "true"),
    @SetEnvironmentVariable(key = "ACCESS_LOG_GROUP_RETENTION_PERIOD_DAYS", value = "1"),
    @SetEnvironmentVariable(key = "DYNAMODB_RETAIN_RECEIPTS_TABLE", value = "false"),
    @SetEnvironmentVariable(key = "HOLDING_DOC_ROOT_PATH", value = "./web/holding"),
    @SetEnvironmentVariable(key = "DEVELOPER_DOC_ROOT_PATH", value = "./web/developer"),
    @SetEnvironmentVariable(key = "MARKETING_DOC_ROOT_PATH", value = "./web/marketing"),
    @SetEnvironmentVariable(key = "CDK_DEFAULT_ACCOUNT", value = "111111111111"),
    @SetEnvironmentVariable(key = "LAKE_ACCOUNT_ID", value = "111111111111"),
    @SetEnvironmentVariable(key = "CDK_DEFAULT_REGION", value = "us-east-1"),
})
@WithFilingFeeSettings
class SubmitEnvironmentCdkResourceTest {

    private static final int TRAIL_LOG_GROUP_RETENTION_DAYS = 7;

    @Test
    void everyLambdaThatPublishesActivityEventsCanReadTheOperatorList() throws IOException {
        // 1) Load the CDK context from cdk-environment/cdk.json
        Path cdkJsonPath = Path.of("cdk-environment/cdk.json").toAbsolutePath();
        Map<String, Object> ctx = buildContextPropertyMapFromCdkJsonPath(cdkJsonPath);

        // Normalize to keys expected by SubmitEnvironmentProps if provided via cdk-environment
        if (ctx.containsKey("apexActiveLabel")) {
            ctx.put("activeLabel", ctx.get("apexActiveLabel"));
        }
        if (ctx.containsKey("apexDeploymentOrigins")) {
            ctx.put("deploymentOriginsCsv", ctx.get("apexDeploymentOrigins"));
        }
        // Use a syntactically valid fake ACM certificate ARN so CDK doesn't reject the ARN format
        ctx.put(
                "certificateArn",
                "arn:aws:acm:us-east-1:111111111111:certificate/12345678-1234-1234-1234-123456789012");
        ctx.put(
                "holdingCertificateArn",
                "arn:aws:acm:us-east-1:111111111111:certificate/12345678-1234-1234-1234-123456789012");

        App app = new App(AppProps.builder().context(ctx).build());

        // 2) Load props using the application loader to mimic real execution
        SubmitEnvironment.SubmitEnvironmentProps appProps = SubmitEnvironment.loadAppProps(app, "cdk-environment/");

        // 3) Build the environment and synth
        new SubmitEnvironment(app, appProps);
        app.synth();

        var result = ActivityPublisherGrants.check(app);
        assertTrue(result.checked() > 0, "no Lambda names ACTIVITY_BUS_NAME");
        assertEquals(List.of(), result.ungranted());
    }

    @Test
    void shouldCreateEnvironmentStacksWithResources() throws IOException {
        // 1) Load the CDK context from cdk-environment/cdk.json
        Path cdkJsonPath = Path.of("cdk-environment/cdk.json").toAbsolutePath();
        Map<String, Object> ctx = buildContextPropertyMapFromCdkJsonPath(cdkJsonPath);

        // Normalize to keys expected by SubmitEnvironmentProps if provided via cdk-environment
        if (ctx.containsKey("apexActiveLabel")) {
            ctx.put("activeLabel", ctx.get("apexActiveLabel"));
        }
        if (ctx.containsKey("apexDeploymentOrigins")) {
            ctx.put("deploymentOriginsCsv", ctx.get("apexDeploymentOrigins"));
        }
        // Use a syntactically valid fake ACM certificate ARN so CDK doesn't reject the ARN format
        ctx.put(
                "certificateArn",
                "arn:aws:acm:us-east-1:111111111111:certificate/12345678-1234-1234-1234-123456789012");
        ctx.put(
                "holdingCertificateArn",
                "arn:aws:acm:us-east-1:111111111111:certificate/12345678-1234-1234-1234-123456789012");
        ctx.put(
                "developerCertificateArn",
                "arn:aws:acm:us-east-1:111111111111:certificate/12345678-1234-1234-1234-123456789012");
        ctx.put(
                "marketingCertificateArn",
                "arn:aws:acm:us-east-1:111111111111:certificate/12345678-1234-1234-1234-123456789012");

        App app = new App(AppProps.builder().context(ctx).build());

        // 2) Load props using the application loader to mimic real execution
        SubmitEnvironment.SubmitEnvironmentProps appProps = SubmitEnvironment.loadAppProps(app, "cdk-environment/");

        // 3) Build the environment and synth
        var env = new SubmitEnvironment(app, appProps);
        app.synth();

        // 4) The holding stack serves one page from one bucket behind one distribution
        Template.fromStack(env.holdingStack).resourceCountIs("AWS::CloudFront::Distribution", 1);

        Template.fromStack(env.holdingStack).resourceCountIs("AWS::S3::Bucket", 1);

        // The developer site is one more such stack, with its own bucket and distribution
        Template.fromStack(env.developerSiteStack).resourceCountIs("AWS::CloudFront::Distribution", 1);

        // The marketing site is a third such stack, with its own bucket and distribution
        Template.fromStack(env.marketingSiteStack).resourceCountIs("AWS::CloudFront::Distribution", 1);
        Template.fromStack(env.marketingSiteStack).resourceCountIs("AWS::S3::Bucket", 1);

        // 5) Identity stack should create a Cognito User Pool
        Template.fromStack(env.identityStack).resourceCountIs("AWS::Cognito::UserPool", 1);

        // 6) Data stack creates DynamoDB tables + 2 GSIs + TTL via AwsCustomResource, and PITR via
        // a Provider-backed custom resource, for idempotent deployments, including
        // hmrcItsaBusinessDetailsGetAsyncRequests
        // PITR: every table (Custom::EnsurePitr, not Custom::AWS - see KindCdk.ensurePitrProvider)
        // GSIs: passes issuedBy-index, bundles bundleId-expiry-index, due list job-jobOn-index
        // Streams: receipts, bundles, passes, subscriptions, commissions, integration calls, HMRC
        //      API requests, practice clients, activity charges, MCP sessions
        //      (one UpdateTable to enable, one DescribeTable to read the stream ARN)
        // TTL: passes, subscriptions, the due list and the Companies House cache join the tables that
        //      already had it; the cache has no PITR
        Template.fromStack(env.dataStack).resourceCountIs("Custom::AWS", 244);
        Template.fromStack(env.dataStack).resourceCountIs("Custom::EnsurePitr", 112);
        // The Companies House cache has no PITR, so a wait holds its TTL until the table is ACTIVE.
        Template.fromStack(env.dataStack).resourceCountIs("Custom::EnsureTableActive", 1);

        // 8) Observability stack should enable CloudTrail (Trail present), covering every region
        // so the WAF, the RUM monitor and the canaries' us-east-1 activity are seen too.
        Template observability = Template.fromStack(env.observabilityStack);
        observability.resourceCountIs("AWS::CloudTrail::Trail", 1);
        observability.hasResourceProperties(
                "AWS::CloudTrail::Trail",
                Match.objectLike(Map.of("IsMultiRegionTrail", true, "IncludeGlobalServiceEvents", true)));
        assertTrailLogsDynamoDbDataEventsExceptGetRecords(observability);
        assertApiAccessLogGroupKeepsTheConfiguredRetention(observability, appProps);
        assertTrailLogGroupKeepsSevenDays(observability);
        assertBedrockInvocationLoggingIsMetadataOnly(observability);

        // Security Hub's default standards are off in ObservabilityStack: SecurityBaselineStack
        // manages the CIS v5.0.0 and AWS Foundational Security Best Practices subscriptions
        // instead of the Hub auto-enabling CIS v1.2.0 on creation.
        observability.hasResourceProperties(
                "AWS::SecurityHub::Hub", Match.objectLike(Map.of("EnableDefaultStandards", false)));
        // Suppression rules: the CIS CloudWatch controls, the retired RUM guest role's GuardDuty
        // finding and the SES DKIM notice each set the workflow status to SUPPRESSED.
        observability.resourceCountIs("AWS::SecurityHub::AutomationRule", 3);
        var suppressed = Match.objectLike(Map.of("Workflow", Match.objectLike(Map.of("Status", "SUPPRESSED"))));
        var suppressAction = Match.objectLike(Map.of("FindingFieldsUpdate", suppressed));
        observability.allResourcesProperties(
                "AWS::SecurityHub::AutomationRule",
                Match.objectLike(Map.of("Actions", Match.arrayWith(List.of(suppressAction)))));

        // 8a) SecurityBaselineStack: the Config recorder, its delivery channel and bucket, and
        // the standards-swap custom resources (disable CIS v1.2.0, enable CIS v5.0.0, keep AWS
        // Foundational Security Best Practices).
        Template securityBaseline = Template.fromStack(env.securityBaselineStack);
        securityBaseline.resourceCountIs("AWS::Config::ConfigurationRecorder", 1);
        securityBaseline.resourceCountIs("AWS::Config::DeliveryChannel", 1);
        securityBaseline.resourceCountIs("AWS::IAM::ServiceLinkedRole", 1);
        securityBaseline.hasResourceProperties(
                "AWS::Config::ConfigurationRecorder",
                Match.objectLike(Map.of(
                        "RecordingGroup",
                        Match.objectLike(Map.of("AllSupported", true, "IncludeGlobalResourceTypes", true)))));
        assertSecurityHubStandardsSwap(securityBaseline);

        // 8b) SecurityLakeStack: the nightly Security Hub, GuardDuty, GitHub alert, lifecycle,
        // WAF and rotation pull into the analytics lake, one Glue table per source.
        Template securityLake = Template.fromStack(env.securityLakeStack);
        securityLake.resourceCountIs("AWS::Glue::Table", 7);
        securityLake.resourceCountIs("AWS::Lambda::Function", 1);
        securityLake.resourceCountIs("AWS::Events::Rule", 1);
        securityLake.resourceCountIs("AWS::CloudWatch::Alarm", 3);
        securityLake.resourceCountIs("AWS::CloudWatch::CompositeAlarm", 0);

        // Two alarms per environment for the GitHub Actions probe test (failed and stale), not one
        // pair per deployment: they live here instead of in the per-deployment OpsStack so a new
        // deployment doesn't create fresh alarms (and fresh GitHub issues) against this
        // environment-wide metric.
        // Alongside RumLcpP75Alarm, RumClsP75Alarm, RumJsErrorAlarm, BundleCapReachedAlarm,
        // HmrcSubmissionFailureAlarm, ItsaSubmissionFailureAlarm, TokenChargeUnpaidAlarm,
        // CompaniesHouseLookupBudgetRefusedAlarm, PublicCompaniesHouseBudgetSpentAlarm and
        // HmrcFraudHeaderViolationAlarm, HmrcFraudHeaderRuleFailureAlarm, IntegrationCallRecordFailedAlarm,
        // CustomerEmailFailureAlarm and HmrcFphCheckFailedAlarm, that's 16 alarms, and the trusted
        // event function's Errors alarm and the stack error alarm make 18; the live image check's
        // missing-image, errors, check-failed and check-stale alarms make 22.
        observability.resourceCountIs("AWS::CloudWatch::Alarm", 22);
        observability.resourceCountIs("AWS::CloudWatch::CompositeAlarm", 0);
        observability.resourceCountIs("AWS::Lambda::Function", 4);
        observability.resourceCountIs("AWS::IAM::Role", 8);
        observability.resourceCountIs("AWS::Cognito::IdentityPool", 0);
        // Only prod opens issues for Health and ACM events, so this environment has the function
        // and no rule for it: six rules are the security rules, the seventh runs the live image
        // check hourly, and the eighth sends the environment's alarm changes to Telegram.
        observability.resourceCountIs("AWS::Events::Rule", 8);
        assertEquals(
                0,
                observability
                        .findResources(
                                "AWS::Events::Rule", Map.of("Properties", Map.of("Name", "test-env-trusted-events")))
                        .size());
        assertEquals(
                0,
                observability
                        .findResources(
                                "AWS::Events::Rule",
                                Map.of("Properties", Map.of("Name", "test-env-trusted-deadline-read")))
                        .size());
        observability.resourceCountIs("AWS::SNS::Subscription", 0);
        observability.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName", "test-env-trusted-event-to-github-issue", "ReservedConcurrentExecutions", 1)));
        observability.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName", "test-env-hmrc-fph-check-failed",
                        "Namespace", "Submit/HmrcSend",
                        "MetricName", "HmrcFphCheckFailed",
                        "Period", 300,
                        "EvaluationPeriods", 1,
                        "Threshold", 1,
                        "ComparisonOperator", "GreaterThanOrEqualToThreshold",
                        "TreatMissingData", "notBreaching")));
        observability.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName", "test-env-integration-call-record-failed",
                        "Namespace", "Submit/IntegrationCalls",
                        "MetricName", "IntegrationCallRecordFailed",
                        "Period", 3600,
                        "EvaluationPeriods", 1,
                        "Threshold", 5,
                        "ComparisonOperator", "GreaterThanOrEqualToThreshold",
                        "TreatMissingData", "notBreaching")));
        observability.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName", "test-env-github-probe-failed",
                        "Namespace", "test-submit.diyaccounting.co.uk",
                        "MetricName", "behaviour-test",
                        "Period", 18000,
                        "EvaluationPeriods", 1,
                        "ComparisonOperator", "GreaterThanOrEqualToThreshold",
                        "TreatMissingData", "notBreaching")));
        observability.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName", "test-env-github-probe-stale",
                        "Namespace", "test-submit.diyaccounting.co.uk",
                        "MetricName", "behaviour-test",
                        "Period", 86400,
                        "EvaluationPeriods", 1,
                        "ComparisonOperator", "LessThanThreshold",
                        "TreatMissingData", "breaching")));

        // Any request to the HMRC production API without a required fraud prevention header in a
        // day raises the alarm; no traffic is not a breach.
        observability.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName", "test-env-hmrc-fraud-header-violation",
                        "Namespace", "Submit/HmrcSend",
                        "MetricName", "HmrcFraudHeaderViolation",
                        "Period", 86400,
                        "Statistic", "Sum",
                        "Threshold", 0,
                        "EvaluationPeriods", 1,
                        "ComparisonOperator", "GreaterThanThreshold",
                        "TreatMissingData", "notBreaching")));

        // Token charge unpaid alarm (B128): any occurrence in 5 minutes of the metric that
        // every deployment's OpsStack metric filters increment when
        // "Token charge failed after HMRC success" appears in an HMRC submission Lambda's logs.
        observability.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName", "test-env-token-charge-unpaid",
                        "Namespace", "Submit/Business",
                        "MetricName", "TokenChargeUnpaid",
                        "Period", 300,
                        "Statistic", "Sum",
                        "Threshold", 1,
                        "EvaluationPeriods", 1,
                        "ComparisonOperator", "GreaterThanOrEqualToThreshold",
                        "TreatMissingData", "notBreaching")));

        // Companies House lookup budget alarm: any refusal by the budget of all signed-in lookups
        // in the limit's five-minute window, counted by every deployment's OpsStack metric filters.
        observability.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName", "test-env-companies-house-lookup-budget-refused",
                        "Namespace", "Submit/Business",
                        "MetricName", "CompaniesHouseLookupBudgetRefused",
                        "Period", 300,
                        "Statistic", "Sum",
                        "Threshold", 1,
                        "EvaluationPeriods", 1,
                        "ComparisonOperator", "GreaterThanOrEqualToThreshold",
                        "TreatMissingData", "notBreaching")));

        // Public Companies House budget alarm: any refusal by the budget of all public lookups.
        observability.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName", "test-env-public-companies-house-budget-spent",
                        "Namespace", "Submit/Business",
                        "MetricName", "PublicCompaniesHouseBudgetSpent",
                        "Period", 300,
                        "Statistic", "Sum",
                        "Threshold", 1,
                        "EvaluationPeriods", 1,
                        "ComparisonOperator", "GreaterThanOrEqualToThreshold",
                        "TreatMissingData", "notBreaching")));

        // 8b) Alarm triage: the read-only role denies customer data even if a later change widens
        // an Allow, its Bedrock Allow names only the two pinned models, and the guardrail and both
        // of its SSM parameters exist.
        assertAlarmTriageResources(observability);
        assertQuarantineReaderResources(observability);
        assertDashboardReviewResources(observability);
        assertRumResourcePolicy(observability);

        // 8c) No CloudWatch dashboard: the operator dashboard page shows the figures.
        observability.resourceCountIs("AWS::CloudWatch::Dashboard", 0);

        // Each stack's alarms route through OpsStack's AlarmStateChangeRule, which matches
        // this environment's shared-alarm prefix `{envName}-env-` (OpsStack itself is an app-level
        // stack and isn't synthesized here, so this mirrors SubmitSharedNames.envResourceNamePrefix
        // for the fixed ENVIRONMENT_NAME=test config above, the same way "test-env-activity-bus" is
        // hardcoded below).
        List<String> envRoutedPrefixes = List.of("test-env-");

        // 8c) Activity stack: the Telegram forwarder Lambda and the one bus-wide catch-all rule
        // that targets it, shared by every deployment's OpsStack instead of one copy per
        // deployment (each deployment's own alarm-state-change and stack-status rules still
        // target this same imported Lambda; that stays covered by OpsStackTest since OpsStack
        // isn't synthesized here), plus the sign-in activity publish Lambda the Pre Token
        // Generation trigger invokes directly (no EventBridge rule of its own), plus the account
        // activity record Lambda and its rule filtered to the history events.
        Template activity = Template.fromStack(env.activityStack);
        activity.resourceCountIs("AWS::Lambda::Function", 3);
        activity.resourceCountIs("AWS::Events::Rule", 2);
        activity.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "Name",
                        "test-env-activity-telegram",
                        "EventPattern",
                        Match.objectLike(Map.of("detail-type", List.of("ActivityEvent"))))));
        // The account activity dead letter queue's alarm sits beside the Lambda Errors alarms,
        // which are not counted here, as for the email stack.
        activity.resourceCountIs("AWS::SQS::Queue", 1);
        SubmitApplicationCdkSupport.assertEnvironmentStackAlarms(activity, null, envRoutedPrefixes);

        // 8d) Email stack: the SES sender, the request queue, the worker, the event handler and the
        // weekly DMARC check with its schedule.
        Template email = Template.fromStack(env.emailStack);
        email.resourceCountIs("AWS::SES::EmailIdentity", 1);
        email.resourceCountIs("AWS::SQS::Queue", 2);
        email.resourceCountIs("AWS::Events::Rule", 2);
        // The book inbox Lambda's Errors alarm.
        String bookInboxErrorsAlarm = env.emailStack.getLogicalId((CfnElement) env.emailStack
                .getNode()
                .findChild(env.emailStack.bookInboxLambda.props.idPrefix() + "-ErrorsAlarm")
                .getNode()
                .getDefaultChild());
        assertTrue(email.findResources("AWS::CloudWatch::Alarm").containsKey(bookInboxErrorsAlarm));
        SubmitApplicationCdkSupport.assertEnvironmentStackAlarms(email, null, envRoutedPrefixes);

        // The Telegram forwarder reads a deployment's alarm-silence marker so a deployment
        // mid-teardown's ALARM events are dropped instead of forwarded.
        List<Map<String, Object>> alarmSilenceStatements =
                findPolicyStatementsContainingSid(activity, "ReadAlarmSilence");
        Map<String, Object> alarmSilenceStatement = alarmSilenceStatements.stream()
                .filter(s -> "ReadAlarmSilence".equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();
        assertEquals("ssm:GetParameter", alarmSilenceStatement.get("Action"));
        assertTrue(
                String.valueOf(alarmSilenceStatement.get("Resource")).endsWith("parameter/submit/test/alarm-silence/*"),
                "expected the test alarm-silence prefix, got " + alarmSilenceStatement.get("Resource"));

        // 9) Analytics stack: one delivery stream into the lake, catalogued once and queryable
        Template analytics = Template.fromStack(env.analyticsStack);
        analytics.resourceCountIs("AWS::KinesisFirehose::DeliveryStream", 12);
        analytics.resourceCountIs("AWS::Lambda::EventSourceMapping", 10);
        analytics.resourceCountIs("AWS::Glue::Database", 1);
        analytics.resourceCountIs("AWS::Glue::DataQualityRuleset", 6);
        analytics.resourceCountIs("AWS::CloudWatch::Dashboard", 0);
        analytics.resourceCountIs("AWS::Glue::Table", 45);
        analytics.resourceCountIs("AWS::Athena::WorkGroup", 1);
        analytics.resourceCountIs("AWS::Athena::NamedQuery", 85);
        // The lake and the Athena results bucket
        analytics.resourceCountIs("AWS::S3::Bucket", 2);

        analytics.hasResourceProperties(
                "AWS::KinesisFirehose::DeliveryStream",
                Match.objectLike(Map.of(
                        "ExtendedS3DestinationConfiguration",
                        Match.objectLike(Map.of("CompressionFormat", "UNCOMPRESSED")))));

        analytics.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "EventBusName",
                        "test-env-activity-bus",
                        "EventPattern",
                        Match.objectLike(Map.of("detail-type", List.of("ActivityEvent"))))));

        analytics.hasResourceProperties(
                "AWS::Glue::Table",
                Match.objectLike(Map.of(
                        "TableInput",
                        Match.objectLike(
                                Map.of("Parameters", Match.objectLike(Map.of("projection.enabled", "true")))))));

        assertNoUnscopedIamResources(analytics);

        // Three Lambda constructs, plus the compaction, console capture and cost ingestion functions,
        // which each carry an Errors alarm of their own.
        SubmitApplicationCdkSupport.assertEnvironmentStackAlarms(analytics, 6, envRoutedPrefixes);

        // 10) Ingestion stack: the Stripe reconciliation, GA4 report pull, GA4 BigQuery event
        // export pull and GA4 daily aggregate pull jobs, invoked by the NightlyIngestionWorkflow
        // state machine (one Step Functions state machine, one EventBridge Scheduler schedule,
        // one ExecutionsFailed alarm - ExecutionsMissed is prod-only, so not here). The GA4 daily
        // pull and the AI vendor ranges pull have an Errors alarm, since a rule of their own runs
        // them outside the state machine. Importing the
        // lake bucket by name creates no bucket of its own. Every job's name is stable across
        // redeploys, so their log groups go through the idempotent AwsCustomResource path,
        // adding the shared singleton provider.
        Template ingestion = Template.fromStack(env.ingestionStack);
        ingestion.resourceCountIs("AWS::S3::Bucket", 0);
        ingestion.resourceCountIs("AWS::Lambda::Function", 9);
        ingestion.resourceCountIs("AWS::Events::Rule", 1);
        ingestion.resourceCountIs("AWS::SQS::Queue", 0);
        ingestion.resourceCountIs("AWS::CloudWatch::Alarm", 3);
        ingestion.resourceCountIs("AWS::StepFunctions::StateMachine", 1);
        ingestion.resourceCountIs("AWS::Scheduler::Schedule", 1);
        assertNoUnscopedIamResources(ingestion);

        // BillingWebhookStack only synthesizes when a regional API Gateway custom-domain
        // certificate is configured; this test's config doesn't set one.
        if (env.billingWebhookStack != null) {
            Template billingWebhook = Template.fromStack(env.billingWebhookStack);
            SubmitApplicationCdkSupport.assertEnvironmentStackAlarms(billingWebhook, 2, envRoutedPrefixes);
        }

        // Every Lambda function across the environment stacks must route its logs to an explicit,
        // retained log group — otherwise CDK (or, for AwsCustomResource, CloudFormation's own
        // provider framework) gives it an unnamed one with no retention and no removal policy, and
        // it outlives the stack. The one known exception is CDK's built-in auto-delete-objects
        // handler, which exposes no logGroup option at all.
        assertEveryLambdaHasAnExplicitLogGroup(Template.fromStack(env.observabilityStack));
        assertEveryLambdaHasAnExplicitLogGroup(Template.fromStack(env.dataStack));
        assertEveryLambdaHasAnExplicitLogGroup(activity);
        assertEveryLambdaHasAnExplicitLogGroup(analytics);
        assertEveryLambdaHasAnExplicitLogGroup(ingestion);
        assertEveryLambdaHasAnExplicitLogGroup(Template.fromStack(env.identityStack));
        assertEveryLambdaHasAnExplicitLogGroup(Template.fromStack(env.holdingStack));

        // Cost Explorer can only split spend by a tag key the billable resource actually carries,
        // so the whole app gets the standard set and each stack names itself.
        Template.fromStack(env.observabilityStack)
                .hasResourceProperties(
                        "AWS::CloudTrail::Trail",
                        Match.objectLike(Map.of(
                                "Tags",
                                Match.arrayWith(List.of(
                                        Map.of("Key", "Application", "Value", CostAllocationTags.APPLICATION),
                                        Map.of("Key", "DeploymentName", "Value", "tt-witheight"),
                                        Map.of("Key", "Environment", "Value", "test"),
                                        Map.of("Key", "Stack", "Value", "ObservabilityStack"))))));
    }

    /**
     * The shared API access log is the evidence behind every api-5xx alarm, so its retention is
     * the environment's ACCESS_LOG_GROUP_RETENTION_PERIOD_DAYS, not the three-day helper default
     * that every other ensured log group gets.
     */
    @SuppressWarnings("unchecked")
    private static void assertBedrockInvocationLoggingIsMetadataOnly(Template observability) {
        observability.hasResourceProperties(
                "AWS::Logs::LogGroup",
                Match.objectLike(Map.of("LogGroupName", "/test/bedrock/invocations", "RetentionInDays", 14)));
        var bedrockRoles = observability.findResources("AWS::IAM::Role").values().stream()
                .map(resource -> String.valueOf(
                        ((Map<String, Object>) resource.get("Properties")).get("AssumeRolePolicyDocument")))
                .filter(document -> document.contains("bedrock.amazonaws.com"))
                .toList();
        assertEquals(1, bedrockRoles.size(), "expected one role Bedrock can assume");
        assertTrue(bedrockRoles.get(0).contains("aws:SourceAccount"), "the role must be scoped to the account");
        List<String> puts = observability.findResources("Custom::AWS").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .map(properties -> properties == null ? "" : String.valueOf(properties.get("Create")))
                .filter(create -> create.contains("putModelInvocationLoggingConfiguration"))
                .toList();
        assertEquals(1, puts.size(), "expected one putModelInvocationLoggingConfiguration call");
        for (String field :
                List.of("textDataDeliveryEnabled", "imageDataDeliveryEnabled", "embeddingDataDeliveryEnabled")) {
            assertTrue(puts.get(0).contains("\"" + field + "\":false"), field + " must stay off");
        }
        assertTrue(puts.get(0).contains("/test/bedrock/invocations"), "the call must name the log group");
        assertTrue(
                observability.findResources("Custom::AWS").values().stream()
                        .map(resource ->
                                String.valueOf(((Map<String, Object>) resource.get("Properties")).get("Delete")))
                        .anyMatch(delete -> delete.contains("deleteModelInvocationLoggingConfiguration")),
                "expected the logging configuration to be deleted with the stack");
    }

    private static void assertApiAccessLogGroupKeepsTheConfiguredRetention(
            Template observability, SubmitEnvironment.SubmitEnvironmentProps appProps) {
        String configured = System.getenv("ACCESS_LOG_GROUP_RETENTION_PERIOD_DAYS");
        int expectedRetention = Integer.parseInt(
                configured != null && !configured.isBlank()
                        ? configured
                        : (appProps.accessLogGroupRetentionPeriodDays != null
                                ? appProps.accessLogGroupRetentionPeriodDays
                                : "30"));
        List<String> retentionCalls = observability.findResources("Custom::AWS").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .map(properties -> properties == null ? null : properties.get("Create"))
                .filter(create -> create instanceof String)
                .map(create -> (String) create)
                .filter(create -> create.contains("\"action\":\"putRetentionPolicy\""))
                .filter(create -> create.matches("(?s).*\"logGroupName\":\"/aws/apigw/[^\"]+/access\".*"))
                .toList();
        assertEquals(1, retentionCalls.size(), "expected one putRetentionPolicy call for the API access log group");
        assertTrue(
                retentionCalls.get(0).contains("\"retentionInDays\":" + expectedRetention),
                "expected the API access log group's retention to be " + expectedRetention + " days, call: "
                        + retentionCalls.get(0));
    }

    /**
     * The trail writes to S3 only, so its former CloudWatch Logs group receives nothing; it keeps
     * seven days so the events already in it expire and the group costs nothing after a week.
     */
    @SuppressWarnings("unchecked")
    private static void assertTrailLogGroupKeepsSevenDays(Template observability) {
        List<String> retentionCalls = observability.findResources("Custom::AWS").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .map(properties -> properties == null ? null : properties.get("Create"))
                .filter(create -> create instanceof String)
                .map(create -> (String) create)
                .filter(create -> create.contains("\"action\":\"putRetentionPolicy\""))
                .filter(create -> create.matches("(?s).*\"logGroupName\":\"/aws/cloudtrail/[^\"]+-cloud-trail\".*"))
                .toList();
        assertEquals(1, retentionCalls.size(), "expected one putRetentionPolicy call for the trail log group");
        assertTrue(
                retentionCalls.get(0).contains("\"retentionInDays\":" + TRAIL_LOG_GROUP_RETENTION_DAYS),
                "expected the trail log group's retention to be " + TRAIL_LOG_GROUP_RETENTION_DAYS + " days, call: "
                        + retentionCalls.get(0));
    }

    /**
     * The trail must log DynamoDB data events (the security detectors match Scan and GetItem)
     * without the stream poller's GetRecords, and it must not also carry the basic
     * EventSelectors property, which CloudTrail rejects alongside advanced selectors.
     */
    @SuppressWarnings("unchecked")
    private static void assertTrailLogsDynamoDbDataEventsExceptGetRecords(Template template) {
        Map<String, Map<String, Object>> trails = template.findResources("AWS::CloudTrail::Trail");
        assertEquals(1, trails.size());
        Map<String, Object> properties =
                (Map<String, Object>) trails.values().iterator().next().get("Properties");
        assertFalse(properties.containsKey("EventSelectors"), "basic EventSelectors must be absent");
        assertTrailLogsDynamoDbDataEventsExceptGetRecords(properties);
    }

    @SuppressWarnings("unchecked")
    private static void assertTrailLogsDynamoDbDataEventsExceptGetRecords(Map<String, Object> properties) {
        List<Map<String, Object>> selectors = (List<Map<String, Object>>) properties.get("AdvancedEventSelectors");
        assertEquals(2, selectors.size());
        List<Map<String, Object>> dataFields = selectors.stream()
                .map(selector -> (List<Map<String, Object>>) selector.get("FieldSelectors"))
                .filter(fields -> fields.stream()
                        .anyMatch(field -> "eventCategory".equals(field.get("Field"))
                                && List.of("Data").equals(field.get("Equals"))))
                .findFirst()
                .orElseThrow();
        assertTrue(dataFields.stream()
                .anyMatch(field -> "resources.type".equals(field.get("Field"))
                        && List.of("AWS::DynamoDB::Table").equals(field.get("Equals"))));
        assertTrue(dataFields.stream()
                .anyMatch(field -> "eventName".equals(field.get("Field"))
                        && List.of("GetRecords").equals(field.get("NotEquals"))));
        assertTrue(dataFields.stream().noneMatch(field -> "readOnly".equals(field.get("Field"))));
    }

    /**
     * The CIS v1.2.0 -> v5.0.0 swap runs as three {@code Custom::AWS} resources sharing one
     * provider: disable the v1.2.0 subscription, enable v5.0.0, and (re-)enable AWS Foundational
     * Security Best Practices so it stays subscribed either way.
     */
    @SuppressWarnings("unchecked")
    private static void assertSecurityHubStandardsSwap(Template template) {
        var customResources = template.findResources("Custom::AWS");
        var calls = customResources.values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .map(properties -> String.valueOf(properties.get("Create")))
                .toList();

        assertTrue(
                calls.stream()
                        .anyMatch(call -> call.contains("batchDisableStandards")
                                && call.contains("cis-aws-foundations-benchmark/v/1.2.0")),
                "expected a Custom::AWS resource disabling the CIS v1.2.0 standard");
        assertTrue(
                calls.stream()
                        .anyMatch(call -> call.contains("batchEnableStandards")
                                && call.contains("cis-aws-foundations-benchmark/v/5.0.0")),
                "expected a Custom::AWS resource enabling the CIS v5.0.0 standard");
        assertTrue(
                calls.stream()
                        .anyMatch(call -> call.contains("batchEnableStandards")
                                && call.contains("aws-foundational-security-best-practices/v/1.0.0")),
                "expected a Custom::AWS resource keeping AWS Foundational Security Best Practices enabled");
    }

    /**
     * Asserts the alarm-triage role's Deny statement still covers customer data, its Bedrock Allow
     * names only the two pinned models and their inference profiles, and the guardrail plus both of
     * its SSM parameters exist, matching the fixed ENVIRONMENT_NAME=test config this test class uses.
     */
    @SuppressWarnings("unchecked")
    private static void assertAlarmTriageResources(Template observability) {
        observability.hasResourceProperties(
                "AWS::IAM::Role", Match.objectLike(Map.of("RoleName", "test-env-alarm-triage-role")));

        List<Map<String, Object>> statements = findPolicyStatementsContainingSid(observability, "DenyCustomerData");

        Map<String, Object> denyStatement = statements.stream()
                .filter(s -> "DenyCustomerData".equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();
        assertEquals("Deny", denyStatement.get("Effect"));
        assertTrue(((List<String>) denyStatement.get("Action")).contains("dynamodb:*"));
        assertTrue(
                statements.stream().filter(s -> "Allow".equals(s.get("Effect"))).noneMatch(s -> actionsOf(s).stream()
                        .anyMatch(a -> a.startsWith("dynamodb:"))),
                "no Allow statement on the triage role may grant a dynamodb action");

        Map<String, Object> readTelemetryStatement = statements.stream()
                .filter(s -> "ReadTelemetry".equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();
        assertEquals("Allow", readTelemetryStatement.get("Effect"));
        assertEquals("*", readTelemetryStatement.get("Resource"));
        assertTrue(actionsOf(readTelemetryStatement)
                .containsAll(List.of(
                        "logs:Describe*",
                        "logs:Get*",
                        "logs:FilterLogEvents",
                        "logs:StartQuery",
                        "logs:StopQuery",
                        "cloudwatch:Describe*",
                        "cloudwatch:Get*",
                        "cloudwatch:List*",
                        "xray:Get*",
                        "xray:BatchGet*",
                        "cloudformation:ListStacks",
                        "cloudformation:DescribeStacks")));
        assertTrue(
                statements.stream().noneMatch(s -> "QueryDeploymentLogs".equals(s.get("Sid"))),
                "the per-log-group grant is replaced by ReadTelemetry");

        Map<String, Object> invokeModelStatement = statements.stream()
                .filter(s -> "InvokeTriageModel".equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();
        List<Object> invokeModelResources = (List<Object>) invokeModelStatement.get("Resource");
        assertEquals(4, invokeModelResources.size());
        List<String> resolvedInvokeModelResources = invokeModelResources.stream()
                .map(SubmitEnvironmentCdkResourceTest::resolveAccountToken)
                .toList();
        assertTrue(resolvedInvokeModelResources.containsAll(List.of(
                "arn:aws:bedrock:eu-west-2::foundation-model/amazon.nova-pro-v1:0",
                "arn:aws:bedrock:*::foundation-model/amazon.nova-2-lite-v1:0",
                "arn:aws:bedrock:eu-west-2::foundation-model/amazon.titan-embed-text-v2:0",
                "arn:aws:bedrock:*:111111111111:inference-profile/global.amazon.nova-2-lite-v1:0")));
        assertEquals(List.of("bedrock:InvokeModel"), actionsOf(invokeModelStatement));

        assertTrue(
                statements.stream()
                        .noneMatch(s -> "ListTriageModelProfiles".equals(s.get("Sid"))
                                || "SubscribeMarketplaceModel".equals(s.get("Sid"))),
                "the triage role holds no inference-profile listing and no Marketplace grant");

        Map<String, Map<String, Object>> guardrails = observability.findResources("AWS::Bedrock::Guardrail");
        assertEquals(1, guardrails.size());
        Map<String, Object> guardrailProperties =
                (Map<String, Object>) guardrails.values().iterator().next().get("Properties");
        assertEquals("test-env-alarm-triage-guardrail", guardrailProperties.get("Name"));
        Map<String, Object> sensitiveInformationPolicyConfig =
                (Map<String, Object>) guardrailProperties.get("SensitiveInformationPolicyConfig");
        List<Map<String, Object>> piiEntitiesConfig =
                (List<Map<String, Object>>) sensitiveInformationPolicyConfig.get("PiiEntitiesConfig");
        List<Map<String, Object>> regexesConfig =
                (List<Map<String, Object>>) sensitiveInformationPolicyConfig.get("RegexesConfig");
        assertEquals(10, piiEntitiesConfig.size());
        assertTrue(piiEntitiesConfig.stream().allMatch(entity -> "ANONYMIZE".equals(entity.get("Action"))));
        assertEquals(2, regexesConfig.size());
        assertTrue(regexesConfig.stream().anyMatch(regex -> "hashed-sub".equals(regex.get("Name"))));
        assertTrue(regexesConfig.stream().anyMatch(regex -> "vat-registration-number".equals(regex.get("Name"))));
        assertTrue(regexesConfig.stream().allMatch(regex -> "ANONYMIZE".equals(regex.get("Action"))));

        observability.hasResourceProperties(
                "AWS::SSM::Parameter", Match.objectLike(Map.of("Name", "/submit/test/alarm-triage/guardrail-id")));
        observability.hasResourceProperties(
                "AWS::SSM::Parameter", Match.objectLike(Map.of("Name", "/submit/test/alarm-triage/guardrail-version")));
        observability.hasResourceProperties(
                "AWS::SSM::Parameter",
                Match.objectLike(Map.of("Name", "/submit/test/agents/kill-switch", "Value", "off")));
    }

    /**
     * Asserts the quarantine reader role exists, is assumed by the GitHub Actions role, and holds
     * exactly three Allow statements: invoke on the Nova Pro model, apply on the guardrail, and read
     * on three named parameters. No statement names a {@code *} resource and no Deny is needed
     * because nothing else is allowed.
     */
    @SuppressWarnings("unchecked")
    private static void assertQuarantineReaderResources(Template observability) {
        observability.hasResourceProperties(
                "AWS::IAM::Role",
                Match.objectLike(
                        Map.of(
                                "RoleName",
                                "test-env-quarantine-reader-role",
                                "MaxSessionDuration",
                                3600,
                                "AssumeRolePolicyDocument",
                                Match.objectLike(
                                        Map.of(
                                                "Statement",
                                                Match.arrayWith(
                                                        List.of(
                                                                Match.objectLike(
                                                                        Map.of(
                                                                                "Action",
                                                                                "sts:AssumeRole",
                                                                                "Effect",
                                                                                "Allow",
                                                                                "Principal",
                                                                                Map.of(
                                                                                        "AWS",
                                                                                        Map.of(
                                                                                                "Fn::Join",
                                                                                                List.of(
                                                                                                        "",
                                                                                                        List.of(
                                                                                                                "arn:aws:iam::",
                                                                                                                Map.of(
                                                                                                                        "Ref",
                                                                                                                        "AWS::AccountId"),
                                                                                                                ":role/submit-test-github-actions-role")))))))))))));

        List<Map<String, Object>> statements = findPolicyStatementsContainingSid(observability, "InvokeReaderModel");
        assertEquals(3, statements.size());
        assertTrue(statements.stream().allMatch(s -> "Allow".equals(s.get("Effect"))));

        Map<String, Object> invoke = statementWithSid(statements, "InvokeReaderModel");
        assertEquals(List.of("bedrock:InvokeModel"), actionsOf(invoke));
        List<String> invokeResources = resourcesOf(invoke);
        assertEquals(List.of("arn:aws:bedrock:eu-west-2::foundation-model/amazon.nova-pro-v1:0"), invokeResources);

        Map<String, Object> guardrail = statementWithSid(statements, "ApplyReaderGuardrail");
        assertEquals(List.of("bedrock:ApplyGuardrail"), actionsOf(guardrail));
        assertTrue(guardrail.get("Resource") instanceof Map, "the guardrail resource is one reference, not a literal");
        assertTrue(guardrail.get("Resource").toString().contains("Guardrail"));

        Map<String, Object> parameters = statementWithSid(statements, "ReadReaderParameters");
        assertEquals(List.of("ssm:GetParameter"), actionsOf(parameters));
        assertEquals(3, ((List<Object>) parameters.get("Resource")).size());
        assertEquals(
                List.of("bedrock:InvokeModel", "bedrock:ApplyGuardrail", "ssm:GetParameter"),
                statements.stream().flatMap(s -> actionsOf(s).stream()).toList());

        for (Map<String, Object> statement : statements) {
            assertFalse(
                    statement.get("Resource") instanceof String s && s.contains("*") && s.equals("*"),
                    "no reader statement may use a * resource");
            for (Object resource : statement.get("Resource") instanceof List<?> l ? l : List.of()) {
                assertFalse("*".equals(resource), "no reader statement may use a * resource");
            }
        }
    }

    /**
     * Asserts the dashboard review role exists with six statements: five Allow statements and one
     * Deny of table scans. Every Allow names a resource, the held passes query carries the
     * LeadingKeys condition, and the model statement names the Nova Pro
     * model.
     */
    @SuppressWarnings("unchecked")
    private static void assertDashboardReviewResources(Template observability) {
        observability.hasResourceProperties(
                "AWS::IAM::Role",
                Match.objectLike(Map.of("RoleName", "test-env-dashboard-review-role", "MaxSessionDuration", 3600)));

        List<Map<String, Object>> statements =
                findPolicyStatementsContainingSid(observability, "ReadSnapshotAndConsole");
        assertEquals(6, statements.size());

        Map<String, Object> read = statementWithSid(statements, "ReadSnapshotAndConsole");
        assertEquals(List.of("s3:GetObject"), actionsOf(read));
        assertTrue(read.get("Resource").toString().contains("/snapshots/test/latest.json"));
        assertTrue(read.get("Resource").toString().contains("/snapshots/test/console/*"));

        Map<String, Object> held = statementWithSid(statements, "QueryHeldPasses");
        assertEquals(List.of("dynamodb:Query"), actionsOf(held));
        assertTrue(held.get("Resource").toString().contains("test-env-passes/index/issuedBy-index"));
        assertEquals(
                Map.of("ForAllValues:StringEquals", Map.of("dynamodb:LeadingKeys", List.of("held"))),
                held.get("Condition"));

        Map<String, Object> model = statementWithSid(statements, "InvokeReviewModel");
        assertEquals(List.of("bedrock:InvokeModel"), actionsOf(model));
        List<String> modelResources = resourcesOf(model);
        assertEquals(List.of("arn:aws:bedrock:eu-west-2::foundation-model/amazon.nova-pro-v1:0"), modelResources);

        assertEquals(
                List.of("bedrock:ApplyGuardrail"), actionsOf(statementWithSid(statements, "ApplyReviewGuardrail")));
        Map<String, Object> parameters = statementWithSid(statements, "ReadReviewParameters");
        assertEquals(List.of("ssm:GetParameter"), actionsOf(parameters));
        assertEquals(3, ((List<Object>) parameters.get("Resource")).size());

        Map<String, Object> deny = statementWithSid(statements, "DenyScans");
        assertEquals("Deny", deny.get("Effect"));
        assertEquals(List.of("dynamodb:Scan"), actionsOf(deny));
        assertEquals("*", deny.get("Resource"));
        for (Map<String, Object> statement : statements) {
            if ("Allow".equals(statement.get("Effect"))) {
                assertFalse("*".equals(statement.get("Resource")), "no Allow statement may use a * resource");
                for (Object resource : statement.get("Resource") instanceof List<?> l ? l : List.of()) {
                    assertFalse("*".equals(resource), "no Allow statement may use a * resource");
                }
            }
        }
    }

    /**
     * Asserts the RUM app monitor carries a resource policy that allows rum:PutRumEvents on the
     * monitor's own ARN to any principal, so a client can send events without a signature. The
     * policy document is a Fn::Join of literals and the account and region references, so the
     * assertion reads its rendered JSON.
     */
    @SuppressWarnings("unchecked")
    private static void assertRumResourcePolicy(Template observability) {
        Map<String, Map<String, Object>> monitors = observability.findResources("AWS::RUM::AppMonitor");
        assertEquals(1, monitors.size());
        Map<String, Object> properties =
                (Map<String, Object>) monitors.values().iterator().next().get("Properties");
        Map<String, Object> resourcePolicy = (Map<String, Object>) properties.get("ResourcePolicy");
        String policyDocument = String.valueOf(resourcePolicy.get("PolicyDocument"));
        assertTrue(policyDocument.contains("\"Effect\":\"Allow\""));
        assertTrue(policyDocument.contains("\"Action\":\"rum:PutRumEvents\""));
        assertTrue(policyDocument.contains(":appmonitor/test-env-rum\""));
        assertTrue(policyDocument.contains("\"Principal\":\"*\""));
        String configuration = String.valueOf(properties.get("AppMonitorConfiguration"));
        assertFalse(configuration.contains("GuestRoleArn"));
        assertFalse(configuration.contains("IdentityPoolId"));
    }

    private static Map<String, Object> statementWithSid(List<Map<String, Object>> statements, String sid) {
        return statements.stream()
                .filter(s -> sid.equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();
    }

    @SuppressWarnings("unchecked")
    private static List<String> resourcesOf(Map<String, Object> statement) {
        Object resource = statement.get("Resource");
        List<Object> list = resource instanceof List<?> l ? (List<Object>) l : List.of(resource);
        return list.stream()
                .map(SubmitEnvironmentCdkResourceTest::resolveAccountToken)
                .toList();
    }

    /**
     * Finds the {@code AWS::IAM::Policy} whose statements include one carrying the given Sid, and
     * returns that policy's full statement list. Fails loudly rather than returning an empty list so
     * a renamed Sid breaks the test that depends on it instead of silently asserting nothing.
     */
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> findPolicyStatementsContainingSid(Template template, String sid) {
        for (Map<String, Object> policy :
                template.findResources("AWS::IAM::Policy").values()) {
            Map<String, Object> properties = (Map<String, Object>) policy.get("Properties");
            Map<String, Object> document = (Map<String, Object>) properties.get("PolicyDocument");
            List<Map<String, Object>> statements = (List<Map<String, Object>>) document.get("Statement");
            if (statements.stream().anyMatch(statement -> sid.equals(statement.get("Sid")))) {
                return statements;
            }
        }
        throw new AssertionError("no IAM::Policy statement carries Sid " + sid);
    }

    /** Normalises a statement's Action, which CDK renders as a bare string when there is only one. */
    @SuppressWarnings("unchecked")
    private static List<String> actionsOf(Map<String, Object> statement) {
        Object action = statement.get("Action");
        return action instanceof List<?> list ? (List<String>) list : List.of(String.valueOf(action));
    }

    /**
     * Resolves one ARN resource entry back to a plain string. This stack's account/region are not
     * bound to a literal {@code Environment} at the CDK level (see {@code
     * ObservabilityStack(Construct, String, StackProps, ObservabilityStackProps)}, which passes the
     * incoming {@code stackProps} - null from the two-arg constructor every caller uses - straight to
     * {@code super()} instead of building one from {@code props.getEnv()}), so {@code
     * this.getAccount()} is the {@code AWS::AccountId} pseudo parameter rather than a literal, and any
     * ARN built from it renders as an {@code Fn::Join} here rather than a plain string. This test's
     * fixed CDK_DEFAULT_ACCOUNT (111111111111) is substituted back in so the assertions can compare
     * against the same literal ARNs the plan specifies.
     */
    @SuppressWarnings("unchecked")
    private static String resolveAccountToken(Object resource) {
        if (resource instanceof String s) {
            return s;
        }
        Map<String, Object> fnJoin = (Map<String, Object>) resource;
        List<Object> joinArgs = (List<Object>) fnJoin.get("Fn::Join");
        List<Object> parts = (List<Object>) joinArgs.get(1);
        StringBuilder resolved = new StringBuilder();
        for (Object part : parts) {
            resolved.append(part instanceof String s ? s : "111111111111");
        }
        return resolved.toString();
    }

    /**
     * Asserts every Lambda function carries an explicit {@code LoggingConfig.LogGroup}, so its logs
     * land in a group this stack retains and deletes with it, not an unnamed one CloudWatch creates
     * with no retention on first invoke. The one known exception is CDK's built-in
     * auto-delete-objects handler, which exposes no logGroup option at all.
     */
    @SuppressWarnings("unchecked")
    private static void assertEveryLambdaHasAnExplicitLogGroup(Template template) {
        var missing = new ArrayList<String>();
        template.findResources("AWS::Lambda::Function").forEach((id, resource) -> {
            var properties = (Map<String, Object>) resource.get("Properties");
            var loggingConfig = properties == null ? null : (Map<String, Object>) properties.get("LoggingConfig");
            if (loggingConfig != null && loggingConfig.containsKey("LogGroup")) return;
            var description = String.valueOf(properties == null ? "" : properties.get("Description"));
            if (description.contains("auto-deleting objects")) return;
            missing.add(id);
        });
        assertTrue(missing.isEmpty(), "Lambda functions with no explicit log group: " + missing);
    }

    /**
     * Fail on any inline IAM policy statement that grants on every resource. X-Ray is one
     * exception the CDK Lambda construct forces on us: its actions carry no resource-level
     * permissions at all, so a wildcard there is the narrowest grant that exists. The CloudWatch
     * Logs delivery actions below are the same story for a state machine with {@code logs()}
     * execution logging enabled: CDK grants them itself, and none of them accepts a resource ARN.
     * {@code s3:ListAllMyBuckets} and {@code cloudformation:ListStacks} also accept no resource ARN.
     */
    private static void assertNoUnscopedIamResources(Template template) {
        var offenders = new ArrayList<String>();
        var policies = template.findResources("AWS::IAM::Policy");
        for (Map.Entry<String, Map<String, Object>> policy : policies.entrySet()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.getValue().get("Properties");
            if (properties == null) continue;
            @SuppressWarnings("unchecked")
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            if (document == null) continue;
            @SuppressWarnings("unchecked")
            var statements = (List<Map<String, Object>>) document.get("Statement");
            if (statements == null) continue;
            for (Map<String, Object> statement : statements) {
                if (!"*".equals(statement.get("Resource"))) continue;
                if (isResourceLevelExemptAction(statement.get("Action"))) continue;
                offenders.add(policy.getKey() + " " + statement.get("Action"));
            }
        }
        assertTrue(offenders.isEmpty(), "IAM statements granting on every resource: " + offenders);
    }

    private static final List<String> LOG_DELIVERY_ACTIONS = List.of(
            "logs:CreateLogDelivery",
            "logs:GetLogDelivery",
            "logs:UpdateLogDelivery",
            "logs:DeleteLogDelivery",
            "logs:ListLogDeliveries",
            "logs:PutResourcePolicy",
            "logs:DescribeResourcePolicies",
            "logs:DescribeLogGroups");

    private static boolean isResourceLevelExemptAction(Object action) {
        List<?> actions = action instanceof List<?> list ? list : List.of(String.valueOf(action));
        return !actions.isEmpty()
                && actions.stream()
                        .allMatch(a -> String.valueOf(a).startsWith("xray:")
                                || "cloudwatch:PutMetricData".equals(String.valueOf(a))
                                || "cloudwatch:GetMetricWidgetImage".equals(String.valueOf(a))
                                || "cloudwatch:GetMetricData".equals(String.valueOf(a))
                                || "s3:ListAllMyBuckets".equals(String.valueOf(a))
                                || "cloudformation:ListStacks".equals(String.valueOf(a))
                                || "logs:GetQueryResults".equals(String.valueOf(a))
                                || "logs:StopQuery".equals(String.valueOf(a))
                                || "logs:DescribeMetricFilters".equals(String.valueOf(a))
                                || LOG_DELIVERY_ACTIONS.contains(String.valueOf(a)));
    }

    private static @NotNull Map<String, Object> buildContextPropertyMapFromCdkJsonPath(Path cdkJsonPath)
            throws IOException {
        String json = Files.readString(cdkJsonPath);
        ObjectMapper om = new ObjectMapper();
        JsonNode root = om.readTree(json);
        JsonNode ctxNode = root.path("context");

        Map<String, Object> ctx = new HashMap<>();
        for (Map.Entry<String, JsonNode> e : ctxNode.properties()) {
            ctx.put(e.getKey(), e.getValue().asText());
        }
        return ctx;
    }
}
