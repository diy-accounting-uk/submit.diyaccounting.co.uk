/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability BILL-36 CDK: account stack
// - **Use when:** tracing or changing the infrastructure behind bundle, pass, practice-client and capacity-reconcile endpoints.
// - **Does:** The AccountStack.java construct wires the Lambdas behind bundle get, post and delete. It also wires the pass endpoints, the practice-client endpoints, the operator snapshot, and the bundle-capacity-reconcile schedule. It builds their API Gateway routes and DynamoDB table grants.
// - **Run:** no command; see Does and Entry
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/AccountStack.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/AccountStack.java, infra/test/java/co/uk/diyaccounting/submit/stacks/AccountStackTest.java
// - **Keywords:** cdk, account stack, api gateway, dynamodb grants, lambda wiring
// - **Related:** BILL-01, BILL-06, BILL-12, BILL-05
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;
import static co.uk.diyaccounting.submit.utils.KindCdk.grantTableIndexActions;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.AbstractApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.ApiLambda;
import co.uk.diyaccounting.submit.constructs.ApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.AsyncApiLambda;
import co.uk.diyaccounting.submit.constructs.AsyncApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.constructs.LambdaProps;
import co.uk.diyaccounting.submit.utils.EmailHashSecretHelper;
import co.uk.diyaccounting.submit.utils.FamilyAffiliateEmailsHelper;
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
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;
import software.amazon.awscdk.services.cognito.IUserPool;
import software.amazon.awscdk.services.cognito.UserPool;
import software.amazon.awscdk.services.dynamodb.ITable;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.events.CronOptions;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.events.Schedule;
import software.amazon.awscdk.services.events.targets.LambdaFunction;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.sns.Topic;
import software.constructs.Construct;

public class AccountStack extends Stack {

    public AbstractApiLambdaProps bundleGetLambdaProps;
    public Function bundleGetLambda;
    public ILogGroup bundleGetLambdaLogGroup;

    public AbstractApiLambdaProps bundlePostLambdaProps;
    public Function bundlePostLambda;
    public ILogGroup bundlePostLambdaLogGroup;

    public AbstractApiLambdaProps bundleDeleteLambdaProps;
    public Function bundleDeleteLambda;
    public ILogGroup bundleDeleteLambdaLogGroup;

    public AbstractApiLambdaProps operatorSnapshotGetLambdaProps;
    public Function operatorSnapshotGetLambda;
    public ILogGroup operatorSnapshotGetLambdaLogGroup;
    public AbstractApiLambdaProps operatorConsoleImageGetLambdaProps;
    public Function operatorConsoleImageGetLambda;
    public ILogGroup operatorConsoleImageGetLambdaLogGroup;
    public AbstractApiLambdaProps operatorRecordGetLambdaProps;
    public Function operatorRecordGetLambda;
    public ILogGroup operatorRecordGetLambdaLogGroup;

    public AbstractApiLambdaProps practiceClientsListGetLambdaProps;
    public Function practiceClientsListGetLambda;
    public ILogGroup practiceClientsListGetLambdaLogGroup;

    public AbstractApiLambdaProps practiceClientsPostLambdaProps;
    public Function practiceClientsPostLambda;
    public ILogGroup practiceClientsPostLambdaLogGroup;

    public AbstractApiLambdaProps practiceClientGetLambdaProps;
    public Function practiceClientGetLambda;
    public ILogGroup practiceClientGetLambdaLogGroup;

    public AbstractApiLambdaProps practiceClientDeleteLambdaProps;
    public Function practiceClientDeleteLambda;
    public ILogGroup practiceClientDeleteLambdaLogGroup;

    public AbstractApiLambdaProps practiceClientAuthorisationInvitePostLambdaProps;
    public Function practiceClientAuthorisationInvitePostLambda;
    public ILogGroup practiceClientAuthorisationInvitePostLambdaLogGroup;

    public AbstractApiLambdaProps practiceClientAuthorisationGetLambdaProps;
    public Function practiceClientAuthorisationGetLambda;
    public ILogGroup practiceClientAuthorisationGetLambdaLogGroup;

    public AbstractApiLambdaProps practiceClientAuthorisationInviteDeleteLambdaProps;
    public Function practiceClientAuthorisationInviteDeleteLambda;
    public ILogGroup practiceClientAuthorisationInviteDeleteLambdaLogGroup;

    public AbstractApiLambdaProps supportTicketPostLambdaProps;
    public Function supportTicketPostLambda;
    public ILogGroup supportTicketPostLambdaLogGroup;

    public AbstractApiLambdaProps interestPostLambdaProps;
    public Function interestPostLambda;
    public ILogGroup interestPostLambdaLogGroup;

    public AbstractApiLambdaProps activityStartedPostLambdaProps;
    public Function activityStartedPostLambda;
    public ILogGroup activityStartedPostLambdaLogGroup;
    public AbstractApiLambdaProps accountAcquisitionPostLambdaProps;
    public Function accountAcquisitionPostLambda;
    public ILogGroup accountAcquisitionPostLambdaLogGroup;

    public AbstractApiLambdaProps passGetLambdaProps;
    public Function passGetLambda;
    public ILogGroup passGetLambdaLogGroup;

    public AbstractApiLambdaProps passPostLambdaProps;
    public Function passPostLambda;
    public ILogGroup passPostLambdaLogGroup;

    public AbstractApiLambdaProps passAdminPostLambdaProps;
    public Function passAdminPostLambda;
    public ILogGroup passAdminPostLambdaLogGroup;
    public AbstractApiLambdaProps passReleasePostLambdaProps;
    public Function passReleasePostLambda;
    public ILogGroup passReleasePostLambdaLogGroup;
    public AbstractApiLambdaProps affiliatePostLambdaProps;
    public Function affiliatePostLambda;
    public ILogGroup affiliatePostLambdaLogGroup;
    public AbstractApiLambdaProps affiliateGetLambdaProps;
    public Function affiliateGetLambda;
    public ILogGroup affiliateGetLambdaLogGroup;
    public AbstractApiLambdaProps affiliateApplicationPostLambdaProps;
    public Function affiliateApplicationPostLambda;
    public ILogGroup affiliateApplicationPostLambdaLogGroup;
    public AbstractApiLambdaProps affiliateApplicationGetLambdaProps;
    public Function affiliateApplicationGetLambda;
    public ILogGroup affiliateApplicationGetLambdaLogGroup;
    public AbstractApiLambdaProps passHeldGetLambdaProps;
    public Function passHeldGetLambda;
    public ILogGroup passHeldGetLambdaLogGroup;
    public AbstractApiLambdaProps passCampaignGetLambdaProps;
    public Function passCampaignGetLambda;
    public ILogGroup passCampaignGetLambdaLogGroup;

    public AbstractApiLambdaProps passGeneratePostLambdaProps;
    public Function passGeneratePostLambda;
    public ILogGroup passGeneratePostLambdaLogGroup;

    public AbstractApiLambdaProps commissionMineGetLambdaProps;
    public Function commissionMineGetLambda;
    public ILogGroup commissionMineGetLambdaLogGroup;
    public AbstractApiLambdaProps passMyPassesGetLambdaProps;
    public Function passMyPassesGetLambda;
    public ILogGroup passMyPassesGetLambdaLogGroup;
    public AbstractApiLambdaProps accountActivityGetLambdaProps;
    public Function accountActivityGetLambda;
    public ILogGroup accountActivityGetLambdaLogGroup;
    public AbstractApiLambdaProps passDeletePostLambdaProps;
    public Function passDeletePostLambda;
    public ILogGroup passDeletePostLambdaLogGroup;

    public Function bundleCapacityReconcileLambda;
    public ILogGroup bundleCapacityReconcileLambdaLogGroup;
    public Rule bundleCapacityReconcileSchedule;
    public Function commissionReleaseLambda;
    public ILogGroup commissionReleaseLambdaLogGroup;
    public Rule commissionReleaseSchedule;
    public Function commissionCreditPayoutLambda;
    public ILogGroup commissionCreditPayoutLambdaLogGroup;
    public Rule commissionCreditPayoutSchedule;
    public Function commissionCashPayoutLambda;
    public ILogGroup commissionCashPayoutLambdaLogGroup;
    public Rule commissionCashPayoutSchedule;

    public AbstractApiLambdaProps sessionBeaconPostLambdaProps;
    public Function sessionBeaconPostLambda;
    public ILogGroup sessionBeaconPostLambdaLogGroup;

    public AbstractApiLambdaProps sessionSignOutPostLambdaProps;
    public Function sessionSignOutPostLambda;
    public ILogGroup sessionSignOutPostLambdaLogGroup;

    public AbstractApiLambdaProps dueListGetLambdaProps;
    public Function dueListGetLambda;
    public ILogGroup dueListGetLambdaLogGroup;
    public AbstractApiLambdaProps dueListBusinessPutLambdaProps;
    public Function dueListBusinessPutLambda;
    public ILogGroup dueListBusinessPutLambdaLogGroup;
    public AbstractApiLambdaProps dueListUserRowPutLambdaProps;
    public Function dueListUserRowPutLambda;
    public ILogGroup dueListUserRowPutLambdaLogGroup;
    public AbstractApiLambdaProps dueListCalendarFeedPostLambdaProps;
    public Function dueListCalendarFeedPostLambda;
    public ILogGroup dueListCalendarFeedPostLambdaLogGroup;
    public AbstractApiLambdaProps dueListCalendarGetLambdaProps;
    public Function dueListCalendarGetLambda;
    public ILogGroup dueListCalendarGetLambdaLogGroup;
    public Function dueListRefreshLambda;
    public ILogGroup dueListRefreshLambdaLogGroup;
    public Rule dueListRefreshSchedule;
    public Function dueListRemindersLambda;
    public ILogGroup dueListRemindersLambdaLogGroup;
    public Rule dueListRemindersSchedule;
    public Function monthEndAlertsLambda;
    public ILogGroup monthEndAlertsLambdaLogGroup;
    public Rule monthEndAlertsSchedule;
    public AbstractApiLambdaProps dueListRowsPostLambdaProps;
    public Function dueListRowsPostLambda;
    public ILogGroup dueListRowsPostLambdaLogGroup;
    public AbstractApiLambdaProps accountSettingsPutLambdaProps;
    public Function accountSettingsPutLambda;
    public ILogGroup accountSettingsPutLambdaLogGroup;
    public AbstractApiLambdaProps spreadsheetDownloadsLambdaProps;
    public Function spreadsheetDownloadsLambda;
    public ILogGroup spreadsheetDownloadsLambdaLogGroup;

    public List<AbstractApiLambdaProps> lambdaFunctionProps;

    @Value.Immutable
    public interface AccountStackProps extends StackProps, SubmitStackProps {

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

        String cognitoUserPoolArn();

        // Base URI for HMRC's Agent Authorisation API, read by the three practiceClientAuthorisation*
        // Lambdas below.
        String hmrcAgentAuthorisationBaseUri();

        // The HMRC client the practice authorisation Lambdas refresh an MCP session's HMRC grant with.
        @Value.Default
        default String hmrcBaseUri() {
            return "";
        }

        @Value.Default
        default String hmrcClientId() {
            return "";
        }

        @Value.Default
        default String hmrcClientSecretArn() {
            return "";
        }

        @Value.Default
        default String hmrcSandboxBaseUri() {
            return "";
        }

        @Value.Default
        default String hmrcSandboxClientId() {
            return "";
        }

        @Value.Default
        default String hmrcSandboxClientSecretArn() {
            return "";
        }

        // GitHub App configuration for the support-ticket Lambda (diya-ops). The same App and installation
        // OpsStack reads, but this Lambda's own minted token is scoped to the spreadsheets
        // repository, not this one, so neither Lambda's token can reach the other's repository.
        // Both id and installation id must be set for the Lambda to be built.
        @Value.Default
        default String githubAppId() {
            return "";
        }

        @Value.Default
        default String githubAppInstallationId() {
            return "";
        }

        @Value.Default
        default String githubRepo() {
            return "diy-accounting-uk/submit.diyaccounting.co.uk";
        }

        // The support-ticket path's own repository, separate from githubRepo() above: that value
        // also feeds IngestionStack and SecurityLakeStack, so it must not move. The support
        // intake is the private repository's issues.
        @Value.Default
        default String supportGithubRepo() {
            return "diy-accounting-uk/private.diyaccounting.co.uk";
        }

        @Value.Default
        default boolean feedbackEngagementEnabled() {
            return true;
        }

        // The sign-out route's own CORS allow-list (DiyaGlStack's DIYA_GL_ALLOWED_ORIGINS, see
        // diyaGlCors.js): the books client calls it cross-origin from the DIYA-GL pages, so it
        // needs the same allow-list those routes use.
        // The live Stripe secret the commission credit payout reads to write customer balances.
        @Value.Default
        default String stripeSecretKeyArn() {
            return "";
        }

        @Value.Default
        default String stripeTestSecretKeyArn() {
            return "";
        }

        // The Companies House key the due list reads company profiles with, on the business route
        // when a company is added and on the hourly refresh.
        @Value.Default
        default String companiesHouseApiKeyArn() {
            return "";
        }

        @Value.Default
        default String companiesHouseBaseUri() {
            return "";
        }

        @Value.Default
        default String baseUrl() {
            return "";
        }

        @Value.Default
        default String booksAllowedOrigins() {
            return "";
        }

        // The submission MCP's own client: read by the three practiceClientAuthorisation*
        // Lambdas' buildFraudHeaders call so an MCP-issued access token answers
        // DESKTOP_APP_VIA_SERVER instead of WEB_APP_VIA_SERVER. Blank until the deploy wiring
        // sets it, the same way the other stacks' own mcpUserPoolClientId props start.
        @Value.Default
        default String mcpUserPoolClientId() {
            return "";
        }

        static ImmutableAccountStackProps.Builder builder() {
            return ImmutableAccountStackProps.builder();
        }
    }

    public AccountStack(Construct scope, String id, AccountStackProps props) {
        this(scope, id, null, props);
    }

