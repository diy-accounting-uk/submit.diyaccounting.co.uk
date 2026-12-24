/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

class OpsStackTest {

    private static final String TEST_GITHUB_APP_ID = "123456";
    private static final String TEST_GITHUB_APP_INSTALLATION_ID = "78901234";

    private static OpsStack synthOpsStack(String envName, String githubAppId, String baseUrl) {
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

        var builder = OpsStack.OpsStackProps.builder()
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
        if (githubAppId != null) {
            builder.githubAppId(githubAppId).githubAppInstallationId(TEST_GITHUB_APP_INSTALLATION_ID);
        }
        if (baseUrl != null) {
            builder.baseUrl(baseUrl);
        }

        return new OpsStack(app, "TestOpsStack-" + envName, builder.build());
    }

    @Test
    void alarmStateChangeRuleMatchesOnlyTheDeploymentsOwnAlarms() {
        App app = new App();
        SubmitSharedNames.SubmitSharedNamesProps sharedNamesProps = new SubmitSharedNames.SubmitSharedNamesProps();
        sharedNamesProps.hostedZoneName = "example.com";
        sharedNamesProps.envName = "prod";
        sharedNamesProps.subDomainName = "submit";
        sharedNamesProps.deploymentName = "prod-0d20155";
        sharedNamesProps.regionName = "eu-west-2";
        sharedNamesProps.awsAccount = "111111111111";
        sharedNamesProps.lakeAccount = "111111111111";
        SubmitSharedNames sharedNames = new SubmitSharedNames(sharedNamesProps);
        OpsStack opsStack = new OpsStack(
                app,
                "TestOpsStack-deployment",
                OpsStack.OpsStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("prod")
                        .deploymentName("prod-0d20155")
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(sharedNames)
                        .baseImageTag("latest")
                        .githubAppId(TEST_GITHUB_APP_ID)
                        .githubAppInstallationId(TEST_GITHUB_APP_INSTALLATION_ID)
                        .build());
        Template template = Template.fromStack(opsStack);

        var rules = template.findResources(
                "AWS::Events::Rule", Map.of("Properties", Map.of("Name", "prod-0d20155-app-alarm-state-change")));
        assertEquals(1, rules.size());
        var pattern = (Map<?, ?>) ((Map<?, ?>) rules.values().iterator().next().get("Properties")).get("EventPattern");
        assertEquals(
                List.of(Map.of("prefix", "prod-0d20155-app-")),
                ((Map<?, ?>) pattern.get("detail")).get("alarmName"),
                "a deployment's rule leaves the prod-env- alarms to the environment's rule");
    }

    @Test
    void alarmStateChangeRuleTargetsOnlyTelegramInCi() {
        OpsStack opsStack = synthOpsStack("ci", TEST_GITHUB_APP_ID, null);
        Template template = Template.fromStack(opsStack);

        var rules = template.findResources(
                "AWS::Events::Rule", Map.of("Properties", Map.of("Name", "ci-env-alarm-state-change")));
        assertEquals(1, rules.size());
        var properties = (Map<?, ?>) rules.values().iterator().next().get("Properties");
        var targets = (List<?>) properties.get("Targets");
        assertEquals(
                1,
                targets.size(),
                "a ci alarm-state-change rule must route to the Telegram forwarder only, never open a GitHub issue");
    }

    @Test
    void alarmStateChangeRuleTargetsTelegramAndGithubIssueInProd() {
        OpsStack opsStack = synthOpsStack("prod", TEST_GITHUB_APP_ID, null);
        Template template = Template.fromStack(opsStack);

        var rules = template.findResources(
                "AWS::Events::Rule", Map.of("Properties", Map.of("Name", "prod-env-alarm-state-change")));
        assertEquals(1, rules.size());
        var properties = (Map<?, ?>) rules.values().iterator().next().get("Properties");
        var targets = (List<?>) properties.get("Targets");
        assertEquals(
                2,
                targets.size(),
                "a prod alarm-state-change rule must route to both the Telegram forwarder and the "
                        + "GitHub-issue Lambda");
    }

