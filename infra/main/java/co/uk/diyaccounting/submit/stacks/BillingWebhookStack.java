/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability BILL-38 CDK: billing webhook stack
// - **Use when:** tracing or changing the always-on webhook endpoint that must survive application stack teardown.
// - **Does:** The BillingWebhookStack.java construct is a separate, environment-level stack that is never torn down. Stripe webhook deliveries succeed even while application stacks are destroyed. It runs the webhook Lambda behind its own API Gateway domain with zero provisioned concurrency, since Stripe retries cold starts.
// - **Run:** no command; see Does and Entry
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/BillingWebhookStack.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/BillingWebhookStack.java
// - **Keywords:** cdk, webhook stack, environment-level stack, never torn down, stripe retry, provisioned concurrency
// - **Related:** BILL-28, BILL-37
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.constructs.LambdaProps;
import co.uk.diyaccounting.submit.utils.IntegrationCallAccess;
import co.uk.diyaccounting.submit.utils.KindCdk;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.Route53AliasUpsert;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.aws_apigatewayv2_integrations.HttpLambdaIntegration;
import software.amazon.awscdk.customresources.AwsCustomResource;
import software.amazon.awscdk.customresources.AwsSdkCall;
import software.amazon.awscdk.customresources.PhysicalResourceId;
import software.amazon.awscdk.services.apigatewayv2.ApiMapping;
import software.amazon.awscdk.services.apigatewayv2.DomainName;
import software.amazon.awscdk.services.apigatewayv2.HttpApi;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;
import software.amazon.awscdk.services.apigatewayv2.HttpRoute;
import software.amazon.awscdk.services.apigatewayv2.HttpRouteKey;
import software.amazon.awscdk.services.certificatemanager.Certificate;
import software.amazon.awscdk.services.certificatemanager.ICertificate;
import software.amazon.awscdk.services.dynamodb.ITable;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.events.Schedule;
import software.amazon.awscdk.services.events.targets.LambdaFunction;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.lambda.Architecture;
import software.amazon.awscdk.services.lambda.CfnEventSourceMapping;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.Permission;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.amazon.awscdk.services.route53.HostedZone;
import software.amazon.awscdk.services.route53.HostedZoneAttributes;
import software.amazon.awscdk.services.route53.IHostedZone;
import software.constructs.Construct;

/**
 * Environment-level stack for the Stripe billing webhook endpoint.
 *
 * This stack is long-lived (never torn down) so Stripe webhook deliveries
 * always succeed, even when application stacks are destroyed. Uses 0
 * provisioned concurrency — Stripe's built-in retry handles cold starts.
 */
public class BillingWebhookStack extends Stack {

    // The bundles that grant the DIYA-GL resident tier: resident-pro and every bundle that includes
    // it, as personalBundleIds() in app/services/diyaGlEntitlement.js reads them from the catalogue.
    public static final List<String> DIYA_GL_RESIDENT_BUNDLE_IDS =
            List.of("resident-pro", "resident-tax-agent", "resident-pro-comp");

    // An INSERT, MODIFY or REMOVE of a bundle that grants the resident tier. The record's key
    // carries the bundle id whatever the change, so a redeemed pass (no old image) and a removed
    // bundle with no subscription status both reach the function.
    public static final String BUNDLE_LAPSE_FILTER_PATTERN = "{\"eventName\":[\"INSERT\",\"MODIFY\",\"REMOVE\"],"
            + "\"dynamodb\":{\"Keys\":{\"bundleId\":{\"S\":["
            + DIYA_GL_RESIDENT_BUNDLE_IDS.stream().map(id -> "\"" + id + "\"").collect(Collectors.joining(","))
            + "]}}}}";

    public Function diyaGlBundleLapseFunction;
    public CfnEventSourceMapping diyaGlBundleLapseStreamMapping;
    public Rule diyaGlBundleLapseSchedule;

    @Value.Immutable
    public interface BillingWebhookStackProps extends StackProps, SubmitStackProps {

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

        /** Docker image tag for the Lambda (ECR image) */
        String baseImageTag();

        /** Hosted zone name for Route53 DNS records */
        String hostedZoneName();

        /** Hosted zone ID for Route53 DNS records */
        String hostedZoneId();

        /** Regional ACM certificate ARN (eu-west-2) for API Gateway custom domain */
        String regionalCertificateArn();

        /** Stripe secret key ARN (live mode) */
        @Value.Default
        default String stripeSecretKeyArn() {
            return "";
        }

        /** Stripe test secret key ARN */
        @Value.Default
        default String stripeTestSecretKeyArn() {
            return "";
        }

