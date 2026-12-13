/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.constructs.LambdaProps;
import co.uk.diyaccounting.submit.utils.AlarmBreakdownAccess;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.MetricOptions;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.dynamodb.ITable;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.events.EventBus;
import software.amazon.awscdk.services.events.EventPattern;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.events.targets.LambdaFunction;
import software.amazon.awscdk.services.iam.AnyPrincipal;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.lambda.EventInvokeConfigOptions;
import software.amazon.awscdk.services.lambda.destinations.SqsDestination;
import software.amazon.awscdk.services.sns.Topic;
import software.amazon.awscdk.services.sns.subscriptions.EmailSubscription;
import software.amazon.awscdk.services.sqs.Queue;
import software.amazon.awscdk.services.sqs.QueueEncryption;
import software.constructs.Construct;

public class ActivityStack extends Stack {

    // The sources the history's events are published from: publishActivityEvent sets
    // "diy.<site>" (app/lib/activityAlert.js), and every history event is the submit site's.
    public static final List<String> ACCOUNT_ACTIVITY_SOURCES = List.of("diy.submit");

    // EventBridge's retries of an event it could not deliver to the writer, before the dead letter queue.
    public static final int ACCOUNT_ACTIVITY_DELIVERY_RETRIES = 8;

    // The activity events the customer's account activity history records; the same list, by
    // kind, is ACCOUNT_ACTIVITY_EVENTS in app/services/accountActivity.js.
    public static final List<String> ACCOUNT_ACTIVITY_EVENTS = List.of(
            "login",
            "site-sign-in",
            "bundle-granted",
            "subscription-activated",
            "pass-redeemed",
            "activity-charge-paid",
            "vat-return-submitted",
            "hmrc-ct-return-submitted",
            "companies-house-accounts-submitted",
            "companies-house-confirmation-statement-submitted",
            "companies-house-filing-submitted",
            "companies-house-registered-email-address-filed",
            "companies-house-registered-office-address-filed",
            "itsa-self-employment-period-created",
            "itsa-self-employment-period-amended",
            "itsa-uk-property-period-created",
            "itsa-uk-property-period-amended",
            "itsa-foreign-property-period-created",
            "itsa-foreign-property-period-amended",
            "itsa-annual-submission-filed",
            "itsa-uk-property-annual-submission-filed",
            "itsa-foreign-property-annual-submission-filed",
            "itsa-losses-and-claims-filed",
            "itsa-tax-liability-adjustments-filed",
            "itsa-final-declaration-submitted",
            "book-saved",
            "hmrc-token-exchanged",
            "hmrc-access-removed",
            "companies-house-token-exchanged");

    public final EventBus activityBus;
    public final Topic feedbackEngagementTopic;
    public final Lambda telegramForwarderLambda;
    public final Lambda signInActivityPublishLambda;
    public final Lambda accountActivityRecordLambda;
    public final Queue accountActivityDeadLetterQueue;

    @Value.Immutable
    public interface ActivityStackProps extends StackProps, SubmitStackProps {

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

        // Telegram configuration
        @Value.Default
        default String telegramBotTokenArn() {
            return "";
        }

        @Value.Default
        default String telegramLiveChatId() {
            return "";
        }

        @Value.Default
        default String telegramOpsChatId() {
            return "";
        }

        static ImmutableActivityStackProps.Builder builder() {
            return ImmutableActivityStackProps.builder();
        }
    }

    /** The ARN pattern of the roles that may publish to an environment's activity bus. */
    public static String publisherRoleArnPattern(String account, String envName) {
        return "arn:aws:iam::%s:role/%s-*".formatted(account, envName);
    }

    public ActivityStack(final Construct scope, final String id, final ActivityStackProps props) {
        super(scope, id, props);

        // ============================================================================
        // EventBridge Custom Activity Bus
        // ============================================================================
        this.activityBus = EventBus.Builder.create(this, props.resourceNamePrefix() + "-ActivityBus")
                .eventBusName(props.sharedNames().activity.activityBusName)
                .build();

        // Only this environment's own roles may put a diy.submit event on the bus. Every publisher
        // is a Lambda role CDK names after its stack, and every stack of the environment is named
        // "{env}-env-..." or "{deployment}-app-..." with a deployment name that starts "{env}-", so
        // a role of another principal, or of another environment, is refused.
        this.activityBus.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid("OnlyThisEnvironmentsRolesPublishSubmitEvents")
                .effect(Effect.DENY)
                .principals(List.of(new AnyPrincipal()))
                .actions(List.of("events:PutEvents"))
                .resources(List.of(this.activityBus.getEventBusArn()))
                .conditions(Map.of(
                        "StringEquals",
                        Map.of("events:source", ACCOUNT_ACTIVITY_SOURCES),
                        "ArnNotLike",
                        Map.of("aws:PrincipalArn", publisherRoleArnPattern(this.getAccount(), props.envName()))))
                .build());

