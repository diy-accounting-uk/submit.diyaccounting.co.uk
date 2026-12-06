/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitEnvironment;
import co.uk.diyaccounting.submit.WithFilingFeeSettings;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.jetbrains.annotations.NotNull;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junitpioneer.jupiter.SetEnvironmentVariable;
import software.amazon.awscdk.App;
import software.amazon.awscdk.AppProps;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;
import software.amazon.awscdk.services.s3.LifecycleRule;
import software.amazon.awscdk.services.s3.StorageClass;

/**
 * WP-3-specific assertions: the activity-event delivery stream converts to Parquet under a
 * second prefix, a typed Glue table catalogues it, and the union view is created by a
 * custom resource rather than by hand-building a Presto view payload.
 *
 * <p>Kept separate from {@code SubmitEnvironmentCdkResourceTest} because that file is shared
 * across concurrent work packages; this class owns its own environment synth.
 */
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
    @SetEnvironmentVariable(key = "CDK_DEFAULT_ACCOUNT", value = "111111111111"),
    @SetEnvironmentVariable(key = "LAKE_ACCOUNT_ID", value = "111111111111"),
    @SetEnvironmentVariable(key = "CDK_DEFAULT_REGION", value = "us-east-1"),
})
@WithFilingFeeSettings
class AnalyticsStackTest {

    @Test
    void shouldConvertActivityEventsToParquetWithATypedTableAndUnionView() throws IOException {
        Template analytics = synthAnalyticsTemplate();

        // The delivery stream converts to Parquet under curated/activity-events/, with no
        // destination-side compression on top of Parquet's own.
        analytics.hasResourceProperties(
                "AWS::KinesisFirehose::DeliveryStream",
                Match.objectLike(Map.of(
                        "ExtendedS3DestinationConfiguration",
                        Match.objectLike(Map.of(
                                "Prefix",
                                Match.stringLikeRegexp("^curated/activity-events/.*"),
                                "CompressionFormat",
                                "UNCOMPRESSED",
                                "BufferingHints",
                                Match.objectLike(Map.of("IntervalInSeconds", 900, "SizeInMBs", 128)),
                                "DataFormatConversionConfiguration",
                                Match.objectLike(Map.of("Enabled", true)))))));

        analytics.resourceCountIs("AWS::Glue::Table", 44);
        analytics.hasResourceProperties(
                "AWS::Glue::Table",
                Match.objectLike(Map.of(
                        "TableInput",
                        Match.objectLike(Map.of(
                                "Name",
                                "activity_events",
                                "Parameters",
                                Match.objectLike(Map.of(
                                        "classification",
                                        "parquet",
                                        "projection.enabled",
                                        "true",
                                        "projection.dt.type",
                                        "date")))))));

        // The curated table partitions on a single dt date column, not year/month/day.
        analytics.hasResourceProperties(
                "AWS::Glue::Table",
                Match.objectLike(Map.of(
                        "TableInput",
                        Match.objectLike(Map.of(
                                "Name",
                                "activity_events",
                                "PartitionKeys",
                                Match.arrayWith(List.of(Match.objectLike(Map.of("Name", "dt", "Type", "date")))))))));

        // The compacted table names dt and generation, and its objects sit outside curated/, so the
        // Infrequent Access move in age-curated does not reach them.
        analytics.hasResourceProperties(
                "AWS::Glue::Table",
                Match.objectLike(Map.of(
                        "TableInput",
                        Match.objectLike(Map.of(
                                "Name",
                                "activity_events_compacted",
                                "PartitionKeys",
                                List.of(
                                        Map.of("Name", "dt", "Type", "date"),
                                        Map.of("Name", "generation", "Type", "int")),
                                "Parameters",
                                Match.objectLike(Map.of(
                                        "projection.generation.type",
                                        "integer",
                                        "storage.location.template",
                                        Match.stringLikeRegexp(
                                                ".*/compacted/activity-events/data/dt=.*/generation=.*/"))))))));

        // app_client and session_id are appended at the end of the column list, so existing
        // Parquet data stays readable.
        var expectAppClientAndSessionIdColumns = Match.arrayWith(List.of(
                Match.objectLike(Map.of("Name", "app_client", "Type", "string")),
                Match.objectLike(Map.of("Name", "session_id", "Type", "string"))));
        analytics.hasResourceProperties(
                "AWS::Glue::Table",
                Match.objectLike(Map.of(
                        "TableInput",
                        Match.objectLike(Map.of(
                                "Name",
                                "activity_events",
                                "StorageDescriptor",
                                Match.objectLike(Map.of("Columns", expectAppClientAndSessionIdColumns)))))));

        // The per-day saved query, plus the union view's definition kept here for reference
        // (the custom resource below is what actually creates the view). One more named query
        // per BusinessViews view, including v_activity_started_daily and its hourly
        // counterpart, v_activity_started_hourly.
        analytics.resourceCountIs("AWS::Athena::NamedQuery", 84);

        // The union view is created by the shared Athena view Provider, which polls the query to
        // a terminal state, so a failed CREATE OR REPLACE VIEW fails the stack update.
        var viewCreators = analytics.findResources("Custom::AthenaView");
        var unionViewCreated = viewCreators.values().stream().anyMatch(resource -> {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) resource.get("Properties");
            return "activity_events_all".equals(properties.get("ViewName"))
                    && String.valueOf(properties.get("Sql")).contains("CREATE OR REPLACE VIEW activity_events_all AS");
        });
        assertTrue(unionViewCreated, "expected a Custom::AthenaView resource creating activity_events_all");

