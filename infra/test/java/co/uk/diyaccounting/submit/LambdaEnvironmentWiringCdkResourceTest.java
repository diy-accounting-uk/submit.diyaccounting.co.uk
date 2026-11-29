/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.constructs.AbstractApiLambdaProps;
import co.uk.diyaccounting.submit.stacks.CompaniesHouseStack;
import co.uk.diyaccounting.submit.utils.OriginVerifyHelper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jetbrains.annotations.NotNull;
import org.junit.jupiter.api.Test;
import org.junitpioneer.jupiter.SetEnvironmentVariable;
import software.amazon.awscdk.App;
import software.amazon.awscdk.AppProps;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.assertions.Template;

/**
 * Walks every Docker-image Lambda in the synthesized application and environment stacks, follows
 * its handler file's relative imports through {@code app/lib}, {@code app/data} and {@code
 * app/services}, and asserts the {@code process.env.X} and {@code getResourceName("X")} names the
 * code reads are all set on the function's {@code Environment.Variables}. Handlers that
 * transitively import {@code app/lib/appClientResolver.js} must also have their role granted
 * {@code ssm:GetParameter} on the three app-client-id parameters it reads.
 *
 * <p>A function whose {@code ImageConfig} is absent (an edge Lambda, a CDK custom-resource
 * provider, an {@code AwsCustomResource} singleton) carries no application handler file and is
 * skipped. A name a handler reads with an immediate {@code ||} or {@code ??} fallback is treated
 * as optional. Names that are genuinely unwired, or that the Lambda runtime sets itself, live in
 * {@code infra/test/resources/lambda-env-allowlist.txt}.
 */
class LambdaEnvironmentWiringCdkResourceTest {

    private static final AllowList ALLOW_LIST = loadAllowList();

    private static final Pattern IMPORT_FROM = Pattern.compile("\\bfrom\\s*[\"']([^\"']+)[\"']");
    private static final Pattern PROCESS_ENV = Pattern.compile("process\\.env\\.([A-Z][A-Z0-9_]*)");
    private static final Pattern GET_RESOURCE_NAME = Pattern.compile("getResourceName\\(\\s*[\"']([A-Z0-9_]+)[\"']");
    private static final Pattern LINE_COMMENT = Pattern.compile("(?<!:)//.*");
    private static final Pattern BLOCK_COMMENT = Pattern.compile("/\\*.*?\\*/", Pattern.DOTALL);

    private static final Set<String> APP_CLIENT_ID_PARAMETER_SUFFIXES =
            Set.of("submit-app-client-id", "spreadsheets-diya-gl-app-client-id", "mcp-app-client-id");

    @Test
    @SetEnvironmentVariable.SetEnvironmentVariables({
        @SetEnvironmentVariable(key = "ENVIRONMENT_NAME", value = "test"),
        @SetEnvironmentVariable(key = "DEPLOYMENT_NAME", value = "tt-witheight"),
        @SetEnvironmentVariable(
                key = "COGNITO_USER_POOL_ARN",
                value = "arn:aws:cognito-idp:eu-west-2:111111111111:userpool/eu-west-2_123456789"),
        @SetEnvironmentVariable(key = "COGNITO_CLIENT_ID", value = "tt-witheight-cognito-client-id"),
        @SetEnvironmentVariable(key = "COGNITO_DIYA_GL_CLIENT_ID", value = "tt-witheight-cognito-books-client-id"),
        @SetEnvironmentVariable(key = "COGNITO_MCP_CLIENT_ID", value = "tt-witheight-cognito-mcp-client-id"),
        @SetEnvironmentVariable(
                key = "HMRC_CLIENT_SECRET_ARN",
                value = "arn:aws:secretsmanager:eu-west-2:111111111111:secret:tt-witheight/submit/hmrc/client_secret"),
        @SetEnvironmentVariable(
                key = "HMRC_SANDBOX_CLIENT_SECRET_ARN",
                value =
                        "arn:aws:secretsmanager:eu-west-2:111111111111:secret:tt-witheight/submit/hmrc/sandbox_client_secret"),
        @SetEnvironmentVariable(key = "BASE_IMAGE_TAG", value = "test"),
        @SetEnvironmentVariable(key = "CLOUD_TRAIL_ENABLED", value = "true"),
        @SetEnvironmentVariable(key = "SELF_DESTRUCT_DELAY_HOURS", value = "1"),
        @SetEnvironmentVariable(key = "HTTP_API_URL", value = "https://test-api.example.com/"),
        @SetEnvironmentVariable(key = "DOC_ROOT_PATH", value = "web/public"),
        @SetEnvironmentVariable(key = "EDGE_FUNCTION_ASSET_PATH", value = "app/functions/edge"),
        @SetEnvironmentVariable(key = "FILING_FEE_COOLING_OFF_HOURS", value = "72"),
        @SetEnvironmentVariable(key = "FILING_FEE_SEASONED_DAYS", value = "90"),
        @SetEnvironmentVariable(key = "FILING_FEE_CAP_PENCE_PER_SUBSCRIBER", value = "15000"),
        @SetEnvironmentVariable(key = "FILING_FEE_CAP_PENCE_PER_ENVIRONMENT", value = "15000"),
        @SetEnvironmentVariable(key = "FILING_FEE_CAP_WINDOW_DAYS", value = "30"),
        @SetEnvironmentVariable(key = "CDK_DEFAULT_ACCOUNT", value = "111111111111"),
        @SetEnvironmentVariable(key = "CDK_DEFAULT_REGION", value = "eu-west-2"),
    })
    void applicationLambdasCarryEveryEnvironmentVariableTheirHandlerCodeReads() throws IOException {
        Path cdkJsonPath = Path.of("cdk-application/cdk.json").toAbsolutePath();
        Map<String, Object> ctx = buildContextPropertyMapFromCdkJsonPath(cdkJsonPath);
        App app = new App(AppProps.builder().context(ctx).build());

        SubmitApplication.SubmitApplicationProps appProps = SubmitApplication.loadAppProps(app, "cdk-application/");
        var submitApplication = new SubmitApplication(app, appProps);
        app.synth();

        assertEveryImageLambdaIsWired(collectStacks(submitApplication));
        assertEverySendingLambdaRecordsItsCalls(collectStacks(submitApplication));
        assertApiLambdasEnterThroughTheOriginCheck(submitApplication);
    }

