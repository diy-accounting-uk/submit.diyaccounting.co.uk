/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.AbstractApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.AsyncApiLambda;
import co.uk.diyaccounting.submit.constructs.AsyncApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.names.HmrcItsaAddOnsNames.AsyncRoute;
import co.uk.diyaccounting.submit.utils.FphCheckAccess;
import co.uk.diyaccounting.submit.utils.IntegrationCallAccess;
import co.uk.diyaccounting.submit.utils.McpHmrcGrantAccessHelper;
import co.uk.diyaccounting.submit.utils.OperatorEmailsHelper;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import java.util.ArrayList;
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
import software.constructs.Construct;

/**
 * Holds the Income Tax add-on Lambdas: the CIS deductions routes and the other income routes
 * (dividends, savings, employments and pensions income).
 * Each async Lambda pair costs about nineteen resources, so these live apart from HmrcItsaStack and
 * HmrcItsaPropertyStack. A Lambda with a fixed function name stays in the stack that first deployed
 * it, because a move between stacks fails on deploy.
 */
public class HmrcItsaAddOnsStack extends Stack {

    public List<AbstractApiLambdaProps> lambdaFunctionProps;
    public List<AsyncApiLambda> asyncLambdas;

    @Value.Immutable
    public interface HmrcItsaAddOnsStackProps extends StackProps, SubmitStackProps {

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

        static ImmutableHmrcItsaAddOnsStackProps.Builder builder() {
            return ImmutableHmrcItsaAddOnsStackProps.builder();
        }
    }

    public HmrcItsaAddOnsStack(Construct scope, String id, HmrcItsaAddOnsStackProps props) {
        this(scope, id, null, props);
    }

