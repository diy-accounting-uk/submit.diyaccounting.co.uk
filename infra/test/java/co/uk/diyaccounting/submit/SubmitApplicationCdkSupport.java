/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static org.junit.jupiter.api.Assertions.assertEquals;

import co.uk.diyaccounting.submit.constructs.Lambda;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.jetbrains.annotations.NotNull;
import org.opentest4j.AssertionFailedError;
import software.amazon.awscdk.assertions.Template;

final class SubmitApplicationCdkSupport {

    private SubmitApplicationCdkSupport() {}

    /**
     * A DIYA-GL book write carries a zip far larger than the 8KB CloudFront lets WAF inspect, so
     * the managed SizeRestrictions_BODY rule blocked every save before it reached API Gateway. The
     * fix counts that managed rule and blocks an oversized body from our own rule instead, on every
     * request except a PUT to a book route, a large form and a hosted MCP call. This pins both
     * halves: dropping either one silently restores the block, or drops the size protection from routes
     * that still need it.
     */
    @SuppressWarnings("unchecked")
    static void assertOversizedBodyBlockedExceptOnABookWrite(Template template) {
        var webAcl = (Map<String, Object>) template.findResources("AWS::WAFv2::WebACL").values().stream()
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected a web ACL"));
        var rules = (List<Map<String, Object>>) ((Map<String, Object>) webAcl.get("Properties")).get("Rules");

        // The rule's 8192 is CloudFront's default body inspection size. Raising it through
        // AssociationConfig would make the two disagree, so the size a request is judged on would
        // no longer be the size WAF was handed.
        org.junit.jupiter.api.Assertions.assertFalse(
                ((Map<String, Object>) webAcl.get("Properties")).containsKey("AssociationConfig"),
                "expected no raised body inspection limit alongside the 8192 threshold");

        var commonRuleSet = rules.stream()
                .filter(rule -> "AWSManagedRulesCommonRuleSet".equals(rule.get("Name")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected the common rule set"));
        var managedGroup = (Map<String, Object>)
                ((Map<String, Object>) commonRuleSet.get("Statement")).get("ManagedRuleGroupStatement");
        var overrides = (List<Map<String, Object>>) managedGroup.get("RuleActionOverrides");
        var sizeOverride = overrides.stream()
                .filter(override -> "SizeRestrictions_BODY".equals(override.get("Name")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected SizeRestrictions_BODY to carry an action override"));
        org.junit.jupiter.api.Assertions.assertTrue(
                ((Map<String, Object>) sizeOverride.get("ActionToUse")).containsKey("Count"),
                "expected SizeRestrictions_BODY to count rather than block");

        var oversizedBody = rules.stream()
                .filter(rule -> "OversizedBodyOutsideBookWrite".equals(rule.get("Name")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected the oversized-body rule"));
        org.junit.jupiter.api.Assertions.assertEquals(5, oversizedBody.get("Priority"));
        org.junit.jupiter.api.Assertions.assertTrue(
                ((Map<String, Object>) oversizedBody.get("Action")).containsKey("Block"),
                "expected the oversized-body rule to block");

        var conditions = (List<Map<String, Object>>)
                ((Map<String, Object>) ((Map<String, Object>) oversizedBody.get("Statement")).get("AndStatement"))
                        .get("Statements");
        org.junit.jupiter.api.Assertions.assertEquals(5, conditions.size());

        var sizeConstraint = (Map<String, Object>) conditions.get(0).get("SizeConstraintStatement");
        org.junit.jupiter.api.Assertions.assertEquals("GT", sizeConstraint.get("ComparisonOperator"));
        org.junit.jupiter.api.Assertions.assertEquals(8192, ((Number) sizeConstraint.get("Size")).intValue());
        var body = (Map<String, Object>) ((Map<String, Object>) sizeConstraint.get("FieldToMatch")).get("Body");
        org.junit.jupiter.api.Assertions.assertEquals(
                "MATCH",
                body.get("OversizeHandling"),
                "a body larger than the inspection limit must match, which is what the managed rule caught");

        var exemption =
                (Map<String, Object>) ((Map<String, Object>) conditions.get(1).get("NotStatement")).get("Statement");
        var exemptionParts =
                (List<Map<String, Object>>) ((Map<String, Object>) exemption.get("AndStatement")).get("Statements");
        org.junit.jupiter.api.Assertions.assertEquals(2, exemptionParts.size());

        // The uri-prefix half is an OrStatement covering both the new diya-gl prefix and, for the
        // window, the old books prefix - a PUT under either must be exempt from the size block.
        var uriPrefixOr = (Map<String, Object>) exemptionParts.get(0).get("OrStatement");
        org.junit.jupiter.api.Assertions.assertTrue(
                uriPrefixOr != null, "expected the uri-prefix exemption to be an OrStatement of both prefixes");
        var uriPrefixSearchStrings = ((List<Map<String, Object>>) uriPrefixOr.get("Statements"))
                .stream()
                        .map(part ->
                                (String) ((Map<String, Object>) part.get("ByteMatchStatement")).get("SearchString"))
                        .toList();
        org.junit.jupiter.api.Assertions.assertTrue(
                uriPrefixSearchStrings.contains("/api/v1/diya-gl") && uriPrefixSearchStrings.contains("/api/v1/books"),
                "the size exemption must cover both the new and the legacy book route prefix, was "
                        + uriPrefixSearchStrings);

        var methodSearchString =
                (String) ((Map<String, Object>) exemptionParts.get(1).get("ByteMatchStatement")).get("SearchString");
        org.junit.jupiter.api.Assertions.assertEquals(
                "PUT", methodSearchString, "the exemption must be scoped to PUT and nothing wider");

        // The large forms' own paths and methods are checked one by one in EdgeStackTest.
        for (var largeForms : Map.of(2, "POST", 3, "PUT").entrySet()) {
            var largeFormExemption = (Map<String, Object>)
                    ((Map<String, Object>) conditions.get(largeForms.getKey()).get("NotStatement")).get("Statement");
            var largeFormParts = (List<Map<String, Object>>)
                    ((Map<String, Object>) largeFormExemption.get("AndStatement")).get("Statements");
            org.junit.jupiter.api.Assertions.assertEquals(2, largeFormParts.size());
            for (var path : (List<Map<String, Object>>)
                    ((Map<String, Object>) largeFormParts.get(0).get("OrStatement")).get("Statements")) {
                org.junit.jupiter.api.Assertions.assertEquals(
                        "EXACTLY",
                        ((Map<String, Object>) path.get("ByteMatchStatement")).get("PositionalConstraint"),
                        "a large form must match its whole path, so no path under or beside it is exempt");
            }
            org.junit.jupiter.api.Assertions.assertEquals(
                    largeForms.getValue(),
                    ((Map<String, Object>) largeFormParts.get(1).get("ByteMatchStatement")).get("SearchString"),
                    "a large form must be exempt for its own method and nothing wider");
        }
    }

    /**
     * Finds the /api/v1/*, /api/v1/diya-gl/* and /api/v1/books/* cache behaviours on the
     * distribution and asserts they all point at the same response headers policy, and that the
     * policy carries no CorsConfig - so no behaviour lets CloudFront override whatever CORS header
     * the origin already sent.
     */
    @SuppressWarnings("unchecked")
    static void assertApiBehavioursHaveNoCorsOverride(Template template) {
        var distributions = template.findResources("AWS::CloudFront::Distribution");
        org.junit.jupiter.api.Assertions.assertEquals(1, distributions.size());
        var distributionConfig = (Map<String, Object>)
                ((Map<String, Object>) distributions.values().iterator().next()).get("Properties");
        var config = (Map<String, Object>) distributionConfig.get("DistributionConfig");
        var cacheBehaviors = (List<Map<String, Object>>) config.get("CacheBehaviors");

        var apiBehaviour = cacheBehaviors.stream()
                .filter(behaviour -> "/api/v1/*".equals(behaviour.get("PathPattern")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected an /api/v1/* cache behaviour"));
        var diyaGlBehaviour = cacheBehaviors.stream()
                .filter(behaviour -> "/api/v1/diya-gl/*".equals(behaviour.get("PathPattern")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected an /api/v1/diya-gl/* cache behaviour"));
        var booksBehaviour = cacheBehaviors.stream()
                .filter(behaviour -> "/api/v1/books/*".equals(behaviour.get("PathPattern")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected a /api/v1/books/* cache behaviour"));

        String apiPolicyLogicalId =
                (String) ((Map<String, Object>) apiBehaviour.get("ResponseHeadersPolicyId")).get("Ref");
        String diyaGlPolicyLogicalId =
                (String) ((Map<String, Object>) diyaGlBehaviour.get("ResponseHeadersPolicyId")).get("Ref");
        String booksPolicyLogicalId =
                (String) ((Map<String, Object>) booksBehaviour.get("ResponseHeadersPolicyId")).get("Ref");
        org.junit.jupiter.api.Assertions.assertEquals(
                apiPolicyLogicalId,
                diyaGlPolicyLogicalId,
                "expected /api/v1/* and /api/v1/diya-gl/* to share one response headers policy");
        org.junit.jupiter.api.Assertions.assertEquals(
                booksPolicyLogicalId,
                apiPolicyLogicalId,
                "expected /api/v1/* and /api/v1/books/* to share one response headers policy");

        var policyResource =
                template.findResources("AWS::CloudFront::ResponseHeadersPolicy").get(apiPolicyLogicalId);
        org.junit.jupiter.api.Assertions.assertTrue(
                policyResource != null, "expected to find the shared API response headers policy resource");
        var policyProperties = (Map<String, Object>) ((Map<String, Object>) policyResource).get("Properties");
        var policyConfig = (Map<String, Object>) policyProperties.get("ResponseHeadersPolicyConfig");
        org.junit.jupiter.api.Assertions.assertFalse(
                policyConfig.containsKey("CorsConfig"),
                "expected the shared API response headers policy to carry no CorsConfig");
    }

    /**
     * Asserts every Lambda function carries an explicit {@code LoggingConfig.LogGroup}, so its logs
     * land in a group this stack retains and deletes with it, not an unnamed one CloudWatch creates
     * with no retention on first invoke. The one known exception is CDK's built-in
     * auto-delete-objects handler, which exposes no logGroup option at all.
     */
    @SuppressWarnings("unchecked")
    static void assertEveryLambdaHasAnExplicitLogGroup(Template template) {
        var missing = new ArrayList<String>();
        template.findResources("AWS::Lambda::Function").forEach((id, resource) -> {
            var properties = (Map<String, Object>) resource.get("Properties");
            var loggingConfig = properties == null ? null : (Map<String, Object>) properties.get("LoggingConfig");
            if (loggingConfig != null && loggingConfig.containsKey("LogGroup")) return;
            var description = String.valueOf(properties == null ? "" : properties.get("Description"));
            if (description.contains("auto-deleting objects")) return;
            missing.add(id);
        });
        org.junit.jupiter.api.Assertions.assertTrue(
                missing.isEmpty(), "Lambda functions with no explicit log group: " + missing);
    }

    @SuppressWarnings("unchecked")
    static void assertHasEnvironmentVariable(Template template, String functionName, String variableName) {
        boolean found = template.findResources("AWS::Lambda::Function").values().stream()
                .anyMatch(resource -> {
                    var properties = (Map<String, Object>) resource.get("Properties");
                    if (properties == null || !functionName.equals(properties.get("FunctionName"))) return false;
                    var environment = (Map<String, Object>) properties.get("Environment");
                    var variables = environment == null ? null : (Map<String, Object>) environment.get("Variables");
                    return variables != null && variables.containsKey(variableName);
                });
        org.junit.jupiter.api.Assertions.assertTrue(
                found, "expected " + functionName + " to have the " + variableName + " environment variable");
    }

    /** The DLQ and message-age checks of async functions that keep a pair of their own. */
    static List<String> outsideCallerQueueChecks(String... functionNames) {
        var checks = new ArrayList<String>();
        for (String functionName : functionNames) {
            checks.add(functionName + "-dlq-not-empty");
            checks.add(functionName + "-queue-message-age");
        }
        return checks;
    }

    /** Every Lambda in the template, except the header check consumer, names the header check queue. */
    @SuppressWarnings("unchecked")
    static void assertFunctionsNameHeaderCheckQueue(Template template, String queueName) {
        int functions = 0;
        for (Map<String, Object> function :
                template.findResources("AWS::Lambda::Function").values()) {
            var properties = (Map<String, Object>) function.get("Properties");
            var variables =
                    (Map<String, Object>) ((Map<String, Object>) properties.get("Environment")).get("Variables");
            if (String.valueOf(properties.get("FunctionName")).endsWith("-hmrc-fph-check-worker")) continue;
            functions++;
            org.junit.jupiter.api.Assertions.assertTrue(
                    String.valueOf(variables.get("FPH_CHECK_QUEUE_URL")).contains(queueName),
                    properties.get("FunctionName") + " names the header check queue");
        }
        org.junit.jupiter.api.Assertions.assertTrue(functions > 0);
    }

    static List<String> joined(List<String> first, List<String> second) {
        var all = new ArrayList<>(first);
        all.addAll(second);
        return all;
    }

    /**
     * Asserts a deployment-set stack's alarm shape: one {@code -stack-errors} alarm on the
     * stack's one log error metric, routed by OpsStack's rule; the queue checks (after the
     * {@code tt-witheight-app-} prefix) are exactly {@code expectedQueueChecks}: a DLQ and a
     * message-age alarm for each async function that calls an external API, and grouped ones for
     * the others; every function log group feeds both the stack's error metric and the deployment's
     * shared invocation-errors metric; and there is no composite alarm and no per-function log
     * error alarm.
     */
    @SuppressWarnings("unchecked")
    static void assertStackErrorsAlarm(
            Template template, List<String> expectedQueueChecks, List<String> routedPrefixes) {
        String stackErrorsName = assertOneRoutedStackErrorsAlarm(template, routedPrefixes);
        org.junit.jupiter.api.Assertions.assertTrue(
                stackErrorsName.startsWith("tt-witheight-app-"), "The stack error alarm carries the set's prefix");

        var queueChecks = new ArrayList<String>();
        for (Map<String, Object> alarm :
                template.findResources("AWS::CloudWatch::Alarm").values()) {
            String name = String.valueOf(((Map<String, Object>) alarm.get("Properties")).get("AlarmName"));
            if (name.endsWith("-not-empty") || name.endsWith("-message-age")) {
                queueChecks.add(name.substring("tt-witheight-app-".length()));
            }
        }
        java.util.Collections.sort(queueChecks);
        var expectedQueue = new ArrayList<>(expectedQueueChecks);
        java.util.Collections.sort(expectedQueue);
        assertEquals(
                expectedQueue, queueChecks, "Queue checks: a pair per outside caller, grouped alarms for the rest");

        var logErrorsLogGroups = new java.util.HashSet<String>();
        var invocationErrorsLogGroups = new java.util.HashSet<String>();
        for (Map<String, Object> filter :
                template.findResources("AWS::Logs::MetricFilter").values()) {
            Map<String, Object> props = (Map<String, Object>) filter.get("Properties");
            Map<String, Object> transformation =
                    ((List<Map<String, Object>>) props.get("MetricTransformations")).get(0);
            if (!Lambda.LOG_METRIC_NAMESPACE.equals(transformation.get("MetricNamespace"))) continue;
            String logGroup = String.valueOf(props.get("LogGroupName"));
            String metricName = String.valueOf(transformation.get("MetricName"));
            if (metricName.equals("tt-witheight-app" + Lambda.DEPLOYMENT_ERRORS_SUFFIX)) {
                invocationErrorsLogGroups.add(logGroup);
            } else {
                assertEquals(stackErrorsName, metricName, "Every log error filter feeds the stack's one metric");
                logErrorsLogGroups.add(logGroup);
            }
        }
        org.junit.jupiter.api.Assertions.assertFalse(logErrorsLogGroups.isEmpty());
        assertEquals(
                logErrorsLogGroups,
                invocationErrorsLogGroups,
                "Every function log group feeding the stack error metric also feeds the shared invocation-errors"
                        + " metric");
    }

    /**
     * Asserts an environment stack's alarm shape: one {@code -stack-errors} alarm over every
     * function's error lines, every alarm routed on its own by OpsStack's rule, and no composite.
     * {@code expectedFunctionErrorsAlarms} pins the number of Lambda Errors alarms (one per
     * function and one per async worker); pass {@code null} when it depends on optional config.
     */
    @SuppressWarnings("unchecked")
    static void assertEnvironmentStackAlarms(
            Template template, Integer expectedFunctionErrorsAlarms, List<String> routedPrefixes) {
        String stackErrorsName = assertOneRoutedStackErrorsAlarm(template, routedPrefixes);
        int functionErrorsAlarms = 0;
        for (Map<String, Object> alarm :
                template.findResources("AWS::CloudWatch::Alarm").values()) {
            Map<String, Object> props = (Map<String, Object>) alarm.get("Properties");
            String name = String.valueOf(props.get("AlarmName"));
            org.junit.jupiter.api.Assertions.assertTrue(
                    startsWithAny(name, routedPrefixes),
                    "Alarm '" + name + "' does not start with any routed prefix " + routedPrefixes
                            + " — it is a silent alarm");
            if ("AWS/Lambda".equals(props.get("Namespace")) && "Errors".equals(props.get("MetricName"))) {
                functionErrorsAlarms++;
            }
        }
        if (expectedFunctionErrorsAlarms != null) {
            assertEquals(
                    expectedFunctionErrorsAlarms.intValue(),
                    functionErrorsAlarms,
                    "Lambda Errors alarms beside " + stackErrorsName);
        }
        for (Map<String, Object> filter :
                template.findResources("AWS::Logs::MetricFilter").values()) {
            Map<String, Object> props = (Map<String, Object>) filter.get("Properties");
            Map<String, Object> transformation =
                    ((List<Map<String, Object>>) props.get("MetricTransformations")).get(0);
            if (!Lambda.LOG_METRIC_NAMESPACE.equals(transformation.get("MetricNamespace"))) continue;
            assertEquals(
                    stackErrorsName,
                    transformation.get("MetricName"),
                    "Every log error filter feeds the stack's one metric");
        }
    }

    /**
     * The name of the template's one {@code -stack-errors} alarm, after asserting there is exactly
     * one, it is routed, and the template has no composite alarm and no per-function log error
     * alarm.
     */
    @SuppressWarnings("unchecked")
    static String assertOneRoutedStackErrorsAlarm(Template template, List<String> routedPrefixes) {
        template.resourceCountIs("AWS::CloudWatch::CompositeAlarm", 0);
        var stackErrors = new ArrayList<String>();
        for (Map<String, Object> alarm :
                template.findResources("AWS::CloudWatch::Alarm").values()) {
            String name = String.valueOf(((Map<String, Object>) alarm.get("Properties")).get("AlarmName"));
            org.junit.jupiter.api.Assertions.assertFalse(
                    name.endsWith("-log-errors"), "Per-function log error alarm " + name);
            org.junit.jupiter.api.Assertions.assertFalse(name.startsWith("check-"), "Unrouted alarm name " + name);
            if (name.endsWith(Lambda.STACK_ERRORS_SUFFIX)) stackErrors.add(name);
        }
        assertEquals(1, stackErrors.size(), "One stack error alarm per stack, found " + stackErrors);
        String name = stackErrors.get(0);
        org.junit.jupiter.api.Assertions.assertTrue(
                startsWithAny(name, routedPrefixes),
                "Stack error alarm '" + name + "' does not start with any routed prefix " + routedPrefixes);
        return name;
    }

    static boolean startsWithAny(String value, List<String> prefixes) {
        for (String prefix : prefixes) {
            if (value.startsWith(prefix)) return true;
        }
        return false;
    }

    /**
     * Reads the {@code alarmName} prefix matchers off OpsStack's {@code *-alarm-state-change}
     * EventBridge rule — the actual routing contract, not a copy of it.
     */
    @SuppressWarnings("unchecked")
    static List<String> routedAlarmNamePrefixes(Template opsStackTemplate) {
        Map<String, Map<String, Object>> rules = opsStackTemplate.findResources("AWS::Events::Rule");
        for (Map.Entry<String, Map<String, Object>> entry : rules.entrySet()) {
            Map<String, Object> props = (Map<String, Object>) entry.getValue().get("Properties");
            if (props == null) continue;
            String name = String.valueOf(props.get("Name"));
            if (!name.endsWith("-alarm-state-change")) continue;
            Map<String, Object> eventPattern = (Map<String, Object>) props.get("EventPattern");
            Map<String, Object> detail = (Map<String, Object>) eventPattern.get("detail");
            List<Object> alarmNameMatchers = (List<Object>) detail.get("alarmName");
            List<String> prefixes = new ArrayList<>();
            for (Object matcher : alarmNameMatchers) {
                Map<String, Object> matcherMap = (Map<String, Object>) matcher;
                Object prefix = matcherMap.get("prefix");
                if (prefix != null) prefixes.add(String.valueOf(prefix));
            }
            return prefixes;
        }
        throw new AssertionFailedError("No *-alarm-state-change EventBridge rule found in OpsStack template");
    }

    @SuppressWarnings("unchecked")
    static void dumpIamPolicies(Template template) {
        Map<String, Map<String, Object>> policies = template.findResources("AWS::IAM::Policy");
        infof("[IAM diag] Found %d AWS::IAM::Policy resources in AccountStack", policies.size());
        for (Map.Entry<String, Map<String, Object>> e : policies.entrySet()) {
            Map<String, Object> props = (Map<String, Object>) e.getValue().get("Properties");
            if (props == null) continue;
            Object roles = props.get("Roles");
            String rolesStr = roles == null ? "<null>" : roles.toString();
            infof("[IAM diag] policy=%s Roles=%s", e.getKey(), rolesStr);
            Object doc = props.get("PolicyDocument");
            if (doc instanceof Map) {
                Object stmts = ((Map<String, Object>) doc).get("Statement");
                if (stmts instanceof List<?>) {
                    int i = 0;
                    for (Object s : (List<Object>) stmts) {
                        if (s instanceof Map) {
                            Map<String, Object> st = (Map<String, Object>) s;
                            Object act = st.get("Action");
                            Object res = st.get("Resource");
                            infof("[IAM diag]   stmt[%d] Action=%s Resource=%s", i, act, res);
                        }
                        i++;
                    }
                }
            }
        }
    }

    /**
     * Count AWS::IAM::Policy resources in {@code template} that (a) attach to a role whose logical
     * id contains {@code lambdaSlug} and (b) grant {@code dynamodb:UpdateItem} on a resource whose
     * logical id contains "bundles-table".
     */
    /**
     * Returns the roles holding dynamodb:Scan or dynamodb:BatchGetItem, minus the ones expected to.
     * Role names are reported as the CloudFormation logical id, which carries the Lambda's name.
     */
    @SuppressWarnings("unchecked")
    static List<String> findRolesGrantedBulkReads(Template template, List<String> rolesThatReadInBulk) {
        List<String> found = new java.util.ArrayList<>();
        Map<String, Map<String, Object>> policies = template.findResources("AWS::IAM::Policy");
        for (Map.Entry<String, Map<String, Object>> entry : policies.entrySet()) {
            Map<String, Object> props = (Map<String, Object>) entry.getValue().get("Properties");
            if (props == null) continue;
            if (!policyGrantsBulkRead(props)) continue;
            boolean expected = rolesThatReadInBulk.stream().anyMatch(slug -> policyAttachesToRoleMatching(props, slug));
            if (!expected) found.add(entry.getKey());
        }
        return found;
    }

    @SuppressWarnings("unchecked")
    static boolean policyGrantsBulkRead(Map<String, Object> policyProps) {
        Object document = policyProps.get("PolicyDocument");
        if (!(document instanceof Map)) return false;
        Object statements = ((Map<String, Object>) document).get("Statement");
        if (!(statements instanceof List<?>)) return false;
        for (Object statementObj : (List<Object>) statements) {
            if (!(statementObj instanceof Map)) continue;
            Object action = ((Map<String, Object>) statementObj).get("Action");
            List<Object> actions =
                    action instanceof List<?> ? (List<Object>) action : action == null ? List.of() : List.of(action);
            for (Object a : actions) {
                if ("dynamodb:Scan".equals(a) || "dynamodb:BatchGetItem".equals(a)) return true;
            }
        }
        return false;
    }

    static long countIamPoliciesWithUpdateItemOnBundlesTable(Template template, String lambdaSlug) {
        Map<String, Map<String, Object>> policies = template.findResources("AWS::IAM::Policy");
        long matches = 0;
        for (Map.Entry<String, Map<String, Object>> entry : policies.entrySet()) {
            Map<String, Object> resource = entry.getValue();
            @SuppressWarnings("unchecked")
            Map<String, Object> props = (Map<String, Object>) resource.get("Properties");
            if (props == null) continue;
            if (!policyAttachesToRoleMatching(props, lambdaSlug)) continue;
            if (!policyStatementsGrantUpdateItemOnBundlesTable(props)) continue;
            matches++;
        }
        return matches;
    }

    @SuppressWarnings("unchecked")
    static boolean policyAttachesToRoleMatching(Map<String, Object> policyProps, String slug) {
        Object roles = policyProps.get("Roles");
        if (!(roles instanceof List<?>)) return false;
        for (Object role : (List<Object>) roles) {
            if (!(role instanceof Map)) continue;
            Object ref = ((Map<String, Object>) role).get("Ref");
            if (ref instanceof String && ((String) ref).toLowerCase().contains(slug.replace("-", ""))) {
                return true;
            }
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    static boolean policyStatementsGrantUpdateItemOnBundlesTable(Map<String, Object> policyProps) {
        Object document = policyProps.get("PolicyDocument");
        if (!(document instanceof Map)) return false;
        Object statements = ((Map<String, Object>) document).get("Statement");
        if (!(statements instanceof List<?>)) return false;
        for (Object statementObj : (List<Object>) statements) {
            if (!(statementObj instanceof Map)) continue;
            Map<String, Object> statement = (Map<String, Object>) statementObj;
            if (!statementGrantsUpdateItem(statement)) continue;
            if (statementTargetsBundlesTable(statement)) return true;
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    static boolean statementGrantsUpdateItem(Map<String, Object> statement) {
        Object action = statement.get("Action");
        if (action instanceof String) return "dynamodb:UpdateItem".equals(action);
        if (action instanceof List<?>) {
            for (Object a : (List<Object>) action) {
                if ("dynamodb:UpdateItem".equals(a)) return true;
            }
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    static boolean statementTargetsBundlesTable(Map<String, Object> statement) {
        Object resource = statement.get("Resource");
        List<Object> resources = resource instanceof List<?>
                ? (List<Object>) resource
                : resource == null ? List.of() : List.of(resource);
        for (Object r : resources) {
            if (resourceRefersToBundlesTable(r)) return true;
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    static boolean resourceRefersToBundlesTable(Object resource) {
        // Bundles table physical name is "{env}-env-bundles" (see SubmitSharedNames.bundlesTableName).
        // Sister tables use "{env}-env-bundle-capacity" / "{env}-env-bundle-*-async-requests", so
        // the exact substring "env-bundles" uniquely identifies the bundles table.
        if (resource instanceof String) {
            return ((String) resource).contains("env-bundles");
        }
        if (resource instanceof List<?>) {
            for (Object part : (List<Object>) resource) {
                if (resourceRefersToBundlesTable(part)) return true;
            }
            return false;
        }
        if (resource instanceof Map) {
            Map<String, Object> map = (Map<String, Object>) resource;
            Object ref = map.get("Ref");
            if (ref instanceof String && ((String) ref).toLowerCase().contains("bundlestable")) return true;
            Object fnGetAtt = map.get("Fn::GetAtt");
            if (fnGetAtt instanceof List<?>) {
                for (Object part : (List<Object>) fnGetAtt) {
                    if (part instanceof String && ((String) part).toLowerCase().contains("bundlestable")) return true;
                }
            }
            Object fnJoin = map.get("Fn::Join");
            if (fnJoin instanceof List<?>) {
                for (Object part : (List<Object>) fnJoin) {
                    if (resourceRefersToBundlesTable(part)) return true;
                }
            }
            if (map.get("Fn::Sub") instanceof String s && s.contains("env-bundles")) return true;
            for (Object value : map.values()) {
                if (value instanceof List<?>) {
                    for (Object part : (List<Object>) value) {
                        if (resourceRefersToBundlesTable(part)) return true;
                    }
                }
            }
        }
        return false;
    }

    /**
     * True if some IAM policy attached to a role matching {@code slug} grants {@code action} on a
     * resource whose ARN string ends in {@code resourceSuffix}. Used to confirm an index grant
     * (e.g. {@code /index/bundleId-expiry-index}) landed on the expected role.
     */
    @SuppressWarnings("unchecked")
    static boolean findRoleGrantedActionOnResourceSuffix(
            Template template, String slug, String action, String resourceSuffix) {
        Map<String, Map<String, Object>> policies = template.findResources("AWS::IAM::Policy");
        for (Map<String, Object> resource : policies.values()) {
            Map<String, Object> props = (Map<String, Object>) resource.get("Properties");
            if (props == null) continue;
            if (!policyAttachesToRoleMatching(props, slug)) continue;
            Object document = props.get("PolicyDocument");
            if (!(document instanceof Map)) continue;
            Object statements = ((Map<String, Object>) document).get("Statement");
            if (!(statements instanceof List<?>)) continue;
            for (Object statementObj : (List<Object>) statements) {
                if (!(statementObj instanceof Map)) continue;
                Map<String, Object> statement = (Map<String, Object>) statementObj;
                if (!statementGrantsAction(statement, action)) continue;
                if (statementTargetsResourceEndingWith(statement, resourceSuffix)) return true;
            }
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    static boolean statementGrantsAction(Map<String, Object> statement, String action) {
        Object statementAction = statement.get("Action");
        if (statementAction instanceof String) return action.equals(statementAction);
        if (statementAction instanceof List<?>) {
            for (Object a : (List<Object>) statementAction) {
                if (action.equals(a)) return true;
            }
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    static boolean statementTargetsResourceEndingWith(Map<String, Object> statement, String suffix) {
        Object resource = statement.get("Resource");
        List<Object> resources = resource instanceof List<?>
                ? (List<Object>) resource
                : resource == null ? List.of() : List.of(resource);
        for (Object r : resources) {
            if (resourceEndsWith(r, suffix)) return true;
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    static boolean resourceEndsWith(Object resource, String suffix) {
        if (resource instanceof String) return ((String) resource).endsWith(suffix);
        if (resource instanceof List<?>) {
            for (Object part : (List<Object>) resource) {
                if (resourceEndsWith(part, suffix)) return true;
            }
            return false;
        }
        if (resource instanceof Map) {
            Map<String, Object> map = (Map<String, Object>) resource;
            Object fnJoin = map.get("Fn::Join");
            if (fnJoin instanceof List<?> joinArgs && joinArgs.size() == 2) {
                return resourceEndsWith(joinArgs.get(1), suffix);
            }
            Object fnSub = map.get("Fn::Sub");
            if (fnSub instanceof String s) return s.endsWith(suffix);
        }
        return false;
    }

    static @NotNull Map<String, Object> buildContextPropertyMapFromCdkJsonPath(Path cdkJsonPath) throws IOException {
        String json = Files.readString(cdkJsonPath);

        // 2) Extract the "context" object
        ObjectMapper om = new ObjectMapper();
        JsonNode root = om.readTree(json);
        JsonNode ctxNode = root.path("context");

        Map<String, Object> ctx = new HashMap<>();
        for (Map.Entry<String, JsonNode> e : ctxNode.properties()) {
            // CDK context values are Objects; in your case they’re strings
            ctx.put(e.getKey(), e.getValue().asText());
        }
        return ctx;
    }

    static void assertApiRoute(List<Template> apiTemplates, Map<String, Object> routeProperties) {
        int found = 0;
        for (Template template : apiTemplates) {
            found += template.findResources("AWS::ApiGatewayV2::Route", Map.of("Properties", routeProperties))
                    .size();
        }
        assertEquals(1, found, "route " + routeProperties + " across the API stacks");
    }

    @SuppressWarnings("unchecked")
    static void assertResourceTotalUnder(Template template, int limit) {
        Map<String, Object> resources =
                (Map<String, Object>) ((Map<String, Object>) template.toJSON()).get("Resources");
        infof("API stack resource total: %d", resources.size());
        if (resources.size() >= limit) {
            throw new AssertionFailedError("API stack has " + resources.size() + " resources, limit " + limit);
        }
    }
}
