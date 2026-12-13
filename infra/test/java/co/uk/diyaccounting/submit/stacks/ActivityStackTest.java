/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

class ActivityStackTest {

    private static ActivityStack synthActivityStack() {
        App app = new App();
        SubmitSharedNames.SubmitSharedNamesProps sharedNamesProps = new SubmitSharedNames.SubmitSharedNamesProps();
        sharedNamesProps.hostedZoneName = "example.com";
        sharedNamesProps.envName = "ci";
        sharedNamesProps.subDomainName = "submit";
        sharedNamesProps.deploymentName = "ci-activitytest";
        sharedNamesProps.regionName = "eu-west-2";
        sharedNamesProps.awsAccount = "111111111111";
        sharedNamesProps.lakeAccount = "111111111111";
        SubmitSharedNames sharedNames = new SubmitSharedNames(sharedNamesProps);

        var props = ActivityStack.ActivityStackProps.builder()
                .env(Environment.builder()
                        .account("111111111111")
                        .region("eu-west-2")
                        .build())
                .crossRegionReferences(false)
                .envName("ci")
                .deploymentName("ci-activitytest")
                .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                .cloudTrailEnabled("false")
                .sharedNames(sharedNames)
                .baseImageTag("latest")
                .build();

        return new ActivityStack(app, "TestActivityStack", props);
    }

