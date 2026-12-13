/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.ApiLambdaProps;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;

class ApiStackTest {

    private static final String USER_POOL_CLIENT_ID = "main-client-id";
    private static final String BOOKS_USER_POOL_CLIENT_ID = "books-client-id";
    private static final String MCP_USER_POOL_CLIENT_ID = "mcp-client-id";
    private static final String BOOKS_ALLOWED_ORIGINS =
            "https://ci-spreadsheets.diyaccounting.co.uk,http://localhost:3000";

    private static ApiStack synthApiStack() {
        return synthApiStack("");
    }

    private static ApiStack synthApiStack(String mcpUserPoolClientId) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        var regularRoute = ApiLambdaProps.builder()
                .idPrefix("regular")
                .ingestFunctionName("test-regular-fn")
                .ingestHandler("app/functions/test/regular.ingestHandler")
                .ingestLambdaArn("arn:aws:lambda:eu-west-2:111111111111:function:test-regular-fn")
                .ingestProvisionedConcurrencyAliasArn(
                        "arn:aws:lambda:eu-west-2:111111111111:function:test-regular-fn:pc")
                .provisionedConcurrencyAliasName("pc")
                .baseImageTag("latest")
                .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                .httpMethod(HttpMethod.GET)
                .urlPath("/api/v1/regular")
                .jwtAuthorizer(true)
                .customAuthorizer(false)
                .build();

        var booksPutRoute = ApiLambdaProps.builder()
                .idPrefix("books-put")
                .ingestFunctionName("test-books-put-fn")
                .ingestHandler("app/functions/books/booksPut.ingestHandler")
                .ingestLambdaArn("arn:aws:lambda:eu-west-2:111111111111:function:test-books-put-fn")
                .ingestProvisionedConcurrencyAliasArn(
                        "arn:aws:lambda:eu-west-2:111111111111:function:test-books-put-fn:pc")
                .provisionedConcurrencyAliasName("pc")
                .baseImageTag("latest")
                .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                .httpMethod(HttpMethod.PUT)
                .urlPath("/api/v1/books/{bookId}")
                .jwtAuthorizer(false)
                .customAuthorizer(false)
                .booksJwtAuthorizer(true)
                .optionsPreflightRoute(true)
                .build();

        var booksDeleteRoute = ApiLambdaProps.builder()
                .idPrefix("books-delete")
                .ingestFunctionName("test-books-delete-fn")
                .ingestHandler("app/functions/books/booksDelete.ingestHandler")
                .ingestLambdaArn("arn:aws:lambda:eu-west-2:111111111111:function:test-books-delete-fn")
                .ingestProvisionedConcurrencyAliasArn(
                        "arn:aws:lambda:eu-west-2:111111111111:function:test-books-delete-fn:pc")
                .provisionedConcurrencyAliasName("pc")
                .baseImageTag("latest")
                .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                .httpMethod(HttpMethod.DELETE)
                .urlPath("/api/v1/books/{bookId}")
                .jwtAuthorizer(false)
                .customAuthorizer(false)
                .booksJwtAuthorizer(true)
                .optionsPreflightRoute(true)
                .build();

        var billingCheckoutRoute = ApiLambdaProps.builder()
                .idPrefix("billing-checkout")
                .ingestFunctionName("test-billing-checkout-fn")
                .ingestHandler("app/functions/billing/billingCheckoutPost.ingestHandler")
                .ingestLambdaArn("arn:aws:lambda:eu-west-2:111111111111:function:test-billing-checkout-fn")
                .ingestProvisionedConcurrencyAliasArn(
                        "arn:aws:lambda:eu-west-2:111111111111:function:test-billing-checkout-fn:pc")
                .provisionedConcurrencyAliasName("pc")
                .baseImageTag("latest")
                .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                .httpMethod(HttpMethod.POST)
                .urlPath("/api/v1/billing/checkout")
                .jwtAuthorizer(false)
                .customAuthorizer(false)
                .billingJwtAuthorizer(true)
                .build();

