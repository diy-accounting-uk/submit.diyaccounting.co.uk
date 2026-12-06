/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability BILL-37 CDK: billing app stack
// - **Use when:** tracing or changing the per-deployment billing checkout, session, portal or recover Lambdas.
// - **Does:** The BillingStack.java construct wires the per-deployment billing Lambdas: checkout create, checkout-session get, portal get, and the recover stub. It grants each its Stripe secret and DynamoDB access.
// - **Run:** no command; see Does and Entry
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/BillingStack.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/BillingStack.java
// - **Keywords:** cdk, billing stack, checkout lambda, portal lambda, stripe secret grant
// - **Related:** BILL-24, BILL-26, BILL-27, BILL-38
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.envOr;
import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.AbstractApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.ApiLambda;
import co.uk.diyaccounting.submit.constructs.ApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.utils.IntegrationCallAccess;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.dynamodb.ITable;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.constructs.Construct;

public class BillingStack extends Stack {

    /** The settings the filing fee gate (filingFeeGate.js) reads, set per environment in .env.<env>. */
    public static final List<String> FILING_FEE_SETTING_NAMES = List.of(
            "FILING_FEE_COOLING_OFF_HOURS",
            "FILING_FEE_SEASONED_DAYS",
            "FILING_FEE_CAP_PENCE_PER_SUBSCRIBER",
            "FILING_FEE_CAP_PENCE_PER_ENVIRONMENT",
            "FILING_FEE_CAP_WINDOW_DAYS");

    /**
     * The filing fee settings set in the synth's environment, from the deployed environment's .env
     * file. A missing setting fails the synth, because the gate refuses every fee checkout without it.
     */
    public static Map<String, String> filingFeeSettingsFromEnvironment() {
        var settings = new LinkedHashMap<String, String>();
        var missing = new ArrayList<String>();
        for (String name : FILING_FEE_SETTING_NAMES) {
            String value = envOr(name, null, "(no default: set it in .env.<env>)");
            if (value == null || value.isBlank()) missing.add(name);
            else settings.put(name, value);
        }
        if (!missing.isEmpty()) {
            throw new IllegalStateException(
                    "The filing fee settings %s are not set; set them in .env.<env>".formatted(missing));
        }
        return settings;
    }

    public AbstractApiLambdaProps billingCheckoutPostLambdaProps;
    public Function billingCheckoutPostLambda;
    public ILogGroup billingCheckoutPostLambdaLogGroup;

    public AbstractApiLambdaProps billingActivityCheckoutPostLambdaProps;
    public Function billingActivityCheckoutPostLambda;
    public ILogGroup billingActivityCheckoutPostLambdaLogGroup;

    public AbstractApiLambdaProps billingCheckoutSessionGetLambdaProps;
    public Function billingCheckoutSessionGetLambda;
    public ILogGroup billingCheckoutSessionGetLambdaLogGroup;

    public AbstractApiLambdaProps billingPortalGetLambdaProps;
    public Function billingPortalGetLambda;
    public ILogGroup billingPortalGetLambdaLogGroup;

    public AbstractApiLambdaProps billingRecoverPostLambdaProps;
    public Function billingRecoverPostLambda;
    public ILogGroup billingRecoverPostLambdaLogGroup;

    public List<AbstractApiLambdaProps> lambdaFunctionProps;

    @Value.Immutable
    public interface BillingStackProps extends StackProps, SubmitStackProps {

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

        String baseImageTag();

        @Value.Default
        default String stripeSecretKeyArn() {
            return "";
        }

        @Value.Default
        default String stripeTestSecretKeyArn() {
            return "";
        }

        @Value.Default
        default String baseUrl() {
            return "";
        }

        @Value.Default
        default String stripePriceIdResidentVatMonth() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdResidentVatMonth() {
            return "";
        }

        @Value.Default
        default String stripePriceIdResidentLtdYear() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdResidentLtdYear() {
            return "";
        }

        @Value.Default
        default String stripePriceIdResidentLtdMonth() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdResidentLtdMonth() {
            return "";
        }

        @Value.Default
        default String stripePriceIdResidentSeYear() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdResidentSeYear() {
            return "";
        }

        @Value.Default
        default String stripePriceIdResidentSeMonth() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdResidentSeMonth() {
            return "";
        }