    @Test
    @SetEnvironmentVariable.SetEnvironmentVariables({
        @SetEnvironmentVariable(key = "ENVIRONMENT_NAME", value = "test"),
        @SetEnvironmentVariable(key = "DEPLOYMENT_NAME", value = "tt-witheight"),
        @SetEnvironmentVariable(
                key = "GOOGLE_CLIENT_SECRET_ARN",
                value = "arn:aws:secretsmanager:us-east-1:111111111111:secret:tt-witheight-google-secret"),
        @SetEnvironmentVariable(
                key = "MICROSOFT_CLIENT_SECRET_ARN",
                value = "arn:aws:secretsmanager:us-east-1:111111111111:secret:tt-witheight-microsoft-secret"),
        @SetEnvironmentVariable(key = "CLOUD_TRAIL_ENABLED", value = "true"),
        @SetEnvironmentVariable(key = "ACCESS_LOG_GROUP_RETENTION_PERIOD_DAYS", value = "1"),
        @SetEnvironmentVariable(key = "DYNAMODB_RETAIN_RECEIPTS_TABLE", value = "false"),
        @SetEnvironmentVariable(key = "HOLDING_DOC_ROOT_PATH", value = "./web/holding"),
        @SetEnvironmentVariable(key = "FILING_FEE_COOLING_OFF_HOURS", value = "72"),
        @SetEnvironmentVariable(key = "FILING_FEE_SEASONED_DAYS", value = "90"),
        @SetEnvironmentVariable(key = "FILING_FEE_CAP_PENCE_PER_SUBSCRIBER", value = "15000"),
        @SetEnvironmentVariable(key = "FILING_FEE_CAP_PENCE_PER_ENVIRONMENT", value = "15000"),
        @SetEnvironmentVariable(key = "FILING_FEE_CAP_WINDOW_DAYS", value = "30"),
        @SetEnvironmentVariable(key = "CDK_DEFAULT_ACCOUNT", value = "111111111111"),
        @SetEnvironmentVariable(key = "CDK_DEFAULT_REGION", value = "us-east-1"),
    })
    void environmentLambdasCarryEveryEnvironmentVariableTheirHandlerCodeReads() throws IOException {
        Path cdkJsonPath = Path.of("cdk-environment/cdk.json").toAbsolutePath();
        Map<String, Object> ctx = buildContextPropertyMapFromCdkJsonPath(cdkJsonPath);

        if (ctx.containsKey("apexActiveLabel")) {
            ctx.put("activeLabel", ctx.get("apexActiveLabel"));
        }
        if (ctx.containsKey("apexDeploymentOrigins")) {
            ctx.put("deploymentOriginsCsv", ctx.get("apexDeploymentOrigins"));
        }
        ctx.put(
                "certificateArn",
                "arn:aws:acm:us-east-1:111111111111:certificate/12345678-1234-1234-1234-123456789012");
        ctx.put(
                "holdingCertificateArn",
                "arn:aws:acm:us-east-1:111111111111:certificate/12345678-1234-1234-1234-123456789012");

        App app = new App(AppProps.builder().context(ctx).build());

        SubmitEnvironment.SubmitEnvironmentProps appProps = SubmitEnvironment.loadAppProps(app, "cdk-environment/");
        var env = new SubmitEnvironment(app, appProps);
        app.synth();

        assertEveryImageLambdaIsWired(collectStacks(env));
        assertEverySendingLambdaRecordsItsCalls(collectStacks(env));
    }

