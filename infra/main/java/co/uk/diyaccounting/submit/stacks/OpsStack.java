/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability OPS-119 Provision the Ops stack
// - **Use when:** the operational Lambdas, alert topic or health canary backing deployment sweeps need synthesizing.
// - **Does:** OpsStack creates the operational Lambdas and the SNS alert topic and health canary backing deployment sweeps, user-management and health-check tasks.
// - **Run:** `npm run cdk:synth-environment`
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/OpsStack.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/OpsStack.java, infra/test/java/co/uk/diyaccounting/submit/stacks/OpsStackTest.java
// - **Keywords:** ops stack, health canary, alert topic, deployment sweep, user management lambda
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.constructs.LambdaProps;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.immutables.value.Value;
import software.amazon.awscdk.CustomResource;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.customresources.Provider;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.Metric;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.cloudwatch.actions.SnsAction;
import software.amazon.awscdk.services.dynamodb.ITable;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.events.EventBus;
import software.amazon.awscdk.services.events.EventPattern;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.events.targets.LambdaFunction;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.ManagedPolicy;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.FunctionAttributes;
import software.amazon.awscdk.services.lambda.IFunction;
import software.amazon.awscdk.services.logs.FilterPattern;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.MetricFilter;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.LifecycleRule;
import software.amazon.awscdk.services.sns.Topic;
import software.amazon.awscdk.services.sns.subscriptions.EmailSubscription;
import software.amazon.awscdk.services.sns.subscriptions.LambdaSubscription;
import software.amazon.awscdk.services.synthetics.ArtifactsBucketLocation;
import software.amazon.awscdk.services.synthetics.Canary;
import software.amazon.awscdk.services.synthetics.Code;
import software.amazon.awscdk.services.synthetics.CustomTestOptions;
import software.amazon.awscdk.services.synthetics.Runtime;
import software.amazon.awscdk.services.synthetics.Schedule;
import software.amazon.awscdk.services.synthetics.Test;
import software.constructs.Construct;

public class OpsStack extends Stack {

    // The GB alphanumeric sender ID set up by hand in submit-prod (see
    // .claude/skills/text-antony-submit-prod/SKILL.md's setup section). Fixed, not a prop: it
    // names one specific AWS End User Messaging SMS resource this account owns, not a
    // per-deployment or per-environment value.
    private static final String OPERATOR_SMS_SENDER_ID = "DIYACCT";
    private static final String OPERATOR_SMS_SENDER_ID_COUNTRY = "GB";

    public final Topic alertTopic;
    public Canary healthCanary;
    public Canary apiCanary;
    public Alarm healthCheckAlarm;
    public Alarm apiCheckAlarm;
    public software.amazon.awscdk.services.events.IEventBus activityBus;

    @Value.Immutable
    public interface OpsStackProps extends StackProps, SubmitStackProps {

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

        // Alert configuration
        @Value.Default
        default String alertEmail() {
            return "";
        }

        // GitHub App configuration for the alarm-to-issue Lambda (diya-ops). Both id and installation id must
        // be set for the Lambda to be built; the private key itself is read from Secrets Manager
        // at runtime, by name, from GITHUB_APP_PRIVATE_KEY_SECRET_ID.
        @Value.Default
        default String githubAppId() {
            return "";
        }

        @Value.Default
        default String githubAppInstallationId() {
            return "";
        }

        @Value.Default
        default String opsGithubRepo() {
            return "diy-accounting-uk/submit.diyaccounting.co.uk";
        }

        // Both canaries run on the hour at this minute. A fixed minute rather than a rate, so
        // the offset from probe-test.yml's `57 */4 * * *` GitHub Actions run stays put
        // instead of drifting into it: at :27 a canary run always sits half an hour either side
        // of a probe run, and the two never check the site in the same window. Hourly also
        // keeps two datapoints inside the canary alarms' 2-hour period, so a missing datapoint
        // still means the canary has stopped rather than that the clocks slipped.
        @Value.Default
        default String canaryScheduleExpression() {
            return "cron(27 * * * ? *)";
        }

        // Base URL for canaries (e.g., https://submit.diyaccounting.co.uk)
        @Value.Default
        default String baseUrl() {
            return "";
        }

        static ImmutableOpsStackProps.Builder builder() {
            return ImmutableOpsStackProps.builder();
        }
    }

    public OpsStack(final Construct scope, final String id, final OpsStackProps props) {
        super(scope, id, props);

        Tags.of(this).add("ResourceType", "serverless-web-app");
        Tags.of(this).add("Criticality", "low");
        Tags.of(this).add("DataClassification", "public");
        Tags.of(this).add("BackupRequired", "false");
        Tags.of(this).add("MonitoringEnabled", "true");

        // ============================================================================
        // SNS Topic for Alerts
        // ============================================================================
        this.alertTopic = Topic.Builder.create(this, props.resourceNamePrefix() + "-AlertTopic")
                .topicName(props.resourceNamePrefix() + "-ops-alerts")
                .displayName("DIY Accounting Submit - Operational Alerts")
                .build();

        this.alertTopic.addToResourcePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .principals(List.of(new ServicePrincipal("cloudwatch.amazonaws.com")))
                .actions(List.of("sns:Publish"))
                .resources(List.of(this.alertTopic.getTopicArn()))
                .conditions(Map.of(
                        "StringEquals",
                        Map.of("aws:SourceAccount", Stack.of(this).getAccount())))
                .build());

