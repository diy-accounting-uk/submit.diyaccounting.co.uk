/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.CfnElement;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

class EmailStackTest {

    private static EmailStack synthEmailStack(String envName, String operatorNotifyEmail) {
        App app = new App();
        SubmitSharedNames.SubmitSharedNamesProps sharedNamesProps = new SubmitSharedNames.SubmitSharedNamesProps();
        sharedNamesProps.hostedZoneName = "example.com";
        sharedNamesProps.envName = envName;
        sharedNamesProps.subDomainName = "submit";
        sharedNamesProps.deploymentName = envName + "-emailtest";
        sharedNamesProps.regionName = "eu-west-2";
        sharedNamesProps.awsAccount = "111111111111";
        sharedNamesProps.lakeAccount = "111111111111";
        SubmitSharedNames sharedNames = new SubmitSharedNames(sharedNamesProps);

        var props = EmailStack.EmailStackProps.builder()
                .env(Environment.builder()
                        .account("111111111111")
                        .region("eu-west-2")
                        .build())
                .crossRegionReferences(false)
                .envName(envName)
                .deploymentName(envName + "-emailtest")
                .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                .cloudTrailEnabled("false")
                .sharedNames(sharedNames)
                .baseImageTag("latest")
                .hostedZoneName("example.com")
                .hostedZoneId("Z1234567890")
                .operatorNotifyEmail(operatorNotifyEmail)
                .build();

        return new EmailStack(app, "TestEmailStack", props);
    }

    @Test
    void stackCreatesTheSesIdentityConfigurationSetAndEventPath() {
        EmailStack stack = synthEmailStack("ci", "ops@example.com");
        Template template = Template.fromStack(stack);

        template.resourceCountIs("AWS::SES::EmailIdentity", 1);
        template.resourceCountIs("AWS::SES::ConfigurationSet", 1);
        template.resourceCountIs("AWS::SES::ConfigurationSetEventDestination", 1);
        template.resourceCountIs("AWS::SNS::Topic", 1);
        template.resourceCountIs("AWS::SQS::Queue", 2);
        template.resourceCountIs("AWS::Events::Rule", 2);
        template.resourceCountIs("AWS::Lambda::EventSourceMapping", 1);
        String bookInboxLambda = stack.getLogicalId(
                (CfnElement) stack.bookInboxLambda.ingestLambda.getNode().getDefaultChild());
        assertTrue(template.findResources("AWS::Lambda::Function").containsKey(bookInboxLambda));
    }

