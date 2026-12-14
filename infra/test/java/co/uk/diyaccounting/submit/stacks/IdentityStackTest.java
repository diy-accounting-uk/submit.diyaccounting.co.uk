/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

class IdentityStackTest {

    private static final String CERTIFICATE_ARN =
            "arn:aws:acm:eu-west-2:111111111111:certificate/12345678-1234-1234-1234-123456789012";

    private static final String GOOGLE_CLIENT_SECRET_ARN =
            "arn:aws:secretsmanager:eu-west-2:111111111111:secret:test/google-client-secret";

    private static final String MICROSOFT_CLIENT_SECRET_ARN =
            "arn:aws:secretsmanager:eu-west-2:111111111111:secret:test/microsoft-client-secret";

    private static IdentityStack synthIdentityStack(String envName) {
        App app = new App();
        SubmitSharedNames.SubmitSharedNamesProps sharedNamesProps = new SubmitSharedNames.SubmitSharedNamesProps();
        sharedNamesProps.hostedZoneName = "example.com";
        sharedNamesProps.envName = envName;
        sharedNamesProps.subDomainName = "submit";
        sharedNamesProps.deploymentName = envName + "-identitytest";
        sharedNamesProps.regionName = "eu-west-2";
        sharedNamesProps.awsAccount = "111111111111";
        sharedNamesProps.lakeAccount = "111111111111";
        SubmitSharedNames sharedNames = new SubmitSharedNames(sharedNamesProps);

        var props = IdentityStack.IdentityStackProps.builder()
                .env(Environment.builder()
                        .account("111111111111")
                        .region("eu-west-2")
                        .build())
                .crossRegionReferences(false)
                .envName(envName)
                .deploymentName(envName + "-identitytest")
                .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                .cloudTrailEnabled("false")
                .sharedNames(sharedNames)
                .hostedZoneName("example.com")
                .hostedZoneId("Z1234567890")
                .certificateArn(CERTIFICATE_ARN)
                .googleClientId("test-google-client-id")
                .googleClientSecretArn(GOOGLE_CLIENT_SECRET_ARN)
                .microsoftClientId("test-microsoft-client-id")
                .microsoftClientSecretArn(MICROSOFT_CLIENT_SECRET_ARN)
                .build();

        return new IdentityStack(app, "TestIdentityStack", props);
    }