    // COMPANIES_HOUSE_CS_FEE_WAIVED_COMPANY_NUMBERS is set only in .env.prod (CS-11a): the ci
    // deployment this test's cdk.json defaults mirror must carry no value on the confirmation
    // statement submit Lambda, so the waiver can never reach a customer's filing.
    @Test
    @SuppressWarnings("unchecked")
    void confirmationStatementPostLambdaCarriesNoFeeWaiverOnCi() {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        CompaniesHouseStack stack = new CompaniesHouseStack(
                app,
                "TestCompaniesHouseStackCi",
                CompaniesHouseStack.CompaniesHouseStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("ci")
                        .deploymentName("ci")
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(sharedNames)
                        .baseImageTag("latest")
                        .companiesHouseBaseUri("https://api.company-information.service.gov.uk")
                        .companiesHouseDocumentBaseUri("https://document-api.company-information.service.gov.uk")
                        .companiesHouseApiKeyArn("")
                        .companiesHouseFilingBaseUri("https://api-sandbox.company-information.service.gov.uk")
                        .companiesHouseFilingApiKeyArn("")
                        .companiesHouseIdentityBaseUri("https://identity-sandbox.company-information.service.gov.uk")
                        .companiesHouseClientId("test-companies-house-client-id")
                        .companiesHouseClientSecretArn("")
                        .companiesHouseXmlGatewayUri("https://xmlgw.companieshouse.gov.uk/v1-0/xmlgw/Gateway")
                        .companiesHousePresenterIdArn("")
                        .companiesHousePresenterCodeArn("")
                        .companiesHouseCsFeeWaivedCompanyNumbers("")
                        .build());

        Template template = Template.fromStack(stack);
        Map<String, Map<String, Object>> functions = template.findResources(
                "AWS::Lambda::Function",
                Map.of(
                        "Properties",
                        Map.of(
                                "FunctionName",
                                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName())));
        assertTrue(functions.size() == 1, "expected exactly one confirmation statement submit Lambda");

        Map<String, Object> properties =
                (Map<String, Object>) functions.values().iterator().next().get("Properties");
        Map<String, Object> environment = (Map<String, Object>) properties.get("Environment");
        Map<String, Object> variables = (Map<String, Object>) environment.get("Variables");
        assertFalse(variables.containsKey("COMPANIES_HOUSE_CS_FEE_WAIVED_COMPANY_NUMBERS"));
    }

    // A held account's paid fee is refunded by the filing Lambda itself, in the mode it was paid in,
    // so both fee-bearing filing Lambdas carry both Stripe keys.
    @Test
    @SuppressWarnings("unchecked")
    void feeBearingFilingLambdasCarryBothStripeKeys() {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();
        String liveKeyArn = "arn:aws:secretsmanager:eu-west-2:111111111111:secret:ci/submit/stripe/secret_key";
        String testKeyArn = "arn:aws:secretsmanager:eu-west-2:111111111111:secret:ci/submit/stripe/test_secret_key";

        CompaniesHouseStack stack = new CompaniesHouseStack(
                app,
                "TestCompaniesHouseStackStripeKeys",
                CompaniesHouseStack.CompaniesHouseStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("ci")
                        .deploymentName("ci")
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(sharedNames)
                        .baseImageTag("latest")
                        .companiesHouseBaseUri("https://api.company-information.service.gov.uk")
                        .companiesHouseDocumentBaseUri("https://document-api.company-information.service.gov.uk")
                        .companiesHouseApiKeyArn("")
                        .companiesHouseFilingBaseUri("https://api-sandbox.company-information.service.gov.uk")
                        .companiesHouseFilingApiKeyArn("")
                        .companiesHouseIdentityBaseUri("https://identity-sandbox.company-information.service.gov.uk")
                        .companiesHouseClientId("test-companies-house-client-id")
                        .companiesHouseClientSecretArn("")
                        .companiesHouseXmlGatewayUri("https://xmlgw.companieshouse.gov.uk/v1-0/xmlgw/Gateway")
                        .companiesHousePresenterIdArn("")
                        .companiesHousePresenterCodeArn("")
                        .companiesHouseCsFeeWaivedCompanyNumbers("")
                        .stripeSecretKeyArn(liveKeyArn)
                        .stripeTestSecretKeyArn(testKeyArn)
                        .build());

        Template template = Template.fromStack(stack);
        for (AbstractApiLambdaProps lambdaProps : List.of(
                stack.companiesHouseConfirmationStatementPostLambdaProps,
                stack.companiesHouseChangeOfNamePostLambdaProps)) {
            Map<String, Map<String, Object>> functions = template.findResources(
                    "AWS::Lambda::Function",
                    Map.of("Properties", Map.of("FunctionName", lambdaProps.ingestFunctionName())));
            assertEquals(1, functions.size(), lambdaProps.ingestFunctionName());
            Map<String, Object> properties =
                    (Map<String, Object>) functions.values().iterator().next().get("Properties");
            Map<String, Object> variables =
                    (Map<String, Object>) ((Map<String, Object>) properties.get("Environment")).get("Variables");
            assertEquals(liveKeyArn, variables.get("STRIPE_SECRET_KEY_ARN"), lambdaProps.ingestFunctionName());
            assertEquals(testKeyArn, variables.get("STRIPE_TEST_SECRET_KEY_ARN"), lambdaProps.ingestFunctionName());
        }
    }

