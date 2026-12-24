/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks.analytics;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;
import software.amazon.awscdk.services.s3.Bucket;

/**
 * Instantiates {@link TableChangeDelivery} standalone in a throwaway stack, the way a
 * concurrently-edited {@code AnalyticsStack.java} cannot be relied on to do yet. This keeps the
 * construct's own tests independent of how (or whether) it has been wired in.
 */
class TableChangeDeliveryTest {

    private Template synthTableChangeDelivery() {
        var sharedNames = SubmitSharedNames.forDocs();
        App app = new App();
        Stack stack = new Stack(
                app,
                "TestStack",
                StackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .build());

        var lakeBucket = Bucket.fromBucketName(stack, "LakeBucket", sharedNames.analytics.analyticsLakeBucketName);

        var props = TableChangeDelivery.TableChangeDeliveryProps.builder()
                .lakeBucket(lakeBucket)
                .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                .sharedNames(sharedNames)
                .envName("docs")
                .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                .baseImageTag("test-tag")
                .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                .build();

        new TableChangeDelivery(stack, "TableChangeDelivery", props);

        return Template.fromStack(stack);
    }

    @Test
    void createsOneDeliveryStreamAndGlueTablePerStreamedTable() {
        Template template = synthTableChangeDelivery();

        template.resourceCountIs("AWS::KinesisFirehose::DeliveryStream", 10);
        template.resourceCountIs("AWS::Glue::Table", 10);
        template.resourceCountIs("AWS::Lambda::EventSourceMapping", 10);
    }

    @Test
    void everyLambdaFunctionHasItsOwnExplicitLogGroup() {
        Template template = synthTableChangeDelivery();

        // The consumer Lambda gets its own named log group via the shared Lambda construct; the
        // ten describeTableStreamArn AwsCustomResource calls (one per streamed table) share one
        // singleton provider Lambda, which needs exactly one more. (Each Firehose delivery stream
        // gets its own log group too, but those aren't Lambda functions.)
        template.resourceCountIs("AWS::Lambda::Function", 2);
        assertEveryLambdaHasAnExplicitLogGroup(template);
    }

    /**
     * Asserts every Lambda function carries an explicit {@code LoggingConfig.LogGroup}, so its logs
     * land in a group this construct retains and deletes with its stack, not an unnamed one
     * CloudWatch creates with no retention on first invoke.
     */
    @SuppressWarnings("unchecked")
    private static void assertEveryLambdaHasAnExplicitLogGroup(Template template) {
        var missing = new ArrayList<String>();
        template.findResources("AWS::Lambda::Function").forEach((id, resource) -> {
            var properties = (Map<String, Object>) resource.get("Properties");
            var loggingConfig = properties == null ? null : (Map<String, Object>) properties.get("LoggingConfig");
            if (loggingConfig == null || !loggingConfig.containsKey("LogGroup")) {
                missing.add(id);
            }
        });
        assertTrue(missing.isEmpty(), "Lambda functions with no explicit log group: " + missing);
    }

    @Test
    void deliveryStreamsConvertToParquetUnderTheirOwnCuratedPrefix() {
        Template template = synthTableChangeDelivery();

        template.hasResourceProperties(
                "AWS::KinesisFirehose::DeliveryStream",
                Match.objectLike(Map.of(
                        "ExtendedS3DestinationConfiguration",
                        Match.objectLike(Map.of(
                                "Prefix",
                                Match.stringLikeRegexp("^curated/tables/receipts/dt=!\\{timestamp:yyyy-MM-dd\\}/$"),
                                "CompressionFormat",
                                "UNCOMPRESSED",
                                "DataFormatConversionConfiguration",
                                Match.objectLike(Map.of("Enabled", true)))))));
    }