    public AccountStack(Construct scope, String id, StackProps stackProps, AccountStackProps props) {
        super(scope, id, stackProps);

        // Lookup existing Cognito UserPool
        IUserPool userPool = UserPool.fromUserPoolArn(
                this, "ImportedUserPool-%s".formatted(props.deploymentName()), props.cognitoUserPoolArn());

        // Lookup existing DynamoDB Passes Table
        ITable passesTable = Table.fromTableName(
                this,
                "ImportedPassesTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.passesTableName);

        // Lookup existing DynamoDB Bundle Capacity Table
        ITable bundleCapacityTable = Table.fromTableName(
                this,
                "ImportedBundleCapacityTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.bundleCapacityTableName);

        // Lookup existing DynamoDB Bundles Table
        ITable bundlesTable = Table.fromTableName(
                this,
                "ImportedBundlesTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.bundlesTableName);

        // Lookup existing DynamoDB Receipts Table
        ITable receiptsTable = Table.fromTableName(
                this,
                "ImportedReceiptsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.receiptsTableName);

        // Lookup existing DynamoDB Commissions Table
        ITable commissionsTable = Table.fromTableName(
                this,
                "ImportedCommissionsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.commissionsTableName);

        // Lookup existing DynamoDB Subscriptions Table
        ITable subscriptionsTable = Table.fromTableName(
                this,
                "ImportedSubscriptionsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.subscriptionsTableName);

        // Lookup existing DynamoDB Practice Clients Table
        ITable practiceClientsTable = Table.fromTableName(
                this,
                "ImportedPracticeClientsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.practiceClientsTableName);

        // Lookup existing DynamoDB Bundle POST Async Requests Table
        ITable bundlePostAsyncRequestsTable = Table.fromTableName(
                this,
                "ImportedBundlePostAsyncRequestsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.bundlePostAsyncRequestsTableName);

        // Lookup existing DynamoDB Bundle DELETE Async Requests Table
        ITable bundleDeleteAsyncRequestsTable = Table.fromTableName(
                this,
                "ImportedBundleDeleteAsyncRequestsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.bundleDeleteAsyncRequestsTableName);

        // Lookup existing DynamoDB Security State Table (issue #10 data-theft detection: bundle
        // burst counters and, once AuthStack's customAuthorizer uses it, mid-session geo state)
        ITable securityStateTable = Table.fromTableName(
                this,
                "ImportedSecurityStateTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.securityStateTableName);

        // Lambdas

        this.lambdaFunctionProps = new java.util.ArrayList<>();

        // Every Lambda construct this stack builds, feeding the stack error alarm below.
        var healthCheckedFunctions = new ArrayList<Lambda>();

        // Construct Cognito User Pool ARN for IAM policies
        var region = props.getEnv() != null ? props.getEnv().getRegion() : "us-east-1";
        var account = props.getEnv() != null ? props.getEnv().getAccount() : "";
        var cognitoUserPoolArn =
                String.format("arn:aws:cognito-idp:%s:%s:userpool/%s", region, account, userPool.getUserPoolId());

        // Construct EventBridge activity bus ARN for IAM policies
        var activityBusArn = String.format(
                "arn:aws:events:%s:%s:event-bus/%s", region, account, props.sharedNames().activity.activityBusName);

        // Get Bundles Lambda
        var getBundlesLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("BUNDLE_CAPACITY_DYNAMODB_TABLE_NAME", bundleCapacityTable.getTableName())
                .with("SECURITY_STATE_DYNAMODB_TABLE_NAME", securityStateTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        // .with("ASYNC_REQUESTS_DYNAMODB_TABLE_NAME", asyncRequestsTable.getTableName());
        var getBundlesAsyncLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.bundleGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.bundleGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.bundleGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.bundleGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.bundleGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(1)
                        .ingestMemorySize(256)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.bundleGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.bundleGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.bundleGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.bundleGetLambdaCustomAuthorizer)
                        .environment(getBundlesLambdaEnv)
                        .build());

        healthCheckedFunctions.add(getBundlesAsyncLambda);
        this.bundleGetLambdaProps = getBundlesAsyncLambda.apiProps;
        this.bundleGetLambda = getBundlesAsyncLambda.ingestLambda;
        this.bundleGetLambdaLogGroup = getBundlesAsyncLambda.logGroup;
        this.lambdaFunctionProps.add(this.bundleGetLambdaProps);
        infof(
                "Created Async API Lambda %s for get bundles with ingestHandler %s",
                this.bundleGetLambda.getNode().getId(), props.sharedNames().account.bundleGetIngestLambdaHandler);

        // Grant the GetBundlesLambda permission to access Cognito User Pool
        var getBundlesLambdaGrantPrincipal = this.bundleGetLambda.getGrantPrincipal();
        userPool.grant(getBundlesLambdaGrantPrincipal, "cognito-idp:AdminGetUser");
        this.bundleGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("cognito-idp:AdminGetUser"))
                .resources(List.of(cognitoUserPoolArn))
                .build());

        infof(
                "Granted Cognito permissions to %s for User Pool %s",
                this.bundleGetLambda.getFunctionName(), userPool.getUserPoolId());

        // Grant DynamoDB permissions to both API and Worker Lambdas
        // bundleGet performs lazy token refresh (UpdateItem) when a bundle's tokenResetAt has elapsed.
        // It also reads the account settings item.
        bundlesTable.grant(this.bundleGetLambda, "dynamodb:Query", "dynamodb:GetItem", "dynamodb:UpdateItem");
        bundleCapacityTable.grant(this.bundleGetLambda, "dynamodb:BatchGetItem");

        infof(
                "Granted DynamoDB permissions to %s for Bundles and Bundle Capacity Tables",
                this.bundleGetLambda.getFunctionName());

        // Burst detection: bundleGet increments a one-minute rate counter on the security
        // state table for every request (issue #10 acceptance criteria 3 and 6).
        securityStateTable.grant(this.bundleGetLambda, "dynamodb:UpdateItem");

        infof("Granted DynamoDB UpdateItem on Security State Table to %s", this.bundleGetLambda.getFunctionName());

        // Grant access to user sub hash salt secret in Secrets Manager
        SubHashSaltHelper.grantSaltAccess(this.bundleGetLambda, region, account, props.envName());
        infof("Granted Secrets Manager salt access to %s", this.bundleGetLambda.getFunctionName());

        // bundleGet grants the operator bundle to an email on the operator list
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.bundleGetLambda, region, account, props.envName());

        // Grant EventBridge PutEvents permission
        this.bundleGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());

        // Request Bundles Lambda
        var requestBundlesLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("BUNDLE_CAPACITY_DYNAMODB_TABLE_NAME", bundleCapacityTable.getTableName())
                .with("ASYNC_REQUESTS_DYNAMODB_TABLE_NAME", bundlePostAsyncRequestsTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName())
                .with("TEST_BUNDLE_EXPIRY_DATE", "2025-12-31")
                .with("TEST_BUNDLE_USER_LIMIT", "10");
        var requestBundlesAsyncLambda = new AsyncApiLambda(
                this,
                AsyncApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.bundlePostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.bundlePostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.bundlePostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.bundlePostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.bundlePostIngestProvisionedConcurrencyLambdaAliasArn)
                        .workerFunctionName(props.sharedNames().account.bundlePostWorkerLambdaFunctionName)
                        .workerHandler(props.sharedNames().account.bundlePostWorkerLambdaHandler)
                        .workerLambdaArn(props.sharedNames().account.bundlePostWorkerLambdaArn)
                        .workerProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.bundlePostWorkerProvisionedConcurrencyLambdaAliasArn)
                        .workerQueueName(props.sharedNames().account.bundlePostLambdaQueueName)
                        .workerDeadLetterQueueName(props.sharedNames().account.bundlePostLambdaDeadLetterQueueName)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.bundlePostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.bundlePostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.bundlePostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.bundlePostLambdaCustomAuthorizer)
                        .environment(requestBundlesLambdaEnv)
                        .build());

        // Update API environment with SQS queue URL
        requestBundlesLambdaEnv.put("SQS_QUEUE_URL", requestBundlesAsyncLambda.queue.getQueueUrl());

        healthCheckedFunctions.add(requestBundlesAsyncLambda);
        this.bundlePostLambdaProps = requestBundlesAsyncLambda.apiProps;
        this.bundlePostLambda = requestBundlesAsyncLambda.ingestLambda;
        this.bundlePostLambdaLogGroup = requestBundlesAsyncLambda.logGroup;
        this.lambdaFunctionProps.add(this.bundlePostLambdaProps);
        infof(
                "Created Async API Lambda %s for request bundles with ingestHandler %s and worker %s",
                this.bundlePostLambda.getNode().getId(),
                props.sharedNames().account.bundlePostIngestLambdaHandler,
                props.sharedNames().account.bundlePostWorkerLambdaHandler);

        // Grant permissions to both API and Worker Lambdas
        List.of(this.bundlePostLambda, requestBundlesAsyncLambda.workerLambda).forEach(fn -> {
            // Grant Cognito permissions
            userPool.grant(
                    fn, "cognito-idp:AdminGetUser", "cognito-idp:AdminUpdateUserAttributes", "cognito-idp:ListUsers");
            fn.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of(
                            "cognito-idp:AdminGetUser",
                            "cognito-idp:AdminUpdateUserAttributes",
                            "cognito-idp:ListUsers"))
                    .resources(List.of(cognitoUserPoolArn))
                    .build());

            // Grant DynamoDB permissions
            bundlesTable.grant(fn, "dynamodb:Query", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem");
            bundlePostAsyncRequestsTable.grant(fn, "dynamodb:GetItem", "dynamodb:UpdateItem");
            bundleCapacityTable.grant(fn, "dynamodb:UpdateItem");

            // Grant access to user sub hash salt secret in Secrets Manager
            SubHashSaltHelper.grantSaltAccess(fn, region, account, props.envName());

            // Grant EventBridge PutEvents permission
            fn.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("events:PutEvents"))
                    .resources(List.of(activityBusArn))
                    .build());
        });

        infof(
                "Granted Cognito, DynamoDB, and Secrets Manager salt permissions to %s and its worker",
                this.bundlePostLambda.getFunctionName());

