/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

class LakeStackTest {

    private static final String LAKE = "prod-env-analytics-lake-240256170924";
    private static final String RESULTS = "prod-env-analytics-results-240256170924";

    private static Template synth(String envName) {
        App app = new App();
        var stack = new LakeStack(
                app,
                "TestLakeStack",
                LakeStack.LakeStackProps.builder()
                        .env(Environment.builder()
                                .account("240256170924")
                                .region("eu-west-2")
                                .build())
                        .envName(envName)
                        .resourceNamePrefix(envName + "-env")
                        .lakeBucketName(LAKE)
                        .resultsBucketName(RESULTS)
                        .trailName(envName + "-env-trail")
                        .primaryAccount("972912397388")
                        .build());
        return Template.fromStack(stack);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> bucketProperties(Template template, String bucketName) {
        return template.findResources("AWS::S3::Bucket").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties -> bucketName.equals(properties.get("BucketName")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("no bucket named " + bucketName));
    }

    @SuppressWarnings("unchecked")
    private static List<String> lifecycleRuleIds(Map<String, Object> bucketProperties) {
        var configuration = (Map<String, Object>) bucketProperties.get("LifecycleConfiguration");
        return ((List<Map<String, Object>>) configuration.get("Rules"))
                .stream().map(rule -> (String) rule.get("Id")).toList();
    }

    @Test
    void bothBucketsAreEncryptedPrivateAndOwnTheObjectsThePrimaryAccountWrites() {
        var template = synth("prod");
        for (String name : List.of(LAKE, RESULTS)) {
            template.hasResourceProperties(
                    "AWS::S3::Bucket",
                    Match.objectLike(Map.of(
                            "BucketName",
                            name,
                            "BucketEncryption",
                            Map.of(
                                    "ServerSideEncryptionConfiguration",
                                    List.of(Map.of("ServerSideEncryptionByDefault", Map.of("SSEAlgorithm", "AES256")))),
                            "PublicAccessBlockConfiguration",
                            Map.of(
                                    "BlockPublicAcls", true,
                                    "BlockPublicPolicy", true,
                                    "IgnorePublicAcls", true,
                                    "RestrictPublicBuckets", true),
                            "OwnershipControls",
                            Map.of("Rules", List.of(Map.of("ObjectOwnership", "BucketOwnerEnforced"))))));
        }
    }

    @Test
    void theLakeKeepsTheAnalyticsLifecycleRulesAndTheResultsExpireAfterOneDay() {
        var template = synth("prod");
        var expected = AnalyticsStack.buildLakeLifecycleRules(true).stream()
                .map(rule -> rule.getId())
                .toList();

        assertEquals(expected, lifecycleRuleIds(bucketProperties(template, LAKE)));
        template.hasResourceProperties(
                "AWS::S3::Bucket",
                Match.objectLike(Map.of(
                        "BucketName",
                        RESULTS,
                        "LifecycleConfiguration",
                        Map.of(
                                "Rules",
                                List.of(Map.of(
                                        "Id", "expire-query-results",
                                        "ExpirationInDays", 1,
                                        "Status", "Enabled"))))));
    }

    @Test
    void outsideProdTheLakeTakesTheShorterRules() {
        var expected = AnalyticsStack.buildLakeLifecycleRules(false).stream()
                .map(rule -> rule.getId())
                .toList();

        assertEquals(expected, lifecycleRuleIds(bucketProperties(synth("ci"), LAKE)));
    }

    @Test
    void eachBucketPolicyAdmitsThePrimaryAccountOnTheBucketAndItsObjects() {
        var template = synth("prod");
        template.resourcePropertiesCountIs(
                "AWS::S3::BucketPolicy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Sid",
                                        "AllowPrimaryAccount",
                                        "Effect",
                                        "Allow",
                                        "Action",
                                        LakeStack.PRIMARY_ACCOUNT_ACTIONS,
                                        "Resource",
                                        Match.arrayWith(
                                                List.of(
                                                        Match.objectLike(
                                                                Map.of("Fn::GetAtt", Match.anyValue())))))))))))),
                2);
    }

    @Test
    void theLakePolicyLetsTheLogDeliveryServiceWriteThePrimaryAccountsCloudFrontLogs() {
        var sourceConditions = Map.of("ArnLike", Map.of("aws:SourceArn", "arn:aws:logs:us-east-1:972912397388:*"));
        synth("prod")
                .hasResourceProperties(
                        "AWS::S3::BucketPolicy",
                        Match.objectLike(Map.of(
                                "PolicyDocument",
                                Match.objectLike(Map.of(
                                        "Statement",
                                        Match.arrayWith(List.of(
                                                Match.objectLike(
                                                        Map.of(
                                                                "Sid",
                                                                "AllowCloudFrontAccessLogDeliveryWrite",
                                                                "Principal",
                                                                Map.of("Service", "delivery.logs.amazonaws.com"),
                                                                "Action",
                                                                "s3:PutObject",
                                                                "Condition",
                                                                Match.objectLike(
                                                                        Map.of(
                                                                                "StringEquals",
                                                                                Map.of(
                                                                                        "aws:SourceAccount",
                                                                                        "972912397388",
                                                                                        "s3:x-amz-acl",
                                                                                        "bucket-owner-full-control"),
                                                                                "ArnLike",
                                                                                sourceConditions.get("ArnLike"))))),
                                                Match.objectLike(
                                                        Map.of(
                                                                "Sid", "AllowCloudFrontAccessLogDeliveryAclCheck",
                                                                "Action", "s3:GetBucketAcl",
                                                                "Condition",
                                                                        Map.of(
                                                                                "StringEquals",
                                                                                Map.of(
                                                                                        "aws:SourceAccount",
                                                                                        "972912397388"),
                                                                                "ArnLike",
                                                                                sourceConditions.get(
                                                                                        "ArnLike")))))))))));
    }

    private static final String PRIMARY_ROOT_JOIN =
            "{Fn::Join=[, [arn:, {Ref=AWS::Partition}, :iam::972912397388:root]]}";

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> allowStatementsOfThePolicyOn(Template template, String bucketLogicalId) {
        var statements = new ArrayList<Map<String, Object>>();
        template.findResources("AWS::S3::BucketPolicy").values().forEach(resource -> {
            var properties = (Map<String, Object>) resource.get("Properties");
            if (!Map.of("Ref", bucketLogicalId).equals(properties.get("Bucket"))) return;
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            for (var statement : (List<Map<String, Object>>) document.get("Statement")) {
                if ("Allow".equals(statement.get("Effect"))) statements.add(statement);
            }
        });
        return statements;
    }

    @SuppressWarnings("unchecked")
    private static String bucketLogicalId(Template template, String bucketName) {
        return template.findResources("AWS::S3::Bucket").entrySet().stream()
                .filter(entry -> bucketName.equals(
                        ((Map<String, Object>) entry.getValue().get("Properties")).get("BucketName")))
                .map(Map.Entry::getKey)
                .findFirst()
                .orElseThrow();
    }

    // The auto-delete custom resource's own role in this stack, which empties a bucket on delete.
    private static boolean isTheStacksAutoDeleteRole(Template template, Object principal) {
        if (!(principal instanceof Map<?, ?> map) || !(map.get("AWS") instanceof Map<?, ?> aws)) return false;
        if (!(aws.get("Fn::GetAtt") instanceof List<?> getAtt) || getAtt.isEmpty()) return false;
        var logicalId = String.valueOf(getAtt.get(0));
        return logicalId.startsWith("CustomS3AutoDeleteObjectsCustomResourceProviderRole")
                && template.findResources("AWS::IAM::Role").containsKey(logicalId);
    }

    @Test
    void theLakeAndResultsPoliciesAdmitOnlyThePrimaryAccountTheLogDeliveryServiceAndTheStacksAutoDeleteRole() {
        var template = synth("prod");
        var twelveDigits = Pattern.compile("\\d{12}");
        for (String bucketName : List.of(LAKE, RESULTS)) {
            var statements = allowStatementsOfThePolicyOn(template, bucketLogicalId(template, bucketName));
            var sids =
                    statements.stream().map(statement -> statement.get("Sid")).toList();
            assertTrue(sids.contains("AllowPrimaryAccount"), bucketName + " admits the primary account: " + sids);
            for (var statement : statements) {
                var principal = statement.get("Principal");
                if (isTheStacksAutoDeleteRole(template, principal)) continue;
                if ("AllowPrimaryAccount".equals(statement.get("Sid"))) {
                    assertEquals(
                            Map.of("AWS", PRIMARY_ROOT_JOIN),
                            Map.of("AWS", String.valueOf(((Map<?, ?>) principal).get("AWS"))));
                    continue;
                }
                assertEquals(
                        Map.of("Service", "delivery.logs.amazonaws.com"),
                        principal,
                        "an unexpected principal: " + statement);
                assertEquals(LAKE, bucketName, "only the lake admits the log delivery service: " + statement);
                var conditionAccounts = twelveDigits
                        .matcher(String.valueOf(statement.get("Condition")))
                        .results()
                        .map(match -> match.group())
                        .distinct()
                        .toList();
                assertEquals(
                        List.of("972912397388"),
                        conditionAccounts,
                        "the delivery conditions name the primary account only");
            }
        }
    }

    @Test
    void everyBucketIsDeletedWithTheStack() {
        var template = synth("prod");
        template.findResources("AWS::S3::Bucket").forEach((id, resource) -> {
            assertEquals("Delete", resource.get("DeletionPolicy"), id + " is kept when the stack goes");
            assertEquals("Delete", resource.get("UpdateReplacePolicy"), id + " is kept when it is replaced");
        });
    }

    @Test
    void theGuardDutyDetectorKeepsS3ProtectionOff() {
        var template = synth("prod");
        template.resourceCountIs("AWS::GuardDuty::Detector", 1);
        template.hasResourceProperties(
                "AWS::GuardDuty::Detector",
                Map.of(
                        "Enable",
                        true,
                        "FindingPublishingFrequency",
                        "FIFTEEN_MINUTES",
                        "Features",
                        List.of(Map.of("Name", "S3_DATA_EVENTS", "Status", "DISABLED"))));
    }

    @Test
    @SuppressWarnings("unchecked")
    void theTrailLogsManagementEventsOnlyToABucketThatExpiresIn90Days() {
        var template = synth("prod");
        template.resourceCountIs("AWS::CloudTrail::Trail", 1);
        var trail = (Map<String, Object>) template.findResources("AWS::CloudTrail::Trail")
                .values()
                .iterator()
                .next()
                .get("Properties");

        assertEquals("prod-env-trail", trail.get("TrailName"));
        assertEquals(true, trail.get("IsMultiRegionTrail"));
        assertFalse(trail.containsKey("AdvancedEventSelectors"));
        var selectors = (List<Map<String, Object>>) trail.getOrDefault("EventSelectors", List.of());
        for (Map<String, Object> selector : selectors) {
            assertFalse(selector.containsKey("DataResources"), "the trail selects data events: " + selector);
        }

        template.hasResourceProperties(
                "AWS::S3::Bucket",
                Match.objectLike(Map.of(
                        "LifecycleConfiguration",
                        Map.of(
                                "Rules",
                                List.of(Map.of(
                                        "Id",
                                        "expire-trail-logs",
                                        "ExpirationInDays",
                                        LakeStack.TRAIL_LOG_DAYS,
                                        "Status",
                                        "Enabled"))))));
    }
}
