/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability OPS-118 Provision the Observability stack in us-east-1
// - **Use when:** a CloudWatch resource must live in us-east-1 for a global service such as CloudFront metrics or alarms.
// - **Does:** ObservabilityUE1Stack creates the CloudWatch resources that must live in us-east-1 for global services, such as CloudFront metrics and alarms.
// - **Run:** `npm run cdk:synth-environment`
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/ObservabilityUE1Stack.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/ObservabilityUE1Stack.java, infra/test/java/co/uk/diyaccounting/submit/stacks/ObservabilityUE1StackTest.java
// - **Keywords:** us-east-1, cloudfront metrics, global service alarms, observability
// - **Related:** OPS-117
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;
import static co.uk.diyaccounting.submit.utils.KindCdk.ensureLogGroupWithDependency;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.constructs.LambdaProps;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.RumWebVitalsAlarm;
import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.budgets.CfnBudget;
import software.amazon.awscdk.services.budgets.CfnBudgetsAction;
import software.amazon.awscdk.services.events.CfnRule;
import software.amazon.awscdk.services.events.EventBus;
import software.amazon.awscdk.services.events.EventPattern;
import software.amazon.awscdk.services.events.IEventBus;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.iam.AccountPrincipal;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.ManagedPolicy;
import software.amazon.awscdk.services.iam.PolicyDocument;
import software.amazon.awscdk.services.iam.PolicyDocumentProps;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.oam.CfnSink;
import software.amazon.awscdk.services.sns.Topic;
import software.amazon.awscdk.services.sns.subscriptions.LambdaSubscription;
import software.constructs.Construct;

public class ObservabilityUE1Stack extends Stack {

    public final ILogGroup selfDestructLogGroup;
    public final ILogGroup distributionAccessLogGroup;

    @Value.Immutable
    public interface ObservabilityUE1StackProps extends StackProps, SubmitStackProps {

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

        int logGroupRetentionPeriodDays();

        String baseImageTag();

        // Whether the Health and ACM forward rule exists. Only prod opens issues for those events.
        @Value.Default
        default boolean trustedEventRulesEnabled() {
            return false;
        }

        static ImmutableObservabilityUE1StackProps.Builder builder() {
            return ImmutableObservabilityUE1StackProps.builder();
        }
    }

    public ObservabilityUE1Stack(Construct scope, String id, ObservabilityUE1StackProps props) {
        this(scope, id, null, props);
    }

