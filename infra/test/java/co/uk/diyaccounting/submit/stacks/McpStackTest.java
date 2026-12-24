/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.AbstractApiLambdaProps;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;

class McpStackTest {

    private static final String USER_POOL_ID = "eu-west-2_TestPool";
    private static final String MCP_CLIENT_ID = "mcp-test-client-id";
    private static final String HMRC_SECRET_ARN =
            "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/hmrc-client-secret";
    private static final String HMRC_SANDBOX_SECRET_ARN =
            "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/hmrc-sandbox-client-secret";

    private static final String COMPANIES_HOUSE_SECRET_ARN =
            "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/companies-house-api-key";

    private static McpStack synthMcpStack() {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        return new McpStack(
                app,
                "TestMcpStack",
                McpStack.McpStackProps.builder()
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
                        .cognitoUserPoolId(USER_POOL_ID)
                        .mcpUserPoolClientId(MCP_CLIENT_ID)
                        .hmrcBaseUri("https://api.service.hmrc.gov.uk")
                        .hmrcClientId("hmrc-live-client")
                        .hmrcClientSecretArn(HMRC_SECRET_ARN)
                        .hmrcSandboxBaseUri("https://test-api.service.hmrc.gov.uk")
                        .hmrcSandboxClientId("hmrc-sandbox-client")
                        .hmrcSandboxClientSecretArn(HMRC_SANDBOX_SECRET_ARN)
                        .companiesHouseBaseUri("https://api.company-information.service.gov.uk")
                        .companiesHouseApiKeyArn(COMPANIES_HOUSE_SECRET_ARN)
                        .build());
    }

    @Test
    void connectedSourcesRoutesGoToApiStackAndNeverToTheRoutesStack() {
        McpStack stack = synthMcpStack();

        assertEquals(
                List.of("GET /api/v1/sources", "PUT /api/v1/sources/{source}", "DELETE /api/v1/sources/{source}"),
                stack.apiStackLambdaFunctionProps.stream()
                        .map(props -> props.httpMethod() + " " + props.urlPath())
                        .toList());
        for (var props : stack.apiStackLambdaFunctionProps) {
            assertTrue(props.jwtAuthorizer());
            assertFalse(stack.lambdaFunctionProps.contains(props));
        }
    }