        var sessionSignOutRoute = ApiLambdaProps.builder()
                .idPrefix("session-sign-out")
                .ingestFunctionName("test-session-sign-out-fn")
                .ingestHandler("app/functions/account/sessionSignOutPost.ingestHandler")
                .ingestLambdaArn("arn:aws:lambda:eu-west-2:111111111111:function:test-session-sign-out-fn")
                .ingestProvisionedConcurrencyAliasArn(
                        "arn:aws:lambda:eu-west-2:111111111111:function:test-session-sign-out-fn:pc")
                .provisionedConcurrencyAliasName("pc")
                .baseImageTag("latest")
                .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                .httpMethod(HttpMethod.POST)
                .urlPath("/api/v1/session/sign-out")
                .jwtAuthorizer(false)
                .customAuthorizer(false)
                .allClientsJwtAuthorizer(true)
                .optionsPreflightRoute(true)
                .build();

        return new ApiStack(
                app,
                "TestApiStack",
                ApiStack.ApiStackProps.builder()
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
                        .lambdaFunctions(List.of(
                                regularRoute,
                                booksPutRoute,
                                booksDeleteRoute,
                                billingCheckoutRoute,
                                sessionSignOutRoute))
                        .userPoolId("eu-west-2_123456789")
                        .userPoolClientId(USER_POOL_CLIENT_ID)
                        .booksUserPoolClientId(BOOKS_USER_POOL_CLIENT_ID)
                        .mcpUserPoolClientId(mcpUserPoolClientId)
                        .booksAllowedOrigins(BOOKS_ALLOWED_ORIGINS)
                        .customAuthorizerLambdaArn(
                                "arn:aws:lambda:eu-west-2:111111111111:function:test-custom-authorizer")
                        .buildNumber("test")
                        .regionalCertificateArn(
                                "arn:aws:acm:eu-west-2:111111111111:certificate/00000000-0000-0000-0000-000000000000")
                        .build());
    }

    @Test
    void createsFourJwtAuthorisersScopedToMainBooksBillingAndAllClientIds() {
        ApiStack stack = synthApiStack();
        Template template = Template.fromStack(stack);

        template.resourceCountIs("AWS::ApiGatewayV2::Authorizer", 4);
        template.hasResourceProperties(
                "AWS::ApiGatewayV2::Authorizer",
                Match.objectLike(Map.of(
                        "JwtConfiguration", Match.objectLike(Map.of("Audience", List.of(USER_POOL_CLIENT_ID))))));
        template.hasResourceProperties(
                "AWS::ApiGatewayV2::Authorizer",
                Match.objectLike(Map.of(
                        "JwtConfiguration",
                        Match.objectLike(
                                Map.of("Audience", List.of(BOOKS_USER_POOL_CLIENT_ID, USER_POOL_CLIENT_ID))))));
        template.hasResourceProperties(
                "AWS::ApiGatewayV2::Authorizer",
                Match.objectLike(Map.of(
                        "JwtConfiguration",
                        Match.objectLike(
                                Map.of("Audience", List.of(USER_POOL_CLIENT_ID, BOOKS_USER_POOL_CLIENT_ID))))));
        // The billing and all-clients authorisers share this same two-client audience until an
        // mcpUserPoolClientId is configured, but both still count toward the 4 asserted above.
    }

    @Test
    void aSignOutRouteIsAuthorisedByTheAllClientsAuthoriserAcceptingEveryClientId() {
        ApiStack stack = synthApiStack(MCP_USER_POOL_CLIENT_ID);
        Template template = Template.fromStack(stack);

        var allClientsAuthorizers = template.findResources(
                "AWS::ApiGatewayV2::Authorizer",
                Map.of(
                        "Properties",
                        Map.of(
                                "JwtConfiguration",
                                Map.of(
                                        "Audience",
                                        List.of(
                                                USER_POOL_CLIENT_ID,
                                                BOOKS_USER_POOL_CLIENT_ID,
                                                MCP_USER_POOL_CLIENT_ID)))));
        assertEquals(1, allClientsAuthorizers.size(), "expected exactly one all-clients authoriser");
        String allClientsAuthorizerId =
                allClientsAuthorizers.keySet().iterator().next();

        var signOutRoutes = template.findResources(
                "AWS::ApiGatewayV2::Route", Map.of("Properties", Map.of("RouteKey", "POST /api/v1/session/sign-out")));
        assertEquals(1, signOutRoutes.size());
        assertEquals(
                allClientsAuthorizerId,
                refOf(((Map<?, ?>) signOutRoutes.values().iterator().next()).get("Properties"), "AuthorizerId"));
    }

    @Test
    void aBooksRouteIsAuthorisedByTheBooksAuthoriserNotTheMainOne() {
        ApiStack stack = synthApiStack();
        Template template = Template.fromStack(stack);

        String mainAuthorizerId = authorizerLogicalIdForAudience(template, List.of(USER_POOL_CLIENT_ID));
        String booksAuthorizerId =
                authorizerLogicalIdForAudience(template, List.of(BOOKS_USER_POOL_CLIENT_ID, USER_POOL_CLIENT_ID));

        var putRoutes = template.findResources(
                "AWS::ApiGatewayV2::Route", Map.of("Properties", Map.of("RouteKey", "PUT /api/v1/books/{bookId}")));
        assertEquals(1, putRoutes.size());
        assertEquals(
                booksAuthorizerId,
                refOf(((Map<?, ?>) putRoutes.values().iterator().next()).get("Properties"), "AuthorizerId"));

        var regularRoutes = template.findResources(
                "AWS::ApiGatewayV2::Route", Map.of("Properties", Map.of("RouteKey", "GET /api/v1/regular")));
        assertEquals(1, regularRoutes.size());
        assertEquals(
                mainAuthorizerId,
                refOf(((Map<?, ?>) regularRoutes.values().iterator().next()).get("Properties"), "AuthorizerId"));
    }

    @Test
    void aBillingRouteIsAuthorisedByItsOwnAuthoriserAcceptingBothAudiencesSeparateFromTheAllClientsOne() {
        ApiStack stack = synthApiStack();
        Template template = Template.fromStack(stack);

        var checkoutRoutes = template.findResources(
                "AWS::ApiGatewayV2::Route", Map.of("Properties", Map.of("RouteKey", "POST /api/v1/billing/checkout")));
        assertEquals(1, checkoutRoutes.size());
        String billingAuthorizerId =
                refOf(((Map<?, ?>) checkoutRoutes.values().iterator().next()).get("Properties"), "AuthorizerId");
        assertEquals(
                List.of(USER_POOL_CLIENT_ID, BOOKS_USER_POOL_CLIENT_ID), jwtAudienceOf(template, billingAuthorizerId));

        // Without an mcpUserPoolClientId configured, the all-clients authoriser accepts this
        // same pair of audiences, but it must still be a construct of its own: two routes each
        // get their own authoriser even when today's audience lists happen to match.
        var signOutRoutes = template.findResources(
                "AWS::ApiGatewayV2::Route", Map.of("Properties", Map.of("RouteKey", "POST /api/v1/session/sign-out")));
        assertEquals(1, signOutRoutes.size());
        String allClientsAuthorizerId =
                refOf(((Map<?, ?>) signOutRoutes.values().iterator().next()).get("Properties"), "AuthorizerId");
        assertTrue(
                !billingAuthorizerId.equals(allClientsAuthorizerId),
                "expected the billing and all-clients routes to use distinct authoriser resources");
    }

    @Test
    void aBooksRouteAcceptsTheBooksTheSubmitOrTheMcpClientOnceAnMcpClientIdIsConfigured() {
        ApiStack stack = synthApiStack(MCP_USER_POOL_CLIENT_ID);
        Template template = Template.fromStack(stack);

        var booksAuthorizers = template.findResources(
                "AWS::ApiGatewayV2::Authorizer",
                Map.of(
                        "Properties",
                        Map.of(
                                "JwtConfiguration",
                                Map.of(
                                        "Audience",
                                        List.of(
                                                BOOKS_USER_POOL_CLIENT_ID,
                                                USER_POOL_CLIENT_ID,
                                                MCP_USER_POOL_CLIENT_ID)))));
        assertEquals(1, booksAuthorizers.size(), "expected exactly one books authoriser accepting the three audiences");
        String booksAuthorizerId = booksAuthorizers.keySet().iterator().next();

        var putRoutes = template.findResources(
                "AWS::ApiGatewayV2::Route", Map.of("Properties", Map.of("RouteKey", "PUT /api/v1/books/{bookId}")));
        assertEquals(1, putRoutes.size());
        assertEquals(
                booksAuthorizerId,
                refOf(((Map<?, ?>) putRoutes.values().iterator().next()).get("Properties"), "AuthorizerId"));
    }

    @Test
    void aRegularRouteAcceptsEitherTheMainOrTheMcpClientOnceAnMcpClientIdIsConfigured() {
        ApiStack stack = synthApiStack(MCP_USER_POOL_CLIENT_ID);
        Template template = Template.fromStack(stack);

        var mainAuthorizers = template.findResources(
                "AWS::ApiGatewayV2::Authorizer",
                Map.of(
                        "Properties",
                        Map.of(
                                "JwtConfiguration",
                                Map.of("Audience", List.of(USER_POOL_CLIENT_ID, MCP_USER_POOL_CLIENT_ID)))));
        assertEquals(1, mainAuthorizers.size(), "expected exactly one main authoriser accepting both audiences");
        String mainAuthorizerId = mainAuthorizers.keySet().iterator().next();

        var regularRoutes = template.findResources(
                "AWS::ApiGatewayV2::Route", Map.of("Properties", Map.of("RouteKey", "GET /api/v1/regular")));
        assertEquals(1, regularRoutes.size());
        assertEquals(
                mainAuthorizerId,
                refOf(((Map<?, ?>) regularRoutes.values().iterator().next()).get("Properties"), "AuthorizerId"));
    }

    @Test
    void theHttpApiCarriesCorsForAnAllowListedOriginSoAnAuthoriserRejection401AlsoGetsIt() {
        ApiStack stack = synthApiStack();
        Template template = Template.fromStack(stack);

        // An HTTP API has no REST API-style Gateway Responses, so this CorsConfiguration is the
        // only way a 401 the JWT authoriser answers itself (before any Lambda runs) can carry
        // access-control-allow-origin. Matching commit 40fb5c13's allow-list (BOOKS_ALLOWED_ORIGINS)
        // means only those origins are echoed back — everyone else still gets no header.
        template.hasResourceProperties(
                "AWS::ApiGatewayV2::Api",
                Match.objectLike(Map.of(
                        "CorsConfiguration",
                        Match.objectLike(Map.of(
                                "AllowOrigins",
                                List.of("https://ci-spreadsheets.diyaccounting.co.uk", "http://localhost:3000"),
                                "AllowMethods",
                                Match.arrayWith(List.of("GET", "PUT", "DELETE", "OPTIONS")),
                                "AllowHeaders",
                                Match.arrayWith(List.of("authorization", "content-type", "if-match")),
                                "ExposeHeaders",
                                Match.arrayWith(List.of("etag")),
                                "MaxAge",
                                600)))));
    }

    @Test
    void theDefaultStageAccessLogDestinationArnHasNoTrailingWildcardSuffix() {
        ApiStack stack = synthApiStack();
        Template template = Template.fromStack(stack);

        // LogGroup.fromLogGroupName(...).getLogGroupArn() appends ":*" (the IAM-policy form for
        // the log group's streams), but API Gateway stores the stage's access-log destination
        // without that suffix. Asserting the suffix-free form here keeps the synthesised template
        // matching the deployed resource and catches a regression back to getLogGroupArn(). CDK
        // renders the ARN as an Fn::Join because the partition is a stack pseudo-parameter, so the
        // suffix-free log group name is asserted as the last segment of that join.
        Map<String, Object> expectedDestinationArn = Map.of(
                "Fn::Join",
                List.of(
                        "",
                        List.of(
                                "arn:",
                                Map.of("Ref", "AWS::Partition"),
                                ":logs:eu-west-2:111111111111:log-group:"
                                        + SubmitSharedNames.forDocs().observability.apiAccessLogGroupName)));

        template.hasResourceProperties(
                "AWS::ApiGatewayV2::Stage",
                Match.objectLike(Map.of(
                        "AccessLogSettings", Match.objectLike(Map.of("DestinationArn", expectedDestinationArn)))));
    }

    @Test
    @SuppressWarnings("unchecked")
    void accessLogNamesTheRouteAndNeverTheRequestPath() {
        Template template = Template.fromStack(synthApiStack());
        var stages = template.findResources("AWS::ApiGatewayV2::Stage");
        assertEquals(1, stages.size());
        var properties =
                (Map<String, Object>) ((Map<?, ?>) stages.values().iterator().next()).get("Properties");
        var format = (String) ((Map<String, Object>) properties.get("AccessLogSettings")).get("Format");
        assertTrue(format.contains("$context.routeKey"), format);
        assertFalse(format.contains("$context.path"), "a path can carry a link or calendar token: " + format);
        assertFalse(format.contains("$context.rawPath"), format);
    }

    @Test
    void oneUnauthenticatedOptionsRouteIsCreatedPerBooksPathNotPerLambda() {
        ApiStack stack = synthApiStack();
        Template template = Template.fromStack(stack);

        var optionsRoutes = template.findResources(
                "AWS::ApiGatewayV2::Route", Map.of("Properties", Map.of("RouteKey", "OPTIONS /api/v1/books/{bookId}")));
        assertEquals(1, optionsRoutes.size(), "PUT and DELETE share one path, so only one OPTIONS route");

        @SuppressWarnings("unchecked")
        var properties = (Map<String, Object>)
                ((Map<?, ?>) optionsRoutes.values().iterator().next()).get("Properties");
        assertFalse(properties.containsKey("AuthorizerId"), "OPTIONS preflight must not require an authorizer");
    }

    @Test
    void theSignOutRouteAlsoGetsAnUnauthenticatedOptionsPreflightRoute() {
        ApiStack stack = synthApiStack();
        Template template = Template.fromStack(stack);

        var optionsRoutes = template.findResources(
                "AWS::ApiGatewayV2::Route",
                Map.of("Properties", Map.of("RouteKey", "OPTIONS /api/v1/session/sign-out")));
        assertEquals(1, optionsRoutes.size());

        @SuppressWarnings("unchecked")
        var properties = (Map<String, Object>)
                ((Map<?, ?>) optionsRoutes.values().iterator().next()).get("Properties");
        assertFalse(properties.containsKey("AuthorizerId"), "OPTIONS preflight must not require an authorizer");
    }

    @Test
    void theAuthorisersDependOnEachOtherInAChainSoTheyDeleteOneAtATime() {
        ApiStack stack = synthApiStack();
        Template template = Template.fromStack(stack);
        var authorizerIds =
                template.findResources("AWS::ApiGatewayV2::Authorizer").keySet();
        assertEquals(4, authorizerIds.size());

        Map<String, List<String>> authorizerDependencies = new java.util.HashMap<>();
        for (String authorizerId : authorizerIds) {
            authorizerDependencies.put(
                    authorizerId,
                    dependsOnOf(template, authorizerId).stream()
                            .filter(authorizerIds::contains)
                            .toList());
        }
        var first = authorizerDependencies.entrySet().stream()
                .filter(entry -> entry.getValue().isEmpty())
                .map(Map.Entry::getKey)
                .toList();
        assertEquals(1, first.size(), "exactly one authoriser depends on no other authoriser");
        for (var entry : authorizerDependencies.entrySet()) {
            if (entry.getKey().equals(first.get(0))) continue;
            assertEquals(1, entry.getValue().size(), entry.getKey() + " depends on exactly one other authoriser");
        }
        assertEquals(
                authorizerIds.size() - 1,
                authorizerDependencies.values().stream()
                        .flatMap(List::stream)
                        .distinct()
                        .count(),
                "no two authorisers depend on the same one, so the chain does not branch");
    }

    @Test
    void everyRouteIntegrationAndStageDependsOnTheLastAuthoriserSoTheyDeleteBeforeAnyAuthoriser() {
        ApiStack stack = synthApiStack();
        Template template = Template.fromStack(stack);
        var authorizerIds =
                template.findResources("AWS::ApiGatewayV2::Authorizer").keySet();
        var dependedOnByAnAuthorizer = authorizerIds.stream()
                .flatMap(authorizerId -> dependsOnOf(template, authorizerId).stream())
                .collect(java.util.stream.Collectors.toSet());
        var last = authorizerIds.stream()
                .filter(authorizerId -> !dependedOnByAnAuthorizer.contains(authorizerId))
                .toList();
        assertEquals(1, last.size(), "exactly one authoriser ends the chain");

        for (String type :
                List.of("AWS::ApiGatewayV2::Route", "AWS::ApiGatewayV2::Integration", "AWS::ApiGatewayV2::Stage")) {
            var resourceIds = template.findResources(type).keySet();
            assertFalse(resourceIds.isEmpty(), "the stack holds a " + type);
            for (String resourceId : resourceIds) {
                assertTrue(
                        dependsOnOf(template, resourceId).contains(last.get(0)),
                        resourceId + " (" + type + ") depends on the last authoriser " + last.get(0));
            }
        }
        assertTrue(
                dependsOnOf(
                                template,
                                template.findResources("AWS::ApiGatewayV2::Api")
                                        .keySet()
                                        .iterator()
                                        .next())
                        .stream()
                        .noneMatch(authorizerIds::contains),
                "the HTTP API itself depends on no authoriser");
    }

    @SuppressWarnings("unchecked")
    private static List<String> dependsOnOf(Template template, String logicalId) {
        var resources = (Map<String, Object>) template.toJSON().get("Resources");
        var resource = (Map<String, Object>) resources.get(logicalId);
        Object dependsOn = resource.get("DependsOn");
        if (dependsOn == null) return List.of();
        if (dependsOn instanceof String single) return List.of(single);
        return (List<String>) dependsOn;
    }

    @SuppressWarnings("unchecked")
    private static String authorizerLogicalIdForAudience(Template template, List<String> audience) {
        var authorizers = template.findResources(
                "AWS::ApiGatewayV2::Authorizer",
                Map.of("Properties", Map.of("JwtConfiguration", Map.of("Audience", audience))));
        assertEquals(1, authorizers.size(), "expected exactly one authorizer with audience " + audience);
        return authorizers.keySet().iterator().next();
    }

    @SuppressWarnings("unchecked")
    private static String refOf(Object propertiesObject, String key) {
        var properties = (Map<String, Object>) propertiesObject;
        assertTrue(properties.containsKey(key), "expected property " + key);
        var ref = (Map<String, Object>) properties.get(key);
        return (String) ref.get("Ref");
    }

    @SuppressWarnings("unchecked")
    private static List<String> jwtAudienceOf(Template template, String authorizerLogicalId) {
        var authorizers = template.findResources("AWS::ApiGatewayV2::Authorizer");
        var authorizer = (Map<String, Object>) authorizers.get(authorizerLogicalId);
        assertTrue(authorizer != null, "expected an authorizer with logical id " + authorizerLogicalId);
        var properties = (Map<String, Object>) authorizer.get("Properties");
        var jwtConfiguration = (Map<String, Object>) properties.get("JwtConfiguration");
        return (List<String>) jwtConfiguration.get("Audience");
    }
}
