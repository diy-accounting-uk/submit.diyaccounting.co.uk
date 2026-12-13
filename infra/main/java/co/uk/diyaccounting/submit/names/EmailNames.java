/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.names;

import co.uk.diyaccounting.submit.SubmitSharedNames;

public class EmailNames {

    public static final String SENDER_LOCAL_PART = "support";
    public static final String MAIL_FROM_SUBDOMAIN = "bounce";
    public static final String DMARC_SUBDOMAIN = "dmarc";
    public static final String DMARC_RECIPIENT_LOCAL_PART = "rua";
    public static final String BOOK_INBOX_SUBDOMAIN = "inbox";

    public String configurationSetName;
    public String eventsTopicName;
    public String queueName;
    public String deadLetterQueueName;
    public String userPoolIdParameterName;

    public String sendLambdaHandler;
    public String sendLambdaFunctionName;
    public String sendLambdaArn;
    public String sendProvisionedConcurrencyLambdaAliasArn;

    public String eventLambdaHandler;
    public String eventLambdaFunctionName;
    public String eventLambdaArn;
    public String eventProvisionedConcurrencyLambdaAliasArn;

    public String dmarcReportsBucketName;
    public String inboundReceiptRuleSetName;
    public String dmarcReceiptRuleName;
    public String dmarcOurMailFailingAlarmName;
    public String dmarcNewPassingSourceAlarmName;

    public String dmarcLambdaHandler;
    public String dmarcLambdaFunctionName;
    public String dmarcLambdaArn;
    public String dmarcProvisionedConcurrencyLambdaAliasArn;

    public String bookInboxDomain;
    public String bookInboxMailBucketName;
    public String bookInboxReceiptRuleName;
    public String bookInboxLambdaHandler;
    public String bookInboxLambdaFunctionName;
    public String bookInboxLambdaArn;
    public String bookInboxProvisionedConcurrencyLambdaAliasArn;

    public EmailNames(SubmitSharedNames.SubmitSharedNamesProps props, SubmitSharedNames root) {
        this.configurationSetName = "%s-customer-email".formatted(root.envResourceNamePrefix);
        this.eventsTopicName = "%s-customer-email-events".formatted(root.envResourceNamePrefix);
        this.queueName = "%s-customer-email".formatted(root.envResourceNamePrefix);
        this.deadLetterQueueName = "%s-customer-email-dlq".formatted(root.envResourceNamePrefix);
        this.userPoolIdParameterName = "/submit/%s/user-pool-id".formatted(props.envName);

        this.sendLambdaFunctionName = "%s-customer-email-send".formatted(root.envResourceNamePrefix);
        this.sendLambdaHandler = "app/functions/email/customerEmailSend.handler";
        this.sendLambdaArn = "arn:aws:lambda:%s:%s:function:%s"
                .formatted(props.regionName, props.awsAccount, this.sendLambdaFunctionName);
        this.sendProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.sendLambdaArn, root.provisionedConcurrencyAliasName);

        this.eventLambdaFunctionName = "%s-customer-email-event".formatted(root.envResourceNamePrefix);
        this.eventLambdaHandler = "app/functions/email/customerEmailEvent.handler";
        this.eventLambdaArn = "arn:aws:lambda:%s:%s:function:%s"
                .formatted(props.regionName, props.awsAccount, this.eventLambdaFunctionName);
        this.eventProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.eventLambdaArn, root.provisionedConcurrencyAliasName);

        this.dmarcReportsBucketName = "%s-dmarc-reports-%s".formatted(root.envResourceNamePrefix, props.awsAccount);
        this.inboundReceiptRuleSetName = "%s-inbound".formatted(root.envResourceNamePrefix);
        this.dmarcReceiptRuleName = "%s-dmarc-reports".formatted(root.envResourceNamePrefix);
        this.dmarcOurMailFailingAlarmName = "%s-dmarc-our-mail-failing".formatted(root.envResourceNamePrefix);
        this.dmarcNewPassingSourceAlarmName = "%s-dmarc-new-passing-source".formatted(root.envResourceNamePrefix);

        this.dmarcLambdaFunctionName = "%s-dmarc-weekly-check".formatted(root.envResourceNamePrefix);
        this.dmarcLambdaHandler = "app/functions/ops/dmarcWeeklyCheck.handler";
        this.dmarcLambdaArn = "arn:aws:lambda:%s:%s:function:%s"
                .formatted(props.regionName, props.awsAccount, this.dmarcLambdaFunctionName);
        this.dmarcProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.dmarcLambdaArn, root.provisionedConcurrencyAliasName);

        // Prod receives at inbox.<zone>; every other environment at <env>-inbox.<zone>, its own MX in
        // the same zone, because each environment's account has its own receipt rule set.
        this.bookInboxDomain = "prod".equals(props.envName)
                ? "%s.%s".formatted(BOOK_INBOX_SUBDOMAIN, props.hostedZoneName)
                : "%s-%s.%s".formatted(props.envName, BOOK_INBOX_SUBDOMAIN, props.hostedZoneName);
        this.bookInboxMailBucketName = "%s-book-inbox-mail-%s".formatted(root.envResourceNamePrefix, props.awsAccount);
        this.bookInboxReceiptRuleName = "%s-book-inbox".formatted(root.envResourceNamePrefix);
        this.bookInboxLambdaFunctionName = "%s-book-inbox-receive".formatted(root.envResourceNamePrefix);
        this.bookInboxLambdaHandler = "app/functions/email/bookInboxReceive.handler";
        this.bookInboxLambdaArn = "arn:aws:lambda:%s:%s:function:%s"
                .formatted(props.regionName, props.awsAccount, this.bookInboxLambdaFunctionName);
        this.bookInboxProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.bookInboxLambdaArn, root.provisionedConcurrencyAliasName);
    }
}
