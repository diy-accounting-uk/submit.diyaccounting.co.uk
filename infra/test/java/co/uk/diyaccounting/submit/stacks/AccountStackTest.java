/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

class AccountStackTest {

    private static final String TEST_GITHUB_APP_ID = "123456";
    private static final String TEST_GITHUB_APP_INSTALLATION_ID = "78901234";
    private static final String EXPECTED_PRIVATE_KEY_SECRET_ID = "docs/submit/github/ops_app_private_key";

    private static final String LIVE_STRIPE_KEY_ARN = "arn:aws:secretsmanager:eu-west-2:111111111111:secret:live-key";
    private static final String TEST_STRIPE_KEY_ARN = "arn:aws:secretsmanager:eu-west-2:111111111111:secret:test-key";

    private static AccountStack synthAccountStack(String githubAppId) {
        return synthAccountStack(githubAppId, null, null);
    }

    private static AccountStack synthAccountStack(String githubAppId, String stripeKeyArn, String stripeTestKeyArn) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        var builder = AccountStack.AccountStackProps.builder()
                .env(Environment.builder()
                        .account("111111111111")
                        .region("eu-west-2")
                        .build())
                .crossRegionReferences(false)
                .envName("docs")
                .deploymentName("docs")
                .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                .cloudTrailEnabled("false")
                .sharedNames(sharedNames)
                .baseImageTag("latest")
                .cognitoUserPoolArn("arn:aws:cognito-idp:eu-west-2:111111111111:userpool/eu-west-2_TestPool")
                .hmrcAgentAuthorisationBaseUri("https://test-api.service.hmrc.gov.uk")
                .booksAllowedOrigins("https://ci.diya-gl.co.uk");
        if (stripeKeyArn != null) builder.stripeSecretKeyArn(stripeKeyArn);
        if (stripeTestKeyArn != null) builder.stripeTestSecretKeyArn(stripeTestKeyArn);
        if (githubAppId != null) {
            builder.githubAppId(githubAppId).githubAppInstallationId(TEST_GITHUB_APP_INSTALLATION_ID);
        }
        return new AccountStack(app, "TestAccountStack", builder.build());
    }

    @Test
    @SuppressWarnings("unchecked")
    void monthEndAlertsLambdaRunsDailyAndReadsOnlyTheSavedBooks() {
        Template template = Template.fromStack(synthAccountStack(null));

        var functions = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties ->
                        String.valueOf(properties.get("FunctionName")).contains("month-end-alerts"))
                .toList();
        assertEquals(1, functions.size(), "expected exactly one month-end-alerts Lambda");
        var variables =
                (Map<String, Object>) ((Map<String, Object>) functions.get(0).get("Environment")).get("Variables");
        assertTrue(variables.containsKey("DIYA_GL_BUCKET_NAME"));
        assertTrue(variables.containsKey("DUE_LIST_DYNAMODB_TABLE_NAME"));
        assertTrue(variables.containsKey("BUNDLE_DYNAMODB_TABLE_NAME"));

        template.hasResourceProperties(
                "AWS::Events::Rule",
                Map.of(
                        "Name",
                        Match.stringLikeRegexp(".*month-end-alerts-schedule"),
                        "ScheduleExpression",
                        "cron(0 7 * * ? *)"));

        var bookReads = template.findResources("AWS::IAM::Policy").values().stream()
                .map(String::valueOf)
                .filter(policy -> policy.toLowerCase().contains("monthendalerts"))
                .filter(policy -> policy.contains("s3:GetObject"))
                .toList();
        assertEquals(1, bookReads.size(), "expected the month-end-alerts role to read the saved books");
        assertTrue(bookReads.get(0).contains("/users/*/books/*"));
        assertFalse(bookReads.get(0).contains("s3:PutObject"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void supportTicketLambdaReadsOnlyTheGithubAppPrivateKeySecret() {
        AccountStack stack = synthAccountStack(TEST_GITHUB_APP_ID);
        Template template = Template.fromStack(stack);

        var supportFunctions = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties ->
                        String.valueOf(properties.get("FunctionName")).contains("support-ticket-post"))
                .toList();
        assertEquals(1, supportFunctions.size(), "expected exactly one support-ticket-post Lambda");
        var environment = (Map<String, Object>) supportFunctions.get(0).get("Environment");
        var variables = (Map<String, Object>) environment.get("Variables");
        assertEquals(TEST_GITHUB_APP_ID, variables.get("GITHUB_APP_ID"));
        assertEquals(TEST_GITHUB_APP_INSTALLATION_ID, variables.get("GITHUB_APP_INSTALLATION_ID"));
        assertEquals(EXPECTED_PRIVATE_KEY_SECRET_ID, variables.get("GITHUB_APP_PRIVATE_KEY_SECRET_ID"));
        assertEquals("diy-accounting-uk/private.diyaccounting.co.uk", variables.get("SUPPORT_GITHUB_REPO"));

        List<String> githubSecretResources = githubSecretReadResources(template);
        assertEquals(
                List.of("arn:aws:secretsmanager:eu-west-2:111111111111:secret:" + EXPECTED_PRIVATE_KEY_SECRET_ID
                        + "-*"),
                githubSecretResources,
                "the support Lambda may read only the diya-ops App's private key");
    }

    @Test
    @SuppressWarnings("unchecked")
    void commissionCreditPayoutLambdaHasBothStripeKeyArnsAndMayReadBoth() {
        AccountStack stack = synthAccountStack(null, LIVE_STRIPE_KEY_ARN, TEST_STRIPE_KEY_ARN);
        Template template = Template.fromStack(stack);

        var functions = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties ->
                        String.valueOf(properties.get("FunctionName")).contains("commission-credit-payout"))
                .toList();
        assertEquals(1, functions.size(), "expected exactly one commission-credit-payout Lambda");
        var environment = (Map<String, Object>) functions.get(0).get("Environment");
        var variables = (Map<String, Object>) environment.get("Variables");
        assertEquals(LIVE_STRIPE_KEY_ARN, variables.get("STRIPE_SECRET_KEY_ARN"));
        assertEquals(TEST_STRIPE_KEY_ARN, variables.get("STRIPE_TEST_SECRET_KEY_ARN"));

        var roleRef = (Map<String, Object>) functions.get(0).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));
        var secretReads = template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> String.valueOf(statement.get("Action")).contains("secretsmanager:GetSecretValue"))
                .map(statement -> statement.get("Resource"))
                .flatMap(resource -> resource instanceof List<?> list
                        ? list.stream().map(String::valueOf)
                        : Stream.of(String.valueOf(resource)))
                .toList();
        assertEquals(List.of(LIVE_STRIPE_KEY_ARN + "-*", TEST_STRIPE_KEY_ARN + "-*"), secretReads);
    }

    @Test
    void feedbackEngagementUsesTheEnvironmentTopicAndCreatesNoTopicOrSubscription() {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();
        var props = AccountStack.AccountStackProps.builder()
                .env(Environment.builder()
                        .account("111111111111")
                        .region("eu-west-2")
                        .build())
                .crossRegionReferences(false)
                .envName("docs")
                .deploymentName("docs")
                .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                .cloudTrailEnabled("false")
                .sharedNames(sharedNames)
                .baseImageTag("latest")
                .cognitoUserPoolArn("arn:aws:cognito-idp:eu-west-2:111111111111:userpool/eu-west-2_TestPool")
                .hmrcAgentAuthorisationBaseUri("https://test-api.service.hmrc.gov.uk")
                .booksAllowedOrigins("https://ci.diya-gl.co.uk")
                .feedbackEngagementEnabled(true)
                .build();
        Template template = Template.fromStack(new AccountStack(app, "TestFeedbackAccountStack", props));

        template.resourceCountIs("AWS::SNS::Topic", 0);
        template.resourceCountIs("AWS::SNS::Subscription", 0);
        String topicArn = sharedNames.activity.feedbackEngagementTopicArn;
        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "Environment", Map.of("Variables", Match.objectLike(Map.of("FEEDBACK_TOPIC_ARN", topicArn))))));
        template.hasResourceProperties(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Map.of(
                                "Statement",
                                Match.arrayWith(List.of(
                                        Match.objectLike(Map.of("Action", "sns:Publish", "Resource", topicArn))))))));
    }

    @Test
    void noSupportTicketLambdaWithoutItsToken() {
        AccountStack stack = synthAccountStack(null);
        Template template = Template.fromStack(stack);

        assertNull(stack.supportTicketPostLambda);
        var supportFunctions = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<?, ?>) resource.get("Properties"))
                .filter(properties ->
                        String.valueOf(properties.get("FunctionName")).contains("support-ticket-post"))
                .toList();
        assertEquals(List.of(), supportFunctions);
        assertEquals(List.of(), githubSecretReadResources(template));
    }

    @Test
    @SuppressWarnings("unchecked")
    void operatorSnapshotGetLambdaCanReadSaltSecret() {
        AccountStack stack = synthAccountStack(null);
        Template template = Template.fromStack(stack);

        var snapshotGetFunctions = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties ->
                        String.valueOf(properties.get("FunctionName")).contains("operator-snapshot-get"))
                .toList();
        assertEquals(1, snapshotGetFunctions.size(), "expected exactly one operator-snapshot-get Lambda");
        var roleRef = (Map<String, Object>) snapshotGetFunctions.get(0).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));

        var saltSecretReadResources = template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> String.valueOf(statement.get("Action")).contains("secretsmanager:GetSecretValue"))
                .map(statement -> statement.get("Resource"))
                .flatMap(resource -> resource instanceof List<?> list
                        ? list.stream().map(String::valueOf)
                        : Stream.of(String.valueOf(resource)))
                .filter(resource -> resource.contains("/submit/user-sub-hash-salt"))
                .toList();
        assertEquals(
                1,
                saltSecretReadResources.size(),
                "the operator snapshot GET Lambda's own role must be able to read the user-sub-hash-salt secret");
    }

    @Test
    @SuppressWarnings("unchecked")
    void bundleGetAndOperatorSnapshotGetLambdasCanReadOperatorEmailsSecret() {
        AccountStack stack = synthAccountStack(null);
        Template template = Template.fromStack(stack);

        for (String functionNameFragment :
                List.of("bundle-get", "operator-snapshot-get", "operator-console-image-get", "operator-record-get")) {
            var functions = template.findResources("AWS::Lambda::Function").values().stream()
                    .map(resource -> (Map<String, Object>) resource.get("Properties"))
                    .filter(properties ->
                            String.valueOf(properties.get("FunctionName")).contains(functionNameFragment))
                    .toList();
            assertEquals(1, functions.size(), "expected exactly one " + functionNameFragment + " Lambda");
            var roleRef = (Map<String, Object>) functions.get(0).get("Role");
            var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));

            var operatorEmailsSecretReadResources = template.findResources("AWS::IAM::Policy").values().stream()
                    .map(policy -> (Map<String, Object>) policy.get("Properties"))
                    .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                            .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                    .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                    .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                    .filter(statement ->
                            String.valueOf(statement.get("Action")).contains("secretsmanager:GetSecretValue"))
                    .map(statement -> statement.get("Resource"))
                    .flatMap(resource -> resource instanceof List<?> list
                            ? list.stream().map(String::valueOf)
                            : Stream.of(String.valueOf(resource)))
                    .filter(resource -> resource.contains("/submit/operator-emails"))
                    .toList();
            assertEquals(
                    1,
                    operatorEmailsSecretReadResources.size(),
                    "the " + functionNameFragment
                            + " Lambda's own role must be able to read the operator-emails secret");
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void operatorRecordGetLambdaGetsItemsFromTheReceiptsAndBundlesTablesOnly() {
        AccountStack stack = synthAccountStack(null);
        Template template = Template.fromStack(stack);

        var functions = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties ->
                        String.valueOf(properties.get("FunctionName")).contains("operator-record-get"))
                .toList();
        assertEquals(1, functions.size(), "expected exactly one operator-record-get Lambda");
        var roleRef = (Map<String, Object>) functions.get(0).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));

        var dynamoStatements = template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> String.valueOf(statement.get("Action")).contains("dynamodb:"))
                .toList();

        var getItemStatements = dynamoStatements.stream()
                .filter(statement -> String.valueOf(statement.get("Action")).contains("dynamodb:GetItem"))
                .toList();
        assertEquals(1, getItemStatements.size(), "one dynamodb:GetItem statement: " + getItemStatements);
        assertEquals("dynamodb:GetItem", getItemStatements.get(0).get("Action"), "GetItem and no other action");
        var getItemResources = (List<Object>) getItemStatements.get(0).get("Resource");
        assertEquals(2, getItemResources.size(), "GetItem on exactly two tables: " + getItemResources);
        assertTrue(String.valueOf(getItemResources.get(0)).contains("receipts"), "first table: " + getItemResources);
        assertTrue(String.valueOf(getItemResources.get(1)).contains("bundles"), "second table: " + getItemResources);

        for (var statement : dynamoStatements) {
            var actions = String.valueOf(statement.get("Action"));
            assertFalse(actions.contains("dynamodb:Scan"), "no Scan: " + statement);
            if (!actions.contains("dynamodb:GetItem")) {
                assertEquals(
                        "dynamodb:Query", statement.get("Action"), "only the entitlement check's Query: " + statement);
                assertFalse(
                        String.valueOf(statement.get("Resource")).contains("receipts"),
                        "no Query on receipts: " + statement);
            }
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void operatorConsoleImageGetLambdaReadsOnlyTheConsolePrefixOfTheLake() {
        AccountStack stack = synthAccountStack(null);
        Template template = Template.fromStack(stack);

        var functions = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties ->
                        String.valueOf(properties.get("FunctionName")).contains("operator-console-image-get"))
                .toList();
        assertEquals(1, functions.size(), "expected exactly one operator-console-image-get Lambda");
        var roleRef = (Map<String, Object>) functions.get(0).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));

        var lakeReads = template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> String.valueOf(statement.get("Action")).contains("s3:GetObject"))
                .map(statement -> String.valueOf(statement.get("Resource")))
                .toList();
        assertEquals(1, lakeReads.size(), "one s3:GetObject statement: " + lakeReads);
        assertTrue(lakeReads.get(0).endsWith("/console/*"), "the grant covers the console prefix only: " + lakeReads);
    }

    @Test
    @SuppressWarnings("unchecked")
    void sessionSignOutLambdaCanReadTheAppClientIdParametersAndDeleteTheSessionItem() {
        AccountStack stack = synthAccountStack(null);
        Template template = Template.fromStack(stack);

        var signOutFunctions = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties ->
                        String.valueOf(properties.get("FunctionName")).contains("session-sign-out-post"))
                .toList();
        assertEquals(1, signOutFunctions.size(), "expected exactly one session-sign-out-post Lambda");
        var roleRef = (Map<String, Object>) signOutFunctions.get(0).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));

        var statementsForRole = template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .toList();

        boolean readsAppClientIdParameters = statementsForRole.stream().anyMatch(statement -> {
            Object action = statement.get("Action");
            Object resource = statement.get("Resource");
            return String.valueOf(action).contains("ssm:GetParameter")
                    && String.valueOf(resource).contains("mcp-app-client-id");
        });
        assertEquals(
                true, readsAppClientIdParameters, "the sign-out Lambda must read the three app-client-id parameters");

        boolean deletesSessionItem = statementsForRole.stream()
                .anyMatch(statement -> String.valueOf(statement.get("Action")).contains("dynamodb:DeleteItem"));
        assertEquals(true, deletesSessionItem, "the sign-out Lambda must be able to delete the session item");
    }

    @Test
    @SuppressWarnings("unchecked")
    void theAcquisitionLambdaReadsAUserFromTheOneUserPoolAndNothingElseOfIt() {
        Template template = Template.fromStack(synthAccountStack(null));

        var acquisitionFunctions = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties ->
                        String.valueOf(properties.get("FunctionName")).contains("account-acquisition-post"))
                .toList();
        assertEquals(1, acquisitionFunctions.size(), "expected exactly one account-acquisition-post Lambda");
        var acquisitionRole = String.valueOf(((List<Object>)
                        ((Map<String, Object>) acquisitionFunctions.get(0).get("Role")).get("Fn::GetAtt"))
                .get(0));
        assertEquals(
                "eu-west-2_TestPool",
                ((Map<String, Object>) acquisitionFunctions.get(0).get("Environment"))
                        .entrySet().stream()
                                .filter(entry -> entry.getKey().equals("Variables"))
                                .map(entry -> ((Map<String, Object>) entry.getValue()).get("COGNITO_USER_POOL_ID"))
                                .map(String::valueOf)
                                .findFirst()
                                .orElse(""),
                "the acquisition Lambda names the one user pool");

        var cognitoStatements = template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> String.valueOf(properties.get("Roles")).contains(acquisitionRole))
                .flatMap(properties -> ((List<Map<String, Object>>)
                                ((Map<String, Object>) properties.get("PolicyDocument")).get("Statement"))
                        .stream())
                .filter(statement -> String.valueOf(statement.get("Action")).contains("cognito-idp:"))
                .toList();
        assertEquals(
                1, cognitoStatements.size(), "one Cognito statement on the acquisition Lambda: " + cognitoStatements);
        assertEquals(
                "cognito-idp:AdminGetUser",
                String.valueOf(cognitoStatements.get(0).get("Action")));
        assertEquals(
                "arn:aws:cognito-idp:eu-west-2:111111111111:userpool/eu-west-2_TestPool",
                String.valueOf(cognitoStatements.get(0).get("Resource")),
                "the statement names the one user pool, with no wildcard");
    }

    @Test
    @SuppressWarnings("unchecked")
    void practiceClientsListGetLambdaCanGetAndQueryThePracticeClientsTable() {
        Template template = Template.fromStack(synthAccountStack(null));

        var functions = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties ->
                        String.valueOf(properties.get("FunctionName")).contains("practice-clients-list-get"))
                .toList();
        assertEquals(1, functions.size(), "expected exactly one practice-clients-list-get Lambda");
        var roleRef = (Map<String, Object>) functions.get(0).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));

        var practiceClientsActions = template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> String.valueOf(statement.get("Resource")).contains("practice-clients"))
                .map(statement -> String.valueOf(statement.get("Action")))
                .toList();

        assertTrue(practiceClientsActions.stream().anyMatch(a -> a.contains("dynamodb:GetItem")));
        assertTrue(practiceClientsActions.stream().anyMatch(a -> a.contains("dynamodb:Query")));
    }

    // Every Secrets Manager read this stack grants on a GitHub token; the salt and email-hash
    // secret grants the bundle Lambdas carry are not GitHub tokens and are left out.
    @SuppressWarnings("unchecked")
    private static List<String> githubSecretReadResources(Template template) {
        return template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> String.valueOf(statement.get("Action")).contains("secretsmanager:GetSecretValue"))
                .map(statement -> statement.get("Resource"))
                .flatMap(resource -> resource instanceof List<?> list
                        ? list.stream().map(String::valueOf)
                        : Stream.of(String.valueOf(resource)))
                .filter(resource -> resource.contains("/submit/github/"))
                .toList();
    }
}