        /** Stripe webhook signing secret ARN (live mode) */
        @Value.Default
        default String stripeWebhookSecretArn() {
            return "";
        }

        /** Stripe test webhook signing secret ARN */
        @Value.Default
        default String stripeTestWebhookSecretArn() {
            return "";
        }

        /** The filing fee gate's settings, by environment variable name (BillingStack.FILING_FEE_SETTING_NAMES). */
        @Value.Default
        default Map<String, String> filingFeeSettings() {
            return Map.of();
        }

        static ImmutableBillingWebhookStackProps.Builder builder() {
            return ImmutableBillingWebhookStackProps.builder();
        }
    }

    public BillingWebhookStack(final Construct scope, final String id, final BillingWebhookStackProps props) {
        super(scope, id, props);

        String region = props.getEnv().getRegion();
        String account = props.getEnv().getAccount();

        // Tags
        Tags.of(this).add("Criticality", "high");

        // ============================================================================
        // Lambda function — Docker image from ECR, 0 provisioned concurrency
        // ============================================================================

        ITable bundlesTable = Table.fromTableName(this, "BundlesTable", props.sharedNames().data.bundlesTableName);
        ITable subscriptionsTable =
                Table.fromTableName(this, "SubscriptionsTable", props.sharedNames().data.subscriptionsTableName);
        ITable activityChargesTable =
                Table.fromTableName(this, "ActivityChargesTable", props.sharedNames().data.activityChargesTableName);
        ITable practiceClientsTable =
                Table.fromTableName(this, "PracticeClientsTable", props.sharedNames().data.practiceClientsTableName);
        ITable commissionsTable =
                Table.fromTableName(this, "CommissionsTable", props.sharedNames().data.commissionsTableName);
        ITable passesTable = Table.fromTableName(this, "PassesTable", props.sharedNames().data.passesTableName);
        ITable filingFeesTable =
                Table.fromTableName(this, "FilingFeesTable", props.sharedNames().data.filingFeesTableName);
        String activityBusArn = "arn:aws:events:%s:%s:event-bus/%s"
                .formatted(region, account, props.sharedNames().activity.activityBusName);

        // A Resident (or resident-pro practice) subscription lapsing or being reactivated moves
        // the owner's (or each of a practice's clients') diya-gl books between the resident and
        // sandbox tiers - see setOwnerBooksRetention in s3DiyaGlRepository.js.
        String diyaGlBucketArn = "arn:aws:s3:::" + props.sharedNames().data.diyaGlBucketName;
        String booksObjectsArnPattern = diyaGlBucketArn + "/users/*/books/*";

        var lambdaEnv = new PopulatedMap<String, String>()
                .with("SUBSCRIPTIONS_DYNAMODB_TABLE_NAME", subscriptionsTable.getTableName())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME", activityChargesTable.getTableName())
                .with("FILING_FEES_DYNAMODB_TABLE_NAME", filingFeesTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                .with("COMMISSIONS_DYNAMODB_TABLE_NAME", commissionsTable.getTableName())
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("DIYA_GL_BUCKET_NAME", props.sharedNames().data.diyaGlBucketName)
                .with("ENVIRONMENT_NAME", props.envName());
        props.filingFeeSettings().forEach(lambdaEnv::with);

        IntegrationCallAccess.addEnv(
                lambdaEnv, props.sharedNames().data.integrationCallsTableName, props.deploymentName());
        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            lambdaEnv.with("STRIPE_SECRET_KEY_ARN", props.stripeSecretKeyArn());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            lambdaEnv.with("STRIPE_TEST_SECRET_KEY_ARN", props.stripeTestSecretKeyArn());
        }
        if (props.stripeWebhookSecretArn() != null
                && !props.stripeWebhookSecretArn().isBlank()) {
            lambdaEnv.with("STRIPE_WEBHOOK_SECRET_ARN", props.stripeWebhookSecretArn());
        }
        if (props.stripeTestWebhookSecretArn() != null
                && !props.stripeTestWebhookSecretArn().isBlank()) {
            lambdaEnv.with("STRIPE_TEST_WEBHOOK_SECRET_ARN", props.stripeTestWebhookSecretArn());
        }

        var webhookLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().billing.envBillingWebhookLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().billing.envBillingWebhookLambdaFunctionName)
                        .ingestHandler(props.sharedNames().billing.envBillingWebhookLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().billing.envBillingWebhookLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().billing.envBillingWebhookProvisionedConcurrencyAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName("pc")
                        .ingestMemorySize(512)
                        .ingestLambdaTimeout(Duration.seconds(29))
                        .ingestArchitecture(Architecture.ARM_64)
                        .logGroupRetention(RetentionDays.ONE_MONTH)
                        .logGroupRemovalPolicy(RemovalPolicy.DESTROY)
                        .environment(lambdaEnv)
                        .build());
        var webhookFunction = webhookLambda.ingestLambda;
        infof(
                "Created env-level billing webhook Lambda %s",
                webhookFunction.getNode().getId());

