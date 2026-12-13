/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability OPS-112 Provision the API Gateway stack
// - **Use when:** the account's API Gateway with its Lambda integrations needs synthesizing or redeploying.
// - **Does:** ApiStack creates the HTTP API, its stage and domain, and the routes for the auth, account, VAT and billing Lambdas; ApiRoutesStack adds the Income Tax, Companies House and DIYA-GL routes to the same API, so each stack stays under the 500-resource limit. Both use ApiRoutes for routes and authorisers.
// - **Run:** `npm run cdk:synth-environment`; `npm run cdk:synth-application`
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/ApiStack.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/ApiStack.java, infra/main/java/co/uk/diyaccounting/submit/stacks/ApiRoutesStack.java, infra/main/java/co/uk/diyaccounting/submit/stacks/ApiRoutes.java, infra/test/java/co/uk/diyaccounting/submit/stacks/ApiStackTest.java
// - **Keywords:** api gateway, lambda integration, vat endpoints, hmrc endpoints, billing endpoints, cdk stack
// - **Related:** OPS-113, OPS-117
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.AbstractApiLambdaProps;
import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.ArnComponents;
import software.amazon.awscdk.ArnFormat;
import software.amazon.awscdk.CfnOutput;
import software.amazon.awscdk.CfnResource;
import software.amazon.awscdk.CustomResource;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.customresources.Provider;
import software.amazon.awscdk.services.apigatewayv2.ApiMapping;
import software.amazon.awscdk.services.apigatewayv2.CfnStage;
import software.amazon.awscdk.services.apigatewayv2.CorsHttpMethod;
import software.amazon.awscdk.services.apigatewayv2.CorsPreflightOptions;
import software.amazon.awscdk.services.apigatewayv2.DomainName;
import software.amazon.awscdk.services.apigatewayv2.HttpApi;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;
import software.amazon.awscdk.services.certificatemanager.Certificate;
import software.amazon.awscdk.services.certificatemanager.ICertificate;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.MetricOptions;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.FunctionAttributes;
import software.amazon.awscdk.services.lambda.IFunction;
import software.amazon.awscdk.services.lambda.Permission;
import software.amazon.awscdk.services.lambda.Runtime;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.constructs.Construct;

public class ApiStack extends Stack {

    public final HttpApi httpApi;

    /** Route keys this stack created, which ApiRoutesStack must not create again. */
    public final java.util.Set<String> routeKeys;

    @Value.Immutable
    public interface ApiStackProps extends StackProps, SubmitStackProps {

        @Override
        Environment getEnv();

        @Override
        @Value.Default
        default Boolean getCrossRegionReferences() {
            return null;
        }

        @Override
        String envName();

        @Override
        String deploymentName();

        @Override
        String resourceNamePrefix();

        @Override
        String cloudTrailEnabled();

        @Override
        SubmitSharedNames sharedNames();

        List<AbstractApiLambdaProps> lambdaFunctions();

        static ImmutableApiStackProps.Builder builder() {
            return ImmutableApiStackProps.builder();
        }

        String userPoolId();

        String userPoolClientId();

        @Value.Default
        default String booksUserPoolClientId() {
            return "";
        }

        // The submission MCP's own client: its token must reach the same cloud book routes the
        // books client reaches, so its audience joins the books authoriser's own rather than
        // getting a route of its own. Blank until the deploy wiring sets it, the same way
        // booksUserPoolClientId started.
        @Value.Default
        default String mcpUserPoolClientId() {
            return "";
        }

        // The DIYA-GL storage routes' own allow-list (see DiyaGlStack's DIYA_GL_ALLOWED_ORIGINS):
        // reused here so a request an authoriser rejects before any Lambda runs still gets an
        // access-control-allow-origin header for an allow-listed origin, not just a request a
        // handler answers itself.
        @Value.Default
        default String booksAllowedOrigins() {
            return "";
        }

        String customAuthorizerLambdaArn();

        String buildNumber();

        String regionalCertificateArn();
    }

    @Value.Immutable
    public interface EndpointConfig {
        String path();

        HttpMethod httpMethod();

        String lambdaKey();

        static ImmutableEndpointConfig.Builder builder() {
            return ImmutableEndpointConfig.builder();
        }
    }