    @Test
    void stackWiresSixApiLambdasAndCreatesNoSecret() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);

        template.resourceCountIs("AWS::Lambda::Function", 6);
        template.resourceCountIs("AWS::SecretsManager::Secret", 0);
        for (String functionName : List.of(
                stack.mcpHttpLambdaProps.ingestFunctionName(),
                stack.mcpOauthLambdaProps.ingestFunctionName(),
                stack.mcpCodesEntryLambdaProps.ingestFunctionName(),
                stack.mcpHarnessCallLambdaProps.ingestFunctionName(),
                stack.mcpHmrcGrantLambdaProps.ingestFunctionName(),
                stack.apiStackLambdaFunctionProps.get(0).ingestFunctionName())) {
            template.hasResourceProperties(
                    "AWS::Lambda::Function", Match.objectLike(Map.of("FunctionName", functionName)));
        }
    }

    @Test
    void theHmrcGrantFunctionMayPublishTheRemovalToTheActivityBus() {
        Template template = Template.fromStack(synthMcpStack());
        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        Match.stringLikeRegexp("hmrc-grant"),
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(
                                        Map.of("ACTIVITY_BUS_NAME", Match.stringLikeRegexp("-env-activity-bus$"))))))));
        template.hasResourceProperties(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "events:PutEvents",
                                        "Resource",
                                        Match.stringLikeRegexp(":event-bus/.*-env-activity-bus$"))))))))));
    }

    @Test
    void theBlobKeyArnIsLookedUpFromSsm() {
        Template template = Template.fromStack(synthMcpStack());

        template.hasParameter(
                "*",
                Match.objectLike(Map.of(
                        "Type",
                        "AWS::SSM::Parameter::Value<String>",
                        "Default",
                        SubmitSharedNames.forDocs().mcp.mcpOauthBlobKeySecretArnParameterName)));
    }

    @Test
    void theHttpFunctionCarriesTheSessionsTableTheHostsAndTheTokenSettings() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        stack.mcpHttpLambdaProps.ingestFunctionName(),
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "ENVIRONMENT_NAME",
                                        "docs",
                                        "MCP_SESSIONS_DYNAMODB_TABLE_NAME",
                                        "docs-env-mcp-sessions",
                                        "MCP_TOKEN_CLIENT_ID",
                                        MCP_CLIENT_ID,
                                        "MCP_TOKEN_ISSUER",
                                        "https://cognito-idp.eu-west-2.amazonaws.com/" + USER_POOL_ID,
                                        "MCP_TOKEN_JWKS_URI",
                                        "https://cognito-idp.eu-west-2.amazonaws.com/" + USER_POOL_ID
                                                + "/.well-known/jwks.json",
                                        "DIYA_SUBMIT_BASE_URL",
                                        sharedNames.baseUrl)))))));
        var variables = environmentVariables(template, stack.mcpHttpLambdaProps.ingestFunctionName());
        assertTrue(variables.get("MCP_PUBLIC_HOSTS").toString().contains(sharedNames.deploymentDomainName));
        assertEquals(sharedNames.baseUrl, variables.get("DIYA_SUBMIT_BASE_URL"));
        assertEquals(sharedNames.publicBaseUrl, variables.get("DIY_SUBMIT_BASE_URL"));
        assertEquals("https://ci.diya-gl.co.uk/", variables.get("DIYA_GL_BASE_URL"));
        assertTrue(variables.get("MCP_ALLOWED_ORIGINS").toString().contains("https://claude.ai"));
        assertTrue(variables.get("MCP_ALLOWED_ORIGINS").toString().contains("https://claude.com"));
        assertTrue(variables.get("MCP_ALLOWED_ORIGINS").toString().contains("https://chatgpt.com"));
    }

    @Test
    void onlyTheHttpFunctionReadsCompaniesHouseAndTheLookupLimits() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);

        var variables = environmentVariables(template, stack.mcpHttpLambdaProps.ingestFunctionName());
        assertEquals("https://api.company-information.service.gov.uk", variables.get("COMPANIES_HOUSE_BASE_URI"));
        assertEquals(COMPANIES_HOUSE_SECRET_ARN, variables.get("COMPANIES_HOUSE_API_KEY_ARN"));
        assertEquals("docs-env-security-state", variables.get("SECURITY_STATE_DYNAMODB_TABLE_NAME"));

        var statements = iamStatementsForFunction(template, stack.mcpHttpLambdaProps.ingestFunctionName());
        assertTrue(statements.stream()
                .anyMatch(statement -> actionsOf(statement).contains("secretsmanager:GetSecretValue")
                        && (COMPANIES_HOUSE_SECRET_ARN + "-*").equals(statement.get("Resource"))));
        var limitStatements = statements.stream()
                .filter(statement -> String.valueOf(statement.get("Resource")).contains("security-state"))
                .toList();
        assertEquals(1, limitStatements.size());
        assertEquals(
                List.of("dynamodb:UpdateItem", "dynamodb:GetItem", "dynamodb:PutItem"),
                List.copyOf(actionsOf(limitStatements.get(0))));

        for (var other : List.of(
                stack.mcpOauthLambdaProps,
                stack.mcpCodesEntryLambdaProps,
                stack.mcpHarnessCallLambdaProps,
                stack.mcpHmrcGrantLambdaProps)) {
            assertTrue(iamStatementsForFunction(template, other.ingestFunctionName()).stream()
                    .map(statement -> String.valueOf(statement.get("Resource")))
                    .noneMatch(resource ->
                            resource.contains("companies-house-api-key") || resource.contains("security-state")));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void aSignedInLookupRefusedByTheBudgetInTheHttpFunctionCountsForTheAlarm() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);

        var logGroups = template.findResources(
                "AWS::Logs::LogGroup",
                Map.of(
                        "Properties",
                        Map.of("LogGroupName", "/aws/lambda/" + stack.mcpHttpLambdaProps.ingestFunctionName())));
        assertEquals(1, logGroups.size());
        var filters = template.findResources(
                "AWS::Logs::MetricFilter",
                Map.of("Properties", Map.of("FilterPattern", "{ $.event = \"CompaniesHouseLookupBudgetRefused\" }")));
        assertEquals(1, filters.size());
        var properties =
                (Map<String, Object>) filters.values().iterator().next().get("Properties");
        assertEquals(Map.of("Ref", logGroups.keySet().iterator().next()), properties.get("LogGroupName"));
        var transformation = ((List<Map<String, Object>>) properties.get("MetricTransformations")).get(0);
        assertEquals("Submit/Business", transformation.get("MetricNamespace"));
        assertEquals("CompaniesHouseLookupBudgetRefused", transformation.get("MetricName"));
        assertEquals("1", transformation.get("MetricValue"));
    }

    @Test
    void theHttpFunctionCapsTheRequestBodyAtTheSizeOfAStoredBook() {
        McpStack stack = synthMcpStack();
        var variables = environmentVariables(Template.fromStack(stack), stack.mcpHttpLambdaProps.ingestFunctionName());

        assertEquals("2097152", variables.get("DIYA_GL_MAX_BYTES"));
        assertEquals(DiyaGlStack.DIYA_GL_MAX_BYTES, variables.get("DIYA_GL_MAX_BYTES"));
    }

    @Test
    void theHttpFunctionHasReservedConcurrencyOfTwentyFive() {
        McpStack stack = synthMcpStack();

        Template.fromStack(stack)
                .hasResourceProperties(
                        "AWS::Lambda::Function",
                        Match.objectLike(Map.of(
                                "FunctionName",
                                stack.mcpHttpLambdaProps.ingestFunctionName(),
                                "ReservedConcurrentExecutions",
                                25)));
    }

    @Test
    void theOauthFunctionPointsAtCognitoAndTheBlobKeySecretWithAnEightSecondTimeout() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        stack.mcpOauthLambdaProps.ingestFunctionName(),
                        "MemorySize",
                        256,
                        "Timeout",
                        8,
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "MCP_UPSTREAM_AUTHORIZE_URL", sharedNames.cognitoBaseUri + "/oauth2/authorize",
                                        "MCP_UPSTREAM_TOKEN_URL", sharedNames.cognitoBaseUri + "/oauth2/token",
                                        "MCP_UPSTREAM_REVOKE_URL", sharedNames.cognitoBaseUri + "/oauth2/revoke",
                                        "MCP_UPSTREAM_CLIENT_ID", MCP_CLIENT_ID)))))));
        var variables = environmentVariables(template, stack.mcpOauthLambdaProps.ingestFunctionName());
        assertTrue(variables.containsKey("MCP_OAUTH_BLOB_KEY_SECRET_ARN"));
        assertTrue(variables.containsKey("MCP_PUBLIC_HOSTS"));
    }

    @Test
    void theOauthFunctionHasTheReviewerSignInSettings() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        var variables = environmentVariables(template, stack.mcpOauthLambdaProps.ingestFunctionName());
        assertEquals(USER_POOL_ID, variables.get("MCP_USER_POOL_ID"));
        assertEquals("mcp-reviewer@test.diyaccounting.co.uk", variables.get("MCP_REVIEWER_USERNAME"));
        assertEquals("docs/submit/mcp/reviewer-password", variables.get("MCP_REVIEWER_PASSWORD_SECRET_NAME"));
        assertEquals("docs/submit/mcp/reviewer-totp-seed", variables.get("MCP_REVIEWER_TOTP_SECRET_NAME"));
        assertEquals(sharedNames.data.mcpSessionsTableName, variables.get("MCP_SESSIONS_DYNAMODB_TABLE_NAME"));
    }

    @Test
    void theOauthFunctionMayOnlyStartAndAnswerTheSignInOnThePool() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);

        var cognitoStatements =
                iamStatementsForFunction(template, stack.mcpOauthLambdaProps.ingestFunctionName()).stream()
                        .filter(statement -> actionsOf(statement).stream().anyMatch(a -> a.startsWith("cognito-idp:")))
                        .toList();
        assertEquals(1, cognitoStatements.size());
        assertEquals(
                List.of("cognito-idp:AdminInitiateAuth", "cognito-idp:AdminRespondToAuthChallenge"),
                actionsOf(cognitoStatements.get(0)));
        assertEquals(
                "arn:aws:cognito-idp:eu-west-2:111111111111:userpool/" + USER_POOL_ID,
                cognitoStatements.get(0).get("Resource"));
    }

    @Test
    void theOauthFunctionReadsOnlyTheTwoReviewerSecretsByNameWithTheSuffixPattern() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);

        var reviewerStatements =
                iamStatementsForFunction(template, stack.mcpOauthLambdaProps.ingestFunctionName()).stream()
                        .filter(statement ->
                                String.valueOf(statement.get("Resource")).contains("/mcp/reviewer-"))
                        .toList();
        assertEquals(1, reviewerStatements.size());
        assertEquals(List.of("secretsmanager:GetSecretValue"), actionsOf(reviewerStatements.get(0)));
        assertEquals(
                List.of(
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/mcp/reviewer-password-??????",
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/mcp/reviewer-totp-seed-??????"),
                reviewerStatements.get(0).get("Resource"));
    }

    @Test
    void theOauthFunctionReadsTheMicrosoftClientSecretByNameAndIsToldItsIdAndName() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);

        var microsoftStatements =
                iamStatementsForFunction(template, stack.mcpOauthLambdaProps.ingestFunctionName()).stream()
                        .filter(statement ->
                                String.valueOf(statement.get("Resource")).contains("/mcp/microsoft-client-secret"))
                        .toList();
        assertEquals(1, microsoftStatements.size());
        assertEquals(List.of("secretsmanager:GetSecretValue"), actionsOf(microsoftStatements.get(0)));
        assertEquals(
                "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/mcp/microsoft-client-secret-??????",
                microsoftStatements.get(0).get("Resource"));
        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        stack.mcpOauthLambdaProps.ingestFunctionName(),
                        "Environment",
                        Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "MCP_MICROSOFT_CLIENT_ID",
                                        "diya-submit-microsoft",
                                        "MCP_MICROSOFT_CLIENT_SECRET_NAME",
                                        "docs/submit/mcp/microsoft-client-secret"))))));
    }

    @Test
    void theOauthFunctionMayOnlyPutAndDeleteItemsInTheSessionsTable() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);

        var dynamoActions = iamStatementsForFunction(template, stack.mcpOauthLambdaProps.ingestFunctionName()).stream()
                .flatMap(statement -> actionsOf(statement).stream())
                .filter(action -> action.startsWith("dynamodb:"))
                .sorted()
                .toList();
        assertEquals(List.of("dynamodb:DeleteItem", "dynamodb:PutItem"), dynamoActions);
    }

    @Test
    void onlyTheHttpFunctionReadsTheSessionsTable() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);

        assertTrue(
                iamStatementsForFunction(template, stack.mcpHttpLambdaProps.ingestFunctionName()).stream()
                        .anyMatch(statement -> actionsOf(statement).contains("dynamodb:PutItem")
                                && actionsOf(statement).contains("dynamodb:GetItem")),
                "expected the http function to read and write the sessions table");
        assertTrue(
                iamStatementsForFunction(template, stack.mcpOauthLambdaProps.ingestFunctionName()).stream()
                        .noneMatch(statement -> actionsOf(statement).contains("dynamodb:GetItem")
                                || actionsOf(statement).contains("dynamodb:Scan")
                                || actionsOf(statement).contains("dynamodb:Query")),
                "expected the oauth function to have no DynamoDB read access");
    }

    @Test
    void theHttpFunctionReadsTheSaltAndTheOauthFunctionReadsTheBlobKey() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);

        assertTrue(
                iamStatementsForFunction(template, stack.mcpHttpLambdaProps.ingestFunctionName()).stream()
                        .anyMatch(statement -> actionsOf(statement).contains("secretsmanager:GetSecretValue")),
                "expected the http function to have salt secret access");
        var oauthSecretStatements =
                iamStatementsForFunction(template, stack.mcpOauthLambdaProps.ingestFunctionName()).stream()
                        .filter(statement -> actionsOf(statement).contains("secretsmanager:GetSecretValue"))
                        .filter(statement ->
                                !String.valueOf(statement.get("Resource")).contains("/submit/origin/verify"))
                        .filter(statement ->
                                !String.valueOf(statement.get("Resource")).contains("/mcp/reviewer-"))
                        .filter(statement ->
                                !String.valueOf(statement.get("Resource")).contains("/mcp/microsoft-client-secret"))
                        .toList();
        assertEquals(1, oauthSecretStatements.size());
        assertFalse(
                String.valueOf(oauthSecretStatements.get(0).get("Resource")).contains("user-sub-hash-salt"),
                "expected the oauth function to read the blob key, not the salt");
    }

    @Test
    void routesAreMcpAnyTheOauthPathsTheCodesEntryPathsTheHarnessCallAndTheHmrcGrantPaths() {
        McpStack stack = synthMcpStack();

        var routes = stack.lambdaFunctionProps.stream()
                .map(props -> props.httpMethod() + " " + props.urlPath())
                .toList();
        assertEquals(
                List.of(
                        "ANY /mcp",
                        "GET /.well-known/oauth-authorization-server",
                        "GET /.well-known/oauth-protected-resource",
                        "GET /.well-known/oauth-protected-resource/mcp",
                        "ANY /mcp/oauth/{action}",
                        "POST /api/v1/mcp/codes-entries",
                        "GET /api/v1/mcp/codes-entries/{entryId}",
                        "PUT /api/v1/mcp/codes-entries/{entryId}",
                        "POST /api/v1/operator/mcp-harness/call",
                        "POST /api/v1/mcp/hmrc-grants",
                        "GET /api/v1/mcp/hmrc-grants/{grantId}",
                        "DELETE /api/v1/mcp/hmrc-grants/{grantId}",
                        "POST /api/v1/mcp/hmrc-grants/callback"),
                routes);
        var signedInRoutes = List.of(
                "POST /api/v1/mcp/codes-entries",
                "POST /api/v1/operator/mcp-harness/call",
                "POST /api/v1/mcp/hmrc-grants",
                "GET /api/v1/mcp/hmrc-grants/{grantId}",
                "DELETE /api/v1/mcp/hmrc-grants/{grantId}");
        for (AbstractApiLambdaProps props : stack.lambdaFunctionProps) {
            if (signedInRoutes.contains(props.httpMethod() + " " + props.urlPath())) {
                assertTrue(props.jwtAuthorizer(), props.urlPath() + " needs the signed-in user");
                assertFalse(props.customAuthorizer(), props.urlPath() + " must have no custom authoriser");
                continue;
            }
            assertFalse(props.jwtAuthorizer(), props.urlPath() + " must have no JWT authoriser");
            assertFalse(props.customAuthorizer(), props.urlPath() + " must have no custom authoriser");
            assertFalse(props.booksJwtAuthorizer(), props.urlPath() + " must have no books authoriser");
        }
        assertEquals(HttpMethod.ANY, stack.mcpHttpLambdaProps.httpMethod());
    }

    @Test
    void everyRouteResolvesToOneOfTheFiveFunctions() {
        McpStack stack = synthMcpStack();

        var functionNames = stack.lambdaFunctionProps.stream()
                .map(AbstractApiLambdaProps::ingestFunctionName)
                .distinct()
                .toList();
        assertEquals(
                List.of(
                        stack.mcpHttpLambdaProps.ingestFunctionName(),
                        stack.mcpOauthLambdaProps.ingestFunctionName(),
                        stack.mcpCodesEntryLambdaProps.ingestFunctionName(),
                        stack.mcpHarnessCallLambdaProps.ingestFunctionName(),
                        stack.mcpHmrcGrantLambdaProps.ingestFunctionName()),
                functionNames);
    }

    @Test
    void theHmrcGrantFunctionCarriesTheHmrcClientsAndReadsTheirSecretsTheBlobKeyTheSaltAndTheOperatorList() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        var variables = environmentVariables(template, stack.mcpHmrcGrantLambdaProps.ingestFunctionName());
        assertEquals("docs-env-mcp-sessions", variables.get("MCP_SESSIONS_DYNAMODB_TABLE_NAME"));
        assertEquals(sharedNames.publicBaseUrl, variables.get("DIY_SUBMIT_BASE_URL"));
        assertEquals("hmrc-live-client", variables.get("HMRC_CLIENT_ID"));
        assertEquals("hmrc-sandbox-client", variables.get("HMRC_SANDBOX_CLIENT_ID"));
        assertEquals(HMRC_SECRET_ARN, variables.get("HMRC_CLIENT_SECRET_ARN"));
        assertEquals(HMRC_SANDBOX_SECRET_ARN, variables.get("HMRC_SANDBOX_CLIENT_SECRET_ARN"));
        assertTrue(variables.containsKey("MCP_OAUTH_BLOB_KEY_SECRET_ARN"));
        assertTrue(variables.containsKey("HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME"));
        var statements = iamStatementsForFunction(template, stack.mcpHmrcGrantLambdaProps.ingestFunctionName());
        assertTrue(
                statements.stream()
                        .anyMatch(statement -> actionsOf(statement).contains("dynamodb:UpdateItem")
                                && actionsOf(statement).contains("dynamodb:DeleteItem")),
                "expected the grant function to write the sessions table");
        var secretResources = statements.stream()
                .filter(statement -> actionsOf(statement).contains("secretsmanager:GetSecretValue"))
                .map(statement -> String.valueOf(statement.get("Resource")))
                .toList();
        assertEquals(
                6,
                secretResources.size(),
                "expected the blob key, the salt, the operator list, the origin secret and the two HMRC client secrets");
        assertTrue(secretResources.stream().anyMatch(resource -> resource.contains("/submit/operator-emails")));
        assertTrue(secretResources.contains(HMRC_SECRET_ARN + "-*"));
        assertTrue(secretResources.contains(HMRC_SANDBOX_SECRET_ARN + "-*"));
    }

    @Test
    void theCodesEntryFunctionReadsAndWritesTheSessionsTableAndReadsTheBlobKeyTheSaltAndTheOperatorList() {
        McpStack stack = synthMcpStack();
        Template template = Template.fromStack(stack);
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        var variables = environmentVariables(template, stack.mcpCodesEntryLambdaProps.ingestFunctionName());
        assertEquals("docs-env-mcp-sessions", variables.get("MCP_SESSIONS_DYNAMODB_TABLE_NAME"));
        assertEquals(sharedNames.publicBaseUrl, variables.get("DIY_SUBMIT_BASE_URL"));
        assertTrue(variables.containsKey("MCP_OAUTH_BLOB_KEY_SECRET_ARN"));
        assertEquals(sharedNames.data.practiceClientsTableName, variables.get("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME"));
        var statements = iamStatementsForFunction(template, stack.mcpCodesEntryLambdaProps.ingestFunctionName());
        assertTrue(
                statements.stream()
                        .anyMatch(statement -> actionsOf(statement).contains("dynamodb:GetItem")
                                && String.valueOf(statement.get("Resource")).contains("practice-clients")),
                "expected the codes entry function to read the practice clients table");
        assertTrue(
                statements.stream()
                        .anyMatch(statement -> actionsOf(statement).contains("dynamodb:PutItem")
                                && actionsOf(statement).contains("dynamodb:DeleteItem")),
                "expected the codes entry function to write the sessions table");
        var secretResources = statements.stream()
                .filter(statement -> actionsOf(statement).contains("secretsmanager:GetSecretValue"))
                .map(statement -> String.valueOf(statement.get("Resource")))
                .toList();
        assertEquals(
                4, secretResources.size(), "expected the blob key, the salt, the operator list and the origin secret");
        assertTrue(secretResources.stream().anyMatch(resource -> resource.contains("/submit/operator-emails")));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> environmentVariables(Template template, String functionName) {
        var functions = template.findResources(
                "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
        assertEquals(1, functions.size(), "expected exactly one function named " + functionName);
        var properties =
                (Map<String, Object>) functions.values().iterator().next().get("Properties");
        var environment = (Map<String, Object>) properties.get("Environment");
        return (Map<String, Object>) environment.get("Variables");
    }

    @SuppressWarnings("unchecked")
    private static List<String> actionsOf(Map<String, Object> statement) {
        Object action = statement.get("Action");
        return action instanceof List<?> list ? (List<String>) list : List.of(String.valueOf(action));
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> iamStatementsForFunction(Template template, String functionName) {
        var functions = template.findResources(
                "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
        assertEquals(1, functions.size(), "expected exactly one function named " + functionName);
        var functionProperties =
                (Map<String, Object>) functions.values().iterator().next().get("Properties");
        var roleRef = (Map<String, Object>) functionProperties.get("Role");
        var roleLogicalId = (String) ((List<Object>) roleRef.get("Fn::GetAtt")).get(0);

        var statements = new java.util.ArrayList<Map<String, Object>>();
        template.findResources("AWS::IAM::Policy").forEach((id, policy) -> {
            var properties = (Map<String, Object>) policy.get("Properties");
            var roles = (List<Object>) properties.get("Roles");
            boolean attachedToThisRole = roles.stream()
                    .anyMatch(role ->
                            role instanceof Map && roleLogicalId.equals(((Map<String, Object>) role).get("Ref")));
            if (!attachedToThisRole) {
                return;
            }
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            statements.addAll((List<Map<String, Object>>) document.get("Statement"));
        });
        return statements;
    }
}
