/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.Lambda;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Template;

/**
 * Each async API worker's queue: its event source reports batch item failures, and the worker it
 * invokes knows that queue's receive limit, so it can hand a record back before the last receive.
 */
class AsyncApiLambdaTest {

    private static final SubmitSharedNames SHARED_NAMES = SubmitSharedNames.forDocs();
    private static Template TEMPLATE;

    @BeforeAll
    static void synthHmrcStack() {
        App app = new App();
        HmrcStack stack = new HmrcStack(
                app,
                "TestAsyncApiLambdaStack",
                HmrcStack.HmrcStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("docs")
                        .deploymentName("docs")
                        .resourceNamePrefix(SHARED_NAMES.appResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(SHARED_NAMES)
                        .baseImageTag("latest")
                        .hmrcBaseUri("https://test-api.service.hmrc.gov.uk")
                        .hmrcClientId("test-client-id")
                        .hmrcClientSecretArn("")
                        .hmrcSandboxBaseUri("https://test-api.service.hmrc.gov.uk")
                        .hmrcSandboxClientId("test-sandbox-client-id")
                        .hmrcSandboxClientSecretArn("arn:aws:secretsmanager:eu-west-2:111111111111:secret:sandbox")
                        .cognitoUserPoolId("eu-west-2_TestPool")
                        .build());
        TEMPLATE = Template.fromStack(stack);
    }

    @Test
    @SuppressWarnings("unchecked")
    void eachWorkerThatReportsBatchItemFailuresKnowsItsQueuesReceiveLimitAndItsOwnTimeLimit() {
        Map<String, Map<String, Object>> resources =
                (Map<String, Map<String, Object>>) TEMPLATE.toJSON().get("Resources");
        var reportingMappings = resources.values().stream()
                .filter(resource -> "AWS::Lambda::EventSourceMapping".equals(resource.get("Type")))
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties ->
                        List.of("ReportBatchItemFailures").equals(properties.get("FunctionResponseTypes")))
                .toList();
        assertFalse(reportingMappings.isEmpty(), "no async worker's event source reports batch item failures");

        for (var mapping : reportingMappings) {
            var queueId = (String)
                    ((List<Object>) ((Map<String, Object>) mapping.get("EventSourceArn")).get("Fn::GetAtt")).get(0);
            var queue = (Map<String, Object>) resources.get(queueId).get("Properties");
            var redrive = (Map<String, Object>) queue.get("RedrivePolicy");
            var queueLimit = String.valueOf(redrive.get("maxReceiveCount"));

            var function = functionBehind(resources, mapping.get("FunctionName"));
            var environment = (Map<String, Object>) function.get("Environment");
            var variables = (Map<String, Object>) environment.get("Variables");
            assertEquals(
                    queueLimit,
                    variables.get("SQS_MAX_RECEIVE_COUNT"),
                    "the worker of queue " + queueId + " carries its queue's maxReceiveCount");
            long timeoutMillis = ((Number) function.get("Timeout")).longValue() * 1000;
            assertEquals(
                    String.valueOf(timeoutMillis),
                    variables.get("WORKER_TIMEOUT_MS"),
                    "the worker of queue " + queueId + " carries its own time limit");
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void eachFunctionWithAnAliasNamesThatAliasInItsServedAliasTagAndNothingElseCarriesTheTag() {
        Map<String, Map<String, Object>> resources =
                (Map<String, Map<String, Object>>) TEMPLATE.toJSON().get("Resources");
        var aliases = resources.values().stream()
                .filter(resource -> "AWS::Lambda::Alias".equals(resource.get("Type")))
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .toList();
        assertFalse(aliases.isEmpty(), "the stack builds no alias");
        var aliasNames = aliases.stream().map(alias -> alias.get("Name")).collect(Collectors.toSet());
        assertEquals(Set.of("pc", "zero"), aliasNames);

        for (var alias : aliases) {
            var function = functionBehind(resources, alias.get("FunctionName"));
            assertEquals(
                    alias.get("Name"),
                    servedAliasTag(function),
                    "the function behind alias " + alias.get("Name") + " names it in " + Lambda.SERVED_ALIAS_TAG);
        }
        var taggedElsewhere = resources.entrySet().stream()
                .filter(entry ->
                        !"AWS::Lambda::Function".equals(entry.getValue().get("Type")))
                .filter(entry -> entry.getValue().get("Properties") instanceof Map<?, ?> properties
                        && servedAliasTag((Map<String, Object>) properties) != null)
                .map(Map.Entry::getKey)
                .toList();
        assertEquals(List.of(), taggedElsewhere);
    }

    @SuppressWarnings("unchecked")
    private static Object servedAliasTag(Map<String, Object> properties) {
        if (!(properties.get("Tags") instanceof List<?> tags)) return null;
        return tags.stream()
                .map(tag -> (Map<String, Object>) tag)
                .filter(tag -> Lambda.SERVED_ALIAS_TAG.equals(tag.get("Key")))
                .map(tag -> tag.get("Value"))
                .findFirst()
                .orElse(null);
    }

    // The function an event source invokes. Its FunctionName names an alias (inside a Fn::Join that
    // builds the alias's name), and the alias names its function by Ref.
    @SuppressWarnings("unchecked")
    private static Map<String, Object> functionBehind(Map<String, Map<String, Object>> resources, Object target) {
        var resource = resources.get(firstRef(target));
        var properties = (Map<String, Object>) resource.get("Properties");
        if ("AWS::Lambda::Function".equals(resource.get("Type"))) return properties;
        return functionBehind(resources, properties.get("FunctionName"));
    }

    @SuppressWarnings("unchecked")
    private static String firstRef(Object node) {
        if (node instanceof Map<?, ?> map) {
            if (map.get("Ref") instanceof String ref) return ref;
            for (Object value : map.values()) {
                String ref = firstRef(value);
                if (ref != null) return ref;
            }
        }
        if (node instanceof List<?> list) {
            for (Object value : list) {
                String ref = firstRef(value);
                if (ref != null) return ref;
            }
        }
        return null;
    }
}