    public ApiStack(final Construct scope, final String id, final ApiStackProps props) {
        super(scope, id, props);

        Tags.of(this).add("ResourceType", "serverless-web-app");
        Tags.of(this).add("Criticality", "low");
        Tags.of(this).add("DataClassification", "public");
        Tags.of(this).add("BackupRequired", "false");
        Tags.of(this).add("MonitoringEnabled", "true");

        // Create HTTP API Gateway v2.
        //
        // An HTTP API has no per-route CORS and no REST API-style Gateway Responses, so this
        // corsPreflight block is the only place the JWT authoriser's own 401 (and any other error
        // API Gateway generates itself, before a Lambda runs) can carry an
        // access-control-allow-origin header. It reuses the DIYA-GL storage routes' own allow-list
        // (DIYA_GL_ALLOWED_ORIGINS, see diyaGlCors.js) rather than a second one, and only origins on
        // that list are echoed back — everyone else still gets no header. The main submit routes
        // share this same HttpApi, so the same fix covers their authoriser-rejected responses too;
        // in practice CloudFront already stamps access-control-allow-origin: * on every response on
        // that path (see EdgeStack's webResponseHeadersPolicy), so this closes the gap at the API
        // Gateway layer underneath, not a customer-visible one.
        List<String> diyaGlAllowedOrigins = java.util.Arrays.stream(
                        props.booksAllowedOrigins().split(","))
                .map(String::trim)
                .filter(origin -> !origin.isEmpty())
                .toList();
        this.httpApi = HttpApi.Builder.create(this, props.resourceNamePrefix() + "-HttpApi")
                .apiName(props.resourceNamePrefix() + "-api")
                .description(
                        "API Gateway v2 for " + props.resourceNamePrefix() + " (build " + props.buildNumber() + ")")
                .corsPreflight(CorsPreflightOptions.builder()
                        .allowOrigins(diyaGlAllowedOrigins)
                        .allowMethods(List.of(
                                CorsHttpMethod.GET,
                                CorsHttpMethod.POST,
                                CorsHttpMethod.PUT,
                                CorsHttpMethod.DELETE,
                                CorsHttpMethod.OPTIONS))
                        .allowHeaders(
                                List.of("authorization", "content-type", "if-match", "x-request-id", "x-correlationid"))
                        // API Gateway stores expose-header names lowercase; matching that here
                        // avoids stack drift against the deployed resource.
                        .exposeHeaders(List.of("x-request-id", "x-correlationid", "location", "retry-after", "etag"))
                        .maxAge(Duration.seconds(600))
                        .build())
                .build();

        // Create API Gateway custom domain for the deployment domain so API GW accepts
        // the Host header that CloudFront forwards (required for CloudFront-Viewer-Address forwarding)
        ICertificate regionalCert = Certificate.fromCertificateArn(
                this, props.resourceNamePrefix() + "-RegionalCert", props.regionalCertificateArn());

        DomainName deploymentCustomDomain = DomainName.Builder.create(
                        this, props.resourceNamePrefix() + "-CustomDomain")
                .domainName(props.sharedNames().deploymentDomainName)
                .certificate(regionalCert)
                .build();

        ApiMapping.Builder.create(this, props.resourceNamePrefix() + "-ApiMapping")
                .api(this.httpApi)
                .domainName(deploymentCustomDomain)
                .build();

        // Custom resource to clean up external API Gateway custom domain mappings on stack deletion.
        // set-origins creates mappings outside CloudFormation; if not removed before CF deletes the
        // HttpApi, the deletion fails because the $default stage is still referenced.
        // Both cleanup log groups take CloudFormation-generated names: the Lambdas run during
        // stack deletion and ship their last log lines after the named group is gone, recreating
        // it, and a slot's next deployment under the same name then fails on "already exists".
        LogGroup cleanupFnLogGroup = LogGroup.Builder.create(
                        this, props.resourceNamePrefix() + "-ApiGwCleanupFnLogGroup")
                .retention(RetentionDays.THREE_DAYS)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        Function cleanupFn = Function.Builder.create(this, props.resourceNamePrefix() + "-ApiGwCleanupFn")
                .runtime(Runtime.NODEJS_24_X)
                .handler("index.handler")
                .code(Code.fromInline(CLEANUP_LAMBDA_CODE))
                .timeout(Duration.minutes(5))
                .description("Cleans up external API Gateway custom domain mappings on stack deletion")
                .logGroup(cleanupFnLogGroup)
                .build();

        cleanupFn.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("apigateway:GET", "apigateway:DELETE"))
                .resources(List.of("arn:aws:apigateway:" + getRegion() + "::/*"))
                .build());

        // The Provider construct wraps cleanupFn in its own "framework-onEvent" Lambda to run the
        // custom resource protocol; that wrapper needs its own log group, separate from cleanupFn's.
        LogGroup cleanupProviderLogGroup = LogGroup.Builder.create(
                        this, props.resourceNamePrefix() + "-ApiGwCleanupProviderLogGroup")
                .retention(RetentionDays.THREE_DAYS)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        Provider cleanupProvider = Provider.Builder.create(this, props.resourceNamePrefix() + "-ApiGwCleanupProvider")
                .onEventHandler(cleanupFn)
                .logGroup(cleanupProviderLogGroup)
                .build();

        CustomResource.Builder.create(this, props.resourceNamePrefix() + "-ApiGwCleanup")
                .serviceToken(cleanupProvider.getServiceToken())
                .properties(Map.of("ApiId", this.httpApi.getHttpApiId()))
                .build();

        // The access log group is env-scoped: the ObservabilityStack creates and deletes it and
        // holds the single API Gateway resource policy (10 per account). CloudFormation validates
        // the stage's destination exists when the change set is created, so nothing in this
        // stack can create it; an app deployment only references it by ARN, built directly rather
        // than via LogGroup.fromLogGroupName(...).getLogGroupArn() because that appends ":*" (the
        // IAM-policy form for the log group's streams), while API Gateway stores the stage's
        // access-log destination without that suffix. Building it directly here keeps the
        // synthesised template matching the deployed resource.
        assert this.httpApi.getDefaultStage() != null;
        var defaultStage = (CfnStage) this.httpApi.getDefaultStage().getNode().getDefaultChild();
        assert defaultStage != null;

        String apiAccessLogGroupArn = formatArn(ArnComponents.builder()
                .service("logs")
                .resource("log-group")
                .resourceName(props.sharedNames().observability.apiAccessLogGroupName)
                .arnFormat(ArnFormat.COLON_RESOURCE_NAME)
                .build());

        defaultStage.setAccessLogSettings(CfnStage.AccessLogSettingsProperty.builder()
                .destinationArn(apiAccessLogGroupArn)
                .format("{" + "\"requestId\":\"$context.requestId\","
                        + "\"routeKey\":\"$context.routeKey\","
                        + "\"protocol\":\"$context.protocol\","
                        + "\"status\":\"$context.status\","
                        + "\"responseLength\":\"$context.responseLength\","
                        + "\"requestTime\":\"$context.requestTime\","
                        + "\"integrationError\":\"$context.integrationErrorMessage\""
                        + "}")
                .build());
        // Enable AWS X-Ray tracing for the default stage via property override.
        // Some CDK versions don't expose 'tracingEnabled' on CfnStage for HTTP APIs yet.
        // defaultStage.addPropertyOverride("TracingEnabled", true);
        // Note: Execution logs (loggingLevel) and detailed route metrics are not supported for HTTP APIs.
        // Avoid setting defaultRouteSettings to prevent BadRequestException during deployment.

        // Alarm: API Gateway HTTP 5xx errors >= 1 in a 5-minute period
        Alarm.Builder.create(this, props.resourceNamePrefix() + "-Api5xxAlarm")
                .alarmName(props.resourceNamePrefix() + "-api-5xx")
                .metric(this.httpApi
                        .metricServerError()
                        .with(MetricOptions.builder()
                                .period(Duration.minutes(5))
                                .build()))
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .alarmDescription("API Gateway 5xx errors >= 1 for API " + this.httpApi.getApiId())
                .build();

        // Create custom Lambda authorizer for X-Authorization header
        IFunction customAuthorizerLambda = Function.fromFunctionAttributes(
                this,
                props.resourceNamePrefix() + "-CustomAuthorizerLambda",
                FunctionAttributes.builder()
                        .functionArn(props.customAuthorizerLambdaArn())
                        .sameEnvironment(true)
                        .build());

        // Ensure API Gateway can invoke the custom authorizer Lambda explicitly (robust across regions).
        // The grant covers every route on this API, ApiRoutesStack's included.
        customAuthorizerLambda.addPermission(
                props.resourceNamePrefix() + "-AllowInvokeAuthorizerFromHttpApi",
                Permission.builder()
                        .action("lambda:InvokeFunction")
                        .principal(new ServicePrincipal("apigateway.amazonaws.com"))
                        .sourceArn("arn:aws:execute-api:" + this.getRegion() + ":" + this.getAccount() + ":"
                                + this.httpApi.getApiId() + "/*")
                        .build());

        ApiRoutes routes = new ApiRoutes(
                this,
                this.httpApi,
                props.resourceNamePrefix(),
                props.userPoolId(),
                props.userPoolClientId(),
                props.booksUserPoolClientId(),
                props.mcpUserPoolClientId(),
                customAuthorizerLambda);
        routes.addAll(props.lambdaFunctions());
        this.routeKeys = routes.routeKeys();
        deleteAuthorizersOneAtATimeAfterTheRestOfTheApi();

        // Outputs
        cfnOutput(this, "HttpApiId", this.httpApi.getHttpApiId());

        // Export the API Gateway URL for cross-stack reference
        CfnOutput.Builder.create(this, "HttpApiUrl")
                .value(this.httpApi.getUrl())
                .exportName(props.resourceNamePrefix() + "-HttpApiUrl")
                .description("API Gateway v2 URL for " + props.resourceNamePrefix())
                .build();

        infof(
                "ApiStack %s created successfully for %s with API Gateway URL: %s",
                this.getNode().getId(), props.resourceNamePrefix(), this.httpApi.getUrl());
    }

    /**
     * CloudFormation deletes resources that do not depend on each other in parallel, and API Gateway
     * throttles the DeleteAuthorizer calls that arrive together with each other and with the stack's
     * other API Gateway deletes, which fails the stack delete. Each authorizer here depends on the one
     * before it, so they delete one at a time, and every other API Gateway resource of the stack except
     * the API itself depends on the last authorizer, so it deletes before any authorizer starts.
     */
    private void deleteAuthorizersOneAtATimeAfterTheRestOfTheApi() {
        List<CfnResource> apiGatewayResources = this.getNode().findAll().stream()
                .filter(CfnResource.class::isInstance)
                .map(CfnResource.class::cast)
                .filter(resource -> resource.getCfnResourceType().startsWith(API_GATEWAY_V2_TYPE_PREFIX))
                .toList();
        List<CfnResource> authorizers = apiGatewayResources.stream()
                .filter(resource -> AUTHORIZER_TYPE.equals(resource.getCfnResourceType()))
                .toList();
        if (authorizers.isEmpty()) return;
        for (int index = 1; index < authorizers.size(); index++) {
            authorizers.get(index).addDependency(authorizers.get(index - 1));
        }
        CfnResource lastAuthorizer = authorizers.get(authorizers.size() - 1);
        apiGatewayResources.stream()
                .filter(resource -> !AUTHORIZER_TYPE.equals(resource.getCfnResourceType()))
                .filter(resource -> !API_TYPE.equals(resource.getCfnResourceType()))
                .forEach(resource -> resource.addDependency(lastAuthorizer));
    }

    private static final String API_GATEWAY_V2_TYPE_PREFIX = "AWS::ApiGatewayV2::";
    private static final String AUTHORIZER_TYPE = "AWS::ApiGatewayV2::Authorizer";
    private static final String API_TYPE = "AWS::ApiGatewayV2::Api";

    // Inline Node.js Lambda that cleans up external API Gateway custom domain mappings on Delete.
    // On Create/Update it is a no-op. All errors are caught and logged — best-effort only.
    private static final String CLEANUP_LAMBDA_CODE =
            """
            const { ApiGatewayV2Client, GetDomainNamesCommand, GetApiMappingsCommand,
                    DeleteApiMappingCommand, DeleteDomainNameCommand } = require("@aws-sdk/client-apigatewayv2");
            exports.handler = async (event) => {
              console.log("Event:", JSON.stringify(event));
              if (event.RequestType !== "Delete") {
                return { PhysicalResourceId: event.PhysicalResourceId || "cleanup-noop" };
              }
              const apiId = event.ResourceProperties.ApiId;
              if (!apiId) {
                console.log("No ApiId provided, skipping");
                return { PhysicalResourceId: "cleanup-no-api-id" };
              }
              const client = new ApiGatewayV2Client({});
              try {
                let nextToken;
                do {
                  const domainResp = await client.send(new GetDomainNamesCommand({ NextToken: nextToken }));
                  const domains = domainResp.Items || [];
                  for (const domain of domains) {
                    const domainName = domain.DomainName;
                    try {
                      const mapResp = await client.send(new GetApiMappingsCommand({ DomainName: domainName }));
                      const mappings = mapResp.Items || [];
                      const ourMappings = mappings.filter(m => m.ApiId === apiId);
                      for (const m of ourMappings) {
                        console.log(`Deleting mapping ${m.ApiMappingId} from domain ${domainName}`);
                        try {
                          await client.send(new DeleteApiMappingCommand({
                            DomainName: domainName, ApiMappingId: m.ApiMappingId
                          }));
                        } catch (e) { console.log(`Delete mapping error (ignored): ${e.message}`); }
                      }
                      if (ourMappings.length > 0 && ourMappings.length === mappings.length) {
                        console.log(`Deleting domain ${domainName} (all mappings were ours)`);
                        try {
                          await client.send(new DeleteDomainNameCommand({ DomainName: domainName }));
                        } catch (e) { console.log(`Delete domain error (ignored): ${e.message}`); }
                      }
                    } catch (e) { console.log(`Error processing domain ${domainName} (ignored): ${e.message}`); }
                  }
                  nextToken = domainResp.NextToken;
                } while (nextToken);
              } catch (e) { console.log(`Cleanup error (ignored): ${e.message}`); }
              return { PhysicalResourceId: event.PhysicalResourceId || "cleanup-noop" };
            };
            """;
}
