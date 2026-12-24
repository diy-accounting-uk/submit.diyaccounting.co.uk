/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks.analytics;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.constructs.LambdaProps;
import co.uk.diyaccounting.submit.utils.KindCdk;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.customresources.AwsCustomResource;
import software.amazon.awscdk.customresources.AwsSdkCall;
import software.amazon.awscdk.customresources.PhysicalResourceId;
import software.amazon.awscdk.services.glue.CfnTable;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.kinesisfirehose.CfnDeliveryStream;
import software.amazon.awscdk.services.lambda.CfnEventSourceMapping;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.amazon.awscdk.services.s3.IBucket;
import software.constructs.Construct;
import software.constructs.IDependable;

/**
 * DynamoDB table changes into the lake: one consumer Lambda on the receipts, bundles,
 * subscriptions, passes, commissions, calls, HMRC API requests, practice clients, activity charges
 * and MCP sessions streams, one delivery stream and one Glue table per table.
 *
 * <p>The consumer Lambda does the redaction: only a per-table whitelist of fields ever leaves
 * DynamoDB (see {@code app/functions/analytics/dynamoStreamToFirehose.js}), so Firehose here
 * needs no processing Lambda of its own, unlike the activity-events stream.
 *
 * <p>Streams already exist on all ten tables (enabled by {@code DataStack} via {@code
 * KindCdk.ensureStream}). This construct resolves each stream's ARN at deploy time with its own
 * read-only {@code dynamodb:DescribeTable} call, because the ARN carries a timestamp suffix that
 * cannot be built from the table name alone and the event source mapping needs it as a synth-time
 * value.
 */
public class TableChangeDelivery extends Construct {

    static final List<String> STREAMED_TABLE_KINDS = List.of(
            "receipts",
            "bundles",
            "subscriptions",
            "passes",
            "commissions",
            "calls",
            "hmrc_api_requests",
            "practice_clients",
            "activity_charges",
            "mcp_sessions");

    public final Function consumerLambda;
    /** The Lambda construct behind {@link #consumerLambda}, so the owning stack can fan in its checks. */
    public final Lambda consumerLambdaConstruct;

    public final List<CfnDeliveryStream> deliveryStreams = new ArrayList<>();
    public final List<CfnTable> glueTables = new ArrayList<>();
    public final List<CfnEventSourceMapping> eventSourceMappings = new ArrayList<>();

    @Value.Immutable
    public interface TableChangeDeliveryProps {

        IBucket lakeBucket();

        String glueDatabaseName();

        /**
         * The Glue database resource, so this construct's tables can carry an explicit
         * CloudFormation dependency on it. Optional because a standalone test of this construct
         * has no separate database resource to depend on.
         */
        @Value.Default
        default Optional<IDependable> glueDatabaseDependency() {
            return Optional.empty();
        }

        SubmitSharedNames sharedNames();

        String envName();

        String resourceNamePrefix();

        String baseImageTag();

        String ecrRepositoryArn();

        String ecrRepositoryName();

        static ImmutableTableChangeDeliveryProps.Builder builder() {
            return ImmutableTableChangeDeliveryProps.builder();
        }
    }

