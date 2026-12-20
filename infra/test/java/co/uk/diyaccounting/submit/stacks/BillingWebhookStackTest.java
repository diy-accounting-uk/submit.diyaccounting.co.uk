/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.CfnElement;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

class BillingWebhookStackTest {

    private static BillingWebhookStack synthBillingWebhookStack() {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();
        return new BillingWebhookStack(
                app,
                "TestBillingWebhookStack",
                BillingWebhookStack.BillingWebhookStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("docs")
                        .deploymentName("docs")
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(sharedNames)
                        .baseImageTag("latest")
                        .hostedZoneName("diyaccounting.co.uk")
                        .hostedZoneId("Z0000000000000")
                        .regionalCertificateArn(
                                "arn:aws:acm:eu-west-2:111111111111:certificate/00000000-0000-0000-0000-000000000000")
                        .stripeSecretKeyArn("")
                        .stripeTestSecretKeyArn("")
                        .stripeWebhookSecretArn("")
                        .stripeTestWebhookSecretArn("")
                        .build());
    }

    @Test
    void theBundleLapseFunctionReadsTheBundlesStreamFilteredToTheResidentBundleIds() {
        BillingWebhookStack stack = synthBillingWebhookStack();
        Template template = Template.fromStack(stack);
        String functionName = SubmitSharedNames.forDocs().billing.envDiyaGlBundleLapseLambdaFunctionName;

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        functionName,
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "BUNDLE_DYNAMODB_TABLE_NAME",
                                        SubmitSharedNames.forDocs().data.bundlesTableName,
                                        "DIYA_GL_BUCKET_NAME",
                                        SubmitSharedNames.forDocs().data.diyaGlBucketName)))))));
        template.hasResourceProperties(
                "AWS::Lambda::EventSourceMapping",
                Match.objectLike(Map.of(
                        "StartingPosition",
                        "LATEST",
                        "FunctionResponseTypes",
                        List.of("ReportBatchItemFailures"),
                        "FilterCriteria",
                        Map.of(
                                "Filters",
                                List.of(Map.of("Pattern", BillingWebhookStack.BUNDLE_LAPSE_FILTER_PATTERN))))));
    }

    @Test
    void theStreamFilterPassesEveryChangeOfAResidentBundleByItsKey() {
        assertEquals(
                "{\"eventName\":[\"INSERT\",\"MODIFY\",\"REMOVE\"],"
                        + "\"dynamodb\":{\"Keys\":{\"bundleId\":{\"S\":"
                        + "[\"resident-pro\",\"resident-tax-agent\",\"resident-pro-comp\"]}}}}",
                BillingWebhookStack.BUNDLE_LAPSE_FILTER_PATTERN);
    }

    @Test
    void theStreamFilterBundleIdsAreTheCatalogueBundlesThatIncludeResidentPro() throws IOException {
        assertEquals(
                bundleIdsIncluding(Path.of("web/public/submit.catalogue.toml"), "resident-pro"),
                Set.copyOf(BillingWebhookStack.DIYA_GL_RESIDENT_BUNDLE_IDS));
    }

    // The catalogue's bundle ids that are the given id or include it, directly or through another
    // bundle: what bundleIdsIncluding in web/public/lib/services/catalogue-aggregates.js answers.
    private static Set<String> bundleIdsIncluding(Path catalogue, String bundleId) throws IOException {
        Map<String, List<String>> includesById = new HashMap<>();
        Pattern idLine = Pattern.compile("^id\\s*=\\s*\"([^\"]+)\"");
        Pattern includesLine = Pattern.compile("^includes\\s*=\\s*\\[([^\\]]*)\\]");
        Pattern quoted = Pattern.compile("\"([^\"]+)\"");
        String section = "";
        String currentId = null;
        for (String line : Files.readAllLines(catalogue)) {
            String trimmed = line.trim();
            if (trimmed.startsWith("[")) {
                section = trimmed;
                if (!section.equals("[[bundles]]")) currentId = null;
                continue;
            }
            if (!section.equals("[[bundles]]")) continue;
            Matcher id = idLine.matcher(trimmed);
            if (id.find()) {
                currentId = id.group(1);
                includesById.put(currentId, new ArrayList<>());
                continue;
            }
            Matcher includes = includesLine.matcher(trimmed);
            if (currentId != null && includes.find()) {
                Matcher each = quoted.matcher(includes.group(1));
                while (each.find()) includesById.get(currentId).add(each.group(1));
            }
        }
        Set<String> including = new HashSet<>(Set.of(bundleId));
        boolean grew = true;
        while (grew) {
            grew = false;
            for (var entry : includesById.entrySet()) {
                if (!including.contains(entry.getKey())
                        && entry.getValue().stream().anyMatch(including::contains)) {
                    including.add(entry.getKey());
                    grew = true;
                }
            }
        }
        return including;
    }

    @Test
    void theBundleLapseFunctionRunsEveryHour() {
        BillingWebhookStack stack = synthBillingWebhookStack();
        Template template = Template.fromStack(stack);

        template.hasResourceProperties(
                "AWS::Events::Rule", Match.objectLike(Map.of("ScheduleExpression", "rate(1 hour)")));
    }

    @Test
    void theBundleLapseFunctionGetsTheStreamTheExpiryIndexAndTheBookRetag() {
        BillingWebhookStack stack = synthBillingWebhookStack();
        Template template = Template.fromStack(stack);
        var actions = actionsOfRole(template, stack.getLogicalId((CfnElement)
                stack.diyaGlBundleLapseFunction.getRole().getNode().getDefaultChild()));

        for (String action : List.of(
                "dynamodb:GetRecords",
                "dynamodb:GetShardIterator",
                "dynamodb:DescribeStream",
                "dynamodb:ListStreams",
                "dynamodb:Query",
                "s3:ListBucket",
                "s3:GetObject",
                "s3:PutObject",
                "s3:PutObjectTagging")) {
            assertTrue(actions.contains(action), "expected the lapse function's role to allow " + action);
        }
        assertFalse(actions.contains("s3:DeleteObject"), "the lapse function deletes nothing");
    }

    @SuppressWarnings("unchecked")
    private static List<String> actionsOfRole(Template template, String roleLogicalId) {
        var actions = new ArrayList<String>();
        template.findResources("AWS::IAM::Policy").forEach((id, policy) -> {
            var properties = (Map<String, Object>) policy.get("Properties");
            var roles = (List<Object>) properties.get("Roles");
            boolean attached = roles.stream()
                    .anyMatch(role ->
                            role instanceof Map && roleLogicalId.equals(((Map<String, Object>) role).get("Ref")));
            if (!attached) return;
            var statements = (List<Map<String, Object>>)
                    ((Map<String, Object>) properties.get("PolicyDocument")).get("Statement");
            for (var statement : statements) {
                Object action = statement.get("Action");
                if (action instanceof String single) actions.add(single);
                else actions.addAll((List<String>) action);
            }
        });
        assertFalse(actions.isEmpty(), "expected policies on the lapse function's role");
        return actions;
    }
}
