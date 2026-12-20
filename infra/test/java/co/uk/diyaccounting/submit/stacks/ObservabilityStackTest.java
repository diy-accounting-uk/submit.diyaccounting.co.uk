/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

class ObservabilityStackTest {

    private static ObservabilityStack synthObservabilityStack() {
        return synthObservabilityStack(false);
    }

    private static final String ROOT_TOPIC_ARN = "arn:aws:sns:us-east-1:887764105431:root-budget-alerts";

    private static ObservabilityStack synthObservabilityStack(boolean trustedEventRulesEnabled) {
        return synthObservabilityStack(trustedEventRulesEnabled, false);
    }

    private static ObservabilityStack synthObservabilityStack(
            boolean trustedEventRulesEnabled, boolean trustedEventReadsEnabled) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        return new ObservabilityStack(
                app,
                "TestObservabilityStack",
                ObservabilityStack.ObservabilityStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("docs")
                        .deploymentName("docs")
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled("true")
                        .sharedNames(sharedNames)
                        .cloudTrailLogGroupPrefix("")
                        .cloudTrailLogGroupRetentionPeriodDays("1")
                        .accessLogGroupRetentionPeriodDays(1)
                        .baseImageTag("latest")
                        .trustedEventRulesEnabled(trustedEventRulesEnabled)
                        .trustedEventReadsEnabled(trustedEventReadsEnabled)
                        .rootBudgetAlertsTopicArn(trustedEventReadsEnabled ? ROOT_TOPIC_ARN : "")
                        .companiesHouseBaseUri(
                                trustedEventReadsEnabled ? "https://api.company-information.service.gov.uk" : "")
                        .build());
    }

    private static ObservabilityStack synthObservabilityStackFor(String envName) {
        App app = new App();
        SubmitSharedNames.SubmitSharedNamesProps sharedNamesProps = new SubmitSharedNames.SubmitSharedNamesProps();
        sharedNamesProps.hostedZoneName = "example.com";
        sharedNamesProps.envName = envName;
        sharedNamesProps.subDomainName = "submit";
        sharedNamesProps.deploymentName = envName;
        sharedNamesProps.regionName = "eu-west-2";
        sharedNamesProps.awsAccount = "111111111111";
        sharedNamesProps.lakeAccount = "111111111111";
        SubmitSharedNames sharedNames = new SubmitSharedNames(sharedNamesProps);
        return new ObservabilityStack(
                app,
                "TestObservabilityStack-" + envName,
                ObservabilityStack.ObservabilityStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(envName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled("true")
                        .sharedNames(sharedNames)
                        .cloudTrailLogGroupPrefix("")
                        .cloudTrailLogGroupRetentionPeriodDays("1")
                        .accessLogGroupRetentionPeriodDays(1)
                        .baseImageTag("latest")
                        .githubAppId("123456")
                        .githubAppInstallationId("7890")
                        .build());
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> envAlarmStateChangeRule(Template template, String envName) {
        var rules = template.findResources(
                "AWS::Events::Rule", Map.of("Properties", Map.of("Name", envName + "-env-alarm-state-change")));
        assertEquals(1, rules.size(), "one environment alarm state change rule");
        return (Map<String, Object>) rules.values().iterator().next().get("Properties");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> trustedEventRoleStatements(Template template) {
        var statements = new ArrayList<Map<String, Object>>();
        for (var policy : template.findResources("AWS::IAM::Policy").values()) {
            var properties = (Map<String, Object>) policy.get("Properties");
            var roles = (List<Object>) properties.get("Roles");
            boolean attachedToTheRole =
                    roles.stream().anyMatch(role -> role.toString().contains("TrustedEventRole"));
            if (attachedToTheRole) {
                var document = (Map<String, Object>) properties.get("PolicyDocument");
                statements.addAll((List<Map<String, Object>>) document.get("Statement"));
            }
        }
        return statements;
    }

    @SuppressWarnings("unchecked")
    private static String joinedArn(Object resource) {
        if (resource instanceof String arn) {
            return arn;
        }
        var join = (List<Object>) ((Map<String, Object>) resource).get("Fn::Join");
        var arn = new StringBuilder();
        for (Object part : (List<Object>) join.get(1)) {
            arn.append(part instanceof Map<?, ?> ref ? "${" + ref.get("Ref") + "}" : String.valueOf(part));
        }
        return arn.toString();
    }

    @SuppressWarnings("unchecked")
    private static List<String> actionsOf(Map<String, Object> statement) {
        Object action = statement.get("Action");
        return action instanceof List<?> list ? (List<String>) list : List.of((String) action);
    }

    @Test
    @SuppressWarnings("unchecked")
    void envAlarmStateChangeRuleMatchesOnlyTheEnvironmentsAlarmsAndSendsThemToTelegramAndAProdIssue() {
        Template prod = Template.fromStack(synthObservabilityStackFor("prod"));
        var prodRule = envAlarmStateChangeRule(prod, "prod");
        var pattern = (Map<String, Object>) prodRule.get("EventPattern");
        assertEquals(List.of("aws.cloudwatch"), pattern.get("source"));
        assertEquals(List.of("CloudWatch Alarm State Change"), pattern.get("detail-type"));
        assertEquals(
                List.of(Map.of("prefix", "prod-env-")), ((Map<String, Object>) pattern.get("detail")).get("alarmName"));
        var prodTargets = ((List<Map<String, Object>>) prodRule.get("Targets"))
                .stream().map(target -> String.valueOf(target.get("Arn"))).toList();
        assertEquals(2, prodTargets.size(), "prod: the Telegram forwarder and the environment's issue function");
        assertTrue(prodTargets.stream().anyMatch(arn -> arn.contains("prod-env-activity-telegram-forwarder")));
        prod.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "prod-env-alarm-to-github-issue",
                        "ReservedConcurrentExecutions",
                        1,
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "GITHUB_REPO", "diy-accounting-uk/submit.diyaccounting.co.uk",
                                        "ALARM_ISSUE_LOCK_DYNAMODB_TABLE_NAME", "prod-env-alarm-issue-locks")))))));

        Template ci = Template.fromStack(synthObservabilityStackFor("ci"));
        var ciRule = envAlarmStateChangeRule(ci, "ci");
        assertEquals(
                List.of(Map.of("prefix", "ci-env-")),
                ((Map<String, Object>) ((Map<String, Object>) ciRule.get("EventPattern")).get("detail"))
                        .get("alarmName"));
        assertEquals(1, ((List<?>) ciRule.get("Targets")).size(), "ci: the Telegram forwarder only");
        assertEquals(
                0,
                ci.findResources(
                                "AWS::Lambda::Function",
                                Map.of("Properties", Map.of("FunctionName", "ci-env-alarm-to-github-issue")))
                        .size());
    }

    @Test
    void envAlarmStateChangeRuleMayInvokeTheImportedTelegramForwarder() {
        for (String envName : List.of("ci", "prod")) {
            Template template = Template.fromStack(synthObservabilityStackFor(envName));
            var rules = template.findResources(
                    "AWS::Events::Rule", Map.of("Properties", Map.of("Name", envName + "-env-alarm-state-change")));
            String ruleLogicalId = rules.keySet().iterator().next();
            template.resourcePropertiesCountIs(
                    "AWS::Lambda::Permission",
                    Match.objectLike(Map.of(
                            "Action",
                            "lambda:InvokeFunction",
                            "Principal",
                            "events.amazonaws.com",
                            "SourceArn",
                            Map.of("Fn::GetAtt", List.of(ruleLogicalId, "Arn")),
                            "FunctionName",
                            "arn:aws:lambda:eu-west-2:111111111111:function:" + envName
                                    + "-env-activity-telegram-forwarder")),
                    1);
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void envAlarmToGithubIssueFunctionReadsAndWritesOnlyItsOwnResources() {
        Template prod = Template.fromStack(synthObservabilityStackFor("prod"));
        var statementsBySid = new HashMap<String, Map<String, Object>>();
        for (var policy : prod.findResources("AWS::IAM::Policy").values()) {
            var document = (Map<String, Object>) ((Map<String, Object>) policy.get("Properties")).get("PolicyDocument");
            for (var statement : (List<Map<String, Object>>) document.get("Statement")) {
                if (statement.get("Sid") instanceof String sid) {
                    statementsBySid.putIfAbsent(sid, statement);
                }
            }
        }
        var expected = new LinkedHashMap<String, List<Object>>();
        expected.put(
                "ClaimAlarmIssueLock",
                List.of(
                        "dynamodb:PutItem",
                        "arn:aws:dynamodb:${AWS::Region}:${AWS::AccountId}:table/prod-env-alarm-issue-locks"));
        expected.put(
                "ReadOpsAppKey",
                List.of(
                        "secretsmanager:GetSecretValue",
                        "arn:aws:secretsmanager:${AWS::Region}:${AWS::AccountId}:secret:prod/submit/github/ops_app_private_key-*"));
        expected.put(
                "ReadLastKnownGoodDeployment",
                List.of(
                        "ssm:GetParameter",
                        "arn:aws:ssm:${AWS::Region}:${AWS::AccountId}:parameter/submit/prod/last-known-good-deployment"));
        expected.put(
                "ReadAlarmSilence",
                List.of(
                        "ssm:GetParameter",
                        "arn:aws:ssm:${AWS::Region}:${AWS::AccountId}:parameter/submit/prod/alarm-silence/*"));
        expected.forEach((sid, actionAndResource) -> {
            var statement = statementsBySid.get(sid);
            assertTrue(statement != null, "statement " + sid);
            assertEquals("Allow", statement.get("Effect"), sid);
            assertEquals(List.of(actionAndResource.get(0)), actionsOf(statement), sid);
            assertEquals(actionAndResource.get(1), joinedArn(statement.get("Resource")), sid);
        });

        var functions = prod.findResources(
                "AWS::Lambda::Function",
                Map.of("Properties", Map.of("FunctionName", "prod-env-alarm-to-github-issue")));
        var role = ((Map<String, Object>) functions.values().iterator().next().get("Properties")).get("Role");
        String roleLogicalId = (String) ((List<Object>) ((Map<String, Object>) role).get("Fn::GetAtt")).get(0);
        prod.hasResourceProperties(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "Roles",
                        List.of(Map.of("Ref", roleLogicalId)),
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(expected.keySet().stream()
                                        .map(sid -> (Object) Match.objectLike(Map.of("Sid", sid)))
                                        .toList()))))));
    }

    @Test
    void securityFindingsTopicAllowsCloudWatchAlarmsToPublishFromThisAccount() {
        Template template = Template.fromStack(synthObservabilityStack());

        // SecurityDetectionStack's alarms publish to this topic via SnsAction. Without this
        // policy CloudWatch Alarms gets AccessDenied on SNS:Publish, and that denial is itself an
        // AccessDenied CloudTrail event counted by the CIS unauthorized-api-calls metric, making
        // the alarm re-fire on its own failed action.
        template.hasResourceProperties(
                "AWS::SNS::TopicPolicy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Effect",
                                        "Allow",
                                        "Principal",
                                        Map.of("Service", "cloudwatch.amazonaws.com"),
                                        "Action",
                                        "sns:Publish",
                                        "Condition",
                                        Map.of(
                                                "StringEquals",
                                                Map.of("aws:SourceAccount", Map.of("Ref", "AWS::AccountId"))))))))))));
    }

    @Test
    void rumClsP75AlarmWatchesTheNeedsImprovementBoundary() {
        Template template = Template.fromStack(synthObservabilityStack());

        assertFlooredDailyP75Alarm(template, ".*-rum-cls-p75", "WebVitalsCumulativeLayoutShift", 0.25);
    }

    @Test
    void rumLcpP75AlarmWatchesTheFourSecondBoundary() {
        Template template = Template.fromStack(synthObservabilityStack());

        assertFlooredDailyP75Alarm(template, ".*-rum-lcp-p75", "WebVitalsLargestContentfulPaint", 4000);
    }

    private static void assertFlooredDailyP75Alarm(
            Template template, String alarmNameRegex, String metricName, Number threshold) {
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName",
                        Match.stringLikeRegexp(alarmNameRegex),
                        "Threshold",
                        threshold,
                        "EvaluationPeriods",
                        1,
                        "ComparisonOperator",
                        "GreaterThanThreshold",
                        "TreatMissingData",
                        "notBreaching",
                        "Metrics",
                        Match.arrayWith(List.of(
                                Match.objectLike(Map.of("Expression", "IF(samples >= 10, p75, 0)")),
                                dailyMetric("samples", metricName, "SampleCount"),
                                dailyMetric("p75", metricName, "p75"))))));
    }

    private static Object dailyMetric(String id, String metricName, String statistic) {
        return Match.objectLike(Map.of(
                "Id",
                id,
                "MetricStat",
                Match.objectLike(Map.of(
                        "Metric",
                        Match.objectLike(Map.of("Namespace", "AWS/RUM", "MetricName", metricName)),
                        "Period",
                        86400,
                        "Stat",
                        statistic))));
    }

    @Test
    void probeFailureAlarmReadsOnlyPublishedResultsOverFiveHours() {
        Template template = Template.fromStack(synthObservabilityStack());

        assertProbeAlarm(
                template,
                "docs-env-github-probe-failed",
                "Maximum",
                18000,
                "GreaterThanOrEqualToThreshold",
                "notBreaching");
    }

    @Test
    void probeStalenessAlarmBreachesOnADayWithNoResult() {
        Template template = Template.fromStack(synthObservabilityStack());

        assertProbeAlarm(
                template, "docs-env-github-probe-stale", "SampleCount", 86400, "LessThanThreshold", "breaching");
    }

    private static void assertProbeAlarm(
            Template template,
            String alarmName,
            String statistic,
            int periodSeconds,
            String comparisonOperator,
            String treatMissingData) {
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName",
                        alarmName,
                        "MetricName",
                        "behaviour-test",
                        "Dimensions",
                        List.of(Map.of("Name", "test", "Value", "submitVatBehaviour")),
                        "Statistic",
                        statistic,
                        "Period",
                        periodSeconds,
                        "Threshold",
                        1,
                        "EvaluationPeriods",
                        1,
                        "ComparisonOperator",
                        comparisonOperator,
                        "TreatMissingData",
                        treatMissingData)));
    }

    @Test
    void checksTheLiveDeploymentsImageHourlyAndAlarmsOnOneMissing() {
        Template template = Template.fromStack(synthObservabilityStack());

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "docs-env-live-image-check",
                        "PackageType",
                        "Image",
                        "ImageConfig",
                        Map.of("Command", List.of("app/functions/infra/liveImageCheck.ingestHandler")),
                        "Environment",
                        Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "ENVIRONMENT_NAME",
                                        "docs",
                                        "LIVE_HOSTS",
                                        Match.stringLikeRegexp("^docs-[^,]+(,ci-set1\\.[^,]+,ci-set2\\.[^,]+)?$"),
                                        "HOLDING_DOMAIN",
                                        Match.stringLikeRegexp(".*holding.*"),
                                        "LIVE_IMAGE_ALARM_NAME",
                                        "docs-env-live-image-missing"))))));
        template.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "Name", "docs-env-live-image-check-schedule", "ScheduleExpression", "cron(0/15 * * * ? *)")));
        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of("FunctionName", "docs-env-live-image-check", "Timeout", 720)));
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName",
                        "docs-env-live-image-missing",
                        "Namespace",
                        "Submit/Ops",
                        "MetricName",
                        "LiveImageMissing",
                        "Dimensions",
                        List.of(Map.of("Name", "EnvironmentName", "Value", "docs")),
                        "Statistic",
                        "Maximum",
                        "Period",
                        3600,
                        "Threshold",
                        1,
                        "ComparisonOperator",
                        "GreaterThanOrEqualToThreshold",
                        "AlarmDescription",
                        Match.stringLikeRegexp(".*npm run deploy:app-docs -- --deployment <name> --skip-web.*"))));
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm", Match.objectLike(Map.of("AlarmName", "docs-env-live-image-check-errors")));
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName",
                        "docs-env-live-image-missing",
                        "EvaluationPeriods",
                        1,
                        "TreatMissingData",
                        "notBreaching")));
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName",
                        "docs-env-live-image-check-failed",
                        "Namespace",
                        "AWS/Events",
                        "MetricName",
                        "FailedInvocations",
                        "Dimensions",
                        List.of(Map.of("Name", "RuleName", "Value", "docs-env-live-image-check-schedule")),
                        "Statistic",
                        "Sum",
                        "Period",
                        3600,
                        "Threshold",
                        1,
                        "EvaluationPeriods",
                        1,
                        "TreatMissingData",
                        "notBreaching")));
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.ofEntries(
                        Map.entry("AlarmName", "docs-env-live-image-check-stale"),
                        Map.entry("Namespace", "Submit/Ops"),
                        Map.entry("MetricName", "LiveImageCheckCompleted"),
                        Map.entry("Dimensions", List.of(Map.of("Name", "EnvironmentName", "Value", "docs"))),
                        Map.entry("Statistic", "Sum"),
                        Map.entry("Period", 3600),
                        Map.entry("Threshold", 1),
                        Map.entry("EvaluationPeriods", 3),
                        Map.entry("ComparisonOperator", "LessThanThreshold"),
                        Map.entry("TreatMissingData", "breaching"))));
        var staleAlarm = template.findResources(
                "AWS::CloudWatch::Alarm", Map.of("Properties", Map.of("AlarmName", "docs-env-live-image-check-stale")));
        assertFalse(staleAlarm.toString().contains("AlarmActions"), staleAlarm.toString());
        var missingImageAlarm = template.findResources(
                "AWS::CloudWatch::Alarm", Map.of("Properties", Map.of("AlarmName", "docs-env-live-image-missing")));
        assertFalse(missingImageAlarm.toString().contains("DatapointsToAlarm"), missingImageAlarm.toString());
    }

    @Test
    void liveImageCheckReadsOnlyThisEnvironmentsFunctionsAndSetsOnlyItsOwnAlarm() {
        Template template = Template.fromStack(synthObservabilityStack());
        var statements = template.findResources("AWS::IAM::Policy").values().stream()
                .flatMap(policy -> ((List<?>)
                                ((Map<?, ?>) ((Map<?, ?>) ((Map<?, ?>) policy).get("Properties")).get("PolicyDocument"))
                                        .get("Statement"))
                        .stream())
                .map(statement -> (Map<?, ?>) statement)
                .toList();
        var reads = statements.stream()
                .filter(statement -> List.of(
                                "lambda:GetFunction", "cloudfront:ListTagsForResource", "cloudwatch:SetAlarmState")
                        .contains(statement.get("Action")))
                .toList();

        assertEquals(3, reads.size(), reads.toString());
        for (var statement : reads) {
            assertFalse("*".equals(statement.get("Resource")), statement.toString());
        }
        var resources = reads.toString();
        assertTrue(resources.contains(":function:docs-*-app-*"), resources);
        assertTrue(resources.contains(":distribution/*"), resources);
        assertTrue(resources.contains(":alarm:docs-env-live-image-missing"), resources);

        var unscoped = statements.stream()
                .filter(statement ->
                        statement.get("Action") instanceof List<?> actions && actions.contains("tag:GetResources"))
                .toList();
        assertEquals(1, unscoped.size(), unscoped.toString());
        assertEquals("*", unscoped.get(0).get("Resource"));
        assertEquals(
                List.of(
                        "cloudfront:ListDistributions",
                        "tag:GetResources",
                        "cloudformation:ListStacks",
                        "cloudwatch:GetMetricStatistics"),
                unscoped.get(0).get("Action"));
        var listFunctions = statements.stream()
                .filter(statement -> String.valueOf(statement.get("Action")).contains("lambda:ListFunctions"))
                .toList();
        assertEquals(List.of(), listFunctions);
    }

    @Test
    void createsNoCloudWatchDashboard() {
        Template template = Template.fromStack(synthObservabilityStack());

        template.resourceCountIs("AWS::CloudWatch::Dashboard", 0);
    }

    @Test
    void trustedEventFunctionRunsOneAtATimeUnderItsFixedRole() {
        Template template = Template.fromStack(synthObservabilityStack());

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "docs-env-trusted-event-to-github-issue",
                        "ReservedConcurrentExecutions",
                        1,
                        "Timeout",
                        60,
                        "PackageType",
                        "Image")));
        template.hasResourceProperties(
                "AWS::IAM::Role", Match.objectLike(Map.of("RoleName", "docs-env-trusted-event-issue")));
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of("AlarmName", Match.stringLikeRegexp(".*-obs-stack-errors$"))));
        template.resourceCountIs("AWS::CloudWatch::CompositeAlarm", 0);
    }

    @Test
    void trustedEventEnvironmentOmitsTheAppIdsUntilTheyAreSet() {
        Template template = Template.fromStack(synthObservabilityStack());

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "docs-env-trusted-event-to-github-issue",
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "ENVIRONMENT_NAME",
                                        "docs",
                                        "TRUSTED_EVENT_GITHUB_REPO",
                                        "diy-accounting-uk/private.diyaccounting.co.uk",
                                        "TRUSTED_EVENT_LEDGER_DYNAMODB_TABLE_NAME",
                                        "docs-env-trusted-events")))))));
        var functions = template.findResources(
                "AWS::Lambda::Function",
                Map.of("Properties", Map.of("FunctionName", "docs-env-trusted-event-to-github-issue")));
        assertFalse(functions.toString().contains("GITHUB_APP_ID"));
    }

    @Test
    void trustedEventRoleReadsOnlyTheNamedResources() {
        var statements = trustedEventRoleStatements(Template.fromStack(synthObservabilityStack()));

        var byAction = new java.util.HashMap<String, Map<String, Object>>();
        for (var statement : statements) {
            for (String action : actionsOf(statement)) {
                byAction.put(action, statement);
            }
        }
        assertTrue(byAction.containsKey("secretsmanager:GetSecretValue"));
        assertTrue(byAction.containsKey("dynamodb:GetItem"));
        assertEquals(List.of("dynamodb:GetItem", "dynamodb:PutItem"), actionsOf(byAction.get("dynamodb:GetItem")));
        var putOnly = statements.stream()
                .filter(statement -> actionsOf(statement).equals(List.of("dynamodb:PutItem")))
                .toList();
        assertEquals(1, putOnly.size(), "one PutItem statement, for the call records");
        assertTrue(putOnly.get(0).get("Resource").toString().contains("docs-env-integration-calls"));
        assertTrue(byAction.containsKey("acm:DescribeCertificate"));
        assertTrue(byAction.containsKey("logs:PutLogEvents"));
        assertFalse(byAction.containsKey("sts:AssumeRole"), "the root read role belongs to the prod reads");

        // X-Ray has no resource-level form for these two actions; CDK adds them for active tracing.
        for (var statement : statements) {
            var actions = actionsOf(statement);
            if (actions.contains("xray:PutTraceSegments")) {
                assertEquals(
                        List.of("xray:PutTelemetryRecords", "xray:PutTraceSegments"),
                        actions.stream().sorted().toList());
                continue;
            }
            assertFalse(
                    statement.get("Resource").toString().equals("*"), "unexpected wildcard resource for " + actions);
        }
    }

    @Test
    void healthAndAcmRulesExistOnlyWhereTheyAreEnabled() {
        Template defaultProps = Template.fromStack(synthObservabilityStack());
        int defaultRules = defaultProps.findResources("AWS::Events::Rule").size();
        assertEquals(
                0,
                defaultProps
                        .findResources(
                                "AWS::Events::Rule", Map.of("Properties", Map.of("Name", "docs-env-trusted-events")))
                        .size());

        Template enabled = Template.fromStack(synthObservabilityStack(true));
        assertEquals(
                defaultRules + 1, enabled.findResources("AWS::Events::Rule").size());
        enabled.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "Name",
                        "docs-env-trusted-events",
                        "EventPattern",
                        Map.of(
                                "source",
                                List.of("aws.health", "aws.acm"),
                                "detail-type",
                                List.of(
                                        "AWS Health Event",
                                        "AWS Health Abuse Event",
                                        "ACM Certificate Approaching Expiration",
                                        "ACM Certificate Expired",
                                        "ACM Certificate Renewal Action Required",
                                        "ACM Certificate Revoked")),
                        "Targets",
                        Match.arrayWith(List.of(Match.objectLike(
                                Map.of("Arn", Match.objectLike(Map.of("Fn::GetAtt", Match.anyValue())))))))));
        enabled.hasResourceProperties(
                "AWS::Lambda::Permission",
                Match.objectLike(Map.of("Action", "lambda:InvokeFunction", "Principal", "events.amazonaws.com")));
    }

    @Test
    void prodReadsAddTheScheduleTheRootSubscriptionAndTwoStatements() {
        Template defaultProps = Template.fromStack(synthObservabilityStack(true));
        int defaultRules = defaultProps.findResources("AWS::Events::Rule").size();
        defaultProps.resourceCountIs("AWS::SNS::Subscription", 0);

        Template prod = Template.fromStack(synthObservabilityStack(true, true));
        assertEquals(defaultRules + 1, prod.findResources("AWS::Events::Rule").size());
        prod.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "Name",
                        "docs-env-trusted-deadline-read",
                        "ScheduleExpression",
                        "cron(0 7 * * ? *)",
                        "Targets",
                        Match.arrayWith(List.of(Match.objectLike(Map.of("Input", "{\"read\":\"deadlines\"}")))))));
        prod.resourceCountIs("AWS::SNS::Subscription", 1);
        prod.hasResourceProperties(
                "AWS::SNS::Subscription",
                Match.objectLike(Map.of("Protocol", "lambda", "Region", "us-east-1", "TopicArn", ROOT_TOPIC_ARN)));
        prod.hasResourceProperties(
                "AWS::Lambda::Permission",
                Match.objectLike(Map.of(
                        "Principal",
                        "sns.amazonaws.com",
                        "Action",
                        "lambda:InvokeFunction",
                        "SourceArn",
                        ROOT_TOPIC_ARN)));

        var statements = trustedEventRoleStatements(prod);
        var assume = statements.stream()
                .filter(statement -> actionsOf(statement).equals(List.of("sts:AssumeRole")))
                .toList();
        assertEquals(1, assume.size());
        assertEquals(
                "arn:aws:iam::887764105431:role/root-trusted-event-read",
                assume.get(0).get("Resource"));
        var key = statements.stream()
                .filter(statement -> "ReadCompaniesHouseKey".equals(statement.get("Sid")))
                .toList();
        assertEquals(1, key.size());
        assertTrue(key.get(0).get("Resource").toString().contains("secret:prod/submit/companies-house/api_key-*"));

        prod.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "docs-env-trusted-event-to-github-issue",
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "COMPANIES_HOUSE_BASE_URI",
                                        "https://api.company-information.service.gov.uk",
                                        "TRUSTED_EVENT_ROOT_READ_ROLE_ARN",
                                        "arn:aws:iam::887764105431:role/root-trusted-event-read")))))));
    }

    @Test
    void defaultPropsHaveNoDeadlineReadRuleAndNoSubscription() {
        Template template = Template.fromStack(synthObservabilityStack(true));
        template.resourceCountIs("AWS::SNS::Subscription", 0);
        assertEquals(
                0,
                template.findResources(
                                "AWS::Events::Rule",
                                Map.of("Properties", Map.of("Name", "docs-env-trusted-deadline-read")))
                        .size());
    }

    @Test
    void cloudTrailLogGroupGetsItsConfiguredRetentionAfterItIsEnsured() {
        Template template = Template.fromStack(synthObservabilityStack());
        String logGroupName = SubmitSharedNames.forDocs().envResourceNamePrefix + "-cloud-trail";

        Map<String, Map<String, Object>> customResources = template.findResources("Custom::AWS");
        List<String> retentionResourceIds = new ArrayList<>();
        String ensureResourceId = null;
        for (var entry : customResources.entrySet()) {
            Object create = ((Map<?, ?>) entry.getValue().get("Properties")).get("Create");
            if (!(create instanceof String createCall) || !createCall.contains("\"" + logGroupName + "\"")) {
                continue;
            }
            if (createCall.contains("\"action\":\"createLogGroup\"")) {
                ensureResourceId = entry.getKey();
            }
            if (createCall.contains("\"action\":\"putRetentionPolicy\"")) {
                assertTrue(createCall.contains("\"retentionInDays\":1"), "retention call: " + createCall);
                Object update = ((Map<?, ?>) entry.getValue().get("Properties")).get("Update");
                assertEquals(createCall, update, "the retention call must also run on update");
                retentionResourceIds.add(entry.getKey());
            }
        }
        assertEquals(1, retentionResourceIds.size(), "expected one putRetentionPolicy call for " + logGroupName);
        Object dependsOn = customResources.get(retentionResourceIds.get(0)).get("DependsOn");
        assertTrue(
                dependsOn instanceof List<?> ids && ids.contains(ensureResourceId),
                "the retention call must run after the log group is ensured; DependsOn: " + dependsOn);

        boolean retentionGranted = template.findResources("AWS::IAM::Policy").values().stream()
                .map(Object::toString)
                .anyMatch(policy -> policy.contains("logs:PutRetentionPolicy") && policy.contains(logGroupName));
        assertTrue(retentionGranted, "the custom resource provider must be granted logs:PutRetentionPolicy");
    }

    @Test
    @SuppressWarnings("unchecked")
    void cloudTrailLogGroupIsDeletedWithTheStack() {
        Template template = Template.fromStack(synthObservabilityStack());
        String logGroupName = SubmitSharedNames.forDocs().envResourceNamePrefix + "-cloud-trail";

        List<String> deleteCalls = template.findResources("Custom::AWS").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties ->
                        String.valueOf(properties.get("Create")).contains("\"action\":\"createLogGroup\""))
                .filter(properties -> String.valueOf(properties.get("Create")).contains("\"" + logGroupName + "\""))
                .map(properties -> String.valueOf(properties.get("Delete")))
                .toList();
        assertEquals(1, deleteCalls.size(), "expected one createLogGroup resource for " + logGroupName);
        String deleteCall = deleteCalls.get(0);
        assertTrue(deleteCall.contains("\"action\":\"deleteLogGroup\""), "delete call: " + deleteCall);
        assertTrue(deleteCall.contains("\"logGroupName\":\"" + logGroupName + "\""), "delete call: " + deleteCall);
        assertTrue(deleteCall.contains("ResourceNotFoundException"), "delete call: " + deleteCall);

        List<Map<String, Object>> deleteStatements = new ArrayList<>();
        for (var policy : template.findResources("AWS::IAM::Policy").values()) {
            var document = (Map<String, Object>) ((Map<String, Object>) policy.get("Properties")).get("PolicyDocument");
            for (var statement : (List<Map<String, Object>>) document.get("Statement")) {
                if (actionsOf(statement).contains("logs:DeleteLogGroup")
                        && String.valueOf(statement.get("Resource")).contains(logGroupName)) {
                    deleteStatements.add(statement);
                }
            }
        }
        assertEquals(
                1, deleteStatements.size(), "expected one statement granting logs:DeleteLogGroup on " + logGroupName);
        var statement = deleteStatements.get(0);
        var resources = (List<Object>) statement.get("Resource");
        assertEquals(2, resources.size(), "resources: " + resources);
        assertTrue(String.valueOf(resources.get(0)).endsWith(":log-group:" + logGroupName + "]]}"), "" + resources);
        assertTrue(String.valueOf(resources.get(1)).endsWith(":log-group:" + logGroupName + ":*]]}"), "" + resources);
    }

    @Test
    void stackStaysUnderTheCloudFormationResourceLimit() {
        Template template = Template.fromStack(synthObservabilityStack(true, true));

        int resourceCount = ((Map<?, ?>) template.toJSON().get("Resources")).size();
        assertTrue(resourceCount < 450, "ObservabilityStack has " + resourceCount + " resources; the limit is 500");
    }
}