    public HmrcItsaAddOnsStack(Construct scope, String id, StackProps stackProps, HmrcItsaAddOnsStackProps props) {
        super(scope, id, stackProps);

        var names = props.sharedNames().hmrcItsaAddOns;
        var data = props.sharedNames().data;

        ITable bundlesTable = Table.fromTableName(
                this, "ImportedBundlesTable-%s".formatted(props.deploymentName()), data.bundlesTableName);
        ITable hmrcApiRequestsTable = Table.fromTableName(
                this,
                "ImportedHmrcApiRequestsTable-%s".formatted(props.deploymentName()),
                data.hmrcApiRequestsTableName);
        ITable receiptsTable = Table.fromTableName(
                this, "ImportedReceiptsTable-%s".formatted(props.deploymentName()), data.receiptsTableName);

        // The HMRC handlers open an HMRC grant in the mcp-sessions table themselves, so the token
        // never leaves Submit: they read the sealed grant and refresh it with the HMRC client secret.
        var grantStore = McpHmrcGrantAccessHelper.lookup(
                this,
                props.deploymentName(),
                data.mcpSessionsTableName,
                props.sharedNames().mcp.mcpOauthBlobKeySecretArnParameterName);

        var region = props.getEnv() != null ? props.getEnv().getRegion() : "eu-west-2";
        var account = props.getEnv() != null ? props.getEnv().getAccount() : "";
        var activityBusArn = String.format(
                "arn:aws:events:%s:%s:event-bus/%s", region, account, props.sharedNames().activity.activityBusName);

        this.lambdaFunctionProps = new ArrayList<>();
        this.asyncLambdas = new ArrayList<>();

        record Route(AsyncRoute names, String tableEnv, String tableName, boolean writes) {}
        var routes = List.of(
                new Route(
                        names.cisDeductionsGet,
                        "HMRC_ITSA_CIS_DEDUCTIONS_GET_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaCisDeductionsGetAsyncRequestsTableName,
                        false),
                new Route(
                        names.cisDeductionsPost,
                        "HMRC_ITSA_CIS_DEDUCTIONS_POST_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaCisDeductionsPostAsyncRequestsTableName,
                        true),
                new Route(
                        names.cisDeductionsPut,
                        "HMRC_ITSA_CIS_DEDUCTIONS_PUT_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaCisDeductionsPutAsyncRequestsTableName,
                        true),
                new Route(
                        names.cisDeductionsDelete,
                        "HMRC_ITSA_CIS_DEDUCTIONS_DELETE_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaCisDeductionsDeleteAsyncRequestsTableName,
                        true),
                new Route(
                        names.dividendsGet,
                        "HMRC_ITSA_DIVIDENDS_GET_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaDividendsGetAsyncRequestsTableName,
                        false),
                new Route(
                        names.dividendsPut,
                        "HMRC_ITSA_DIVIDENDS_PUT_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaDividendsPutAsyncRequestsTableName,
                        true),
                new Route(
                        names.dividendsDelete,
                        "HMRC_ITSA_DIVIDENDS_DELETE_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaDividendsDeleteAsyncRequestsTableName,
                        true),
                new Route(
                        names.savingsAccountsGet,
                        "HMRC_ITSA_SAVINGS_ACCOUNTS_GET_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaSavingsAccountsGetAsyncRequestsTableName,
                        false),
                new Route(
                        names.savingsAccountsPost,
                        "HMRC_ITSA_SAVINGS_ACCOUNTS_POST_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaSavingsAccountsPostAsyncRequestsTableName,
                        true),
                new Route(
                        names.savingsGet,
                        "HMRC_ITSA_SAVINGS_GET_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaSavingsGetAsyncRequestsTableName,
                        false),
                new Route(
                        names.savingsPut,
                        "HMRC_ITSA_SAVINGS_PUT_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaSavingsPutAsyncRequestsTableName,
                        true),
                new Route(
                        names.employmentsGet,
                        "HMRC_ITSA_EMPLOYMENTS_GET_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaEmploymentsGetAsyncRequestsTableName,
                        false),
                new Route(
                        names.employmentsPost,
                        "HMRC_ITSA_EMPLOYMENTS_POST_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaEmploymentsPostAsyncRequestsTableName,
                        true),
                new Route(
                        names.employmentsDelete,
                        "HMRC_ITSA_EMPLOYMENTS_DELETE_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaEmploymentsDeleteAsyncRequestsTableName,
                        true),
                new Route(
                        names.employmentPayGet,
                        "HMRC_ITSA_EMPLOYMENT_PAY_GET_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaEmploymentPayGetAsyncRequestsTableName,
                        false),
                new Route(
                        names.employmentPayPut,
                        "HMRC_ITSA_EMPLOYMENT_PAY_PUT_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaEmploymentPayPutAsyncRequestsTableName,
                        true),
                new Route(
                        names.employmentIgnorePost,
                        "HMRC_ITSA_EMPLOYMENT_IGNORE_POST_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaEmploymentIgnorePostAsyncRequestsTableName,
                        true),
                new Route(
                        names.pensionsIncomeGet,
                        "HMRC_ITSA_PENSIONS_INCOME_GET_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaPensionsIncomeGetAsyncRequestsTableName,
                        false),
                new Route(
                        names.pensionsIncomePut,
                        "HMRC_ITSA_PENSIONS_INCOME_PUT_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaPensionsIncomePutAsyncRequestsTableName,
                        true),
                new Route(
                        names.pensionsIncomeDelete,
                        "HMRC_ITSA_PENSIONS_INCOME_DELETE_ASYNC_REQUESTS_TABLE_NAME",
                        data.hmrcItsaPensionsIncomeDeleteAsyncRequestsTableName,
                        true));

        for (var route : routes) {
            var lambdaNames = route.names();
            ITable asyncRequestsTable = Table.fromTableName(
                    this,
                    "Imported%sAsyncRequestsTable-%s".formatted(lambdaNames.handlerFile, props.deploymentName()),
                    route.tableName());
            var env = new PopulatedMap<String, String>()
                    .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                    .with("HMRC_BASE_URI", props.hmrcBaseUri())
                    .with("HMRC_SANDBOX_BASE_URI", props.hmrcSandboxBaseUri())
                    .with("BUNDLE_DYNAMODB_TABLE_NAME", data.bundlesTableName)
                    .with("HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", hmrcApiRequestsTable.getTableName())
                    .with(route.tableEnv(), asyncRequestsTable.getTableName())
                    .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                    .with("ENVIRONMENT_NAME", props.envName());
            if (route.writes()) env.with("RECEIPTS_DYNAMODB_TABLE_NAME", receiptsTable.getTableName());
            IntegrationCallAccess.addEnv(env, data.integrationCallsTableName, props.deploymentName());
            if (props.mcpUserPoolClientId() != null
                    && !props.mcpUserPoolClientId().isBlank()) {
                env.with("COGNITO_MCP_CLIENT_ID", props.mcpUserPoolClientId());
            }
            withGrantEnv(env, grantStore, props);
            var asyncLambda = new AsyncApiLambda(
                    this,
                    AsyncApiLambdaProps.builder()
                            .idPrefix(lambdaNames.ingestLambdaFunctionName)
                            .baseImageTag(props.baseImageTag())
                            .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                            .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                            .ingestFunctionName(lambdaNames.ingestLambdaFunctionName)
                            .callsExternalApi(true)
                            .ingestHandler(lambdaNames.ingestLambdaHandler)
                            .ingestLambdaArn(lambdaNames.ingestLambdaArn)
                            .ingestProvisionedConcurrencyAliasArn(
                                    lambdaNames.ingestProvisionedConcurrencyLambdaAliasArn)
                            .workerFunctionName(lambdaNames.workerLambdaFunctionName)
                            .workerHandler(lambdaNames.workerLambdaHandler)
                            .workerLambdaArn(lambdaNames.workerLambdaArn)
                            .workerProvisionedConcurrencyAliasArn(
                                    lambdaNames.workerProvisionedConcurrencyLambdaAliasArn)
                            .workerQueueName(lambdaNames.queueName)
                            .workerDeadLetterQueueName(lambdaNames.deadLetterQueueName)
                            .workerProvisionedConcurrency(0)
                            .workerLambdaTimeout(Duration.seconds(120))
                            .queueVisibilityTimeout(Duration.seconds(140))
                            .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                            .httpMethod(lambdaNames.httpMethod)
                            .urlPath(lambdaNames.urlPath)
                            .jwtAuthorizer(lambdaNames.jwtAuthorizer)
                            .customAuthorizer(lambdaNames.customAuthorizer)
                            .environment(env)
                            .build());
            env.put("SQS_QUEUE_URL", asyncLambda.queue.getQueueUrl());
            grantGrantAccess(asyncLambda.ingestLambda, grantStore, props);
            List.of(asyncLambda.ingestLambda, asyncLambda.workerLambda).forEach(fn -> {
                bundlesTable.grant(fn, "dynamodb:Query");
                hmrcApiRequestsTable.grant(fn, "dynamodb:PutItem");
                asyncRequestsTable.grant(fn, "dynamodb:GetItem", "dynamodb:UpdateItem");
                if (route.writes()) receiptsTable.grant(fn, "dynamodb:PutItem");
                SubHashSaltHelper.grantSaltAccess(fn, region, account, props.envName());
                // enforceBundles() grants the operator bundle to an email on the operator list
                OperatorEmailsHelper.grantOperatorEmailsAccess(fn, region, account, props.envName());
                fn.addToRolePolicy(PolicyStatement.Builder.create()
                        .effect(Effect.ALLOW)
                        .actions(List.of("events:PutEvents"))
                        .resources(List.of(activityBusArn))
                        .build());
            });
            this.lambdaFunctionProps.add(asyncLambda.apiProps);
            this.asyncLambdas.add(asyncLambda);
            infof(
                    "Created Async API Lambda %s with ingestHandler %s and worker %s",
                    asyncLambda.ingestLambda.getNode().getId(),
                    lambdaNames.ingestLambdaHandler,
                    lambdaNames.workerLambdaHandler);
        }

        FphCheckAccess.wireSenders(this, props.sharedNames().hmrc.hmrcFphCheckQueueName, Set.of());

        Lambda.appStackHealthAlarm(
                this, props.envName(), props.resourceNamePrefix(), "hmrc-itsa-add-ons", List.copyOf(this.asyncLambdas));

        infof("HmrcItsaAddOnsStack %s created successfully for %s", id, props.deploymentName());
    }

    // The environment and grants an HMRC handler needs to open an HMRC grant.
    private static void withGrantEnv(
            PopulatedMap<String, String> env,
            McpHmrcGrantAccessHelper.GrantStore grantStore,
            HmrcItsaAddOnsStackProps props) {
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
            Function fn, McpHmrcGrantAccessHelper.GrantStore grantStore, HmrcItsaAddOnsStackProps props) {
        McpHmrcGrantAccessHelper.grant(fn, grantStore, props.hmrcClientSecretArn(), props.hmrcSandboxClientSecretArn());
    }
}
