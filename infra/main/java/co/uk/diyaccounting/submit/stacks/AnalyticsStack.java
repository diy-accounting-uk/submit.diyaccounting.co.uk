/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability DATA-12 Provision the analytics lake and Athena workgroup
// - **Use when:** a new analytics construct needs the shared lake bucket, Glue database or Athena workgroup.
// - **Does:** AnalyticsStack.java is the environment-scoped stack that outlives any one deployment. It owns the activity-event delivery stream, the lake's S3 buckets and the Glue catalog database. It also owns the Athena workgroup every other analytics construct queries or writes into.
// - **Run:** no command; see Does and Entry
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/AnalyticsStack.java:AnalyticsStack`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/AnalyticsStack.java, infra/test/java/co/uk/diyaccounting/submit/stacks/AnalyticsStackTest.java
// - **Keywords:** analytics lake, glue database, athena workgroup, environment-scoped stack, lake bucket, s3 lake
// - **Related:** DATA-13
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.constructs.LambdaProps;
import co.uk.diyaccounting.submit.stacks.analytics.ActivityEventsCompaction;
import co.uk.diyaccounting.submit.stacks.analytics.AdsCostTables;
import co.uk.diyaccounting.submit.stacks.analytics.AiVendorRangesTables;
import co.uk.diyaccounting.submit.stacks.analytics.AlarmStateChangeDelivery;
import co.uk.diyaccounting.submit.stacks.analytics.AnalyticsDashboard;
import co.uk.diyaccounting.submit.stacks.analytics.BusinessViews;
import co.uk.diyaccounting.submit.stacks.analytics.CloudFrontAccessLogs;
import co.uk.diyaccounting.submit.stacks.analytics.CompanyBookTables;
import co.uk.diyaccounting.submit.stacks.analytics.ComplianceTables;
import co.uk.diyaccounting.submit.stacks.analytics.ConsoleCapturePublish;
import co.uk.diyaccounting.submit.stacks.analytics.CostBudgetsAndAnomalyMonitor;
import co.uk.diyaccounting.submit.stacks.analytics.CostFocusIngestion;
import co.uk.diyaccounting.submit.stacks.analytics.CostFocusTables;
import co.uk.diyaccounting.submit.stacks.analytics.DataQuality;
import co.uk.diyaccounting.submit.stacks.analytics.FxRateTables;
import co.uk.diyaccounting.submit.stacks.analytics.Ga4DailyTables;
import co.uk.diyaccounting.submit.stacks.analytics.Ga4Tables;
import co.uk.diyaccounting.submit.stacks.analytics.HashAliasTable;
import co.uk.diyaccounting.submit.stacks.analytics.OperatorEffortTables;
import co.uk.diyaccounting.submit.stacks.analytics.OperatorSnapshotPublish;
import co.uk.diyaccounting.submit.stacks.analytics.PassFiguresPublish;
import co.uk.diyaccounting.submit.stacks.analytics.PayPalDonationTables;
import co.uk.diyaccounting.submit.stacks.analytics.RawExport;
import co.uk.diyaccounting.submit.stacks.analytics.SearchConsoleTables;
import co.uk.diyaccounting.submit.stacks.analytics.SpreadsheetsDownloadsTables;
import co.uk.diyaccounting.submit.stacks.analytics.StripeReconciliationTables;
import co.uk.diyaccounting.submit.stacks.analytics.TableChangeDelivery;
import co.uk.diyaccounting.submit.stacks.analytics.WorkflowRunTables;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.immutables.value.Value;
import software.amazon.awscdk.Annotations;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.services.athena.CfnNamedQuery;
import software.amazon.awscdk.services.athena.CfnWorkGroup;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.Metric;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.events.EventPattern;
import software.amazon.awscdk.services.events.IEventBus;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.events.targets.FirehoseDeliveryStream;
import software.amazon.awscdk.services.glue.CfnDatabase;
import software.amazon.awscdk.services.glue.CfnTable;
import software.amazon.awscdk.services.iam.ArnPrincipal;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.kinesisfirehose.CfnDeliveryStream;
import software.amazon.awscdk.services.kinesisfirehose.DeliveryStream;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.IBucket;
import software.amazon.awscdk.services.s3.LifecycleRule;
import software.amazon.awscdk.services.s3.StorageClass;
import software.amazon.awscdk.services.s3.Transition;
import software.constructs.Construct;

/**
 * Environment-scoped analytics lake: the activity-event delivery stream, the S3 buckets behind
 * it, the Glue catalog over the delivered objects and the Athena workgroup that queries them.
 *
 * <p>These resources are env-scoped rather than app-scoped because the data has to outlive any
 * one deployment. A per-deployment lake would fragment history at every release.
 */
public class AnalyticsStack extends Stack {

    private static final String ACTIVITY_EVENTS_CURATED_PREFIX = "curated/activity-events/";
    private static final String ACTIVITY_EVENTS_CURATED_TABLE_NAME = "activity_events";
    private static final String ACTIVITY_EVENTS_COMPACTED_TABLE_NAME = "activity_events_compacted";
    // Outside curated/ on purpose: age-curated moves objects of 128 KB and over to Infrequent Access,
    // where each hourly read of a compacted day pays a retrieval fee. The raw objects are all smaller.
    private static final String ACTIVITY_EVENTS_COMPACTED_PREFIX = "compacted/activity-events/data/";
    private static final String SBOM_ARCHIVE_PREFIX = "archive/security/sbom/";

    public final IBucket lakeBucket;
    public final IBucket resultsBucket;
    public final CfnDeliveryStream activityEventsStream;
    public final CfnDatabase glueDatabase;
    public final CfnWorkGroup workGroup;
    public final Role pipelineVerifyRole;

    @Value.Immutable
    public interface AnalyticsStackProps extends StackProps, SubmitStackProps {

        @Override
        Environment getEnv();

        @Override
        @Value.Default
        default Boolean getCrossRegionReferences() {
            return null;
        }

        @Override
        @Value.Default
        default Boolean getSuppressTemplateIndentation() {
            return null;
        }

        @Override
        String envName();

        @Override
        String deploymentName();

        @Override
        String resourceNamePrefix();

        @Override
        String cloudTrailEnabled();

        @Override
        SubmitSharedNames sharedNames();

        String baseImageTag();

        /** Whether SecurityLakeStack builds the security lake tables in this environment. */
        boolean securityServicesEnabled();

        /** The filing fee gate's settings, by environment variable name (BillingStack.FILING_FEE_SETTING_NAMES). */
        Map<String, String> filingFeeSettings();

        static ImmutableAnalyticsStackProps.Builder builder() {
            return ImmutableAnalyticsStackProps.builder();
        }
    }

    public AnalyticsStack(final Construct scope, final String id, final AnalyticsStackProps props) {
        super(scope, id, props);
        Annotations.of(this)
                .acknowledgeWarning(
                        "@aws-cdk/core:Stack.templateSize",
                        "The view SQL makes the template large; AnalyticsStackTest fails before CloudFormation's limit");

        var sharedNames = props.sharedNames();
        var prefix = props.resourceNamePrefix();
        var isProd = "prod".equals(props.envName());

        Tags.of(this).add("DataClassification", "internal");
        Tags.of(this).add("BackupRequired", "false");

        // ============================================================================
        // Buckets
        // ============================================================================
        // The lake holds derived data only. Activity events stay on the EventBridge bus,
        // receipts and bundles stay in DynamoDB with PITR, so nothing here is a system of
        // record and everything can be destroyed with the stack.
        //
        // The buckets are named for the lake account. When the lake account differs, both buckets
        // are in its LakeStack and are imported here by name.
        var lakeIsInThisAccount = sharedNames.analytics.lakeInPrimaryAccount;
        Optional<Bucket> lakeBucketHere = Optional.empty();
        if (lakeIsInThisAccount) {
            var lakeBucketBuilt = Bucket.Builder.create(this, prefix + "-AnalyticsLake")
                    .bucketName(sharedNames.analytics.analyticsLakeBucketName)
                    .encryption(BucketEncryption.S3_MANAGED)
                    .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                    .enforceSsl(true)
                    .removalPolicy(RemovalPolicy.DESTROY)
                    .autoDeleteObjects(true)
                    .lifecycleRules(buildLakeLifecycleRules(isProd))
                    .build();
            lakeBucketHere = Optional.of(lakeBucketBuilt);
            this.lakeBucket = lakeBucketBuilt;
            this.resultsBucket = Bucket.Builder.create(this, prefix + "-AnalyticsResults")
                    .bucketName(sharedNames.analytics.analyticsResultsBucketName)
                    .encryption(BucketEncryption.S3_MANAGED)
                    .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                    .enforceSsl(true)
                    .removalPolicy(RemovalPolicy.DESTROY)
                    .autoDeleteObjects(true)
                    .lifecycleRules(List.of(LifecycleRule.builder()
                            .id("expire-query-results")
                            .expiration(Duration.days(1))
                            .build()))
                    .build();
        } else {
            this.lakeBucket = Bucket.fromBucketName(
                    this, prefix + "-LakeAccountAnalyticsLake", sharedNames.analytics.analyticsLakeBucketName);
            this.resultsBucket = Bucket.fromBucketName(
                    this, prefix + "-LakeAccountAnalyticsResults", sharedNames.analytics.analyticsResultsBucketName);
        }

        // ============================================================================
        // Firehose transform Lambda
        // ============================================================================
        var transformLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(sharedNames.analytics.activityEventTransformLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                        .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .ingestFunctionName(sharedNames.analytics.activityEventTransformLambdaFunctionName)
                        .ingestHandler(sharedNames.analytics.activityEventTransformLambdaHandler)
                        .ingestLambdaArn(sharedNames.analytics.activityEventTransformLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                sharedNames.analytics.activityEventTransformProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.seconds(60))
                        .provisionedConcurrencyAliasName(sharedNames.provisionedConcurrencyAliasName)
                        .environment(new PopulatedMap<String, String>().with("ENVIRONMENT_NAME", props.envName()))
                        .build());

        // ============================================================================
        // Activity event delivery stream
        // ============================================================================
        // Created explicitly so the Firehose role's logs grant can name one log group rather
        // than the whole account.
        var streamLogGroup = LogGroup.Builder.create(this, prefix + "-ActivityEventsStreamLogGroup")
                .logGroupName(sharedNames.analytics.activityEventsDeliveryStreamLogGroupName)
                .retention(RetentionDays.ONE_MONTH)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        var firehoseRole = Role.Builder.create(this, prefix + "-ActivityEventsFirehoseRole")
                .roleName(sharedNames.analytics.activityEventsDeliveryStreamName + "-firehose-role")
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
                .resources(List.of(this.lakeBucket.getBucketArn(), this.lakeBucket.getBucketArn() + "/*"))
                .build());

        firehoseRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("logs:PutLogEvents"))
                .resources(List.of(streamLogGroup.getLogGroupArn()))
                .build());

        // GetFunctionConfiguration goes with InvokeFunction: Firehose reads the timeout off the
        // function before it invokes it, and delivery fails outright without it.
        firehoseRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("lambda:InvokeFunction", "lambda:GetFunctionConfiguration"))
                .resources(List.of(transformLambda.ingestLambdaAliasArn))
                .build());

        // Format conversion resolves the destination schema from Glue at delivery time. Glue
        // authorises table reads against the catalog and database ARNs as well as the table's,
        // so all three have to be in the statement or the call is denied.
        firehoseRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("glue:GetTable", "glue:GetTableVersion", "glue:GetTableVersions"))
                .resources(List.of(
                        glueCatalogArn(),
                        glueDatabaseArn(sharedNames.analytics.glueDatabaseName),
                        glueTableArn(sharedNames.analytics.glueDatabaseName, ACTIVITY_EVENTS_CURATED_TABLE_NAME)))
                .build());

        // Buffering at 900s and 128 MiB: Parquet's per-file overhead makes many small files
        // actively bad, and fifteen-minute latency is irrelevant to a daily dashboard.
        this.activityEventsStream = CfnDeliveryStream.Builder.create(this, prefix + "-ActivityEventsStream")
                .deliveryStreamName(sharedNames.analytics.activityEventsDeliveryStreamName)
                .deliveryStreamType("DirectPut")
                .extendedS3DestinationConfiguration(
                        CfnDeliveryStream.ExtendedS3DestinationConfigurationProperty.builder()
                                .bucketArn(this.lakeBucket.getBucketArn())
                                .roleArn(firehoseRole.getRoleArn())
                                .prefix(ACTIVITY_EVENTS_CURATED_PREFIX + "dt=!{timestamp:yyyy-MM-dd}/")
                                .errorOutputPrefix("errors/activity-events/!{firehose:error-output-type}/"
                                        + "dt=!{timestamp:yyyy-MM-dd}/")
                                .bufferingHints(CfnDeliveryStream.BufferingHintsProperty.builder()
                                        .intervalInSeconds(900)
                                        .sizeInMBs(128)
                                        .build())
                                // Parquet carries its own Snappy compression. Gzipping on top would produce
                                // gzipped Parquet that Athena can read but cannot predicate-push-down into.
                                .compressionFormat("UNCOMPRESSED")
                                .cloudWatchLoggingOptions(CfnDeliveryStream.CloudWatchLoggingOptionsProperty.builder()
                                        .enabled(true)
                                        .logGroupName(sharedNames.analytics.activityEventsDeliveryStreamLogGroupName)
                                        .logStreamName("S3Delivery")
                                        .build())
                                .processingConfiguration(CfnDeliveryStream.ProcessingConfigurationProperty.builder()
                                        .enabled(true)
                                        .processors(List.of(CfnDeliveryStream.ProcessorProperty.builder()
                                                .type("Lambda")
                                                .parameters(
                                                        List.of(CfnDeliveryStream.ProcessorParameterProperty.builder()
                                                                .parameterName("LambdaArn")
                                                                .parameterValue(transformLambda.ingestLambdaAliasArn)
                                                                .build()))
                                                .build()))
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
                                                                .catalogId(this.getAccount())
                                                                .databaseName(sharedNames.analytics.glueDatabaseName)
                                                                .tableName(ACTIVITY_EVENTS_CURATED_TABLE_NAME)
                                                                .roleArn(firehoseRole.getRoleArn())
                                                                .versionId("LATEST")
                                                                .build())
                                                .build())
                                .build())
                .build();
        this.activityEventsStream.getNode().addDependency(streamLogGroup);
        this.activityEventsStream.getNode().addDependency(firehoseRole);

        // ============================================================================
        // EventBridge rule: activity bus to the lake
        // ============================================================================
        IEventBus activityBus = software.amazon.awscdk.services.events.EventBus.fromEventBusName(
                this, "ActivityBus", sharedNames.activity.activityBusName);

        var importedStream = DeliveryStream.fromDeliveryStreamArn(
                this, "ActivityEventsStreamRef", this.activityEventsStream.getAttrArn());

        var activityToLakeRule = Rule.Builder.create(this, "ActivityToLakeRule")
                .ruleName(prefix + "-activity-to-lake")
                .description("Deliver every ActivityEvent to the analytics lake")
                .eventBus(activityBus)
                .eventPattern(EventPattern.builder()
                        .detailType(List.of("ActivityEvent"))
                        .build())
                .targets(List.of(new FirehoseDeliveryStream(importedStream)))
                .build();
        // The imported reference hides the delivery stream from CDK's dependency graph.
        activityToLakeRule.getNode().addDependency(this.activityEventsStream);

        // ============================================================================
        // Glue catalog
        // ============================================================================
        this.glueDatabase = CfnDatabase.Builder.create(this, prefix + "-GlueDatabase")
                .catalogId(this.getAccount())
                .databaseInput(CfnDatabase.DatabaseInputProperty.builder()
                        .name(sharedNames.analytics.glueDatabaseName)
                        .description("Usage analytics for " + props.envName())
                        .build())
                .build();

        new CloudFrontAccessLogs(
                this,
                CloudFrontAccessLogs.CloudFrontAccessLogsProps.builder()
                        .envResourceNamePrefix(prefix)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .lakeBucket(lakeBucketHere)
                        .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                        .glueDatabase(this.glueDatabase)
                        .build());

        var tableChangeDelivery = new TableChangeDelivery(
                this,
                prefix + "-TableChangeDelivery",
                TableChangeDelivery.TableChangeDeliveryProps.builder()
                        .lakeBucket(this.lakeBucket)
                        .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                        .glueDatabaseDependency(Optional.of(this.glueDatabase))
                        .sharedNames(sharedNames)
                        .envName(props.envName())
                        .resourceNamePrefix(prefix)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                        .build());

        var alarmStateChangeDelivery = new AlarmStateChangeDelivery(
                this,
                prefix + "-AlarmStateChangeDelivery",
                AlarmStateChangeDelivery.AlarmStateChangeDeliveryProps.builder()
                        .lakeBucket(this.lakeBucket)
                        .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                        .glueDatabaseDependency(Optional.of(this.glueDatabase))
                        .sharedNames(sharedNames)
                        .envName(props.envName())
                        .resourceNamePrefix(prefix)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                        .build());

        Lambda.stackAlarms(
                this,
                prefix,
                "analytics",
                List.of(
                        transformLambda,
                        tableChangeDelivery.consumerLambdaConstruct,
                        alarmStateChangeDelivery.transformLambdaConstruct));

        var stripeTables = new StripeReconciliationTables(
                this,
                StripeReconciliationTables.StripeReconciliationTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        stripeTables.balanceTransactionsTable.addResourceDependency(this.glueDatabase);
        stripeTables.chargesTable.addResourceDependency(this.glueDatabase);
        stripeTables.subscriptionsTable.addResourceDependency(this.glueDatabase);

        var hashAliasTable = HashAliasTable.create(
                this, prefix, sharedNames.analytics.glueDatabaseName, sharedNames.analytics.analyticsLakeBucketName);
        hashAliasTable.addResourceDependency(this.glueDatabase);

        var paypalTables = new PayPalDonationTables(
                this,
                PayPalDonationTables.PayPalDonationTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        paypalTables.donationsTable.addResourceDependency(this.glueDatabase);

        var adsCostTables = new AdsCostTables(
                this,
                AdsCostTables.AdsCostTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        adsCostTables.costTable.addResourceDependency(this.glueDatabase);

        var fxRateTables = new FxRateTables(
                this,
                FxRateTables.FxRateTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        fxRateTables.ratesTable.addResourceDependency(this.glueDatabase);

        var spreadsheetsDownloadsTables = new SpreadsheetsDownloadsTables(
                this,
                SpreadsheetsDownloadsTables.SpreadsheetsDownloadsTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        spreadsheetsDownloadsTables.downloadsTable.addResourceDependency(this.glueDatabase);

        var aiVendorRangesTables = new AiVendorRangesTables(
                this,
                AiVendorRangesTables.AiVendorRangesTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        aiVendorRangesTables.rangesTable.addResourceDependency(this.glueDatabase);

        var ga4Tables = new Ga4Tables(
                this,
                Ga4Tables.Ga4TablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        ga4Tables.trafficTable.addResourceDependency(this.glueDatabase);
        ga4Tables.pagesTable.addResourceDependency(this.glueDatabase);
        ga4Tables.eventsTable.addResourceDependency(this.glueDatabase);
        ga4Tables.sourcesTable.addResourceDependency(this.glueDatabase);
        ga4Tables.bqEventsTable.addResourceDependency(this.glueDatabase);

        var searchConsoleTables = new SearchConsoleTables(
                this,
                SearchConsoleTables.SearchConsoleTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        searchConsoleTables.queriesTable.addResourceDependency(this.glueDatabase);

        var ga4DailyTables = new Ga4DailyTables(
                this,
                Ga4DailyTables.Ga4DailyTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        ga4DailyTables.sessionsByHostSourceTable.addResourceDependency(this.glueDatabase);
        ga4DailyTables.funnelStepsTable.addResourceDependency(this.glueDatabase);
        ga4DailyTables.keyEventsTable.addResourceDependency(this.glueDatabase);
        ga4DailyTables.downloadsByProductTable.addResourceDependency(this.glueDatabase);
        ga4DailyTables.sessionsByHourKindTable.addResourceDependency(this.glueDatabase);

        var workflowRunTables = new WorkflowRunTables(
                this,
                WorkflowRunTables.WorkflowRunTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        workflowRunTables.doraRunsTable.addResourceDependency(this.glueDatabase);
        workflowRunTables.probeRunsTable.addResourceDependency(this.glueDatabase);
        workflowRunTables.agentRunsTable.addResourceDependency(this.glueDatabase);

        var operatorEffortTables = new OperatorEffortTables(
                this,
                OperatorEffortTables.OperatorEffortTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        operatorEffortTables.workflowRunsTable.addResourceDependency(this.glueDatabase);
        operatorEffortTables.issueEventsTable.addResourceDependency(this.glueDatabase);
        operatorEffortTables.commitsTable.addResourceDependency(this.glueDatabase);

        var companyBookTables = new CompanyBookTables(
                this,
                CompanyBookTables.CompanyBookTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        companyBookTables.companyAccountsTable.addResourceDependency(this.glueDatabase);

        var complianceTables = new ComplianceTables(
                this,
                ComplianceTables.ComplianceTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        complianceTables.accessibilityTable.addResourceDependency(this.glueDatabase);
        complianceTables.fraudHeadersTable.addResourceDependency(this.glueDatabase);

        var costFocusTables = new CostFocusTables(
                this,
                CostFocusTables.CostFocusTablesProps.builder()
                        .idPrefix(prefix)
                        .databaseName(sharedNames.analytics.glueDatabaseName)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .build());
        costFocusTables.costFocusTable.addResourceDependency(this.glueDatabase);

        var curatedLocation =
                "s3://%s/%s".formatted(sharedNames.analytics.analyticsLakeBucketName, ACTIVITY_EVENTS_CURATED_PREFIX);

        var curatedTableParameters = new LinkedHashMap<String, String>();
        curatedTableParameters.put("classification", "parquet");
        curatedTableParameters.put("has_encrypted_data", "false");
        curatedTableParameters.put("projection.enabled", "true");
        curatedTableParameters.put("projection.dt.type", "date");
        curatedTableParameters.put("projection.dt.format", "yyyy-MM-dd");
        curatedTableParameters.put("projection.dt.range", "2026-08-01,NOW");
        curatedTableParameters.put("projection.dt.interval", "1");
        curatedTableParameters.put("projection.dt.interval.unit", "DAYS");
        curatedTableParameters.put("storage.location.template", curatedLocation + "dt=${dt}/");

        var curatedActivityEventsTable = CfnTable.Builder.create(this, prefix + "-ActivityEventsCuratedTable")
                .catalogId(this.getAccount())
                .databaseName(sharedNames.analytics.glueDatabaseName)
                .tableInput(CfnTable.TableInputProperty.builder()
                        .name(ACTIVITY_EVENTS_CURATED_TABLE_NAME)
                        .description("Activity events converted to Parquet by Firehose, typed columns")
                        .tableType("EXTERNAL_TABLE")
                        .parameters(curatedTableParameters)
                        .partitionKeys(List.of(CfnTable.ColumnProperty.builder()
                                .name("dt")
                                .type("date")
                                .build()))
                        .storageDescriptor(CfnTable.StorageDescriptorProperty.builder()
                                .location(curatedLocation)
                                .inputFormat("org.apache.hadoop.hive.ql.io.parquet.MapredParquetInputFormat")
                                .outputFormat("org.apache.hadoop.hive.ql.io.parquet.MapredParquetOutputFormat")
                                .serdeInfo(CfnTable.SerdeInfoProperty.builder()
                                        .serializationLibrary(
                                                "org.apache.hadoop.hive.ql.io.parquet.serde.ParquetHiveSerDe")
                                        .build())
                                .columns(buildCuratedActivityEventColumns())
                                .build())
                        .build())
                .build();
        curatedActivityEventsTable.addResourceDependency(this.glueDatabase);

        // A reader names a generation, because a failed attempt leaves its objects in a generation
        // that no reader names. The activity_events_lake view is the only reader.
        var compactedLocation =
                "s3://%s/%s".formatted(sharedNames.analytics.analyticsLakeBucketName, ACTIVITY_EVENTS_COMPACTED_PREFIX);
        var compactedTableParameters = new LinkedHashMap<String, String>();
        compactedTableParameters.put("classification", "parquet");
        compactedTableParameters.put("has_encrypted_data", "false");
        compactedTableParameters.put("projection.enabled", "true");
        compactedTableParameters.put("projection.dt.type", "date");
        compactedTableParameters.put("projection.dt.format", "yyyy-MM-dd");
        compactedTableParameters.put("projection.dt.range", "2026-08-01,NOW");
        compactedTableParameters.put("projection.dt.interval", "1");
        compactedTableParameters.put("projection.dt.interval.unit", "DAYS");
        compactedTableParameters.put("projection.generation.type", "integer");
        compactedTableParameters.put("projection.generation.range", "1,20");
        compactedTableParameters.put(
                "storage.location.template", compactedLocation + "dt=${dt}/generation=${generation}/");

        var compactedActivityEventsTable = CfnTable.Builder.create(this, prefix + "-ActivityEventsCompactedTable")
                .catalogId(this.getAccount())
                .databaseName(sharedNames.analytics.glueDatabaseName)
                .tableInput(CfnTable.TableInputProperty.builder()
                        .name(ACTIVITY_EVENTS_COMPACTED_TABLE_NAME)
                        .description("One verified Parquet copy of each closed day of activity_events, by generation")
                        .tableType("EXTERNAL_TABLE")
                        .parameters(compactedTableParameters)
                        .partitionKeys(List.of(
                                CfnTable.ColumnProperty.builder()
                                        .name("dt")
                                        .type("date")
                                        .build(),
                                CfnTable.ColumnProperty.builder()
                                        .name("generation")
                                        .type("int")
                                        .build()))
                        .storageDescriptor(CfnTable.StorageDescriptorProperty.builder()
                                .location(compactedLocation)
                                .inputFormat("org.apache.hadoop.hive.ql.io.parquet.MapredParquetInputFormat")
                                .outputFormat("org.apache.hadoop.hive.ql.io.parquet.MapredParquetOutputFormat")
                                .serdeInfo(CfnTable.SerdeInfoProperty.builder()
                                        .serializationLibrary(
                                                "org.apache.hadoop.hive.ql.io.parquet.serde.ParquetHiveSerDe")
                                        .build())
                                .columns(buildCuratedActivityEventColumns())
                                .build())
                        .build())
                .build();
        compactedActivityEventsTable.addResourceDependency(this.glueDatabase);
        // The delivery stream's schema configuration names this table by string, which hides the
        // dependency from CDK's graph. Format conversion needs the table to exist first.
        this.activityEventsStream.getNode().addDependency(curatedActivityEventsTable);

        new DataQuality(
                this,
                prefix + "-DataQuality",
                DataQuality.DataQualityProps.builder()
                        .envName(props.envName())
                        .resourceNamePrefix(prefix)
                        .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                        .glueDatabaseDependency(Optional.of(this.glueDatabase))
                        .targetTableDependencies(Map.of(
                                "activity_events", curatedActivityEventsTable,
                                "alarm_state_changes", alarmStateChangeDelivery.glueTable,
                                "dora_runs", workflowRunTables.doraRunsTable,
                                "compliance_accessibility", complianceTables.accessibilityTable,
                                "compliance_fraud_headers", complianceTables.fraudHeadersTable))
                        .lakeBucket(this.lakeBucket)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                        .build());

        // ============================================================================
        // Athena workgroup and saved query
        // ============================================================================
        // recursiveDeleteOption matters for teardown: deleting a workgroup that still holds
        // named queries fails without it.
        this.workGroup = CfnWorkGroup.Builder.create(this, prefix + "-AnalyticsWorkGroup")
                .name(sharedNames.analytics.athenaWorkGroupName)
                .description("Usage analytics queries for " + props.envName())
                .state("ENABLED")
                .recursiveDeleteOption(true)
                .workGroupConfiguration(CfnWorkGroup.WorkGroupConfigurationProperty.builder()
                        .enforceWorkGroupConfiguration(true)
                        .publishCloudWatchMetricsEnabled(true)
                        .bytesScannedCutoffPerQuery(isProd ? 10_000_000_000L : 1_000_000_000L)
                        .resultConfiguration(CfnWorkGroup.ResultConfigurationProperty.builder()
                                .outputLocation(
                                        "s3://%s/athena/".formatted(sharedNames.analytics.analyticsResultsBucketName))
                                .encryptionConfiguration(CfnWorkGroup.EncryptionConfigurationProperty.builder()
                                        .encryptionOption("SSE_S3")
                                        .build())
                                .build())
                        .engineVersion(CfnWorkGroup.EngineVersionProperty.builder()
                                .selectedEngineVersion("Athena engine version 3")
                                .build())
                        .build())
                .build();
        this.workGroup.getNode().addDependency(this.resultsBucket);

        var eventsPerDayQuery = CfnNamedQuery.Builder.create(this, prefix + "-ActivityEventsPerDayQuery")
                .name("activity-events-per-day")
                .description("Activity event counts per day, event name and actor")
                .database(sharedNames.analytics.glueDatabaseName)
                .workGroup(sharedNames.analytics.athenaWorkGroupName)
                .queryString(
                        """
                        SELECT date(from_iso8601_timestamp(event_ts)) AS day,
                               event,
                               actor,
                               count(*) AS events
                        FROM   %s.%s
                        WHERE  dt >= DATE '2026-08-01'
                        GROUP  BY 1, 2, 3
                        ORDER  BY 1 DESC, 4 DESC
                        """
                                .formatted(sharedNames.analytics.glueDatabaseName, ACTIVITY_EVENTS_CURATED_TABLE_NAME))
                .build();
        eventsPerDayQuery.addResourceDependency(this.workGroup);
        eventsPerDayQuery.addResourceDependency(this.glueDatabase);

        var businessViews = new BusinessViews(
                this,
                BusinessViews.BusinessViewsProps.builder()
                        .resourceNamePrefix(prefix)
                        .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                        .athenaWorkGroupName(sharedNames.analytics.athenaWorkGroupName)
                        .resultsBucket(this.resultsBucket)
                        .build());
        businessViews.namedQueries.forEach(q -> {
            q.addResourceDependency(this.workGroup);
            q.addResourceDependency(this.glueDatabase);
        });
        businessViews.viewResources.forEach(r -> {
            r.getNode().addDependency(this.workGroup);
            r.getNode().addDependency(curatedActivityEventsTable);
            tableChangeDelivery.glueTables.forEach(r.getNode()::addDependency);
            r.getNode().addDependency(stripeTables.chargesTable);
            r.getNode().addDependency(stripeTables.subscriptionsTable);
            r.getNode().addDependency(hashAliasTable);
        });
        businessViews.dependOnTheTablesTheyRead(this.getNode().findAll().stream()
                .filter(CfnTable.class::isInstance)
                .map(CfnTable.class::cast)
                .toList());

        new AnalyticsDashboard(
                this,
                AnalyticsDashboard.AnalyticsDashboardProps.builder()
                        .idPrefix(prefix)
                        .envName(props.envName())
                        .sharedNames(sharedNames)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                        .resultsBucket(this.resultsBucket)
                        .lakeBucket(this.lakeBucket)
                        .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                        .athenaWorkGroupName(sharedNames.analytics.athenaWorkGroupName)
                        .build());

        new OperatorSnapshotPublish(
                this,
                OperatorSnapshotPublish.OperatorSnapshotPublishProps.builder()
                        .idPrefix(prefix)
                        .envName(props.envName())
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                        .resultsBucket(this.resultsBucket)
                        .lakeBucket(this.lakeBucket)
                        .passesTableName(sharedNames.data.passesTableName)
                        .integrationCallsTableName(sharedNames.data.integrationCallsTableName)
                        .dataTableNames(List.of(
                                sharedNames.data.receiptsTableName,
                                sharedNames.data.bundlesTableName,
                                sharedNames.data.subscriptionsTableName,
                                sharedNames.data.passesTableName,
                                sharedNames.data.commissionsTableName,
                                sharedNames.data.integrationCallsTableName,
                                sharedNames.data.activityChargesTableName,
                                sharedNames.data.practiceClientsTableName,
                                sharedNames.data.bundleCapacityTableName,
                                sharedNames.data.hmrcApiRequestsTableName,
                                sharedNames.data.trustedEventLedgerTableName,
                                sharedNames.data.mcpSessionsTableName,
                                sharedNames.data.securityStateTableName,
                                sharedNames.data.alarmIssueLockTableName))
                        // The AWS/S3 object count metric exists only in the bucket's own account.
                        .dataBucketNames(
                                lakeIsInThisAccount
                                        ? List.of(
                                                sharedNames.analytics.analyticsLakeBucketName,
                                                sharedNames.analytics.analyticsResultsBucketName,
                                                sharedNames.data.diyaGlBucketName)
                                        : List.of(sharedNames.data.diyaGlBucketName))
                        .diyaGlBucketName(sharedNames.data.diyaGlBucketName)
                        .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                        .athenaWorkGroupName(sharedNames.analytics.athenaWorkGroupName)
                        .securityServicesEnabled(props.securityServicesEnabled())
                        .filingFeeSettings(props.filingFeeSettings())
                        .build());

        new PassFiguresPublish(
                this,
                PassFiguresPublish.PassFiguresPublishProps.builder()
                        .idPrefix(prefix)
                        .envName(props.envName())
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                        .resultsBucket(this.resultsBucket)
                        .lakeBucket(this.lakeBucket)
                        .passesTableName(sharedNames.data.passesTableName)
                        .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                        .athenaWorkGroupName(sharedNames.analytics.athenaWorkGroupName)
                        .build());

        var activityEventsCompaction = new ActivityEventsCompaction(
                this,
                ActivityEventsCompaction.ActivityEventsCompactionProps.builder()
                        .idPrefix(prefix)
                        .envName(props.envName())
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                        .resultsBucket(this.resultsBucket)
                        .lakeBucket(this.lakeBucket)
                        .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                        .athenaWorkGroupName(sharedNames.analytics.athenaWorkGroupName)
                        .build());
        activityEventsCompaction.compactLambda.getNode().addDependency(compactedActivityEventsTable);

        new ConsoleCapturePublish(
                this,
                ConsoleCapturePublish.ConsoleCapturePublishProps.builder()
                        .idPrefix(prefix)
                        .envName(props.envName())
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                        .lakeBucket(this.lakeBucket)
                        .build());

        new RawExport(
                this,
                RawExport.RawExportProps.builder()
                        .idPrefix(prefix)
                        .envName(props.envName())
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .ecrRepositoryName(sharedNames.ecr.ecrRepositoryName)
                        .resultsBucket(this.resultsBucket)
                        .lakeBucket(this.lakeBucket)
                        .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                        .athenaWorkGroupName(sharedNames.analytics.athenaWorkGroupName)
                        .build());

        // ============================================================================
        // Cost: the nightly copy of the management account's FOCUS export, and this
        // account's own budget and (prod only) anomaly monitor. The export itself lives in the
        // management account (see CostExportStack, the cdk-cost app).
        // ============================================================================
        new CostFocusIngestion(
                this,
                CostFocusIngestion.CostFocusIngestionProps.builder()
                        .idPrefix(prefix)
                        .focusExportBucketName(co.uk.diyaccounting.submit.SubmitCostReporting.DEFAULT_BUCKET_NAME)
                        .focusExportS3Prefix(CostExportStack.EXPORT_S3_PREFIX)
                        .lakeBucket(this.lakeBucket)
                        .curatedPrefix("curated/cost/focus")
                        .build());

        new CostBudgetsAndAnomalyMonitor(
                this,
                CostBudgetsAndAnomalyMonitor.CostBudgetsAndAnomalyMonitorProps.builder()
                        .idPrefix(prefix)
                        .envName(props.envName())
                        .monthlyBudgetUsd(isProd ? 120 : 30)
                        .telegramForwarderLambdaArn(sharedNames.activity.activityTelegramForwarderLambdaArn)
                        .createAnomalyMonitor(isProd)
                        .build());

        // ============================================================================
        // Alarms
        // ============================================================================
        // No SnsAction: the alarm-state-change rule in OpsStack routes every alarm in the
        // account to Telegram, which keeps the app-scoped alert topic out of an env stack.
        Alarm.Builder.create(this, prefix + "-FirehoseDeliveryFailedAlarm")
                .alarmName(prefix + "-firehose-delivery-failed")
                .alarmDescription("Activity events have not reached S3 for over an hour")
                .metric(Metric.Builder.create()
                        .namespace("AWS/Firehose")
                        .metricName("DeliveryToS3.DataFreshness")
                        .dimensionsMap(
                                Map.of("DeliveryStreamName", sharedNames.analytics.activityEventsDeliveryStreamName))
                        .statistic("Maximum")
                        .period(Duration.minutes(5))
                        .build())
                .threshold(3600)
                .evaluationPeriods(2)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();

        Alarm.Builder.create(this, prefix + "-FirehosePutFailedAlarm")
                .alarmName(prefix + "-firehose-put-failed")
                .alarmDescription("Activity event records are being throttled by Firehose")
                .metric(Metric.Builder.create()
                        .namespace("AWS/Firehose")
                        .metricName("ThrottledRecords")
                        .dimensionsMap(
                                Map.of("DeliveryStreamName", sharedNames.analytics.activityEventsDeliveryStreamName))
                        .statistic("Sum")
                        .period(Duration.minutes(15))
                        .build())
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();

        // ============================================================================
        // Pipeline verification: the role verify-analytics-pipeline.yml chains into
        // ============================================================================
        // The activity bus takes a diy.submit event only from a role named {env}-* (ActivityStack),
        // so the end-to-end check publishes its one event as this role. It can put events on the
        // bus, list and read the lake, and run Athena queries in this stack's workgroup; nothing else.
        String githubActionsRoleArn =
                "arn:aws:iam::%s:role/submit-%s-github-actions-role".formatted(this.getAccount(), props.envName());
        String activityBusArn = "arn:aws:events:%s:%s:event-bus/%s"
                .formatted(this.getRegion(), this.getAccount(), sharedNames.activity.activityBusName);
        this.pipelineVerifyRole = Role.Builder.create(this, prefix + "-PipelineVerifyRole")
                .roleName(sharedNames.analytics.pipelineVerifyRoleName)
                .maxSessionDuration(Duration.hours(1))
                .description("Role the analytics pipeline check chains into to publish one probe event and"
                        + " query it back through Athena")
                .assumedBy(new ArnPrincipal(githubActionsRoleArn))
                .build();
        this.pipelineVerifyRole.addToPolicy(PolicyStatement.Builder.create()
                .sid("PutProbeEvent")
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());
        this.pipelineVerifyRole.addToPolicy(PolicyStatement.Builder.create()
                .sid("RunAthenaQueries")
                .actions(List.of("athena:StartQueryExecution", "athena:GetQueryExecution", "athena:GetQueryResults"))
                .resources(List.of("arn:aws:athena:%s:%s:workgroup/%s"
                        .formatted(this.getRegion(), this.getAccount(), sharedNames.analytics.athenaWorkGroupName)))
                .build());
        this.pipelineVerifyRole.addToPolicy(PolicyStatement.Builder.create()
                .sid("ReadCatalogue")
                .actions(List.of("glue:GetDatabase", "glue:GetTable", "glue:GetPartitions"))
                .resources(List.of(
                        glueCatalogArn(),
                        glueDatabaseArn(sharedNames.analytics.glueDatabaseName),
                        "arn:aws:glue:%s:%s:table/%s/*"
                                .formatted(
                                        this.getRegion(), this.getAccount(), sharedNames.analytics.glueDatabaseName)))
                .build());
        this.pipelineVerifyRole.addToPolicy(PolicyStatement.Builder.create()
                .sid("ReadLake")
                .actions(List.of("s3:GetObject"))
                .resources(List.of(this.lakeBucket.getBucketArn() + "/*"))
                .build());
        this.pipelineVerifyRole.addToPolicy(PolicyStatement.Builder.create()
                .sid("ListLakeAndResults")
                .actions(List.of("s3:GetBucketLocation", "s3:ListBucket"))
                .resources(List.of(this.lakeBucket.getBucketArn(), this.resultsBucket.getBucketArn()))
                .build());
        this.pipelineVerifyRole.addToPolicy(PolicyStatement.Builder.create()
                .sid("WriteAndReadQueryResults")
                .actions(List.of("s3:GetObject", "s3:PutObject"))
                .resources(List.of(this.resultsBucket.getBucketArn() + "/*"))
                .build());

        // ============================================================================
        // Outputs
        // ============================================================================
        cfnOutput(this, "AnalyticsLakeBucketName", this.lakeBucket.getBucketName());
        cfnOutput(this, "PipelineVerifyRoleArn", this.pipelineVerifyRole.getRoleArn());
        cfnOutput(this, "AnalyticsResultsBucketName", this.resultsBucket.getBucketName());
        cfnOutput(this, "ActivityEventsDeliveryStreamName", sharedNames.analytics.activityEventsDeliveryStreamName);
        cfnOutput(this, "GlueDatabaseName", sharedNames.analytics.glueDatabaseName);
        cfnOutput(this, "AthenaWorkGroupName", sharedNames.analytics.athenaWorkGroupName);

        infof("AnalyticsStack %s created successfully for %s", this.getNode().getId(), prefix);
    }

    // Package-private so AnalyticsStackTest can assert on the rules directly, without paying for
    // a full environment synth just to inspect a bucket's lifecycle configuration.
    static List<LifecycleRule> buildLakeLifecycleRules(boolean isProd) {
        var rules = new ArrayList<LifecycleRule>();

        // user_pseudo_id in the GA4 BigQuery event export is pseudonymous personal data under UK
        // GDPR, so this prefix gets a dedicated, shorter expiration than the rest of curated/:
        // 400 days matches the CloudFront raw log retention, well inside the 800-day default.
        rules.add(LifecycleRule.builder()
                .id("expire-ga4-bq-events")
                .prefix("curated/ga4_bq/")
                .expiration(Duration.days(isProd ? 400 : 30))
                .build());

        rules.add(LifecycleRule.builder()
                .id("expire-errors")
                .prefix("errors/")
                .expiration(Duration.days(isProd ? 30 : 14))
                .build());

        // The raw export is a nightly re-derivable snapshot of the Athena views, pulled down to
        // analytics/<env>/ at the workspace root within days of landing (scripts/analytics-pull.sh)
        // - the lake copy only needs to outlive a missed pull, not stand as the export's own
        // archive.
        rules.add(LifecycleRule.builder()
                .id("expire-exports")
                .prefix("exports/")
                .expiration(Duration.days(isProd ? 90 : 14))
                .build());

        // The same age as the curated rules below, so a compacted day lives as long as its raw day.
        rules.add(LifecycleRule.builder()
                .id("expire-compacted-activity-events")
                .prefix(ACTIVITY_EVENTS_COMPACTED_PREFIX)
                .expiration(Duration.days(isProd ? 800 : 30))
                .build());

        if (isProd) {
            rules.add(LifecycleRule.builder()
                    .id("age-curated")
                    .prefix("curated/")
                    .transitions(List.of(Transition.builder()
                            .storageClass(StorageClass.INFREQUENT_ACCESS)
                            .transitionAfter(Duration.days(30))
                            .build()))
                    .expiration(Duration.days(800))
                    .build());

            // SBOM documents live under archive/, not curated/, precisely so this 800-day rule
            // does not reach them: S3 applies every lifecycle rule whose prefix matches, and the
            // earliest expiration wins, so a longer-lived rule scoped only to a sub-prefix of
            // curated/ would not have protected them. An SBOM answers "which version were we
            // running" against a CVE disclosed years later, so it gets the same 7-year retention
            // already used for HMRC receipts elsewhere in this repository.
            rules.add(LifecycleRule.builder()
                    .id("age-sbom-archive")
                    .prefix(SBOM_ARCHIVE_PREFIX)
                    .transitions(List.of(Transition.builder()
                            .storageClass(StorageClass.INFREQUENT_ACCESS)
                            .transitionAfter(Duration.days(30))
                            .build()))
                    .expiration(Duration.days(2555))
                    .build());
            rules.add(LifecycleRule.builder()
                    .id("age-raw-cloudfront")
                    .prefix("raw/cloudfront/")
                    .transitions(List.of(Transition.builder()
                            .storageClass(StorageClass.INFREQUENT_ACCESS)
                            .transitionAfter(Duration.days(30))
                            .build()))
                    .expiration(Duration.days(400))
                    .build());
        } else {
            rules.add(LifecycleRule.builder()
                    .id("expire-curated")
                    .prefix("curated/")
                    .expiration(Duration.days(30))
                    .build());
            rules.add(LifecycleRule.builder()
                    .id("expire-raw-cloudfront")
                    .prefix("raw/cloudfront/")
                    .expiration(Duration.days(30))
                    .build());
        }

        return rules;
    }

    /**
     * event_ts and ingest_ts are typed timestamp columns for Parquet; everything else stays
     * string.
     */
    private static List<CfnTable.ColumnProperty> buildCuratedActivityEventColumns() {
        var columns = new ArrayList<CfnTable.ColumnProperty>();
        columns.add(CfnTable.ColumnProperty.builder()
                .name("event_id")
                .type("string")
                .build());
        columns.add(CfnTable.ColumnProperty.builder()
                .name("event_ts")
                .type("timestamp")
                .build());
        columns.add(CfnTable.ColumnProperty.builder()
                .name("ingest_ts")
                .type("timestamp")
                .build());
        List.of(
                        "event",
                        "site",
                        "summary",
                        "actor",
                        "flow",
                        "outcome",
                        "failure",
                        "request_id",
                        "hashed_sub",
                        "bundle_id",
                        "pass_type_id",
                        "subscription_id",
                        "visitor_type",
                        "country",
                        "page",
                        "hmrc_status",
                        "client_id",
                        "env",
                        "detail_json",
                        "app_client",
                        "session_id",
                        "activity_id",
                        "bot_class")
                .forEach(name -> columns.add(CfnTable.ColumnProperty.builder()
                        .name(name)
                        .type("string")
                        .build()));
        return columns;
    }

    private String glueTableArn(String databaseName, String tableName) {
        return "arn:aws:glue:%s:%s:table/%s/%s".formatted(this.getRegion(), this.getAccount(), databaseName, tableName);
    }

    private String glueDatabaseArn(String databaseName) {
        return "arn:aws:glue:%s:%s:database/%s".formatted(this.getRegion(), this.getAccount(), databaseName);
    }

    private String glueCatalogArn() {
        return "arn:aws:glue:%s:%s:catalog".formatted(this.getRegion(), this.getAccount());
    }
}