    @Test
    void stackCreatesThreeUserPoolClientsOnTheSamePool() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        template.resourceCountIs("AWS::Cognito::UserPool", 1);
        template.resourceCountIs("AWS::Cognito::UserPoolClient", 3);
    }

    @Test
    void stackWritesTheUserPoolIdToAParameterForTheEmailStack() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        template.hasResourceProperties(
                "AWS::SSM::Parameter", Match.objectLike(Map.of("Name", "/submit/ci/user-pool-id", "Type", "String")));
    }

    @Test
    void userPoolRequiresTotpMfaAndEnablesSoftwareTokenMfa() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        template.hasResourceProperties(
                "AWS::Cognito::UserPool",
                Match.objectLike(Map.of("MfaConfiguration", "ON", "EnabledMfas", List.of("SOFTWARE_TOKEN_MFA"))));
    }

    @Test
    void booksClientUsesTheAuthorizationCodeFlowWithNoSecretAndPreventsUserExistenceErrors() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        // Locate the books client by name rather than relying on synthesis order.
        var booksClients = template.findResources(
                "AWS::Cognito::UserPoolClient", Map.of("Properties", Map.of("AllowedOAuthFlows", List.of("code"))));
        assertEquals(3, booksClients.size(), "the books, MCP and main clients all use the authorization code grant");

        var booksClient = booksClients.values().stream()
                .filter(resource -> {
                    @SuppressWarnings("unchecked")
                    var properties = (Map<String, Object>) resource.get("Properties");
                    return String.valueOf(properties.get("ClientName")).endsWith("-diya-gl-client");
                })
                .findFirst()
                .orElseThrow(() -> new AssertionError("no books client found"));

        @SuppressWarnings("unchecked")
        var properties = (Map<String, Object>) booksClient.get("Properties");
        assertFalse((Boolean) properties.get("GenerateSecret"), "the books client must not generate a client secret");
        assertEquals("ENABLED", properties.get("PreventUserExistenceErrors"));
        assertEquals(List.of("code"), properties.get("AllowedOAuthFlows"));
        assertEquals(List.of("email", "openid", "profile"), properties.get("AllowedOAuthScopes"));
        assertEquals(List.of("Google", "Microsoft"), properties.get("SupportedIdentityProviders"));
    }

    @Test
    void microsoftProviderUsesTheConsumersIssuerAndAllClientsOfferGoogleThenMicrosoft() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        var clients = template.findResources("AWS::Cognito::UserPoolClient");
        assertEquals(3, clients.size());
        clients.values().forEach(resource -> {
            @SuppressWarnings("unchecked")
            var clientProperties = (Map<String, Object>) resource.get("Properties");
            assertEquals(List.of("Google", "Microsoft"), clientProperties.get("SupportedIdentityProviders"));
        });

        var providers = template.findResources(
                "AWS::Cognito::UserPoolIdentityProvider", Map.of("Properties", Map.of("ProviderName", "Microsoft")));
        assertEquals(1, providers.size());
        @SuppressWarnings("unchecked")
        var providerProperties =
                (Map<String, Object>) providers.values().iterator().next().get("Properties");
        assertEquals("OIDC", providerProperties.get("ProviderType"));
        @SuppressWarnings("unchecked")
        var details = (Map<String, Object>) providerProperties.get("ProviderDetails");
        assertEquals(
                "https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0",
                details.get("oidc_issuer"));
        assertEquals("openid profile email", details.get("authorize_scopes"));
        assertEquals("GET", details.get("attributes_request_method"));
        assertEquals("test-microsoft-client-id", details.get("client_id"));
        @SuppressWarnings("unchecked")
        var attributeMapping = (Map<String, Object>) providerProperties.get("AttributeMapping");
        assertEquals("email", attributeMapping.get("email"));
        assertEquals("given_name", attributeMapping.get("given_name"));
        assertEquals("family_name", attributeMapping.get("family_name"));
    }

    @Test
    void microsoftClientSecretIsASecretsManagerReferenceNotALiteral() {
        IdentityStack stack = synthIdentityStack("ci");
        var json = Template.fromStack(stack).toJSON().toString();
        assertTrue(json.contains("{{resolve:secretsmanager:" + MICROSOFT_CLIENT_SECRET_ARN));
    }

    @Test
    void ciBooksClientCallbackAndLogoutUrlsCoverTheCiHostsAndLocalhost() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        var expectedUrls = List.of(
                "https://ci.diya-gl.co.uk/",
                "https://ci.diya-gl.co.uk/index.html",
                "https://ci.diya-gl.co.uk/bst.html",
                "https://ci.diya-gl.co.uk/se.html",
                "https://ci.diya-gl.co.uk/taxi.html",
                "https://ci.diya-gl.co.uk/ltd.html",
                "http://localhost:3001/",
                "http://localhost:3001/index.html",
                "http://localhost:3001/bst.html",
                "http://localhost:3001/se.html",
                "http://localhost:3001/taxi.html",
                "http://localhost:3001/ltd.html",
                "https://ci-ledger.diyaccounting.co.uk/",
                "https://ci-ledger.diyaccounting.co.uk/index.html");

        template.hasResourceProperties(
                "AWS::Cognito::UserPoolClient",
                Match.objectLike(Map.of(
                        "ClientName",
                        Match.stringLikeRegexp(".*-diya-gl-client$"),
                        "CallbackURLs",
                        Match.arrayEquals(expectedUrls),
                        "LogoutURLs",
                        Match.arrayEquals(expectedUrls))));
    }

    @Test
    void prodBooksClientCallbackAndLogoutUrlsCoverTheDiyaGlAndLedgerProdAndCiHosts() {
        IdentityStack stack = synthIdentityStack("prod");
        Template template = Template.fromStack(stack);

        var expectedUrls = List.of(
                "https://diya-gl.co.uk/",
                "https://diya-gl.co.uk/index.html",
                "https://diya-gl.co.uk/bst.html",
                "https://diya-gl.co.uk/se.html",
                "https://diya-gl.co.uk/taxi.html",
                "https://diya-gl.co.uk/ltd.html",
                "https://ci.diya-gl.co.uk/",
                "https://ci.diya-gl.co.uk/index.html",
                "https://ci.diya-gl.co.uk/bst.html",
                "https://ci.diya-gl.co.uk/se.html",
                "https://ci.diya-gl.co.uk/taxi.html",
                "https://ci.diya-gl.co.uk/ltd.html",
                "https://ledger.diyaccounting.co.uk/",
                "https://ledger.diyaccounting.co.uk/index.html",
                "https://ci-ledger.diyaccounting.co.uk/",
                "https://ci-ledger.diyaccounting.co.uk/index.html");

        template.hasResourceProperties(
                "AWS::Cognito::UserPoolClient",
                Match.objectLike(Map.of(
                        "ClientName",
                        Match.stringLikeRegexp(".*-diya-gl-client$"),
                        "CallbackURLs",
                        Match.arrayEquals(expectedUrls),
                        "LogoutURLs",
                        Match.arrayEquals(expectedUrls))));
    }

    @Test
    void diyaGlSubscriptionSuiteHostsFromTheProbeWorkflowAreInTheBooksClientCallbackUrls() throws IOException {
        Set<String> hosts = diyaGlBaseUrlHostsFromProbeTestWorkflow();
        assertFalse(hosts.isEmpty(), "expected at least one DIYA_GL_BASE_URL host in probe-test.yml");

        var pages = List.of("ltd.html", "bst.html", "se.html", "taxi.html");

        Template ciTemplate = Template.fromStack(synthIdentityStack("ci"));
        Template prodTemplate = Template.fromStack(synthIdentityStack("prod"));

        for (String host : hosts) {
            boolean prodOnlyHost = "https://diya-gl.co.uk/".equals(host);
            String envName = prodOnlyHost ? "prod" : "ci";
            var callbackUrls = booksClientCallbackUrls(prodOnlyHost ? prodTemplate : ciTemplate);
            for (String page : pages) {
                String url = host + page;
                assertTrue(
                        callbackUrls.contains(url),
                        "missing " + url + " from the diya-gl-client callback urls for the " + envName
                                + " environment");
            }
        }
    }

    @Test
    void ciSubmitClientUrlsCoverTheApexAndEverySlotHost() {
        Template template = Template.fromStack(synthIdentityStack("ci"));

        var expectedCallbackUrls = List.of(
                "https://ci-submit.example.com/",
                "https://ci-submit.example.com/auth/loginWithCognitoCallback.html",
                "https://ci-set1.submit.example.com/",
                "https://ci-set1.submit.example.com/auth/loginWithCognitoCallback.html",
                "https://ci-set2.submit.example.com/",
                "https://ci-set2.submit.example.com/auth/loginWithCognitoCallback.html");
        var expectedLogoutUrls = List.of(
                "https://ci-submit.example.com/",
                "https://ci-submit.example.com/auth/signed-out.html",
                "https://ci-set1.submit.example.com/",
                "https://ci-set1.submit.example.com/auth/signed-out.html",
                "https://ci-set2.submit.example.com/",
                "https://ci-set2.submit.example.com/auth/signed-out.html");

        assertEquals(expectedCallbackUrls, submitClientUrls(template, "CallbackURLs"));
        assertEquals(expectedLogoutUrls, submitClientUrls(template, "LogoutURLs"));
    }

    @Test
    void prodSubmitClientUrlsCoverThePublicAndApexHostsOnly() {
        Template template = Template.fromStack(synthIdentityStack("prod"));

        var expectedCallbackUrls = List.of(
                "https://submit.example.com/",
                "https://submit.example.com/auth/loginWithCognitoCallback.html",
                "https://prod-submit.example.com/",
                "https://prod-submit.example.com/auth/loginWithCognitoCallback.html");
        var expectedLogoutUrls = List.of(
                "https://submit.example.com/",
                "https://submit.example.com/auth/signed-out.html",
                "https://prod-submit.example.com/",
                "https://prod-submit.example.com/auth/signed-out.html");

        assertEquals(expectedCallbackUrls, submitClientUrls(template, "CallbackURLs"));
        assertEquals(expectedLogoutUrls, submitClientUrls(template, "LogoutURLs"));
    }

    @Test
    void everyClaimableCiSlotHostIsRegisteredOnTheSubmitClient() throws IOException {
        int slotCount = claimCiSlotCountFromActionDefault();
        var callbackUrls = submitClientUrls(Template.fromStack(synthIdentityStack("ci")), "CallbackURLs");

        for (int slot = 1; slot <= slotCount; slot++) {
            String host = "https://ci-set" + slot + ".submit.example.com/";
            assertTrue(callbackUrls.contains(host), "missing " + host + " from the submit client callback urls");
        }
    }

    @Test
    void booksClientIdIsPublishedAsAStackOutputAndAnSsmParameter() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        template.hasOutput("BooksUserPoolClientId", Match.anyValue());
        template.hasOutput("DiyaGlUserPoolClientId", Match.anyValue());
        template.hasResourceProperties(
                "AWS::SSM::Parameter",
                Match.objectLike(Map.of("Name", "/submit/ci/spreadsheets-diya-gl-app-client-id")));
    }

    @Test
    void mcpClientUsesTheAuthorizationCodeFlowWithNoSecretAndPreventsUserExistenceErrors() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        // Locate the MCP client by name rather than relying on synthesis order.
        var codeFlowClients = template.findResources(
                "AWS::Cognito::UserPoolClient", Map.of("Properties", Map.of("AllowedOAuthFlows", List.of("code"))));

        var mcpClient = codeFlowClients.values().stream()
                .filter(resource -> {
                    @SuppressWarnings("unchecked")
                    var properties = (Map<String, Object>) resource.get("Properties");
                    return String.valueOf(properties.get("ClientName")).endsWith("-mcp-client");
                })
                .findFirst()
                .orElseThrow(() -> new AssertionError("no MCP client found"));

        @SuppressWarnings("unchecked")
        var properties = (Map<String, Object>) mcpClient.get("Properties");
        assertFalse((Boolean) properties.get("GenerateSecret"), "the MCP client must not generate a client secret");
        assertEquals("ENABLED", properties.get("PreventUserExistenceErrors"));
        assertEquals(List.of("code"), properties.get("AllowedOAuthFlows"));
        assertEquals(List.of("email", "openid", "profile"), properties.get("AllowedOAuthScopes"));
    }

    @Test
    void mcpClientCallbackAndLogoutUrlsCoverEveryLoopbackPortOnBothHostnames() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        var expectedUrls = new java.util.ArrayList<String>();
        for (int port = 49152; port <= 49159; port++) {
            expectedUrls.add("http://127.0.0.1:" + port + "/callback");
            expectedUrls.add("http://localhost:" + port + "/callback");
        }

        template.hasResourceProperties(
                "AWS::Cognito::UserPoolClient",
                Match.objectLike(Map.of(
                        "ClientName",
                        Match.stringLikeRegexp(".*-mcp-client$"),
                        "LogoutURLs",
                        Match.arrayEquals(expectedUrls))));
        for (var url : expectedUrls) {
            template.hasResourceProperties(
                    "AWS::Cognito::UserPoolClient",
                    Match.objectLike(Map.of(
                            "ClientName",
                            Match.stringLikeRegexp(".*-mcp-client$"),
                            "CallbackURLs",
                            Match.arrayWith(List.of(url)))));
        }
    }

    @Test
    void mcpClientCallbackUrlsIncludeTheHostedOauthCallbackOnEveryAuthHost() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        for (var host : List.of("ci-submit.example.com", "ci-set1.submit.example.com", "ci-set2.submit.example.com")) {
            template.hasResourceProperties(
                    "AWS::Cognito::UserPoolClient",
                    Match.objectLike(Map.of(
                            "ClientName",
                            Match.stringLikeRegexp(".*-mcp-client$"),
                            "CallbackURLs",
                            Match.arrayWith(List.of("https://" + host + "/mcp/oauth/callback")))));
        }
    }

    @Test
    void ciCloudWorkerRoleTrustsOnlyTheCloudCredentialsWorkflowOnMainForOneHour() {
        Template template = Template.fromStack(synthIdentityStack("ci"));

        template.hasResourceProperties(
                "AWS::IAM::Role",
                Map.of(
                        "RoleName",
                        "submit-ci-cloud-worker-role",
                        "MaxSessionDuration",
                        3600,
                        "AssumeRolePolicyDocument",
                        Map.of(
                                "Version",
                                "2012-10-17",
                                "Statement",
                                List.of(
                                        Map.of(
                                                "Effect",
                                                "Allow",
                                                "Action",
                                                "sts:AssumeRoleWithWebIdentity",
                                                "Principal",
                                                Map.of(
                                                        "Federated",
                                                        "arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com"),
                                                "Condition",
                                                Match.exact(
                                                        Map.of(
                                                                "StringEquals",
                                                                Map.of(
                                                                        "token.actions.githubusercontent.com:aud",
                                                                        "sts.amazonaws.com",
                                                                        "token.actions.githubusercontent.com:sub",
                                                                        "repo:diy-accounting-uk/submit.diyaccounting.co.uk:ref:refs/heads/main",
                                                                        "token.actions.githubusercontent.com:job_workflow_ref",
                                                                        "diy-accounting-uk/submit.diyaccounting.co.uk/.github/workflows/cloud-credentials.yml@refs/heads/main"))))))));
    }

    @Test
    void ciCloudWorkerRoleMaySynthesizeSpeechAndReadOnlyTheProxySecrets() throws IOException {
        Template template = Template.fromStack(synthIdentityStack("ci"));
        String roleLogicalId = cloudWorkerRoleLogicalId(template);

        var secretArns = proxySecretNamesFromScript().stream()
                .map(name -> "arn:aws:secretsmanager:eu-west-2:111111111111:secret:" + name + "-??????")
                .toList();
        template.hasResourceProperties(
                "AWS::IAM::Policy",
                Map.of(
                        "Roles",
                        List.of(Map.of("Ref", roleLogicalId)),
                        "PolicyDocument",
                        Map.of(
                                "Version",
                                "2012-10-17",
                                "Statement",
                                List.of(
                                        Map.of(
                                                "Effect",
                                                "Allow",
                                                "Action",
                                                "polly:SynthesizeSpeech",
                                                "Resource",
                                                "*",
                                                "Condition",
                                                Map.of("StringEquals", Map.of("aws:RequestedRegion", "eu-west-2"))),
                                        Map.of(
                                                "Effect",
                                                "Allow",
                                                "Action",
                                                "secretsmanager:GetSecretValue",
                                                "Resource",
                                                secretArns))),
                        "PolicyName",
                        Match.anyValue()));
        assertEquals(1, policiesAttachedTo(template, roleLogicalId), "the cloud worker role has one policy");
        assertFalse(
                template.toJSON().toString().contains("secret:prod/"), "the ci identity stack names no prod secret");
    }

    @Test
    void prodHasNoCloudWorkerRole() {
        Template template = Template.fromStack(synthIdentityStack("prod"));

        assertTrue(template.findResources(
                        "AWS::IAM::Role",
                        Match.objectLike(Map.of("Properties", Map.of("RoleName", "submit-ci-cloud-worker-role"))))
                .isEmpty());
        var json = template.toJSON().toString();
        assertFalse(json.contains("cloud-worker"), "the prod identity stack names no cloud worker resource");
        assertFalse(json.contains("cloud-credentials.yml"), "no prod role trusts the cloud credentials workflow");
        assertFalse(json.contains("polly:"), "no prod role in this stack may call Polly");
    }

    @Test
    void ciCoordinatorRoleTrustsOnlyTheCoordinatorCredentialsWorkflowOnMainForOneHour() {
        Template template = Template.fromStack(synthIdentityStack("ci"));

        template.hasResourceProperties(
                "AWS::IAM::Role",
                Map.of(
                        "RoleName",
                        "submit-ci-coordinator-role",
                        "MaxSessionDuration",
                        3600,
                        "AssumeRolePolicyDocument",
                        Map.of(
                                "Version",
                                "2012-10-17",
                                "Statement",
                                List.of(
                                        Map.of(
                                                "Effect",
                                                "Allow",
                                                "Action",
                                                "sts:AssumeRoleWithWebIdentity",
                                                "Principal",
                                                Map.of(
                                                        "Federated",
                                                        "arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com"),
                                                "Condition",
                                                Match.exact(
                                                        Map.of(
                                                                "StringEquals",
                                                                Map.of(
                                                                        "token.actions.githubusercontent.com:aud",
                                                                        "sts.amazonaws.com",
                                                                        "token.actions.githubusercontent.com:sub",
                                                                        "repo:diy-accounting-uk/submit.diyaccounting.co.uk:ref:refs/heads/main",
                                                                        "token.actions.githubusercontent.com:job_workflow_ref",
                                                                        "diy-accounting-uk/submit.diyaccounting.co.uk/.github/workflows/coordinator-credentials.yml@refs/heads/main"))))))));
    }

    @Test
    void ciCoordinatorRoleDeniesScanningAnyEnvironmentTableAndWritesNoIamKmsOrCloudTrail() {
        Template template = Template.fromStack(synthIdentityStack("ci"));
        var statements = statementsOf(template, roleLogicalId(template, "submit-ci-coordinator-role"));

        assertTrue(
                statements.contains(Map.of(
                        "Effect",
                        "Deny",
                        "Action",
                        "dynamodb:Scan",
                        "Resource",
                        List.of(
                                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-*",
                                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-*/index/*"))),
                "the coordinator role denies Scan on every environment table");

        var allowed = statements.stream()
                .filter(statement -> "Allow".equals(statement.get("Effect")))
                .flatMap(statement -> actionsOf(statement).stream())
                .toList();
        for (var action : allowed) {
            if (action.startsWith("iam:")) {
                assertTrue(action.matches("iam:(Get|List)[A-Za-z]*"), action + " is an IAM read");
            }
            assertFalse(action.startsWith("kms:"), action + " is no KMS action");
            assertFalse(
                    action.startsWith("cloudtrail:") && !action.equals("cloudtrail:LookupEvents"),
                    action + " is no CloudTrail write");
            assertFalse(action.equals("dynamodb:Scan"), action + " is not allowed");
        }
        assertTrue(allowed.contains("polly:SynthesizeSpeech"), "the coordinator holds the cloud worker's grants");
        assertTrue(
                allowed.contains("secretsmanager:GetSecretValue"), "the coordinator holds the cloud worker's grants");
        assertTrue(
                statements.contains(Map.of(
                        "Effect",
                        "Allow",
                        "Action",
                        List.of("dynamodb:Query", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem"),
                        "Resource",
                        List.of(
                                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-*",
                                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-*/index/*"))),
                "the coordinator role reads and writes ci table items by key for the test-user purge");
        assertTrue(
                statements.contains(Map.of(
                        "Effect",
                        "Allow",
                        "Action",
                        List.of("secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"),
                        "Resource",
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:ci/submit/user-sub-hash-salt-??????")),
                "the coordinator role reads the ci salt for the test-user purge");
        assertFalse(
                template.toJSON().toString().contains("secret:prod/"), "the ci identity stack names no prod secret");
    }

    @Test
    void ciCoordinatorRoleHoldsOnlyTheQueriesTheAthenaResultsAndTheCiProofWritesBeyondItsReads() {
        Template template = Template.fromStack(synthIdentityStack("ci"));
        var statements = statementsOf(template, roleLogicalId(template, "submit-ci-coordinator-role"));

        var notReads = statements.stream()
                .filter(statement -> "Allow".equals(statement.get("Effect")))
                .flatMap(statement -> actionsOf(statement).stream())
                .filter(action ->
                        !action.matches("[a-z0-9-]+:(List|Describe|Get|BatchGet|Lookup|GET|Filter|AdminGet)[A-Za-z]*"))
                .distinct()
                .sorted()
                .toList();
        assertEquals(
                List.of(
                        "athena:StartQueryExecution",
                        "athena:StopQueryExecution",
                        "cognito-idp:AdminCreateUser",
                        "cognito-idp:AdminDeleteUser",
                        "cognito-idp:AdminSetUserMFAPreference",
                        "cognito-idp:AdminSetUserPassword",
                        "cognito-idp:AssociateSoftwareToken",
                        "cognito-idp:InitiateAuth",
                        "cognito-idp:RespondToAuthChallenge",
                        "cognito-idp:UpdateUserPoolClient",
                        "cognito-idp:VerifySoftwareToken",
                        "dynamodb:DeleteItem",
                        "dynamodb:PutItem",
                        "dynamodb:Query",
                        "logs:StartQuery",
                        "logs:StopQuery",
                        "polly:SynthesizeSpeech",
                        "s3:PutObject",
                        "secretsmanager:CreateSecret",
                        "secretsmanager:PutSecretValue",
                        "ssm:PutParameter"),
                notReads);
        assertTrue(
                statements.contains(Map.of(
                        "Effect",
                        "Allow",
                        "Action",
                        List.of("ssm:GetParameter", "ssm:PutParameter"),
                        "Resource",
                        "arn:aws:ssm:eu-west-2:111111111111:parameter/submit/ci/native-auth-holders")),
                "the hold is the one parameter the role writes");
        assertTrue(
                statements.contains(Map.of(
                        "Effect",
                        "Allow",
                        "Action",
                        List.of(
                                "secretsmanager:CreateSecret",
                                "secretsmanager:PutSecretValue",
                                "secretsmanager:GetSecretValue",
                                "secretsmanager:DescribeSecret"),
                        "Resource",
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:ci/submit/test/*")),
                "the test secrets are the only secrets the role writes");
    }

    @Test
    void ciCoordinatorRoleUsesTheWildcardResourceOnlyForActionsThatTakeNoResource() {
        Template template = Template.fromStack(synthIdentityStack("ci"));
        var statements = statementsOf(template, roleLogicalId(template, "submit-ci-coordinator-role"));
        for (var statement : statements) {
            var resources = statement.get("Resource");
            if (!"*".equals(resources)) continue;
            for (var action : actionsOf(statement)) {
                assertTrue(
                        action.equals("logs:StopQuery")
                                || action.matches("[a-z0-9-]+:(List|Describe|Get|Lookup|Synthesize|BatchGet)[A-Za-z]*"),
                        action + " on * is a read");
            }
        }
    }

    @Test
    void prodHasNoCoordinatorRole() {
        Template template = Template.fromStack(synthIdentityStack("prod"));
        var json = template.toJSON().toString();
        assertFalse(json.contains("submit-ci-coordinator-role"), "the prod identity stack has no coordinator role");
        assertFalse(
                json.contains("coordinator-credentials.yml"),
                "no prod role trusts the coordinator credentials workflow");
    }

    @Test
    void prodProofRoleTrustsOnlyTheProdProofWorkflowOnMainForOneHour() {
        Template template = Template.fromStack(synthIdentityStack("prod"));

        template.hasResourceProperties(
                "AWS::IAM::Role",
                Map.of(
                        "RoleName",
                        "submit-prod-proof-role",
                        "MaxSessionDuration",
                        3600,
                        "AssumeRolePolicyDocument",
                        Map.of(
                                "Version",
                                "2012-10-17",
                                "Statement",
                                List.of(
                                        Map.of(
                                                "Effect",
                                                "Allow",
                                                "Action",
                                                "sts:AssumeRoleWithWebIdentity",
                                                "Principal",
                                                Map.of(
                                                        "Federated",
                                                        "arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com"),
                                                "Condition",
                                                Match.exact(
                                                        Map.of(
                                                                "StringEquals",
                                                                Map.of(
                                                                        "token.actions.githubusercontent.com:aud",
                                                                        "sts.amazonaws.com",
                                                                        "token.actions.githubusercontent.com:sub",
                                                                        "repo:diy-accounting-uk/submit.diyaccounting.co.uk:ref:refs/heads/main",
                                                                        "token.actions.githubusercontent.com:job_workflow_ref",
                                                                        "diy-accounting-uk/submit.diyaccounting.co.uk/.github/workflows/prod-proof.yml@refs/heads/main"))))))));
    }

    @Test
    void prodProofRoleHoldsOnlyTheNativeLoginToggleTheTestUserTheHoldAndTheTestUserPurge() {
        Template template = Template.fromStack(synthIdentityStack("prod"));
        var statements = statementsOf(template, roleLogicalId(template, "submit-prod-proof-role"));

        var allowed = statements.stream()
                .filter(statement -> "Allow".equals(statement.get("Effect")))
                .flatMap(statement -> actionsOf(statement).stream())
                .distinct()
                .sorted()
                .toList();
        assertEquals(
                List.of(
                        "cloudformation:DescribeStacks",
                        "cognito-idp:AdminCreateUser",
                        "cognito-idp:AdminDeleteUser",
                        "cognito-idp:AdminGetUser",
                        "cognito-idp:AdminSetUserMFAPreference",
                        "cognito-idp:AdminSetUserPassword",
                        "cognito-idp:AssociateSoftwareToken",
                        "cognito-idp:DescribeUserPoolClient",
                        "cognito-idp:InitiateAuth",
                        "cognito-idp:RespondToAuthChallenge",
                        "cognito-idp:UpdateUserPoolClient",
                        "cognito-idp:VerifySoftwareToken",
                        "dynamodb:DeleteItem",
                        "dynamodb:GetItem",
                        "dynamodb:PutItem",
                        "dynamodb:Query",
                        "secretsmanager:CreateSecret",
                        "secretsmanager:DescribeSecret",
                        "secretsmanager:GetSecretValue",
                        "secretsmanager:PutSecretValue",
                        "ssm:GetParameter",
                        "ssm:PutParameter"),
                allowed);
        for (var statement : statements) {
            assertFalse(
                    "*".equals(statement.get("Resource")), "no statement of the prod-proof role names every resource");
        }
        assertTrue(
                statements.contains(Map.of(
                        "Effect",
                        "Allow",
                        "Action",
                        List.of("ssm:GetParameter", "ssm:PutParameter"),
                        "Resource",
                        "arn:aws:ssm:eu-west-2:111111111111:parameter/submit/prod/native-auth-holders")),
                "the hold is the one parameter the role writes");
        assertTrue(
                statements.contains(Map.of(
                        "Effect",
                        "Deny",
                        "Action",
                        "dynamodb:Scan",
                        "Resource",
                        List.of(
                                "arn:aws:dynamodb:eu-west-2:111111111111:table/prod-env-*",
                                "arn:aws:dynamodb:eu-west-2:111111111111:table/prod-env-*/index/*"))),
                "the prod-proof role denies Scan on every environment table");
        assertTrue(
                statements.contains(Map.of(
                        "Effect",
                        "Allow",
                        "Action",
                        List.of("dynamodb:Query", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem"),
                        "Resource",
                        List.of(
                                "arn:aws:dynamodb:eu-west-2:111111111111:table/prod-env-*",
                                "arn:aws:dynamodb:eu-west-2:111111111111:table/prod-env-*/index/*"))),
                "the prod-proof role reads and writes prod table items by key for the test-user purge");
        assertTrue(
                statements.contains(Map.of(
                        "Effect",
                        "Allow",
                        "Action",
                        List.of("secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"),
                        "Resource",
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:prod/submit/user-sub-hash-salt-??????")),
                "the prod-proof role reads the prod salt for the test-user purge");
    }

    @Test
    void ciHasNoProdProofRole() {
        Template template = Template.fromStack(synthIdentityStack("ci"));
        var json = template.toJSON().toString();
        assertFalse(json.contains("submit-prod-proof-role"), "the ci identity stack has no prod-proof role");
        assertFalse(json.contains("prod-proof.yml"), "no ci role trusts the prod-proof workflow");
    }

    private static String roleLogicalId(Template template, String roleName) {
        var roles = template.findResources(
                "AWS::IAM::Role", Match.objectLike(Map.of("Properties", Map.of("RoleName", roleName))));
        assertEquals(1, roles.size(), "one role named " + roleName);
        return roles.keySet().iterator().next();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> statementsOf(Template template, String roleLogicalId) {
        return template.findResources("AWS::IAM::Policy").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties -> ((List<Object>) properties.get("Roles")).contains(Map.of("Ref", roleLogicalId)))
                .flatMap(properties -> ((List<Map<String, Object>>)
                                ((Map<String, Object>) properties.get("PolicyDocument")).get("Statement"))
                        .stream())
                .toList();
    }

    @SuppressWarnings("unchecked")
    private static List<String> actionsOf(Map<String, Object> statement) {
        var action = statement.get("Action");
        return action instanceof String single ? List.of(single) : (List<String>) action;
    }

    private static String cloudWorkerRoleLogicalId(Template template) {
        var roles = template.findResources(
                "AWS::IAM::Role",
                Match.objectLike(Map.of("Properties", Map.of("RoleName", "submit-ci-cloud-worker-role"))));
        assertEquals(1, roles.size(), "one cloud worker role");
        return roles.keySet().iterator().next();
    }

    @SuppressWarnings("unchecked")
    private static long policiesAttachedTo(Template template, String roleLogicalId) {
        return template.findResources("AWS::IAM::Policy").values().stream()
                .map(resource -> (List<Object>) ((Map<String, Object>) resource.get("Properties")).get("Roles"))
                .filter(roles -> roles.contains(Map.of("Ref", roleLogicalId)))
                .count();
    }

    private static List<String> proxySecretNamesFromScript() throws IOException {
        String script = Files.readString(Path.of("scripts/proxy-secrets.sh"));
        Matcher matcher = Pattern.compile("get_secret (ci/[A-Za-z0-9/_-]+)\\)").matcher(script);
        var names = new java.util.ArrayList<String>();
        while (matcher.find()) {
            names.add(matcher.group(1));
        }
        assertFalse(names.isEmpty(), "no get_secret call found in scripts/proxy-secrets.sh");
        assertFalse(script.contains("get_secret prod/"), "scripts/proxy-secrets.sh reads a prod secret");
        return names;
    }

    @Test
    void mcpClientRotatesRefreshTokens() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        template.hasResourceProperties(
                "AWS::Cognito::UserPoolClient",
                Match.objectLike(Map.of(
                        "ClientName",
                        Match.stringLikeRegexp(".*-mcp-client$"),
                        "RefreshTokenRotation",
                        Map.of("Feature", "ENABLED", "RetryGracePeriodSeconds", 30))));
    }

    @Test
    void mcpClientAllowsTheAdminPasswordFlowForTheReviewerSignIn() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        template.hasResourceProperties(
                "AWS::Cognito::UserPoolClient",
                Match.objectLike(Map.of(
                        "ClientName",
                        Match.stringLikeRegexp(".*-mcp-client$"),
                        "ExplicitAuthFlows",
                        Match.arrayWith(List.of("ALLOW_ADMIN_USER_PASSWORD_AUTH")))));
    }

    @Test
    void onlyTheMcpClientAllowsTheAdminPasswordFlow() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        var clientsWithAdminFlow = template.findResources(
                "AWS::Cognito::UserPoolClient",
                Map.of(
                        "Properties",
                        Map.of("ExplicitAuthFlows", Match.arrayWith(List.of("ALLOW_ADMIN_USER_PASSWORD_AUTH")))));
        assertEquals(1, clientsWithAdminFlow.size());
    }

    @Test
    void theReviewerGroupExistsOnThePool() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        template.resourceCountIs("AWS::Cognito::UserPoolGroup", 1);
        template.hasResourceProperties(
                "AWS::Cognito::UserPoolGroup", Match.objectLike(Map.of("GroupName", "mcp-reviewer")));
    }

    @Test
    void mcpClientIdIsPublishedAsAStackOutputAndAnSsmParameter() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        template.hasOutput("McpUserPoolClientId", Match.anyValue());
        template.hasResourceProperties(
                "AWS::SSM::Parameter", Match.objectLike(Map.of("Name", "/submit/ci/mcp-app-client-id")));
    }

    @Test
    void mcpOauthBlobKeySecretIsGeneratedOncePerEnvironmentAndItsArnPublishedToSsm() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        template.hasResourceProperties(
                "AWS::SecretsManager::Secret",
                Match.objectLike(Map.of(
                        "Name",
                        "ci/submit/mcp/oauth-blob-key",
                        "GenerateSecretString",
                        Match.objectLike(Map.of("PasswordLength", 64, "ExcludePunctuation", true)))));
        template.hasResourceProperties(
                "AWS::SSM::Parameter", Match.objectLike(Map.of("Name", "/submit/ci/mcp-oauth-blob-key-arn")));
    }

    @Test
    void submitClientIdIsPublishedAsAnSsmParameter() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        template.hasResourceProperties(
                "AWS::SSM::Parameter", Match.objectLike(Map.of("Name", "/submit/ci/submit-app-client-id")));
    }

    @Test
    void preTokenGenerationFunctionCanInvokeTheSignInActivityPublishFunctionAndCarriesItsName() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        String expectedFunctionArn = "arn:aws:lambda:eu-west-2:111111111111:function:ci-env-sign-in-activity-publish";

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        Match.stringLikeRegexp(".*-pre-token-generation$"),
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "SIGN_IN_ACTIVITY_FUNCTION_NAME", "ci-env-sign-in-activity-publish")))))));

        Set<String> grantedResources = new HashSet<>();
        for (Map<String, Object> statement : policyStatementsForPreTokenGeneration(template)) {
            var action = statement.get("Action");
            boolean isInvoke = action instanceof List<?> actions
                    ? actions.stream().anyMatch(a -> "lambda:InvokeFunction".equals(a))
                    : "lambda:InvokeFunction".equals(action);
            if (!isInvoke) continue;

            var resource = statement.get("Resource");
            if (resource instanceof List<?> resources) {
                resources.forEach(r -> grantedResources.add(String.valueOf(r)));
            } else {
                grantedResources.add(String.valueOf(resource));
            }
        }

        assertTrue(
                grantedResources.contains(expectedFunctionArn),
                "expected an InvokeFunction grant on " + expectedFunctionArn);
    }

    @Test
    void preSignUpTriggerHasItsLogGroupAndMayOnlyListUsersAndLinkProviders() {
        IdentityStack stack = synthIdentityStack("ci");
        Template template = Template.fromStack(stack);

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        Match.stringLikeRegexp(".*-pre-sign-up$"),
                        "LoggingConfig",
                        Match.objectLike(Map.of("LogGroup", Match.stringLikeRegexp(".*-pre-sign-up$"))))));
        template.hasResourceProperties(
                "AWS::Cognito::UserPool",
                Match.objectLike(Map.of("LambdaConfig", Match.objectLike(Map.of("PreSignUp", Match.anyValue())))));
        template.hasResourceProperties(
                "AWS::Cognito::UserPoolIdentityProvider",
                Match.objectLike(Map.of(
                        "ProviderName",
                        "Google",
                        "AttributeMapping",
                        Match.objectLike(Map.of("email_verified", "email_verified")))));

        List<Map<String, Object>> statements = policyStatementsForFunction(template, "-pre-sign-up");
        Set<Object> actions = new HashSet<>();
        for (Map<String, Object> statement : statements) {
            var action = statement.get("Action");
            if (action instanceof List<?> list) actions.addAll(list);
            else actions.add(action);
            assertEquals("arn:aws:cognito-idp:eu-west-2:111111111111:userpool/*", statement.get("Resource"));
        }
        assertEquals(Set.of("cognito-idp:ListUsers", "cognito-idp:AdminLinkProviderForUser"), actions);
    }

    private static List<Map<String, Object>> policyStatementsForPreTokenGeneration(Template template) {
        return policyStatementsForFunction(template, "-pre-token-generation");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> policyStatementsForFunction(Template template, String functionNameSuffix) {
        String roleLogicalId = null;
        for (var entry : template.findResources("AWS::Lambda::Function").entrySet()) {
            var properties = (Map<String, Object>) entry.getValue().get("Properties");
            if (String.valueOf(properties.get("FunctionName")).endsWith(functionNameSuffix)) {
                var role = (Map<String, Object>) properties.get("Role");
                var getAtt = (List<Object>) role.get("Fn::GetAtt");
                roleLogicalId = String.valueOf(getAtt.get(0));
                break;
            }
        }
        if (roleLogicalId == null) throw new AssertionError("no " + functionNameSuffix + " Lambda function found");

        List<Map<String, Object>> statements = new java.util.ArrayList<>();
        for (Map<String, Object> policy :
                template.findResources("AWS::IAM::Policy").values()) {
            var properties = (Map<String, Object>) policy.get("Properties");
            var roles = (List<Object>) properties.get("Roles");
            String finalRoleLogicalId = roleLogicalId;
            boolean belongsToFunction = roles.stream().anyMatch(r -> {
                if (!(r instanceof Map<?, ?> ref)) return false;
                return finalRoleLogicalId.equals(String.valueOf(ref.get("Ref")));
            });
            if (!belongsToFunction) continue;

            var document = (Map<String, Object>) properties.get("PolicyDocument");
            statements.addAll((List<Map<String, Object>>) document.get("Statement"));
        }
        return statements;
    }

    @Test
    void spreadsheetsBehaviourRoleNameIsFixedPerEnvironment() {
        Template ciTemplate = Template.fromStack(synthIdentityStack("ci"));
        ciTemplate.hasResourceProperties(
                "AWS::IAM::Role", Match.objectLike(Map.of("RoleName", "ci-env-spreadsheets-behaviour-role")));

        Template prodTemplate = Template.fromStack(synthIdentityStack("prod"));
        prodTemplate.hasResourceProperties(
                "AWS::IAM::Role", Match.objectLike(Map.of("RoleName", "prod-env-spreadsheets-behaviour-role")));
    }

    @Test
    @SuppressWarnings("unchecked")
    void spreadsheetsBehaviourRoleTrustsOnlyTheSpreadsheetsRepositoryViaGithubOidc() {
        Template template = Template.fromStack(synthIdentityStack("ci"));

        var role = findRoleProperties(template, "ci-env-spreadsheets-behaviour-role");
        var assumeRolePolicy = (Map<String, Object>) role.get("AssumeRolePolicyDocument");
        var statements = (List<Map<String, Object>>) assumeRolePolicy.get("Statement");
        assertEquals(1, statements.size(), "expected a single trust statement");

        var statement = statements.get(0);
        var principal = (Map<String, Object>) statement.get("Principal");
        var federated = String.valueOf(principal.get("Federated"));
        assertTrue(
                federated.endsWith(":oidc-provider/token.actions.githubusercontent.com"),
                "expected the existing GitHub OIDC provider referenced by ARN, got " + federated);

        var condition = (Map<String, Object>) statement.get("Condition");
        var stringEquals = (Map<String, Object>) condition.get("StringEquals");
        assertEquals("sts.amazonaws.com", stringEquals.get("token.actions.githubusercontent.com:aud"));

        var stringLike = (Map<String, Object>) condition.get("StringLike");
        assertEquals(
                "repo:diy-accounting-uk/spreadsheets.diyaccounting.co.uk:*",
                stringLike.get("token.actions.githubusercontent.com:sub"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void spreadsheetsBehaviourRoleGrantsNoActionOutsideTheApprovedList() {
        Template template = Template.fromStack(synthIdentityStack("ci"));

        Set<String> allowedActions = Set.of(
                "cognito-idp:AdminCreateUser",
                "cognito-idp:AdminDeleteUser",
                "cognito-idp:AdminGetUser",
                "cognito-idp:AdminSetUserPassword",
                "cognito-idp:AdminSetUserMFAPreference",
                "cognito-idp:AssociateSoftwareToken",
                "cognito-idp:VerifySoftwareToken",
                "cognito-idp:InitiateAuth",
                "cognito-idp:RespondToAuthChallenge",
                "cognito-idp:DescribeUserPoolClient",
                "cognito-idp:UpdateUserPoolClient",
                "cloudformation:DescribeStacks",
                "dynamodb:Query",
                "dynamodb:DeleteItem",
                "dynamodb:UpdateItem",
                "dynamodb:PutItem",
                "secretsmanager:CreateSecret",
                "secretsmanager:PutSecretValue",
                "secretsmanager:GetSecretValue",
                "secretsmanager:DescribeSecret");

        Set<String> grantedActions = actionsGrantedToRole(template, "ci-env-spreadsheets-behaviour-role");

        assertFalse(grantedActions.isEmpty(), "expected the role to have at least one granted action");
        var unexpected = grantedActions.stream()
                .filter(action -> !allowedActions.contains(action))
                .toList();
        assertTrue(unexpected.isEmpty(), "granted actions outside the approved list: " + unexpected);
    }

    @Test
    @SuppressWarnings("unchecked")
    void spreadsheetsBehaviourRoleDynamoDbGrantsCoverExactlyTheEightPurgedTablesAndThePassesTable() {
        Template template = Template.fromStack(synthIdentityStack("ci"));

        Set<String> expectedTableArns = Set.of(
                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-receipts",
                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-bundles",
                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-hmrc-api-requests",
                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-bundle-post-async-requests",
                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-bundle-delete-async-requests",
                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-hmrc-vat-return-post-async-requests",
                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-hmrc-vat-return-get-async-requests",
                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-hmrc-vat-obligation-get-async-requests",
                "arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-passes");

        Set<String> grantedResources = new HashSet<>();
        for (Map<String, Object> statement : policyStatementsForRole(template, "ci-env-spreadsheets-behaviour-role")) {
            var action = statement.get("Action");
            boolean isDynamoDbStatement = action instanceof List<?> actions
                    ? actions.stream().anyMatch(a -> String.valueOf(a).startsWith("dynamodb:"))
                    : String.valueOf(action).startsWith("dynamodb:");
            if (!isDynamoDbStatement) continue;

            var resource = statement.get("Resource");
            if (resource instanceof List<?> resources) {
                resources.forEach(r -> grantedResources.add(String.valueOf(r)));
            } else {
                grantedResources.add(String.valueOf(resource));
            }
        }

        assertEquals(expectedTableArns, grantedResources);
    }

    @Test
    void spreadsheetsBehaviourRoleMayPutItemsOnlyOnThePassesTable() {
        Template template = Template.fromStack(synthIdentityStack("ci"));

        Set<String> putItemResources = new HashSet<>();
        for (Map<String, Object> statement : policyStatementsForRole(template, "ci-env-spreadsheets-behaviour-role")) {
            var action = statement.get("Action");
            boolean grantsPutItem = action instanceof List<?> actions
                    ? actions.contains("dynamodb:PutItem")
                    : "dynamodb:PutItem".equals(action);
            if (!grantsPutItem) continue;
            assertEquals("dynamodb:PutItem", action, "PutItem shares its statement with another action");

            var resource = statement.get("Resource");
            if (resource instanceof List<?> resources) {
                resources.forEach(r -> putItemResources.add(String.valueOf(r)));
            } else {
                putItemResources.add(String.valueOf(resource));
            }
        }

        assertEquals(Set.of("arn:aws:dynamodb:eu-west-2:111111111111:table/ci-env-passes"), putItemResources);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> findRoleProperties(Template template, String roleName) {
        for (Map<String, Object> role : template.findResources("AWS::IAM::Role").values()) {
            var properties = (Map<String, Object>) role.get("Properties");
            if (roleName.equals(properties.get("RoleName"))) {
                return properties;
            }
        }
        throw new AssertionError("no IAM role named " + roleName);
    }

    @SuppressWarnings("unchecked")
    private static String findRoleLogicalId(Template template, String roleName) {
        for (var entry : template.findResources("AWS::IAM::Role").entrySet()) {
            var properties = (Map<String, Object>) entry.getValue().get("Properties");
            if (roleName.equals(properties.get("RoleName"))) {
                return entry.getKey();
            }
        }
        throw new AssertionError("no IAM role named " + roleName);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> policyStatementsForRole(Template template, String roleName) {
        String roleLogicalId = findRoleLogicalId(template, roleName);
        List<Map<String, Object>> statements = new java.util.ArrayList<>();
        for (Map<String, Object> policy :
                template.findResources("AWS::IAM::Policy").values()) {
            var properties = (Map<String, Object>) policy.get("Properties");
            var roles = (List<Object>) properties.get("Roles");
            boolean belongsToRole = roles.stream()
                    .map(r -> (Map<String, Object>) r)
                    .anyMatch(ref -> roleLogicalId.equals(ref.get("Ref")));
            if (!belongsToRole) continue;

            var document = (Map<String, Object>) properties.get("PolicyDocument");
            statements.addAll((List<Map<String, Object>>) document.get("Statement"));
        }
        return statements;
    }

    @SuppressWarnings("unchecked")
    private static Set<String> actionsGrantedToRole(Template template, String roleName) {
        Set<String> grantedActions = new HashSet<>();
        for (Map<String, Object> statement : policyStatementsForRole(template, roleName)) {
            var action = statement.get("Action");
            if (action instanceof List<?> actions) {
                actions.forEach(a -> grantedActions.add(String.valueOf(a)));
            } else {
                grantedActions.add(String.valueOf(action));
            }
        }
        return grantedActions;
    }

    @SuppressWarnings("unchecked")
    private static List<String> booksClientCallbackUrls(Template template) {
        var booksClients = template.findResources(
                "AWS::Cognito::UserPoolClient", Map.of("Properties", Map.of("AllowedOAuthFlows", List.of("code"))));
        var booksClient = booksClients.values().stream()
                .filter(resource -> {
                    var properties = (Map<String, Object>) resource.get("Properties");
                    return String.valueOf(properties.get("ClientName")).endsWith("-diya-gl-client");
                })
                .findFirst()
                .orElseThrow(() -> new AssertionError("no books client found"));
        var properties = (Map<String, Object>) booksClient.get("Properties");
        return (List<String>) properties.get("CallbackURLs");
    }

    @SuppressWarnings("unchecked")
    private static List<String> submitClientUrls(Template template, String propertyName) {
        var submitClient = template.findResources("AWS::Cognito::UserPoolClient").values().stream()
                .filter(resource -> {
                    var properties = (Map<String, Object>) resource.get("Properties");
                    return !String.valueOf(properties.get("ClientName")).endsWith("-diya-gl-client");
                })
                .findFirst()
                .orElseThrow(() -> new AssertionError("no submit client found"));
        var properties = (Map<String, Object>) submitClient.get("Properties");
        return (List<String>) properties.get(propertyName);
    }

    private static int claimCiSlotCountFromActionDefault() throws IOException {
        String action = Files.readString(Path.of(".github/actions/claim-ci-slot/action.yml"));
        Matcher matcher = Pattern.compile("slot-count:.*?default: '(\\d+)'", Pattern.DOTALL)
                .matcher(action);
        assertTrue(matcher.find(), "no slot-count default found in claim-ci-slot/action.yml");
        return Integer.parseInt(matcher.group(1));
    }

    private static Set<String> diyaGlBaseUrlHostsFromProbeTestWorkflow() throws IOException {
        String workflow = Files.readString(Path.of(".github/workflows/probe-test.yml"));
        Pattern diyaGlBaseUrlLine = Pattern.compile("(?m)^.*DIYA_GL_BASE_URL:.*$");
        Pattern diyaGlHost = Pattern.compile("https://[A-Za-z0-9.-]*diya-gl\\.co\\.uk/");

        Set<String> hosts = new HashSet<>();
        Matcher lineMatcher = diyaGlBaseUrlLine.matcher(workflow);
        while (lineMatcher.find()) {
            Matcher hostMatcher = diyaGlHost.matcher(lineMatcher.group());
            while (hostMatcher.find()) {
                hosts.add(hostMatcher.group());
            }
        }
        return hosts;
    }
}
