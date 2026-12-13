/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Template;

/**
 * Each security metric filter reads the detections log group, and the EventBridge rule that
 * writes to it selects exactly the CloudTrail events the filter's own selecting clauses name: the
 * same event names, sources, tables, secrets, error codes and identity types. The filter keeps its
 * exclusions. The CIS rules are repeated in us-east-1, where global services deliver their events,
 * and forward to the eu-west-2 default bus. The trail keeps every event, to S3 only.
 */
@SuppressWarnings("unchecked")
class CloudTrailDetectionCoverageTest {

    private static final SubmitSharedNames NAMES = SubmitSharedNames.forDocs();
    private static final String PREFIX = NAMES.envResourceNamePrefix;
    private static final String DETECTIONS_LOG_GROUP = NAMES.observability.securityDetectionsLogGroupName;
    private static final String ENABLED_WITH_READS = "ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS";

    // A selecting clause: "$.detail.<path> = <value>", never "!=".
    private static final Pattern SELECTING_CLAUSE = Pattern.compile("\\$\\.detail\\.([\\w.]+) = \"?([^\"\\s)]+)\"?");
    private static final Pattern RECORD_PATH_OUTSIDE_DETAIL = Pattern.compile("\\$\\.(?!detail\\.)");

    private static final Environment EU_WEST_2 =
            Environment.builder().account("111111111111").region("eu-west-2").build();

    private static final Template OBSERVABILITY = Template.fromStack(new ObservabilityStack(
            new App(),
            "CoverageObservabilityStack",
            ObservabilityStack.ObservabilityStackProps.builder()
                    .env(EU_WEST_2)
                    .crossRegionReferences(false)
                    .envName("docs")
                    .deploymentName("docs")
                    .resourceNamePrefix(PREFIX)
                    .cloudTrailEnabled("true")
                    .sharedNames(NAMES)
                    .cloudTrailLogGroupPrefix("")
                    .cloudTrailLogGroupRetentionPeriodDays("7")
                    .accessLogGroupRetentionPeriodDays(1)
                    .baseImageTag("latest")
                    .build()));

    private static final Template DETECTION = Template.fromStack(new SecurityDetectionStack(
            new App(),
            "CoverageSecurityDetectionStack",
            SecurityDetectionStack.SecurityDetectionStackProps.builder()
                    .env(EU_WEST_2)
                    .crossRegionReferences(false)
                    .envName("docs")
                    .deploymentName("docs")
                    .resourceNamePrefix(PREFIX)
                    .cloudTrailEnabled("true")
                    .sharedNames(NAMES)
                    .build()));

    private static final Template OBSERVABILITY_UE1 = Template.fromStack(new ObservabilityUE1Stack(
            new App(),
            "CoverageObservabilityUE1Stack",
            ObservabilityUE1Stack.ObservabilityUE1StackProps.builder()
                    .env(Environment.builder()
                            .account("111111111111")
                            .region("us-east-1")
                            .build())
                    .crossRegionReferences(false)
                    .envName("docs")
                    .deploymentName("docs")
                    .resourceNamePrefix(PREFIX)
                    .cloudTrailEnabled("true")
                    .sharedNames(NAMES)
                    .logGroupRetentionPeriodDays(1)
                    .baseImageTag("latest")
                    .build()));

    private static final Map<String, String> RULE_SLUG_BY_METRIC = ruleSlugByMetric();

    @TestFactory
    Stream<DynamicTest> everyMetricFilterIsFedByARuleSelectingWhatItCounts() {
        List<Map<String, Object>> filters = DETECTION.findResources("AWS::Logs::MetricFilter").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .toList();
        assertEquals(18, filters.size());
        assertEquals(18, DETECTION.findResources("AWS::Events::Rule").size());
        return filters.stream().map(filter -> {
            String metricName = (String) ((List<Map<String, Object>>) filter.get("MetricTransformations"))
                    .get(0)
                    .get("MetricName");
            return DynamicTest.dynamicTest(metricName, () -> assertFedByItsRule(metricName, filter));
        });
    }

    @TestFactory
    Stream<DynamicTest> everyCisRuleIsForwardedFromUsEast1() {
        assertEquals(
                SecurityDetectionStack.CIS_CONTROLS.size() + 1,
                OBSERVABILITY_UE1.findResources("AWS::Events::Rule").size(),
                "one forward rule per CIS control, and the environment alarm forward rule");
        return SecurityDetectionStack.CIS_CONTROLS.stream()
                .map(control -> DynamicTest.dynamicTest("cis-" + control.slug(), () -> {
                    String ruleName = SecurityDetectionStack.detectionRuleName(PREFIX, "cis-" + control.slug());
                    Map<String, Object> forward = ruleNamed(OBSERVABILITY_UE1, ruleName);
                    Map<String, Object> local = ruleNamed(DETECTION, ruleName);
                    assertEquals(local.get("EventPattern"), forward.get("EventPattern"));
                    assertEquals(local.get("State"), forward.get("State"));
                    String targets = String.valueOf(forward.get("Targets"));
                    assertTrue(
                            targets.contains("arn:aws:events:eu-west-2:111111111111:event-bus/default"),
                            "forwards to the eu-west-2 default bus: " + targets);
                }));
    }