        // Delete Bundles Lambda
        var bundleDeleteLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ASYNC_REQUESTS_DYNAMODB_TABLE_NAME", bundleDeleteAsyncRequestsTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName())
                .with("TEST_BUNDLE_EXPIRY_DATE", "2025-12-31")
                .with("TEST_BUNDLE_USER_LIMIT", "10");
        var bundleDeleteAsyncLambda = new AsyncApiLambda(
                this,
                AsyncApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.bundleDeleteIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.bundleDeleteIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.bundleDeleteIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.bundleDeleteIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.bundleDeleteIngestProvisionedConcurrencyLambdaAliasArn)
                        .workerFunctionName(props.sharedNames().account.bundleDeleteWorkerLambdaFunctionName)
                        .workerHandler(props.sharedNames().account.bundleDeleteWorkerLambdaHandler)
                        .workerLambdaArn(props.sharedNames().account.bundleDeleteWorkerLambdaArn)
                        .workerProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.bundleDeleteWorkerProvisionedConcurrencyLambdaAliasArn)
                        .workerQueueName(props.sharedNames().account.bundleDeleteLambdaQueueName)
                        .workerDeadLetterQueueName(props.sharedNames().account.bundleDeleteLambdaDeadLetterQueueName)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.bundleDeleteLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.bundleDeleteLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.bundleDeleteLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.bundleDeleteLambdaCustomAuthorizer)
                        .environment(bundleDeleteLambdaEnv)
                        .build());

        // Update API environment with SQS queue URL
        bundleDeleteLambdaEnv.put("SQS_QUEUE_URL", bundleDeleteAsyncLambda.queue.getQueueUrl());

        healthCheckedFunctions.add(bundleDeleteAsyncLambda);
        this.bundleDeleteLambdaProps = bundleDeleteAsyncLambda.apiProps;
        this.bundleDeleteLambda = bundleDeleteAsyncLambda.ingestLambda;
        this.bundleDeleteLambdaLogGroup = bundleDeleteAsyncLambda.logGroup;
        this.lambdaFunctionProps.add(this.bundleDeleteLambdaProps);

        // Also expose a second route for deleting a bundle by path parameter {id}
        this.lambdaFunctionProps.add(AsyncApiLambdaProps.builder()
                .idPrefix(props.sharedNames().account.bundleDeleteIngestLambdaFunctionName + "-ByIdRoute")
                .baseImageTag(props.baseImageTag())
                .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                .ingestFunctionName(props.sharedNames().account.bundleDeleteIngestLambdaFunctionName)
                .ingestHandler(props.sharedNames().account.bundleDeleteIngestLambdaHandler)
                .ingestLambdaArn(props.sharedNames().account.bundleDeleteIngestLambdaArn)
                .ingestProvisionedConcurrencyAliasArn(
                        props.sharedNames().account.bundleDeleteIngestProvisionedConcurrencyLambdaAliasArn)
                .workerFunctionName(props.sharedNames().account.bundleDeleteWorkerLambdaFunctionName)
                .workerHandler(props.sharedNames().account.bundleDeleteWorkerLambdaHandler)
                .workerLambdaArn(props.sharedNames().account.bundleDeleteWorkerLambdaArn)
                .workerProvisionedConcurrencyAliasArn(
                        props.sharedNames().account.bundleDeleteWorkerProvisionedConcurrencyLambdaAliasArn)
                .workerQueueName(props.sharedNames().account.bundleDeleteLambdaQueueName)
                .workerDeadLetterQueueName(props.sharedNames().account.bundleDeleteLambdaDeadLetterQueueName)
                .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                .httpMethod(props.sharedNames().account.bundleDeleteLambdaHttpMethod)
                .urlPath("/api/v1/bundle/{id}")
                .jwtAuthorizer(props.sharedNames().account.bundleDeleteLambdaJwtAuthorizer)
                .customAuthorizer(props.sharedNames().account.bundleDeleteLambdaCustomAuthorizer)
                .build());
        infof(
                "Created Async API Lambda %s for delete bundles with ingestHandler %s and worker %s",
                this.bundleDeleteLambda.getNode().getId(),
                props.sharedNames().account.bundleDeleteIngestLambdaHandler,
                props.sharedNames().account.bundleDeleteWorkerLambdaHandler);

        // Grant permissions to both API and Worker Lambdas
        List.of(this.bundleDeleteLambda, bundleDeleteAsyncLambda.workerLambda).forEach(fn -> {
            // Grant Cognito permissions
            userPool.grant(
                    fn, "cognito-idp:AdminGetUser", "cognito-idp:AdminUpdateUserAttributes", "cognito-idp:ListUsers");
            fn.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of(
                            "cognito-idp:AdminGetUser",
                            "cognito-idp:AdminUpdateUserAttributes",
                            "cognito-idp:ListUsers"))
                    .resources(List.of(cognitoUserPoolArn))
                    .build());

            // Grant DynamoDB permissions
            bundlesTable.grant(fn, "dynamodb:Query", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem");
            bundleDeleteAsyncRequestsTable.grant(fn, "dynamodb:GetItem", "dynamodb:UpdateItem");

            // Grant access to user sub hash salt secret in Secrets Manager
            SubHashSaltHelper.grantSaltAccess(fn, region, account, props.envName());

            // Grant EventBridge PutEvents permission
            fn.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("events:PutEvents"))
                    .resources(List.of(activityBusArn))
                    .build());
        });

        infof(
                "Granted Cognito, DynamoDB, and Secrets Manager salt permissions to %s and its worker",
                this.bundleDeleteLambda.getFunctionName());

        // Operator Snapshot GET Lambda (main Cognito authoriser; the operator-dashboard
        // activity's own entitlement check, enforceBundles() against the operator bundle, is
        // what actually keeps this route closed to everyone else). Reads the nightly snapshot
        // AnalyticsStack's OperatorSnapshotPublish construct writes; never queries Athena
        // itself.
        var analyticsLakeBucketArn = "arn:aws:s3:::" + props.sharedNames().analytics.analyticsLakeBucketName;
        var operatorSnapshotGetLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ANALYTICS_LAKE_BUCKET_NAME", props.sharedNames().analytics.analyticsLakeBucketName)
                .with("ENVIRONMENT_NAME", props.envName());
        var operatorSnapshotGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.operatorSnapshotGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.operatorSnapshotGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.operatorSnapshotGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.operatorSnapshotGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .operatorSnapshotGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.operatorSnapshotGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.operatorSnapshotGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.operatorSnapshotGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.operatorSnapshotGetLambdaCustomAuthorizer)
                        .environment(operatorSnapshotGetLambdaEnv)
                        .build());

        healthCheckedFunctions.add(operatorSnapshotGetApiLambda);
        this.operatorSnapshotGetLambdaProps = operatorSnapshotGetApiLambda.apiProps;
        this.operatorSnapshotGetLambda = operatorSnapshotGetApiLambda.ingestLambda;
        this.operatorSnapshotGetLambdaLogGroup = operatorSnapshotGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.operatorSnapshotGetLambdaProps);

        bundlesTable.grant(this.operatorSnapshotGetLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.operatorSnapshotGetLambda, region, account, props.envName());
        // operatorSnapshotGet's enforceBundles() call grants the operator bundle to an email on
        // the operator list
        OperatorEmailsHelper.grantOperatorEmailsAccess(
                this.operatorSnapshotGetLambda, region, account, props.envName());
        this.operatorSnapshotGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(analyticsLakeBucketArn + "/snapshots/" + props.envName() + "/*"))
                .build());
        infof(
                "Created API Lambda %s for the operator snapshot with ingestHandler %s",
                this.operatorSnapshotGetLambda.getNode().getId(),
                props.sharedNames().account.operatorSnapshotGetIngestLambdaHandler);

        // Operator Console Image GET Lambda: the same authoriser and entitlement check as the
        // snapshot route. Serves one PNG that AnalyticsStack's ConsoleCapturePublish wrote under
        // snapshots/<env>/console/; the image is found through the index, never by a request key.
        var operatorConsoleImageGetLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ANALYTICS_LAKE_BUCKET_NAME", props.sharedNames().analytics.analyticsLakeBucketName)
                .with("ENVIRONMENT_NAME", props.envName());
        var operatorConsoleImageGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.operatorConsoleImageGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.operatorConsoleImageGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.operatorConsoleImageGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.operatorConsoleImageGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .operatorConsoleImageGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.operatorConsoleImageGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.operatorConsoleImageGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.operatorConsoleImageGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.operatorConsoleImageGetLambdaCustomAuthorizer)
                        .environment(operatorConsoleImageGetLambdaEnv)
                        .build());

        healthCheckedFunctions.add(operatorConsoleImageGetApiLambda);
        this.operatorConsoleImageGetLambdaProps = operatorConsoleImageGetApiLambda.apiProps;
        this.operatorConsoleImageGetLambda = operatorConsoleImageGetApiLambda.ingestLambda;
        this.operatorConsoleImageGetLambdaLogGroup = operatorConsoleImageGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.operatorConsoleImageGetLambdaProps);

        bundlesTable.grant(this.operatorConsoleImageGetLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.operatorConsoleImageGetLambda, region, account, props.envName());
        OperatorEmailsHelper.grantOperatorEmailsAccess(
                this.operatorConsoleImageGetLambda, region, account, props.envName());
        this.operatorConsoleImageGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(analyticsLakeBucketArn + "/snapshots/" + props.envName() + "/console/*"))
                .build());
        infof(
                "Created API Lambda %s for the operator console image with ingestHandler %s",
                this.operatorConsoleImageGetLambda.getNode().getId(),
                props.sharedNames().account.operatorConsoleImageGetIngestLambdaHandler);

        // Operator Record GET Lambda: the same authoriser and entitlement check as the snapshot
        // route. One GetItem on the receipts or the bundles table by full key; the bundles Query is
        // the entitlement check's read of a Cognito caller's own bundles.
        var operatorRecordGetLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("RECEIPTS_DYNAMODB_TABLE_NAME", receiptsTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var operatorRecordGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.operatorRecordGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.operatorRecordGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.operatorRecordGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.operatorRecordGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.operatorRecordGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.operatorRecordGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.operatorRecordGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.operatorRecordGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.operatorRecordGetLambdaCustomAuthorizer)
                        .environment(operatorRecordGetLambdaEnv)
                        .build());

        healthCheckedFunctions.add(operatorRecordGetApiLambda);
        this.operatorRecordGetLambdaProps = operatorRecordGetApiLambda.apiProps;
        this.operatorRecordGetLambda = operatorRecordGetApiLambda.ingestLambda;
        this.operatorRecordGetLambdaLogGroup = operatorRecordGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.operatorRecordGetLambdaProps);

        this.operatorRecordGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("dynamodb:GetItem"))
                .resources(List.of(receiptsTable.getTableArn(), bundlesTable.getTableArn()))
                .build());
        bundlesTable.grant(this.operatorRecordGetLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.operatorRecordGetLambda, region, account, props.envName());
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.operatorRecordGetLambda, region, account, props.envName());
        infof(
                "Created API Lambda %s for the operator record with ingestHandler %s",
                this.operatorRecordGetLambda.getNode().getId(),
                props.sharedNames().account.operatorRecordGetIngestLambdaHandler);

        // Practice clients: four single-Lambda routes, same JWT authoriser and shape as
        // bundleGet above. Each reads or writes only the caller's own hashedSub partition.
        var practiceClientsLambdaEnv = new PopulatedMap<String, String>()
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                practiceClientsLambdaEnv, props.sharedNames().data.integrationCallsTableName, props.deploymentName());

        var practiceClientsListGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.practiceClientsListGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.practiceClientsListGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.practiceClientsListGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.practiceClientsListGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .practiceClientsListGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.practiceClientsListGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.practiceClientsListGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.practiceClientsListGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.practiceClientsListGetLambdaCustomAuthorizer)
                        .environment(new PopulatedMap<String, String>()
                                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                                .with("ENVIRONMENT_NAME", props.envName()))
                        .build());
        healthCheckedFunctions.add(practiceClientsListGetApiLambda);
        this.practiceClientsListGetLambdaProps = practiceClientsListGetApiLambda.apiProps;
        this.practiceClientsListGetLambda = practiceClientsListGetApiLambda.ingestLambda;
        this.practiceClientsListGetLambdaLogGroup = practiceClientsListGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.practiceClientsListGetLambdaProps);
        practiceClientsTable.grant(this.practiceClientsListGetLambda, "dynamodb:Query", "dynamodb:GetItem");
        // The list answers whether the caller holds the practice licence, from their bundles.
        bundlesTable.grant(this.practiceClientsListGetLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.practiceClientsListGetLambda, region, account, props.envName());
        infof(
                "Created API Lambda %s for listing practice clients with ingestHandler %s",
                this.practiceClientsListGetLambda.getNode().getId(),
                props.sharedNames().account.practiceClientsListGetIngestLambdaHandler);

        var practiceClientsPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.practiceClientsPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.practiceClientsPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.practiceClientsPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.practiceClientsPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .practiceClientsPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.practiceClientsPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.practiceClientsPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.practiceClientsPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.practiceClientsPostLambdaCustomAuthorizer)
                        .environment(practiceClientsLambdaEnv)
                        .build());
        healthCheckedFunctions.add(practiceClientsPostApiLambda);
        this.practiceClientsPostLambdaProps = practiceClientsPostApiLambda.apiProps;
        this.practiceClientsPostLambda = practiceClientsPostApiLambda.ingestLambda;
        this.practiceClientsPostLambdaLogGroup = practiceClientsPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.practiceClientsPostLambdaProps);
        practiceClientsTable.grant(this.practiceClientsPostLambda, "dynamodb:PutItem");
        bundlesTable.grant(this.practiceClientsPostLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.practiceClientsPostLambda, region, account, props.envName());
        infof(
                "Created API Lambda %s for creating a practice client with ingestHandler %s",
                this.practiceClientsPostLambda.getNode().getId(),
                props.sharedNames().account.practiceClientsPostIngestLambdaHandler);

        var practiceClientGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.practiceClientGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.practiceClientGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.practiceClientGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.practiceClientGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.practiceClientGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.practiceClientGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.practiceClientGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.practiceClientGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.practiceClientGetLambdaCustomAuthorizer)
                        .environment(practiceClientsLambdaEnv)
                        .build());
        healthCheckedFunctions.add(practiceClientGetApiLambda);
        this.practiceClientGetLambdaProps = practiceClientGetApiLambda.apiProps;
        this.practiceClientGetLambda = practiceClientGetApiLambda.ingestLambda;
        this.practiceClientGetLambdaLogGroup = practiceClientGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.practiceClientGetLambdaProps);
        practiceClientsTable.grant(this.practiceClientGetLambda, "dynamodb:GetItem");
        bundlesTable.grant(this.practiceClientGetLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.practiceClientGetLambda, region, account, props.envName());
        infof(
                "Created API Lambda %s for reading a practice client with ingestHandler %s",
                this.practiceClientGetLambda.getNode().getId(),
                props.sharedNames().account.practiceClientGetIngestLambdaHandler);

        var practiceClientDeleteApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.practiceClientDeleteIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.practiceClientDeleteIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.practiceClientDeleteIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.practiceClientDeleteIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .practiceClientDeleteIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.practiceClientDeleteLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.practiceClientDeleteLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.practiceClientDeleteLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.practiceClientDeleteLambdaCustomAuthorizer)
                        .environment(practiceClientsLambdaEnv)
                        .build());
        healthCheckedFunctions.add(practiceClientDeleteApiLambda);
        this.practiceClientDeleteLambdaProps = practiceClientDeleteApiLambda.apiProps;
        this.practiceClientDeleteLambda = practiceClientDeleteApiLambda.ingestLambda;
        this.practiceClientDeleteLambdaLogGroup = practiceClientDeleteApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.practiceClientDeleteLambdaProps);
        practiceClientsTable.grant(this.practiceClientDeleteLambda, "dynamodb:GetItem", "dynamodb:UpdateItem");
        bundlesTable.grant(this.practiceClientDeleteLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.practiceClientDeleteLambda, region, account, props.envName());
        infof(
                "Created API Lambda %s for archiving a practice client with ingestHandler %s",
                this.practiceClientDeleteLambda.getNode().getId(),
                props.sharedNames().account.practiceClientDeleteIngestLambdaHandler);

        // Practice client authorisation: three single-Lambda routes calling out to HMRC's Agent
        // Authorisation API. Each still reads or writes only the caller's own hashedSub partition,
        // plus the HMRC call itself.
        var practiceClientAuthorisationLambdaEnv = new PopulatedMap<>(practiceClientsLambdaEnv)
                .with("HMRC_AGENT_AUTHORISATION_BASE_URI", props.hmrcAgentAuthorisationBaseUri());
        // The three open an MCP session's HMRC grant themselves, so the token never leaves Submit.
        var grantStore = McpHmrcGrantAccessHelper.lookup(
                this,
                props.deploymentName(),
                props.sharedNames().data.mcpSessionsTableName,
                props.sharedNames().mcp.mcpOauthBlobKeySecretArnParameterName);
        McpHmrcGrantAccessHelper.addEnv(
                practiceClientAuthorisationLambdaEnv,
                grantStore,
                props.hmrcBaseUri(),
                props.hmrcClientId(),
                props.hmrcClientSecretArn(),
                props.hmrcSandboxBaseUri(),
                props.hmrcSandboxClientId(),
                props.hmrcSandboxClientSecretArn());
        if (props.mcpUserPoolClientId() != null && !props.mcpUserPoolClientId().isBlank()) {
            practiceClientAuthorisationLambdaEnv.with("COGNITO_MCP_CLIENT_ID", props.mcpUserPoolClientId());
        }

        var practiceClientAuthorisationInvitePostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames()
                                .account
                                .practiceClientAuthorisationInvitePostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames()
                                .account
                                .practiceClientAuthorisationInvitePostIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(
                                props.sharedNames().account.practiceClientAuthorisationInvitePostIngestLambdaHandler)
                        .ingestLambdaArn(
                                props.sharedNames().account.practiceClientAuthorisationInvitePostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .practiceClientAuthorisationInvitePostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.practiceClientAuthorisationInvitePostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.practiceClientAuthorisationInvitePostLambdaUrlPath)
                        .jwtAuthorizer(
                                props.sharedNames().account.practiceClientAuthorisationInvitePostLambdaJwtAuthorizer)
                        .customAuthorizer(
                                props.sharedNames().account.practiceClientAuthorisationInvitePostLambdaCustomAuthorizer)
                        .environment(practiceClientAuthorisationLambdaEnv)
                        .build());
        healthCheckedFunctions.add(practiceClientAuthorisationInvitePostApiLambda);
        this.practiceClientAuthorisationInvitePostLambdaProps = practiceClientAuthorisationInvitePostApiLambda.apiProps;
        this.practiceClientAuthorisationInvitePostLambda = practiceClientAuthorisationInvitePostApiLambda.ingestLambda;
        this.practiceClientAuthorisationInvitePostLambdaLogGroup =
                practiceClientAuthorisationInvitePostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.practiceClientAuthorisationInvitePostLambdaProps);
        McpHmrcGrantAccessHelper.grant(
                this.practiceClientAuthorisationInvitePostLambda,
                grantStore,
                props.hmrcClientSecretArn(),
                props.hmrcSandboxClientSecretArn());
        practiceClientsTable.grant(
                this.practiceClientAuthorisationInvitePostLambda,
                "dynamodb:GetItem",
                "dynamodb:PutItem",
                "dynamodb:UpdateItem");
        bundlesTable.grant(this.practiceClientAuthorisationInvitePostLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(
                this.practiceClientAuthorisationInvitePostLambda, region, account, props.envName());
        infof(
                "Created API Lambda %s for inviting a practice client with ingestHandler %s",
                this.practiceClientAuthorisationInvitePostLambda.getNode().getId(),
                props.sharedNames().account.practiceClientAuthorisationInvitePostIngestLambdaHandler);

        var practiceClientAuthorisationGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.practiceClientAuthorisationGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().account.practiceClientAuthorisationGetIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(props.sharedNames().account.practiceClientAuthorisationGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.practiceClientAuthorisationGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .practiceClientAuthorisationGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.practiceClientAuthorisationGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.practiceClientAuthorisationGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.practiceClientAuthorisationGetLambdaJwtAuthorizer)
                        .customAuthorizer(
                                props.sharedNames().account.practiceClientAuthorisationGetLambdaCustomAuthorizer)
                        .environment(practiceClientAuthorisationLambdaEnv)
                        .build());
        healthCheckedFunctions.add(practiceClientAuthorisationGetApiLambda);
        this.practiceClientAuthorisationGetLambdaProps = practiceClientAuthorisationGetApiLambda.apiProps;
        this.practiceClientAuthorisationGetLambda = practiceClientAuthorisationGetApiLambda.ingestLambda;
        this.practiceClientAuthorisationGetLambdaLogGroup = practiceClientAuthorisationGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.practiceClientAuthorisationGetLambdaProps);
        McpHmrcGrantAccessHelper.grant(
                this.practiceClientAuthorisationGetLambda,
                grantStore,
                props.hmrcClientSecretArn(),
                props.hmrcSandboxClientSecretArn());
        practiceClientsTable.grant(
                this.practiceClientAuthorisationGetLambda, "dynamodb:GetItem", "dynamodb:UpdateItem");
        bundlesTable.grant(this.practiceClientAuthorisationGetLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.practiceClientAuthorisationGetLambda, region, account, props.envName());
        infof(
                "Created API Lambda %s for reading a practice client's authorisation with ingestHandler %s",
                this.practiceClientAuthorisationGetLambda.getNode().getId(),
                props.sharedNames().account.practiceClientAuthorisationGetIngestLambdaHandler);

        var practiceClientAuthorisationInviteDeleteApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames()
                                .account
                                .practiceClientAuthorisationInviteDeleteIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames()
                                .account
                                .practiceClientAuthorisationInviteDeleteIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(
                                props.sharedNames().account.practiceClientAuthorisationInviteDeleteIngestLambdaHandler)
                        .ingestLambdaArn(
                                props.sharedNames().account.practiceClientAuthorisationInviteDeleteIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .practiceClientAuthorisationInviteDeleteIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.practiceClientAuthorisationInviteDeleteLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.practiceClientAuthorisationInviteDeleteLambdaUrlPath)
                        .jwtAuthorizer(
                                props.sharedNames().account.practiceClientAuthorisationInviteDeleteLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames()
                                .account
                                .practiceClientAuthorisationInviteDeleteLambdaCustomAuthorizer)
                        .environment(practiceClientAuthorisationLambdaEnv)
                        .build());
        healthCheckedFunctions.add(practiceClientAuthorisationInviteDeleteApiLambda);
        this.practiceClientAuthorisationInviteDeleteLambdaProps =
                practiceClientAuthorisationInviteDeleteApiLambda.apiProps;
        this.practiceClientAuthorisationInviteDeleteLambda =
                practiceClientAuthorisationInviteDeleteApiLambda.ingestLambda;
        this.practiceClientAuthorisationInviteDeleteLambdaLogGroup =
                practiceClientAuthorisationInviteDeleteApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.practiceClientAuthorisationInviteDeleteLambdaProps);
        McpHmrcGrantAccessHelper.grant(
                this.practiceClientAuthorisationInviteDeleteLambda,
                grantStore,
                props.hmrcClientSecretArn(),
                props.hmrcSandboxClientSecretArn());
        practiceClientsTable.grant(
                this.practiceClientAuthorisationInviteDeleteLambda, "dynamodb:GetItem", "dynamodb:UpdateItem");
        bundlesTable.grant(this.practiceClientAuthorisationInviteDeleteLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(
                this.practiceClientAuthorisationInviteDeleteLambda, region, account, props.envName());
        infof(
                "Created API Lambda %s for cancelling a practice client's invitation with ingestHandler %s",
                this.practiceClientAuthorisationInviteDeleteLambda.getNode().getId(),
                props.sharedNames().account.practiceClientAuthorisationInviteDeleteIngestLambdaHandler);

        // Support Ticket POST Lambda - only create if the diya-ops GitHub App is configured.
        if (props.githubAppId() != null
                && !props.githubAppId().isBlank()
                && props.githubAppInstallationId() != null
                && !props.githubAppInstallationId().isBlank()) {
            // The private key is created by deploy-environment.yml's create-secrets job at
            // "{env}/submit/github/ops_app_private_key" (see scripts/put-secret-with-rotation-tag.sh);
            // referencing it by name rather than ARN avoids the random ARN suffix Secrets
            // Manager appends, so no wildcard match is needed for GetSecretValue's SecretId.
            var githubAppPrivateKeySecretId = "%s/submit/github/ops_app_private_key".formatted(props.envName());
            var supportTicketPostLambdaEnv = new PopulatedMap<String, String>()
                    .with("ENVIRONMENT_NAME", props.envName())
                    .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                    .with("GITHUB_APP_ID", props.githubAppId())
                    .with("GITHUB_APP_INSTALLATION_ID", props.githubAppInstallationId())
                    .with("GITHUB_APP_PRIVATE_KEY_SECRET_ID", githubAppPrivateKeySecretId)
                    .with("SUPPORT_GITHUB_REPO", props.supportGithubRepo())
                    .with("SECURITY_STATE_DYNAMODB_TABLE_NAME", securityStateTable.getTableName());
            var supportTicketPostApiLambda = new ApiLambda(
                    this,
                    ApiLambdaProps.builder()
                            .idPrefix(props.sharedNames().account.supportTicketPostIngestLambdaFunctionName)
                            .baseImageTag(props.baseImageTag())
                            .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                            .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                            .ingestFunctionName(props.sharedNames().account.supportTicketPostIngestLambdaFunctionName)
                            .callsExternalApi(true)
                            .ingestHandler(props.sharedNames().account.supportTicketPostIngestLambdaHandler)
                            .ingestLambdaArn(props.sharedNames().account.supportTicketPostIngestLambdaArn)
                            .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                    .account
                                    .supportTicketPostIngestProvisionedConcurrencyLambdaAliasArn)
                            .ingestProvisionedConcurrency(0)
                            .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                            .httpMethod(props.sharedNames().account.supportTicketPostLambdaHttpMethod)
                            .urlPath(props.sharedNames().account.supportTicketPostLambdaUrlPath)
                            .jwtAuthorizer(props.sharedNames().account.supportTicketPostLambdaJwtAuthorizer)
                            .customAuthorizer(props.sharedNames().account.supportTicketPostLambdaCustomAuthorizer)
                            .environment(supportTicketPostLambdaEnv)
                            .build());

            healthCheckedFunctions.add(supportTicketPostApiLambda);
            this.supportTicketPostLambdaProps = supportTicketPostApiLambda.apiProps;
            this.supportTicketPostLambda = supportTicketPostApiLambda.ingestLambda;
            this.supportTicketPostLambdaLogGroup = supportTicketPostApiLambda.logGroup;
            this.lambdaFunctionProps.add(this.supportTicketPostLambdaProps);

            // Grant permission to read the GitHub App's private key. Secrets Manager appends a
            // random suffix to the ARN it hands back from create-secret, so the resource policy
            // must match with a wildcard (see OpsStack's identical alarmToGithubIssueLambda grant).
            this.supportTicketPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of("arn:aws:secretsmanager:%s:%s:secret:%s-*"
                            .formatted(region, account, githubAppPrivateKeySecretId)))
                    .build());

            // Per-IP rate limiting on this unauthenticated public write (see
            // app/functions/support/supportTicketPost.js): one UpdateItem per request against
            // the same security-state table bundleGet.js uses for its own burst counter.
            securityStateTable.grant(this.supportTicketPostLambda, "dynamodb:UpdateItem");

            // Grant EventBridge PutEvents permission
            this.supportTicketPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("events:PutEvents"))
                    .resources(List.of(activityBusArn))
                    .build());

            infof(
                    "Created Support Ticket POST Lambda %s with handler %s",
                    this.supportTicketPostLambda.getNode().getId(),
                    props.sharedNames().account.supportTicketPostIngestLambdaHandler);

            cfnOutput(this, "SupportTicketPostLambdaArn", this.supportTicketPostLambda.getFunctionArn());
        } else {
            infof("Skipping Support Ticket Lambda - no GitHub token secret ARN provided");
        }

        // ============================================================================
        // Interest POST Lambda (JWT auth - feedback engagement via SNS)
        // Feature-switched via feedbackEngagementEnabled in cdk.json
        // ============================================================================
        if (props.feedbackEngagementEnabled()) {
            var feedbackTopic = Topic.fromTopicArn(
                    this,
                    "%s-FeedbackEngagementTopic".formatted(props.resourceNamePrefix()),
                    props.sharedNames().activity.feedbackEngagementTopicArn);

            var interestPostLambdaEnv = new PopulatedMap<String, String>()
                    .with("ENVIRONMENT_NAME", props.envName())
                    .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                    .with("FEEDBACK_TOPIC_ARN", feedbackTopic.getTopicArn());
            var interestPostApiLambda = new ApiLambda(
                    this,
                    ApiLambdaProps.builder()
                            .idPrefix(props.sharedNames().account.interestPostIngestLambdaFunctionName)
                            .baseImageTag(props.baseImageTag())
                            .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                            .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                            .ingestFunctionName(props.sharedNames().account.interestPostIngestLambdaFunctionName)
                            .ingestHandler(props.sharedNames().account.interestPostIngestLambdaHandler)
                            .ingestLambdaArn(props.sharedNames().account.interestPostIngestLambdaArn)
                            .ingestProvisionedConcurrencyAliasArn(
                                    props.sharedNames().account.interestPostIngestProvisionedConcurrencyLambdaAliasArn)
                            .ingestProvisionedConcurrency(0)
                            .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                            .httpMethod(props.sharedNames().account.interestPostLambdaHttpMethod)
                            .urlPath(props.sharedNames().account.interestPostLambdaUrlPath)
                            .jwtAuthorizer(props.sharedNames().account.interestPostLambdaJwtAuthorizer)
                            .customAuthorizer(props.sharedNames().account.interestPostLambdaCustomAuthorizer)
                            .environment(interestPostLambdaEnv)
                            .build());

            healthCheckedFunctions.add(interestPostApiLambda);
            this.interestPostLambdaProps = interestPostApiLambda.apiProps;
            this.interestPostLambda = interestPostApiLambda.ingestLambda;
            this.interestPostLambdaLogGroup = interestPostApiLambda.logGroup;
            this.lambdaFunctionProps.add(this.interestPostLambdaProps);

            // Grant permission to publish to the feedback engagement SNS topic
            feedbackTopic.grantPublish(this.interestPostLambda);

            // Grant access to user sub hash salt secret in Secrets Manager
            SubHashSaltHelper.grantSaltAccess(this.interestPostLambda, region, account, props.envName());

            // Grant EventBridge PutEvents permission
            this.interestPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("events:PutEvents"))
                    .resources(List.of(activityBusArn))
                    .build());

            infof(
                    "Created Interest POST Lambda %s with handler %s",
                    this.interestPostLambda.getNode().getId(),
                    props.sharedNames().account.interestPostIngestLambdaHandler);

            cfnOutput(this, "InterestPostLambdaArn", this.interestPostLambda.getFunctionArn());
            cfnOutput(this, "FeedbackEngagementTopicArn", feedbackTopic.getTopicArn());
        } else {
            infof("Skipping Feedback Engagement Lambda - feedbackEngagementEnabled is false");
        }

        // ============================================================================
        // Activity Started POST Lambda (JWT auth - an activity's primary button was clicked)
        // ============================================================================
        var activityStartedPostLambdaEnv = new PopulatedMap<String, String>()
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var activityStartedPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.activityStartedPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.activityStartedPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.activityStartedPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.activityStartedPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .activityStartedPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.activityStartedPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.activityStartedPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.activityStartedPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.activityStartedPostLambdaCustomAuthorizer)
                        .environment(activityStartedPostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(activityStartedPostApiLambda);
        this.activityStartedPostLambdaProps = activityStartedPostApiLambda.apiProps;
        this.activityStartedPostLambda = activityStartedPostApiLambda.ingestLambda;
        this.activityStartedPostLambdaLogGroup = activityStartedPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.activityStartedPostLambdaProps);

        // Read the three app-client-id parameters IdentityStack writes, to map the caller's
        // verified client id to "submit", "books" or "mcp" (app/lib/appClientResolver.js), the
        // same read the sign-out route grants itself.
        this.activityStartedPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadAppClientIdParameters")
                .effect(Effect.ALLOW)
                .actions(List.of("ssm:GetParameter"))
                .resources(List.of(
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/submit-app-client-id"
                                .formatted(region, account, props.envName()),
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/spreadsheets-diya-gl-app-client-id"
                                .formatted(region, account, props.envName()),
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/mcp-app-client-id"
                                .formatted(region, account, props.envName())))
                .build());

        SubHashSaltHelper.grantSaltAccess(this.activityStartedPostLambda, region, account, props.envName());

        this.activityStartedPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());

        infof(
                "Created Activity Started POST Lambda %s",
                this.activityStartedPostLambda.getNode().getId());

        // ============================================================================
        // Account Acquisition POST Lambda (JWT auth - the source of an account, posted at its sign-in)
        // ============================================================================
        var accountAcquisitionPostLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("COGNITO_USER_POOL_ID", userPool.getUserPoolId())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var accountAcquisitionPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.accountAcquisitionPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.accountAcquisitionPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.accountAcquisitionPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.accountAcquisitionPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .accountAcquisitionPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.accountAcquisitionPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.accountAcquisitionPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.accountAcquisitionPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.accountAcquisitionPostLambdaCustomAuthorizer)
                        .environment(accountAcquisitionPostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(accountAcquisitionPostApiLambda);
        this.accountAcquisitionPostLambdaProps = accountAcquisitionPostApiLambda.apiProps;
        this.accountAcquisitionPostLambda = accountAcquisitionPostApiLambda.ingestLambda;
        this.accountAcquisitionPostLambdaLogGroup = accountAcquisitionPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.accountAcquisitionPostLambdaProps);

        // Read the three app-client-id parameters IdentityStack writes, to map the caller's
        // verified client id to "submit", "books" or "mcp" (app/lib/appClientResolver.js), the
        // same read the sign-out route grants itself.
        this.accountAcquisitionPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadAppClientIdParameters")
                .effect(Effect.ALLOW)
                .actions(List.of("ssm:GetParameter"))
                .resources(List.of(
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/submit-app-client-id"
                                .formatted(region, account, props.envName()),
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/spreadsheets-diya-gl-app-client-id"
                                .formatted(region, account, props.envName()),
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/mcp-app-client-id"
                                .formatted(region, account, props.envName())))
                .build());

        // The handler reads the account's first source from its settings item, creates that item
        // when the account has none, and writes the source once.
        bundlesTable.grant(
                this.accountAcquisitionPostLambda, "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem");

        // The handler reads when the user pool created the account, to tell an account older than
        // the record of first sources from a new one.
        this.accountAcquisitionPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("cognito-idp:AdminGetUser"))
                .resources(List.of(cognitoUserPoolArn))
                .build());

        SubHashSaltHelper.grantSaltAccess(this.accountAcquisitionPostLambda, region, account, props.envName());

        this.accountAcquisitionPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());

        infof(
                "Created Account Acquisition POST Lambda %s",
                this.accountAcquisitionPostLambda.getNode().getId());

        cfnOutput(this, "ActivityStartedPostLambdaArn", this.activityStartedPostLambda.getFunctionArn());

        // ============================================================================
        // Pass GET Lambda (public, no auth)
        // ============================================================================
        var passGetLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var passGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.passGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.passGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.passGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.passGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.passGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.passGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.passGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.passGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.passGetLambdaCustomAuthorizer)
                        .environment(passGetLambdaEnv)
                        .build());
        healthCheckedFunctions.add(passGetApiLambda);
        this.passGetLambdaProps = passGetApiLambda.apiProps;
        this.passGetLambda = passGetApiLambda.ingestLambda;
        this.passGetLambdaLogGroup = passGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.passGetLambdaProps);
        passesTable.grant(this.passGetLambda, "dynamodb:GetItem");
        // Grant access to user sub hash salt secret in Secrets Manager
        SubHashSaltHelper.grantSaltAccess(this.passGetLambda, region, account, props.envName());
        EmailHashSecretHelper.grantEmailHashSecretAccess(this.passGetLambda, region, account, props.envName());
        this.passGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        infof("Created Pass GET Lambda %s", this.passGetLambda.getNode().getId());

        // ============================================================================
        // Pass POST Lambda (JWT auth - redeems pass and grants bundle)
        // ============================================================================
        var passPostLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("BUNDLE_CAPACITY_DYNAMODB_TABLE_NAME", bundleCapacityTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var passPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.passPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.passPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.passPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.passPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.passPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.passPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.passPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.passPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.passPostLambdaCustomAuthorizer)
                        .environment(passPostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(passPostApiLambda);
        this.passPostLambdaProps = passPostApiLambda.apiProps;
        this.passPostLambda = passPostApiLambda.ingestLambda;
        this.passPostLambdaLogGroup = passPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.passPostLambdaProps);
        // Redeem is an atomic UpdateItem; when it fails, diagnoseFailure reads the pass back.
        // A redemption that reaches the review limit writes the held pointer item
        passesTable.grant(
                this.passPostLambda,
                "dynamodb:UpdateItem",
                "dynamodb:GetItem",
                "dynamodb:PutItem",
                "dynamodb:DeleteItem");
        // Redeeming a pass grants a bundle, which runs the same bundle writes as bundlePost.
        bundlesTable.grant(
                this.passPostLambda, "dynamodb:Query", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem");
        bundleCapacityTable.grant(this.passPostLambda, "dynamodb:UpdateItem");
        SubHashSaltHelper.grantSaltAccess(this.passPostLambda, region, account, props.envName());
        EmailHashSecretHelper.grantEmailHashSecretAccess(this.passPostLambda, region, account, props.envName());
        this.passPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        infof("Created Pass POST Lambda %s", this.passPostLambda.getNode().getId());

        // ============================================================================
        // Pass Admin POST Lambda (JWT auth - generates pass codes)
        // ============================================================================
        var passAdminPostLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var passAdminPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.passAdminPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.passAdminPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.passAdminPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.passAdminPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.passAdminPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.passAdminPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.passAdminPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.passAdminPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.passAdminPostLambdaCustomAuthorizer)
                        .environment(passAdminPostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(passAdminPostApiLambda);
        this.passAdminPostLambdaProps = passAdminPostApiLambda.apiProps;
        this.passAdminPostLambda = passAdminPostApiLambda.ingestLambda;
        this.passAdminPostLambdaLogGroup = passAdminPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.passAdminPostLambdaProps);
        passesTable.grant(this.passAdminPostLambda, "dynamodb:PutItem");
        // Grant access to user sub hash salt secret in Secrets Manager
        SubHashSaltHelper.grantSaltAccess(this.passAdminPostLambda, region, account, props.envName());
        EmailHashSecretHelper.grantEmailHashSecretAccess(this.passAdminPostLambda, region, account, props.envName());
        // passAdminPost admits operators, so it reads the operator list
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.passAdminPostLambda, region, account, props.envName());
        this.passAdminPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        infof(
                "Created Pass Admin POST Lambda %s",
                this.passAdminPostLambda.getNode().getId());

        // ============================================================================
        // Pass Release POST Lambda (JWT auth - an operator changes a pass's review limit)
        // ============================================================================
        var passReleasePostLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var passReleasePostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.passReleasePostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.passReleasePostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.passReleasePostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.passReleasePostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.passReleasePostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.passReleasePostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.passReleasePostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.passReleasePostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.passReleasePostLambdaCustomAuthorizer)
                        .environment(passReleasePostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(passReleasePostApiLambda);
        this.passReleasePostLambdaProps = passReleasePostApiLambda.apiProps;
        this.passReleasePostLambda = passReleasePostApiLambda.ingestLambda;
        this.passReleasePostLambdaLogGroup = passReleasePostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.passReleasePostLambdaProps);
        // A release lifts or restores the held pointer, so it also writes and deletes pointer items
        passesTable.grant(
                this.passReleasePostLambda,
                "dynamodb:GetItem",
                "dynamodb:UpdateItem",
                "dynamodb:PutItem",
                "dynamodb:DeleteItem");
        // passReleasePost admits operators only, so it reads the operator list
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.passReleasePostLambda, region, account, props.envName());
        infof(
                "Created Pass Release POST Lambda %s",
                this.passReleasePostLambda.getNode().getId());

        // ============================================================================
        // Affiliate POST Lambda (JWT auth - an operator sets a referrer's affiliate record)
        // ============================================================================
        var affiliatePostLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                affiliatePostLambdaEnv, props.sharedNames().data.integrationCallsTableName, props.deploymentName());
        withStripeSecretArns(affiliatePostLambdaEnv, props);
        var affiliatePostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.affiliatePostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.affiliatePostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.affiliatePostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.affiliatePostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.affiliatePostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.affiliatePostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.affiliatePostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.affiliatePostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.affiliatePostLambdaCustomAuthorizer)
                        .environment(affiliatePostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(affiliatePostApiLambda);
        this.affiliatePostLambdaProps = affiliatePostApiLambda.apiProps;
        this.affiliatePostLambda = affiliatePostApiLambda.ingestLambda;
        this.affiliatePostLambdaLogGroup = affiliatePostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.affiliatePostLambdaProps);
        passesTable.grant(this.affiliatePostLambda, "dynamodb:GetItem", "dynamodb:UpdateItem");
        grantStripeSecrets(this.affiliatePostLambda, props);
        // affiliatePost admits operators only, so it reads the operator list
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.affiliatePostLambda, region, account, props.envName());
        infof(
                "Created Affiliate POST Lambda %s",
                this.affiliatePostLambda.getNode().getId());

        // ============================================================================
        // Affiliate GET Lambda (JWT auth - an operator reads a referrer's affiliate record)
        // ============================================================================
        var affiliateGetLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                affiliateGetLambdaEnv, props.sharedNames().data.integrationCallsTableName, props.deploymentName());
        withStripeSecretArns(affiliateGetLambdaEnv, props);
        var affiliateGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.affiliateGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.affiliateGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.affiliateGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.affiliateGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.affiliateGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.affiliateGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.affiliateGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.affiliateGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.affiliateGetLambdaCustomAuthorizer)
                        .environment(affiliateGetLambdaEnv)
                        .build());
        healthCheckedFunctions.add(affiliateGetApiLambda);
        this.affiliateGetLambdaProps = affiliateGetApiLambda.apiProps;
        this.affiliateGetLambda = affiliateGetApiLambda.ingestLambda;
        this.affiliateGetLambdaLogGroup = affiliateGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.affiliateGetLambdaProps);
        passesTable.grant(this.affiliateGetLambda, "dynamodb:GetItem", "dynamodb:UpdateItem");
        grantStripeSecrets(this.affiliateGetLambda, props);
        // affiliateGet admits operators only, so it reads the operator list
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.affiliateGetLambda, region, account, props.envName());
        infof(
                "Created Affiliate GET Lambda %s",
                this.affiliateGetLambda.getNode().getId());

        // ============================================================================
        // Affiliate Application POST Lambda (JWT auth - the signed-in applicant)
        // ============================================================================
        var affiliateApplicationPostLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                affiliateApplicationPostLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        withStripeSecretArns(affiliateApplicationPostLambdaEnv, props);
        affiliateApplicationPostLambdaEnv.with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName);
        if (props.baseUrl() != null && !props.baseUrl().isBlank()) {
            affiliateApplicationPostLambdaEnv.with("DIY_SUBMIT_BASE_URL", props.baseUrl());
        }
        var affiliateApplicationPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.affiliateApplicationPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().account.affiliateApplicationPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.affiliateApplicationPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.affiliateApplicationPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .affiliateApplicationPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.affiliateApplicationPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.affiliateApplicationPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.affiliateApplicationPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.affiliateApplicationPostLambdaCustomAuthorizer)
                        .environment(affiliateApplicationPostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(affiliateApplicationPostApiLambda);
        this.affiliateApplicationPostLambdaProps = affiliateApplicationPostApiLambda.apiProps;
        this.affiliateApplicationPostLambda = affiliateApplicationPostApiLambda.ingestLambda;
        this.affiliateApplicationPostLambdaLogGroup = affiliateApplicationPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.affiliateApplicationPostLambdaProps);
        passesTable.grant(this.affiliateApplicationPostLambda, "dynamodb:GetItem", "dynamodb:UpdateItem");
        grantStripeSecrets(this.affiliateApplicationPostLambda, props);
        SubHashSaltHelper.grantSaltAccess(this.affiliateApplicationPostLambda, region, account, props.envName());
        this.affiliateApplicationPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        infof(
                "Created Affiliate Application POST Lambda %s",
                this.affiliateApplicationPostLambda.getNode().getId());

        // ============================================================================
        // Affiliate Application GET Lambda (JWT auth - the signed-in applicant)
        // ============================================================================
        var affiliateApplicationGetLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                affiliateApplicationGetLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        withStripeSecretArns(affiliateApplicationGetLambdaEnv, props);
        var affiliateApplicationGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.affiliateApplicationGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.affiliateApplicationGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.affiliateApplicationGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.affiliateApplicationGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .affiliateApplicationGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.affiliateApplicationGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.affiliateApplicationGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.affiliateApplicationGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.affiliateApplicationGetLambdaCustomAuthorizer)
                        .environment(affiliateApplicationGetLambdaEnv)
                        .build());
        healthCheckedFunctions.add(affiliateApplicationGetApiLambda);
        this.affiliateApplicationGetLambdaProps = affiliateApplicationGetApiLambda.apiProps;
        this.affiliateApplicationGetLambda = affiliateApplicationGetApiLambda.ingestLambda;
        this.affiliateApplicationGetLambdaLogGroup = affiliateApplicationGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.affiliateApplicationGetLambdaProps);
        passesTable.grant(this.affiliateApplicationGetLambda, "dynamodb:GetItem", "dynamodb:UpdateItem");
        grantStripeSecrets(this.affiliateApplicationGetLambda, props);
        SubHashSaltHelper.grantSaltAccess(this.affiliateApplicationGetLambda, region, account, props.envName());
        infof(
                "Created Affiliate Application GET Lambda %s",
                this.affiliateApplicationGetLambda.getNode().getId());
        // Pass Held GET Lambda (JWT auth - an operator lists the passes held for review)
        // ============================================================================
        var passHeldGetLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var passHeldGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.passHeldGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.passHeldGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.passHeldGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.passHeldGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.passHeldGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.passHeldGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.passHeldGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.passHeldGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.passHeldGetLambdaCustomAuthorizer)
                        .environment(passHeldGetLambdaEnv)
                        .build());
        healthCheckedFunctions.add(passHeldGetApiLambda);
        this.passHeldGetLambdaProps = passHeldGetApiLambda.apiProps;
        this.passHeldGetLambda = passHeldGetApiLambda.ingestLambda;
        this.passHeldGetLambdaLogGroup = passHeldGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.passHeldGetLambdaProps);
        // The list is a Query on the issuedBy-index under the held key; the index needs its own grant
        passesTable.grant(this.passHeldGetLambda, "dynamodb:Query");
        grantTableIndexActions(passesTable, this.passHeldGetLambda, "issuedBy-index", "dynamodb:Query");
        // passHeldGet admits operators only, so it reads the operator list
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.passHeldGetLambda, region, account, props.envName());
        infof(
                "Created Pass Held GET Lambda %s",
                this.passHeldGetLambda.getNode().getId());

        // ============================================================================
        // Pass Campaign GET Lambda (JWT auth - an operator lists the campaign passes)
        // ============================================================================
        var passCampaignGetLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var passCampaignGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.passCampaignGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.passCampaignGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.passCampaignGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.passCampaignGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.passCampaignGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.passCampaignGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.passCampaignGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.passCampaignGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.passCampaignGetLambdaCustomAuthorizer)
                        .environment(passCampaignGetLambdaEnv)
                        .build());
        healthCheckedFunctions.add(passCampaignGetApiLambda);
        this.passCampaignGetLambdaProps = passCampaignGetApiLambda.apiProps;
        this.passCampaignGetLambda = passCampaignGetApiLambda.ingestLambda;
        this.passCampaignGetLambdaLogGroup = passCampaignGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.passCampaignGetLambdaProps);
        // The list is a Query on the issuedBy-index under the campaign key, then the pass and
        // figures items by key; the index needs its own grant
        passesTable.grant(this.passCampaignGetLambda, "dynamodb:Query", "dynamodb:BatchGetItem");
        grantTableIndexActions(passesTable, this.passCampaignGetLambda, "issuedBy-index", "dynamodb:Query");
        // passCampaignGet admits operators only, so it reads the operator list
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.passCampaignGetLambda, region, account, props.envName());
        infof(
                "Created Pass Campaign GET Lambda %s",
                this.passCampaignGetLambda.getNode().getId());

        // ============================================================================
        // Pass Generate POST Lambda (JWT auth - user pass generation using tokens)
        // ============================================================================
        var passGeneratePostLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("BUNDLE_CAPACITY_DYNAMODB_TABLE_NAME", bundleCapacityTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var passGeneratePostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.passGeneratePostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.passGeneratePostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.passGeneratePostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.passGeneratePostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.passGeneratePostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.passGeneratePostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.passGeneratePostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.passGeneratePostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.passGeneratePostLambdaCustomAuthorizer)
                        .environment(passGeneratePostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(passGeneratePostApiLambda);
        this.passGeneratePostLambdaProps = passGeneratePostApiLambda.apiProps;
        this.passGeneratePostLambda = passGeneratePostApiLambda.ingestLambda;
        this.passGeneratePostLambdaLogGroup = passGeneratePostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.passGeneratePostLambdaProps);
        passesTable.grant(this.passGeneratePostLambda, "dynamodb:PutItem");
        // Generating a pass spends one of the issuer's tokens: read the bundle, then record the spend.
        bundlesTable.grant(this.passGeneratePostLambda, "dynamodb:Query", "dynamodb:GetItem", "dynamodb:UpdateItem");
        SubHashSaltHelper.grantSaltAccess(this.passGeneratePostLambda, region, account, props.envName());
        EmailHashSecretHelper.grantEmailHashSecretAccess(this.passGeneratePostLambda, region, account, props.envName());
        // passGeneratePost marks a family affiliate, so it reads the family affiliate list
        FamilyAffiliateEmailsHelper.grantFamilyAffiliateEmailsAccess(
                this.passGeneratePostLambda, region, account, props.envName());
        this.passGeneratePostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        infof(
                "Created Pass Generate POST Lambda %s",
                this.passGeneratePostLambda.getNode().getId());

        // ============================================================================
        // Pass My Passes GET Lambda (JWT auth - list user's generated passes)
        // ============================================================================
        var passMyPassesGetLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var passMyPassesGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.passMyPassesGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.passMyPassesGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.passMyPassesGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.passMyPassesGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.passMyPassesGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.passMyPassesGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.passMyPassesGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.passMyPassesGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.passMyPassesGetLambdaCustomAuthorizer)
                        .environment(passMyPassesGetLambdaEnv)
                        .build());
        healthCheckedFunctions.add(passMyPassesGetApiLambda);
        this.passMyPassesGetLambdaProps = passMyPassesGetApiLambda.apiProps;
        this.passMyPassesGetLambda = passMyPassesGetApiLambda.ingestLambda;
        this.passMyPassesGetLambdaLogGroup = passMyPassesGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.passMyPassesGetLambdaProps);
        // Listing a user's own passes queries issuedBy-index. The index needs its own grant: an
        // imported table's ARN does not cover it. Each pass's figures item is read by key in a batch.
        passesTable.grant(this.passMyPassesGetLambda, "dynamodb:Query", "dynamodb:BatchGetItem");
        grantTableIndexActions(passesTable, this.passMyPassesGetLambda, "issuedBy-index", "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.passMyPassesGetLambda, region, account, props.envName());
        this.passMyPassesGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        infof(
                "Created Pass My Passes GET Lambda %s",
                this.passMyPassesGetLambda.getNode().getId());

        // ============================================================================
        // Account Activity GET Lambda (JWT auth - the caller's own sign-ins and account actions)
        // ============================================================================
        ITable accountActivityTable = Table.fromTableName(
                this,
                "ImportedAccountActivityTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.accountActivityTableName);
        var accountActivityGetLambdaEnv = new PopulatedMap<String, String>()
                .with("ACCOUNT_ACTIVITY_DYNAMODB_TABLE_NAME", accountActivityTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var accountActivityGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.accountActivityGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.accountActivityGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.accountActivityGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.accountActivityGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .accountActivityGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.accountActivityGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.accountActivityGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.accountActivityGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.accountActivityGetLambdaCustomAuthorizer)
                        .environment(accountActivityGetLambdaEnv)
                        .build());
        healthCheckedFunctions.add(accountActivityGetApiLambda);
        this.accountActivityGetLambdaProps = accountActivityGetApiLambda.apiProps;
        this.accountActivityGetLambda = accountActivityGetApiLambda.ingestLambda;
        this.accountActivityGetLambdaLogGroup = accountActivityGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.accountActivityGetLambdaProps);
        // Reads the caller's own partition only: a Query, never a Scan.
        accountActivityTable.grant(this.accountActivityGetLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.accountActivityGetLambda, region, account, props.envName());
        infof(
                "Created Account Activity GET Lambda %s",
                this.accountActivityGetLambda.getNode().getId());

        // ============================================================================
        // Commission Mine GET Lambda (JWT auth - the referrer's own commission totals)
        // ============================================================================
        var commissionMineGetLambdaEnv = new PopulatedMap<String, String>()
                .with("COMMISSIONS_DYNAMODB_TABLE_NAME", commissionsTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var commissionMineGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.commissionMineGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.commissionMineGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.commissionMineGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.commissionMineGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.commissionMineGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.commissionMineGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.commissionMineGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.commissionMineGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.commissionMineGetLambdaCustomAuthorizer)
                        .environment(commissionMineGetLambdaEnv)
                        .build());
        healthCheckedFunctions.add(commissionMineGetApiLambda);
        this.commissionMineGetLambdaProps = commissionMineGetApiLambda.apiProps;
        this.commissionMineGetLambda = commissionMineGetApiLambda.ingestLambda;
        this.commissionMineGetLambdaLogGroup = commissionMineGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.commissionMineGetLambdaProps);
        // One Query on the commissions table key; hashing the caller's sub needs the salt.
        commissionsTable.grant(this.commissionMineGetLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.commissionMineGetLambda, region, account, props.envName());
        infof(
                "Created Commission Mine GET Lambda %s",
                this.commissionMineGetLambda.getNode().getId());

        // ============================================================================
        // Pass Delete POST Lambda (JWT auth - delete the user's own generated passes)
        // ============================================================================
        var passDeletePostLambdaEnv = new PopulatedMap<String, String>()
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var passDeletePostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.passDeletePostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.passDeletePostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.passDeletePostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.passDeletePostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.passDeletePostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.passDeletePostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.passDeletePostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.passDeletePostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.passDeletePostLambdaCustomAuthorizer)
                        .environment(passDeletePostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(passDeletePostApiLambda);
        this.passDeletePostLambdaProps = passDeletePostApiLambda.apiProps;
        this.passDeletePostLambda = passDeletePostApiLambda.ingestLambda;
        this.passDeletePostLambdaLogGroup = passDeletePostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.passDeletePostLambdaProps);
        // Deleting a pass is one conditional update by key, and a failed condition reads the pass
        // to tell an already deleted pass from a missing one.
        passesTable.grant(this.passDeletePostLambda, "dynamodb:UpdateItem", "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.passDeletePostLambda, region, account, props.envName());
        infof(
                "Created Pass Delete POST Lambda %s",
                this.passDeletePostLambda.getNode().getId());

        // ============================================================================
        // Bundle Capacity Reconciliation Lambda (EventBridge scheduled, every 5 minutes)
        // ============================================================================
        var reconcileLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("BUNDLE_CAPACITY_DYNAMODB_TABLE_NAME", bundleCapacityTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var reconcileLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().account.bundleCapacityReconcileLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.bundleCapacityReconcileLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.bundleCapacityReconcileLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.bundleCapacityReconcileLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.bundleCapacityReconcileProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.minutes(5))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(reconcileLambdaEnv)
                        .build());
        healthCheckedFunctions.add(reconcileLambda);
        this.bundleCapacityReconcileLambda = reconcileLambda.ingestLambda;
        this.bundleCapacityReconcileLambdaLogGroup = reconcileLambda.logGroup;
        // Reconciliation counts live allocations of each capped bundle through bundleId-expiry-index.
        bundlesTable.grant(this.bundleCapacityReconcileLambda, "dynamodb:Query");
        grantTableIndexActions(
                bundlesTable, this.bundleCapacityReconcileLambda, "bundleId-expiry-index", "dynamodb:Query");
        bundleCapacityTable.grant(this.bundleCapacityReconcileLambda, "dynamodb:PutItem");
        this.bundleCapacityReconcileLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());

        // EventBridge Rule: trigger reconciliation every hour
        this.bundleCapacityReconcileSchedule = Rule.Builder.create(
                        this, props.sharedNames().account.bundleCapacityReconcileLambdaFunctionName + "-Schedule")
                .ruleName(props.sharedNames().account.bundleCapacityReconcileLambdaFunctionName + "-schedule")
                .description("Reconcile bundle capacity counters every hour")
                .schedule(Schedule.rate(Duration.hours(1)))
                .targets(List.of(LambdaFunction.Builder.create(this.bundleCapacityReconcileLambda)
                        .build()))
                .build();
        infof(
                "Created Bundle Capacity Reconciliation Lambda %s with hourly schedule",
                this.bundleCapacityReconcileLambda.getNode().getId());

        // ============================================================================
        // Commission Release Lambda (EventBridge scheduled, once a day)
        // ============================================================================
        var commissionReleaseLambdaEnv = new PopulatedMap<String, String>()
                .with("COMMISSIONS_DYNAMODB_TABLE_NAME", commissionsTable.getTableName())
                .with("SUBSCRIPTIONS_DYNAMODB_TABLE_NAME", subscriptionsTable.getTableName())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var commissionReleaseLambdaConstruct = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().account.commissionReleaseLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.commissionReleaseLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.commissionReleaseLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.commissionReleaseLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.commissionReleaseProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.minutes(5))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(commissionReleaseLambdaEnv)
                        .build());
        healthCheckedFunctions.add(commissionReleaseLambdaConstruct);
        this.commissionReleaseLambda = commissionReleaseLambdaConstruct.ingestLambda;
        this.commissionReleaseLambdaLogGroup = commissionReleaseLambdaConstruct.logGroup;
        commissionsTable.grant(
                this.commissionReleaseLambda,
                "dynamodb:GetItem",
                "dynamodb:Query",
                "dynamodb:PutItem",
                "dynamodb:UpdateItem",
                "dynamodb:DeleteItem",
                "dynamodb:ConditionCheckItem");
        subscriptionsTable.grant(this.commissionReleaseLambda, "dynamodb:GetItem");
        bundlesTable.grant(this.commissionReleaseLambda, "dynamodb:Query");
        passesTable.grant(this.commissionReleaseLambda, "dynamodb:GetItem");

        this.commissionReleaseSchedule = Rule.Builder.create(
                        this, props.sharedNames().account.commissionReleaseLambdaFunctionName + "-Schedule")
                .ruleName(props.sharedNames().account.commissionReleaseLambdaFunctionName + "-schedule")
                .description("Release held commission lines once a day")
                .schedule(Schedule.cron(
                        CronOptions.builder().minute("15").hour("3").build()))
                .targets(List.of(LambdaFunction.Builder.create(this.commissionReleaseLambda)
                        .build()))
                .build();
        infof(
                "Created Commission Release Lambda %s with daily schedule",
                this.commissionReleaseLambda.getNode().getId());

        // ============================================================================
        // Commission Credit Payout Lambda (EventBridge scheduled, monthly)
        // ============================================================================
        var commissionCreditPayoutLambdaEnv = new PopulatedMap<String, String>()
                .with("COMMISSIONS_DYNAMODB_TABLE_NAME", commissionsTable.getTableName())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                commissionCreditPayoutLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        withStripeSecretArns(commissionCreditPayoutLambdaEnv, props);
        var commissionCreditPayoutLambdaConstruct = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().account.commissionCreditPayoutLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.commissionCreditPayoutLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.commissionCreditPayoutLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.commissionCreditPayoutLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.commissionCreditPayoutProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.minutes(5))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(commissionCreditPayoutLambdaEnv)
                        .build());
        healthCheckedFunctions.add(commissionCreditPayoutLambdaConstruct);
        this.commissionCreditPayoutLambda = commissionCreditPayoutLambdaConstruct.ingestLambda;
        this.commissionCreditPayoutLambdaLogGroup = commissionCreditPayoutLambdaConstruct.logGroup;
        commissionsTable.grant(
                this.commissionCreditPayoutLambda,
                "dynamodb:GetItem",
                "dynamodb:Query",
                "dynamodb:UpdateItem",
                "dynamodb:DeleteItem");
        bundlesTable.grant(this.commissionCreditPayoutLambda, "dynamodb:Query");
        grantStripeSecrets(this.commissionCreditPayoutLambda, props);

        this.commissionCreditPayoutSchedule = Rule.Builder.create(
                        this, props.sharedNames().account.commissionCreditPayoutLambdaFunctionName + "-Schedule")
                .ruleName(props.sharedNames().account.commissionCreditPayoutLambdaFunctionName + "-schedule")
                .description(
                        "Pay payable commission credit lines onto Stripe customer balances on the 1st of each month")
                .schedule(Schedule.cron(
                        CronOptions.builder().minute("15").hour("4").day("1").build()))
                .targets(List.of(LambdaFunction.Builder.create(this.commissionCreditPayoutLambda)
                        .build()))
                .build();
        infof(
                "Created Commission Credit Payout Lambda %s with monthly schedule",
                this.commissionCreditPayoutLambda.getNode().getId());

        // ============================================================================
        // Commission Cash Payout Lambda (EventBridge scheduled, monthly, after the credit payout)
        // ============================================================================
        var commissionCashPayoutLambdaEnv = new PopulatedMap<String, String>()
                .with("COMMISSIONS_DYNAMODB_TABLE_NAME", commissionsTable.getTableName())
                .with("PASSES_DYNAMODB_TABLE_NAME", passesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        IntegrationCallAccess.addEnv(
                commissionCashPayoutLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        withStripeSecretArns(commissionCashPayoutLambdaEnv, props);
        var commissionCashPayoutLambdaConstruct = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().account.commissionCashPayoutLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.commissionCashPayoutLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.commissionCashPayoutLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.commissionCashPayoutLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.commissionCashPayoutProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.minutes(5))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(commissionCashPayoutLambdaEnv)
                        .build());
        healthCheckedFunctions.add(commissionCashPayoutLambdaConstruct);
        this.commissionCashPayoutLambda = commissionCashPayoutLambdaConstruct.ingestLambda;
        this.commissionCashPayoutLambdaLogGroup = commissionCashPayoutLambdaConstruct.logGroup;
        commissionsTable.grant(
                this.commissionCashPayoutLambda,
                "dynamodb:GetItem",
                "dynamodb:Query",
                "dynamodb:PutItem",
                "dynamodb:UpdateItem",
                "dynamodb:DeleteItem");
        passesTable.grant(this.commissionCashPayoutLambda, "dynamodb:GetItem", "dynamodb:UpdateItem");
        grantStripeSecrets(this.commissionCashPayoutLambda, props);

        this.commissionCashPayoutSchedule = Rule.Builder.create(
                        this, props.sharedNames().account.commissionCashPayoutLambdaFunctionName + "-Schedule")
                .ruleName(props.sharedNames().account.commissionCashPayoutLambdaFunctionName + "-schedule")
                .description("Transfer payable commission cash lines to affiliates' Stripe Connect accounts on the 1st"
                        + " of each month")
                .schedule(Schedule.cron(
                        CronOptions.builder().minute("15").hour("5").day("1").build()))
                .targets(List.of(LambdaFunction.Builder.create(this.commissionCashPayoutLambda)
                        .build()))
                .build();
        infof(
                "Created Commission Cash Payout Lambda %s with monthly schedule",
                this.commissionCashPayoutLambda.getNode().getId());

        // ============================================================================
        // Session Beacon POST Lambda (public, no auth)
        // ============================================================================
        var sessionBeaconPostLambdaEnv = new PopulatedMap<String, String>()
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var sessionBeaconPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.sessionBeaconPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.sessionBeaconPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.sessionBeaconPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.sessionBeaconPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.sessionBeaconPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.sessionBeaconPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.sessionBeaconPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.sessionBeaconPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.sessionBeaconPostLambdaCustomAuthorizer)
                        .environment(sessionBeaconPostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(sessionBeaconPostApiLambda);
        this.sessionBeaconPostLambdaProps = sessionBeaconPostApiLambda.apiProps;
        this.sessionBeaconPostLambda = sessionBeaconPostApiLambda.ingestLambda;
        this.sessionBeaconPostLambdaLogGroup = sessionBeaconPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.sessionBeaconPostLambdaProps);
        this.sessionBeaconPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        infof(
                "Created Session Beacon POST Lambda %s",
                this.sessionBeaconPostLambda.getNode().getId());

        // ============================================================================
        // Session Sign-Out POST Lambda (all-clients JWT auth, see ApiStack)
        // ============================================================================
        var sessionSignOutPostLambdaEnv = new PopulatedMap<String, String>()
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName())
                .with("SECURITY_STATE_DYNAMODB_TABLE_NAME", securityStateTable.getTableName())
                .with("DIYA_GL_ALLOWED_ORIGINS", props.booksAllowedOrigins());
        var sessionSignOutPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.sessionSignOutPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.sessionSignOutPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.sessionSignOutPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.sessionSignOutPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .sessionSignOutPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.sessionSignOutPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.sessionSignOutPostLambdaUrlPath)
                        .jwtAuthorizer(false)
                        .customAuthorizer(false)
                        .allClientsJwtAuthorizer(true)
                        .optionsPreflightRoute(true)
                        .environment(sessionSignOutPostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(sessionSignOutPostApiLambda);
        this.sessionSignOutPostLambdaProps = sessionSignOutPostApiLambda.apiProps;
        this.sessionSignOutPostLambda = sessionSignOutPostApiLambda.ingestLambda;
        this.sessionSignOutPostLambdaLogGroup = sessionSignOutPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.sessionSignOutPostLambdaProps);

        // Read the three app-client-id parameters IdentityStack writes, to map the caller's
        // verified client id to "submit", "books" or "mcp" (app/lib/appClientResolver.js).
        this.sessionSignOutPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadAppClientIdParameters")
                .effect(Effect.ALLOW)
                .actions(List.of("ssm:GetParameter"))
                .resources(List.of(
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/submit-app-client-id"
                                .formatted(region, account, props.envName()),
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/spreadsheets-diya-gl-app-client-id"
                                .formatted(region, account, props.envName()),
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/mcp-app-client-id"
                                .formatted(region, account, props.envName())))
                .build());

        // Read the session item to carry its sessionId onto the logout event, then delete it.
        securityStateTable.grant(this.sessionSignOutPostLambda, "dynamodb:GetItem", "dynamodb:DeleteItem");

        SubHashSaltHelper.grantSaltAccess(this.sessionSignOutPostLambda, region, account, props.envName());

        this.sessionSignOutPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());

        infof(
                "Created Session Sign-Out POST Lambda %s",
                this.sessionSignOutPostLambda.getNode().getId());

        // ============================================================================
        // Account Settings PUT Lambda (standard JWT auth)
        // ============================================================================
        var accountSettingsPutLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var accountSettingsPutApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.accountSettingsPutIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.accountSettingsPutIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.accountSettingsPutIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.accountSettingsPutIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .accountSettingsPutIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.accountSettingsPutLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.accountSettingsPutLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.accountSettingsPutLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.accountSettingsPutLambdaCustomAuthorizer)
                        .environment(accountSettingsPutLambdaEnv)
                        .build());
        healthCheckedFunctions.add(accountSettingsPutApiLambda);
        this.accountSettingsPutLambdaProps = accountSettingsPutApiLambda.apiProps;
        this.accountSettingsPutLambda = accountSettingsPutApiLambda.ingestLambda;
        this.accountSettingsPutLambdaLogGroup = accountSettingsPutApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.accountSettingsPutLambdaProps);

        // The handler creates the settings item once, changes each setting and the watch list in place,
        // and reads the account's bundles and the operator list to check the watch list activity.
        bundlesTable.grant(
                this.accountSettingsPutLambda,
                "dynamodb:GetItem",
                "dynamodb:PutItem",
                "dynamodb:UpdateItem",
                "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.accountSettingsPutLambda, region, account, props.envName());
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.accountSettingsPutLambda, region, account, props.envName());

        infof(
                "Created Account Settings PUT Lambda %s",
                this.accountSettingsPutLambda.getNode().getId());

        // ============================================================================
        // Spreadsheet downloads Lambda (standard JWT auth): the list on the account's settings item
        // ============================================================================
        var spreadsheetDownloadsLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var spreadsheetDownloadsApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.spreadsheetDownloadsIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.spreadsheetDownloadsIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.spreadsheetDownloadsIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.spreadsheetDownloadsIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .spreadsheetDownloadsIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.spreadsheetDownloadsLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.spreadsheetDownloadsLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.spreadsheetDownloadsLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.spreadsheetDownloadsLambdaCustomAuthorizer)
                        .environment(spreadsheetDownloadsLambdaEnv)
                        .build());
        healthCheckedFunctions.add(spreadsheetDownloadsApiLambda);
        this.spreadsheetDownloadsLambdaProps = spreadsheetDownloadsApiLambda.apiProps;
        this.spreadsheetDownloadsLambda = spreadsheetDownloadsApiLambda.ingestLambda;
        this.spreadsheetDownloadsLambdaLogGroup = spreadsheetDownloadsApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.spreadsheetDownloadsLambdaProps);
        // Adding and deleting a download are further routes on the same Lambda.
        this.lambdaFunctionProps.add(ApiLambdaProps.builder()
                .from(this.spreadsheetDownloadsLambdaProps)
                .httpMethod(HttpMethod.POST)
                .urlPath(props.sharedNames().account.spreadsheetDownloadsLambdaUrlPath)
                .build());
        this.lambdaFunctionProps.add(ApiLambdaProps.builder()
                .from(this.spreadsheetDownloadsLambdaProps)
                .httpMethod(HttpMethod.DELETE)
                .urlPath(props.sharedNames().account.spreadsheetDownloadsDeleteUrlPath)
                .build());
        // The handler creates the settings item once, sets and removes one download on it, and reads the
        // account's bundles and the operator list to check the download-spreadsheets activity.
        bundlesTable.grant(
                this.spreadsheetDownloadsLambda,
                "dynamodb:GetItem",
                "dynamodb:PutItem",
                "dynamodb:UpdateItem",
                "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.spreadsheetDownloadsLambda, region, account, props.envName());
        OperatorEmailsHelper.grantOperatorEmailsAccess(
                this.spreadsheetDownloadsLambda, region, account, props.envName());

        // ============================================================================
        // Due list Lambdas (standard JWT auth): the account's businesses and the rows due for them
        // ============================================================================
        ITable dueListTable = Table.fromTableName(
                this,
                "ImportedDueListTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.dueListTableName);
        // A settings write mirrors the watch list as watched businesses on the due list: it reads the
        // account's items, adds and removes businesses on the account's count, and removes what the
        // account saw of a company it no longer watches.
        this.accountSettingsPutLambda.addEnvironment("DUE_LIST_DYNAMODB_TABLE_NAME", dueListTable.getTableName());
        dueListTable.grant(
                this.accountSettingsPutLambda,
                "dynamodb:Query",
                "dynamodb:GetItem",
                "dynamodb:PutItem",
                "dynamodb:UpdateItem",
                "dynamodb:DeleteItem",
                "dynamodb:BatchWriteItem");
        var dueListGetLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("DUE_LIST_DYNAMODB_TABLE_NAME", dueListTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var dueListGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.dueListGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.dueListGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.dueListGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.dueListGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.dueListGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.dueListGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.dueListGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.dueListGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.dueListGetLambdaCustomAuthorizer)
                        .environment(dueListGetLambdaEnv)
                        .build());
        healthCheckedFunctions.add(dueListGetApiLambda);
        this.dueListGetLambdaProps = dueListGetApiLambda.apiProps;
        this.dueListGetLambda = dueListGetApiLambda.ingestLambda;
        this.dueListGetLambdaLogGroup = dueListGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.dueListGetLambdaProps);
        // Each route reads the account's bundles and the operator list to check the due list activity.
        bundlesTable.grant(this.dueListGetLambda, "dynamodb:Query", "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.dueListGetLambda, region, account, props.envName());
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.dueListGetLambda, region, account, props.envName());
        dueListTable.grant(this.dueListGetLambda, "dynamodb:Query");

        var dueListBusinessPutLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("DUE_LIST_DYNAMODB_TABLE_NAME", dueListTable.getTableName())
                .with("SECURITY_STATE_DYNAMODB_TABLE_NAME", securityStateTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        withCompaniesHouseKey(dueListBusinessPutLambdaEnv, props);
        // The business check reads the company number through companiesHouseApi.js, which records the
        // calls it sends, so this Lambda carries the integration calls table as every such Lambda does.
        IntegrationCallAccess.addEnv(
                dueListBusinessPutLambdaEnv,
                props.sharedNames().data.integrationCallsTableName,
                props.deploymentName());
        var dueListBusinessPutApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.dueListBusinessPutIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.dueListBusinessPutIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.dueListBusinessPutIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.dueListBusinessPutIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .dueListBusinessPutIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.dueListBusinessPutLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.dueListBusinessPutLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.dueListBusinessPutLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.dueListBusinessPutLambdaCustomAuthorizer)
                        .environment(dueListBusinessPutLambdaEnv)
                        .build());
        healthCheckedFunctions.add(dueListBusinessPutApiLambda);
        this.dueListBusinessPutLambdaProps = dueListBusinessPutApiLambda.apiProps;
        this.dueListBusinessPutLambda = dueListBusinessPutApiLambda.ingestLambda;
        this.dueListBusinessPutLambdaLogGroup = dueListBusinessPutApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.dueListBusinessPutLambdaProps);
        // Each route reads the account's bundles and the operator list to check the due list activity.
        bundlesTable.grant(this.dueListBusinessPutLambda, "dynamodb:Query", "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.dueListBusinessPutLambda, region, account, props.envName());
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.dueListBusinessPutLambda, region, account, props.envName());
        // Removing a business deletes its rows on the same Lambda: a further route, no further function.
        this.lambdaFunctionProps.add(ApiLambdaProps.builder()
                .from(this.dueListBusinessPutLambdaProps)
                .httpMethod(HttpMethod.DELETE)
                .urlPath(props.sharedNames().account.dueListBusinessDeleteUrlPath)
                .build());
        // A new business is reserved on the account's count (UpdateItem, with GetItem and Query to count
        // again) and put on a condition; a removal deletes the business, then its rows in batches.
        dueListTable.grant(
                this.dueListBusinessPutLambda,
                "dynamodb:Query",
                "dynamodb:GetItem",
                "dynamodb:PutItem",
                "dynamodb:UpdateItem",
                "dynamodb:DeleteItem",
                "dynamodb:BatchWriteItem");
        // A company added is read from Companies House at once, under the shared stop of a 429.
        grantCompaniesHouseKey(this.dueListBusinessPutLambda, props);
        securityStateTable.grant(this.dueListBusinessPutLambda, "dynamodb:GetItem", "dynamodb:PutItem");

        var dueListRowsPostLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("DUE_LIST_DYNAMODB_TABLE_NAME", dueListTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var dueListRowsPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.dueListRowsPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.dueListRowsPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.dueListRowsPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.dueListRowsPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.dueListRowsPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.dueListRowsPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.dueListRowsPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.dueListRowsPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.dueListRowsPostLambdaCustomAuthorizer)
                        .environment(dueListRowsPostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(dueListRowsPostApiLambda);
        this.dueListRowsPostLambdaProps = dueListRowsPostApiLambda.apiProps;
        this.dueListRowsPostLambda = dueListRowsPostApiLambda.ingestLambda;
        this.dueListRowsPostLambdaLogGroup = dueListRowsPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.dueListRowsPostLambdaProps);
        // Each route reads the account's bundles and the operator list to check the due list activity.
        bundlesTable.grant(this.dueListRowsPostLambda, "dynamodb:Query", "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.dueListRowsPostLambda, region, account, props.envName());
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.dueListRowsPostLambda, region, account, props.envName());
        // A rows write reserves its rows on the account's count, writes them in batches, sets the
        // business's read time on a condition, and takes rows back out if the business went meanwhile.
        dueListTable.grant(
                this.dueListRowsPostLambda,
                "dynamodb:Query",
                "dynamodb:GetItem",
                "dynamodb:PutItem",
                "dynamodb:UpdateItem",
                "dynamodb:DeleteItem",
                "dynamodb:BatchWriteItem");
        var dueListUserRowPutLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("DUE_LIST_DYNAMODB_TABLE_NAME", dueListTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var dueListUserRowPutApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.dueListUserRowPutIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.dueListUserRowPutIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.dueListUserRowPutIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.dueListUserRowPutIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.dueListUserRowPutIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.dueListUserRowPutLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.dueListUserRowPutLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.dueListUserRowPutLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.dueListUserRowPutLambdaCustomAuthorizer)
                        .environment(dueListUserRowPutLambdaEnv)
                        .build());
        healthCheckedFunctions.add(dueListUserRowPutApiLambda);
        this.dueListUserRowPutLambdaProps = dueListUserRowPutApiLambda.apiProps;
        this.dueListUserRowPutLambda = dueListUserRowPutApiLambda.ingestLambda;
        this.dueListUserRowPutLambdaLogGroup = dueListUserRowPutApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.dueListUserRowPutLambdaProps);
        // Removing an entered row is a further route on the same Lambda.
        this.lambdaFunctionProps.add(ApiLambdaProps.builder()
                .from(this.dueListUserRowPutLambdaProps)
                .httpMethod(HttpMethod.DELETE)
                .urlPath(props.sharedNames().account.dueListUserRowDeleteUrlPath)
                .build());
        bundlesTable.grant(this.dueListUserRowPutLambda, "dynamodb:Query", "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.dueListUserRowPutLambda, region, account, props.envName());
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.dueListUserRowPutLambda, region, account, props.envName());
        // An entered row is written as the rows route writes; marking a row as done updates it.
        dueListTable.grant(
                this.dueListUserRowPutLambda,
                "dynamodb:Query",
                "dynamodb:GetItem",
                "dynamodb:PutItem",
                "dynamodb:UpdateItem",
                "dynamodb:DeleteItem",
                "dynamodb:BatchWriteItem");

        // ============================================================================
        // Due list calendar feed: POST and DELETE make and end the secret address (JWT auth);
        // GET answers the feed at that address with no sign-in
        // ============================================================================
        var dueListCalendarFeedPostLambdaEnv = new PopulatedMap<String, String>()
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("DUE_LIST_DYNAMODB_TABLE_NAME", dueListTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        var dueListCalendarFeedPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.dueListCalendarFeedPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.dueListCalendarFeedPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.dueListCalendarFeedPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.dueListCalendarFeedPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .dueListCalendarFeedPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.dueListCalendarFeedPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.dueListCalendarFeedPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.dueListCalendarFeedPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.dueListCalendarFeedPostLambdaCustomAuthorizer)
                        .environment(dueListCalendarFeedPostLambdaEnv)
                        .build());
        healthCheckedFunctions.add(dueListCalendarFeedPostApiLambda);
        this.dueListCalendarFeedPostLambdaProps = dueListCalendarFeedPostApiLambda.apiProps;
        this.dueListCalendarFeedPostLambda = dueListCalendarFeedPostApiLambda.ingestLambda;
        this.dueListCalendarFeedPostLambdaLogGroup = dueListCalendarFeedPostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.dueListCalendarFeedPostLambdaProps);
        // Ending the feed is a further route on the same Lambda.
        this.lambdaFunctionProps.add(ApiLambdaProps.builder()
                .from(this.dueListCalendarFeedPostLambdaProps)
                .httpMethod(HttpMethod.DELETE)
                .urlPath(props.sharedNames().account.dueListCalendarFeedDeleteUrlPath)
                .build());
        bundlesTable.grant(this.dueListCalendarFeedPostLambda, "dynamodb:Query", "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.dueListCalendarFeedPostLambda, region, account, props.envName());
        OperatorEmailsHelper.grantOperatorEmailsAccess(
                this.dueListCalendarFeedPostLambda, region, account, props.envName());
        dueListTable.grant(this.dueListCalendarFeedPostLambda, "dynamodb:Query", "dynamodb:BatchWriteItem");

        var dueListCalendarGetLambdaEnv = new PopulatedMap<String, String>()
                .with("DUE_LIST_DYNAMODB_TABLE_NAME", dueListTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        if (props.baseUrl() != null && !props.baseUrl().isBlank()) {
            dueListCalendarGetLambdaEnv.with("DIY_SUBMIT_BASE_URL", props.baseUrl());
        }
        var dueListCalendarGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().account.dueListCalendarGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.dueListCalendarGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.dueListCalendarGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.dueListCalendarGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .account
                                .dueListCalendarGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().account.dueListCalendarGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().account.dueListCalendarGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().account.dueListCalendarGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().account.dueListCalendarGetLambdaCustomAuthorizer)
                        .environment(dueListCalendarGetLambdaEnv)
                        .build());
        healthCheckedFunctions.add(dueListCalendarGetApiLambda);
        this.dueListCalendarGetLambdaProps = dueListCalendarGetApiLambda.apiProps;
        this.dueListCalendarGetLambda = dueListCalendarGetApiLambda.ingestLambda;
        this.dueListCalendarGetLambdaLogGroup = dueListCalendarGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.dueListCalendarGetLambdaProps);
        SubHashSaltHelper.grantSaltAccess(this.dueListCalendarGetLambda, region, account, props.envName());
        // The feed reads the token's lookup and the account's rows, and writes nothing.
        dueListTable.grant(this.dueListCalendarGetLambda, "dynamodb:Query", "dynamodb:GetItem");

        // ============================================================================
        // Due list refresh Lambda (EventBridge scheduled, every hour)
        // ============================================================================
        var dueListRefreshLambdaEnv = new PopulatedMap<String, String>()
                .with("DUE_LIST_DYNAMODB_TABLE_NAME", dueListTable.getTableName())
                .with("SECURITY_STATE_DYNAMODB_TABLE_NAME", securityStateTable.getTableName())
                .with("ENVIRONMENT_NAME", props.envName());
        withCompaniesHouseKey(dueListRefreshLambdaEnv, props);
        IntegrationCallAccess.addEnv(
                dueListRefreshLambdaEnv, props.sharedNames().data.integrationCallsTableName, props.deploymentName());
        var dueListRefreshLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().account.dueListRefreshLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.dueListRefreshLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.dueListRefreshLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.dueListRefreshLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.dueListRefreshProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.minutes(15))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(dueListRefreshLambdaEnv)
                        .build());
        healthCheckedFunctions.add(dueListRefreshLambda);
        this.dueListRefreshLambda = dueListRefreshLambda.ingestLambda;
        this.dueListRefreshLambdaLogGroup = dueListRefreshLambda.logGroup;
        // The job finds its businesses through the job index, which a table grant alone does not
        // reach, and writes each account's rows as the rows route does.
        dueListTable.grant(
                this.dueListRefreshLambda,
                "dynamodb:Query",
                "dynamodb:GetItem",
                "dynamodb:PutItem",
                "dynamodb:UpdateItem",
                "dynamodb:DeleteItem",
                "dynamodb:BatchWriteItem");
        grantTableIndexActions(dueListTable, this.dueListRefreshLambda, "job-jobOn-index", "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.dueListRefreshLambda, region, account, props.envName());
        grantCompaniesHouseKey(this.dueListRefreshLambda, props);
        securityStateTable.grant(this.dueListRefreshLambda, "dynamodb:GetItem", "dynamodb:PutItem");
        this.dueListRefreshSchedule = Rule.Builder.create(
                        this, props.sharedNames().account.dueListRefreshLambdaFunctionName + "-Schedule")
                .ruleName(props.sharedNames().account.dueListRefreshLambdaFunctionName + "-schedule")
                .description("Read the due list's companies from Companies House every hour")
                .schedule(Schedule.rate(Duration.hours(1)))
                .targets(List.of(
                        LambdaFunction.Builder.create(this.dueListRefreshLambda).build()))
                .build();

        // ============================================================================
        // Due list reminders Lambda (EventBridge scheduled, daily at 06:00 UTC)
        // ============================================================================
        var dueListRemindersLambdaEnv = new PopulatedMap<String, String>()
                .with("DUE_LIST_DYNAMODB_TABLE_NAME", dueListTable.getTableName())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var dueListRemindersLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().account.dueListRemindersLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.dueListRemindersLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.dueListRemindersLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.dueListRemindersLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.dueListRemindersProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.minutes(15))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(dueListRemindersLambdaEnv)
                        .build());
        healthCheckedFunctions.add(dueListRemindersLambda);
        this.dueListRemindersLambda = dueListRemindersLambda.ingestLambda;
        this.dueListRemindersLambdaLogGroup = dueListRemindersLambda.logGroup;
        // The job finds its rows and the watch alerts the refresh kept through the job index, reads
        // each account's businesses for their labels, moves each row's reminder on, removes each
        // alert it sent, reads each account's settings and asks for its emails.
        dueListTable.grant(this.dueListRemindersLambda, "dynamodb:Query", "dynamodb:UpdateItem", "dynamodb:DeleteItem");
        grantTableIndexActions(dueListTable, this.dueListRemindersLambda, "job-jobOn-index", "dynamodb:Query");
        bundlesTable.grant(this.dueListRemindersLambda, "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.dueListRemindersLambda, region, account, props.envName());
        this.dueListRemindersLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        this.dueListRemindersSchedule = Rule.Builder.create(
                        this, props.sharedNames().account.dueListRemindersLambdaFunctionName + "-Schedule")
                .ruleName(props.sharedNames().account.dueListRemindersLambdaFunctionName + "-schedule")
                .description("Send the due list's reminder and watch alert emails once a day")
                .schedule(Schedule.cron(
                        CronOptions.builder().minute("0").hour("6").build()))
                .targets(List.of(LambdaFunction.Builder.create(this.dueListRemindersLambda)
                        .build()))
                .build();

        // ============================================================================
        // Month-end alerts Lambda (EventBridge scheduled, daily at 07:00 UTC)
        // ============================================================================
        String diyaGlBucketArn = "arn:aws:s3:::" + props.sharedNames().data.diyaGlBucketName;
        var monthEndAlertsLambdaEnv = new PopulatedMap<String, String>()
                .with("DUE_LIST_DYNAMODB_TABLE_NAME", dueListTable.getTableName())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("DIYA_GL_BUCKET_NAME", props.sharedNames().data.diyaGlBucketName)
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        var monthEndAlertsLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().account.monthEndAlertsLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().account.monthEndAlertsLambdaFunctionName)
                        .ingestHandler(props.sharedNames().account.monthEndAlertsLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().account.monthEndAlertsLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().account.monthEndAlertsProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.minutes(15))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(monthEndAlertsLambdaEnv)
                        .build());
        healthCheckedFunctions.add(monthEndAlertsLambda);
        this.monthEndAlertsLambda = monthEndAlertsLambda.ingestLambda;
        this.monthEndAlertsLambdaLogGroup = monthEndAlertsLambda.logGroup;
        // The job finds the accounts due a check through the job index, moves each check on or takes
        // it off, reads each account's settings, lists and reads its saved books, and asks for its email.
        dueListTable.grant(this.monthEndAlertsLambda, "dynamodb:Query", "dynamodb:UpdateItem", "dynamodb:DeleteItem");
        grantTableIndexActions(dueListTable, this.monthEndAlertsLambda, "job-jobOn-index", "dynamodb:Query");
        bundlesTable.grant(this.monthEndAlertsLambda, "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.monthEndAlertsLambda, region, account, props.envName());
        this.monthEndAlertsLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        this.monthEndAlertsLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(diyaGlBucketArn + "/users/*/books/*"))
                .build());
        this.monthEndAlertsLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        this.monthEndAlertsSchedule = Rule.Builder.create(
                        this, props.sharedNames().account.monthEndAlertsLambdaFunctionName + "-Schedule")
                .ruleName(props.sharedNames().account.monthEndAlertsLambdaFunctionName + "-schedule")
                .description("Check the saved DIYA-GL books of each account due a month-end check, once a day")
                .schedule(Schedule.cron(
                        CronOptions.builder().minute("0").hour("7").build()))
                .targets(List.of(
                        LambdaFunction.Builder.create(this.monthEndAlertsLambda).build()))
                .build();

        infof(
                "Created the due list Lambdas %s, %s and %s",
                this.dueListGetLambda.getNode().getId(),
                this.dueListBusinessPutLambda.getNode().getId(),
                this.dueListRowsPostLambda.getNode().getId());

        FphCheckAccess.wireSenders(this, props.sharedNames().hmrc.hmrcFphCheckQueueName, Set.of());

        Lambda.appStackErrorsAlarm(
                this, props.envName(), props.resourceNamePrefix(), "account", healthCheckedFunctions);

        cfnOutput(this, "GetBundlesLambdaArn", this.bundleGetLambda.getFunctionArn());
        cfnOutput(this, "RequestBundlesLambdaArn", this.bundlePostLambda.getFunctionArn());
        cfnOutput(this, "BundleDeleteLambdaArn", this.bundleDeleteLambda.getFunctionArn());
        cfnOutput(this, "PassGetLambdaArn", this.passGetLambda.getFunctionArn());
        cfnOutput(this, "PassPostLambdaArn", this.passPostLambda.getFunctionArn());
        cfnOutput(this, "PassAdminPostLambdaArn", this.passAdminPostLambda.getFunctionArn());
        cfnOutput(this, "PassReleasePostLambdaArn", this.passReleasePostLambda.getFunctionArn());
        cfnOutput(this, "AffiliatePostLambdaArn", this.affiliatePostLambda.getFunctionArn());
        cfnOutput(this, "AffiliateGetLambdaArn", this.affiliateGetLambda.getFunctionArn());
        cfnOutput(this, "AffiliateApplicationPostLambdaArn", this.affiliateApplicationPostLambda.getFunctionArn());
        cfnOutput(this, "AffiliateApplicationGetLambdaArn", this.affiliateApplicationGetLambda.getFunctionArn());
        cfnOutput(this, "PassHeldGetLambdaArn", this.passHeldGetLambda.getFunctionArn());
        cfnOutput(this, "PassCampaignGetLambdaArn", this.passCampaignGetLambda.getFunctionArn());
        cfnOutput(this, "PassGeneratePostLambdaArn", this.passGeneratePostLambda.getFunctionArn());
        cfnOutput(this, "CommissionMineGetLambdaArn", this.commissionMineGetLambda.getFunctionArn());
        cfnOutput(this, "PassMyPassesGetLambdaArn", this.passMyPassesGetLambda.getFunctionArn());
        cfnOutput(this, "AccountActivityGetLambdaArn", this.accountActivityGetLambda.getFunctionArn());
        cfnOutput(this, "PassDeletePostLambdaArn", this.passDeletePostLambda.getFunctionArn());
        cfnOutput(this, "BundleCapacityReconcileLambdaArn", this.bundleCapacityReconcileLambda.getFunctionArn());
        cfnOutput(this, "SessionBeaconPostLambdaArn", this.sessionBeaconPostLambda.getFunctionArn());
        cfnOutput(this, "SessionSignOutPostLambdaArn", this.sessionSignOutPostLambda.getFunctionArn());
        cfnOutput(this, "MonthEndAlertsLambdaArn", this.monthEndAlertsLambda.getFunctionArn());
        cfnOutput(this, "AccountSettingsPutLambdaArn", this.accountSettingsPutLambda.getFunctionArn());

        infof(
                "AccountStack %s created successfully for %s",
                this.getNode().getId(), props.sharedNames().dashedDeploymentDomainName);
    }

    private static void withCompaniesHouseKey(PopulatedMap<String, String> environment, AccountStackProps props) {
        if (props.companiesHouseBaseUri() != null
                && !props.companiesHouseBaseUri().isBlank()) {
            environment.with("COMPANIES_HOUSE_BASE_URI", props.companiesHouseBaseUri());
        }
        if (props.companiesHouseApiKeyArn() != null
                && !props.companiesHouseApiKeyArn().isBlank()) {
            environment.with("COMPANIES_HOUSE_API_KEY_ARN", props.companiesHouseApiKeyArn());
        }
    }

    private static void grantCompaniesHouseKey(Function function, AccountStackProps props) {
        var secretArn = props.companiesHouseApiKeyArn();
        if (secretArn == null || secretArn.isBlank()) return;
        var withWildcard = secretArn.endsWith("-*") ? secretArn : secretArn + "-*";
        function.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("secretsmanager:GetSecretValue"))
                .resources(List.of(withWildcard))
                .build());
    }

    private static void withStripeSecretArns(PopulatedMap<String, String> environment, AccountStackProps props) {
        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            environment.with("STRIPE_SECRET_KEY_ARN", props.stripeSecretKeyArn());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            environment.with("STRIPE_TEST_SECRET_KEY_ARN", props.stripeTestSecretKeyArn());
        }
    }

    private static void grantStripeSecrets(Function function, AccountStackProps props) {
        for (var secretArn : List.of(props.stripeSecretKeyArn(), props.stripeTestSecretKeyArn())) {
            if (secretArn == null || secretArn.isBlank()) continue;
            var withWildcard = secretArn.endsWith("*") ? secretArn : secretArn + "-*";
            function.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(withWildcard))
                    .build());
        }
    }
}