    @Test
    void accountActivityRuleSendsTheHistoryEventsToItsWriterWithPutItemOnTheTable() {
        Template template = Template.fromStack(synthActivityStack());

        template.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "Name",
                        Match.stringLikeRegexp("-account-activity$"),
                        "EventPattern",
                        Match.objectLike(Map.of(
                                "source",
                                List.of("diy.submit"),
                                "detail-type",
                                List.of("ActivityEvent"),
                                "detail",
                                Map.of("event", ActivityStack.ACCOUNT_ACTIVITY_EVENTS))))));
        assertTrue(ActivityStack.ACCOUNT_ACTIVITY_EVENTS.containsAll(
                List.of("login", "bundle-granted", "vat-return-submitted", "book-saved", "hmrc-token-exchanged")));
        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "ACCOUNT_ACTIVITY_DYNAMODB_TABLE_NAME",
                                        Match.stringLikeRegexp("-account-activity$"))))))));
        template.hasResourceProperties(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(
                                        Map.of("Action", "dynamodb:PutItem", "Effect", "Allow")))))))));
    }

    @Test
    void anAccountActivityEventTheWriterCannotTakeEndsInADeadLetterQueueThatAlarms() {
        Template template = Template.fromStack(synthActivityStack());

        template.hasResourceProperties(
                "AWS::SQS::Queue",
                Match.objectLike(Map.of("QueueName", Match.stringLikeRegexp("-account-activity-dlq$"))));
        template.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "Name",
                        Match.stringLikeRegexp("-account-activity$"),
                        "Targets",
                        Match.arrayWith(List.of(Match.objectLike(Map.of(
                                "DeadLetterConfig",
                                Match.objectLike(Map.of("Arn", Match.anyValue())),
                                "RetryPolicy",
                                Match.objectLike(Map.of(
                                        "MaximumRetryAttempts",
                                        ActivityStack.ACCOUNT_ACTIVITY_DELIVERY_RETRIES)))))))));
        template.hasResourceProperties(
                "AWS::Lambda::EventInvokeConfig",
                Match.objectLike(Map.of(
                        "MaximumRetryAttempts",
                        2,
                        "DestinationConfig",
                        Match.objectLike(
                                Map.of("OnFailure", Match.objectLike(Map.of("Destination", Match.anyValue())))))));
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName",
                        Match.stringLikeRegexp("^.*-account-activity-dlq-not-empty$"),
                        "MetricName",
                        "ApproximateNumberOfMessagesVisible",
                        "Threshold",
                        1)));
    }

    @Test
    void onlyThisEnvironmentsRolesMayPutASubmitEventOnTheBus() {
        Template template = Template.fromStack(synthActivityStack());

        template.hasResourceProperties(
                "AWS::Events::EventBusPolicy",
                Match.objectLike(Map.of(
                        "Statement",
                        Match.objectLike(Map.of(
                                "Sid",
                                "cdk-OnlyThisEnvironmentsRolesPublishSubmitEvents",
                                "Effect",
                                "Deny",
                                "Principal",
                                Map.of("AWS", "*"),
                                "Action",
                                "events:PutEvents",
                                "Condition",
                                Map.of(
                                        "StringEquals",
                                        Map.of("events:source", List.of("diy.submit")),
                                        "ArnNotLike",
                                        Map.of(
                                                "aws:PrincipalArn",
                                                Match.stringLikeRegexp("^arn:aws:iam::[0-9]+:role/ci-\\*$"))))))));
        assertEquals(
                "arn:aws:iam::111111111111:role/ci-*", ActivityStack.publisherRoleArnPattern("111111111111", "ci"));
    }

    @Test
    void stackCreatesTheTelegramForwarderAndTheSignInActivityPublishFunctions() {
        Template template = Template.fromStack(synthActivityStack());

        template.resourceCountIs("AWS::Lambda::Function", 3);
        template.hasResourceProperties(
                "AWS::Lambda::Function", Match.objectLike(Map.of("FunctionName", "ci-env-sign-in-activity-publish")));
    }

    @Test
    void signInActivityPublishRoleMayPutEventsOnTheActivityBus() {
        Template template = Template.fromStack(synthActivityStack());

        template.hasResourceProperties(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Map.of(
                                "Statement",
                                Match.arrayWith(List.of(
                                        Match.objectLike(Map.of("Action", "events:PutEvents", "Effect", "Allow"))))))));
    }

    @Test
    void stackCreatesOneFeedbackEngagementTopicWithOneEmailSubscription() {
        Template template = Template.fromStack(synthActivityStack());

        template.resourceCountIs("AWS::SNS::Topic", 1);
        template.hasResourceProperties(
                "AWS::SNS::Topic", Match.objectLike(Map.of("TopicName", "ci-env-feedback-engagement")));
        template.resourceCountIs("AWS::SNS::Subscription", 1);
        template.hasResourceProperties(
                "AWS::SNS::Subscription",
                Match.objectLike(Map.of("Protocol", "email", "Endpoint", "antony@diyaccounting.co.uk")));
    }

    @Test
    void signInActivityPublishReadsExactlyTheThreeAppClientIdParameters() {
        Template template = Template.fromStack(synthActivityStack());

        Set<String> expectedParameterArns = Set.of(
                "arn:aws:ssm:eu-west-2:111111111111:parameter/submit/ci/submit-app-client-id",
                "arn:aws:ssm:eu-west-2:111111111111:parameter/submit/ci/spreadsheets-diya-gl-app-client-id",
                "arn:aws:ssm:eu-west-2:111111111111:parameter/submit/ci/mcp-app-client-id");

        Set<String> grantedResources = new HashSet<>();
        for (Map<String, Object> statement : policyStatementsForFunction(template, "ci-env-sign-in-activity-publish")) {
            var action = statement.get("Action");
            boolean isSsmGetParameter = action instanceof List<?> actions
                    ? actions.stream().anyMatch(a -> "ssm:GetParameter".equals(a))
                    : "ssm:GetParameter".equals(action);
            if (!isSsmGetParameter) continue;

            var resource = statement.get("Resource");
            if (resource instanceof List<?> resources) {
                resources.forEach(r -> grantedResources.add(String.valueOf(r)));
            } else {
                grantedResources.add(String.valueOf(resource));
            }
        }

        assertEquals(expectedParameterArns, grantedResources);
    }

    @Test
    void telegramForwarderListsTheResourcesAndReadsTheEventsOfTheEnvironmentsApiStacksOnly() {
        Template template = Template.fromStack(synthActivityStack());

        Set<String> grantedActions = actionsGrantedOnResourceContaining(
                template,
                "ci-env-activity-telegram-forwarder",
                "arn:aws:cloudformation:eu-west-2:111111111111:stack/ci-*-app-ApiStack/*");
        assertEquals(Set.of("cloudformation:ListStackResources", "cloudformation:DescribeStackEvents"), grantedActions);
    }

    @Test
    void signInActivityPublishGetsReadWriteOnTheSecurityStateTable() {
        Template template = Template.fromStack(synthActivityStack());

        Set<String> grantedActions = actionsGrantedOnResourceContaining(
                template, "ci-env-sign-in-activity-publish", "ci-env-security-state");

        assertTrue(grantedActions.contains("dynamodb:GetItem"), "expected a GetItem grant on the security state table");
        assertTrue(grantedActions.contains("dynamodb:PutItem"), "expected a PutItem grant on the security state table");
    }

    @Test
    void signInActivityPublishIsToldTheSecurityStateTableName() {
        Template template = Template.fromStack(synthActivityStack());

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "ci-env-sign-in-activity-publish",
                        "Environment",
                        Map.of(
                                "Variables",
                                Match.objectLike(
                                        Map.of("SECURITY_STATE_DYNAMODB_TABLE_NAME", "ci-env-security-state"))))));
    }

    @Test
    void signInActivityPublishGetsSaltSecretAccess() {
        Template template = Template.fromStack(synthActivityStack());

        Set<String> grantedActions =
                actionsGrantedOnResourceContaining(template, "ci-env-sign-in-activity-publish", "user-sub-hash-salt");

        assertTrue(grantedActions.contains("secretsmanager:GetSecretValue"));
    }

    @Test
    void signInActivityPublishHasAnErrorsAlarm() {
        Template template = Template.fromStack(synthActivityStack());

        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of("AlarmName", "ci-env-sign-in-activity-publish-errors")));
    }

    /**
     * The Lambda function's own {@code Role} property names its auto-created role by logical id
     * ({@code Fn::GetAtt: [<RoleLogicalId>, "Arn"]}), which is the reliable link from a function
     * to its IAM policies - unlike guessing from the logical id's naming convention.
     */
    @SuppressWarnings("unchecked")
    private static String findFunctionRoleLogicalId(Template template, String functionName) {
        for (var entry : template.findResources("AWS::Lambda::Function").entrySet()) {
            var properties = (Map<String, Object>) entry.getValue().get("Properties");
            if (!functionName.equals(properties.get("FunctionName"))) continue;
            var role = (Map<String, Object>) properties.get("Role");
            var getAtt = (List<Object>) role.get("Fn::GetAtt");
            return String.valueOf(getAtt.get(0));
        }
        throw new AssertionError("no Lambda function named " + functionName);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> policyStatementsForFunction(Template template, String functionName) {
        String roleLogicalId = findFunctionRoleLogicalId(template, functionName);
        List<Map<String, Object>> statements = new java.util.ArrayList<>();
        for (Map<String, Object> policy :
                template.findResources("AWS::IAM::Policy").values()) {
            var properties = (Map<String, Object>) policy.get("Properties");
            var roles = (List<Object>) properties.get("Roles");
            boolean belongsToFunction = roles.stream().anyMatch(r -> roleLogicalId.equals(refLogicalId(r)));
            if (!belongsToFunction) continue;

            var document = (Map<String, Object>) properties.get("PolicyDocument");
            statements.addAll((List<Map<String, Object>>) document.get("Statement"));
        }
        return statements;
    }

    private static String refLogicalId(Object roleRef) {
        if (!(roleRef instanceof Map<?, ?> ref)) return null;
        return String.valueOf(ref.get("Ref"));
    }

    @SuppressWarnings("unchecked")
    private static Set<String> actionsGrantedOnResourceContaining(
            Template template, String functionName, String resourceSubstring) {
        Set<String> actions = new HashSet<>();
        for (Map<String, Object> statement : policyStatementsForFunction(template, functionName)) {
            var resource = statement.get("Resource");
            boolean matches;
            if (resource instanceof List<?> resources) {
                matches = resources.stream().anyMatch(r -> String.valueOf(r).contains(resourceSubstring));
            } else {
                matches = String.valueOf(resource).contains(resourceSubstring);
            }
            if (!matches) continue;

            var action = statement.get("Action");
            if (action instanceof List<?> actionList) {
                actionList.forEach(a -> actions.add(String.valueOf(a)));
            } else {
                actions.add(String.valueOf(action));
            }
        }
        assertFalse(actions.isEmpty(), "expected at least one statement whose resource contains " + resourceSubstring);
        return actions;
    }
}