        if (props.alertEmail() != null && !props.alertEmail().isBlank()) {
            this.alertTopic.addSubscription(new EmailSubscription(props.alertEmail()));
            infof("Added email subscription for alerts: %s", props.alertEmail());
        }

        // ============================================================================
        // EventBridge Custom Activity Bus (imported from env-level ActivityStack)
        // ============================================================================
        this.activityBus = EventBus.fromEventBusName(this, "ActivityBus", props.sharedNames().activity.activityBusName);

        // ============================================================================
        // Telegram Forwarder Lambda (env-level, imported)
        // ============================================================================
        // ActivityStack owns the one Telegram forwarder Lambda per environment and the bus-wide
        // catch-all rule that targets it. This stack only imports it, to target it from the
        // default-bus rules below (CfnStackStatusRule, AlarmStateChangeRule), which stay
        // deployment-scoped because they filter by this deployment's own resource-name prefix.
        IFunction telegramForwarderLambda = Function.fromFunctionAttributes(
                this,
                "ImportedTelegramForwarderLambda",
                FunctionAttributes.builder()
                        .functionArn(props.sharedNames().activity.activityTelegramForwarderLambdaArn)
                        .sameEnvironment(true)
                        .build());

        // Every Lambda construct this stack builds, fanned into one composite health alarm below.
        // The Telegram forwarder is not one of them: it belongs to ActivityStack now, which
        // carries its own health alarm.
        var healthCheckedFunctions = new ArrayList<Lambda>();

