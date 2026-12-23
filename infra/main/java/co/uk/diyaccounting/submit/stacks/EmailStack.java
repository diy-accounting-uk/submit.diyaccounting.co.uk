/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability OPS-182 Provision the customer email sender
// - **Use when:** the SES identity, the DNS records for mail, the customer email queue or its workers need a change.
// - **Does:** EmailStack.java is an environment stack. It creates the SES domain identity with DKIM and a custom MAIL FROM domain, and the Route53 records through the root role. It also creates the request queue, the send worker and the bounce and complaint handler. For DMARC reports it creates the reports bucket, the weekly check Lambda with its Monday schedule and two alarms, and in prod the SES receipt rule set for rua@dmarc, its activation and the dmarc MX record.
// - **Run:** no command; deploy-environment.yml runs its deploy-email job
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/EmailStack.java:EmailStack`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/EmailStack.java, infra/main/java/co/uk/diyaccounting/submit/names/EmailNames.java, infra/test/java/co/uk/diyaccounting/submit/stacks/EmailStackTest.java
// - **Keywords:** ses, email identity, dkim, mail from, configuration set, customer email queue, route53 mail records, dmarc, receipt rule, rua
// - **Related:** SITE-27, OPS-127, OPS-219
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.constructs.LambdaProps;
import co.uk.diyaccounting.submit.names.EmailNames;
import co.uk.diyaccounting.submit.utils.KindCdk;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.Route53AliasUpsert;
import co.uk.diyaccounting.submit.utils.Route53AliasUpsert.DnsRecordSet;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Fn;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.customresources.AwsCustomResource;
import software.amazon.awscdk.customresources.AwsSdkCall;
import software.amazon.awscdk.customresources.PhysicalResourceId;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.Metric;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.dynamodb.ITable;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.events.CronOptions;
import software.amazon.awscdk.services.events.EventBus;
import software.amazon.awscdk.services.events.EventPattern;
import software.amazon.awscdk.services.events.IEventBus;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.events.RuleTargetInput;
import software.amazon.awscdk.services.events.Schedule;
import software.amazon.awscdk.services.events.targets.LambdaFunction;
import software.amazon.awscdk.services.events.targets.SqsQueue;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.lambda.Permission;
import software.amazon.awscdk.services.lambda.eventsources.SqsEventSource;
import software.amazon.awscdk.services.route53.HostedZone;
import software.amazon.awscdk.services.route53.HostedZoneAttributes;
import software.amazon.awscdk.services.route53.IHostedZone;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.LifecycleRule;
import software.amazon.awscdk.services.ses.CfnReceiptRule;
import software.amazon.awscdk.services.ses.CfnReceiptRuleSet;
import software.amazon.awscdk.services.ses.ConfigurationSet;
import software.amazon.awscdk.services.ses.ConfigurationSetEventDestinationOptions;
import software.amazon.awscdk.services.ses.DkimIdentity;
import software.amazon.awscdk.services.ses.EasyDkimSigningKeyLength;
import software.amazon.awscdk.services.ses.EmailIdentity;
import software.amazon.awscdk.services.ses.EmailSendingEvent;
import software.amazon.awscdk.services.ses.EventDestination;
import software.amazon.awscdk.services.ses.Identity;
import software.amazon.awscdk.services.ses.MailFromBehaviorOnMxFailure;
import software.amazon.awscdk.services.sns.Topic;
import software.amazon.awscdk.services.sns.subscriptions.LambdaSubscription;
import software.amazon.awscdk.services.sqs.DeadLetterQueue;
import software.amazon.awscdk.services.sqs.Queue;
import software.amazon.awscdk.services.sqs.QueueEncryption;
import software.amazon.awscdk.services.ssm.StringParameter;
import software.constructs.Construct;

/**
 * Sends the customer's email after a key event. One sender serves every deployment of an
 * environment: an SES domain identity with a custom MAIL FROM domain, a queue the activity bus
 * feeds, the worker that sends, and the Lambda that reads bounce and complaint events.
 */
public class EmailStack extends Stack {

    public final EmailIdentity identity;
    public final ConfigurationSet configurationSet;
    public final Topic eventsTopic;
    public final Queue queue;
    public final Queue deadLetterQueue;
    public final Lambda sendLambda;
    public final Lambda eventLambda;
    public final Bucket dmarcReportsBucket;
    public final Lambda dmarcLambda;
    public final Bucket bookInboxMailBucket;
    public final Lambda bookInboxLambda;

    @Value.Immutable
    public interface EmailStackProps extends StackProps, SubmitStackProps {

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

        String hostedZoneName();

        String hostedZoneId();

        /** Address that receives a copy of selected emails. Blank sends no copy. */
        @Value.Default
        default String operatorNotifyEmail() {
            return "";
        }

        static ImmutableEmailStackProps.Builder builder() {
            return ImmutableEmailStackProps.builder();
        }
    }

    public EmailStack(final Construct scope, final String id, final EmailStackProps props) {
        super(scope, id, props);

        var names = props.sharedNames().email;
        var prefix = props.resourceNamePrefix();
        String domain = props.hostedZoneName();
        String senderAddress = EmailNames.SENDER_LOCAL_PART + "@" + domain;
        String mailFromDomain = EmailNames.MAIL_FROM_SUBDOMAIN + "." + domain;
        String senderDisplay = "DIY Accounting <" + senderAddress + ">";
        String dmarcDomain = EmailNames.DMARC_SUBDOMAIN + "." + domain;
        String bookInboxDomain = names.bookInboxDomain;
        // ci and prod verify the same domain and the rua address has one MX, so only prod receives
        // the DMARC reports. Each account has its own active receipt rule set, so every environment
        // receives mail for its own book inbox host.
        boolean receivesDmarcReports = "prod".equals(props.envName());

        // ============================================================================
        // SES identity: domain, DKIM, custom MAIL FROM, configuration set
        // ============================================================================
        this.eventsTopic = Topic.Builder.create(this, prefix + "-CustomerEmailEventsTopic")
                .topicName(names.eventsTopicName)
                .enforceSsl(true)
                .build();

        this.configurationSet = ConfigurationSet.Builder.create(this, prefix + "-CustomerEmailConfigurationSet")
                .configurationSetName(names.configurationSetName)
                .reputationMetrics(true)
                .sendingEnabled(true)
                .build();
        this.configurationSet.addEventDestination(
                prefix + "-CustomerEmailEventDestination",
                ConfigurationSetEventDestinationOptions.builder()
                        .destination(EventDestination.snsTopic(this.eventsTopic))
                        .events(List.of(
                                EmailSendingEvent.BOUNCE,
                                EmailSendingEvent.COMPLAINT,
                                EmailSendingEvent.REJECT,
                                EmailSendingEvent.RENDERING_FAILURE,
                                EmailSendingEvent.DELIVERY_DELAY))
                        .build());

        this.identity = EmailIdentity.Builder.create(this, prefix + "-CustomerEmailIdentity")
                .identity(Identity.domain(domain))
                .dkimIdentity(DkimIdentity.easyDkim(EasyDkimSigningKeyLength.RSA_2048_BIT))
                .mailFromDomain(mailFromDomain)
                .mailFromBehaviorOnMxFailure(MailFromBehaviorOnMxFailure.USE_DEFAULT_VALUE)
                .configurationSet(this.configurationSet)
                .build();

        // ============================================================================
        // DNS: the zone is in the management account; the root Route53 role writes to it
        // ============================================================================
        IHostedZone hostedZone = HostedZone.fromHostedZoneAttributes(
                this,
                prefix + "-HostedZone",
                HostedZoneAttributes.builder()
                        .hostedZoneId(props.hostedZoneId())
                        .zoneName(props.hostedZoneName())
                        .build());
        var records = new ArrayList<DnsRecordSet>();
        this.identity
                .getDkimRecords()
                .forEach(record ->
                        records.add(new DnsRecordSet(record.getName(), "CNAME", 300L, List.of(record.getValue()))));
        records.add(new DnsRecordSet(
                mailFromDomain, "MX", 300L, List.of("10 feedback-smtp." + this.getRegion() + ".amazonses.com")));
        records.add(new DnsRecordSet(mailFromDomain, "TXT", 300L, List.of("\"v=spf1 include:amazonses.com ~all\"")));
        if (receivesDmarcReports) {
            records.add(new DnsRecordSet(
                    dmarcDomain, "MX", 300L, List.of("10 inbound-smtp." + this.getRegion() + ".amazonaws.com")));
        }
        records.add(new DnsRecordSet(
                bookInboxDomain, "MX", 300L, List.of("10 inbound-smtp." + this.getRegion() + ".amazonaws.com")));
        Route53AliasUpsert.upsertRecords(this, "CustomerEmail", hostedZone, records);

        // ============================================================================
        // Queue between the activity bus and the worker
        // ============================================================================
        this.deadLetterQueue = Queue.Builder.create(this, prefix + "-CustomerEmailDeadLetterQueue")
                .queueName(names.deadLetterQueueName)
                .encryption(QueueEncryption.SQS_MANAGED)
                .enforceSsl(true)
                .retentionPeriod(Duration.days(14))
                .build();
        this.queue = Queue.Builder.create(this, prefix + "-CustomerEmailQueue")
                .queueName(names.queueName)
                .encryption(QueueEncryption.SQS_MANAGED)
                .enforceSsl(true)
                .visibilityTimeout(Duration.seconds(180))
                .retentionPeriod(Duration.days(4))
                .deadLetterQueue(DeadLetterQueue.builder()
                        .queue(this.deadLetterQueue)
                        .maxReceiveCount(5)
                        .build())
                .build();

        IEventBus activityBus =
                EventBus.fromEventBusName(this, "ActivityBus", props.sharedNames().activity.activityBusName);
        Rule.Builder.create(this, "CustomerEmailRequestRule")
                .ruleName(prefix + "-customer-email-request")
                .eventBus(activityBus)
                .eventPattern(EventPattern.builder()
                        .detailType(List.of("CustomerEmailRequest"))
                        .build())
                .targets(List.of(SqsQueue.Builder.create(this.queue)
                        .message(RuleTargetInput.fromEventPath("$.detail"))
                        .deadLetterQueue(this.deadLetterQueue)
                        .build()))
                .build();

        // ============================================================================
        // Worker Lambda: reads the queue and sends
        // ============================================================================
        String userPoolId = StringParameter.valueForStringParameter(this, names.userPoolIdParameterName);
        var sendRequiredEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("RECEIPTS_DYNAMODB_TABLE_NAME", props.sharedNames().data.receiptsTableName)
                .with("COGNITO_USER_POOL_ID", userPoolId)
                .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                .with("CUSTOMER_EMAIL_FROM", senderDisplay)
                .with("CUSTOMER_EMAIL_CONFIGURATION_SET", names.configurationSetName);
        // Blank is a value the worker reads: no operator copy, and no test sink, so test traffic
        // sends nothing.
        var sendEnv = new HashMap<String, String>(sendRequiredEnv);
        sendEnv.put("CUSTOMER_EMAIL_OPERATOR_COPY_TO", props.operatorNotifyEmail());
        sendEnv.put("CUSTOMER_EMAIL_TEST_SINK", "ci".equals(props.envName()) ? "success@simulator.amazonses.com" : "");
        this.sendLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(names.sendLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(names.sendLambdaFunctionName)
                        .ingestHandler(names.sendLambdaHandler)
                        .ingestLambdaArn(names.sendLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(names.sendProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.seconds(30))
                        .ingestMemorySize(512)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(sendEnv)
                        .errorsAlarmEvaluationPeriods(3)
                        .errorsAlarmDatapointsToAlarm(2)
                        .build());
        this.sendLambda.ingestLambdaAlias.addEventSource(SqsEventSource.Builder.create(this.queue)
                .batchSize(1)
                .maxConcurrency(2)
                .build());

        // The domain identity would let the role send as any address at the domain, so the
        // condition pins the sender.
        this.sendLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("SendFromSupportAddress")
                .effect(Effect.ALLOW)
                .actions(List.of("ses:SendEmail"))
                .resources(List.of(
                        this.identity.getEmailIdentityArn(),
                        "arn:aws:ses:%s:%s:configuration-set/%s"
                                .formatted(this.getRegion(), this.getAccount(), names.configurationSetName)))
                .conditions(Map.of("StringEquals", Map.of("ses:FromAddress", senderAddress)))
                .build());
        // ses:GetAccount has no resource type.
        this.sendLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadSesAccount")
                .effect(Effect.ALLOW)
                .actions(List.of("ses:GetAccount"))
                .resources(List.of("*"))
                .build());
        this.sendLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("LookUpUserInPool")
                .effect(Effect.ALLOW)
                .actions(List.of("cognito-idp:ListUsers"))
                .resources(List.of("arn:aws:cognito-idp:%s:%s:userpool/%s"
                        .formatted(this.getRegion(), this.getAccount(), userPoolId)))
                .build());
        ITable receiptsTable =
                Table.fromTableName(this, "ImportedReceiptsTable", props.sharedNames().data.receiptsTableName);
        receiptsTable.grant(this.sendLambda.ingestLambda, "dynamodb:GetItem");
        this.sendLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("PutActivityEvents")
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBus.getEventBusArn()))
                .build());
        SubHashSaltHelper.grantSaltAccess(
                this.sendLambda.ingestLambda, this.getRegion(), this.getAccount(), props.envName());

        // ============================================================================
        // Event Lambda: bounces and complaints from the configuration set
        // ============================================================================
        var eventEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName);
        this.eventLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(names.eventLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(names.eventLambdaFunctionName)
                        .ingestHandler(names.eventLambdaHandler)
                        .ingestLambdaArn(names.eventLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(names.eventProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.seconds(10))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(eventEnv)
                        .errorsAlarmEvaluationPeriods(3)
                        .errorsAlarmDatapointsToAlarm(2)
                        .build());
        this.eventLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("PutActivityEvents")
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBus.getEventBusArn()))
                .build());
        SubHashSaltHelper.grantSaltAccess(
                this.eventLambda.ingestLambda, this.getRegion(), this.getAccount(), props.envName());
        this.eventsTopic.addSubscription(new LambdaSubscription(this.eventLambda.ingestLambda));

        // ============================================================================
        // DMARC reports: SES receives rua@dmarc into the bucket; a weekly Lambda reads them
        // ============================================================================
        this.dmarcReportsBucket = Bucket.Builder.create(this, prefix + "-DmarcReportsBucket")
                .bucketName(names.dmarcReportsBucketName)
                .encryption(BucketEncryption.S3_MANAGED)
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .enforceSsl(true)
                .versioned(false)
                .removalPolicy(RemovalPolicy.DESTROY)
                .autoDeleteObjects(true)
                .lifecycleRules(List.of(
                        LifecycleRule.builder()
                                .id("ExpireInboundReports")
                                .prefix("inbound/")
                                .expiration(Duration.days(90))
                                .build(),
                        LifecycleRule.builder()
                                .id("ExpireWeeklySummaries")
                                .prefix("weekly/")
                                .expiration(Duration.days(400))
                                .build()))
                .build();

        var inboundRuleSet = CfnReceiptRuleSet.Builder.create(this, prefix + "-InboundReceiptRuleSet")
                .ruleSetName(names.inboundReceiptRuleSetName)
                .build();
        CfnReceiptRule dmarcRule = null;
        if (receivesDmarcReports) {
            String dmarcRecipient = EmailNames.DMARC_RECIPIENT_LOCAL_PART + "@" + dmarcDomain;
            String receiptRuleArn = "arn:aws:ses:%s:%s:receipt-rule-set/%s:receipt-rule/%s"
                    .formatted(
                            this.getRegion(),
                            this.getAccount(),
                            names.inboundReceiptRuleSetName,
                            names.dmarcReceiptRuleName);
            this.dmarcReportsBucket.addToResourcePolicy(PolicyStatement.Builder.create()
                    .sid("SesWritesDmarcReports")
                    .effect(Effect.ALLOW)
                    .principals(List.of(new ServicePrincipal("ses.amazonaws.com")))
                    .actions(List.of("s3:PutObject"))
                    .resources(List.of(this.dmarcReportsBucket.arnForObjects("inbound/*")))
                    .conditions(Map.of(
                            "StringEquals",
                            Map.of("aws:SourceAccount", this.getAccount(), "aws:SourceArn", receiptRuleArn)))
                    .build());

            var rule = CfnReceiptRule.Builder.create(this, prefix + "-DmarcReceiptRule")
                    .ruleSetName(names.inboundReceiptRuleSetName)
                    .rule(CfnReceiptRule.RuleProperty.builder()
                            .name(names.dmarcReceiptRuleName)
                            .enabled(true)
                            .recipients(List.of(dmarcRecipient))
                            .scanEnabled(true)
                            .tlsPolicy("Optional")
                            .actions(List.of(CfnReceiptRule.ActionProperty.builder()
                                    .s3Action(CfnReceiptRule.S3ActionProperty.builder()
                                            .bucketName(this.dmarcReportsBucket.getBucketName())
                                            .objectKeyPrefix("inbound/")
                                            .build())
                                    .build()))
                            .build())
                    .build();
            rule.addDependency(inboundRuleSet);
            // SES checks at rule creation that it may write to the bucket.
            rule.getNode().addDependency(this.dmarcReportsBucket.getPolicy());
            dmarcRule = rule;
        }

        // The SES selectors are the first label of each Easy DKIM record name.
        var sesDkimSelectors = this.identity.getDkimRecords().stream()
                .map(record -> Fn.select(0, Fn.split(".", record.getName())))
                .toList();
        var dmarcEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("DMARC_REPORTS_BUCKET_NAME", names.dmarcReportsBucketName)
                .with("DMARC_DOMAIN", domain)
                .with("DMARC_SES_DKIM_SELECTORS", Fn.join(",", sesDkimSelectors));
        this.dmarcLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(names.dmarcLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(names.dmarcLambdaFunctionName)
                        .ingestHandler(names.dmarcLambdaHandler)
                        .ingestLambdaArn(names.dmarcLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(names.dmarcProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.seconds(120))
                        .ingestMemorySize(512)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(dmarcEnv)
                        .build());
        this.dmarcLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ListInboundReports")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(this.dmarcReportsBucket.getBucketArn()))
                .conditions(Map.of("StringEquals", Map.of("s3:prefix", "inbound/")))
                .build());
        this.dmarcLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadInboundReports")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(this.dmarcReportsBucket.arnForObjects("inbound/*")))
                .build());
        this.dmarcLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("WriteWeeklySummary")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:PutObject"))
                .resources(List.of(this.dmarcReportsBucket.arnForObjects("weekly/*")))
                .build());
        this.dmarcLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("PutDmarcNotice")
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBus.getEventBusArn()))
                .build());
        Rule.Builder.create(this, prefix + "-DmarcWeeklySchedule")
                .ruleName(names.dmarcLambdaFunctionName + "-schedule")
                .description("Read the week's DMARC reports every Monday")
                .schedule(Schedule.cron(CronOptions.builder()
                        .minute("0")
                        .hour("7")
                        .weekDay("MON")
                        .build()))
                .targets(List.of(LambdaFunction.Builder.create(this.dmarcLambda.ingestLambda)
                        .build()))
                .build();

        dmarcAlarm(
                prefix + "-DmarcOurMailFailingAlarm",
                names.dmarcOurMailFailingAlarmName,
                "OurMailFailing",
                "Google Workspace or Amazon SES mail failed DKIM in this week's DMARC reports; the rows are in weekly/<run date>.json in "
                        + names.dmarcReportsBucketName);
        dmarcAlarm(
                prefix + "-DmarcNewPassingSourceAlarm",
                names.dmarcNewPassingSourceAlarmName,
                "NewPassingSource",
                "A sender that is neither Google Workspace nor Amazon SES passed DMARC for the domain this week; the rows are in weekly/<run date>.json in "
                        + names.dmarcReportsBucketName);

        // ============================================================================
        // Book inbox: mail to <token>@inbox.<domain> is stored at mail/<messageId> by the receipt
        // rule's S3 action, then its Lambda action stores each attached file in the book the token
        // names, under the book's documents/ in the books bucket.
        // ============================================================================
        this.bookInboxMailBucket = Bucket.Builder.create(this, prefix + "-BookInboxMailBucket")
                .bucketName(names.bookInboxMailBucketName)
                .encryption(BucketEncryption.S3_MANAGED)
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .enforceSsl(true)
                .versioned(false)
                .removalPolicy(RemovalPolicy.DESTROY)
                .autoDeleteObjects(true)
                .lifecycleRules(List.of(LifecycleRule.builder()
                        .id("ExpireInboundMail")
                        .prefix("mail/")
                        .expiration(Duration.days(7))
                        .build()))
                .build();
        String diyaGlBucketArn = "arn:aws:s3:::" + props.sharedNames().data.diyaGlBucketName;
        var bookInboxEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("BOOK_INBOX_MAIL_BUCKET_NAME", names.bookInboxMailBucketName)
                .with("BOOK_INBOX_DOMAIN", bookInboxDomain)
                .with("DIYA_GL_BUCKET_NAME", props.sharedNames().data.diyaGlBucketName);
        this.bookInboxLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(names.bookInboxLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(names.bookInboxLambdaFunctionName)
                        .ingestHandler(names.bookInboxLambdaHandler)
                        .ingestLambdaArn(names.bookInboxLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(names.bookInboxProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.seconds(60))
                        .ingestMemorySize(1024)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(bookInboxEnv)
                        .build());
        this.bookInboxLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadInboundMail")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(this.bookInboxMailBucket.arnForObjects("mail/*")))
                .build());
        this.bookInboxLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("WriteBookDocuments")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:PutObject", "s3:PutObjectTagging"))
                .resources(List.of(diyaGlBucketArn + "/users/*/books/*"))
                .build());
        this.bookInboxLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadInboxTokens")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(diyaGlBucketArn + "/inbox/*"))
                .build());
        // ListBucket lets a read of a missing token or book answer NoSuchKey instead of AccessDenied.
        this.bookInboxLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ListBooksBucket")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());

        String bookInboxRuleArn = "arn:aws:ses:%s:%s:receipt-rule-set/%s:receipt-rule/%s"
                .formatted(
                        this.getRegion(),
                        this.getAccount(),
                        names.inboundReceiptRuleSetName,
                        names.bookInboxReceiptRuleName);
        this.bookInboxMailBucket.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid("SesWritesBookInboxMail")
                .effect(Effect.ALLOW)
                .principals(List.of(new ServicePrincipal("ses.amazonaws.com")))
                .actions(List.of("s3:PutObject"))
                .resources(List.of(this.bookInboxMailBucket.arnForObjects("mail/*")))
                .conditions(Map.of(
                        "StringEquals",
                        Map.of("aws:SourceAccount", this.getAccount(), "aws:SourceArn", bookInboxRuleArn)))
                .build());
        this.bookInboxLambda.ingestLambda.addPermission(
                prefix + "-SesInvokesBookInbox",
                Permission.builder()
                        .principal(new ServicePrincipal("ses.amazonaws.com"))
                        .action("lambda:InvokeFunction")
                        .sourceAccount(this.getAccount())
                        .sourceArn(bookInboxRuleArn)
                        .build());
        var bookInboxRule = CfnReceiptRule.Builder.create(this, prefix + "-BookInboxReceiptRule")
                .ruleSetName(names.inboundReceiptRuleSetName)
                .after(receivesDmarcReports ? names.dmarcReceiptRuleName : null)
                .rule(CfnReceiptRule.RuleProperty.builder()
                        .name(names.bookInboxReceiptRuleName)
                        .enabled(true)
                        .recipients(List.of(bookInboxDomain))
                        .scanEnabled(true)
                        .tlsPolicy("Optional")
                        .actions(List.of(
                                CfnReceiptRule.ActionProperty.builder()
                                        .s3Action(CfnReceiptRule.S3ActionProperty.builder()
                                                .bucketName(this.bookInboxMailBucket.getBucketName())
                                                .objectKeyPrefix("mail/")
                                                .build())
                                        .build(),
                                CfnReceiptRule.ActionProperty.builder()
                                        .lambdaAction(CfnReceiptRule.LambdaActionProperty.builder()
                                                .functionArn(this.bookInboxLambda.ingestLambda.getFunctionArn())
                                                .invocationType("Event")
                                                .build())
                                        .build()))
                        .build())
                .build();
        bookInboxRule.addDependency(inboundRuleSet);
        if (dmarcRule != null) {
            bookInboxRule.addDependency(dmarcRule);
        }
        // SES checks at rule creation that it may write to the bucket and invoke the Lambda.
        bookInboxRule.getNode().addDependency(this.bookInboxMailBucket.getPolicy());
        bookInboxRule.getNode().addDependency(this.bookInboxLambda.ingestLambda);

        // ses:SetActiveReceiptRuleSet has no resource type, so it can only be granted on "*".
        var activationGrant = KindCdk.grantToAwsCustomResourceProvider(
                this,
                List.of(PolicyStatement.Builder.create()
                        .sid("ActivateInboundReceiptRuleSet")
                        .effect(Effect.ALLOW)
                        .actions(List.of("ses:SetActiveReceiptRuleSet"))
                        .resources(List.of("*"))
                        .build()));
        var activate = AwsSdkCall.builder()
                .service("SES")
                .action("setActiveReceiptRuleSet")
                .parameters(Map.of("RuleSetName", names.inboundReceiptRuleSetName))
                .physicalResourceId(PhysicalResourceId.of(names.inboundReceiptRuleSetName + "-active"))
                .build();
        // With no name the call deactivates the active set, so the stack delete can remove it.
        var deactivate = AwsSdkCall.builder()
                .service("SES")
                .action("setActiveReceiptRuleSet")
                .parameters(Map.of())
                .physicalResourceId(PhysicalResourceId.of(names.inboundReceiptRuleSetName + "-active"))
                .build();
        var activation = AwsCustomResource.Builder.create(this, prefix + "-ActivateInboundReceiptRuleSet")
                .onCreate(activate)
                .onUpdate(activate)
                .onDelete(deactivate)
                .logGroup(KindCdk.ensureAwsCustomResourceProviderLogGroup(this))
                .role(KindCdk.ensureAwsCustomResourceProviderRole(this))
                .build();
        activation.getNode().addDependency(activationGrant);
        activation.getNode().addDependency(bookInboxRule);
        if (dmarcRule != null) {
            activation.getNode().addDependency(dmarcRule);
        }

        // ============================================================================
        // Health: a message in the dead letter queue is a request that failed five times
        // ============================================================================
        Alarm.Builder.create(this, prefix + "-CustomerEmailDeadLetterAlarm")
                .alarmName(prefix + "-customer-email-dlq-not-empty")
                .alarmDescription("A customer email request failed five times and sits in the dead letter queue")
                .metric(this.deadLetterQueue.metricApproximateNumberOfMessagesVisible(
                        software.amazon.awscdk.services.cloudwatch.MetricOptions.builder()
                                .period(Duration.minutes(5))
                                .statistic("Maximum")
                                .build()))
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();
        Lambda.stackAlarms(
                this,
                prefix,
                "email",
                List.of(this.sendLambda, this.eventLambda, this.dmarcLambda, this.bookInboxLambda));

        cfnOutput(this, "CustomerEmailQueueUrl", this.queue.getQueueUrl());
        cfnOutput(this, "CustomerEmailIdentityArn", this.identity.getEmailIdentityArn());
        cfnOutput(this, "CustomerEmailSendLambdaArn", this.sendLambda.ingestLambda.getFunctionArn());

        infof("EmailStack %s created successfully for %s", this.getNode().getId(), prefix);
    }

    private void dmarcAlarm(String id, String alarmName, String metricName, String description) {
        Alarm.Builder.create(this, id)
                .alarmName(alarmName)
                .alarmDescription(description)
                .metric(Metric.Builder.create()
                        .namespace("Submit/Dmarc")
                        .metricName(metricName)
                        .statistic("Sum")
                        .period(Duration.hours(1))
                        .build())
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();
    }
}