    @SuppressWarnings("unchecked")
    private static void assertApiLambdasEnterThroughTheOriginCheck(SubmitApplication submitApplication) {
        var imageCommands = new HashMap<String, String>();
        for (Stack stack : collectStacks(submitApplication)) {
            for (var function : Template.fromStack(stack)
                    .findResources("AWS::Lambda::Function")
                    .values()) {
                var properties = (Map<String, Object>) function.get("Properties");
                var imageConfig = (Map<String, Object>) properties.get("ImageConfig");
                if (imageConfig == null) continue;
                var command = (List<Object>) imageConfig.get("Command");
                imageCommands.put(String.valueOf(properties.get("FunctionName")), String.valueOf(command.get(0)));
            }
        }

        var routedProps = new ArrayList<AbstractApiLambdaProps>();
        routedProps.addAll(submitApplication.authStack.lambdaFunctionProps);
        routedProps.addAll(submitApplication.hmrcStack.lambdaFunctionProps);
        routedProps.addAll(submitApplication.accountStack.lambdaFunctionProps);
        routedProps.addAll(submitApplication.billingStack.lambdaFunctionProps);
        assertFalse(routedProps.isEmpty());
        for (AbstractApiLambdaProps props : routedProps) {
            assertEquals(
                    OriginVerifyHelper.ENTRY_HANDLER,
                    imageCommands.get(props.ingestFunctionName()),
                    props.ingestFunctionName());
        }

        var authorizer = submitApplication.authStack.customAuthorizerLambdaProps;
        assertEquals(authorizer.ingestHandler(), imageCommands.get(authorizer.ingestFunctionName()));
    }

    /** Every public {@link Stack}-typed field an application object carries, in declaration order. */
    private static List<Stack> collectStacks(Object owner) {
        var stacks = new ArrayList<Stack>();
        for (Field field : owner.getClass().getFields()) {
            if (!Stack.class.isAssignableFrom(field.getType())) continue;
            try {
                Object value = field.get(owner);
                if (value != null) stacks.add((Stack) value);
            } catch (IllegalAccessException e) {
                throw new RuntimeException("Failed to read stack field " + field.getName(), e);
            }
        }
        return stacks;
    }

    @SuppressWarnings("unchecked")
    private static void assertEveryImageLambdaIsWired(List<Stack> stacks) {
        var missingEnvVars = new ArrayList<String>();
        var missingSsmGrants = new ArrayList<String>();

        for (Stack stack : stacks) {
            Template template = Template.fromStack(stack);
            Map<String, Map<String, Object>> functions = template.findResources("AWS::Lambda::Function");

            for (Map.Entry<String, Map<String, Object>> entry : functions.entrySet()) {
                String logicalId = entry.getKey();
                Map<String, Object> properties =
                        (Map<String, Object>) entry.getValue().get("Properties");
                if (properties == null) continue;

                Map<String, Object> imageConfig = (Map<String, Object>) properties.get("ImageConfig");
                if (imageConfig == null) continue; // not an application handler: edge fn, custom-resource provider

                List<Object> command = (List<Object>) imageConfig.get("Command");
                if (command == null || command.isEmpty()) continue;
                String handlerCommand = applicationHandlerCommand(properties, command);
                String functionName = String.valueOf(properties.get("FunctionName"));

                Path handlerFile = handlerJsFile(handlerCommand);
                if (!Files.isRegularFile(handlerFile)) continue;

                Set<Path> transitiveFiles = new LinkedHashSet<>();
                collectTransitiveRelativeImports(handlerFile, transitiveFiles);
                collectTransitiveRelativeImports(handlerJsFile(String.valueOf(command.get(0))), transitiveFiles);

                Set<String> requiredEnvVars = new TreeSet<>();
                boolean readsAppClientIds = false;
                for (Path file : transitiveFiles) {
                    String source = readSource(file);
                    requiredEnvVars.addAll(requiredEnvVarNames(source));
                    if (file.toString().replace('\\', '/').endsWith("app/lib/appClientResolver.js")) {
                        readsAppClientIds = true;
                    }
                }

                Map<String, Object> environment = (Map<String, Object>) properties.get("Environment");
                Map<String, Object> variables =
                        environment == null ? Map.of() : (Map<String, Object>) environment.get("Variables");
                if (variables == null) variables = Map.of();

                for (String required : requiredEnvVars) {
                    if (isAllowListed(required, handlerFile)) continue;
                    if (!variables.containsKey(required)) {
                        missingEnvVars.add(functionName + " (" + logicalId + " in " + stack.getStackName()
                                + "): missing " + required + ", read from " + handlerFile);
                    }
                }

                if (readsAppClientIds && !roleGrantsAppClientIdParameterAccess(template, properties)) {
                    missingSsmGrants.add(functionName + " (" + logicalId + " in " + stack.getStackName() + ")");
                }
            }
        }

        assertTrue(
                missingEnvVars.isEmpty(),
                "Handlers reading an environment variable their Lambda's Environment.Variables does not set:\n"
                        + String.join("\n", missingEnvVars));
        assertTrue(
                missingSsmGrants.isEmpty(),
                "Handlers importing app/lib/appClientResolver.js whose role is not granted ssm:GetParameter on all "
                        + "three app-client-id parameters:\n" + String.join("\n", missingSsmGrants));
    }