        // ============================================================================
        // Alarm-to-GitHub-Issue Lambda + EventBridge target (optional)
        // ============================================================================
        // A sibling Lambda rather than logic added to the Telegram forwarder above:
        // it shares the AlarmStateChangeRule below as a second target, so a GitHub
        // API failure or added latency here cannot affect Telegram delivery, and the
        // forwarder's own code, env vars, and IAM role stay untouched. Only created
        // when the diya-ops GitHub App is configured.
        IFunction alarmToGithubIssueLambda = null;
        if (props.githubAppId() != null
                && !props.githubAppId().isBlank()
                && props.githubAppInstallationId() != null
                && !props.githubAppInstallationId().isBlank()) {
            // The private key is created by deploy-environment.yml's create-secrets job at
            // "{env}/submit/github/ops_app_private_key" (see scripts/put-secret-with-rotation-tag.sh);
            // referencing it by name rather than ARN avoids the random ARN suffix Secrets
            // Manager appends, so no wildcard match is needed for GetSecretValue's SecretId.
            var githubAppPrivateKeySecretId = "%s/submit/github/ops_app_private_key".formatted(props.envName());
            var alarmToGithubIssueEnv = new PopulatedMap<String, String>()
                    .with("ENVIRONMENT_NAME", props.envName())
                    .with("GITHUB_APP_ID", props.githubAppId())
                    .with("GITHUB_APP_INSTALLATION_ID", props.githubAppInstallationId())
                    .with("GITHUB_APP_PRIVATE_KEY_SECRET_ID", githubAppPrivateKeySecretId)
                    .with("GITHUB_REPO", props.opsGithubRepo())
                    .with("ALARM_ISSUE_LOCK_DYNAMODB_TABLE_NAME", props.sharedNames().data.alarmIssueLockTableName);
            var alarmToGithubIssueLambdaConstruct = new Lambda(
                    this,
                    LambdaProps.builder()
                            .idPrefix(props.sharedNames().ops.alarmToGithubIssueLambdaFunctionName)
                            .baseImageTag(props.baseImageTag())
                            .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                            .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                            .ingestFunctionName(props.sharedNames().ops.alarmToGithubIssueLambdaFunctionName)
                            .callsExternalApi(true)
                            .ingestHandler(props.sharedNames().ops.alarmToGithubIssueLambdaHandler)
                            .ingestLambdaArn(props.sharedNames().ops.alarmToGithubIssueLambdaArn)
                            .ingestProvisionedConcurrencyAliasArn(
                                    props.sharedNames().ops.alarmToGithubIssueProvisionedConcurrencyLambdaAliasArn)
                            .ingestProvisionedConcurrency(0)
                            .ingestLambdaTimeout(Duration.seconds(10))
                            .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                            .environment(alarmToGithubIssueEnv)
                            // Two invocations of the same alarm's state change can run back to
                            // back within this one deployment's Lambda (the EventBridge rule
                            // redelivers, or two alarms in the same family transition within the
                            // same second). Reserved concurrency of 1 serialises those, so one
                            // invocation's create always finishes before the next one's list
                            // runs (see #210/#212). It does not reach a second deployment's own
                            // copy of this Lambda, which carries its own reserved concurrency of
                            // 1 against the same account-wide alarm (see the alarm-issue-lock
                            // conditional write below, which is what covers that case).
                            .ingestReservedConcurrentExecutions(Optional.of(1))
                            .build());
            healthCheckedFunctions.add(alarmToGithubIssueLambdaConstruct);
            alarmToGithubIssueLambda = alarmToGithubIssueLambdaConstruct.ingestLambda;

            // Claims the alarm name + state-change timestamp with a conditional put before
            // raising or commenting on an issue, so two deployments whose own
            // AlarmStateChangeRule both match the same environment-scoped alarm (see
            // AlarmStateChangeDelivery's javadoc) race on one write instead of each opening its
            // own issue. Env-scoped table, shared by every live deployment's copy of this
            // Lambda.
            ITable alarmIssueLockTable =
                    Table.fromTableName(this, "AlarmIssueLockTable", props.sharedNames().data.alarmIssueLockTableName);
            alarmIssueLockTable.grant(alarmToGithubIssueLambda, "dynamodb:PutItem");

            alarmToGithubIssueLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of("arn:aws:secretsmanager:%s:%s:secret:%s-*"
                            .formatted(this.getRegion(), this.getAccount(), githubAppPrivateKeySecretId)))
                    .build());

            // Reads the environment's last-known-good deployment slug for an
            // environment-scoped alarm (one with no deployment slug of its own), so its
            // evidence links can still point at the deployment whose Lambda wrote the logs.
            alarmToGithubIssueLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .sid("ReadLastKnownGoodDeployment")
                    .effect(Effect.ALLOW)
                    .actions(List.of("ssm:GetParameter"))
                    .resources(List.of("arn:aws:ssm:%s:%s:parameter/submit/%s/last-known-good-deployment"
                            .formatted(this.getRegion(), this.getAccount(), props.envName())))
                    .build());

            // Reads a deployment's alarm-silence marker so an ALARM state change from a
            // deployment mid-teardown is dropped instead of opening or updating an issue.
            alarmToGithubIssueLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .sid("ReadAlarmSilence")
                    .effect(Effect.ALLOW)
                    .actions(List.of("ssm:GetParameter"))
                    .resources(List.of("arn:aws:ssm:%s:%s:parameter/submit/%s/alarm-silence/*"
                            .formatted(this.getRegion(), this.getAccount(), props.envName())))
                    .build());

            // Reads a "-stack-health" composite alarm's own AlarmRule so its evidence links
            // can name the child functions behind it instead of widening to a broad prefix.
            // cloudwatch:DescribeAlarms does not support resource-level permissions, so an
            // alarm ARN resource here is never matched and the call is denied; it must be "*".
            alarmToGithubIssueLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .sid("ReadCompositeAlarmRules")
                    .effect(Effect.ALLOW)
                    .actions(List.of("cloudwatch:DescribeAlarms"))
                    .resources(List.of("*"))
                    .build());

            cfnOutput(this, "AlarmToGithubIssueLambdaArn", alarmToGithubIssueLambda.getFunctionArn());
            infof(
                    "Created Alarm-to-GitHub-Issue Lambda %s for repo %s",
                    alarmToGithubIssueLambdaConstruct.ingestLambda.getNode().getId(), props.opsGithubRepo());
        }

        // ============================================================================
        // Alarm-to-operator-SMS Lambda + SNS subscription (prod only)
        // ============================================================================
        // Texts the operator's mobile through AWS End User Messaging SMS whenever the health or
        // API canary alarm changes state, so a prod loss of service reaches the operator even
        // when nobody is watching GitHub or Telegram. Subscribed directly to alertTopic (which
        // only ever carries these two canary alarms' ALARM and OK actions, see
        // createSyntheticCanaries below), not routed through the AlarmStateChangeRule the other
        // ops Lambdas share: `aws sns publish --phone-number` accepted messages that never
        // arrived at the operator's handset, and only the SendTextMessage API, called with the
        // registered sender ID, delivered (see .claude/skills/text-antony-submit-prod/SKILL.md),
        // so this Lambda needs the SNS notification's own shape, not the EventBridge one.
        // ci is excluded: a ci deployment self-destructs within hours, and a text for it would
        // reach the operator about an environment that is already gone by the time they read it.
        if ("prod".equals(props.envName())) {
            var alarmSmsForwardEnv = new PopulatedMap<String, String>()
                    .with("ENVIRONMENT_NAME", props.envName())
                    .with(
                            "OPERATOR_SMS_NUMBER_PARAMETER_NAME",
                            "/submit/%s/operator-sms-number".formatted(props.envName()))
                    .with("SMS_ORIGINATION_IDENTITY", OPERATOR_SMS_SENDER_ID);
            var alarmSmsForwardLambdaConstruct = new Lambda(
                    this,
                    LambdaProps.builder()
                            .idPrefix(props.sharedNames().ops.alarmSmsForwardLambdaFunctionName)
                            .baseImageTag(props.baseImageTag())
                            .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                            .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                            .ingestFunctionName(props.sharedNames().ops.alarmSmsForwardLambdaFunctionName)
                            .callsExternalApi(true)
                            .ingestHandler(props.sharedNames().ops.alarmSmsForwardLambdaHandler)
                            .ingestLambdaArn(props.sharedNames().ops.alarmSmsForwardLambdaArn)
                            .ingestProvisionedConcurrencyAliasArn(
                                    props.sharedNames().ops.alarmSmsForwardProvisionedConcurrencyLambdaAliasArn)
                            .ingestProvisionedConcurrency(0)
                            .ingestLambdaTimeout(Duration.seconds(10))
                            .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                            .environment(alarmSmsForwardEnv)
                            .build());
            healthCheckedFunctions.add(alarmSmsForwardLambdaConstruct);
            IFunction alarmSmsForwardLambda = alarmSmsForwardLambdaConstruct.ingestLambda;

            this.alertTopic.addSubscription(new LambdaSubscription(alarmSmsForwardLambda));

            // The operator's number, SecureString under the default aws/ssm key. Read is scoped
            // to this one parameter; ssm:GetParameter carries no resource-level condition keys of
            // its own, so the parameter ARN is the only narrowing available.
            alarmSmsForwardLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .sid("ReadOperatorSmsNumber")
                    .effect(Effect.ALLOW)
                    .actions(List.of("ssm:GetParameter"))
                    .resources(List.of("arn:aws:ssm:%s:%s:parameter/submit/%s/operator-sms-number"
                            .formatted(this.getRegion(), this.getAccount(), props.envName())))
                    .build());

            // Decrypts that SecureString. The default aws/ssm key has no ARN this stack can name
            // without a runtime lookup, so the resource is "*" narrowed by ViaService: AWS's own
            // documented least-privilege form for the account's default SSM key (see the AWS
            // Systems Manager User Guide's SecureString IAM example).
            alarmSmsForwardLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .sid("DecryptOperatorSmsNumber")
                    .effect(Effect.ALLOW)
                    .actions(List.of("kms:Decrypt"))
                    .resources(List.of("*"))
                    .conditions(Map.of(
                            "StringEquals",
                            Map.of("kms:ViaService", "ssm.%s.amazonaws.com".formatted(this.getRegion()))))
                    .build());

            // SendTextMessage supports a resource-level permission on the sender identity it
            // sends from (see the AWS End User Messaging SMS service authorization reference);
            // scoping to that ARN rather than "*" means this role can send from DIYACCT only.
            alarmSmsForwardLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .sid("SendOperatorSms")
                    .effect(Effect.ALLOW)
                    .actions(List.of("sms-voice:SendTextMessage"))
                    .resources(List.of("arn:aws:sms-voice:%s:%s:sender-id/%s/%s"
                            .formatted(
                                    this.getRegion(),
                                    this.getAccount(),
                                    OPERATOR_SMS_SENDER_ID,
                                    OPERATOR_SMS_SENDER_ID_COUNTRY)))
                    .build());

            cfnOutput(this, "AlarmSmsForwardLambdaArn", alarmSmsForwardLambda.getFunctionArn());
            infof(
                    "Created Alarm-to-operator-SMS Lambda %s",
                    alarmSmsForwardLambdaConstruct.ingestLambda.getNode().getId());
        }

        // Only when this stack built a Lambda construct of its own: the alarm-to-GitHub-issue
        // Lambda is optional (needs a GitHub token ARN), and the Telegram forwarder moved to
        // ActivityStack, so this stack can have none.
        if (!healthCheckedFunctions.isEmpty()) {
            Lambda.appStackHealthAlarm(
                    this, props.envName(), props.resourceNamePrefix(), "ops", healthCheckedFunctions);
        }
        Lambda.deploymentErrorsAlarm(this, props.envName(), props.resourceNamePrefix());

        // ============================================================================
        // Default Bus Rules: CloudFormation + CloudWatch → Telegram Forwarder
        // ============================================================================
        // These rules match AWS service events on the default EventBridge bus
        // (no eventBus specified → default bus). AWS service events are free.

        // CloudFormation Stack Status Change → Telegram forwarder
        // Only failed and rolled-back statuses reach the forwarder; the lake does not read this rule.
        Rule.Builder.create(this, "CfnStackStatusRule")
                .ruleName(props.resourceNamePrefix() + "-cfn-stack-status")
                .eventPattern(EventPattern.builder()
                        .source(List.of("aws.cloudformation"))
                        .detailType(List.of("CloudFormation Stack Status Change"))
                        .detail(java.util.Map.of(
                                "status-details",
                                java.util.Map.of(
                                        "status",
                                        List.of(
                                                "CREATE_FAILED",
                                                "UPDATE_FAILED",
                                                "DELETE_FAILED",
                                                "UPDATE_ROLLBACK_COMPLETE"))))
                        .build())
                .targets(List.of(
                        LambdaFunction.Builder.create(telegramForwarderLambda).build()))
                .build();

        // CloudWatch Alarm State Change → Telegram forwarder, and the
        // alarm-to-GitHub-issue Lambda when one was created above.
        //
        // This rule is created once per app deployment, and the `alarmName` filter scopes it to
        // alarms this deployment owns plus this environment's shared alarms, which no single
        // deployment owns.
        //
        // Alarm names beginning `check-` are deliberately outside both prefixes. They are the
        // four per-function checks in `Lambda.java`, which exist as the terms of the owning
        // stack's `{stack}-health` composite alarm. The composite carries the prefix and
        // notifies; its children do not, so a stack raises one message however many of its
        // functions are broken, and the alarm state reason names the check that tripped.
        // EventBridge cannot AND a prefix match with a suffix exclusion on one field, so the
        // split is carried by the names. `SubmitApplicationCdkResourceTest` enforces it.
        // The GitHub issue target is prod-only: ci alarms already reach Telegram through this
        // same rule, and a ci set self-destructs within hours, so an issue opened for it is
        // stale before anyone can act on it.
        var alarmStateChangeTargets = new ArrayList<LambdaFunction>();
        alarmStateChangeTargets.add(
                LambdaFunction.Builder.create(telegramForwarderLambda).build());
        if (alarmToGithubIssueLambda != null && "prod".equals(props.envName())) {
            alarmStateChangeTargets.add(
                    LambdaFunction.Builder.create(alarmToGithubIssueLambda).build());
        }
        Rule.Builder.create(this, "AlarmStateChangeRule")
                .ruleName(props.resourceNamePrefix() + "-alarm-state-change")
                .eventPattern(EventPattern.builder()
                        .source(List.of("aws.cloudwatch"))
                        .detailType(List.of("CloudWatch Alarm State Change"))
                        .detail(Map.of(
                                "alarmName",
                                List.of(
                                        Map.of("prefix", props.resourceNamePrefix() + "-"),
                                        Map.of("prefix", props.sharedNames().envResourceNamePrefix + "-"))))
                        .build())
                .targets(alarmStateChangeTargets)
                .build();

        infof("Created default bus rules for CloudFormation and CloudWatch alarm events");

        // ============================================================================
        // Synthetic Canaries (prod only)
        // ============================================================================
        // ci already gets end-to-end coverage from the deploy pipeline's own behaviour-test run
        // against the fresh set, and a canary outage is caught independently by the env-level
        // GithubProbeAlarm (see ObservabilityStack), which exercises the same site on its own
        // schedule. Continuous per-deployment canaries earn their cost only for the one
        // deployment that runs for the whole month.
        if (props.baseUrl() != null && !props.baseUrl().isBlank() && "prod".equals(props.envName())) {
            createSyntheticCanaries(props);
        }

        // ============================================================================
        // Token Charge Unpaid Metric Filters (B128)
        // ============================================================================
        // app/services/tokenEnforcement.js logs "Token charge failed after HMRC success" and
        // swallows the error when a token charge fails after HMRC has already accepted the
        // submission: the customer keeps the filing but the ledger under-counts the charge.
        // chargeTokenOnSuccess is called from a shared submit function that either a Lambda's
        // ingest handler (the no-queue path) or its worker handler (the SQS path) can reach; a
        // Company Tax Return is charged when its status read finds HMRC's acceptance, so the CT600
        // status Lambda is a source too. The Companies House status Lambdas are not: a failed
        // charge there is unrecorded and the next poll charges it again. The
        // Lambda construct gives a worker the same log group as its ingest function (see
        // AsyncApiLambda: `.logGroup(this.logGroup)`), and no `/aws/lambda/<worker>` group is
        // ever created, so one metric filter per endpoint on the ingest log group covers both
        // handlers, all incrementing the same Submit/Business metric.
        // The alarm on that metric lives in ObservabilityStack (env-scoped, see
        // TokenChargeUnpaidAlarm), the same split HmrcSubmissionFailureAlarm and
        // ItsaSubmissionFailureAlarm use for their EMF metrics, so every deployment's metric
        // filters feed one alarm that dedupes to a single open GitHub issue per environment.
        record TokenChargeSource(String label, String functionName) {}
        List<TokenChargeSource> tokenChargeSources = List.of(
                new TokenChargeSource(
                        "VatReturnPostIngest", props.sharedNames().hmrc.hmrcVatReturnPostIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaFinalDeclarationPostIngest",
                        props.sharedNames().hmrc.hmrcItsaFinalDeclarationPostIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaLossesAndClaimsPutIngest",
                        props.sharedNames().hmrcItsa.hmrcItsaLossesAndClaimsPutIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaLossesAndClaimsDeleteIngest",
                        props.sharedNames().hmrcItsa.hmrcItsaLossesAndClaimsDeleteIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaSelfEmploymentPeriodPutIngest",
                        props.sharedNames().hmrc.hmrcItsaSelfEmploymentPeriodPutIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaUkPropertyPeriodPutIngest",
                        props.sharedNames().hmrcItsa.hmrcItsaUkPropertyPeriodPutIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaSelfEmploymentAnnualPutIngest",
                        props.sharedNames().hmrc.hmrcItsaSelfEmploymentAnnualPutIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaUkPropertyAnnualPutIngest",
                        props.sharedNames().hmrcItsa.hmrcItsaUkPropertyAnnualPutIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaSelfEmploymentPeriodPostIngest",
                        props.sharedNames().hmrc.hmrcItsaSelfEmploymentPeriodPostIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaTaxLiabilityAdjustmentsPutIngest",
                        props.sharedNames().hmrcItsa.hmrcItsaTaxLiabilityAdjustmentsPutIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaTaxLiabilityAdjustmentsDeleteIngest",
                        props.sharedNames().hmrcItsa.hmrcItsaTaxLiabilityAdjustmentsDeleteIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaUkPropertyPeriodPostIngest",
                        props.sharedNames().hmrcItsa.hmrcItsaUkPropertyPeriodPostIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaForeignPropertyPeriodPostIngest",
                        props.sharedNames().hmrcItsa.hmrcItsaForeignPropertyPeriodPostIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaForeignPropertyPeriodPutIngest",
                        props.sharedNames().hmrcItsa.hmrcItsaForeignPropertyPeriodPutIngestLambdaFunctionName),
                new TokenChargeSource(
                        "ItsaForeignPropertyAnnualPutIngest",
                        props.sharedNames().hmrcItsa.hmrcItsaForeignPropertyAnnualPutIngestLambdaFunctionName),
                new TokenChargeSource(
                        "CtReturnGetIngest",
                        props.sharedNames().companiesHouse.hmrcCtReturnGetIngestLambdaFunctionName));

        for (TokenChargeSource source : tokenChargeSources) {
            ILogGroup lambdaLogGroup = LogGroup.fromLogGroupName(
                    this, "TokenChargeUnpaid" + source.label() + "LogGroup", "/aws/lambda/" + source.functionName());
            MetricFilter.Builder.create(this, "TokenChargeUnpaid" + source.label() + "MetricFilter")
                    .logGroup(lambdaLogGroup)
                    .filterPattern(FilterPattern.literal("{ $.message = \"Token charge failed after HMRC success\" }"))
                    .metricNamespace("Submit/Business")
                    .metricName("TokenChargeUnpaid")
                    .metricValue("1")
                    .defaultValue(0)
                    .build();
        }

        // ============================================================================
        // Companies House lookup budget refusals
        // ============================================================================
        // app/services/companiesHouseLookupLimit.js logs event CompaniesHouseLookupBudgetRefused
        // each time the budget of all signed-in lookups on the shared Companies House key refuses
        // a lookup. One metric filter per lookup route's log group counts those lines into one
        // Submit/Business metric; the alarm on it lives in ObservabilityStack, env-scoped, as the
        // token charge alarm does.
        record LookupBudgetSource(String label, String functionName) {}
        var companiesHouseNames = props.sharedNames().companiesHouse;
        List<LookupBudgetSource> lookupBudgetSources = List.of(
                new LookupBudgetSource("Search", companiesHouseNames.companiesHouseSearchGetIngestLambdaFunctionName),
                new LookupBudgetSource("Company", companiesHouseNames.companiesHouseCompanyGetIngestLambdaFunctionName),
                new LookupBudgetSource(
                        "RegisteredOffice",
                        companiesHouseNames.companiesHouseRegisteredOfficeAddressGetIngestLambdaFunctionName),
                new LookupBudgetSource(
                        "Officers", companiesHouseNames.companiesHouseOfficersGetIngestLambdaFunctionName),
                new LookupBudgetSource("Psc", companiesHouseNames.companiesHousePscGetIngestLambdaFunctionName),
                new LookupBudgetSource(
                        "FilingHistory", companiesHouseNames.companiesHouseFilingHistoryGetIngestLambdaFunctionName),
                new LookupBudgetSource(
                        "FiledAccounts", companiesHouseNames.companiesHouseFiledAccountsGetIngestLambdaFunctionName),
                new LookupBudgetSource(
                        "FiledDocument", companiesHouseNames.companiesHouseFiledDocumentGetIngestLambdaFunctionName),
                new LookupBudgetSource(
                        "LastAccounts", companiesHouseNames.companiesHouseLastAccountsGetIngestLambdaFunctionName));
        for (LookupBudgetSource source : lookupBudgetSources) {
            ILogGroup lambdaLogGroup = LogGroup.fromLogGroupName(
                    this, "LookupBudgetRefused" + source.label() + "LogGroup", "/aws/lambda/" + source.functionName());
            MetricFilter.Builder.create(this, "LookupBudgetRefused" + source.label() + "MetricFilter")
                    .logGroup(lambdaLogGroup)
                    .filterPattern(FilterPattern.literal("{ $.event = \"CompaniesHouseLookupBudgetRefused\" }"))
                    .metricNamespace("Submit/Business")
                    .metricName("CompaniesHouseLookupBudgetRefused")
                    .metricValue("1")
                    .defaultValue(0)
                    .build();
        }

        // ============================================================================
        // Security Detection Alarms - Phase 1.1 & 2.3 (Deferred)
        // ============================================================================
        // NOTE: Authentication failure metric filters for Lambda log groups are NOT created here
        // because the log groups don't exist until the Lambdas are deployed and invoked.
        // These metric filters should be created in the respective Lambda stacks (AuthStack, HmrcStack)
        // or added manually after deployment via CloudWatch console.
        //
        // Required metric filters for security monitoring:
        // 1. Auth failure filter on custom-authorizer log group (WARN/ERROR levels)
        // 2. HMRC auth failure filter on hmrc-token-post log group (statusCode:401)
        //
        // See SECURITY_DETECTION_UPLIFT_PLAN.md for manual setup instructions.

        // ============================================================================
        // Outputs
        // ============================================================================
        cfnOutput(this, "AlertTopicArn", this.alertTopic.getTopicArn());

        if (this.healthCanary != null) {
            cfnOutput(this, "HealthCanaryName", this.healthCanary.getCanaryName());
        }
        if (this.apiCanary != null) {
            cfnOutput(this, "ApiCanaryName", this.apiCanary.getCanaryName());
        }

        infof("OpsStack %s created successfully for %s", this.getNode().getId(), props.resourceNamePrefix());
    }

    private static final String CANARY_ROLE_PROPAGATION_WAIT_CODE =
            """
            exports.handler = async (event) => {
              if (event.RequestType === 'Create') {
                await new Promise((resolve) => setTimeout(resolve, 30000));
              }
              return { PhysicalResourceId: 'canary-role-propagation-wait' };
            };
            """;

    private void createSyntheticCanaries(OpsStackProps props) {
        // Use deployment name for unique canary names (max 21 chars for canary names)
        // Format: {env}-{suffix} e.g., "ci-monitorin-hlth" or "prod-hlth"
        String deploymentPrefix = sanitizeCanaryName(props.deploymentName());

        // S3 bucket for canary artifacts — no explicit bucketName (globally unique; collisions during account
        // migration)
        Bucket canaryBucket = Bucket.Builder.create(this, "CanaryArtifacts")
                .encryption(BucketEncryption.S3_MANAGED)
                .removalPolicy(RemovalPolicy.DESTROY)
                .autoDeleteObjects(true)
                .lifecycleRules(List.of(
                        LifecycleRule.builder().expiration(Duration.days(14)).build()))
                .build();

        // IAM role for canaries
        Role canaryRole = Role.Builder.create(this, "CanaryRole")
                .roleName(props.resourceNamePrefix() + "-canary-role")
                .assumedBy(new ServicePrincipal("lambda.amazonaws.com"))
                .managedPolicies(List.of(
                        ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSLambdaBasicExecutionRole"),
                        ManagedPolicy.fromAwsManagedPolicyName("CloudWatchSyntheticsFullAccess")))
                .build();
        canaryBucket.grantReadWrite(canaryRole);
        // PutMetricData has no resource-level scoping; the namespace condition is the least-privilege form.
        // Without this grant the canary runs but cannot publish SuccessPercent, and the health/api alarms
        // (treatMissingData BREACHING) stay in ALARM on missing data.
        canaryRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("cloudwatch:PutMetricData"))
                .resources(List.of("*"))
                .conditions(Map.of("StringEquals", Map.of("cloudwatch:namespace", "CloudWatchSynthetics")))
                .build());

        // Synthetics creates each canary's Lambda with this role at once, and IAM can take longer
        // than CloudFormation's own ordering to make a new role assumable by Lambda. Both canaries
        // wait on this resource, which depends on the role and its default policy and holds for
        // thirty seconds on create.
        var rolePropagationWaitLogGroup = LogGroup.Builder.create(this, "CanaryRolePropagationWaitFnLogGroup")
                .retention(RetentionDays.THREE_DAYS)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();
        var rolePropagationWaitFn = Function.Builder.create(this, "CanaryRolePropagationWaitFn")
                .runtime(software.amazon.awscdk.services.lambda.Runtime.NODEJS_24_X)
                .handler("index.handler")
                .code(software.amazon.awscdk.services.lambda.Code.fromInline(CANARY_ROLE_PROPAGATION_WAIT_CODE))
                .timeout(Duration.minutes(2))
                .description("Waits for the canary role to propagate through IAM before the canaries are created")
                .logGroup(rolePropagationWaitLogGroup)
                .build();
        var rolePropagationWaitProviderLogGroup = LogGroup.Builder.create(
                        this, "CanaryRolePropagationWaitProviderLogGroup")
                .retention(RetentionDays.THREE_DAYS)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();
        var rolePropagationWaitProvider = Provider.Builder.create(this, "CanaryRolePropagationWaitProvider")
                .onEventHandler(rolePropagationWaitFn)
                .logGroup(rolePropagationWaitProviderLogGroup)
                .build();
        var canaryRolePropagationWait = CustomResource.Builder.create(this, "CanaryRolePropagationWait")
                .serviceToken(rolePropagationWaitProvider.getServiceToken())
                .build();
        canaryRolePropagationWait.getNode().addDependency(canaryRole);

        // Health Check Canary - use short suffix to maximize prefix uniqueness
        String healthCanaryName = truncateCanaryName(deploymentPrefix + "-hlth");
        this.healthCanary = Canary.Builder.create(this, "HealthCanary")
                .canaryName(healthCanaryName)
                .runtime(Runtime.SYNTHETICS_NODEJS_PUPPETEER_12_0)
                .test(Test.custom(CustomTestOptions.builder()
                        .handler("index.handler")
                        .code(Code.fromInline(generateHealthCheckCode(props.baseUrl())))
                        .build()))
                .schedule(Schedule.expression(props.canaryScheduleExpression()))
                .role(canaryRole)
                .artifactsBucketLocation(ArtifactsBucketLocation.builder()
                        .bucket(canaryBucket)
                        .prefix("health/")
                        .build())
                .startAfterCreation(true)
                .provisionedResourceCleanup(true)
                .build();
        this.healthCanary.getNode().addDependency(canaryRolePropagationWait);

        // Health Check Alarm
        // Period is 2 hours: the canary runs once an hour, so a 2-hour period always contains
        // at least one scheduled run regardless of clock-alignment drift, and a missing
        // datapoint means the canary has genuinely stopped rather than that a shorter period
        // caught it between runs.
        //
        // Missing data is NOT_BREACHING: a stack lands and this alarm starts evaluating within
        // about two minutes, long before the canary's first cron-scheduled run, so treating
        // that startup gap as a breach put every new deployment through a spurious ALARM before
        // the first real datapoint arrived. A canary that then stops running for good is still
        // caught by the env-level GithubProbeAlarm (see ObservabilityStack), which exercises the
        // same site on its own 4-hourly schedule independent of this canary.
        this.healthCheckAlarm = Alarm.Builder.create(this, "HealthAlarm")
                .alarmName(props.resourceNamePrefix() + "-health-failed")
                .alarmDescription("Health check canary is failing - application may be down")
                .metric(Metric.Builder.create()
                        .namespace("CloudWatchSynthetics")
                        .metricName("SuccessPercent")
                        .dimensionsMap(Map.of("CanaryName", healthCanaryName))
                        .statistic("Average")
                        .period(Duration.hours(2))
                        .build())
                .threshold(90)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.LESS_THAN_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();

        this.healthCheckAlarm.addAlarmAction(new SnsAction(this.alertTopic));
        this.healthCheckAlarm.addOkAction(new SnsAction(this.alertTopic));

        // API Check Canary - use short suffix to maximize prefix uniqueness
        String apiCanaryName = truncateCanaryName(deploymentPrefix + "-api");
        this.apiCanary = Canary.Builder.create(this, "ApiCanary")
                .canaryName(apiCanaryName)
                .runtime(Runtime.SYNTHETICS_NODEJS_PUPPETEER_12_0)
                .test(Test.custom(CustomTestOptions.builder()
                        .handler("index.handler")
                        .code(Code.fromInline(generateApiCheckCode(props.baseUrl())))
                        .build()))
                .schedule(Schedule.expression(props.canaryScheduleExpression()))
                .role(canaryRole)
                .artifactsBucketLocation(ArtifactsBucketLocation.builder()
                        .bucket(canaryBucket)
                        .prefix("api/")
                        .build())
                .startAfterCreation(true)
                .provisionedResourceCleanup(true)
                .build();
        this.apiCanary.getNode().addDependency(canaryRolePropagationWait);

        // API Check Alarm - same 2-hour period and NOT_BREACHING rationale as HealthAlarm above.
        this.apiCheckAlarm = Alarm.Builder.create(this, "ApiAlarm")
                .alarmName(props.resourceNamePrefix() + "-api-failed")
                .alarmDescription("API check canary is failing - API endpoints may be unavailable")
                .metric(Metric.Builder.create()
                        .namespace("CloudWatchSynthetics")
                        .metricName("SuccessPercent")
                        .dimensionsMap(Map.of("CanaryName", apiCanaryName))
                        .statistic("Average")
                        .period(Duration.hours(2))
                        .build())
                .threshold(90)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.LESS_THAN_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();

        this.apiCheckAlarm.addAlarmAction(new SnsAction(this.alertTopic));
        this.apiCheckAlarm.addOkAction(new SnsAction(this.alertTopic));

        cfnOutput(this, "CanaryArtifactsBucket", canaryBucket.getBucketName());
        infof("Created synthetic canaries: %s, %s", healthCanaryName, apiCanaryName);
    }

    private String sanitizeCanaryName(String name) {
        return name.toLowerCase().replaceAll("[^a-z0-9-]", "-").replaceAll("-+", "-");
    }

    private String truncateCanaryName(String name) {
        if (name.length() <= 21) {
            return name;
        }
        return name.substring(0, 21);
    }

    private String generateHealthCheckCode(String baseUrl) {
        return """
            const synthetics = require('Synthetics');
            const log = require('SyntheticsLogger');

            const healthCheck = async function () {
                const baseUrl = '%s';

                // Step 1: Check main page loads
                log.info('Step 1: Checking main page...');
                let page = await synthetics.getPage();
                await page.setUserAgent('DIYAccounting-Probe-Monitor/1.0');
                const response = await page.goto(baseUrl, {
                    waitUntil: 'domcontentloaded',
                    timeout: 30000
                });

                if (response.status() !== 200) {
                    throw new Error(`Main page returned status ${response.status()}`);
                }
                log.info('Main page loaded successfully');

                // Step 2: Check privacy page (static content)
                log.info('Step 2: Checking privacy page...');
                const privacyResponse = await page.goto(baseUrl + 'privacy.html', {
                    waitUntil: 'domcontentloaded',
                    timeout: 30000
                });

                if (privacyResponse.status() !== 200) {
                    throw new Error(`Privacy page returned status ${privacyResponse.status()}`);
                }
                log.info('Privacy page loaded successfully');

                log.info('Health check completed successfully');
            };

            exports.handler = async () => {
                return await healthCheck();
            };
            """
                .formatted(baseUrl);
    }

    private String generateApiCheckCode(String baseUrl) {
        return """
            const https = require('https');
            const http = require('http');
            const { URL } = require('url');
            const synthetics = require('Synthetics');
            const log = require('SyntheticsLogger');

            const makeRequest = (urlString) => {
                return new Promise((resolve, reject) => {
                    const url = new URL(urlString);
                    const client = url.protocol === 'https:' ? https : http;

                    const req = client.get(urlString, {
                        timeout: 10000,
                        headers: { 'User-Agent': 'DIYAccounting-Probe-Monitor/1.0' }
                    }, (res) => {
                        let data = '';
                        res.on('data', chunk => data += chunk);
                        res.on('end', () => resolve({ status: res.statusCode, data }));
                    });

                    req.on('error', reject);
                    req.on('timeout', () => {
                        req.destroy();
                        reject(new Error('Request timeout'));
                    });
                });
            };

            const apiCheck = async function () {
                const baseUrl = '%s';

                // Step 1: Check OpenAPI documentation is accessible
                log.info('Step 1: Checking OpenAPI docs endpoint...');
                try {
                    const docsResponse = await makeRequest(baseUrl + 'docs/api/openapi.json');
                    if (docsResponse.status !== 200) {
                        throw new Error(`OpenAPI docs returned status ${docsResponse.status}`);
                    }
                    JSON.parse(docsResponse.data);
                    log.info('OpenAPI docs accessible and valid');
                } catch (error) {
                    log.error('OpenAPI docs check failed: ' + error.message);
                    throw error;
                }

                // Step 2: Check API returns 401 for unauthenticated request (proves API is up)
                log.info('Step 2: Checking API auth enforcement...');
                try {
                    const apiResponse = await makeRequest(baseUrl + 'api/v1/bundle');
                    if (apiResponse.status !== 401 && apiResponse.status !== 403) {
                        throw new Error(`API returned unexpected status ${apiResponse.status}`);
                    }
                    log.info('API is responding correctly (returned expected auth error)');
                } catch (error) {
                    if (error.message.includes('unexpected status')) {
                        throw error;
                    }
                    log.error('API check failed: ' + error.message);
                    throw error;
                }

                log.info('API check completed successfully');
            };

            exports.handler = async () => {
                return await apiCheck();
            };
            """
                .formatted(baseUrl);
    }
}