    @Test
    @SuppressWarnings("unchecked")
    void glueTablesUseADtDatePartitionInsteadOfYearMonthDay() {
        Template template = synthTableChangeDelivery();

        var tables = template.findResources("AWS::Glue::Table");
        assertTrue(tables.size() == 10, "expected exactly ten Glue tables: " + tables.keySet());
        for (var resource : tables.values()) {
            var properties = (Map<String, Object>) resource.get("Properties");
            var tableInput = (Map<String, Object>) properties.get("TableInput");
            var partitionKeys = (List<Map<String, Object>>) tableInput.get("PartitionKeys");
            assertEquals(1, partitionKeys.size(), "expected one partition key: " + partitionKeys);
            assertEquals("dt", partitionKeys.get(0).get("Name"));
            assertEquals("date", partitionKeys.get(0).get("Type"));

            var parameters = (Map<String, Object>) tableInput.get("Parameters");
            assertEquals("date", parameters.get("projection.dt.type"));
            assertTrue(
                    String.valueOf(parameters.get("storage.location.template")).endsWith("dt=${dt}/"));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void mcpSessionsTableCarriesTheClientKindAndTheCountersOfCallsWithNoSignIn() {
        Template template = synthTableChangeDelivery();

        var columnNames = new ArrayList<String>();
        for (var resource : template.findResources("AWS::Glue::Table").values()) {
            var properties = (Map<String, Object>) resource.get("Properties");
            var tableInput = (Map<String, Object>) properties.get("TableInput");
            if (!"dynamo_mcp_sessions".equals(tableInput.get("Name"))) continue;
            var storageDescriptor = (Map<String, Object>) tableInput.get("StorageDescriptor");
            for (var column : (List<Map<String, Object>>) storageDescriptor.get("Columns")) {
                columnNames.add(column.get("Name") + ":" + column.get("Type"));
            }
        }
        for (var expected : List.of(
                "hashed_sub:string",
                "session_hash:string",
                "ttl:bigint",
                "client:string",
                "anonymous_day:string",
                "tool:string",
                "outcome:string",
                "calls:bigint")) {
            assertTrue(columnNames.contains(expected), "missing column " + expected + " in " + columnNames);
        }
    }

    @Test
    void eventSourceMappingsReportBatchItemFailuresAndBisectOnError() {
        Template template = synthTableChangeDelivery();

        template.hasResourceProperties(
                "AWS::Lambda::EventSourceMapping",
                Match.objectLike(Map.of(
                        "StartingPosition",
                        "LATEST",
                        "BatchSize",
                        100,
                        "BisectBatchOnFunctionError",
                        true,
                        "MaximumRetryAttempts",
                        3,
                        "FunctionResponseTypes",
                        List.of("ReportBatchItemFailures"))));
    }

    @Test
    void consumerLambdaCarriesStreamTargetsForEveryStreamedTable() throws Exception {
        Template template = synthTableChangeDelivery();
        var sharedNames = SubmitSharedNames.forDocs();

        var functions = template.findResources("AWS::Lambda::Function");
        boolean found = false;
        for (Map<String, Object> function : functions.values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) function.get("Properties");
            if (properties == null) continue;
            @SuppressWarnings("unchecked")
            var environment = (Map<String, Object>) properties.get("Environment");
            if (environment == null) continue;
            @SuppressWarnings("unchecked")
            var variables = (Map<String, Object>) environment.get("Variables");
            if (variables == null || !variables.containsKey("STREAM_TARGETS")) continue;

            found = true;
            String json = String.valueOf(variables.get("STREAM_TARGETS"));
            JsonNode targets = new ObjectMapper().readTree(json);
            assertEquals(10, targets.size());
            assertTrue(targets.has(sharedNames.data.receiptsTableName));
            assertTrue(targets.has(sharedNames.data.bundlesTableName));
            assertTrue(targets.has(sharedNames.data.subscriptionsTableName));
            assertTrue(targets.has(sharedNames.data.passesTableName));
            assertTrue(targets.has(sharedNames.data.commissionsTableName));
            assertTrue(targets.has(sharedNames.data.integrationCallsTableName));
            assertTrue(targets.has(sharedNames.data.hmrcApiRequestsTableName));
            assertTrue(targets.has(sharedNames.data.practiceClientsTableName));
            assertTrue(targets.has(sharedNames.data.activityChargesTableName));
            assertTrue(targets.has(sharedNames.data.mcpSessionsTableName));
        }
        assertTrue(found, "Expected one Lambda function with a STREAM_TARGETS environment variable");
    }

    /**
     * Mirrors the check {@code SubmitEnvironmentCdkResourceTest.assertNoUnscopedIamResources}
     * runs over the whole environment: no inline policy statement in this construct grants on
     * every resource, except the X-Ray actions the shared {@code Lambda} construct always adds,
     * which carry no resource-level permissions at all in IAM.
     */
    @Test
    void noIamPolicyStatementGrantsOnEveryResource() {
        Template template = synthTableChangeDelivery();

        var offenders = new ArrayList<String>();
        var policies = template.findResources("AWS::IAM::Policy");
        for (Map.Entry<String, Map<String, Object>> policy : policies.entrySet()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.getValue().get("Properties");
            if (properties == null) continue;
            @SuppressWarnings("unchecked")
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            if (document == null) continue;
            @SuppressWarnings("unchecked")
            var statements = (List<Map<String, Object>>) document.get("Statement");
            if (statements == null) continue;
            for (Map<String, Object> statement : statements) {
                if (!"*".equals(statement.get("Resource"))) continue;
                if (isResourceLevelExemptAction(statement.get("Action"))) continue;
                offenders.add(policy.getKey() + " " + statement.get("Action"));
            }
        }
        assertTrue(offenders.isEmpty(), "IAM statements granting on every resource: " + offenders);
    }

    private static boolean isResourceLevelExemptAction(Object action) {
        List<?> actions = action instanceof List<?> list ? list : List.of(String.valueOf(action));
        return !actions.isEmpty()
                && actions.stream().allMatch(a -> String.valueOf(a).startsWith("xray:"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void everyStreamsErrorOutputPrefixCarriesItsTablesColumnFingerprint() {
        Template template = synthTableChangeDelivery();

        var prefixes = new ArrayList<String>();
        for (var resource :
                template.findResources("AWS::KinesisFirehose::DeliveryStream").values()) {
            var properties = (Map<String, Object>) resource.get("Properties");
            var destination = (Map<String, Object>) properties.get("ExtendedS3DestinationConfiguration");
            prefixes.add(String.valueOf(destination.get("ErrorOutputPrefix")));
        }
        assertEquals(TableChangeDelivery.STREAMED_TABLE_KINDS.size(), prefixes.size());
        for (var kind : TableChangeDelivery.STREAMED_TABLE_KINDS) {
            var expected = "errors/" + kind + "/schema-" + TableChangeDelivery.schemaFingerprint(kind)
                    + "/!{firehose:error-output-type}/dt=!{timestamp:yyyy-MM-dd}/";
            assertTrue(prefixes.contains(expected), "no stream has " + expected + " in " + prefixes);
        }
    }

    @Test
    void aColumnChangeChangesTheFingerprintAndTheSameColumnsKeepIt() {
        var columns = List.of(
                TableChangeDelivery.column("hashed_sub", "string"),
                TableChangeDelivery.column("session_hash", "string"),
                TableChangeDelivery.column("ttl", "bigint"));
        var sameColumns = List.of(
                TableChangeDelivery.column("hashed_sub", "string"),
                TableChangeDelivery.column("session_hash", "string"),
                TableChangeDelivery.column("ttl", "bigint"));
        var withClient = new ArrayList<>(columns);
        withClient.add(TableChangeDelivery.column("client", "string"));

        var fingerprint = TableChangeDelivery.columnsFingerprint(columns);
        assertTrue(fingerprint.matches("^[0-9a-f]{8}$"), fingerprint);
        assertEquals(fingerprint, TableChangeDelivery.columnsFingerprint(sameColumns));
        assertNotEquals(fingerprint, TableChangeDelivery.columnsFingerprint(withClient));
    }
}