    private static final String INTEGRATION_CALLS_ENV_NAME = "INTEGRATION_CALLS_DYNAMODB_TABLE_NAME";
    private static final String INTEGRATION_CALL_REPOSITORY = "app/data/dynamoDbIntegrationCallRepository.js";
    private static final String HTTP_RESPONSE_HELPER = "app/lib/httpResponseHelper.js";
    private static final Pattern IMPORT_ANY =
            Pattern.compile("(?:\\bfrom\\s*|\\bimport\\s*\\(\\s*|\\bimport\\s+)[\"'](\\.[^\"']*)[\"']");
    private static final Pattern TOKEN_EXCHANGE_WITH_ORG =
            Pattern.compile("\\b(?:performTokenExchange|buildTokenExchangeResponse)\\([^;]*\\borg\\b");

    /**
     * Every Lambda whose handler can reach a send through a recorded path must carry the integration
     * calls table name and a {@code dynamodb:PutItem} grant on that table. A missed Lambda still
     * serves its customer and counts a record failure on every call, so only this check shows it.
     *
     * <p>The trace follows static and dynamic relative imports into every {@code app/} file,
     * including sibling handlers. {@code app/lib/httpResponseHelper.js} is read but not followed,
     * because nearly every handler imports it for response helpers and only its token exchange
     * sends; a file that calls the token exchange with an {@code org} counts as a send point of its own.
     */
    @SuppressWarnings("unchecked")
    private static void assertEverySendingLambdaRecordsItsCalls(List<Stack> stacks) {
        var missing = new ArrayList<String>();
        int sendingLambdas = 0;
        for (Stack stack : stacks) {
            Template template = Template.fromStack(stack);
            for (Map.Entry<String, Map<String, Object>> entry :
                    template.findResources("AWS::Lambda::Function").entrySet()) {
                Map<String, Object> properties =
                        (Map<String, Object>) entry.getValue().get("Properties");
                if (properties == null) continue;
                Map<String, Object> imageConfig = (Map<String, Object>) properties.get("ImageConfig");
                if (imageConfig == null) continue;
                List<Object> command = (List<Object>) imageConfig.get("Command");
                if (command == null || command.isEmpty()) continue;
                Path handlerFile = handlerJsFile(applicationHandlerCommand(properties, command));
                if (!Files.isRegularFile(handlerFile) || !reachesRecordedSend(handlerFile)) continue;
                sendingLambdas++;

                String where = properties.get("FunctionName") + " (" + entry.getKey() + " in " + stack.getStackName()
                        + ", handler " + handlerFile + ")";
                Map<String, Object> environment = (Map<String, Object>) properties.get("Environment");
                Map<String, Object> variables =
                        environment == null ? Map.of() : (Map<String, Object>) environment.get("Variables");
                for (String required : List.of(INTEGRATION_CALLS_ENV_NAME, "DEPLOYMENT_NAME")) {
                    if (variables == null || !variables.containsKey(required)) {
                        missing.add(where + ": no " + required);
                    }
                }
                if (!roleGrantsPutItemOnIntegrationCalls(template, properties)) {
                    missing.add(where + ": role has no dynamodb:PutItem on the integration calls table");
                }
            }
        }
        assertTrue(sendingLambdas > 0, "expected the trace to find Lambdas that send through a recorded path");
        assertTrue(
                missing.isEmpty(),
                "Lambdas that send through a recorded path without write access to the integration calls table:\n"
                        + String.join("\n", missing));
    }