    public TableChangeDelivery(final Construct scope, final String id, final TableChangeDeliveryProps props) {
        super(scope, id);

        var stack = Stack.of(this);
        var sharedNames = props.sharedNames();
        var prefix = props.resourceNamePrefix();

        Map<String, String> tableNameByKind = new LinkedHashMap<>();
        tableNameByKind.put("receipts", sharedNames.data.receiptsTableName);
        tableNameByKind.put("bundles", sharedNames.data.bundlesTableName);
        tableNameByKind.put("subscriptions", sharedNames.data.subscriptionsTableName);
        tableNameByKind.put("passes", sharedNames.data.passesTableName);
        tableNameByKind.put("commissions", sharedNames.data.commissionsTableName);
        tableNameByKind.put("calls", sharedNames.data.integrationCallsTableName);
        tableNameByKind.put("hmrc_api_requests", sharedNames.data.hmrcApiRequestsTableName);
        tableNameByKind.put("practice_clients", sharedNames.data.practiceClientsTableName);
        tableNameByKind.put("activity_charges", sharedNames.data.activityChargesTableName);
        tableNameByKind.put("mcp_sessions", sharedNames.data.mcpSessionsTableName);

        Map<String, String> deliveryStreamNameByTable = new LinkedHashMap<>();
        for (String kind : STREAMED_TABLE_KINDS) {
            deliveryStreamNameByTable.put(
                    tableNameByKind.get(kind), sharedNames.analytics.tableStreamDeliveryStreamName(kind));
        }

        // ============================================================================
        // Consumer Lambda: one function, one event source mapping per table
        // ============================================================================
        this.consumerLambdaConstruct = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(sharedNames.analytics.dynamoStreamToFirehoseLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.ecrRepositoryName())
                        .ecrRepositoryArn(props.ecrRepositoryArn())
                        .ingestFunctionName(sharedNames.analytics.dynamoStreamToFirehoseLambdaFunctionName)
                        .ingestHandler(sharedNames.analytics.dynamoStreamToFirehoseLambdaHandler)
                        .ingestLambdaArn(sharedNames.analytics.dynamoStreamToFirehoseLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                sharedNames.analytics.dynamoStreamToFirehoseProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.seconds(60))
                        .provisionedConcurrencyAliasName(sharedNames.provisionedConcurrencyAliasName)
                        .environment(new PopulatedMap<String, String>()
                                .with("ENVIRONMENT_NAME", props.envName())
                                .with("STREAM_TARGETS", buildStreamTargetsJson(deliveryStreamNameByTable)))
                        .build());
        this.consumerLambda = this.consumerLambdaConstruct.ingestLambda;

        // Redacting the passes table's redemption code uses the same salted HMAC helper the app
        // uses for subs, so the Lambda needs the same secret-read grant every other consumer of
        // subHasher.js gets.
        SubHashSaltHelper.grantSaltAccess(this.consumerLambda, stack.getRegion(), stack.getAccount(), props.envName());

