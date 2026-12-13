/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
    void imagesADeploymentRunsAreSelectedFirst(String region) throws Exception {
        JsonNode rule = ruleWithPriority(lifecycleRules(synthEcrStack(region)), 1);

        assertEquals("tagged", rule.get("selection").get("tagStatus").asText());
        assertEquals(
                EcrStack.LIVE_IMAGE_TAG_PREFIX,
                rule.get("selection").get("tagPrefixList").get(0).asText());
        assertEquals(
                "imageCountMoreThan", rule.get("selection").get("countType").asText());
        assertEquals(
                EcrStack.LIVE_IMAGES_KEPT,
                rule.get("selection").get("countNumber").asInt());
    }

    @ParameterizedTest
    @ValueSource(strings = {"eu-west-2", "us-east-1"})
    void untaggedImagesExpireAfterOneDay(String region) throws Exception {
        JsonNode rule = ruleWithPriority(lifecycleRules(synthEcrStack(region)), 2);

        assertEquals("untagged", rule.get("selection").get("tagStatus").asText());
        assertEquals("sinceImagePushed", rule.get("selection").get("countType").asText());
        assertEquals(1, rule.get("selection").get("countNumber").asInt());
        assertEquals("expire", rule.get("action").get("type").asText());
    }

    @ParameterizedTest
    @ValueSource(strings = {"eu-west-2", "us-east-1"})
    void environmentImagesKeepTheirOwnCount(String region) throws Exception {
        JsonNode rule = ruleWithPriority(lifecycleRules(synthEcrStack(region)), 3);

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
    void applicationImagesKeepTheirOwnCount(String region) throws Exception {
        List<JsonNode> rules = lifecycleRules(synthEcrStack(region));
        JsonNode rule = ruleWithPriority(rules, 4);

        assertEquals("tagged", rule.get("selection").get("tagStatus").asText());
        assertEquals(
                EcrStack.APPLICATION_IMAGE_TAG_PREFIX,
                rule.get("selection").get("tagPrefixList").get(0).asText());
        assertEquals(
                "imageCountMoreThan", rule.get("selection").get("countType").asText());
        assertEquals(
                EcrStack.APPLICATION_IMAGES_KEPT,
                rule.get("selection").get("countNumber").asInt());
        assertEquals(4, rules.size());
    }

    @ParameterizedTest
    @ValueSource(strings = {"eu-west-2", "us-east-1"})
    void noRuleSelectsEveryImage(String region) throws Exception {
        for (JsonNode rule : lifecycleRules(synthEcrStack(region))) {
            assertFalse(
                    "any".equals(rule.get("selection").get("tagStatus").asText()),
                    "an any-tag rule ranks every image, so other kinds of image push its kind out");
        }
    }

    // The rules before each kind of image had its own: an any-tag rule ranked the application
    // images among every other image in the repository.
    private static final String ANY_TAG_RULES =
            """
            {"rules": [
              {"rulePriority": 1, "selection": {"tagStatus": "untagged", "countType": "sinceImagePushed",
                "countUnit": "days", "countNumber": 1}, "action": {"type": "expire"}},
              {"rulePriority": 2, "selection": {"tagStatus": "tagged", "tagPrefixList": ["env-"],
                "countType": "imageCountMoreThan", "countNumber": 50}, "action": {"type": "expire"}},
              {"rulePriority": 3, "selection": {"tagStatus": "any", "countType": "imageCountMoreThan",
                "countNumber": 10}, "action": {"type": "expire"}}
            ]}
            """;

    private static final int ENVIRONMENT_IMAGES_PER_DEPLOY = 8;

    @ParameterizedTest
    @ValueSource(strings = {"eu-west-2", "us-east-1"})
    void theImageOfALiveDeploymentOutlastsSixEnvironmentDeploys(String region) throws Exception {
        Repository repository = new Repository(lifecycleRules(synthEcrStack(region)));
        Image live = repository.push("app-aaaa", "latest", "live-prod-aaaa");
        for (int deploy = 1; deploy <= 6; deploy++) {
            environmentDeploy(repository, deploy);
        }

        assertTrue(repository.holds(live), "the live application image was expired");
        assertEquals(6 * ENVIRONMENT_IMAGES_PER_DEPLOY, repository.imagesTagged("env-"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"eu-west-2", "us-east-1"})
    void anAnyTagRuleExpiresTheLiveImageAfterTwoEnvironmentDeploys(String region) throws Exception {
        Repository repository = new Repository(rulesOf(ANY_TAG_RULES));
        Image live = repository.push("app-aaaa", "latest", "live-prod-aaaa");
        for (int deploy = 1; deploy <= 6; deploy++) {
            environmentDeploy(repository, deploy);
            if (deploy == 1) {
                assertTrue(repository.holds(live), "eight newer images leave it tenth or better");
            }
        }

        assertFalse(repository.holds(live), "the any-tag rule ranked the live image among environment images");
    }

    @ParameterizedTest
    @ValueSource(strings = {"eu-west-2", "us-east-1"})
    void eachKindOfImageIsBoundedByItsOwnCountAndLiveImagesStay(String region) throws Exception {
        Repository repository = new Repository(lifecycleRules(synthEcrStack(region)));
        Image prodLive = repository.push("app-p001", "live-prod-p001");
        Image ciSetLive = null;
        for (int round = 1; round <= 20; round++) {
            environmentDeploy(repository, round);
            String sha = "c%03d".formatted(round);
            Image pushed = repository.push("app-" + sha, "latest");
            if (round == 3) {
                repository.tag(pushed, "live-ci-set1");
                ciSetLive = pushed;
            }
        }

        assertTrue(repository.holds(prodLive), "the prod deployment's image was expired");
        assertTrue(repository.holds(ciSetLive), "the ci set's image was expired");
        assertEquals(EcrStack.ENVIRONMENT_IMAGES_KEPT, repository.imagesTagged("env-"));
        assertEquals(EcrStack.APPLICATION_IMAGES_KEPT, repository.imagesTaggedWithout("app-", "live-"));
        assertTrue(
                repository.size()
                        <= EcrStack.ENVIRONMENT_IMAGES_KEPT
                                + EcrStack.APPLICATION_IMAGES_KEPT
                                + repository.imagesTagged("live-"),
                "holds " + repository.size() + " images");

        repository.untag(ciSetLive, "live-ci-set1");
        environmentDeploy(repository, 21);
        assertFalse(repository.holds(ciSetLive), "an image nobody runs leaves when its live tag goes");
    }

    private static void environmentDeploy(Repository repository, int deploy) {
        for (int image = 1; image <= ENVIRONMENT_IMAGES_PER_DEPLOY; image++) {
            repository.push("env-stack%d-deploy%d".formatted(image, deploy));
        }
    }

    private static List<JsonNode> rulesOf(String policyText) throws Exception {
        List<JsonNode> list = new ArrayList<>();
        JSON.readTree(policyText).get("rules").forEach(list::add);
        return list;
    }

    private static final class Image {
        final int pushedAt;
        final Set<String> tags = new LinkedHashSet<>();

        Image(int pushedAt, String... tags) {
            this.pushedAt = pushedAt;
            this.tags.addAll(List.of(tags));
        }
    }

    /**
     * A repository that applies lifecycle rules as ECR does after every change. Each rule ranks
     * every image it selects, newest first, whether or not a higher-priority rule also selects it.
     * An image is expired only by the first rule in priority order that selects it, and only when
     * that rule's count or age passes it. Pushes are a day apart.
     */
    private static final class Repository {
        private final List<JsonNode> rules;
        private final List<Image> images = new ArrayList<>();
        private int clock = 0;

        Repository(List<JsonNode> rules) {
            this.rules = rules.stream()
                    .sorted(Comparator.comparingInt(
                            rule -> rule.get("rulePriority").asInt()))
                    .toList();
        }

        Image push(String... tags) {
            clock++;
            for (Image image : images) {
                image.tags.removeAll(List.of(tags));
            }
            Image image = new Image(clock, tags);
            images.add(image);
            expire();
            return image;
        }

        void tag(Image image, String tag) {
            for (Image other : images) {
                other.tags.remove(tag);
            }
            image.tags.add(tag);
            expire();
        }

        void untag(Image image, String tag) {
            image.tags.remove(tag);
            expire();
        }

        boolean holds(Image image) {
            return images.contains(image);
        }

        int size() {
            return images.size();
        }

        int imagesTagged(String prefix) {
            return (int) images.stream()
                    .filter(image -> image.tags.stream().anyMatch(tag -> tag.startsWith(prefix)))
                    .count();
        }

        int imagesTaggedWithout(String prefix, String absentPrefix) {
            return (int) images.stream()
                    .filter(image -> image.tags.stream().anyMatch(tag -> tag.startsWith(prefix)))
                    .filter(image -> image.tags.stream().noneMatch(tag -> tag.startsWith(absentPrefix)))
                    .count();
        }

        private void expire() {
            Set<Image> decided = new HashSet<>();
            Set<Image> expired = new HashSet<>();
            for (JsonNode rule : rules) {
                JsonNode selection = rule.get("selection");
                List<Image> selected = images.stream()
                        .filter(image -> selects(selection, image))
                        .sorted(Comparator.comparingInt((Image image) -> image.pushedAt)
                                .reversed())
                        .toList();
                for (int rank = 0; rank < selected.size(); rank++) {
                    Image image = selected.get(rank);
                    if (!decided.add(image)) {
                        continue;
                    }
                    if (passes(selection, rank, image)) {
                        expired.add(image);
                    }
                }
            }
            images.removeAll(expired);
        }

        private boolean passes(JsonNode selection, int rank, Image image) {
            int count = selection.get("countNumber").asInt();
            return switch (selection.get("countType").asText()) {
                case "imageCountMoreThan" -> rank >= count;
                case "sinceImagePushed" -> clock - image.pushedAt > count;
                default -> throw new AssertionError("count type " + selection.get("countType"));
            };
        }

        private static boolean selects(JsonNode selection, Image image) {
            return switch (selection.get("tagStatus").asText()) {
                case "any" -> true;
                case "untagged" -> image.tags.isEmpty();
                case "tagged" -> {
                    List<String> prefixes = new ArrayList<>();
                    selection.get("tagPrefixList").forEach(prefix -> prefixes.add(prefix.asText()));
                    yield image.tags.stream().anyMatch(tag -> prefixes.stream().anyMatch(tag::startsWith));
                }
                default -> throw new AssertionError("tag status " + selection.get("tagStatus"));
            };
        }
    }
}