    private static boolean reachesRecordedSend(Path handlerFile) {
        var visited = new LinkedHashSet<Path>();
        collectSendTrace(handlerFile, visited);
        for (Path file : visited) {
            String normalized = file.toString().replace('\\', '/');
            if (normalized.endsWith(INTEGRATION_CALL_REPOSITORY)) return true;
            if (normalized.endsWith(HTTP_RESPONSE_HELPER)) continue;
            if (TOKEN_EXCHANGE_WITH_ORG.matcher(stripComments(readSource(file))).find()) return true;
        }
        return false;
    }

    private static void collectSendTrace(Path file, Set<Path> visited) {
        Path normalized = file.normalize();
        if (visited.contains(normalized) || !Files.isRegularFile(normalized)) return;
        visited.add(normalized);
        if (normalized.toString().replace('\\', '/').endsWith(HTTP_RESPONSE_HELPER)) return;

        Matcher matcher = IMPORT_ANY.matcher(stripComments(readSource(normalized)));
        while (matcher.find()) {
            Path resolved = normalized.getParent().resolve(matcher.group(1)).normalize();
            if (!resolved.toString().endsWith(".js")) {
                resolved = Path.of(resolved + ".js");
            }
            collectSendTrace(resolved, visited);
        }
    }

    @SuppressWarnings("unchecked")
    private static boolean roleGrantsPutItemOnIntegrationCalls(
            Template template, Map<String, Object> functionProperties) {
        String roleLogicalId = roleLogicalIdOf(functionProperties);
        if (roleLogicalId == null) return false;
        for (Map<String, Object> policyResource :
                template.findResources("AWS::IAM::Policy").values()) {
            Map<String, Object> props = (Map<String, Object>) policyResource.get("Properties");
            if (props == null || !policyAttachesToRole(props, roleLogicalId)) continue;
            Object document = props.get("PolicyDocument");
            if (!(document instanceof Map)) continue;
            Object statements = ((Map<String, Object>) document).get("Statement");
            if (!(statements instanceof List<?>)) continue;
            for (Object statementObj : (List<Object>) statements) {
                if (!(statementObj instanceof Map)) continue;
                Map<String, Object> statement = (Map<String, Object>) statementObj;
                if (!statementAllows(statement, "dynamodb:PutItem")) continue;
                if (String.valueOf(statement.get("Resource")).contains("-env-integration-calls")) return true;
            }
        }
        return false;
    }

    private static boolean statementAllows(Map<String, Object> statement, String action) {
        Object actions = statement.get("Action");
        if (actions instanceof String) return action.equals(actions);
        return actions instanceof List<?> list && list.contains(action);
    }

    /** {@code app/functions/auth/signInActivityPublish.handler} -> {@code app/functions/auth/signInActivityPublish.js}. */
    /** The handler that serves a function: the image command, or the target of the origin check entry. */
    @SuppressWarnings("unchecked")
    private static String applicationHandlerCommand(Map<String, Object> properties, List<Object> command) {
        String imageCommand = String.valueOf(command.get(0));
        if (!OriginVerifyHelper.ENTRY_HANDLER.equals(imageCommand)) return imageCommand;
        var environment = (Map<String, Object>) properties.get("Environment");
        var variables = (Map<String, Object>) environment.get("Variables");
        return String.valueOf(variables.get(OriginVerifyHelper.TARGET_HANDLER_VARIABLE));
    }

    private static Path handlerJsFile(String handlerCommand) {
        int lastDot = handlerCommand.lastIndexOf('.');
        String withoutExportName = lastDot >= 0 ? handlerCommand.substring(0, lastDot) : handlerCommand;
        return Path.of(withoutExportName + ".js");
    }

    /** Recursion is followed only into files under these directories (see the class doc). */
    private static final Set<String> TRANSITIVE_IMPORT_ROOTS = Set.of("app/lib/", "app/data/", "app/services/");

    /**
     * Follows every relative {@code import ... from "..."} statement from {@code file} outward,
     * depth-first, adding each file visited to {@code visited}. {@code file} itself is always
     * scanned; an import is only followed further when it resolves under {@code app/lib},
     * {@code app/data} or {@code app/services} -- a handler importing a sibling handler file (to
     * reuse one exported function) does not pull in everything that sibling file's own unrelated
     * exports read. A non-relative specifier (a package name) is left alone.
     */
    private static void collectTransitiveRelativeImports(Path file, Set<Path> visited) {
        Path normalized = file.normalize();
        if (visited.contains(normalized)) return;
        if (!Files.isRegularFile(normalized)) return;
        visited.add(normalized);

        String source = readSource(normalized);
        Matcher matcher = IMPORT_FROM.matcher(source);
        while (matcher.find()) {
            String importSpecifier = matcher.group(1);
            if (!importSpecifier.startsWith(".")) continue;

            Path resolved = normalized.getParent().resolve(importSpecifier).normalize();
            if (!resolved.toString().endsWith(".js")) {
                resolved = Path.of(resolved + ".js");
            }
            if (!isUnderTransitiveImportRoot(resolved)) continue;
            if (isHttpResponseHelperTokenExchangeRecording(normalized, resolved)) continue;
            collectTransitiveRelativeImports(resolved, visited);
        }
    }

