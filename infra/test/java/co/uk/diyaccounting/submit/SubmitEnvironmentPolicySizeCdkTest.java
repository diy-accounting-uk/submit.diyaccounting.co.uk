/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junitpioneer.jupiter.SetEnvironmentVariable;
import software.amazon.awscdk.App;
import software.amazon.awscdk.AppProps;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.assertions.Template;

/**
 * IAM refuses an inline policy over 10,240 bytes at deploy time. Every AWS::IAM::Policy the
 * environment app synthesises stays under {@link #LARGEST_POLICY_BYTES}, so a policy that grows
 * with the number of tables or functions fails here before a deploy does.
 */
@WithFilingFeeSettings
@SetEnvironmentVariable.SetEnvironmentVariables({
    @SetEnvironmentVariable(key = "ENVIRONMENT_NAME", value = "ci"),
    @SetEnvironmentVariable(key = "DEPLOYMENT_NAME", value = "ci"),
    @SetEnvironmentVariable(key = "BASE_IMAGE_TAG", value = "env-policy-size-test"),
    @SetEnvironmentVariable(key = "COLLAB_COORDINATOR_PUBLIC_KEY_PATH", value = "target/no-such-coordinator.pub"),
    @SetEnvironmentVariable(
            key = "GOOGLE_CLIENT_SECRET_ARN",
            value = "arn:aws:secretsmanager:eu-west-2:111111111111:secret:policy-size-google-secret"),
    @SetEnvironmentVariable(
            key = "MICROSOFT_CLIENT_SECRET_ARN",
            value = "arn:aws:secretsmanager:eu-west-2:111111111111:secret:policy-size-microsoft-secret"),
    @SetEnvironmentVariable(key = "HOLDING_DOC_ROOT_PATH", value = "./web/holding"),
    @SetEnvironmentVariable(key = "CDK_DEFAULT_ACCOUNT", value = "111111111111"),
    @SetEnvironmentVariable(key = "LAKE_ACCOUNT_ID", value = "222222222222"),
    @SetEnvironmentVariable(key = "CDK_DEFAULT_REGION", value = "eu-west-2"),
})
class SubmitEnvironmentPolicySizeCdkTest {

    private static final int LARGEST_POLICY_BYTES = 9000;

    private static final ObjectMapper JSON = new ObjectMapper();

    private static App synthEnvironmentApp() throws IOException {
        Map<String, Object> ctx = new HashMap<>();
        JsonNode context = JSON.readTree(Files.readString(Path.of("cdk-environment/cdk.json")))
                .get("context");
        context.properties()
                .forEach(entry -> ctx.put(entry.getKey(), entry.getValue().asText()));
        App app = new App(AppProps.builder().context(ctx).build());
        new SubmitEnvironment(app, SubmitEnvironment.loadAppProps(app, "cdk-environment/"));
        app.synth();
        return app;
    }

    @Test
    void everyIamPolicyOfEveryEnvironmentStackStaysUnderTheLimit() throws IOException {
        App app = synthEnvironmentApp();
        List<String> tooLarge = new ArrayList<>();
        int stacksChecked = 0;
        for (var construct : app.getNode().findAll()) {
            if (!(construct instanceof Stack stack)) continue;
            stacksChecked++;
            JsonNode resources =
                    JSON.valueToTree(Template.fromStack(stack).toJSON()).path("Resources");
            int largest = 0;
            String largestId = "none";
            for (var entry : resources.properties()) {
                if (!"AWS::IAM::Policy".equals(entry.getValue().path("Type").asText())) continue;
                int bytes = JSON.writeValueAsString(
                                entry.getValue().path("Properties").path("PolicyDocument"))
                        .getBytes(java.nio.charset.StandardCharsets.UTF_8)
                        .length;
                if (bytes > largest) {
                    largest = bytes;
                    largestId = entry.getKey();
                }
                if (bytes >= LARGEST_POLICY_BYTES) {
                    tooLarge.add(stack.getStackName() + "/" + entry.getKey() + " " + bytes + " bytes");
                }
            }
            System.out.println("Largest IAM policy in " + stack.getStackName() + ": " + largestId + " " + largest);
        }
        assertFalse(stacksChecked == 0, "the environment app synthesised no stack");
        assertEquals(List.of(), tooLarge);
    }

    @Test
    void theDataStackProviderPoliciesGrantOverTheEnvironmentTablesAndNameNoSingleTable() throws IOException {
        App app = synthEnvironmentApp();
        Stack dataStack = app.getNode().findAll().stream()
                .filter(construct ->
                        construct instanceof Stack stack && stack.getStackName().equals("ci-env-DataStack"))
                .map(Stack.class::cast)
                .findFirst()
                .orElseThrow();
        JsonNode resources =
                JSON.valueToTree(Template.fromStack(dataStack).toJSON()).path("Resources");
        List<String> tableResources = new ArrayList<>();
        for (var entry : resources.properties()) {
            if (!"AWS::IAM::Policy".equals(entry.getValue().path("Type").asText())) continue;
            if (!entry.getKey().startsWith("AwsCustomResourceProviderPolicy")
                    && !entry.getKey().startsWith("EnsurePitrProviderPolicy")) continue;
            for (JsonNode statement :
                    entry.getValue().path("Properties").path("PolicyDocument").path("Statement")) {
                JsonNode resource = statement.path("Resource");
                for (JsonNode arn :
                        resource.isArray() ? resource : JSON.createArrayNode().add(resource)) {
                    String text = arnText(arn);
                    if (text.startsWith("arn:aws:dynamodb:")) tableResources.add(text);
                }
            }
        }
        assertFalse(tableResources.isEmpty(), "the provider policies grant no DynamoDB table");
        assertEquals(
                List.of("arn:aws:dynamodb:${AWS::Region}:${AWS::AccountId}:table/ci-env-*"),
                tableResources.stream().distinct().toList());
    }

    /** An ARN as text: a plain string, or an Fn::Join of strings and Refs, each Ref as ${name}. */
    private static String arnText(JsonNode arn) {
        if (arn.isTextual()) return arn.asText();
        JsonNode parts = arn.path("Fn::Join").path(1);
        StringBuilder text = new StringBuilder();
        for (JsonNode part : parts) {
            text.append(
                    part.isTextual() ? part.asText() : "${" + part.path("Ref").asText() + "}");
        }
        return text.toString();
    }
}