    @Test
    void identityUsesEasyDkimAndACustomMailFromDomainOnTheConfigurationSet() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        template.hasResourceProperties(
                "AWS::SES::EmailIdentity",
                Match.objectLike(Map.of(
                        "EmailIdentity",
                        "example.com",
                        "DkimSigningAttributes",
                        Match.objectLike(Map.of("NextSigningKeyLength", "RSA_2048_BIT")),
                        "MailFromAttributes",
                        Match.objectLike(Map.of(
                                "MailFromDomain", "bounce.example.com", "BehaviorOnMxFailure", "USE_DEFAULT_VALUE")))));
        template.hasResourceProperties(
                "AWS::SES::ConfigurationSet", Match.objectLike(Map.of("Name", "ci-env-customer-email")));
    }

    @Test
    void eventDestinationSendsBounceComplaintRejectRenderingFailureAndDelayToTheTopic() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        template.hasResourceProperties(
                "AWS::SES::ConfigurationSetEventDestination",
                Match.objectLike(Map.of(
                        "EventDestination",
                        Match.objectLike(Map.of(
                                "Enabled",
                                true,
                                "MatchingEventTypes",
                                List.of("bounce", "complaint", "reject", "renderingFailure", "deliveryDelay"))))));
        template.hasResourceProperties(
                "AWS::SNS::Topic", Match.objectLike(Map.of("TopicName", "ci-env-customer-email-events")));
    }

    @Test
    void queuesAreEncryptedAndTheMainQueueRedrivesToTheDeadLetterQueueAfterFiveReceives() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        template.hasResourceProperties(
                "AWS::SQS::Queue",
                Match.objectLike(Map.of(
                        "QueueName",
                        "ci-env-customer-email",
                        "SqsManagedSseEnabled",
                        true,
                        "VisibilityTimeout",
                        180,
                        "MessageRetentionPeriod",
                        4 * 24 * 3600,
                        "RedrivePolicy",
                        Match.objectLike(Map.of("maxReceiveCount", 5)))));
        template.hasResourceProperties(
                "AWS::SQS::Queue",
                Match.objectLike(
                        Map.of("QueueName", "ci-env-customer-email-dlq", "MessageRetentionPeriod", 14 * 24 * 3600)));
    }

    @Test
    void ruleSendsCustomerEmailRequestsToTheQueueWithTheEventDetailAsTheMessage() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        template.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "EventPattern",
                        Match.objectLike(Map.of("detail-type", List.of("CustomerEmailRequest"))),
                        "Targets",
                        Match.arrayWith(List.of(Match.objectLike(
                                Map.of("InputPath", "$.detail", "DeadLetterConfig", Match.anyValue())))))));
    }

    @Test
    void workerReadsOneMessageAtATimeWithAtMostTwoInFlight() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        template.hasResourceProperties(
                "AWS::Lambda::EventSourceMapping",
                Match.objectLike(
                        Map.of("BatchSize", 1, "ScalingConfig", Match.objectLike(Map.of("MaximumConcurrency", 2)))));
    }

    @Test
    void workerSendsOnlyFromTheSupportAddressOnTheIdentityAndConfigurationSet() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        var statement = policyStatementWithSid(template, "SendFromSupportAddress");
        assertEquals("ses:SendEmail", statement.get("Action"));
        assertEquals(
                Map.of("StringEquals", Map.of("ses:FromAddress", "support@example.com")), statement.get("Condition"));
        assertEquals(2, ((List<?>) statement.get("Resource")).size());
    }

    @Test
    void workerLooksUpUsersOnlyInThePoolAndReadsOnlyTheReceiptsItem() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        var listUsers = policyStatementWithSid(template, "LookUpUserInPool");
        assertEquals("cognito-idp:ListUsers", listUsers.get("Action"));
        assertFalse(String.valueOf(listUsers.get("Resource")).contains("\"*\""));
        var getAccount = policyStatementWithSid(template, "ReadSesAccount");
        assertEquals("ses:GetAccount", getAccount.get("Action"));
    }

    @Test
    void testSinkIsSetOnCiAndBlankOnProd() {
        Template ci = Template.fromStack(synthEmailStack("ci", "ops@example.com"));
        Template prod = Template.fromStack(synthEmailStack("prod", "ops@example.com"));

        ci.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "ci-env-customer-email-send",
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "CUSTOMER_EMAIL_TEST_SINK",
                                        "success@simulator.amazonses.com",
                                        "CUSTOMER_EMAIL_OPERATOR_COPY_TO",
                                        "ops@example.com",
                                        "CUSTOMER_EMAIL_FROM",
                                        "DIY Accounting <support@example.com>")))))));
        prod.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "prod-env-customer-email-send",
                        "Environment",
                        Match.objectLike(
                                Map.of("Variables", Match.objectLike(Map.of("CUSTOMER_EMAIL_TEST_SINK", "")))))));
    }

    @Test
    void blankOperatorAddressLeavesTheOperatorCopyBlank() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        "ci-env-customer-email-send",
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables", Match.objectLike(Map.of("CUSTOMER_EMAIL_OPERATOR_COPY_TO", "")))))));
    }

    @Test
    void deadLetterQueueAlarmIsRoutedBesideTheStackErrorAlarm() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm", Match.objectLike(Map.of("AlarmName", "ci-env-customer-email-dlq-not-empty")));
        template.hasResourceProperties(
                "AWS::CloudWatch::Alarm",
                Match.objectLike(Map.of(
                        "AlarmName",
                        "ci-env-email" + co.uk.diyaccounting.submit.constructs.Lambda.STACK_ERRORS_SUFFIX)));
        template.resourceCountIs("AWS::CloudWatch::CompositeAlarm", 0);
    }

    @Test
    void dnsRecordsAreWrittenInOneCustomResourceForDkimMailFromMxAndSpf() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        var resources = template.findResources("Custom::AWS");
        var text = resources.values().toString();
        assertTrue(text.contains("changeResourceRecordSets"), "a Route53 change batch is written");
        assertTrue(text.contains("bounce.example.com"));
        assertTrue(text.contains("feedback-smtp.eu-west-2.amazonses.com"));
        assertTrue(text.contains("v=spf1 include:amazonses.com ~all"));
        assertTrue(text.contains("CNAME"));
    }

    @Test
    void prodReceivesDmarcReportsIntoTheBucketAndActivatesTheRuleSet() {
        Template template = Template.fromStack(synthEmailStack("prod", ""));

        template.resourceCountIs("AWS::SES::ReceiptRuleSet", 1);
        template.hasResourceProperties(
                "AWS::SES::ReceiptRuleSet", Match.objectLike(Map.of("RuleSetName", "prod-env-inbound")));
        template.hasResourceProperties(
                "AWS::SES::ReceiptRule",
                Match.objectLike(Map.of(
                        "RuleSetName",
                        "prod-env-inbound",
                        "Rule",
                        Match.objectLike(Map.of(
                                "Name",
                                "prod-env-dmarc-reports",
                                "Recipients",
                                List.of("rua@dmarc.example.com"),
                                "ScanEnabled",
                                true,
                                "TlsPolicy",
                                "Optional",
                                "Actions",
                                List.of(Match.objectLike(Map.of(
                                        "S3Action", Match.objectLike(Map.of("ObjectKeyPrefix", "inbound/"))))))))));
        var customResources = template.findResources("Custom::AWS").values().toString();
        assertTrue(customResources.contains("setActiveReceiptRuleSet"), "the rule set is activated");
        assertTrue(customResources.contains("prod-env-inbound"));
        assertTrue(customResources.contains("dmarc.example.com"), "the dmarc MX is in the record upsert");
        assertTrue(customResources.contains("10 inbound-smtp.eu-west-2.amazonaws.com"));
    }

    @Test
    void prodStoresBookInboxMailAndHandsItToTheInboxLambdaAfterTheDmarcRule() {
        Template template = Template.fromStack(synthEmailStack("prod", ""));

        template.resourceCountIs("AWS::SES::ReceiptRule", 2);
        template.hasResourceProperties(
                "AWS::SES::ReceiptRule",
                Match.objectLike(Map.of(
                        "RuleSetName",
                        "prod-env-inbound",
                        "After",
                        "prod-env-dmarc-reports",
                        "Rule",
                        Match.objectLike(Map.of(
                                "Name",
                                "prod-env-book-inbox",
                                "Recipients",
                                List.of("inbox.example.com"),
                                "ScanEnabled",
                                true,
                                "Actions",
                                List.of(
                                        Match.objectLike(Map.of(
                                                "S3Action", Match.objectLike(Map.of("ObjectKeyPrefix", "mail/")))),
                                        Match.objectLike(Map.of(
                                                "LambdaAction",
                                                Match.objectLike(Map.of("InvocationType", "Event"))))))))));
        var statement = bucketPolicyStatementWithSid(template, "SesWritesBookInboxMail");
        assertTrue(String.valueOf(statement.get("Resource")).contains("/mail/*"));
        assertTrue(String.valueOf(statement.get("Condition"))
                .contains("receipt-rule-set/prod-env-inbound:receipt-rule/prod-env-book-inbox"));
        template.hasResourceProperties(
                "AWS::Lambda::Permission",
                Match.objectLike(
                        Map.of(
                                "Principal",
                                "ses.amazonaws.com",
                                "SourceArn",
                                "arn:aws:ses:eu-west-2:111111111111:receipt-rule-set/prod-env-inbound:receipt-rule/prod-env-book-inbox")));
        var customResources = template.findResources("Custom::AWS").values().toString();
        assertTrue(customResources.contains("inbox.example.com"), "the inbox MX is in the record upsert");
    }

    @Test
    void ciAndProdBothHaveTheBookInboxBucketAndLambda() {
        for (String envName : List.of("ci", "prod")) {
            Template template = Template.fromStack(synthEmailStack(envName, ""));

            template.hasResourceProperties(
                    "AWS::S3::Bucket",
                    Match.objectLike(Map.of("BucketName", envName + "-env-book-inbox-mail-111111111111")));
            template.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            envName + "-env-book-inbox-receive",
                            "Environment",
                            Match.objectLike(Map.of(
                                    "Variables",
                                    Match.objectLike(Map.of(
                                            "BOOK_INBOX_MAIL_BUCKET_NAME",
                                            envName + "-env-book-inbox-mail-111111111111",
                                            "BOOK_INBOX_DOMAIN",
                                            "prod".equals(envName)
                                                    ? "inbox.example.com"
                                                    : "ci-inbox.example.com")))))));
            assertTrue(String.valueOf(
                            policyStatementWithSid(template, "ReadInboundMail").get("Resource"))
                    .contains("/mail/*"));
            assertTrue(String.valueOf(policyStatementWithSid(template, "WriteBookDocuments")
                            .get("Resource"))
                    .contains("/users/*/books/*"));
        }
    }

    @Test
    void ciReceivesOnlyItsOwnBookInboxHostInItsOwnActiveRuleSet() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        template.resourceCountIs("AWS::SES::ReceiptRuleSet", 1);
        template.hasResourceProperties(
                "AWS::SES::ReceiptRuleSet", Match.objectLike(Map.of("RuleSetName", "ci-env-inbound")));
        template.resourceCountIs("AWS::SES::ReceiptRule", 1);
        template.hasResourceProperties(
                "AWS::SES::ReceiptRule",
                Match.objectLike(Map.of(
                        "RuleSetName",
                        "ci-env-inbound",
                        "After",
                        Match.absent(),
                        "Rule",
                        Match.objectLike(Map.of(
                                "Name",
                                "ci-env-book-inbox",
                                "Recipients",
                                List.of("ci-inbox.example.com"),
                                "Actions",
                                List.of(
                                        Match.objectLike(Map.of(
                                                "S3Action", Match.objectLike(Map.of("ObjectKeyPrefix", "mail/")))),
                                        Match.objectLike(Map.of(
                                                "LambdaAction",
                                                Match.objectLike(Map.of("InvocationType", "Event"))))))))));
        assertTrue(String.valueOf(bucketPolicyStatementWithSid(template, "SesWritesBookInboxMail")
                        .get("Condition"))
                .contains("receipt-rule-set/ci-env-inbound:receipt-rule/ci-env-book-inbox"));
        var customResources = template.findResources("Custom::AWS").values().toString();
        assertTrue(customResources.contains("setActiveReceiptRuleSet"), "ci activates its own rule set");
        assertTrue(customResources.contains("ci-env-inbound"));
        assertTrue(customResources.contains("ci-inbox.example.com"), "the ci inbox MX is in the record upsert");
        assertTrue(customResources.contains("10 inbound-smtp.eu-west-2.amazonaws.com"));
        assertFalse(customResources.contains("dmarc.example.com"), "ci has no dmarc MX");
    }

    @Test
    void ciAndProdBothHaveTheReportsBucketDailyLambdaAndSchedule() {
        for (String envName : List.of("ci", "prod")) {
            Template template = Template.fromStack(synthEmailStack(envName, ""));

            template.hasResourceProperties(
                    "AWS::S3::Bucket",
                    Match.objectLike(Map.of("BucketName", envName + "-env-dmarc-reports-111111111111")));
            template.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            envName + "-env-dmarc-daily-check",
                            "Environment",
                            Match.objectLike(Map.of(
                                    "Variables",
                                    Match.objectLike(Map.of(
                                            "ACTIVITY_BUS_NAME",
                                            Match.anyValue(),
                                            "DMARC_REPORTS_BUCKET_NAME",
                                            envName + "-env-dmarc-reports-111111111111",
                                            "DMARC_DOMAIN",
                                            "example.com",
                                            "DMARC_SES_DKIM_SELECTORS",
                                            Match.anyValue())))))));
            template.hasResourceProperties(
                    "AWS::Events::Rule",
                    Match.objectLike(Map.of(
                            "Name",
                            envName + "-env-dmarc-daily-check-schedule",
                            "ScheduleExpression",
                            "cron(0 7 * * ? *)")));
        }
    }

    @Test
    void sesMayWriteOnlyInboundObjectsFromTheDmarcRule() {
        Template template = Template.fromStack(synthEmailStack("prod", ""));

        var statement = bucketPolicyStatementWithSid(template, "SesWritesDmarcReports");
        assertEquals(Map.of("Service", "ses.amazonaws.com"), statement.get("Principal"));
        assertEquals("s3:PutObject", statement.get("Action"));
        assertTrue(String.valueOf(statement.get("Resource")).contains("/inbound/*"));
        assertEquals(
                Map.of(
                        "StringEquals",
                        Map.of(
                                "aws:SourceAccount",
                                "111111111111",
                                "aws:SourceArn",
                                "arn:aws:ses:eu-west-2:111111111111:receipt-rule-set/prod-env-inbound:receipt-rule/prod-env-dmarc-reports")),
                statement.get("Condition"));
    }

    @Test
    void theDmarcLambdaListsItsTwoPrefixesReadsInboundAndWritesDailyOnly() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        var list = policyStatementWithSid(template, "ListReportsAndSummaries");
        assertEquals("s3:ListBucket", list.get("Action"));
        assertEquals(Map.of("StringEquals", Map.of("s3:prefix", List.of("inbound/", "daily/"))), list.get("Condition"));
        assertTrue(String.valueOf(
                        policyStatementWithSid(template, "ReadInboundReports").get("Resource"))
                .contains("/inbound/*"));
        assertTrue(String.valueOf(
                        policyStatementWithSid(template, "WriteDailySummary").get("Resource"))
                .contains("/daily/*"));
    }

    @Test
    void theDmarcLambdaPutsEventsOnTheActivityBusOnly() {
        Template template = Template.fromStack(synthEmailStack("ci", ""));

        var put = policyStatementWithSid(template, "PutDmarcNotice");
        assertEquals("events:PutEvents", put.get("Action"));
        assertEquals(
                policyStatementWithSid(template, "PutActivityEvents").get("Resource"),
                put.get("Resource"));
    }

    @Test
    void onlyActionsWithNoResourceTypeAreGrantedOnEveryResource() {
        for (String envName : List.of("ci", "prod")) {
            Template template = Template.fromStack(synthEmailStack(envName, ""));

            var actionsOnStar = new ArrayList<String>();
            for (Map<String, Object> statement : allPolicyStatements(template)) {
                Object resource = statement.get("Resource");
                boolean onStar = "*".equals(resource) || (resource instanceof List<?> list && list.contains("*"));
                if (!onStar) continue;
                Object action = statement.get("Action");
                if (action instanceof List<?> actions) actions.forEach(a -> actionsOnStar.add(String.valueOf(a)));
                else actionsOnStar.add(String.valueOf(action));
            }
            var expected = List.of(
                    "ses:GetAccount",
                    "ses:SetActiveReceiptRuleSet",
                    "xray:PutTelemetryRecords",
                    "xray:PutTraceSegments");
            assertEquals(
                    expected.stream().sorted().toList(),
                    actionsOnStar.stream().distinct().sorted().toList(),
                    envName + ": the actions granted on \"*\"");
        }
    }

    @Test
    void ciAndProdEachHaveTwoDmarcAlarms() {
        for (String envName : List.of("ci", "prod")) {
            Template template = Template.fromStack(synthEmailStack(envName, ""));

            var dmarcAlarms = template.findResources(
                    "AWS::CloudWatch::Alarm", Map.of("Properties", Map.of("Namespace", "Submit/Dmarc")));
            assertEquals(2, dmarcAlarms.size(), envName + ": DMARC alarms");
            template.hasResourceProperties(
                    "AWS::CloudWatch::Alarm",
                    Match.objectLike(Map.of(
                            "AlarmName",
                            envName + "-env-dmarc-our-mail-failing",
                            "MetricName",
                            "OurMailFailing",
                            "Statistic",
                            "Sum",
                            "Period",
                            3600,
                            "Threshold",
                            1,
                            "TreatMissingData",
                            "notBreaching")));
            template.hasResourceProperties(
                    "AWS::CloudWatch::Alarm",
                    Match.objectLike(Map.of(
                            "AlarmName", envName + "-env-dmarc-new-passing-source", "MetricName", "NewPassingSource")));
        }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> allPolicyStatements(Template template) {
        var statements = new ArrayList<Map<String, Object>>();
        for (Map<String, Object> policy :
                template.findResources("AWS::IAM::Policy").values()) {
            var properties = (Map<String, Object>) policy.get("Properties");
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            statements.addAll((List<Map<String, Object>>) document.get("Statement"));
        }
        for (Map<String, Object> role : template.findResources("AWS::IAM::Role").values()) {
            var properties = (Map<String, Object>) role.get("Properties");
            for (Map<String, Object> inline :
                    (List<Map<String, Object>>) properties.getOrDefault("Policies", List.of())) {
                var document = (Map<String, Object>) inline.get("PolicyDocument");
                statements.addAll((List<Map<String, Object>>) document.get("Statement"));
            }
        }
        return statements;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> bucketPolicyStatementWithSid(Template template, String sid) {
        for (Map<String, Object> policy :
                template.findResources("AWS::S3::BucketPolicy").values()) {
            var properties = (Map<String, Object>) policy.get("Properties");
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            for (Map<String, Object> statement : (List<Map<String, Object>>) document.get("Statement")) {
                if (sid.equals(statement.get("Sid"))) return statement;
            }
        }
        throw new AssertionError("no bucket policy statement with Sid " + sid);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> policyStatementWithSid(Template template, String sid) {
        for (Map<String, Object> policy :
                template.findResources("AWS::IAM::Policy").values()) {
            var properties = (Map<String, Object>) policy.get("Properties");
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            for (Map<String, Object> statement : (List<Map<String, Object>>) document.get("Statement")) {
                if (sid.equals(statement.get("Sid"))) return statement;
            }
        }
        throw new AssertionError("no policy statement with Sid " + sid);
    }
}