    @Test
    void theTrailKeepsEveryEventInS3AndNothingInCloudWatchLogs() {
        var trails = OBSERVABILITY.findResources("AWS::CloudTrail::Trail").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .toList();
        assertEquals(1, trails.size());
        Map<String, Object> trail = trails.get(0);
        assertEquals("", trail.get("CloudWatchLogsLogGroupArn"), "the trail clears its CloudWatch Logs group");
        assertEquals("", trail.get("CloudWatchLogsRoleArn"), "the trail clears its CloudWatch Logs role");
        assertEquals(true, trail.get("IsMultiRegionTrail"));
        var selectors = (List<Map<String, Object>>) trail.get("AdvancedEventSelectors");
        var management = selectors.stream()
                .map(selector -> (List<Map<String, Object>>) selector.get("FieldSelectors"))
                .filter(fields -> fields.contains(Map.of("Field", "eventCategory", "Equals", List.of("Management"))))
                .findFirst()
                .orElseThrow();
        assertEquals(1, management.size(), "the management selector narrows nothing: " + management);
    }

    @Test
    void oneResourcePolicyLetsEventBridgeWriteTheDetectionsLogGroup() {
        var policies = OBSERVABILITY.findResources("AWS::Logs::ResourcePolicy").values().stream()
                .map(String::valueOf)
                .filter(policy -> policy.contains(DETECTIONS_LOG_GROUP))
                .toList();
        assertEquals(1, policies.size(), "every rule writes under one policy");
        String policy = policies.get(0);
        assertTrue(policy.contains("events.amazonaws.com"), policy);
        assertTrue(policy.contains(DETECTIONS_LOG_GROUP), policy);
        assertTrue(policy.contains("logs:PutLogEvents"), policy);
    }

    private static void assertFedByItsRule(String metricName, Map<String, Object> filter) {
        assertEquals(DETECTIONS_LOG_GROUP, filter.get("LogGroupName"));
        String pattern = (String) filter.get("FilterPattern");
        assertFalse(
                RECORD_PATH_OUTSIDE_DETAIL.matcher(pattern).find(),
                "every path is on the EventBridge envelope's detail: " + pattern);

        String slug = RULE_SLUG_BY_METRIC.get(metricName);
        Map<String, Object> rule = ruleNamed(DETECTION, SecurityDetectionStack.detectionRuleName(PREFIX, slug));
        String targets = String.valueOf(rule.get("Targets"));
        assertTrue(targets.contains("log-group:" + DETECTIONS_LOG_GROUP), "targets the detections group: " + targets);

        Map<String, Object> eventPattern = (Map<String, Object>) rule.get("EventPattern");
        assertEquals(Set.of("detail"), eventPattern.keySet(), "the rule matches on the CloudTrail record only");
        Map<String, Set<Object>> ruleClauses = new TreeMap<>();
        flatten("", (Map<String, Object>) eventPattern.get("detail"), ruleClauses);
        Map<String, Set<Object>> filterClauses = selectingClauses(pattern);
        assertEquals(filterClauses, ruleClauses, "the rule selects what " + metricName + " selects: " + pattern);

        boolean countsReads = filterClauses.containsKey("errorCode")
                || filterClauses.getOrDefault("userIdentity.type", Set.of()).contains("Root")
                || filterClauses.getOrDefault("eventName", Set.of()).contains("GetSecretValue");
        if (countsReads) {
            assertEquals(ENABLED_WITH_READS, rule.get("State"), metricName + " counts read-only events");
        } else {
            assertFalse(ENABLED_WITH_READS.equals(rule.get("State")), metricName + " counts no read-only events");
        }
    }

    // The filter's selecting clauses in the shape of an EventBridge pattern: a value with a
    // leading and trailing wildcard is a wildcard match, one with only a trailing wildcard a
    // prefix match.
    private static Map<String, Set<Object>> selectingClauses(String pattern) {
        Map<String, Set<Object>> clauses = new TreeMap<>();
        Matcher matcher = SELECTING_CLAUSE.matcher(pattern);
        while (matcher.find()) {
            String value = matcher.group(2);
            Object match;
            if (value.startsWith("*") && value.endsWith("*")) {
                match = Map.of("wildcard", value);
            } else if (value.endsWith("*")) {
                match = Map.of("prefix", value.substring(0, value.length() - 1));
            } else {
                match = value;
            }
            clauses.computeIfAbsent(matcher.group(1), path -> new HashSet<>()).add(match);
        }
        // "Failed authentication" holds a space, which the clause pattern stops at.
        if (pattern.contains("$.detail.errorMessage = \"Failed authentication\"")) {
            clauses.put("errorMessage", Set.of("Failed authentication"));
        }
        return clauses;
    }

    private static void flatten(String path, Map<String, Object> detail, Map<String, Set<Object>> into) {
        for (var entry : detail.entrySet()) {
            String key = path.isEmpty() ? entry.getKey() : path + "." + entry.getKey();
            if (entry.getValue() instanceof Map<?, ?> nested) {
                flatten(key, (Map<String, Object>) nested, into);
            } else {
                into.put(key, new HashSet<>((List<Object>) entry.getValue()));
            }
        }
    }

    private static Map<String, Object> ruleNamed(Template template, String ruleName) {
        return template.findResources("AWS::Events::Rule").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties -> ruleName.equals(properties.get("Name")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("no rule named " + ruleName));
    }

    private static Map<String, String> ruleSlugByMetric() {
        Map<String, String> slugs = new TreeMap<>(SecurityDetectionStack.CIS_CONTROLS.stream()
                .collect(Collectors.toMap(control -> "Cis" + control.name(), control -> "cis-" + control.slug())));
        slugs.put("DynamoDbCustomerTableScan", "customer-table-scan");
        slugs.put("DynamoDbCustomerTableGetItem", "customer-table-getitem");
        slugs.put("SaltSecretUnexpectedRead", "salt-secret-read");
        slugs.put("EmailHashSecretUnexpectedRead", "email-hash-secret-read");
        return slugs;
    }
}