        // Grant DynamoDB access
        subscriptionsTable.grant(webhookFunction, "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem");
        // Query on bundles: a fee payment's checks read the payer's subscription bundles.
        bundlesTable.grant(webhookFunction, "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:Query");
        // The filing fees: the unseasoned day totals added to and read, the card index written and read.
        filingFeesTable.grant(webhookFunction, "dynamodb:Query", "dynamodb:UpdateItem", "dynamodb:PutItem");
        // The activity charges: the paid charge's conditional put; a disputed fee charge read and
        // moved to disputed; an account's hold written, cleared and read. Marking a charge used
        // happens on the activity's own consuming route, not here.
        activityChargesTable.grant(
                webhookFunction,
                "dynamodb:PutItem",
                "dynamodb:GetItem",
                "dynamodb:Query",
                "dynamodb:UpdateItem",
                "dynamodb:DeleteItem");
        // Query only - listClientsByHashedSub, to find a practice's clients on a resident-pro
        // lapse or reactivation.
        practiceClientsTable.grant(webhookFunction, "dynamodb:Query");
        // The commission ledger: accrual reads the referral claim and redemption in passes and
        // writes lines, anchors, counters and pointers in commissions; a refund or dispute
        // updates a line and deletes its held pointer.
        commissionsTable.grant(
                webhookFunction,
                "dynamodb:GetItem",
                "dynamodb:PutItem",
                "dynamodb:UpdateItem",
                "dynamodb:DeleteItem",
                "dynamodb:ConditionCheckItem");
        passesTable.grant(webhookFunction, "dynamodb:GetItem");