    /**
     * app/lib/httpResponseHelper.js imports the call recorder for its token exchange alone, and
     * nearly every handler imports that file for response helpers. Following the edge would demand
     * the recorder's environment on Lambdas that never send; {@link
     * #assertEverySendingLambdaRecordsItsCalls} checks the Lambdas that do.
     */
    private static boolean isHttpResponseHelperTokenExchangeRecording(Path importer, Path imported) {
        return importer.toString().replace('\\', '/').endsWith(HTTP_RESPONSE_HELPER)
                && imported.toString().replace('\\', '/').endsWith("app/lib/integrationCalls.js");
    }

    private static boolean isUnderTransitiveImportRoot(Path path) {
        String normalized = path.toString().replace('\\', '/');
        for (String root : TRANSITIVE_IMPORT_ROOTS) {
            if (normalized.contains(root)) return true;
        }
        return false;
    }

    private static String readSource(Path file) {
        try {
            return Files.readString(file);
        } catch (IOException e) {
            throw new RuntimeException("Failed to read " + file, e);
        }
    }

    /**
     * Every {@code process.env.NAME} read with no adjacent {@code ||}/{@code ??} fallback on
     * either side (covers both {@code process.env.X || "default"} and {@code param ||
     * process.env.X}), and every {@code getResourceName("NAME")} read, in {@code source}. Reads
     * inside a comment are ignored.
     */
    private static Set<String> requiredEnvVarNames(String source) {
        String stripped = stripComments(source);
        var required = new LinkedHashSet<String>();

        Matcher envMatcher = PROCESS_ENV.matcher(stripped);
        while (envMatcher.find()) {
            if (hasAdjacentFallbackOperator(stripped, envMatcher.start(), envMatcher.end())) continue;
            required.add(envMatcher.group(1));
        }

        Matcher resourceMatcher = GET_RESOURCE_NAME.matcher(stripped);
        while (resourceMatcher.find()) {
            required.add(resourceMatcher.group(1));
        }

        return required;
    }

    private static String stripComments(String source) {
        String withoutBlockComments = BLOCK_COMMENT.matcher(source).replaceAll("");
        return LINE_COMMENT.matcher(withoutBlockComments).replaceAll("");
    }

    /** True when a {@code ||} or {@code ??} sits immediately before or after (whitespace aside). */
    private static boolean hasAdjacentFallbackOperator(String source, int start, int end) {
        return isPrecededByFallbackOperator(source, start) || isFollowedByFallbackOperator(source, end);
    }

    private static boolean isPrecededByFallbackOperator(String source, int start) {
        int i = start - 1;
        while (i >= 0 && Character.isWhitespace(source.charAt(i))) i--;
        if (i < 1) return false;
        return (source.charAt(i) == '|' && source.charAt(i - 1) == '|')
                || (source.charAt(i) == '?' && source.charAt(i - 1) == '?');
    }

    private static boolean isFollowedByFallbackOperator(String source, int end) {
        int i = end;
        while (i < source.length() && Character.isWhitespace(source.charAt(i))) i++;
        if (i + 1 >= source.length()) return false;
        return (source.charAt(i) == '|' && source.charAt(i + 1) == '|')
                || (source.charAt(i) == '?' && source.charAt(i + 1) == '?');
    }

    /**
     * True when the function's role is granted {@code ssm:GetParameter} on resources ending in all
     * three app-client-id parameter names (see {@link #APP_CLIENT_ID_PARAMETER_SUFFIXES}).
     */
    @SuppressWarnings("unchecked")
    private static boolean roleGrantsAppClientIdParameterAccess(
            Template template, Map<String, Object> functionProperties) {
        String roleLogicalId = roleLogicalIdOf(functionProperties);
        if (roleLogicalId == null) return false;

        var grantedSuffixes = new HashSet<String>();
        Map<String, Map<String, Object>> policies = template.findResources("AWS::IAM::Policy");
        for (Map<String, Object> policyResource : policies.values()) {
            Map<String, Object> props = (Map<String, Object>) policyResource.get("Properties");
            if (props == null) continue;
            if (!policyAttachesToRole(props, roleLogicalId)) continue;

            Object document = props.get("PolicyDocument");
            if (!(document instanceof Map)) continue;
            Object statements = ((Map<String, Object>) document).get("Statement");
            if (!(statements instanceof List<?>)) continue;

            for (Object statementObj : (List<Object>) statements) {
                if (!(statementObj instanceof Map)) continue;
                Map<String, Object> statement = (Map<String, Object>) statementObj;
                if (!statementGrantsSsmGetParameter(statement)) continue;
                for (String resourceArn : resourceStrings(statement.get("Resource"))) {
                    for (String suffix : APP_CLIENT_ID_PARAMETER_SUFFIXES) {
                        if (resourceArn.endsWith(suffix)) grantedSuffixes.add(suffix);
                    }
                }
            }
        }
        return grantedSuffixes.containsAll(APP_CLIENT_ID_PARAMETER_SUFFIXES);
    }