    @Test
    void opsStackCreatesNoBusWideTelegramForwarder() {
        OpsStack opsStack = synthOpsStack("prod", TEST_GITHUB_APP_ID, null);
        Template template = Template.fromStack(opsStack);

        // The catch-all rule on the custom ActivityEvent bus, and the Lambda it targets, now
        // belong to env-level ActivityStack (one instance per environment, not one per
        // deployment). OpsStack only imports that Lambda as a target for its own
        // deployment-scoped default-bus rules (CfnStackStatusRule, AlarmStateChangeRule).
        var busWideRules = template.findResources(
                "AWS::Events::Rule",
                Map.of("Properties", Map.of("EventPattern", Map.of("detail-type", List.of("ActivityEvent")))));
        assertEquals(
                0, busWideRules.size(), "OpsStack must not create its own bus-wide catch-all Telegram forwarder rule");
        var forwarderFunctionNames = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<?, ?>) resource.get("Properties"))
                .map(properties -> String.valueOf(properties.get("FunctionName")))
                .filter(functionName -> functionName.contains("activity-telegram-forwarder"))
                .toList();
        assertEquals(List.of(), forwarderFunctionNames, "OpsStack must not build its own Telegram forwarder Lambda");
    }

    @Test
    void stackStatusRuleMatchesOnlyFailedAndRolledBackStatuses() {
        OpsStack opsStack = synthOpsStack("prod", null, null);
        Template template = Template.fromStack(opsStack);

        var rules = template.findResources(
                "AWS::Events::Rule",
                Map.of("Properties", Map.of("EventPattern", Map.of("source", List.of("aws.cloudformation")))));
        assertEquals(1, rules.size(), "exactly one CloudFormation stack status rule");
        var pattern = (Map<?, ?>) ((Map<?, ?>) rules.values().iterator().next().get("Properties")).get("EventPattern");
        var detail = (Map<?, ?>) pattern.get("detail");
        var statusDetails = (Map<?, ?>) detail.get("status-details");
        assertEquals(
                List.of("CREATE_FAILED", "UPDATE_FAILED", "DELETE_FAILED", "UPDATE_ROLLBACK_COMPLETE"),
                statusDetails.get("status"));
    }

    @Test
    void canaryAlarmsTreatMissingDataAsNotBreaching() {
        OpsStack opsStack = synthOpsStack("prod", null, "https://submit.diyaccounting.co.uk/");
        Template template = Template.fromStack(opsStack);

        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of("AlarmName", "prod-env-health-failed", "TreatMissingData", "notBreaching")));
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of("AlarmName", "prod-env-api-failed", "TreatMissingData", "notBreaching")));
    }

    @Test
    void synthesizesNoCanaryInCiEvenWithABaseUrl() {
        OpsStack opsStack = synthOpsStack("ci", null, "https://ci-branch.submit.diyaccounting.co.uk/");
        Template template = Template.fromStack(opsStack);

        template.resourceCountIs("AWS::Synthetics::Canary", 0);
    }

    @Test
    void synthesizesBothCanariesInProd() {
        OpsStack opsStack = synthOpsStack("prod", null, "https://submit.diyaccounting.co.uk/");
        Template template = Template.fromStack(opsStack);

        template.resourceCountIs("AWS::Synthetics::Canary", 2);
    }

    @Test
    void eachCanaryNamesItsRuntimeAndDeletesItsLambdaWithTheStack() {
        OpsStack opsStack = synthOpsStack("prod", null, "https://submit.diyaccounting.co.uk/");
        Template template = Template.fromStack(opsStack);

        var canaries = template.findResources("AWS::Synthetics::Canary");
        assertEquals(2, canaries.size());
        for (var canary : canaries.values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) canary.get("Properties");
            assertEquals("syn-nodejs-puppeteer-13.0", properties.get("RuntimeVersion"));
            assertEquals("AUTOMATIC", properties.get("ProvisionedResourceCleanup"));
        }
    }

    @Test
    void lifecycleTomlTracksTheRuntimeTheCanariesRun() throws java.io.IOException {
        OpsStack opsStack = synthOpsStack("prod", null, "https://submit.diyaccounting.co.uk/");
        Template template = Template.fromStack(opsStack);

        String trackedRuntime = lifecycleCurrent("Synthetics Puppeteer Runtime");
        var canaries = template.findResources("AWS::Synthetics::Canary");
        assertEquals(2, canaries.size());
        for (var canary : canaries.values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) canary.get("Properties");
            assertEquals(trackedRuntime, properties.get("RuntimeVersion"));
        }
    }

    private static String lifecycleCurrent(String name) throws java.io.IOException {
        String toml = java.nio.file.Files.readString(java.nio.file.Path.of("lifecycle.toml"));
        var entries = java.util.Arrays.stream(toml.split("\\[\\[lifecycle]]"))
                .filter(entry -> entry.contains("name = \"" + name + "\""))
                .toList();
        assertEquals(1, entries.size(), "lifecycle.toml holds one entry named " + name);
        var current =
                java.util.regex.Pattern.compile("(?m)^current = \"([^\"]*)\"").matcher(entries.get(0));
        assertTrue(current.find(), "the " + name + " entry names its current version");
        return current.group(1);
    }

    @Test
    @SuppressWarnings("unchecked")
    void canariesWaitForTheRolePropagationWhichWaitsForTheRoleAndItsPolicy() {
        OpsStack opsStack = synthOpsStack("prod", null, "https://submit.diyaccounting.co.uk/");
        Template template = Template.fromStack(opsStack);

        String waitId = template.findResources("AWS::CloudFormation::CustomResource").keySet().stream()
                .filter(id -> id.startsWith("CanaryRolePropagationWait") && !id.contains("Provider"))
                .findFirst()
                .orElseThrow();
        String roleId = template.findResources("AWS::IAM::Role").keySet().stream()
                .filter(id -> id.startsWith("CanaryRole"))
                .findFirst()
                .orElseThrow();
        String rolePolicyId = template.findResources("AWS::IAM::Policy").keySet().stream()
                .filter(id -> id.startsWith("CanaryRoleDefaultPolicy"))
                .findFirst()
                .orElseThrow();

        List<String> waitDependsOn = (List<String>) template.findResources("AWS::CloudFormation::CustomResource")
                .get(waitId)
                .get("DependsOn");
        assertTrue(waitDependsOn.contains(roleId), "wait must depend on the role: " + waitDependsOn);
        assertTrue(waitDependsOn.contains(rolePolicyId), "wait must depend on the role's policy: " + waitDependsOn);

        var canaries = template.findResources("AWS::Synthetics::Canary");
        assertEquals(2, canaries.size());
        canaries.forEach((id, canary) -> {
            var dependsOn = (List<String>) canary.get("DependsOn");
            assertTrue(dependsOn.contains(waitId), id + " must depend on the wait: " + dependsOn);
        });
    }

    @Test
    @SuppressWarnings("unchecked")
    void alarmToGithubIssueLambdaCanReadOnlyItsOwnEnvironmentsAlarmSilenceParameters() {
        OpsStack opsStack = synthOpsStack("prod", TEST_GITHUB_APP_ID, null);
        Template template = Template.fromStack(opsStack);

        List<Map<String, Object>> statements = findPolicyStatementsContainingSid(template, "ReadAlarmSilence");
        Map<String, Object> statement = statements.stream()
                .filter(s -> "ReadAlarmSilence".equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();

        assertEquals("ssm:GetParameter", statement.get("Action"));
        String resource = (String) statement.get("Resource");
        assertTrue(
                resource.endsWith("parameter/submit/prod/alarm-silence/*"),
                "expected the prod alarm-silence prefix, got " + resource);
    }

    @Test
    @SuppressWarnings("unchecked")
    void alarmToGithubIssueLambdaCanReadTheEnvironmentsLiveDeployment() {
        // Both the issue body's own deployment-liveness line and its evidence links depend on
        // this grant: resolveDeploymentSlug (app/functions/ops/alarmToGithubIssue.js) reads this
        // exact parameter, unconditionally now, to say whether the deployment named on the alarm
        // is still the one live in the environment.
        OpsStack opsStack = synthOpsStack("prod", TEST_GITHUB_APP_ID, null);
        Template template = Template.fromStack(opsStack);

        List<Map<String, Object>> statements =
                findPolicyStatementsContainingSid(template, "ReadLastKnownGoodDeployment");
        Map<String, Object> statement = statements.stream()
                .filter(s -> "ReadLastKnownGoodDeployment".equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();

        assertEquals("ssm:GetParameter", statement.get("Action"));
        String resource = (String) statement.get("Resource");
        assertTrue(
                resource.endsWith("parameter/submit/prod/last-known-good-deployment"),
                "expected the prod last-known-good-deployment parameter, got " + resource);
    }

    @Test
    @SuppressWarnings("unchecked")
    void alarmToGithubIssueLambdaCanQueryTheStackErrorBreakdown() {
        // A stack error alarm's issue names the functions behind it (app/lib/alarmBreakdown.js):
        // DescribeMetricFilters by metric name, then a Logs Insights query over the environment's
        // Lambda log groups. The metric filter and query-result calls take no log group ARN, so
        // they stay on "*"; StartQuery is held to the environment's Lambda log groups.
        OpsStack opsStack = synthOpsStack("prod", TEST_GITHUB_APP_ID, null);
        Template template = Template.fromStack(opsStack);

        Map<String, Object> read =
                findPolicyStatementsContainingSid(template, "ReadAlarmMetricFiltersAndQueryResults").stream()
                        .filter(s -> "ReadAlarmMetricFiltersAndQueryResults".equals(s.get("Sid")))
                        .findFirst()
                        .orElseThrow();
        assertEquals(
                List.of("logs:DescribeMetricFilters", "logs:GetQueryResults", "logs:StopQuery"), read.get("Action"));
        assertEquals("*", read.get("Resource"));

        Map<String, Object> query = findPolicyStatementsContainingSid(template, "QueryEnvironmentLambdaLogs").stream()
                .filter(s -> "QueryEnvironmentLambdaLogs".equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();
        assertEquals("logs:StartQuery", query.get("Action"));
        assertTrue(String.valueOf(query.get("Resource")).contains("log-group:/aws/lambda/prod-*"));
        // EdgeStack's alarm events arrive from us-east-1, where its functions log.
        assertTrue(String.valueOf(query.get("Resource")).contains("arn:aws:logs:us-east-1:"));

        Map<String, Object> count = findPolicyStatementsContainingSid(template, "ReadAlarmWindowErrorCount").stream()
                .filter(s -> "ReadAlarmWindowErrorCount".equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();
        assertEquals("cloudwatch:GetMetricData", count.get("Action"));
        assertEquals("*", count.get("Resource"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void alarmToGithubIssueLambdaHasReservedConcurrencyOfOne() {
        // Serialises this deployment's own invocations, so one invocation's create always
        // finishes before the next one's list runs (see #210/#212). It does not reach a second
        // deployment's own copy of this Lambda - see alarmToGithubIssueLambdaCanClaimTheAlarmIssueLockTable
        // for the mechanism that covers that (#273/#274).
        OpsStack opsStack = synthOpsStack("prod", TEST_GITHUB_APP_ID, null);
        Template template = Template.fromStack(opsStack);

        var matching = template.findResources("AWS::Lambda::Function").entrySet().stream()
                .filter(entry -> {
                    var properties = (Map<String, Object>) entry.getValue().get("Properties");
                    return String.valueOf(properties.get("FunctionName")).contains("alarm-to-github-issue");
                })
                .toList();
        assertEquals(1, matching.size(), "expected exactly one alarm-to-github-issue Lambda function");
        var properties = (Map<String, Object>) matching.get(0).getValue().get("Properties");
        assertEquals(1.0, ((Number) properties.get("ReservedConcurrentExecutions")).doubleValue());
    }

    @Test
    @SuppressWarnings("unchecked")
    void alarmToGithubIssueLambdaCanClaimTheAlarmIssueLockTable() {
        // #273/#274: two live deployments' own copies of this Lambda both raised an issue for
        // the same environment-scoped alarm transition, because reserved concurrency of 1 only
        // serialises within one deployment. The Lambda claims the transition in the env-scoped
        // alarm-issue-lock table before it calls GitHub, so a second deployment's invocation
        // loses the conditional put instead of also creating an issue.
        OpsStack opsStack = synthOpsStack("prod", TEST_GITHUB_APP_ID, null);
        Template template = Template.fromStack(opsStack);

        var matching = template.findResources("AWS::Lambda::Function").entrySet().stream()
                .filter(entry -> {
                    var properties = (Map<String, Object>) entry.getValue().get("Properties");
                    return String.valueOf(properties.get("FunctionName")).contains("alarm-to-github-issue");
                })
                .toList();
        assertEquals(1, matching.size(), "expected exactly one alarm-to-github-issue Lambda function");
        var properties = (Map<String, Object>) matching.get(0).getValue().get("Properties");
        var environment = (Map<String, Object>) properties.get("Environment");
        var variables = (Map<String, Object>) environment.get("Variables");
        assertEquals("prod-env-alarm-issue-locks", variables.get("ALARM_ISSUE_LOCK_DYNAMODB_TABLE_NAME"));

        var putItemStatements = template.findResources("AWS::IAM::Policy").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .map(policyProperties -> (Map<String, Object>) policyProperties.get("PolicyDocument"))
                .flatMap(policyDocument -> ((List<Map<String, Object>>) policyDocument.get("Statement")).stream())
                .filter(statement -> {
                    var action = statement.get("Action");
                    return action.equals("dynamodb:PutItem")
                            || (action instanceof List<?> actions && actions.contains("dynamodb:PutItem"));
                })
                .toList();
        assertTrue(
                putItemStatements.stream()
                        .anyMatch(statement -> String.valueOf(statement.get("Resource"))
                                        .contains("AlarmIssueLockTable")
                                || String.valueOf(statement.get("Resource")).contains("alarm-issue-locks")),
                "expected a dynamodb:PutItem statement scoped to the alarm-issue-lock table, got " + putItemStatements);
    }

    @Test
    @SuppressWarnings("unchecked")
    void lookupBudgetRefusedMetricFiltersCoverEveryCompaniesHouseLookupLogGroup() {
        OpsStack opsStack = synthOpsStack("prod", null, null);
        Template template = Template.fromStack(opsStack);

        Map<String, Map<String, Object>> metricFilters =
                template.findResources("AWS::Logs::MetricFilter").entrySet().stream()
                        .filter(entry -> entry.getKey().contains("LookupBudgetRefused"))
                        .collect(java.util.stream.Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        assertEquals(12, metricFilters.size(), "expected one metric filter per Companies House lookup route");

        for (Map<String, Object> filter : metricFilters.values()) {
            var properties = (Map<String, Object>) filter.get("Properties");
            assertEquals("{ $.event = \"CompaniesHouseLookupBudgetRefused\" }", properties.get("FilterPattern"));
            var metricTransformations = (List<Map<String, Object>>) properties.get("MetricTransformations");
            assertEquals(1, metricTransformations.size());
            assertEquals("Submit/Business", metricTransformations.get(0).get("MetricNamespace"));
            assertEquals(
                    "CompaniesHouseLookupBudgetRefused",
                    metricTransformations.get(0).get("MetricName"));
        }

        var logGroupNames = metricFilters.values().stream()
                .map(filter -> (Map<String, Object>) filter.get("Properties"))
                .map(properties -> (String) properties.get("LogGroupName"))
                .toList();
        for (String route : List.of(
                "companies-house-search-get",
                "companies-house-company-get",
                "companies-house-officers-get",
                "companies-house-last-accounts-get",
                "companies-house-company-report-get",
                "companies-house-accounts-post",
                "companies-house-allotment-of-shares-post")) {
            assertTrue(
                    logGroupNames.stream().anyMatch(name -> name.contains(route)),
                    "expected a metric filter on the " + route + " log group, got " + logGroupNames);
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void tokenChargeUnpaidMetricFiltersCoverEveryHmrcSubmissionEndpointIngestLogGroup() {
        OpsStack opsStack = synthOpsStack("prod", null, null);
        Template template = Template.fromStack(opsStack);

        // Scoped to the TokenChargeUnpaid* logical ids: a prod OpsStack also builds its own
        // Lambda constructs (e.g. alarm-sms-forward), each carrying its own LogErrorsMetricFilter
        // (see Lambda.java), so an unscoped count of every AWS::Logs::MetricFilter in the stack
        // would couple this test to how many other Lambdas OpsStack happens to build.
        Map<String, Map<String, Object>> metricFilters =
                template.findResources("AWS::Logs::MetricFilter").entrySet().stream()
                        .filter(entry -> entry.getKey().contains("TokenChargeUnpaid"))
                        .collect(java.util.stream.Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        assertEquals(
                16,
                metricFilters.size(),
                "expected one metric filter per HMRC submission endpoint that calls chargeTokenOnSuccess, "
                        + "on the ingest log group its worker shares");
        assertTrue(
                metricFilters.keySet().stream().noneMatch(id -> id.contains("Worker")),
                "a worker has no log group of its own, so no filter may name one: " + metricFilters.keySet());

        for (Map<String, Object> filter : metricFilters.values()) {
            var properties = (Map<String, Object>) filter.get("Properties");
            assertEquals("{ $.message = \"Token charge failed after HMRC success\" }", properties.get("FilterPattern"));
            var metricTransformations = (List<Map<String, Object>>) properties.get("MetricTransformations");
            assertEquals(1, metricTransformations.size());
            assertEquals("Submit/Business", metricTransformations.get(0).get("MetricNamespace"));
            assertEquals("TokenChargeUnpaid", metricTransformations.get(0).get("MetricName"));
        }

        var logGroupNames = metricFilters.values().stream()
                .map(filter -> (Map<String, Object>) filter.get("Properties"))
                .map(properties -> (String) properties.get("LogGroupName"))
                .toList();
        assertTrue(
                logGroupNames.stream().anyMatch(name -> name.contains("hmrc-vat-return-post")),
                "expected a metric filter on a VAT return post log group, got " + logGroupNames);
        assertTrue(
                logGroupNames.stream().anyMatch(name -> name.contains("hmrc-itsa-final-declaration-post")),
                "expected a metric filter on an ITSA final declaration log group, got " + logGroupNames);
        assertTrue(
                logGroupNames.stream().anyMatch(name -> name.contains("hmrc-ct-return-get")),
                "expected a metric filter on the Company Tax Return status log group, which charges the token on"
                        + " HMRC's acceptance, got " + logGroupNames);
    }

    @Test
    @SuppressWarnings("unchecked")
    void alarmSmsForwardLambdaIsSubscribedToTheAlertTopicInProd() {
        OpsStack opsStack = synthOpsStack("prod", null, null);
        Template template = Template.fromStack(opsStack);

        var matching = template.findResources("AWS::Lambda::Function").entrySet().stream()
                .filter(entry -> {
                    var properties = (Map<String, Object>) entry.getValue().get("Properties");
                    return String.valueOf(properties.get("FunctionName")).contains("alarm-sms-forward");
                })
                .toList();
        assertEquals(1, matching.size(), "expected exactly one alarm-sms-forward Lambda function");

        var subscriptions = template.findResources("AWS::SNS::Subscription").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties -> "lambda".equals(properties.get("Protocol")))
                .toList();
        assertEquals(
                1,
                subscriptions.size(),
                "expected exactly one lambda subscription on the alert topic, got " + subscriptions);
    }

    @Test
    @SuppressWarnings("unchecked")
    void alarmSmsForwardLambdaIsAbsentInCi() {
        OpsStack opsStack = synthOpsStack("ci", TEST_GITHUB_APP_ID, null);
        Template template = Template.fromStack(opsStack);

        var matching = template.findResources("AWS::Lambda::Function").entrySet().stream()
                .filter(entry -> {
                    var properties = (Map<String, Object>) entry.getValue().get("Properties");
                    return String.valueOf(properties.get("FunctionName")).contains("alarm-sms-forward");
                })
                .toList();
        assertEquals(
                List.of(), matching, "a ci deployment self-destructs within hours, so it must never text the operator");
    }

    @Test
    @SuppressWarnings("unchecked")
    void alarmSmsForwardLambdaCanSendFromTheRegisteredSenderIdOnly() {
        OpsStack opsStack = synthOpsStack("prod", null, null);
        Template template = Template.fromStack(opsStack);

        List<Map<String, Object>> statements = findPolicyStatementsContainingSid(template, "SendOperatorSms");
        Map<String, Object> statement = statements.stream()
                .filter(s -> "SendOperatorSms".equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();

        assertEquals("sms-voice:SendTextMessage", statement.get("Action"));
        String resource = (String) statement.get("Resource");
        assertTrue(resource.endsWith("sender-id/DIYACCT/GB"), "expected the DIYACCT/GB sender-id ARN, got " + resource);
    }

    @Test
    @SuppressWarnings("unchecked")
    void alarmSmsForwardLambdaCanReadAndDecryptOnlyTheProdOperatorNumberParameter() {
        OpsStack opsStack = synthOpsStack("prod", null, null);
        Template template = Template.fromStack(opsStack);

        List<Map<String, Object>> readStatements = findPolicyStatementsContainingSid(template, "ReadOperatorSmsNumber");
        Map<String, Object> readStatement = readStatements.stream()
                .filter(s -> "ReadOperatorSmsNumber".equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();
        assertEquals("ssm:GetParameter", readStatement.get("Action"));
        assertTrue(
                ((String) readStatement.get("Resource")).endsWith("parameter/submit/prod/operator-sms-number"),
                "expected the prod operator-sms-number parameter, got " + readStatement.get("Resource"));

        List<Map<String, Object>> decryptStatements =
                findPolicyStatementsContainingSid(template, "DecryptOperatorSmsNumber");
        Map<String, Object> decryptStatement = decryptStatements.stream()
                .filter(s -> "DecryptOperatorSmsNumber".equals(s.get("Sid")))
                .findFirst()
                .orElseThrow();
        assertEquals("kms:Decrypt", decryptStatement.get("Action"));
        assertEquals("*", decryptStatement.get("Resource"));
        var condition = (Map<String, Object>) decryptStatement.get("Condition");
        var stringEquals = (Map<String, Object>) condition.get("StringEquals");
        assertEquals("ssm.eu-west-2.amazonaws.com", stringEquals.get("kms:ViaService"));
    }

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
}
