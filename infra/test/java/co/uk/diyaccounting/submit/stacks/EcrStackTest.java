/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Template;

class EcrStackTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    private static Template synthEcrStack(String region) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();
        var stack = new EcrStack(
                app,
                "TestEcrStack",
                EcrStack.EcrStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region(region)
                                .build())
                        .crossRegionReferences(false)
                        .envName("docs")
                        .deploymentName("docs")
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(sharedNames)
                        .build());
        return Template.fromStack(stack);
    }

    @SuppressWarnings("unchecked")
    private static List<JsonNode> lifecycleRules(Template template) throws Exception {
        Map<String, Map<String, Object>> repositories = template.findResources("AWS::ECR::Repository");
        assertEquals(1, repositories.size());
        Map<String, Object> properties =
                (Map<String, Object>) repositories.values().iterator().next().get("Properties");
        Map<String, Object> policy = (Map<String, Object>) properties.get("LifecyclePolicy");
        JsonNode rules =
                JSON.readTree((String) policy.get("LifecyclePolicyText")).get("rules");
        List<JsonNode> list = new ArrayList<>();
        rules.forEach(list::add);
        return list;
    }

    private static JsonNode ruleWithPriority(List<JsonNode> rules, int priority) {
        return rules.stream()
                .filter(rule -> rule.get("rulePriority").asInt() == priority)
                .findFirst()
                .orElseThrow(() -> new AssertionError("no lifecycle rule with priority " + priority));
    }

    @ParameterizedTest
    @ValueSource(strings = {"eu-west-2", "us-east-1"})
    @SuppressWarnings("unchecked")
    void theRepositoryLetsTheAccountsFunctionsInItsRegionPullImages(String region) {
        Map<String, Map<String, Object>> repositories = synthEcrStack(region).findResources("AWS::ECR::Repository");
        Map<String, Object> properties =
                (Map<String, Object>) repositories.values().iterator().next().get("Properties");
        JsonNode statements =
                JSON.valueToTree(properties.get("RepositoryPolicyText")).get("Statement");

        assertEquals(1, statements.size());
        JsonNode statement = statements.get(0);
        assertEquals(EcrStack.LAMBDA_IMAGE_PULL_SID, statement.get("Sid").asText());
        assertEquals("Allow", statement.get("Effect").asText());
        assertEquals(
                "lambda.amazonaws.com",
                statement.get("Principal").get("Service").asText());
        List<String> actions = new ArrayList<>();
        statement.get("Action").forEach(action -> actions.add(action.asText()));
        assertEquals(List.of("ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"), actions);
        assertEquals(
                "arn:aws:lambda:" + region + ":111111111111:function:*",
                statement
                        .get("Condition")
                        .get("StringLike")
                        .get("aws:sourceArn")
                        .asText());
    }

    @ParameterizedTest
    @ValueSource(strings = {"eu-west-2", "us-east-1"})
    void untaggedImagesExpireAfterOneDay(String region) throws Exception {
        JsonNode rule = ruleWithPriority(lifecycleRules(synthEcrStack(region)), 1);

        assertEquals("untagged", rule.get("selection").get("tagStatus").asText());
        assertEquals("sinceImagePushed", rule.get("selection").get("countType").asText());
        assertEquals(1, rule.get("selection").get("countNumber").asInt());
        assertEquals("expire", rule.get("action").get("type").asText());
    }

    @ParameterizedTest
    @ValueSource(strings = {"eu-west-2", "us-east-1"})
    void environmentImagesKeepTheirOwnCountAheadOfApplicationImages(String region) throws Exception {
        JsonNode rule = ruleWithPriority(lifecycleRules(synthEcrStack(region)), 2);

        assertEquals("tagged", rule.get("selection").get("tagStatus").asText());
        assertEquals(
                EcrStack.ENVIRONMENT_IMAGE_TAG_PREFIX,
                rule.get("selection").get("tagPrefixList").get(0).asText());
        assertEquals(
                "imageCountMoreThan", rule.get("selection").get("countType").asText());
        assertEquals(
                EcrStack.ENVIRONMENT_IMAGES_KEPT,
                rule.get("selection").get("countNumber").asInt());
    }

    @ParameterizedTest
    @ValueSource(strings = {"eu-west-2", "us-east-1"})
    void everyRepositoryKeepsABoundedCountOfImages(String region) throws Exception {
        List<JsonNode> rules = lifecycleRules(synthEcrStack(region));
        JsonNode rule = ruleWithPriority(rules, 3);

        assertEquals("any", rule.get("selection").get("tagStatus").asText());
        assertEquals(
                "imageCountMoreThan", rule.get("selection").get("countType").asText());
        assertEquals(
                EcrStack.APPLICATION_IMAGES_KEPT,
                rule.get("selection").get("countNumber").asInt());
        assertEquals(3, rules.size());
    }

    @ParameterizedTest
    @ValueSource(strings = {"eu-west-2", "us-east-1"})
    void aRepositoryHoldsAtMostSixtyImages(String region) throws Exception {
        List<JsonNode> rules = lifecycleRules(synthEcrStack(region));
        int applicationImagesKept =
                ruleWithPriority(rules, 3).get("selection").get("countNumber").asInt();
        int environmentImagesKept =
                ruleWithPriority(rules, 2).get("selection").get("countNumber").asInt();

        assertEquals(
                60,
                environmentImagesKept + applicationImagesKept,
                "the environment rule keeps " + environmentImagesKept
                        + " images and the any-tag rule keeps " + applicationImagesKept
                        + " of the images it did not select");
        assertTrue(applicationImagesKept >= 5, "keeps at least five application deploys");
    }
}