    @SuppressWarnings("unchecked")
    private static String roleLogicalIdOf(Map<String, Object> functionProperties) {
        Object role = functionProperties.get("Role");
        if (role instanceof Map) {
            Object getAtt = ((Map<String, Object>) role).get("Fn::GetAtt");
            if (getAtt instanceof List<?> parts && !parts.isEmpty()) {
                return String.valueOf(parts.get(0));
            }
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private static boolean policyAttachesToRole(Map<String, Object> policyProps, String roleLogicalId) {
        Object roles = policyProps.get("Roles");
        if (!(roles instanceof List<?>)) return false;
        for (Object role : (List<Object>) roles) {
            if (!(role instanceof Map)) continue;
            Object ref = ((Map<String, Object>) role).get("Ref");
            if (roleLogicalId.equals(ref)) return true;
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    private static boolean statementGrantsSsmGetParameter(Map<String, Object> statement) {
        Object action = statement.get("Action");
        if (action instanceof String) return "ssm:GetParameter".equals(action);
        if (action instanceof List<?>) {
            for (Object a : (List<Object>) action) {
                if ("ssm:GetParameter".equals(a)) return true;
            }
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    private static List<String> resourceStrings(Object resource) {
        if (resource instanceof String) return List.of((String) resource);
        if (resource instanceof List<?>) {
            var out = new ArrayList<String>();
            for (Object part : (List<Object>) resource) {
                out.addAll(resourceStrings(part));
            }
            return out;
        }
        return List.of();
    }

    /**
     * {@code global} holds a name exempt on every handler (bucket a -- optional wherever it is
     * read). {@code scoped} holds a name exempt only on the specific handler file(s) named beside
     * it (bucket b -- the scanner credited that handler with a shared module's whole file, though
     * the handler never reaches the code that reads this name); a name in this map is NOT exempt
     * on any other handler, so a genuine regression on the handler(s) that do read it still fails.
     */
    private record AllowList(Set<String> global, Map<String, Set<String>> scoped) {}

    private static boolean isAllowListed(String name, Path handlerFile) {
        if (ALLOW_LIST.global().contains(name)) return true;
        Set<String> scopedToHandlers = ALLOW_LIST.scoped().get(name);
        if (scopedToHandlers == null) return false;
        return scopedToHandlers.contains(handlerFile.toString().replace('\\', '/'));
    }

    /**
     * Parses {@code infra/test/resources/lambda-env-allowlist.txt}. A line's second
     * whitespace-separated token is a handler path -- and the entry scoped, not global -- when it
     * starts with {@code app/functions/} and ends with {@code .js} exactly (a reason that merely
     * cites a handler path, e.g. {@code app/functions/hmrc/hmrcTokenPost.js:145,}, carries a
     * trailing suffix and so is left as ordinary reason text, keeping the entry global).
     */
    private static AllowList loadAllowList() {
        Path allowListPath = Path.of("infra/test/resources/lambda-env-allowlist.txt");
        try {
            var global = new HashSet<String>();
            var scoped = new HashMap<String, Set<String>>();
            for (String line : Files.readAllLines(allowListPath)) {
                String trimmed = line.strip();
                if (trimmed.isEmpty() || trimmed.startsWith("#")) continue;
                String[] tokens = trimmed.split("\\s+", 3);
                String name = tokens[0];
                String secondToken = tokens.length >= 2 ? tokens[1] : null;
                boolean isHandlerPath =
                        secondToken != null && secondToken.startsWith("app/functions/") && secondToken.endsWith(".js");
                if (isHandlerPath) {
                    scoped.computeIfAbsent(name, unused -> new HashSet<>()).add(secondToken);
                } else {
                    global.add(name);
                }
            }
            return new AllowList(global, scoped);
        } catch (IOException e) {
            throw new RuntimeException("Failed to read " + allowListPath, e);
        }
    }

    private static @NotNull Map<String, Object> buildContextPropertyMapFromCdkJsonPath(Path cdkJsonPath)
            throws IOException {
        String json = Files.readString(cdkJsonPath);

        ObjectMapper om = new ObjectMapper();
        JsonNode root = om.readTree(json);
        JsonNode ctxNode = root.path("context");

        Map<String, Object> ctx = new HashMap<>();
        for (Map.Entry<String, JsonNode> e : ctxNode.properties()) {
            ctx.put(e.getKey(), e.getValue().asText());
        }
        return ctx;
    }
}