        @Value.Default
        default String stripePriceIdResidentProYear() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdResidentProYear() {
            return "";
        }

        @Value.Default
        default String stripePriceIdResidentProMonth() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdResidentProMonth() {
            return "";
        }

        @Value.Default
        default String stripePriceIdResidentVatYear() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdResidentVatYear() {
            return "";
        }

        @Value.Default
        default String stripePriceIdResidentTaxAgentYear() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdResidentTaxAgentYear() {
            return "";
        }

        @Value.Default
        default String stripePriceIdResidentTaxAgentMonth() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdResidentTaxAgentMonth() {
            return "";
        }

        @Value.Default
        default String billingReturnUrlOrigins() {
            return "";
        }

        @Value.Default
        default String stripePriceIdFileConfirmationStatement() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdFileConfirmationStatement() {
            return "";
        }

        // The change of company name's two keyed prices, the standard and the same-day service.
        @Value.Default
        default String stripePriceIdChangeCompanyNameStandard() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdChangeCompanyNameStandard() {
            return "";
        }

        @Value.Default
        default String stripePriceIdChangeCompanyNameSameDay() {
            return "";
        }

        @Value.Default
        default String stripeTestPriceIdChangeCompanyNameSameDay() {
            return "";
        }

        /** The filing fee gate's settings, by environment variable name (FILING_FEE_SETTING_NAMES). */
        @Value.Default
        default Map<String, String> filingFeeSettings() {
            return Map.of();
        }

        static ImmutableBillingStackProps.Builder builder() {
            return ImmutableBillingStackProps.builder();
        }
    }

    public BillingStack(Construct scope, String id, BillingStackProps props) {
        this(scope, id, null, props);
    }