        cfnOutput(this, "ActivityBusName", this.activityBus.getEventBusName());
        cfnOutput(this, "ActivityBusArn", this.activityBus.getEventBusArn());

        // ============================================================================
        // Feedback engagement SNS topic
        // ============================================================================
        // One topic and one email subscription per environment. The app stack's interestPost
        // Lambda publishes to it by name, so a new deployment adds no subscription to confirm.
        this.feedbackEngagementTopic = Topic.Builder.create(
                        this, "%s-FeedbackEngagementTopic".formatted(props.resourceNamePrefix()))
                .topicName(props.sharedNames().activity.feedbackEngagementTopicName)
                .build();
        this.feedbackEngagementTopic.addSubscription(new EmailSubscription("antony@diyaccounting.co.uk"));

        cfnOutput(this, "FeedbackEngagementTopicArn", this.feedbackEngagementTopic.getTopicArn());

        // ============================================================================
        // Telegram Forwarder Lambda + EventBridge Rule
        // ============================================================================
        // One instance per environment, not per deployment: every deployment's OpsStack targets
        // this same Lambda from its own alarm-state-change and stack-status rules, but the
        // bus-wide catch-all on ActivityEvent lives only here, on the bus this stack owns, so an
        // event fired to the bus reaches Telegram once regardless of how many deployments (e.g.
        // two live prod sets during a rollover) are running against this environment.
        var telegramForwarderEnv = new PopulatedMap<String, String>().with("ENVIRONMENT_NAME", props.envName());
        if (props.telegramBotTokenArn() != null && !props.telegramBotTokenArn().isBlank()) {
            telegramForwarderEnv.with("TELEGRAM_BOT_TOKEN_ARN", props.telegramBotTokenArn());
        }
        if (props.telegramLiveChatId() != null && !props.telegramLiveChatId().isBlank()) {
            telegramForwarderEnv.with("TELEGRAM_LIVE_CHAT_ID", props.telegramLiveChatId());
        }
        if (props.telegramOpsChatId() != null && !props.telegramOpsChatId().isBlank()) {
            telegramForwarderEnv.with("TELEGRAM_OPS_CHAT_ID", props.telegramOpsChatId());
        }
        this.telegramForwarderLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().activity.activityTelegramForwarderLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().activity.activityTelegramForwarderLambdaFunctionName)
                        .ingestHandler(props.sharedNames().activity.activityTelegramForwarderLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().activity.activityTelegramForwarderLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .activity
                                .activityTelegramForwarderProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.seconds(45))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(telegramForwarderEnv)
                        // Every deployment's OpsStack still fires its own alarm-state-change rule at
                        // this same Lambda (see OpsStack.AlarmStateChangeRule), so a deploy's burst of
                        // alarm-state events can still cold-start it. Same rationale and issue
                        // reference as OpsStack carried before this Lambda moved here: GitHub issues
                        // #77-82.
                        .errorsAlarmEvaluationPeriods(3)
                        .errorsAlarmDatapointsToAlarm(2)
                        .build());

        // Single catch-all rule: the Lambda handles routing to the correct chat IDs
        // based on (actor, flow, env) in the event detail.
        Rule.Builder.create(this, "ActivityTelegramRule")
                .ruleName(props.resourceNamePrefix() + "-activity-telegram")
                .eventBus(this.activityBus)
                .eventPattern(EventPattern.builder()
                        .detailType(List.of("ActivityEvent"))
                        .build())
                .targets(List.of(LambdaFunction.Builder.create(this.telegramForwarderLambda.ingestLambda)
                        .build()))
                .build();

        // A stack error alarm's message names each function that logged the errors.
        AlarmBreakdownAccess.grant(
                this.telegramForwarderLambda.ingestLambda, this.getRegion(), this.getAccount(), props.envName());

        if (props.telegramBotTokenArn() != null && !props.telegramBotTokenArn().isBlank()) {
            var telegramSecretArnWithWildcard = props.telegramBotTokenArn().endsWith("*")
                    ? props.telegramBotTokenArn()
                    : props.telegramBotTokenArn() + "-*";
            this.telegramForwarderLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(telegramSecretArnWithWildcard))
                    .build());
            infof(
                    "Granted Secrets Manager access to %s for Telegram bot token secret %s",
                    this.telegramForwarderLambda.ingestLambda.getFunctionName(), props.telegramBotTokenArn());
        }

        // Reads a deployment's alarm-silence marker so an ALARM state change from a deployment
        // mid-teardown is dropped instead of forwarded to Telegram.
        this.telegramForwarderLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadAlarmSilence")
                .effect(Effect.ALLOW)
                .actions(List.of("ssm:GetParameter"))
                .resources(List.of("arn:aws:ssm:%s:%s:parameter/submit/%s/alarm-silence/*"
                        .formatted(this.getRegion(), this.getAccount(), props.envName())))
                .build());

        // Lists the resources and reads the events of a deployment's ApiStack in DELETE_FAILED, so a
        // delete that failed on HTTP API authorizers alone, which the destroy deletes again, is not
        // forwarded to Telegram until the destroy's plain deletes are spent.
        this.telegramForwarderLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ListApiStackResources")
                .effect(Effect.ALLOW)
                .actions(List.of("cloudformation:ListStackResources", "cloudformation:DescribeStackEvents"))
                .resources(List.of("arn:aws:cloudformation:%s:%s:stack/%s-*-app-ApiStack/*"
                        .formatted(this.getRegion(), this.getAccount(), props.envName())))
                .build());

        cfnOutput(this, "TelegramForwarderLambdaArn", this.telegramForwarderLambda.ingestLambda.getFunctionArn());

        // ============================================================================
        // Sign-In Activity Publish Lambda (Pre Token Generation trigger's fire-and-forget target)
        // ============================================================================
        // IdentityStack's Pre Token Generation trigger invokes this Lambda directly (an IAM
        // identity-based lambda:InvokeFunction grant on its own role, not an EventBridge rule
        // here), for every sign-in and refresh on every app client. It enriches the event with
        // the app client name, the session rule and the hashed sub, then publishes to this
        // stack's own activity bus like every other publisher.
        var signInActivityPublishEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ACTIVITY_BUS_NAME", this.activityBus.getEventBusName())
                .with("SECURITY_STATE_DYNAMODB_TABLE_NAME", props.sharedNames().data.securityStateTableName);
        this.signInActivityPublishLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().activity.signInActivityPublishLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().activity.signInActivityPublishLambdaFunctionName)
                        .ingestHandler(props.sharedNames().activity.signInActivityPublishLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().activity.signInActivityPublishLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().activity.signInActivityPublishProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.seconds(10))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(signInActivityPublishEnv)
                        .errorsAlarmEvaluationPeriods(3)
                        .errorsAlarmDatapointsToAlarm(2)
                        .build());

        // Publish to this stack's own bus. A function role has no events:PutEvents unless granted.
        this.activityBus.grantPutEventsTo(this.signInActivityPublishLambda.ingestLambda);

        // Read the three app-client-id parameters IdentityStack writes, to map a Cognito
        // client id to "submit", "books" or "mcp".
        this.signInActivityPublishLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadAppClientIdParameters")
                .effect(Effect.ALLOW)
                .actions(List.of("ssm:GetParameter"))
                .resources(List.of(
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/submit-app-client-id"
                                .formatted(this.getRegion(), this.getAccount(), props.envName()),
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/spreadsheets-diya-gl-app-client-id"
                                .formatted(this.getRegion(), this.getAccount(), props.envName()),
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/mcp-app-client-id"
                                .formatted(this.getRegion(), this.getAccount(), props.envName())))
                .build());

        // Read and write the session#{hashedSub}#{appClient} item the session rule keeps.
        ITable securityStateTable = Table.fromTableName(
                this, "ImportedSecurityStateTable", props.sharedNames().data.securityStateTableName);
        securityStateTable.grant(this.signInActivityPublishLambda.ingestLambda, "dynamodb:GetItem", "dynamodb:PutItem");

        // Hash the user's sub the same way every other activity publisher does.
        SubHashSaltHelper.grantSaltAccess(
                this.signInActivityPublishLambda.ingestLambda, this.getRegion(), this.getAccount(), props.envName());

        cfnOutput(
                this, "SignInActivityPublishLambdaArn", this.signInActivityPublishLambda.ingestLambda.getFunctionArn());

        // ============================================================================
        // Account Activity Record Lambda + EventBridge Rule
        // ============================================================================
        // The customer's own history of sign-ins and account actions. Every event it records is
        // already published to this bus where it starts, so one rule here, filtered to the
        // events app/services/accountActivity.js lists, feeds one writer.
        var accountActivityRecordEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ACCOUNT_ACTIVITY_DYNAMODB_TABLE_NAME", props.sharedNames().data.accountActivityTableName);
        this.accountActivityRecordLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().activity.accountActivityRecordLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().activity.accountActivityRecordLambdaFunctionName)
                        .ingestHandler(props.sharedNames().activity.accountActivityRecordLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().activity.accountActivityRecordLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().activity.accountActivityRecordProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.seconds(10))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(accountActivityRecordEnv)
                        .errorsAlarmEvaluationPeriods(3)
                        .errorsAlarmDatapointsToAlarm(2)
                        .build());

        // An event the writer cannot take ends in this queue: EventBridge puts an event there when
        // its delivery fails after its retries, and the function's async invoke config puts one
        // there when the write itself throws after Lambda's retries. A message in it is a history
        // row lost, so it raises the stack's health alarm.
        this.accountActivityDeadLetterQueue = Queue.Builder.create(
                        this, props.resourceNamePrefix() + "-AccountActivityDeadLetterQueue")
                .queueName(props.sharedNames().activity.accountActivityRecordDeadLetterQueueName)
                .encryption(QueueEncryption.SQS_MANAGED)
                .enforceSsl(true)
                .retentionPeriod(Duration.days(14))
                .build();
        this.accountActivityRecordLambda.ingestLambda.configureAsyncInvoke(EventInvokeConfigOptions.builder()
                .retryAttempts(2)
                .maxEventAge(Duration.hours(6))
                .onFailure(new SqsDestination(this.accountActivityDeadLetterQueue))
                .build());

        Rule.Builder.create(this, "AccountActivityRule")
                .ruleName(props.resourceNamePrefix() + "-account-activity")
                .eventBus(this.activityBus)
                .eventPattern(EventPattern.builder()
                        .source(ACCOUNT_ACTIVITY_SOURCES)
                        .detailType(List.of("ActivityEvent"))
                        .detail(Map.of("event", ACCOUNT_ACTIVITY_EVENTS))
                        .build())
                .targets(List.of(LambdaFunction.Builder.create(this.accountActivityRecordLambda.ingestLambda)
                        .deadLetterQueue(this.accountActivityDeadLetterQueue)
                        .retryAttempts(ACCOUNT_ACTIVITY_DELIVERY_RETRIES)
                        .maxEventAge(Duration.hours(6))
                        .build()))
                .build();

        Alarm.Builder.create(this, props.resourceNamePrefix() + "-AccountActivityDeadLetterAlarm")
                .alarmName(props.resourceNamePrefix() + "-account-activity-dlq-not-empty")
                .alarmDescription("An account activity event was not written and sits in the dead letter queue")
                .metric(this.accountActivityDeadLetterQueue.metricApproximateNumberOfMessagesVisible(
                        MetricOptions.builder()
                                .period(Duration.minutes(5))
                                .statistic("Maximum")
                                .build()))
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();

        ITable accountActivityTable = Table.fromTableName(
                this, "ImportedAccountActivityTable", props.sharedNames().data.accountActivityTableName);
        accountActivityTable.grant(this.accountActivityRecordLambda.ingestLambda, "dynamodb:PutItem");

        cfnOutput(
                this, "AccountActivityRecordLambdaArn", this.accountActivityRecordLambda.ingestLambda.getFunctionArn());

        Lambda.stackAlarms(
                this,
                props.resourceNamePrefix(),
                "activity",
                List.of(
                        this.telegramForwarderLambda,
                        this.signInActivityPublishLambda,
                        this.accountActivityRecordLambda));

        infof("ActivityStack %s created successfully for %s", this.getNode().getId(), props.resourceNamePrefix());
    }
}
