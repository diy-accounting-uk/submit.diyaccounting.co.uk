/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.AbstractApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.ApiLambda;
import co.uk.diyaccounting.submit.constructs.ApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.AsyncApiLambda;
import co.uk.diyaccounting.submit.constructs.AsyncApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.utils.FphCheckAccess;
import co.uk.diyaccounting.submit.utils.IntegrationCallAccess;
import co.uk.diyaccounting.submit.utils.McpHmrcGrantAccessHelper;
import co.uk.diyaccounting.submit.utils.OperatorEmailsHelper;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import java.util.List;
import java.util.Set;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.dynamodb.ITable;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awssdk.utils.StringUtils;
import software.constructs.Construct;

/**
 * Holds the six Income Tax account reads of HMRC's Self Assessment Accounts API: balance and
 * transactions, payments and allocations, charge history, coding-out amounts, coding-out status
 * and penalties; and the start and status of a Self Assessment payment on HMRC's pages. They sit in their own stack because HmrcItsaStack is at CloudFormation's
 * 500-resource-per-stack limit and each async Lambda pair costs about nineteen resources.
 */
public class HmrcItsaAccountsStack extends Stack {

    public AbstractApiLambdaProps hmrcItsaAccountBalanceGetLambdaProps;
    public Function hmrcItsaAccountBalanceGetLambda;
    public ILogGroup hmrcItsaAccountBalanceGetLambdaLogGroup;

    public AbstractApiLambdaProps hmrcItsaAccountPaymentsGetLambdaProps;
    public Function hmrcItsaAccountPaymentsGetLambda;
    public ILogGroup hmrcItsaAccountPaymentsGetLambdaLogGroup;

    public AbstractApiLambdaProps hmrcItsaAccountChargeHistoryGetLambdaProps;
    public Function hmrcItsaAccountChargeHistoryGetLambda;
    public ILogGroup hmrcItsaAccountChargeHistoryGetLambdaLogGroup;

    public AbstractApiLambdaProps hmrcItsaCodingOutAmountsGetLambdaProps;
    public Function hmrcItsaCodingOutAmountsGetLambda;
    public ILogGroup hmrcItsaCodingOutAmountsGetLambdaLogGroup;

    public AbstractApiLambdaProps hmrcItsaCodingOutStatusGetLambdaProps;
    public Function hmrcItsaCodingOutStatusGetLambda;
    public ILogGroup hmrcItsaCodingOutStatusGetLambdaLogGroup;

    public AbstractApiLambdaProps hmrcItsaPenaltiesGetLambdaProps;
    public Function hmrcItsaPenaltiesGetLambda;
    public ILogGroup hmrcItsaPenaltiesGetLambdaLogGroup;

    public AbstractApiLambdaProps hmrcItsaPaymentStartPostLambdaProps;
    public Function hmrcItsaPaymentStartPostLambda;
    public AbstractApiLambdaProps hmrcItsaPaymentStatusGetLambdaProps;
    public Function hmrcItsaPaymentStatusGetLambda;

    public List<AbstractApiLambdaProps> lambdaFunctionProps;

    @Value.Immutable
    public interface HmrcItsaAccountsStackProps extends StackProps, SubmitStackProps {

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

        String baseImageTag();

        String hmrcBaseUri();

        String hmrcClientId();

        String hmrcClientSecretArn();

        String hmrcSandboxBaseUri();

        String hmrcSandboxClientId();

        String hmrcSandboxClientSecretArn();

        @Override
        SubmitSharedNames sharedNames();

        // The submission MCP's own client: read by every Lambda in this stack's
        // buildFraudHeaders call so an MCP-issued access token answers DESKTOP_APP_VIA_SERVER
        // instead of WEB_APP_VIA_SERVER. Blank until the deploy wiring sets it, the same way the
        // other stacks' own mcpUserPoolClientId props start.
        @Value.Default
        default String mcpUserPoolClientId() {
            return "";
        }

        static ImmutableHmrcItsaAccountsStackProps.Builder builder() {
            return ImmutableHmrcItsaAccountsStackProps.builder();
        }
    }

    public HmrcItsaAccountsStack(Construct scope, String id, HmrcItsaAccountsStackProps props) {
        this(scope, id, null, props);
    }