        this.consumerLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of(
                        "dynamodb:GetRecords",
                        "dynamodb:GetShardIterator",
                        "dynamodb:DescribeStream",
                        "dynamodb:ListStreams"))
                .resources(tableNameByKind.values().stream()
                        .map(tableName -> "arn:aws:dynamodb:%s:%s:table/%s/stream/*"
                                .formatted(stack.getRegion(), stack.getAccount(), tableName))
                        .toList())
                .build());

        this.consumerLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("firehose:PutRecordBatch"))
                .resources(deliveryStreamNameByTable.values().stream()
                        .map(streamName -> "arn:aws:firehose:%s:%s:deliverystream/%s"
                                .formatted(stack.getRegion(), stack.getAccount(), streamName))
                        .toList())
                .build());

        // ============================================================================
        // Per-table delivery stream and Glue table
        // ============================================================================
        for (String kind : STREAMED_TABLE_KINDS) {
            String tableName = tableNameByKind.get(kind);
            String deliveryStreamName = sharedNames.analytics.tableStreamDeliveryStreamName(kind);
            String glueTableName = "dynamo_" + kind;
            String curatedPrefix = "curated/tables/%s/".formatted(kind);

            var glueTable = buildGlueTable(props, prefix, kind, glueTableName, curatedPrefix);
            props.glueDatabaseDependency()
                    .ifPresent(dependency -> glueTable.getNode().addDependency(dependency));
            this.glueTables.add(glueTable);

            var deliveryStream = buildDeliveryStream(
                    props, prefix, kind, deliveryStreamName, glueTableName, curatedPrefix, glueTable);
            this.deliveryStreams.add(deliveryStream);

            String streamArn = describeTableStreamArn(tableName);
            var mapping = CfnEventSourceMapping.Builder.create(this, prefix + "-" + kind + "-StreamMapping")
                    .eventSourceArn(streamArn)
                    .functionName(this.consumerLambda.getFunctionName())
                    .startingPosition("LATEST")
                    .batchSize(100.0)
                    .maximumBatchingWindowInSeconds(60.0)
                    .bisectBatchOnFunctionError(true)
                    .maximumRetryAttempts(3.0)
                    .functionResponseTypes(List.of("ReportBatchItemFailures"))
                    .build();
            this.eventSourceMappings.add(mapping);
        }
    }

    /**
     * Resolves one table's latest DynamoDB Streams ARN with a read-only {@code DescribeTable}
     * call. The stream is already enabled by {@code DataStack}; this never enables one itself,
     * so its policy needs only {@code dynamodb:DescribeTable}.
     */
    private String describeTableStreamArn(String tableName) {
        var stack = Stack.of(this);
        var describeTableCall = AwsSdkCall.builder()
                .service("DynamoDB")
                .action("describeTable")
                .parameters(Map.of("TableName", tableName))
                .physicalResourceId(PhysicalResourceId.of(tableName + "-stream-arn-lookup"))
                .build();

        var grant = KindCdk.grantToAwsCustomResourceProvider(
                stack,
                List.of(PolicyStatement.Builder.create()
                        .effect(Effect.ALLOW)
                        .actions(List.of("dynamodb:DescribeTable"))
                        .resources(List.of("arn:aws:dynamodb:%s:%s:table/%s"
                                .formatted(stack.getRegion(), stack.getAccount(), tableName)))
                        .build()));

        var resource = AwsCustomResource.Builder.create(this, tableName + "-DescribeTableStreamArn")
                .onCreate(describeTableCall)
                .onUpdate(describeTableCall)
                .logGroup(KindCdk.ensureAwsCustomResourceProviderLogGroup(stack))
                .role(KindCdk.ensureAwsCustomResourceProviderRole(stack))
                .build();
        resource.getNode().addDependency(grant);

        return resource.getResponseField("Table.LatestStreamArn");
    }

    private CfnTable buildGlueTable(
            TableChangeDeliveryProps props, String prefix, String kind, String glueTableName, String curatedPrefix) {
        var location = "s3://%s/%s".formatted(props.lakeBucket().getBucketName(), curatedPrefix);

        var tableParameters = new LinkedHashMap<String, String>();
        tableParameters.put("classification", "parquet");
        tableParameters.put("has_encrypted_data", "false");
        tableParameters.put("projection.enabled", "true");
        tableParameters.put("projection.dt.type", "date");
        tableParameters.put("projection.dt.format", "yyyy-MM-dd");
        tableParameters.put("projection.dt.range", "2026-08-01,NOW");
        tableParameters.put("projection.dt.interval", "1");
        tableParameters.put("projection.dt.interval.unit", "DAYS");
        tableParameters.put("storage.location.template", location + "dt=${dt}/");

        var table = CfnTable.Builder.create(this, prefix + "-" + kind + "-GlueTable")
                .catalogId(Stack.of(this).getAccount())
                .databaseName(props.glueDatabaseName())
                .tableInput(CfnTable.TableInputProperty.builder()
                        .name(glueTableName)
                        .description("DynamoDB change records for the " + kind + " table")
                        .tableType("EXTERNAL_TABLE")
                        .parameters(tableParameters)
                        .partitionKeys(List.of(CfnTable.ColumnProperty.builder()
                                .name("dt")
                                .type("date")
                                .build()))
                        .storageDescriptor(CfnTable.StorageDescriptorProperty.builder()
                                .location(location)
                                .inputFormat("org.apache.hadoop.hive.ql.io.parquet.MapredParquetInputFormat")
                                .outputFormat("org.apache.hadoop.hive.ql.io.parquet.MapredParquetOutputFormat")
                                .serdeInfo(CfnTable.SerdeInfoProperty.builder()
                                        .serializationLibrary(
                                                "org.apache.hadoop.hive.ql.io.parquet.serde.ParquetHiveSerDe")
                                        .build())
                                .columns(buildColumns(kind))
                                .build())
                        .build())
                .build();
        return table;
    }

    /**
     * Columns match {@code dynamoStreamToFirehose.js}'s per-table projector output exactly, plus
     * the five columns every table shares: change_ts, change_type, source_table, env and change_seq
     * (the stream record's sequence number, which orders two changes of one item in one second).
     */
    private static List<CfnTable.ColumnProperty> buildColumns(String kind) {
        var columns = new ArrayList<CfnTable.ColumnProperty>();
        columns.add(column("change_ts", "timestamp"));
        columns.add(column("change_type", "string"));
        columns.add(column("source_table", "string"));
        columns.add(column("env", "string"));
        addKindColumns(columns, kind);
        columns.add(column("change_seq", "string"));
        return columns;
    }

    private static void addKindColumns(List<CfnTable.ColumnProperty> columns, String kind) {

        switch (kind) {
            case "receipts" -> {
                columns.add(column("hashed_sub", "string"));
                columns.add(column("receipt_id", "string"));
                columns.add(column("created_at", "string"));
                columns.add(column("actor", "string"));
                columns.add(column("form_bundle_number", "string"));
                columns.add(column("processing_date", "string"));
                columns.add(column("charge_ref_number", "string"));
            }
            case "bundles" -> {
                columns.add(column("hashed_sub", "string"));
                columns.add(column("bundle_id", "string"));
                columns.add(column("granted_at", "string"));
                columns.add(column("expires_at", "string"));
                columns.add(column("ttl", "bigint"));
                columns.add(column("actor", "string"));
                columns.add(column("acq_utm_source", "string"));
                columns.add(column("acq_utm_medium", "string"));
                columns.add(column("acq_utm_campaign", "string"));
                columns.add(column("acq_utm_content", "string"));
                columns.add(column("acq_utm_term", "string"));
                columns.add(column("acq_gclid", "string"));
                columns.add(column("acq_msclkid", "string"));
                columns.add(column("acq_ref", "string"));
                columns.add(column("acq_landed_at", "string"));
            }
            case "subscriptions" -> {
                columns.add(column("hashed_sub", "string"));
                columns.add(column("bundle_id", "string"));
                columns.add(column("subscription_id", "string"));
                columns.add(column("status", "string"));
                columns.add(column("current_period_end", "string"));
                columns.add(column("cancel_at_period_end", "boolean"));
                columns.add(column("actor", "string"));
            }
            case "passes" -> {
                columns.add(column("pass_id", "string"));
                columns.add(column("pass_type_id", "string"));
                columns.add(column("bundle_id", "string"));
                columns.add(column("issued_by", "string"));
                columns.add(column("created_at", "string"));
                columns.add(column("updated_at", "string"));
                columns.add(column("use_count", "bigint"));
                columns.add(column("max_uses", "bigint"));
                columns.add(column("valid_until", "string"));
                columns.add(column("revoked_at", "string"));
                columns.add(column("actor", "string"));
                columns.add(column("redeemed_by", "string"));
                columns.add(column("redeemed_at", "string"));
                columns.add(column("redemption_code", "string"));
            }
            case "commissions" -> {
                columns.add(column("referrer_hash", "string"));
                columns.add(column("line_id", "string"));
                columns.add(column("invoice_id", "string"));
                columns.add(column("charge_id", "string"));
                columns.add(column("subscription_id", "string"));
                columns.add(column("redeemer_hash", "string"));
                columns.add(column("referral_code", "string"));
                columns.add(column("tier", "string"));
                columns.add(column("form", "string"));
                columns.add(column("payout", "string"));
                columns.add(column("rate_bps", "bigint"));
                columns.add(column("gross_pence", "bigint"));
                columns.add(column("net_pence", "bigint"));
                columns.add(column("amount_pence", "bigint"));
                columns.add(column("currency", "string"));
                columns.add(column("eligible_months", "bigint"));
                columns.add(column("line_months", "bigint"));
                columns.add(column("state", "string"));
                columns.add(column("hold_reasons", "string"));
                columns.add(column("charged_at", "string"));
                columns.add(column("release_at", "string"));
                columns.add(column("payable_at", "string"));
                columns.add(column("paid_at", "string"));
                columns.add(column("reversed_at", "string"));
                columns.add(column("reversal_reason", "string"));
                columns.add(column("reversal_of", "string"));
                columns.add(column("livemode", "boolean"));
            }
            case "calls" -> {
                columns.add(column("call_id", "string"));
                columns.add(column("record_type", "string"));
                columns.add(column("org", "string"));
                columns.add(column("target", "string"));
                columns.add(column("actor", "string"));
                columns.add(column("api", "string"));
                columns.add(column("method", "string"));
                columns.add(column("started_at", "timestamp"));
                columns.add(column("duration_ms", "bigint"));
                columns.add(column("outcome", "string"));
                columns.add(column("status", "bigint"));
                columns.add(column("status_label", "string"));
                columns.add(column("app_code", "bigint"));
                columns.add(column("provider_request_id", "string"));
                columns.add(column("request_id", "string"));
                columns.add(column("traceparent", "string"));
                columns.add(column("function_name", "string"));
                columns.add(column("deployment", "string"));
                columns.add(column("fph_rules", "string"));
                columns.add(column("fph_rules_failed", "string"));
                columns.add(column("fph_shape_hash", "string"));
                columns.add(column("ttl", "bigint"));
                columns.add(column("source", "string"));
            }
            case "hmrc_api_requests" -> {
                columns.add(column("hashed_sub", "string"));
                columns.add(column("request_record_id", "string"));
                columns.add(column("method", "string"));
                columns.add(column("created_at", "string"));
                columns.add(column("actor", "string"));
                columns.add(column("ttl", "bigint"));
            }
            case "practice_clients" -> {
                columns.add(column("hashed_sub", "string"));
                columns.add(column("client_id", "string"));
                columns.add(column("created_at", "string"));
                columns.add(column("archived_at", "string"));
                columns.add(column("actor", "string"));
            }
            case "activity_charges" -> {
                columns.add(column("hashed_sub", "string"));
                columns.add(column("charge_hash", "string"));
                columns.add(column("activity_id", "string"));
                columns.add(column("status", "string"));
                columns.add(column("created_at", "string"));
                columns.add(column("actor", "string"));
            }
            case "mcp_sessions" -> {
                columns.add(column("hashed_sub", "string"));
                columns.add(column("session_hash", "string"));
                columns.add(column("ttl", "bigint"));
                columns.add(column("client", "string"));
                columns.add(column("anonymous_day", "string"));
                columns.add(column("tool", "string"));
                columns.add(column("outcome", "string"));
                columns.add(column("calls", "bigint"));
            }
            default -> throw new IllegalArgumentException("No Glue columns declared for table kind: " + kind);
        }
    }

    /**
     * The first 8 hex characters of a SHA-256 over the columns' name:type pairs, in order. A
     * delivery stream carries its table's fingerprint in its destination, so a column change updates
     * the destination, and only an updated destination makes Firehose load the table's latest
     * version for the Parquet conversion.
     */
    static String columnsFingerprint(List<CfnTable.ColumnProperty> columns) {
        var pairs = new StringBuilder();
        for (var column : columns)
            pairs.append(column.getName()).append(':').append(column.getType()).append('\n');
        try {
            var digest =
                    MessageDigest.getInstance("SHA-256").digest(pairs.toString().getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest).substring(0, 8);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }

    /** The fingerprint of the Glue table columns a table kind's delivery stream converts with. */
    static String schemaFingerprint(String kind) {
        return columnsFingerprint(buildColumns(kind));
    }

    static CfnTable.ColumnProperty column(String name, String type) {
        return CfnTable.ColumnProperty.builder().name(name).type(type).build();
    }

    private CfnDeliveryStream buildDeliveryStream(
            TableChangeDeliveryProps props,
            String prefix,
            String kind,
            String deliveryStreamName,
            String glueTableName,
            String curatedPrefix,
            CfnTable glueTable) {
        var lakeBucket = props.lakeBucket();

        var streamLogGroup = LogGroup.Builder.create(this, prefix + "-" + kind + "-StreamLogGroup")
                .logGroupName(props.sharedNames().analytics.deliveryStreamLogGroupName(deliveryStreamName))
                .retention(RetentionDays.ONE_MONTH)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        var firehoseRole = Role.Builder.create(this, prefix + "-" + kind + "-FirehoseRole")
                .roleName(deliveryStreamName + "-firehose-role")
                .assumedBy(new ServicePrincipal("firehose.amazonaws.com"))
                .build();

        // PutObjectAcl: Firehose sets x-amz-acl to bucket-owner-full-control when the lake bucket is
        // in another account.
        firehoseRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of(
                        "s3:AbortMultipartUpload",
                        "s3:GetBucketLocation",
                        "s3:ListBucket",
                        "s3:ListBucketMultipartUploads",
                        "s3:PutObject",
                        "s3:PutObjectAcl"))
                .resources(List.of(lakeBucket.getBucketArn(), lakeBucket.getBucketArn() + "/*"))
                .build());

        firehoseRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("logs:PutLogEvents"))
                .resources(List.of(streamLogGroup.getLogGroupArn()))
                .build());

        firehoseRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("glue:GetTable", "glue:GetTableVersion", "glue:GetTableVersions"))
                .resources(List.of(
                        "arn:aws:glue:%s:%s:catalog"
                                .formatted(
                                        Stack.of(this).getRegion(),
                                        Stack.of(this).getAccount()),
                        "arn:aws:glue:%s:%s:database/%s"
                                .formatted(
                                        Stack.of(this).getRegion(),
                                        Stack.of(this).getAccount(),
                                        props.glueDatabaseName()),
                        "arn:aws:glue:%s:%s:table/%s/%s"
                                .formatted(
                                        Stack.of(this).getRegion(),
                                        Stack.of(this).getAccount(),
                                        props.glueDatabaseName(),
                                        glueTableName)))
                .build());

        var stream = CfnDeliveryStream.Builder.create(this, prefix + "-" + kind + "-Stream")
                .deliveryStreamName(deliveryStreamName)
                .deliveryStreamType("DirectPut")
                .extendedS3DestinationConfiguration(
                        CfnDeliveryStream.ExtendedS3DestinationConfigurationProperty.builder()
                                .bucketArn(lakeBucket.getBucketArn())
                                .roleArn(firehoseRole.getRoleArn())
                                .prefix(curatedPrefix + "dt=!{timestamp:yyyy-MM-dd}/")
                                .errorOutputPrefix("errors/" + kind + "/schema-" + schemaFingerprint(kind)
                                        + "/!{firehose:error-output-type}/dt=!{timestamp:yyyy-MM-dd}/")
                                .bufferingHints(CfnDeliveryStream.BufferingHintsProperty.builder()
                                        .intervalInSeconds(900)
                                        .sizeInMBs(128)
                                        .build())
                                .compressionFormat("UNCOMPRESSED")
                                .cloudWatchLoggingOptions(CfnDeliveryStream.CloudWatchLoggingOptionsProperty.builder()
                                        .enabled(true)
                                        .logGroupName(props.sharedNames()
                                                .analytics
                                                .deliveryStreamLogGroupName(deliveryStreamName))
                                        .logStreamName("S3Delivery")
                                        .build())
                                .dataFormatConversionConfiguration(
                                        CfnDeliveryStream.DataFormatConversionConfigurationProperty.builder()
                                                .enabled(true)
                                                .inputFormatConfiguration(
                                                        CfnDeliveryStream.InputFormatConfigurationProperty.builder()
                                                                .deserializer(
                                                                        CfnDeliveryStream.DeserializerProperty.builder()
                                                                                .openXJsonSerDe(
                                                                                        CfnDeliveryStream
                                                                                                .OpenXJsonSerDeProperty
                                                                                                .builder()
                                                                                                .convertDotsInJsonKeysToUnderscores(
                                                                                                        false)
                                                                                                .caseInsensitive(false)
                                                                                                .build())
                                                                                .build())
                                                                .build())
                                                .outputFormatConfiguration(
                                                        CfnDeliveryStream.OutputFormatConfigurationProperty.builder()
                                                                .serializer(
                                                                        CfnDeliveryStream.SerializerProperty.builder()
                                                                                .parquetSerDe(
                                                                                        CfnDeliveryStream
                                                                                                .ParquetSerDeProperty
                                                                                                .builder()
                                                                                                .compression("SNAPPY")
                                                                                                .build())
                                                                                .build())
                                                                .build())
                                                .schemaConfiguration(
                                                        CfnDeliveryStream.SchemaConfigurationProperty.builder()
                                                                .catalogId(Stack.of(this)
                                                                        .getAccount())
                                                                .databaseName(props.glueDatabaseName())
                                                                .tableName(glueTableName)
                                                                .roleArn(firehoseRole.getRoleArn())
                                                                .versionId("LATEST")
                                                                .build())
                                                .build())
                                .build())
                .build();
        stream.getNode().addDependency(streamLogGroup);
        stream.getNode().addDependency(firehoseRole);
        // Format conversion resolves the destination schema from Glue at delivery time, so the
        // table has to exist before the stream that converts against it.
        stream.getNode().addDependency(glueTable);

        return stream;
    }

    private static String buildStreamTargetsJson(Map<String, String> deliveryStreamNameByTable) {
        var builder = new StringBuilder("{");
        boolean first = true;
        for (var entry : deliveryStreamNameByTable.entrySet()) {
            if (!first) {
                builder.append(",");
            }
            first = false;
            builder.append('"')
                    .append(escapeJson(entry.getKey()))
                    .append("\":\"")
                    .append(escapeJson(entry.getValue()))
                    .append('"');
        }
        builder.append("}");
        return builder.toString();
    }

    private static String escapeJson(String value) {
        return value.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}