    public ObservabilityUE1Stack(Construct scope, String id, StackProps stackProps, ObservabilityUE1StackProps props) {
        super(
                scope,
                id,
                StackProps.builder()
                        .env(props.getEnv()) // enforce region from props
                        .description(stackProps != null ? stackProps.getDescription() : null)
                        .stackName(stackProps != null ? stackProps.getStackName() : null)
                        .terminationProtection(stackProps != null ? stackProps.getTerminationProtection() : null)
                        .analyticsReporting(stackProps != null ? stackProps.getAnalyticsReporting() : null)
                        .synthesizer(stackProps != null ? stackProps.getSynthesizer() : null)
                        .crossRegionReferences(stackProps != null ? stackProps.getCrossRegionReferences() : null)
                        .build());

        // Log Group for CloudFront access logs (idempotent creation). Keeps the environment's
        // configured retention rather than the helper default of three days, same reason as the
        // eu-west-2 API access log group: it is the evidence behind its alarms.
        this.distributionAccessLogGroup = ensureLogGroupWithDependency(
                        this,
                        props.resourceNamePrefix() + "-DistributionAccessLogGroup",
                        props.sharedNames().observability.distributionAccessLogGroupName,
                        props.logGroupRetentionPeriodDays())
                .logGroup();

        // Log group for self-destruct operations (idempotent creation). Shared across every
        // deployment in the environment; keeps the environment's configured retention for the
        // same reason (it is the evidence behind the self-destruct log-errors alarm).
        this.selfDestructLogGroup = ensureLogGroupWithDependency(
                        this,
                        props.resourceNamePrefix() + "-SelfDestructLogGroup",
                        props.sharedNames().observability.ue1SelfDestructLogGroupName,
                        props.logGroupRetentionPeriodDays())
                .logGroup();
        infof(
                "ObservabilityStack %s created successfully for %s",
                this.getNode().getId(), props.sharedNames().dashedDeploymentDomainName);

        // Outputs for Observability resources
        // cfnOutput(this, "WebDeploymentLogGroupArn", this.webDeploymentLogGroup.getLogGroupArn());
        cfnOutput(this, "SelfDestructLogGroupArn", this.selfDestructLogGroup.getLogGroupArn());

        // ============================================================================
        // Alarm triage: the Bedrock budgets and the deny action
        // ============================================================================
        // Bedrock spend is charged to the account, so the budgets live here (us-east-1, where every
        // other account-wide, region-agnostic resource in this environment's observability lives),
        // not alongside the triage role in the eu-west-2 stack.

        // Attached to nothing at deploy time - the budget action attaches it to the triage role by
        // name once the account crosses the monthly threshold.
        ManagedPolicy bedrockDenyPolicy = ManagedPolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-AlarmTriageBedrockDenyPolicy")
                .managedPolicyName(props.resourceNamePrefix() + "-alarm-triage-bedrock-deny")
                .statements(List.of(PolicyStatement.Builder.create()
                        .effect(Effect.DENY)
                        .actions(List.of("bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"))
                        .resources(List.of("*"))
                        .build()))
                .build();

        // The role name is a plain string, not a CDK reference: the triage role lives in the other
        // region's stack, and SubmitSharedNames.alarmTriageRoleName is how both stacks agree on it
        // (asserted in SubmitEnvironmentCdkResourceTest and its us-east-1 equivalent).
        String alarmTriageRoleArn = "arn:aws:iam::%s:role/%s"
                .formatted(this.getAccount(), props.sharedNames().observability.alarmTriageRoleName);

        Role budgetsActionRole = Role.Builder.create(this, props.resourceNamePrefix() + "-BudgetsActionRole")
                .roleName(props.resourceNamePrefix() + "-budgets-action-role")
                .assumedBy(new ServicePrincipal("budgets.amazonaws.com"))
                .build();

        budgetsActionRole.addToPolicy(PolicyStatement.Builder.create()
                .sid("AttachDenyPolicyToTriageRole")
                .actions(List.of("iam:AttachRolePolicy", "iam:DetachRolePolicy", "iam:GetRole"))
                .resources(List.of(alarmTriageRoleArn))
                .build());

        budgetsActionRole.addToPolicy(PolicyStatement.Builder.create()
                .sid("ReadDenyPolicy")
                .actions(List.of("iam:GetPolicy"))
                .resources(List.of(bedrockDenyPolicy.getManagedPolicyArn()))
                .build());

        // The budget action's SNS subscriber is required by CfnBudgetsAction. AWS Budgets
        // notifications are plain SNS text with no EventBridge equivalent, and Budgets offers no
        // other subscriber type, so a Lambda bridges this topic to the shared activity bus below
        // rather than the CloudWatch-alarm routing OpsStack owns per deployment.
        Topic bedrockBudgetAlertsTopic = Topic.Builder.create(
                        this, props.resourceNamePrefix() + "-BedrockBudgetAlertsTopic")
                .topicName(props.resourceNamePrefix() + "-bedrock-budget-alerts")
                .displayName("DIY Accounting Submit - Bedrock daily budget")
                .build();

        // Two budgets, not one: AWS Budgets Actions reject a DAILY budget ("AWS Budgets Actions
        // don't support daily granularity budget for now"), so the deny action has to sit on a
        // MONTHLY budget. USD 150 is 30 days of the operator's USD 5/day figure, keeping the same
        // spend rate the action enforces at. The DAILY budget carries no action, only a
        // notification to the same topic, so the operator still hears about a bad day before the
        // month-level enforcement would trip.
        //
        // Both budgets filter on Service: ["Amazon Bedrock"]. The Nova models the triage and
        // review roles invoke are first-party and bill under that service (Cost Explorer,
        // 2026-11-03 to 2026-11-10: USD 2.19 under "Amazon Bedrock", none under AWS Marketplace).
        String bedrockMonthlyBudgetName = props.envName() + "-env-bedrock-monthly";

        CfnBudget.Builder.create(this, props.resourceNamePrefix() + "-BedrockMonthlyBudget")
                .budget(CfnBudget.BudgetDataProperty.builder()
                        .budgetName(bedrockMonthlyBudgetName)
                        .budgetType("COST")
                        .timeUnit("MONTHLY")
                        .budgetLimit(CfnBudget.SpendProperty.builder()
                                .amount(150)
                                .unit("USD")
                                .build())
                        .costFilters(Map.of("Service", List.of("Amazon Bedrock")))
                        .build())
                .build();

        CfnBudgetsAction.Builder.create(this, props.resourceNamePrefix() + "-BedrockDenyAction")
                .budgetName(bedrockMonthlyBudgetName)
                .actionType("APPLY_IAM_POLICY")
                .approvalModel("AUTOMATIC")
                .notificationType("ACTUAL")
                .actionThreshold(CfnBudgetsAction.ActionThresholdProperty.builder()
                        .value(100)
                        .type("PERCENTAGE")
                        .build())
                .executionRoleArn(budgetsActionRole.getRoleArn())
                .definition(CfnBudgetsAction.DefinitionProperty.builder()
                        .iamActionDefinition(CfnBudgetsAction.IamActionDefinitionProperty.builder()
                                .policyArn(bedrockDenyPolicy.getManagedPolicyArn())
                                .roles(List.of(
                                        props.sharedNames().observability.alarmTriageRoleName,
                                        props.sharedNames().observability.quarantineReaderRoleName,
                                        props.sharedNames().observability.dashboardReviewRoleName))
                                .build())
                        .build())
                .subscribers(List.of(CfnBudgetsAction.SubscriberProperty.builder()
                        .type("SNS")
                        .address(bedrockBudgetAlertsTopic.getTopicArn())
                        .build()))
                .build();

        String bedrockDailyBudgetName = props.envName() + "-env-bedrock-daily";

        CfnBudget.Builder.create(this, props.resourceNamePrefix() + "-BedrockDailyBudget")
                .budget(CfnBudget.BudgetDataProperty.builder()
                        .budgetName(bedrockDailyBudgetName)
                        .budgetType("COST")
                        .timeUnit("DAILY")
                        .budgetLimit(CfnBudget.SpendProperty.builder()
                                .amount(5)
                                .unit("USD")
                                .build())
                        .costFilters(Map.of("Service", List.of("Amazon Bedrock")))
                        .build())
                .notificationsWithSubscribers(List.of(CfnBudget.NotificationWithSubscribersProperty.builder()
                        .notification(CfnBudget.NotificationProperty.builder()
                                .notificationType("ACTUAL")
                                .comparisonOperator("GREATER_THAN")
                                .threshold(99)
                                .thresholdType("PERCENTAGE")
                                .build())
                        .subscribers(List.of(CfnBudget.SubscriberProperty.builder()
                                .subscriptionType("SNS")
                                .address(bedrockBudgetAlertsTopic.getTopicArn())
                                .build()))
                        .build()))
                .build();

        cfnOutput(this, "BedrockBudgetAlertsTopicArn", bedrockBudgetAlertsTopic.getTopicArn());

        // ============================================================================
        // Bedrock budget alerts reaching Telegram
        // ============================================================================
        // The WAF and certificate alarms in EdgeStack reach Telegram by forwarding their
        // us-east-1 "CloudWatch Alarm State Change" events cross-region to OpsStack's
        // AlarmStateChangeRule, but that rule (like the rest of OpsStack) is created once per
        // app deployment - there is no persistent env-level equivalent to forward a CloudWatch
        // alarm into, and a budget threshold breach has no CloudWatch alarm to raise in the first
        // place (Budgets does not publish a per-budget metric). The env-level path that already
        // survives every deployment is the shared activity bus ActivityStack creates: OpsStack's
        // ActivityTelegramRule reads it in every live deployment and needs no alarm-name prefix
        // match, only detail-type "ActivityEvent". This Lambda is the bridge from the budget
        // topic's plain SNS text to that contract, the same role wafScanDetect.js plays for a WAF
        // finding raised in this same region (see EdgeStack).
        var budgetAlertForwardFunctionName = props.resourceNamePrefix() + "-bedrock-budget-alert-forward";
        var budgetAlertForwardEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ACTIVITY_BUS_REGION", "eu-west-2");

        var budgetAlertForwardLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(budgetAlertForwardFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ue1EcrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ue1EcrRepositoryArn)
                        .ingestFunctionName(budgetAlertForwardFunctionName)
                        .ingestHandler("app/functions/ops/bedrockBudgetAlertForward.handler")
                        .ingestLambdaArn("arn:aws:lambda:us-east-1:" + this.getAccount() + ":function:"
                                + budgetAlertForwardFunctionName)
                        .ingestProvisionedConcurrencyAliasArn("arn:aws:lambda:us-east-1:" + this.getAccount()
                                + ":function:" + budgetAlertForwardFunctionName + ":"
                                + props.sharedNames().provisionedConcurrencyAliasName)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.seconds(10))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(budgetAlertForwardEnv)
                        .build());

        // Cross-region PutEvents: the activity bus lives in eu-west-2, this Lambda runs in
        // us-east-1 (the budget itself is account-wide, but Bedrock spend and the deny action's
        // execution role live where this stack does). Scoped to this environment's own activity
        // bus, not every bus in the account.
        String activityBusArn = "arn:aws:events:eu-west-2:" + this.getAccount() + ":event-bus/"
                + props.sharedNames().activity.activityBusName;
        budgetAlertForwardLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());

        bedrockBudgetAlertsTopic.addSubscription(new LambdaSubscription(budgetAlertForwardLambda.ingestLambda));

        Lambda.stackAlarms(this, props.resourceNamePrefix(), "obs-ue1", List.of(budgetAlertForwardLambda));

        cfnOutput(this, "BedrockBudgetAlertForwardLambdaArn", budgetAlertForwardLambda.ingestLambda.getFunctionArn());
        infof(
                "Subscribed Bedrock budget alert forward Lambda %s to %s",
                budgetAlertForwardLambda.ingestLambda.getNode().getId(), bedrockBudgetAlertsTopic.getTopicName());

        // ============================================================================
        // Environment alarms: forwarded once to eu-west-2
        // ============================================================================
        // CloudWatch alarm state changes are regional. This rule sends this Region's environment
        // alarms ({env}-env-*) to the account's default bus in eu-west-2, where
        // ObservabilityStack's alarm state change rule sends them to Telegram and, in prod, to a
        // GitHub issue. Each deployment's EdgeStack forwards only that deployment's own alarms.
        IEventBus alarmForwardDefaultBus = EventBus.fromEventBusArn(
                this,
                props.resourceNamePrefix() + "-AlarmForwardDefaultBus",
                "arn:aws:events:eu-west-2:" + this.getAccount() + ":event-bus/default");
        Rule.Builder.create(this, props.resourceNamePrefix() + "-AlarmForwardRule")
                .ruleName(props.sharedNames().observability.envAlarmForwardRuleName)
                .description("Forward environment alarm state changes to the eu-west-2 default event bus")
                .eventPattern(EventPattern.builder()
                        .source(List.of("aws.cloudwatch"))
                        .detailType(List.of("CloudWatch Alarm State Change"))
                        .detail(Map.of(
                                "alarmName",
                                List.of(Map.of("prefix", props.sharedNames().envResourceNamePrefix + "-"))))
                        .build())
                .targets(List.of(new software.amazon.awscdk.services.events.targets.EventBus(alarmForwardDefaultBus)))
                .build();

        // ============================================================================
        // Trusted events: global AWS Health and ACM notices
        // ============================================================================
        // Health publishes global events (IAM, billing, account) in us-east-1 only, and
        // CloudFront certificates sit in this Region, so this rule forwards both across the
        // account's default bus in eu-west-2, where ObservabilityStack's rule feeds the trusted
        // event function. The targets.EventBus construct creates the role EventBridge needs to
        // put events onto the cross-region bus.
        if (props.trustedEventRulesEnabled()) {
            IEventBus trustedEventDefaultBus = EventBus.fromEventBusArn(
                    this,
                    props.resourceNamePrefix() + "-TrustedEventDefaultBus",
                    "arn:aws:events:eu-west-2:" + this.getAccount() + ":event-bus/default");

            Rule.Builder.create(this, props.resourceNamePrefix() + "-TrustedEventsForwardRule")
                    .ruleName(props.sharedNames().observability.trustedEventForwardRuleName)
                    .description("Forward AWS Health and ACM notices to the eu-west-2 default event bus")
                    .eventPattern(EventPattern.builder()
                            .source(List.of("aws.health", "aws.acm"))
                            .detailType(List.of(
                                    "AWS Health Event",
                                    "AWS Health Abuse Event",
                                    "ACM Certificate Approaching Expiration",
                                    "ACM Certificate Expired",
                                    "ACM Certificate Renewal Action Required",
                                    "ACM Certificate Revoked"))
                            .build())
                    .targets(List.of(
                            new software.amazon.awscdk.services.events.targets.EventBus(trustedEventDefaultBus)))
                    .build();
        }

        // ============================================================================
        // Security detections: global-service CloudTrail events
        // ============================================================================
        // EventBridge receives a CloudTrail event only in the Region of the call, and global
        // services (IAM, console sign-in) deliver theirs here. Each CIS detector's rule is repeated
        // in this Region and forwards its matches to the eu-west-2 default bus, where
        // SecurityDetectionStack's rule of the same name writes them to the detections log group.
        // One role puts events on that bus for every rule.
        if (Boolean.parseBoolean(props.cloudTrailEnabled())) {
            IEventBus detectionsDefaultBus = EventBus.fromEventBusArn(
                    this,
                    props.resourceNamePrefix() + "-DetectionsDefaultBus",
                    "arn:aws:events:eu-west-2:" + this.getAccount() + ":event-bus/default");
            Role detectionsForwardRole = Role.Builder.create(
                            this, props.resourceNamePrefix() + "-DetectionsForwardRole")
                    .assumedBy(new ServicePrincipal("events.amazonaws.com"))
                    .build();
            for (SecurityDetectionStack.CisControl control : SecurityDetectionStack.CIS_CONTROLS) {
                Rule forwardRule = Rule.Builder.create(
                                this, props.resourceNamePrefix() + "-DetectForward-" + control.slug())
                        .ruleName(SecurityDetectionStack.detectionRuleName(
                                props.resourceNamePrefix(), "cis-" + control.slug()))
                        .description("Forward the CloudTrail events the cis-" + control.slug()
                                + " security metric filter counts to the eu-west-2 default event bus")
                        .eventPattern(
                                EventPattern.builder().detail(control.detail()).build())
                        .targets(List.of(new software.amazon.awscdk.services.events.targets.EventBus(
                                detectionsDefaultBus,
                                software.amazon.awscdk.services.events.targets.EventBusProps.builder()
                                        .role(detectionsForwardRole)
                                        .build())))
                        .build();
                if (control.countsReads()) {
                    ((CfnRule) forwardRule.getNode().getDefaultChild())
                            .setState("ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS");
                }
            }
        }

        // ============================================================================
        // Cross-account CloudWatch: the spreadsheets site's RUM metrics
        // ============================================================================
        // The spreadsheets site's CloudWatch RUM app monitor lives in its own AWS account, in
        // this same us-east-1 region. CloudWatch reads another account's metrics only through
        // cross-account observability (OAM): this sink admits the spreadsheets account and the
        // gateway account (diyaccounting.co.uk's own RUM monitor), each of which then creates a
        // link to it. A CloudWatch alarm on a cross-account metric must live in
        // the metric's own Region (a dashboard widget can cross both account and Region, an
        // alarm cannot), so the alarms sit here rather than in the eu-west-2 ObservabilityStack,
        // which only graphs these same metrics.
        String spreadsheetsAccountId = "064390746177"; // spreadsheets.diyaccounting.co.uk's AWS account
        String gatewayAccountId = "283165661847"; // diyaccounting.co.uk's AWS account

        PolicyDocument spreadsheetsSinkPolicy = new PolicyDocument(PolicyDocumentProps.builder()
                .statements(List.of(PolicyStatement.Builder.create()
                        .effect(Effect.ALLOW)
                        .principals(List.of(
                                new AccountPrincipal(spreadsheetsAccountId), new AccountPrincipal(gatewayAccountId)))
                        .actions(List.of("oam:CreateLink", "oam:UpdateLink"))
                        .resources(List.of("*"))
                        .conditions(Map.of(
                                "ForAllValues:StringEquals",
                                Map.of("oam:ResourceTypes", List.of("AWS::CloudWatch::Metric"))))
                        .build()))
                .build());

        CfnSink spreadsheetsMetricsSink = CfnSink.Builder.create(
                        this, props.resourceNamePrefix() + "-SpreadsheetsMetricsSink")
                .name(props.resourceNamePrefix() + "-spreadsheets-metrics")
                .policy(spreadsheetsSinkPolicy)
                .build();

        cfnOutput(this, "SpreadsheetsMetricsSinkArn", spreadsheetsMetricsSink.getAttrArn());

        // The three web-vitals alarms, same shape as ObservabilityStack's own RUM alarms
        // (RumLcpP75Alarm, RumClsP75Alarm; see RumWebVitalsAlarm), but on the spreadsheets account's AWS/RUM metrics:
        // CloudWatch refuses an alarm on another account's metric until that account has linked
        // to this sink, and only accepts the metric with the source account id set on it via
        // Metric.account().
        String spreadsheetsRumAppName = "prod".equals(props.envName()) ? "spreadsheets-web" : "ci-spreadsheets-web";

        RumWebVitalsAlarm.create(
                this,
                props.resourceNamePrefix() + "-SpreadsheetsRumLcpP75Alarm",
                props.resourceNamePrefix() + "-spreadsheets-rum-lcp-p75",
                "WebVitalsLargestContentfulPaint",
                spreadsheetsRumAppName,
                spreadsheetsAccountId,
                "us-east-1",
                4000, // 4s
                "Spreadsheets RUM p75 LCP > 4s");

        RumWebVitalsAlarm.create(
                this,
                props.resourceNamePrefix() + "-SpreadsheetsRumInpP75Alarm",
                props.resourceNamePrefix() + "-spreadsheets-rum-inp-p75",
                "WebVitalsInteractionToNextPaint",
                spreadsheetsRumAppName,
                spreadsheetsAccountId,
                "us-east-1",
                500, // 500ms
                "Spreadsheets RUM p75 INP > 500ms");

        RumWebVitalsAlarm.create(
                this,
                props.resourceNamePrefix() + "-SpreadsheetsRumClsP75Alarm",
                props.resourceNamePrefix() + "-spreadsheets-rum-cls-p75",
                "WebVitalsCumulativeLayoutShift",
                spreadsheetsRumAppName,
                spreadsheetsAccountId,
                "us-east-1",
                0.25, // CLS "needs improvement" boundary
                "Spreadsheets RUM p75 CLS > 0.25");
    }
}