    public BillingStack(Construct scope, String id, StackProps stackProps, BillingStackProps props) {
        super(scope, id, stackProps);

        // Lookup existing DynamoDB Subscriptions Table
        ITable subscriptionsTable = Table.fromTableName(
                this,
                "ImportedSubscriptionsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.subscriptionsTableName);

        // Lookup existing DynamoDB Bundles Table
        ITable bundlesTable = Table.fromTableName(
                this,
                "ImportedBundlesTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.bundlesTableName);

        // Lookup existing DynamoDB Activity Charges Table
        ITable activityChargesTable = Table.fromTableName(
                this,
                "ImportedActivityChargesTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.activityChargesTableName);
        ITable filingFeesTable = Table.fromTableName(
                this,
                "ImportedFilingFeesTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.filingFeesTableName);

        // Lambdas

        this.lambdaFunctionProps = new java.util.ArrayList<>();

        // Region and account for IAM policies
        var region = props.getEnv() != null ? props.getEnv().getRegion() : "eu-west-2";
        var account = props.getEnv() != null ? props.getEnv().getAccount() : "";

        // Construct EventBridge activity bus ARN for IAM policies
        var activityBusArn = String.format(
                "arn:aws:events:%s:%s:event-bus/%s", region, account, props.sharedNames().activity.activityBusName);

        // ============================================================================
        // Billing Checkout POST Lambda (JWT auth)
        // ============================================================================
        var billingCheckoutPostLambdaEnv = new PopulatedMap<String, String>()
                .with("SUBSCRIPTIONS_DYNAMODB_TABLE_NAME", subscriptionsTable.getTableName())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                billingCheckoutPostLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            billingCheckoutPostLambdaEnv.with("STRIPE_SECRET_KEY_ARN", props.stripeSecretKeyArn());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            billingCheckoutPostLambdaEnv.with("STRIPE_TEST_SECRET_KEY_ARN", props.stripeTestSecretKeyArn());
        }
        if (props.stripePriceIdResidentVatMonth() != null
                && !props.stripePriceIdResidentVatMonth().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_RESIDENT_VAT_MONTH", props.stripePriceIdResidentVatMonth());
        }
        if (props.stripeTestPriceIdResidentVatMonth() != null
                && !props.stripeTestPriceIdResidentVatMonth().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_RESIDENT_VAT_MONTH", props.stripeTestPriceIdResidentVatMonth());
        }
        if (props.stripePriceIdResidentLtdYear() != null
                && !props.stripePriceIdResidentLtdYear().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_RESIDENT_LTD_YEAR", props.stripePriceIdResidentLtdYear());
        }
        if (props.stripeTestPriceIdResidentLtdYear() != null
                && !props.stripeTestPriceIdResidentLtdYear().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_RESIDENT_LTD_YEAR", props.stripeTestPriceIdResidentLtdYear());
        }
        if (props.stripePriceIdResidentLtdMonth() != null
                && !props.stripePriceIdResidentLtdMonth().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_RESIDENT_LTD_MONTH", props.stripePriceIdResidentLtdMonth());
        }
        if (props.stripeTestPriceIdResidentLtdMonth() != null
                && !props.stripeTestPriceIdResidentLtdMonth().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_RESIDENT_LTD_MONTH", props.stripeTestPriceIdResidentLtdMonth());
        }
        if (props.stripePriceIdResidentSeYear() != null
                && !props.stripePriceIdResidentSeYear().isBlank()) {
            billingCheckoutPostLambdaEnv.with("STRIPE_PRICE_ID_RESIDENT_SE_YEAR", props.stripePriceIdResidentSeYear());
        }
        if (props.stripeTestPriceIdResidentSeYear() != null
                && !props.stripeTestPriceIdResidentSeYear().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_RESIDENT_SE_YEAR", props.stripeTestPriceIdResidentSeYear());
        }
        if (props.stripePriceIdResidentSeMonth() != null
                && !props.stripePriceIdResidentSeMonth().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_RESIDENT_SE_MONTH", props.stripePriceIdResidentSeMonth());
        }
        if (props.stripeTestPriceIdResidentSeMonth() != null
                && !props.stripeTestPriceIdResidentSeMonth().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_RESIDENT_SE_MONTH", props.stripeTestPriceIdResidentSeMonth());
        }
        if (props.stripePriceIdResidentProYear() != null
                && !props.stripePriceIdResidentProYear().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_RESIDENT_PRO_YEAR", props.stripePriceIdResidentProYear());
        }
        if (props.stripeTestPriceIdResidentProYear() != null
                && !props.stripeTestPriceIdResidentProYear().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_RESIDENT_PRO_YEAR", props.stripeTestPriceIdResidentProYear());
        }
        if (props.stripePriceIdResidentProMonth() != null
                && !props.stripePriceIdResidentProMonth().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_RESIDENT_PRO_MONTH", props.stripePriceIdResidentProMonth());
        }
        if (props.stripeTestPriceIdResidentProMonth() != null
                && !props.stripeTestPriceIdResidentProMonth().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_RESIDENT_PRO_MONTH", props.stripeTestPriceIdResidentProMonth());
        }
        if (props.stripePriceIdResidentVatYear() != null
                && !props.stripePriceIdResidentVatYear().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_RESIDENT_VAT_YEAR", props.stripePriceIdResidentVatYear());
        }
        if (props.stripeTestPriceIdResidentVatYear() != null
                && !props.stripeTestPriceIdResidentVatYear().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_RESIDENT_VAT_YEAR", props.stripeTestPriceIdResidentVatYear());
        }
        if (props.stripePriceIdResidentTaxAgentYear() != null
                && !props.stripePriceIdResidentTaxAgentYear().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_RESIDENT_TAX_AGENT_YEAR", props.stripePriceIdResidentTaxAgentYear());
        }
        if (props.stripeTestPriceIdResidentTaxAgentYear() != null
                && !props.stripeTestPriceIdResidentTaxAgentYear().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_RESIDENT_TAX_AGENT_YEAR", props.stripeTestPriceIdResidentTaxAgentYear());
        }
        if (props.stripePriceIdResidentTaxAgentMonth() != null
                && !props.stripePriceIdResidentTaxAgentMonth().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_RESIDENT_TAX_AGENT_MONTH", props.stripePriceIdResidentTaxAgentMonth());
        }
        if (props.stripeTestPriceIdResidentTaxAgentMonth() != null
                && !props.stripeTestPriceIdResidentTaxAgentMonth().isBlank()) {
            billingCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_RESIDENT_TAX_AGENT_MONTH", props.stripeTestPriceIdResidentTaxAgentMonth());
        }
        if (props.baseUrl() != null && !props.baseUrl().isBlank()) {
            billingCheckoutPostLambdaEnv.with("DIY_SUBMIT_BASE_URL", props.baseUrl());
        }
        if (props.billingReturnUrlOrigins() != null
                && !props.billingReturnUrlOrigins().isBlank()) {
            billingCheckoutPostLambdaEnv.with("BILLING_RETURN_URL_ORIGINS", props.billingReturnUrlOrigins());
        }
        var billingCheckoutPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().billing.billingCheckoutPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().billing.billingCheckoutPostIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(props.sharedNames().billing.billingCheckoutPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().billing.billingCheckoutPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .billing
                                .billingCheckoutPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().billing.billingCheckoutPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().billing.billingCheckoutPostLambdaUrlPath)
                        .jwtAuthorizer(false)
                        .customAuthorizer(props.sharedNames().billing.billingCheckoutPostLambdaCustomAuthorizer)
                        .billingJwtAuthorizer(true)
                        .environment(billingCheckoutPostLambdaEnv)
                        .build());
        this.billingCheckoutPostLambdaProps = billingCheckoutPostApiLambda.apiProps;
        this.billingCheckoutPostLambda = billingCheckoutPostApiLambda.ingestLambda;
        this.billingCheckoutPostLambdaLogGroup = billingCheckoutPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.billingCheckoutPostLambdaProps);
        // No subscriptions grant: checkout creates a Stripe session; the webhook records the result.
        bundlesTable.grant(this.billingCheckoutPostLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.billingCheckoutPostLambda, region, account, props.envName());
        this.billingCheckoutPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            var stripeSecretArnWithWildcard = props.stripeSecretKeyArn().endsWith("*")
                    ? props.stripeSecretKeyArn()
                    : props.stripeSecretKeyArn() + "-*";
            this.billingCheckoutPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(stripeSecretArnWithWildcard))
                    .build());
            infof(
                    "Granted Secrets Manager access to %s for Stripe secret %s",
                    this.billingCheckoutPostLambda.getFunctionName(), props.stripeSecretKeyArn());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            var stripeTestSecretArnWithWildcard = props.stripeTestSecretKeyArn().endsWith("*")
                    ? props.stripeTestSecretKeyArn()
                    : props.stripeTestSecretKeyArn() + "-*";
            this.billingCheckoutPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(stripeTestSecretArnWithWildcard))
                    .build());
            infof(
                    "Granted Secrets Manager access to %s for Stripe test secret %s",
                    this.billingCheckoutPostLambda.getFunctionName(), props.stripeTestSecretKeyArn());
        }
        infof(
                "Created Billing Checkout POST Lambda %s",
                this.billingCheckoutPostLambda.getNode().getId());

        // ============================================================================
        // Billing Activity Checkout POST Lambda (JWT auth) — one-off `payment` mode charge for
        // an activity's per-filing price, e.g. STRIPE_PRICE_ID_FILE_CONFIRMATION_STATEMENT.
        // ============================================================================
        var billingActivityCheckoutPostLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME", activityChargesTable.getTableName())
                .with("FILING_FEES_DYNAMODB_TABLE_NAME", filingFeesTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        props.filingFeeSettings().forEach(billingActivityCheckoutPostLambdaEnv::with);
        IntegrationCallAccess.addEnv(
                billingActivityCheckoutPostLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            billingActivityCheckoutPostLambdaEnv.with("STRIPE_SECRET_KEY_ARN", props.stripeSecretKeyArn());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            billingActivityCheckoutPostLambdaEnv.with("STRIPE_TEST_SECRET_KEY_ARN", props.stripeTestSecretKeyArn());
        }
        if (props.stripePriceIdFileConfirmationStatement() != null
                && !props.stripePriceIdFileConfirmationStatement().isBlank()) {
            billingActivityCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_FILE_CONFIRMATION_STATEMENT", props.stripePriceIdFileConfirmationStatement());
        }
        if (props.stripeTestPriceIdFileConfirmationStatement() != null
                && !props.stripeTestPriceIdFileConfirmationStatement().isBlank()) {
            billingActivityCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_FILE_CONFIRMATION_STATEMENT",
                    props.stripeTestPriceIdFileConfirmationStatement());
        }
        if (props.stripePriceIdChangeCompanyNameStandard() != null
                && !props.stripePriceIdChangeCompanyNameStandard().isBlank()) {
            billingActivityCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_CHANGE_COMPANY_NAME_STANDARD", props.stripePriceIdChangeCompanyNameStandard());
        }
        if (props.stripeTestPriceIdChangeCompanyNameStandard() != null
                && !props.stripeTestPriceIdChangeCompanyNameStandard().isBlank()) {
            billingActivityCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_CHANGE_COMPANY_NAME_STANDARD",
                    props.stripeTestPriceIdChangeCompanyNameStandard());
        }
        if (props.stripePriceIdChangeCompanyNameSameDay() != null
                && !props.stripePriceIdChangeCompanyNameSameDay().isBlank()) {
            billingActivityCheckoutPostLambdaEnv.with(
                    "STRIPE_PRICE_ID_CHANGE_COMPANY_NAME_SAME_DAY", props.stripePriceIdChangeCompanyNameSameDay());
        }
        if (props.stripeTestPriceIdChangeCompanyNameSameDay() != null
                && !props.stripeTestPriceIdChangeCompanyNameSameDay().isBlank()) {
            billingActivityCheckoutPostLambdaEnv.with(
                    "STRIPE_TEST_PRICE_ID_CHANGE_COMPANY_NAME_SAME_DAY",
                    props.stripeTestPriceIdChangeCompanyNameSameDay());
        }
        if (props.baseUrl() != null && !props.baseUrl().isBlank()) {
            billingActivityCheckoutPostLambdaEnv.with("DIY_SUBMIT_BASE_URL", props.baseUrl());
        }
        if (props.billingReturnUrlOrigins() != null
                && !props.billingReturnUrlOrigins().isBlank()) {
            billingActivityCheckoutPostLambdaEnv.with("BILLING_RETURN_URL_ORIGINS", props.billingReturnUrlOrigins());
        }
        var billingActivityCheckoutPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().billing.billingActivityCheckoutPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().billing.billingActivityCheckoutPostIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(props.sharedNames().billing.billingActivityCheckoutPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().billing.billingActivityCheckoutPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .billing
                                .billingActivityCheckoutPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().billing.billingActivityCheckoutPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().billing.billingActivityCheckoutPostLambdaUrlPath)
                        .jwtAuthorizer(false)
                        .customAuthorizer(props.sharedNames().billing.billingActivityCheckoutPostLambdaCustomAuthorizer)
                        .billingJwtAuthorizer(true)
                        .environment(billingActivityCheckoutPostLambdaEnv)
                        .build());
        this.billingActivityCheckoutPostLambdaProps = billingActivityCheckoutPostApiLambda.apiProps;
        this.billingActivityCheckoutPostLambda = billingActivityCheckoutPostApiLambda.ingestLambda;
        this.billingActivityCheckoutPostLambdaLogGroup = billingActivityCheckoutPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.billingActivityCheckoutPostLambdaProps);
        // Query on bundles: the same synthetic-bundle-qualifier auto-detection as billingCheckoutPost.
        bundlesTable.grant(this.billingActivityCheckoutPostLambda, "dynamodb:Query");
        // GetItem on activity charges: hasPaidCharge() refuses a second charge for an already-paid
        // activity/subject pair. No PutItem here - only the webhook records a paid charge.
        // Query on activity charges: the fee gate reads the account's holds and its charges in the cap
        // window. Query on filing fees: the environment's day totals for the unseasoned cap.
        activityChargesTable.grant(this.billingActivityCheckoutPostLambda, "dynamodb:GetItem", "dynamodb:Query");
        filingFeesTable.grant(this.billingActivityCheckoutPostLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.billingActivityCheckoutPostLambda, region, account, props.envName());
        this.billingActivityCheckoutPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            var stripeSecretArnWithWildcard = props.stripeSecretKeyArn().endsWith("*")
                    ? props.stripeSecretKeyArn()
                    : props.stripeSecretKeyArn() + "-*";
            this.billingActivityCheckoutPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(stripeSecretArnWithWildcard))
                    .build());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            var stripeTestSecretArnWithWildcard = props.stripeTestSecretKeyArn().endsWith("*")
                    ? props.stripeTestSecretKeyArn()
                    : props.stripeTestSecretKeyArn() + "-*";
            this.billingActivityCheckoutPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(stripeTestSecretArnWithWildcard))
                    .build());
        }
        infof(
                "Created Billing Activity Checkout POST Lambda %s",
                this.billingActivityCheckoutPostLambda.getNode().getId());

        // ============================================================================
        // Billing Checkout Session GET Lambda (JWT auth)
        // ============================================================================
        var billingCheckoutSessionGetLambdaEnv =
                new PopulatedMap<String, String>().with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                billingCheckoutSessionGetLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            billingCheckoutSessionGetLambdaEnv.with("STRIPE_SECRET_KEY_ARN", props.stripeSecretKeyArn());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            billingCheckoutSessionGetLambdaEnv.with("STRIPE_TEST_SECRET_KEY_ARN", props.stripeTestSecretKeyArn());
        }
        var billingCheckoutSessionGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().billing.billingCheckoutSessionGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().billing.billingCheckoutSessionGetIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(props.sharedNames().billing.billingCheckoutSessionGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().billing.billingCheckoutSessionGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .billing
                                .billingCheckoutSessionGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().billing.billingCheckoutSessionGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().billing.billingCheckoutSessionGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().billing.billingCheckoutSessionGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().billing.billingCheckoutSessionGetLambdaCustomAuthorizer)
                        .environment(billingCheckoutSessionGetLambdaEnv)
                        .build());
        this.billingCheckoutSessionGetLambdaProps = billingCheckoutSessionGetApiLambda.apiProps;
        this.billingCheckoutSessionGetLambda = billingCheckoutSessionGetApiLambda.ingestLambda;
        this.billingCheckoutSessionGetLambdaLogGroup = billingCheckoutSessionGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.billingCheckoutSessionGetLambdaProps);
        // No table grants: the session is read from Stripe and matched against the caller's hashed sub.
        SubHashSaltHelper.grantSaltAccess(this.billingCheckoutSessionGetLambda, region, account, props.envName());
        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            var stripeSecretArnWithWildcard = props.stripeSecretKeyArn().endsWith("*")
                    ? props.stripeSecretKeyArn()
                    : props.stripeSecretKeyArn() + "-*";
            this.billingCheckoutSessionGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(stripeSecretArnWithWildcard))
                    .build());
            infof(
                    "Granted Secrets Manager access to %s for Stripe secret %s",
                    this.billingCheckoutSessionGetLambda.getFunctionName(), props.stripeSecretKeyArn());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            var stripeTestSecretArnWithWildcard = props.stripeTestSecretKeyArn().endsWith("*")
                    ? props.stripeTestSecretKeyArn()
                    : props.stripeTestSecretKeyArn() + "-*";
            this.billingCheckoutSessionGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(stripeTestSecretArnWithWildcard))
                    .build());
            infof(
                    "Granted Secrets Manager access to %s for Stripe test secret %s",
                    this.billingCheckoutSessionGetLambda.getFunctionName(), props.stripeTestSecretKeyArn());
        }
        infof(
                "Created Billing Checkout Session GET Lambda %s",
                this.billingCheckoutSessionGetLambda.getNode().getId());

        // ============================================================================
        // Billing Portal GET Lambda (JWT auth)
        // ============================================================================
        var billingPortalGetLambdaEnv = new PopulatedMap<String, String>()
                .with("SUBSCRIPTIONS_DYNAMODB_TABLE_NAME", subscriptionsTable.getTableName())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                billingPortalGetLambdaEnv, props.sharedNames().data.integrationCallsTableName, props.deploymentName());
        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            billingPortalGetLambdaEnv.with("STRIPE_SECRET_KEY_ARN", props.stripeSecretKeyArn());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            billingPortalGetLambdaEnv.with("STRIPE_TEST_SECRET_KEY_ARN", props.stripeTestSecretKeyArn());
        }
        if (props.baseUrl() != null && !props.baseUrl().isBlank()) {
            billingPortalGetLambdaEnv.with("DIY_SUBMIT_BASE_URL", props.baseUrl());
        }
        if (props.billingReturnUrlOrigins() != null
                && !props.billingReturnUrlOrigins().isBlank()) {
            billingPortalGetLambdaEnv.with("BILLING_RETURN_URL_ORIGINS", props.billingReturnUrlOrigins());
        }
        var billingPortalGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().billing.billingPortalGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().billing.billingPortalGetIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(props.sharedNames().billing.billingPortalGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().billing.billingPortalGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().billing.billingPortalGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().billing.billingPortalGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().billing.billingPortalGetLambdaUrlPath)
                        .jwtAuthorizer(false)
                        .customAuthorizer(props.sharedNames().billing.billingPortalGetLambdaCustomAuthorizer)
                        .billingJwtAuthorizer(true)
                        .environment(billingPortalGetLambdaEnv)
                        .build());
        this.billingPortalGetLambdaProps = billingPortalGetApiLambda.apiProps;
        this.billingPortalGetLambda = billingPortalGetApiLambda.ingestLambda;
        this.billingPortalGetLambdaLogGroup = billingPortalGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.billingPortalGetLambdaProps);
        // No subscriptions grant: the portal link is built from the bundle's Stripe customer id.
        bundlesTable.grant(this.billingPortalGetLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.billingPortalGetLambda, region, account, props.envName());
        this.billingPortalGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            var stripeSecretArnWithWildcard = props.stripeSecretKeyArn().endsWith("*")
                    ? props.stripeSecretKeyArn()
                    : props.stripeSecretKeyArn() + "-*";
            this.billingPortalGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(stripeSecretArnWithWildcard))
                    .build());
            infof(
                    "Granted Secrets Manager access to %s for Stripe secret %s",
                    this.billingPortalGetLambda.getFunctionName(), props.stripeSecretKeyArn());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            var stripeTestSecretArnWithWildcard = props.stripeTestSecretKeyArn().endsWith("*")
                    ? props.stripeTestSecretKeyArn()
                    : props.stripeTestSecretKeyArn() + "-*";
            this.billingPortalGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(stripeTestSecretArnWithWildcard))
                    .build());
            infof(
                    "Granted Secrets Manager access to %s for Stripe test secret %s",
                    this.billingPortalGetLambda.getFunctionName(), props.stripeTestSecretKeyArn());
        }
        infof(
                "Created Billing Portal GET Lambda %s",
                this.billingPortalGetLambda.getNode().getId());

        // ============================================================================
        // Billing Recover POST Lambda (JWT auth)
        // ============================================================================
        var billingRecoverPostLambdaEnv = new PopulatedMap<String, String>()
                .with("SUBSCRIPTIONS_DYNAMODB_TABLE_NAME", subscriptionsTable.getTableName())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var billingRecoverPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().billing.billingRecoverPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().billing.billingRecoverPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().billing.billingRecoverPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().billing.billingRecoverPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .billing
                                .billingRecoverPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().billing.billingRecoverPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().billing.billingRecoverPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().billing.billingRecoverPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().billing.billingRecoverPostLambdaCustomAuthorizer)
                        .environment(billingRecoverPostLambdaEnv)
                        .build());
        this.billingRecoverPostLambdaProps = billingRecoverPostApiLambda.apiProps;
        this.billingRecoverPostLambda = billingRecoverPostApiLambda.ingestLambda;
        this.billingRecoverPostLambdaLogGroup = billingRecoverPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.billingRecoverPostLambdaProps);
        // No table grants: the recover handler returns 501. It gets them when it does something.
        SubHashSaltHelper.grantSaltAccess(this.billingRecoverPostLambda, region, account, props.envName());
        this.billingRecoverPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        infof(
                "Created Billing Recover POST Lambda %s",
                this.billingRecoverPostLambda.getNode().getId());

        // Billing Webhook POST Lambda has been moved to the env-level BillingWebhookStack
        // (always available, independent of app deployments).

        Lambda.appStackErrorsAlarm(
                this,
                props.envName(),
                props.resourceNamePrefix(),
                "billing",
                List.of(
                        billingCheckoutPostApiLambda,
                        billingActivityCheckoutPostApiLambda,
                        billingCheckoutSessionGetApiLambda,
                        billingPortalGetApiLambda,
                        billingRecoverPostApiLambda));

        cfnOutput(this, "BillingCheckoutPostLambdaArn", this.billingCheckoutPostLambda.getFunctionArn());
        cfnOutput(
                this, "BillingActivityCheckoutPostLambdaArn", this.billingActivityCheckoutPostLambda.getFunctionArn());
        cfnOutput(this, "BillingCheckoutSessionGetLambdaArn", this.billingCheckoutSessionGetLambda.getFunctionArn());
        cfnOutput(this, "BillingPortalGetLambdaArn", this.billingPortalGetLambda.getFunctionArn());
        cfnOutput(this, "BillingRecoverPostLambdaArn", this.billingRecoverPostLambda.getFunctionArn());

        infof(
                "BillingStack %s created successfully for %s",
                this.getNode().getId(), props.sharedNames().dashedDeploymentDomainName);
    }
}
