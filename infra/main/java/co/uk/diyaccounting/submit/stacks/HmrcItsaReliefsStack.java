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
import co.uk.diyaccounting.submit.names.HmrcItsaReliefsNames;
import co.uk.diyaccounting.submit.utils.FphCheckAccess;
import co.uk.diyaccounting.submit.utils.IntegrationCallAccess;
import co.uk.diyaccounting.submit.utils.McpHmrcGrantAccessHelper;
import co.uk.diyaccounting.submit.utils.OperatorEmailsHelper;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
import software.constructs.Construct;

/**
 * Holds the Income Tax add-on Lambdas that sit outside HmrcItsaStack and HmrcItsaPropertyStack:
 * pension reliefs, Gift Aid, state benefits and the High Income Child Benefit Charge. Each async
 * Lambda pair is built from one entry of {@link HmrcItsaReliefsNames#DEFINITIONS}.
 */
public class HmrcItsaReliefsStack extends Stack {

    public List<AbstractApiLambdaProps> lambdaFunctionProps;
    public Map<String, Function> ingestLambdas = new LinkedHashMap<>();
    public Map<String, ILogGroup> ingestLambdaLogGroups = new LinkedHashMap<>();

    @Value.Immutable
    public interface HmrcItsaReliefsStackProps extends StackProps, SubmitStackProps {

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

        static ImmutableHmrcItsaReliefsStackProps.Builder builder() {
            return ImmutableHmrcItsaReliefsStackProps.builder();
        }
    }

    public HmrcItsaReliefsStack(Construct scope, String id, HmrcItsaReliefsStackProps props) {
        this(scope, id, null, props);
    }