        // Grant diya-gl book retention moves: retagBookObjects (CopyObject, self to self) needs
        // GetObject on the source and PutObject/PutObjectTagging on the destination, which are
        // the same object; setOwnerBooksRetention also lists and rewrites metadata.json content.
        webhookFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        webhookFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:PutObject", "s3:PutObjectTagging"))
                .resources(List.of(booksObjectsArnPattern))
                .build());
        // A book's inbound address record takes the book's new retention tag with it.
        webhookFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("RetagBookInboxRecord")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:PutObject", "s3:PutObjectTagging"))
                .resources(List.of(diyaGlBucketArn + "/inbox/*"))
                .build());

        // Grant sub hash salt access
        SubHashSaltHelper.grantSaltAccess(webhookFunction, region, account, props.envName());

        // Grant EventBridge access
        webhookFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());

        // Grant Secrets Manager access for Stripe secrets
        grantSecretAccess(webhookFunction, props.stripeSecretKeyArn());
        grantSecretAccess(webhookFunction, props.stripeTestSecretKeyArn());
        grantSecretAccess(webhookFunction, props.stripeWebhookSecretArn());
        grantSecretAccess(webhookFunction, props.stripeTestWebhookSecretArn());

        // ============================================================================
        // DIYA-GL bundle lapse: a resident bundle that ends without Stripe's
        // subscription.deleted (removed, no longer active, past its expiry) lapses the books it
        // kept, with the same 35 days. The bundles table's stream answers a removal or a status
        // change; an hourly sweep of the bundleId-expiry-index answers an expiry passing.
        // ============================================================================
        var lapseEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                .with("DIYA_GL_BUCKET_NAME", props.sharedNames().data.diyaGlBucketName)
                .with("ENVIRONMENT_NAME", props.envName());
        var lapseLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().billing.envDiyaGlBundleLapseLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().billing.envDiyaGlBundleLapseLambdaFunctionName)
                        .ingestHandler(props.sharedNames().billing.envDiyaGlBundleLapseLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().billing.envDiyaGlBundleLapseLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().billing.envDiyaGlBundleLapseProvisionedConcurrencyAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName("pc")
                        .ingestMemorySize(512)
                        .ingestLambdaTimeout(Duration.minutes(5))
                        .ingestArchitecture(Architecture.ARM_64)
                        .logGroupRetention(RetentionDays.ONE_MONTH)
                        .logGroupRemovalPolicy(RemovalPolicy.DESTROY)
                        .environment(lapseEnv)
                        .build());
        this.diyaGlBundleLapseFunction = lapseLambda.ingestLambda;
        // One stack errors alarm watches both functions of the stack.
        Lambda.stackAlarms(this, props.resourceNamePrefix(), "billing-webhook", List.of(webhookLambda, lapseLambda));

        // Query: a holder's bundles, and the expiry index for the sweep.
        bundlesTable.grant(this.diyaGlBundleLapseFunction, "dynamodb:Query");
        this.diyaGlBundleLapseFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("dynamodb:Query"))
                .resources(List.of("arn:aws:dynamodb:%s:%s:table/%s/index/bundleId-expiry-index"
                        .formatted(region, account, props.sharedNames().data.bundlesTableName)))
                .build());
        practiceClientsTable.grant(this.diyaGlBundleLapseFunction, "dynamodb:Query");
        this.diyaGlBundleLapseFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of(
                        "dynamodb:GetRecords",
                        "dynamodb:GetShardIterator",
                        "dynamodb:DescribeStream",
                        "dynamodb:ListStreams"))
                .resources(List.of("arn:aws:dynamodb:%s:%s:table/%s/stream/*"
                        .formatted(region, account, props.sharedNames().data.bundlesTableName)))
                .build());
        // The same book retag the webhook makes on subscription.deleted.
        this.diyaGlBundleLapseFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        this.diyaGlBundleLapseFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:PutObject", "s3:PutObjectTagging"))
                .resources(List.of(booksObjectsArnPattern))
                .build());
        this.diyaGlBundleLapseFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("RetagBookInboxRecord")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:PutObject", "s3:PutObjectTagging"))
                .resources(List.of(diyaGlBucketArn + "/inbox/*"))
                .build());

        // Only a change to a bundle that was an active subscription can end one; a new bundle and
        // every other write are filtered out before the function runs.
        this.diyaGlBundleLapseStreamMapping = CfnEventSourceMapping.Builder.create(
                        this, props.resourceNamePrefix() + "-DiyaGlBundleLapse-StreamMapping")
                .eventSourceArn(describeTableStreamArn(props.sharedNames().data.bundlesTableName))
                .functionName(this.diyaGlBundleLapseFunction.getFunctionName())
                .startingPosition("LATEST")
                .batchSize(100.0)
                .maximumBatchingWindowInSeconds(10.0)
                .bisectBatchOnFunctionError(true)
                .maximumRetryAttempts(5.0)
                .functionResponseTypes(List.of("ReportBatchItemFailures"))
                .filterCriteria(CfnEventSourceMapping.FilterCriteriaProperty.builder()
                        .filters(List.of(CfnEventSourceMapping.FilterProperty.builder()
                                .pattern(BUNDLE_LAPSE_FILTER_PATTERN)
                                .build()))
                        .build())
                .build();

        this.diyaGlBundleLapseSchedule = Rule.Builder.create(
                        this, props.sharedNames().billing.envDiyaGlBundleLapseLambdaFunctionName + "-Schedule")
                .ruleName(props.sharedNames().billing.envDiyaGlBundleLapseLambdaFunctionName + "-schedule")
                .description("Lapse the DIYA-GL books of resident bundles whose expiry has passed, every hour")
                .schedule(Schedule.rate(Duration.hours(1)))
                .targets(List.of(LambdaFunction.Builder.create(this.diyaGlBundleLapseFunction)
                        .build()))
                .build();
        infof(
                "Created DIYA-GL bundle lapse Lambda %s on the bundles stream and an hourly schedule",
                this.diyaGlBundleLapseFunction.getNode().getId());

        // ============================================================================
        // API Gateway HTTP API v2 — single POST route, no authorizer
        // ============================================================================

        HttpApi httpApi = HttpApi.Builder.create(this, props.resourceNamePrefix() + "-BillingWebhookApi")
                .apiName(props.resourceNamePrefix() + "-billing-webhook")
                .description("Stripe billing webhook endpoint for " + props.envName())
                .build();
        infof("Created API Gateway %s", httpApi.getHttpApiId());

        // Custom domain with regional certificate
        String billingDomainName = props.sharedNames().billingDomainName;
        ICertificate regionalCert = Certificate.fromCertificateArn(
                this, props.resourceNamePrefix() + "-RegionalCert", props.regionalCertificateArn());

        DomainName customDomain = DomainName.Builder.create(this, props.resourceNamePrefix() + "-BillingDomain")
                .domainName(billingDomainName)
                .certificate(regionalCert)
                .build();

        ApiMapping.Builder.create(this, props.resourceNamePrefix() + "-BillingApiMapping")
                .api(httpApi)
                .domainName(customDomain)
                .build();

        // Lambda integration
        HttpLambdaIntegration webhookIntegration = HttpLambdaIntegration.Builder.create(
                        props.resourceNamePrefix() + "-WebhookIntegration", webhookLambda.ingestLambdaAlias)
                .timeout(Duration.seconds(29))
                .build();

        // Route: POST /api/v1/billing/webhook (no authorizer)
        HttpRoute.Builder.create(this, props.resourceNamePrefix() + "-WebhookRoute")
                .httpApi(httpApi)
                .routeKey(HttpRouteKey.with("/api/v1/billing/webhook", HttpMethod.POST))
                .integration(webhookIntegration)
                .build();
        infof("Added POST /api/v1/billing/webhook route to billing webhook API");

        // Explicitly allow API Gateway to invoke the Lambda
        webhookLambda.ingestLambdaAlias.addPermission(
                props.resourceNamePrefix() + "-AllowInvokeFromHttpApi",
                Permission.builder()
                        .action("lambda:InvokeFunction")
                        .principal(new ServicePrincipal("apigateway.amazonaws.com"))
                        .sourceArn("arn:aws:execute-api:" + region + ":" + account + ":" + httpApi.getApiId() + "/*")
                        .build());

        // ============================================================================
        // Route53 DNS records — cross-account UPSERT via AwsCustomResource
        // Route53 hosted zone is in the management account, not this account.
        // Uses the same Route53AliasUpsert pattern as EdgeStack.
        // ============================================================================

        IHostedZone hostedZone = HostedZone.fromHostedZoneAttributes(
                this,
                props.resourceNamePrefix() + "-HostedZone",
                HostedZoneAttributes.builder()
                        .hostedZoneId(props.hostedZoneId())
                        .zoneName(props.hostedZoneName())
                        .build());

        Route53AliasUpsert.upsertAliasToApiGatewayV2(
                this,
                "BillingAlias",
                hostedZone,
                billingDomainName,
                customDomain.getRegionalDomainName(),
                customDomain.getRegionalHostedZoneId());

        infof("Created Route53 UPSERT records for %s", billingDomainName);

        // Outputs
        cfnOutput(this, "BillingWebhookApiUrl", httpApi.getUrl());
        cfnOutput(this, "BillingWebhookDomainName", billingDomainName);
        cfnOutput(this, "BillingWebhookEndpoint", "https://%s/api/v1/billing/webhook".formatted(billingDomainName));
        cfnOutput(this, "BillingWebhookLambdaArn", webhookFunction.getFunctionArn());

        infof(
                "BillingWebhookStack %s created — endpoint: https://%s/api/v1/billing/webhook",
                this.getNode().getId(), billingDomainName);
    }

    /** Grant secretsmanager:GetSecretValue on a Stripe secret ARN (with wildcard suffix). */
    private void grantSecretAccess(software.amazon.awscdk.services.lambda.Function fn, String secretArn) {
        if (secretArn == null || secretArn.isBlank()) {
            return;
        }
        var arnWithWildcard = secretArn.endsWith("*") ? secretArn : secretArn + "-*";
        fn.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("secretsmanager:GetSecretValue"))
                .resources(List.of(arnWithWildcard))
                .build());
    }

    /**
     * Resolves a table's latest DynamoDB Streams ARN with a read-only {@code DescribeTable} call.
     * DataStack enables the stream; this never enables one, so its policy needs only
     * {@code dynamodb:DescribeTable}.
     */
    private String describeTableStreamArn(String tableName) {
        var stack = Stack.of(this);
        var describeTableCall = AwsSdkCall.builder()
                .service("DynamoDB")
                .action("describeTable")
                .parameters(Map.of("TableName", tableName))
                .physicalResourceId(PhysicalResourceId.of(tableName + "-stream-arn-lookup"))
                .build();

        var grant = KindCdk.grantToAwsCustomResourceProvider(
                stack,
                List.of(PolicyStatement.Builder.create()
                        .effect(Effect.ALLOW)
                        .actions(List.of("dynamodb:DescribeTable"))
                        .resources(List.of("arn:aws:dynamodb:%s:%s:table/%s"
                                .formatted(stack.getRegion(), stack.getAccount(), tableName)))
                        .build()));

        var resource = AwsCustomResource.Builder.create(this, tableName + "-DescribeTableStreamArn")
                .onCreate(describeTableCall)
                .onUpdate(describeTableCall)
                .logGroup(KindCdk.ensureAwsCustomResourceProviderLogGroup(stack))
                .role(KindCdk.ensureAwsCustomResourceProviderRole(stack))
                .build();
        resource.getNode().addDependency(grant);

        return resource.getResponseField("Table.LatestStreamArn");
    }
}