    public HmrcItsaAccountsStack(Construct scope, String id, StackProps stackProps, HmrcItsaAccountsStackProps props) {
        super(scope, id, stackProps);

        // Lookup existing DynamoDB Bundles Table
        ITable bundlesTable = Table.fromTableName(
                this,
                "ImportedBundlesTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.bundlesTableName);

        // A practice's read names its client: enforceBundles reads the client's row.
        ITable practiceClientsTable = Table.fromTableName(
                this,
                "ImportedPracticeClientsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.practiceClientsTableName);

        // Lookup existing DynamoDB HMRC API requests Table
        ITable hmrcApiRequestsTable = Table.fromTableName(
                this,
                "ImportedHmrcApiRequestsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.hmrcApiRequestsTableName);

        // Lookup existing DynamoDB HMRC ITSA account balance and transactions async request table
        ITable hmrcItsaAccountBalanceGetAsyncRequestsTable = Table.fromTableName(
                this,
                "ImportedHmrcItsaAccountBalanceGetAsyncRequestsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.hmrcItsaAccountBalanceGetAsyncRequestsTableName);

        // Lookup existing DynamoDB HMRC ITSA account payments and allocations async request table
        ITable hmrcItsaAccountPaymentsGetAsyncRequestsTable = Table.fromTableName(
                this,
                "ImportedHmrcItsaAccountPaymentsGetAsyncRequestsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.hmrcItsaAccountPaymentsGetAsyncRequestsTableName);

        // Lookup existing DynamoDB HMRC ITSA account charge history async request table
        ITable hmrcItsaAccountChargeHistoryGetAsyncRequestsTable = Table.fromTableName(
                this,
                "ImportedHmrcItsaAccountChargeHistoryGetAsyncRequestsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.hmrcItsaAccountChargeHistoryGetAsyncRequestsTableName);

        // Lookup existing DynamoDB HMRC ITSA account coding-out amounts async request table
        ITable hmrcItsaCodingOutAmountsGetAsyncRequestsTable = Table.fromTableName(
                this,
                "ImportedHmrcItsaCodingOutAmountsGetAsyncRequestsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.hmrcItsaCodingOutAmountsGetAsyncRequestsTableName);

        // Lookup existing DynamoDB HMRC ITSA account coding-out status async request table
        ITable hmrcItsaCodingOutStatusGetAsyncRequestsTable = Table.fromTableName(
                this,
                "ImportedHmrcItsaCodingOutStatusGetAsyncRequestsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.hmrcItsaCodingOutStatusGetAsyncRequestsTableName);

        // Lookup existing DynamoDB HMRC ITSA account penalties async request table
        ITable hmrcItsaPenaltiesGetAsyncRequestsTable = Table.fromTableName(
                this,
                "ImportedHmrcItsaPenaltiesGetAsyncRequestsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.hmrcItsaPenaltiesGetAsyncRequestsTableName);

        // The HMRC handlers open an HMRC grant in the mcp-sessions table themselves, so the token
        // never leaves Submit: they read the sealed grant and refresh it with the HMRC client secret.
        var grantStore = McpHmrcGrantAccessHelper.lookup(
                this,
                props.deploymentName(),
                props.sharedNames().data.mcpSessionsTableName,
                props.sharedNames().mcp.mcpOauthBlobKeySecretArnParameterName);

        this.lambdaFunctionProps = new java.util.ArrayList<>();

        // Region and account for Secrets Manager access
        var region = props.getEnv() != null ? props.getEnv().getRegion() : "eu-west-2";
        var account = props.getEnv() != null ? props.getEnv().getAccount() : "";

        // Construct EventBridge activity bus ARN for IAM policies
        var activityBusArn = String.format(
                "arn:aws:events:%s:%s:event-bus/%s", region, account, props.sharedNames().activity.activityBusName);

        // ITSA account balance and transactions
        var itsaAccountBalanceGetLambdaEnv = new PopulatedMap<String, String>()
                .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                .with("HMRC_BASE_URI", props.hmrcBaseUri())
                .with("HMRC_SANDBOX_BASE_URI", props.hmrcSandboxBaseUri())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", props.sharedNames().data.bundlesTableName)
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                .with("HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", hmrcApiRequestsTable.getTableName())
                .with(
                        "HMRC_ITSA_ACCOUNT_BALANCE_GET_ASYNC_REQUESTS_TABLE_NAME",
                        hmrcItsaAccountBalanceGetAsyncRequestsTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                itsaAccountBalanceGetLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        if (props.mcpUserPoolClientId() != null && !props.mcpUserPoolClientId().isBlank()) {
            itsaAccountBalanceGetLambdaEnv.with("COGNITO_MCP_CLIENT_ID", props.mcpUserPoolClientId());
        }
        withGrantEnv(itsaAccountBalanceGetLambdaEnv, grantStore, props);
        var hmrcItsaAccountBalanceGetLambdaUrlOrigin = new AsyncApiLambda(
                this,
                AsyncApiLambdaProps.builder()
                        .idPrefix(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountBalanceGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .workerFunctionName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetWorkerLambdaFunctionName)
                        .workerHandler(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetWorkerLambdaHandler)
                        .workerLambdaArn(props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetWorkerLambdaArn)
                        .workerProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountBalanceGetWorkerProvisionedConcurrencyLambdaAliasArn)
                        .workerQueueName(props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetLambdaQueueName)
                        .workerDeadLetterQueueName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetLambdaDeadLetterQueueName)
                        .workerProvisionedConcurrency(0)
                        .workerLambdaTimeout(Duration.seconds(120))
                        .queueVisibilityTimeout(Duration.seconds(140))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetLambdaUrlPath)
                        .jwtAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetLambdaJwtAuthorizer)
                        .customAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetLambdaCustomAuthorizer)
                        .environment(itsaAccountBalanceGetLambdaEnv)
                        .build());

        // Update API environment with SQS queue URL
        itsaAccountBalanceGetLambdaEnv.put(
                "SQS_QUEUE_URL", hmrcItsaAccountBalanceGetLambdaUrlOrigin.queue.getQueueUrl());

        this.hmrcItsaAccountBalanceGetLambdaProps = hmrcItsaAccountBalanceGetLambdaUrlOrigin.apiProps;
        this.hmrcItsaAccountBalanceGetLambda = hmrcItsaAccountBalanceGetLambdaUrlOrigin.ingestLambda;
        grantGrantAccess(this.hmrcItsaAccountBalanceGetLambda, grantStore, props);
        this.hmrcItsaAccountBalanceGetLambdaLogGroup = hmrcItsaAccountBalanceGetLambdaUrlOrigin.logGroup;
        this.lambdaFunctionProps.add(this.hmrcItsaAccountBalanceGetLambdaProps);
        infof(
                "Created Async API Lambda %s for ITSA account balance and transactions retrieval with ingestHandler %s and worker %s",
                this.hmrcItsaAccountBalanceGetLambda.getNode().getId(),
                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetIngestLambdaHandler,
                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountBalanceGetWorkerLambdaHandler);

        // Grant the ITSA account balance and transactions retrieval Lambda and its worker permission to access DynamoDB
        // Bundles
        // Table
        List.of(this.hmrcItsaAccountBalanceGetLambda, hmrcItsaAccountBalanceGetLambdaUrlOrigin.workerLambda)
                .forEach(fn -> {
                    bundlesTable.grant(fn, "dynamodb:Query");
                    practiceClientsTable.grant(fn, "dynamodb:GetItem");
                    hmrcApiRequestsTable.grant(fn, "dynamodb:PutItem");
                    hmrcItsaAccountBalanceGetAsyncRequestsTable.grant(fn, "dynamodb:GetItem", "dynamodb:UpdateItem");

                    // Grant access to user sub hash salt secret in Secrets Manager
                    SubHashSaltHelper.grantSaltAccess(fn, region, account, props.envName());

                    // enforceBundles() grants the operator bundle to an email on the operator list
                    OperatorEmailsHelper.grantOperatorEmailsAccess(fn, region, account, props.envName());

                    // Grant EventBridge PutEvents permission
                    fn.addToRolePolicy(PolicyStatement.Builder.create()
                            .effect(Effect.ALLOW)
                            .actions(List.of("events:PutEvents"))
                            .resources(List.of(activityBusArn))
                            .build());
                });
        infof(
                "Granted DynamoDB and Secrets Manager salt permissions to %s and its worker",
                this.hmrcItsaAccountBalanceGetLambda.getFunctionName());

        // ITSA account payments and allocations
        var itsaAccountPaymentsGetLambdaEnv = new PopulatedMap<String, String>()
                .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                .with("HMRC_BASE_URI", props.hmrcBaseUri())
                .with("HMRC_SANDBOX_BASE_URI", props.hmrcSandboxBaseUri())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", props.sharedNames().data.bundlesTableName)
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                .with("HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", hmrcApiRequestsTable.getTableName())
                .with(
                        "HMRC_ITSA_ACCOUNT_PAYMENTS_GET_ASYNC_REQUESTS_TABLE_NAME",
                        hmrcItsaAccountPaymentsGetAsyncRequestsTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                itsaAccountPaymentsGetLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        if (props.mcpUserPoolClientId() != null && !props.mcpUserPoolClientId().isBlank()) {
            itsaAccountPaymentsGetLambdaEnv.with("COGNITO_MCP_CLIENT_ID", props.mcpUserPoolClientId());
        }
        withGrantEnv(itsaAccountPaymentsGetLambdaEnv, grantStore, props);
        var hmrcItsaAccountPaymentsGetLambdaUrlOrigin = new AsyncApiLambda(
                this,
                AsyncApiLambdaProps.builder()
                        .idPrefix(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountPaymentsGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .workerFunctionName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetWorkerLambdaFunctionName)
                        .workerHandler(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetWorkerLambdaHandler)
                        .workerLambdaArn(props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetWorkerLambdaArn)
                        .workerProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountPaymentsGetWorkerProvisionedConcurrencyLambdaAliasArn)
                        .workerQueueName(props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetLambdaQueueName)
                        .workerDeadLetterQueueName(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountPaymentsGetLambdaDeadLetterQueueName)
                        .workerProvisionedConcurrency(0)
                        .workerLambdaTimeout(Duration.seconds(120))
                        .queueVisibilityTimeout(Duration.seconds(140))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetLambdaUrlPath)
                        .jwtAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetLambdaJwtAuthorizer)
                        .customAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetLambdaCustomAuthorizer)
                        .environment(itsaAccountPaymentsGetLambdaEnv)
                        .build());

        // Update API environment with SQS queue URL
        itsaAccountPaymentsGetLambdaEnv.put(
                "SQS_QUEUE_URL", hmrcItsaAccountPaymentsGetLambdaUrlOrigin.queue.getQueueUrl());

        this.hmrcItsaAccountPaymentsGetLambdaProps = hmrcItsaAccountPaymentsGetLambdaUrlOrigin.apiProps;
        this.hmrcItsaAccountPaymentsGetLambda = hmrcItsaAccountPaymentsGetLambdaUrlOrigin.ingestLambda;
        grantGrantAccess(this.hmrcItsaAccountPaymentsGetLambda, grantStore, props);
        this.hmrcItsaAccountPaymentsGetLambdaLogGroup = hmrcItsaAccountPaymentsGetLambdaUrlOrigin.logGroup;
        this.lambdaFunctionProps.add(this.hmrcItsaAccountPaymentsGetLambdaProps);
        infof(
                "Created Async API Lambda %s for ITSA account payments and allocations retrieval with ingestHandler %s and worker %s",
                this.hmrcItsaAccountPaymentsGetLambda.getNode().getId(),
                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetIngestLambdaHandler,
                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountPaymentsGetWorkerLambdaHandler);

        // Grant the ITSA account payments and allocations retrieval Lambda and its worker permission to access DynamoDB
        // Bundles
        // Table
        List.of(this.hmrcItsaAccountPaymentsGetLambda, hmrcItsaAccountPaymentsGetLambdaUrlOrigin.workerLambda)
                .forEach(fn -> {
                    bundlesTable.grant(fn, "dynamodb:Query");
                    practiceClientsTable.grant(fn, "dynamodb:GetItem");
                    hmrcApiRequestsTable.grant(fn, "dynamodb:PutItem");
                    hmrcItsaAccountPaymentsGetAsyncRequestsTable.grant(fn, "dynamodb:GetItem", "dynamodb:UpdateItem");

                    // Grant access to user sub hash salt secret in Secrets Manager
                    SubHashSaltHelper.grantSaltAccess(fn, region, account, props.envName());

                    // enforceBundles() grants the operator bundle to an email on the operator list
                    OperatorEmailsHelper.grantOperatorEmailsAccess(fn, region, account, props.envName());

                    // Grant EventBridge PutEvents permission
                    fn.addToRolePolicy(PolicyStatement.Builder.create()
                            .effect(Effect.ALLOW)
                            .actions(List.of("events:PutEvents"))
                            .resources(List.of(activityBusArn))
                            .build());
                });
        infof(
                "Granted DynamoDB and Secrets Manager salt permissions to %s and its worker",
                this.hmrcItsaAccountPaymentsGetLambda.getFunctionName());

        // ITSA account charge history
        var itsaAccountChargeHistoryGetLambdaEnv = new PopulatedMap<String, String>()
                .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                .with("HMRC_BASE_URI", props.hmrcBaseUri())
                .with("HMRC_SANDBOX_BASE_URI", props.hmrcSandboxBaseUri())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", props.sharedNames().data.bundlesTableName)
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                .with("HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", hmrcApiRequestsTable.getTableName())
                .with(
                        "HMRC_ITSA_ACCOUNT_CHARGE_HISTORY_GET_ASYNC_REQUESTS_TABLE_NAME",
                        hmrcItsaAccountChargeHistoryGetAsyncRequestsTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                itsaAccountChargeHistoryGetLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        if (props.mcpUserPoolClientId() != null && !props.mcpUserPoolClientId().isBlank()) {
            itsaAccountChargeHistoryGetLambdaEnv.with("COGNITO_MCP_CLIENT_ID", props.mcpUserPoolClientId());
        }
        withGrantEnv(itsaAccountChargeHistoryGetLambdaEnv, grantStore, props);
        var hmrcItsaAccountChargeHistoryGetLambdaUrlOrigin = new AsyncApiLambda(
                this,
                AsyncApiLambdaProps.builder()
                        .idPrefix(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountChargeHistoryGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountChargeHistoryGetIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountChargeHistoryGetIngestLambdaHandler)
                        .ingestLambdaArn(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountChargeHistoryGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountChargeHistoryGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .workerFunctionName(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountChargeHistoryGetWorkerLambdaFunctionName)
                        .workerHandler(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountChargeHistoryGetWorkerLambdaHandler)
                        .workerLambdaArn(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountChargeHistoryGetWorkerLambdaArn)
                        .workerProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountChargeHistoryGetWorkerProvisionedConcurrencyLambdaAliasArn)
                        .workerQueueName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountChargeHistoryGetLambdaQueueName)
                        .workerDeadLetterQueueName(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountChargeHistoryGetLambdaDeadLetterQueueName)
                        .workerProvisionedConcurrency(0)
                        .workerLambdaTimeout(Duration.seconds(120))
                        .queueVisibilityTimeout(Duration.seconds(140))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountChargeHistoryGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountChargeHistoryGetLambdaUrlPath)
                        .jwtAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountChargeHistoryGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaAccountChargeHistoryGetLambdaCustomAuthorizer)
                        .environment(itsaAccountChargeHistoryGetLambdaEnv)
                        .build());

        // Update API environment with SQS queue URL
        itsaAccountChargeHistoryGetLambdaEnv.put(
                "SQS_QUEUE_URL", hmrcItsaAccountChargeHistoryGetLambdaUrlOrigin.queue.getQueueUrl());

        this.hmrcItsaAccountChargeHistoryGetLambdaProps = hmrcItsaAccountChargeHistoryGetLambdaUrlOrigin.apiProps;
        this.hmrcItsaAccountChargeHistoryGetLambda = hmrcItsaAccountChargeHistoryGetLambdaUrlOrigin.ingestLambda;
        grantGrantAccess(this.hmrcItsaAccountChargeHistoryGetLambda, grantStore, props);
        this.hmrcItsaAccountChargeHistoryGetLambdaLogGroup = hmrcItsaAccountChargeHistoryGetLambdaUrlOrigin.logGroup;
        this.lambdaFunctionProps.add(this.hmrcItsaAccountChargeHistoryGetLambdaProps);
        infof(
                "Created Async API Lambda %s for ITSA account charge history retrieval with ingestHandler %s and worker %s",
                this.hmrcItsaAccountChargeHistoryGetLambda.getNode().getId(),
                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountChargeHistoryGetIngestLambdaHandler,
                props.sharedNames().hmrcItsaAccounts.hmrcItsaAccountChargeHistoryGetWorkerLambdaHandler);

        // Grant the ITSA account charge history retrieval Lambda and its worker permission to access DynamoDB Bundles
        // Table
        List.of(this.hmrcItsaAccountChargeHistoryGetLambda, hmrcItsaAccountChargeHistoryGetLambdaUrlOrigin.workerLambda)
                .forEach(fn -> {
                    bundlesTable.grant(fn, "dynamodb:Query");
                    practiceClientsTable.grant(fn, "dynamodb:GetItem");
                    hmrcApiRequestsTable.grant(fn, "dynamodb:PutItem");
                    hmrcItsaAccountChargeHistoryGetAsyncRequestsTable.grant(
                            fn, "dynamodb:GetItem", "dynamodb:UpdateItem");

                    // Grant access to user sub hash salt secret in Secrets Manager
                    SubHashSaltHelper.grantSaltAccess(fn, region, account, props.envName());

                    // enforceBundles() grants the operator bundle to an email on the operator list
                    OperatorEmailsHelper.grantOperatorEmailsAccess(fn, region, account, props.envName());

                    // Grant EventBridge PutEvents permission
                    fn.addToRolePolicy(PolicyStatement.Builder.create()
                            .effect(Effect.ALLOW)
                            .actions(List.of("events:PutEvents"))
                            .resources(List.of(activityBusArn))
                            .build());
                });
        infof(
                "Granted DynamoDB and Secrets Manager salt permissions to %s and its worker",
                this.hmrcItsaAccountChargeHistoryGetLambda.getFunctionName());

        // ITSA account coding-out amounts
        var itsaCodingOutAmountsGetLambdaEnv = new PopulatedMap<String, String>()
                .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                .with("HMRC_BASE_URI", props.hmrcBaseUri())
                .with("HMRC_SANDBOX_BASE_URI", props.hmrcSandboxBaseUri())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", props.sharedNames().data.bundlesTableName)
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                .with("HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", hmrcApiRequestsTable.getTableName())
                .with(
                        "HMRC_ITSA_CODING_OUT_AMOUNTS_GET_ASYNC_REQUESTS_TABLE_NAME",
                        hmrcItsaCodingOutAmountsGetAsyncRequestsTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                itsaCodingOutAmountsGetLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        if (props.mcpUserPoolClientId() != null && !props.mcpUserPoolClientId().isBlank()) {
            itsaCodingOutAmountsGetLambdaEnv.with("COGNITO_MCP_CLIENT_ID", props.mcpUserPoolClientId());
        }
        withGrantEnv(itsaCodingOutAmountsGetLambdaEnv, grantStore, props);
        var hmrcItsaCodingOutAmountsGetLambdaUrlOrigin = new AsyncApiLambda(
                this,
                AsyncApiLambdaProps.builder()
                        .idPrefix(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaCodingOutAmountsGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaCodingOutAmountsGetIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetIngestLambdaHandler)
                        .ingestLambdaArn(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaCodingOutAmountsGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .workerFunctionName(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaCodingOutAmountsGetWorkerLambdaFunctionName)
                        .workerHandler(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetWorkerLambdaHandler)
                        .workerLambdaArn(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetWorkerLambdaArn)
                        .workerProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaCodingOutAmountsGetWorkerProvisionedConcurrencyLambdaAliasArn)
                        .workerQueueName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetLambdaQueueName)
                        .workerDeadLetterQueueName(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaCodingOutAmountsGetLambdaDeadLetterQueueName)
                        .workerProvisionedConcurrency(0)
                        .workerLambdaTimeout(Duration.seconds(120))
                        .queueVisibilityTimeout(Duration.seconds(140))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetLambdaUrlPath)
                        .jwtAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetLambdaJwtAuthorizer)
                        .customAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetLambdaCustomAuthorizer)
                        .environment(itsaCodingOutAmountsGetLambdaEnv)
                        .build());

        // Update API environment with SQS queue URL
        itsaCodingOutAmountsGetLambdaEnv.put(
                "SQS_QUEUE_URL", hmrcItsaCodingOutAmountsGetLambdaUrlOrigin.queue.getQueueUrl());

        this.hmrcItsaCodingOutAmountsGetLambdaProps = hmrcItsaCodingOutAmountsGetLambdaUrlOrigin.apiProps;
        this.hmrcItsaCodingOutAmountsGetLambda = hmrcItsaCodingOutAmountsGetLambdaUrlOrigin.ingestLambda;
        grantGrantAccess(this.hmrcItsaCodingOutAmountsGetLambda, grantStore, props);
        this.hmrcItsaCodingOutAmountsGetLambdaLogGroup = hmrcItsaCodingOutAmountsGetLambdaUrlOrigin.logGroup;
        this.lambdaFunctionProps.add(this.hmrcItsaCodingOutAmountsGetLambdaProps);
        infof(
                "Created Async API Lambda %s for ITSA account coding-out amounts retrieval with ingestHandler %s and worker %s",
                this.hmrcItsaCodingOutAmountsGetLambda.getNode().getId(),
                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetIngestLambdaHandler,
                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetWorkerLambdaHandler);

        // Grant the ITSA account coding-out amounts retrieval Lambda and its worker permission to access DynamoDB
        // Bundles
        // Table
        List.of(this.hmrcItsaCodingOutAmountsGetLambda, hmrcItsaCodingOutAmountsGetLambdaUrlOrigin.workerLambda)
                .forEach(fn -> {
                    bundlesTable.grant(fn, "dynamodb:Query");
                    practiceClientsTable.grant(fn, "dynamodb:GetItem");
                    hmrcApiRequestsTable.grant(fn, "dynamodb:PutItem");
                    hmrcItsaCodingOutAmountsGetAsyncRequestsTable.grant(fn, "dynamodb:GetItem", "dynamodb:UpdateItem");

                    // Grant access to user sub hash salt secret in Secrets Manager
                    SubHashSaltHelper.grantSaltAccess(fn, region, account, props.envName());

                    // enforceBundles() grants the operator bundle to an email on the operator list
                    OperatorEmailsHelper.grantOperatorEmailsAccess(fn, region, account, props.envName());

                    // Grant EventBridge PutEvents permission
                    fn.addToRolePolicy(PolicyStatement.Builder.create()
                            .effect(Effect.ALLOW)
                            .actions(List.of("events:PutEvents"))
                            .resources(List.of(activityBusArn))
                            .build());
                });
        infof(
                "Granted DynamoDB and Secrets Manager salt permissions to %s and its worker",
                this.hmrcItsaCodingOutAmountsGetLambda.getFunctionName());

        // ITSA account coding-out status
        var itsaCodingOutStatusGetLambdaEnv = new PopulatedMap<String, String>()
                .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                .with("HMRC_BASE_URI", props.hmrcBaseUri())
                .with("HMRC_SANDBOX_BASE_URI", props.hmrcSandboxBaseUri())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", props.sharedNames().data.bundlesTableName)
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                .with("HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", hmrcApiRequestsTable.getTableName())
                .with(
                        "HMRC_ITSA_CODING_OUT_STATUS_GET_ASYNC_REQUESTS_TABLE_NAME",
                        hmrcItsaCodingOutStatusGetAsyncRequestsTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                itsaCodingOutStatusGetLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        if (props.mcpUserPoolClientId() != null && !props.mcpUserPoolClientId().isBlank()) {
            itsaCodingOutStatusGetLambdaEnv.with("COGNITO_MCP_CLIENT_ID", props.mcpUserPoolClientId());
        }
        withGrantEnv(itsaCodingOutStatusGetLambdaEnv, grantStore, props);
        var hmrcItsaCodingOutStatusGetLambdaUrlOrigin = new AsyncApiLambda(
                this,
                AsyncApiLambdaProps.builder()
                        .idPrefix(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaCodingOutStatusGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .workerFunctionName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetWorkerLambdaFunctionName)
                        .workerHandler(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetWorkerLambdaHandler)
                        .workerLambdaArn(props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetWorkerLambdaArn)
                        .workerProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaCodingOutStatusGetWorkerProvisionedConcurrencyLambdaAliasArn)
                        .workerQueueName(props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetLambdaQueueName)
                        .workerDeadLetterQueueName(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaCodingOutStatusGetLambdaDeadLetterQueueName)
                        .workerProvisionedConcurrency(0)
                        .workerLambdaTimeout(Duration.seconds(120))
                        .queueVisibilityTimeout(Duration.seconds(140))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetLambdaUrlPath)
                        .jwtAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetLambdaJwtAuthorizer)
                        .customAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetLambdaCustomAuthorizer)
                        .environment(itsaCodingOutStatusGetLambdaEnv)
                        .build());

        // Update API environment with SQS queue URL
        itsaCodingOutStatusGetLambdaEnv.put(
                "SQS_QUEUE_URL", hmrcItsaCodingOutStatusGetLambdaUrlOrigin.queue.getQueueUrl());

        this.hmrcItsaCodingOutStatusGetLambdaProps = hmrcItsaCodingOutStatusGetLambdaUrlOrigin.apiProps;
        this.hmrcItsaCodingOutStatusGetLambda = hmrcItsaCodingOutStatusGetLambdaUrlOrigin.ingestLambda;
        grantGrantAccess(this.hmrcItsaCodingOutStatusGetLambda, grantStore, props);
        this.hmrcItsaCodingOutStatusGetLambdaLogGroup = hmrcItsaCodingOutStatusGetLambdaUrlOrigin.logGroup;
        this.lambdaFunctionProps.add(this.hmrcItsaCodingOutStatusGetLambdaProps);
        infof(
                "Created Async API Lambda %s for ITSA account coding-out status retrieval with ingestHandler %s and worker %s",
                this.hmrcItsaCodingOutStatusGetLambda.getNode().getId(),
                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetIngestLambdaHandler,
                props.sharedNames().hmrcItsaAccounts.hmrcItsaCodingOutStatusGetWorkerLambdaHandler);

        // Grant the ITSA account coding-out status retrieval Lambda and its worker permission to access DynamoDB
        // Bundles
        // Table
        List.of(this.hmrcItsaCodingOutStatusGetLambda, hmrcItsaCodingOutStatusGetLambdaUrlOrigin.workerLambda)
                .forEach(fn -> {
                    bundlesTable.grant(fn, "dynamodb:Query");
                    practiceClientsTable.grant(fn, "dynamodb:GetItem");
                    hmrcApiRequestsTable.grant(fn, "dynamodb:PutItem");
                    hmrcItsaCodingOutStatusGetAsyncRequestsTable.grant(fn, "dynamodb:GetItem", "dynamodb:UpdateItem");

                    // Grant access to user sub hash salt secret in Secrets Manager
                    SubHashSaltHelper.grantSaltAccess(fn, region, account, props.envName());

                    // enforceBundles() grants the operator bundle to an email on the operator list
                    OperatorEmailsHelper.grantOperatorEmailsAccess(fn, region, account, props.envName());

                    // Grant EventBridge PutEvents permission
                    fn.addToRolePolicy(PolicyStatement.Builder.create()
                            .effect(Effect.ALLOW)
                            .actions(List.of("events:PutEvents"))
                            .resources(List.of(activityBusArn))
                            .build());
                });
        infof(
                "Granted DynamoDB and Secrets Manager salt permissions to %s and its worker",
                this.hmrcItsaCodingOutStatusGetLambda.getFunctionName());

        // ITSA account penalties
        var itsaPenaltiesGetLambdaEnv = new PopulatedMap<String, String>()
                .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                .with("HMRC_BASE_URI", props.hmrcBaseUri())
                .with("HMRC_SANDBOX_BASE_URI", props.hmrcSandboxBaseUri())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", props.sharedNames().data.bundlesTableName)
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                .with("HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", hmrcApiRequestsTable.getTableName())
                .with(
                        "HMRC_ITSA_PENALTIES_GET_ASYNC_REQUESTS_TABLE_NAME",
                        hmrcItsaPenaltiesGetAsyncRequestsTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                itsaPenaltiesGetLambdaEnv, props.sharedNames().data.integrationCallsTableName, props.deploymentName());
        if (props.mcpUserPoolClientId() != null && !props.mcpUserPoolClientId().isBlank()) {
            itsaPenaltiesGetLambdaEnv.with("COGNITO_MCP_CLIENT_ID", props.mcpUserPoolClientId());
        }
        withGrantEnv(itsaPenaltiesGetLambdaEnv, grantStore, props);
        var hmrcItsaPenaltiesGetLambdaUrlOrigin = new AsyncApiLambda(
                this,
                AsyncApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaPenaltiesGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .workerFunctionName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetWorkerLambdaFunctionName)
                        .workerHandler(props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetWorkerLambdaHandler)
                        .workerLambdaArn(props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetWorkerLambdaArn)
                        .workerProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaPenaltiesGetWorkerProvisionedConcurrencyLambdaAliasArn)
                        .workerQueueName(props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetLambdaQueueName)
                        .workerDeadLetterQueueName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetLambdaDeadLetterQueueName)
                        .workerProvisionedConcurrency(0)
                        .workerLambdaTimeout(Duration.seconds(120))
                        .queueVisibilityTimeout(Duration.seconds(140))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetLambdaJwtAuthorizer)
                        .customAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetLambdaCustomAuthorizer)
                        .environment(itsaPenaltiesGetLambdaEnv)
                        .build());

        // Update API environment with SQS queue URL
        itsaPenaltiesGetLambdaEnv.put("SQS_QUEUE_URL", hmrcItsaPenaltiesGetLambdaUrlOrigin.queue.getQueueUrl());

        this.hmrcItsaPenaltiesGetLambdaProps = hmrcItsaPenaltiesGetLambdaUrlOrigin.apiProps;
        this.hmrcItsaPenaltiesGetLambda = hmrcItsaPenaltiesGetLambdaUrlOrigin.ingestLambda;
        grantGrantAccess(this.hmrcItsaPenaltiesGetLambda, grantStore, props);
        this.hmrcItsaPenaltiesGetLambdaLogGroup = hmrcItsaPenaltiesGetLambdaUrlOrigin.logGroup;
        this.lambdaFunctionProps.add(this.hmrcItsaPenaltiesGetLambdaProps);
        infof(
                "Created Async API Lambda %s for ITSA account penalties retrieval with ingestHandler %s and worker %s",
                this.hmrcItsaPenaltiesGetLambda.getNode().getId(),
                props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetIngestLambdaHandler,
                props.sharedNames().hmrcItsaAccounts.hmrcItsaPenaltiesGetWorkerLambdaHandler);

        // Grant the ITSA account penalties retrieval Lambda and its worker permission to access DynamoDB Bundles
        // Table
        List.of(this.hmrcItsaPenaltiesGetLambda, hmrcItsaPenaltiesGetLambdaUrlOrigin.workerLambda)
                .forEach(fn -> {
                    bundlesTable.grant(fn, "dynamodb:Query");
                    practiceClientsTable.grant(fn, "dynamodb:GetItem");
                    hmrcApiRequestsTable.grant(fn, "dynamodb:PutItem");
                    hmrcItsaPenaltiesGetAsyncRequestsTable.grant(fn, "dynamodb:GetItem", "dynamodb:UpdateItem");

                    // Grant access to user sub hash salt secret in Secrets Manager
                    SubHashSaltHelper.grantSaltAccess(fn, region, account, props.envName());

                    // enforceBundles() grants the operator bundle to an email on the operator list
                    OperatorEmailsHelper.grantOperatorEmailsAccess(fn, region, account, props.envName());

                    // Grant EventBridge PutEvents permission
                    fn.addToRolePolicy(PolicyStatement.Builder.create()
                            .effect(Effect.ALLOW)
                            .actions(List.of("events:PutEvents"))
                            .resources(List.of(activityBusArn))
                            .build());
                });
        infof(
                "Granted DynamoDB and Secrets Manager salt permissions to %s and its worker",
                this.hmrcItsaPenaltiesGetLambda.getFunctionName());

        // Self Assessment payments on HMRC's pages: the start and the status. HMRC's Initiate payment
        // API is application-restricted, so both call it under a client credentials token of the
        // sandbox or the production application, and neither reads a customer's HMRC token. The
        // journeys go in the VAT payment journeys table, each record with its tax regime.
        ITable paymentJourneysTable = Table.fromTableName(
                this,
                "ImportedPaymentJourneysTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.vatPaymentJourneysTableName);
        var itsaPaymentLambdaEnv = new PopulatedMap<String, String>()
                .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                .with("HMRC_BASE_URI", props.hmrcBaseUri())
                .with("HMRC_CLIENT_ID", props.hmrcClientId())
                .with("HMRC_SANDBOX_BASE_URI", props.hmrcSandboxBaseUri())
                .with("HMRC_SANDBOX_CLIENT_ID", props.hmrcSandboxClientId())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", props.sharedNames().data.bundlesTableName)
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                .with("VAT_PAYMENT_JOURNEYS_DYNAMODB_TABLE_NAME", paymentJourneysTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                itsaPaymentLambdaEnv, props.sharedNames().data.integrationCallsTableName, props.deploymentName());
        if (StringUtils.isNotBlank(props.hmrcClientSecretArn())) {
            itsaPaymentLambdaEnv.with("HMRC_CLIENT_SECRET_ARN", props.hmrcClientSecretArn());
        }
        if (StringUtils.isNotBlank(props.hmrcSandboxClientSecretArn())) {
            itsaPaymentLambdaEnv.with("HMRC_SANDBOX_CLIENT_SECRET_ARN", props.hmrcSandboxClientSecretArn());
        }
        var hmrcItsaPaymentStartPostLambdaUrlOrigin = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStartPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStartPostIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStartPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStartPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaPaymentStartPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStartPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStartPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStartPostLambdaJwtAuthorizer)
                        .customAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStartPostLambdaCustomAuthorizer)
                        .environment(itsaPaymentLambdaEnv)
                        .build());
        this.hmrcItsaPaymentStartPostLambdaProps = hmrcItsaPaymentStartPostLambdaUrlOrigin.apiProps;
        this.hmrcItsaPaymentStartPostLambda = hmrcItsaPaymentStartPostLambdaUrlOrigin.ingestLambda;
        this.lambdaFunctionProps.add(this.hmrcItsaPaymentStartPostLambdaProps);
        var hmrcItsaPaymentStatusGetLambdaUrlOrigin = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStatusGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStatusGetIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStatusGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStatusGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .hmrcItsaAccounts
                                .hmrcItsaPaymentStatusGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStatusGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStatusGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStatusGetLambdaJwtAuthorizer)
                        .customAuthorizer(
                                props.sharedNames().hmrcItsaAccounts.hmrcItsaPaymentStatusGetLambdaCustomAuthorizer)
                        .environment(itsaPaymentLambdaEnv)
                        .build());
        this.hmrcItsaPaymentStatusGetLambdaProps = hmrcItsaPaymentStatusGetLambdaUrlOrigin.apiProps;
        this.hmrcItsaPaymentStatusGetLambda = hmrcItsaPaymentStatusGetLambdaUrlOrigin.ingestLambda;
        this.lambdaFunctionProps.add(this.hmrcItsaPaymentStatusGetLambdaProps);
        // The start writes a journey; the status reads it by key and writes its last status.
        paymentJourneysTable.grant(this.hmrcItsaPaymentStartPostLambda, "dynamodb:PutItem");
        paymentJourneysTable.grant(this.hmrcItsaPaymentStatusGetLambda, "dynamodb:GetItem", "dynamodb:UpdateItem");
        List.of(this.hmrcItsaPaymentStartPostLambda, this.hmrcItsaPaymentStatusGetLambda)
                .forEach(fn -> {
                    bundlesTable.grant(fn, "dynamodb:Query");
                    practiceClientsTable.grant(fn, "dynamodb:GetItem");
                    SubHashSaltHelper.grantSaltAccess(fn, region, account, props.envName());
                    OperatorEmailsHelper.grantOperatorEmailsAccess(fn, region, account, props.envName());
                    fn.addToRolePolicy(PolicyStatement.Builder.create()
                            .effect(Effect.ALLOW)
                            .actions(List.of("events:PutEvents"))
                            .resources(List.of(activityBusArn))
                            .build());
                    List<String> clientSecretArns = new java.util.ArrayList<>();
                    for (String arn : new String[] {props.hmrcClientSecretArn(), props.hmrcSandboxClientSecretArn()}) {
                        if (StringUtils.isNotBlank(arn)) clientSecretArns.add(arn.endsWith("-*") ? arn : arn + "-*");
                    }
                    if (!clientSecretArns.isEmpty()) {
                        fn.addToRolePolicy(PolicyStatement.Builder.create()
                                .effect(Effect.ALLOW)
                                .actions(List.of("secretsmanager:GetSecretValue"))
                                .resources(clientSecretArns)
                                .build());
                    }
                });
        infof(
                "Created Lambdas %s and %s for Self Assessment payments",
                this.hmrcItsaPaymentStartPostLambda.getNode().getId(),
                this.hmrcItsaPaymentStatusGetLambda.getNode().getId());

        FphCheckAccess.wireSenders(this, props.sharedNames().hmrc.hmrcFphCheckQueueName, Set.of());

        Lambda.appStackErrorsAlarm(
                this,
                props.envName(),
                props.resourceNamePrefix(),
                "hmrc-itsa-accounts",
                List.of(
                        hmrcItsaAccountBalanceGetLambdaUrlOrigin,
                        hmrcItsaAccountPaymentsGetLambdaUrlOrigin,
                        hmrcItsaAccountChargeHistoryGetLambdaUrlOrigin,
                        hmrcItsaCodingOutAmountsGetLambdaUrlOrigin,
                        hmrcItsaCodingOutStatusGetLambdaUrlOrigin,
                        hmrcItsaPenaltiesGetLambdaUrlOrigin));

        infof("HmrcItsaAccountsStack %s created successfully for %s", id, props.deploymentName());
    }

    // The environment and grants an HMRC handler needs to open an HMRC grant.
    private static void withGrantEnv(
            PopulatedMap<String, String> env,
            McpHmrcGrantAccessHelper.GrantStore grantStore,
            HmrcItsaAccountsStackProps props) {
        McpHmrcGrantAccessHelper.addEnv(
                env,
                grantStore,
                props.hmrcBaseUri(),
                props.hmrcClientId(),
                props.hmrcClientSecretArn(),
                props.hmrcSandboxBaseUri(),
                props.hmrcSandboxClientId(),
                props.hmrcSandboxClientSecretArn());
    }

    private static void grantGrantAccess(
            Function fn, McpHmrcGrantAccessHelper.GrantStore grantStore, HmrcItsaAccountsStackProps props) {
        McpHmrcGrantAccessHelper.grant(fn, grantStore, props.hmrcClientSecretArn(), props.hmrcSandboxClientSecretArn());
    }
}