    public HmrcItsaReliefsStack(Construct scope, String id, StackProps stackProps, HmrcItsaReliefsStackProps props) {
        super(scope, id, stackProps);

        ITable bundlesTable = Table.fromTableName(
                this,
                "ImportedBundlesTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.bundlesTableName);

        ITable hmrcApiRequestsTable = Table.fromTableName(
                this,
                "ImportedHmrcApiRequestsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.hmrcApiRequestsTableName);

        ITable receiptsTable = Table.fromTableName(
                this,
                "ImportedReceiptsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.receiptsTableName);

        // The HMRC handlers open an HMRC grant in the mcp-sessions table themselves, so the token
        // never leaves Submit: they read the sealed grant and refresh it with the HMRC client secret.
        var grantStore = McpHmrcGrantAccessHelper.lookup(
                this,
                props.deploymentName(),
                props.sharedNames().data.mcpSessionsTableName,
                props.sharedNames().mcp.mcpOauthBlobKeySecretArnParameterName);

        this.lambdaFunctionProps = new ArrayList<>();

        var region = props.getEnv() != null ? props.getEnv().getRegion() : "eu-west-2";
        var account = props.getEnv() != null ? props.getEnv().getAccount() : "";

        var activityBusArn = String.format(
                "arn:aws:events:%s:%s:event-bus/%s", region, account, props.sharedNames().activity.activityBusName);

        List<Lambda> asyncLambdas = new ArrayList<>();
        for (var definition : HmrcItsaReliefsNames.DEFINITIONS) {
            var names = props.sharedNames().hmrcItsaReliefs.lambda(definition.handlerBaseName());
            ITable asyncRequestsTable = Table.fromTableName(
                    this,
                    "Imported%sAsyncRequestsTable-%s"
                            .formatted(capitalised(definition.handlerBaseName()), props.deploymentName()),
                    props.sharedNames()
                            .data
                            .hmrcItsaReliefsAsyncRequestsTableNames
                            .get(definition.handlerBaseName()));

            var lambdaEnv = new PopulatedMap<String, String>()
                    .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                    .with("HMRC_BASE_URI", props.hmrcBaseUri())
                    .with("HMRC_SANDBOX_BASE_URI", props.hmrcSandboxBaseUri())
                    .with("BUNDLE_DYNAMODB_TABLE_NAME", props.sharedNames().data.bundlesTableName)
                    .with("HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", hmrcApiRequestsTable.getTableName())
                    .with(definition.asyncTableEnvName(), asyncRequestsTable.getTableName())
                    .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                    .with("ENVIRONMENT_NAME", props.envName());
            if (definition.writesReceipt()) {
                lambdaEnv.with("RECEIPTS_DYNAMODB_TABLE_NAME", props.sharedNames().data.receiptsTableName);
            }
            IntegrationCallAccess.addEnv(
                    lambdaEnv, props.sharedNames().data.integrationCallsTableName, props.deploymentName());
            if (props.mcpUserPoolClientId() != null
                    && !props.mcpUserPoolClientId().isBlank()) {
                lambdaEnv.with("COGNITO_MCP_CLIENT_ID", props.mcpUserPoolClientId());
            }
            withGrantEnv(lambdaEnv, grantStore, props);

            var asyncLambda = new AsyncApiLambda(
                    this,
                    AsyncApiLambdaProps.builder()
                            .idPrefix(names.ingestFunctionName)
                            .baseImageTag(props.baseImageTag())
                            .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                            .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                            .ingestFunctionName(names.ingestFunctionName)
                            .callsExternalApi(true)
                            .ingestHandler(names.ingestHandler)
                            .ingestLambdaArn(names.ingestLambdaArn)
                            .ingestProvisionedConcurrencyAliasArn(names.ingestProvisionedConcurrencyAliasArn)
                            .workerFunctionName(names.workerFunctionName)
                            .workerHandler(names.workerHandler)
                            .workerLambdaArn(names.workerLambdaArn)
                            .workerProvisionedConcurrencyAliasArn(names.workerProvisionedConcurrencyAliasArn)
                            .workerQueueName(names.queueName)
                            .workerDeadLetterQueueName(names.deadLetterQueueName)
                            .workerProvisionedConcurrency(0)
                            .workerLambdaTimeout(Duration.seconds(120))
                            .queueVisibilityTimeout(Duration.seconds(140))
                            .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                            .httpMethod(definition.httpMethod())
                            .urlPath(definition.urlPath())
                            .jwtAuthorizer(names.jwtAuthorizer)
                            .customAuthorizer(names.customAuthorizer)
                            .environment(lambdaEnv)
                            .build());

            lambdaEnv.put("SQS_QUEUE_URL", asyncLambda.queue.getQueueUrl());

            grantGrantAccess(asyncLambda.ingestLambda, grantStore, props);
            this.ingestLambdas.put(definition.handlerBaseName(), asyncLambda.ingestLambda);
            this.ingestLambdaLogGroups.put(definition.handlerBaseName(), asyncLambda.logGroup);
            this.lambdaFunctionProps.add(asyncLambda.apiProps);
            asyncLambdas.add(asyncLambda);
            infof(
                    "Created Async API Lambda %s with ingestHandler %s and worker %s",
                    asyncLambda.ingestLambda.getNode().getId(), names.ingestHandler, names.workerHandler);

            List.of(asyncLambda.ingestLambda, asyncLambda.workerLambda).forEach(fn -> {
                if (definition.writesReceipt()) {
                    bundlesTable.grant(fn, "dynamodb:Query", "dynamodb:GetItem", "dynamodb:UpdateItem");
                    receiptsTable.grant(fn, "dynamodb:PutItem");
                } else {
                    bundlesTable.grant(fn, "dynamodb:Query");
                }
                hmrcApiRequestsTable.grant(fn, "dynamodb:PutItem");
                asyncRequestsTable.grant(fn, "dynamodb:GetItem", "dynamodb:UpdateItem");

                SubHashSaltHelper.grantSaltAccess(fn, region, account, props.envName());

                // enforceBundles() grants the operator bundle to an email on the operator list
                OperatorEmailsHelper.grantOperatorEmailsAccess(fn, region, account, props.envName());

                fn.addToRolePolicy(PolicyStatement.Builder.create()
                        .effect(Effect.ALLOW)
                        .actions(List.of("events:PutEvents"))
                        .resources(List.of(activityBusArn))
                        .build());
            });
        }

        FphCheckAccess.wireSenders(this, props.sharedNames().hmrc.hmrcFphCheckQueueName, Set.of());

        Lambda.appStackHealthAlarm(
                this, props.envName(), props.resourceNamePrefix(), "hmrc-itsa-reliefs", asyncLambdas);

        infof("HmrcItsaReliefsStack %s created successfully for %s", id, props.deploymentName());
    }

    private static String capitalised(String name) {
        return Character.toUpperCase(name.charAt(0)) + name.substring(1);
    }

    // The environment and grants an HMRC handler needs to open an HMRC grant.
    private static void withGrantEnv(
            PopulatedMap<String, String> env,
            McpHmrcGrantAccessHelper.GrantStore grantStore,
            HmrcItsaReliefsStackProps props) {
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
            Function fn, McpHmrcGrantAccessHelper.GrantStore grantStore, HmrcItsaReliefsStackProps props) {
        McpHmrcGrantAccessHelper.grant(fn, grantStore, props.hmrcClientSecretArn(), props.hmrcSandboxClientSecretArn());
    }
}