        // The union view reads activity_events and hash_aliases, so its resource names both tables.
        var unionViewResource = viewCreators.entrySet().stream()
                .filter(e -> {
                    @SuppressWarnings("unchecked")
                    var properties = (Map<String, Object>) e.getValue().get("Properties");
                    return "activity_events_all".equals(properties.get("ViewName"));
                })
                .findFirst()
                .orElseThrow()
                .getValue();
        var dependsOn = String.valueOf(unionViewResource.get("DependsOn"));
        assertTrue(
                dependsOn.contains("HashAliases") || dependsOn.contains("hash"),
                "union view must depend on the hash_aliases table: " + dependsOn);
        assertTrue(
                dependsOn.contains("ActivityEvents"),
                "union view must depend on the curated activity_events table: " + dependsOn);
        assertTrue(
                dependsOn.contains("activityeventslake"), "union view must depend on the view it reads: " + dependsOn);

        // AnalyticsStack packs many AwsCustomResource instances (the union view, every BusinessViews
        // query, every TableChangeDelivery stream lookup) that all reuse one singleton provider
        // Lambda, plus several named Lambdas (the metrics-publish and data-quality-run functions,
        // TableChangeDelivery's stream consumer). Every one of those functions must route its logs
        // to an explicit, retained log group rather than the unretained one CDK auto-creates.
        assertEveryLambdaHasAnExplicitLogGroup(analytics);
    }

    @Test
    void thePipelineCheckRoleIsNamedForTheBusPolicyAndMayOnlyPublishAndQuery() throws IOException {
        Template template = synthAnalyticsTemplate();
        template.hasResourceProperties(
                "AWS::IAM::Role",
                Match.objectLike(Map.of("RoleName", Match.stringLikeRegexp("^[a-z0-9]+-env-pipeline-verify-role$"))));

        Map<String, List<String>> actionsBySid = Map.of(
                "PutProbeEvent", List.of("events:PutEvents"),
                "RunAthenaQueries",
                        List.of("athena:StartQueryExecution", "athena:GetQueryExecution", "athena:GetQueryResults"),
                "ReadCatalogue", List.of("glue:GetDatabase", "glue:GetTable", "glue:GetPartitions"),
                "ReadLake", List.of("s3:GetObject"),
                "ListLakeAndResults", List.of("s3:GetBucketLocation", "s3:ListBucket"),
                "WriteAndReadQueryResults", List.of("s3:GetObject", "s3:PutObject"));
        Map<String, Map<String, Object>> policies = template.findResources(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "Properties",
                        Match.objectLike(Map.of(
                                "PolicyDocument",
                                Match.objectLike(Map.of(
                                        "Statement",
                                        Match.arrayWith(
                                                List.of(Match.objectLike(Map.of("Sid", "PutProbeEvent")))))))))));
        assertEquals(1, policies.size());
        Map<String, Object> document = (Map<String, Object>)
                ((Map<String, Object>) policies.values().iterator().next().get("Properties")).get("PolicyDocument");
        List<Map<String, Object>> statements = (List<Map<String, Object>>) document.get("Statement");
        assertEquals(
                actionsBySid.keySet(),
                new java.util.HashSet<>(statements.stream()
                        .map(statement -> String.valueOf(statement.get("Sid")))
                        .toList()));
        for (Map<String, Object> statement : statements) {
            Object action = statement.get("Action");
            List<String> actions = action instanceof List<?> list
                    ? list.stream().map(String::valueOf).toList()
                    : List.of(String.valueOf(action));
            assertEquals(actionsBySid.get(String.valueOf(statement.get("Sid"))), actions);
            assertEquals("Allow", statement.get("Effect"));
        }
    }

    @Test
    void sbomArchivePrefixOutlivesTheCuratedRuleThatWouldOtherwiseCatchIt() {
        List<LifecycleRule> rules = AnalyticsStack.buildLakeLifecycleRules(true);

        LifecycleRule curatedRule = findRuleById(rules, "age-curated");
        assertEquals("curated/", curatedRule.getPrefix());
        assertEquals(800, curatedRule.getExpiration().toDays().intValue());

        LifecycleRule compactedRule = findRuleById(rules, "expire-compacted-activity-events");
        assertEquals("compacted/activity-events/data/", compactedRule.getPrefix());
        assertEquals(800, compactedRule.getExpiration().toDays().intValue());
        assertTrue(compactedRule.getTransitions() == null, "a compacted object stays in Standard");

        LifecycleRule sbomRule = findRuleById(rules, "age-sbom-archive");
        assertEquals("archive/security/sbom/", sbomRule.getPrefix());
        assertEquals(2555, sbomRule.getExpiration().toDays().intValue());
        assertEquals(
                StorageClass.INFREQUENT_ACCESS, sbomRule.getTransitions().get(0).getStorageClass());
        assertEquals(
                30,
                sbomRule.getTransitions().get(0).getTransitionAfter().toDays().intValue());

        // The SBOM archive prefix must sit outside every prefix a shorter-lived rule matches -
        // S3 applies every matching rule independently and the earliest expiration wins, so a
        // sub-prefix rule can never lengthen retention that an enclosing rule already shortened.
        for (LifecycleRule rule : rules) {
            if (rule.getId().equals("age-sbom-archive")) continue;
            String prefix = rule.getPrefix();
            if (prefix == null) continue;
            assertFalse(
                    "archive/security/sbom/".startsWith(prefix),
                    "rule '" + rule.getId() + "' on prefix '" + prefix
                            + "' also matches the SBOM archive prefix and would expire it early");
        }
    }

    @Test
    void nonProdHasNoLongLivedSbomArchiveRule() {
        List<LifecycleRule> rules = AnalyticsStack.buildLakeLifecycleRules(false);
        assertTrue(
                rules.stream().noneMatch(rule -> "age-sbom-archive".equals(rule.getId())),
                "non-prod should not carry the prod-only SBOM archive retention rule");
    }

    @Test
    void unionViewCreatorMayReadTheHashAliasTableItJoins() throws IOException {
        Template analytics = synthAnalyticsTemplate();

        var policies = analytics.findResources("AWS::IAM::Policy");
        boolean grantsGetTableOnEveryTable = policies.values().stream().anyMatch(policy -> {
            var json = String.valueOf(policy.get("Properties"));
            return json.contains("AthenaViewCreator") && json.contains("glue:GetTable") && json.contains("table/");
        });
        assertTrue(
                grantsGetTableOnEveryTable,
                "the role that creates activity_events_all needs glue:GetTable on the tables it joins");
    }

    @Test
    void everyViewThatReadsGa4BqEventsWaitsForThatTable() throws IOException {
        Template analytics = synthAnalyticsTemplate();

        var tableIds = glueTableLogicalIdsByName(analytics);
        var ga4BqEventsTableId = tableIds.get("ga4_bq_events");
        assertTrue(ga4BqEventsTableId != null, "the stack should define the ga4_bq_events table");
        var readers = viewsReadingTable(analytics, "ga4_bq_events");
        assertFalse(readers.isEmpty(), "at least one view should read ga4_bq_events");
        for (var reader : readers.entrySet()) {
            assertTrue(
                    dependsOnOf(reader.getValue()).contains(ga4BqEventsTableId),
                    reader.getKey() + " should depend on the ga4_bq_events table so its columns exist first");
        }
    }

    @Test
    void everyViewWaitsForEachGlueTableItsSqlReads() throws IOException {
        Template analytics = synthAnalyticsTemplate();

        var missing = new java.util.TreeSet<String>();
        for (var table : glueTableLogicalIdsByName(analytics).entrySet()) {
            for (var reader : viewsReadingTable(analytics, table.getKey()).entrySet()) {
                if (!dependsOnOf(reader.getValue()).contains(table.getValue())) {
                    missing.add(reader.getKey() + " -> " + table.getKey());
                }
            }
        }
        assertTrue(missing.isEmpty(), "views missing a dependency on a table they read: " + missing);
    }

    @Test
    void theLakeAndResultsBucketsAndTheCloudFrontLogStatementsStayHereWhenTheLakeIsInThisAccount() throws IOException {
        Template analytics = synthAnalyticsTemplate();

        var bucketIdsByName = analyticsBucketLogicalIdsByName(analytics);
        assertEquals(
                java.util.Set.of("test-env-analytics-lake-111111111111", "test-env-analytics-results-111111111111"),
                bucketIdsByName.keySet());
        assertTrue(
                bucketIdsByName
                        .get("test-env-analytics-lake-111111111111")
                        .matches("^testenvAnalyticsLake[0-9A-F]{8}$"),
                "the lake bucket keeps its construct id: " + bucketIdsByName);
        assertTrue(
                String.valueOf(analytics.findResources("AWS::S3::BucketPolicy"))
                        .contains("delivery.logs.amazonaws.com"),
                "the lake bucket policy lets CloudFront log delivery write when the lake is in this account");
        assertEquals(
                List.of(
                        "test-env-analytics-lake-111111111111",
                        "test-env-analytics-results-111111111111",
                        "test-env-diya-gl-111111111111"),
                dataBucketNames(analytics));
    }

    @Nested
    @SetEnvironmentVariable.SetEnvironmentVariables({
        @SetEnvironmentVariable(key = "ENVIRONMENT_NAME", value = "prod"),
        @SetEnvironmentVariable(key = "LAKE_ACCOUNT_ID", value = "240256170924"),
    })
    class WhenTheLakeIsInItsOwnAccount {

        @Test
        void theOnlyLakeBucketHereIsTheRetiredOneAndTheFirehoseRolesCanSetTheObjectAcl() throws IOException {
            Template analytics = synthAnalyticsTemplate();

            var bucketNames = analytics.findResources("AWS::S3::Bucket").values().stream()
                    .map(resource -> String.valueOf(((Map<?, ?>) resource.get("Properties")).get("BucketName")))
                    .filter(name -> name.contains("-analytics-"))
                    .toList();
            assertEquals(List.of("prod-env-analytics-lake-111111111111"), bucketNames);
            var retiredLakeBucketId =
                    analyticsBucketLogicalIdsByName(analytics).get("prod-env-analytics-lake-111111111111");
            assertTrue(
                    retiredLakeBucketId.matches("^prodenvAnalyticsLake[0-9A-F]{8}$"),
                    "the retired lake bucket keeps the lake's construct id, or the deploy deletes it: "
                            + retiredLakeBucketId);
            assertEquals(List.of("prod-env-diya-gl-111111111111"), dataBucketNames(analytics));

            var firehoseLakeStatements = firehoseRoleStatementsWithAction(analytics, "s3:PutObject");
            assertTrue(firehoseLakeStatements.size() >= 3, "every Firehose role writes to the lake");
            for (var statement : firehoseLakeStatements) {
                assertTrue(
                        actionsOf(statement).contains("s3:PutObjectAcl"),
                        "Firehose role without s3:PutObjectAcl: " + statement);
                assertTrue(
                        String.valueOf(statement.get("Resource")).contains("prod-env-analytics-lake-240256170924"),
                        "Firehose role names the lake account's bucket: " + statement);
            }

            analytics.resourceCountIs("AWS::S3::BucketPolicy", 1);
            assertFalse(
                    String.valueOf(analytics.findResources("AWS::S3::BucketPolicy"))
                            .contains("delivery.logs.amazonaws.com"),
                    "the CloudFront log delivery statements belong to the lake account's bucket policy");
        }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> firehoseRoleStatementsWithAction(Template template, String action) {
        var roles = template.findResources("AWS::IAM::Role");
        var statements = new java.util.ArrayList<Map<String, Object>>();
        template.findResources("AWS::IAM::Policy").values().forEach(resource -> {
            var properties = (Map<String, Object>) resource.get("Properties");
            var assumedByFirehose = ((List<Map<String, Object>>) properties.get("Roles"))
                    .stream()
                            .map(ref -> roles.get(String.valueOf(ref.get("Ref"))))
                            .anyMatch(role -> role != null
                                    && String.valueOf(role.get("Properties")).contains("firehose.amazonaws.com"));
            if (!assumedByFirehose) {
                return;
            }
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            for (var statement : (List<Map<String, Object>>) document.get("Statement")) {
                if (actionsOf(statement).contains(action)) {
                    statements.add(statement);
                }
            }
        });
        return statements;
    }

    private static Map<String, String> analyticsBucketLogicalIdsByName(Template template) {
        var ids = new HashMap<String, String>();
        template.findResources("AWS::S3::Bucket").forEach((logicalId, resource) -> {
            var name = String.valueOf(((Map<?, ?>) resource.get("Properties")).get("BucketName"));
            if (name.contains("-analytics-")) {
                ids.put(name, logicalId);
            }
        });
        return ids;
    }

    @SuppressWarnings("unchecked")
    private static List<String> dataBucketNames(Template template) {
        var values = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource ->
                        (Map<String, Object>) ((Map<String, Object>) resource.get("Properties")).get("Environment"))
                .filter(environment -> environment != null)
                .map(environment -> (Map<String, Object>) environment.get("Variables"))
                .filter(variables -> variables != null && variables.containsKey("DATA_BUCKET_NAMES"))
                .map(variables -> String.valueOf(variables.get("DATA_BUCKET_NAMES")))
                .toList();
        assertEquals(1, values.size(), "one function reads DATA_BUCKET_NAMES");
        return List.of(values.get(0).split(","));
    }

    @SuppressWarnings("unchecked")
    private static List<String> actionsOf(Map<String, Object> statement) {
        var action = statement.get("Action");
        return action instanceof List<?> list ? (List<String>) list : List.of(String.valueOf(action));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, String> glueTableLogicalIdsByName(Template template) {
        var ids = new HashMap<String, String>();
        template.findResources("AWS::Glue::Table").forEach((logicalId, resource) -> {
            var properties = (Map<String, Object>) resource.get("Properties");
            var tableInput = (Map<String, Object>) properties.get("TableInput");
            var name = tableInput.get("Name");
            if (name instanceof String tableName) {
                ids.put(tableName, logicalId);
            }
        });
        return ids;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Map<String, Object>> viewsReadingTable(Template template, String tableName) {
        var pattern = java.util.regex.Pattern.compile("\\b" + java.util.regex.Pattern.quote(tableName) + "\\b");
        var readers = new java.util.TreeMap<String, Map<String, Object>>();
        template.findResources("Custom::AthenaView").forEach((logicalId, resource) -> {
            var properties = (Map<String, Object>) resource.get("Properties");
            var sql = String.valueOf(properties.get("Sql")).replaceAll("--[^\\n]*", "");
            var viewName = String.valueOf(properties.get("ViewName"));
            if (!viewName.equals(tableName) && pattern.matcher(sql).find()) {
                readers.put(viewName, resource);
            }
        });
        return readers;
    }

    @SuppressWarnings("unchecked")
    private static List<String> dependsOnOf(Map<String, Object> resource) {
        var dependsOn = resource.get("DependsOn");
        if (dependsOn instanceof List<?> list) {
            return (List<String>) list;
        }
        return dependsOn instanceof String single ? List.of(single) : List.of();
    }

    // CloudFormation refuses a template over 1,000,000 bytes; the margin fails a test before a deploy.
    private static final long TEMPLATE_SIZE_LIMIT_BYTES = 900_000;

    @Test
    void synthesisedTemplateStaysWellUnderCloudFormationsSizeLimit() throws IOException {
        long templateBytes = synthAnalyticsTemplateSize();
        assertTrue(
                templateBytes < TEMPLATE_SIZE_LIMIT_BYTES,
                "AnalyticsStack synthesises to %d bytes, over %d".formatted(templateBytes, TEMPLATE_SIZE_LIMIT_BYTES));
    }

    private static Template synthAnalyticsTemplate() throws IOException {
        return Template.fromStack(synthEnvironment().analyticsStack);
    }

    // The size of the template file the synthesis writes, which is the file a deploy uploads.
    private static long synthAnalyticsTemplateSize() throws IOException {
        SubmitEnvironment env = synthEnvironment();
        var assembly = ((App) env.analyticsStack.getNode().getRoot()).synth();
        return Files.size(Path.of(
                assembly.getStackByName(env.analyticsStack.getStackName()).getTemplateFullPath()));
    }

    private static SubmitEnvironment synthEnvironment() throws IOException {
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
        return env;
    }

    private static LifecycleRule findRuleById(List<LifecycleRule> rules, String id) {
        return rules.stream()
                .filter(rule -> id.equals(rule.getId()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("no lifecycle rule with id '" + id + "'"));
    }

    /**
     * Asserts every Lambda function carries an explicit {@code LoggingConfig.LogGroup}, so its logs
     * land in a group this stack retains and deletes with it, not an unnamed one CloudWatch creates
     * with no retention on first invoke. The one known exception is CDK's built-in
     * auto-delete-objects handler, which exposes no logGroup option at all.
     */
    @SuppressWarnings("unchecked")
    private static void assertEveryLambdaHasAnExplicitLogGroup(Template template) {
        var missing = new java.util.ArrayList<String>();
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
